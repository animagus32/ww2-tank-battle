import vehicles from './orchard-vehicles.json' with {type:'json'};

// Reserve only the next few metres of the navigation lattice. A stopped or
// destroyed vehicle cannot keep renewing a claim from an abandoned route.
export function yieldOnRoute(game,unit,mates){
    const ai=unit.ai,now=game.time;
    if(ai.lane?.until>now)return false;
    const hull=vehicles[unit.type];
    const width=hull.halfWidth;
    const lookAhead=hull.halfLength+3+Math.abs(unit.speed)*.55;
    const points=[];
    let length=0,previous=unit;
    for(const p of unit.route){
        length+=Math.hypot(p.x-previous.x,p.z-previous.z);
        points.push(p);
        if(length>=lookAhead)break;
        previous=p;
    }
    if(!points.length)return false;
    const end=points.at(-1);
    for(const mate of mates){
        const lane=mate.ai?.lane;
        if(!lane||lane.until<=now||mate.hp<=0)continue;
        const clearance=width+vehicles[mate.type].halfWidth+.6;
        if(Math.hypot(unit.x-mate.x,unit.z-mate.z)>lookAhead+lane.length+clearance)continue;
        // On a shared straight road a following tank must not stop the leader.
        const dx=end.x-unit.x,dz=end.z-unit.z;
        if(dx*lane.dx+dz*lane.dz>0 && dx*(unit.x-mate.x)+dz*(unit.z-mate.z)>0)continue;
        if(!points.some(p=>lane.points.some(q=>Math.hypot(p.x-q.x,p.z-q.z)<clearance)))continue;
        ai.lane=null;
        ai.yieldSince??=now;
        if(now-ai.yieldSince>=1.5){
            unit.nextRoute=0;
            ai.yieldSince=now;
        }
        return true;
    }
    delete ai.yieldSince;
    ai.lane={points,dx:end.x-unit.x,dz:end.z-unit.z,length,until:now+.35};
    return false;
}
