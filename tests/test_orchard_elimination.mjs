import test from 'node:test';
import assert from 'node:assert/strict';
import {
    aimPoint,beginGame,campOf,canReviveUnit,createGame,defaultReviveUnit,eliminationLineups,enemyFactionOf,
    lostMissionUnits,missionLineups,normalizeRoster,pauseGame,rosterCost,setFriendlyFire,spawnTank,stepGame,swapRosterCamp
} from '../lib/orchard-game.mjs';
import {battleTypes} from '../lib/orchard-lineup.mjs';
import {boardOf,mapList} from '../lib/orchard-maps.mjs';
import {summarize} from '../lib/orchard-report.mjs';
import vehicles from '../lib/orchard-vehicles.json' with {type:'json'};

function checkLineups(roster,strict=true,mapId){
    const original=structuredClone(roster);
    const camp=t=>campOf(vehicles[t].faction);
    for(const [mode,total] of [['elimination',5],['defense',6]]){
        const waves=missionLineups(roster,mode,mapId);
        assert.equal(waves.length,total);
        if(mapId&&mode==='elimination'){
            const costs=roster.enemy.length===4?[20,29,41,50,64]:[25,43,55,76,94];
            assert.deepEqual(waves.map(rosterCost),costs,mapId);
            assert.deepEqual(waves.map(w=>w.filter(t=>vehicles[t].role==='重型').length),[0,0,0,1,2]);
            assert.ok(waves[4].every(t=>['重型','中型'].includes(vehicles[t].role)));
            assert.equal(waves[4].length,roster.enemy.length);
            assert.deepEqual(createGame(7,roster,'normal',mapId,mode).mission.lineups,waves);
        }else{
            assert.deepEqual(waves.at(-1),original.enemy);
            if(strict)assert.ok(rosterCost(waves[0])<=Math.round(rosterCost(roster.enemy)*.4));
        }
        assert.ok(waves[0].every(t=>['轻型','轮式侦察车'].includes(vehicles[t].role)));
        for(const [i,wave] of waves.entries()){
            assert.ok(wave.length>=1 && wave.length<=roster.enemy.length);
            assert.ok(wave.every(t=>roster.enemy.some(e=>camp(t)===camp(e))));
            const heavies=wave.filter(t=>vehicles[t].role==='重型').length;
            if(i<total-1)assert.ok(heavies<=(i===total-2?1:0));
            if(!i)continue;
            assert.ok(wave.length>=waves[i-1].length);
            const growth=rosterCost(wave)-rosterCost(waves[i-1]);
            // A one-seat Axis team has only five vehicle prices for six defense waves.
            const repeat=mode==='defense'&&roster.enemy.length===1&&camp(roster.enemy[0])==='axis'&&i===1;
            assert.ok(strict&&!repeat?growth>0:growth>=0,JSON.stringify(waves));
        }
        assert.deepEqual(battleTypes(roster,mode,mapId),[...new Set([...roster.friendly,...waves.flat()])]);
        assert.deepEqual(missionLineups(roster,mode,mapId),waves);
    }
    assert.deepEqual(roster,original);
}

test('both sides spend the same five wave budgets on every map, introducing heavies in waves four and five',()=>{
    for(const {id,roster} of mapList){
        checkLineups(roster,true,id);
        checkLineups(swapRosterCamp(roster,enemyFactionOf(roster.friendlyFaction)),true,id);
    }
    const town=createGame(7,undefined,'normal','town','elimination');
    assert.deepEqual(town.mission.lineups,eliminationLineups(town.roster));
    assert.deepEqual(town.enemies.map(v=>v.type),town.mission.lineups[0]);
    assert.deepEqual(town.mission.lineups.map(rosterCost),[25,43,55,76,94]);
    assert.deepEqual(missionLineups(town.roster,'defense').map(rosterCost),[30,40,47,58,66,76]);
    for(const mode of ['classic','respawn']){
        const s=createGame(7,undefined,'normal','town',mode);
        assert.equal(s.mission,undefined);
        assert.deepEqual(s.enemies.map(v=>v.type),town.roster.enemy);
        assert.deepEqual(battleTypes(s.roster,mode),[...new Set([...s.roster.friendly,...s.roster.enemy])]);
    }
});

test('changing the lead keeps the wave plan and editing enemy seats sets a custom final wave',()=>{
    const roster=mapList.find(m=>m.id==='town').roster;
    const plan=eliminationLineups(roster);
    assert.deepEqual(eliminationLineups({...roster,playerIndex:1}),plan);
    const custom={...roster,enemy:['chaffee','sherman','kv1','chaffee','humber4']};
    checkLineups(custom);
    plan[4].pop();
    assert.equal(rosterCost(eliminationLineups(roster)[4]),94);
});

