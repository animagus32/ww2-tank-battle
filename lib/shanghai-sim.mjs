import {REPAIRS,PROPS,canDrive,moveUnit,route,clearLine} from './shanghai-field.mjs';
import {HZ,mission,approach,createGoals,advanceGoals,finishMission} from './shanghai-missions.mjs';
import {startConquest,conquestLoss,mobilisation,scoreConquest} from './shanghai-conquest.mjs';
import {assign,lead,navigate,squadOrder,CREW_RANGE} from './shanghai-squad.mjs';
import {driveSpec,driveSpeed} from './orchard-equipment.mjs';
import vehicles from './orchard-vehicles.json' with {type:'json'};

// World angles increase clockwise, starting at the north end of the board.
export {HZ};
const DRIVE_DT=1/(2*HZ);
export const RULES=5;
export const DEFAULT_DIFFICULTY='standard';
export const DIFFICULTIES={
    original:{scout:44,light:82,guard:142,harborDelay:13},
    standard:{scout:70,light:92,guard:154,harborDelay:6},
    hard:{scout:96,light:128,guard:208,harborDelay:3}
};
export const TRACK_LIMIT=640;
export const BASE_HP=100;
export const LANES=[-26,0,26];
export const SUPPORT_CD=20;
export const SUPPORT_DURATION=5;
export const UNITS={
    panzer4:{cost:100,hp:185,damage:64,interval:1.7,speed:10},
    sherman:{cost:90,hp:160,damage:29,interval:.76,speed:13},
    t34:{cost:110,hp:235,damage:44,interval:1.24,speed:11.5}
};
const INVADERS={
    scout:{damage:10,interval:1.3,speed:7.8,breach:8},
    light:{damage:17,interval:1.65,speed:6.1,breach:12},
    guard:{damage:23,interval:1.9,speed:5,breach:15}
};
const clamp=(value,min,max)=>Math.max(min,Math.min(value,max));
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export const direction=(a,b)=>Math.atan2(b.x-a.x,a.z-b.z);
const laneOf=x=>x<-13?0:x>13?2:1;
const idle=()=>({throttle:0,turn:0,fire:false,aim:null,bearing:null,driver:false});

function wave(gap,...roads){
    const keys={s:'scout',l:'light',g:'guard'};
    return roads.flatMap((road,lane)=>Array.from(road,(key,i)=>({
        lane,type:keys[key],at:(gap*i+lane*8)/HZ,file:i%2
    }))).sort((a,b)=>a.at-b.at);
}
export const WAVES=[
    wave(64,'sls','ssl','lss'),
    wave(55,'llsls','slss','glssl'),
    wave(48,'glsll','llgslgl','lglsls'),
    wave(43,'glgllsll','llslglgl','gllsglsgl'),
    wave(36,'glglglglgl','ggslgglglglg','lglggggllg')
];

function emit(s,kind,unit,extra){
    const {x,z,lane,id,type,side}=unit;
    s.events.push({kind,time:s.time,x,z,lane,id,type,side,...extra});
}
function ally(id,type,x,z,startHeading=0){
    const hp=UNITS[type]?.hp??0;
    return {id,type,x,z,lane:laneOf(x),hp,maxHp:hp,side:'ally',cooldown:0,startHeading,
        heading:startHeading,aim:startHeading,speed:0,driveVelocity:0,turnSpeed:0,recoilVel:0,recoilDir:0,travel:0,
        repairing:false,lastHit:-Infinity,path:[],focus:null};
}

