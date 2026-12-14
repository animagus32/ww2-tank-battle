// Team orders are simulation state. The player's manual seat, the squad
// leader and each vehicle's current assignment are deliberately separate.
import {REPAIRS,route,canDrive,clearLine} from './shanghai-field.mjs';
import {HZ} from './shanghai-missions.mjs';

export const CREW_RANGE=28;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const sectorOf=(s,id)=>s.sectors.find(p=>p.id===id);
const offsets=[[0,0],[-5.6,0],[5.6,0],[0,5.6],[0,-5.6],[-4,4],[4,-4],[4,4],[-4,-4]];

export function assign(u,role,command=null){
    u.role=role;
    u.command=command;
    u.task=command?.kind??role;
    u.sector=command?.sector??null;
    u.focus=command?.target??null;
    u.path=[];
    u.nextPlan=0;
    u.detourAt=0;
    u.recovering=false;
    u.bay=null;
}

export function spread(s){
    let follow=true;
    for(const u of s.slots){
        if(u.id===s.leader)assign(u,'lead');
        else{
            assign(u,follow?'follow':'capture');
            follow=false;
        }
    }
}

export function lead(s,id){
    const previous=s.slots[s.leader],next=s.slots[id];
    if(id!==s.leader){
        assign(previous,next.role,next.command);
        previous.sector=next.sector;
        s.leader=id;
    }
    assign(next,'lead');
}

function freeSpot(s,goal,reserved){
    for(const [dx,dz] of offsets){
        const p={x:goal.x+dx,z:goal.z+dz};
        if(reserved.every(pos=>distance(p,pos)>4.7)&&canDrive(p.x,p.z,s.walls))return p;
    }
    return null;
}

// One click is one replay entry. Resolve an entire group before committing
// it, so a bad destination cannot leave half of the group on a new order.
export function squadOrder(s,cmd,emit){
    const {action,kind,x,z,target,sector}=cmd;
    if(action==='spread'||action==='regroup'){
        if(action==='spread')spread(s);
        else for(const u of s.slots)assign(u,u.id===s.leader?'lead':'follow');
        emit(s,'orders',s.slots[s.leader],{action,order:action,ids:s.slots.map(u=>u.id)});
        return {action};
    }
    if(action!=='squad'||!Array.isArray(cmd.ids)||!cmd.ids.length)return null;
    const ids=[...new Set(cmd.ids)];
    if(ids.some(id=>!Number.isInteger(id)||!s.slots[id]?.type||id===s.controlled))return null;
    ids.sort((a,b)=>a-b);
    const entry={action,kind,ids};
    const reserved=[],plans=[];
    if(kind==='capture'){
        if(!sectorOf(s,sector))return null;
        entry.sector=sector;
    }else if(kind==='focus'){
        if(!s.enemies.some(e=>e.id===target&&e.hp>0))return null;
        entry.target=target;
    }else if(kind==='move'){
        if(!canDrive(x,z,s.walls))return null;
        entry.x=x;entry.z=z;
    }else if(kind==='follow'){
        if(ids.includes(s.leader))return null;
    }else if(kind!=='hold'&&kind!=='repair')return null;

    for(const id of ids){
        const u=s.slots[id];
        const command={kind};
        let path;
        if(kind==='move'||kind==='capture'){
            const goal=kind==='capture'?sectorOf(s,sector):entry;
            const point=freeSpot(s,goal,reserved);
            if(!point)return null;
            path=route(u,point,s.walls);
            if(!path.length)return null;
            reserved.push(point);
            command.point=point;
            if(kind==='capture')command.sector=sector;
        }
        if(kind==='focus')command.target=target;
        plans.push({u,command,path});
    }
    for(const {u,command,path} of plans){
        assign(u,u.role,command);
        if(path)u.path=path;
    }
    emit(s,'orders',plans[0].u,{action,order:kind,ids});
    return entry;
}

function repairBay(s,u){
    let best=Infinity,bay=null;
    for(const point of REPAIRS){
        if(distance(u,point)>=best)continue;
        const path=route(u,point,s.walls);
        if(!path.length)continue;
        let last=u,length=0;
        for(const p of path){length+=distance(last,p);last=p;}
        if(length<best){best=length;bay=point;}
    }
    return bay;
}

