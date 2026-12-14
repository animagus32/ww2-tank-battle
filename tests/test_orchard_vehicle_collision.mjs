import assert from 'node:assert/strict';
import test from 'node:test';
import {beginGame,createGame,driveSpec,pauseGame,stepGame} from '../lib/orchard-game.mjs';
import {clearHullMotion,hullBox} from '../lib/orchard-hulls.mjs';
import vehicles from '../lib/orchard-vehicles.json' with {type:'json'};

function runway(playerType='tiger2',otherType='sherman'){
    const game=createGame(51,{mixed:true,friendly:[playerType],enemy:[otherType]},'normal','airfield','respawn');
    Object.assign(game.player,{x:-10,z:0,angle:0});
    Object.assign(game.enemies[0],{x:0,z:0,angle:Math.PI,trackTimer:900,nextShotAt:900});
    beginGame(game);
    return game;
}
function advance(game,frames,input){
    for(let i=0;i<frames;i++)stepGame(game,input);
}

test('the bumpers stop at the combined model lengths in either gear and can pull apart',()=>{
    for(const [type,gear] of [['tiger2',1],['sdkfz222',-1]]){
        const game=runway(type),p=game.player;
        p.angle=gear===1?0:Math.PI;
        advance(game,600,{drive:gear});
        const gap=-p.x-vehicles[type].halfLength-vehicles.sherman.halfLength;
        assert.ok(gap>=-1e-7 && gap<.02,`${type}: ${gap}`);
        assert.equal(p.speed,0);
        const x=p.x;
        advance(game,180,{drive:-gear});
        assert.ok(p.x<x-1);
    }
});

test('opposing hulls pass with centimetres to spare beside their tracks at an oblique world heading',()=>{
    const game=runway('humber4','tiger2'),p=game.player,other=game.enemies[0];
    const yaw=.61,c=Math.cos(yaw),s=Math.sin(yaw);
    const separation=vehicles.humber4.halfWidth+vehicles.tiger2.halfWidth+.02;
    Object.assign(other,{angle:yaw+Math.PI});
    Object.assign(p,{x:-8*c-separation*s,z:-8*s+separation*c,angle:yaw});
    for(let i=0;i<360 && p.x*c+p.z*s<=6;i++)stepGame(game,{drive:1});
    assert.ok(p.x*c+p.z*s>6);
    assert.ok(Math.abs(p.z*c-p.x*s-separation)<1e-7);
});

test('the protruding corner of a diagonally parked tank stops the approaching hull',()=>{
    const game=runway(),p=game.player,other=game.enemies[0];
    other.angle=Math.PI/4;
    const spec=vehicles[other.type];
    const limit=-(spec.halfLength+spec.halfWidth)*Math.SQRT1_2-vehicles[p.type].halfLength;
    advance(game,600,{drive:1});
    assert.ok(p.x<=limit+1e-7 && p.x>limit-.02);
});

test('AI drives between two parked hulls and goes around when they turn across the lane',()=>{
    for(const angle of [0,Math.PI/2]){
        const game=createGame(51,{mixed:true,friendly:['sherman','humber4'],enemy:['tiger2','tiger2']},
            'normal','airfield','respawn');
        const ai=game.allies[0],lane=.75,offset=vehicles.tiger2.halfLength+.1;
        Object.assign(game.player,{x:-55,z:lane});
        Object.assign(ai,{x:-12,z:lane,angle:0});
        for(const [i,tank] of game.enemies.entries()){
            Object.assign(tank,{x:0,z:lane+(2*i-1)*offset,angle,trackTimer:900,nextShotAt:900,invulnerable:900});
        }
        beginGame(game);
        stepGame(game,{orders:[{kind:'move',ids:[ai.id],x:12,z:lane}]});
        let crossed=false;
        for(let i=0;i<600 && ai.x<9;i++){
            stepGame(game);
            if(Math.abs(ai.x)<1){
                crossed=true;
                const lateral=Math.abs(ai.z-lane);
                if(angle===0)assert.ok(lateral<offset-vehicles.tiger2.halfWidth-vehicles.humber4.halfWidth);
                else assert.ok(lateral>offset+vehicles.tiger2.halfLength+vehicles.humber4.halfWidth);
            }
        }
        assert.ok(crossed && ai.x>=9);
    }
});

test('a pivot stops at a passing corner even when both end poses of one tick are clear',()=>{
    const game=runway(),p=game.player,other=game.enemies[0],spec=vehicles[p.type];
    const yaw=driveSpec.playerSteer*spec.mobility/60,peak=Math.atan2(spec.halfWidth,spec.halfLength);
    const radius=Math.hypot(spec.halfLength,spec.halfWidth);
    const face=radius*(1+Math.cos(yaw/2))/2;
    Object.assign(p,{x:0,angle:peak-yaw/2});
    Object.assign(other,{x:face+vehicles[other.type].halfLength,angle:0});
    assert.ok(radius*Math.cos(yaw/2)<face && face<radius);
    stepGame(game,{steer:1});
    assert.equal(p.angle,peak-yaw/2);
    stepGame(game,{steer:-1});
    assert.ok(p.angle<peak-yaw/2);
});

test('an angled wreck blocks recoil, and a legacy overlap can back out without deepening',()=>{
    const game=runway(),p=game.player;
    const yaw=.49,c=Math.cos(yaw),s=Math.sin(yaw);
    const wreck={...game.enemies[0],angle:yaw,hp:0,destroyed:0};
    game.wrecks.push(wreck);
    Object.assign(game.enemies[0],{x:90,z:0});
    const span=vehicles[p.type].halfLength+vehicles[wreck.type].halfLength;
    Object.assign(p,{x:-(span+.01)*c,z:-(span+.01)*s,angle:yaw,recoilDir:yaw,recoilVel:8});
    const start=p.x;
    stepGame(game);
    assert.equal(p.x,start);
    Object.assign(p,{x:-(span-.15)*c,z:-(span-.15)*s,recoilVel:0});
    const overlapX=p.x;
    advance(game,15,{drive:1});
    assert.equal(p.x,overlapX);
    advance(game,120,{drive:-1});
    assert.ok(p.x*c+p.z*s < -span);
});

test('a long sweep cannot skip a parked hull and collision resolves identically from a paused snapshot',()=>{
    const game=runway(),p=game.player,other=game.enemies[0];
    const box=hullBox(other,vehicles[other.type]);
    assert.equal(clearHullMotion(box,p,12,0,0,vehicles[p.type]),false);
    advance(game,65,{drive:1});
    const replay=structuredClone(game);
    pauseGame(game);
    const paused=structuredClone(game);
    advance(game,100,{drive:1});assert.deepEqual(game,paused);
    pauseGame(game);
    for(let i=0;i<120;i++){
        advance(game,2,{drive:1});
        stepGame(replay,{drive:1});stepGame(replay,{drive:1});
    }
    assert.deepEqual(game,replay);
});
