import {test} from 'node:test';
import assert from 'node:assert/strict';
import {aimPoint,beginGame,castSkill,createGame,solveGunAngles,stepGame} from '../lib/orchard-game.mjs';
import {skillCooldownLeft,skillReady,skillSpec} from '../lib/orchard-skills.mjs';

function duel(seed=147){
    const s=createGame(seed,'sherman');
    beginGame(s);
    const enemy=s.enemies[0];
    s.enemies=[enemy];
    s.allies.forEach(a=>{a.hp=0;a.x=-90;a.z=60;});
    Object.assign(s.player,{x:-48,z:-42,angle:0,gun:0,pitch:0});
    Object.assign(enemy,{x:-20,z:-42,angle:Math.PI,hp:10,maxHp:10,nextShotAt:999});
    return {s,enemy};
}
function run(s,steps,input={}){
    const events=[];
    for(let i=0;i<steps;i++){
        stepGame(s,input);
        events.push(...s.events);
        s.events.length=0;
    }
    return events;
}

test('a skill that is still cooling down cannot be used twice',()=>{
    const {s}=duel();
    assert.ok(skillReady(s,'smoke'));
    assert.equal(castSkill(s,'smoke'),true);
    assert.equal(skillCooldownLeft(s,'smoke'),skillSpec.smoke.cooldown);
    assert.equal(skillReady(s,'smoke'),false);
    assert.equal(castSkill(s,'smoke'),false);
    assert.equal(s.smokes.length,1);
});

test('smoke cuts the sight line but never stops a shell',()=>{
    const {s,enemy}=duel();
    const sight=aimPoint(s,s.player,220);
    assert.equal(sight.target,'enemy');
    castSkill(s,'smoke');
    assert.equal(s.smokes.length,1);
    const blocked=aimPoint(s,s.player,220);
    assert.equal(blocked.target,'smoke','the crew cannot see through the smoke');
    const solved=solveGunAngles(s,s.player,sight);
    const events=run(s,240,{yaw:solved.yaw,pitch:solved.pitch,fire:true});
    assert.ok(events.some(e=>e.targetId===enemy.id),'the shell still reaches the target');
});

test('retired support commands and pending rounds have no effect on the match',()=>{
    const {s}=duel();
    const control=structuredClone(s);
    assert.deepEqual(Object.keys(s.skills),['smoke','repair']);
    // A restored match can still carry the former skill slot and a due round.
    s.skills.artillery={readyAt:0};
    s.strikes=[{x:s.enemies[0].x,z:s.enemies[0].z,next:0,left:1,radius:8}];
    assert.equal(skillReady(s,'artillery'),false);
    assert.equal(castSkill(s,'artillery'),false);
    assert.deepEqual(run(s,120,{skill:'artillery'}),run(control,120));
    assert.deepEqual(s.enemies,control.enemies);
    assert.deepEqual(s.report,control.report);
    assert.deepEqual(s.bricks,control.bricks);
});

test('skirmish repairs only clear faults and cannot spend cooldown on missing armor alone',()=>{
    const {s}=duel();
    const p=s.player;
    p.hp=p.maxHp-1;
    assert.equal(skillReady(s,'repair'),false);
    assert.equal(castSkill(s,'repair'),false);
    stepGame(s,{skill:'repair'});
    assert.equal(s.skills.repair.readyAt,0);
    p.trackTimer=30;p.engineTimer=30;p.turretTimer=30;
    assert.equal(skillReady(s,'repair'),true);
    assert.equal(castSkill(s,'repair'),true);
    assert.equal(skillCooldownLeft(s,'repair'),30);
    const events=run(s,60*5);
    assert.equal(p.trackTimer,0);
    assert.equal(p.engineTimer,0);
    assert.equal(p.turretTimer,0);
    assert.equal(p.hp,p.maxHp-1);
    assert.equal(events.find(e=>e.kind==='repair-done').heal,0);
});

test('the skills leave the number sequence of the match alone',()=>{
    const {s}=duel();
    const seed=s.seed;
    s.player.engineTimer=6;
    castSkill(s,'smoke');
    castSkill(s,'repair');
    assert.equal(s.seed,seed,'the main random stream is untouched');
});
