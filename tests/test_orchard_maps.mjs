import test from 'node:test';
import assert from 'node:assert/strict';
import {boardOf, defaultMap, getMap, mapList, maps} from '../lib/orchard-maps.mjs';
import {makeMinimap} from '../lib/orchard-minimap.mjs';
import {findRoute} from '../lib/orchard-path.mjs';
import {stationBoard} from '../lib/orchard-station-board.mjs';
import {stationSpawnCandidates} from '../lib/orchard-station-layout.mjs';
import {aimPoint, beginGame, createGame, defaultRoster, maxTeamSize, rosterCost, solveGunAngles, stepGame, traceAimRay} from '../lib/orchard-game.mjs';
import {surface as stationSurface} from '../runtime/bocage/station-ground.mjs';
import vehicles from '../lib/orchard-vehicles.json' with {type:'json'};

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

test('the map registry offers six battlefields with the town as default',()=>{
    assert.equal(defaultMap,'town');
    assert.deepEqual(mapList.map(m=>m.id),['town','station','quayside','windmill','airfield','yanxi']);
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
    assert.ok(stationBoard.terrainHeight(0,-18.9)>1 && stationBoard.coverHeight(0,-18.9)===0);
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
        const deck=stationBoard.terrainHeight(x,-16.4);
        assert.ok(deck>.9&&deck<1.3,'the platform deck is not raised at x='+x);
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

test('the default roster deploys on every battlefield',()=>{
    for(const id of ['town','station','quayside','windmill','airfield','yanxi']){
        const game=createGame(147,defaultRoster,'hard',id);
        assert.equal(game.map,id);
        assert.ok(game.player&&game.enemies.length>=2);
        const board=boardOf(game);
        for(const v of [game.player,...game.allies,...game.enemies]){
            assert.ok(board.inField(v.x,v.z),'a tank spawned outside the field on '+id);
        }
    }
});

test('routing keeps row-major ties, compares the next ring and reopens destroyed brick cells',()=>{
    const s=createGame(147,'sherman','hard','town'),p=s.player;
    s.allies=[];s.enemies=[];s.bricks=[];
    Object.assign(p,{x:-82,z:10});
    const midpoint={x:-72.75,z:6},first={x:-73.5,z:6};
    const end=(target,accept)=>findRoute(s,p,target,accept).at(-1);
    assert.deepEqual(end(midpoint),first);
    // The first eligible ring contains a diagonal cell farther than the next ring's axial cell.
    const eligible=n=>(n.x===-75 && n.z===6)||(n.x===-70.5 && n.z===4.5);
    assert.deepEqual(end({x:-72.74,z:6.74},eligible),{x:-75,z:6});
    s.bricks.push({...first,hp:1});
    assert.notDeepEqual(end(midpoint),first);
    s.bricks[0].hp=0;
    assert.deepEqual(end(midpoint),first);
});

test('the minimap paints the buildings, props and landmarks of every battlefield',()=>{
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
        for(const board of mapList.map(map=>map.board)){
            created.length=0;
            const canvas=stubCanvas();
            let picked;
            const draw=makeMinimap(canvas,board,point=>{picked=point;});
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
            for(const width of [164,440]){
                const rect={left:18,top:55,width,height:width*canvas.height/canvas.width};
                canvas.getBoundingClientRect=()=>rect;
                for(const lm of board.landmarks){
                    const [,x,y]=canvas.calls.labels.find(([label])=>label===lm.name);
                    canvas.onclick({clientX:rect.left+x*2*rect.width/canvas.width,
                        clientY:rect.top+(y+8)*2*rect.height/canvas.height});
                    assert.ok(Math.hypot(picked.x-lm.x,picked.z-lm.z)<1e-8,lm.name);
                }
                canvas.onclick({clientX:rect.left,clientY:rect.top});
                assert.deepEqual(picked,{x:-board.fieldBounds.x,z:-board.fieldBounds.z});
                canvas.onclick({clientX:rect.left+rect.width,clientY:rect.top+rect.height});
                assert.deepEqual(picked,board.fieldBounds);
            }
        }
    }finally{
        delete globalThis.document;
    }
});

test('Quayside Market bakes the full district and deploys both full teams on open roads',()=>{
    const board=maps.quayside.board;
    assert.deepEqual(board.fieldBounds,{x:180,z:120});
    assert.ok(board.buildings.filter(b=>b[5]).length>board.buildings.length/2);
    assert.ok(board.coverHeight(5,-102)>.4);
    assert.equal(board.coverHeight(0,-31),0);
    assert.equal(board.coverHeight(0,0),0);
    // High market awning above open pavement. It remains in the visual/shot heightfield.
    assert.equal(board.coverHeight(14,-95.5),0);
    assert.equal(board.solidAtHeight(14,-95.5,1.7),false);
    const canopy=board.shellCoverHeight(14,-95.5);
    assert.ok(canopy>3 && board.solidAtHeight(14,-95.5,canopy));
    for(const west of [true,false]){
        const slots=board.spawnCandidates(west);
        assert.equal(slots.length,12);
        assert.ok(slots.every(p=>board.inField(p.x,p.z)&&board.coverHeight(p.x,p.z)<=.4&&board.roadCover(p.x,p.z)>.5));
        for(const {x,z} of slots){
            for(const dx of [-3.08,0,3.08])for(const dz of [-1.65,0,1.65]){
                assert.ok(board.coverHeight(x+dx,z+dz)<=.4,`blocked starting hull at (${x}, ${z})`);
            }
        }
    }
    for(const mode of ['classic','respawn']){
        const create=()=>createGame(194406,bigRoster,'normal','quayside',mode);
        const match=create();
        assert.deepEqual(match,create());
        const tanks=[match.player,...match.allies,...match.enemies];
        assert.equal(tanks.length,12);
        assert.ok(tanks.every(v=>board.inField(v.x,v.z)&&board.coverHeight(v.x,v.z)<=.4));
    }
});

test('a heavy tank scrapes along the market wall and can reverse while turning away',()=>{
    const game=createGame(19,{mixed:true,friendlyFaction:'us',friendly:['tiger2'],enemy:['sherman']},'normal','quayside','respawn');
    game.enemies=[];game.mode='playing';
    const p=game.player,board=maps.quayside.board;
    const c=Math.cos(.13),s=Math.sin(.13);
    Object.assign(p,{x:5-8*c-11*s,z:-(101.8-8*s+11*c),angle:.27,speed:5});
    let brushes=0;
    function drive(n,input){
        for(let i=0;i<n;i++){
            if(board.hullContact(p.x+.16*Math.cos(p.angle),p.z+.16*Math.sin(p.angle),p.angle,vehicles.tiger2,game.bricks))brushes++;
            stepGame(game,input,1/60);
            assert.equal(board.hullContact(p.x,p.z,p.angle,vehicles.tiger2,game.bricks),null);
        }
    }
    drive(150,{drive:1});
    assert.ok(brushes>60 && p.x>8 && p.speed>3,'glancing contact stopped forward travel');
    drive(300,{drive:-1});
    assert.ok(p.speed<0);
    const x=p.x,z=p.z;
    drive(210,{drive:-1});
    drive(64,{drive:-1,steer:.60});
    assert.ok(x-p.x>2 && p.z<z && p.angle>.65,'could not steer and back away');
});

test('head-on contact stops at the brick face and a shallow overlapping snapshot can back out',()=>{
    const game=createGame(19,{mixed:true,friendlyFaction:'us',friendly:['tiger2'],enemy:['sherman']},'normal','quayside','respawn');
    game.enemies=[];game.mode='playing';
    game.bricks=[{x:0,z:2,hp:2}];
    const p=game.player,face=2+.54+vehicles.tiger2.halfLength;
    Object.assign(p,{x:0,z:9,angle:-Math.PI/2});
    for(let i=0;i<250;i++)stepGame(game,{drive:1},1/60);
    assert.ok(Math.abs(p.x)<.001 && Math.abs(p.z-face)<.005 && p.speed===0);
    p.z-=.18;
    for(let i=0;i<210;i++)stepGame(game,{drive:-1},1/60);
    assert.ok(p.z>face+1);
    game.bricks[0].hp=0;
    for(let i=0;i<520;i++)stepGame(game,{drive:1},1/60);
    assert.ok(p.z<2,'a removed brick still blocks the hull');
});

test('a Tiger II drives the church bend, market turn and quay with the baked rubble in place',()=>{
    const roster={mixed:true,friendlyFaction:'us',friendly:['tiger2'],enemy:['tiger2']};
    const game=createGame(194406,roster,'normal','quayside','respawn');
    game.mode='playing';
    game.enemies=[]; // Isolate the driving surface from other moving vehicles.
    const tank=game.player,board=maps.quayside.board;
    Object.assign(tank,{x:-163,z:73,angle:-.21});
    assert.ok(board.coverHeight(-150,-113)>.4);
    assert.equal(board.shellCoverHeight(-150,-113),0);
    for(const [x,z] of [[-145,68],[-113,57],[-94,46],[-67,24],[-34,12],[-8,1],[17,-9],
        [23,-28],[34,-54],[41,-91],[29,-107],[19,-114],[0,-113],[-17,-110],[-33,-107],[-45,-105],[-49,-101],[-49,-88],[-41,-81],[1,-88],[-41,-81],[-82,-72],[-120,-66],[-148,-62]]){
        const distance=()=>Math.hypot(x-tank.x,z-tank.z);
        for(let i=0;i<1100&&distance()>1.15;i++){
            const bearing=Math.atan2(z-tank.z,x-tank.x)-tank.angle;
            const turn=Math.atan2(Math.sin(bearing),Math.cos(bearing));
            stepGame(game,{steer:Math.max(-1,Math.min(1,turn*2.8)),drive:Math.abs(turn)<.23?.95:0},1/60);
        }
        assert.ok(distance()<=1.15,`could not drive through (${x}, ${z})`);
    }
});

test('first visit selects veteran and compact, similarly priced teams on each map',()=>{
    const expected={
        town:[3,'panzer4'],station:[3,'t34'],quayside:[4,'sherman'],
        windmill:[2,'panhard178'],airfield:[4,'sherman'],yanxi:[3,'sherman']
    };
    for(const [id,[size,lead]] of Object.entries(expected)){
        const game=createGame(12,undefined,undefined,id);
        assert.equal(game.difficulty,'veteran');
        assert.equal(game.player.type,lead,id);
        assert.deepEqual([game.allies.length+1,game.enemies.length],[size,size],id);
        const {friendly,enemy}=game.roster;
        assert.ok(Math.abs(rosterCost(friendly)-rosterCost(enemy))<=7,id);
    }
    const custom=createGame(12,defaultRoster,'easy','quayside');
    assert.equal(custom.difficulty,'easy');
    assert.equal(custom.allies.length,2);
});

test('the plaza, loading arches and dye works each open onto two visible, hittable streets',()=>{
    const streets=[
        [-34,15,[[-21.1,-16.5],[-26,43.9]]],
        [-96.59,-71.96,[[-101.83,-102.52],[-117.59,-67.96]]],
        [76.5,-30.2,[[94.3,-1.2],[47.7,-21.9]]]
    ];
    for(const [x,z,targets] of streets)for(const [tx,tz] of targets){
        const game=createGame(194406,{friendlyFaction:'de',friendly:['tiger1'],enemy:['sherman']},'veteran','quayside','classic');
        const p=game.player,enemy=game.enemies[0];
        game.mode='playing';
        const yaw=Math.atan2(tz-z,tx-x);
        Object.assign(p,{x,z,gun:yaw,angle:yaw});
        Object.assign(enemy,{x:tx,z:tz,angle:.24,trackTimer:5,cooldown:5});
        p.pitch=solveGunAngles(game,p,{x:tx,y:1.62,z:tz}).pitch;
        assert.equal(aimPoint(game,p).hitUnit,enemy);
        for(let i=0;i<70;i++)stepGame(game,{fire:i===0,yaw,pitch:p.pitch});
        assert.ok(enemy.spotted);
        assert.ok(game.events.some(e=>e.playerShot && e.targetId===enemy.id));
    }
});

test('masonry beside the new openings and between opposite deployments still blocks sight',()=>{
    const g=createGame(99,undefined,undefined,'quayside'),board=maps.quayside.board;
    g.allies=[];g.enemies=[];
    const ray=(x,z,yaw,range)=>traceAimRay(g,{x,y:1.75,z},{x:Math.cos(yaw),y:0,z:Math.sin(yaw)},g.player,range);
    for(const [x,z,yaw] of [[-34,15,4.75],[-96.59,-71.96,-1.92],[76.5,-30.2,1.47]])
        assert.equal(ray(x,z,yaw,34).target,'cover');
    for(const a of board.spawnCandidates(true))for(const c of board.spawnCandidates(false)){
        const dx=c.x-a.x,dz=c.z-a.z;
        assert.equal(ray(a.x,a.z,Math.atan2(dz,dx),Math.hypot(dx,dz)).target,'cover');
    }
});

test('heavy vehicles reach the market from either side and the city replays fixed steps',()=>{
    const roster={mixed:true,friendlyFaction:'us',friendly:['tiger2'],enemy:['tiger2']};
    const run=()=>createGame(194406,roster,'normal','quayside');
    const game=run(), square={x:0,z:0};
    for(const tank of [game.player,game.enemies[0]]){
        const path=findRoute(game,tank,square);
        assert.ok(path.length>0);
        assert.ok(Math.hypot(path.at(-1).x,path.at(-1).z)<2);
    }
    const repeat=run();
    for(const state of [game,repeat]){
        state.mode='playing';
        for(let i=0;i<90;i++)stepGame(state,{drive:.7},1/60);
    }
    assert.deepEqual(game,repeat);
});

test('the town orchard banks screen the roadside but leave sight through the yard gates',()=>{
    const roster={mixed:true,friendlyFaction:'de',friendly:['tiger2'],enemy:['sherman']};
    const views=[
        [[-62.5,-16.8],[-51,-16.8],false], // Northwest bank
        [[49,15],[61,15],false],           // Southeast bank
        [[-46,-13],[-46,-30],true],       // West gate
        [[50,-12],[50,-29],true]          // East gate
    ];
    for(const [[x,z],[targetX,targetZ],visible] of views){
        const game=createGame(20,roster,'normal','town','respawn');
        beginGame(game);
        const angle=Math.atan2(targetZ-z,targetX-x);
        Object.assign(game.player,{x,z,angle,gun:angle});
        Object.assign(game.enemies[0],{x:targetX,z:targetZ});
        for(let tick=0;tick<12;tick++)stepGame(game);
        assert.equal(game.enemies[0].spotted,visible,`orchard sight line from ${x}, ${z}`);
    }
});

test('heavy vehicles fit through the town yard openings and the diagonal orchard track',()=>{
    const board=maps.town.board,game=createGame(19,undefined,'normal','town');
    const crossings=[
        [[-61.5,-27],[-61.5,25]], [[-46,-30],[-46,30]],
        [[50.5,-27],[50.5,29]], [[69,11],[69,31]], [[8.04,-8],[2.72,6]]
    ];
    for(const [[x,z],[tx,tz]] of crossings){
        const steps=Math.ceil(2*Math.hypot(tx-x,tz-z)),angle=Math.atan2(tz-z,tx-x);
        for(let i=0;i<=steps;i++){
            const px=x+(tx-x)*i/steps,pz=z+(tz-z)*i/steps;
            assert.equal(board.hullContact(px,pz,angle,vehicles.tiger2,game.bricks),null,`blocked at ${px}, ${pz}`);
        }
    }
});

test('Windmill Hill keeps the square, three roads and the aqueduct opening drivable',()=>{
    const board=maps.windmill.board;
    assert.deepEqual(board.fieldBounds,{x:100,z:70});
    assert.equal(board.roadCover(0,0),1);
    assert.ok(board.coverHeight(0,-20)>8,'windmill tower');
    assert.ok(board.coverHeight(6,39)>8,'aqueduct pier');
    assert.equal(board.coverHeight(0,39),0,'arch is open');
    assert.equal(board.solidAtHeight(0,39,3),false);
    assert.equal(board.solidAtHeight(0,39,8),true);
    for(const side of [true,false]){
        for(const p of board.spawnCandidates(side)){
            assert.ok(board.roadCover(p.x,p.z)>.5);
            assert.equal(board.hullContact(p.x,p.z,p.angle,vehicles.tiger2,[]),null);
        }
    }

    const roster={mixed:true,friendlyFaction:'de',friendly:['tiger2'],enemy:['sherman']};
    const paths=[
        [[-81,-4],[-76,-24],[-60,-45],[-36,-49],[-12,-40],[11,-43],[37,-49],[62,-44],[75,-25],[81,-4]],
        [[-84,0],[-62,-2],[-35,1],[0,0],[35,-1],[61,2],[84,0]],
        [[-82,5],[-76,30],[-59,46],[-33,45],[0,53],[33,46],[57,49],[75,29],[82,5]],
        [[0,53],[0,39],[1,26],[0,14],[0,0]]
    ];
    for(const [[x,z],...waypoints] of paths){
        const game=createGame(42,roster,'normal','windmill','respawn');
        game.mode='playing';game.enemies=[];game.waves=null; // Isolate the lanes from moving vehicles.
        const tank=game.player;
        Object.assign(tank,{x,z,angle:Math.atan2(waypoints[0][1]-z,waypoints[0][0]-x)});
        for(const [tx,tz] of waypoints){
            const distance=()=>Math.hypot(tx-tank.x,tz-tank.z);
            for(let tick=0;tick<1100 && distance()>1.2;tick++){
                const bearing=Math.atan2(tz-tank.z,tx-tank.x)-tank.angle;
                const turn=Math.atan2(Math.sin(bearing),Math.cos(bearing));
                stepGame(game,{steer:Math.max(-1,Math.min(1,turn*2.8)),drive:Math.abs(turn)<.23?.95:0},1/60);
            }
            assert.ok(distance()<=1.2,`blocked on approach to (${tx}, ${tz}) at (${tank.x}, ${tank.z}), ${game.mode}, t=${game.time}`);
        }
    }
});

test('Windmill Hill banks screen both lanes and leave four marked crossings through the flowers',()=>{
    const board=maps.windmill.board;
    for(const [x,z] of [[-30,-56],[61,-33],[-23,56],[34,37.5]]){
        assert.ok(board.solidAtHeight(x,z,2),`missing hedge at ${x}, ${z}`);
    }
    for(const [x,z] of [[-30,37.5],[22,57]]){
        assert.equal(board.coverHeight(x,z),0);
        assert.ok(board.solidAtHeight(x,z,.4) && !board.solidAtHeight(x,z,2));
    }
    const crossings=[
        [[-47,-65],[-46,-58],[-45,-48],[-44,-37],[-40,-30],[-34,-26]],
        [[50,-65],[47,-57],[47,-47],[48,-36],[42,-29],[36,-25]],
        [[-46,29],[-48,39],[-47,47],[-45,58],[-43,66]],
        [[48,30],[47,40],[46,48],[44.5,59],[44,66]],
    ];
    for(const path of crossings){
        for(let j=1;j<path.length;j++){
            const [x,z]=path[j-1],dx=path[j][0]-x,dz=path[j][1]-z;
            const steps=Math.ceil(2*Math.hypot(dx,dz)),angle=Math.atan2(dz,dx);
            for(let i=0;i<=steps;i++){
                const px=x+dx*i/steps,pz=z+dz*i/steps;
                assert.ok(board.roadCover(px,pz)>.6);
                assert.equal(board.hullContact(px,pz,angle,vehicles.tiger2,[]),null);
                assert.equal(board.solidAtHeight(px,pz,1.6),false);
            }
        }
    }
});

test('airfield starts spread both teams across the apron and keep the selected seat central',()=>{
    const board=maps.airfield.board;
    const starts=new Set();
    for(let i=1;i<=24;i++){
        const seed=Math.imul(i,0x9e3779b1)>>>0;
        for(let size=1;size<=maxTeamSize;size++){
            const roster={friendlyFaction:'us',friendly:Array(size).fill('sherman'),
                enemy:Array(size).fill('panzer4'),playerIndex:size-1};
            const game=createGame(seed,roster,'normal','airfield');
            assert.equal(game.player.band,'center');
            assert.equal(game.player.id,size-1);
            for(const team of [[game.player,...game.allies],game.enemies]){
                assert.equal(team.length,size);
                for(const [j,v] of team.entries()){
                    assert.equal(board.hullContact(v.x,v.z,v.angle,vehicles[v.type],game.bricks),null);
                    for(const u of team.slice(j+1)){
                        assert.ok(Math.hypot(v.x-u.x,v.z-u.z)>=(size<=4?15:8.5));
                    }
                }
            }
            if(size===4){
                const opening=s=>[s.player,...s.allies,...s.enemies].map(v=>[v.x,v.z]);
                const positions=opening(game);
                assert.deepEqual(positions,opening(createGame(seed,roster,'normal','airfield')));
                starts.add(JSON.stringify(positions));
            }
        }
    }
    assert.ok(starts.size>1);
});

test('Grass Airfield keeps the strip, service loop and apron reachable for both full rosters',()=>{
    const board=maps.airfield.board;
    assert.deepEqual(board.fieldBounds,{x:200,z:120});
    assert.deepEqual(board.plaza,[-12,-35,12,-19]);
    for(const [x,z] of [[-51,-50],[54,-53],[-6,-66],[9,-66],[13,-44],[-117,-48]]){
        assert.ok(board.coverHeight(x,z)>3);
        assert.ok(board.solidAtHeight(x,z,2));
    }
    // The outer bay is open towards the service lane but its earth bank is solid.
    assert.equal(board.coverHeight(-89,57),0);
    assert.ok(board.solidAtHeight(-89,74,1));
    assert.ok(board.coverHeight(-89,74)>1.8);
    // Check both sides of the J-Type door and the long T2 side wall.
    for(const [inside,outside] of [[[-51,-41.5],[-51,-39]],[[65.5,-69],[67,-69]]]){
        assert.ok(board.coverHeight(...inside)>3);
        assert.equal(board.coverHeight(...outside),0);
    }
    // Sample the parked L-4H fuselage and its wing at the height of the imported airframe.
    assert.ok(board.solidAtHeight(-35,-32,.8));
    assert.ok(board.solidAtHeight(-33,-35,1.8));
    assert.equal(board.solidAtHeight(-33,-35,1.5),false);
    assert.equal(board.hullContact(-35,-24,0,vehicles.sherman,[]),null);
    const game=createGame(42,bigRoster,'normal','airfield');
    const tanks=[game.player,...game.allies,...game.enemies];
    assert.equal(tanks.length,12);
    for(const [i,tank] of tanks.entries()){
        assert.equal(board.hullContact(tank.x,tank.z,tank.angle,vehicles[tank.type],[]),null);
        for(const other of tanks.slice(i+1))assert.ok(Math.hypot(tank.x-other.x,tank.z-other.z)>7);
    }
    for(const tank of [game.player,game.enemies[0]]){
        const route=findRoute(game,tank,{x:0,z:-27});
        assert.ok(route.length && Math.hypot(route.at(-1).x,route.at(-1).z+27)<4);
    }
    for(let x=-150;x<=150;x+=2){
        for(const z of [-14,0,14,71*(1-(x/162)**2)**2]){
            assert.ok(board.roadCover(x,z)>.7);
            assert.equal(board.hullContact(x,z,0,vehicles.tiger2,[]),null);
        }
    }
});

test('the airfield banks screen the service road and leave two drivable gaps into the runway',()=>{
    const roster={friendlyFaction:'us',friendly:['sherman'],enemy:['panzer4']};
    const board=maps.airfield.board;
    for(const [x,gap] of [[-60,false],[-32,true],[-7,false],[41,true],[60,false]]){
        const laneZ=71*(1-(x/162)**2)**2;
        const game=createGame(123,roster,'normal','airfield','respawn');
        beginGame(game);
        Object.assign(game.player,{x,z:laneZ,angle:-Math.PI/2,gun:-Math.PI/2});
        Object.assign(game.enemies[0],{x,z:0});
        for(let tick=0;tick<12;tick++)stepGame(game);
        assert.equal(game.enemies[0].spotted,gap,`sight from the service road at x=${x}`);
        if(gap){
            for(let z=0;z<laneZ;z+=.5){
                assert.equal(board.hullContact(x,z,-Math.PI/2,vehicles.tiger2,[]),null);
            }
        }
    }
});
