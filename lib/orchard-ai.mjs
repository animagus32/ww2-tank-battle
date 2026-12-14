import {State,StateMachine} from '../runtime/vendor/yuka-0.7.8.mjs';
import {boardOf} from './orchard-maps.mjs';
import {findRoute} from './orchard-path.mjs';
import {specOf} from './orchard-difficulty.mjs';
import {insideCaptureZone} from './orchard-objective.mjs';
import {considerNewBerth,objectiveBerth,reserveBerth} from './orchard-position.mjs';
import vehicles from './orchard-vehicles.json' with {type:'json'};

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const memorySeconds=18;
// A wounded vehicle only breaks contact for a while, then tries again.
export const fallbackSeconds=20;
const sideRearLow=1.05,sideRearHigh=Math.PI;

/** True when a spot sits off the flank or behind the target rather than in front of it. */
export function isSideRear(target,point){
    const bearing=Math.atan2(point.z-target.z,point.x-target.x);
    const diff=Math.abs(Math.atan2(Math.sin(bearing-target.angle),Math.cos(bearing-target.angle)));
    return diff>sideRearLow&&diff<=sideRearHigh;
}
/** Length of a planned route, used to reject a berth that is a long march away. */
function routeLength(route){
    let total=0;
    for(let i=1;i<route.length;i++)total+=Math.hypot(route[i].x-route[i-1].x,route[i].z-route[i-1].z);
    return total;
}

/**
 * Pick the target an enemy tank should shoot at.
 * A plain tier takes the nearest visible hull, a focused tier prefers a damaged target, avoids
 * piling onto the same hull as its mates and gives the player extra weight.
 */
export function chooseTarget(game,unit,candidates,spec){
    if(!candidates.length)return null;
    const focus=spec?.focus??0;
    if(focus<=0){
        let best=null,bestDistance=Infinity;
        for(const candidate of candidates){
            const d=distance(unit,candidate);
            if(d<bestDistance){bestDistance=d;best=candidate;}
        }
        return best;
    }
    const locks=new Map();
    for(const mate of game.enemies??[]){
        if(mate===unit||mate.hp<=0)continue;
        const lock=mate.ai?.lockId;
        if(lock===undefined||lock===null)continue;
        locks.set(lock,(locks.get(lock)??0)+1);
    }
    let best=null,bestScore=-Infinity;
    for(const candidate of candidates){
        const d=distance(unit,candidate);
        const hurt=1-candidate.hp/Math.max(1,candidate.maxHp);
        const score=-d*(1-.35*focus)+hurt*30*focus-22*(locks.get(candidate.id)??0)*focus+(candidate.player?18*focus:0);
        if(score>bestScore){bestScore=score;best=candidate;}
    }
    return best;
}

/**
 * Aim point in front of a moving target.
 * The offset follows the target velocity over the shell flight time and is capped, so a hard
 * turn cannot pull the shot into empty ground.
 */
export function leadPoint(unit,target,spec,shellSpeed,dt=1/60){
    const lead=spec?.lead??0;
    if(!lead||target.px===undefined)return {x:target.x,z:target.z};
    const flight=distance(unit,target)/Math.max(1,shellSpeed);
    const vx=(target.x-target.px)/dt,vz=(target.z-target.pz)/dt;
    let ox=vx*flight*lead,oz=vz*flight*lead;
    const magnitude=Math.hypot(ox,oz);
    if(magnitude>6){ox*=6/magnitude;oz*=6/magnitude;}
    return {x:target.x+ox,z:target.z+oz};
}

class Patrol extends State {
    execute(frame){
        const {unit}=frame,ai=unit.ai;
        const townPatrol=boardOf(frame.game).patrol;
        if(!townPatrol.length)return;
        let goal=townPatrol[ai.leg%townPatrol.length];
        if(distance(unit,goal)<4){
            ai.leg=(ai.leg+ai.dir+townPatrol.length)%townPatrol.length;
            goal=townPatrol[ai.leg];
        }
        frame.destination=goal;
    }
}

class Search extends State {
    execute(frame){
        frame.destination=frame.unit.ai.lastSeen;
    }
}

