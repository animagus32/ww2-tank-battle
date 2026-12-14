// Seconds here are all relative to entry into one mission. The simulation
// converts arrivals to ticks, so a seek can land exactly on a departure.
import {MILLS,PIERS} from './shanghai-field.mjs';

export const HZ=30;
const street=[[-26,16],[0,16],[26,16]];
const quay=[[-26,34.5],[0,34.5],[26,34.5]];
const schedules={
    conquest:{duration:600,formation:[[-6,144],[0,137],[6,144]]},
    classic:{duration:0,formation:street,reserves:quay},
    lanes:{duration:225,formation:street,reserves:quay,starts:[6,42,84,132,182]},
    bridge:{
        duration:230,minimum:4,starts:[6,49,89,141,190],
        formation:[[-23,88],[0,29],[23,88]],reserves:[[-10,90],[-5,32],[10,90]],
        // Vehicles enter along the southern embankment from both ends
        // and down the central avenue from the north.
        roads:[[-86,88,-3,88],[0,-58,0,95],[86,88,3,88]]
    },
    mill:{
        duration:240,minimum:1,starts:[6,48,96,146,200],
        formation:[[-60,109],[-25,105],[-25,119]],reserves:[[-60,98],[-25,97],[-25,132]],
        roads:[[-60,156,-60,108],[-25,86,-25,117],[-25,156,-25,107]]
    },
    port:{
        duration:270,minimum:2,starts:[6,53,103,156,221],
        formation:[[10,105],[36,105],[62,105]],reserves:[[87,94],[38,96],[64,96]],
        roads:[[10,157,10,87],[36,157,36,87],[62,157,62,87]]
    }
};

export function mission(stage){
    if(!Object.hasOwn(schedules,stage))throw new RangeError('Unknown Shanghai mission');
    return schedules[stage];
}

function goal(id,type,x,z,hp,at){
    return {
        id:1000+id,side:'goal',type,x,z,heading:Math.PI,hp,maxHp:hp,
        status:type==='truck'?'waiting':'active',at,doneAt:null
    };
}

export function createGoals(stage){
    switch(stage){
        case 'bridge':return [16,20,99,103,202,206].map((at,i)=>goal(i,'truck',i%2?2:-2,16,115,at));
        case 'mill':return MILLS.map((x,i)=>goal(i,'power',x+3,112,460,0));
        case 'port':return PIERS.map((x,i)=>goal(i,'berth',x,82,390,(i+1)*90));
        default:return [];
    }
}

// Every road is a straight segment with two files. After the first ship
// sails the traffic shifts east towards the remaining berths.
export function approach(s,lane,file){
    const roads=mission(s.stage).roads;
    if(!roads)return null;
    let [x,z,tx,tz]=roads[lane];
    if(s.stage==='port'&&s.time>90){
        x=tx=[36,62,87][lane];
    }
    if(s.stage==='mill'&&lane===1&&s.wave%2===0)x=tx=-60;
    const offset=file?2.2:-2.2;
    if(x===tx){
        x+=offset;tx+=offset;
    }else{
        z+=offset;tz+=offset;
    }
    return {x,z,tx,tz};
}

function save(s,g,emit){
    g.status='saved';
    g.doneAt=s.time;
    emit(s,'saved',g);
}

export function advanceGoals(s,emit){
    for(const g of s.goals){
        if(g.status==='saved'||g.status==='lost')continue;
        if(g.type==='truck'&&s.time>=g.at){
            if(g.status==='waiting'){
                g.status='active';
                emit(s,'depart',g);
            }
            const fraction=Math.min(1,(s.time-g.at)/24);
            const oldZ=g.z;
            g.z=16+80*fraction;
            // The loading area widens around the starting vehicle. Merge
            // into the two narrower bridge files before reaching the water.
            const spread=Math.max(0,1-Math.abs(g.z-29)/10);
            const x=Math.sign(g.x)*(2+2.5*spread);
            g.heading=x===g.x?Math.PI:Math.atan2(x-g.x,oldZ-g.z);
            g.x=x;
            if(fraction===1)save(s,g,emit);
        }
        if(g.type==='berth'&&s.time>=g.at)save(s,g,emit);
        if(g.type==='power'&&s.time>=s.duration)save(s,g,emit);
    }
}

export function finishMission(s){
    if(!s.goals.length){
        if(!s.baseHp)s.phase='lost';
        else if(s.time>=s.duration)s.phase='won';
        return;
    }
    const {minimum}=mission(s.stage);
    const available=s.goals.filter(goal=>goal.status!=='lost');
    if(available.length<minimum)s.phase='lost';
    else if(available.every(goal=>goal.status==='saved'))s.phase='won';
}
