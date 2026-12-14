import {test} from 'node:test';
import assert from 'node:assert/strict';
import {aimPoint,beginGame,createGame,solveGunAngles,stepGame} from '../lib/orchard-game.mjs';
import {createReport,noteHit,recordImpact,recordKill,recordShot,summarize} from '../lib/orchard-report.mjs';

test('every shot ends in exactly one line of the report',()=>{
    const report=createReport();
    recordShot(report);
    recordImpact(report,{kind:'hit',playerShot:true,damage:1,face:'left'});
    recordShot(report);
    recordImpact(report,{kind:'ricochet',playerShot:true,damage:0,face:'front'});
    recordShot(report);
    recordImpact(report,{kind:'nonpen',playerShot:true,damage:0,face:'front'});
    recordShot(report);
    recordImpact(report,{kind:'earth',playerShot:true,damage:0});
    assert.equal(report.player.shots,4);
    assert.equal(report.player.hits+report.player.ricochets+report.player.nonpens+report.player.misses,report.player.shots);
    assert.equal(report.player.pens,1,'only a shot that got through counts as a penetration');
    assert.equal(report.player.damageDealt,1);
    assert.equal(report.zones.side,1);
    assert.equal(report.zones.front,0,'a shot that was stopped never counts as a hit');
});

test('the report counts the damage the crew takes and gives back',()=>{
    const report=createReport();
    recordImpact(report,{kind:'hit',targetPlayer:true,damage:.5});
    recordImpact(report,{kind:'wreck',targetPlayer:true,damage:2});
    assert.equal(report.player.damageTaken,2.5);
    assert.equal(report.player.deaths,1);
});

test('a kill is credited and an ally in the same fight shares it',()=>{
    const report=createReport();
    noteHit(report,7,{player:false,friendly:true,time:10});
    recordKill(report,{player:true,friendly:true,targetId:7,distance:42,time:12});
    assert.equal(report.player.kills,1);
    assert.equal(report.player.assists,1,'the ally hit the same hull');
    assert.equal(report.player.longestKill,42);
    const late=createReport();
    noteHit(late,9,{player:false,friendly:true,time:0});
    recordKill(late,{player:true,friendly:true,targetId:9,distance:10,time:30});
    assert.equal(late.player.assists,0,'an old hit does not count as an assist');
});

test('the summary reads out the rate of the crew',()=>{
    const report=createReport();
    for(let i=0;i<10;i++)recordShot(report);
    recordImpact(report,{kind:'hit',playerShot:true,damage:1,face:'front'});
    recordImpact(report,{kind:'hit',playerShot:true,damage:1,face:'rear'});
    recordImpact(report,{kind:'nonpen',playerShot:true,damage:0,face:'front'});
    const summary=summarize(report);
    assert.equal(summary.shots,10);
    assert.ok(Math.abs(summary.accuracy-.2)<1e-9);
    assert.ok(Math.abs(summary.penetration-2/3)<1e-9,'two of the three resolved shots got through');
    assert.equal(summary.damageDealt,2);
});

test('the sheet of a running match matches the shots that were fired',()=>{
    const s=createGame(147,'sherman');
    beginGame(s);
    const enemy=s.enemies[0];
    s.enemies=[enemy];
    s.allies.forEach(a=>{a.hp=0;a.x=-90;a.z=60;});
    Object.assign(s.player,{x:-48,z:-42,angle:0,gun:0,pitch:0});
    Object.assign(enemy,{x:-34,z:-42,angle:Math.PI,hp:10,maxHp:10,nextShotAt:1e9});
    const sight=aimPoint(s,s.player,220);
    const solved=solveGunAngles(s,s.player,sight);
    let fired=0;
    for(let i=0;i<600;i++){
        stepGame(s,{yaw:solved.yaw,pitch:solved.pitch,fire:i%40===0});
        s.events.length=0;
        fired=s.report.player.shots;
    }
    assert.ok(fired>=3,'the crew fired a few rounds');
    const p=s.report.player;
    assert.equal(p.shots,p.hits+p.ricochets+p.nonpens+p.misses,'every shot is booked in');
    assert.ok(p.hits>0,'the target was hit');
    assert.ok(p.damageDealt>0);
});
