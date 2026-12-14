import test from 'node:test';
import assert from 'node:assert/strict';
import {Object3D,Vector3} from '../runtime/vendor/fleet-three.mjs';
import vehicles from '../lib/orchard-vehicles.json' with {type:'json'};
import {driveSound,racePlacement,runningSurface} from '../lib/tank-race-audio.mjs';
import {course, bend, height, laneLimit, roadHalfWidth, LENGTH, HALF_WIDTH, PADS, BRIDGE_CENTER, SWEEPERS, TECHNICAL_TURNS} from '../lib/tank-race-course.mjs';
import {STEP, LAPS, FIELD, chassisPose, lateralSlipSpeed, newRace, order, stepRace} from '../lib/tank-race-sim.mjs';

function running(vehicle) {
    const race=newRace('normal',vehicle);race.phase='running';return race;
}
function advance(race,seconds,input={}) {
    for(let i=0;i<Math.round(seconds/STEP);i++)stepRace(race,input);
}
test('the starting grid wraps onto the same closed circuit with a stable right-hand side',()=>{
    for(const distance of [-15,0,47,LENGTH-1]){
        const a=course(distance,3),b=course(distance+LENGTH,3),center=course(distance);
        assert.ok(Math.hypot(a.x-b.x,a.z-b.z)<1e-6);
        assert.ok(Math.abs(Math.hypot(a.x-center.x,a.z-center.z)-3)<1e-6);
    }
});
test('the extended loop has driveable slip room at its sweepers and clearance at both bridge rails',()=>{
    assert.ok(LENGTH>550 && LENGTH<630);
    for(const {apex} of SWEEPERS){
        const d=apex*LENGTH,width=roadHalfWidth(d);
        assert.ok(width>HALF_WIDTH+1.5 && laneLimit(d)>=width);
        for(const side of [-1,1]){
            const race=running(),player=race.racers[0];
            Object.assign(player,{distance:d,lane:side*(width-1.25),speed:12});
            stepRace(race,{gas:true});
            assert.ok(player.speed>12);
        }
    }
    for(const d of [BRIDGE_CENTER-5,BRIDGE_CENTER,BRIDGE_CENTER+5]){
        assert.ok(laneLimit(d)<=roadHalfWidth(d)-1);
        assert.equal(laneLimit(d),laneLimit(d+LENGTH));
    }
    const race=running(),r=race.racers[0],hull=vehicles[FIELD[0].type];
    Object.assign(r,{distance:BRIDGE_CENTER-8,lane:6.1,speed:14,sideSpeed:2,drifting:true,driftDirection:1,driftAngle:.66});
    let samples=0;
    for(let i=0;i<85;i++){
        stepRace(race,{gas:true,steer:1,drift:true});
        if(Math.abs(r.distance-BRIDGE_CENTER)>6)continue;
        const yaw=chassisPose(r).yaw,road=course(r.distance);
        const toRoad=yaw-Math.atan2(road.tz,road.tx);
        const hullSpan=hull.halfLength*Math.abs(Math.sin(toRoad))+hull.halfWidth*Math.abs(Math.cos(toRoad));
        assert.ok(Math.abs(r.lane)+hullSpan<=roadHalfWidth(r.distance));
        samples++;
    }
    assert.ok(samples>20);
});
test('countdown, pause and finish freeze driving and the race clock',()=>{
    const race=newRace(),player=race.racers[0];
    race.phase='countdown';
    advance(race,3,{gas:true,fire:true});
    assert.equal(race.phase,'running'); assert.equal(race.time,0); assert.equal(player.speed,0);
    advance(race,1,{gas:true});
    race.phase='paused';
    const snapshot=structuredClone(race);
    advance(race,5,{boost:true});assert.deepEqual(race,snapshot);
});
test('nitro increases speed, drains, and a strip credits each racer once per lap',()=>{
    const race=running(),r=race.racers[0];
    r.distance=12;r.speed=21;r.lane=0;
    advance(race,.5,{gas:true,boost:true});
    assert.ok(r.speed>25);assert.ok(r.nitro<70);
    const pad=PADS[0];
    r.distance=pad.at*LENGTH+1;r.lane=pad.lane;r.speed=0;r.nitro=15;
    stepRace(race);assert.ok(r.nitro>50 && r.nitro<52);
    advance(race,.5);assert.ok(r.nitro<54);
    r.distance+=LENGTH;stepRace(race);assert.ok(r.nitro>88);
});
test('a forward shot hits once and slows its rival while reloading',()=>{
    const race=running(),[player,enemy]=race.racers;
    player.distance=12;enemy.distance=25;player.lane=enemy.lane=0;
    enemy.speed=18;
    stepRace(race,{fire:true});
    assert.equal(race.shells.length,1);
    advance(race,.32,{fire:true});assert.equal(player.hits,1);
    assert.ok(enemy.speed<15);assert.equal(player.shotTime,STEP);
    assert.equal(race.shells.length,0);
});
test('race shells stay close to the muzzle line through a long straight',()=>{
    for(const {type} of FIELD){
        const race=running(type);
        race.racers[0].distance=12;
        race.racers.slice(1).forEach(r=>{r.finish=0;});
        stepRace(race,{fire:true});
        const shot=race.events.find(e=>e.kind==='shot');
        advance(race,2/3);
        const shell=race.shells[0];
        assert.ok(shell && shell.travel>42 && shell.travel<43,type);
        const drop=shot.y+shot.dy*shell.travel-shell.y;
        assert.ok(drop>.3 && drop<.6,type+' drop '+drop);
    }
});
test('the opening straight allows a registered armor hit from 45 metres back',()=>{
    const race=running(),[player,rival,...rest]=race.racers;
    player.distance=0;
    rival.distance=player.distance+45;rival.lane=player.lane;
    rest.forEach(r=>{r.finish=0;});
    stepRace(race,{fire:true});
    advance(race,1.1);
    assert.equal(player.hits,1);
});
test('AI opponents can hit the player under the same rules',()=>{
    const race=running(),[player,enemy]=race.racers;
    enemy.distance=20;player.distance=30;enemy.lane=player.lane=0;
    enemy.cooldown=0;enemy.nitro=20;player.speed=18;
    const baseline=structuredClone(race);
    baseline.racers[1].cooldown=10;
    advance(baseline,.4,{gas:true});
    advance(race,.4,{gas:true});
    assert.equal(enemy.hits,1);assert.ok(player.hitTime>0);assert.ok(player.speed<16);
    assert.ok(Math.abs(enemy.nitro-baseline.racers[1].nitro-24)<1e-8);
});
test('one scored hit credits only the shooter and reports the available tank capacity',()=>{
    for(const initial of [20,98,100]){
        const race=running(),[player,enemy]=race.racers;
        player.distance=12;enemy.distance=25;player.lane=enemy.lane=0;
        player.nitro=initial;enemy.nitro=12;
        const baseline=structuredClone(race);
        let hit;
        for(let i=0;i<30 && !hit;i++){
            stepRace(baseline);stepRace(race,{fire:i===0});
            hit=race.events.find(e=>e.kind==='hit');
        }
        assert.ok(hit);assert.equal(hit.owner,player.id);assert.equal(hit.id,enemy.id);
        const reserveWithoutHit=baseline.racers[0].nitro;
        assert.equal(hit.nitroGain,Math.min(24,100-reserveWithoutHit));
        assert.equal(player.nitro,reserveWithoutHit+hit.nitroGain);
        assert.equal(enemy.nitro,baseline.racers[1].nitro);
    }
});
test('three complete laps produce a deterministic finishing order and lap splits',()=>{
    function run() {
        const race=running();
        for(let i=0;i<10000 && race.phase==='running';i++){
            const r=race.racers[0];
            stepRace(race,{gas:true,steer:-Math.sign(r.lane),boost:r.nitro>30,fire:true});
        }
        assert.equal(race.phase,'finished');
        const player=race.racers[0];
        assert.equal(player.distance,3*LENGTH);
        assert.equal(player.lapTimes.length,LAPS);
        assert.ok(Math.abs(player.lapTimes.reduce((a,b)=>a+b,0)-player.finish)<1e-8);
        assert.ok(order(race).every((r,i,all)=>!i || (all[i-1].finish??Infinity)<=(r.finish??Infinity)));
        const atFinish=race.time;
        advance(race,1,{gas:true});assert.equal(race.time,atFinish);
        return race;
    }
    assert.deepEqual(run(),run());
});

