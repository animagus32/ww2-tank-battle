import {test} from 'node:test';
import assert from 'node:assert/strict';
import {HZ,WAVES,createGame} from '../lib/shanghai-sim.mjs';
import {soundListener,soundPosition,cityCues,calls,driverVoice,driverCue} from '../lib/shanghai-soundscape.mjs';
import {citySounds} from '../lib/shanghai-city-sounds.mjs';
import {vehicleSounds} from '../lib/shanghai-vehicle-sounds.mjs';

test('drive audio follows the selected tank, falling back to map audio on vehicle loss',()=>{
    const s=createGame();
    s.controlled=1;
    Object.assign(s.slots[0],{x:-29,z:4,heading:.7});
    const drive=soundListener(s,{camera:'drive',selected:0,heading:2});
    assert.deepEqual(drive,{x:-29,z:4,heading:.7,close:true});
    assert.equal(soundListener(s,{camera:'drive',selected:0,offset:.4}).heading,1.1);
    assert.equal(soundListener(s,{camera:'drive'}).x,s.slots[1].x);
    const map=soundListener(s,{camera:'overview',selected:0,heading:2});
    assert.deepEqual(map,{x:0,z:-6,heading:2,close:false});
    s.slots[0].type=null;
    assert.deepEqual(soundListener(s,{camera:'drive',selected:0,heading:2}),map);
});

test('left and right rotate with both the map and the driver, without changing loudness',()=>{
    for(const close of [false,true]){
        const east={x:25,z:-5},south={x:5,z:15};
        const listener={x:5,z:-5,heading:0,close};
        const right=soundPosition(east,listener);
        assert.ok(right.pan>0);
        assert.equal(soundPosition(south,listener).pan,0);
        listener.heading=Math.PI/2;
        assert.ok(Math.abs(soundPosition(east,listener).pan)<1e-9);
        assert.deepEqual(soundPosition(south,listener),right);
        listener.heading=Math.PI;
        assert.deepEqual(soundPosition(east,listener),{pan:-right.pan,level:right.level});
    }
});

test('the selected vehicle drives the Orchard mixer with its own speed and a separate listener',()=>{
    const unit=createGame().slots[1];
    Object.assign(unit,{speed:-2,turnSpeed:.4,aim:.62,heading:.17});
    const listener={close:true,heading:1.5,x:5,z:7};
    const v=driverVoice(unit,listener);
    assert.equal(v.type,unit.type);
    assert.equal(v.speed,-2);
    assert.equal(v.turnSpeed,.4);
    assert.equal(v.angle,unit.heading-Math.PI/2);
    assert.equal(v.gun,unit.aim-Math.PI/2);
    assert.equal(v.listener.gun,listener.heading-Math.PI/2);
    assert.equal(driverVoice(unit,{...listener,close:false}),null);
    assert.equal(driverVoice({type:null},listener),null);
});

test('only player reports and their impacts replace the Shanghai event sounds',()=>{
    const v={id:1,type:'sherman'};
    const e={kind:'shot',id:1,side:'ally',type:v.type,time:3,x:0,z:4};
    assert.deepEqual(driverCue(e,v,24),{kind:'fire',team:true,playerShot:true,vehicleType:v.type,
        id:24,time:3,x:0,z:4});
    assert.equal(driverCue(e,null,24),null);
    assert.equal(driverCue({...e,id:2},v,24),null);
    const hit={...e,kind:'hit',id:9,sourceId:v.id,side:'enemy',after:20};
    assert.equal(driverCue(hit,v,25).shooterType,v.type);
    assert.equal(driverCue({...hit,after:0},v,25).kind,'wreck');
    assert.equal(driverCue({...hit,sourceId:2},v,25),null);
    assert.equal(driverCue({...hit,side:'wall'},v,25),null);
    const received=driverCue({...hit,sourceId:9,id:1,side:'ally'},v,26);
    assert.equal(received.targetPlayer,true);
    assert.equal(received.playerShot,false);
});

test('chase sound is closer at the origin and falls off faster than command sound',()=>{
    function at(x,close){
        return soundPosition({x,z:0},{x:0,z:0,heading:0,close});
    }
    assert.deepEqual(at(0,true),{pan:0,level:1});
    assert.ok(at(0,true).level>at(0,false).level);
    assert.ok(at(55,true).level<at(55,false).level);
    for(const mode of [true,false]){
        assert.ok(at(5,mode).level>at(55,mode).level);
        assert.ok(at(55,mode).level>at(500,mode).level);
        assert.equal(at(500,mode).pan,.88);
        assert.equal(at(-500,mode).pan,-.88);
    }
});

function timeline(wave,start,end,steps){
    const cues=[];
    for(let tick=start,i=0;tick<end;i++){
        const next=Math.min(end,tick+steps[i%steps.length]);
        cues.push(...cityCues({...wave,tick:next},tick));
        tick=next;
    }
    return cues;
}

