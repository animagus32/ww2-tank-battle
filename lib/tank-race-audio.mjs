import {engineProfile, engineState, gunVoice} from './orchard-sound-profiles.mjs';
import {lateralSlipSpeed} from './tank-race-sim.mjs';
import {BRIDGE_CENTER, BRIDGE_HALF_PLANKS, PLANK_SPACING, course, roadHalfWidth, wrap} from './tank-race-course.mjs';

const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
const TAU=Math.PI*2;
const surfaces=['gravel','grass','timber'];
// First two slots are four-second Sherman field loops. Reports are two seconds each.
const offset={idle:0,drive:4,shot:8,heavyShot:10,hit:12};

export function runningSurface(distance,lane) {
    if(Math.abs(wrap(distance)-BRIDGE_CENTER)<(BRIDGE_HALF_PLANKS+.5)*PLANK_SPACING)return 'timber';
    return Math.abs(lane)>roadHalfWidth(distance)-1?'grass':'gravel';
}

export function driveSound(r) {
    // Audio-only gear bands let the engine wind up and settle on each upshift.
    // Track cadence follows ground speed even with the throttle closed.
    const speed=r.speed,gear=speed<6?0:speed<13?1:speed<21?2:3;
    const inGear=(speed-[0,6,13,21][gear])/[6,7,8,11][gear];
    const rolling=clamp(speed/5,0,1);
    const scrub=lateralSlipSpeed(r);
    const slip=clamp(Math.max(Math.abs(scrub)/12,(r.cornerScrub || 0)*.55),0,1);
    const load=clamp(rolling*.22+clamp(inGear,0,1)*.40+(r.throttle?.26:0)+(r.boosting?.17:0)+slip*.10,0,1);
    return {load,rolling,slip,scrub,surface:runningSurface(r.distance,r.lane)};
}

// The listener rides in the player's tank, with stereo right aligned to the chase camera.
export function racePlacement(source,listener) {
    const dx=source.x-listener.x,dz=source.z-listener.z;
    const right=dz*listener.tx-dx*listener.tz,front=dx*listener.tx+dz*listener.tz;
    const up=source.y-listener.y,distance=Math.hypot(right,up,front);
    const rear=clamp(-front/Math.max(1,distance),0,1);
    return {right,up,front,distance,pan:clamp(right/Math.max(5,distance),-.94,.94),
        gain:1/(1+distance/29),cutoff:(500+14500/(1+distance/20))*(1-.24*rear),delay:distance/340};
}

// Uneven pairs of shoe strikes and the scrape between them. Make a complete
// repeating pattern once, then vary its playback rate with the running gear.
function treadLoop(ctx,surface) {
    const rate=24000,period=.10,count=16,frames=rate*period*count;
    const buffer=ctx.createBuffer(1,frames,rate),data=buffer.getChannelData(0);
    const wood=surface==='timber',soft=surface==='grass';
    let seed=8111;
    function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
    let grit=0;
    for(let i=0;i<frames;i++){
        const noise=random()*2-1;grit+=.26*(noise-grit);
        data[i]=grit*(soft?.19:.10)+(soft?0:noise*.025);
    }
    for(let n=0;n<count;n++){
        const start=Math.floor((n+.12+random()*.13)*period*rate);
        const weight=(n%2?.78:1)*(.8+random()*.3),tuning=.94+random()*.12;
        for(let j=0;j<rate*.15;j++){
            const t=j/rate,index=(start+j)%frames;
            const contact=(random()*2-1)*Math.exp(-t*(soft?65:165));
            const ring=Math.sin(TAU*t*tuning*(wood?108:465))*Math.exp(-t*(wood?33:85))
                +.36*Math.sin(TAU*t*tuning*(wood?251:1130))*Math.exp(-t*105);
            data[index]+=weight*(soft?contact*.14:contact*.43+ring*(wood?.52:.31));
        }
    }
    return buffer;
}

// The fallback keeps the first shot audible while the recording is being decoded.
function initialReport(ctx) {
    const rate=24000,buffer=ctx.createBuffer(1,rate*.55,rate),data=buffer.getChannelData(0);
    let seed=21481,body=0;
    for(let i=0;i<data.length;i++){
        const t=i/rate;
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        const n=seed/2147483648-1;
        body+=.12*(n-body);
        data[i]=n*.48*Math.exp(-t*72)+(.50*Math.sin(TAU*(45*t+1-Math.exp(-t*36)))+body)*Math.exp(-t*11);
    }
    return buffer;
}

