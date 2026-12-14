import {test} from 'node:test';
import assert from 'node:assert/strict';
import {HZ,TRACK_LIMIT,UNITS,WAVES,createGame,order,replay,step} from '../lib/shanghai-sim.mjs';
import {REPAIRS,canDrive} from '../lib/shanghai-field.mjs';

const drive=(s,changes)=>order(s,{action:'drive',throttle:0,turn:0,aim:null,fire:false,...changes});
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function advance(s,seconds){
    for(let i=0;i<Math.round(seconds*HZ);i++)step(s);
}
function until(s,done,seconds,check=()=>{}){
    for(let i=0;i<seconds*HZ&&!done(s)&&s.phase==='battle';i++){
        step(s);
        check(s);
    }
    assert.ok(done(s),'condition not reached by '+s.time+'s ('+s.phase+')');
}

test('driving is live before the first wave, with independent forward, reverse and steering inputs',()=>{
    for(const direction of [1,-1]){
        const s=createGame();
        assert.equal(s.phase,'battle');
        assert.equal(s.controlled,null);
        assert.equal(s.slots.filter(u=>u.type).length,3);
        const {x,z}=s.slots[0];
        assert.ok(order(s,{action:'control',id:0}));
        assert.equal(s.controlled,0);
        assert.ok(drive(s,{throttle:direction}));
        const count=s.log.length;
        assert.equal(drive(s,{throttle:direction}),false);
        assert.equal(s.log.length,count);
        advance(s,.6);
        assert.ok((z-s.slots[0].z)*direction>0);
        drive(s,{turn:1,throttle:direction});
        advance(s,.5);
        assert.ok(s.slots[0].x!==x);
        assert.ok(canDrive(s.slots[0].x,s.slots[0].z,s.walls));
        assert.equal(s.enemies.length,0);
        assert.ok(order(s,{action:'control',id:null}));
        assert.equal(s.controlled,null);
    }
});

test('tread marks follow resolved motion, stop at the map edge and replay after the buffer wraps',()=>{
    const s=createGame();
    order(s,{action:'control',id:2});
    advance(s,.4);
    assert.equal(s.tracks.length,0);
    const start=s.slots[2].z;
    drive(s,{throttle:-1});
    // Reversing to the bank now takes longer than the first-wave countdown.
    const allyTracks=()=>s.tracks.filter(m=>m.width===3.46);
    advance(s,10);
    const stopped=allyTracks().length;
    assert.ok(stopped>0);
    assert.ok(allyTracks().every(m=>m.z>start&&m.z<s.slots[2].z&&m.length>=.63));
    advance(s,1);
    assert.equal(s.slots[2].speed,0);
    assert.equal(allyTracks().length,stopped);
    drive(s,{throttle:1});
    advance(s,1.2);
    assert.ok(allyTracks().length>stopped);
    assert.equal(allyTracks().at(-1).angle,0);
    const snapshot=structuredClone(s.tracks),tick=s.tick;
    advance(s,58);
    assert.equal(s.tracks.length,TRACK_LIMIT);
    assert.ok(s.tracks.every(m=>m.time>tick/HZ));
    assert.deepEqual(replay(s.log,tick).tracks,snapshot);
    assert.deepEqual(replay(s.log,s.tick).tracks,s.tracks);
});

test('all three roads allow straight manual driving past the intact barricades',()=>{
    for(const id of [0,1,2]){
        const s=createGame();
        const {x}=s.slots[id];
        order(s,{action:'control',id});
        drive(s,{throttle:1});
        until(s,b=>b.slots[id].z<0,4.5);
        assert.equal(s.slots[id].x,x);
        assert.ok(s.walls.every(wall=>wall.hp>0));
    }
});

test('overhead keys move along the requested screen heading and release back to command',()=>{
    const s=createGame(),u=s.slots[1];
    order(s,{action:'control',id:u.id});
    assert.equal(drive(s,{bearing:Infinity}),false);
    drive(s,{throttle:1,bearing:0});
    advance(s,1.4);
    assert.ok(Math.abs(u.z)<1);
    const crossing=u.z;
    drive(s,{throttle:1,bearing:-Math.PI/2});
    advance(s,.7);
    assert.ok(u.x< -8&&Math.abs(u.z-crossing)<.01);
    order(s,{action:'control',id:null});
    assert.equal(u.speed,0);
    assert.ok(order(s,{action:'move',id:u.id,x:-26,z:0}));
    advance(s,2);
    assert.ok(u.x< -24);
    assert.deepEqual(replay(s.log,s.tick),s);
});

