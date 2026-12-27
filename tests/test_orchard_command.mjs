import test from 'node:test';
import assert from 'node:assert/strict';
import {beginGame,createGame,pauseGame,rosterPresets,stepGame} from '../lib/orchard-game.mjs';
import {applyOrder,formationSlots} from '../lib/orchard-orders.mjs';

function mission(mode,map='town'){
    const s=createGame(11,rosterPresets.scoutPatrol,'normal',map,mode);
    beginGame(s);
    return s;
}
function runway(){
    const s=mission('classic','airfield');
    for(const enemy of s.enemies)enemy.disabledUntil=100;
    const crew=[s.player,...s.allies];
    crew.forEach((v,i)=>Object.assign(v,{x:-30,z:[6.75,-8.25,-.75][i],angle:0,gun:0}));
    return s;
}
function advance(s,ticks){
    for(let i=0;i<ticks;i++)stepGame(s,{commander:true});
}
test('a drag lays out a line across the facing and each hull turns after braking',()=>{
    const s=runway(),crew=[s.player,...s.allies];
    const order={kind:'move',ids:crew.map(v=>v.id),x:-12,z:-.75,facing:Math.PI/2};
    const preview=formationSlots(crew,order);
    assert.deepEqual(formationSlots([...crew].reverse(),order),preview);
    applyOrder(s,order);
    for(const {unit,x,z} of preview){
        assert.equal(unit.angle,0);
        assert.ok(Math.hypot(unit.order.x-x,unit.order.z-z)<.01);
    }
    advance(s,620);
    for(const {unit,x,z} of preview){
        assert.ok(Math.hypot(unit.x-x,unit.z-z)<1.5);
        assert.ok(Math.cos(unit.angle-order.facing)>.999);
        assert.equal(unit.order.kind,'hold');
        assert.equal(unit.speed,0);
    }
});
test('queued waypoints steer the hull in order and replay identically across pause and restore',()=>{
    const s=runway(),p=s.player,ids=[p.id];
    s.allies=[];
    stepGame(s,{commander:true,orders:[
        {kind:'move',ids,x:-12,z:p.z,facing:Math.PI/2},
        {kind:'move',ids,x:3,z:p.z,facing:Math.PI,append:true}
    ]});
    assert.equal(p.order.queue.length,1);
    assert.equal(p.route.at(-1).x,-12);
    advance(s,185);
    pauseGame(s);
    const paused=structuredClone(s);
    stepGame(s,{commander:true,orders:[{kind:'hold',ids}]});
    assert.deepEqual(s,paused);
    pauseGame(s);
    const restored=structuredClone(s);
    advance(s,360);advance(restored,360);
    assert.deepEqual(s,restored);
    assert.ok(Math.abs(p.x-3)<1.5&&Math.cos(p.angle)<-.999);
    assert.deepEqual(p.order,{kind:'hold',facing:Math.PI});
});
test('reverse uses negative speed, while attack move brakes on contact and resumes when clear',()=>{
    const s=runway(),p=s.player,ids=[p.id],enemy=s.enemies[0];
    s.allies=[];
    applyOrder(s,{ids,kind:'reverse',x:-45,z:p.z});
    advance(s,85);
    assert.ok(p.speed<0&&p.x<-31&&Math.cos(p.angle)>.99);
    advance(s,300);
    assert.equal(p.order.kind,'hold');
    Object.assign(enemy,{x:-20,z:p.z});
    p.nextShotAt=100;
    applyOrder(s,{ids,kind:'advance',x:-28,z:p.z});
    const before=p.x;
    advance(s,60);
    assert.equal(p.x,before);
    assert.equal(p.order.kind,'advance');
    enemy.z=110;
    advance(s,100);
    assert.ok(p.x>before+2);
});
test('queued attacks respect fog and skip dead targets, replacement and takeover discard only the relevant queues',()=>{
    const s=mission('elimination','airfield'),p=s.player,a=s.allies[0],e=s.enemies[0],ids=[p.id,a.id];
    const move={kind:'move',x:-130,z:60,ids};
    applyOrder(s,move);
    const attack={kind:'attack',targetId:e.id,append:true,ids};
    e.spotted=false;applyOrder(s,attack);
    assert.equal(p.order.queue,undefined);
    e.spotted=true;applyOrder(s,attack);
    const known=e.x;
    e.spotted=false;e.x-=20;
    applyOrder(s,{...move,x:-100,append:true});
    assert.equal(p.order.queue[0].x,known);
    assert.equal(p.order.queue.length,2);
    assert.notEqual(p.order.queue[1].z,a.order.queue[1].z);
    applyOrder(s,{...move,ids:[p.id],z:40});
    assert.equal(p.order.queue,undefined);
    assert.equal(a.order.queue.length,2);
    applyOrder(s,{kind:'hold',ids:[a.id]});
    assert.deepEqual(a.order,{kind:'hold'});
    e.spotted=true;
    applyOrder(s,{...attack,append:false});
    applyOrder(s,{...move,append:true});
    s.enemies=s.enemies.filter(v=>v!==e);
    advance(s,1);
    assert.equal(p.order.kind,'move');
    applyOrder(s,{...move,x:-100,append:true});
    stepGame(s,{takeControl:a.id});
    assert.equal(a.order,undefined);
    assert.equal(p.order.queue.length,1);
});
test('group orders have distinct reachable berths, survive handover and replay on fixed steps',()=>{
    const s=mission('elimination','station');
    const crew=[s.player,...s.allies],ids=crew.map(v=>v.id);
    stepGame(s,{commander:true,orders:[{kind:'move',ids,x:-50,z:44}]});
    const berths=crew.map(v=>v.order);
    assert.ok(berths.every(o=>o.kind==='move'));
    for(const a of berths)for(const b of berths)if(a!==b)assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>5.8);
    const restored=structuredClone(s);
    const tick=(n,state,input)=>{for(let i=0;i<n;i++)stepGame(state,input);};
    tick(70,s,{commander:true});tick(70,restored,{commander:true});
    assert.deepEqual(s,restored);
    assert.ok(crew.some(v=>v.travel>0));
    const keep=structuredClone(crew[2].order);
    stepGame(s,{takeControl:ids[1]});
    assert.equal(s.player.id,ids[1]);
    assert.equal(s.player.order,undefined);
    assert.deepEqual(crew[2].order,keep);
    stepGame(s,{commander:true,orders:[{kind:'hold',ids}]});
    tick(180,s,{commander:true});
    const parked=crew.map(v=>[v.x,v.z]);tick(30,s,{commander:true});
    assert.deepEqual(crew.map(v=>[v.x,v.z]),parked);
});
test('only spotted enemies can receive an attack order and lost contacts keep their last destination',()=>{
    const s=mission('elimination'),p=s.player,e=s.enemies[0];
    e.spotted=false;
    const attack={kind:'attack',ids:[p.id],targetId:e.id};
    applyOrder(s,attack);assert.equal(p.order,undefined);
    e.spotted=true;applyOrder(s,attack);
    assert.equal(p.order.targetId,e.id);
    const contact={...p.order};
    e.spotted=false;e.x+=20;s.recon.nextTick=999;
    stepGame(s,{commander:true});
    assert.deepEqual(p.order,contact);
    s.enemies=s.enemies.filter(v=>v!==e);
    stepGame(s,{commander:true});
    assert.equal(p.order.kind,'hold');
});
test('each map supports finite waves with a paused and restorable interval, ending on the final clear',()=>{
    for(const map of ['town','station','quayside','airfield','yanxi']){
        for(const [mode,total] of [['defense',6],['elimination',5]]){
            const s=mission(mode,map);
            for(let wave=1;wave<=total;wave++){
                assert.equal(s.mission.wave,wave);assert.ok(s.enemies.length>0&&s.enemies.length<=6);
                const deployed=[...s.enemies,...s.respawns].map(v=>v.type);
                assert.deepEqual(deployed,s.mission.lineups[wave-1]);
                do{
                    s.enemies=[];stepGame(s,{commander:true});
                    assert.ok(s.enemies.length<=s.roster.enemy.length);
                }while(s.enemies.length || s.respawns.length);
                if(wave===total)break;
                assert.equal(s.mode,'playing');
                assert.equal(s.mission.nextAt,s.time+8);
                pauseGame(s);const frozen=structuredClone(s);stepGame(s);
                assert.deepEqual(s,frozen);pauseGame(s);
                s.time=s.mission.nextAt-.025;stepGame(s,{commander:true});
                assert.equal(s.enemies.length,0);
                const checkpoint=structuredClone(s);
                stepGame(s,{commander:true});stepGame(checkpoint,{commander:true});
                assert.deepEqual(s,checkpoint);
            }
            assert.equal(s.mode,'won');
        }
    }
});
test('defense integrity falls only under exclusive enemy occupation and defeat can precede the last wave',()=>{
    const s=mission('defense'),[x0,z0,x1,z1]=s.objective.zone;
    const spot={x:(x0+x1)/2,z:(z0+z1)/2};
    Object.assign(s.enemies[0],spot);
    stepGame(s);assert.ok(s.mission.integrity<100);
    const remaining=s.mission.integrity;
    Object.assign(s.allies[0],{x:spot.x+3,z:spot.z});
    stepGame(s);assert.equal(s.mission.integrity,remaining);
    s.allies[0].x=x0-10;s.mission.integrity=.01;stepGame(s);
    assert.equal(s.mode,'lost');assert.equal(s.mission.integrity,0);
    const wiped=mission('elimination');[wiped.player,...wiped.allies].forEach(v=>v.hp=0);
    stepGame(wiped,{commander:true});assert.equal(wiped.mode,'lost');
});
