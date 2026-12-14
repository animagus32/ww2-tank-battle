import {test} from 'node:test';
import assert from 'node:assert/strict';
import {BLOCKS,PROPS,LIMITS,REPAIRS,canDrive,clearLine,moveUnit,route} from '../lib/shanghai-field.mjs';

const lanes=[-26,0,26];
const barricades=()=>lanes.map(x=>({x,z:4,hp:100}));

function follow(start,goal,walls){
    const path=route(start,goal,walls);
    assert.deepEqual(path,route(start,goal,walls));
    assert.deepEqual(path.at(-1),{x:goal.x,z:goal.z});
    const unit={x:start.x,z:start.z};
    for(const point of path){
        const dx=point.x-unit.x,dz=point.z-unit.z;
        const ticks=Math.ceil(Math.hypot(dx,dz)/.2);
        for(let i=0;i<ticks;i++){
            moveUnit(unit,dx/ticks,dz/ticks,walls);
            assert.ok(canDrive(unit.x,unit.z,walls));
        }
        assert.ok(Math.hypot(unit.x-point.x,unit.z-point.z)<1e-7);
    }
    return path;
}

test('all six entry files connect to all six repair areas and the quay',()=>{
    const walls=barricades();
    assert.equal(REPAIRS.length,6);
    for(const lane of lanes)for(const offset of [-2.2,2.2]){
        const start={x:lane+offset,z:-58};
        assert.ok(canDrive(start.x,start.z,walls));
        for(const repair of REPAIRS)follow(start,repair,walls);
        follow(start,{x:lane,z:36},walls);
    }
    for(const z of [-26,0,35]){
        assert.equal(follow({x:-26,z},{x:26,z},walls).length,1);
    }
});

test('both shoulders bypass a live wall and collapse opens its center',()=>{
    const walls=barricades();
    for(const wall of walls){
        const start={x:wall.x,z:-5},end={x:wall.x,z:15};
        assert.ok(clearLine(start,end));
        assert.ok(follow(start,end,walls).length>1);
        for(const x of [wall.x-5,wall.x+5]){
            assert.equal(follow({x,z:-5},{x,z:15},walls).length,1);
        }
        const unit={...start};
        moveUnit(unit,0,20,walls);
        assert.ok(unit.z>1&&unit.z<2);
        wall.hp=0;
        assert.equal(follow(start,end,walls).length,1);
        moveUnit(unit,0,10,walls);
        assert.ok(unit.z>11);
    }
});

test('buildings and the tram block sight and travel, including long moves',()=>{
    for(const {x1,x2,z1,z2} of BLOCKS){
        const z=(z1+z2)/2;
        const start={x:x1-5,z},end={x:x2+5,z};
        assert.equal(clearLine(start,end),false);
        assert.equal(clearLine(end,start),false);
        assert.deepEqual(route(start,{x:(x1+x2)/2,z}),[]);
        if(!canDrive(start.x,z)||!canDrive(end.x,z))continue;
        const unit={...start};
        moveUnit(unit,end.x-start.x,0);
        assert.ok(unit.x<x1&&canDrive(unit.x,unit.z));
        assert.ok(follow(start,end).length>1);
    }
    assert.equal(canDrive(6,8),true); // just outside the round corner
    assert.equal(canDrive(6,8.2),false);
    assert.ok(clearLine({x:0,z:-55},{x:0,z:36}));
    assert.ok(!clearLine({x:13,z:-34},{x:13,z:-27}));
});

test('manual movement slides along a facade and stays within field limits',()=>{
    const unit={x:3,z:12};
    moveUnit(unit,9,8);
    assert.ok(unit.x>5&&unit.x<6);
    assert.ok(Math.abs(unit.z-20)<1e-7);
    moveUnit(unit,0,100);
    assert.ok(unit.z>39&&unit.z<42);
    moveUnit(unit,100,0);
    assert.equal(unit.x,LIMITS.x2);
    moveUnit(unit,0,-200);
    assert.equal(unit.z,LIMITS.z1);
    const longSlide={x:0,z:12};
    moveUnit(longSlide,30,50);
    assert.ok(longSlide.z<42);
    assert.ok(canDrive(longSlide.x,longSlide.z));
    for(const {x,z} of [{x:8,z:45},{x:-37,z:4},{x:NaN,z:0},{x:0,z:Infinity}]){
        assert.equal(canDrive(x,z),false);
        assert.deepEqual(route(unit,{x,z}),[]);
    }
});

test('cross the creek by road from the market to either factory aisle and the eastern quay',()=>{
    const walls=[...barricades(),...structuredClone(PROPS)];
    const entry={x:54,z:5};
    for(const x of [-60,-25,23,49,75]){
        const path=follow(entry,{x,z:x<0?140:84},walls);
        assert.ok(path.length>1);
    }
    const bridge={x:0,z:35};
    moveUnit(bridge,0,53,walls);
    assert.equal(bridge.z,88);
    const barricade=walls.find(w=>w.kind==='brick');
    assert.equal(canDrive(barricade.x,barricade.z,walls),false);
    barricade.hp=0;
    follow(entry,barricade,walls);
});