test('opponent tiers change pace and leave old races on standard',()=>{
    assert.equal(newRace().difficulty,'normal');
    assert.equal(newRace('unknown').difficulty,'normal');
    const times=['easy','normal','hard'].map(difficulty=>{
        const race=newRace(difficulty);
        race.phase='running';
        const rivals=race.racers.slice(1),driftTurns=new Set();
        let brakingSteps=0;
        for(let i=0;i<60*180 && rivals.some(r=>r.finish===null);i++){
            stepRace(race);
            for(const r of rivals){
                if(r.finish!==null)continue;
                if(!r.throttle && r.speed>8)brakingSteps++;
                if(!r.drifting)continue;
                const station=r.distance%LENGTH;
                const turn=TECHNICAL_TURNS.find(t=>station>t.entry && station<t.exit && t.direction===r.driftDirection);
                if(turn)driftTurns.add(turn.id);
            }
        }
        if(difficulty==='hard')assert.equal(driftTurns.size,TECHNICAL_TURNS.length);
        else {assert.equal(driftTurns.size,0);assert.ok(brakingSteps>60);}
        const finishes=rivals.map(r=>r.finish);
        assert.ok(finishes.every(t=>t>0));
        return Math.min(...finishes);
    });
    assert.ok(times[0]>times[1]+10);
    assert.ok(times[1]>times[2]+5);
});

