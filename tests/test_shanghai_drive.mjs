import test from 'node:test';
import assert from 'node:assert/strict';
import {beginGame,createGame as orchard,stepGame} from '../lib/orchard-game.mjs';
import {HZ,createGame,order,step,replay} from '../lib/shanghai-sim.mjs';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} and ${b} differ`);

test('all three drivers match Orchard acceleration, coasting, reversing, turns and look on level ground',()=>{
    for(const id of [0,1,2]){
        const s=createGame(),u=s.slots[id],{x,z}=u;
        order(s,{action:'control',id});
        const other=orchard(51,{mixed:true,friendly:[u.type],enemy:['sherman']},'normal','airfield','respawn');
        const p=other.player;
        Object.assign(p,{x:-20,z:0,angle:0,gun:0});
        Object.assign(other.enemies[0],{x:48,z:0,angle:Math.PI,trackTimer:900,nextShotAt:900});
        beginGame(other);
        for(const [drive,steer,ticks] of [[1,0,90],[0,0,15],[-1,0,45],[-1,.5,10],[1,1,25],[0,-1,36]]){
            order(s,{action:'drive',throttle:drive,turn:steer,aim:.6});
            const input={drive,steer,yaw:.6};
            for(let i=0;i<ticks;i++){
                step(s);
                stepGame(other,input);stepGame(other,input);
                // Shanghai faces -Z at zero, Orchard faces +X.
                near(x+p.z,u.x);near(z-(p.x+20),u.z);
                near(p.angle,u.heading);near(p.gun,u.aim);
                near(p.speed,u.speed);near(p.turnSpeed,u.turnSpeed);
                near(p.travel,u.travel);
            }
        }
    }
});

test('command handover cancels momentum, and replay observes exactly one pose per game tick',()=>{
    const s=createGame('bridge'),u=s.slots[1];
    order(s,{action:'control',id:1});
    order(s,{action:'drive',throttle:1,turn:.13});
    const frames=[];
    for(let i=0;i<HZ;i++){
        step(s);
        frames.push([s.tick,u.x,u.z,u.speed,u.turnSpeed]);
    }
    assert.ok(u.turnSpeed&&u.speed&&u.driveVelocity);
    order(s,{action:'control',id:null});
    assert.deepEqual([u.speed,u.driveVelocity,u.turnSpeed],[0,0,0]);
    const seen=[];
    const copy=replay(s.log,s.tick,s.stage,s.rules,s.difficulty,t=>{
        const v=t.slots[1];
        seen.push([t.tick,v.x,v.z,v.speed,v.turnSpeed]);
    });
    assert.deepEqual(seen,frames);
    assert.deepEqual(copy,s);
});

test('v2 and v3 recordings keep arcade speed, instantaneous rotation and pre-difficulty semantics',()=>{
    const log=[{tick:0,action:'control',id:1},{tick:0,action:'drive',throttle:1,turn:1,aim:Math.PI/2,fire:true}];
    for(const version of [2,3]){
        const old=replay(log,HZ,'classic',version,'hard');
        assert.equal(old.difficulty,version===2?'original':'hard');
        near(old.slots[1].speed,13);
        near(old.slots[1].heading,2.33);
        const shot=old.events.find(e=>e.kind==='shot');
        assert.ok(shot.tx>shot.x&&Math.abs(shot.tz-shot.z)<.01);
    }
});
