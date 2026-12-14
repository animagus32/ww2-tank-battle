import {citySounds} from './shanghai-city-sounds.mjs';
import {vehicleSounds} from './shanghai-vehicle-sounds.mjs';
import {squadCue,squadSounds} from './shanghai-signals.mjs';
import {BRIDGES} from './shanghai-field.mjs';
import {calls,cityCues,soundListener,soundPosition,driverVoice,driverCue} from './shanghai-soundscape.mjs';
import {makeVehicleAudio} from './orchard-vehicle-audio.mjs';

const repeatAfter={breach:22,reinforce:12,repair:15};
const pitch={panzer4:.86,sherman:1,t34:.92};
const clamp=x=>Math.max(0,Math.min(1,x));

export function makeAudio(assets={}){
    let ctx,bank,mix,master,loading;
    let enabled=false,volume=.8,radio=true,live=false;
    let events,cursor=0,previous=null,nextCall=0,transmission=null;
    let foley,driver=null,loadingCycle=false;
    const voices=new Map(),loops=new Map(),cooldowns=new Map();

    async function loadFoley(){
        const path='runtime/bocage/orchard-foley.flac';
        try{
            const response=await fetch(assets[path]??path);
            if(!response.ok)throw Error(response.status);
            const buffer=await ctx.decodeAudioData(await response.arrayBuffer());
            const bus=makeVehicleAudio(ctx,mix.vehicle);
            bus.setBank(buffer);
            foley=bus;
        }catch(error){
            // The procedural bank also covers devices without a FLAC decoder.
            console.warn('Shanghai vehicle audio',error.message);
        }
    }

    function setup(Context){
        ctx=new Context();
        master=ctx.createGain();
        master.gain.value=volume;
        const limiter=ctx.createDynamicsCompressor();
        limiter.threshold.value=-14;
        limiter.knee.value=9;
        limiter.ratio.value=7;
        limiter.attack.value=.004;
        limiter.release.value=.22;
        limiter.connect(master).connect(ctx.destination);
        // Reserve a separate path for the radio so the street can dip under speech.
        const street=ctx.createGain();
        street.connect(limiter);
        const vehicle=ctx.createGain();
        vehicle.gain.value=0;
        vehicle.connect(street);
        mix={street,radio:limiter,vehicle};
        // A fixed rate bounds the cost even on 96 kHz output devices.
        const synth={sampleRate:24000,createBuffer:(...args)=>ctx.createBuffer(...args)};
        bank={...citySounds(synth),...vehicleSounds(synth),...squadSounds(synth)};
        loading=Promise.all([loadFoley(),...calls.map(async key=>{
            const path=`runtime/shanghai/radio/${key}.wav`;
            try{
                const response=await fetch(assets[path]??path);
                if(!response.ok)throw Error(response.status);
                bank[key]=await ctx.decodeAudioData(await response.arrayBuffer());
            }catch(error){
                // A missing line must never take down the rest of the mix.
                console.warn('Shanghai radio',key,error.message);
            }
        })]);
    }

    function stopCall(){
        transmission=null;nextCall=0;
        if(!ctx)return;
        const now=ctx.currentTime;
        for(const [source,bus] of voices)if(bus==='radio')source.stop();
        mix.street.gain.cancelScheduledValues(now);
        mix.street.gain.setTargetAtTime(1,now,.03);
    }

    function silence(){
        stopCall();
        if(foley){
            foley.silence();
            mix.vehicle.gain.setTargetAtTime(0,ctx.currentTime,.008);
        }
        driver=null;loadingCycle=false;
        for(const [source,bus] of voices)if(bus!=='radio')source.stop();
        voices.clear();cooldowns.clear();loops.clear();
        live=false;
    }

    function reset(){
        silence();
        events=null;cursor=0;previous=null;
    }

    function enable(on){
        const Context=globalThis.AudioContext||globalThis.webkitAudioContext;
        if(!on||!Context){enabled=false;reset();return false;}
        if(!ctx)setup(Context);
        if(ctx.state!=='running')ctx.resume().catch(()=>{});
        enabled=true;
        return true;
    }
    function setVolume(value){
        volume=clamp(value);
        if(ctx)master.gain.setTargetAtTime(volume,ctx.currentTime,.025);
    }
    function setRadio(value){
        radio=value;
        if(!radio)stopCall();
    }

    function play(key,gain,pan=0,rate=1,{bus='street',delay=0,loop=false}={}){
        const source=ctx.createBufferSource(),amp=ctx.createGain();
        source.buffer=bank[key];
        source.loop=loop;
        source.playbackRate.value=rate;
        amp.gain.value=gain;
        source.connect(amp);
        const stereo=ctx.createStereoPanner?.();
        if(stereo){
            stereo.pan.value=pan;
            amp.connect(stereo).connect(mix[bus]);
        }else amp.connect(mix[bus]);
        voices.set(source,bus);
        source.onended=()=>voices.delete(source);
        source.start(ctx.currentTime+delay);
        return {source,amp,stereo};
    }

    function loop(key,gain,rate,pan=0){
        if(!loops.has(key))loops.set(key,play(key,0,pan,rate,{loop:true}));
        const item=loops.get(key),now=ctx.currentTime;
        if(item.level!==gain)item.amp.gain.setTargetAtTime(gain,now,.07);
        if(item.rate!==rate)item.source.playbackRate.setTargetAtTime(rate,now,.085);
        if(item.pan!==pan)item.stereo?.pan.setTargetAtTime(pan,now,.06);
        Object.assign(item,{level:gain,rate,pan});
    }

    function motors(s,listener,selected){
        const unit=s.slots[selected??s.controlled];
        const motion=clamp(Math.abs(unit?.speed??0)/12);
        const focus=listener.close?1:.5;
        const pan=unit?.type?soundPosition(unit,listener).pan:0;
        const speed=pitch[unit?.type]??1;
        const {x,z}=listener;
        const span=s.stage==='conquest'?BRIDGES.find(b=>Math.abs(x-b.x)<10):null;
        const deck=clamp((21-Math.abs(z-60))/5)*clamp((10-Math.abs(x-(span?.x??0)))/6);
        const quay=clamp((56-Math.abs(z-100))/27)*clamp((x+6)/25);
        const workshop=clamp((40-Math.abs(z-114))/20)*clamp((40-Math.abs(x+43))/15);
        loop('street',.13,1);
        loop('looms',workshop*.21,1);
        loop('deck',deck*(motion*.25+.045),(.62+.71*motion)*(span?.id==='west'?.77:1),pan);
        loop('dock',quay*.19,1);
        loop('finale',s.stage==='port'&&s.wave===5?.21:0,1);
        const next=foley&&driverVoice(unit,listener);
        if(next){
            if(!driver){
                // Match the procedural bed so the bank can fade in mid-drive
                // without overpowering the radio or jumping in volume.
                mix.vehicle.gain.setTargetAtTime(.22,ctx.currentTime,.018);
                for(const key of ['engine','tracks']){
                    const layer=loops.get(key);
                    if(!layer)continue;
                    layer.amp.gain.setTargetAtTime(0,ctx.currentTime,.015);
                    layer.source.stop(ctx.currentTime+.07);
                    loops.delete(key);
                }
            }
            foley.motors([next],next.listener,s.time);
            if(driver?.id===next.id&&loadingCycle&&!unit.cooldown){
                foley.ring({kind:'loaded',time:s.time,id:s.tick,x:unit.x,z:unit.z},next.listener);
            }
            loadingCycle=unit.cooldown>0;
        }else{
            if(driver)foley.motors([]);
            loop('engine',unit?.type?focus*(.105+motion*.125):0,speed*(1+motion*.61),pan);
            loop('tracks',motion*focus*.30,.66+motion*.91,pan);
        }
        driver=next;
    }

    function call(key){
        if(!radio)return;
        const now=ctx.currentTime;
        // Routine acknowledgements can wait for the next event. Leave
        // space for the convoy or wave report even during a busy crossing.
        if(repeatAfter[key]&&(transmission||now<nextCall||now<(cooldowns.get(key)??0)))return;
        transmission={key,expires:now+(repeatAfter[key] ? .9 : 2.8)};
    }

    function dispatch(){
        if(!transmission)return;
        const {key,expires}=transmission,now=ctx.currentTime;
        if(now>expires){transmission=null;return;}
        if(!bank[key]||now<nextCall)return;
        transmission=null;
        if(repeatAfter[key])cooldowns.set(key,now+repeatAfter[key]);
        const duration=bank[key].duration+.1;
        nextCall=now+duration+.7;
        mix.street.gain.setTargetAtTime(.60,now,.055);
        mix.street.gain.setTargetAtTime(1,now+duration,.24);
        // Preserve the speaker's recorded rhythm. One quiet contact click
        // leads into a line, without a second burst over its last syllable.
        play('radio',.073,0,1.18,{bus:'radio'});
        play(key,.67,0,1,{bus:'radio',delay:.09});
    }

    function effect(e,listener,selected,conquest){
        if(conquest){
            const signal=squadCue(e);
            if(signal){
                const [key,gain,rate=1]=signal;
                if((cooldowns.get(key)??0)>ctx.currentTime)return;
                const pan=Number.isFinite(e.x)&&Number.isFinite(e.z)?soundPosition(e,listener).pan:0;
                play(key,gain,.48*pan,rate);
                cooldowns.set(key,ctx.currentTime+.18);
                return;
            }
            if(e.kind==='restored'||e.kind==='breach')return;
        }
        const {pan,level}=soundPosition(e,listener);
        const near=e.side==='ally'&&e.id===selected;
        const rate=.96+((e.id*7+Math.floor(e.time*30))%9)*.01;
        // Keep a channel open for the selected vehicle even in busy crossings.
        function sound(key,gain,variation=1,interval=.05){
            const gate=near?key+'-player':key;
            if((cooldowns.get(gate)??0)>ctx.currentTime)return;
            play(key,gain*level,pan,variation*rate);
            cooldowns.set(gate,ctx.currentTime+interval);
        }
        switch(e.kind){
            case 'shot':sound('shot',near ? .85 : .64,e.side==='ally'?pitch[e.type]:1.23,.065);break;
            case 'hit':sound('hit',near ? .62 : .43,e.side==='wall' ? .72 : 1);break;
            case 'kill':sound('crash',.93,1,.09);break;
            case 'collapse':sound('collapse',1,.9,.08);break;
            case 'repair':sound('service',.69,1,.85);break;
            case 'restored':if(near)call('repair');break;
            case 'deploy':call('reinforce');break;
            case 'support':play('bugle',.2,-.16);break;
            case 'breach':call('breach');break;
        }
    }

    function sync(s,playing,speed=1,view={}){
        if(!enabled||ctx.state!=='running')return;
        if(events!==s.events||cursor>s.events.length||previous>s.tick){
            reset();events=s.events;cursor=s.events.length;
            previous=s.tick===0?-1:s.tick;
        }
        if(!playing||s.phase!=='battle'){
            if(live){
                silence();
                if(s.phase==='won'||s.phase==='lost'){
                    if(s.stage!=='conquest')call(s.phase==='won'?'win':'lost');
                    if(s.phase==='won'){
                        play('bugle',.24,0,.93,{delay:1.1});
                        if(s.stage==='port')play('horn',.21,.3,.88,{delay:3.1});
                    }
                    else play('horn',.15,0,.85);
                }else if(s.phase==='draw')play('lowered',.31);
            }
            cursor=s.events.length;previous=s.tick;
            dispatch();
            return;
        }
        live=true;
        const listener=soundListener(s,view);
        motors(s,listener,view.selected);
        for(const cue of cityCues(s,previous)){
            if(cue.gain===undefined)call(cue.key);
            else play(cue.key,cue.gain,cue.pan,cue.rate);
        }
        previous=s.tick;
        while(cursor<s.events.length){
            const e=s.events[cursor++];
            const age=(s.time-e.time)/speed;
            if(age>.26)continue;
            const cue=driverCue(e,driver,cursor);
            if(cue)foley.ring(cue,driver.listener,age);
            else {
                // Shanghai emits hit + kill in one step. Orchard has one
                // combined wreck cue, so do not double that transient.
                const hit=s.events[cursor-2];
                if(e.kind==='kill'&&hit?.id===e.id&&driverCue(hit,driver,cursor-1)?.kind==='wreck')continue;
                effect(e,listener,view.selected??s.controlled,s.stage==='conquest');
            }
        }
        dispatch();
    }

    return {enable,reset,sync,setVolume,setRadio,ready:()=>loading};
}