export function createGame(stage='classic',difficulty=DEFAULT_DIFFICULTY){
    if(!Object.hasOwn(DIFFICULTIES,difficulty))throw new RangeError('Unknown Shanghai difficulty');
    const spec=mission(stage);
    const slots=Array.from({length:stage==='conquest'?3:6},(_,i)=>{
        const [x,z]=i<3?spec.formation[i]:spec.reserves[i-3];
        return ally(i,Object.keys(UNITS)[i]??null,x,z,stage==='bridge'&&i===1?Math.PI:0);
    });
    const walls=LANES.map((x,lane)=>({
        id:6+lane,x:x+(lane===2?-4.55:4.55),z:4,lane,hp:100,maxHp:100,side:'wall',type:'wall'
    }));
    for(const prop of PROPS){
        walls.push({...prop,side:'wall',type:prop.kind,maxHp:prop.hp,lane:walls.length});
    }
    const s={
        stage,difficulty,rules:RULES,duration:spec.duration,goals:createGoals(stage),
        tick:0,time:0,phase:'battle',wave:1,waveStart:6*HZ,spawned:0,points:150,baseHp:BASE_HP,kills:0,
        supportLeft:0,supportCooldown:0,supportUntil:0,supportReady:0,controlled:null,input:idle(),
        slots,walls,enemies:[],nextId:10,inFlight:[],clearTick:0,log:[],events:[],
        tracks:[],trackHead:0
    };
    if(stage==='conquest')startConquest(s,spawn);
    return s;
}

function supportClock(s){
    s.supportLeft=Math.max(0,s.supportUntil-s.tick)/HZ;
    s.supportCooldown=Math.max(0,s.supportReady-s.tick)/HZ;
}
function stop(u){
    u.path=[];u.focus=null;u.speed=u.driveVelocity=u.turnSpeed=0;
    u.recoilVel=u.recoilDir=0;
}
function release(s){
    if(s.controlled!==null)stop(s.slots[s.controlled]);
    s.controlled=null;
    s.input=idle();
}

function reinforce(s,type){
    const free=s.slots.find(u=>!u.type);
    if(!free||!Object.hasOwn(UNITS,type)||s.points<UNITS[type].cost)return false;
    // Enter from the quay, favouring the least occupied street.
    const spec=mission(s.stage);
    const lanes=spec.reserves.map(([x,z],i)=>({
        x,z,count:s.slots.filter(u=>u.type&&(spec.roads?distance(u,{x,z})<24:u.lane===i)).length
    }));
    lanes.sort((a,b)=>a.count-b.count);
    for(const {x,z} of lanes)for(const offset of [0,-4.5,4.5]){
        const spawn={x:x+offset,z};
        if(!canDrive(spawn.x,spawn.z,s.walls)||[...s.slots,...s.enemies].some(u=>u.hp&&distance(u,spawn)<4.4))continue;
        s.points-=UNITS[type].cost;
        const added=ally(free.id,type,spawn.x,spawn.z);
        s.slots[free.id]=added;
        emit(s,'deploy',added);
        return true;
    }
    return false;
}

// Record only accepted input edges, so holding a key costs one log entry.
export function order(s,cmd){
    if(!cmd||s.phase!=='battle')return false;
    const {action,id,type}=cmd;
    const u=Number.isInteger(id)?s.slots[id]:null;
    let entry={action};
    if(action==='control'){
        if(id===s.controlled||id!==null&&!u?.type)return false;
        release(s);
        if(u){
            stop(u);
            if(s.sectors)lead(s,id);
        }
        s.controlled=id;entry.id=id;
    }else if(action==='drive'){
        const {throttle=0,turn=0,fire=false,aim=null,bearing=null,driver=false}=cmd;
        if(s.controlled===null||!Number.isFinite(throttle)||!Number.isFinite(turn)||
            Math.abs(turn)>1||Math.abs(throttle)>1||typeof fire!=='boolean'||
            aim!==null&&!Number.isFinite(aim)||bearing!==null&&!Number.isFinite(bearing))return false;
        const input={throttle,turn,fire,aim,bearing,driver};
        if(Object.keys(input).every(key=>s.input[key]===input[key]))return false;
        s.input=input;entry={action,...input};
    }else if(s.sectors){
        const kind={move:'move',focus:'focus',stop:'hold'}[action];
        const command=kind?{...cmd,action:'squad',ids:[id],kind}:cmd;
        entry=squadOrder(s,command,emit);
        if(!entry)return false;
    }else if(action==='support'){
        if(s.supportCooldown||s.tick<s.waveStart||s.clearTick)return false;
        s.supportUntil=s.tick+SUPPORT_DURATION*HZ;
        s.supportReady=s.tick+SUPPORT_CD*HZ;
        supportClock(s);
        emit(s,'support',s.walls[1]);
    }else if(action==='reinforce'){
        if(typeof type!=='string'||!reinforce(s,type))return false;
        entry.type=type;
    }else{
        if(!u?.type||s.controlled===id)return false;
        entry.id=id;
        if(action==='move'){
            const {x,z}=cmd;
            if(!Number.isFinite(x)||!Number.isFinite(z)||!canDrive(x,z,s.walls))return false;
            const path=route(u,{x,z},s.walls);
            if(!path.length)return false;
            stop(u);u.path=path;
            entry={action,id,x,z};
        }else if(action==='focus'){
            if(!s.enemies.some(e=>e.id===cmd.target))return false;
            stop(u);u.focus=cmd.target;
            entry.target=cmd.target;
        }else if(action==='stop')stop(u);
        else return false;
    }
    s.log.push({tick:s.tick,...entry});
    return true;
}

