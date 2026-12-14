import {test} from 'node:test';
import assert from 'node:assert/strict';
import {HZ,RULES,WAVES,UNITS,DIFFICULTIES,createGame,direction,order,replay,step} from '../lib/shanghai-sim.mjs';
import {hitReport} from '../lib/shanghai-menu.mjs';
import {PROPS,canDrive} from '../lib/shanghai-field.mjs';

const stages=['lanes','bridge','mill','port'];
function advance(s,ticks){
    for(let i=0;i<ticks&&s.phase==='battle';i++)step(s);
}

function campaign(stage,assist,difficulty,drive=false){
    const s=createGame(stage,difficulty);
    const seen=new Set();
    while(s.phase==='battle'&&s.tick<=s.duration*HZ){
        if(!seen.has(s.wave)){
            seen.add(s.wave);
            if(assist){
                const types=['t34','panzer4','sherman'];
                for(let i=0;i<types.length;i++){
                    order(s,{action:'reinforce',type:types[(i+s.wave-1)%3]});
                }
            }
        }
        if(s.tick%HZ===0){
            if(drive&&s.controlled===null){
                const ready=s.slots[1].type?s.slots[1]:s.slots.find(u=>u.type);
                if(ready){
                    order(s,{action:'control',id:ready.id});
                    order(s,{action:'drive',fire:true});
                }
            }
            for(const u of [...s.enemies,...s.slots,...s.goals]){
                if(!u.hp||u.side==='goal'&&u.type!=='truck')continue;
                assert.ok(canDrive(u.x,u.z,s.walls),stage+' illegal position '+u.id);
            }
            const nearby=s.enemies.some(e=>s.slots.some(u=>u.hp&&Math.hypot(u.x-e.x,u.z-e.z)<30));
            if(assist&&nearby&&!s.supportCooldown)order(s,{action:'support'});
        }
        step(s);
    }
    if(assist)assert.equal(seen.size,WAVES.length);
    return s;
}

test('classic remains the default and replay refuses unknown stages and simulation versions',()=>{
    assert.deepEqual(createGame(),createGame('classic'));
    assert.equal(createGame().duration,0);
    assert.throws(()=>createGame('unknown'),RangeError);
    assert.throws(()=>replay([],0,'bridge',RULES+1),RangeError);
    assert.throws(()=>replay([],NaN),RangeError);
});

test('standard is the default and fresh enemies survive a single hit on both new levels',()=>{
    assert.equal(createGame().difficulty,'standard');
    assert.throws(()=>createGame('mill','unknown'),RangeError);
    assert.throws(()=>replay([],0,'mill',RULES,'unknown'),RangeError);
    const strongest=Math.max(...Object.values(UNITS).map(u=>u.damage));
    for(const kind of ['scout','light','guard']){
        assert.ok(DIFFICULTIES.standard[kind]>strongest);
        assert.ok(DIFFICULTIES.hard[kind]>DIFFICULTIES.standard[kind]);
    }
    for(const [level,hp] of [['original',44],['standard',70],['hard',96]]){
        const s=createGame('lanes',level);
        order(s,{action:'control',id:1});
        order(s,{action:'drive',fire:true});
        advance(s,s.waveStart);
        assert.equal(s.enemies[0].hp,hp);
        while(s.time<16&&!hitReport(s,1,zh=>zh))step(s);
        assert.ok(hitReport(s,1,zh=>zh).includes(hp+' → '+(hp-UNITS.sherman.damage)));
        assert.deepEqual(replay(s.log,s.tick,s.stage,s.rules,s.difficulty),s);
        if(level==='original'){
            const old=replay(s.log,s.tick,s.stage,2);
            assert.equal(old.difficulty,'original');
            assert.deepEqual(old.events,s.events);
        }
    }
});

test('simultaneous hits count once each, clamp overkill and show the last contributor until expiry',()=>{
    const s=createGame('lanes');
    advance(s,s.waveStart);
    const target=s.enemies[0];
    for(const sourceId of [0,2]){
        s.inFlight.push({sourceId,target,damage:UNITS[s.slots[sourceId].type].damage,due:s.tick+1});
    }
    step(s);
    const hits=s.events.filter(e=>e.kind==='hit'&&e.id===target.id);
    assert.deepEqual(hits.map(h=>[h.before,h.damage,h.after,h.hits]),[[70,64,6,1],[6,6,0,2]]);
    assert.equal(s.kills,1);
    assert.match(hitReport(s,0,zh=>zh),/友车.*6 → 0.*2 击/);
    assert.equal(hitReport(s,1,zh=>zh),'');
    advance(s,2*HZ);
    assert.equal(hitReport(s,0,zh=>zh),'');
});