function escort(s,u){
    const leader=s.slots[s.leader];
    const second=s.slots.some(v=>v.type&&v.id<u.id&&v.task==='follow');
    const sin=Math.sin(leader.heading),cos=Math.cos(leader.heading);
    // Stagger beside the lead vehicle on an open road. Fall back to one file
    // where the wings meet a wall, leaving two distinct places in the queue.
    for(const [back,side] of [[7,second?5:-5],[second?13:7,0]]){
        const p={x:leader.x-back*sin+side*cos,z:leader.z+back*cos+side*sin};
        if(canDrive(p.x,p.z,s.walls)&&clearLine(leader,p,s.walls))return p;
    }
    return distance(u,leader)>9?leader:null;
}

function chooseZone(s,u){
    const team=u.side==='ally'?s.slots:s.enemies;
    const current=sectorOf(s,u.sector);
    // Finish a capture once inside. Other vehicles prefer unassigned sectors
    // and respond to a disputed flag before crossing the entire city.
    if(current&&distance(u,current)<current.r&&(current.owner!==u.side||current.contested))return current;
    let chosen,best=Infinity;
    for(const p of s.sectors){
        let cost=distance(u,p);
        if(p.owner===u.side&&!p.contested)cost+=270;
        if(current===p)cost-=38;
        if(p.contested)cost-=26;
        for(const other of team)if(other!==u&&other.hp&&other.sector===p.id)cost+=108;
        if(cost<best){best=cost;chosen=p;}
    }
    return chosen;
}

function destination(s,u){
    const explicit=u.command;
    if(!explicit&&u.side==='ally'){
        if(u.hp<=u.maxHp*.30)u.recovering=true;
        if(u.hp>=u.maxHp*.85)u.recovering=false;
    }
    u.task=explicit?.kind??(u.recovering?'repair':u.role);
    if(u.task==='hold')return null;
    if(u.task==='move'){
        if(distance(u,explicit.point)<.35){assign(u,u.role,{kind:'hold'});return null;}
        return explicit.point;
    }
    if(u.task==='focus'){
        const target=s.enemies.find(e=>e.id===u.focus);
        if(!target){assign(u,u.role,{kind:'hold'});return null;}
        if(distance(u,target)<=CREW_RANGE&&clearLine(u,target,s.walls))return null;
        return target;
    }
    if(u.task==='repair'){
        u.sector=null;
        const bay=u.bay??=repairBay(s,u);
        if(!bay||distance(u,bay)<=bay.r-.5){
            if(explicit&&u.hp===u.maxHp)assign(u,u.role,{kind:'hold'});
            return null;
        }
        return bay;
    }
    u.bay=null;
    if(u.task==='follow')return escort(s,u);
    if(explicit)return explicit.point;
    const zone=chooseZone(s,u);
    u.sector=zone.id;
    if(distance(u,zone)<zone.r-1)return null;
    const mates=u.side==='ally'?s.slots:s.enemies;
    const reserved=mates.filter(v=>v!==u&&v.hp&&distance(v,zone)<zone.r);
    return freeSpot(s,zone,reserved)??zone;
}

function detour(s,u,point){
    const leg=u.path[0],length=leg&&distance(u,leg);
    if(!length)return false;
    const dx=(leg.x-u.x)/length,dz=(leg.z-u.z)/length;
    const side=u.id%2?1:-1;
    for(const sign of [side,-side]){
        const candidate={x:u.x+sign*dz*5.3,z:u.z-sign*dx*5.3};
        if(!canDrive(candidate.x,candidate.z,s.walls))continue;
        if([s.slots,s.enemies].some(list=>list.some(v=>v!==u&&v.hp&&distance(v,candidate)<4.6)))continue;
        const path=route(u,candidate,s.walls);
        if(path.length!==1)continue;
        const tail=route(candidate,point,s.walls);
        if(!tail.length)continue;
        u.path=[candidate,...tail];
        return true;
    }
    return false;
}

export function navigate(s,u){
    if(s.tick<u.nextPlan)return;
    const goal=destination(s,u);
    u.nextPlan=s.tick+(u.task==='follow'?6:15);
    if(!goal||distance(u,goal)<(u.task==='follow'?1.6:.2)){
        u.path=[];
        u.detourAt=0;
        return;
    }
    if(u.detourAt&&s.tick>=u.detourAt){
        const blocked=distance(u,u.sample)<1;
        u.detourAt=0;
        if(blocked&&detour(s,u,goal)){
            u.nextPlan=s.tick+HZ;
            return;
        }
    }
    if(!u.detourAt){
        u.detourAt=s.tick+HZ;
        u.sample={x:u.x,z:u.z};
    }
    const end=u.path.at(-1);
    if(!end||distance(goal,end)>1.6)u.path=route(u,goal,s.walls);
}
