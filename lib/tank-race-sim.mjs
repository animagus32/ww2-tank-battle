import {computeMuzzleWorld} from './tank-exhibit-data.mjs';
import vehicles from './orchard-vehicles.json' with {type:'json'};
import {createField,FIELD} from './tank-race-field.mjs';
import {LENGTH, PADS, wrap, course, height, bend, laneLimit, roadHalfWidth} from './tank-race-course.mjs';

export const STEP = 1/60;
export const LAPS = 3;
export const RELOAD = 2.8;
export const HIT_NITRO = 24;
export {FIELD};
const clamp = (v,lo,hi) => Math.max(lo,Math.min(hi,v));
// Player handling stays with the vehicle. Difficulty changes only the rivals.
const rivalLevels={
    easy:   {pace:.72, acceleration:.78, boostAt:93, boostBend:.010, fireDelay:2.8, inside:0},
    normal: {pace:1,   acceleration:1,   boostAt:68, boostBend:.019, fireDelay:0,   inside:0},
    hard:   {pace:1.09,acceleration:1.1, boostAt:45, boostBend:.030, fireDelay:0,   inside:3.6},
};
export const raceDifficulty=value=>Object.hasOwn(rivalLevels,value)?value:'normal';

export function newRace(difficulty='normal',vehicle='chaffee') {
    const field=createField(vehicle);
    return {
        field,difficulty:raceDifficulty(difficulty), phase:'grid', countdown:3, time:0, tick:0, shells:[], events:[],
        racers:field.map((entry,id) => ({
            id, distance:entry.grid, lane:entry.lane, sideSpeed:0, speed:0, nitro:80,
            drifting:false, autoDrifting:false, driftAngle:0, driftRate:0, driftDirection:0, cornerScrub:0,
            boosting:false, throttle:false, dry:false, cooldown:id ? 2+id : 0, hitTime:-10, shotTime:-10, shotHeading:0,
            lastPad:-1, finish:null, hits:0, lapTimes:[], lastLapAt:0,
        })),
    };
}
export function order(race) {
    return [...race.racers].sort((a,b) =>
        (a.finish ?? Infinity)-(b.finish ?? Infinity) || b.distance-a.distance || a.id-b.id);
}
function opponentInput(race, r) {
    const level=rivalLevels[race.difficulty];
    const handling=race.field[r.id].handling;
    const pos = wrap(r.distance);
    const next = PADS.find(p => p.at*LENGTH >= pos);
    let lane = race.field[r.id].lane + 2*Math.sin(r.distance*.033+r.id);
    if (level.inside) lane+=level.inside*clamp(bend(r.distance+8)*32,-1,1);
    if (next && next.at*LENGTH-pos < 32 && r.nitro < 80) lane = next.lane;
    const traffic = race.racers.find(other => other !== r && other.distance > r.distance &&
        other.distance-r.distance < 10 && Math.abs(other.lane-r.lane)<3);
    if (traffic) lane = traffic.lane > 0 ? -4.6 : 4.6;
    const ahead=bend(r.distance+Math.max(5,r.speed*.46)),corner=Math.abs(ahead);
    const direction=Math.sign(ahead),load=corner*r.speed*r.speed;
    const drift=race.difficulty==='hard' && corner>.025 && load>handling.grip*(r.drifting?9:15);
    const brake=!drift && load>handling.grip*(race.difficulty==='easy'?17:23);
    let steer=clamp((lane-r.lane)*.45,-1,1);
    if(drift){
        const projected=(r.lane+r.sideSpeed*.48)*direction;
        steer=r.driftDirection!==direction ? direction : clamp((3.6-projected)*.38,-1,1)*direction;
    }
    return {
        gas:!brake,steer,brake,drift,
        boost:!brake && !drift && corner<level.boostBend && r.nitro>(r.boosting ? 1 : level.boostAt),
        fire:r.cooldown<=0 && race.time-r.shotTime>=RELOAD+level.fireDelay && Boolean(aimAt(race,r)),
    };
}
export function aimAt(race, r) {
    const p = course(r.distance,r.lane);
    let best = null, nearest = 47;
    for (const other of race.racers) {
        if (other===r || other.finish!==null) continue;
        const ahead = wrap(other.distance-r.distance);
        if (ahead < 3 || ahead > 47) continue;
        const q = course(other.distance,other.lane);
        const x = q.x-p.x, z = q.z-p.z, along = x*p.tx+z*p.tz;
        if (along < 3 || Math.abs(x*p.tz-z*p.tx)>1.35+along*.16 || along>=nearest) continue;
        nearest=along;
        best=other;
    }
    return best;
}
// Positive slip means the tail is sliding toward the hull's left track.
export function lateralSlipSpeed(r) {
    return Math.hypot(r.speed,r.sideSpeed || 0)*Math.sin(r.driftAngle || 0);
}

