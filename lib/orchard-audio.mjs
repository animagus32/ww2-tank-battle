import vehicles from './orchard-vehicles.json' with {type:'json'};
import {gust} from './orchard-ambient.mjs';
import {engineProfile,engineState,traverseState,gunVoice} from './orchard-sound-profiles.mjs';
// The foley bank has two-second slots. The first two are seamless motor loops.
const slot={idle:0,drive:1,nearGun:2,farGun:3,hit:4,wreck:5,earth:6,brick:7,stone:8,loaded:9,ricochet:10,nonpen:11};
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));

// A filtered noise bed stands in for the wind across the orchards. It is synthesised, so the
// offline exhibit needs no extra audio file.
function makeAmbience(ctx,effects){
    try{
        const length=Math.floor(ctx.sampleRate*2);
        const buffer=ctx.createBuffer(1,length,ctx.sampleRate);
        const data=buffer.getChannelData(0);
        let seed=20240719,brown=0;
        for(let i=0;i<length;i++){
            seed=(Math.imul(seed,1664525)+1013904223)>>>0;
            const white=seed/4294967296*2-1;
            brown=(brown+white*.02)/1.02;
            data[i]=brown*3.2;
        }
        const source=ctx.createBufferSource();
        source.buffer=buffer;source.loop=true;
        const filter=ctx.createBiquadFilter();
        filter.type='lowpass';filter.frequency.value=420;filter.Q.value=.6;
        const gain=ctx.createGain();gain.gain.value=0;
        source.connect(filter).connect(gain).connect(effects);
        source.start(0);
        return {source,filter,gain};
    }catch{
        return null;
    }
}

function makeNoiseBuffer(ctx){
    const length=Math.floor(ctx.sampleRate*2);
    const buffer=ctx.createBuffer(1,length,ctx.sampleRate);
    const data=buffer.getChannelData(0);
    let seed=917331;
    for(let i=0;i<length;i++){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        data[i]=seed/4294967296*2-1;
    }
    return buffer;
}

function makeReverbIR(ctx){
    const rate=ctx.sampleRate,length=Math.floor(rate*2.4),preDelay=Math.floor(rate*.008);
    const buffer=ctx.createBuffer(2,length,rate);
    let seed=548129;
    for(let ch=0;ch<2;ch++){
        const data=buffer.getChannelData(ch);
        let y=0;
        for(let i=preDelay;i<length;i++){
            seed=(Math.imul(seed,1664525)+1013904223)>>>0;
            const n=seed/4294967296*2-1;
            const x=n*Math.exp(-(i-preDelay)/rate*2.6);
            y+=(x-y)*.18;
            data[i]=y;
        }
    }
    return buffer;
}

function makeLimiterCurve(){
    const n=4096,curve=new Float32Array(n),norm=Math.tanh(1.05);
    for(let i=0;i<n;i++){
        const x=i*2/(n-1)-1;
        curve[i]=Math.tanh(x*1.05)/norm;
    }
    return curve;
}

