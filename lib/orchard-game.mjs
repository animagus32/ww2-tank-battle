import {boardOf,defaultMap,getMap} from './orchard-maps.mjs';
import {armedState,driveSpec,driveSpeed,spendRound,startReload,stoppingTime,tickWeapon} from './orchard-equipment.mjs';
import {findRoute} from './orchard-path.mjs';
import {gateContact,gateRetainedSpeed} from './orchard-gates.mjs';
import {clearHullMotion,hullBox,hullImpact,sweepHull} from './orchard-hulls.mjs';
import {chooseObjectiveRunner,chooseObjectiveSupport,chooseTarget,decideMovement,leadPoint} from './orchard-ai.mjs';
import {yieldOnRoute} from './orchard-traffic.mjs';
import {defaultBattleMode,detonationZoneScale,getBattleMode,normalizeScoreTarget} from './orchard-modes.mjs';
import {defaultDifficulty,enemyBloom,enemyTempo,normalizeDifficulty,specOf} from './orchard-difficulty.mjs';
import {createRecon,reconSpec,updateRecon} from './orchard-recon.mjs';
import {createSkillState,repairActive,skillReady,skillSpec,smokeBlocks,updateSkills} from './orchard-skills.mjs';
import {createPickups,updatePickups} from './orchard-pickups.mjs';
import {createObjective,createWaves,updateObjective,updateWaves,updateMission} from './orchard-objective.mjs';
import {applyOrder,orderDestination,takeControl} from './orchard-orders.mjs';
import {collideTown,newDestruction,stepDestruction} from './orchard-destruction.mjs';
import {createReport,noteHit,recordCollision,recordImpact,recordKill,recordShot} from './orchard-report.mjs';
import vehicles from './orchard-vehicles.json' with {type:'json'};

const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export const turn=(angle,target,step)=>angle+clamp(Math.atan2(Math.sin(target-angle),Math.cos(target-angle)),-step,step);
export const wreckLife=5;
export {defaultDifficulty,enemyTempo,enemyBloom};
export const aimBloomSpec=Object.freeze({base:.0062,max:.086,settleRate:.036});
export {driveSpec};
// Keep both sides on the same shallow arc despite their different flight times.
const friendlySpeed=340,enemySpeed=245,dropAt100m=.08;
const shellGravity=speed=>2*dropAt100m*(speed/100)**2;
export const ballisticSpec=Object.freeze({
    friendlySpeed,enemySpeed,
    friendlyGravity:shellGravity(friendlySpeed),enemyGravity:shellGravity(enemySpeed)
});
export const canRefill=p=>p.hp>0 && !p.refilling && p.ammo<vehicles[p.type].weapon.magazine;
export const maxTeamSize=6;
export const teamBudget=100;
export const rosterCost=types=>types.reduce((total,type)=>total+vehicles[type].cost,0);
export const defaultRosterForMap=mapId=>getMap(mapId).roster;
export const defaultRoster=defaultRosterForMap(defaultMap);
export const defaultSuRoster=Object.freeze({
    friendlyFaction:'allies',
    mixed:false,
    friendly:['t34','t34','kv1'],
    enemy:['panzer4','panzer4','tiger1'],
    playerIndex:0
});
export const defaultItRoster=Object.freeze({
    friendlyFaction:'axis',
    mixed:false,
    friendly:['m1542','m1542','m1542'],
    enemy:['sherman','chaffee','greyhound'],
    playerIndex:0
});
export const rosterPresets=Object.freeze({
    britishArmour:{label:'英军 · 丘吉尔与猎鹿犬',friendlyFaction:'allies',mixed:false,friendly:['churchill7','staghound'],enemy:['panzer4','panzer4','sdkfz222'],playerIndex:0},
    frenchArmour:{label:'法军 · M4A2 与潘哈德',friendlyFaction:'allies',mixed:false,friendly:['m4a2','panhard178'],enemy:['panzer4','sdkfz222'],playerIndex:0},
    britishPatrol:{label:'2v2 英军侦察',friendlyFaction:'allies',mixed:false,friendly:['humber4','humber4'],enemy:['sdkfz222','sdkfz222'],playerIndex:0},
    frenchPatrol:{label:'2v2 法军侦察',friendlyFaction:'allies',mixed:false,friendly:['panhard178','panhard178'],enemy:['sdkfz222','sdkfz222'],playerIndex:0},
    scoutPatrol:{label:'3v3 轮式侦察',friendlyFaction:'allies',mixed:false,friendly:['greyhound','chaffee','sherman'],enemy:['sdkfz222','panzer4','panzer4'],playerIndex:0},
    skirmish2v2:{label:'2v2 遭遇',friendlyFaction:'allies',mixed:false,friendly:['sherman','chaffee'],enemy:['panzer4','panzer4'],playerIndex:0},
    town3v3:{label:'3v3 小镇',friendlyFaction:'allies',mixed:false,friendly:['sherman','m4a2','chaffee'],enemy:['panzer4','tiger1','sdkfz222'],playerIndex:0},
    heavyDuel3v3:{label:'3v3 重装对决',friendlyFaction:'allies',mixed:false,friendly:['pershing','churchill7','t34'],enemy:['tiger2','tiger1','panzer4'],playerIndex:0},
    company4v4:{label:'4v4 装甲连',friendlyFaction:'allies',mixed:false,friendly:['pershing','sherman','t34','m4a2'],enemy:['tiger2','tiger1','panzer4','m1542'],playerIndex:0},
    alliedAxis6v6:{label:'6v6 联军大会战',friendlyFaction:'allies',mixed:false,friendly:['sherman','t34','pershing','m4a2','staghound','greyhound'],enemy:['panzer4','tiger2','tiger1','m1542','m1542','sdkfz222'],playerIndex:0},
    huntKing4v1:{label:'4v1 围猎虎王',friendlyFaction:'allies',mixed:false,friendly:['sherman','sherman','sherman','chaffee'],enemy:['tiger2'],playerIndex:0},
    soloKing1v4:{label:'1v4 孤胆虎王',friendlyFaction:'axis',mixed:false,friendly:['tiger2'],enemy:['sherman','sherman','sherman','chaffee'],playerIndex:0},
    soviet3v3:{label:'3v3 苏德对决',friendlyFaction:'allies',mixed:false,friendly:['t34','t34','kv1'],enemy:['panzer4','panzer4','tiger1'],playerIndex:0},
    italian3v3:{label:'3v3 意军装甲',friendlyFaction:'axis',mixed:false,friendly:['m1542','m1542','m1542'],enemy:['sherman','chaffee','greyhound'],playerIndex:0},
});
// Armor points lost on a solid penetrating hit.
export const damageByFace=Object.freeze({front:.5,left:1,right:1,rear:1.5,top:1.5,bottom:1.5,inside:1});
export const armorBallistics=Object.freeze({
    defaultPen:105,rangeDecayPerMeter:.0026,minRangeFactor:.68,
    turretFrontBonus:1.08,minApproachForLos:.45,
    penZeroRatio:.40,penSpan:1.02,minPenChance:.06
});
export const ricochetSpec=Object.freeze({
    front:{cutoff:.90,peak:.92,slopeWeight:1},
    left:{cutoff:.72,peak:.86,slopeWeight:0},
    right:{cutoff:.72,peak:.86,slopeWeight:0},
    rear:{cutoff:.46,peak:.66,slopeWeight:0},
    top:{cutoff:.64,peak:.80,slopeWeight:0},
    bottom:{cutoff:.64,peak:.80,slopeWeight:0}
});
export const zoneSpec=Object.freeze({
    upperGlacis:{plate:'front',armorMul:1.06,slopeWeight:1,damage:.5,module:null,duration:0},
    lowerGlacis:{plate:'front',armorMul:.74,slopeWeight:.35,damage:.5,module:'transmission',duration:2.8},
    tracks:{plate:'side',armorMul:.42,slopeWeight:0,damage:.5,module:'tracks',duration:5.0,ricochet:{cutoff:.38,peak:.48,slopeWeight:0}},
    hullSide:{plate:'side',armorMul:1,slopeWeight:0,damage:1,module:null,duration:0},
    engine:{plate:'rear',armorMul:1,slopeWeight:0,damage:1.5,module:'engine',duration:6.0},
    mantlet:{plate:'front',armorMul:1.08,slopeWeight:.9,damage:.5,module:'turret',duration:3.5},
    turretSide:{plate:'side',armorMul:.95,slopeWeight:0,damage:1,module:'turret',duration:3.0},
    turretRear:{plate:'rear',armorMul:1.05,slopeWeight:0,damage:1.5,module:'turret',duration:4.5},
    cupola:{plate:'top',armorMul:1,slopeWeight:0,damage:1.5,module:'turret',duration:4.0},
    hullRoof:{plate:'top',armorMul:1,slopeWeight:0,damage:1.5,module:null,duration:0},
    belly:{plate:'bottom',armorMul:1,slopeWeight:0,damage:1.5,module:null,duration:0},
    inside:{plate:'front',armorMul:0,slopeWeight:0,damage:1,module:null,duration:0}
});

/** Classify the anatomical sub-zone contacted on a tank hull or turret. */
export function classifyHitZone(v,contact,face){
    if(face==='inside')return 'inside';
    if(contact.part==='turret'){
        if(face==='top')return 'cupola';
        if(face==='front')return 'mantlet';
        if(face==='rear')return 'turretRear';
        return 'turretSide';
    }
    if(face==='bottom')return 'belly';
    const spec=vehicles[v.type],length=spec.halfLength+.17,width=spec.halfWidth+.14;
    const lu=contact.lu??0,lw=contact.lw??0,lh=contact.lh??spec.upperHull*.6;
    if(face==='top')return lu<-length*.20?'engine':'hullRoof';
    if(lh<=spec.upperHull*.52 && ((face==='left'||face==='right')||((face==='front'||face==='rear')&&Math.abs(lw)>=width*.56))){
        return 'tracks';
    }
    if(face==='front')return lh<=spec.upperHull*.50?'lowerGlacis':'upperGlacis';
    if(face==='rear')return 'engine';
    return 'hullSide';
}

