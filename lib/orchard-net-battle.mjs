// Only the host advances a classic match. The guest receives a view relative to
// its own seat. No browser forwards AI state, input from other seats or assets.
import {createGame,enemyFactionOf,normalizeRoster,stepGame,turn} from './orchard-game.mjs';
import {maps} from './orchard-maps.mjs';
import {createReport,noteHit,recordCollision,recordImpact,recordKill,recordShot} from './orchard-report.mjs';
import vehicles from './orchard-vehicles.json' with {type:'json'};

export const duoModes=['duel','teams','coop'];
export const isTank=type=>typeof type==='string'&&Object.hasOwn(vehicles,type);
export function validSetup(c){
    return c&&typeof c.map==='string'&&Object.hasOwn(maps,c.map)&&duoModes.includes(c.mode)&&
        isTank(c.host)&&isTank(c.guest);
}
export function duoRoster(c){
    if(!validSetup(c))throw new Error('Invalid room configuration');
    // Mirror the five escorts in PvP. Even the heaviest lead stays within 100 points.
    const escort=['t34','sherman','panzer4','chaffee','sdkfz222'];
    const coop=c.mode==='coop',bots=c.mode==='teams'?escort:[];
    return normalizeRoster({mixed:true,friendlyFaction:'allies',playerIndex:0,
        friendly:coop?[c.host,c.guest]:[c.host,...bots],
        enemy:coop?['panzer4','tiger1','m1542','sdkfz222']:[c.guest,...bots]});
}

export function createDuo(setup,seed){
    const s=createGame(seed,duoRoster(setup),'normal',setup.map,'classic');
    const coop=setup.mode==='coop';
    const guest=coop?s.allies[0]:s.enemies[0];
    const target=coop?s.enemies[0]:s.player;
    guest.remote=true;
    guest.gun=Math.atan2(target.z-guest.z,target.x-guest.x);
    s.player.gun=Math.atan2(s.enemies[0].z-s.player.z,s.enemies[0].x-s.player.x);
    s.rules={...s.rules,skills:false,enemyOnPlayerDamageScale:1};
    s.duo={guest,coop,tick:0,guestIds:new Set([guest.id]),report:createReport()};
    return s;
}

// Copy only the driver controls. Never accept a unit id, cooldown, damage,
// position, local menu action or commander order from the other browser.
export function driverInput(raw){
    if(!raw||![raw.drive,raw.steer,raw.yaw,raw.pitch].every(Number.isFinite))return null;
    const limit=n=>Math.min(1,Math.max(-1,n));
    return {drive:limit(raw.drive),steer:limit(raw.steer),yaw:raw.yaw%(Math.PI*2),pitch:limit(raw.pitch),
        fire:raw.fire===true,reload:raw.reload===true};
}

function guestEvent(s,e,driverId){
    const {guestIds,coop,report,guest}=s.duo;
    const event={...e};
    if(typeof e.team==='boolean'&&!coop)event.team=!e.team;
    if(e.shooterId!=null)event.playerShot=guestIds.has(e.shooterId);
    if(e.targetId!=null)event.targetPlayer=guestIds.has(e.targetId);
    if(e.unitId!=null)event.player=guestIds.has(e.unitId);
    if(e.kind==='collision'){
        event.player=e.aId===driverId||e.bId===driverId;
        recordCollision(report,event,driverId);
    }else if(e.kind==='fire'){
        if(event.playerShot)recordShot(report);
    }else if(e.shotId!=null){
        recordImpact(report,event);
        if(e.damage)noteHit(report,e.targetId,{player:event.playerShot,friendly:event.team,time:s.time});
        if(e.kind==='wreck'||e.kind==='detonate')recordKill(report,{player:event.playerShot,friendly:event.team,
            targetId:e.targetId,distance:Math.hypot(e.x-guest.x,e.z-guest.z),time:s.time});
    }
    return event;
}

export function stepDuo(s,local,remote){
    if(s.mode!=='playing')return [];
    const before=s.events.length,driverId=s.duo.guest.id;
    stepGame(s,driverInput(local)??{},1/60,driverInput(remote)??{});
    s.duo.tick++;
    s.duo.guestIds.add(s.duo.guest.id);
    const events=s.events.slice(before).filter(e=>e.kind!=='loaded'||e.unitId!=null).map(e=>guestEvent(s,e,driverId));
    // A reload cue belongs only to the driver that finished loading.
    if(events.some(e=>e.kind==='loaded'))s.events=s.events.filter(e=>e.kind!=='loaded'||e.unitId==null);
    return events;
}

// Wire format for a hull. Omit paths, steering internals, collision caches and particle lists.
const fields=['id','type','x','z','angle','gun','pitch','speed','turnSpeed','travel','hp','maxHp',
    'ammo','cooldown','cycleDuration','refilling','bloom','recoilVel','fired','hit','trackTimer',
    'engineTimer','turretTimer','temp','thermalSig','warming','slip','lift','fall','landedAt','destroyed',
    'wreckAngle','detonated','damage'];
