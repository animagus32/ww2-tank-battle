import assert from 'node:assert/strict';
import test from 'node:test';
import {createGame,step,order,replay,HZ,RULES} from '../lib/shanghai-sim.mjs';
import {BRIDGES,canDrive,REPAIRS} from '../lib/shanghai-field.mjs';
import {scoreConquest} from '../lib/shanghai-conquest.mjs';

const start=difficulty=>createGame('conquest',difficulty);
function advance(s,n){
    for(let i=0;i<n&&s.phase==='battle';i++)step(s);
}
function emptyField(){
    const s=start();
    s.nextWave=1e6;
    s.enemies=[];
    return s;
}
const issue=(s,cmd)=>assert.ok(order(s,cmd),JSON.stringify(cmd));
const group=(s,ids,kind,extra)=>issue(s,{action:'squad',ids,kind,...extra});
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

test('the new match has exactly three permanent seats and four neutral flags; old replays keep the old map',()=>{
    const s=start();
    assert.equal(s.rules,5);assert.equal(s.duration,600);
    assert.equal(s.scoreTarget,1100);
    assert.deepEqual(s.sectors.map(p=>p.id),['A','B','C','D']);
    assert.ok(s.sectors.every(p=>!p.owner&&!p.progress&&p.r===8&&canDrive(p.x,p.z,s.walls)));
    assert.equal(s.leader,1);assert.equal(s.enemies.length,4);
    assert.deepEqual(s.slots.map(u=>u.task),['follow','lead','capture']);
    assert.deepEqual(s.slots.map(u=>u.type),['panzer4','sherman','t34']);
    for(const action of ['support','reinforce'])assert.ok(!order(s,{action,type:'sherman'}));
    for(const version of [2,3,4]){
        assert.equal(replay([],90,'lanes',version).rules,version);
        assert.throws(()=>replay([],90,'conquest',version),RangeError);
    }
    assert.equal(order(createGame('lanes'),{action:'spread'}),false);
    assert.deepEqual(start(),s);
});

test('an uninterrupted flag changes at 6 and 12 seconds; empty ground scores, disputed ground freezes',()=>{
    const s=emptyField(),flag=s.sectors[0],friend=s.slots[0];
    const enter=u=>Object.assign(u,{x:flag.x,z:flag.z});
    const events=[];
    function count(n){
        for(let i=0;i<n;i++){
            s.tick++;
            scoreConquest(s,(_s,kind,p,{owner})=>events.push([kind,p.id,owner]));
        }
    }
    enter(friend);
    count(6*HZ-1);assert.equal(flag.owner,null);
    count(1);assert.equal(flag.owner,'ally');
    assert.equal(s.score,0);assert.equal(flag.progress,1);
    friend.z+=12;
    count(2*HZ);assert.equal(s.score,2);
    const hostile=enter({hp:1});
    s.enemies.push(hostile);
    enter(friend);
    count(2*HZ);assert.equal(s.score,2);
    assert.equal(flag.progress,1);assert.ok(flag.contested);
    friend.z+=12;
    count(6*HZ);assert.equal(flag.owner,null);
    count(6*HZ);assert.equal(flag.owner,'enemy');
    count(HZ);assert.equal(s.enemyScore,1);
    assert.deepEqual(events,[['capture','A','ally'],['capture','A',null],['capture','A','enemy']]);
});

test('the first side at 1100 wins; ties after ten minutes get at most a minute of overtime',()=>{
    const s=emptyField();
    const p=s.sectors[0];
    Object.assign(p,{owner:'ally',progress:1,heldTicks:HZ-1});
    s.score=1099;
    step(s);assert.equal(s.phase,'won');
    const ahead=emptyField();
    ahead.tick=600*HZ-1;ahead.enemyScore=500;
    step(ahead);assert.equal(ahead.phase,'lost');
    const tie=emptyField();
    tie.tick=600*HZ-1;step(tie);
    assert.ok(tie.overtime);assert.equal(tie.phase,'battle');
    const draw=structuredClone(tie);
    tie.score++;step(tie);assert.equal(tie.phase,'won');
    draw.tick=660*HZ-1;step(draw);assert.equal(draw.phase,'draw');
    const tick=draw.tick;step(draw);assert.equal(tick,draw.tick);
});

