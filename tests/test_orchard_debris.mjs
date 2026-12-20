import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Scene} from '../runtime/vendor/fleet-three.mjs';
import {boardOf} from '../lib/orchard-maps.mjs';
import {debrisLimit,spawnDebris,stepDebris} from '../lib/orchard-debris.mjs';
import {makeDebrisView} from '../lib/orchard-debris-view.mjs';

function match(){
    return {mode:'playing',map:'town',time:0,seed:17,fx:{seed:42},scenery:{}};
}
const burst={x:-50,y:6,z:6.5,angle:.7,power:1,major:true};

test('falling debris replays from a checkpoint, settles on town terrain and moves again on contact',()=>{
    const s=match();
    spawnDebris(s,{...burst,kind:'metal'});
    for(let i=0;i<40;i++)stepDebris(s,1/60);
    s.mode='paused';
    const saved=structuredClone(s);
    stepDebris(s,1/60);
    assert.deepEqual(s,saved);

    const ground=boardOf(s).terrainHeight;
    for(const state of [s,saved]){
        state.mode='playing';
        spawnDebris(state,{...burst,kind:'wood'});
        let bounced=false;
        const first=state.scenery.debris[0];
        for(let i=0;i<420;i++){
            const falling=first.vy<0;
            stepDebris(state,1/60);
            if(falling&&first.vy>0)bounced=true;
        }
        assert.ok(bounced);
        for(const p of state.scenery.debris){
            assert.ok(p.asleep);
            assert.equal(p.y,ground(p.x,p.z)+p.height*.5);
        }
    }
    assert.deepEqual(s,saved);
    assert.equal(s.seed,17);
    assert.equal(s.fx.seed,42);
    const piece=s.scenery.debris[0];
    s.player={type:'sherman',x:piece.x,z:piece.z,speed:5,angle:1};
    const vehicle={...s.player};
    stepDebris(s,1/60);
    assert.ok(!piece.asleep&&piece.vy>0);
    assert.deepEqual(s.player,vehicle);
});

test('collapses reuse bounded per-material instances and leave no stale fragments on restart',()=>{
    const s=match(),scene=new Scene(),view=makeDebrisView(scene);
    const kinds=['wood','stone','brick','roof','glass','earth','metal','hatch'];
    for(let i=0;i<2;i++)for(const kind of kinds)spawnDebris(s,{...burst,kind});
    assert.equal(s.scenery.debris.length,debrisLimit);
    view.update(s,s.time);
    const batches=[];
    scene.traverse(obj=>{if(obj.isInstancedMesh)batches.push(obj);});
    assert.equal(batches.length,kinds.length);
    assert.equal(batches.reduce((sum,b)=>sum+b.count,0),debrisLimit);
    assert.ok(batches.every(b=>b.instanceMatrix.array.every(Number.isFinite)));
    view.update(s,s.time,80);
    assert.equal(batches.reduce((sum,b)=>sum+b.count,0),80);
    assert.equal(s.scenery.debris.length,debrisLimit);
    view.clear();
    assert.ok(batches.every(b=>b.count===0));
    view.update(s,s.time);
    assert.ok(batches.every(b=>b.count>0));
    for(let i=0;i<37*60;i++)stepDebris(s,1/60);
    view.update(s,s.time);
    assert.equal(s.scenery.debris.length,0);
    assert.ok(batches.every(b=>b.count===0));
});

test('two heavy fragments exchange momentum and replay the same deflection',()=>{
    const s=match();
    for(const side of [-1,1]){
        spawnDebris(s,{...burst,kind:'panel'});
        Object.assign(s.scenery.debris.at(-1),{x:-50+.28*side,y:8,z:6,vx:-5*side,vy:0,vz:0});
    }
    const retry=structuredClone(s);
    stepDebris(s,1/60);
    stepDebris(retry,1/60);
    const [a,b]=s.scenery.debris;
    assert.ok(a.vx<0&&b.vx>0);
    assert.ok(Math.abs(a.vx+b.vx)<1e-6);
    assert.deepEqual(s,retry);
});

test('retired fragments can be reused without retaining sleep, momentum or a previous material across retries',()=>{
    const s=match();
    spawnDebris(s,{...burst,kind:'wood'});
    const old=new Set(s.scenery.debris);
    for(const part of old)Object.assign(part,{life:.001,asleep:true,vy:-111,kickDelay:55});
    stepDebris(s,1/60);
    assert.equal(s.scenery.debris.length,0);
    const checkpoint=structuredClone(s);
    for(const game of [s,checkpoint]){
        spawnDebris(game,{...burst,kind:'case'});
        spawnDebris(game,{...burst,kind:'panel'});
        stepDebris(game,1/60);
    }
    assert.deepEqual(s.scenery.debris.map(p=>p.kind),['case','case','case','panel']);
    assert.ok(s.scenery.debris.every(p=>old.has(p)&&!p.asleep));
    assert.deepEqual(s,checkpoint);
});
