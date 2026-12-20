import test from 'node:test';
import assert from 'node:assert/strict';
import {beginGame,createGame,pauseGame,rosterPresets,stepGame} from '../lib/orchard-game.mjs';
import {applyOrder} from '../lib/orchard-orders.mjs';

function mission(mode,map='town'){
    const s=createGame(11,rosterPresets.scoutPatrol,'normal',map,mode);
    beginGame(s);
    return s;
}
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
    for(const map of ['town','station','quayside','windmill','airfield','yanxi']){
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
