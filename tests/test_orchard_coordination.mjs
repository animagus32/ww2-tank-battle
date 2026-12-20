import {test} from 'node:test';
import assert from 'node:assert/strict';
import {beginGame,createGame,pauseGame,setDifficulty,stepGame} from '../lib/orchard-game.mjs';
import {insideCaptureZone} from '../lib/orchard-objective.mjs';

function match(level,mode,poses){
    // Budget one light vehicle per starting position in the defense opener.
    const roster={friendlyFaction:'de',friendly:['panzer4'],enemy:poses.map(()=>mode==='defense'?'kv2':'sherman')};
    const game=createGame(147,roster,level,'town',mode);
    Object.assign(game.player,{x:88,z:60,hp:100});
    for(const [i,[x,z,angle]] of poses.entries()){
        Object.assign(game.enemies[i],{x,z,angle,nextShotAt:999});
    }
    beginGame(game);
    return game;
}
function advance(game,steps){for(let i=0;i<steps;i++)stepGame(game);}

test('the veteran point crew and its support occupy distinct reachable positions during a respawn',()=>{
    const game=match('veteran','respawn',[[1,21,Math.PI/2],[-36,30,Math.PI/2]]);
    game.player.hp=0;
    advance(game,120);
    const resumed=structuredClone(game);
    pauseGame(game);
    const frozen=structuredClone(game);
    advance(game,100);
    assert.deepEqual(game,frozen);
    pauseGame(game);
    advance(game,1080);advance(resumed,1080);
    assert.deepEqual(game,resumed);
    const [runner,support]=game.enemies;
    assert.equal(runner.ai.mode,'capture');
    assert.equal(support.ai.mode,'support');
    assert.equal(game.objective.owner,'enemy');
    assert.ok(!insideCaptureZone(support,game.objective.zone));
    const berth=support.ai.parking;
    assert.ok(Math.hypot(support.x-berth.x,support.z-berth.z)<1.5);
    assert.ok(support.travel>8);
    assert.equal(support.speed,0);
    setDifficulty(game,'normal');stepGame(game);
    assert.ok(game.enemies.every(v=>v.ai.mode==='patrol'&&!v.ai.parking));
});

test('veteran defenders advance to separate berths and stay there',()=>{
    const game=match('veteran','defense',[[-39,37,0],[-46,37,0],[-53,37,0]]);
    advance(game,1200);
    const berths=game.enemies.map(v=>v.ai.parking);
    for(const [i,v] of game.enemies.entries()){
        assert.ok(insideCaptureZone(v,game.objective.zone));
        assert.ok(Math.hypot(v.x-berths[i].x,v.z-berths[i].z)<1.5);
        for(const p of berths.slice(0,i))assert.ok(Math.hypot(p.x-berths[i].x,p.z-berths[i].z)>=8);
    }
    advance(game,120);
    assert.deepEqual(game.enemies.map(v=>v.ai.parking),berths);
});

test('only the higher tiers leave an uncrowded berth for a better angle on a visible target',()=>{
    for(const level of ['easy','normal','hard','veteran']){
        const game=match(level,'classic',[[-28,-42,0],[-40,-42,0]]);
        Object.assign(game.player,{x:-52,z:-42});
        advance(game,120);
        const [anchor,partner]=game.enemies;
        assert.equal(anchor.travel,0);
        assert.equal(partner.ai.mode,'engage');
        assert.equal(partner.travel>1,level==='hard'||level==='veteran',level);
    }
});

test('crossing traffic yields, clears the street and resumes identically from a mid-wait snapshot',()=>{
    for(const level of ['easy','normal','hard','veteran']){
        const game=match(level,'classic',[[-55,-42,0],[-42,-57,Math.PI/2]]);
        for(const [i,v] of game.enemies.entries()){
            // Both patrol legs traverse the western intersection.
            v.ai={mode:'patrol',leg:[7,1][i],dir:1,lastSeen:null,parking:null,nextParking:0,fallbackUntil:null};
        }
        let resumed,backedUp=false;
        for(let i=0;i<720;i++){
            stepGame(game);
            if(resumed)stepGame(resumed);
            else if(game.enemies.some(v=>v.ai.yieldSince!=null))resumed=structuredClone(game);
            backedUp||=game.enemies.some(v=>v.backUpUntil>game.time);
        }
        assert.ok(resumed,level);
        assert.deepEqual(game,resumed);
        assert.ok(!backedUp,level);
        assert.ok(game.enemies[0].x>-37&&game.enemies[1].z>-37,level);
    }
});
