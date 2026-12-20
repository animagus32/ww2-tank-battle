import test from 'node:test';
import assert from 'node:assert/strict';
import {groupLineup,lineupSize,lineupTags,resolveMapLineup,sameLineup} from '../lib/orchard-lineup.mjs';
import {defaultRosterForMap,enemyFactionOf,normalizeRoster,rosterCost,swapRosterCamp} from '../lib/orchard-game.mjs';
import {mapList} from '../lib/orchard-maps.mjs';
import vehicles from '../lib/orchard-vehicles.json' with {type:'json'};

test('every battlefield keeps its own valid default lineup recognized as the map default',()=>{
    const defaults=mapList.map(entry=>{
        const {roster,origin}=resolveMapLineup(entry.id,null);
        assert.deepEqual(roster,normalizeRoster(entry.roster),entry.id+' default changed during normalization');
        assert.deepEqual(roster,entry.roster,entry.id+' default should already be normalized');
        assert.equal(origin,'map');
        return JSON.stringify(roster);
    });
    assert.equal(new Set(defaults).size,mapList.length,'each battlefield should have a distinct default');
});

test('every battlefield default fields distinct vehicle types and spreads across the garage',()=>{
    const seen=new Set();
    for(const entry of mapList){
        const {friendly,enemy,playerIndex}=entry.roster;
        assert.equal(friendly[playerIndex],friendly[0],entry.id+' default lead should stay first');
        for(const side of ['friendly','enemy']){
            const types=entry.roster[side];
            assert.ok(types.length>=4,`${entry.id} ${side} should field at least 4 vehicles`);
            const camp=side==='friendly'?entry.roster.friendlyFaction:enemyFactionOf(entry.roster.friendlyFaction);
            // The Axis garage contains five distinct vehicles and can fill six slots.
            assert.equal(new Set(types).size,Math.min(types.length,camp==='axis'?5:12),`${entry.id} ${side} repeats a vehicle type`);
            assert.ok(new Set(types.map(t=>vehicles[t].faction)).size>=2,`${entry.id} ${side} should represent multiple nations`);
            assert.ok(rosterCost(types)<=100,`${entry.id} ${side} exceeds the opening budget`);
            for(const type of types)seen.add(type);
        }
        assert.ok(Math.abs(rosterCost(friendly)-rosterCost(enemy))<=5,entry.id+' opening is lopsided');
    }
    assert.equal(seen.size,Object.keys(vehicles).length,'default lineups should cover every vehicle in the garage');
});

test('switching camps on symmetric map defaults swaps sides cleanly without breaking balance',()=>{
    for(const entry of mapList){
        const flipped=swapRosterCamp(entry.roster,enemyFactionOf(entry.roster.friendlyFaction));
        assert.deepEqual(flipped.friendly,entry.roster.enemy,entry.id+' flipped friendly');
        assert.deepEqual(flipped.enemy,entry.roster.friendly,entry.id+' flipped enemy');
        assert.ok(Math.abs(rosterCost(flipped.friendly)-rosterCost(flipped.enemy))<=5,entry.id+' flipped cost');
        const roundTrip=swapRosterCamp(flipped,entry.roster.friendlyFaction);
        assert.equal(sameLineup(roundTrip,entry.roster),true,entry.id+' round-trip camp swap');
    }
    const asymmetric={friendlyFaction:'allies',mixed:false,playerIndex:0,friendly:['greyhound'],enemy:['panzer4','panzer4','panzer4','panzer4']};
    const fallback=swapRosterCamp(asymmetric,'axis');
    assert.equal(fallback.friendlyFaction,'axis');
    assert.deepEqual([fallback.friendly.length,fallback.enemy.length],[1,4]);
});

test('saved lineups stay custom unless they equal the current map default',()=>{
    const saved={friendlyFaction:'allies',mixed:false,playerIndex:1,
        friendly:['sherman','sherman','chaffee'],enemy:['panzer4','tiger1']};
    const resolved=resolveMapLineup('town',saved);
    assert.equal(resolved.origin,'saved');
    assert.deepEqual(resolved.roster,normalizeRoster(saved));

    const sameAsDefault=resolveMapLineup('station',defaultRosterForMap('station'));
    assert.equal(sameAsDefault.origin,'map');
    assert.deepEqual(sameAsDefault.roster,normalizeRoster(defaultRosterForMap('station')));

    const normalizedSame={...defaultRosterForMap('town'),enemy:['sherman','tiger1']};
    assert.equal(resolveMapLineup('town',normalizedSame).origin,'saved','invalid camp members can turn a saved lineup into a custom setup');
});

test('lineup groups count repeated types in first-seen order and retain seat indexes',()=>{
    assert.deepEqual(groupLineup(['sherman','chaffee','sherman','tiger1','chaffee']),[
        {type:'sherman',count:2,indexes:[0,2]},
        {type:'chaffee',count:2,indexes:[1,4]},
        {type:'tiger1',count:1,indexes:[3]}
    ]);
    assert.deepEqual(groupLineup(['panhard178','panhard178']),[
        {type:'panhard178',count:2,indexes:[0,1]}
    ]);
    assert.deepEqual(groupLineup([]),[]);
    assert.deepEqual(groupLineup(),[]);
});

test('lineup summaries include counts only when a type repeats',()=>{
    assert.equal(lineupSize(['sherman','chaffee'],['panzer4','panzer4','sdkfz222']),'2v3');
    assert.equal(lineupTags(['sherman','chaffee','sherman']),'M4 ×2 / M24');
    assert.equal(lineupTags([]),'');
});

test('lineup equality is sensitive to order, lead seat, faction and mixed flag',()=>{
    const base={friendlyFaction:'allies',mixed:false,playerIndex:0,
        friendly:['sherman','chaffee'],enemy:['panzer4','sdkfz222']};
    assert.equal(sameLineup(base,{...base,friendly:[...base.friendly]}),true);
    assert.equal(sameLineup(base,{...base,friendly:['chaffee','sherman']}),false,'order matters');
    assert.equal(sameLineup(base,{...base,playerIndex:1}),false,'lead seat matters');
    assert.equal(sameLineup(base,{...base,mixed:true}),false,'mixed flag matters');
    assert.equal(sameLineup(base,{...base,friendlyFaction:'axis'}),false,'faction matters');
    assert.equal(sameLineup(base,{...base,enemy:['panzer4']}),false,'enemy list matters');
    assert.equal(sameLineup(base,null),false);
    assert.equal(sameLineup(null,base),false);
});
