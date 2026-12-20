import {test} from 'node:test';
import assert from 'node:assert/strict';
import {townBoard} from '../lib/orchard-board.mjs';
import {stationBoard} from '../lib/orchard-station-board.mjs';
import {captureZone,objectiveSpec,updateObjective,waveSpec} from '../lib/orchard-objective.mjs';
import {beginGame,createGame,pauseGame,rosterPresets,setDifficulty,stepGame} from '../lib/orchard-game.mjs';

test('both battlefields offer a piece of ground to fight for',()=>{
    const town=captureZone(townBoard);
    const station=captureZone(stationBoard);
    assert.ok(town&&town.length===4,'the town square is contested');
    assert.ok(station&&station.length===4,'the station yard is contested');
    assert.ok(station[0]>0&&station[2]<100,'the station yard sits between the two start lines');
});

test('holding the ground moves the progress and scores',()=>{
    const s=createGame(147,'sherman','hard','town','respawn');
    beginGame(s);
    const [x0,z0,x1,z1]=s.objective.zone;
    Object.assign(s.player,{x:(x0+x1)/2,z:(z0+z1)/2});
    s.enemies.forEach(e=>{e.x=90;e.z=-60;e.nextShotAt=1e9;});
    for(let i=0;i<60;i++)stepGame(s);
    assert.ok(s.objective.progress>0,'the ground moves to our side');
    assert.equal(s.objective.owner,null,'a half taken ground is not owned yet');
    assert.equal(s.score,0,'a ground that is not held yet scores nothing');
});

test('a contested ground stands still',()=>{
    const s=createGame(147,'sherman','hard','town','respawn');
    beginGame(s);
    const [x0,z0,x1,z1]=s.objective.zone;
    Object.assign(s.player,{x:(x0+x1)/2,z:(z0+z1)/2});
    s.enemies.forEach(e=>{e.x=90;e.z=-60;e.nextShotAt=1e9;});
    for(let i=0;i<60;i++)stepGame(s);
    const before=s.objective.progress;
    const enemy=s.enemies[0];
    enemy.trackTimer=99;   // a broken track keeps it inside the square
    Object.assign(enemy,{x:(x0+x1)/2,z:(z0+z1)/2});
    for(let i=0;i<30;i++)stepGame(s);
    assert.ok(s.objective.contested,'the square is contested');
    assert.ok(Math.abs(s.objective.progress-before)<1e-6,'the progress stands still');
});

test('a held ground belongs to the side that took it',()=>{
    const s=createGame(147,'sherman','hard','town','respawn');
    beginGame(s);
    const [x0,z0,x1,z1]=s.objective.zone;
    Object.assign(s.player,{x:(x0+x1)/2,z:(z0+z1)/2});
    s.enemies.forEach(e=>{e.x=90;e.z=-60;e.nextShotAt=1e9;});
    const steps=Math.ceil(1/objectiveSpec.rate*60)+30;
    for(let i=0;i<steps;i++)stepGame(s);
    assert.ok(s.objective.progress>=1,'the ground is taken');
    assert.equal(s.objective.owner,'friendly');
    const score=s.score;
    for(let i=0;i<60;i++)stepGame(s);
    assert.ok(s.score>score,'a held ground keeps scoring');
});

test('either owner keeps the flag but stops scoring during an equal contest',()=>{
    for(const owner of ['friendly','enemy']){
        const s=createGame(147,rosterPresets.frenchArmour,'veteran','town','respawn');
        const [x,z]=s.objective.zone;
        Object.assign(s.player,{x,z});Object.assign(s.enemies[0],{x,z});
        const progress=owner==='friendly'?1:-1;
        Object.assign(s.objective,{owner,progress});
        updateObjective(s,1);
        assert.equal(s.objective.contested,true);
        assert.equal(s.objective.owner,owner);
        assert.equal(s.objective.progress,progress);
        assert.deepEqual([s.score,s.enemyScore],[0,0]);
        (owner==='friendly'?s.enemies[0]:s.player).hp=0;
        updateObjective(s,1);
        assert.equal(s.objective.contested,false);
        assert.ok((owner==='friendly'?s.score:s.enemyScore)>0);
    }
});

test('the enemy sends reinforcements when its numbers run low',()=>{
    const s=createGame(147,'sherman','hard','town','respawn');
    beginGame(s);
    s.enemies.forEach(e=>{e.hp=0;});
    s.enemies=[];
    s.time=waveSpec.interval+1;
    stepGame(s);
    assert.equal(s.waves.index,1,'the first wave rolls in');
    const pending=s.respawns.filter(r=>!r.friendly);
    assert.ok(pending.length>=1,'the wave is on its way');
    assert.ok(pending.every(r=>r.fullArmor),'a reinforcement comes with a full hull');
});

test('the elimination match keeps the old rules',()=>{
    const s=createGame(147,'sherman','hard','town','classic');
    beginGame(s);
    assert.equal(s.rules.objective,false);
    assert.equal(s.rules.waves,false);
    s.enemies.forEach(e=>{e.hp=0;});
    s.enemies=[];
    s.time=waveSpec.interval*3;
    stepGame(s);
    assert.equal(s.waves.index,0,'no reinforcements in the elimination match');
    assert.equal(s.score,0,'no capture points in the elimination match');
});