function impactSound(ctx,armor,recording) {
    const rate=ctx.sampleRate,buf=ctx.createBuffer(1,Math.ceil(rate*.72),rate);
    const samples=buf.getChannelData(0),hit=recording?.getChannelData(0),start=offset.hit*rate;
    let seed=7483,low=0,grit=0;
    for(let i=0;i<samples.length;i++){
        const t=i/rate;
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        const noise=seed/2147483648-1;
        low+=(1-Math.exp(-TAU*230/rate))*(noise-low);
        grit+=(1-Math.exp(-TAU*1300/rate))*(noise-grit);
        if(armor){
            const plate=.36*Math.sin(TAU*584*t)*Math.exp(-t*11)+.24*Math.sin(TAU*923*t)*Math.exp(-t*14)
                +.15*Math.sin(TAU*1561*t)*Math.exp(-t*21)+.11*Math.sin(TAU*2473*t)*Math.exp(-t*39);
            samples[i]=Math.tanh(plate+noise*.52*Math.exp(-t*125)+.65*(hit?.[start+i] || 0));
        }else{
            const thump=.89*Math.sin(TAU*(57*t+.52*(1-Math.exp(-t*45))))*Math.exp(-t*16);
            const scatter=(.22+.78*Math.sin(39*t+.7)**4)*Math.exp(-t*9);
            samples[i]=Math.tanh(thump+low*2.2*Math.exp(-t*22)+grit*.57*scatter);
        }
        samples[i]*=Math.min(1,t*1250);
    }
    return buf;
}

function scrubLoop(ctx) {
    const rate=24000,buffer=ctx.createBuffer(1,rate*2,rate),data=buffer.getChannelData(0);
    let seed=613,gravel=0,rumble=0;
    for(let i=0;i<data.length;i++){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        const t=i/rate,n=seed/2147483648-1;
        gravel+=.27*(n-gravel);rumble+=.026*(n-rumble);
        const beat=TAU*(14*t+.11*Math.sin(TAU*1.5*t));
        const shoe=(.5+.5*Math.cos(beat))**5;
        const rasp=(gravel*.95+rumble*1.2)*(.62+.38*shoe);
        const chatter=shoe*(.22*Math.sin(TAU*207*t)+.12*Math.sin(TAU*391*t)+.22*n);
        data[i]=rasp+chatter;
    }
    return buffer;
}