/** Evaluate ricochet and armor penetration probabilities for an impact face/zone and obliquity. */
export function evaluateArmorHit(targetType,shooterType,face,rawApproach,distance=0,part='hull',zone=null,armorScale=1){
    const basePen=(shooterType && vehicles[shooterType]?.gunPen) || armorBallistics.defaultPen;
    const rangeFactor=clamp(1-Math.max(0,distance)*armorBallistics.rangeDecayPerMeter,armorBallistics.minRangeFactor,1);
    const shellPen=basePen*rangeFactor;
    if(face==='inside'||zone==='inside'){
        return {ricochetChance:0,penChance:1,overallChance:1,effectiveArmor:0,shellPen,ratio:Infinity,rating:'high',angleDeg:0,zone:'inside'};
    }
    const targetSpec=vehicles[targetType];
    const approach=clamp(rawApproach,0,1);
    const zSpec=zone?zoneSpec[zone]:null;
    const cfg=zSpec?.ricochet ?? ricochetSpec[face] ?? ricochetSpec.left;
    const slopeWeight=zSpec?zSpec.slopeWeight:cfg.slopeWeight;
    const effApproach=clamp(Math.pow(approach,1+(targetSpec?.frontSlope ?? 0)*slopeWeight*2.2),0,1);
    const ricochetChance=cfg.peak*clamp(1-effApproach/cfg.cutoff,0,1);
    const plateKey=zSpec?zSpec.plate:((face==='left'||face==='right')?'side':face);
    const armorMul=zSpec?zSpec.armorMul:((part==='turret' && face==='front')?armorBallistics.turretFrontBonus:1);
    const basePlate=(targetSpec?.plates?.[plateKey] ?? 70)*armorMul;
    const losFactor=1/clamp(approach,armorBallistics.minApproachForLos,1);
    const effectiveArmor=basePlate*losFactor*armorScale;
    const ratio=shellPen/effectiveArmor;
    const resisted=targetSpec?.role==='重型' && vehicles[shooterType]?.wheels &&
        (zone==='upperGlacis'||zone==='mantlet') && ratio<.4;
    const penChance=resisted?0:clamp((ratio-armorBallistics.penZeroRatio)/armorBallistics.penSpan,armorBallistics.minPenChance,1);
    const overallChance=(1-ricochetChance)*penChance;
    const rating=overallChance>=.72?'high':overallChance>=.35?'medium':'low';
    const angleDeg=Math.round(Math.acos(approach)*180/Math.PI);
    return {ricochetChance,penChance,overallChance,effectiveArmor,shellPen,ratio,rating,angleDeg,zone:zone??face};
}

function random(s){s.seed=(Math.imul(s.seed,1664525)+1013904223)>>>0;return s.seed/4294967296;}
// Reinforcements draw from a separate random stream.
function randomFx(s){s.fx.seed=(Math.imul(s.fx.seed,1664525)+1013904223)>>>0;return s.fx.seed/4294967296;}
function emit(s,kind,x,y,z,angle=0,team=false,details={}){
    const event={id:s.id++,kind,x,y,z,angle,team,time:s.time,...details};
    s.events.push(event);
    return event;
}
function solid(s,x,z){
    const b=boardOf(s);
    return !b.inField(x,z)||b.inHouse(x,z)||b.coverHeight(x,z)>.40||!!b.brickAt(s,x,z);
}
const freshBricks=board=>board.brickSites.map(([x,z])=>({x,z,hp:2}));

export function spawnTank(s,type,site,friendly,player=false){
    const v=tank(s.id++,type,site,friendly,player);
    v.nextShotAt=s.time+2.2+(v.id%5)*.35;
    return v;
}
function tank(id,type,site,friendly,player=false){
    const hp=vehicles[type].armor;
    const v={id,type,...site,gun:site.angle,pitch:0,hp,maxHp:hp,travel:0,player,friendly,
        speed:0,turnSpeed:0,invulnerable:0,fired:-10,hit:-10,
        trackTimer:0,engineTimer:0,turretTimer:0,lives:0,
        bloom:.005,recoilVel:0,recoilDir:0,
        px:site.x,pz:site.z,spotted:false,lastSeen:null,
        nextShotAt:4.3+(id%6)*.45,nextRoute:0,route:[],targetId:null,blockedFor:0,backUpUntil:0};
    Object.assign(v,armedState(vehicles[type].weapon));
    return v;
}
function effectiveMobility(v,rules,s){
    const repairing=repairActive(s)&&(s.skills.repair.unitId??s.player.id)===v.id;
    const base=repairing?skillSpec.repair.mobilityScale:1;
    // A broken track immobilises the vehicle outright in the respawn match.
    if(v.trackTimer>0)return rules?.immobilize?0:base*.18;
    if(v.engineTimer>0)return base*.55;
    return base;
}
function turretRateScale(v){
    return v.turretTimer>0?.55:1;
}

// Single-vehicle shorthand draws partners and opponents from the frozen six-vehicle pool, so
// battle-only additions never shift the pairings or random draws that existing seeds rely on.
export const factionCamp=Object.freeze({
    us:'allies',su:'allies',gb:'allies',fr:'allies',allies:'allies',
    de:'axis',it:'axis',axis:'axis'
});
export const campOf=faction=>factionCamp[faction]??'axis';
const CORE_TYPES=Object.freeze(['sherman','chaffee','pershing','panzer4','tiger1','tiger2']);
const factionDefaults=Object.freeze({
    // Keep partially specified Allies garage lineups independent of the town recommendation.
    allies:{friendly:['sherman','sherman','chaffee'],enemy:['panzer4','panzer4','sdkfz222']},
    axis:defaultRoster
});
const factionFallback=Object.freeze({allies:'sherman',axis:'panzer4'});
export const enemyFactionOf=faction=>campOf(faction)==='axis'?'allies':'axis';

const byCost=(a,b)=>vehicles[a].cost-vehicles[b].cost;
const waveVehicles=Object.keys(vehicles).sort(byCost);


// Both sides spend 25 / 43 / 55 / 76 / 94 points, or 20 / 29 / 41 / 50 / 64
// for four-vehicle maps. Heavy tanks first arrive in wave four.
const eliminationForces={
    allies:{
        opening:[
            ['chaffee','greyhound','greyhound','panhard178'],
            ['sherman','m4a2','chaffee','greyhound'],
            ['t34','sherman','m4a2','chaffee','panhard178'],
            ['churchill7','t34','sherman','sherman','m4a2']
        ],
        5:['kv2','churchill7','t34','t34','t34'],
        6:['churchill7','kv1','sherman','sherman','sherman','m4a2'],
        small:[
            ['chaffee','greyhound','humber4'],
            ['m4a2','chaffee','greyhound'],
            ['sherman','m4a2','chaffee','humber4'],
            ['kv1','sherman','chaffee','staghound'],
            ['kv1','kv1','m4a2','m4a2']
        ]
    },
    axis:{
        opening:[
            ['sdkfz222','sdkfz222','sdkfz222','sdkfz222','sdkfz222'],
            ['panzer4','panzer4','m1542','m1542','sdkfz222'],
            ['panzer4','panzer4','panzer4','panzer4','panzer4'],
            ['tiger2','panzer4','panzer4','panzer4','panzer4']
        ],
        5:['tiger2','tiger2','panzer4','panzer4','m1542'],
        6:['tiger2','tiger1','panzer4','panzer4','panzer4','m1542'],
        small:[
            ['sdkfz222','sdkfz222','sdkfz222','sdkfz222'],
            ['panzer4','m1542','sdkfz222','sdkfz222'],
            ['panzer4','panzer4','panzer4','m1542'],
            ['tiger2','m1542','sdkfz222','sdkfz222'],
            ['tiger1','tiger1','panzer4','panzer4']
        ]
    }
};

function mapEliminationWaves(roster,mapId){
    if(roster.mixed)return null;
    // Switching sides swaps the two map rosters. Editing the player's seats
    // alone should not replace the enemy plan or rewrite the shared garage.
    const base=defaultRosterForMap(mapId);
    const enemy=roster.friendlyFaction===base.friendlyFaction?base.enemy:base.friendly;
    if(enemy.length!==roster.enemy.length||!enemy.every((t,i)=>t===roster.enemy[i]))return null;
    const force=eliminationForces[enemyFactionOf(roster.friendlyFaction)];
    const waves=enemy.length===4?force.small:[...force.opening,force[enemy.length]];
    return waves.map(wave=>wave.slice());
}

export function missionLineups(roster,mode,mapId=defaultMap){
    const total=getBattleMode(mode).waveTotal;
    if(!total)return null;
    if(mode==='elimination'){
        const waves=mapEliminationWaves(roster,mapId);
        if(waves)return waves;
    }
    // Town defense and custom enemies work backwards from the chosen final force.
    const pool=roster.enemy.slice().sort(byCost),budget=rosterCost(pool);
    const waves=Array(total);
    waves[total-1]=roster.enemy.slice();
    for(let i=total-2;i>=0;i--){
        const next=waves[i+1],wave=[];
        const target=Math.round(budget*(.4+.6*i/(total-1)));
        let remaining=Math.min(target,rosterCost(next)-1);
        // Scouts and light armor lead. Medium tanks follow, then a single
        // heavy can join the penultimate wave before the full force arrives.
        let heavyAllowed=i===total-2;
        for(const type of pool.slice(0,next.length)){
            const slot=vehicles[type],limit=Math.min(remaining,slot.cost);
            const fits=t=>{
                const v=vehicles[t];
                if(v.cost>limit||campOf(v.faction)!==campOf(slot.faction))return false;
                if(i===0)return v.role==='轻型'||v.role==='轮式侦察车';
                return heavyAllowed||v.role!=='重型';
            };
            const pick=fits(type)?type:waveVehicles.findLast(fits);
            if(!pick)break;
            wave.push(pick);
            remaining-=vehicles[pick].cost;
            if(vehicles[pick].role==='重型')heavyAllowed=false;
        }
        // A single minimum-cost scout cannot be split across smaller budgets.
        waves[i]=wave.length?wave:[next[0]];
    }
    return waves;
}
export const eliminationLineups=(roster,mapId)=>missionLineups(roster,'elimination',mapId);