test('running gear follows road contact and the engine responds to lifting off',()=>{
    assert.equal(runningSurface(BRIDGE_CENTER+LENGTH,0),'timber');
    assert.equal(runningSurface(BRIDGE_CENTER+12,0),'gravel');
    assert.equal(runningSurface(5,-8),'grass');
    const racer={speed:14,distance:40,lane:0,throttle:true};
    const loaded=driveSound(racer),coast=driveSound({...racer,throttle:false});
    assert.ok(loaded.load>coast.load);
    assert.equal(loaded.rolling,coast.rolling);
    assert.equal(driveSound({...racer,speed:0}).rolling,0);
});

for(const {type} of FIELD)test(type+' starts in the player seat and fires from its own banked muzzle',()=>{
    const race=running(type),[driver,rival]=race.racers;
    assert.equal(race.field[0].type,type);assert.equal(new Set(race.field.map(e=>e.type)).size,4);
    driver.distance=22;driver.lane=-2;driver.sideSpeed=3;driver.speed=14;
    rival.distance=38;rival.lane=0;
    stepRace(race,{gas:true,steer:1,fire:true});
    const shot=race.events.find(e=>e.kind==='shot' && e.owner===0);
    const spec=vehicles[type], pose=chassisPose(driver);
    const chassis=new Object3D(),turret=new Object3D();
    chassis.position.set(pose.x,pose.y,pose.z);
    chassis.rotation.set(pose.bank,-pose.yaw,pose.pitch,'YXZ');
    turret.position.x=spec.mount;turret.rotation.y=pose.yaw-driver.shotHeading;
    chassis.add(turret);
    const tip=turret.localToWorld(new Vector3(spec.tipX,spec.tipZ,spec.tipSide??0));
    assert.ok(tip.distanceTo(new Vector3(shot.x,shot.y,shot.z))<1e-8);
    const shell=race.shells.find(s=>s.owner===0);
    assert.deepEqual([shell.x,shell.y,shell.z,shell.travel],[shot.x,shot.y,shot.z,0]);
});
test('a missed round flies independently of the road, freezes on pause, and ends at one dust strike',()=>{
    const race=running();
    race.racers.slice(1).forEach(r=>{r.finish=0;});
    race.racers[0].nitro=10;
    const baseline=structuredClone(race);
    stepRace(race,{fire:true});
    const start={...race.shells[0]};advance(race,.2);
    assert.ok(race.shells[0].dy<start.dy);
    const saved={...race.shells[0]};race.phase='paused';advance(race,1);
    assert.deepEqual(race.shells[0],saved);race.phase='running';
    const impacts=[];
    for(let i=0;i<180;i++){stepRace(race);impacts.push(...race.events.filter(e=>e.kind==='impact'));}
    assert.equal(race.shells.length,0);assert.equal(impacts.length,1);
    const [e]=impacts;assert.equal(e.surface,'earth');
    assert.ok(Math.abs(e.y-height(e.x,e.z)-.13)<.001);
    assert.ok(Math.hypot(e.x-start.x,e.z-start.z)>10);assert.equal(race.racers[0].hits,0);
    advance(baseline,race.time);assert.equal(race.racers[0].nitro,baseline.racers[0].nitro);
});
test('armor sparks occur at contact even during hit protection, without scoring a second hit',()=>{
    const race=running(),[player,rival]=race.racers;
    player.distance=16;rival.distance=27;player.lane=rival.lane=0;
    player.nitro=10;
    rival.hitTime=race.time;
    const baseline=structuredClone(race);
    stepRace(race,{fire:true});
    const contacts=[];
    for(let i=0;i<25;i++){stepRace(race);contacts.push(...race.events);}
    assert.equal(contacts.filter(e=>e.kind==='impact'&&e.surface==='armor').length,1);
    assert.equal(contacts.filter(e=>e.kind==='hit').length,0); assert.equal(player.hits,0);
    advance(baseline,race.time);assert.equal(player.nitro,baseline.racers[0].nitro);
});

