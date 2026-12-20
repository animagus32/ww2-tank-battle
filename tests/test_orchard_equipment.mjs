import test from 'node:test';
import assert from 'node:assert/strict';
import {english} from '../lib/i18n/translate.mjs';
import vehicles from '../lib/orchard-vehicles.json' with {type:'json'};
import {armedState,blastScale,driveSpeed,equipmentStats,spendRound,tickWeapon} from '../lib/orchard-equipment.mjs';
import {beginGame,changeRosterFaction,createGame,evaluateArmorHit,stepGame} from '../lib/orchard-game.mjs';
import {mapList} from '../lib/orchard-maps.mjs';

test('every vehicle accelerates, coasts, brakes before reversing and reloads at its published rate',()=>{
    const dt=1/60;
    assert.equal(Object.keys(vehicles).length,17);
    for(const [type,spec] of Object.entries(vehicles)){
        const {drive,weapon}=spec,top=drive.forwardKmh/3.6,reverse=-drive.reverseKmh/3.6;
        let speed=0;
        for(let i=0;i<Math.round(drive.timeTo90*60);i++)speed=driveSpeed(speed,top,drive,dt);
        assert.ok(Math.abs(speed-.9*top)<1e-7,type);
        for(let i=0;i<200;i++)speed=driveSpeed(speed,top,drive,dt);
        assert.equal(speed,top,type);
        const coast=driveSpeed(speed,0,drive,dt),brake=driveSpeed(speed,reverse,drive,dt);
        assert.ok(brake>0 && brake<coast && coast<speed,type);
        let crossedZero=false;
        for(let i=0;i<1200;i++){
            speed=driveSpeed(speed,reverse,drive,dt);
            if(speed===0)crossedZero=true;
        }
        assert.ok(crossedZero,type);assert.equal(speed,reverse,type);
        const gun=armedState(weapon);
        spendRound(gun,weapon);
        for(let i=1;i<Math.round(weapon.interval*60);i++)assert.equal(tickWeapon(gun,weapon,dt),false,type);
        assert.equal(tickWeapon(gun,weapon,dt),true,type);
        assert.equal(gun.ammo,weapon.magazine?weapon.magazine-1:1,type);
        for(const label of equipmentStats(spec))assert.doesNotMatch(english(label),/\p{Script=Han}/u,type);
    }
    assert.equal(new Set(Object.values(vehicles).map(v=>blastScale(v.caliber))).size,5);
});

test('heavy vehicles start faster in either gear without shortening stops or outpacing mediums',()=>{
    const previous={pershing:7,tiger1:7.5,tiger2:8.5,kv1:7.8,kv2:9,churchill7:6.4};
    const dt=1/60;
    for(const [type,timeTo90] of Object.entries(previous)){
        const {drive}=vehicles[type];
        const original={forwardKmh:drive.forwardKmh,reverseKmh:drive.reverseKmh,timeTo90};
        for(const top of [drive.forwardKmh/3.6,-drive.reverseKmh/3.6]){
            const start=driveSpeed(0,top,drive,dt);
            const gain=start/driveSpeed(0,top,original,dt);
            assert.ok(gain>1.08 && gain<1.20,type);
            assert.ok(Math.abs(start)<Math.abs(driveSpeed(0,top,vehicles.m1542.drive,dt)),type);
            for(const target of [0,-top]){
                const stop=spec=>driveSpeed(top,target,spec,dt);
                assert.ok(Math.abs(stop(drive)-stop(original))<1e-10,type);
            }
        }
    }
});

test('steeper grades progressively change acceleration and cruising speed in either gear',()=>{
    const {drive}=vehicles.panzer4,dt=1/60;
    for(const top of [drive.forwardKmh/3.6,-drive.reverseKmh/3.6]){
        let previousStart=Infinity,previousCruise=Infinity;
        for(const travelGrade of [-.20,-.10,0,.10,.20]){
            const forwardGrade=travelGrade*Math.sign(top);
            const next=(speed,target)=>driveSpeed(speed,target,drive,dt,false,1,forwardGrade);
            const start=next(0,top);
            let cruise=top;
            for(let i=0;i<1200;i++)cruise=next(cruise,top);
            assert.ok(Math.abs(start)<previousStart && Math.abs(cruise)<previousCruise);
            if(travelGrade===0)assert.equal(cruise,top);
            assert.equal(next(0,0),0);
            previousStart=Math.abs(start);
            previousCruise=Math.abs(cruise);
        }
    }
});