export function raceAudio(foleyUrl) {
    let ctx,mix,bank,loading,tracks,scrub,sounds,session,listener,pendingRace,enabled=true;
    const pending=[],motors=[],reports=new Set(),spatialReports=new Set(),targets=new WeakMap();

    function glide(param,target,time=.09) {
        if(Math.abs(target-(targets.get(param)??Infinity))<.0001)return;
        targets.set(param,target);
        param.setTargetAtTime(target,ctx.currentTime,time);
    }
    function setup() {
        const Context=window.AudioContext || window.webkitAudioContext;
        if(!Context || ctx)return;
        ctx=new Context();
        mix=ctx.createGain();mix.gain.value=0;
        const limiter=ctx.createDynamicsCompressor();
        limiter.threshold.value=-9;limiter.knee.value=8;limiter.ratio.value=6;
        limiter.attack.value=.003;limiter.release.value=.16;
        mix.connect(limiter).connect(ctx.destination);
        tracks=Object.fromEntries(surfaces.map(s=>[s,treadLoop(ctx,s)]));
        scrub=scrubLoop(ctx);
        sounds={shot:initialReport(ctx),armor:impactSound(ctx,true),earth:impactSound(ctx,false)};
    }
    function unlock() {
        if(!enabled)return;
        setup();
        if(!ctx)return;
        if(ctx.state!=='running')ctx.resume().catch(()=>{});
        if(!bank && !loading){
            loading=fetch(foleyUrl).then(response=>{
                if(!response.ok)throw Error('Foley bank HTTP '+response.status);
                return response.arrayBuffer();
            }).then(bytes=>ctx.decodeAudioData(bytes)).then(buffer=>{bank=buffer;sounds.armor=impactSound(ctx,true,bank);})
                .catch(error=>console.warn('Rally foley:',error.message)).finally(()=>{loading=null;});
        }
    }
    function loop(buffer,bus,offset=0,duration=buffer.duration,phase=0) {
        const src=ctx.createBufferSource(),gain=ctx.createGain();
        gain.gain.value=0;src.buffer=buffer;src.loop=true;
        src.loopStart=offset;src.loopEnd=offset+duration;
        src.connect(gain).connect(bus);src.start(0,offset+phase%duration);
        return {src,gain};
    }
    function motor(id,type) {
        if(motors[id])return motors[id];
        const profile=engineProfile(type);
        const bus=ctx.createGain(),pan=ctx.createStereoPanner(),tone=ctx.createBiquadFilter();
        bus.gain.value=0;bus.connect(pan).connect(mix);
        const exhaust=ctx.createGain();exhaust.gain.value=.10;
        tone.type='lowpass';tone.Q.value=.58;tone.connect(exhaust).connect(bus);
        const partials=Float32Array.from([0,...profile.harmonics]);
        const wave=ctx.createPeriodicWave(new Float32Array(partials.length),partials);
        const cylinders=(profile.twin?[1,profile.twin]:[1]).map(()=>{
            const osc=ctx.createOscillator();osc.setPeriodicWave(wave);osc.connect(tone);osc.start();return osc;
        });
        const treads=surfaces.map(s=>loop(tracks[s],bus,0,tracks[s].duration,id*.27));
        let skid=null;
        if(id===0){
            const filter=ctx.createBiquadFilter(),side=ctx.createStereoPanner();
            filter.type='lowpass';filter.Q.value=.65;
            filter.connect(side).connect(bus);
            skid={...loop(scrub,filter),filter,side};
        }
        // Pitch the field-recorded engine bed to the selected motor's idle register.
        const recordedPitch=clamp(Math.sqrt(engineState(type,0).firingHz/engineState('sherman',0).firingHz),.78,1.18);
        return motors[id]={bus,pan,tone,exhaust,cylinders,treads,skid,recordedPitch};
    }
    function updateMotor(r,listener,type) {
        const profile=engineProfile(type),m=motor(r.id,type);
        const {load,rolling,slip,scrub,surface}=driveSound(r),engine=engineState(type,load);
        const {distance,pan}=racePlacement(course(r.distance,r.lane),listener);
        glide(m.bus.gain,r.finish!==null?0:r.id===0?.88:.48/(1+distance*.067));
        glide(m.pan.pan,pan);
        glide(m.exhaust.gain,engine.loudness*(profile.twin?.075:.12)*(r.throttle?1.2:.8));
        glide(m.tone.frequency,engine.cutoff/(1+distance*.009));
        m.cylinders.forEach((osc,i)=>glide(osc.frequency,engine.firingHz*(i?profile.twin:1),.11));
        if(bank){
            if(!m.idle){
                m.idle=loop(bank,m.bus,offset.idle,4,r.id*.31);
                m.drive=loop(bank,m.bus,offset.drive,4,r.id*.41);
            }
            glide(m.idle.gain.gain,.66-.37*load);
            glide(m.idle.src.playbackRate,(.82+load*.48)*m.recordedPitch);
            glide(m.drive.gain.gain,rolling*(r.throttle?.79:.40));
            glide(m.drive.src.playbackRate,(.79+load*.50)*m.recordedPitch);
        }
        m.treads.forEach(({src,gain},i)=>{
            const selected=surface===surfaces[i],turn=clamp(Math.abs(r.sideSpeed)/8,0,1);
            glide(gain.gain,selected?rolling*(.39+.10*turn):0,.032);
            // There are ten strikes per second at the pattern's original speed.
            const pitch=surfaces[i]==='timber'?PLANK_SPACING:.72;
            glide(src.playbackRate,clamp(r.speed/(10*pitch),.17,4),.045);
        });
        if(m.skid){
            const bright=surface==='grass'?1400:surface==='timber'?2500:4700;
            glide(m.skid.filter.frequency,bright*(.55+.45*slip),.05);
            glide(m.skid.gain.gain,slip*(surface==='grass'?.46:surface==='timber'?.68:.96),.04);
            glide(m.skid.side.pan,clamp(-scrub*.025,-.35,.35),.07);
            glide(m.skid.src.playbackRate,.55+r.speed*.018+slip*.40);
        }
    }
    function silence(){
        for(const m of motors.splice(0)){
            glide(m.bus.gain,0,.012);
            const loops=[...m.treads,m.idle,m.drive,m.skid].filter(Boolean);
            const sources=[...m.cylinders,...loops.map(v=>v.src)];
            const nodes=[...sources,...loops.map(v=>v.gain),m.exhaust,m.tone,m.bus,m.pan];
            if(m.skid)nodes.push(m.skid.filter,m.skid.side);
            sources[0].onended=()=>nodes.forEach(n=>n.disconnect());
            for(const src of sources)src.stop(ctx.currentTime+.055);
        }
        for(const src of reports)src.stop();
        reports.clear();
        spatialReports.clear();
    }
    function update(race,forward) {
        if(!ctx)return;
        const active=enabled && (race.phase==='running' || race.phase==='countdown');
        if(session && (!active || session!==race))silence();
        if(race!==pendingRace || race.phase==='finished'){pending.length=0;pendingRace=race;}
        session=active?race:null;
        glide(mix.gain,active?.78:0,.015);
        if(!active)return;
        const r=race.racers[0];listener=course(r.distance,r.lane);
        listener.y+=1.7;
        if(forward){listener.tx=forward.x;listener.tz=forward.z;}
        for(const racer of race.racers)updateMotor(racer,listener,race.field[racer.id].type);
        for(const voice of spatialReports)positionVoice(voice);
        for(let i=pending.length-1;i>=0;i--){
            const sound=pending[i];
            if(sound.arrival>race.time)continue;
            pending.splice(i,1);playReport(sound.event,sound.tick);
        }
    }

    function watch(source,nodes,voice) {
        reports.add(source);
        source.onended=()=>{reports.delete(source);spatialReports.delete(voice);for(const node of nodes)node.disconnect();};
    }
    function note(start,end,duration,volume) {
        if(!ctx || !enabled || !session)return;
        const source=ctx.createOscillator(),gain=ctx.createGain(),t=ctx.currentTime;
        source.frequency.setValueAtTime(start,t);source.frequency.exponentialRampToValueAtTime(end,t+duration);
        gain.gain.setValueAtTime(.0001,t);gain.gain.exponentialRampToValueAtTime(volume,t+.009);
        gain.gain.exponentialRampToValueAtTime(.0001,t+duration);
        source.connect(gain).connect(mix);watch(source,[source,gain]);source.start(t);source.stop(t+duration+.01);
    }
    function positionVoice(v,fresh=false) {
        const p=racePlacement(v.point,listener);
        function move(param,value) {
            if(fresh)param.value=value;
            else glide(param,value,.025);
        }
        move(v.gain.gain,v.volume*p.gain);move(v.filter.frequency,p.cutoff);
        if(v.panner.positionX){
            move(v.panner.positionX,p.right);move(v.panner.positionY,p.up);move(v.panner.positionZ,-p.front);
        }else v.panner.setPosition(p.right,p.up,-p.front);
    }
    function report(event,race) {
        if(!enabled || !ctx || session!==race)return;
        if(event.kind==='shot' && event.owner===0){playReport(event,race.tick);return;}
        const player=race.racers[0],ear=course(player.distance,player.lane);
        ear.y+=1.7;
        pending.push({event,tick:race.tick,arrival:race.time+racePlacement(event,ear).delay});
    }
    function playReport(event,tick) {
        const shot=event.kind==='shot',heavy=shot && gunVoice(session.field[event.owner].type).caliber>80;
        const recorded=shot && bank;
        const source=ctx.createBufferSource(),gain=ctx.createGain(),filter=ctx.createBiquadFilter();
        source.buffer=recorded || sounds[shot?'shot':event.surface];
        source.playbackRate.value=(heavy?.93:1)*(.97+.013*(tick%6));
        filter.type='lowpass';filter.Q.value=.6;
        source.connect(filter).connect(gain);
        const volume=shot?1.48:event.surface==='armor'?1.32:1.15;
        if(shot && event.owner===0){
            gain.gain.value=volume;filter.frequency.value=15000;
            gain.connect(mix);watch(source,[source,filter,gain]);
        }else{
            const panner=ctx.createPanner();
            panner.panningModel='HRTF';panner.rolloffFactor=0;
            const voice={point:event,panner,gain,filter,volume};
            positionVoice(voice,true);spatialReports.add(voice);
            gain.connect(panner).connect(mix);
            watch(source,[source,filter,gain,panner],voice);
        }
        source.start(ctx.currentTime,recorded?(heavy?offset.heavyShot:offset.shot):0,recorded?2:source.buffer.duration);
    }
    function cue(kind){
        if(kind==='pad')note(380,860,.22,.14);
        if(kind==='count')note(490,460,.12,.18);
        if(kind==='go' || kind==='lap')note(610,960,.29,.16);
    }
    return {unlock,update,report,cue,toggle(){
        enabled=!enabled;
        if(enabled)unlock();
        else if(ctx){silence();pending.length=0;session=null;glide(mix.gain,0,.015);}
        return enabled;
    }};
}
