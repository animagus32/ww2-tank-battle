// Timers run in simulation seconds. The exhibit uses the same gun cycle as the battle.
export function armedState(weapon){
    return {ammo:weapon.magazine??1,burstCount:0,cooldown:0,cycleDuration:0,refilling:false};
}

export function startReload(unit,weapon){
    unit.refilling=true;
    unit.cooldown=unit.cycleDuration=weapon.reload??weapon.interval;
    unit.burstCount=0;
}

export function spendRound(unit,weapon){
    unit.ammo--;
    if(unit.ammo===0){startReload(unit,weapon);return;}
    unit.burstCount++;
    const burstEnd=unit.burstCount===weapon.burst;
    unit.cooldown=unit.cycleDuration=burstEnd?weapon.burstDelay:weapon.interval;
    if(burstEnd)unit.burstCount=0;
}

export function tickWeapon(unit,weapon,dt){
    if(unit.cooldown<=0)return false;
    const left=unit.cooldown-dt;
    unit.cooldown=left>1e-9?left:0;
    if(unit.cooldown>0)return false;
    if(unit.refilling)unit.ammo=weapon.magazine??1;
    unit.refilling=false;
    return true;
}

export const driveSpec=Object.freeze({playerSteer:1.65,playerTurret:3.6,aiSteer:1.95});

// Seconds to stop from full speed on level ground. Heavy vehicles keep their
// braking and coasting distances when their acceleration is tuned separately.
export function stoppingTime(drive,braking=true){
    const brake=drive.brakeTime??drive.timeTo90*.4;
    return braking?brake:brake*(.85/.4);
}

// Speeds are signed metres/second. Opposite throttle brakes to zero before reversing.
export function driveSpeed(speed,target,drive,dt,activeBrake=false,power=1,forwardGrade=0){
    const forward=drive.forwardKmh/3.6,reverse=drive.reverseKmh/3.6;
    const limit=speed<0?reverse:forward;
    const grade=forwardGrade*Math.sign(speed||target);
    // A 10% climb costs 20% of pulling acceleration and cruising speed.
    // The curve levels off on steep terrain and mirrors for descents.
    const gradeFactor=1-.6*grade/(.20+Math.abs(grade));
    const opposing=speed*target<0;
    const goal=opposing?0:target*gradeFactor;
    const accelerating=Math.abs(goal)>Math.abs(speed);
    const top=(target<0?reverse:forward)*gradeFactor;
    const base=power*.9*top/drive.timeTo90;
    const rate=accelerating?base*(Math.abs(speed)>=.9*top-1e-8 ? .5 : 1):
        limit/(stoppingTime(drive,opposing||activeBrake)*gradeFactor);
    return speed+Math.sign(goal-speed)*Math.min(Math.abs(goal-speed),rate*dt);
}

export function equipmentStats({drive,weapon,plates}){
    return [
        '正/侧/后装甲 '+[plates.front,plates.side,plates.rear].join('/'),
        '前进/倒车 '+drive.forwardKmh+'/'+drive.reverseKmh+' km/h',
        '提至九成极速 '+drive.timeTo90+' s',
        weapon.burst?'三发短连射 · '+weapon.interval+' s · 9 发弹匣 · 换匣 '+weapon.reload+' s':'装填 '+weapon.interval+' s',
        '侧面击穿伤害 '+weapon.damage,
    ];
}

// Shared scale for muzzle flash, shell strikes and the low-frequency gun report.
export function blastScale(caliber){
    if(caliber>=150)return 1.5;
    if(caliber>=88)return 1.24;
    if(caliber>=60)return 1;
    if(caliber>20)return .88;
    return .80;
}
