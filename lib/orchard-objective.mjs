// Objective and reinforcement waves for the orchard battle.
// The square in the middle of the map decides a points match, and the enemy sends fresh tanks
// in when the field thins out, so a match cannot stall on two survivors hiding from each other.
import vehicles from './orchard-vehicles.json' with {type:'json'};

export const objectiveSpec=Object.freeze({
    rate:.12,
    captureScore:7,
    playerCaptureScore:14,
    playerWeight:2,
    referenceTarget:1000
});
export const waveSpec=Object.freeze({
    interval:45,
    threshold:2,
    maxFieldEnemies:6
});
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));

/** The contested ground: the town square, or the goods yard on the station map. */
export function captureZone(board){
    return board?.capture??board?.plaza??null;
}
export function insideCaptureZone(unit,[x0,z0,x1,z1]){
    return unit.x>=x0&&unit.x<=x1&&unit.z>=z0&&unit.z<=z1;
}
export function createObjective(board){
    return {zone:captureZone(board),progress:0,owner:null,contested:false};
}
export function createWaves(){
    return {index:0,nextAt:waveSpec.interval};
}

/**
 * Advance the capture. Progress runs from -1 (the enemy holds the ground) to 1 (we do);
 * a ground held by one side only scores while it stays uncontested.
 */
export function updateObjective(s,dt,hooks){
    const objective=s.objective;
    if(!objective||!objective.zone||!s.rules?.objective)return;
    const inside=v=>v.hp>0&&insideCaptureZone(v,objective.zone);
    const allies=[s.player,...(s.allies??[])].filter(inside).length;
    const enemies=(s.enemies??[]).filter(inside).length;
    const playerInside=Boolean(s.player?.hp>0&&insideCaptureZone(s.player,objective.zone));
    objective.contested=allies>0&&enemies>0;
    if(allies!==enemies){
        const dir=allies>enemies?1:-1;
        const speed=objectiveSpec.rate*(!objective.contested&&allies>0&&playerInside?objectiveSpec.playerWeight:1);
        objective.progress=clamp(objective.progress+dir*speed*dt,-1,1);
        const owner=objective.progress>=1?'friendly':objective.progress<=-1?'enemy':null;
        if(owner!==objective.owner){
            objective.owner=owner;
            hooks?.emit?.('capture-flip',{owner});
        }
    }
    if(objective.owner&&!objective.contested){
        const perSecond=objective.owner==='friendly'&&playerInside
            ?(objectiveSpec.playerCaptureScore??objectiveSpec.captureScore)
            :objectiveSpec.captureScore;
        if(objective.owner==='friendly')s.score+=perSecond*dt;
        else s.enemyScore+=perSecond*dt;
    }
}
function waveCount(difficulty){
    return difficulty==='easy'||difficulty==='normal'?1:2;
}
function waveTypes(s,count,random){
    const pool=s.roster.enemy;
    if(!pool.length)return [];
    const heavies=pool.filter(t=>vehicles[t].role==='重型');
    const types=[];
    for(let i=0;i<count;i++){
        if(i===0&&s.difficulty==='veteran'&&heavies.length){
            types.push(heavies[Math.floor(random()*heavies.length)]);
        }else{
            types.push(pool[Math.floor(random()*pool.length)]);
        }
    }
    return types;
}

/**
 * Send in the next reinforcement wave.
 * The wave lands a couple of seconds after the call, so the crew hears it coming.
 */
export function updateWaves(s,dt,hooks){
    if(!s.rules?.waves)return;
    const waves=s.waves;
    if(!waves)return;
    const alive=(s.enemies??[]).filter(v=>v.hp>0).length;
    const waiting=s.respawns.filter(r=>!r.friendly);
    const due=s.time>=waves.nextAt && alive<=waveSpec.threshold;
    const wiped=alive===0 && !waiting.length && s.time>3;
    if(!due && !wiped)return;
    const maxField=Math.min(s.roster.enemy.length,hooks?.maxField??waveSpec.maxFieldEnemies);
    const reserved=waiting.filter(r=>r.fullArmor).length;
    const count=Math.min(maxField-alive-reserved,waveCount(s.difficulty));
    if(count<=0)return;
    const types=waveTypes(s,count,hooks?.random??(()=>0));
    const replacements=waiting.filter(r=>!r.fullArmor);
    for(const type of types){
        const record=replacements.shift();
        if(record){
            Object.assign(record,{type,at:Math.min(record.at,s.time+2),fullArmor:true});
        }else{
            s.respawns.push({type,friendly:false,player:false,at:s.time+2,lives:0,fullArmor:true});
            s.initialEnemies++;
        }
    }
    waves.index+=1;
    waves.nextAt=s.time+waveSpec.interval;
    hooks?.emit?.('wave',{index:waves.index,count:types.length});
}

export function updateMission(s,friends,dt,reinforce,onRecovery){
    const m=s.mission,alive=friends.filter(v=>v.hp>0);
    if(s.rules.defend){
        const inside=v=>insideCaptureZone(v,s.objective.zone);
        const breached=s.enemies.some(inside);
        m.breached=breached;
        m.contested=breached&&alive.some(inside);
        if(breached&&!m.contested)m.integrity=Math.max(0,m.integrity-dt*2.5);
        if(m.integrity<=0){s.mode='lost';return;}
    }
    if(!alive.length){s.mode=!s.enemies.length&&!s.respawns?.some(r=>!r.friendly)&&m.wave===m.total?'draw':'lost';return;}
    if(s.enemies.length||s.respawns?.some(r=>!r.friendly))return;
    if(m.wave===m.total){s.mode='won';return;}
    if(m.nextAt===null){
        m.nextAt=s.time+8;
        if(s.rules.waveRevive){
            m.revivesLeft=1;
            m.reviveAt=friends.some(v=>v.hp<=0)?s.time+(s.rules.waveReviveDelay??20):null;
        }
        if(s.rules.waveHeal){
            let heal=0;
            for(const v of alive){
                const amount=Math.max(0,Math.min(v.maxHp-v.hp,v.maxHp*s.rules.waveHeal));
                v.hp+=amount;
                heal+=amount;
            }
            onRecovery?.({index:m.wave,heal});
        }
    }
    if(s.time<m.nextAt)return;
    m.nextAt=null;m.wave++;
    reinforce(m.wave);
}