function needsFallback(game,unit,spec){
    return spec.retreat>0&&unit.hp<=unit.maxHp*spec.retreat&&game.time-(unit.hit??-10)<8;
}

// Prefer a crew already inside the zone, then keep the current runner or pick the nearest.
export function chooseObjectiveRunner(game,team=game.enemies){
    const zone=game.objective?.zone,spec=specOf(game.difficulty);
    if(!game.rules?.objective||!zone)return null;
    const cx=(zone[0]+zone[2])/2,cz=(zone[1]+zone[3])/2;
    let best=null,incumbent=null,nearest=Infinity;
    for(const unit of team){
        if(unit.order||unit.hp<=0||needsFallback(game,unit,spec))continue;
        if(!unit.friendly&&!spec.contestObjective)continue;
        if(insideCaptureZone(unit,zone))return unit;
        if(unit.trackTimer>0)continue;
        if(unit.ai?.mode==='capture')incumbent=unit;
        const d=(unit.x-cx)**2+(unit.z-cz)**2;
        if(d<nearest){nearest=d;best=unit;}
    }
    return incumbent??best;
}

export function chooseObjectiveSupport(game,runner,team=game.enemies){
    if(!runner)return null;
    const spec=specOf(game.difficulty);
    const [x0,z0,x1,z1]=game.objective.zone;
    const center={x:(x0+x1)/2,z:(z0+z1)/2};
    let nearest=null;
    for(const unit of team){
        if(unit===runner||unit.order||unit.hp<=0||unit.trackTimer>0||needsFallback(game,unit,spec))continue;
        if(unit.ai?.mode==='support')return unit;
        if(!nearest||distance(unit,center)<distance(nearest,center))nearest=unit;
    }
    return nearest;
}

class Capture extends State {
    execute(frame){
        const zone=frame.game.objective.zone;
        if(frame.game.rules.defend&&specOf(frame.game.difficulty).contestObjective){
            moveToObjectiveBerth(frame,false);
            return;
        }
        if(!insideCaptureZone(frame.unit,zone)){
            frame.destination={id:'capture',x:(zone[0]+zone[2])/2,z:(zone[1]+zone[3])/2};
        }
    }
}

function moveToObjectiveBerth(frame,support){
    const {game,unit}=frame,ai=unit.ai;
    if(game.time>=ai.nextParking){
        // Retry an obstructed approach, but keep a reached berth until the role ends.
        const remaining=ai.parking?distance(unit,ai.parking):Infinity;
        if(!ai.parking||(remaining>1.25&&Math.abs(unit.travel-(ai.berthTravel??unit.travel))<1)){
            const choice=objectiveBerth(frame,support);
            if(choice)reserveBerth(game,unit,support?'support':'capture-slot',choice);
            else ai.parking=null;
        }
        ai.berthTravel=unit.travel;
        ai.nextParking=game.time+3;
    }
    if(ai.parking&&distance(unit,ai.parking)>1.25)frame.destination=ai.parking;
}

class Support extends State {
    execute(frame){moveToObjectiveBerth(frame,true);}
}

class Engage extends State {
    execute(frame){
        const {game,unit,seen,mates,visible}=frame,ai=unit.ai;
        if(distance(unit,seen)>(ai.parking?42:38)){
            ai.parking=null;
            frame.destination=seen;
            return;
        }
        const claimed=mates.map(m=>m.player?(m.speed===0?m:null):m.ai?.parking).filter(Boolean);
        const parking=ai.parking||unit;
        if(claimed.every(c=>distance(c,parking)>=9.5)){
            ai.parking??={id:'parking',x:unit.x,z:unit.z};
            if(!unit.friendly&&specOf(game.difficulty).flank>0&&game.time>=(ai.nextPositionReview??0)&&distance(unit,ai.parking)<=1.25){
                ai.nextPositionReview=game.time+3;
                considerNewBerth(frame);
            }
        }else{
            // Reserve a reachable street/plaza node clear of all teammates' berths.
            ai.parking=null;
            if(game.time<ai.nextParking)return;
            ai.nextParking=game.time+1.7;
            const spec=specOf(game.difficulty);
            const base=p=>distance(unit,p)<=20 &&
                claimed.every(c=>distance(c,p)>=10) &&
                distance(seen,p)<=52 && visible(game,{...unit,x:p.x,z:p.z},seen);
            // A flanking tier prefers a berth off the side or behind the target.
            const accept=spec.flank>0?(p=>base(p)&&isSideRear(seen,p)):base;
            let route=findRoute(game,unit,unit,accept);
            // A berth that needs a long march around the block is not worth the detour.
            if(route.length&&routeLength(route)>28)route=[];
            if(!route.length&&spec.flank>0)route=findRoute(game,unit,unit,base);
            const end=route.at(-1);
            if(end){
                ai.parking={id:'parking',x:end.x,z:end.z};
                unit.route=route;unit.targetId='parking';unit.nextRoute=ai.nextParking;
                if(!unit.friendly&&spec.flank>0)ai.nextPositionReview=game.time+8;
            }
        }
        if(ai.parking && distance(unit,ai.parking)>1.25)frame.destination=ai.parking;
    }
}