test('mixed and minimum-cost rosters of 1–6 vehicles never require extra seats or a larger budget',()=>{
    assert.deepEqual(missionLineups({enemy:['tiger2']},'defense').map(rosterCost),[5,5,8,11,21,32]);
    for(const friendlyFaction of ['allies','axis']){
        for(const enemy of [
            ['tiger2'],['tiger2','tiger2'],['tiger2','tiger2','tiger2'],
            ['tiger2','tiger2','tiger2','humber4'],['tiger2','tiger2','tiger1','sdkfz222','sdkfz222'],
            ['tiger2','tiger2','tiger1','panhard178','panhard178','m1542']
        ]){
            checkLineups(normalizeRoster({friendlyFaction,mixed:true,friendly:['sherman'],enemy}));
            checkLineups(normalizeRoster({friendlyFaction,mixed:true,friendly:['sherman'],enemy:enemy.map(()=>'panhard178')}),false);
        }
    }
});

test('the four intermissions restore each survivor once, preserving faults, wrecks and pause state',()=>{
    const roster={friendlyFaction:'axis',friendly:['tiger1','panzer4','m1542','sdkfz222'],enemy:['chaffee']};
    const s=createGame(7,roster,'normal','town','elimination');
    beginGame(s);
    const [ally,full,dead]=s.allies;
    dead.hp=0;
    for(let wave=1;wave<=5;wave++){
        assert.equal(s.mission.wave,wave);
        s.player.hp=1;ally.hp=4.75;ally.engineTimer=6;
        while(s.respawns.length){
            s.enemies=[];stepGame(s);
            assert.equal(s.enemies.length,1);
            assert.equal(s.mission.nextAt,null);
            assert.equal(s.player.hp,1);
        }
        s.enemies=[];stepGame(s);
        if(wave===5)break;
        assert.equal(s.player.hp,3);
        assert.equal(ally.hp,ally.maxHp);
        assert.ok(ally.engineTimer>5);
        assert.equal(dead.hp,0);assert.equal(full.hp,full.maxHp);
        assert.equal(s.mission.nextAt,s.time+8);
        const frozen=structuredClone(s);
        pauseGame(s);stepGame(s);pauseGame(s);
        assert.deepEqual(s,frozen);
        stepGame(s);stepGame(frozen);
        assert.deepEqual(s,frozen);assert.equal(s.player.hp,3);
        s.time=s.mission.nextAt;stepGame(s);
    }
    assert.equal(s.mode,'won');assert.equal(s.player.hp,1);
    assert.equal(summarize(s.report).waveRecovery,9);
    assert.deepEqual(s.events.filter(e=>e.kind==='wave-recovery').map(e=>[e.index,e.heal]),
        [[1,2.25],[2,2.25],[3,2.25],[4,2.25]]);
    const defense=createGame(7,roster,'normal','town','defense');
    beginGame(defense);defense.player.hp=1;defense.enemies=[];stepGame(defense);
    assert.equal(defense.player.hp,1);
    assert.equal(defense.mission.lineups.length,6);
});

function match(enabled=true,mode='elimination'){
    const s=createGame(147,{friendlyFaction:'allies',mixed:true,
        friendly:['sherman','sherman','sherman'],enemy:['sherman','sherman']},'normal','town',mode);
    // Keep identical armor on both sides regardless of the opening wave.
    if(s.mission)s.enemies=[-20,-34].map(x=>spawnTank(s,'sherman',{x,z:-42,angle:Math.PI},false));
    setFriendlyFire(s,enabled);
    beginGame(s);
    return s;
}

// Begin inside the test vehicle to isolate team eligibility, damage and scoring
// from the normal random impact rolls.
function contact(s,shooter,target){
    Object.assign(target,{x:-30,z:7.8,angle:0,gun:0,disabledUntil:100});
    s.shells.push({id:500,x:target.x,y:boardOf(s).terrainHeight(target.x,target.z)+1,z:target.z,
        dx:0,dy:0,dz:0,friendly:shooter.friendly,player:shooter.player,
        shooterId:shooter.id,shooterType:shooter.type,age:0});
    stepGame(s);
    return s.events.find(e=>e.shotId===500);
}

