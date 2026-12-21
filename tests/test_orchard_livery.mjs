import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Group, MeshStandardMaterial} from '../runtime/vendor/fleet-three.mjs';
import vehicles from '../lib/orchard-vehicles.json' with {type:'json'};
import {garageRows,liveries,paintedMaterial,paintVehicle} from '../lib/orchard-livery.mjs';
import {syncVehiclePaint} from '../lib/orchard-render.mjs';

function uniforms(material) {
    const shader={uniforms:{},fragmentShader:'#include <color_fragment>\n#include <roughnessmap_fragment>'};
    material.onBeforeCompile(shader);
    return shader.uniforms;
}

test('every motor pool model has paintable surfaces in its actual GLB',async()=>{
    assert.deepEqual(new Set(garageRows),new Set(Object.values(vehicles).map(v=>v.faction)));
    for(const [type,{faction}] of Object.entries(vehicles)){
        const bytes=await readFile(new URL('../runtime/bocage/tanks/'+type+'.glb',import.meta.url));
        const glb=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
        const materials=glb.materials.map(({name})=>new MeshStandardMaterial({name}));
        const painted=materials.map(m=>paintedMaterial(m,type,faction));
        assert.ok(painted.some((m,i)=>m!==materials[i]),type);
        for(const [i,m] of materials.entries()){
            if(/rubber|glass|french |ivory|track|greased steel/i.test(m.name))assert.equal(painted[i],m);
            if(m!==painted[i])assert.equal(uniforms(painted[i]).uPaintColor.value.getHex(),liveries[faction]);
        }
    }
});

test('the same texture atlas can supply rolling tracks and two opposing liveries',()=>{
    const base=new MeshStandardMaterial({name:'lambert1_1001'});
    const belt={isMesh:true,morphTargetInfluences:[0],material:base};
    const body={isMesh:true,material:base};
    paintVehicle({traverse:visit=>[body,belt].forEach(visit)},'pershing','us');
    assert.equal(belt.material,base);
    assert.equal(body.material,paintedMaterial(base,'pershing','us'));
    const other=paintedMaterial(base,'pershing','de');
    assert.notEqual(body.material,other);
    assert.equal(uniforms(body.material).uPaintColor.value.getHex(),liveries.us);
    assert.equal(uniforms(other).uPaintColor.value.getHex(),liveries.de);
    assert.equal(uniforms(base).uPaintColor,undefined);
});

test('reassigning a vehicle refreshes the livery',()=>{
    const base=new MeshStandardMaterial({name:'hull_001'});
    const rig={vehicle:new Group(),body:new Group(),spec:vehicles.panzer4,panels:[{mesh:{},base}]};
    const state={roster:{friendlyFaction:'us',mixed:true}};
    const v={type:'panzer4',friendly:false};
    for(const [friendly,faction] of [[false,'de'],[true,'us'],[false,'de']]){
        v.friendly=friendly;
        syncVehiclePaint(rig,v,state.roster);
        const finish=uniforms(rig.panels[0].mesh.material);
        assert.equal(finish.uPaintColor.value.getHex(),liveries[faction]);
    }
});

test('Panhard camouflage survives the French finish and takes other platoon colours',()=>{
    const panel=new MeshStandardMaterial({name:'main'});
    const home=uniforms(paintedMaterial(panel,'panhard178','fr'));
    const other=uniforms(paintedMaterial(panel,'panhard178','us'));
    assert.ok(home.uPaintMix.value<.5);
    assert.equal(other.uPaintMix.value,.96);
    assert.equal(other.uPaintColor.value.getHex(),liveries.us);
});
