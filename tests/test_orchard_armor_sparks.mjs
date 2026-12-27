import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../runtime/vendor/fleet-three.mjs';
import {makeArmorSparks} from '../lib/orchard-armor-sparks.mjs';
import {makeImpacts} from '../lib/orchard-impacts.mjs';

const origin=new T.Vector3(2,3,4),normal=new T.Vector3(0,0,1);
const event={id:10,shotId:34,kind:'ricochet',time:3,x:2,y:3,z:4,angle:Math.PI/2,outX:.8,outY:.6,outZ:0};
function sample(geometry){
    const count=geometry.drawRange.count/6;
    return Object.values(geometry.attributes).map(a=>a.array.slice(0,count*4*a.itemSize));
}
function near(a,b){assert.ok(Math.abs(a-b)<1e-5,`${a} differs from ${b}`);}

test('impact warm samples cover every fragment batch, glow rim and armour spark program',()=>{
    const scene=new T.Scene(),fx=makeImpacts(scene,null),sample=new T.Group();
    fx.prepare({initTexture(){}},sample);
    const instanced=sample.children.filter(c=>c.isInstancedMesh);
    assert.equal(instanced.length,6);
    assert.ok(instanced.every(m=>m.count===1&&m.material&&m.instanceMatrix));
    assert.ok(sample.children.some(m=>m.isMesh&&m.material.isShaderMaterial));
    const glow=sample.children.find(m=>m.isMesh&&m.material.transparent&&m.material.blending===T.AdditiveBlending&&m.material.isMeshBasicMaterial);
    assert.ok(glow&&glow.material.toneMapped===false);
    // The four decal variants stay separate samples.
    const decals=sample.children.filter(m=>m.isMesh&&!m.isInstancedMesh&&m.material.isMeshBasicMaterial&&m.material!==glow.material);
    assert.equal(decals.length,4);
});

test('only targeted environmental damage makes armour sparks without a shell ID',()=>{
    const scene=new T.Scene(),fx=makeImpacts(scene,null);
    const impact={id:9,time:0,kind:'hit',x:2,y:2,z:4,angle:0,face:'top'};
    const mesh=scene.getObjectByName('Armor sparks');
    fx.burst(impact,null,0);
    fx.update(.06);
    assert.equal(mesh.visible,false);
    const roof={...impact,targetId:0,targetType:'t34'};
    assert.deepEqual(fx.burst(roof,null,0),roof);
    fx.update(.06);
    assert.ok(mesh.visible&&mesh.geometry.drawRange.count>0);
    fx.clear();
    assert.equal(mesh.visible,false);
});

test('hull contact sends a brief speed-scaled fan along both sides of the seam, without shell damage effects',()=>{
    const collision=Object.freeze({id:12,kind:'collision',time:3,x:2,y:1,z:4,angle:.61,strength:1});
    const c=Math.cos(collision.angle),s=Math.sin(collision.angle);
    const scene=new T.Scene(),fx=makeImpacts(scene,null);
    const mesh=scene.getObjectByName('Armor sparks'),geo=mesh.geometry;
    const {position}=geo.attributes;
    fx.burst(collision,null,0);
    fx.update(3);
    const count=geo.drawRange.count/6;
    assert.ok(count>2&&count<24);
    near(position.getX(0),collision.x);
    near(position.getY(0),collision.y);
    near(position.getZ(0),collision.z);
    fx.update(3.1);
    const frame=sample(geo),directions=new Set();
    for(let i=0;i<geo.drawRange.count/6;i++){
        const dx=position.getX(i*4)-collision.x,dz=position.getZ(i*4)-collision.z;
        const tangent=dz*c-dx*s;
        assert.ok(Math.abs(dx*c+dz*s)<Math.abs(tangent)*.13);
        directions.add(Math.sign(tangent));
    }
    assert.equal(directions.size,2);
    assert.deepEqual(scene.children,[mesh]);
    fx.update(3.14);fx.update(3.1);
    assert.deepEqual(sample(geo),frame);
    fx.update(3.4);
    assert.equal(mesh.visible,false);
    fx.burst({...collision,strength:.1},null,0);
    fx.update(3.02);
    assert.ok(geo.drawRange.count>0&&geo.drawRange.count/6<count);
    fx.clear();

    const reducedScene=new T.Scene(),reduced=makeImpacts(reducedScene,null,{reducedMotion:true});
    reduced.burst(collision,null,0);
    reduced.update(3.02);
    const quiet=reducedScene.getObjectByName('Armor sparks').geometry;
    assert.ok(quiet.drawRange.count/6>=2&&quiet.drawRange.count/6<count);
    for(let i=0;i<quiet.drawRange.count/6;i++)assert.ok(quiet.attributes.heat.getX(i*4)>0);
});

