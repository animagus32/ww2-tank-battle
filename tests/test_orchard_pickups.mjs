import test from 'node:test';
import assert from 'node:assert/strict';
import {beginGame,createGame,pauseGame,stepGame} from '../lib/orchard-game.mjs';
import {mapList,boardOf} from '../lib/orchard-maps.mjs';
import {battleModeList} from '../lib/orchard-modes.mjs';
import {findRoute} from '../lib/orchard-path.mjs';
import {pickupSpec} from '../lib/orchard-pickups.mjs';
import vehicles from '../lib/orchard-vehicles.json' with {type:'json'};

function start(map='town',mode='respawn',seed=2026){
    const s=createGame(seed,undefined,'normal',map,mode);
    beginGame(s);
    for(const v of [...s.allies,...s.enemies])v.disabledUntil=100;
    return s;
}
function dropAt(s,{x,z},until=40){
    s.pickups.items.push({id:1,x,z,until});
}
function tickAt(s,at){
    s.time=at-1/60;
    stepGame(s);
}

test('each skirmish mode drops supplies, free drive does not',()=>{
    for(const mode of battleModeList){
        const s=start('town',mode.id);
        tickAt(s,20);
        assert.equal(s.pickups.items.length,1,mode.id);
    }
    assert.equal(start('yanxi','drive').pickups,undefined);
});

test('fixed-step drops, expiry and pause use only the match clock and pickup stream',()=>{
    const s=start(),control=structuredClone(s);
    delete control.pickups;
    for(let i=0;i<1199;i++)stepGame(s);
    assert.equal(s.pickups.items.length,0);
    pauseGame(s);
    const frozen=structuredClone(s);
    stepGame(s);
    assert.deepEqual(s,frozen);
    pauseGame(s);
    stepGame(s);
    const ids=()=>s.pickups.items.map(p=>p.id);
    assert.deepEqual(ids(),[1]);
    assert.equal(s.pickups.items[0].until,60);
    const restored=structuredClone(s);
    for(let i=0;i<1200;i++)stepGame(s);
    assert.deepEqual(ids(),[1,2]);
    for(let i=0;i<1200;i++)stepGame(s);
    assert.deepEqual(ids(),[2,3]);
    for(let i=0;i<2400;i++)stepGame(restored);
    assert.deepEqual(s,restored);
    for(let i=0;i<3600;i++)stepGame(control);
    assert.deepEqual([s.seed,s.fx,s.id],[control.seed,control.fx,control.id]);
    assert.deepEqual(s.events.filter(e=>e.kind==='pack-spawn').map(e=>e.packId),[1,2,3]);
    assert.deepEqual(start().pickups.items,[]);
});

test('seeded drops are clear and reachable from both sides of all six boards',()=>{
    for(const {id} of mapList){
        const sites=new Set();
        for(const seed of [2026,147,769,305]){
            const s=start(id,'respawn',seed),board=boardOf(s);
            tickAt(s,20);
            const p=s.pickups.items[0];
            assert.ok(p,id);
            sites.add([p.x,p.z].join());
            assert.ok(board.inField(p.x,p.z)&&!board.waterAt?.(p.x,p.z));
            const distance=v=>Math.hypot(p.x-v.x,p.z-v.z);
            assert.ok([...board.slots.west,...board.slots.east].every(v=>distance(v)>=10));
            for(const team of [[s.player,...s.allies],s.enemies]){
                assert.ok(team.every(v=>distance(v)>=6));
                assert.ok(team.some(v=>{
                    const end=findRoute(s,v,p).at(-1);
                    return end&&distance(end)<=1.5&&!board.hullContact(p.x,p.z,0,vehicles[v.type],s.bricks);
                }),id);
            }
        }
        assert.ok(sites.size>1,id);
    }
});

test('no room for a drop skips the interval and leaves the next one scheduled',()=>{
    const s=start();
    s.wrecks=boardOf(s).patrol.map(p=>({...p,angle:0,type:'sherman',destroyed:19}));
    tickAt(s,20);
    assert.equal(s.pickups.items.length,0);
    assert.equal(s.pickups.nextAt,40);
    tickAt(s,40);
    assert.equal(s.pickups.items.length,1);
});

test('player, allied and enemy vehicles collect once, capped at full, with faults intact',()=>{
    for(const who of ['player','ally','enemy']){
        const s=start(),v=who==='player'?s.player:who==='ally'?s.allies[0]:s.enemies[0];
        dropAt(s,v);
        stepGame(s);
        assert.equal(s.pickups.items.length,1);
        v.hp-=who==='player'?.5:1.5;
        const before=v.hp;
        v.engineTimer=6;
        stepGame(s);
        stepGame(s);
        const taken=s.events.filter(e=>e.kind==='pack-taken');
        assert.equal(taken.length,1);
        assert.equal(taken[0].unitId,v.id);
        assert.equal(taken[0].player,v===s.player);
        assert.equal(taken[0].heal,v.hp-before);
        assert.equal(v.hp,Math.min(before+pickupSpec.heal,v.maxHp));
        assert.ok(v.engineTimer>5);
        assert.equal(s.pickups.items.length,0);
    }
});

test('wrecked vehicles cannot collect and expired packs cannot heal',()=>{
    const s=start();
    s.allies[0].hp=0;
    dropAt(s,s.allies[0]);
    stepGame(s);
    assert.equal(s.pickups.items.length,1);
    s.player.hp--;
    dropAt(s,s.player,2/60);
    stepGame(s);
    assert.equal(s.player.hp,s.player.maxHp-1);
    assert.equal(s.pickups.items.length,1);
    assert.ok(!s.events.some(e=>e.kind==='pack-taken'));
});

test('simultaneous hull contact favors distance then id, independent of team and driver',()=>{
    for(const offset of [0,.25]){
        const s=start(),a=s.player,b=s.enemies[0];
        Object.assign(a,{x:-48,z:-43.5,angle:0,id:99,hp:1});
        Object.assign(b,{x:-48,z:-40.5,angle:0,id:50,hp:1});
        dropAt(s,{x:-48,z:-42-offset});
        stepGame(s);
        assert.deepEqual([a.hp,b.hp],offset?[1+pickupSpec.heal,1]:[1,1+pickupSpec.heal]);
        assert.equal(s.pickups.items.length,0);
    }
});