export function makeBattleAudio(foleyUrl,scoreUrl,onError){
    let ctx,master,effects,out,limiter,musicGain,score,bank,scoreVoice,playing=false,latest,duckUntil=-1;
    let fxOn=true,musicOn=true,ambience=null,noise=null,reverb=null,reverbIn=null,noiseSeed=13579;
    const loading=new Set(),engines=new Map(),reports=new Set(),curves=new Map(),waves=new Map();
    let pending=[];
    const targets=new WeakMap();
    function glide(param,to,tau){
        if(Math.abs((targets.get(param)??Infinity)-to)<.0002)return;
        targets.set(param,to);param.setTargetAtTime(to,ctx.currentTime,tau);
    }
    function nextRand(){
        noiseSeed=(Math.imul(noiseSeed,1664525)+1013904223)>>>0;
        return noiseSeed/4294967296;
    }
    function makeNoiseSource(loop=true){
        const source=ctx.createBufferSource();
        source.buffer=noise;source.loop=loop;
        return source;
    }
    function curveFor(drive){
        let curve=curves.get(drive);
        if(curve)return curve;
        const n=1024;curve=new Float32Array(n);
        for(let i=0;i<n;i++){
            const x=i*2/(n-1)-1;
            curve[i]=Math.tanh(x*drive);
        }
        curves.set(drive,curve);
        return curve;
    }
    function waveFor(type){
        let wave=waves.get(type);
        if(wave)return wave;
        const h=engineProfile(type).harmonics;
        const real=new Float32Array(h.length+1);
        const imag=new Float32Array(h.length+1);
        for(let i=0;i<h.length;i++)imag[i+1]=h[i];
        wave=ctx.createPeriodicWave(real,imag);
        waves.set(type,wave);
        return wave;
    }
    function setup(){
        if(ctx)return;
        ctx=new AudioContext();
        effects=ctx.createGain();effects.gain.value=1.3;
        master=ctx.createDynamicsCompressor();
        master.threshold.value=-12;master.knee.value=6;master.ratio.value=4;
        master.attack.value=.003;master.release.value=.25;
        out=ctx.createGain();out.gain.value=1.18;
        limiter=ctx.createWaveShaper();
        limiter.curve=makeLimiterCurve();limiter.oversample='2x';
        effects.connect(master);
        musicGain=ctx.createGain();musicGain.gain.value=0;musicGain.connect(master);
        master.connect(out).connect(limiter).connect(ctx.destination);
        noise=makeNoiseBuffer(ctx);
        reverb=ctx.createConvolver();reverb.buffer=makeReverbIR(ctx);
        reverbIn=ctx.createGain();reverbIn.gain.value=1;
        reverbIn.connect(reverb).connect(effects);
        ambience=makeAmbience(ctx,effects);
    }
    async function load(key,url){
        if(loading.has(key) || (key==='fx'?bank:score))return;
        loading.add(key);
        try{
            const response=await fetch(url);
            if(!response.ok)throw Error('Audio fetch '+response.status);
            const buffer=await ctx.decodeAudioData(await response.arrayBuffer());
            if(key==='fx')bank=buffer;else score=buffer;
            if(latest)sync(latest);
        }catch(error){onError(key,error);}
        finally{loading.delete(key);}
    }
    function unlock(){
        try{
            setup();
            void ctx.resume().then(()=>{if(latest)sync(latest);}).catch(e=>onError('context',e));
            if(fxOn)void load('fx',foleyUrl);
            if(musicOn)void load('music',scoreUrl);
        }catch(error){onError('context',error);}
    }
    function stopVoice(source,fadeGain){
        const now=ctx.currentTime;
        fadeGain.gain.cancelScheduledValues(now);
        glide(fadeGain.gain,0,.012);
        try{source.stop(now+.055);}catch{}
    }
    function stopEngine(id){
        const e=engines.get(id);
        if(!e)return;
        const now=ctx.currentTime;
        e.bus.gain.cancelScheduledValues(now);
        glide(e.bus.gain,0,.012);
        for(const src of e.sources)try{src.stop(now+.06);}catch{}
        e.sources[0].onended=()=>{for(const n of e.nodes)try{n.disconnect();}catch{}};
        engines.delete(id);
    }
    function silenceFX(){
        pending=[];
        for(const id of engines.keys())stopEngine(id);
        for(const voice of reports)if(!voice.stopped){
            voice.stopped=true;stopVoice(voice.source,voice.gain);
        }
        if(ambience)glide(ambience.gain.gain,0,.09);
    }
    function stopScore(){
        if(!scoreVoice)return;
        stopVoice(scoreVoice,musicGain);scoreVoice=null;
    }
    function reset(){
        if(ctx){silenceFX();stopScore();}
        pending=[];duckUntil=-1;playing=false;latest=null;
    }
    function setChannel(key,on){
        if(key==='fx'){fxOn=on;if(!on && ctx)silenceFX();}
        else{musicOn=on;if(!on && ctx)stopScore();}
        if(on)unlock();
        if(latest)sync(latest);
    }
    function placement(point,listener){
        const dx=point.x-listener.x,dz=point.z-listener.z,d=Math.hypot(dx,dz);
        return {distance:d,pan:clamp((-dx*Math.sin(listener.gun)+dz*Math.cos(listener.gun))/Math.max(5,d),-.90,.90)};
    }
    function makeMotor(index,gain,dest,start){
        const source=ctx.createBufferSource();
        source.buffer=bank;source.loop=true;source.loopStart=index*2;source.loopEnd=index*2+2;
        gain.gain.value=0;source.connect(gain).connect(dest);
        source.start(0,index*2+start%2);
        return source;
    }
    function oneShot(build){
        const nodes=[];
        const {source,gain,startAt=ctx.currentTime,offset,duration,stopAt}=build(nodes);
        const voice={source,gain};
        reports.add(voice);
        source.onended=()=>{
            reports.delete(voice);
            for(const n of nodes)try{n.disconnect();}catch{}
        };
        if(offset!==undefined && duration!==undefined)source.start(startAt,offset,duration);
        else if(offset!==undefined)source.start(startAt,offset);
        else source.start(startAt);
        if(stopAt!==undefined)try{source.stop(stopAt);}catch{}
    }
    function clunk(place,isPlayer,starting){
        const now=ctx.currentTime,pitch=starting?1:.8;
        const peak=isPlayer?.45:.25/(1+place.distance*.08);
        oneShot(nodes=>{
            const osc=ctx.createOscillator(),gain=ctx.createGain(),pan=ctx.createStereoPanner();
            osc.type='sine';osc.frequency.setValueAtTime(150*pitch,now);
            osc.frequency.exponentialRampToValueAtTime(70*pitch,now+.08);
            gain.gain.setValueAtTime(0,now);
            gain.gain.linearRampToValueAtTime(peak,now+.004);
            gain.gain.exponentialRampToValueAtTime(.0001,now+.14);
            pan.pan.value=place.pan;
            osc.connect(gain).connect(pan).connect(effects);
            nodes.push(osc,gain,pan);
            return {source:osc,gain,startAt:now,stopAt:now+.15};
        });
        oneShot(nodes=>{
            const src=makeNoiseSource(true),bp=ctx.createBiquadFilter(),gain=ctx.createGain(),pan=ctx.createStereoPanner();
            bp.type='bandpass';bp.frequency.value=1300*pitch;bp.Q.value=2.2;
            gain.gain.setValueAtTime(0,now);
            gain.gain.linearRampToValueAtTime(peak*.5,now+.003);
            gain.gain.exponentialRampToValueAtTime(.0001,now+.045);
            pan.pan.value=place.pan;
            src.connect(bp).connect(gain).connect(pan).connect(effects);
            nodes.push(src,bp,gain,pan);
            return {source:src,gain,startAt:now,offset:nextRand()*noise.duration,stopAt:now+.05};
        });
    }
    function createEngine(v,t){
        const profile=engineProfile(v.type),st=engineState(v.type,0,false);
        const sources=[],nodes=[];
        const bus=ctx.createGain(),pan=ctx.createStereoPanner();
        bus.gain.value=1;bus.connect(pan).connect(effects);
        const low=ctx.createGain(),high=ctx.createGain(),offset=t+v.id*.037;
        const idle=makeMotor(slot.idle,low,bus,offset),road=makeMotor(slot.drive,high,bus,offset);
        sources.push(idle,road);nodes.push(bus,pan,low,high,idle,road);

        const body=ctx.createGain();body.gain.value=1;
        const osc=ctx.createOscillator();osc.setPeriodicWave(waveFor(v.type));osc.frequency.value=st.firingHz;
        const sub=ctx.createOscillator(),subGain=ctx.createGain();
        sub.type='triangle';sub.frequency.value=st.firingHz/2;subGain.gain.value=.55;
        osc.connect(body);sub.connect(subGain).connect(body);
        sources.push(osc,sub);nodes.push(body,osc,sub,subGain);

        let twinOsc=null;
        if(profile.twin>0){
            twinOsc=ctx.createOscillator();twinOsc.setPeriodicWave(waveFor(v.type));
            twinOsc.frequency.value=st.firingHz*profile.twin;
            const twinGain=ctx.createGain();twinGain.gain.value=.7;
            twinOsc.connect(twinGain).connect(body);
            sources.push(twinOsc);nodes.push(twinOsc,twinGain);
        }

        const lopeLfo=ctx.createOscillator(),lopeDepth=ctx.createGain();
        lopeLfo.type='sine';lopeLfo.frequency.value=st.camHz;lopeDepth.gain.value=profile.lope;
        lopeLfo.connect(lopeDepth).connect(body.gain);
        sources.push(lopeLfo);nodes.push(lopeLfo,lopeDepth);

        const shaper=ctx.createWaveShaper();shaper.curve=curveFor(profile.drive);
        const tone=ctx.createBiquadFilter();tone.type='lowpass';tone.frequency.value=st.cutoff;tone.Q.value=profile.q;
        const synth=ctx.createGain();synth.gain.value=0;
        body.connect(shaper).connect(tone).connect(synth).connect(bus);
        nodes.push(shaper,tone,synth);

        let clatterLfo=null,clatterDepth=null;
        if(profile.diesel){
            const clatterSrc=makeNoiseSource(true),clatterBp=ctx.createBiquadFilter(),clatterGain=ctx.createGain();
            clatterBp.type='bandpass';clatterBp.frequency.value=2400;clatterBp.Q.value=1.4;
            clatterGain.gain.value=0;
            clatterLfo=ctx.createOscillator();clatterLfo.type='square';clatterLfo.frequency.value=st.firingHz;
            clatterDepth=ctx.createGain();clatterDepth.gain.value=0;
            clatterLfo.connect(clatterDepth).connect(clatterGain.gain);
            clatterSrc.connect(clatterBp).connect(clatterGain).connect(synth);
            sources.push(clatterSrc,clatterLfo);nodes.push(clatterSrc,clatterBp,clatterGain,clatterLfo,clatterDepth);
        }

        const trav=ctx.createGain();trav.gain.value=0;trav.connect(bus);
        const whine=ctx.createOscillator(),whineTone=ctx.createBiquadFilter(),whineGain=ctx.createGain();
        whine.type=profile.traverse==='electric'?'sawtooth':'triangle';whine.frequency.value=300;
        whineTone.type='bandpass';whineTone.frequency.value=600;whineTone.Q.value=5;
        whineGain.gain.value=.5;
        whine.connect(whineTone).connect(whineGain).connect(trav);

        const hissSrc=makeNoiseSource(true),hissBp=ctx.createBiquadFilter(),hissGain=ctx.createGain();
        hissBp.type='bandpass';hissBp.frequency.value=900;hissBp.Q.value=.9;hissGain.gain.value=0;
        hissSrc.connect(hissBp).connect(hissGain).connect(trav);

        const tickSrc=makeNoiseSource(true),tickBp=ctx.createBiquadFilter(),tickGain=ctx.createGain();
        tickBp.type='bandpass';tickBp.frequency.value=1600;tickBp.Q.value=3;tickGain.gain.value=0;
        const tickLfo=ctx.createOscillator(),tickDepth=ctx.createGain();
        tickLfo.type='square';tickLfo.frequency.value=12;tickDepth.gain.value=.6;
        tickLfo.connect(tickDepth).connect(tickGain.gain);
        tickSrc.connect(tickBp).connect(tickGain).connect(trav);

        sources.push(whine,hissSrc,tickSrc,tickLfo);
        nodes.push(trav,whine,whineTone,whineGain,hissSrc,hissBp,hissGain,tickSrc,tickBp,tickGain,tickLfo,tickDepth);

        for(let i=2;i<sources.length;i++){
            const src=sources[i];
            if(src.buffer)src.start(0,nextRand()*noise.duration);
            else src.start(0);
        }

        const entry={idle,road,low,high,pan,bus,osc,sub,twinOsc,lopeLfo,tone,synth,clatterLfo,clatterDepth,
            trav,whine,whineTone,hissGain,tickLfo,sources,nodes,trate:0,prevRel:v.gun-v.angle,prevT:undefined,
            wasTraversing:false,lastClunk:-9};
        engines.set(v.id,entry);
        return entry;
    }
    function motor(v,p,t){
        let e=engines.get(v.id);
        if(!e)e=createEngine(v,t);
        const profile=engineProfile(v.type);
        const load=clamp(Math.abs(v.speed)/8.8+Math.abs(v.turnSpeed)*.39,0,1);
        const place=placement(v,p),gain=v.player?.62:.48/(1+place.distance*.05);
        const st=engineState(v.type,load,v.speed<0);
        glide(e.pan.pan,place.pan,.08);
        glide(e.low.gain,gain*.8*(1-.55*load),.14);glide(e.high.gain,gain*.9*load,.12);
        glide(e.idle.playbackRate,vehicles[v.type].engineTone+load*.25,.17);
        glide(e.road.playbackRate,(v.speed<0?.78:.91)+load*.29,.14);
        glide(e.osc.frequency,st.firingHz,.12);glide(e.sub.frequency,st.firingHz/2,.12);
        if(e.twinOsc)glide(e.twinOsc.frequency,st.firingHz*profile.twin,.12);
        glide(e.lopeLfo.frequency,st.camHz,.12);glide(e.tone.frequency,st.cutoff,.12);
        if(e.clatterLfo){glide(e.clatterLfo.frequency,st.firingHz,.12);glide(e.clatterDepth.gain,st.clatter,.12);}
        glide(e.synth.gain,gain*.55*st.loudness,.12);

        const rel=v.gun-v.angle;
        if(e.prevT!==undefined && t>e.prevT){
            const dt=t-e.prevT;
            const d=Math.atan2(Math.sin(rel-e.prevRel),Math.cos(rel-e.prevRel))/dt;
            e.trate+=(Math.abs(d)-e.trate)*Math.min(1,dt*14);
        }
        e.prevRel=rel;e.prevT=t;

        const tr=traverseState(v.type,e.trate,st.rpm);
        const tGain=v.player?.55:.38/(1+place.distance*.08);
        glide(e.trav.gain,tr.level*tGain,.05);
        if(tr.level>0){
            glide(e.whine.frequency,tr.whineHz,.06);
            glide(e.whineTone.frequency,tr.whineHz*2,.06);
            glide(e.tickLfo.frequency,tr.tickHz,.06);
        }
        glide(e.hissGain.gain,tr.hiss,.1);

        const traversing=tr.level>0;
        if(traversing!==e.wasTraversing && t-(e.lastClunk??-9)>.25){
            clunk(place,v.player,traversing);
            e.lastClunk=t;
        }
        e.wasTraversing=traversing;
    }
    function cannonLayer(event,distance,side,near,late=0){
        if(late>.25)return;
        const g=gunVoice(event.vehicleType),lvl=(event.playerShot?1:.75)*(.30+.70*near);
        const now=ctx.currentTime-late,wet=event.playerShot?.45:.45+.35*(1-near);
        oneShot(nodes=>{
            const osc=ctx.createOscillator(),gain=ctx.createGain(),pan=ctx.createStereoPanner(),send=ctx.createGain();
            osc.type='sine';
            const t0=Math.max(ctx.currentTime,now);
            osc.frequency.setValueAtTime(g.boomHz*1.9,t0);
            osc.frequency.exponentialRampToValueAtTime(g.boomHz*.55,now+g.boomDecay);
            gain.gain.setValueAtTime(0,t0);
            gain.gain.linearRampToValueAtTime(g.boomGain*lvl*1.2,Math.max(t0+.001,now+.004));
            gain.gain.setTargetAtTime(.0001,Math.max(t0+.002,now+.01),g.boomDecay/3);
            pan.pan.value=side;send.gain.value=wet;
            osc.connect(gain);gain.connect(pan).connect(effects);gain.connect(send).connect(reverbIn);
            nodes.push(osc,gain,pan,send);
            return {source:osc,gain,startAt:t0,stopAt:now+g.boomDecay*2};
        });
        if(late<.1){
            oneShot(nodes=>{
                const src=makeNoiseSource(false),hp=ctx.createBiquadFilter(),gain=ctx.createGain(),pan=ctx.createStereoPanner(),send=ctx.createGain();
                const t0=Math.max(ctx.currentTime,now);
                hp.type='highpass';hp.frequency.value=1400;
                gain.gain.setValueAtTime(g.crack*lvl*.9*(event.playerShot?1:near),t0);
                gain.gain.setTargetAtTime(.0001,Math.max(t0+.001,now+.002),.012);
                pan.pan.value=side;send.gain.value=wet;
                src.connect(hp).connect(gain);gain.connect(pan).connect(effects);gain.connect(send).connect(reverbIn);
                nodes.push(src,hp,gain,pan,send);
                return {source:src,gain,startAt:t0,offset:nextRand()*1.5,stopAt:now+.12};
            });
        }
        if(event.playerShot){
            if(now+.09>=ctx.currentTime-.02){
                const tBreech=Math.max(ctx.currentTime,now+.09);
                oneShot(nodes=>{
                    const src=makeNoiseSource(true),bp=ctx.createBiquadFilter(),gain=ctx.createGain(),pan=ctx.createStereoPanner();
                    bp.type='bandpass';bp.frequency.value=650;bp.Q.value=4;
                    gain.gain.setValueAtTime(.35,tBreech);
                    gain.gain.setTargetAtTime(.0001,tBreech+.002,.025);
                    pan.pan.value=side;
                    src.connect(bp).connect(gain).connect(pan).connect(effects);
                    nodes.push(src,bp,gain,pan);
                    return {source:src,gain,startAt:tBreech,offset:nextRand()*noise.duration,stopAt:tBreech+.15};
                });
                oneShot(nodes=>{
                    const osc=ctx.createOscillator(),gain=ctx.createGain(),pan=ctx.createStereoPanner();
                    osc.type='sine';osc.frequency.value=210;
                    gain.gain.setValueAtTime(.25,tBreech);
                    gain.gain.setTargetAtTime(.0001,tBreech+.002,.03);
                    pan.pan.value=side;
                    osc.connect(gain).connect(pan).connect(effects);
                    nodes.push(osc,gain,pan);
                    return {source:osc,gain,startAt:tBreech,stopAt:tBreech+.18};
                });
            }
            const tDing=Math.max(ctx.currentTime,now+.6);
            for(const [freq,amp] of [[1850,.10],[2930,.06]]){
                oneShot(nodes=>{
                    const osc=ctx.createOscillator(),gain=ctx.createGain(),pan=ctx.createStereoPanner();
                    osc.type='sine';osc.frequency.value=freq;
                    gain.gain.setValueAtTime(amp,tDing);
                    gain.gain.setTargetAtTime(.0001,tDing+.002,.12);
                    pan.pan.value=side;
                    osc.connect(gain).connect(pan).connect(effects);
                    nodes.push(osc,gain,pan);
                    return {source:osc,gain,startAt:tDing,stopAt:tDing+.6};
                });
            }
        }
    }
    function ring(event,listener,late=0){
        const kind=event.kind;
        const heavyGun=vehicles[event.vehicleType]?.role==='重型';
        const selfHit=Boolean(event.targetPlayer);
        const heavyShell=vehicles[event.shooterType]?.role==='重型';
        const lightShell=event.shooterType==='chaffee';
        const armorHit=kind==='hit'||kind==='nonpen'||kind==='ricochet'||kind==='wreck'||kind==='detonate';
        const idx=kind==='fire'?(heavyGun||!event.team?slot.farGun:slot.nearGun):
            kind==='glance'?slot.nonpen:kind==='base'?slot.brick:
            kind==='detonate'?slot.wreck:kind==='respawn'?slot.loaded:slot[kind];
        if(idx===undefined)return;
        const source=ctx.createBufferSource(),gain=ctx.createGain(),filter=ctx.createBiquadFilter(),pan=ctx.createStereoPanner();
        const {distance,pan:side}=placement(event,listener);
        const near=1/(1+distance*(kind==='fire'?.022:.042));
        pan.pan.value=side;filter.type='lowpass';
        filter.frequency.value=(kind==='fire'&&event.playerShot)?16000:
            (selfHit && armorHit)?13500:
            (1800+near*11600);
        source.buffer=bank;source.playbackRate.value=.94+(event.id%13)*.010;
        if(kind==='glance')source.playbackRate.value*=1.12;
        if(kind==='detonate')source.playbackRate.value*=.74;
        if(kind==='respawn')source.playbackRate.value*=1.18;
        if(armorHit && heavyShell)source.playbackRate.value*=.93;
        else if(armorHit && lightShell)source.playbackRate.value*=1.05;
        if(kind==='fire' && heavyGun)source.playbackRate.value*=.91;
        const baseGain=kind==='fire'?(event.playerShot?2.0:1.6):
            kind==='detonate'?(selfHit?1.6:1.45):
            kind==='wreck'?(selfHit?1.45:1.35):
            kind==='hit'?(selfHit?1.22:1.02):
            kind==='nonpen'?(selfHit?1.05:.88):
            kind==='ricochet'?(selfHit?.96:.92):
            kind==='glance'?.46:
            kind==='loaded'?.55:kind==='respawn'?.42:.88;
        const attenuation=(event.playerShot && armorHit)?Math.max(.48,.32+.68*near):(.30+.70*near);
        gain.gain.value=baseGain*attenuation;
        let tailNode=filter;
        let bassShelf=null;
        if(kind==='fire'||kind==='wreck'||kind==='detonate'||kind==='hit'||(kind==='nonpen'&&selfHit)){
            bassShelf=ctx.createBiquadFilter();
            bassShelf.type='lowshelf';bassShelf.frequency.value=105;
            bassShelf.gain.value=kind==='fire'?(event.playerShot?8.0:5.5):
                kind==='detonate'?7.0:
                kind==='wreck'?5.0:
                kind==='hit'?(selfHit?5.5:3.5):4.0;
            filter.connect(bassShelf);
            tailNode=bassShelf;
        }
        source.connect(filter);
        tailNode.connect(gain).connect(pan).connect(effects);
        let send=null;
        if(kind==='wreck'||kind==='detonate'||kind==='hit'){
            send=ctx.createGain();send.gain.value=.3;
            gain.connect(send).connect(reverbIn);
        }
        const voice={source,gain};reports.add(voice);
        source.onended=()=>{reports.delete(voice);send?.disconnect();pan.disconnect();gain.disconnect();bassShelf?.disconnect();filter.disconnect();source.disconnect();};
        source.start(0,idx*2+late,2-late);
        if(kind==='fire')cannonLayer(event,distance,side,near,late);
        if(kind==='fire'||kind==='wreck'||kind==='detonate')duckUntil=event.time+(kind==='fire'?1.2:kind==='detonate'?.8:.64);
        else if(selfHit && (kind==='hit'||kind==='nonpen'))duckUntil=Math.max(duckUntil,event.time+.42);
    }
    function event(e){
        if(!fxOn || !ctx || !latest || e.kind==='handover')return;
        if(bank && ctx.state==='running')ring(e,latest.player);
        else pending.push(e);
    }
    function sync(s){
        latest=s;
        if(!ctx || ctx.state!=='running')return;
        const active=s.mode==='playing';
        if(playing && !active){
            if(s.mode==='paused')silenceFX();
            else for(const id of engines.keys())stopEngine(id);
            stopScore();
        }
        playing=active;
        if(ambience){
            if(active){
                const gustLevel=gust(s.time);
                glide(ambience.filter.frequency,300+gustLevel*280,.6);
                glide(ambience.gain.gain,fxOn?.030+gustLevel*.026:0,.35);
            }else glide(ambience.gain.gain,0,.5);
        }
        if(!active)return;
        if(musicOn && score){
            if(!scoreVoice){
                scoreVoice=ctx.createBufferSource();scoreVoice.buffer=score;scoreVoice.loop=true;
                scoreVoice.connect(musicGain);scoreVoice.start(0,s.time%score.duration);
                const source=scoreVoice;source.onended=()=>source.disconnect();
            }
            const duck=fxOn && s.time<duckUntil;
            glide(musicGain.gain,duck?.04:.25,duck?.025:.32);
        }
        if(!fxOn || !bank)return;
        const allies=s.allies??(s.ally?[s.ally]:[]);
        const audible=[s.player,...allies,...s.enemies]
            .filter(v=>v && v.hp>0)
            .map(v=>({v,d:v===s.player?-1:Math.hypot(v.x-s.player.x,v.z-s.player.z)}))
            .filter(item=>item.d<95)
            .sort((a,b)=>a.d-b.d)
            .slice(0,6)
            .map(item=>item.v);
        for(const id of engines.keys())if(!audible.some(v=>v.id===id))stopEngine(id);
        for(const v of audible)motor(v,s.player,s.time);
        for(const e of pending){
            const age=s.time-e.time;
            if(age>=0 && age<.40)ring(e,s.player,age);
        }
        pending=[];
    }
    return {unlock,setChannel,event,sync,reset};
}
