import {boardOf,defaultMap,getMap} from './orchard-maps.mjs';
import {findRoute} from './orchard-path.mjs';
import {decideMovement} from './orchard-ai.mjs';
import {defaultBattleMode,detonationZoneScale,getBattleMode,normalizeScoreTarget} from './orchard-modes.mjs';
import vehicles from './orchard-vehicles.json' with {type:'json'};

const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export const turn=(angle,target,step)=>angle+clamp(Math.atan2(Math.sin(target-angle),Math.cos(target-angle)),-step,step);
export const wreckLife=5;
export const defaultDifficulty='hard';
const enemyTempo=Object.freeze({easy:.72,normal:1,hard:1.28});
const enemyBloom=Object.freeze({easy:.052,normal:.035,hard:.023});
export const aimBloomSpec=Object.freeze({base:.0062,max:.086,settleRate:.036});
export const driveSpec=Object.freeze({playerForward:8.8,playerReverse:5.5,playerSteer:1.65,playerTurret:3.6,aiForward:4.5,aiReverse:2.8,aiSteer:1.95});
export const ballisticSpec=Object.freeze({friendlySpeed:136,enemySpeed:98,friendlyGravity:4.32,enemyGravity:2.24});
export const readyRack=Object.freeze({capacity:4,shotDelay:1.2,refillTime:3});
export const canRefill=p=>p.ammo<readyRack.capacity && !p.refilling && p.hp>0;
export const maxTeamSize=6;
export const defaultRoster=Object.freeze({
    friendlyFaction:'us',
    mixed:false,
    friendly:['sherman','sherman','chaffee'],
    enemy:['panzer4','panzer4','tiger1'],
    playerIndex:0
});
export const defaultSuRoster=Object.freeze({
    friendlyFaction:'su',
    mixed:false,
    friendly:['t34','t34','kv1'],
    enemy:['panzer4','panzer4','tiger1'],
    playerIndex:0
});
export const defaultItRoster=Object.freeze({
    friendlyFaction:'it',
    mixed:false,
    friendly:['m1542','m1542','m1542'],
    enemy:['panzer4','panzer4','tiger1'],
    playerIndex:0
});
export const rosterPresets=Object.freeze({
    skirmish2v2:{label:'2v2 遭遇',friendlyFaction:'us',mixed:false,friendly:['sherman','chaffee'],enemy:['panzer4','tiger1'],playerIndex:0},
    town3v3:{label:'3v3 小镇',friendlyFaction:'us',mixed:false,friendly:['sherman','sherman','chaffee'],enemy:['panzer4','panzer4','tiger1'],playerIndex:0},
    heavyDuel3v3:{label:'3v3 重装对决',friendlyFaction:'us',mixed:false,friendly:['pershing','sherman','chaffee'],enemy:['tiger2','tiger1','panzer4'],playerIndex:0},
    company4v4:{label:'4v4 装甲连',friendlyFaction:'us',mixed:false,friendly:['pershing','sherman','sherman','chaffee'],enemy:['panzer4','panzer4','tiger1','tiger2'],playerIndex:0},
    huntKing4v1:{label:'4v1 围猎虎王',friendlyFaction:'us',mixed:false,friendly:['sherman','sherman','sherman','chaffee'],enemy:['tiger2'],playerIndex:0},
    soloKing1v4:{label:'1v4 孤胆虎王',friendlyFaction:'de',mixed:false,friendly:['tiger2'],enemy:['sherman','sherman','sherman','chaffee'],playerIndex:0},
    soviet3v3:{label:'3v3 苏德对决',friendlyFaction:'su',mixed:false,friendly:['t34','t34','kv1'],enemy:['panzer4','panzer4','tiger1'],playerIndex:0},
    italian3v3:{label:'3v3 意德对决',friendlyFaction:'it',mixed:false,friendly:['m1542','m1542','m1542'],enemy:['panzer4','panzer4','tiger1'],playerIndex:0},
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
    const penChance=clamp((ratio-armorBallistics.penZeroRatio)/armorBallistics.penSpan,armorBallistics.minPenChance,1);
    const overallChance=(1-ricochetChance)*penChance;
    const rating=overallChance>=.72?'high':overallChance>=.35?'medium':'low';
    const angleDeg=Math.round(Math.acos(approach)*180/Math.PI);
    return {ricochetChance,penChance,overallChance,effectiveArmor,shellPen,ratio,rating,angleDeg,zone:zone??face};
}

function random(s){s.seed=(Math.imul(s.seed,1664525)+1013904223)>>>0;return s.seed/4294967296;}
function emit(s,kind,x,y,z,angle=0,team=false,details={}){
    s.events.push({id:s.id++,kind,x,y,z,angle,team,time:s.time,...details});
}
function solid(s,x,z){
    const b=boardOf(s);
    return !b.inField(x,z)||b.inHouse(x,z)||b.coverHeight(x,z)>.40||!!b.brickAt(s,x,z);
}
const freshBricks=board=>board.brickSites.map(([x,z])=>({x,z,hp:2}));

function tank(id,type,site,friendly,player=false){
    const hp=vehicles[type].armor;
    const v={id,type,...site,gun:site.angle,pitch:0,hp,maxHp:hp,travel:0,player,friendly,
        speed:0,turnSpeed:0,cooldown:0,invulnerable:0,fired:-10,hit:-10,
        trackTimer:0,engineTimer:0,turretTimer:0,lives:0,
        bloom:.005,recoilVel:0,recoilDir:0,
        nextShotAt:4.3+(id%6)*.45,nextRoute:0,route:[],targetId:null,blockedFor:0,backUpUntil:0};
    if(friendly){v.ammo=readyRack.capacity;v.refilling=false;}
    return v;
}
function effectiveMobility(v,rules){
    const base=vehicles[v.type].mobility;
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
const CORE_TYPES=Object.freeze(['sherman','chaffee','pershing','panzer4','tiger1','tiger2']);
export const enemyFactionOf=faction=>faction==='de'?'us':'de';
export function normalizeRoster(spec=defaultRoster,rng=null){
    if(typeof spec==='string' && Object.hasOwn(vehicles,spec)){
        const faction=vehicles[spec].faction;
        const types=CORE_TYPES.includes(spec)?CORE_TYPES:Object.keys(vehicles);
        const partners=types.filter(t=>t!==spec && vehicles[t].faction===faction);
        const pick=list=>list[Math.floor((rng?random(rng):0)*list.length)];
        const partner=partners.length===0?spec:(partners.length===1?partners[0]:pick(partners));
        const opponents=types.filter(t=>vehicles[t].faction===enemyFactionOf(faction));
        while(opponents.length>2)opponents.splice(Math.floor((rng?random(rng):0)*opponents.length),1);
        return {friendlyFaction:faction,mixed:false,friendly:[spec,partner],enemy:opponents,playerIndex:0};
    }
    const friendlyFaction=['us','de','su','it'].includes(spec?.friendlyFaction)?spec.friendlyFaction:'us';
    const enemyFaction=enemyFactionOf(friendlyFaction);
    const mixed=Boolean(spec?.mixed);
    const fallback=faction=>faction==='us'?'sherman':faction==='su'?'t34':faction==='it'?'m1542':'panzer4';
    const sanitize=(list,faction,fallbackList)=>{
        const source=Array.isArray(list)&&list.length?list:fallbackList;
        const clean=[];
        for(const t of source.slice(0,maxTeamSize)){
            if(!Object.hasOwn(vehicles,t))continue;
            clean.push(!mixed && vehicles[t].faction!==faction ? fallback(faction) : t);
        }
        return clean.length?clean:[fallback(faction)];
    };
    const defaultFriends=friendlyFaction==='us'?defaultRoster.friendly:friendlyFaction==='su'?defaultSuRoster.friendly
        :friendlyFaction==='it'?defaultItRoster.friendly:defaultRoster.enemy;
    const defaultEnemies=friendlyFaction==='us'?defaultRoster.enemy:friendlyFaction==='su'?defaultSuRoster.enemy
        :friendlyFaction==='it'?defaultItRoster.enemy:defaultRoster.friendly;
    const friendly=sanitize(spec?.friendly,friendlyFaction,defaultFriends);
    const enemy=sanitize(spec?.enemy,enemyFaction,defaultEnemies);
    const playerIndex=clamp(Math.floor(Number(spec?.playerIndex)||0),0,friendly.length-1);
    return {friendlyFaction,mixed,friendly,enemy,playerIndex};
}

function buildSpawnSlots(board,west){
    const slots=[];
    const allSpecs=Object.values(vehicles);
    const spec={
        halfLength:Math.max(...allSpecs.map(v=>v.halfLength)),
        halfWidth:Math.max(...allSpecs.map(v=>v.halfWidth)),
    };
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

function pickTeamSpawns(slots,count,playerIndex,rng){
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
    for(const minDist of [10.5,8.5,6.8]){
        for(const s of pool){
            if(chosen.length>=count)break;
            if(chosen.every(c=>distance(c,s)>=minDist))chosen.push(s);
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

export function createGame(seed=Math.floor(Math.random()*4294967296),selectedOrRoster=defaultRoster,difficulty=defaultDifficulty,mapId=defaultMap,playMode=defaultBattleMode,scoreTarget=0){
    const rng={seed:seed>>>0};
    const map=getMap(mapId),board=map.board;
    const base=getBattleMode(playMode);
    // A match that is won on points keeps its own copy of the rules, so the goal can be
    // adjusted while it is running. The elimination mode has no goal and keeps the preset.
    const rules=base.scoreTarget>0?{...base,scoreTarget:normalizeScoreTarget(scoreTarget,base.scoreTarget)}:base;
    const roster=normalizeRoster(selectedOrRoster,rng);
    const friendlyWest=roster.friendlyFaction!=='de'||roster.mixed;
    const slots=spawnSlots(board);
    const friendSpawns=pickTeamSpawns(friendlyWest?slots.west:slots.east,roster.friendly.length,roster.playerIndex,rng);
    const enemySpawns=pickTeamSpawns(friendlyWest?slots.east:slots.west,roster.enemy.length,-1,rng);
    let nextId=0;
    const friends=roster.friendly.map((t,i)=>tank(nextId++,t,friendSpawns[i],true,i===roster.playerIndex));
    const player=friends[roster.playerIndex];
    const allies=friends.filter((_,i)=>i!==roster.playerIndex);
    const enemies=roster.enemy.map((t,i)=>tank(nextId++,t,enemySpawns[i],false,false));
    player.gun=Math.atan2(enemies[0].z-player.z,enemies[0].x-player.x);
    const game={
        mode:'ready',startSeed:seed>>>0,time:0,score:0,enemyScore:0,map:map.id,
        playMode:rules.id,rules,
        player,allies,enemies,wrecks:[],shells:[],events:[],respawns:[],playerRespawnAt:0,
        spawnSides:{friendly:friendlyWest?'west':'east',enemy:friendlyWest?'east':'west'},
        initialFriends:friends.length,initialEnemies:enemies.length,
        roster,bricks:freshBricks(board),id:nextId,seed:rng.seed,defeated:0
    };
    setDifficulty(game,difficulty);
    return game;
}

export function setDifficulty(game,level){
    const next=Object.hasOwn(enemyTempo,level)?level:defaultDifficulty;
    const ratio=(enemyTempo[game.difficulty]??1)/enemyTempo[next];
    if(ratio!==1){
        for(const enemy of game.enemies){
            enemy.cooldown*=ratio;
            if(enemy.nextShotAt>game.time)enemy.nextShotAt=game.time+(enemy.nextShotAt-game.time)*ratio;
        }
    }
    game.difficulty=next;
}
export function beginGame(s){if(s.mode==='ready')s.mode='playing';}
export function pauseGame(s){
    if(s.mode==='playing')s.mode='paused';else if(s.mode==='paused')s.mode='playing';
}

function groundClear(s,x,z,angle,spec){
    const c=Math.cos(angle),a=Math.sin(angle);
    for(const along of [-1,-.5,0,.5,1])for(const side of [-1,0,1]){
        const f=along*spec.halfLength,r=side*spec.halfWidth;
        if(solid(s,x+c*f-a*r,z+a*f+c*r))return false;
    }
    return true;
}
function room(s,x,z,v,angle){
    const active=[s.player,...s.allies,...s.enemies,...s.wrecks];
    return groundClear(s,x,z,angle,vehicles[v.type]) && !active.some(other=>other!==v && (other.hp>0 || other.destroyed!==undefined) && Math.hypot(x-other.x,z-other.z)<3.9);
}
function move(s,v,speed,steer,dt){
    v.speed=0;v.turnSpeed=0;
    if(!speed && !steer)return;
    const angle=v.angle+steer*dt;
    if(steer && room(s,v.x,v.z,v,angle)){v.angle=angle;v.turnSpeed=steer;}
    const stride=speed*dt,x=v.x+Math.cos(v.angle)*stride,z=v.z+Math.sin(v.angle)*stride;
    if(speed && room(s,x,z,v,v.angle)){v.x=x;v.z=z;v.travel+=stride;v.speed=speed;}
}
export function muzzle(v,board){
    const {pivotX,pivotZ,tipX,tipZ,mount}=vehicles[v.type];
    const c=Math.cos(v.pitch),s=Math.sin(v.pitch),reach=tipX-pivotX,rise=tipZ-pivotZ;
    const radius=pivotX+reach*c-rise*s;
    return {x:v.x+mount*Math.cos(v.angle)+Math.cos(v.gun)*radius,z:v.z+mount*Math.sin(v.angle)+Math.sin(v.gun)*radius,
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
    return {
        yaw:horiz>1e-5?Math.atan2(dz,dx):v.gun,
        pitch:clamp(Math.atan2(dy,Math.max(2,horiz)),-.28,.28)
    };
}
function updateBloom(s,v,prevGun,dt){
    const gunDelta=Math.atan2(Math.sin(v.gun-prevGun),Math.cos(v.gun-prevGun));
    const base=v.player?aimBloomSpec.base:(v.friendly?.022:(enemyBloom[s.difficulty]??enemyBloom.normal));
    const floor=clamp(base+Math.abs(v.speed)*.0032+Math.abs(v.turnSpeed)*.018+Math.abs(gunDelta/Math.max(dt,1e-4))*.0095,base,aimBloomSpec.max);
    const cur=v.bloom??aimBloomSpec.base;
    if(cur<floor)v.bloom=Math.min(floor,cur+.11*dt);
    else v.bloom=Math.max(floor,cur-aimBloomSpec.settleRate*dt);
}
function applyRecoil(s,v,dt){
    if(!(v.recoilVel>.02)){v.recoilVel=0;return;}
    const kick=v.recoilVel*dt,x=v.x+Math.cos(v.recoilDir)*kick,z=v.z+Math.sin(v.recoilDir)*kick;
    if(room(s,x,z,v,v.angle)){v.x=x;v.z=z;v.travel+=kick*Math.cos(v.recoilDir-v.angle);}
    v.recoilVel*=Math.exp(-8.5*dt);
    if(v.recoilVel<=.02)v.recoilVel=0;
}
function shoot(s,v,tempo=1){
    const tip=muzzle(v,boardOf(s));
    const spread=v.bloom??(v.friendly?.004:.012);
    const yawOff=(random(s)+random(s)-1)*spread;
    const pitchOff=(random(s)+random(s)-1)*spread*.85;
    const shotYaw=v.gun+yawOff,shotPitch=clamp(v.pitch+pitchOff,-.45,.45);
    const cp=Math.cos(shotPitch),d={x:Math.cos(shotYaw)*cp,z:Math.sin(shotYaw)*cp,y:Math.sin(shotPitch)};
    const speed=v.friendly?ballisticSpec.friendlySpeed:ballisticSpec.enemySpeed;
    const gravity=v.friendly?ballisticSpec.friendlyGravity:ballisticSpec.enemyGravity;
    const shell={id:s.id++,x:tip.x-d.x*2.8,y:tip.y-d.y*2.8,z:tip.z-d.z*2.8,
        dx:d.x,dy:d.y,dz:d.z,speed,gravity,ballistic:true,player:v.player,friendly:v.friendly,shooterType:v.type,traveled:0,age:0,visible:false};
    s.shells.push(shell);
    v.fired=s.time;
    v.recoilVel=vehicles[v.type].recoil??1.45;
    v.recoilDir=v.gun+Math.PI;
    v.bloom=clamp((v.bloom??aimBloomSpec.base)+.042,aimBloomSpec.base,aimBloomSpec.max);
    if(v.friendly){
        v.ammo--;
        v.refilling=v.ammo===0;
        v.cooldown=v.refilling?readyRack.refillTime:readyRack.shotDelay;
    }else v.cooldown=(4.1+random(s)*.95)/tempo;
    emit(s,'fire',tip.x,tip.y,tip.z,v.gun,v.friendly,{shotId:shell.id,playerShot:v.player,vehicleType:v.type});
    trace(s,shell,2.8);shell.visible=true;
}
function obstruction(s,x,y,z){
    const board=boardOf(s);
    const b=board.brickAt(s,x,z),h=board.terrainHeight(x,z);
    if(b && y<h+(b.hp===2?1.38:.77))return b;
    const hard=board.shellCoverHeight(x,z);
    return y<=h+.04 || (hard>.2 && y<h+hard) ? true:null;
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
        if(s.wrecks.some(w=>Math.hypot(x-w.x,z-w.z)<2 && y<board.terrainHeight(w.x,w.z)+2.8))return false;
    }
    return true;
}
function computer(s,v,opponents,mates,dt){
    const board=boardOf(s);
    const prevGun=v.gun;
    v.speed=0;v.turnSpeed=0;
    const spec=vehicles[v.type];
    const tempo=v.friendly?1:(enemyTempo[s.difficulty]??1);
    const choices=opponents.filter(t=>t.hp>0).sort((a,b)=>distance(v,a)-distance(v,b));
    if(!choices.length){updateBloom(s,v,prevGun,dt);return;}
    const seen=choices.find(t=>distance(v,t)<82 && visible(s,v,t));
    const destination=decideMovement(s,v,seen,mates,visible);
    if(s.time<v.backUpUntil){
        move(s,v,-driveSpec.aiReverse,0,dt);
    }else if(destination){
        if(s.time>=v.nextRoute || v.targetId!==destination.id){
            v.route=findRoute(s,v,destination);v.targetId=destination.id;v.nextRoute=s.time+1.6+(v.id%5)*.22;
        }
        while(v.route.length && distance(v,v.route[0])<1.1)v.route.shift();
        const next=v.route[0];
        if(next){
            const mob=effectiveMobility(v,s.rules);
            const desired=Math.atan2(next.z-v.z,next.x-v.x),a=turn(v.angle,desired,driveSpec.aiSteer*mob*dt);
            const pace=Math.max(0,Math.cos(desired-v.angle))*driveSpec.aiForward*mob;
            move(s,v,pace,(a-v.angle)/dt,dt);
            const stuck=pace>.6 && !v.speed || Math.abs(a-v.angle)>.005 && !v.turnSpeed && !v.speed;
            v.blockedFor=stuck?v.blockedFor+dt:0;
            if(v.blockedFor>.42){v.backUpUntil=s.time+.8;v.nextRoute=0;v.blockedFor=0;}
        }
    }
    const focus=seen||v.ai.lastSeen;
    const yaw=focus?Math.atan2(focus.z-v.z,focus.x-v.x):v.angle;
    v.gun=turn(v.gun,yaw,1.38*tempo*turretRateScale(v)*dt);
    updateBloom(s,v,prevGun,dt);
    if(seen){
        const range=distance(v,seen);
        const flightT=range/(v.friendly?ballisticSpec.friendlySpeed:ballisticSpec.enemySpeed);
        const g=v.friendly?ballisticSpec.friendlyGravity:ballisticSpec.enemyGravity;
        const height=board.terrainHeight(seen.x,seen.z)+1.55+.5*g*flightT*flightT-board.terrainHeight(v.x,v.z)-spec.tipZ;
        v.pitch=clamp(Math.atan2(height,Math.max(2,range-1.6)),-.28,.28);
        if(v.cooldown===0 && s.time>=v.nextShotAt && Math.cos(yaw-v.gun)>.995){
            shoot(s,v,tempo);v.nextShotAt=s.time+(4.25+random(s)*.90)/tempo;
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
function hitShell(s,b,stride){
    const board=boardOf(s);
    let contact=null;
    const targets=b.friendly?s.enemies:[s.player,...s.allies];
    for(const v of [...targets,...s.wrecks]){
        if(v.id===b.bouncedOff || (v.hp<=0 && v.destroyed===undefined))continue;
        const hit=armorContact(v,b,stride,board);
        if(hit && (!contact || hit.distance<contact.distance))contact=hit;
    }
    const travel=contact?.distance??stride;
    b.x+=b.dx*travel;b.y+=b.dy*travel;b.z+=b.dz*travel;
    b.traveled=(b.traveled??0)+travel;
    const {x,y,z}=b;
    const impact=(kind,details={})=>emit(s,kind,x,y,z,Math.atan2(-b.dz,-b.dx),b.friendly,{shotId:b.id,playerShot:b.player,shooterType:b.shooterType,...details});
    if(!board.inField(x,z)){b.spent=true;return;}
    if(board.inHouse(x,z) && y<board.terrainHeight(x,z)+3.65){
        impact('stone');b.spent=true;return;
    }
    const hit=obstruction(s,x,y,z);
    if(hit){
        if(hit!==true){hit.hp--;if(hit.hp===0 && b.player)s.score+=10;}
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
    const armor={targetId:v.id,targetPlayer:v.player,part,face,zone,angleDeg:evalRes.angleDeg,effectiveArmor:Math.round(evalRes.effectiveArmor)};
    if(v.destroyed!==undefined || v.invulnerable>0){
        impact('glance',{...armor,damage:0});b.spent=true;return;
    }
    if(b.bouncedOff===undefined && (nx||ny||nz) && evalRes.ricochetChance>0 && random(s)<evalRes.ricochetChance){
        const dx=b.dx+2*rawApproach*nx,dy=b.dy+2*rawApproach*ny,dz=b.dz+2*rawApproach*nz;
        impact('ricochet',{...armor,damage:0,outX:dx,outY:dy,outZ:dz});
        b.bouncedOff=v.id;b.dx=dx;b.dy=dy;b.dz=dz;
        return stride-travel;
    }
    if((nx||ny||nz) && evalRes.penChance<1 && random(s)>=evalRes.penChance){
        impact('nonpen',{...armor,damage:0,hp:v.hp,maxHp:v.maxHp});
        b.spent=true;return;
    }
    const zSpec=zoneSpec[zone];
    const rules=s.rules??getBattleMode(defaultBattleMode);
    let damage=Math.min(v.hp,zSpec?.damage??damageByFace[face]);
    // A penetrating shell can cook off the ammunition and take the whole vehicle with it.
    const detonated=rules.detonationChance>0 && random(s)<rules.detonationChance*(detonationZoneScale[zone]??1);
    if(detonated)damage=v.hp;
    v.hp-=damage;v.hit=s.time;if(v.player)v.invulnerable=1.85;
    let moduleHit=null;
    if(v.hp>0 && zSpec?.module){
        moduleHit=zSpec.module;
        if(moduleHit==='tracks')v.trackTimer=Math.max(v.trackTimer??0,rules.immobilize?rules.immobilizeTime:zSpec.duration);
        else if(moduleHit==='engine'||moduleHit==='transmission')v.engineTimer=Math.max(v.engineTimer??0,zSpec.duration);
        else if(moduleHit==='turret')v.turretTimer=Math.max(v.turretTimer??0,zSpec.duration);
    }
    if(v.hp===0){
        const value=(v.lives??0)>0?rules.scoreRespawnKill:rules.scoreKill;
        if(b.friendly){s.defeated++;if(rules.respawn)s.score+=value;else if(b.player)s.score+=150;}
        else if(rules.respawn)s.enemyScore+=value;
        s.wrecks.push({...v,destroyed:s.time,speed:0,turnSpeed:0,recoilVel:0,
            holdUntil:rules.respawn&&v.player?s.time+rules.respawnDelay:0});
        if(rules.respawn){
            s.respawns.push({type:v.type,friendly:v.friendly,player:v.player,at:s.time+rules.respawnDelay,
                lives:(v.lives??0)+1,x:v.x,z:v.z});
            if(v.player)s.playerRespawnAt=s.time+rules.respawnDelay;
        }
    }
    impact(v.hp===0?(detonated?'detonate':'wreck'):'hit',{...armor,damage,hp:v.hp,maxHp:v.maxHp,moduleHit,detonate:detonated});
    b.spent=true;
}
function trace(s,b,stride){
    const n=Math.ceil(stride/.32);
    for(let i=0;i<n && !b.spent;i++){
        const afterBounce=hitShell(s,b,stride/n);
        if(afterBounce>0)hitShell(s,b,afterBounce);
    }
}
function cycle(s,p,dt){
    if(p.cooldown>0){
        const remaining=p.cooldown-dt;
        p.cooldown=remaining>1e-9?remaining:0;
        if(p.cooldown===0){
            if(p.refilling)p.ammo=readyRack.capacity;
            p.refilling=false;
            if(p.player)emit(s,'loaded',p.x,0,p.z,p.angle,true);
        }
    }
    p.invulnerable=Math.max(0,p.invulnerable-dt);
    p.trackTimer=Math.max(0,(p.trackTimer??0)-dt);
    p.engineTimer=Math.max(0,(p.engineTimer??0)-dt);
    p.turretTimer=Math.max(0,(p.turretTimer??0)-dt);
}
/** Pick the friendly or enemy start line that keeps a returning vehicle furthest from the enemy. */
function respawnSite(s,friendly){
    const slots=spawnSlots(boardOf(s));
    const pool=s.spawnSides?.[friendly?'friendly':'enemy']==='west'?slots.west:slots.east;
    const hostiles=friendly?s.enemies.filter(v=>v.hp>0):[s.player,...s.allies].filter(v=>v.hp>0);
    const occupied=[s.player,...s.allies,...s.enemies].filter(v=>v.hp>0);
    let best=null,bestScore=-Infinity;
    for(const slot of pool){
        let nearest=Infinity;
        for(const h of hostiles)nearest=Math.min(nearest,Math.hypot(h.x-slot.x,h.z-slot.z));
        const blocked=occupied.some(v=>Math.hypot(v.x-slot.x,v.z-slot.z)<3.9);
        const score=nearest-(blocked?120:0);
        if(score>bestScore){bestScore=score;best=slot;}
    }
    return best??pool[0];
}
/** Bring every vehicle whose delay has elapsed back onto the field with a fresh id. */
function processRespawns(s){
    for(let i=s.respawns.length-1;i>=0;i--){
        const record=s.respawns[i];
        if(s.time<record.at)continue;
        s.respawns.splice(i,1);
        const spec=vehicles[record.type];
        const site=respawnSite(s,record.friendly);
        const hp=Math.min(spec.armor,Math.max(s.rules.respawnArmorMin,spec.armor*s.rules.respawnArmor));
        const v={id:s.id++,type:record.type,x:site.x,z:site.z,angle:site.angle,gun:site.angle,pitch:0,
            hp,maxHp:spec.armor,travel:0,player:record.player,friendly:record.friendly,
            speed:0,turnSpeed:0,cooldown:0,invulnerable:record.player?1.2:0,fired:-10,hit:-10,
            trackTimer:0,engineTimer:0,turretTimer:0,lives:record.lives,
            bloom:.005,recoilVel:0,recoilDir:0,
            nextShotAt:s.time+2.5+random(s)*1.5,nextRoute:0,route:[],targetId:null,blockedFor:0,backUpUntil:0,
            ammo:record.friendly?readyRack.capacity:0,refilling:false};
        if(record.friendly){
            if(record.player){s.player=v;s.playerRespawnAt=0;}
            else s.allies.push(v);
        }else s.enemies.push(v);
        emit(s,'respawn',v.x,0,v.z,v.angle,v.friendly,{targetId:v.id,playerShot:false,respawnPlayer:record.player});
    }
}
export function stepGame(s,input={},dt=1/60){
    if(s.mode!=='playing')return;
    s.time+=dt;
    s.wrecks=s.wrecks.filter(v=>s.time-v.destroyed<wreckLife||(v.holdUntil??0)>s.time);
    if(s.rules?.respawn)processRespawns(s);
    const p=s.player,friends=[p,...s.allies];
    for(const v of [...friends,...s.enemies])if(v.hp>0)cycle(s,v,dt);
    if(p.hp>0){
        if(input.reload && canRefill(p)){
            p.refilling=true;p.cooldown=readyRack.refillTime;
        }
        const previous=p.angle,prevGun=p.gun,drive=clamp(input.drive||0,-1,1);
        const mobility=effectiveMobility(p,s.rules);
        move(s,p,drive*(drive<0?driveSpec.playerReverse:driveSpec.playerForward)*mobility,clamp(input.steer||0,-1,1)*driveSpec.playerSteer*mobility,dt);
        if(Number.isFinite(input.yaw))p.gun=turn(p.gun,input.yaw,driveSpec.playerTurret*turretRateScale(p)*dt);
        else p.gun+=p.angle-previous;
        p.pitch=clamp(input.pitch??p.pitch,-.28,.28);
        updateBloom(s,p,prevGun,dt);
        if(input.fire && p.ammo>0 && p.cooldown===0)shoot(s,p);
    }
    for(const v of s.allies)if(v.hp>0)computer(s,v,s.enemies,friends.filter(m=>m!==v&&m.hp>0),dt);
    for(const v of s.enemies)if(v.hp>0)computer(s,v,friends,s.enemies.filter(m=>m!==v&&m.hp>0),dt);
    for(const v of [...friends,...s.enemies])if(v.hp>0)applyRecoil(s,v,dt);
    for(const b of s.shells){
        b.age+=dt;
        if(b.ballistic){
            const speed=b.speed??(b.friendly?ballisticSpec.friendlySpeed:ballisticSpec.enemySpeed);
            const vx=b.dx*speed,vy=b.dy*speed-(b.gravity??0)*dt,vz=b.dz*speed;
            const nextSpeed=Math.hypot(vx,vy,vz)||1;
            b.speed=nextSpeed;b.dx=vx/nextSpeed;b.dy=vy/nextSpeed;b.dz=vz/nextSpeed;
            trace(s,b,nextSpeed*dt);
        }else trace(s,b,(b.friendly?61:29)*dt);
    }
    s.shells=s.shells.filter(b=>!b.spent && b.age<4.6);
    s.enemies=s.enemies.filter(v=>v.hp>0);
    if(s.rules?.respawn){
        // The respawn match never ends by elimination; it ends when a team reaches the score goal.
        if(s.score>=s.rules.scoreTarget){s.mode='won';return;}
        if(s.enemyScore>=s.rules.scoreTarget){s.mode='lost';return;}
        return;
    }
    if(!s.enemies.length){s.mode=friends.some(v=>v.hp>0)?'won':'draw';return;}
    if(p.hp<=0){
        const nextIdx=s.allies.findIndex(v=>v.hp>0);
        if(nextIdx<0){s.mode='lost';return;}
        const next=s.allies[nextIdx];
        p.player=false;next.player=true;
        delete next.ai;
        s.allies[nextIdx]=p;s.player=next;
        emit(s,'handover',s.player.x,0,s.player.z);
    }
}
