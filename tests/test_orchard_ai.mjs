import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chooseTarget,isSideRear,leadPoint} from '../lib/orchard-ai.mjs';
import {beginGame,createGame,stepGame} from '../lib/orchard-game.mjs';

test('a plain tier shoots at the nearest hull, a focused tier goes for the soft ones',()=>{
    const unit={id:1,x:0,z:0};
    const candidates=[
        {id:2,x:20,z:0,hp:3,maxHp:3,player:false},
        {id:3,x:10,z:0,hp:.5,maxHp:3,player:false},
        {id:4,x:12,z:0,hp:3,maxHp:3,player:true}
    ];
    assert.equal(chooseTarget({enemies:[]},unit,candidates,{focus:0}).id,3);
    // A focused crew finishes the damaged tank first.
    assert.equal(chooseTarget({enemies:[]},unit,candidates,{focus:.9}).id,3);
    // Two guns on one hull is waste, so the lock moves the fire to the player.
    const locked={enemies:[{id:7,hp:3,ai:{lockId:3}}]};
    assert.equal(chooseTarget(locked,unit,candidates,{focus:.9}).id,4);
    assert.equal(chooseTarget({enemies:[]},unit,[],{focus:.9}),null);
});

test('the lead moves the aim point in front of a rolling target and stays capped',()=>{
    const unit={id:1,x:0,z:0};
    const moving={id:2,x:10,z:0,px:10-6/60,pz:0};
    assert.deepEqual(leadPoint(unit,{x:10,z:0},{lead:0},98),{x:10,z:0});
    const none=leadPoint(unit,{x:10,z:0},{lead:1},98);
    assert.deepEqual(none,{x:10,z:0});
    const some=leadPoint(unit,moving,{lead:.6},98);
    assert.ok(some.x>10,'the aim point leads the target');
    const full=leadPoint(unit,moving,{lead:1},98);
    assert.ok(full.x>some.x,'a bigger lead reaches further ahead');
    // The offset never runs away with a hard turn.
    const wild={id:3,x:10,z:0,px:10-40/60,pz:0};
    const capped=leadPoint(unit,wild,{lead:1},98);
    assert.ok(capped.x-10<=6.0001);
});

test('a spot off the side or behind the hull counts as a flanking position',()=>{
    const target={x:0,z:0,angle:0};
    assert.ok(isSideRear(target,{x:0,z:10}),'beside the hull');
    assert.ok(isSideRear(target,{x:-10,z:0}),'behind the hull');
    assert.ok(!isSideRear(target,{x:10,z:0}),'in front of the hull is no flank');
});

test('a wounded tank breaks contact but keeps its gun on the threat',()=>{
    const s=createGame(147,'sherman','hard');
    beginGame(s);
    const enemy=s.enemies[0];
    s.enemies=[enemy];
    s.allies.forEach(a=>{a.hp=0;});
    Object.assign(s.player,{x:-48,z:-42,angle:0,gun:0,hp:100});
    Object.assign(enemy,{x:-34,z:-42,angle:0,gun:Math.PI,hp:.5,maxHp:3,nextShotAt:s.time+.2,hit:s.time});
    for(let i=0;i<180;i++)stepGame(s);
    assert.equal(enemy.ai.mode,'fallback','the damaged tank withdraws');
    assert.ok(enemy.fired>-10,'it still shoots while it withdraws');
});

test('several guns on one hull spread their shots instead of firing together',()=>{
    const s=createGame(147,'sherman','hard');
    beginGame(s);
    const [first,second]=s.enemies;
    s.allies.forEach(a=>{a.hp=0;});
    Object.assign(s.player,{x:-48,z:-42,angle:0,gun:0,hp:100});
    Object.assign(first,{x:-34,z:-42,angle:0,gun:0,nextShotAt:s.time+.5});
    Object.assign(second,{x:-30,z:-42,angle:0,gun:0,nextShotAt:s.time+.5});
    const shots=[];
    for(let i=0;i<60*12;i++){
        stepGame(s);
        for(const e of s.events)if(e.kind==='fire'&&!e.team)shots.push(e.time);
        s.events.length=0;
    }
    assert.ok(shots.length>=3,'the pair keeps firing');
    for(let i=1;i<shots.length;i++){
        assert.ok(shots[i]-shots[i-1]>=.28,'two guns do not fire in the same instant');
    }
});