test('overlapping arrivals warn five seconds ahead, rotate roads and never bank excess vehicles',()=>{
    for(const [difficulty,seconds,count,limit] of [['original',35,2,5],['standard',30,3,6],['hard',25,3,8]]){
        const s=start(difficulty);
        // Leave the opening batch active while testing its replacements.
        s.tick=(seconds-5)*HZ-1;step(s);
        const warning=s.events.find(e=>e.kind==='warning');
        const entry=s.entry;
        assert.deepEqual([warning.x,warning.z],[entry.x,entry.z]);
        assert.equal(s.nextWave,seconds*HZ);
        for(let wave=1;wave<4;wave++){
            s.tick=s.nextWave-1;step(s);
            assert.equal(s.nextWave,(wave+1)*seconds*HZ);
            assert.equal(s.enemies.length,Math.min(4+wave*count,limit));
            assert.ok(s.enemies.every(e=>canDrive(e.x,e.z,s.walls)));
        }
        const arrivals=s.events.filter(e=>e.kind==='reinforcements');
        assert.equal(new Set(arrivals.map(e=>e.x)).size,3);
        assert.equal(arrivals.at(-1).count,0);
        s.enemies=[];
        step(s);assert.equal(s.enemies.length,0);
        s.tick=s.nextWave-1;step(s);assert.equal(s.enemies.length,count);
    }
});

test('manual handovers, regroup and independent orders preserve task ownership',()=>{
    const s=start();
    issue(s,{action:'control',id:1});
    group(s,[0],'capture',{sector:'C'});
    issue(s,{action:'control',id:0});
    assert.equal(s.slots[1].sector,'C');
    assert.equal(s.slots[1].command.kind,'capture');
    assert.equal(s.slots[0].task,'lead');
    assert.equal(s.slots[2].task,'capture');
    issue(s,{action:'regroup'});
    assert.deepEqual(s.slots.map(v=>v.task),['lead','follow','follow']);
    issue(s,{action:'spread'});
    assert.deepEqual(s.slots.map(v=>v.task),['lead','follow','capture']);
    const before=structuredClone(s);
    for(const cmd of [{ids:[1,9],kind:'hold'},{ids:[1],kind:'capture',sector:'Z'},
        {ids:[1],kind:'focus',target:-1},{ids:[2],kind:'move',x:Infinity,z:0},
        {ids:[0,1],kind:'move',x:0,z:0},{ids:[],kind:'repair'}]){
        assert.equal(order(s,{action:'squad',...cmd}),false);
    }
    assert.deepEqual(s,before);
    group(s,[1,2],'focus',{target:s.enemies[0].id});
    assert.ok(s.slots.slice(1).every(v=>v.focus===s.enemies[0].id));
    group(s,[2],'hold');
    issue(s,{action:'control',id:1});
    assert.equal(s.slots[0].task,'focus');
    assert.equal(s.slots[2].task,'hold');
    step(s);
    assert.deepEqual(replay(JSON.parse(JSON.stringify(s.log)),s.tick,s.stage,s.rules),s);
});

test('group orders and escorts cross each bridge, queue and stop at distinct places',()=>{
    for(const bridge of BRIDGES)for(const convoy of [false,true]){
        const s=emptyField(),crossed=new Set();
        if(convoy)issue(s,{action:'regroup'});
        group(s,convoy?[1]:[2,0,1],'move',{x:bridge.x,z:convoy?34:36});
        for(let t=0;t<50*HZ;t++){
            step(s);
            for(const u of s.slots){
                if(Math.abs(u.z-60)<1&&Math.abs(u.x-bridge.x)<bridge.width/2)crossed.add(u.id);
                if(t%30===0)assert.ok(canDrive(u.x,u.z,s.walls));
            }
        }
        assert.equal(crossed.size,3,bridge.id);
        for(const u of s.slots){
            assert.ok(u.z<50);
            if(!convoy)assert.equal(u.task,'hold');
            for(const v of s.slots)if(v.id>u.id)assert.ok(dist(u,v)>4);
        }
    }
});

