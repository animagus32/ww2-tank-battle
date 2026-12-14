// Orders belong to individual hulls, so changing driver or restoring a match keeps the platoon intact.
import {findRoute} from './orchard-path.mjs';
import {boardOf} from './orchard-maps.mjs';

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

export function applyOrder(s,{ids,kind,x,z,targetId}){
    const units=[s.player,...s.allies].filter(v=>v.hp>0&&ids.includes(v.id)).sort((a,b)=>a.id-b.id);
    const target=s.enemies.find(t=>t.id===targetId&&t.hp>0&&(!s.recon?.enabled||t.spotted));
    if(kind==='attack'&&!target)return;
    if(kind==='move'&&(!Number.isFinite(x)||!Number.isFinite(z)||!boardOf(s).inField(x,z)))return;
    if(!['move','attack','hold'].includes(kind))return;
    const berths=[];
    for(const unit of units){
        // The order replaces the autonomous role and releases its reserved position.
        delete unit.ai;
        delete unit.quick;
        unit.route=[];unit.targetId=null;unit.nextRoute=0;unit.backUpUntil=0;unit.blockedFor=0;
        if(kind==='attack'){
            unit.order={kind,targetId,x:target.x,z:target.z};
        }else if(kind==='hold'){
            unit.order={kind};
        }else{
            const route=findRoute(s,unit,{x,z},p=>berths.every(b=>Math.hypot(b.x-p.x,b.z-p.z)>5.8));
            const end=route.at(-1)??unit;
            berths.push({x:end.x,z:end.z});
            unit.order={kind:route.length?'move':'hold',x:end.x,z:end.z};
            unit.route=route;unit.targetId='order';unit.nextRoute=s.time+3;
        }
    }
}

export function orderDestination(s,v,seenTarget){
    const order=v.order;
    if(order.kind==='hold')return null;
    if(order.kind==='attack'){
        const target=s.enemies.find(t=>t.id===order.targetId&&t.hp>0);
        if(!target){v.order={kind:'hold'};return null;}
        if(!s.recon?.enabled || target.spotted){order.x=target.x;order.z=target.z;}
        if(seenTarget)return null;
    }
    if(Math.hypot(v.x-order.x,v.z-order.z)<1.4){
        if(order.kind==='move')v.order={kind:'hold'};
        return null;
    }
    return {id:'order',x:order.x,z:order.z};
}
