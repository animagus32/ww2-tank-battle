import test from 'node:test';
import assert from 'node:assert/strict';
import {boardOf, defaultMap, getMap, mapList, maps} from '../lib/orchard-maps.mjs';
import {makeMinimap} from '../lib/orchard-minimap.mjs';
import {stationBoard} from '../lib/orchard-station-board.mjs';
import {stationSpawnCandidates} from '../lib/orchard-station-layout.mjs';
import {createGame, defaultRoster, maxTeamSize} from '../lib/orchard-game.mjs';
import {surface as stationSurface} from '../runtime/bocage/station-ground.mjs';

function stubCanvas(){
    const calls={rects:[],labels:[]};
    const ctx={
        createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4),width:w,height:h}),
        putImageData:()=>{},drawImage:()=>{},save:()=>{},restore:()=>{},beginPath:()=>{},closePath:()=>{},
        arc:()=>{},moveTo:()=>{},lineTo:()=>{},fill:()=>{},stroke:()=>{},setLineDash:()=>{},
        translate:()=>{},rotate:()=>{},scale:()=>{},measureText:()=>({width:10}),
        fillRect:(...a)=>calls.rects.push(a),strokeRect:()=>{},
        fillText:(text,x,y)=>calls.labels.push([text,x,y]),strokeText:()=>{}
    };
    return {width:0,height:0,getContext:()=>ctx,calls};
}

const bigRoster={
    friendlyFaction:'us',mixed:false,
    friendly:['sherman','pershing','chaffee','sherman','tiger1','panzer4'],
    enemy:['panzer4','tiger1','tiger2','panzer4','sherman','chaffee'],
    playerIndex:0
};

test('the registry keeps the town as default and offers the station beside it',()=>{
    assert.equal(defaultMap,'town');
    assert.deepEqual(mapList.map(m=>m.id),['town','station']);
    assert.equal(maps.station.glb,'drive-station.glb');
    assert.equal(getMap('station').board,stationBoard);
    assert.equal(getMap('missing').id,'town');
    assert.equal(boardOf({map:'station'}),stationBoard);
    assert.equal(boardOf({map:'town'}),maps.town.board);
    assert.equal(boardOf(undefined),maps.town.board);
});

test('the station surface bakes the yard, the crossing and the freight wagons',()=>{
    assert.equal(stationSurface.halfWidth,100);
    assert.equal(stationSurface.halfDepth,70);
    assert.deepEqual(stationSurface.landmarks.map(l=>l[0]),['车站','道口','货场','机务段','货棚']);
    assert.equal(stationSurface.bricks.length,12);
    assert.ok(stationSurface.patrol.length>=16);
    assert.ok(stationSurface.buildings.length>=10);
    assert.equal(stationSurface.props.filter(p=>p[5]==='wagon').length,15);
    assert.deepEqual(stationSurface.plaza,[-26,-4,6,13]);
    assert.equal(stationBoard.id,'station');
    assert.deepEqual(stationBoard.landmarks.map(l=>l.name),['车站','道口','货场','机务段','货棚']);
    assert.equal(stationBoard.brickSites.length,12);
    assert.equal(stationBoard.buildings.length,stationSurface.buildings.length);
});

test('the station house, platform and wagons are cover while the crossing stays drivable',()=>{
    // Station house on the island platform, Blender (-14, 21.4).
    assert.ok(stationBoard.coverHeight(-14,-21.4)>6,'the station house is not solid');
    assert.ok(stationBoard.shellCoverHeight(-14,-21.4)>6,'the station house does not stop shells');
    // Platform deck outside the building footprint.
    assert.ok(stationBoard.coverHeight(0,-18.9)>.6&&stationBoard.coverHeight(0,-18.9)<1.2,'the platform is the wrong height');
    // A freight wagon in the east goods yard.
    assert.ok(stationBoard.coverHeight(24,-43)>3,'the wagon is not cover');
    // The station road over the through line stays open.
    assert.equal(stationBoard.coverHeight(12,-14),0);
    assert.ok(stationBoard.roadCover(12,-14)>.9,'the level crossing is not a road');
    assert.equal(stationBoard.coverHeight(12,-32),0);
    // The forecourt square is paved.
    assert.ok(stationBoard.roadCover(-10,4)>.9);
});

test('the island platform reads as a raised paved strip with the house on it',()=>{
    // The paved walkway along the platform edge (Blender Y 16.4 -> game z -16.4).
    for(const x of [-28,-24,-20,-10,0]){
        const deck=stationBoard.coverHeight(x,-16.4);
        assert.ok(deck>.6&&deck<1.2,'the platform deck is not raised at x='+x);
    }
    // The station house stands on the north half of the same platform.
    assert.ok(stationBoard.coverHeight(-14,-21.4)>6);
    const house=stationBoard.landmarks.find(l=>l.name==='车站');
    assert.deepEqual([house.x,house.z],[-14,-21.4]);
    // The open end of the platform stays clear for the east shelter.
    assert.equal(stationBoard.coverHeight(0,-14),0);
});

