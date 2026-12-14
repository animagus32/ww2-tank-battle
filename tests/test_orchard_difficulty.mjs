import {test} from 'node:test';
import assert from 'node:assert/strict';
import {difficultyLevels,difficultySpec,enemyBloom,enemyTempo,normalizeDifficulty,specOf} from '../lib/orchard-difficulty.mjs';
import {createGame,setDifficulty,stepGame,beginGame,castSkill,pauseGame} from '../lib/orchard-game.mjs';

test('the difficulty table keeps four tiers and a sensible order',()=>{
    assert.deepEqual(difficultyLevels,['easy','normal','hard','veteran']);
    for(const level of difficultyLevels){
        const spec=difficultySpec[level];
        assert.ok(spec.tempo>0&&spec.bloom>0);
        assert.ok(spec.lead>=0&&spec.lead<=1);
        assert.ok(spec.focus>=0&&spec.focus<=1);
        assert.ok(spec.flank>=0&&spec.flank<=1);
        assert.ok(spec.retreat>=0&&spec.retreat<1);
        assert.ok(spec.stagger>=0);
        assert.ok(spec.aimCos>0.99&&spec.aimCos<=1);
    }
    // The tougher tiers are always faster, tighter and smarter.
    for(let i=1;i<difficultyLevels.length;i++){
        const before=difficultySpec[difficultyLevels[i-1]],after=difficultySpec[difficultyLevels[i]];
        assert.ok(after.tempo>before.tempo);
        assert.ok(after.bloom<before.bloom);
        assert.ok(after.lead>=before.lead);
        assert.ok(after.focus>=before.focus);
    }
    assert.equal(normalizeDifficulty('unknown'),'veteran');
    assert.equal(normalizeDifficulty('veteran'),'veteran');
    assert.equal(specOf('nope').tempo,difficultySpec.veteran.tempo);
    assert.equal(enemyTempo.veteran,difficultySpec.veteran.tempo);
    assert.equal(enemyBloom.veteran,difficultySpec.veteran.bloom);
});

test('higher tiers react faster without shortening the reload cycle',()=>{
    const samples=difficultyLevels.map(level=>{
        const game=createGame(147,'sherman',level,'town','classic');
        const enemy=game.enemies[0];
        game.enemies=[enemy];
        game.allies.forEach(a=>{a.hp=0;});
        Object.assign(game.player,{x:-14,z:7.8,hp:100,invulnerable:100});
        Object.assign(enemy,{x:-22,z:7.8,angle:0,gun:Math.PI/2,trackTimer:60});
        beginGame(game);stepGame(game);
        const turn=Math.PI/2-enemy.gun,shots=[];
        for(let i=1;i<22*60;i++){
            stepGame(game);
            if(enemy.fired===game.time)shots.push(game.time);
        }
        return {turn,first:shots[0],interval:shots[1]-shots[0]};
    });
    for(let i=1;i<samples.length;i++){
        const before=samples[i-1],after=samples[i];
        assert.ok(after.turn>before.turn,'tier '+i+' should turn faster');
        assert.ok(after.first<before.first,'tier '+i+' should fire sooner');
        assert.ok(Math.abs(after.interval-before.interval)<1/60+1e-8,'same gun cycle');
    }
});

test('switching the difficulty in a paused match still rescales the pending timers',()=>{
    const game=createGame(147);
    assert.equal(game.difficulty,'veteran');
    beginGame(game);
    const enemy=game.enemies[0];
    enemy.cooldown=2;enemy.nextShotAt=game.time+3;
    setDifficulty(game,'easy');
    assert.equal(enemy.cooldown,2);
    assert.ok(enemy.nextShotAt>game.time+3);
    setDifficulty(game,'veteran');
    assert.ok(Math.abs(enemy.cooldown-2)<1e-9);
    assert.equal(game.difficulty,'veteran');
});

test('only veterans spot the distant player across the open street and smoke breaks the lock',()=>{
    for(const mode of ['classic','respawn']){
        const s=createGame(19,'sherman','hard','town',mode);
        const enemy=s.enemies[0];s.enemies=[enemy];s.allies=[];
        Object.assign(s.player,{x:-54,z:-42,angle:0,gun:0});
        Object.assign(enemy,{x:46,z:-42,angle:Math.PI,gun:Math.PI});
        beginGame(s);stepGame(s);
        assert.equal(enemy.ai.lockId,null);
        pauseGame(s);setDifficulty(s,'veteran');pauseGame(s);stepGame(s);
        assert.equal(enemy.ai.lockId,s.player.id);
        assert.ok(castSkill(s,'smoke'));stepGame(s);
        assert.equal(enemy.ai.lockId,null);
    }
});