function spawn(s,{type,lane,file,entry}){
    if(s.stage==='bridge'&&s.wave===3&&lane===1)type='guard';
    const hp=DIFFICULTIES[s.difficulty][type],id=s.nextId++;
    if(entry){
        const enemy={id,type,...entry,lane:laneOf(entry.x),hp,maxHp:hp,hits:0,side:'enemy',cooldown:0,
            travel:0,heading:Math.PI,aim:Math.PI,speed:0};
        assign(enemy,'capture');
        s.enemies.push(enemy);
        return;
    }
    const road=approach(s,lane,file);
    const x=road?.x??LANES[lane]+(file?2.35:-2.35),z=road?.z??-58;
    const heading=road?direction(road,{x:road.tx,z:road.tz}):Math.PI;
    // Some later arrivals turn across the tram junction.
    const shift=s.wave%2===0?1:-1;
    const cross=s.wave>1&&id%5===0&&LANES[lane+shift]!==undefined;
    const exit=cross?lane+shift:lane;
    s.enemies.push({
        id,type,lane,x,z,hp,maxHp:hp,hits:0,side:'enemy',cooldown:0,travel:0,
        heading,aim:heading,exit,file,turning:false,speed:0,road
    });
    s.spawned++;
}

// Resolve against the same object that was present at launch, never a replacement.
function shoot(s,source,target,spec){
    let point=target;
    if(!target){
        // A missed arcade shot stops at the first building.
        for(let d=.5;d<=50;d+=.5){
            const test={x:source.x+Math.sin(source.aim)*d,z:source.z-Math.cos(source.aim)*d};
            if(!clearLine(source,test,s.walls))break;
            point=test;
            target=s.walls.find(w=>w.hp>0&&Math.abs(test.x-w.x)<(w.w??5)/2+.2&&
                Math.abs(test.z-w.z)<(w.d??1)/2+.2);
            if(target){point=target;break;}
        }
        point??=source;
    }
    const durationTicks=Math.ceil(3+distance(source,point)/9);
    const manual=source.id===s.controlled;
    const fast=manual||s.sectors&&source.side==='enemy';
    source.cooldown=Math.round(spec.interval*HZ*(fast ? .74 : 1));
    s.inFlight.push({target,sourceId:source.id,damage:spec.damage,due:s.tick+durationTicks});
    emit(s,'shot',source,{heading:source.heading,aim:source.aim,tx:point.x,tz:point.z,
        targetId:target?.id??null,duration:durationTicks/HZ});
    // Touch and Shift-assisted drivers have no explicit look angle. Preserve
    // the old stationary behaviour for orders from the command view.
    if(manual&&s.rules>=4&&s.input.bearing===null&&(s.input.driver||s.input.aim!==null)){
        source.recoilVel=vehicles[source.type].recoil??1.45;
        source.recoilDir=source.aim+Math.PI;
    }
}
function wreckage(s,unit){
    for(const prop of s.walls){
        if(prop.id>=0||!prop.hp||distance(prop,unit)>5)continue;
        prop.hp=0;
        emit(s,'collapse',prop);
    }
}
function resolve(s,shot){
    const target=shot.target;
    if(!target?.hp||target.status==='saved')return;
    const before=target.hp;
    target.hp=Math.max(0,before-shot.damage);
    target.lastHit=s.tick;
    const impact={sourceId:shot.sourceId,before,after:target.hp,damage:before-target.hp};
    if(target.side==='enemy'){
        target.hits=(target.hits??0)+1;
        impact.hits=target.hits;
    }
    emit(s,'hit',target,impact);
    if(target.hp)return;
    if(target.side==='goal'){
        target.status='lost';target.doneAt=s.time;
        emit(s,'lost',target);
        wreckage(s,target);
        return;
    }
    emit(s,target.side==='wall'?'collapse':'kill',target);
    if(target.id>=0)wreckage(s,target);
    if(target.side==='enemy'){
        s.kills++;
        if(s.sectors)conquestLoss(s,target);
        else s.points+=5;
    }else if(target.side==='ally'){
        const controlled=s.controlled===target.id;
        if(controlled)release(s);
        const placeholder=s.slots[target.id]=ally(target.id,null,target.x,target.z);
        if(s.sectors)conquestLoss(s,target,placeholder,controlled);
    }
}

