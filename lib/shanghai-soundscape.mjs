import {stageCenter} from './shanghai-field.mjs';
import {HZ, WAVES} from './shanghai-sim.mjs';

const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const arrivals=['wave','wave2','wave3'];
const convoy=['bridge','bridge2','bridge3'];
export const calls=['start',...arrivals,'final','reinforce','repair','breach','win','lost',
    ...convoy,'mill','port','sailing','sailing2'];

// Stereo follows the view even when the driver looks over a shoulder.
export function soundPosition(point,listener){
    const dx=point.x-listener.x,dz=point.z-listener.z;
    const right=dx*Math.cos(listener.heading)+dz*Math.sin(listener.heading);
    const distance=Math.hypot(dx,dz);
    const pan=listener.close ? right/(distance+6) : right/40;
    const level=listener.close ? 1/(1+distance/23) : .81/(1+distance/110);
    return {pan:clamp(pan,-.88,.88),level};
}

export function soundListener(state,{camera,selected,heading=0,offset=0}={}){
    const unit=state.slots[selected??state.controlled];
    if(camera==='drive'&&unit?.type)return {x:unit.x,z:unit.z,heading:unit.heading+offset,close:true};
    return {...stageCenter(state.stage),heading,close:false};
}

// Orchard's azimuth starts on +X. Shanghai's starts on -Z. Keep the
// listener separate from the hull when the player is looking to one side.
export function driverVoice(unit,listener){
    if(!listener.close||!unit?.type)return null;
    return {
        id:unit.id,type:unit.type,player:true,x:unit.x,z:unit.z,
        angle:unit.heading-Math.PI/2,gun:unit.aim-Math.PI/2,
        speed:unit.speed,turnSpeed:unit.turnSpeed??0,
        listener:{x:listener.x,z:listener.z,gun:listener.heading-Math.PI/2}
    };
}

export function driverCue(e,driver,index){
    if(!driver)return null;
    const self=e.side==='ally'&&e.id===driver.id;
    const cue={id:index,x:e.x,z:e.z,time:e.time};
    if(e.kind==='shot'&&self)return {...cue,kind:'fire',team:true,playerShot:true,vehicleType:e.type};
    if(e.kind!=='hit'||e.side==='wall'||e.side==='goal')return null;
    const playerShot=e.sourceId===driver.id;
    if(!playerShot&&!self)return null;
    return {...cue,kind:e.after===0?'wreck':'hit',playerShot,targetPlayer:self,
        shooterType:playerShot?driver.type:undefined};
}

// Threshold crossings on the simulation clock also work when 2x playback
// advances several ticks between frames. Nothing is queued on a timeline jump.
export function cityCues(s,previous){
    const cues=[];
    if(previous==null||s.tick<=previous)return cues;
    const add=(tick,key,gain,pan,rate=1)=>{
        if(previous<tick&&tick<=s.tick)cues.push({key,gain,pan,rate});
    };
    if(s.stage==='conquest'){
        add(1,'horn',.12,-.55);
        add(126,'tram',.15,.55);
    }else if(s.wave===1){
        add(1,'horn',.12,-.55);
        add(9,'siren',.108,.3);
        add(31,s.stage==='port'||s.stage==='mill'?s.stage:'start');
        if(!s.stage||s.stage==='lanes'||s.stage==='classic')add(126,'tram',.15,.55);
    }else{
        const final=s.wave===WAVES.length;
        add(s.waveStart-7*HZ,'horn',.085,-.53,.94);
        add(s.waveStart-5*HZ,'siren',final ? .15 : .09,.35,final?1.06:.95);
        add(s.waveStart-4*HZ,final?'final':arrivals[s.wave-2]);
    }
    if(s.stage==='bridge')convoy.forEach((key,i)=>add(s.goals[2*i].at*HZ,key));
    if(s.stage==='port'){
        let departed=0;
        for(const g of s.goals)if(g.status==='saved'){
            add(g.at*HZ,'horn',.25,(g.x-49)/46,.83);
            add(g.at*HZ,departed++?'sailing2':'sailing');
        }
        if(s.wave===5)add(s.waveStart,'bugle',.23,-.4,.91);
    }
    // Two different periods keep the far streets from pulsing in unison.
    for(const [key,first,period,gain] of [['distant',-24,139,.235],['rattle',25,101,.134]]){
        const n=Math.floor((s.tick-s.waveStart-first)/period);
        if(n<0||s.clearTick)continue;
        const seed=n*13+s.wave*7+(key==='distant'?5:0);
        add(s.waveStart+first+n*period,key,gain,(seed%2?-1:1)*(.37+seed%5*.09),.83+seed%9*.044);
    }
    return cues;
}