test('the hull rotates across its world trajectory, carries momentum through countersteer and regains grip',()=>{
    const race=running(),player=race.racers[0];
    race.racers.slice(1).forEach(r=>{r.finish=0;});
    const right={gas:true,drift:true,steer:1};
    advance(race,.4,right);assert.equal(player.drifting,false);
    Object.assign(player,{distance:8,lane:-3,speed:19});
    advance(race,.5,right);
    const before=course(player.distance,player.lane);
    stepRace(race,right);
    const pose=chassisPose(player),travelYaw=Math.atan2(pose.z-before.z,pose.x-before.x);
    const slip=Math.atan2(Math.sin(pose.yaw-travelYaw),Math.cos(pose.yaw-travelYaw));
    assert.ok(player.drifting && slip>.75 && Math.abs(slip-player.driftAngle)<.04);
    assert.ok(lateralSlipSpeed(player)>12 && driveSound(player).slip>.7);
    const left={...right,steer:-1},entry=player.driftAngle;
    advance(race,.15,left);
    assert.ok(player.driftAngle>0 && player.driftAngle<entry-.15 && player.sideSpeed>2);
    race.phase='paused';const saved={...player};
    advance(race,.5,left);assert.deepEqual(player,saved);race.phase='running';
    advance(race,.85,left);assert.ok(player.driftAngle<-.6 && player.sideSpeed<-2);
    const crossedAngle=player.driftAngle;
    stepRace(race,{gas:true});assert.ok(!player.drifting && Math.abs(player.driftAngle-crossedAngle)<.08);
    advance(race,.9,{gas:true});assert.ok(Math.abs(player.driftAngle)<.02);
    stepRace(race,{...right,brake:true});assert.equal(player.drifting,false);
});

test('a powered slide holds an unsteered arc; lifting or scrubbing the verge tightens the slide',()=>{
    const race=running(),player=race.racers[0];
    race.racers.slice(1).forEach(r=>{r.finish=0;});
    Object.assign(player,{distance:10,lane:-4,speed:20});
    advance(race,.4,{drift:true,steer:1,gas:true});
    const coast=structuredClone(race),grip=structuredClone(race);
    advance(race,.65,{drift:true,gas:true});
    advance(coast,.65,{drift:true});advance(grip,.65,{gas:true});
    assert.ok(player.driftAngle>.50 && player.sideSpeed>3);
    assert.ok(coast.racers[0].speed<player.speed-1 && coast.racers[0].driftAngle<player.driftAngle-.06);
    assert.ok(player.lane>grip.racers[0].lane+.8);
    Object.assign(player,{lane:laneLimit(player.distance)-.1,sideSpeed:8});
    for(let i=0;i<65;i++){
        stepRace(race,{gas:true,drift:true,steer:1});
        assert.ok(Math.abs(player.lane)<=laneLimit(player.distance)+.05);
    }
    assert.ok(player.driftAngle<.52 && player.speed<16);
    const outer=player.lane;
    advance(race,1,{gas:true,drift:true,steer:-1});assert.ok(player.lane<outer-1);
});

