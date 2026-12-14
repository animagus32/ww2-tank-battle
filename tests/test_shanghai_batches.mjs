import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../runtime/vendor/fleet-three.mjs';
import {batchScenery} from '../lib/shanghai-batches.mjs';

function primitive(name='Mortar',baked=false){
    const material=new T.MeshStandardMaterial({name,side:T.DoubleSide,roughness:.779999971,vertexColors:baked});
    material.color.setRGB(.25,.5,.75);
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.BufferAttribute(new Uint16Array([1,2,3,4,5,6,7,8,9]),3));
    g.setAttribute('normal',new T.BufferAttribute(new Int8Array([0,127,0,0,-127,0,127,0,0]),3,true));
    if(baked)g.setAttribute('color',new T.BufferAttribute(new Uint8Array([
        255,153,102,255,0,0,0,255,255,255,255,255
    ]),4,true));
    g.setIndex([0,1,2]);
    const mesh=new T.Mesh(g,material);
    mesh.castShadow=true;mesh.receiveShadow=true;
    return mesh;
}

function landmark(map,name,...parts){
    const root=new T.Object3D(),group=new T.Group();
    root.name='GEO-'+name;
    group.position.set(-240,-4,-145);
    group.scale.setScalar(.009);
    group.add(...parts);root.add(group);map.add(root);
    return group;
}

test('scenery batches preserve quantization, baked light, material tints and local indices',()=>{
    const map=new T.Group(),a=primitive(),b=primitive('Granite',true);
    b.material.color.setRGB(.5,.75,1);
    const group=landmark(map,'Mill0',a,b);
    batchScenery(map);
    assert.equal(group.children.length,1);
    assert.equal(group.scale.x,.009);
    const {geometry:g,material:m}=group.children[0];
    assert.equal(m.vertexColors,true);
    assert.equal(m.color.getHex(),0xffffff);
    assert.deepEqual([...g.index.array],[0,1,2,3,4,5]);
    assert.ok(g.attributes.position.array instanceof Uint16Array);
    assert.ok(g.attributes.normal.array instanceof Int8Array);
    assert.equal(g.attributes.normal.getY(4),-1);
    assert.equal(g.attributes.position.getZ(5),9);
    assert.deepEqual([...g.attributes.color.array.slice(0,4)],[.25,.5,.75,1]);
    assert.deepEqual([...g.attributes.color.array.slice(12,16)],Array.from(Float32Array.of(.5,.45,.4,1)));
    assert.ok(group.children[0].castShadow&&group.children[0].receiveShadow);
});

test('landmarks keep independent pivots and hookable materials even after cutaway cloning',()=>{
    const map=new T.Group(),names=['Glass','Paper','Light','Road','Paving','Water'];
    const reserved=names.map(name=>primitive(name));
    const special=Array.from({length:5},()=>primitive());
    special[0].material.map=new T.CanvasTexture();
    special[1].material.transparent=true;
    special[2].material.roughness=.4;
    special[3].position.x=2;
    special[4].material.emissive.setHex(0xff0000);
    const arch=landmark(map,'Arch0',primitive(),primitive(),...reserved,...special);
    const hull=landmark(map,'Steamer1',primitive(),primitive());
    const other=landmark(map,'Shell0',primitive(),primitive());
    other.children[1].castShadow=false;
    batchScenery(map);
    assert.equal(arch.children.length,1+reserved.length+special.length);
    for(const part of [...reserved,...special])assert.equal(part.parent,arch);
    assert.equal(hull.children.length,1);
    assert.equal(other.children.length,2);
    assert.equal(map.getObjectByName('GEO-Arch0'),arch.parent);
    const part=arch.children[0];
    part.material=part.material.clone();
    part.material.opacity=.2;
    assert.equal(hull.children[0].material.opacity,1);
});
