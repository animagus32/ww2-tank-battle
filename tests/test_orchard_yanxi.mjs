import assert from 'node:assert/strict';
import test from 'node:test';
import {beginGame,createGame,pauseGame,stepGame} from '../lib/orchard-game.mjs';
import {maps} from '../lib/orchard-maps.mjs';
import {findRoute} from '../lib/orchard-path.mjs';
import vehicles from '../lib/orchard-vehicles.json' with {type:'json'};

const board=maps.yanxi.board;
const square={x:35,z:-8};
const fullRoster={mixed:true,playerIndex:0,friendly:['sherman',...Array(5).fill('sdkfz222')],
    enemy:Array(6).fill('sdkfz222')};

test('a solo driver can pause on the bridge and steer through both gates to the market',()=>{
    const game=createGame(1,undefined,'normal','yanxi','drive');
    const p=game.player;
    assert.deepEqual([p.x,p.z],board.driveRoute[0]);
    assert.deepEqual(board.driveRoute.at(-1),[square.x,square.z]);
    assert.equal(p.angle,p.gun);
    assert.equal(game.allies.length+game.enemies.length,0);
    beginGame(game);
    // Replay a keyboard run, with two left turns and a correction after each one.
    for(let i=0;i<111;i++){
        if(i===40){
            const before=structuredClone(game);
            pauseGame(game);
            stepGame(game,{drive:1});
            pauseGame(game);
            assert.deepEqual(game,before);
        }
        const left=(i>=59&&i<63)||(i>=83&&i<85);
        const right=(i>=70&&i<74)||(i>=95&&i<97);
        for(let tick=0;tick<6;tick++)stepGame(game,{drive:1,steer:Number(right)-Number(left)});
    }
    for(let tick=0;tick<1200;tick++)stepGame(game);
    assert.equal(game.mode,'playing');
    assert.ok(p.x>=26&&p.x<=44&&p.z>=-15&&p.z<=-1);
    assert.equal(game.enemies.length+game.respawns.length+game.score,0);
    const match=createGame(1,undefined,'normal','yanxi');
    assert.equal(match.enemies.length,3);
    assert.equal(match.rules.respawn,true);
});

test('Yanxi deploys a full platoon clear of scenery, with the player lined up for the west gate',()=>{
    const game=createGame(17,fullRoster,'normal','yanxi','classic');
    assert.deepEqual([game.player.x,game.player.z,game.player.angle],[-65,5,0]);
    assert.equal(game.allies.length,5);
    assert.equal(game.enemies.length,6);
    for(const unit of [game.player,...game.allies,...game.enemies]){
        assert.equal(board.hullContact(unit.x,unit.z,unit.angle,vehicles[unit.type],[]),null);
    }
    const single=createGame(17,{mixed:true,friendly:['sherman'],enemy:['panzer4']},'normal','yanxi','classic');
    single.enemies[0].trackTimer=1000;
    single.enemies[0].nextShotAt=1000;
    beginGame(single);
    for(let i=0;i<780&&single.player.x<-30;i++)stepGame(single,{drive:1});
    assert.ok(single.player.x>=-30,'straight driving should cross the bridge and clear the first gate');
});

const lanes={
    bridge:board.driveRoute,
    mountain:[[-87,34],[-83,8],[-78,-20],[-66,-40],[-59,-47],[-41,-62],[-32,-71],[-16,-74],[0,-75],
        [3,-69],[3,-48],[13,-39],[34,-35],[41,-25],[35,-8]],
    ford:[[-87,34],[-67,43],[-48,51],[-22,51],[-1,44.4],[9,44],[16,43.9],[20.5,43.7],[23,43],
        [23,36],[24,26],[36,19],[50,11],[50,-1],[35,-8]]
};
for(const [name,points] of Object.entries(lanes)){
    test('Yanxi '+name+' route has continuous vehicle clearance and reaches the market seal',()=>{
        for(let i=1;i<points.length;i++){
            const [x,z]=points[i-1],[endX,endZ]=points[i];
            const dx=endX-x,dz=endZ-z,angle=Math.atan2(dz,dx);
            const count=Math.ceil(Math.hypot(dx,dz)*2);
            for(let k=0;k<=count;k++){
                const t=k/count,px=x+t*dx,pz=z+t*dz;
                assert.equal(board.hullContact(px,pz,angle,vehicles.sherman,[]),null,
                    'blocked at '+px.toFixed(1)+', '+pz.toFixed(1));
            }
        }
        const [x,z]=points[Math.floor(points.length/2)];
        const game=createGame(43,{mixed:true,friendly:['sherman'],enemy:['panzer4']},'normal','yanxi','classic');
        const unit={...game.player,x,z};
        const route=findRoute({...game,player:unit,enemies:[]},unit,square);
        assert.ok(route.length>0);
        assert.ok(Math.hypot(route.at(-1).x-square.x,route.at(-1).z-square.z)<2);
    });
}

test('Yanxi preserves bridge crests, vault openings, shallow paving and deep water',()=>{
    assert.deepEqual(board.plaza,[26,-15,44,-1]);
    assert.ok(board.terrainHeight(-48,5)>2.30);
    assert.ok(board.terrainHeight(-50,-55)>2.20);
    assert.ok(board.terrainHeight(-65,5)<.70);
    assert.ok(board.terrainHeight(-1,44.4)<-.8);
    assert.ok(board.roadCover(-1,44.4)>.9&&board.coverHeight(-1,44.4)<=.4);
    assert.ok(board.waterAt(-48,20)&&board.coverHeight(-48,20)>.4);
    assert.equal(board.waterAt(-48,5),false);
    for(const [x,z] of [[-34,5],[-12,-3],[3,-65],[23,36]]){
        assert.equal(board.coverHeight(x,z),0);
        assert.equal(board.solidAtHeight(x,z,1.55),false);
        assert.ok(board.solidAtHeight(x,z,5.5),'vault masonry is missing above the open gate');
    }
});