test('the station keeps a wide open lane and only a seventh of the field blocked',()=>{
    let blocked=0,total=0;
    for(let z=-69.5;z<70;z+=1)for(let x=-99.5;x<100;x+=1){
        total++;
        if(stationBoard.coverHeight(x,z)>.40)blocked++;
    }
    assert.ok(blocked/total<.12,'the station is too crowded to drive through');
    // The arterial road from the south to the far side of the yard is clear.
    for(let z=-40;z<50;z+=1)assert.equal(stationBoard.coverHeight(12,z),0,'the station road is blocked');
});

test('both sides of the station have enough starting slots for a full team',()=>{
    for(const west of [true,false]){
        const candidates=stationSpawnCandidates(west);
        assert.ok(candidates.length>=10,'not enough staging candidates');
        for(const c of candidates)assert.ok(Math.abs(c.x)<100&&Math.abs(c.z)<70,'a slot sits outside the field');
    }
    const game=createGame(20240607,bigRoster,'hard','station');
    assert.equal(game.map,'station');
    assert.equal(game.allies.length,maxTeamSize-1);
    assert.equal(game.enemies.length,maxTeamSize);
    const friends=[game.player,...game.allies],enemies=game.enemies;
    assert.ok(friends.every(v=>v.x<-40),'the friendly team did not deploy on the west side');
    assert.ok(enemies.every(v=>v.x>40),'the enemy team did not deploy on the east side');
    for(const v of [...friends,...enemies]){
        assert.ok(stationBoard.inField(v.x,v.z),'a tank spawned outside the field');
        assert.ok(stationBoard.coverHeight(v.x,v.z)<=.40,'a tank spawned inside cover');
    }
});

test('a station match replays identically and the town keeps its own opening',()=>{
    const place=s=>[s.player,...s.allies,...s.enemies].map(v=>[v.type,v.x,v.z]);
    const station=createGame(20240607,bigRoster,'hard','station');
    assert.deepEqual(place(createGame(20240607,bigRoster,'hard','station')),place(station));
    assert.ok(JSON.parse(JSON.stringify(station)),'the match snapshot is not serialisable');
    // The town opening is unchanged: same seed, same teams, same starting slots.
    assert.deepEqual(place(createGame(20240607,bigRoster,'hard','town')),[
        ['sherman',-78,5.1],['pershing',-67,41.4],['chaffee',-68,-6.6],['sherman',-88,-40.6],
        ['sherman',-78,38.6],['sherman',-82,18],
        ['panzer4',78,6.4],['tiger1',88,-9.4],['tiger2',82,-26],['panzer4',74,18],['panzer4',67,41.4],['panzer4',67,-40.6]
    ]);
    assert.notDeepEqual(place(station),place(createGame(20240607,bigRoster,'hard','town')));
});

test('the default roster still deploys on either battlefield',()=>{
    for(const id of ['town','station']){
        const game=createGame(147,defaultRoster,'hard',id);
        assert.equal(game.map,id);
        assert.ok(game.player&&game.enemies.length>=2);
        const board=boardOf(game);
        for(const v of [game.player,...game.allies,...game.enemies]){
            assert.ok(board.inField(v.x,v.z),'a tank spawned outside the field on '+id);
        }
    }
});

test('the minimap paints every building, wagon and landmark of both battlefields',()=>{
    const created=[];
    globalThis.document={
        documentElement:{lang:'zh'},
        createElement:tag=>{
            if(tag!=='canvas')return {};
            const canvas=stubCanvas();
            created.push(canvas);
            return canvas;
        }
    };
    try{
        for(const board of [maps.town.board,stationBoard]){
            created.length=0;
            const canvas=stubCanvas();
            const draw=makeMinimap(canvas,board);
            assert.equal(typeof draw,'function');
            const state={
                bricks:board.brickSites.map(([x,z])=>({x,z,hp:2})),
                wrecks:[],player:{x:0,z:0,hp:3,angle:0,gun:0,friendly:true},allies:[],enemies:[]
            };
            draw(state);
            const rects=created.concat(canvas).reduce((sum,c)=>sum+c.calls.rects.length,0);
            const expected=board.buildings.length+board.props.length+board.brickSites.length;
            assert.ok(rects>=expected,'the minimap skipped buildings on '+board.id);
            const labels=created.concat(canvas).reduce((sum,c)=>sum+c.calls.labels.length,0);
            assert.ok(labels>=board.landmarks.length,'the minimap skipped landmarks on '+board.id);
        }
    }finally{
        delete globalThis.document;
    }
});