test('manual control holds fire until requested, then allows a return to command',()=>{
    const s=createGame();
    const id=1;
    assert.ok(order(s,{action:'control',id}));
    const fired=()=>s.events.some(e=>e.kind==='shot'&&e.side==='ally'&&e.id===id);
    assert.equal(drive(s,{aim:NaN,fire:true}),false);
    until(s,b=>b.enemies.some(e=>Math.abs(e.x)<5&&e.z> -18),20);
    assert.equal(fired(),false);
    assert.ok(drive(s,{fire:true}));
    until(s,fired,3);
    const shot=s.events.find(e=>e.kind==='shot'&&e.side==='ally'&&e.id===id);
    assert.ok(s.enemies.some(e=>e.id===shot.targetId));
    assert.ok(order(s,{action:'control',id:null}));
    assert.ok(order(s,{action:'stop',id}));
});

test('a manual aim angle takes precedence over heading and can miss in an empty street',()=>{
    const s=createGame();
    order(s,{action:'control',id:1});
    drive(s,{fire:true,aim:Math.PI/2});
    step(s);
    const shot=s.events.find(e=>e.kind==='shot');
    assert.equal(shot.targetId,null);
    assert.equal(shot.time,1/HZ);
    assert.equal(shot.aim,s.slots[1].aim);
    assert.ok(shot.aim>0&&shot.aim<Math.PI/2);
    assert.ok(shot.tx>shot.x&&shot.tz<shot.z);
    drive(s,{aim:Math.PI/2});
    advance(s,.5);
    assert.equal(s.slots[1].heading,0);
    assert.equal(s.slots[1].aim,Math.PI/2);
    drive(s,{});
    advance(s,2);
    assert.equal(s.events.filter(e=>e.kind==='shot').length,1);
});

test('a move order follows streets around a block and stop cancels the return trip',()=>{
    const s=createGame(),id=0;
    const end={x:0,z:35};
    const start={x:s.slots[id].x,z:s.slots[id].z};
    const blocked={x:(start.x+end.x)/2,z:(start.z+end.z)/2};
    assert.ok(!canDrive(blocked.x,blocked.z,s.walls));
    assert.equal(order(s,{action:'move',id,...blocked}),false);
    assert.ok(order(s,{action:'move',id,...end}));
    until(s,b=>distance(b.slots[id],end)<1.5,14,b=>{
        const {x,z}=b.slots[id];
        assert.ok(canDrive(x,z,b.walls),'movement must stay in a drivable street');
    });
    assert.ok(order(s,{action:'move',id,...start}));
    until(s,b=>distance(b.slots[id],end)>3,6);
    assert.ok(order(s,{action:'stop',id}));
    advance(s,1);
    const stopped={...s.slots[id]};
    advance(s,1);
    assert.ok(distance(stopped,s.slots[id])<.1);
});

test('a damaged vehicle can drive to a repair circle, recover and leave it',()=>{
    const s=createGame(),u=s.slots[0];
    const {id,x,z}=u;
    const pad=REPAIRS.find(p=>p.x===x);
    const damaged=Math.floor(u.maxHp/2);
    u.hp=damaged;
    advance(s,.5);
    assert.equal(u.hp,damaged);
    assert.ok(order(s,{action:'move',id,x:pad.x,z:pad.z}));
    until(s,()=>u.repairing&&u.hp>damaged,10);
    assert.ok(distance(u,pad)<=pad.r);
    assert.ok(u.hp<=u.maxHp);
    assert.ok(order(s,{action:'move',id,x,z}));
    until(s,()=>distance(u,pad)>pad.r+1,8);
    assert.ok(!u.repairing);
});

test('personal driving through service respects the damage delay, radius and health cap',()=>{
    const s=createGame(),u=s.slots[2];
    order(s,{action:'control',id:u.id});
    drive(s,{throttle:-1});
    until(s,()=>u.z>26,6);
    drive(s,{});
    u.hp-=10;u.lastHit=s.tick;
    advance(s,1);
    assert.equal(u.hp,u.maxHp-10);
    advance(s,.2);
    assert.equal(u.hp,u.maxHp-4);
    assert.ok(u.repairing);
    advance(s,1);
    assert.equal(u.hp,u.maxHp);
    assert.equal(u.repairing,false);
    assert.deepEqual(s.events.filter(e=>e.id===u.id).map(e=>e.kind),['repair','restored']);
    drive(s,{throttle:1});
    until(s,()=>u.z<26,4);
    u.hp-=12;
    advance(s,.5);
    assert.equal(u.hp,u.maxHp-12);
});

