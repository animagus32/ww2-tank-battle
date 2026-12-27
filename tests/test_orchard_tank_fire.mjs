import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../runtime/vendor/fleet-three.mjs';
import {makeTankFire,makeTurretThrow} from '../lib/orchard-tank-fire.mjs';
import {wreckLife} from '../lib/orchard-game.mjs';
import vehicles from '../lib/orchard-vehicles.json' with {type:'json'};

const spec=vehicles.panzer4;
const v={id:1,x:0,z:0,angle:Math.PI/2,gun:Math.PI/2,wreckAngle:Math.PI,destroyed:2,detonated:true};

function fixture(reduced=false){
    const scene=new T.Scene(),camera=new T.PerspectiveCamera();
    const fx=makeTankFire(scene,reduced);
    const lamp=scene.children.find(x=>x.isPointLight),mesh=scene.children.find(x=>x.isMesh);
    camera.position.z=22;
    camera.updateMatrixWorld();
    return {fx,lamp,mesh,camera};
}

test('warming the fire shader reuses the live batch and emits no damage or light',()=>{
    const {fx,mesh,lamp,camera}=fixture(),sample=new T.Group();
    fx.warm(sample);
    assert.equal(sample.children.length,1);
    assert.equal(sample.children[0].geometry,mesh.geometry);
    assert.equal(sample.children[0].material,mesh.material);
    fx.begin(camera,.1,false);
    fx.end(new Set());
    assert.equal(mesh.visible,false);
    assert.equal(lamp.intensity,0);
});

test('wreck smoke follows the lifetime of physical cover',()=>{
    const {fx,mesh,camera,lamp}=fixture();
    function draw(age){
        fx.begin(camera,age+v.destroyed,false);
        fx.wreck(v,spec,0,wreckLife);
        fx.end(new Set());
        const g=mesh.geometry,n=g.drawRange.count;
        if(!mesh.visible){
            assert.equal(lamp.intensity,0);
            return null;
        }
        const snapshot=[g.index.array.slice(0,n),lamp.intensity];
        for(const a of Object.values(g.attributes)){
            const active=a.array.slice(0,n/6*4*a.itemSize);
            assert.ok(active.every(Number.isFinite));
            snapshot.push(active);
        }
        return snapshot;
    }
    assert.equal(draw(-.1),null);
    const burn=draw(.42);
    assert.ok(lamp.intensity>0);
    assert.ok(draw(wreckLife-.3));
    assert.ok(lamp.intensity<burn[1]);
    assert.equal(draw(wreckLife),null);
    assert.deepEqual(draw(.42),burn);
    fx.clear();
    assert.equal(mesh.visible,false);
    assert.equal(lamp.intensity,0);
});

test('hidden targets, reduced motion, resets and concurrent kills respect the effect budget',()=>{
    for(const reduced of [true,false]){
        const {fx,mesh,camera,lamp}=fixture(reduced);
        fx.strike({time:0,x:0,y:1,z:0,angle:0,kind:'hit',targetId:1,id:3},1);
        fx.begin(camera,.03,false);
        fx.end(new Set([1]));
        assert.ok(!mesh.visible&&lamp.intensity===0);
        fx.begin(camera,.06,false);
        fx.end(new Set());
        assert.ok(mesh.visible);
        assert.equal(lamp.intensity===0,reduced);
        fx.begin(camera,2.21,false);
        for(let i=0;i<36;i++)fx.wreck({...v,id:i},spec,0,wreckLife);
        fx.end(new Set());
        assert.ok(mesh.geometry.drawRange.count<=mesh.geometry.index.count);
        fx.clear();
        fx.begin(camera,.06,false);
        fx.end(new Set());
        assert.equal(mesh.visible,false);
    }
});

test('a ground-level turret pivot rotates about the housing and settles on its side on the ground',()=>{
    const group=new T.Group(),turret=new T.Group(),body=new T.Group();
    group.rotation.y=-v.angle;body.rotation.x=.055;
    group.add(body);body.add(turret);
    turret.position.x=spec.mount;
    const panel=new T.Mesh(new T.CylinderGeometry(1,1,.8,16),new T.MeshBasicMaterial());
    panel.position.y=(spec.upperHull+spec.top)*.5;
    turret.add(panel);
    const rig={group,turret,turretHome:{pos:turret.position.clone()},spec};
    const flight=makeTurretThrow(rig,v,{terrainHeight:()=>0});
    const bottom=age=>{
        flight.update(age);
        group.updateMatrixWorld(true);
        return new T.Box3().setFromObject(turret,true).min.y;
    };
    assert.ok(bottom(.85)>3.5);
    assert.ok(Math.abs(bottom(flight.landing.time))<1e-5);
    assert.ok(bottom(flight.landing.time+.2)>0);
    assert.ok(Math.abs(bottom(4))<1e-5);
    assert.ok(Math.abs(bottom(14))<1e-5);
});
