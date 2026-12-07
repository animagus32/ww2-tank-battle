import {State,StateMachine} from '../runtime/vendor/yuka-0.7.8.mjs';
import {boardOf} from './orchard-maps.mjs';
import {findRoute} from './orchard-path.mjs';
import vehicles from './orchard-vehicles.json' with {type:'json'};

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const memorySeconds=18;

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
        }else{
            // Reserve a reachable street/plaza node clear of all teammates' berths.
            ai.parking=null;
            if(game.time<ai.nextParking)return;
            ai.nextParking=game.time+1.7;
            const route=findRoute(game,unit,unit,p=>distance(unit,p)<=20 &&
                claimed.every(c=>distance(c,p)>=10) &&
                distance(seen,p)<=52 && visible(game,{...unit,x:p.x,z:p.z},seen));
            const end=route.at(-1);
            if(end){
                ai.parking={id:'parking',x:end.x,z:end.z};
                unit.route=route;unit.targetId='parking';unit.nextRoute=ai.nextParking;
            }
        }
        if(ai.parking && distance(unit,ai.parking)>1.25)frame.destination=ai.parking;
    }
}

const states={patrol:new Patrol(),search:new Search(),engage:new Engage()};
// Store only plain decision data in a match snapshot so Yuka machines rebuild after restore.
const machines=new WeakMap();
export function decideMovement(game,unit,seen,mates,visible){
    const mateList=(Array.isArray(mates)?mates:(mates?[mates]:[])).filter(m=>m&&m.hp>0&&m!==unit);
    const count=Math.max(1,boardOf(game).patrol.length);
    const ai=unit.ai??={
        mode:'patrol',
        leg:((vehicles[unit.type].faction!=='de'?0:Math.floor(count/2))+unit.id*3)%count,
        dir:unit.id%2?1:-1,
        lastSeen:null,
        parking:null,
        nextParking:0
    };
    if(seen){
        ai.lastSeen={id:seen.id,x:seen.x,z:seen.z,time:game.time};
    }else if(ai.lastSeen && (game.time-ai.lastSeen.time>=memorySeconds || distance(unit,ai.lastSeen)<2.2)){
        ai.lastSeen=null;
    }
    const mode=seen?'engage':ai.lastSeen?'search':'patrol';
    if(mode!==ai.mode){
        ai.mode=mode;ai.parking=null;ai.nextParking=0;
        unit.nextRoute=0;unit.route=[];unit.blockedFor=0;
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
