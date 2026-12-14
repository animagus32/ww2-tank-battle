import test from 'node:test';
import assert from 'node:assert/strict';
import {unitsInBox,sectorName} from '../lib/shanghai-team.mjs';
import {createGame} from '../lib/shanghai-sim.mjs';

test('command selection uses the vehicle marker projection in both drag directions',()=>{
    const {slots}=createGame('conquest');
    const project=(x,y,z)=>({x:100+x,y:100+z,visible:y===1.45});
    const a=project(slots[0].x,1.45,slots[0].z);
    const b=project(slots[1].x,1.45,slots[1].z);
    for(const [start,end] of [[a,b],[b,a]]){
        assert.deepEqual(unitsInBox(slots,project,start,end),[0,1]);
    }
    assert.deepEqual(unitsInBox(slots,project,{x:0,y:0},{x:1,y:1}),[]);
});

test('box selection ignores a projected vehicle behind the camera and a vacant seat',()=>{
    const {slots}=createGame('conquest');
    slots[0].type=null;
    const project=x=>({x:75,y:55,visible:x!==slots[2].x});
    assert.deepEqual(unitsInBox(slots,project,{x:100,y:100},{x:0,y:0}),[1]);
});

test('the four command buttons name every simulated control point in both languages',()=>{
    const {sectors}=createGame('conquest');
    assert.deepEqual(sectors.map(p=>sectorName(p.id,zh=>zh)),['菜市场','铁桥广场','纺织厂','码头']);
    assert.deepEqual(sectors.map(p=>sectorName(p.id,(_,en)=>en)),['Market','Bridge','Mill','Docks']);
});
