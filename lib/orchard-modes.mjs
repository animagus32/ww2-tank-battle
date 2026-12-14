// Battle mode presets. The values are the single source of truth for the rules that differ
// between the classic elimination match and the respawn attrition match.
const classic=Object.freeze({
    id:'classic',label:'经典模式',labelEn:'Classic',
    respawn:false,armorScale:1,detonationChance:0,immobilize:false,
    immobilizeTime:0,respawnDelay:0,respawnArmor:1,respawnArmorMin:1,
    scoreTarget:0,scoreKill:150,scoreRespawnKill:150,
    recon:false,skills:true,objective:false,waves:false
});
export const battleModes=Object.freeze({
    classic,
    elimination:Object.freeze({...classic,id:'elimination',label:'分波歼灭战',labelEn:'Wave elimination',waveTotal:3,recon:true}),
    defense:Object.freeze({...classic,id:'defense',label:'守城战',labelEn:'Town defense',waveTotal:4,recon:true,defend:true}),
    respawn:Object.freeze({
        id:'respawn',label:'复活模式',labelEn:'Respawn',
        respawn:true,armorScale:.88,detonationChance:.16,immobilize:true,
        immobilizeTime:9,respawnDelay:12,respawnArmor:.5,respawnArmorMin:1,
        scoreTarget:1500,scoreKill:150,scoreRespawnKill:60,
        recon:true,skills:true,objective:true,waves:true
    })
});
export const battleModeList=Object.freeze(Object.values(battleModes));
// The story has a fixed map and cast. It is launched separately from the skirmish presets.
export const defaultBattleMode='respawn';
export const getBattleMode=id=>battleModes[id]??battleModes[defaultBattleMode];
// The score goal of a respawn match can be set between 100 and 5000 points.
export const scoreTargetRange=Object.freeze({min:100,max:5000,step:1});
export function normalizeScoreTarget(value,fallback=battleModes[defaultBattleMode].scoreTarget){
    const number=Number(value);
    if(!Number.isFinite(number)||number<=0)return fallback;
    return Math.min(scoreTargetRange.max,Math.max(scoreTargetRange.min,Math.round(number)));
}
// A hit on these zones is more likely to cook off the ammunition.
export const detonationZoneScale=Object.freeze({
    upperGlacis:.6,lowerGlacis:1,tracks:.5,hullSide:1,engine:2.2,
    mantlet:.6,turretSide:.8,turretRear:.9,cupola:.8,hullRoof:.8,belly:1.2,inside:1
});
