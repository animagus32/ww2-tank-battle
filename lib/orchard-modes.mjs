// Battle mode presets. The values are the single source of truth for the rules that differ
// between the classic elimination match and the respawn attrition match.
export const battleModes=Object.freeze({
    classic:Object.freeze({
        id:'classic',label:'经典模式',labelEn:'Classic',
        respawn:false,armorScale:1,detonationChance:0,immobilize:false,
        immobilizeTime:0,respawnDelay:0,respawnArmor:1,respawnArmorMin:1,
        scoreTarget:0,scoreKill:150,scoreRespawnKill:150
    }),
    respawn:Object.freeze({
        id:'respawn',label:'复活模式',labelEn:'Respawn',
        respawn:true,armorScale:.88,detonationChance:.16,immobilize:true,
        immobilizeTime:9,respawnDelay:12,respawnArmor:.5,respawnArmorMin:1,
        scoreTarget:600,scoreKill:150,scoreRespawnKill:60
    })
});
export const battleModeList=Object.freeze(Object.values(battleModes));
export const defaultBattleMode='respawn';
export const getBattleMode=id=>battleModes[id]??battleModes[defaultBattleMode];
// A hit on these zones is more likely to cook off the ammunition.
export const detonationZoneScale=Object.freeze({
    upperGlacis:.6,lowerGlacis:1,tracks:.5,hullSide:1,engine:2.2,
    mantlet:.6,turretSide:.8,turretRear:.9,cupola:.8,hullRoof:.8,belly:1.2,inside:1
});