test('veterans enter and hold each capture zone during the friendly respawn delay',()=>{
    for(const map of ['town','station','quayside','windmill','airfield','yanxi']){
        const s=createGame(9,'sherman','veteran',map);
        const runner=s.enemies[0];s.enemies=[runner];s.player.hp=0;s.allies=[];
        const [x0,z0,x1]=s.objective.zone;
        Object.assign(runner,{x:(x0+x1)/2,z:z0-4,angle:Math.PI/2});
        s.respawns.push({type:s.player.type,friendly:true,player:true,at:s.rules.respawnDelay,lives:1});
        beginGame(s);
        for(let i=0;i<s.rules.respawnDelay*60-1;i++)stepGame(s);
        assert.equal(s.objective.owner,'enemy',map);
        assert.ok(s.enemyScore>0,map);
        assert.equal(runner.speed,0,map);
    }
});

test('only one veteran takes the point and the assignment survives pause and restore',()=>{
    const s=createGame(9,'sherman','veteran','town');
    const runners=game=>game.enemies.filter(v=>v.ai?.mode==='capture').map(v=>v.id);
    beginGame(s);stepGame(s);
    const first=runners(s);
    assert.equal(first.length,1);
    s.enemies.find(v=>v.id===first[0]).hp=0;
    pauseGame(s);
    const restored=structuredClone(s);
    for(const game of [s,restored]){
        stepGame(game);
        assert.deepEqual(runners(game),first);
        pauseGame(game);stepGame(game);
        const next=runners(game);
        assert.equal(next.length,1);
        assert.notEqual(next[0],first[0]);
        setDifficulty(game,'hard');stepGame(game);
        assert.deepEqual(runners(game),[]);
    }
    assert.deepEqual(s,restored);
});

test('free allied crews enter and score during an enemy respawn, with or without the driver on AI',()=>{
    for(const commander of [false,true]){
        const s=createGame(9,rosterPresets.frenchArmour,'veteran','town','respawn');
        const runner=commander?s.player:s.allies[0],partner=commander?s.allies[0]:s.player;
        Object.assign(runner,{x:1,z:21,angle:Math.PI/2});
        Object.assign(partner,{x:-36,z:30,angle:Math.PI/2});
        s.enemies=[];
        s.respawns.push({type:'panzer4',friendly:false,player:false,at:s.rules.respawnDelay,lives:1});
        beginGame(s);
        for(let i=0;i<s.rules.respawnDelay*60-1;i++)stepGame(s,{commander});
        assert.equal(runner.ai.mode,'capture');
        assert.ok(runner.travel>0);
        assert.equal(s.objective.owner,'friendly');
        assert.ok(s.score>0);
        if(commander)assert.equal(partner.ai.mode,'support');
        else assert.deepEqual([partner.x,partner.z,partner.ai],[-36,30,undefined]);
    }
});

test('capture scoring runs at a fixed rate regardless of scoreTarget and rewards player leadership',()=>{
    for(const target of [1500,3000,6000]){
        const s=createGame(147,'sherman','hard','town','respawn',target);
        s.objective.owner='friendly';
        s.objective.progress=1;
        const [x,z]=s.objective.zone;
        Object.assign(s.player,{x,z});
        s.enemies.forEach(e=>{e.x=90;e.z=-60;});
        updateObjective(s,1);
        assert.equal(s.score,objectiveSpec.playerCaptureScore);
    }
    const aiOnly=createGame(147,'sherman','hard','town','respawn');
    const [x,z]=aiOnly.objective.zone;
    Object.assign(aiOnly.player,{x:-90,z:60});
    Object.assign(aiOnly.allies[0],{x,z});
    aiOnly.enemies.forEach(e=>{e.x=90;e.z=-60;});
    updateObjective(aiOnly,1);
    assert.ok(Math.abs(aiOnly.objective.progress-objectiveSpec.rate)<1e-9);
    aiOnly.objective.owner='friendly';aiOnly.objective.progress=1;
    updateObjective(aiOnly,1);
    assert.equal(aiOnly.score,objectiveSpec.captureScore);
});

test('a player order releases the capture role to the other crew on the same tick',()=>{
    for(const kind of ['move','attack','hold']){
        const s=createGame(41,rosterPresets.britishArmour,'veteran','town','respawn');
        s.recon.enabled=false;
        beginGame(s);stepGame(s,{commander:true});
        const team=[s.player,...s.allies],runner=team.find(v=>v.ai.mode==='capture');
        const partner=team.find(v=>v!==runner);
        const order={kind,ids:[runner.id],x:0,z:30,targetId:s.enemies[0].id};
        stepGame(s,{commander:true,orders:[order]});
        assert.equal(runner.order.kind,kind);
        assert.notEqual(runner.ai?.mode,'capture');
        assert.equal(partner.ai.mode,'capture');
        // Taking the new runner over leaves no free AI crew while the first order stands.
        stepGame(s,{takeControl:partner.id});
        assert.equal(s.player,partner);
        assert.equal(s.player.ai,undefined);
        assert.equal(runner.order.kind,kind);
        pauseGame(s);
        const checkpoint=structuredClone(s);
        for(const game of [s,checkpoint]){
            pauseGame(game);
            for(let i=0;i<60;i++)stepGame(game,{commander:true});
            assert.equal(game.player.ai.mode,'capture');
        }
        assert.deepEqual(s,checkpoint);
    }
});
