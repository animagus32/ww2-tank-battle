import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRecon,lastSeenMark,reconSpec,updateRecon} from '../lib/orchard-recon.mjs';
import {beginGame,createGame,stepGame} from '../lib/orchard-game.mjs';

function reconState({enabled=true,enemies=[],friends=[]}={}){
    return {
        time:0,mode:'playing',rules:{},recon:createRecon(enabled),
        player:friends[0]??{id:0,x:0,z:0,hp:3,maxHp:3,player:true},
        allies:friends.slice(1),enemies,
        events:[]
    };
}
function scan(s,visible){
    const seen=[];
    // The scan runs at a fixed rate, so the clock moves on between two sweeps.
    s.time+=reconSpec.tick+.05;
    updateRecon(s,1/60,visible,(kind,target,spotted)=>seen.push({kind,id:target.id,spotted}));
    return seen;
}

test('without the fog of war every hostile stays on the map',()=>{
    const enemy={id:1,x:150,z:120,hp:2,maxHp:2,fired:-10};
    const s=reconState({enabled:false,enemies:[enemy]});
    scan(s,()=>false);
    assert.equal(enemy.spotted,true);
});

test('a hostile is only spotted inside the spotting range and in sight',()=>{
    const near={id:1,x:100,z:0,hp:2,maxHp:2,fired:-10};
    const s=reconState({enabled:true,enemies:[near]});
    scan(s,()=>false);
    assert.equal(near.spotted,false,'no sight line means no contact');
    scan(s,()=>true);
    assert.equal(near.spotted,true,'in sight inside the range means contact');
});

test('a tank beyond the spotting range stays hidden even in sight',()=>{
    const far={id:1,x:300,z:0,hp:2,maxHp:2,fired:-10};
    const s=reconState({enabled:true,enemies:[far]});
    scan(s,()=>true);
    assert.equal(far.spotted,false);
});

test('a gun flash gives the position away for a few seconds',()=>{
    const flashed={id:1,x:170,z:0,hp:2,maxHp:2,fired:0};
    const s=reconState({enabled:true,enemies:[flashed]});
    scan(s,()=>true);
    assert.equal(flashed.spotted,true,'the muzzle flash is seen further away');
    flashed.fired=-10;
    s.time=reconSpec.firedReveal+1;
    scan(s,()=>true);
    assert.equal(flashed.spotted,false,'the flash fades again');
});

test('the contact is announced once and the last mark fades away',()=>{
    const enemy={id:1,x:20,z:0,hp:2,maxHp:2,fired:-10};
    const s=reconState({enabled:true,enemies:[enemy]});
    const first=scan(s,()=>true);
    assert.deepEqual(first.map(e=>e.kind),['spotted']);
    const again=scan(s,()=>true);
    assert.deepEqual(again,[],'a contact that stays is not announced twice');
    const lost=scan(s,()=>false);
    assert.deepEqual(lost.map(e=>e.kind),['lost-sight']);
    const mark=lastSeenMark(enemy,s.time);
    assert.ok(mark&&mark.x===20&&mark.z===0,'the map keeps the last known position');
    s.time+=reconSpec.memorySeconds+1;
    assert.equal(lastSeenMark(enemy,s.time),null,'the mark expires');
});

test('the fog of war keeps the enemy off the map of a running match',()=>{
    const s=createGame(147,'sherman','hard');
    beginGame(s);
    const enemy=s.enemies[0];
    s.enemies=[enemy];
    s.allies.forEach(a=>{a.hp=0;});
    Object.assign(s.player,{x:-48,z:-42});
    Object.assign(enemy,{x:90,z:60});
    for(let i=0;i<12;i++)stepGame(s);
    assert.equal(enemy.spotted,false,'a distant tank behind the houses is not spotted');
    Object.assign(enemy,{x:-40,z:-42});
    s.recon.nextTick=0;
    for(let i=0;i<12;i++)stepGame(s);
    assert.equal(enemy.spotted,true,'the same tank in the open is spotted');
});