// An old save or a switch of faction can exceed the opening budget. Reserve the
// driver's seat first, then keep the other affordable seats in their original order.
function fundTeam(types,lead=0){
    let remaining=teamBudget-vehicles[types[lead]].cost;
    const team=[];
    let playerIndex=0;
    for(const [index,type] of types.entries()){
        if(index===lead)playerIndex=team.length;
        else{
            const price=vehicles[type].cost;
            if(price>remaining)continue;
            remaining-=price;
        }
        team.push(type);
    }
    return {team,playerIndex};
}
export function normalizeRoster(spec=defaultRoster,rng=null){
    if(typeof spec==='string' && Object.hasOwn(vehicles,spec)){
        const nation=vehicles[spec].faction,camp=campOf(nation);
        const types=CORE_TYPES.includes(spec)?CORE_TYPES:Object.keys(vehicles);
        const sameCamp=types.filter(t=>t!==spec && campOf(vehicles[t].faction)===camp);
        const sameNation=sameCamp.filter(t=>vehicles[t].faction===nation);
        const partners=sameNation.length?sameNation:sameCamp;
        const pick=list=>list[Math.floor((rng?random(rng):0)*list.length)];
        const partner=partners.length===0?spec:(partners.length===1?partners[0]:pick(partners));
        const opponents=types.filter(t=>campOf(vehicles[t].faction)===enemyFactionOf(camp));
        while(opponents.length>2)opponents.splice(Math.floor((rng?random(rng):0)*opponents.length),1);
        return normalizeRoster({friendlyFaction:camp,mixed:false,friendly:[spec,partner],enemy:opponents,playerIndex:0});
    }
    const friendlyFaction=campOf(spec?.friendlyFaction);
    const enemyFaction=enemyFactionOf(friendlyFaction);
    const mixed=Boolean(spec?.mixed);
    const sanitize=(list,faction,fallbackList)=>{
        const source=Array.isArray(list)&&list.length?list:fallbackList;
        const clean=[];
        for(const t of source.slice(0,maxTeamSize)){
            if(!Object.hasOwn(vehicles,t))continue;
            clean.push(!mixed && campOf(vehicles[t].faction)!==faction ? factionFallback[faction] : t);
        }
        return clean.length?clean:[factionFallback[faction]];
    };
    const defaults=factionDefaults[friendlyFaction];
    const friendly=sanitize(spec?.friendly,friendlyFaction,defaults.friendly);
    const enemy=sanitize(spec?.enemy,enemyFaction,defaults.enemy);
    const lead=clamp(Math.floor(Number(spec?.playerIndex)||0),0,friendly.length-1);
    const funded=fundTeam(friendly,lead);
    return {friendlyFaction,mixed,friendly:funded.team,enemy:fundTeam(enemy).team,playerIndex:funded.playerIndex};
}

// Keep the number of seats and each seat's role when changing side camps.
export function changeRosterFaction(roster,faction){
    const target=campOf(faction);
    if(roster.mixed)return normalizeRoster({...roster,friendlyFaction:target});
    const roles=['轮式侦察车','轻型','中型','重型'];
    function convert(list,camp){
        const pool=Object.keys(vehicles).filter(type=>campOf(vehicles[type].faction)===camp);
        const used={};
        return list.map(type=>{
            if(campOf(vehicles[type].faction)===camp)return type;
            const role=roles.indexOf(vehicles[type].role);
            const gap=t=>Math.abs(roles.indexOf(vehicles[t].role)-role);
            const closest=Math.min(...pool.map(gap));
            const candidates=pool.filter(t=>gap(t)===closest);
            const cursor=used[role]??0;
            used[role]=cursor+1;
            return candidates[cursor%candidates.length];
        });
    }
    return normalizeRoster({...roster,friendlyFaction:target,friendly:convert(roster.friendly,target),
        enemy:convert(roster.enemy,enemyFactionOf(target))});
}

// Switching camps on a symmetric non-mixed matchup swaps sides cleanly so
// balanced map defaults and presets keep their exact rosters without drift.
export function swapRosterCamp(roster,faction){
    const target=campOf(faction);
    if(!roster.mixed && target!==roster.friendlyFaction && roster.friendly.length===roster.enemy.length){
        return normalizeRoster({
            ...roster,
            friendlyFaction:target,
            friendly:[...roster.enemy],
            enemy:[...roster.friendly],
            playerIndex:0
        });
    }
    return changeRosterFaction(roster,target);
}

const spawnHull={
    halfLength:Math.max(...Object.values(vehicles).map(v=>v.halfLength)),
    halfWidth:Math.max(...Object.values(vehicles).map(v=>v.halfWidth))
};
function buildSpawnSlots(board,west){
    const slots=[],spec=spawnHull;
    function clearExit(p){
        const c=Math.cos(p.angle),a=Math.sin(p.angle);
        const length=2*spec.halfLength+4.0,width=2*spec.halfWidth;
        for(let i=0;i<=32;i++)for(let j=0;j<=12;j++){
            const along=-spec.halfLength+length*i/32,side=-spec.halfWidth+width*j/12;
            const x=p.x+c*along-a*side,z=p.z+a*along+c*side;
            if(!board.inField(x,z)||board.inHouse(x,z)||board.coverHeight(x,z)>.40||board.brickSiteAt(x,z))return false;
        }
        return true;
    }
    for(const c of board.spawnCandidates(west))if(clearExit(c))slots.push(c);
    return slots;
}
function spawnSlots(board){
    board.slots??={};
    for(const west of [true,false]){
        const key=west?'west':'east';
        if(!board.slots[key]){
            const slots=buildSpawnSlots(board,west);
            if(slots.length<maxTeamSize)throw Error('Insufficient starting slots on map '+board.id);
            board.slots[key]=slots;
        }
    }
    return board.slots;
}

const spawnGaps=[10.5,8.5,6.8];
// The airfield's staging grid spans 22 by 37 m. Try opposite rows and
// columns first, then the diagonals, before filling a custom six-seat team.
const airfieldGaps=[20,18,15,...spawnGaps];
function pickTeamSpawns(slots,count,playerIndex,rng,gaps){
    const centerSlots=slots.filter(s=>s.band==='center');
    const pool=slots.slice();
    // Shuffle deterministically
    for(let i=pool.length-1;i>0;i--){
        const j=Math.floor(random(rng)*(i+1));
        [pool[i],pool[j]]=[pool[j],pool[i]];
    }
    const chosen=[];
    if(playerIndex>=0 && centerSlots.length){
        const lead=centerSlots[Math.floor(random(rng)*centerSlots.length)];
        chosen.push(lead);
    }else if(pool.length){
        chosen.push(pool[0]);
    }
    for(const minDist of gaps){
        for(const s of pool){
            if(chosen.length>=count)break;
            if(chosen.every(c=>distance(c,s)>=minDist &&
                sweepHull(hullBox(c,spawnHull),s.x,s.z,s.angle,spawnHull,0,0)===null))chosen.push(s);
        }
        if(chosen.length>=count)break;
    }
    // Place chosen lead at playerIndex when applicable
    const result=chosen.slice(0,count);
    if(playerIndex>0 && playerIndex<result.length){
        [result[0],result[playerIndex]]=[result[playerIndex],result[0]];
    }
    return result;
}

export function createGame(seed=Math.floor(Math.random()*4294967296),selectedOrRoster,difficulty,mapId=defaultMap,playMode=defaultBattleMode,scoreTarget=0){
    const rng={seed:seed>>>0};
    const map=getMap(mapId),board=map.board;
    // A solo visit uses the same hull, slopes and fixed-step movement as the match.
    // Keep it separate from the saved battle preset and always approach from the west bank.
    const freeDrive=map.id==='yanxi' && playMode==='drive';
    const base=freeDrive?{...getBattleMode('classic'),id:'drive',label:'自由驾驶',labelEn:'Free drive',
        freeDrive:true,skills:false}:getBattleMode(playMode);
    // A match that is won on points keeps its own copy of the rules, so the goal can be
    // adjusted while it is running. The elimination mode has no goal and keeps the preset.
    const rules=base.scoreTarget>0?{...base,scoreTarget:normalizeScoreTarget(scoreTarget,base.scoreTarget)}:base;
    const selected=normalizeRoster(selectedOrRoster??defaultRosterForMap(map.id),rng);
    const roster=freeDrive?{...selected,friendly:[selected.friendly[selected.playerIndex]],playerIndex:0,enemy:[]}:selected;
    const friendlyWest=freeDrive||campOf(roster.friendlyFaction)!=='axis'||roster.mixed;
    const slots=spawnSlots(board);
    const gaps=map.id==='airfield'?airfieldGaps:spawnGaps;
    const friendSpawns=pickTeamSpawns(friendlyWest?slots.west:slots.east,roster.friendly.length,roster.playerIndex,rng,gaps);
    const lineups=missionLineups(roster,rules.id,map.id);
    const opening=lineups?.[0]??roster.enemy;
    const enemySpawns=freeDrive?[]:pickTeamSpawns(friendlyWest?slots.east:slots.west,opening.length,-1,rng,gaps);
    let nextId=0;
    const friends=roster.friendly.map((t,i)=>tank(nextId++,t,friendSpawns[i],true,i===roster.playerIndex));
    const player=friends[roster.playerIndex];
    const allies=friends.filter((_,i)=>i!==roster.playerIndex);
    const enemies=opening.map((t,i)=>tank(nextId++,t,enemySpawns[i],false,false));
    player.gun=map.id==='yanxi'?player.angle:Math.atan2(enemies[0].z-player.z,enemies[0].x-player.x);
    const game={
        mode:'ready',startSeed:seed>>>0,time:0,score:0,enemyScore:0,map:map.id,
        playMode:rules.id,rules,
        player,allies,enemies,wrecks:[],shells:[],events:[],respawns:[],playerRespawnAt:0,
        spawnSides:{friendly:friendlyWest?'west':'east',enemy:friendlyWest?'east':'west'},
        initialFriends:friends.length,initialEnemies:enemies.length,
        roster,bricks:freshBricks(board),id:nextId,seed:rng.seed,defeated:0,
        fx:{seed:(rng.seed^0x9e3779b9)>>>0},
        skills:createSkillState(),smokes:[],
        recon:createRecon(rules.recon),report:createReport(),
        objective:createObjective(board),waves:createWaves()
    };
    if(!freeDrive)game.pickups=createPickups(game.startSeed);
    if(lineups)game.mission={wave:1,total:lineups.length,lineups,nextAt:null,integrity:100,contested:false,
        ...(rules.waveRevive?{revivesLeft:1,reviveAt:null}:{})};
    if(board.gates.length)game.brokenGates={};
    setDifficulty(game,difficulty??defaultDifficulty);
    if(!freeDrive)game.scenery={destruction:newDestruction()};
    return game;
}

export function setFriendlyFire(game,enabled){
    if(game.mode==='ready'&&game.rules.friendlyFireScale){
        game.rules={...game.rules,friendlyFire:Boolean(enabled)};
    }
}

export function setDifficulty(game,level){
    const next=normalizeDifficulty(level);
    const ratio=(enemyTempo[game.difficulty]??1)/enemyTempo[next];
    if(ratio!==1){
        for(const enemy of game.enemies){
            if(enemy.nextShotAt>game.time)enemy.nextShotAt=game.time+(enemy.nextShotAt-game.time)*ratio;
            if(enemy.ai){
                enemy.ai.parking=null;enemy.ai.nextParking=0;
                delete enemy.ai.nextPositionReview;
                delete enemy.ai.lane;
                delete enemy.ai.yieldSince;
                delete enemy.ai.berthTravel;
                enemy.nextRoute=0;
            }
        }
    }
    game.difficulty=next;
}
export function beginGame(s){if(s.mode==='ready')s.mode='playing';}
export function pauseGame(s){
    if(s.mode==='playing')s.mode='paused';else if(s.mode==='paused')s.mode='playing';
}