// Measure the path after contact resolution. A frame may contain several
// simulation steps, so sampling from the render loop would leave gaps on 2x.
function imprint(s,u,x,z){
    const start=u.printStart??={x,z};
    const length=distance(u,start);
    if(length<.63)return;
    s.tracks[s.trackHead]={
        x:(u.x+start.x)*.5,z:(u.z+start.z)*.5,angle:direction(start,u),
        length,time:s.time,width:u.side==='ally'?3.46:u.type==='guard'?2.86:2.31
    };
    s.trackHead=(s.trackHead+1)%TRACK_LIMIT;
    start.x=u.x;start.z=u.z;
}
function move(s,u,dx,dz,kickHeading){
    const x=u.x,z=u.z;
    moveUnit(u,dx,dz,s.walls);
    // Slide around neighbours. A moving unit can nudge an idle teammate.
    for(const list of [s.slots,s.enemies])for(const other of list){
        if(other===u||!other.hp)continue;
        const d=distance(u,other);
        if(!d||d>4.1||d>=Math.hypot(x-other.x,z-other.z))continue;
        // Kickback stops against another vehicle without moving its crew.
        if(kickHeading!==undefined){u.x=x;u.z=z;return 0;}
        const nx=(u.x-other.x)/d,nz=(u.z-other.z)/d;
        const overlap=4.1-d;
        if(!s.sectors&&u.side==='ally'&&other.side==='ally'&&!other.path.length&&other.id!==s.controlled){
            moveUnit(other,-nx*overlap*.72,-nz*overlap*.72,s.walls);
        }
        const separation=4.1-distance(u,other);
        moveUnit(u,nx*separation,nz*separation,s.walls);
    }
    u.lane=laneOf(u.x);
    const travelled=Math.hypot(u.x-x,u.z-z);
    if(travelled>.001)imprint(s,u,x,z);
    u.travel+=kickHeading===undefined?travelled*(u.speed<0?-1:1)
        :(u.x-x)*Math.sin(kickHeading)-(u.z-z)*Math.cos(kickHeading);
    return travelled;
}
// Match Orchard's two 60 Hz kick samples per Shanghai tick. The impulse
// keeps its launch direction as the driver steers. Only resolved movement
// along the hull turns the tracks, independently of the drive controls.
function applyRecoil(s,u){
    for(let i=0;i<2&&u.recoilVel>0;i++){
        const kick=u.recoilVel*DRIVE_DT;
        const heading=u.heading-(1-i)*u.turnSpeed*DRIVE_DT;
        move(s,u,kick*Math.sin(u.recoilDir),-kick*Math.cos(u.recoilDir),heading);
        u.recoilVel*=Math.exp(-8.5*DRIVE_DT);
        if(u.recoilVel<=.02)u.recoilVel=0;
    }
}
// Match Orchard's level-ground movement at 60 Hz while keeping orders,
// objectives and replay ticks on the existing Shanghai 30 Hz clock.
function driveStreet(s,u,throttle,turn){
    const {drive,mobility,halfLength,halfWidth}=vehicles[u.type];
    const target=throttle*(throttle<0?drive.reverseKmh:drive.forwardKmh)/3.6;
    const dt=DRIVE_DT,radius=Math.hypot(halfLength,halfWidth);
    u.turnSpeed=turn*driveSpec.playerSteer*mobility;
    for(let i=0;i<2;i++){
        const speed=driveSpeed(u.driveVelocity,target,drive,dt);
        const steps=Math.max(1,Math.ceil((Math.abs(speed)+Math.abs(u.turnSpeed)*radius)*dt/.24));
        const stride=speed*dt/steps;
        let distance=0;
        u.speed=speed;
        for(let j=0;j<steps;j++){
            if(u.turnSpeed)u.heading=wrap(u.heading+u.turnSpeed*dt/steps);
            if(stride)distance+=move(s,u,Math.sin(u.heading)*stride,-Math.cos(u.heading)*stride);
        }
        u.speed=distance?Math.sign(speed)*distance/dt:0;
        u.driveVelocity=Math.abs(u.speed)>.5*Math.abs(speed)?speed:u.speed;
    }
}
function pilot(s,u,spec){
    const {turn,throttle,bearing}=s.input;
    if(s.rules>=4&&bearing===null)return driveStreet(s,u,throttle,turn);
    // Screen-relative command keys and v2/v3 recordings keep the arcade response.
    u.recoilVel=0;
    u.turnSpeed=0;
    u.heading=wrap(bearing??(u.heading+turn*2.33/HZ));
    const desired=throttle*spec.speed*(throttle<0 ? .72 : 1);
    const change=(throttle?36:54)/HZ;
    u.speed+=clamp(desired-u.speed,-change,change);
    u.driveVelocity=u.speed;
    if(!u.speed)return;
    const travel=move(s,u,Math.sin(u.heading)*u.speed/HZ,-Math.cos(u.heading)*u.speed/HZ);
    if(travel<.001)u.speed=u.driveVelocity=0;
}
function follow(s,u,spec){
    const next=u.path[0];
    u.speed=0;
    if(!next)return;
    const angle=direction(u,next);
    u.heading=wrap(u.heading+clamp(wrap(angle-u.heading),-3.8/HZ,3.8/HZ));
    if(Math.abs(wrap(angle-u.heading))>.5)return;
    // Reserve full chase speed for escorts keeping up with a human driver.
    // The other crews use half-speed in the winding streets between sectors.
    const cruise=s.sectors&&u.side==='ally'&&u.task!=='follow' ? .5 : 1;
    const length=Math.min(distance(u,next),spec.speed*cruise/HZ);
    u.speed=length*HZ;
    const travelled=move(s,u,length*Math.sin(angle),-length*Math.cos(angle));
    if(distance(u,next)<.08)u.path.shift();
    if(!u.path.length||travelled<.001)u.speed=0;
}
function service(s,u){
    const was=u.repairing;
    u.repairing=u.hp<u.maxHp&&s.tick-u.lastHit>HZ&&REPAIRS.some(zone=>distance(zone,u)<=zone.r);
    if(u.repairing){
        if(!was)emit(s,'repair',u);
        if(s.tick%3===0){
            u.hp=Math.min(u.maxHp,u.hp+3);
            if(u.hp===u.maxHp)emit(s,'restored',u);
        }
    }
}
function defend(s,u){
    const spec=UNITS[u.type],manual=u.id===s.controlled;
    u.cooldown=Math.max(0,u.cooldown-(s.supportLeft?2:1));
    const focus=s.enemies.find(e=>e.id===u.focus);
    if(manual)pilot(s,u,spec);
    else{
        if(s.sectors)navigate(s,u);
        else if(u.focus!==null){
            if(!focus)stop(u);
            else if(distance(u,focus)<35&&clearLine(u,focus))u.path=[];
            else if(!u.path.length||s.tick%18===0)u.path=route(u,focus,s.walls);
        }
        follow(s,u,spec);
    }
    service(s,u);

    let aim=manual?s.input.aim:null;
    const slewing=s.rules>=4&&aim!==null;
    if(slewing){
        const arc=driveSpec.playerTurret/HZ;
        aim=wrap(u.aim+clamp(wrap(aim-u.aim),-arc,arc));
    }
    const target=aimTarget(s,u,aim,manual,focus);
    u.aim=slewing?aim:target?direction(u,target):aim??u.heading;
    if(!u.cooldown&&(manual?s.input.fire:target))shoot(s,u,target,spec);
    if(manual&&u.recoilVel)applyRecoil(s,u);
}

