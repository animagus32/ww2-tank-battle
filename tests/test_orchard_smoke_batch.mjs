import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../runtime/vendor/fleet-three.mjs';
import {makeSmokeBatch} from '../lib/orchard-smoke-batch.mjs';

test('puffs sort far to near in one draw and flashes use a separate additive pass',()=>{
    const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,1,.1,120);
    camera.position.set(0,3,5);camera.updateMatrixWorld();
    const fx=makeSmokeBatch(scene,camera,8);
    const puff=(type,z,alpha=1,x=0)=>fx.add(type,0,x,3,z,2,1,0,alpha);
    puff('earth',8);puff('smoke',0,0);puff('wash',-5,1,30);
    fx.flush();
    assert.equal(scene.children.length,0);
    puff('wake',0);puff('soot',-6);puff('smoke',-3,.5);puff('flash',0);
    fx.flush();
    assert.equal(scene.children.length,2);
    const clouds=scene.getObjectByName('Battlefield smoke');
    const flash=scene.getObjectByName('Muzzle flashes');
    assert.equal(flash.material.blending,T.AdditiveBlending);
    assert.equal(flash.geometry.drawRange.count,6);
    const g=clouds.geometry;
    assert.equal(g.drawRange.count,18);
    assert.deepEqual([0,6,12].map(i=>g.attributes.position.getZ(g.index.getX(i))),[-11,-8,-5]);
    assert.equal(g.attributes.color.getW(8),.5);
    assert.equal(g.attributes.position.updateRanges[0].count,36);
    fx.flush();
    assert.equal(clouds.visible,false);
    assert.equal(flash.visible,false);
    for(let i=0;i<50;i++)puff('flash',1);
    fx.flush();
    assert.equal(scene.children.length,2);
    assert.equal(flash.geometry.drawRange.count,8*6);
});

test('prepare creates both smoke layers early and warm samples reuse them',()=>{
    const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,1,.1,120);
    const fx=makeSmokeBatch(scene,camera,8);
    fx.prepare();
    assert.equal(scene.children.length,2);
    const smoke=scene.getObjectByName('Battlefield smoke'),flash=scene.getObjectByName('Muzzle flashes');
    assert.ok(smoke&&flash&&smoke.visible===false&&flash.visible===false);
    const sample=new T.Group();
    fx.warm(sample);
    assert.equal(sample.children.length,2);
    assert.equal(sample.children[0].geometry,smoke.geometry);
    assert.equal(sample.children[0].material,smoke.material);
    assert.equal(sample.children[1].geometry,flash.geometry);
    assert.equal(sample.children[1].material,flash.material);
});

test('an off-centre view clips smoke using the actual camera and keeps edge overlap',()=>{
    const scene=new T.Scene(),camera=new T.PerspectiveCamera(90,1,.1,40);
    camera.setViewOffset(200,100,100,0,100,100);
    camera.updateMatrixWorld();
    const fx=makeSmokeBatch(scene,camera,8);
    for(const x of [-12,-.2,8,32])fx.add('wake',2,x,0,-10,2,1,.2,.8,0xaabbcc);
    fx.flush();
    const {geometry}=scene.getObjectByName('Battlefield smoke');
    assert.equal(geometry.drawRange.count,12);
    const pos=geometry.attributes.position;
    assert.ok(pos.array.slice(0,24).every(Number.isFinite));
});