test('ricochet leader uses full reflected velocity, gravity and the battle clock',()=>{
    const scene=new T.Scene(),fx=makeArmorSparks(scene);
    const mesh=scene.children[0],geo=mesh.geometry;
    const {position,travel,heat}=geo.attributes;
    fx.burst(event,origin,normal,0,1);
    fx.update(2.99);
    assert.equal(mesh.visible,false);
    fx.update(3.04);
    assert.ok(mesh.visible);
    assert.ok(heat.getX(geo.drawRange.count/6*4-1)<0); // one contact flash
    const at40ms=sample(geo),earlyHeat=heat.getY(0);
    fx.update(3.04);
    assert.deepEqual(sample(geo),at40ms);
    fx.update(3.15);
    const t=.15,speed=26;
    near(position.getX(0),origin.x+speed*.8*t);
    near(position.getY(0),origin.y+speed*.6*t-.5*9.81*t*t);
    near(position.getZ(0),origin.z);
    assert.ok(heat.getY(0)<earlyHeat);
    const dt=travel.getX(0)/(.8*speed);
    near(travel.getY(0),dt*(speed*.6-9.81*(t-.5*dt)));
    for(let i=0;i<geo.drawRange.count/6;i++)assert.ok(heat.getX(i*4)>0);
    fx.update(3.04);
    assert.deepEqual(sample(geo),at40ms);
    fx.update(4);
    assert.equal(mesh.visible,false);
    assert.equal(geo.drawRange.count,0);
    fx.burst(event,origin,normal,0,1);
    fx.update(3.04);
    assert.deepEqual(sample(geo),at40ms);
});

test('each burst shares a bounded batch, with no contact flash in reduced motion',()=>{
    for(const reduced of [false,true]){
        const scene=new T.Scene(),fx=makeArmorSparks(scene,reduced);
        const mesh=scene.children[0],geo=mesh.geometry,{position,heat}=geo.attributes;
        for(const kind of ['hit','nonpen','wreck','detonate','ricochet']){
            fx.burst({...event,kind},origin,normal,0,1);
            fx.update(3.05);
            const quads=geo.drawRange.count/6;
            assert.ok(quads>2&&quads<=(reduced?8:28));
            for(let i=0;i<quads;i++){
                if(reduced)assert.ok(heat.getX(i*4)>0);
                if(kind==='nonpen')assert.ok(position.getZ(i*4)>=origin.z);
            }
            fx.clear();
        }
        for(let i=0;i<150;i++){
            fx.burst({...event,id:i,kind:'wreck'},origin,normal,0,1);
        }
        fx.update(3.03);
        assert.equal(scene.children.length,1);
        assert.equal(geo.drawRange.count,(reduced?48:192)*6);
        assert.ok(sample(geo).every(array=>array.every(Number.isFinite)));
        fx.clear();
        fx.update(3.06);
        assert.equal(geo.drawRange.count,0);
        assert.equal(mesh.visible,false);
    }
});

test('turret scars, spark origin and cooling metal agree on the visible rotated surface',()=>{
    const scene=new T.Scene(),fx=makeImpacts(scene,null);
    const group=new T.Group(),vehicle=new T.Group(),body=new T.Group(),turret=new T.Group();
    scene.add(group);group.add(vehicle);vehicle.add(body);body.add(turret);
    const panel=new T.Mesh(new T.PlaneGeometry(3,3),new T.MeshBasicMaterial());
    const hidden=panel.clone(),hull=panel.clone();
    hidden.position.z=.8;
    hidden.visible=false;
    hull.position.z=.5;
    turret.add(panel,hidden);body.add(hull);
    group.position.copy(origin);
    turret.rotation.y=Math.PI/2;
    body.rotation.y=-Math.PI/2;
    group.rotation.y=Math.PI/2;
    fx.burst({...event,kind:'hit',angle:0,part:'turret',face:'right',x:2.25},{group,vehicle,body,turret},0);
    fx.update(3);
    scene.updateMatrixWorld(true);
    const decal=turret.children.find(m=>m.userData.scar);
    assert.ok(decal);
    const glow=decal.children[0],p=new T.Vector3(),n=new T.Vector3(),normal3=new T.Vector3();
    const sparkPos=scene.getObjectByName('Armor sparks').geometry.attributes.position;
    near(sparkPos.getX(0),origin.x+.018);
    near(decal.getWorldPosition(p).x,sparkPos.getX(0));
    for(const angle of [0,.2,2.6]){
        turret.rotation.y=angle;
        scene.updateMatrixWorld(true);
        panel.getWorldDirection(n);
        near(n.dot(decal.getWorldDirection(normal3)),1);
        near(n.dot(glow.getWorldDirection(normal3)),1);
        near(glow.getWorldPosition(p).distanceTo(origin),.022);
    }
    fx.update(3.8);
    assert.ok(glow.visible&&glow.material.opacity<1&&glow.material.color.g<1);
    fx.update(4.5);
    assert.equal(glow.parent,null);
    assert.equal(decal.parent,turret);
    fx.clear();
    assert.equal(decal.parent,null);
});

