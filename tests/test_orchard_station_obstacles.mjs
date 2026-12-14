import test from 'node:test';
import assert from 'node:assert/strict';
import {beginGame,createGame,pauseGame,stepGame} from '../lib/orchard-game.mjs';
import {findRoute} from '../lib/orchard-path.mjs';
import {stationBoard as board} from '../lib/orchard-station-board.mjs';
import vehicles from '../lib/orchard-vehicles.json' with {type:'json'};

const [gate]=board.gates;
function yard(mode='classic'){
    const roster={mixed:true,friendly:['tiger2','t34'],enemy:['sherman']};
    const s=createGame(654,roster,'normal','station',mode);
    Object.assign(s.enemies[0],{x:80,z:58,trackTimer:900,nextShotAt:1000});
    s.allies[0].order={kind:'hold'};
    beginGame(s);
    return s;
}
function drive(s,steps,input={}){
    for(let i=0;i<steps;i++)stepGame(s,input);
}
const breaks=s=>s.events.filter(e=>e.kind==='gateBreak');

test('first hull contact slows only the remainder of the stride in either gear',()=>{
    for(const throttle of [1,-1]){
        const s=yard(),v=s.player,spec=vehicles[v.type];
        const clearance=.012;
        Object.assign(v,{x:gate.x,z:gate.z+throttle*(spec.halfLength+gate.halfZ+clearance),
            angle:-Math.PI/2,speed:2*throttle});
        const start=v.z,open=structuredClone(s);
        open.brokenGates[gate.id]={time:0,direction:1};
        delete s.brokenGates; // An older match snapshot has all gates intact.
        stepGame(open,{drive:throttle});stepGame(s,{drive:throttle});
        const freeStride=Math.abs(open.player.z-start);
        assert.ok(Math.abs(v.speed-open.player.speed*.85)<1e-9);
        assert.ok(Math.abs(Math.abs(v.z-start)-(clearance+.85*(freeStride-clearance)))<1e-9);
        assert.equal(s.brokenGates[gate.id].direction,-throttle);
        drive(s,15,{drive:throttle});
        assert.deepEqual(breaks(s).map(e=>e.unitId),[v.id]);
    }
});

test('two vehicles reaching the same arm in one tick pay for one impact',()=>{
    const s=yard(),[p,a]=[s.player,s.allies[0]];
    for(const [unit,x] of [[p,9.9],[a,14.1]]){
        Object.assign(unit,{x,z:gate.z+vehicles[unit.type].halfLength+gate.halfZ+.01,
            angle:-Math.PI/2,speed:3});
    }
    a.order={kind:'move',x:a.x,z:-25};a.targetId='order';a.route=[a.order];a.nextRoute=10;
    const open=structuredClone(s);
    open.brokenGates[gate.id]={time:0,direction:-1};
    stepGame(open,{drive:1});stepGame(s,{drive:1});
    assert.deepEqual(breaks(s).map(e=>e.unitId),[p.id]);
    assert.ok(Math.abs(p.speed-open.player.speed*.85)<1e-9);
    assert.ok(Math.abs(a.speed-open.allies[0].speed)<1e-9);
});

test('a following AI drives through the player opening and the match replays identically',()=>{
    const s=yard(),leader=s.player,follower=s.allies[0];
    Object.assign(leader,{x:12,z:-5,angle:-Math.PI/2});
    Object.assign(follower,{x:12,z:3,angle:-Math.PI/2});
    drive(s,150,{drive:1});
    const replay=structuredClone(s);
    pauseGame(s);const frozen=structuredClone(s);drive(s,40,{drive:1});assert.deepEqual(s,frozen);pauseGame(s);
    for(const run of [s,replay]){
        drive(run,340,{drive:1});
        assert.ok(run.player.z<-27);
        stepGame(run,{orders:[{kind:'move',ids:[follower.id],x:12,z:-25}]});
    }
    // The same fixed steps, grouped in pairs as at double playback speed.
    drive(s,840);for(let i=0;i<420;i++)drive(replay,2);
    assert.ok(follower.z<-22 && Math.abs(follower.x-gate.x)<2);
    assert.deepEqual(breaks(s).map(e=>e.unitId),[leader.id]);
    assert.deepEqual(s,replay);
    assert.deepEqual(yard().brokenGates,{});
});