// Same car, lane, 29 m/s entry and timing gates. Each driver steers for the inside
// line, then opens the steering at the exit. All commands are actual keyboard values.
function runCorner(turn,mode,type='chaffee',speed=29){
    const {entry,apex,exit,direction}=turn;
    const race=running(type),player=race.racers[0];
    race.racers.slice(1).forEach(r=>{r.finish=0;});
    Object.assign(player,{distance:entry-22,lane:-direction*3,speed});
    const switchback=bend(entry-14)*direction<-.02;
    const cornerSpeed=Math.sqrt(12.4*race.field[0].handling.grip/Math.abs(bend(apex)))*(switchback?1.11:1.24);
    const turnIn=entry-(switchback?13:9);
    let shoulderTime=0,minSpeed=player.speed,peakSlip=0;
    while(player.distance<exit+14 && race.time<10){
        const s=player.distance,desired=direction*(s<entry-6?-3:s<exit-4?2:0);
        const error=desired-player.lane-player.sideSpeed*.35;
        let steer=Math.abs(error)<.35?0:Math.sign(error),drift=false;
        const brake=mode==='brake' && s>=entry-(switchback?22:19) &&
            s<(switchback?exit-3:apex+1) && player.speed>cornerSpeed+.45;
        if(mode==='drift' && s<exit-1){
            if(switchback && s<turnIn){steer=-direction;drift=true;}
            if(s>=turnIn){
                const laneAtApex=(player.lane+player.sideSpeed*.6)*direction;
                steer=player.driftDirection!==direction ? direction : laneAtApex>5 ? -direction : laneAtApex>2 ? 0 : direction;
                drift=true;
            }
        }
        stepRace(race,{gas:!brake,brake,steer,drift});
        if(Math.abs(player.lane)>roadHalfWidth(player.distance)-1)shoulderTime+=STEP;
        minSpeed=Math.min(minSpeed,player.speed);
        peakSlip=Math.max(peakSlip,Math.abs(player.driftAngle));
    }
    assert.ok(player.distance>=exit+14);
    return {time:race.time,shoulderTime,minSpeed,peakSlip};
}
for(const turn of TECHNICAL_TURNS)test(turn.id+' rewards a powered drift and permits a clean braking line',()=>{
    const hard=runCorner(turn,'flat'),braked=runCorner(turn,'brake'),slide=runCorner(turn,'drift');
    assert.ok(hard.minSpeed<20);
    assert.equal(braked.shoulderTime,0);
    assert.ok(slide.peakSlip>.7 && slide.shoulderTime===0);
    assert.ok(slide.time<hard.time-.14 && slide.time<braked.time-.50);
    assert.ok(slide.minSpeed>braked.minSpeed+2);
});

test('all four tanks benefit from a well-timed slide at their unboosted top speed',()=>{
    for(const car of FIELD)for(const turn of TECHNICAL_TURNS){
        const sector=mode=>runCorner(turn,mode,car.type,car.handling.cruise);
        const flat=sector('flat'),braked=sector('brake'),slide=sector('drift');
        assert.ok(slide.time<flat.time-.07 && slide.time<braked.time-.15,car.tag+' at '+turn.id);
    }
});

test('the four vehicles use their own straight-line power, braking and nitro ceilings',()=>{
    const results={};
    for(const {type,handling} of FIELD){
        const race=running(type),p=race.racers[0];race.racers.slice(1).forEach(r=>{r.finish=0;});
        Object.assign(p,{distance:17,lane:0});
        advance(race,.5,{gas:true});const launch=p.speed;
        p.speed=handling.cruise;
        const withoutBoost=structuredClone(race);
        advance(race,1.6,{boost:true,gas:true});advance(withoutBoost,1.6,{gas:true});
        assert.ok(p.distance-withoutBoost.racers[0].distance>9 && Math.abs(p.speed-handling.boostTop)<.1);
        Object.assign(p,{distance:17,speed:22});
        advance(race,.4,{brake:true});results[type]={launch,braked:p.speed,boost:handling.boostTop};
    }
    assert.ok(results.chaffee.launch>results.pershing.launch+.8);
    assert.ok(results.sherman.braked<results.pershing.braked-1.5);
    assert.ok(results.pershing.boost>results.churchill7.boost+4);
});

test('world reports track camera right and rear and lose level and brightness over distance',()=>{
    const ear={x:3,y:2,z:5,tx:1,tz:0};
    const near=racePlacement({x:3,y:2,z:15},ear),far=racePlacement({x:3,y:2,z:105},ear);
    const left=racePlacement({x:3,y:2,z:-5},ear);
    assert.equal(near.right,-left.right);assert.equal(near.pan,-left.pan);
    assert.ok(far.gain<near.gain*.4 && far.cutoff<near.cutoff*.4 && far.delay>near.delay*9);
    const ahead=racePlacement({x:23,y:2,z:5},ear),behind=racePlacement({x:-17,y:2,z:5},ear);
    assert.equal(behind.front,-ahead.front);assert.ok(behind.cutoff<ahead.cutoff);
    const turned=racePlacement({x:23,y:2,z:5},{...ear,tx:0,tz:1});
    assert.equal(turned.front,0);assert.equal(turned.right,-20);
});
