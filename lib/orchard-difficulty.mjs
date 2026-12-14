// Difficulty tiers for the orchard battle. Every knob the enemy AI reads lives in this one
// table, so a balance pass only has to touch this file instead of hunting through the rules.
export const difficultyLevels=Object.freeze(['easy','normal','hard','veteran']);
export const defaultDifficulty='veteran';
export const difficultySpec=Object.freeze({
    easy:Object.freeze({
        tempo:.72,bloom:.052,lead:0,aimCos:.995,focus:0,flank:0,retreat:0,stagger:0,sightRange:82
    }),
    normal:Object.freeze({
        tempo:1,bloom:.035,lead:.25,aimCos:.995,focus:.2,flank:0,retreat:0,stagger:0,sightRange:82
    }),
    hard:Object.freeze({
        tempo:1.28,bloom:.023,lead:.6,aimCos:.996,focus:.5,flank:.35,retreat:.25,stagger:.35,sightRange:82
    }),
    veteran:Object.freeze({
        tempo:1.65,bloom:.017,lead:1,aimCos:.997,focus:.9,flank:.8,retreat:.4,stagger:.6,
        sightRange:120,contestObjective:true
    })
});
export const normalizeDifficulty=level=>difficultyLevels.includes(level)?level:defaultDifficulty;
export const specOf=level=>difficultySpec[normalizeDifficulty(level)];
export const tempoOf=level=>specOf(level).tempo;
export const bloomOf=level=>specOf(level).bloom;
// The enemy motor pool reads the tempo and the base dispersion from this pair.
export const enemyTempo=Object.freeze(Object.fromEntries(difficultyLevels.map(l=>[l,tempoOf(l)])));
export const enemyBloom=Object.freeze(Object.fromEntries(difficultyLevels.map(l=>[l,bloomOf(l)])));