// Also used by the driver's HUD so it can show where the virtual turret
// has actually turned, including while the camera is looking elsewhere.
export function aimTarget(s,u,aim,manual=true,focus=null){
    let target=null,best=Infinity;
    const range=manual?50:s.sectors?CREW_RANGE:38;
    for(const enemy of s.enemies){
        const d=distance(u,enemy);
        if(d>range||!clearLine(u,enemy,s.walls))continue;
        if(aim!==null&&Math.abs(wrap(direction(u,enemy)-aim))>Math.atan2(2.25,d)+.055)continue;
        if(enemy===focus){target=enemy;break;}
        if(!manual){
            const pending=s.inFlight.reduce((sum,shot)=>sum+(shot.target===enemy?shot.damage:0),0);
            if(enemy.hp<=pending)continue;
        }
        if(d<best){target=enemy;best=d;}
    }
    return target;
}

function contest(s,e){
    const spec=INVADERS[e.type];
    navigate(s,e);
    follow(s,e,spec);
    let target=null,nearest=44;
    for(const u of s.slots){
        if(!u.type)continue;
        const d=distance(u,e);
        if(d<nearest&&clearLine(e,u,s.walls)){target=u;nearest=d;}
    }
    e.cooldown=Math.max(0,e.cooldown-1);
    e.aim=target?direction(e,target):e.heading;
    if(target&&!e.cooldown)shoot(s,e,target,spec);
}

