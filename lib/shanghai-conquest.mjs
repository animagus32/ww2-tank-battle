// Suzhou Creek points match. Every deadline and occupancy interval belongs to
// the fixed-step simulation, including the five-second entry warning.
import {HZ,mission} from './shanghai-missions.mjs';
import {SECTORS,makeConquestWalls,canDrive} from './shanghai-field.mjs';
import {assign,lead,spread} from './shanghai-squad.mjs';

export const CONQUEST_LEVELS={
    original:{interval:35,count:2,limit:5},
    standard:{interval:30,count:3,limit:6},
    hard:{interval:25,count:3,limit:8}
};
const entries=[{x:0,z:-54},{x:-54,z:-54},{x:54,z:-54}];
const rotation=['light','guard','scout','guard','light','light'];
const opening=[[-55,'light'],[0,'guard'],[53,'light'],[59,'scout']];
const captureTime=6*HZ;
const near=(a,b,r)=>Math.hypot(a.x-b.x,a.z-b.z)<r;

export function startConquest(s,spawn){
    s.walls=makeConquestWalls(s.walls);
    s.sectors=SECTORS.map(zone=>({...zone,owner:null,progress:0,contested:false,heldTicks:0}));
    s.score=s.enemyScore=s.points=s.waveStart=0;
    s.overtime=false;
    s.scoreTarget=1100;
    s.nextWave=CONQUEST_LEVELS[s.difficulty].interval*HZ;
    s.entry={...entries[0]};
    s.leader=1;
    s.respawns=[0,0,0];
    for(const u of s.slots)u.model=u.type;
    spread(s);
    for(const [x,type] of opening)spawn(s,{type,entry:{x,z:-54}});
}

function parking(s,x,z){
    for(const dz of [0,6,-6])for(const dx of [0,-5,5,-10,10]){
        const p={x:x+dx,z:z+dz};
        if(canDrive(p.x,p.z,s.walls)&&![s.slots,s.enemies].some(list=>
            list.some(unit=>unit.hp&&near(unit,p,4.9))))return p;
    }
    return null;
}

export function mobilisation(s,spawn,ally,emit){
    const {formation}=mission('conquest');
    for(const [id,at] of s.respawns.entries()){
        if(!at||at>s.tick)continue;
        const spot=parking(s,...formation[id]);
        if(!spot)continue;
        const old=s.slots[id];
        const u=s.slots[id]=ally(id,old.model,spot.x,spot.z);
        u.model=u.type;
        s.respawns[id]=0;
        assign(u,old.role,old.command);
        if(!s.slots[s.leader]?.type)lead(s,id);
        emit(s,'deploy',u);
    }
    const level=CONQUEST_LEVELS[s.difficulty];
    if(s.tick===s.nextWave-5*HZ){
        emit(s,'warning',s.entry,{side:'enemy',wave:s.wave+1});
    }
    if(s.tick!==s.nextWave)return;
    let count=0;
    // Each batch expires at its deadline. A full field or blocked gate cannot
    // create a backlog of reserve units that appear on the next vacancy.
    while(count<level.count&&s.enemies.length<level.limit){
        const entry=parking(s,s.entry.x,s.entry.z);
        if(!entry)break;
        const type=rotation[(s.wave*level.count+count)%rotation.length];
        spawn(s,{entry,type});
        count++;
    }
    s.wave++;
    s.waveStart=s.tick;
    emit(s,'reinforcements',s.entry,{side:'enemy',wave:s.wave,count});
    s.entry={...entries[(s.wave-1)%entries.length]};
    s.nextWave+=level.interval*HZ;
}

export function conquestLoss(s,unit,placeholder,controlled){
    if(unit.side==='enemy'){
        s.score+=5;
        return;
    }
    s.enemyScore+=5;
    const id=unit.id;
    s.respawns[id]=s.tick+12*HZ;
    placeholder.model=unit.type;
    assign(placeholder,unit.role,unit.command);
    if(id!==s.leader)return;
    const next=s.slots.find(u=>u.type&&u.task==='follow')??s.slots.find(u=>u.type);
    if(!next)return;
    lead(s,next.id);
    if(controlled)s.controlled=next.id;
}

// An uninterrupted capture takes 180 samples, regardless of crew count.
// Crossing zero first neutralises an opponent's flag. Never round by wall time.
export function scoreConquest(s,emit){
    for(const flag of s.sectors){
        const inside=u=>u.hp>0&&near(u,flag,flag.r);
        const ally=s.slots.some(inside),enemy=s.enemies.some(inside);
        flag.contested=ally&&enemy;
        if(flag.contested)continue;
        const previous=flag.owner;
        if(ally||enemy){
            const step=ally?1:-1;
            const ticks=Math.round(flag.progress*captureTime)+step;
            flag.progress=Math.max(-1,Math.min(1,ticks/captureTime));
            if(flag.progress===1)flag.owner='ally';
            else if(flag.progress===-1)flag.owner='enemy';
            else if(!ticks)flag.owner=null;
        }
        if(flag.owner!==previous){
            flag.heldTicks=0;
            emit(s,'capture',flag,{owner:flag.owner,previous});
        }else if(flag.owner&&++flag.heldTicks===HZ){
            flag.heldTicks=0;
            if(flag.owner==='ally')s.score++;
            else s.enemyScore++;
        }
    }
    // Resolve all simultaneous score changes together before declaring a winner.
    if(s.tick>=s.duration*HZ||Math.max(s.score,s.enemyScore)>=s.scoreTarget){
        if(s.score!==s.enemyScore)s.phase=s.score>s.enemyScore?'won':'lost';
        else if(s.tick>=(s.duration+60)*HZ)s.phase='draw';
        else if(s.tick>=s.duration*HZ)s.overtime=true;
    }
}
