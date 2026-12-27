import test from 'node:test';
import assert from 'node:assert/strict';
import vehicles from '../lib/orchard-vehicles.json' with {type:'json'};
import {engineProfiles,engineProfile,engineState,traverseState,gunVoice} from '../lib/orchard-sound-profiles.mjs';
import {collisionCue} from '../lib/orchard-audio.mjs';

test('hull contact rings longer and hits harder at speed, then fades with distance',()=>{
    function sound(strength,distance,player=false){
        const voices=[];
        collisionCue({strength,player},distance,
            (hz,dur,gain,type,delay)=>voices.push({hz,gain,end:delay+dur}),
            (dur,gain,hz,delay)=>voices.push({noise:true,hz,gain,end:delay+dur}));
        return voices;
    }
    const tap=sound(.1,3,true),ram=sound(1,3,true),far=sound(1,65);
    const bass=voices=>voices.find(v=>!v.noise&&v.hz<200);
    const end=voices=>Math.max(...voices.map(v=>v.end));
    assert.ok(tap.some(v=>v.noise)&&tap.some(v=>!v.noise&&v.hz>1000));
    assert.ok(bass(tap).gain<bass(ram).gain&&bass(far).gain<bass(sound(1,8)).gain);
    assert.ok(end(tap)<end(ram)&&end(ram)<.5);
    assert.deepEqual(sound(1,120),[]);
});

test('every vehicle type has an engine profile plus positive caliber and recoil',()=>{
    for(const [type,spec] of Object.entries(vehicles)){
        assert.ok(engineProfiles[type],`missing engine profile for ${type}`);
        assert.equal(engineProfile(type),engineProfiles[type]);
        assert.ok(Number.isFinite(spec.caliber) && spec.caliber>0,`${type} caliber`);
        assert.ok(Number.isFinite(spec.recoil) && spec.recoil>0,`${type} recoil`);
    }
});

test('engine signatures are distinct across tank models (allowing kv1/kv2 shared V-2K family)',()=>{
    const signatures=new Set();
    for(const type of Object.keys(vehicles)){
        const p=engineProfile(type);
        signatures.add(JSON.stringify({
            cylinders:p.cylinders,
            idleRpm:p.idleRpm,
            maxRpm:p.maxRpm,
            diesel:p.diesel,
            harmonics:p.harmonics,
            cutoff:p.cutoff
        }));
    }
    assert.ok(signatures.size>=9,`expected >= 9 distinct engine signatures, got ${signatures.size}`);
});

test('engineState responds to load, diesel injector clatter, and engine class pitch',()=>{
    for(const type of Object.keys(vehicles)){
        const idle=engineState(type,0);
        const full=engineState(type,1);
        assert.ok(full.firingHz>idle.firingHz,`${type} firingHz increases with load`);
        assert.ok(full.cutoff>idle.cutoff,`${type} cutoff increases with load`);
        if(['t34','kv1','kv2','m4a2'].includes(type)){
            assert.ok(idle.clatter>0 && full.clatter>idle.clatter,`${type} diesel clatter`);
        }else{
            assert.equal(idle.clatter,0,`${type} petrol clatter`);
            assert.equal(full.clatter,0,`${type} petrol clatter`);
        }
    }
    assert.ok(engineState('tiger2',0).rpm<engineState('chaffee',0).rpm);
    assert.ok(engineState('tiger2',0).cutoff<engineState('chaffee',0).cutoff);
    assert.ok(engineState('tiger2',0).firingHz<engineState('panzer4',0).firingHz);
});

test('traverseState is silent below threshold and scales with speed and engine rpm',()=>{
    for(const rate of [0,.03]){
        const st=traverseState('sherman',rate,1000);
        assert.equal(st.level,0);
        assert.equal(st.whineHz,0);
    }
    const active=traverseState('sherman',1.0,1000);
    assert.ok(active.level>0);
    const slow=traverseState('panzer4',.5,1200);
    const fast=traverseState('panzer4',2.0,1200);
    assert.ok(fast.level>=slow.level);
    assert.ok(fast.whineHz>=slow.whineHz);

    const tigerLowRpm=traverseState('tiger1',1.0,600);
    const tigerHighRpm=traverseState('tiger1',1.0,2200);
    assert.ok(tigerHighRpm.whineHz>tigerLowRpm.whineHz);
});

test('gunVoice scales boom frequency and gain by caliber',()=>{
    const kv2=gunVoice('kv2');
    const sherman=gunVoice('sherman');
    const m1542=gunVoice('m1542');
    assert.ok(kv2.boomHz<sherman.boomHz);
    assert.ok(kv2.boomGain>sherman.boomGain);
    assert.ok(m1542.boomHz>sherman.boomHz);
});

test('recoil scales across caliber classes',()=>{
    assert.ok(vehicles.kv2.recoil>vehicles.tiger2.recoil);
    assert.ok(vehicles.tiger2.recoil>vehicles.sherman.recoil);
    assert.ok(vehicles.sherman.recoil>vehicles.m1542.recoil);
});
