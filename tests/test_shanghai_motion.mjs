import test from 'node:test';
import assert from 'node:assert/strict';
import {motionFrames} from '../lib/shanghai-motion.mjs';
import {createGame,order,step,replay} from '../lib/shanghai-sim.mjs';

test('two display frames per tick move the shared chase pose without changing the 30 Hz replay',()=>{
    const state=createGame('bridge'),motion=motionFrames();
    order(state,{action:'control',id:1});
    order(state,{action:'drive',throttle:1,turn:0,fire:false});
    for(let i=0;i<24;i++)step(state);
    const from=state.slots[1].z;
    motion.capture(state);
    step(state);
    const to=state.slots[1].z;
    assert.ok(to>from);
    assert.equal(motion.sample(state,0).slots[1].z,from);
    assert.equal(motion.sample(state,.5).slots[1].z,(from+to)/2);
    assert.equal(motion.sample(state,1).slots[1].z,to);
    assert.deepEqual(state,replay(state.log,state.tick,state.stage,state.rules,state.difficulty));
    motion.reset();
    assert.equal(motion.sample(state,0),state);
});

test('interpolate angles on the short arc, keeping new occupants, convoy arrivals and seeks exact',()=>{
    const state=createGame('bridge'),motion=motionFrames();
    state.slots[0].heading=Math.PI-.1;
    motion.capture(state);
    state.tick++;
    state.slots[0].heading=-Math.PI+.1;
    Object.assign(state.goals[0],{status:'active',x:17});
    state.enemies.push({id:9000,x:10,z:-30,type:'scout'});
    state.slots[2]={...state.slots[2],x:99};
    const frame=motion.sample(state,.5);
    assert.ok(Math.abs(frame.slots[0].heading-Math.PI)<1e-9);
    assert.equal(frame.goals[0].x,17);
    assert.equal(frame.slots[2].x,99);
    assert.equal(frame.enemies[0].z,-30);
    const other=replay([],state.tick,'bridge');
    assert.equal(motion.sample(other,0),other);
    state.tick+=20;
    assert.equal(motion.sample(state,.25),state);
});