function advance(s,e){
    const spec=INVADERS[e.type],x=LANES[e.exit]+(e.file?2.35:-2.35);
    // A movable field prop can narrow an entry file. Clear it before the
    // column reaches its collision disc, even with no allied units nearby.
    const wall=s.walls.find(w=>w.id<0&&w.hp&&w.solid&&w.z>=e.z&&distance(w,e)<6)??s.walls[e.lane];
    let target=wall.hp&&e.z<wall.z&&distance(e,wall)<14?wall:null;
    let nearest=target?distance(e,target):18;
    for(const g of s.goals){
        if(g.status!=='active')continue;
        const d=distance(g,e);
        if(d<nearest&&clearLine(e,g)){target=g;nearest=d;}
    }
    for(const u of s.slots){
        if(!u.type)continue;
        const d=distance(u,e);
        if(d<nearest&&clearLine(e,u)){target=u;nearest=d;}
    }
    e.cooldown=Math.max(0,e.cooldown-1);
    if(target){
        e.aim=direction(e,target);
        if(!e.cooldown)shoot(s,e,target,spec);
    }else e.aim=e.heading;
    e.speed=0;
    if(target&&nearest<9)return;
    if(e.road){
        const {tx,tz}=e.road;
        const d=Math.hypot(tx-e.x,tz-e.z);
        if(d<1){
            if(!target)e.hp=0;
            return;
        }
        const stride=spec.speed/HZ;
        e.heading=direction(e,{x:tx,z:tz});
        e.speed=spec.speed;
        move(s,e,(tx-e.x)*stride/d,(tz-e.z)*stride/d);
        return;
    }
    if(!e.turned&&e.z>=-26.3){
        e.turned=true;
        e.turning=e.exit!==e.lane&&e.z< -25.6;
    }
    // Yield at a busy junction instead of waiting head-on in the same file.
    if(e.turning&&Math.abs(e.x-LANES[e.lane])<4.9&&
        s.enemies.some(other=>other!==e&&distance(e,other)<4.65)){
        e.turning=false;
    }
    const heading=e.turning?Math.sign(x-e.x)*Math.PI/2:Math.PI;
    e.heading=wrap(e.heading+clamp(wrap(heading-e.heading),-4/HZ,4/HZ));
    e.speed=spec.speed;
    const stride=spec.speed/HZ;
    if(e.turning){
        // Rejoin the middle of the crossing after sliding past another vehicle.
        const dz=clamp(-26-e.z,-stride,stride);
        move(s,e,Math.abs(dz)<stride?clamp(x-e.x,-stride,stride):0,dz);
        if(Math.abs(e.x-x)<.1)e.turning=false;
    }else move(s,e,clamp(LANES[e.lane]+(e.file?2.35:-2.35)-e.x,-stride*.5,stride*.5),stride);
    if(e.z>=36){
        e.hp=0;
        s.baseHp=Math.max(0,s.baseHp-spec.breach);
        emit(s,'breach',e);
    }
}