test('half speed, 1×, 2× and irregular frames cross each opening cue once',()=>{
    const {wave,waveStart}=createGame();
    const play=steps=>timeline({wave,waveStart},0,waveStart+8*HZ,steps);
    const reference=play([1]);
    assert.deepEqual(reference.map(c=>c.key),[
        'horn','siren','start','tram','distant','rattle','distant','rattle','rattle'
    ]);
    for(const steps of [[0,1],[2],[4,1,0,3]])assert.deepEqual(play(steps),reference);
    const far=reference.filter(c=>c.key==='distant');
    assert.ok(far[0].pan*far[1].pan<0);
    assert.notEqual(far[0].rate,far[1].rate);
});

test('later waves use their own countdown and the final wave has a distinct call',()=>{
    const waveStart=45*HZ;
    function countdown(wave){
        return timeline({wave,waveStart},waveStart-8*HZ,waveStart-HZ,[4]);
    }
    const middle=countdown(2),final=countdown(WAVES.length);
    assert.deepEqual(middle.map(c=>c.key),['horn','siren','wave']);
    assert.deepEqual([3,4].map(w=>countdown(w).at(-1).key),['wave2','wave3']);
    assert.deepEqual(final.map(c=>c.key),['horn','siren','final']);
    assert.ok(final[1].gain>middle[1].gain&&final[1].rate>middle[1].rate);
    assert.equal(final[2].gain,undefined); // dispatch to the separate radio bus
});

test('convoy and departure voices follow mission progress across frame skips',()=>{
    const line=(s,seconds)=>{
        const tick=seconds*HZ;
        const cues=cityCues({...s,tick:tick+2},tick-2);
        return cues.filter(c=>c.gain===undefined).map(c=>c.key);
    };
    const bridge=createGame('bridge'),port=createGame('port');
    assert.deepEqual([16,99,202].flatMap(t=>line(bridge,t)),['bridge','bridge2','bridge3']);
    port.goals[0].status='lost';
    port.goals[1].status='saved';
    port.goals[2].status='saved';
    assert.deepEqual([90,180,270].flatMap(t=>line(port,t)),['sailing','sailing2']);
    assert.equal(new Set(calls).size,17);
});

test('pause, rewind and a reset cursor after seeking do not queue past cues',()=>{
    const {wave,waveStart}=createGame();
    const at={wave,waveStart,tick:waveStart+25};
    assert.deepEqual(cityCues(at,at.tick-1).map(c=>c.key),['rattle']);
    for(const previous of [null,undefined,at.tick,at.tick+40]){
        assert.deepEqual(cityCues(at,previous),[]);
    }
    assert.deepEqual(cityCues({...at,tick:at.tick+1},at.tick),[]);
    assert.deepEqual(cityCues({...at,clearTick:at.tick+HZ},at.tick-1),[]);
});

// Only allocate raw sample storage. No audio graph, playback or browser.
const storage={
    sampleRate:24000,
    createBuffer(channels,length,rate){
        assert.equal(channels,1);
        assert.equal(rate,this.sampleRate);
        const data=new Float32Array(length);
        return {getChannelData(channel){assert.equal(channel,0);return data;}};
    }
};

function checkLoop(name,data){
    // The seam should behave like an ordinary adjacent sample, with no
    // artificial silence on either side of an engine or track cycle.
    let steps=0,head=0,tail=0;
    for(let i=1;i<data.length;i++)steps+=(data[i]-data[i-1])**2;
    const window=storage.sampleRate*.02;
    for(let i=0;i<window;i++){
        head+=data[i]**2;
        tail+=data[data.length-i-1]**2;
    }
    assert.ok(Math.min(head,tail)/window>.001,name+' fades at the seam');
    assert.ok((data[0]-data.at(-1))**2<=4*steps/(data.length-1),name+' jumps at the seam');
}

function checkBank(generate,durations,loops){
    const a=generate(storage),b=generate(storage);
    for(const [name,seconds] of Object.entries(durations)){
        const data=a[name].getChannelData(0),again=b[name].getChannelData(0);
        assert.equal(data.length,Math.round(seconds*storage.sampleRate),name);
        assert.ok(Buffer.from(data.buffer).equals(Buffer.from(again.buffer)),name+' differs on regeneration');
        let peak=0;
        for(let i=0;i<data.length;i++)peak=Math.max(peak,Math.abs(data[i]));
        assert.ok(peak>=.7&&peak<=.95,name+' peak '+peak);
        if(loops.includes(name))checkLoop(name,data);
        else assert.ok(data[0]===0&&data.at(-1)===0,name+' must begin and end at zero');
    }
}

test('24 kHz city bank is deterministic, normalized and loops the street bed continuously',()=>{
    checkBank(citySounds,{street:5.5,siren:3.8,horn:1.8,tram:1,distant:1.8,rattle:1,radio:.35,bugle:1.74,
        deck:3,looms:4,dock:6,finale:8},['street','deck','looms','dock','finale']);
});

test('24 kHz vehicle bank is deterministic, normalized and loops both motion layers continuously',()=>{
    checkBank(vehicleSounds,{engine:2,tracks:2,shot:1.08,hit:.46,crash:1.86,collapse:1.94,service:1.3},
        ['engine','tracks']);
});
