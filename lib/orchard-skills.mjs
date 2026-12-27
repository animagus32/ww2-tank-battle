// Commander skills for the orchard battle.
// The rules live here so the page only has to press a button; every effect is driven by the
// match clock, so a paused or restored match behaves exactly like a running one.
export const skillSpec=Object.freeze({
    smoke:Object.freeze({
        id:'smoke',label:'烟幕',key:'1',cooldown:25,duration:12,radius:7,castDistance:16,height:6
    }),
    repair:Object.freeze({
        id:'repair',label:'紧急抢修',key:'3',cooldown:30,duration:3,mobilityScale:.5
    })
});
export const skillList=Object.freeze(Object.values(skillSpec));
export const skillIds=Object.freeze(skillList.map(s=>s.id));

export function createSkillState(){
    return {smoke:{readyAt:0},repair:{readyAt:0,until:0}};
}
export function skillCooldownLeft(s,id){
    const spec=skillSpec[id],slot=s?.skills?.[id];
    if(!spec||!slot)return 0;
    return Math.max(0,slot.readyAt-(s.time??0));
}
export function skillReady(s,id){
    if(id==='repair'){
        const p=s.player;
        if(!(p.trackTimer>0||p.engineTimer>0||p.turretTimer>0))return false;
    }
    return Object.hasOwn(skillSpec,id) && skillCooldownLeft(s,id)<=0;
}
/** Smoke blocks the line of sight but never stops a shell. */
export function smokeBlocks(s,x,z,y=2){
    const smokes=s?.smokes;
    if(!smokes?.length)return false;
    for(const smoke of smokes){
        if(y>(smoke.height??6))continue;
        if(Math.hypot(x-smoke.x,z-smoke.z)<=(smoke.radius??7))return true;
    }
    return false;
}
export function repairActive(s){
    const slot=s?.skills?.repair;
    return Boolean(slot&&slot.until&&(s.time??0)<slot.until);
}

export function updateSkills(s,dt,hooks){
    const repair=s.skills?.repair;
    if(repair&&repair.until&&s.time>=repair.until){
        repair.until=0;
        hooks?.onRepair?.();
    }
    if(s.smokes?.length){
        s.smokes=s.smokes.filter(smoke=>smoke.until>s.time);
    }
}
