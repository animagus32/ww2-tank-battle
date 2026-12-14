// Paired trials using the same commander AI and fixed step as the battle page.
// node tools/orchard_roster_balance.mjs --match british --mode classic --seeds 12
// --trials also logs each seed, the west (command) team's visits and captures, and the final score.
import assert from 'node:assert/strict';
import {parseArgs} from 'node:util';
import {beginGame,createGame,rosterCost,rosterPresets,stepGame} from '../lib/orchard-game.mjs';
import {maps} from '../lib/orchard-maps.mjs';
import {difficultyLevels} from '../lib/orchard-difficulty.mjs';
import {insideCaptureZone} from '../lib/orchard-objective.mjs';

const presetTeams=p=>[p.friendly,p.enemy];
const usCompany=['pershing','pershing','sherman','sherman','chaffee','greyhound'];
const pairs={
    british:presetTeams(rosterPresets.britishArmour),
    french:presetTeams(rosterPresets.frenchArmour),
    scouts:[['tiger2'],['greyhound','greyhound','greyhound','greyhound','humber4','humber4']],
    light:[['tiger2'],['chaffee','chaffee','greyhound','greyhound']],
    full:[['tiger2','tiger1','tiger1','tiger1','sdkfz222'],usCompany],
    fullSix:[['tiger2','tiger2','tiger1','sdkfz222','sdkfz222','sdkfz222'],usCompany],
    soviet:[['t34','kv1','kv2'],['tiger1','tiger1','panzer4','sdkfz222','sdkfz222']],
    italian:[Array(4).fill('m1542'),['tiger1','panzer4']],
    humber:[Array(4).fill('humber4'),['panzer4','sdkfz222']]
};
const {values}=parseArgs({options:{
    match:{type:'string',default:'all'},maps:{type:'string',default:'town,station,airfield'},
    mode:{type:'string',default:'classic'},difficulty:{type:'string',default:'normal'},
    seeds:{type:'string',default:'8'},seconds:{type:'string',default:'240'},
    'first-seed':{type:'string',default:'100'},trials:{type:'boolean',default:false}
}});
const selected=values.match==='all'?Object.keys(pairs):values.match.split(',');
const mapIds=values.maps.split(',');
const seeds=Number(values.seeds),firstSeed=Number(values['first-seed']),seconds=Number(values.seconds);
assert(selected.every(k=>Object.hasOwn(pairs,k)),'Unknown matchup');
assert(mapIds.every(id=>Object.hasOwn(maps,id)),'Unknown map');
assert(['classic','respawn'].includes(values.mode)&&difficultyLevels.includes(values.difficulty),'Unknown mode or difficulty');
assert(Number.isSafeInteger(seeds)&&seeds>0&&Number.isSafeInteger(firstSeed)&&firstSeed>=0,'Invalid seed range');
assert(Number.isSafeInteger(seconds)&&seconds>0,'Invalid time limit');

const input={commander:true};
function play(friendly,enemy,map,seed){
    // Mixed rosters put the commander on the west side in both legs. Swapping
    // teams therefore swaps starting side, AI role and the controlled seat.
    const roster={friendlyFaction:'us',mixed:true,friendly,enemy,playerIndex:0};
    const game=createGame(seed,roster,values.difficulty,map,values.mode);
    assert.deepEqual(game.roster,roster,'Roster exceeds the game limits');
    beginGame(game);
    let entered=false,held=false,enemyHeld=false;
    for(let tick=0;tick<seconds*60&&game.mode==='playing';tick++){
        stepGame(game,input,1/60);
        if(values.trials&&game.rules.objective){
            entered||=[game.player,...game.allies].some(v=>v.hp>0&&insideCaptureZone(v,game.objective.zone));
            held||=game.objective.owner==='friendly';
            enemyHeld||=game.objective.owner==='enemy';
        }
        game.events.length=0;
    }
    if(values.trials)console.log(JSON.stringify({map,seed,friendly,enemy,outcome:game.mode,
        entered,held,enemyHeld,score:Math.round(game.score),enemyScore:Math.round(game.enemyScore)}));
    return game.mode;
}

console.log(`${values.mode} / ${values.difficulty} · ${seeds} seed pairs per map from ${firstSeed} · ${seconds}s limit`);
for(const name of selected){
    const [a,b]=pairs[name],cost=rosterCost(a);
    assert.equal(cost,rosterCost(b),'Unequal spend: '+name);
    console.log(`\n${name}: ${a.join('+')} vs ${b.join('+')} (${cost} per side)`);
    const rows=[];
    for(const map of mapIds){
        const row={map,wins:0,losses:0,draws:0,timeouts:0,westWins:0,eastWins:0};
        for(let i=0;i<seeds;i++){
            const seed=Math.imul(firstSeed+i,0x9e3779b1)>>>0;
            for(const swap of [false,true]){
                const result=play(swap?b:a,swap?a:b,map,seed);
                if(result==='playing')row.timeouts++;
                else if(result==='draw')row.draws++;
                else if(result===(swap?'lost':'won')){
                    row.wins++;
                    row[swap?'eastWins':'westWins']++;
                }else row.losses++;
            }
        }
        rows.push(row);
    }
    const total={map:'total'};
    for(const field of Object.keys(rows[0]).slice(1))total[field]=rows.reduce((n,row)=>n+row[field],0);
    console.table([...rows,total]);
}
