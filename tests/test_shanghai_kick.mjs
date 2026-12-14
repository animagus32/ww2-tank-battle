import {test} from 'node:test';
import assert from 'node:assert/strict';
import {beginGame,createGame as orchard,stepGame} from '../lib/orchard-game.mjs';
import {canDrive} from '../lib/shanghai-field.mjs';
import {HZ,createGame,order,step,replay} from '../lib/shanghai-sim.mjs';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} and ${b} differ`);

test('manual kick, coasting and track travel match Orchard through a turn for all three drivers',()=>{
    for(const [id,angle] of [[0,0],[1,Math.PI/2],[2,-.6]]){
        const s=createGame(),u=s.slots[id],{x,z}=u;
        order(s,{action:'control',id});
        order(s,{action:'drive',aim:angle});
        for(let i=0;i<HZ/2;i++)step(s);
        const other=orchard(51,{mixed:true,friendly:[u.type],enemy:['sherman']},'normal','airfield','respawn');
        const p=other.player;
        Object.assign(p,{x:-20,z:0,angle:0,gun:angle});
        Object.assign(other.enemies[0],{x:48,z:0,angle:Math.PI,trackTimer:900,nextShotAt:900});
        beginGame(other);
        for(let i=0;i<HZ;i++){
            const fire=i===0,throttle=i>=3&&i<8?1:0,turn=i>=3?.5:0,aim=fire?angle:.8;
            order(s,{action:'drive',aim,turn,throttle,fire});
            step(s);
            const input={drive:throttle,steer:turn,yaw:aim,fire};
            stepGame(other,input);stepGame(other,input);
            near(u.x,x+p.z);near(u.z,z-(p.x+20));
            near(u.travel,p.travel);near(u.speed,p.speed);
            near(u.recoilVel,p.recoilVel);
            if(fire){
                assert.ok(u.recoilVel>0);
                assert.equal(u.driveVelocity,0);
                if(id===1)near(u.travel,0);
            }
        }
        assert.equal(u.recoilVel,0);
        assert.deepEqual(replay(s.log,s.tick),s);
    }
});

test('the river edge and parked vehicles stop kickback without spinning tracks or pushing allies',()=>{
    for(const obstacle of ['river','ally']){
        const s=createGame(),u=s.slots[0],other=s.slots[1];
        if(obstacle==='river')u.z=40.2499;
        else Object.assign(other,{x:u.x,z:u.z+4.1});
        const before=[u.x,u.z,other.x,other.z];
        assert.ok(canDrive(u.x,u.z,s.walls));
        order(s,{action:'control',id:u.id});
        order(s,{action:'drive',aim:0,fire:true});
        step(s);
        assert.ok(u.recoilVel>0);
        order(s,{action:'drive',aim:0});
        for(let i=0;i<HZ;i++)step(s);
        assert.deepEqual([u.x,u.z,other.x,other.z],before);
        assert.equal(u.recoilVel,0);
        assert.equal(u.travel,0);
        assert.deepEqual(s.tracks,[]);
    }
});

test('a seek restores a partial kick and releasing the driver cancels the remaining movement',()=>{
    const s=createGame(),u=s.slots[1];
    order(s,{action:'control',id:u.id});
    order(s,{action:'drive',aim:0,fire:true});
    step(s);
    const shot=s.events.find(e=>e.kind==='shot');
    assert.ok(u.z>shot.z&&u.travel<0);
    order(s,{action:'drive',aim:1});
    step(s);
    const during=structuredClone(s);
    assert.ok(u.recoilVel>0);
    step(s);
    const z=u.z;
    order(s,{action:'control',id:0});
    for(let i=0;i<HZ;i++)step(s);
    assert.equal(u.recoilVel,0);
    assert.equal(u.z,z);
    assert.deepEqual(replay(s.log,during.tick),during);
    assert.deepEqual(replay(s.log,s.tick),s);
});

test('touch and assisted fire share the driver kick without moving command-view units',()=>{
    const log=[{tick:0,action:'control',id:1},{tick:0,action:'drive',fire:true,aim:null}];
    const stationary=replay(log,6).slots[1];
    log[1].driver=true;
    const driven=replay(log,6).slots[1];
    assert.ok(driven.z>stationary.z&&driven.travel<0);
});

test('overhead, AI and older recordings keep their previous positions',()=>{
    const log=[{tick:0,action:'control',id:1},{tick:0,action:'drive',fire:true,aim:0}];
    const initial=createGame().slots[1];
    for(const [rules,input] of [[2,{aim:0}],[3,{aim:0}],[4,{aim:null}],[4,{aim:0,bearing:0}]]){
        const s=replay([log[0],{...log[1],...input}],HZ/2,'classic',rules);
        assert.ok(s.events.some(e=>e.kind==='shot'));
        const u=s.slots[1];
        assert.deepEqual([u.x,u.z,u.recoilVel,u.travel],[initial.x,initial.z,0,0]);
    }
    const s=createGame();
    for(let i=0;i<20*HZ;i++)step(s);
    assert.ok(s.events.some(e=>e.side==='ally'&&e.kind==='shot'));
    assert.ok(s.slots.every(u=>!u.travel&&!u.recoilVel));
});