// Both the model and its muzzle use this road frame. Positive lane points right.
export function chassisPose(r) {
    const q=course(r.distance,r.lane), front=course(r.distance+1,r.lane);
    const travelYaw=Math.atan2(r.sideSpeed,Math.max(.1,r.speed));
    return {...q,y:q.y+.13, yaw:Math.atan2(q.tz,q.tx)+travelYaw+r.driftAngle,
        bank:clamp(-r.sideSpeed*.006-r.driftAngle*.057,-.15,.15), pitch:Math.atan(front.y-q.y)};
}
function fromChassis([x,y,z],pose) {
    const cp=Math.cos(pose.pitch),sp=Math.sin(pose.pitch),cb=Math.cos(pose.bank),sb=Math.sin(pose.bank);
    const front=x*cp-y*sp, up=x*sp+y*cp, right=z*cb+up*sb;
    const cy=Math.cos(pose.yaw),sy=Math.sin(pose.yaw);
    return {x:front*cy-right*sy, y:up*cb-z*sb, z:front*sy+right*cy};
}
const SHOT_SPEED=64, SHOT_REACH=65, SHOT_FALL=2.1;
function fire(race, r) {
    const p=chassisPose(r), target=aimAt(race,r);
    const q=target && course(target.distance,target.lane);
    const heading=q ? Math.atan2(q.z-p.z,q.x-p.x) : p.yaw;
    const muzzle=computeMuzzleWorld(race.field[r.id].type,heading-p.yaw);
    const tip=fromChassis(muzzle.origin,p),dir=fromChassis(muzzle.dir,p);
    const shell={owner:r.id,x:p.x+tip.x,y:p.y+tip.y,z:p.z+tip.z,
        dx:dir.x,dy:dir.y,dz:dir.z,travel:0};
    race.shells.push(shell);
    r.cooldown=RELOAD;
    r.shotTime=race.time;
    r.shotHeading=heading;
    race.events.push({kind:'shot',id:r.id,...shell});
}
function advanceShells(race) {
    const stride=SHOT_SPEED*STEP;
    race.shells=race.shells.filter(shell => {
        // Keep the tracer shallow across the racing line. Beyond scoring range,
        // ease misses back down so uphill shots still land inside the scenery.
        const fall=SHOT_FALL*(1+clamp((shell.travel-SHOT_REACH)/SHOT_REACH,0,1));
        const dx=shell.dx*stride,dz=shell.dz*stride,dy=shell.dy*stride-.5*fall*STEP*STEP;
        // Clamp the visual contact to the swept step so dust starts at the surface.
        const clearance=shell.y-height(shell.x,shell.z)-.13;
        const nextClearance=shell.y+dy-height(shell.x+dx,shell.z+dz)-.13;
        let contact=nextClearance<=0 ? clamp(clearance/(clearance-nextClearance || 1),0,1) : Infinity;
        let victim=null;
        for (const r of race.racers) {
            if (r.id===shell.owner || r.finish!==null || shell.travel>=SHOT_REACH) continue;
            const q=course(r.distance,r.lane), x=q.x-shell.x, z=q.z-shell.z;
            const along=x*shell.dx+z*shell.dz, side=x*shell.dz-z*shell.dx;
            const enter=Math.max(0,(along-1.7)/stride);
            if(along < -1.7 || enter>1 || enter>=contact || Math.abs(side)>1.6)continue;
            if(shell.travel+enter*stride>SHOT_REACH || shell.y+enter*dy>q.y+.13+vehicles[race.field[r.id].type].top+.12)continue;
            contact=enter;victim=r;
        }
        if(Number.isFinite(contact)){
            race.events.push({kind:'impact',surface:victim?'armor':'earth',owner:shell.owner,
                x:shell.x+dx*contact,y:shell.y+dy*contact,z:shell.z+dz*contact,dx:shell.dx,dz:shell.dz});
            if(victim && race.time-victim.hitTime>1.45){
                victim.speed*=.60;
                victim.hitTime=race.time;
                const shooter=race.racers[shell.owner];
                const nitroGain=Math.min(HIT_NITRO,100-shooter.nitro);
                shooter.nitro+=nitroGain;
                shooter.hits++;
                race.events.push({kind:'hit',id:victim.id,owner:shooter.id,nitroGain});
            }
            return false;
        }
        shell.x+=dx;shell.y+=dy;shell.z+=dz;
        shell.dy-=fall*STEP/SHOT_SPEED;
        shell.travel+=stride;
        return true;
    });
}
function needsCornerDrift(r,steer,turn,grip) {
    // Lead the rotating hull into the bend, then use the current curve through the exit.
    const ahead=bend(r.distance+Math.min(12,r.speed*.40));
    const corner=Math.abs(ahead)>.042 ? ahead : turn;
    const direction=Math.sign(steer);
    const continuing=r.autoDrifting && r.driftDirection===direction;
    const curvature=corner*direction;
    // Lower release thresholds keep a slowing car from switching in and out of a slide.
    return curvature > (continuing ? .030 : .042) && curvature*r.speed*r.speed > grip*(continuing ? 8 : 14);
}
function steerTracks(r,input,time,turn,limit,entry) {
    const {grip,yaw}=entry.handling;
    const steer=clamp(input.steer || 0,-1,1);
    const wasDrifting=r.drifting;
    const canDrift=!input.brake && time-r.hitTime>.55 && r.speed>=(wasDrifting?6.5:9);
    r.autoDrifting=canDrift && r.id===0 && !!input.autoDrift && !input.drift &&
        Math.abs(steer)>.35 && needsCornerDrift(r,steer,turn,grip);
    r.drifting=r.autoDrifting || (canDrift && !!input.drift && (wasDrifting || steer!==0));

    const speedFactor=clamp((r.speed-8)/18,0,1);
    const edge=clamp((Math.abs(r.lane)-limit+2)/2,0,1);
    const powered=input.gas || r.boosting;
    let targetSlip=0;
    if(r.drifting){
        if(!wasDrifting){
            r.driftDirection=Math.sign(steer);
            r.driftRate+=r.driftDirection*(1.05+.8*speedFactor)*yaw;
        }
        const direction=r.driftDirection,command=steer*direction;
        // Float through an arc with neutral steering. A short countersteer catches the
        // tail; holding it past alignment lets the driver link the opposite slide.
        const peak=.69+.29*speedFactor+(powered ? .12 : -.08);
        targetSlip=direction*peak*(.69+command*(command<0?1.34:.31));
        if(targetSlip*r.lane>0)targetSlip*=1-.89*edge;
        if(command<0 && direction*r.driftAngle<-.08)r.driftDirection=-direction;
    }else r.driftDirection=0;
    // Sideslip is the signed angle between the hull and its velocity vector.
    // Yaw inertia gives the tracks time to rotate around the existing travel line.
    const spring=(r.drifting?24:46)*yaw*yaw, damping=(r.drifting?7.3:12)*yaw;
    r.driftRate+=((targetSlip-r.driftAngle)*spring-r.driftRate*damping)*STEP;
    r.driftAngle+=r.driftRate*STEP;
    if(!r.drifting && Math.abs(r.driftAngle)<.004 && Math.abs(r.driftRate)<.035){
        r.driftAngle=0;r.driftRate=0;
    }

    // In the moving road frame a tank needs v²/r just to keep the same lane.
    // Once the tracks saturate, the unfunded part sends its momentum towards the verge.
    const cornerForce=turn*r.speed*r.speed/clamp(1-turn*r.lane,.75,1.35);
    const adhesion=(12.4+Math.max(0,11-r.speed))*grip;
    const grippedSide=steer*9*yaw*Math.min(1,r.speed/4);
    const request=cornerForce*.92+(grippedSide-r.sideSpeed)*4.8;
    const gripAccel=clamp(request,-adhesion,adhesion)-cornerForce;
    const loose=r.drifting?1:clamp(Math.abs(r.driftAngle)/.52,0,1);
    // Rotating under throttle points part of the drive thrust across the slide.
    // Its sign matters: turning away from the apex still carries the tank outwards.
    const pull=r.speed*Math.sin(r.driftAngle)*(powered ? .96 : .52)*grip;
    const slideGrip=clamp(.22*cornerForce+steer*2.6-r.sideSpeed*1.25,-adhesion*.83,adhesion*.83);
    const slideAccel=pull+slideGrip-cornerForce-Math.sign(r.lane)*edge*9;
    const cornerCapacity=adhesion*(1-.17*loose)+pull*loose*Math.sign(turn);
    r.cornerScrub=clamp((Math.abs(cornerForce)-cornerCapacity)/adhesion,0,1);
    r.sideSpeed+=STEP*(gripAccel+(slideAccel-gripAccel)*loose);
    r.sideSpeed=clamp(r.sideSpeed,-17,17);
    if(loose && r.lane*r.sideSpeed>0 && Math.abs(r.lane)>limit-3){
        const room=Math.max(0,hullLaneLimit(r,entry)-Math.abs(r.lane));
        r.sideSpeed=Math.sign(r.sideSpeed)*Math.min(Math.abs(r.sideSpeed),Math.sqrt(26*room));
    }
    r.lane+=r.sideSpeed*STEP;
}
function hullLaneLimit(r,entry) {
    const spec=vehicles[entry.type],yaw=Math.atan2(r.sideSpeed,Math.max(.1,r.speed))+r.driftAngle;
    const span=spec.halfLength*Math.abs(Math.sin(yaw))+spec.halfWidth*Math.abs(Math.cos(yaw));
    // A broadside hull takes up more of the verge and bridge deck.
    return laneLimit(r.distance)-Math.max(0,span-spec.halfWidth);
}