test('AI prices the intact arm once, can lead through it and reuses the open crossing',()=>{
    const s=yard(),ai=s.allies[0];
    Object.assign(ai,{x:12,z:-2,angle:-Math.PI/2});
    stepGame(s,{orders:[{kind:'move',ids:[ai.id],x:12,z:-29}]});
    drive(s,950);
    assert.ok(ai.z<-26);assert.deepEqual(breaks(s).map(e=>e.unitId),[ai.id]);

    // Keep both roads free of parked teammates so only the gate changes their relative cost.
    const fresh=createGame(654,{mixed:true,friendly:['tiger2'],enemy:['sherman']},'normal','station','classic');
    Object.assign(fresh.player,{x:35.5,z:-27.25});
    function crossingX(){
        const route=findRoute(fresh,fresh.player,{x:27,z:16.2});
        return route.find((p,i)=>i>0 && p.z>=gate.z && route[i-1].z<gate.z).x;
    }
    assert.ok(crossingX()>gate.x+gate.halfX);
    fresh.brokenGates=structuredClone(s.brokenGates);
    assert.ok(Math.abs(crossingX()-gate.x)<2);
});

test('the wide hull climbs and reverses down the west ramp but stops against the vertical side',()=>{
    const s=yard(),p=s.player;
    Object.assign(p,{x:-42,z:-19.5,angle:0});
    const elevations=[-38,-36,-34,-32,-30].map(x=>board.terrainHeight(x,p.z));
    assert.ok(elevations.every((y,i)=>!i||y>elevations[i-1]));
    drive(s,360,{drive:1});
    assert.ok(p.x>-30 && board.terrainHeight(p.x,p.z)>1);
    drive(s,1250,{drive:-1});
    assert.ok(p.x<-38 && board.terrainHeight(p.x,p.z)<.3);
    Object.assign(p,{x:-18,z:-7,angle:-Math.PI/2,speed:0,driveVelocity:0});
    drive(s,420,{drive:1});
    assert.ok(p.z>-14 && p.speed===0);
    const spec=vehicles[p.type];
    assert.ok(board.hullContact(-14,-21.4,0,spec,[]));
    assert.ok(board.hullContact(24,-43,0,spec,[]));
});

test('bare rails have more relief than the timber crossing and both admit a full hull',()=>{
    const spec=vehicles.tiger2;
    for(const x of [12,-48]){
        for(let z=-18;z<=-10;z+=.25)assert.equal(board.hullContact(x,z,Math.PI/2,spec,[]),null);
    }
    const rise=x=>board.terrainHeight(x,-14)-board.terrainHeight(x,-10);
    assert.ok(rise(12)>0 && rise(-48)>rise(12)+.20);
});

test('the rail and goods banks screen vehicles where the hawthorn is tall',()=>{
    const views=[
        [[-35,-1],[-35,-12.7],false],       // Main-line bank near the platform
        [[12,-41.5],[-1,-41.5],false],      // Shoulder beside the crossing road
        [[-41,-66],[-41,-56.5],false],      // West wagon yard
        [[28,-56.5],[28,-46.8],false],      // East wagon yard
        [[-42,-2],[-42,-14],true],          // Lower saddle along the main line
        [[-21,-34],[-21,-58],true],         // Through both west wagon rows
        [[43.5,-34],[43.5,-58],true]        // Between the east wagon groups
    ];
    for(const [[x,z],[tx,tz],visible] of views){
        const s=yard('respawn'),angle=Math.atan2(tz-z,tx-x);
        s.allies=[];
        Object.assign(s.player,{x,z,angle,gun:angle});
        Object.assign(s.enemies[0],{x:tx,z:tz,angle:0});
        assert.equal(board.hullContact(x,z,angle,vehicles.tiger2,s.bricks),null);
        assert.equal(board.hullContact(tx,tz,0,vehicles.sherman,s.bricks),null);
        drive(s,12);
        assert.equal(s.enemies[0].spotted,visible,`sight line from ${x}, ${z}`);
    }
});

test('a heavy tank drives both ways through the level crossings and freight gaps',()=>{
    for(const [x,south,north] of [[12,5,-58],[-21,-29,-58],[43.5,-30,-64]]){
        for(const [start,end] of [[south,north],[north,south]]){
            const s=yard(),tank=s.player,angle=Math.sign(end-start)*Math.PI/2;
            Object.assign(tank,{x,z:start,angle});
            const target=findRoute(s,tank,{x,z:end}).at(-1);
            assert.ok(target && Math.hypot(target.x-x,target.z-end)<2);
            for(let tick=0;tick<1200 && Math.abs(tank.z-end)>1;tick++)stepGame(s,{drive:1});
            assert.ok(Math.hypot(tank.x-x,tank.z-end)<=1,`blocked at ${tank.x}, ${tank.z}`);
        }
    }
});