test('simultaneous impacts share a bounded fragment draw and reset with the battle',()=>{
    const scene=new T.Scene(),fx=makeImpacts(scene,null);
    const hit={...event,kind:'hit',targetId:1,targetType:'t34'};
    for(let id=0;id<180;id++)fx.burst({...hit,id},null,0);
    fx.update(3.05);
    const batches=scene.children.filter(mesh=>mesh.isInstancedMesh);
    assert.equal(batches.length,1);
    const [batch]=batches;
    assert.ok(batch.visible&&batch.count>100&&batch.count<=batch.instanceMatrix.count);
    const poses=batch.instanceMatrix.array.slice(0,batch.count*16);
    assert.ok(poses.every(Number.isFinite));
    fx.update(3.05);
    assert.deepEqual(batch.instanceMatrix.array.slice(0,batch.count*16),poses);
    fx.update(4);
    assert.equal(batch.visible,false);
    fx.burst(hit,null,0);fx.update(3.05);
    assert.ok(batch.visible&&batch.count>0);
    fx.clear();
    assert.equal(batch.count,0);
    assert.equal(batch.visible,false);
});

test('stone scars probe only visible chunks in reach, including rotated walls and the deck below',()=>{
    const scene=new T.Scene(),land=new T.Group(),fx=makeImpacts(scene,land);
    const wall=new T.Mesh(new T.PlaneGeometry(8,8),new T.MeshBasicMaterial());
    wall.geometry.computeBoundingBox();
    wall.geometry.computeBoundingBox=()=>assert.fail('retain the existing chunk bounds');
    wall.rotation.y=Math.PI/2;
    wall.position.copy(origin);
    const distant=wall.clone(),detail=wall.clone(),hidden=wall.clone(),group=new T.Group();
    distant.position.x-=8;
    detail.userData.fineDetail=true;
    group.visible=false;group.add(hidden);
    for(const ignored of [distant,detail,hidden])ignored.raycast=()=>assert.fail('unrelated mesh tested');
    land.add(wall,distant,detail,group);land.updateMatrixWorld(true);
    const hit={...event,kind:'stone',angle:0};
    const scar=()=>scene.children.find(o=>o.geometry?.type==='PlaneGeometry');
    fx.burst(hit,null,0);
    near(scar().position.x,origin.x+.02);
    near(scar().position.y,origin.y);
    fx.clear();
    const deck=new T.InstancedMesh(wall.geometry,wall.material,1);
    deck.setMatrixAt(0,new T.Matrix4().makeRotationX(-Math.PI/2).setPosition(50,2,20));
    deck.computeBoundingBox();
    fx.setLand(deck);
    fx.burst({...hit,x:50,y:3,z:20},null,0);
    near(scar().position.y,2.02);
    near(scar().position.z,20);
    fx.clear();
    fx.burst({...hit,x:50,y:3,z:20},null,0,{skipWallDecal:true});
    assert.equal(scar(),undefined);
});

test('a replay can restore a projected scar on a replacement rig without a second burst',()=>{
    const scene=new T.Scene(),fx=makeImpacts(scene,null);
    function rig(){
        const group=new T.Group(),vehicle=new T.Group(),body=new T.Group();
        group.add(vehicle);vehicle.add(body);
        body.add(new T.Mesh(new T.PlaneGeometry(6,6),new T.MeshBasicMaterial()));
        group.position.copy(origin);
        scene.add(group);
        return {group,vehicle,body};
    }
    const projection={},hit={...event,kind:'hit',part:'hull'};
    const first=fx.burst(hit,rig(),0,{projection});
    assert.equal(projection.hostKey,'body');
    fx.clear();
    const next=rig();
    next.body.children[0].raycast=()=>assert.fail('a cached projection must skip mesh intersection');
    assert.deepEqual(fx.burst(hit,next,0,{projection,markOnly:true}),first);
    fx.update(3.02);
    const scar=next.body.children.find(m=>m.userData.scar);
    assert.ok(scar);
    assert.equal(scar.children.length,0);
    assert.equal(scene.getObjectByName('Armor sparks').visible,false);
    assert.ok(!scene.children.some(m=>m.isInstancedMesh&&m.visible));
});
