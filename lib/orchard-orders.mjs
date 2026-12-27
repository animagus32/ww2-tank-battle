// Orders belong to individual hulls, so changing driver or restoring a match keeps the platoon intact.
import {findRoute} from './orchard-path.mjs';
import {boardOf} from './orchard-maps.mjs';

const travels=kind=>kind==='move'||kind==='advance'||kind==='reverse';

export function takeControl(s,id,keepOrder=false){
    const index=s.allies.findIndex(v=>v.id===id && v.hp>0);
    if(id!==s.player.id && index<0)return false;
    if(index>=0){
        const old=s.player,next=s.allies[index];
        old.player=false;next.player=true;
        if(old.hp<=0){
            for(const pending of s.respawns)if(pending.player)pending.player=false;
            s.playerRespawnAt=0;
        }
        s.allies[index]=old;s.player=next;
    }
    delete s.player.quick;
    if(keepOrder)return true;
    delete s.player.order;
    delete s.player.ai;
    s.player.route=[];s.player.nextRoute=0;s.player.backUpUntil=0;
    return true;
}

// Preview and simulation use the same line, with the drag pointing out of its front.
// Keep the lateral order of the hulls so they don't cross each other on approach.
export function formationSlots(units,{x,z,facing,append}){
    const from=v=>{
        const last=append&&(v.order?.queue?.at(-1)??v.order);
        return Number.isFinite(last?.x)?last:v;
    };
    const heading=Number.isFinite(facing)?facing:Math.atan2(
        units.reduce((sum,v)=>sum+z-from(v).z,0),units.reduce((sum,v)=>sum+x-from(v).x,0));
    const dx=-Math.sin(heading),dz=Math.cos(heading);
    const side=v=>from(v).x*dx+from(v).z*dz;
    return [...units].sort((a,b)=>side(a)-side(b)||a.id-b.id).map((unit,i)=>{
        const offset=(i-(units.length-1)/2)*7.5;
        return {unit,x:x+dx*offset,z:z+dz*offset};
    });
}

function startOrder(s,v,order,berths=[]){
    delete v.ai;
    delete v.quick;
    v.route=[];v.targetId=null;v.nextRoute=0;v.backUpUntil=0;v.blockedFor=0;
    v.order=order;
    if(order.kind==='hold'||order.kind==='attack')return;
    // Route each leg only when it starts. Wrecks and passable streets can change in the meantime.
    v.route=findRoute(s,v,order,p=>berths.every(b=>Math.hypot(b.x-p.x,b.z-p.z)>5.8));
    const end=v.route.at(-1)??v;
    order.x=end.x;order.z=end.z;
    berths.push({x:end.x,z:end.z});
    if(!v.route.length)order.kind='hold';
    else {v.targetId='order';v.nextRoute=s.time+3;}
}

export function applyOrder(s,{ids,kind,x,z,targetId,facing,append}){
    const units=[s.player,...s.allies].filter(v=>v.hp>0&&ids.includes(v.id)).sort((a,b)=>a.id-b.id);
    const move=travels(kind);
    if(kind==='attack'){
        const target=s.enemies.find(t=>t.id===targetId&&t.hp>0&&!t.captured&&(!s.recon?.enabled||t.spotted));
        if(!target)return;
        x=target.x;z=target.z;
    }else if(move){
        if(!Number.isFinite(x)||!Number.isFinite(z)||!boardOf(s).inField(x,z))return;
    }else if(kind!=='hold')return;
    const slots=move&&(Number.isFinite(facing)||append)
        ?formationSlots(units,{x,z,facing,append}):units.map(unit=>({unit,x,z}));
    const berths=[];
    for(const {unit,x,z} of slots){
        const order=kind==='hold'?{kind}:{kind,x,z};
        if(kind==='attack')order.targetId=targetId;
        if(move&&Number.isFinite(facing))order.facing=facing;
        if(append&&kind!=='hold'&&unit.order&&(unit.order.kind!=='hold'||unit.order.queue?.length)){
            (unit.order.queue??=[]).push(order);
        }else startOrder(s,unit,order,berths);
    }
}

function finishOrder(s,v){
    const {queue,facing}=v.order;
    if(queue?.length&&Number.isFinite(facing)&&v.order.kind!=='hold'){
        v.order={kind:'hold',facing,queue,arrived:s.time};
        v.route=[];v.backUpUntil=0;
    }else if(queue?.length){
        const next=queue.shift();
        if(queue.length)next.queue=queue;
        // Members finish a leg on different ticks. Reserve the berths already
        // claimed by crews ahead of us, including slots displaced by cover.
        const reserved=[s.player,...s.allies].filter(u=>u!==v&&u.hp>0&&travels(u.order?.kind)).map(u=>u.order);
        startOrder(s,v,next,reserved);
    }else{
        v.order=Number.isFinite(facing)?{kind:'hold',facing}:{kind:'hold'};
        v.route=[];v.backUpUntil=0;
    }
    return null;
}

export function orderDestination(s,v,seenTarget,seen){
    const order=v.order;
    if(order.kind==='hold'){
        // A blocked pivot against a wreck must not stall subsequent orders forever.
        if(!order.queue?.length||(s.time-order.arrived<4&&Math.cos(order.facing-v.angle)<.999))return null;
        return finishOrder(s,v);
    }
    if(order.kind==='advance'&&seen)return null;
    if(order.kind==='attack'){
        const target=s.enemies.find(t=>t.id===order.targetId&&t.hp>0&&!t.captured);
        if(!target)return finishOrder(s,v);
        if(!s.recon?.enabled || target.spotted){order.x=target.x;order.z=target.z;}
        if(seenTarget)return null;
    }
    if(Math.hypot(v.x-order.x,v.z-order.z)<1.4){
        if(order.kind!=='attack'||order.queue?.length)return finishOrder(s,v);
        return null;
    }
    return {id:'order',x:order.x,z:order.z};
}