function drive(race,r,input) {
    if (r.finish!==null) return;
    const prev=r.distance, turn=bend(prev);
    r.cooldown=Math.max(0,r.cooldown-STEP);
    if (!input.boost || r.nitro>=24) r.dry=false;
    r.boosting=!!input.boost && !r.dry && r.nitro>0 && !input.brake && race.time-r.hitTime>.6;
    r.nitro=clamp(r.nitro+(r.boosting?-23:3.8)*STEP,0,100);
    if (!r.nitro) r.dry=true;
    const entry=race.field[r.id],handling=entry.handling,limit=hullLaneLimit(r,entry);
    steerTracks(r,input,race.time,turn,limit,entry);
    const shoulder=Math.abs(r.lane)>roadHalfWidth(prev)-1 || (r.drifting && Math.abs(r.lane)>limit-.7);
    const level=rivalLevels[race.difficulty];
    const pace=r.id ? level.pace : 1;
    r.throttle=!!(input.gas || r.boosting) && !input.brake;
    const slip=Math.min(1,Math.abs(r.driftAngle));
    const top=(shoulder ? 11 : (r.boosting ? handling.boostTop : handling.cruise)*pace)*(1-.075*slip);
    const wanted=input.brake ? 0 : (input.gas || r.boosting) ? top : 0;
    const rate=wanted>r.speed ? handling.accel*(r.boosting?1.8:1)*(r.id?level.acceleration:1)*(1-.75*r.cornerScrub) :
        input.brake ? handling.brake : shoulder ? 14 : 4.8;
    r.speed=Math.max(0,r.speed+clamp(wanted-r.speed,-rate*STEP,rate*STEP)-r.cornerScrub*15*STEP);
    // Running the inside line saves a little distance at the cost of grip.
    r.distance+=r.speed*STEP/clamp(1-turn*r.lane,.82,1.2);
    const room=hullLaneLimit(r,entry);
    if(Math.abs(r.lane)>room){
        if(r.lane*r.sideSpeed>0){
            r.speed=Math.max(0,r.speed-.50*Math.abs(r.sideSpeed));r.sideSpeed=0;
        }
        r.lane=clamp(r.lane,-room,room);
    }
    const lap=Math.floor(r.distance/LENGTH);
    for (const [i,pad] of PADS.entries()) {
        const id=lap*PADS.length+i, into=wrap(r.distance)-pad.at*LENGTH;
        if (lap<0 || id===r.lastPad || into<0 || into>6 || Math.abs(r.lane-pad.lane)>2.2) continue;
        r.lastPad=id;
        r.nitro=Math.min(100,r.nitro+36);
        race.events.push({kind:'pad',id:r.id});
    }
    if (lap>0 && lap>Math.floor(prev/LENGTH)) {
        const crossed=race.time-STEP+(lap*LENGTH-prev)/(r.distance-prev)*STEP;
        r.lapTimes.push(crossed-r.lastLapAt);
        r.lastLapAt=crossed;
        race.events.push({kind:'lap',id:r.id});
        if (lap===LAPS) {
            r.finish=crossed;
            r.distance=LAPS*LENGTH;
            r.speed=0;
            r.boosting=false;
            r.drifting=false;r.autoDrifting=false;r.driftAngle=0;r.driftRate=0;r.driftDirection=0;r.sideSpeed=0;r.cornerScrub=0;
        }
    }
}
function traffic(race) {
    const {racers,field}=race;
    for (let i=0;i<racers.length;i++) for (const b of racers.slice(i+1)) {
        const a=racers[i];
        if (a.finish!==null || b.finish!==null) continue;
        const gap=wrap(a.distance-b.distance+LENGTH/2)-LENGTH/2;
        const overlap=2.85-Math.abs(a.lane-b.lane);
        if (Math.abs(gap)>=5.6 || overlap<=0) continue;
        const push=(Math.sign(a.lane-b.lane) || 1)*overlap;
        const massA=field[a.id].handling.mass,massB=field[b.id].handling.mass,total=massA+massB;
        const limitA=hullLaneLimit(a,field[a.id]),limitB=hullLaneLimit(b,field[b.id]);
        a.lane=clamp(a.lane+push*massB/total,-limitA,limitA);
        b.lane=clamp(b.lane-push*massA/total,-limitB,limitB);
        const back=gap>0?b:a, front=back===a?b:a;
        back.speed=Math.min(back.speed,front.speed+1);
    }
}
export function stepRace(race,input={}) {
    race.events.length=0;
    if (race.phase==='countdown') {
        race.countdown=Math.max(0,race.countdown-STEP);
        if (race.countdown<1e-8) race.phase='running';
        return;
    }
    if (race.phase!=='running') return;
    race.time=++race.tick*STEP;
    const inputs=race.racers.map(r => r.id ? opponentInput(race,r) : input);
    for (const r of race.racers) drive(race,r,inputs[r.id]);
    traffic(race);
    advanceShells(race);
    // Fire from the resolved chassis pose. A new shell starts this tick at the tip.
    for (const r of race.racers) {
        if (r.finish===null && inputs[r.id].fire && r.cooldown<=0) fire(race,r);
    }
    if (race.racers[0].finish!==null) race.phase='finished';
}