// Keep one contact per pair until the hulls separate by more than a movement
// substep (24 cm). Both drivers can push against the same bumper indefinitely.
function releaseContacts(s,units){
    s.hullContacts=s.hullContacts.filter(([aId,bId])=>{
        const a=units.find(v=>v.id===aId),b=units.find(v=>v.id===bId);
        return a?.hp>0&&b?.hp>0&&sweepHull(hullBox(b,vehicles[b.type]),a.x,a.z,a.angle,vehicles[a.type],0,0,-.35)!==null;
    });
}
function collideVehicles(s,a,b,dx,dz,dt){
    if(s.rules.freeDrive||!(b.hp>0))return;
    if(s.hullContacts?.some(([i,j])=>i===a.id&&j===b.id||i===b.id&&j===a.id))return;
    const spec=vehicles[a.type],other=vehicles[b.type];
    const hit=hullImpact(a,spec,hullBox(b,other),dx,dz);
    if(!hit)return;
    // Only the closing speed normal to the contact plane costs armour.
    const vx=dx/dt-b.speed*Math.cos(b.angle);
    const vz=dz/dt-b.speed*Math.sin(b.angle);
    const {nx,nz,x,z,angle}=hit,speed=vx*nx+vz*nz;
    if(speed<.7)return;
    (s.hullContacts??=[]).push([a.id,b.id]);
    const sameTeam=a.friendly===b.friendly;
    const scale=sameTeam?(s.rules.friendlyFire?s.rules.friendlyFireScale:0):1;
    // A scout keeps both losses small. Even a full-speed collision cannot finish a crew.
    const loss=speed<4?0:speed>=10&&Math.min(a.maxHp,b.maxHp)>=5?.5:.25;
    function dent(v){
        if(v.invulnerable>0)return 0;
        const damage=Math.min(loss*scale,Math.max(0,v.hp-.25));
        if(damage>0){v.hp-=damage;v.hit=s.time;}
        return damage;
    }
    const y=boardOf(s).terrainHeight(x,z)+.62*Math.min(spec.upperHull,other.upperHull);
    const event=emit(s,'collision',x,y,z,angle,a.friendly,{
        aId:a.id,bId:b.id,aDamage:dent(a),bDamage:dent(b),sameTeam,player:a.player||b.player,
        speed,strength:Math.min(1,speed/12)
    });
    recordCollision(s.report,event,s.player.id);
}

function vehicleBlocker(s,v,x,z,angle){
    const active=[s.player,...s.allies,...s.enemies,...s.wrecks];
    const spec=vehicles[v.type];
    for(const other of active){
        if(other===v || !(other.hp>0 || other.destroyed!==undefined))continue;
        const obstacle=vehicles[other.type];
        // Most vehicles are far outside the swept bounds of this stride or turn.
        const reach=spec.halfLength+spec.halfWidth+obstacle.halfLength+obstacle.halfWidth;
        if(Math.abs(v.x-other.x)>reach+Math.abs(x-v.x) || Math.abs(v.z-other.z)>reach+Math.abs(z-v.z))continue;
        if(!clearHullMotion(hullBox(other,obstacle),v,x,z,angle,spec))return other;
    }
    return null;
}
function contactPose(s,v,x,z,angle,allowance,strideTime=0){
    const board=boardOf(s),spec=vehicles[v.type],wantX=x,wantZ=z;
    // Remove only the portion entering a wall. At a corner, recheck against
    // every surface before accepting the new pose. A closed pocket stays closed.
    let first;
    for(let i=0;i<5;i++){
        const hit=board.hullContact(x,z,angle,spec,s.bricks);
        if(!hit){
            const blocker=vehicleBlocker(s,v,x,z,angle);
            if(!blocker)return {x,z};
            if(strideTime)collideVehicles(s,v,blocker,x-v.x,z-v.z,strideTime);
            return null;
        }
        first??=hit;
        x+=hit.nx*(hit.depth+1e-6);
        z+=hit.nz*(hit.depth+1e-6);
        if(Math.hypot(x-wantX,z-wantZ)>allowance+2e-6)break;
    }
    // A restored pose may already overlap a cell missed by the old point samples.
    // Permit driver input out of it only while both penetration measures improve or hold.
    const old=board.hullContact(v.x,v.z,v.angle,spec,s.bricks);
    if(old && first.depth<=old.depth+1e-8 && first.overlap<old.overlap-1e-8 &&
        !vehicleBlocker(s,v,wantX,wantZ,angle))return {x:wantX,z:wantZ};
    return null;
}
function strikeGates(s,v,angle,dx,dz){
    const board=boardOf(s);
    let hits;
    for(const gate of board.gates){
        if(s.brokenGates?.[gate.id])continue;
        const at=gateContact(gate,v.x,v.z,angle,vehicles[v.type],dx,dz);
        if(at===null)continue;
        (hits??=[]).push({at,gate});
    }
    if(!hits)return null;
    let share=1,retained=1;
    for(const {at,gate} of hits.sort((a,b)=>a.at-b.at)){
        if(at>share)break;
        const direction=Math.sign(dz*gate.c-dx*gate.s)||
            Math.sign((gate.z-v.z)*gate.c-(gate.x-v.x)*gate.s)||1;
        (s.brokenGates??={})[gate.id]={time:s.time,direction};
        s.gateRoutesChanged=true;
        emit(s,'gateBreak',gate.x,board.terrainHeight(gate.x,gate.z)+1,gate.z,angle,v.friendly,
            {gateId:gate.id,unitId:v.id});
        share=at+(share-at)*gateRetainedSpeed;
        retained*=gateRetainedSpeed;
    }
    return {share,retained};
}