const finitePose=v=>[v.x,v.z,v.angle,v.gun,v.pitch,v.hp,v.maxHp,v.travel,v.speed].every(Number.isFinite);
const pack=v=>fields.map(k=>typeof v[k]==='number'?Math.round(v[k]*1e5)/1e5:v[k]??null);
function unpack(row,friendly,player=false){
    if(!Array.isArray(row)||row.length!==fields.length||!Number.isInteger(row[0])||!isTank(row[1]))throw new Error('Invalid vehicle');
    const v={player,friendly,spotted:true};
    fields.forEach((key,i)=>{if(row[i]!==null)v[key]=row[i];});
    if(!finitePose(v))throw new Error('Invalid pose');
    return v;
}
const swap={won:'lost',lost:'won',draw:'draw',playing:'playing',paused:'paused',ready:'ready'};
export function guestFrame(s,events=[],full=false){
    const {guest:g,coop,tick,report}=s.duo;
    const home=[s.player,...s.allies].filter(v=>v.hp>0);
    const local=coop?home:s.enemies,other=coop?s.enemies:home;
    const frame={
        tick,mode:coop?s.mode:swap[s.mode],score:coop?s.score:s.enemyScore,enemyScore:coop?s.enemyScore:s.score,
        player:pack(g),allies:local.filter(v=>v!==g).map(pack),enemies:other.map(pack),
        wrecks:s.wrecks.map(v=>[v.friendly===coop,pack(v)]),
        shells:s.shells.map(b=>({...b,friendly:b.friendly===coop,player:Boolean(b.remote)})),
        items:s.pickups.items,events
    };
    // Destructible terrain changes much less often than vehicle poses. Keep it off
    // the hot path and send a fresh baseline when joining or resuming.
    const terrain=JSON.stringify([s.scenery.destruction,s.brokenGates,s.bricks.map(b=>b.hp)]);
    if(full||terrain!==s.duo.terrain){
        s.duo.terrain=terrain;
        frame.terrain=terrain;
    }
    if(full||s.mode!=='playing')frame.report=report;
    return frame;
}

export function guestView(setup,seed,frame){
    const s=createDuo(setup,seed);
    if(!s.duo.coop){
        const r=s.roster;
        s.roster={...r,friendlyFaction:enemyFactionOf(r.friendlyFaction),friendly:r.enemy,enemy:r.friendly};
        [s.initialFriends,s.initialEnemies]=[s.initialEnemies,s.initialFriends];
    }else s.roster={...s.roster,playerIndex:1};
    delete s.duo;
    s.netTick=-1;
    applyGuestFrame(s,frame);
    return s;
}

// Reuse the local vehicle reference between packets. Both the camera and
// track renderer use identity to distinguish motion from a seat handover.
export function applyGuestFrame(s,f){
    if(!Number.isSafeInteger(f.tick)||f.tick<0||!Object.hasOwn(swap,f.mode))throw new Error('Invalid frame');
    if(f.tick<=s.netTick)return false;
    if(![f.allies,f.enemies,f.wrecks,f.shells,f.items,f.events].every(Array.isArray)||
        f.allies.length>5||f.enemies.length>6||f.wrecks.length>12||f.events.length>512||
        f.items.length>2||f.shells.length>512||![f.score,f.enemyScore].every(Number.isFinite))throw new Error('Invalid roster');
    const seat=unpack(f.player,true,true);
    const prev=new Map([s.player,...s.allies,...s.enemies].map(v=>[v.id,v]));
    const smooth=s.netTick>=0&&f.mode==='playing'&&f.tick-s.netTick<=12;
    s.netTick=f.tick;
    s.mode=f.mode;s.time=f.tick/60;s.score=f.score;s.enemyScore=f.enemyScore;
    s.targets=[];
    function update(v){
        const old=prev.get(v.id);
        if(!old)return v;
        if(smooth&&v.hp>0&&Math.hypot(old.x-v.x,old.z-v.z)<4){
            const {x,z,angle,gun,pitch}=old;
            Object.assign(old,v,{x,z,angle,gun,pitch});
            s.targets.push([old,v]);
        }else Object.assign(old,v);
        if(v.fall===undefined){delete old.fall;delete old.lift;}
        return old;
    }
    s.player=update(seat);
    s.allies=f.allies.map(row=>update(unpack(row,true)));
    s.enemies=f.enemies.map(row=>update(unpack(row,false)));
    s.wrecks=f.wrecks.map(([friendly,row])=>unpack(row,friendly));
    s.shells=f.shells;s.pickups.items=f.items;
    if(f.terrain){
        const [destruction,gates,hp]=JSON.parse(f.terrain);
        s.scenery.destruction=destruction;s.brokenGates=gates;
        s.bricks.forEach((b,i)=>b.hp=hp[i]);
    }
    if(f.report)s.report=f.report;
    s.events.push(...f.events);
    return true;
}

export function smoothGuest(s,dt){
    const t=1-Math.exp(-dt*34);
    for(const [v,to] of s.targets){
        v.x+=(to.x-v.x)*t;v.z+=(to.z-v.z)*t;v.pitch+=(to.pitch-v.pitch)*t;
        for(const k of ['angle','gun'])v[k]+=(turn(v[k],to[k],Math.PI)-v[k])*t;
    }
}