/** A damaged tank breaks contact and keeps its gun on the threat while it withdraws. */
class Fallback extends State {
    execute(frame){
        const {game,unit,seen,visible}=frame,ai=unit.ai;
        const threat=seen??ai.lastSeen;
        if(!threat){frame.destination=null;return;}
        const away=distance(unit,threat);
        const accept=p=>distance(p,threat)>=away+12 &&
            !visible(game,{...unit,x:p.x,z:p.z},threat);
        const route=findRoute(game,unit,unit,accept);
        const end=route.at(-1);
        if(end)frame.destination={id:'fallback',x:end.x,z:end.z};
        else frame.destination={id:'fallback',x:unit.x+(unit.x-threat.x),z:unit.z+(unit.z-threat.z)};
    }
}

const states={patrol:new Patrol(),search:new Search(),engage:new Engage(),fallback:new Fallback(),capture:new Capture(),support:new Support()};
// Store only plain decision data in a match snapshot so Yuka machines rebuild after restore.
const machines=new WeakMap();
export function decideMovement(game,unit,seen,mates,visible,objectiveMode=null){
    const mateList=(Array.isArray(mates)?mates:(mates?[mates]:[])).filter(m=>m&&m.hp>0&&m!==unit);
    const count=Math.max(1,boardOf(game).patrol.length);
    const ai=unit.ai??={
        mode:'patrol',
        leg:((vehicles[unit.type].faction!=='de'?0:Math.floor(count/2))+unit.id*3)%count,
        dir:unit.id%2?1:-1,
        lastSeen:null,
        parking:null,
        nextParking:0,
        fallbackUntil:null
    };
    if(seen){
        ai.lastSeen={id:seen.id,x:seen.x,z:seen.z,time:game.time};
    }else if(ai.lastSeen && (game.time-ai.lastSeen.time>=memorySeconds || distance(unit,ai.lastSeen)<2.2)){
        ai.lastSeen=null;
    }
    const spec=specOf(game.difficulty);
    // A tank that has just been hit and is running on its last armour breaks contact.
    const wounded=needsFallback(game,unit,spec);
    const resting=ai.fallbackUntil!==null&&game.time>=ai.fallbackUntil;
    const objective=objectiveMode===true?'capture':objectiveMode;
    const mode=wounded&&!resting&&(seen||ai.lastSeen)?'fallback':
        objective||(seen?'engage':ai.lastSeen?'search':'patrol');
    if(mode!==ai.mode){
        ai.mode=mode;ai.parking=null;ai.nextParking=0;
        delete ai.nextPositionReview;
        delete ai.berthTravel;
        delete ai.lane;
        delete ai.yieldSince;
        unit.nextRoute=0;unit.route=[];unit.blockedFor=0;
        ai.fallbackUntil=mode==='fallback'?game.time+fallbackSeconds:null;
    }
    let machine=machines.get(unit);
    if(!machine){
        machine=new StateMachine();
        for(const [name,state] of Object.entries(states))machine.add(name,state);
        machines.set(unit,machine);
    }
    const frame={game,unit,seen,mates:mateList,visible,destination:null};
    machine.owner=frame;
    if(machine.currentState!==states[mode])machine.changeTo(mode);
    machine.update();
    return frame.destination;
}
