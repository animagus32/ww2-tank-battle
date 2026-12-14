import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,order,replay,step,HZ} from '../lib/shanghai-sim.mjs';
import {driverCamera,cameraResponse} from '../lib/shanghai-camera.mjs';
import {rideFrames} from '../lib/shanghai-ride.mjs';
import {chaseBoom,shotMotion,slideMotion} from '../lib/orchard-lens.mjs';
import specs from '../lib/orchard-vehicles.json' with {type:'json'};

const aspect=1360/810;
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} != ${b}`);

function mockRig(type){
    const part=()=>({rotation:{},position:{x:0,y:0}});
    return {spec:specs[type],group:part(),turret:part(),body:part(),antenna:part(),
        pivot:part(),slide:part(),susp:{},wheels:[{...part(),userData:{
            baseY:0,isRoadWheel:true,wheelSide:1,rollingRadius:.4}}],
        dustTracks:[{offset:1.2}],belts:[{offset:1.2,part:{morphTargetInfluences:[0]},pitch:.16,uTrackTravel:{}}]};
}

test('desktop look is independent of the hull and shares the Orchard chase boom',()=>{
    const u=createGame('lanes').slots[1],driver=driverCamera();
    driver.center(u.heading);
    u.heading=.82;
    const eye=driver.pose(u,aspect,false,true),boom=chaseBoom(specs[u.type],aspect,0);
    near(eye.heading,0);near(eye.y,boom.height);near(eye.z-u.z,boom.reach);
    near(driver.relative(u),-.82);
    driver.look(.4,.06);
    near(driver.bearing(u),.4);
    driver.center(u.heading);
    near(driver.relative(u),0);
    driver.followRecording(-.71);
    near(driver.bearing(u),-.71);
    driver.cycle();driver.cycle();driver.zoom(-1);
    driver.look(.4);
    near(driver.bearing(u),-.61);
});

test('the Orchard kick moves the eye back, settles, and is damped in the sight',()=>{
    const u=createGame('lanes').slots[1],driver=driverCamera();
    const events=[{id:u.id,kind:'shot',type:u.type,x:u.x,z:u.z,time:1}];
    const at=time=>{
        const eye=driver.pose(u,aspect,false,true);
        const moved=cameraResponse(eye,driver,u,time,events);
        return {z:moved.z-eye.z,y:moved.y-eye.y,pitch:moved.pitch-eye.pitch};
    };
    const chase=at(1.035);
    assert.ok(chase.z>.46&&chase.y>.18);
    near(chase.pitch,.02*shotMotion(.035,specs[u.type]).punch);
    assert.ok(Math.abs(at(1.38).z)<chase.z*.14);
    near(at(3.1).z,0);
    driver.cycle();
    const turret=at(1.035);
    assert.ok(turret.z>.21);
    driver.cycle();
    near(at(1.035).z,turret.z/4);
    driver.zoom(-1);
    near(at(1.035).z,turret.z/16);
    near(at(1.035).y,turret.y/16);
    assert.equal(driver.bearing(u),0);
});

test('slide, hull, wheel compression and antenna are stable on repeated draws and replay seeks',()=>{
    for(const id of [0,1,2]){
        const state=createGame('lanes'),u=state.slots[id],ride=rideFrames(),rig=mockRig(u.type);
        order(state,{action:'control',id});
        order(state,{action:'drive',fire:true,aim:0});
        step(state);ride.advance(state);
        const time=state.time+.06;
        ride.draw(rig,state,u,time,1);
        near(rig.slide.position.x,-slideMotion(.06,specs[u.type]));
        assert.ok(rig.body.position.y<-.04&&rig.body.rotation.z>.07);
        assert.ok(rig.wheels[0].position.y>0&&rig.antenna.rotation.z>0);
        const first=structuredClone(rig);
        order(state,{action:'drive',turn:1,throttle:1,aim:.64});
        for(let i=0;i<4*HZ;i++){step(state);ride.advance(state);}
        const saved=structuredClone(state);
        ride.draw(rig,state,u,state.time,1);
        const final=structuredClone(rig);
        ride.advance(state);
        ride.draw(rig,state,u,state.time,1);
        assert.deepEqual(rig,final);
        assert.deepEqual(state,saved);
        const seek=tick=>replay(state.log,tick,state.stage,state.rules,state.difficulty,ride.advance);
        const rewind=seek(1);
        ride.draw(rig,rewind,rewind.slots[id],time,1);
        assert.deepEqual(rig,first);
        const end=seek(state.tick);
        ride.draw(rig,end,end.slots[id],end.time,1);
        assert.deepEqual(rig,final);
    }
});

test('a bridge start and a turn crossing π keep continuous left and right tread angles',()=>{
    const state=createGame('bridge'),u=state.slots[1],ride=rideFrames();
    order(state,{action:'control',id:1});
    order(state,{action:'drive',turn:1,aim:Math.PI});
    let angle=Math.PI/2;
    for(let i=0;i<90;i++){
        step(state);ride.advance(state);
        const sample=ride.sample(state,u);
        near(sample.startAngle,Math.PI/2);
        near(sample.v.angle-angle,u.turnSpeed/HZ);
        angle=sample.v.angle;
    }
});

test('the driving horizon stays level when a warehouse shortens the chase arm',()=>{
    const u=createGame('port').slots[2],driver=driverCamera();
    driver.center(u.heading);
    let shortest=Infinity;
    for(let i=0;i<120;i++){
        driver.look(Math.PI/60);
        const eye=driver.pose(u,aspect,false,true);
        shortest=Math.min(shortest,Math.hypot(eye.x-u.x,eye.z-u.z));
        near(eye.pitch,0);
        assert.ok(eye.y>2.85&&eye.y<5.4);
    }
    assert.ok(shortest<4);
});