test('friendly fire is opt-out per elimination match and never hits the shooter',()=>{
    const initial=createGame(147,undefined,'normal','town','elimination');
    assert.equal(initial.rules.friendlyFire,true);
    for(const [enabled,mode] of [[false,'elimination'],[true,'classic'],[true,'respawn'],[true,'defense']]){
        const s=match(enabled,mode);
        assert.equal(contact(s,s.player,s.allies[0]),undefined);
    }
    const s=match();
    setFriendlyFire(s,false);
    assert.equal(s.rules.friendlyFire,true);
    assert.equal(contact(s,s.player,s.player),undefined);
});

test('a player shot meets the nearest teammate only when enabled, including after a snapshot',()=>{
    for(const enabled of [true,false]){
        const s=match(enabled);
        s.allies.length=s.enemies.length=1;
        const units=[s.player,s.allies[0],s.enemies[0]];
        for(const [i,v] of units.entries()){
            Object.assign(v,{x:-48+13*i,z:-42,angle:0,gun:0,pitch:0,disabledUntil:100});
        }
        assert.equal(aimPoint(s,s.player).target,'ally');
        stepGame(s,{fire:true,yaw:0,pitch:-.025});
        const saved=structuredClone(s);
        for(let i=0;i<9;i++){stepGame(s);stepGame(saved);}
        assert.deepEqual(saved,s);
        const impacts=s.events.filter(e=>e.targetId!=null&&e.shotId!=null);
        assert.equal(impacts.length,1);
        assert.equal(impacts[0].targetId,units[enabled?1:2].id);
        assert.equal(impacts[0].damage,enabled?.75:1.5);
        assert.equal(s.report.player.shots,1);
        assert.equal(s.report.player.misses,enabled?1:0);
    }
});

test('eliminating the last survivor cannot trigger a heal, even on a simultaneous clear',()=>{
    for(const wave of [1,5]){
        const s=match();
        s.mission.wave=wave;
        s.enemies=[];s.player.hp=.125;
        for(const v of s.allies)v.hp=0;
        // The teammate fired before being lost.
        contact(s,s.allies[0],s.player);
        assert.equal(s.mode,wave===1?'lost':'draw');
        assert.equal(s.player.hp,0);
        assert.equal(s.mission.nextAt,null);
        assert.equal(s.report.team.waveRecovery,0);
        assert.equal(s.report.team.friendlyFireKills,1);
    }
});

test('friendly fire deals half the equivalent normal damage and earns no credit on either side',()=>{
    for(const [from,to,opponentFrom,opponentTo] of [[0,1,0,3],[1,0,3,0],[2,1,1,3],[3,4,3,1]]){
        const run=(a,b,lethal)=>{
            const s=match(),units=[s.player,...s.allies,...s.enemies];
            if(lethal)units[b].hp=.125;
            return {s,event:contact(s,units[a],units[b])};
        };
        const normal=run(opponentFrom,opponentTo,false).event;
        const {s,event}=run(from,to,false);
        assert.equal(event.friendlyFire,true);
        assert.equal(event.damage,normal.damage*.5);
        assert.equal(s.report.recent[event.targetId],undefined);
        assert.equal(s.allies[0].lastPlayerHitAt,undefined);
        const lethal=run(from,to,true),end=lethal.s,report=summarize(end.report);
        assert.equal(lethal.event.kind,'wreck');assert.equal(lethal.event.damage,.125);
        assert.equal(lethal.event.points,0);assert.equal(lethal.event.assistPoints,0);
        assert.equal(end.wrecks.length,1);
        assert.deepEqual([end.score,end.enemyScore,end.defeated],[0,0,0]);
        assert.deepEqual([report.kills,report.assists,report.friendlyKills,report.enemyKills],[0,0,0,0]);
        assert.equal(report.damageDealt,0);assert.equal(report.hits,0);
        assert.equal(report.friendlyFireDamage,from===3?0:.125);
        assert.equal(report.friendlyFireKills,from===3?0:1);
        if(to===0){
            assert.equal(report.damageTaken,.125);assert.equal(report.deaths,1);
            assert.notEqual(end.player.id,lethal.event.targetId);
        }
    }
});

test('both computer teams hold fire when a teammate blocks the shot, then resume when clear',()=>{
    const s=match(),units=[s.player,...s.allies,...s.enemies];
    for(const [i,v] of units.entries()){
        const angle=i<3?0:Math.PI;
        Object.assign(v,{x:[-34,-48,-41,-27,-20][i],z:-42,angle,gun:angle,pitch:0,
            nextShotAt:0,disabledUntil:i===1||i===4?0:20});
    }
    stepGame(s);
    for(const i of [1,4])assert.equal(aimPoint(s,units[i]).target,'ally');
    assert.ok(!s.events.some(e=>e.kind==='fire'));
    units[0].hp=units[2].hp=units[3].hp=0;
    stepGame(s);
    assert.deepEqual(s.events.filter(e=>e.kind==='fire').map(e=>e.shooterId),[units[1].id,units[4].id]);
});