test('damaged crews seek a pad, resume at 85 percent and respect an explicit hold',()=>{
    const s=emptyField();
    issue(s,{action:'control',id:1});
    const escort=s.slots[0],other=s.slots[2];
    group(s,[2],'hold');
    escort.hp=other.hp=27;
    step(s);assert.equal(escort.task,'repair');
    assert.equal(other.task,'hold');
    for(let i=0;i<18*HZ&&escort.task==='repair';i++)step(s);
    assert.ok(escort.hp>=escort.maxHp*.85);
    assert.equal(escort.task,'follow');
    assert.equal(other.hp,27);
    group(s,[2],'repair');
    advance(s,25*HZ);
    assert.equal(other.hp,other.maxHp);
    assert.ok(REPAIRS.some(r=>dist(other,r)<r.r));
});

test('each loss scores only once; a lost seat returns after twelve seconds even when all three are gone',()=>{
    const s=emptyField();
    issue(s,{action:'control',id:1});
    const destroy=id=>s.inFlight.push({sourceId:11,target:s.slots[id],damage:300,due:s.tick+1});
    destroy(1);destroy(1);step(s);
    assert.equal(s.enemyScore,5);
    assert.equal(s.controlled,0);assert.equal(s.leader,0);
    assert.equal(s.respawns[1],s.tick+12*HZ);
    destroy(0);destroy(2);step(s);
    assert.equal(s.controlled,null);
    assert.equal(s.enemyScore,15);assert.equal(s.phase,'battle');
    advance(s,12*HZ-2);
    assert.ok(s.slots.every(u=>!u.type));
    step(s);
    assert.equal(s.slots[1].type,'sherman');
    assert.equal(s.leader,1);
    step(s);
    assert.ok(s.slots.every(u=>u.hp));
    assert.ok(s.respawns.every(t=>t===0));
    assert.equal(s.events.filter(e=>e.kind==='deploy').length,3);
    assert.equal(s.controlled,null);
});

test('accelerated full games reward active capture; replay and backward seeks reconstruct the same scene',()=>{
    const idle=start();
    issue(idle,{action:'control',id:1});
    advance(idle,660*HZ);
    assert.equal(idle.phase,'lost');
    const s=start();
    let snapshot;
    while(s.phase==='battle'&&s.tick<660*HZ){
        if(s.tick%(3*HZ)===0){
            const used=new Set();
            for(const u of s.slots)if(u.type){
                const rank=p=>dist(u,p)+(p.owner==='ally'&&!p.contested?200:0);
                const p=s.sectors.filter(flag=>!used.has(flag.id)).sort((a,b)=>rank(a)-rank(b))[0];
                used.add(p.id);
                if(u.sector!==p.id)group(s,[u.id],'capture',{sector:p.id});
            }
        }
        step(s);
        if(s.tick===80*HZ)snapshot=structuredClone(s);
    }
    assert.equal(s.phase,'won');
    assert.ok(s.time>=8*60&&s.time<=10*60,s.time);
    assert.ok(s.score-5*s.kills>s.score/2);
    assert.ok(s.events.some(e=>e.kind==='capture'&&e.owner==='enemy'));
    assert.ok(s.events.some(e=>e.kind==='deploy'));
    const log=JSON.parse(JSON.stringify(s.log));
    assert.deepEqual(replay(log,s.tick,'conquest',RULES),s);
    assert.deepEqual(replay(log,snapshot.tick,'conquest',RULES),snapshot);
});