function missionClock(s){
    const spec=mission(s.stage);
    const next=spec.starts[s.wave];
    if(next!==undefined&&s.tick===(next-8)*HZ){
        s.wave++;
        s.points+=50;
        s.waveStart=next*HZ;
        s.spawned=0;
        emit(s,'wave',s.walls[1]);
    }
    advanceGoals(s,emit);
}

function spawnWave(s){
    const wave=WAVES[s.wave-1];
    const split=s.stage==='mill'||s.stage==='port'&&s.wave!==4;
    const finale=s.stage==='port'&&s.wave===WAVES.length;
    const delay=finale?DIFFICULTIES[s.difficulty].harborDelay:13;
    while(s.spawned<wave.length){
        const second=s.spawned>=wave.length/2;
        const gap=second&&split?delay:0;
        if(Math.round((wave[s.spawned].at+gap)*HZ)>s.tick-s.waveStart)break;
        spawn(s,wave[s.spawned]);
    }
}

export function step(s){
    if(s.phase!=='battle')return s;
    s.time=++s.tick/HZ;
    supportClock(s);
    if(!s.sectors){
        if(s.duration)missionClock(s);
        spawnWave(s);
    }
    s.inFlight=s.inFlight.filter(shot=>{
        if(shot.due>s.tick)return true;
        resolve(s,shot);
        return false;
    });
    s.enemies=s.enemies.filter(e=>e.hp);
    if(s.sectors)mobilisation(s,spawn,ally,emit);
    for(const u of s.slots)if(u.type)defend(s,u);
    if(s.sectors){
        for(const e of s.enemies)contest(s,e);
        scoreConquest(s,emit);
        return s;
    }
    for(const e of s.enemies)advance(s,e);
    s.enemies=s.enemies.filter(e=>e.hp);
    if(s.duration)finishMission(s);
    else if(!s.baseHp)s.phase='lost';
    else if(s.spawned===WAVES[s.wave-1].length&&!s.enemies.length&&!s.inFlight.length){
        if(!s.clearTick)s.clearTick=s.tick+HZ;
        if(s.tick>=s.clearTick){
            if(s.wave===WAVES.length)s.phase='won';
            else{
                s.wave++;s.points+=50;
                s.waveStart=s.tick+8*HZ;
                s.spawned=0;s.clearTick=0;
                emit(s,'wave',s.walls[1]);
            }
        }
    }
    return s;
}
export function replay(log,tick,stage='classic',rules=RULES,difficulty=DEFAULT_DIFFICULTY,afterStep){
    // Version 2 predates difficulty selection and always used the original values.
    if(![2,3,4,RULES].includes(rules)||stage==='conquest'&&rules<5)throw new RangeError('Unsupported Shanghai replay version');
    if(!Number.isSafeInteger(tick)||tick<0)throw new RangeError('Invalid Shanghai replay tick');
    const s=createGame(stage,rules===2?'original':difficulty);
    s.rules=rules;
    let next=0;
    while(true){
        while(next<log.length&&log[next].tick===s.tick)order(s,log[next++]);
        if(s.tick>=tick||s.phase!=='battle')return s;
        step(s);
        afterStep?.(s);
    }
}