test('reinforcement costs are charged only for accepted arrivals',()=>{
    const s=createGame();
    const before=s.points;
    const vacancies=s.slots.filter(u=>!u.type);
    assert.equal(order(s,{action:'reinforce',type:'scout'}),false);
    assert.equal(order(s,{action:'control',id:vacancies[0].id}),false);
    assert.equal(s.log.length,0);
    assert.ok(order(s,{action:'reinforce',type:'sherman'}));
    assert.equal(s.points,before-UNITS.sherman.cost);
    assert.equal(s.slots[vacancies[0].id].type,'sherman');
    assert.equal(s.slots.filter(u=>u.type).length,4);
    s.points=0;
    const snapshot=structuredClone(s);
    assert.equal(order(s,{action:'reinforce',type:'t34'}),false);
    assert.deepEqual(s,snapshot);
});

test('automatic waves eventually overrun an unattended defense and stop the clock',()=>{
    const s=createGame();
    until(s,b=>b.phase!=='battle',300);
    assert.equal(s.phase,'lost');
    assert.equal(s.baseHp,0);
    assert.ok(s.events.some(e=>e.kind==='breach'));
    const fallen=s.events.filter(e=>e.kind==='collapse');
    assert.ok(fallen.length);
    for(const event of fallen)assert.equal(s.walls[event.lane].hp,0);
    assert.equal(new Set(fallen.map(e=>e.id)).size,fallen.length);
    const final=structuredClone(s);
    assert.equal(order(s,{action:'support'}),false);
    advance(s,1);
    assert.deepEqual(s,final);
});

test('manual defense and mixed reinforcements can finish all waves, including junction traffic',()=>{
    const s=createGame();
    const types=['t34','panzer4','sherman'];
    let wave=0;
    order(s,{action:'control',id:1});
    drive(s,{throttle:1,fire:true});
    while(s.phase==='battle'&&s.time<300){
        if(s.wave!==wave){
            wave=s.wave;
            for(let i=0;i<types.length;i++){
                order(s,{action:'reinforce',type:types[(wave-1+i)%types.length]});
            }
        }
        if(s.controlled===1&&s.input.throttle&&s.slots[1].z<10)drive(s,{fire:true});
        if(!s.supportCooldown&&s.enemies.some(e=>e.z>-14))order(s,{action:'support'});
        step(s);
    }
    assert.equal(s.phase,'won');
    assert.equal(s.wave,WAVES.length);
    assert.ok(s.baseHp>0);
    assert.equal(s.enemies.length,0);
    assert.equal(s.kills+s.events.filter(e=>e.kind==='breach').length,WAVES.flat().length);
    assert.deepEqual(replay(s.log,s.tick),s);
});

test('input logs preserve manual control, command, support and event timing through seeks and grouped steps',()=>{
    const s=createGame(),checkpoints=[];
    order(s,{action:'control',id:2});
    drive(s,{throttle:-1,turn:-1,aim:.5});
    advance(s,.5);
    drive(s,{throttle:1,aim:.1});
    advance(s,.5);
    checkpoints.push(structuredClone(s));
    advance(s,.2);
    order(s,{action:'control',id:null});
    assert.ok(order(s,{action:'reinforce',type:'sherman'}));
    assert.ok(order(s,{action:'move',id:0,x:0,z:35}));
    until(s,b=>b.enemies.some(e=>Math.abs(e.x)<5),10);
    const target=s.enemies.find(e=>Math.abs(e.x)<5).id;
    assert.ok(order(s,{action:'focus',id:1,target}));
    assert.ok(order(s,{action:'support'}));
    assert.ok(s.supportCooldown>0);
    assert.equal(order(s,{action:'support'}),false);
    checkpoints.push(structuredClone(s));
    until(s,b=>b.events.some(e=>e.kind==='shot'&&e.id===1&&e.targetId===target),10);
    checkpoints.push(structuredClone(s));
    advance(s,12);
    const log=JSON.parse(JSON.stringify(s.log));
    for(const prior of checkpoints.reverse())assert.deepEqual(replay(log,prior.tick),prior);
    assert.deepEqual(replay(log,s.tick),s);

    const fast=createGame();
    let cursor=0;
    while(fast.tick<s.tick){
        const before=fast.tick;
        for(let i=0;i<4&&fast.tick<s.tick;i++){
            while(log[cursor]?.tick===fast.tick)order(fast,log[cursor++]);
            step(fast);
        }
        assert.ok(fast.tick>before);
    }
    assert.deepEqual(fast,s);
});