function move(s,v,target,steer,dt,braking=false){
    const spec=vehicles[v.type],board=boardOf(s);
    const dx=spec.halfLength*Math.cos(v.angle),dz=spec.halfLength*Math.sin(v.angle);
    const front=board.rideHeight(v.x+dx,v.z+dz,spec),rear=board.rideHeight(v.x-dx,v.z-dz,spec);
    const forwardGrade=(front-rear)/(2*spec.halfLength);
    const mobility=effectiveMobility(v,s.rules,s);
    const power=mobility;
    let speed=mobility===0?0:driveSpeed(v.driveVelocity??v.speed,target*mobility,spec.drive,dt,braking,power,forwardGrade);
    v.driveVelocity=0;v.speed=0;v.turnSpeed=0;
    if((!speed&&!steer)||dt<=0)return;
    const radius=Math.hypot(spec.halfLength,spec.halfWidth);
    const steps=Math.max(1,Math.ceil((Math.abs(speed)+Math.abs(steer)*radius)*dt/.24));
    const yaw=steer*dt/steps;
    let distance=0,rotation=0,attempted=0,struck=false;
    for(let i=0;i<steps;i++){
        if(yaw){
            const angle=v.angle+yaw;
            const pose=contactPose(s,v,v.x,v.z,angle,Math.abs(yaw)*radius);
            if(pose){
                const hit=strikeGates(s,v,angle,pose.x-v.x,pose.z-v.z);
                if(hit){
                    speed*=hit.retained;struck=true;
                }
                v.x=pose.x;v.z=pose.z;v.angle=angle;rotation+=yaw;
            }
        }
        const stride=speed*dt/steps;
        if(!stride)continue;
        attempted+=Math.abs(stride);
        const dx=Math.cos(v.angle)*stride,dz=Math.sin(v.angle)*stride;
        if(s.scenery&&collideTown(s,v,speed,dx,dz)){speed*=.82;struck=true;}
        const pose=contactPose(s,v,v.x+dx,v.z+dz,v.angle,Math.abs(stride),dt/steps);
        if(!pose)continue;
        const tx=pose.x-v.x,tz=pose.z-v.z;
        if(tx*dx+tz*dz<=1e-12)continue;
        const hit=strikeGates(s,v,v.angle,tx,tz);
        const share=hit?.share??1;
        if(hit){
            attempted-=Math.abs(stride)*(1-share);
            speed*=hit.retained;struck=true;
        }
        distance+=Math.sign(stride)*Math.hypot(tx,tz)*share;
        v.x=hit?v.x+tx*share:pose.x;v.z=hit?v.z+tz*share:pose.z;
    }
    v.speed=distance/dt;v.turnSpeed=rotation/dt;v.travel+=distance;
    if(struck && attempted>0)v.speed=speed*Math.min(1,Math.abs(distance)/attempted);
    // Sliding along a wall consumes travel but keeps the drivetrain under load.
    v.driveVelocity=Math.abs(v.speed)>.5*Math.abs(speed)?speed:v.speed;
}
export function muzzle(v,board){
    const {pivotX,pivotZ,tipX,tipZ,tipSide=0,mount}=vehicles[v.type];
    const c=Math.cos(v.pitch),s=Math.sin(v.pitch),reach=tipX-pivotX,rise=tipZ-pivotZ;
    const radius=pivotX+reach*c-rise*s;
    return {x:v.x+mount*Math.cos(v.angle)+Math.cos(v.gun)*radius-Math.sin(v.gun)*tipSide,
        z:v.z+mount*Math.sin(v.angle)+Math.sin(v.gun)*radius+Math.cos(v.gun)*tipSide,
        y:board.terrainHeight(v.x,v.z)+pivotZ+reach*s+rise*c};
}
export function turretPivot(v,board){
    const spec=vehicles[v.type];
    return {x:v.x+spec.mount*Math.cos(v.angle),y:board.terrainHeight(v.x,v.z)+spec.pivotZ,z:v.z+spec.mount*Math.sin(v.angle)};
}
export function gunVector(v){
    return {x:Math.cos(v.gun)*Math.cos(v.pitch),z:Math.sin(v.gun)*Math.cos(v.pitch),y:Math.sin(v.pitch)};
}
export function traceAimRay(s,origin,dir,ignoreUnit=null,maxRange=220,minRange=.24){
    const board=boardOf(s);
    const len=Math.hypot(dir.x,dir.y,dir.z)||1;
    const d={x:dir.x/len,y:dir.y/len,z:dir.z/len};
    const active=[s.player,...s.allies,...s.enemies].filter(v=>v&&v.hp>0&&v!==ignoreUnit).concat(s.wrecks);
    const step=.32;
    for(let t=minRange;t<maxRange;t+=step){
        const stride=Math.min(step,maxRange-t);
        const bx=origin.x+d.x*t,by=origin.y+d.y*t,bz=origin.z+d.z*t;
        const probe={x:bx,y:by,z:bz,dx:d.x,dy:d.y,dz:d.z};
        let contact=null;
        for(const v of active){
            const hit=armorContact(v,probe,stride,board);
            if(hit && (!contact || hit.distance<contact.distance))contact=hit;
        }
        const travel=contact?.distance??stride;
        const x=bx+d.x*travel,y=by+d.y*travel,z=bz+d.z*travel,dist=t+travel;
        if(!board.inField(x,z))return {x,y,z,distance:dist,target:'air',hitUnit:null};
        if(board.inHouse(x,z) && y<board.terrainHeight(x,z)+3.65)return {x,y,z,distance:dist,target:'cover',hitUnit:null};
        if(smokeBlocks(s,x,z,y))return {x,y,z,distance:dist,target:'smoke',hitUnit:null};
        const hit=obstruction(s,x,y,z);
        if(hit)return {x,y,z,distance:dist,target:hit===true&&y<=board.terrainHeight(x,z)+.04?'ground':'cover',hitUnit:null};
        if(contact){
            const v=contact.target;
            const kind=v.destroyed!==undefined?'cover':(ignoreUnit && v.friendly!==ignoreUnit.friendly?'enemy':'ally');
            if(kind==='enemy' && ignoreUnit){
                const face=armorFace(contact,{dx:d.x,dy:d.y,dz:d.z});
                const zone=classifyHitZone(v,contact,face);
                const approach=clamp(-(d.x*contact.nx+d.y*contact.ny+d.z*contact.nz),0,1);
                const armorEval=evaluateArmorHit(v.type,ignoreUnit.type,face,approach,Math.max(0,dist-minRange),contact.part,zone,s.rules?.armorScale??1);
                return {x,y,z,distance:dist,target:kind,hitUnit:v,part:contact.part,face,zone,angleDeg:armorEval.angleDeg,penRating:armorEval.rating,penChance:armorEval.overallChance};
            }
            return {x,y,z,distance:dist,target:kind,hitUnit:v};
        }
    }
    return {x:origin.x+d.x*maxRange,y:origin.y+d.y*maxRange,z:origin.z+d.z*maxRange,distance:maxRange,target:'air',hitUnit:null};
}
export function aimPoint(s,v,maxRange=220){
    const tip=muzzle(v,boardOf(s)),d=gunVector(v);
    const origin={x:tip.x-d.x*2.8,y:tip.y-d.y*2.8,z:tip.z-d.z*2.8};
    const res=traceAimRay(s,origin,d,v,maxRange+2.8,0);
    return {...res,distance:Math.max(0,res.distance-2.8)};
}
export function solveGunAngles(s,v,targetPoint){
    const pivot=turretPivot(v,boardOf(s));
    const dx=targetPoint.x-pivot.x,dz=targetPoint.z-pivot.z,dy=targetPoint.y-pivot.y;
    const horiz=Math.hypot(dx,dz);
    const limit=.28;
    return {
        yaw:horiz>1e-5?Math.atan2(dz,dx):v.gun,
        pitch:clamp(Math.atan2(dy,Math.max(2,horiz)),-limit,limit)
    };
}
function updateBloom(s,v,prevGun,dt){
    const gunDelta=Math.atan2(Math.sin(v.gun-prevGun),Math.cos(v.gun-prevGun));
    const base=v.player||v.remote?aimBloomSpec.base:((v.friendly||s.duo)?.022:(enemyBloom[s.difficulty]??enemyBloom.normal));
    const floor=clamp(base+Math.abs(v.speed)*.0032+Math.abs(v.turnSpeed)*.018+Math.abs(gunDelta/Math.max(dt,1e-4))*.0095,base,aimBloomSpec.max);
    const cur=v.bloom??aimBloomSpec.base;
    if(cur<floor)v.bloom=Math.min(floor,cur+.11*dt);
    else v.bloom=Math.max(floor,cur-aimBloomSpec.settleRate*dt);
}
function applyRecoil(s,v,dt){
    if(!(v.recoilVel>.02)){v.recoilVel=0;return;}
    const kick=v.recoilVel*dt,x=v.x+Math.cos(v.recoilDir)*kick,z=v.z+Math.sin(v.recoilDir)*kick;
    const board=boardOf(s);
    if(!board.hullContact(x,z,v.angle,vehicles[v.type],s.bricks) && !vehicleBlocker(s,v,x,z,v.angle)){
        const hit=strikeGates(s,v,v.angle,x-v.x,z-v.z);
        const share=hit?.share??1;
        if(hit){
            v.speed*=hit.retained;v.driveVelocity=(v.driveVelocity??0)*hit.retained;
            v.recoilVel*=hit.retained;
        }
        v.x=hit?v.x+(x-v.x)*share:x;v.z=hit?v.z+(z-v.z)*share:z;
        v.travel+=kick*share*Math.cos(v.recoilDir-v.angle);
    }
    v.recoilVel*=Math.exp(-8.5*dt);
    if(v.recoilVel<=.02)v.recoilVel=0;
}
function shoot(s,v){
    const tip=muzzle(v,boardOf(s));
    const spread=v.bloom??(v.friendly?.004:.012);
    const yawOff=(random(s)+random(s)-1)*spread;
    const pitchOff=(random(s)+random(s)-1)*spread*.85;
    const shotYaw=v.gun+yawOff;
    const shotPitch=clamp(v.pitch+pitchOff,-.45,.45);
    const cp=Math.cos(shotPitch),d={x:Math.cos(shotYaw)*cp,z:Math.sin(shotYaw)*cp,y:Math.sin(shotPitch)};
    const standard=v.friendly||s.duo;
    const speed=standard?ballisticSpec.friendlySpeed:ballisticSpec.enemySpeed;
    const gravity=standard?ballisticSpec.friendlyGravity:ballisticSpec.enemyGravity;
    const shell={id:s.id++,x:tip.x-d.x*2.8,y:tip.y-d.y*2.8,z:tip.z-d.z*2.8,
        dx:d.x,dy:d.y,dz:d.z,speed,gravity,ballistic:true,player:v.player,friendly:v.friendly,shooterId:v.id,shooterType:v.type,traveled:0,age:0,visible:false};
    if(v.remote)shell.remote=true;
    s.shells.push(shell);
    v.fired=s.time;
    v.recoilVel=vehicles[v.type].recoil??1.45;
    v.recoilDir=v.gun+Math.PI;
    v.bloom=clamp((v.bloom??aimBloomSpec.base)+.042,aimBloomSpec.base,aimBloomSpec.max);
    spendRound(v,vehicles[v.type].weapon);
    if(v.player)recordShot(s.report);
    emit(s,'fire',tip.x,tip.y,tip.z,v.gun,v.friendly,{shotId:shell.id,shooterId:v.id,playerShot:v.player,vehicleType:v.type});
    trace(s,shell,2.8);shell.visible=true;
}
function obstruction(s,x,y,z){
    const board=boardOf(s);
    const b=board.brickAt(s,x,z),h=board.terrainHeight(x,z);
    if(b && y<h+(b.hp===2?1.38:.77))return b;
    return y<=h+.04 || board.solidAtHeight(x,z,y-h) ? true:null;
}
function visible(s,v,target){
    const board=boardOf(s);
    const from=muzzle(v,board),dir=gunVector(v);
    from.x-=2.8*dir.x;from.y-=2.8*dir.y;from.z-=2.8*dir.z;
    const to=board.terrainHeight(target.x,target.z)+1.65,d=distance(from,target);
    for(let advance=.24;advance<d;advance+=.24){
        const u=advance/d,x=from.x+(target.x-from.x)*u,z=from.z+(target.z-from.z)*u;
        const y=from.y+(to-from.y)*u;
        if(obstruction(s,x,y,z) || (board.inHouse(x,z) && y<board.terrainHeight(x,z)+3.65))return false;
        if(smokeBlocks(s,x,z,y))return false;
        if(s.wrecks.some(w=>Math.hypot(x-w.x,z-w.z)<2 && y<board.terrainHeight(w.x,w.z)+2.8))return false;
    }
    return true;
}
function computer(s,v,opponents,mates,dt,objectiveMode=null){
    if(v.disabledUntil>s.time){move(s,v,0,0,dt,true);return;}
    const board=boardOf(s);
    const prevGun=v.gun;
    const spec=vehicles[v.type];
    const hostile=!v.friendly&&!s.duo;
    const diff=specOf(hostile?s.difficulty:'normal');
    // The friendly motor pool keeps its own tempo so a harder enemy tier is not cancelled out.
    const tempo=v.friendly?1:diff.tempo;
    const choices=opponents.filter(t=>t.hp>0).sort((a,b)=>distance(v,a)-distance(v,b));
    if(!choices.length&&!objectiveMode&&!v.order){
        if(v.ai){
            if(v.ai.mode==='support'||v.ai.mode==='capture'){
                v.ai.mode='patrol';v.ai.parking=null;v.ai.nextParking=0;
                v.route=[];v.nextRoute=0;
            }
            v.ai.lockId=null;
            delete v.ai.lane;
            delete v.ai.yieldSince;
        }
        move(s,v,0,0,dt,true);updateBloom(s,v,prevGun,dt);return;
    }
    const seenOnes=choices.filter(t=>distance(v,t)<diff.sightRange && visible(s,v,t));
    const orderedTarget=v.order?.kind==='attack'?seenOnes.find(t=>t.id===v.order.targetId):null;
    const seen=hostile
        ?chooseTarget(s,v,seenOnes,diff)
        :(orderedTarget??seenOnes[0]??null);
    const destination=v.order?orderDestination(s,v,orderedTarget,seen)
        :decideMovement(s,v,seen,mates,visible,objectiveMode);
    if(v.ai)v.ai.lockId=seen?seen.id:null;
    let pace=0,steer=0;
    const aligning=v.order?.kind==='hold'&&Number.isFinite(v.order.facing);
    if(aligning){
        const rate=driveSpec.playerSteer*spec.mobility*effectiveMobility(v,s.rules,s);
        if(dt>0)steer=(turn(v.angle,v.order.facing,rate*dt)-v.angle)/dt;
    }else if(s.time<v.backUpUntil){
        if(hostile&&v.ai)delete v.ai.lane;
        pace=v.pullClearUntil>s.time?3:-spec.drive.reverseKmh/3.6;
    }else if(destination){
        if(s.time>=v.nextRoute || v.targetId!==destination.id){
            v.route=findRoute(s,v,destination);v.targetId=destination.id;v.nextRoute=s.time+1.6+(v.id%5)*.22;
            if(hostile&&v.ai)delete v.ai.lane;
        }
        while(v.route.length && distance(v,v.route[0])<1.1)v.route.shift();
        const next=v.route[0];
        const mob=effectiveMobility(v,s.rules,s);
        if(next&&mob>0&&!(hostile&&mates.length&&yieldOnRoute(s,v,mates))){
            const reversing=v.order?.kind==='reverse';
            const desired=Math.atan2(next.z-v.z,next.x-v.x)+(reversing?Math.PI:0);
            const a=turn(v.angle,desired,driveSpec.playerSteer*spec.mobility*mob*dt);
            steer=(a-v.angle)/dt;
            const top=(reversing?spec.drive.reverseKmh:spec.drive.forwardKmh)/3.6;
            const brake=top/stoppingTime(spec.drive);
            const remaining=Math.max(0,distance(v,destination)-1);
            pace=Math.min(top,Math.sqrt(2*brake*remaining))*Math.max(0,Math.cos(desired-v.angle));
            if(reversing)pace=-pace;
        }
    }else if(hostile&&v.ai){
        delete v.ai.lane;
        delete v.ai.yieldSince;
    }
    move(s,v,pace,steer,dt,true);
    const tryingToMove=pace>.6||(pace<-.6&&v.order?.kind==='reverse'&&s.time>=v.backUpUntil);
    const stuck=!aligning&&(tryingToMove||Math.abs(steer)>.3)&&Math.abs(v.speed)<1e-5&&Math.abs(v.turnSpeed)<1e-5;
    v.blockedFor=stuck?v.blockedFor+dt:0;
    if(v.blockedFor>.42){
        v.backUpUntil=s.time+.8;v.nextRoute=0;v.blockedFor=0;
        if(v.order?.kind==='reverse')v.pullClearUntil=v.backUpUntil;
    }
    const focus=seen||(!v.order&&v.ai?.lastSeen);
    // A focused tier leads a moving target by the shell flight time.
    const aim=focus&&hostile&&diff.lead>0
        ?leadPoint(v,focus,diff,ballisticSpec.enemySpeed,dt)
        :(focus?{x:focus.x,z:focus.z}:null);
    const yaw=aim?Math.atan2(aim.z-v.z,aim.x-v.x):v.angle;
    v.gun=turn(v.gun,yaw,1.38*tempo*turretRateScale(v)*dt);
    updateBloom(s,v,prevGun,dt);
    if(seen){
        const range=Math.hypot(aim.x-v.x,aim.z-v.z);
        const flightT=range/(v.friendly?ballisticSpec.friendlySpeed:ballisticSpec.enemySpeed);
        const g=v.friendly?ballisticSpec.friendlyGravity:ballisticSpec.enemyGravity;
        const height=board.terrainHeight(aim.x,aim.z)+1.55+.5*g*flightT*flightT-board.terrainHeight(v.x,v.z)-spec.tipZ;
        v.pitch=clamp(Math.atan2(height,Math.max(2,range-1.6)),-.28,.28);
        const aimCos=hostile?diff.aimCos:.995;
        // Guns that share a target wait their turn instead of firing into the same moment.
        const clash=hostile&&diff.stagger>0&&s.enemies.some(m=>m!==v&&m.hp>0&&
            m.ai?.lockId===v.ai?.lockId&&m.fired>=s.time-diff.stagger);
        if(v.cooldown===0 && s.time>=v.nextShotAt && !clash && Math.cos(yaw-v.gun)>aimCos){
            if(s.rules.friendlyFire&&mates.length&&aimPoint(s,v,range).target==='ally')return;
            shoot(s,v);
            const reaction=spec.weapon.burst && v.burstCount>0?0:(.32+random(s)*.42)/tempo;
            v.nextShotAt=s.time+reaction;
        }
    }else v.pitch=0;
}
function armorContact(v,b,stride,board){
    const spec=vehicles[v.type],dx=b.x-v.x,dz=b.z-v.z;
    const length=spec.halfLength+.17,width=spec.halfWidth+.14,radius=spec.halfWidth+.08;
    const bound=length+width+stride;
    if(Math.abs(dx)>bound || Math.abs(dz)>bound)return null;
    const c=Math.cos(v.angle),a=Math.sin(v.angle),u=dx*c+dz*a,w=-dx*a+dz*c;
    const du=b.dx*c+b.dz*a,dw=-b.dx*a+b.dz*c,h=b.y-board.terrainHeight(v.x,v.z);
    const inHull=(u,w)=>Math.abs(u)<=length && Math.abs(w)<=width;
    const inTurret=(u,w)=>u*u+w*w<=radius*radius;
    if(h>.06 && ((h<spec.upperHull && Math.abs(u)<length && Math.abs(w)<width) ||
        (h<spec.top && u*u+w*w<radius*radius))){
        return {target:v,part:h>spec.upperHull?'turret':'hull',distance:0,nx:0,ny:0,nz:0,lu:u,lw:w,lh:h};
    }
    let first=null;
    function face(t,nx,ny,nz,part='hull'){
        if(t>=0 && t<=stride && (!first || t<first.distance)){
            first={target:v,part,distance:t,nx:c*nx-a*nz,ny,nz:a*nx+c*nz,lu:u+du*t,lw:w+dw*t,lh:h+b.dy*t};
        }
    }
    function side(origin,delta,extent,other,otherDelta,otherExtent,along){
        if(!delta)return;
        const sign=-Math.sign(delta),t=(sign*extent-origin)/delta,y=h+b.dy*t;
        if(y>=.06 && y<=spec.upperHull && Math.abs(other+otherDelta*t)<=otherExtent){
            face(t,along?sign:0,0,along?0:sign);
        }
    }
    side(u,du,length,w,dw,width,true);
    side(w,dw,width,u,du,length,false);
    if(b.dy<0){
        const hull=(spec.upperHull-h)/b.dy,roof=(spec.top-h)/b.dy;
        if(inHull(u+du*hull,w+dw*hull))face(hull,0,1,0);
        if(inTurret(u+du*roof,w+dw*roof))face(roof,0,1,0,'turret');
    }else if(b.dy>0){
        const floor=(.06-h)/b.dy;
        if(inHull(u+du*floor,w+dw*floor))face(floor,0,-1,0);
    }
    const speed2=du*du+dw*dw,radial=u*du+w*dw;
    const disc=radial*radial-speed2*(u*u+w*w-radius*radius);
    if(speed2>0 && disc>=0){
        const t=(-radial-Math.sqrt(disc))/speed2,y=h+b.dy*t;
        if(y>=spec.upperHull && y<=spec.top)face(t,(u+du*t)/radius,0,(w+dw*t)/radius,'turret');
    }
    return first;
}
function armorFace(contact,shell){
    const {target,part}=contact;
    let {nx,ny,nz}=contact;
    if(!nx && !ny && !nz){
        nx=-shell.dx;ny=-shell.dy;nz=-shell.dz;
        if(!nx && !ny && !nz)return 'inside';
    }
    const yaw=part==='turret'?target.gun:target.angle,c=Math.cos(yaw),a=Math.sin(yaw);
    const forward=nx*c+nz*a,right=nz*c-nx*a;
    if(Math.abs(ny)>Math.max(Math.abs(forward),Math.abs(right)))return ny>0?'top':'bottom';
    if(Math.abs(right)>Math.abs(forward))return right>0?'right':'left';
    return forward>=0?'front':'rear';
}
function killScoreFor(rules,target,friendly,player){
    if(!rules.respawn)return friendly&&player?rules.scoreKill:0;
    const respawned=(target.lives??0)>0;
    if(friendly){
        if(player)return respawned?rules.scoreRespawnKill:rules.scoreKill;
        return respawned?(rules.scoreAiRespawnKill??rules.scoreRespawnKill):(rules.scoreAiKill??rules.scoreKill);
    }
    if(target.player)return respawned?(rules.scorePlayerRespawnDeath??rules.scoreRespawnKill):(rules.scorePlayerDeath??rules.scoreKill);
    return respawned?(rules.scoreAiRespawnKill??rules.scoreRespawnKill):(rules.scoreAiKill??rules.scoreKill);
}
function playerFocusedTarget(s,target,windowSec){
    if(target.lastPlayerHitAt!==undefined&&target.lastPlayerHitAt!==null&&(s.time-target.lastPlayerHitAt)<=windowSec)return true;
    return [s.player,...(s.allies??[])].some(a=>a?.hp>0&&a.order?.kind==='attack'&&a.order.targetId===target.id);
}
// Scripted losses leave the same stationary hull without awarding a gun kill.
export function leaveWreck(s,v,detonated=false,wreckAngle=v.angle,holdUntil=0){
    s.wrecks.push({...v,destroyed:s.time,speed:0,turnSpeed:0,recoilVel:0,
        detonated:Boolean(detonated),wreckAngle,holdUntil});
}
/** Retire a destroyed tank: score it, leave the wreck and book the return trip. */
function destroyVehicle(s,v,friendly,player,detonated=false,wreckAngle=v.angle,points=0,assistPoints=0){
    const rules=s.rules??getBattleMode(defaultBattleMode);
    leaveWreck(s,v,detonated,wreckAngle,rules.respawn&&v.player?s.time+rules.respawnDelay:0);
    if(rules.respawn){
        s.respawns.push({type:v.type,friendly:v.friendly,player:v.player,at:s.time+rules.respawnDelay,
            lives:(v.lives??0)+1,x:v.x,z:v.z});
        if(v.player)s.playerRespawnAt=s.time+rules.respawnDelay;
    }
    if(friendly===v.friendly)return;
    if(friendly){s.defeated++;s.score+=points+assistPoints;}
    else if(rules.respawn||s.duo)s.enemyScore+=points;
    recordKill(s.report,{player,friendly,targetId:v.id,
        distance:Math.hypot(v.x-s.player.x,v.z-s.player.z),time:s.time});
}
function expireShell(s,b){
    // A ricochet off an opponent already has a report entry.
    if(b.player&&(b.bouncedOff===undefined||b.friendlyBounce))recordImpact(s.report,{kind:'miss',playerShot:true});
    b.spent=true;
}
function hitShell(s,b,stride,targets){
    const board=boardOf(s);
    let contact=null;
    for(const v of targets){
        if(v.id===b.shooterId || v.id===b.bouncedOff || (v.hp<=0 && v.destroyed===undefined))continue;
        const hit=armorContact(v,b,stride,board);
        if(hit && (!contact || hit.distance<contact.distance))contact=hit;
    }
    const travel=contact?.distance??stride;
    b.x+=b.dx*travel;b.y+=b.dy*travel;b.z+=b.dz*travel;
    b.traveled=(b.traveled??0)+travel;
    const {x,y,z}=b;
    const impact=(kind,details={})=>{
        const event=emit(s,kind,x,y,z,Math.atan2(-b.dz,-b.dx),b.friendly,{shotId:b.id,playerShot:b.player,shooterId:b.shooterId,shooterType:b.shooterType,...details});
        recordImpact(s.report,event);
        return event;
    };
    if(!board.inField(x,z)){expireShell(s,b);return;}
    if(board.inHouse(x,z) && y<board.terrainHeight(x,z)+3.65){
        impact('stone');b.spent=true;return;
    }
    const hit=obstruction(s,x,y,z);
    if(hit){
        if(hit!==true){hit.hp--;if(hit.hp===0 && b.player&&!s.duo)s.score+=10;}
        if(hit===true)impact(y<=board.terrainHeight(x,z)+.04?'earth':'stone');
        else impact('brick',{hp:hit.hp});
        b.spent=true;return;
    }
    if(!contact)return;
    const {target:v,part,nx,ny,nz}=contact;
    const face=armorFace(contact,b);
    const zone=classifyHitZone(v,contact,face);
    const rawApproach=-(b.dx*nx+b.dy*ny+b.dz*nz);
    const approach=clamp(rawApproach,0,1);
    const evalRes=evaluateArmorHit(v.type,b.shooterType,face,approach,b.traveled,part,zone,s.rules?.armorScale??1);
    const armor={targetType:v.type,targetId:v.id,targetPlayer:v.player,part,face,zone,angleDeg:evalRes.angleDeg,effectiveArmor:Math.round(evalRes.effectiveArmor)};
    const friendlyFire=v.destroyed===undefined&&b.friendly===v.friendly;
    if(friendlyFire){
        armor.friendlyFire=true;
        if(b.bouncedOff!==undefined)armor.afterRicochet=true;
    }
    if(v.destroyed!==undefined || v.invulnerable>0){
        impact('glance',{...armor,damage:0,wreck:v.destroyed!==undefined});b.spent=true;return;
    }
    if(b.bouncedOff===undefined && (nx||ny||nz) && evalRes.ricochetChance>0 && random(s)<evalRes.ricochetChance){
        const dx=b.dx+2*rawApproach*nx,dy=b.dy+2*rawApproach*ny,dz=b.dz+2*rawApproach*nz;
        impact('ricochet',{...armor,damage:0,outX:dx,outY:dy,outZ:dz});
        if(friendlyFire)b.friendlyBounce=true;
        b.bouncedOff=v.id;b.dx=dx;b.dy=dy;b.dz=dz;
        return stride-travel;
    }
    if((nx||ny||nz) && evalRes.penChance<1 && random(s)>=evalRes.penChance){
        impact('nonpen',{...armor,damage:0,hp:v.hp,maxHp:v.maxHp});
        b.spent=true;return;
    }
    const zSpec=zoneSpec[zone];
    const rules=s.rules??getBattleMode(defaultBattleMode);
    const weapon=vehicles[b.shooterType]?.weapon;
    const focusWindow=rules.playerFocusWindow??8;
    const playerInvolved=Boolean(b.player||v.player||b.remote||v.remote);
    const focused=!s.duo&&!playerInvolved&&b.friendly&&!v.friendly&&playerFocusedTarget(s,v,focusWindow);
    const aiVsAi=!playerInvolved&&!focused;
    const damageScale=aiVsAi
        ?(rules.aiVsAiDamageScale??1)
        :(v.player&&(!b.friendly||friendlyFire)?(rules.enemyOnPlayerDamageScale??1):1);
    const loss=(zSpec?.damage??damageByFace[face])*(weapon?.damage??1)*damageScale;
    const normalDamage=aiVsAi&&damageScale<1
        ?Math.max(.125,Math.round(loss*8)/8)
        :Math.max(.25,Math.round(loss*4)/4);
    let damage=Math.min(v.hp,normalDamage*(friendlyFire?rules.friendlyFireScale:1));
    const allowDetonate=!aiVsAi||rules.aiVsAiDetonate!==false;
    // Only a vehicle already at quarter health (and not pure AI crossfire unless enabled) can suffer an ammunition cook-off.
    const detonated=allowDetonate&&v.hp<=v.maxHp*.25&&!weapon?.burst&&rules.detonationChance>0
        &&random(s)<rules.detonationChance*(detonationZoneScale[zone]??1);
    if(detonated)damage=v.hp;
    v.hp-=damage;v.hit=s.time;
    if(!friendlyFire&&b.player&&damage>0)v.lastPlayerHitAt=s.time;
    let moduleHit=null;
    if(v.hp>0 && zSpec?.module){
        moduleHit=zSpec.module;
        if(moduleHit==='tracks')v.trackTimer=Math.max(v.trackTimer??0,rules.immobilize?rules.immobilizeTime:zSpec.duration);
        else if(moduleHit==='engine'||moduleHit==='transmission')v.engineTimer=Math.max(v.engineTimer??0,zSpec.duration);
        else if(moduleHit==='turret')v.turretTimer=Math.max(v.turretTimer??0,zSpec.duration);
    }
    if(!friendlyFire&&damage>0)noteHit(s.report,v.id,{player:b.player,friendly:b.friendly,time:s.time});
    const kill=!friendlyFire&&v.hp===0;
    const points=kill?(s.duo?rules.scoreKill:killScoreFor(rules,v,b.friendly,b.player)):0;
    const assisted=kill&&b.friendly&&!b.player&&rules.respawn&&v.lastPlayerHitAt!==undefined&&(s.time-v.lastPlayerHitAt)<=focusWindow;
    const assistPoints=assisted?(rules.scoreAssist??0):0;
    if(v.hp===0)destroyVehicle(s,v,b.friendly,b.player,detonated,Math.atan2(-b.dz,-b.dx),points,assistPoints);
    impact(v.hp===0?(detonated?'detonate':'wreck'):'hit',{...armor,damage,hp:v.hp,maxHp:v.maxHp,moduleHit,points,assistPoints,detonate:detonated});
    b.spent=true;
}
function applyShellGravity(b,dt){
    const speed=b.speed??(b.friendly?ballisticSpec.friendlySpeed:ballisticSpec.enemySpeed);
    const vx=b.dx*speed,vy=b.dy*speed-(b.gravity??0)*dt,vz=b.dz*speed;
    b.speed=Math.hypot(vx,vy,vz)||1;
    b.dx=vx/b.speed;b.dy=vy/b.speed;b.dz=vz/b.speed;
}
function trace(s,b,stride){
    const n=Math.ceil(stride/.32);
    const targets=s.rules.friendlyFire?[s.player,...s.allies,...s.enemies]:
        b.friendly?[...s.enemies]:[s.player,...s.allies];
    targets.push(...s.wrecks);
    for(let i=0;i<n && !b.spent;i++){
        const afterBounce=hitShell(s,b,stride/n,targets);
        if(afterBounce>0)hitShell(s,b,afterBounce,targets);
    }
}
function cycle(s,p,dt){
    const finishingReload=p.refilling;
    if(tickWeapon(p,vehicles[p.type].weapon,dt) && finishingReload){
        if(p.player)emit(s,'loaded',p.x,0,p.z,p.angle,true);
        else if(p.remote)emit(s,'loaded',p.x,0,p.z,p.angle,p.friendly,{unitId:p.id});
    }
    p.invulnerable=Math.max(0,p.invulnerable-dt);
    p.trackTimer=Math.max(0,(p.trackTimer??0)-dt);
    p.engineTimer=Math.max(0,(p.engineTimer??0)-dt);
    p.turretTimer=Math.max(0,(p.turretTimer??0)-dt);
}
/** Pick the friendly or enemy start line that keeps a returning vehicle furthest from the enemy. */
function respawnSite(s,friendly){
    const board=boardOf(s),slots=spawnSlots(getMap(s.map).board);
    const pool=s.spawnSides?.[friendly?'friendly':'enemy']==='west'?slots.west:slots.east;
    const hostiles=friendly?s.enemies.filter(v=>v.hp>0):[s.player,...s.allies].filter(v=>v.hp>0);
    const occupied=[s.player,...s.allies,...s.enemies].filter(v=>v.hp>0).concat(s.wrecks);
    let best=null,bestScore=-Infinity;
    for(const slot of pool){
        if(board.hullContact(slot.x,slot.z,slot.angle,spawnHull,s.bricks))continue;
        let nearest=1e6;
        for(const h of hostiles)nearest=Math.min(nearest,Math.hypot(h.x-slot.x,h.z-slot.z));
        if(occupied.some(v=>distance(v,slot)<7))continue;
        const score=nearest;
        if(score>bestScore){bestScore=score;best=slot;}
    }
    return best;
}
/** Return lost friendly vehicles eligible for per-wave revival. */
export function lostMissionUnits(s){
    if(!s?.rules?.waveRevive||!s.mission)return [];
    return s.allies.filter(v=>v.hp<=0);
}
/** Return true if a lost friendly vehicle (or any, when unitId is null) can be revived this wave. */
export function canReviveUnit(s,unitId=null){
    if(s?.mode!=='playing'||!s.rules?.waveRevive||!s.mission||!(s.mission.revivesLeft>0))return false;
    const lost=lostMissionUnits(s);
    if(!lost.length)return false;
    return unitId===null?true:lost.some(v=>v.id===unitId);
}
/** Return the highest-cost lost friendly vehicle as the default revival pick. */
export function defaultReviveUnit(s){
    const lost=lostMissionUnits(s);
    if(!lost.length)return null;
    return lost.reduce((best,v)=>{
        const diff=vehicles[v.type].cost-vehicles[best.type].cost;
        return diff>0||(diff===0&&v.id<best.id)?v:best;
    });
}
function reviveMissionUnit(s,unitId){
    const targetId=unitId===true||unitId===null?defaultReviveUnit(s)?.id:unitId;
    if(!canReviveUnit(s,targetId))return false;
    const idx=s.allies.findIndex(v=>v.id===targetId&&v.hp<=0);
    if(idx<0)return false;
    const [dead]=s.allies.splice(idx,1);
    s.mission.revivesLeft--;
    s.mission.reviveAt=null;
    s.respawns.push({type:dead.type,friendly:true,player:false,at:s.time,
        lives:(dead.lives??0)+1,fullArmor:true,revived:true});
    return true;
}
function updateMissionRevive(s){
    const m=s.mission;
    if(!s.rules?.waveRevive||!m)return;
    if(!(m.revivesLeft>0)||!lostMissionUnits(s).length){
        m.reviveAt=null;
        return;
    }
    const delay=s.rules.waveReviveDelay??20;
    if(m.reviveAt===null||m.reviveAt===undefined)m.reviveAt=s.time+delay;
    else if(s.time>=m.reviveAt)reviveMissionUnit(s,true);
}
/** Bring every vehicle whose delay has elapsed back onto the field with a fresh id. */
function processRespawns(s){
    for(let i=0;i<s.respawns.length;){
        const record=s.respawns[i];
        const side=record.friendly?'friendly':'enemy';
        const team=record.friendly?[s.player,...s.allies]:s.enemies;
        if(s.time<record.at || team.filter(v=>v.hp>0).length>=s.roster[side].length){i++;continue;}
        const site=respawnSite(s,record.friendly);
        if(!site){i++;continue;}
        s.respawns.splice(i,1);
        const v=tank(s.id++,record.type,site,record.friendly,record.player);
        if(!record.fullArmor)v.hp=Math.min(v.maxHp,Math.max(s.rules.respawnArmorMin,v.maxHp*s.rules.respawnArmor));
        v.lives=record.lives;
        v.invulnerable=record.player?1.2:0;
        v.nextShotAt=s.time+2.5+random(s)*1.5;
        if(record.friendly){
            if(record.player){s.player=v;s.playerRespawnAt=0;}
            else s.allies.push(v);
        }else s.enemies.push(v);
        emit(s,'respawn',v.x,0,v.z,v.angle,v.friendly,{targetId:v.id,vehicleType:v.type,playerShot:false,respawnPlayer:record.player,revived:Boolean(record.revived)});
    }
}
// Field repair clears component faults. Only a supply case restores armor during play.
function finishRepair(s){
    const p=[s.player,...s.allies].find(v=>v.id===(s.skills.repair.unitId??s.player.id));
    if(!p||p.hp<=0)return;
    p.trackTimer=0;p.engineTimer=0;p.turretTimer=0;
    emit(s,'repair-done',p.x,0,p.z,p.angle,true,{unitId:p.id,heal:0,hp:p.hp,maxHp:p.maxHp});
}
/** Use one of the commander skills. Returns false when the skill is still cooling down. */
export function castSkill(s,id){
    if(!s.rules?.skills)return false;
    const spec=skillSpec[id];
    if(!spec||!skillReady(s,id))return false;
    const p=s.player;
    if(p.hp<=0)return false;
    if(id==='smoke'){
        const dir={x:Math.cos(p.gun),z:Math.sin(p.gun)};
        let x=p.x+dir.x*spec.castDistance,z=p.z+dir.z*spec.castDistance;
        if(solid(s,x,z)){x=p.x;z=p.z;}
        s.smokes.push({x,z,radius:spec.radius,height:spec.height,until:s.time+spec.duration});
        s.skills.smoke.readyAt=s.time+spec.cooldown;
        emit(s,'smoke',x,0,z,p.gun,true,{radius:spec.radius,duration:spec.duration});
    }else if(id==='repair'){
        s.skills.repair.readyAt=s.time+spec.cooldown;
        s.skills.repair.until=s.time+spec.duration;
        s.skills.repair.unitId=p.id;
        emit(s,'repair-start',p.x,0,p.z,p.angle,true,{duration:spec.duration});
    }else return false;
    return true;
}
function reinforceMission(s,wave){
    const types=s.mission.lineups[wave-1];
    for(const type of types){
        s.respawns.push({type,friendly:false,player:false,at:s.time,lives:0,fullArmor:true});
    }
    s.initialEnemies+=types.length;
    processRespawns(s);
    emit(s,'wave',0,0,0,0,false,{index:wave,count:types.length});
}
function driveTank(s,p,input,dt,previousDriver){
    if(input.reload && canRefill(p)){
        startReload(p,vehicles[p.type].weapon);
    }
    if(input.skill)castSkill(s,input.skill);
    const previous=p.angle,prevGun=p.gun,drive=clamp(input.drive||0,-1,1);
    const mobility=effectiveMobility(p,s.rules,s);
    const spec=vehicles[p.type];
    move(s,p,drive*(drive<0?spec.drive.reverseKmh:spec.drive.forwardKmh)/3.6,
        clamp(input.steer||0,-1,1)*driveSpec.playerSteer*spec.mobility*mobility,dt);
    if(p===previousDriver&&Number.isFinite(input.yaw))p.gun=turn(p.gun,input.yaw,driveSpec.playerTurret*turretRateScale(p)*dt);
    else p.gun+=p.angle-previous;
    const pitchLimit=.28;
    if(p===previousDriver)p.pitch=clamp(input.pitch??p.pitch,-pitchLimit,pitchLimit);
    updateBloom(s,p,prevGun,dt);
    if(!s.rules.freeDrive && input.fire && p.ammo>0 && p.cooldown===0)shoot(s,p);
}

