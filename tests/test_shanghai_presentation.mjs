import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGame,HZ} from '../lib/shanghai-sim.mjs';
import {lightAt} from '../lib/shanghai-light.mjs';
import {driverCamera} from '../lib/shanghai-camera.mjs';
import {cityCues} from '../lib/shanghai-soundscape.mjs';
import {squadSounds,squadCue} from '../lib/shanghai-signals.mjs';

test('conquest light follows the simulation clock through rewinds and overtime',()=>{
    const {stage,duration}=createGame('conquest');
    const at=f=>lightAt(stage,f*duration,duration);
    const start=at(0),sunset=at(.58);
    assert.equal(start.morning,1);
    assert.equal(at(.30).morning,0);
    assert.equal(sunset.dusk,1);
    assert.ok(Math.abs(at(.70).night-.5)<1e-9);
    assert.equal(at(.82).night,1);
    assert.deepEqual(at(.82),at(1.25));
    assert.deepEqual(start,at(0));
    assert.deepEqual(sunset,lightAt(stage,0,duration,true));
    for(const key of ['classic','lanes','bridge','mill','port']){
        assert.deepEqual(lightAt(key,0),lightAt(key,duration));
    }
});

test('the camera looks through the new east-west workshop passage only in conquest',()=>{
    const camera=driverCamera();
    const unit={x:-60,z:114,heading:Math.PI/2};
    const pose=stage=>camera.pose(unit,1.6,false,false,0,createGame(stage).walls);
    const passage=pose('conquest');
    assert.ok(passage.x<-69);
    assert.ok(pose('mill').x>-66);
    assert.deepEqual(pose('conquest'),passage);
});

test('conquest never schedules old wave reports, even beyond wave five',()=>{
    const s=createGame('conquest');
    for(const wave of [1,2,5,6,23]){
        const waveStart=wave===1?0:wave*HZ*30;
        const state={...s,wave,waveStart,tick:waveStart+HZ*5};
        const cues=cityCues(state,waveStart-HZ*8);
        assert.ok(cues.length);
        assert.ok(cues.every(c=>c.key&&Number.isFinite(c.gain)));
        assert.deepEqual(cityCues(state,state.tick),[]);
        assert.deepEqual(cityCues(state,state.tick+1),[]);
    }
});

test('squad events have distinct deterministic, peak-limited one-shot signals',()=>{
    const events=[{kind:'capture',owner:'ally'},{kind:'capture',owner:'enemy'},
        {kind:'capture',owner:null},{kind:'orders'},{kind:'warning'},
        {kind:'deploy'},{kind:'reinforcements',count:2}];
    const ctx={sampleRate:24000,createBuffer:(_,length)=>{
        const data=new Float32Array(length);
        return {getChannelData:()=>data};
    }};
    const bank=squadSounds(ctx),again=squadSounds(ctx);
    assert.equal(squadCue({kind:'reinforcements',count:0}),undefined);
    assert.equal(new Set(events.map(e=>squadCue(e)[0])).size,events.length);
    for(const event of events){
        const [key,gain]=squadCue(event);
        const samples=bank[key].getChannelData(0);
        assert.ok(gain>0&&gain<1);
        assert.ok(samples.length<ctx.sampleRate*1.3);
        assert.deepEqual(samples,again[key].getChannelData(0));
        assert.ok(samples[0]===0&&samples.at(-1)===0);
        assert.ok(samples.every(v=>Math.abs(v)<.83));
        assert.ok(samples.some(v=>Math.abs(v)>.8));
    }
});
