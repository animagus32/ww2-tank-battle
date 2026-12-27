import {makeVehicleAudio} from './orchard-vehicle-audio.mjs';
import {gust} from './orchard-ambient.mjs';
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

function makeLimiterCurve(){
    const n=4096,curve=new Float32Array(n),norm=Math.tanh(1.05);
    for(let i=0;i<n;i++){
        const x=i*2/(n-1)-1;
        curve[i]=Math.tanh(x*1.05)/norm;
    }
    return curve;
}

// Steel rubbing across a plate, then the hull loading up and the tracks settling.
export function collisionCue(e,distance,beep,hiss){
    if(!e.player&&distance>=95)return;
    const k=e.strength,level=(.32+.68*k)*(e.player?1:.78/(1+distance*.065));
    const pitch=1.06-.12*k;
    hiss(.16+.14*k,.46*level,2850*pitch,0,710,.002);
    beep(472*pitch,.17+.22*k,.14*level,'sine',.002,457*pitch,.002);
    beep(1137*pitch,.12+.12*k,.075*level,'sine',0,1112*pitch,.001);
    beep(151,.14+.17*k,(.18+.32*k)*level,'triangle',.005,79,.005);
    if(k>.4)hiss(.19,.26*level,1240,.057,390,.004);
}

export function makeBattleAudio(foleyUrl,scoreUrl,onError){
    let ctx,master,effects,out,limiter,musicGain,score,bank,scoreVoice,playing=false,latest,foley;
    let fxOn=true,musicOn=true,ambience=null;
    const loading=new Set();
    let pending=[];
    let previewTime=null,scoreLead=0;
    // Decode and context unlock may complete partway through the preview.
    function refresh(){if(latest)sync(latest,previewTime);}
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
        foley=makeVehicleAudio(ctx,effects);
        ambience=makeAmbience(ctx,effects);
    }
    async function load(key,url){
        if(loading.has(key) || (key==='fx'?bank:score))return;
        loading.add(key);
        try{
            const response=await fetch(url);
            if(!response.ok)throw Error('Audio fetch '+response.status);
            const buffer=await ctx.decodeAudioData(await response.arrayBuffer());
            if(key==='fx'){bank=buffer;foley.setBank(buffer);}else score=buffer;
            refresh();
        }catch(error){onError(key,error);}
        finally{loading.delete(key);}
    }
    function unlock(state=latest){
        try{
            if(state)latest=state;
            setup();
            void ctx.resume().then(refresh).catch(e=>onError('context',e));
            if(fxOn)void load('fx',foleyUrl);
            if(musicOn)void load('music',scoreUrl);
        }catch(error){onError('context',error);}
    }
    function silenceFX(){
        pending=[];
        foley.silence();
        if(ambience)foley.glide(ambience.gain.gain,0,.09);
    }
    function stopScore(){
        if(!scoreVoice)return;
        foley.stopVoice(scoreVoice,musicGain);scoreVoice=null;
    }
    function reset(){
        if(ctx){silenceFX();stopScore();}
        pending=[];playing=false;latest=null;
        previewTime=null;scoreLead=0;
    }
    function setChannel(key,on){
        if(key==='fx'){fxOn=on;if(!on && ctx)silenceFX();}
        else{musicOn=on;if(!on && ctx)stopScore();}
        if(on)unlock();
        refresh();
    }
    function event(e){
        if(!fxOn || !ctx || !latest || e.kind==='handover')return;
        if(e.kind==='collision')return cue(e);
        if(bank && ctx.state==='running')foley.ring(e,latest.player);
        else pending.push(e);
        cue(e);
    }
    // The new battle cues are synthesised, so no extra audio file is needed.
    function cue(e){
        if(!fxOn||!ctx||ctx.state!=='running')return;
        const now=ctx.currentTime;
        const spatial=['fracture','detonate','rubbleClear','collision'].includes(e.kind)
            ?foley.placement(e,latest.player):null;
        function output(gain,nodes){
            if(!spatial){gain.connect(effects);return;}
            const pan=ctx.createStereoPanner();
            pan.pan.value=spatial.pan;
            gain.connect(pan).connect(effects);
            nodes.push(pan);
        }
        const beep=(freq,dur,gain=.1,type='sine',delay=0,endHz=freq,attack=.012)=>{
            foley.oneShot(nodes=>{
                const osc=ctx.createOscillator(),g=ctx.createGain();
                osc.type=type;osc.frequency.value=freq;
                const t=Math.max(ctx.currentTime,now+delay);
                if(endHz!==freq){
                    osc.frequency.setValueAtTime(freq,t);
                    osc.frequency.exponentialRampToValueAtTime(endHz,t+dur);
                }
                g.gain.setValueAtTime(.0001,t);
                g.gain.linearRampToValueAtTime(gain,t+attack);
                if(e.kind==='horn')g.gain.linearRampToValueAtTime(gain*.63,t+dur*.7);
                g.gain.exponentialRampToValueAtTime(.0001,t+dur);
                osc.connect(g);output(g,nodes);
                nodes.push(osc,g);
                return {source:osc,gain:g,startAt:t,stopAt:t+dur+.02};
            });
        };
        const hiss=(dur,gain=.16,freq=2400,delay=0,endHz=freq,attack=.09)=>{
            foley.oneShot(nodes=>{
                const src=foley.makeNoiseSource(true),filter=ctx.createBiquadFilter(),g=ctx.createGain();
                filter.type='bandpass';filter.frequency.value=freq;filter.Q.value=.9;
                const t=Math.max(ctx.currentTime,now+delay);
                if(endHz!==freq){
                    filter.frequency.setValueAtTime(freq,t);
                    filter.frequency.exponentialRampToValueAtTime(endHz,t+dur);
                }
                g.gain.setValueAtTime(.0001,t);
                g.gain.linearRampToValueAtTime(gain,t+attack);
                g.gain.exponentialRampToValueAtTime(.0001,t+dur);
                src.connect(filter);filter.connect(g);output(g,nodes);
                nodes.push(src,filter,g);
                return {source:src,gain:g,startAt:t,offset:foley.nextRand()*foley.noise.duration,stopAt:t+dur};
            });
        };
        switch(e.kind){
            case 'collision':
                collisionCue(e,spatial.distance,beep,hiss);
                break;
            case 'rubbleClear': {
                const gain=(e.volume??1)*.078;
                const pitch={metal:385,bridge:177,wood:151,earth:74,brick:125,glass:1230}[e.material]??91;
                hiss(.36,gain,pitch*5,0,pitch*2,.023);
                beep(pitch,.24,gain*.66,'triangle',.04,pitch*.65);
                break;
            }
            case 'fracture': {
                const gain=(e.volume??1)*(e.major?.22:.11);
                if(e.material==='glass'){
                    const crystal=e.material==='glass';
                    hiss(.38,gain,crystal?5100:1570,0,970,.017);
                    for(const [i,ratio] of [1,1.61,2.3].entries()){
                        const hz=ratio*(crystal?1120:327);
                        beep(hz,.39+i*.14,gain*.37,'sine',.054*i,crystal?hz*.95:hz*.44);
                    }
                    break;
                }
                const metal=e.material==='metal';
                hiss(e.major?1.4:.38,gain,metal?2300:e.material==='wood'?1100:520);
                beep(metal?295:77,.27,gain*.7,'triangle');
                if(e.material==='bridge'){
                    for(const [i,hz] of [173,155,113,57].entries())beep(hz,.84,gain*.86,'triangle',i*.19);
                    hiss(2.2,gain,860);
                }
                if(e.major){
                    beep(49,.75,gain,'sine',.17);
                    for(const [i,delay] of [.34,.62,.91].entries()){
                        const hz=(metal?185:84)-i*14;
                        hiss(.28,gain*(.42-i*.08),360-i*65,delay,135,.025);
                        beep(hz,.22,gain*(.38-i*.07),'triangle',delay,hz*.6,.012);
                    }
                }
                break;
            }
            case 'detonate': {
                const gain=(e.volume??1)*.24;
                beep(56,.95,gain,'sine',0,28,.012);
                hiss(1.15,gain*.9,420,.02,140,.05);
                beep(132,.32,gain*.55,'triangle',1.15,64,.012);
                hiss(.24,gain*.4,780,1.15,260,.02);
                break;
            }
            case 'spotted':
                beep(1180,.16,.09);beep(1760,.11,.05,'sine',.07);
                break;
            case 'lost-sight':
                beep(520,.18,.05,'triangle');
                break;
            case 'smoke':
                hiss(2.6,.13,2200);
                break;
            case 'repair-start':
                beep(320,.18,.06,'square');
                break;
            case 'repair-done':
                beep(880,.13,.08,'square');beep(1320,.2,.06,'square',.1);
                break;
            case 'pack-taken':
                if(e.player){beep(659,.14,.12);beep(988,.28,.1,'sine',.08);}
                break;
            case 'wave':
                beep(440,.26,.09,'square');beep(330,.32,.09,'square',.24);
                break;
            case 'capture-flip':
                beep(660,.15,.08);beep(990,.24,.07,'sine',.11);
                break;
            default:
                break;
        }
    }
    function sync(s,elapsed=null){
        latest=s;
        previewTime=elapsed;
        const preview=elapsed!==null;
        // The same source plays through the handoff. Remember its head start
        // so that pause/resume and re-enabling music return to the same bar.
        if(preview)scoreLead=elapsed;
        if(!ctx || ctx.state!=='running')return;
        const active=s.mode==='playing';
        if(playing && !active){
            if(s.mode==='paused')silenceFX();
            else foley.motors([]);
        }
        if(!active&&!preview&&(playing||scoreVoice))stopScore();
        playing=active;
        if(active&&fxOn){
            const wind=gust(s.time);
            if(ambience){
                foley.glide(ambience.filter.frequency,300+wind*280,.6);
                foley.glide(ambience.gain.gain,.030+wind*.026,.35);
            }
        }else if(ambience){
            foley.glide(ambience.gain.gain,0,.09);
        }
        if((active||preview)&&musicOn&&score){
            if(!scoreVoice){
                scoreVoice=ctx.createBufferSource();scoreVoice.buffer=score;scoreVoice.loop=true;
                scoreVoice.connect(musicGain);scoreVoice.start(0,(scoreLead+s.time)%score.duration);
                const source=scoreVoice;source.onended=()=>source.disconnect();
            }
            const duck=active&&fxOn&&s.time<foley.duckUntil;
            foley.glide(musicGain.gain,preview?.52:duck?.04:.25,preview?.48:duck?.025:.32);
        }
        if(!active||!fxOn||!bank)return;
        const allies=s.allies??(s.ally?[s.ally]:[]);
        const audible=[s.player,...allies,...s.enemies]
            .filter(v=>v && v.hp>0)
            .map(v=>({v,d:v===s.player?-1:Math.hypot(v.x-s.player.x,v.z-s.player.z)}))
            .filter(item=>item.d<95)
            .sort((a,b)=>a.d-b.d)
            .slice(0,6)
            .map(item=>item.v);
        foley.motors(audible,s.player,s.time);
        for(const e of pending){
            const age=s.time-e.time;
            if(age>=0 && age<.40)foley.ring(e,s.player,age);
        }
        pending=[];
    }
    return {unlock,setChannel,event,sync,reset};
}