export function stepGame(s,input={},dt=1/60,guestInput={}){
    if(s.mode!=='playing')return;
    const firstEvent=s.events.length;
    if(s.gateRoutesChanged){
        for(const unit of [s.player,...s.allies,...s.enemies])unit.nextRoute=0;
        delete s.gateRoutesChanged;
    }
    s.time+=dt;
    s.wrecks=s.wrecks.filter(v=>s.time-v.destroyed<wreckLife||(v.holdUntil??0)>s.time);
    if(input.orders)for(const order of input.orders)applyOrder(s,order);
    const previousDriver=s.player;
    if(input.takeControl!==undefined)takeControl(s,input.takeControl);
    if(input.revive!==undefined)reviveMissionUnit(s,input.revive);
    updateMissionRevive(s);
    if(s.respawns.length)processRespawns(s);
    // Reinforcements and the capture point settle before the guns, so the score line is fresh.
    updateWaves(s,dt,{
        emit:(kind,details)=>emit(s,kind,details.x??0,0,details.z??0,0,false,details),
        random:()=>randomFx(s),
        maxField:s.roster.enemy.length
    });
    const p=s.player,friends=[p,...s.allies];
    if(s.hullContacts?.length)releaseContacts(s,[...friends,...s.enemies]);
    for(const v of [...friends,...s.enemies])if(v.hp>0)cycle(s,v,dt);
    // Remember where every tank stood, so a gunner can lead a moving target.
    for(const v of [...friends,...s.enemies])if(v.hp>0){v.px=v.x;v.pz=v.z;}
    if(typeof input.scoped==='boolean' && s.recon){
        s.recon.playerRange=input.scoped && p.hp>0?reconSpec.playerZoomRange:reconSpec.playerRange;
    }
    updateRecon(s,dt,visible,(kind,target,spotted)=>{
        emit(s,kind,target.x,0,target.z,target.angle,false,{spottedId:target.id,spotted});
    });
    updateSkills(s,dt,{
        onRepair:()=>finishRepair(s)
    });
    updateObjective(s,dt,{
        emit:(kind,details)=>emit(s,kind,0,0,0,0,false,details)
    });
    if(p.hp>0&&!input.commander)driveTank(s,p,input,dt,previousDriver);
    const remote=s.duo?.guest;
    if(remote?.hp>0)driveTank(s,remote,guestInput,dt,remote);
    if(s.rules.freeDrive)return;
    const crews=input.commander?friends:s.allies;
    const friendlyRunner=chooseObjectiveRunner(s,crews);
    const friendlySupport=chooseObjectiveSupport(s,friendlyRunner,crews);
    for(const v of crews)if(v.hp>0&&v!==remote){
        const role=v===friendlyRunner?'capture':v===friendlySupport?'support':null;
        computer(s,v,s.enemies,friends.filter(m=>m!==v&&m.hp>0),dt,role);
    }
    const runner=chooseObjectiveRunner(s);
    const support=chooseObjectiveSupport(s,runner);
    for(const v of s.enemies)if(v.hp>0&&v!==remote){
        const role=v===runner||s.rules.defend?'capture':v===support?'support':null;
        computer(s,v,friends,s.enemies.filter(m=>m!==v&&m.hp>0),dt,role);
    }
    const units=[...friends,...s.enemies];
    for(const v of units)if(v.hp>0)applyRecoil(s,v,dt);
    if(s.pickups)updatePickups(s,units,spawnHull,random);
    for(const b of s.shells){
        b.age+=dt;
        if(b.ballistic){
            // Sweep at the midpoint velocity to match the sight's ½gt² drop.
            // A ricochet changes the direction used for the second half-step.
            applyShellGravity(b,dt*.5);
            trace(s,b,b.speed*dt);
            if(!b.spent)applyShellGravity(b,dt*.5);
        }else trace(s,b,(b.friendly?61:29)*dt);
        if(!b.spent&&b.age>=4.6)expireShell(s,b);
    }
    s.shells=s.shells.filter(b=>!b.spent);
    s.enemies=s.enemies.filter(v=>v.hp>0);
    if(s.scenery)stepDestruction(s,dt,firstEvent);
    if(s.rules?.respawn){
        // The respawn match never ends by elimination; it ends when a team reaches the score goal.
        if(s.score>=s.rules.scoreTarget){s.mode='won';return;}
        if(s.enemyScore>=s.rules.scoreTarget){s.mode='lost';return;}
        return;
    }
    if(s.mission){
        updateMission(s,friends,dt,wave=>reinforceMission(s,wave),recovery=>{
            s.report.team.waveRecovery+=recovery.heal;
            emit(s,'wave-recovery',0,0,0,0,true,recovery);
        });
        if(s.mode!=='playing')return;
    }
    if(s.duo){
        // Both seats survive the loss of a hull. In co-op never take over the other driver's tank.
        const anyFriend=friends.some(v=>v.hp>0);
        if(!anyFriend||!s.enemies.length){
            s.mode=!anyFriend?(s.enemies.length?'lost':'draw'):'won';
            return;
        }
        if(p.hp<=0){
            const next=s.allies.find(v=>v.hp>0&&v!==remote);
            if(next)takeControl(s,next.id);
        }
        if(remote.hp<=0){
            const next=(remote.friendly?s.allies:s.enemies).find(v=>v.hp>0);
            if(next){
                remote.remote=false;
                next.remote=true;
                delete next.ai;
                s.duo.guest=next;
            }
        }
        return;
    }
    if(!s.mission&&!s.enemies.length){s.mode=friends.some(v=>v.hp>0)?'won':'draw';return;}
    if(p.hp<=0){
        const nextIdx=s.allies.findIndex(v=>v.hp>0);
        if(nextIdx<0){s.mode='lost';return;}
        const next=s.allies[nextIdx];
        takeControl(s,next.id,Boolean(input.commander));
        emit(s,'handover',s.player.x,0,s.player.z);
    }
}