test('each shooter deals its own penetrating damage and the autocannon never detonates a target',()=>{
    for(const [type,{weapon}] of Object.entries(vehicles)){
        const s=createGame(12,{mixed:true,friendly:[type],enemy:['sherman']},'easy','town','respawn');
        const target=s.enemies[0];
        s.rules={...s.rules,detonationChance:weapon.burst?1:0};
        if(weapon.burst)target.hp=target.maxHp/4;
        Object.assign(target,{x:-30,z:7.8,angle:0,gun:0,trackTimer:30,nextShotAt:100});
        const board=mapList[0].board;
        beginGame(s);
        for(let i=0;i<(weapon.burst?3:1);i++){
            // An already penetrating shot isolates damage from the probability of penetration.
            s.shells.push({id:500+i,x:target.x,y:board.terrainHeight(target.x,target.z)+1,z:target.z,
                dx:0,dy:0,dz:0,friendly:true,player:true,shooterType:type,age:0});
            stepGame(s);
            const hit=s.events.find(e=>e.shotId===500+i);
            assert.equal(hit.damage,weapon.damage,type);
            assert.equal(hit.detonate,false,type);
        }
        assert.equal(s.report.player.damageDealt,weapon.damage*(weapon.burst?3:1),type);
    }
    assert.equal(evaluateArmorHit('tiger2','sdkfz222','front',1,30,'turret','mantlet').penChance,0);
});

test('faction changes preserve custom team sizes and the selected seat on every map',()=>{
    for(const map of mapList){
        for(const [friendly,enemy] of [[1,6],[2,3],[6,6]]){
            const custom={friendlyFaction:'allies',mixed:false,playerIndex:friendly-1,
                friendly:Array(friendly).fill('greyhound'),enemy:Array(enemy).fill('panzer4')};
            const axis=changeRosterFaction(custom,'axis');
            const game=createGame(11,axis,'normal',map.id);
            assert.equal(game.player.type,'sdkfz222');assert.equal(axis.playerIndex,friendly-1);
            assert.deepEqual([1+game.allies.length,game.enemies.length],[friendly,enemy]);
            const mixed=changeRosterFaction({...custom,mixed:true},'axis');
            assert.deepEqual(mixed.friendly,custom.friendly);assert.deepEqual(mixed.enemy,custom.enemy);
        }
    }
});

test('blocked reserves wait until a site is free and the final wave respects the enemy lineup cap',()=>{
    const s=createGame(82,{friendlyFaction:'fr',friendly:['panhard178','panhard178'],enemy:['sdkfz222']},'veteran','windmill','elimination');
    beginGame(s);s.enemies=[];
    s.mission.wave=s.mission.total;
    s.respawns.push({at:0,friendly:false,player:false,type:'sdkfz222',lives:0,fullArmor:true});
    const board=mapList.find(m=>m.id===s.map).board;
    s.wrecks=board.slots[s.spawnSides.enemy].map((p,i)=>({...s.player,...p,id:100+i,hp:0,destroyed:s.time}));
    stepGame(s);
    assert.equal(s.mode,'playing');assert.equal(s.enemies.length,0);assert.equal(s.respawns.length,1);
    s.wrecks=[];stepGame(s);
    assert.equal(s.enemies.length,1);assert.equal(s.respawns.length,0);
    s.enemies=[];stepGame(s);assert.equal(s.mode,'won');
});

test('a due points-match reinforcement fills an existing vacancy from the selected pool',()=>{
    const s=createGame(5,{friendlyFaction:'fr',friendly:['panhard178'],enemy:['sdkfz222']},'veteran','windmill','respawn');
    beginGame(s);s.enemies=[];s.time=s.waves.nextAt;
    s.respawns.push({type:'sdkfz222',friendly:false,at:s.time+10,lives:2});
    stepGame(s);
    assert.equal(s.waves.index,1);assert.equal(s.respawns.length,1);assert.equal(s.respawns[0].fullArmor,true);
    s.time+=2;stepGame(s);
    assert.deepEqual(s.enemies.map(v=>v.type),['sdkfz222']);assert.equal(s.respawns.length,0);
});
