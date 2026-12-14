import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {crossings} from '../lib/shanghai-crossings.mjs';
import {
    BRIDGES,PIERS,PROPS,SECTORS,canDrive,clearLine,makeConquestWalls,moveUnit,route,terrainFor
} from '../lib/shanghai-field.mjs';

const legacy=PROPS.concat([-21.45,4.55,21.45].map(x=>({x,z:4,hp:100})));
const open=makeConquestWalls(legacy);
function direct(start,end){
    for(const [a,b] of [[start,end],[end,start]]){
        assert.deepEqual(route(a,b,open),[b]);
        assert.ok(clearLine(a,b,open));
        const vehicle={...a};
        moveUnit(vehicle,b.x-a.x,b.z-a.z,open);
        assert.deepEqual(vehicle,b);
    }
}

test('only conquest opens the two side spans, with solid banks between all three',()=>{
    assert.deepEqual(BRIDGES.map(b=>b.id),['west','central','east']);
    for(const {id,x,width} of BRIDGES){
        for(const offset of [0,-2.6,2.6])direct({x:x+offset,z:35},{x:x+offset,z:85});
        assert.equal(canDrive(x,55,legacy),id==='central');
        for(const sign of [-1,1])assert.equal(canDrive(x+sign*width/2,55,open),false);
    }
    for(const x of [-85,-26,26,85]){
        assert.equal(canDrive(x,55,open),false);
        assert.ok(clearLine({x,z:36},{x,z:85},open));
    }
    assert.equal(terrainFor(legacy).creek.length,2);
    assert.equal(terrainFor(open).creek.length,4);
});

test('new cross streets connect both northern gates, the factory floor and the goods yard',()=>{
    for(const [x,z,u,v] of [
        [-86,-6,-64,-6],[-64,-6,-64,14],[20,-5.5,86,-5.5],[62,34,62,6],
        [-76,114,-6,114],[36,116,62,116]
    ]){
        const start={x,z},end={x:u,z:v};
        direct(start,end);
        assert.equal(clearLine(start,end,legacy),false);
        assert.notDeepEqual(route(start,end,legacy),[end]);
    }
});

test('all four sites can reach one another and the six repair zones through intact streets',()=>{
    const {repairs}=terrainFor(open);
    assert.equal(repairs.length,6);
    for(const site of SECTORS)for(const goal of [...SECTORS,...repairs]){
        const vehicle={x:site.x,z:site.z};
        for(const {x,z} of route(site,goal,open)){
            moveUnit(vehicle,x-vehicle.x,z-vehicle.z,open);
            assert.ok(Math.hypot(vehicle.x-x,vehicle.z-z)<1e-7);
        }
        assert.ok(Math.hypot(vehicle.x-goal.x,vehicle.z-goal.z)<1e-7);
    }
    const copy=makeConquestWalls(legacy);
    copy[0].hp=0;
    assert.ok(canDrive(copy[0].x,copy[0].z,copy));
    assert.ok(!canDrive(copy[0].x,copy[0].z,legacy));
});

test('the packed scenery includes both layouts and switching it never overrides the roof cutaway',()=>{
    const data=readFileSync(new URL('../runtime/shanghai/map.glb',import.meta.url));
    const {nodes}=JSON.parse(data.subarray(20,20+data.readUInt32LE(12)));
    const byName=new Map(nodes.filter(n=>n.name).map(n=>[n.name,n]));
    const switchLayout=crossings({traverse:visit=>byName.forEach(visit)});
    const ship=x=>({position:{x}});
    const ferry=ship(-55),ships=PIERS.map(ship);
    const shells=['GEO-ConquestShell0','GEO-ConquestShell1'].map(name=>byName.get(name));
    for(const shell of shells)shell.visible=false;
    for(const active of [false,true,true,false]){
        switchLayout(active,0,ferry,ships);
        for(const label of ['West','East','Arcades','Freight','Market','MarketFront','Mill0','Mill1']){
            assert.equal(byName.get('GEO-Conquest'+label).visible,active);
        }
        for(const label of ['Bank','SouthBank','Houses','Market','MarketFront','Shed']){
            assert.equal(byName.get('GEO-Legacy'+label).visible,!active);
        }
        for(const shell of shells)assert.equal(shell.visible,false);
        if(active){
            assert.equal(ferry.position.x,-34);
            assert.deepEqual(ships.map(s=>s.position.x),[23,45,79]);
        }
    }
});