test('wave elimination and town defense allow reviving one lost friendly vehicle per wave deterministically',()=>{
    for(const mode of ['elimination','defense']){
        const roster={friendlyFaction:'axis',friendly:['panzer4','tiger1','m1542','m1542'],enemy:['chaffee']};
        const s=createGame(7,roster,'normal','town',mode);
        beginGame(s);
        assert.equal(s.mission.revivesLeft,1);
        assert.equal(canReviveUnit(s),false,'no losses yet');
        stepGame(s,{revive:s.allies[0].id});
        assert.equal(s.mission.revivesLeft,1,'living vehicles cannot be revived');

        const [lostA,lostB]=s.allies;
        lostA.hp=0;lostA.trackTimer=4;
        lostB.hp=0;
        assert.equal(canReviveUnit(s),true);
        assert.deepEqual(lostMissionUnits(s).map(v=>v.id),[lostA.id,lostB.id]);
        assert.equal(defaultReviveUnit(s).id,lostA.id,'highest-cost lost ally is the default pick');

        // Paused match refuses revival and preserves snapshot.
        pauseGame(s);
        const pausedSnap=structuredClone(s);
        stepGame(s,{revive:lostA.id});
        assert.deepEqual(s,pausedSnap);
        pauseGame(s);

        // Fixed-step determinism: reviving a manually chosen vehicle reproduces identically across snapshots.
        const replay=structuredClone(s);
        stepGame(s,{revive:lostB.id});
        stepGame(replay,{revive:lostB.id});
        assert.deepEqual(s,replay);
        assert.equal(s.mission.revivesLeft,0);
        assert.equal(s.mission.reviveAt,null);
        const revived=s.allies.find(v=>v.type==='m1542'&&v.hp>0);
        assert.ok(revived&&revived.id!==lostB.id);
        assert.equal(revived.hp,revived.maxHp);
        assert.equal(revived.trackTimer,0);
        assert.ok(s.events.some(e=>e.kind==='respawn'&&e.revived&&e.vehicleType==='m1542'));
        assert.equal(canReviveUnit(s),false,'second revive in same wave is blocked');

        // Clearing Wave 1 refreshes exactly 1 non-stacking revival credit with a fresh 20s countdown.
        s.respawns=[];s.enemies=[];s.events.length=0;
        stepGame(s);
        assert.equal(s.mission.nextAt,s.time+8);
        assert.equal(s.mission.revivesLeft,1);
        assert.equal(s.mission.reviveAt,s.time+20);
        assert.equal(canReviveUnit(s),true);
        // Shortcut G ({revive:true}) immediately revives the default highest-cost lost vehicle.
        stepGame(s,{revive:true});
        assert.equal(s.mission.revivesLeft,0);
        assert.equal(s.mission.reviveAt,null);
        assert.ok(s.allies.some(v=>v.type==='tiger1'&&v.hp===v.maxHp));

        // 20-second countdown starts on loss, pauses cleanly, and auto-revives default pick on expiry.
        const auto=createGame(7,roster,'normal','town',mode);
        beginGame(auto);
        auto.allies[0].hp=0;auto.allies[1].hp=0;
        stepGame(auto);
        assert.equal(auto.mission.reviveAt,auto.time+20);
        pauseGame(auto);const autoPaused=structuredClone(auto);stepGame(auto);assert.deepEqual(auto,autoPaused);pauseGame(auto);
        auto.time=auto.mission.reviveAt-.01;
        stepGame(auto);
        assert.equal(auto.mission.revivesLeft,0);
        assert.equal(auto.mission.reviveAt,null);
        assert.ok(auto.events.some(e=>e.kind==='respawn'&&e.revived&&e.vehicleType==='tiger1'));

        // Moving cleanly to Wave 2 without reviving in Wave 1 does not stack past 1.
        const fresh=createGame(7,roster,'normal','town',mode);
        beginGame(fresh);
        fresh.allies[0].hp=0;fresh.enemies=[];
        stepGame(fresh);
        assert.equal(fresh.mission.revivesLeft,1);
    }

    for(const mode of ['classic','respawn']){
        const other=createGame(7,undefined,'normal','town',mode);
        beginGame(other);
        other.allies[0].hp=0;
        assert.equal(canReviveUnit(other),false);
    }
});
