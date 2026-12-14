import vehicles from './orchard-vehicles.json' with {type:'json'};
import {updateTankMotion,syncTankRig} from './orchard-rig.mjs';
import {HZ} from './shanghai-sim.mjs';

const dt=1/(2*HZ);
const pavement=()=>0;
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));

// The models point along +X. Shanghai faces north at zero; keep turns
// continuous across north so the inside and outside treads never jump.
function pose(u,record){
    const raw=(u.heading??-u.yaw)-Math.PI/2;
    const angle=record?record.angle+wrap(raw-record.angle):raw;
    return {
        id:u.id,x:u.x,z:u.z,hp:u.hp??1,angle,pitch:0,travel:u.travel??0,
        gun:u.aim==null?angle+.34:u.aim-Math.PI/2,
        speed:u.speed??0,turnSpeed:u.turnSpeed??0,fired:record?.fired??-10
    };
}

// Integrate the Orchard springs once per simulation substep, including
// skipped frames on a replay seek. A live battle and its replay have separate
// event arrays; interpolated draw poses retain the original array.
export function rideFrames(){
    const histories=new WeakMap();
    function advance(state){
        let history=histories.get(state.events);
        if(!history){
            history={slots:[],cursor:0,tick:-1};
            histories.set(state.events,history);
        }
        if(history.tick===state.tick)return;
        history.tick=state.tick;
        for(const u of state.slots){
            let rec=history.slots[u.id];
            if(!u.type){history.slots[u.id]=null;continue;}
            if(rec?.source!==u){
                const startAngle=u.startHeading-Math.PI/2;
                rec=history.slots[u.id]={source:u,angle:startAngle,startAngle,
                    spec:vehicles[u.type],antenna:{rotation:{}},fired:-10};
                updateTankMotion(rec,{...pose(u,rec),speed:0,turnSpeed:0},dt,state.time-2*dt,pavement,false);
            }
            for(let i=history.cursor;i<state.events.length;i++){
                const event=state.events[i];
                if(event.id===u.id&&event.kind==='shot')rec.fired=event.time;
            }
            const v=pose(u,rec);
            rec.angle=v.angle;
            const mid={...v,speed:(rec.susp.prevSpeed+v.speed)*.5};
            updateTankMotion(rec,mid,dt,state.time-dt,pavement,true);
            updateTankMotion(rec,v,dt,state.time,pavement,true);
        }
        history.cursor=state.events.length;
    }
    function sample(state,u){
        const rec=histories.get(state.events)?.slots[u.id];
        const current=rec?.source.type===u.type&&rec.source.hp>0?rec:null;
        const v=pose(u,current);
        if(!current){
            const last=state.events.findLast(e=>e.id===u.id&&(e.kind==='shot'||e.kind==='deploy'));
            if(last?.kind==='shot'&&last.type===u.type)v.fired=last.time;
        }
        return {v,startAngle:current?.startAngle??v.angle,susp:current?.susp};
    }
    function draw(rig,state,u,time,scale){
        const {v,startAngle,susp}=sample(state,u);
        rig.group.rotation.y=-v.angle;
        rig.startAngle=startAngle;
        Object.assign(rig.susp,susp??rig.rest);
        for(const wheel of rig.wheels)wheel.position.y=wheel.userData.baseY;
        syncTankRig(rig,v,dt,time,pavement,false,scale);
    }
    return {advance,sample,draw};
}