test('hard remains winnable across all districts and replays without single-hit defeats',()=>{
    for(const stage of stages){
        const s=campaign(stage,true,'hard',true);
        assert.equal(s.phase,'won',stage);
        const defeated=s.events.filter(e=>e.kind==='hit'&&e.side==='enemy'&&!e.after);
        assert.equal(defeated.length,s.kills);
        assert.ok(defeated.every(e=>e.hits>=2));
        assert.deepEqual(replay(s.log,s.tick,stage,s.rules,s.difficulty),s);
    }
});

for(const stage of stages){
    test(stage+' has a timed victory, a loss without intervention and a reproducible final frame',()=>{
        const s=campaign(stage,true);
        assert.equal(s.stage,stage);
        assert.equal(s.phase,'won');
        assert.equal(s.time,s.duration);
        assert.ok(s.goals.every(g=>g.doneAt!==null&&['saved','lost'].includes(g.status)));
        assert.deepEqual(replay(JSON.parse(JSON.stringify(s.log)),s.tick,stage,s.rules),s);
        const lost=campaign(stage,false);
        assert.equal(lost.phase,'lost');
        assert.ok(lost.time<=lost.duration);
        const final=structuredClone(lost);
        assert.equal(order(lost,{action:'support'}),false);
        step(lost);
        assert.deepEqual(lost,final);
    });
}

test('the bridge starts facing south and a player can cross it and command a move into a mill',()=>{
    const s=createGame('bridge');
    const u=s.slots[1];
    assert.equal(u.x,0);
    assert.ok(Math.cos(u.heading)<0);
    order(s,{action:'control',id:1});
    order(s,{action:'drive',throttle:1});
    advance(s,8*HZ);
    assert.ok(u.z>=80&&u.z<100);
    order(s,{action:'control',id:null});
    assert.ok(order(s,{action:'move',id:1,x:-60,z:112}));
    assert.deepEqual(replay(s.log,s.tick,s.stage,s.rules),s);
});

test('convoys form three pairs, wait for the last decision and fail as soon as four rescues are impossible',()=>{
    const s=createGame('bridge');
    assert.equal(s.goals.length,6);
    assert.ok(s.goals.every(g=>g.status==='waiting'));
    const first=s.goals[0];
    advance(s,first.at*HZ-1);
    assert.equal(first.status,'waiting');
    step(s);
    assert.equal(first.status,'active');
    const depart=structuredClone(s);
    advance(s,12*HZ);
    assert.ok(first.z>42&&first.z<77.5);
    assert.deepEqual(replay(s.log,depart.tick,'bridge'),depart);
    for(const g of s.goals.slice(0,4))g.status='saved';
    step(s);
    assert.equal(s.phase,'battle');
    for(const g of s.goals.slice(4))g.status='lost';
    step(s);
    assert.equal(s.phase,'won');
    const failing=createGame('bridge');
    for(const g of failing.goals.slice(0,3))g.status='lost';
    step(failing);
    assert.equal(failing.phase,'lost');
});

test('one power supply suffices at timeout and the port cannot lose two berths',()=>{
    const mill=createGame('mill');
    mill.goals[0].status='lost';
    mill.tick=mill.duration*HZ-1;
    step(mill);
    assert.equal(mill.phase,'won');
    assert.equal(mill.goals[1].status,'saved');
    const port=createGame('port');
    assert.deepEqual(port.goals.map(g=>g.at),[90,180,270]);
    port.goals[0].status='lost';
    step(port);
    assert.equal(port.phase,'battle');
    port.goals[1].status='lost';
    step(port);
    assert.equal(port.phase,'lost');
});

test('a directed hit breaks the prop on impact, with independent reset and replay state',()=>{
    const s=createGame('lanes');
    const target=PROPS.find(p=>p.kind==='timber'&&p.x<0);
    const hp=board=>board.walls.find(w=>w.id===target.id).hp;
    order(s,{action:'control',id:0});
    order(s,{action:'drive',fire:true,aim:direction(s.slots[0],target)});
    step(s);
    assert.equal(hp(s),target.hp);
    order(s,{action:'drive',fire:false});
    advance(s,HZ);
    assert.equal(hp(s),0);
    const events=s.events.filter(e=>e.kind==='collapse'&&e.id===target.id);
    assert.equal(events.length,1);
    assert.equal(hp(replay(s.log,1,'lanes')),target.hp);
    assert.deepEqual(replay(s.log,s.tick,'lanes'),s);
    assert.equal(hp(createGame('lanes')),target.hp);
});

test('nearby destruction opens a solid obstacle without changing the field template',()=>{
    const s=createGame('port');
    const stall=PROPS.find(p=>p.solid);
    const target={side:'enemy',id:999,type:'scout',hp:1,x:stall.x,z:stall.z-4};
    assert.equal(canDrive(stall.x,stall.z,s.walls),false);
    s.inFlight.push({target,damage:1,due:1});
    step(s);
    assert.equal(canDrive(stall.x,stall.z,s.walls),true);
    assert.ok(s.events.some(e=>e.kind==='collapse'&&e.id===stall.id));
    assert.equal(canDrive(stall.x,stall.z,createGame().walls),false);
});
