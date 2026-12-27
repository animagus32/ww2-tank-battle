import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
    aimBloomSpec,aimPoint,ballisticSpec,beginGame,campOf,classifyHitZone,createGame,damageByFace,defaultItRoster,defaultRoster,defaultSuRoster,
    enemyFactionOf,evaluateArmorHit,maxTeamSize,muzzle,normalizeRoster,pauseGame,ricochetSpec,
    rosterCost,rosterPresets,setDifficulty,solveGunAngles,stepGame,teamBudget,traceAimRay,zoneSpec
} from '../lib/orchard-game.mjs';
import {
    BASE,brickAt,coverHeight,fieldBounds,inField,orchardBuildings,
    orchardTrees,roadCover,roadZ,shellCoverHeight,terrainHeight,townBoard,townLandmarks,townPlaza
} from '../lib/orchard-board.mjs';
import {boardOf,mapList} from '../lib/orchard-maps.mjs';
import {sampleTrackDust} from '../lib/orchard-track-dust.mjs';
import {battleModes,normalizeScoreTarget} from '../lib/orchard-modes.mjs';
import vehicles from '../lib/orchard-vehicles.json' with {type:'json'};

function advance(s,n,controls=()=>({})){
    for(let i=0;i<n && s.mode==='playing';i++){
        stepGame(s,controls(s));s.events.length=0;
    }
}
// The default match is the respawn attrition mode. These cases pin the classic elimination rules.
const classicGame=(seed=147,roster=defaultRoster,difficulty='hard',mapId='town')=>createGame(seed,roster,difficulty,mapId,'classic');
test('difficulty changes reaction and traverse while preserving the gun cycle',()=>{
    const samples=['easy','normal','hard'].map(level=>{
        const game=createGame(147,'sherman',level),enemy=game.enemies[0];
        game.enemies=[enemy];game.allies.forEach(a=>{a.hp=0;});
        Object.assign(game.player,{x:-14,z:7.8,hp:100,invulnerable:100});
        Object.assign(enemy,{x:-22,z:7.8,angle:0,gun:Math.PI/2,trackTimer:60});
        beginGame(game);stepGame(game);
        const turn=Math.PI/2-enemy.gun,shots=[];
        for(let i=1;i<22*60;i++){
            stepGame(game);
            if(enemy.fired===game.time)shots.push(game.time);
        }
        return {turn,first:shots[0],interval:shots[1]-shots[0]};
    });
    const [easy,normal,hard]=samples;
    assert.ok(easy.turn<normal.turn && normal.turn<hard.turn);
    assert.ok(easy.first>normal.first && normal.first>hard.first);
    for(const sample of samples)assert.ok(sample.interval>=vehicles[createGame(147,'sherman').enemies[0].type].weapon.interval-1e-8);
});
test('defaultRoster starts as Axis Panzer IV against Allies while legacy national codes migrate cleanly',()=>{
    assert.equal(defaultRoster.friendlyFaction,'axis');
    assert.equal(defaultRoster.friendly[0],'panzer4');
    const game=createGame(147);
    assert.equal(game.roster.friendlyFaction,'axis');
    assert.equal(game.player.type,'panzer4');
    const us=normalizeRoster({friendlyFaction:'us',mixed:false});
    assert.equal(us.friendlyFaction,'allies');
    assert.deepEqual(us.friendly,['sherman','sherman','chaffee']);
    assert.deepEqual(us.enemy,['panzer4','panzer4','sdkfz222']);
});
test('switching a paused match rescales pending enemy timers and preserves the match',()=>{
    const game=createGame(147);
    assert.equal(game.difficulty,'veteran');
    assert.deepEqual(createGame(147,defaultRoster,'unknown'),game);
    beginGame(game);advance(game,60);pauseGame(game);
    const enemy=game.enemies[0];
    enemy.cooldown=2;enemy.nextShotAt=game.time+3;
    const before=structuredClone(game);
    setDifficulty(game,'easy');
    assert.equal(enemy.cooldown,2);
    assert.ok(enemy.nextShotAt>game.time+3);
    const paused=structuredClone(game);
    stepGame(game);assert.deepEqual(game,paused);
    assert.deepEqual(game.player,before.player);assert.deepEqual(game.allies,before.allies);
    setDifficulty(game,'veteran');
    assert.ok(Math.abs(enemy.cooldown-2)<1e-9);
    assert.ok(Math.abs(enemy.nextShotAt-game.time-3)<1e-9);
});
test('Allies and Axis rosters support multi-nation camp pools while preserving patrol presets',()=>{
    for(const [faction,type,preset] of [['gb','humber4','britishPatrol'],['fr','panhard178','frenchPatrol']]){
        const migrated=normalizeRoster({friendlyFaction:faction});
        assert.equal(migrated.friendlyFaction,'allies');
        assert.deepEqual(migrated.friendly,['sherman','sherman','chaffee']);
        const saved=normalizeRoster(JSON.parse(JSON.stringify(rosterPresets[preset])));
        assert.deepEqual(saved.friendly,[type,type]);
        assert.deepEqual(saved.enemy,['sdkfz222','sdkfz222']);
        assert.deepEqual(normalizeRoster({friendlyFaction:'allies',friendly:['unknown','sherman']}).friendly,['sherman']);
    }
    const crossNationAllies=normalizeRoster({friendlyFaction:'allies',mixed:false,friendly:['sherman','t34','churchill7'],enemy:['panzer4','m1542']});
    assert.deepEqual(crossNationAllies.friendly,['sherman','t34','churchill7']);
    assert.deepEqual(crossNationAllies.enemy,['panzer4','m1542']);
});
test('British and French armoured reinforcements retain their seats in Allied rosters',()=>{
    const british={friendlyFaction:'allies',friendly:['humber4','churchill7','staghound'],enemy:['panzer4'],playerIndex:2};
    const french={friendlyFaction:'allies',friendly:['panhard178','m4a2'],enemy:['panzer4'],playerIndex:1};
    for(const roster of [british,french]){
        const game=createGame(44,normalizeRoster(roster));
        assert.deepEqual(game.roster.friendly,roster.friendly);
        assert.equal(game.player.type,roster.friendly[roster.playerIndex]);
    }
    assert.equal(vehicles.staghound.wheels,4);
    assert.ok(vehicles.humber4.armor<vehicles.staghound.armor && vehicles.staghound.armor<vehicles.m4a2.armor);
    assert.ok(vehicles.m4a2.armor<vehicles.churchill7.armor);
    assert.ok(vehicles.churchill7.drive.forwardKmh<vehicles.m4a2.drive.forwardKmh);
});
test('all published rosters fit the opening budget and the new presets fund both sides equally',()=>{
    const prices=Object.values(vehicles).map(v=>v.cost);
    assert.ok(prices.every(cost=>Number.isInteger(cost)&&cost>0&&cost<=teamBudget));
    assert.equal(new Set(prices).size,prices.length);
    for(const roster of [...Object.values(rosterPresets),...mapList.map(map=>map.roster)]){
        const funded=normalizeRoster(roster);
        for(const side of ['friendly','enemy']){
            assert.deepEqual(funded[side],roster[side]);
            assert.ok(rosterCost(roster[side])<=teamBudget);
        }
    }
    for(const [preset,types] of [[rosterPresets.britishArmour,['churchill7','staghound']],
        [rosterPresets.frenchArmour,['m4a2','panhard178']]]){
        const s=createGame(101,preset);
        assert.deepEqual([s.player,...s.allies].map(v=>v.type),types);
        assert.equal(rosterCost(types),rosterCost(preset.enemy));
    }
});
test('over-budget saves keep the driver and the affordable seats in order on both teams',()=>{
    const saved={mixed:true,friendlyFaction:'de',playerIndex:5,
        friendly:['tiger2','tiger2','tiger2','panhard178','panzer4','tiger2'],
        enemy:['tiger2','tiger2','pershing','kv2','sdkfz222']};
    const game=createGame(147,saved),roster=game.roster;
    assert.deepEqual(roster.friendly,['tiger2','tiger2','panhard178','tiger2']);
    assert.deepEqual(roster.enemy,['tiger2','tiger2','pershing','sdkfz222']);
    assert.equal(roster.playerIndex,3);
    assert.equal(game.player.id,3);
    assert.deepEqual(normalizeRoster(roster),roster);
    const exact=['tiger2','tiger2','tiger1','sdkfz222','sdkfz222','sdkfz222'];
    assert.equal(rosterCost(exact),teamBudget);
    assert.deepEqual(normalizeRoster({...saved,enemy:exact}).enemy,exact);
});
test('every drivable type keeps its faction, model, movement and muzzle on either side',()=>{
    for(const [type,spec] of Object.entries(vehicles)){
        // The level airfield isolates the published flat-ground acceleration.
        const s=classicGame(991,type,'hard','airfield'),p=s.player,other=s.allies[0],board=boardOf(s);
        assert.equal(p.type,type);assert.equal(p.maxHp,spec.armor);
        assert.equal(new Set([p.type,other.type,...s.enemies.map(v=>v.type)]).size,other.type===type?3:4);
        assert.equal(campOf(vehicles[other.type].faction),campOf(spec.faction));
        assert.ok(s.enemies.every(v=>campOf(vehicles[v.type].faction)!==campOf(spec.faction)));
        assert.ok(campOf(spec.faction)!=='axis'?p.x<-50&&other.x<-50:p.x>50&&other.x>50);
        const tip=muzzle(p,board);
        assert.ok(Math.abs(tip.y-board.terrainHeight(p.x,p.z)-spec.tipZ)<1e-6);
        assert.ok(Math.abs(tip.x-p.x-spec.mount*Math.cos(p.angle)-spec.tipX*Math.cos(p.gun)+(spec.tipSide??0)*Math.sin(p.gun))<1e-6);
        beginGame(s);advance(s,12,()=>({drive:1}));assert.ok(Math.abs(p.travel-(12*13/2)/3600*.9*(spec.drive.forwardKmh/3.6)/spec.drive.timeTo90)<1e-6);
        p.hp=.75;other.ammo=2;
        s.shells.push({id:986,x:p.x,y:board.terrainHeight(p.x,p.z)+1,z:p.z,dx:0,dy:0,dz:0,player:false,friendly:false,age:0});
        stepGame(s);assert.equal(s.player,other);assert.equal(s.player.ammo,2);
        assert.equal(s.player.maxHp,vehicles[other.type].armor);
    }
});
test('the German and US motor pools each rotate through three distinct pairs in single-vehicle 2v2 shorthand',()=>{
    const dePairs=new Set(),usPairs=new Set(),partners=new Set();
    for(let i=0;i<64;i++){
        const seed=Math.imul(i,2654435761)>>>0;
        const match=createGame(seed,'sherman'),enemyTypes=match.enemies.map(v=>v.type);
        assert.equal(enemyTypes.length,2);
        assert.equal(new Set(enemyTypes).size,2);
        assert.deepEqual(createGame(seed,'sherman').enemies.map(v=>v.type),enemyTypes);
        dePairs.add(enemyTypes.sort().join('/'));
        const usOpps=createGame(seed,'tiger2').enemies.map(v=>v.type);
        assert.equal(usOpps.length,2);
        assert.equal(new Set(usOpps).size,2);
        usPairs.add(usOpps.sort().join('/'));
        partners.add(createGame(seed,'tiger2').allies[0].type);
    }
    assert.equal(dePairs.size,3);
    assert.equal(usPairs.size,3);
    assert.deepEqual(partners,new Set(['panzer4','tiger1']));
});
test('custom rosters support 1v1, 3v3, 6v6, asymmetric teams, faction swaps, mixed forces and lead selection',()=>{
    for(const preset of Object.values(rosterPresets)){
        const g=createGame(147,preset);
        assert.equal(1+g.allies.length,preset.friendly.length);
        assert.equal(g.enemies.length,preset.enemy.length);
        assert.equal(g.initialFriends,preset.friendly.length);
        assert.equal(g.initialEnemies,preset.enemy.length);
    }
    const swapped=normalizeRoster({friendlyFaction:'axis',mixed:false,friendly:['tiger2','sherman'],enemy:['chaffee','tiger1'],playerIndex:1});
    assert.equal(swapped.friendlyFaction,'axis');
    assert.deepEqual(swapped.friendly,['tiger2','panzer4']);
    assert.deepEqual(swapped.enemy,['chaffee','sherman']);
    assert.equal(swapped.playerIndex,1);

    const mixed=createGame(77,{
        friendlyFaction:'us',mixed:true,
        friendly:['sherman','tiger2','chaffee','panzer4','tiger1','greyhound'],
        enemy:['tiger2','tiger1','sherman','chaffee','panzer4','greyhound'],
        playerIndex:3
    });
    assert.equal(mixed.player.type,'panzer4');
    assert.equal(mixed.allies.length,maxTeamSize-1);
    assert.equal(mixed.enemies.length,maxTeamSize);
    assert.equal(mixed.initialFriends,6);
    assert.equal(mixed.initialEnemies,6);
    assert.ok([mixed.player,...mixed.allies].every(v=>v.friendly));
    assert.ok(mixed.enemies.every(v=>!v.friendly));
});
test('the Soviet motor pool fields both new types against Axis without moving the spawn envelope',()=>{
    // Spawn clearance comes from the largest halfLength/halfWidth in the whole roster, so the new
    // types must stay inside the Tiger II / Tiger I envelope or every existing opening would shift.
    const specs=Object.values(vehicles);
    assert.equal(Math.max(...specs.map(v=>v.halfLength)),3.08);
    assert.equal(Math.max(...specs.map(v=>v.halfWidth)),1.65);
    assert.deepEqual([vehicles.t34.faction,vehicles.kv1.faction,vehicles.t34.role,vehicles.kv1.role],['su','su','中型','重型']);
    assert.equal(enemyFactionOf('su'),'axis');assert.equal(enemyFactionOf('de'),'allies');assert.equal(enemyFactionOf('us'),'axis');

    const g=createGame(20240607,defaultSuRoster);
    assert.equal(g.roster.friendlyFaction,'allies');
    assert.deepEqual([g.player.type,...g.allies.map(v=>v.type)],['t34','t34','kv1']);
    assert.ok([g.player,...g.allies].every(v=>vehicles[v.type].faction==='su' && v.x<-50));
    assert.ok(g.enemies.every(v=>campOf(vehicles[v.type].faction)==='axis' && v.x>50));
    assert.deepEqual(rosterPresets.soviet3v3.friendly,defaultSuRoster.friendly);
    assert.deepEqual(rosterPresets.soviet3v3.enemy,defaultSuRoster.enemy);

    for(const type of ['t34','kv1']){
        const a=createGame(991,type),b=createGame(991,type);
        assert.deepEqual(a,b);
        assert.equal(a.player.type,type);assert.equal(a.allies.length,1);
        assert.ok(vehicles[a.allies[0].type].faction==='su' && a.allies[0].type!==type);
        assert.equal(a.enemies.length,2);
        assert.ok(a.enemies.every(v=>campOf(vehicles[v.type].faction)==='axis'));
        assert.ok(a.player.x<-50 && a.allies[0].x<-50);
        beginGame(a);advance(a,30,()=>({drive:1}));
        assert.ok(a.player.travel>0);
    }
});
test('the Italian motor pool joins the Axis camp against Allies without moving the spawn envelope',()=>{
    const specs=Object.values(vehicles);
    assert.equal(Math.max(...specs.map(v=>v.halfLength)),3.08);
    assert.equal(Math.max(...specs.map(v=>v.halfWidth)),1.65);
    assert.equal(vehicles.m1542.faction,'it');
    assert.equal(vehicles.kv2.faction,'su');
    assert.equal(enemyFactionOf('it'),'allies');
    assert.equal(enemyFactionOf('su'),'axis');

    const g=createGame(20240608,defaultItRoster);
    assert.equal(g.roster.friendlyFaction,'axis');
    assert.deepEqual([g.player.type,...g.allies.map(v=>v.type)],['m1542','m1542','m1542']);
    assert.ok([g.player,...g.allies].every(v=>vehicles[v.type].faction==='it' && v.x>50));
    assert.ok(g.enemies.every(v=>campOf(vehicles[v.type].faction)==='allies' && v.x<-50));
    assert.deepEqual(rosterPresets.italian3v3.friendly,defaultItRoster.friendly);
    assert.deepEqual(rosterPresets.italian3v3.enemy,defaultItRoster.enemy);

    // The single-vehicle shorthand pairs M15/42 with Axis armour against Allies.
    const solo=createGame(991,'m1542');
    assert.equal(solo.player.type,'m1542');
    assert.equal(solo.allies.length,1);
    assert.equal(campOf(vehicles[solo.allies[0].type].faction),'axis');
    assert.ok(solo.enemies.every(v=>campOf(vehicles[v.type].faction)==='allies'));
    assert.ok(solo.player.x>50 && solo.allies[0].x>50);

    // The Soviet pool keeps its old opening.
    const su=createGame(20240607,defaultSuRoster);
    assert.deepEqual([su.player.type,...su.allies.map(v=>v.type)],['t34','t34','kv1']);
    assert.deepEqual(su.enemies.map(v=>v.type),['panzer4','panzer4','tiger1']);

});
test('held autocannon fire delivers three groups, then reloads its magazine',()=>{
    const s=classicGame(147,'sdkfz222');beginGame(s);
    const frames=[];
    for(let frame=0;frame<=348;frame++){
        stepGame(s,{fire:true,pitch:.25});
        if(s.events.some(e=>e.kind==='fire'&&e.playerShot))frames.push(frame);
        s.events.length=0;
    }
    assert.deepEqual(frames,[0,12,24,72,84,96,144,156,168,348]);
});
test('an early refill blocks fire, freezes while paused and restores rounds only on completion',()=>{
    const s=classicGame(147,'sdkfz222');beginGame(s);const p=s.player;
    stepGame(s,{reload:true});assert.equal(p.cooldown,0);
    stepGame(s,{fire:true});stepGame(s,{reload:true,fire:true});
    assert.deepEqual([p.ammo,p.refilling,p.cooldown],[8,true,3]);
    const fired=p.fired;
    advance(s,45,()=>({reload:true,fire:true}));
    const remaining=p.cooldown;
    pauseGame(s);for(let i=0;i<240;i++)stepGame(s,{fire:true});
    assert.equal(p.cooldown,remaining);assert.equal(p.ammo,8);
    pauseGame(s);advance(s,Math.round(remaining*60)-1,()=>({fire:true}));
    assert.equal(p.fired,fired);assert.equal(p.ammo,8);
    stepGame(s,{});assert.equal(p.ammo,9);assert.equal(p.cooldown,0);
    assert.equal(s.events.filter(e=>e.kind==='loaded').length,1);
    stepGame(s,{fire:true});assert.equal(p.ammo,8);
    const fresh=classicGame(147,'sdkfz222').player;
    assert.deepEqual([fresh.ammo,fresh.cooldown,fresh.refilling],[9,0,false]);
});
test('matching player, allied and enemy vehicles launch together on the level runway',()=>{
    for(const type of Object.keys(vehicles)){
        for(const [drive,steer] of [[1,0],[-1,0],[1,1]]){
            const s=classicGame(147,{mixed:true,friendly:[type,type],enemy:[type]},'veteran','airfield');
            const p=s.player,crews=[s.allies[0],s.enemies[0]];
            Object.assign(p,{x:-50,z:0,angle:0});
            // Parallel lanes and fixed waypoints keep route planning out of the comparison.
            for(const [i,v] of crews.entries()){
                const z=i?12:-12,goal={x:0,z:z+50*steer};
                Object.assign(v,{x:p.x,z,angle:0,order:{kind:'move',...goal},route:[goal],
                    targetId:'order',nextRoute:2,backUpUntil:drive<0?2:0});
            }
            beginGame(s);
            for(let tick=0;tick<(steer?12:60);tick++){
                stepGame(s,{drive,steer});
                assert.ok(p.speed*drive>0);
                for(const v of crews){
                    for(const key of ['speed','travel','angle']){
                        assert.ok(Math.abs(p[key]-v[key])<1e-9,`${type} ${key} at tick ${tick+1}`);
                    }
                }
            }
        }
    }
});
test('driving is hull relative, reverse retraces the road, and pause freezes the scene',()=>{
    const s=createGame(147,'sherman');beginGame(s);
    const p=s.player,x=p.x,z=p.z;
    advance(s,60,()=>({drive:1}));
    const forwardTravel=p.travel;
    assert.ok(forwardTravel>0 && forwardTravel<p.speed);
    stepGame(s,{drive:-1});assert.ok(p.speed>0);
    advance(s,150,()=>({drive:-1}));
    assert.ok(p.speed<0 && p.travel<forwardTravel);
    const yaw=p.gun;
    advance(s,32,()=>({steer:1,yaw}));
    assert.ok(Math.abs(p.angle-yaw)>.5);assert.equal(p.gun,yaw);
    pauseGame(s);const frozen=JSON.stringify(s);
    stepGame(s,{drive:1,fire:true});assert.equal(JSON.stringify(s),frozen);
});
test('the western approach to town slows uphill travel and speeds downhill travel',()=>{
    function driveFrom(angle,throttle){
        const x=-70,s=classicGame(147,'panzer4','normal','town'),p=s.player;
        const drive=vehicles[p.type].drive;
        const speed=throttle*(throttle>0?drive.forwardKmh:drive.reverseKmh)/3.6;
        Object.assign(p,{x,z:0,angle,speed});
        beginGame(s);advance(s,30,()=>({drive:throttle}));
        return {speed:Math.abs(p.speed),distance:Math.abs(p.x-x)};
    }
    // The road climbs east here. Test both gears from the same position.
    for(const throttle of [1,-1]){
        const uphill=driveFrom(throttle>0?0:Math.PI,throttle),downhill=driveFrom(throttle>0?Math.PI:0,throttle);
        const flatSpeed=(throttle>0?vehicles.panzer4.drive.forwardKmh:vehicles.panzer4.drive.reverseKmh)/3.6;
        assert.ok(uphill.speed<flatSpeed && downhill.speed>flatSpeed);
        assert.ok(uphill.distance<flatSpeed*.5 && downhill.distance>flatSpeed*.5);
    }
});
test('each belt throws dust from its trailing end in forward, reverse and pivot motion',()=>{
    const v=createGame(147,'sherman').player;
    v.angle=0;v.z=roadZ(v.x,false);
    function sample(offset,speed,turnSpeed){
        const track={offset,distance:.61,sequence:0};
        return sampleTrackDust(track,{...v,speed,turnSpeed},1/60,2);
    }
    for(const side of [-1,1]){
        const offset=side*1.2;
        const forward=sample(offset,5.5,0),reverse=sample(offset,-3.4,0),pivot=sample(offset,0,1.22);
        assert.ok(forward.x<v.x && reverse.x>v.x);
        assert.equal(Math.sign(forward.z-v.z),side);
        assert.equal(Math.sign(pivot.x-v.x),side);
        assert.equal(sample(offset,0,0),undefined);
        assert.equal(sample(offset,1.22*offset,1.22),undefined);
    }
    const road=sample(1.2,5.5,0);
    v.z=17;
    const meadow=sample(1.2,5.5,0);
    assert.ok(meadow.strength<road.strength && meadow.life<road.life);
    assert.equal(meadow.y,terrainHeight(meadow.x,meadow.z)+.20);
});
test('cover takes a low shot while a high shot passes over the same brick stack',()=>{
    function fire(pitch){
        const s=createGame(147,'sherman');beginGame(s);
        const brick=s.bricks[0],p=s.player;
        p.x=brick.x-8.8;p.z=brick.z;p.angle=p.gun=0;
        advance(s,24,()=>({pitch,fire:true}));return brick.hp;
    }
    assert.equal(fire(-.145),1);assert.equal(fire(.09),2);
});
test('a flying shot resolves once, with armor, score and wreck pose at contact',()=>{
    const s=classicGame(147,'sherman');beginGame(s);
    const enemy=s.enemies[0],events=[];
    Object.assign(s.player,{x:-36,z:7.8,angle:0,gun:0});
    Object.assign(enemy,{x:-8,z:7.8,angle:0,gun:0,hp:3,maxHp:3,targetId:s.player.id,nextRoute:100});
    s.allies[0].x=-85;s.allies[0].z=40;
    for(let i=0;i<180 && !s.defeated;i++){
        const hp=enemy.hp;
        stepGame(s,{fire:true,pitch:-.025});
        const hits=s.events.filter(e=>e.targetId===enemy.id && (e.kind==='hit'||e.kind==='wreck'));
        assert.equal(hp-enemy.hp,hits.reduce((sum,e)=>sum+e.damage,0));
        if(enemy.hp>0)assert.equal(s.score,0);
        events.push(...s.events);s.events.length=0;
    }
    const impacts=events.filter(e=>e.targetId===enemy.id);
    assert.deepEqual(impacts.map(e=>[e.kind,e.hp,e.team]),[['hit',1.5,true],['wreck',0,true]]);
    for(const e of impacts){
        const shot=events.find(f=>f.kind==='fire' && f.shotId===e.shotId);
        const distance=Math.hypot(e.x-shot.x,e.z-shot.z);
        const flight=e.time-shot.time;
        assert.ok(flight>0 && Math.abs(flight-distance/ballisticSpec.friendlySpeed)<=1/60);
        assert.ok(!s.shells.some(b=>b.id===e.shotId));
    }
    assert.equal(s.score,150);assert.equal(s.wrecks[0].x,enemy.x);
    const wreck=s.wrecks[0];
    s.shells.push({id:987,x:wreck.x-.3,y:terrainHeight(wreck.x,wreck.z)+1.6,z:wreck.z,
        dx:1,dy:0,dz:0,player:true,friendly:true,age:0});
    stepGame(s,{});
    assert.equal(s.events.find(e=>e.shotId===987).kind,'glance');
    assert.equal(s.score,150);
    advance(s,305);
    assert.equal(s.wrecks.length,0);
});
test('soil, brick and house contacts produce their own single impact and scoring',()=>{
    const s=createGame(147,'sherman');beginGame(s);
    const brick=s.bricks[0];
    function contact(x,z,height,player=true){
        const id=s.id++;
        s.shells.push({id,x,y:terrainHeight(x,z)+height,z,dx:0,dy:-1,dz:0,player,friendly:player,age:0});
        stepGame(s,{});
        const events=s.events.filter(e=>e.shotId===id);
        assert.equal(events.length,1);
        assert.equal(s.shells.some(b=>b.id===id),false);
        return events[0];
    }
    assert.equal(contact(s.player.x,s.player.z,.11).kind,'earth');
    assert.equal(contact(brick.x,brick.z,1.12).hp,1);
    assert.equal(s.score,0);
    const rubble=contact(brick.x,brick.z,.65);
    assert.deepEqual([rubble.kind,rubble.hp,s.score],['brick',0,10]);
    const ruin=contact(BASE.x,BASE.z,1.5);
    assert.equal(ruin.kind,'stone');
    assert.ok(s.scenery.destruction.objects[ruin.siteId].down);
    assert.equal(boardOf(s).inHouse(BASE.x,BASE.z),false);
    const [x,z]=orchardBuildings.find(row=>row[6]==='house');
    const wall=contact(x,z,1.5,false);
    assert.equal(wall.kind,'stone');
    assert.equal(s.scenery.destruction.objects[wall.siteId].down,false);
    assert.equal(contact(x,z,1.5).siteId,wall.siteId);
    assert.ok(s.scenery.destruction.objects[wall.siteId].down);
    assert.equal(s.score,10);assert.equal(s.player.hp,s.player.maxHp);
});

function armorShot(seed,approach,{zone='hull',incoming=false,angle=.64,drop=0}={}){
    const s=classicGame(seed,'sherman');beginGame(s);
    const target=incoming?s.player:s.enemies[0],spec=vehicles[target.type];
    Object.assign(target,{x:-30,z:7.8,angle,hp:.5});
    Object.assign(s.allies[0],{x:-85,z:40});
    if(!incoming)Object.assign(s.player,{x:-40,z:7.8});
    const c=Math.cos(angle),a=Math.sin(angle);
    const dy=zone==='roof'?-approach:drop,dw=zone==='roof'?0:approach;
    const du=Math.sqrt(Math.max(0,1-dw*dw-dy*dy));
    const width=zone==='roof'?0:zone==='turret'?spec.halfWidth+.08:spec.halfWidth+.14;
    const height=zone==='roof'?spec.top:zone==='turret'?(spec.upperHull+spec.top)/2:1.12;
    const dx=c*du-a*dw,dz=a*du+c*dw;
    const x=target.x+a*width,y=terrainHeight(target.x,target.z)+height,z=target.z-c*width;
    const shell={id:987,x:x-.16*dx,y:y-.16*dy,z:z-.16*dz,dx,dy,dz,
        player:!incoming,friendly:!incoming,age:0,visible:true};
    s.shells.push(shell);stepGame(s);
    return {s,shell,target,event:s.events.find(e=>e.shotId===shell.id),x,y,z};
}

test('arcade ricochet chance rises at grazing angles for both teams and each contact surface',()=>{
    for(const incoming of [true,false])for(const zone of ['hull','turret','roof']){
        const counts=[];
        for(const approach of [1,.43,.12]){
            let bounces=0;
            for(let i=0;i<40;i++){
                const seed=Math.imul(i,2654435761)>>>0;
                const {s,shell,target,event,x,y,z}=armorShot(seed,approach,{zone,incoming});
                assert.equal(event.targetId,target.id);
                assert.ok(Math.hypot(event.x-x,event.y-y,event.z-z)<1e-6);
                if(event.kind==='ricochet'){
                    assert.equal(event.damage,0);
                    bounces++;assert.equal(target.hp,.5);assert.equal(target.hit,-10);
                    assert.equal(s.wrecks.length,0);assert.equal(s.defeated,0);assert.equal(s.score,0);
                    assert.ok(s.shells.includes(shell));assert.equal(shell.bouncedOff,target.id);
                    const outward=zone==='roof'?shell.dy:shell.dx*Math.sin(target.angle)-shell.dz*Math.cos(target.angle);
                    assert.ok(Math.abs(outward-approach)<1e-6);
                }else if(event.kind==='nonpen'){
                    assert.equal(event.damage,0);
                    assert.equal(target.hp,.5);assert.equal(target.hit,-10);
                    assert.ok(!s.shells.includes(shell));
                }else{
                    assert.equal(event.kind,'wreck');assert.equal(event.damage,.5);
                    assert.equal(target.hp,0);assert.ok(!s.shells.includes(shell));
                }
            }
            counts.push(bounces);
        }
        assert.equal(counts[0],0);assert.ok(counts[1]>0 && counts[1]<counts[2] && counts[2]<40);
    }
});
test('armor damage follows the contacted face of each independently turned hull and turret',()=>{
    for(const type of Object.keys(vehicles)){
        const spec=vehicles[type];
        function fireUntilPen({u=0,w=0,h,nx=0,ny=0,nz=0},hp=spec.armor){
            for(let attempt=0;attempt<40;attempt++){
                const seed=(147+attempt*7919)>>>0;
                const s=classicGame(seed,type);beginGame(s);
                const p=s.player,yaw=.71,c=Math.cos(yaw),a=Math.sin(yaw);
                Object.assign(p,{x:-30,z:7.8,angle:yaw,gun:yaw+Math.PI/2,hp});
                Object.assign(s.allies[0],{x:-85,z:40});
                const x=p.x+c*u-a*w,z=p.z+a*u+c*w,y=terrainHeight(p.x,p.z)+h;
                const ox=c*nx-a*nz,oz=a*nx+c*nz,gap=.01;
                s.shells.push({id:987,x:x+ox*gap,y:y+ny*gap,z:z+oz*gap,dx:-ox,dy:-ny,dz:-oz,
                    friendly:false,player:false,shooterType:'tiger2',traveled:0,age:0});
                stepGame(s);
                const e=s.events.find(e=>e.shotId===987);
                assert.equal(e.hp,p.hp);assert.equal(e.damage,hp-p.hp);assert.ok(e.targetPlayer);
                if(e.kind==='nonpen'||e.kind==='ricochet'){
                    assert.equal(e.damage,0);assert.equal(p.hp,hp);
                    continue;
                }
                return e;
            }
            assert.fail(`Expected penetration on ${type}`);
        }
        const length=spec.halfLength+.17,width=spec.halfWidth+.14,r=spec.halfWidth+.08;
        const h=(spec.upperHull+spec.top)/2;
        // A hull hit is measured just above the tracks band, so a deep hull (the Italian M15/42)
        // is struck at its own height instead of a fixed metre above the ground.
        const sideH=spec.upperHull*.62;
        const dmgScale=classicGame(147,type).rules.enemyOnPlayerDamageScale??1;
        for(const [part,face,damage,ray] of [
            ['hull','front',.5,{u:length,h:sideH,nx:1}],['hull','rear',1.5,{u:-length,h:sideH,nx:-1}],
            ['hull','right',1,{w:width,h:sideH,nz:1}],['hull','left',1,{w:-width,h:sideH,nz:-1}],
            ['hull','top',1.5,{u:length-.3,h:spec.upperHull,ny:1}],['hull','bottom',1.5,{h:.06,ny:-1}],
            ['turret','front',.5,{w:r,h,nz:1}],['turret','rear',1.5,{w:-r,h,nz:-1}],
            ['turret','left',1,{u:r,h,nx:1}],['turret','right',1,{u:-r,h,nx:-1}],
            ['turret','top',1.5,{h:spec.top,ny:1}]
        ]){
            const e=fireUntilPen(ray);assert.deepEqual([e.part,e.face,e.damage],[part,face,Math.min(spec.armor,Math.max(.25,Math.round(damage*vehicles.tiger2.weapon.damage*dmgScale*4)/4))]);
        }
        const last=fireUntilPen({w:width,h:sideH,nz:1},.5);
        assert.deepEqual([last.kind,last.damage,last.hp],['wreck',.5,0]);
    }
});
test('a deflected shot survives pause and continues to a single ground impact on the same timeline',()=>{
    const opts={incoming:true,angle:0,drop:-.24};
    let seed=0;
    while(seed<20 && armorShot(seed,.14,opts).event.kind!=='ricochet')seed++;
    assert.ok(seed<20);
    const {s,shell,target}=armorShot(seed,.14,opts);
    const replay=armorShot(seed,.14,opts).s;
    pauseGame(s);const frozen=structuredClone(s);stepGame(s,{fire:true});assert.deepEqual(s,frozen);pauseGame(s);
    for(let i=0;i<50 && s.shells.includes(shell);i++){stepGame(s);stepGame(replay);}
    assert.deepEqual(s,replay);
    assert.deepEqual(s.events.filter(e=>e.shotId===shell.id).map(e=>e.kind),['ricochet','earth']);
    assert.equal(target.hp,.5);assert.equal(s.score,0);
});
test('the cider house remains solid and the 200x140 m town avenues and boulevards are drivable by Tiger II',()=>{
    const s=classicGame(147,'tiger2');beginGame(s);const p=s.player;
    p.x=BASE.x;p.z=BASE.z+6.1;p.angle=p.gun=-Math.PI/2;
    advance(s,100,()=>({drive:1}));assert.ok(p.z>BASE.z+3.8);
    assert.deepEqual(fieldBounds,{x:100,z:70});
    assert.equal(inField(100.1,0),false);
    assert.equal(inField(0,70.1),false);
    // North Ring Ave (z=-42), West/East Staging Boulevards (x=+-78), and West/East Town Streets (x=-42/+46)
    for(const sign of [-1,1]){
        const boulev=classicGame(147,'tiger2');beginGame(boulev);
        boulev.enemies.forEach(e=>{e.x=-90;e.z=-60;});
        boulev.allies.forEach(a=>{a.x=90;a.z=-60;});
        const d=boulev.player;
        d.x=sign*78;d.z=40;d.angle=-Math.PI/2;
        advance(boulev,1200,()=>({drive:d.z>-42?1:0}));
        assert.ok(d.z<-30 && roadCover(sign*78,0)>.8);
    }
    const northAve=classicGame(147,'tiger2');beginGame(northAve);
    northAve.enemies.forEach(e=>{e.x=-90;e.z=60;});
    northAve.allies.forEach(a=>{a.x=90;a.z=60;});
    Object.assign(northAve.player,{x:-70,z:-42,angle:0,gun:0});
    advance(northAve,2400,()=>({drive:1}));
    assert.ok(northAve.player.x>60 && roadCover(0,-42)>.8);
});
test('custom squads fight a team elimination match with no respawns',()=>{
    // This start exercises a victory through changing cover and an idle defeat.
    const s=classicGame(148,{friendlyFaction:'us',mixed:false,friendly:['sherman','chaffee'],enemy:['panzer4','panzer4'],playerIndex:0});beginGame(s);
    assert.equal(new Set([s.player.id,s.allies[0].id,...s.enemies.map(e=>e.id)]).size,4);
    assert.ok(s.allies[0].friendly && !s.allies[0].player && s.enemies.every(e=>!e.friendly));
    advance(s,240*60,({player:p,enemies})=>{
        const target=enemies.slice().sort((a,b)=>Math.hypot(a.x-p.x,a.z-p.z)-Math.hypot(b.x-p.x,b.z-p.z))[0];
        if(!target)return {};
        const yaw=Math.atan2(target.z-p.z,target.x-p.x);
        const range=Math.max(1,Math.hypot(target.x-p.x,target.z-p.z)-3.5);
        const flightT=range/ballisticSpec.friendlySpeed;
        const drop=.5*ballisticSpec.friendlyGravity*flightT*flightT;
        const pitch=Math.atan2(terrainHeight(target.x,target.z)+1.55+drop-muzzle(p,townBoard).y,range);
        return {yaw,pitch,fire:Math.cos(p.gun-yaw)>.998};
    });
    assert.equal(s.mode,'won');assert.equal(s.enemies.length,0);assert.equal(s.defeated,2);
    assert.ok(s.scenery.destruction.holes.length);assert.equal(s.respawns.length,0);
    const idle=classicGame(147,'sherman');beginGame(idle);advance(idle,240*60);
    assert.equal(idle.mode,'lost');assert.equal(idle.player.hp,0);assert.equal(idle.allies[0].hp,0);
});
test('all computer tanks move and fire in 4v4, and an allied kill leaves remaining enemies in play',()=>{
    const s=classicGame(12,rosterPresets.company4v4);beginGame(s);
    const allies=[...s.allies],foes=[...s.enemies],fired=new Set();
    for(let i=0;i<60*45 && s.mode==='playing';i++){
        stepGame(s);
        for(const v of [...allies,...foes])if(v.fired>=0)fired.add(v.id);
        s.events.length=0;
    }
    assert.ok(fired.size>=4);
    assert.ok([...allies,...foes].every(v=>v.travel>5));
    const duel=classicGame(147,'sherman');beginGame(duel);const target=duel.enemies[0];
    target.hp=.25;
    duel.shells.push({id:987,x:target.x,y:terrainHeight(target.x,target.z)+1.3,z:target.z,
        dx:0,dy:0,dz:0,player:false,friendly:true,age:0});
    stepGame(duel);
    assert.equal(duel.mode,'playing');assert.equal(duel.enemies.length,1);
    assert.equal(duel.score,0);assert.equal(duel.defeated,1);
});
test('a driver searches the last visible position behind the cider house and resumes from a snapshot',()=>{
    const s=classicGame(147,'sherman','veteran');beginGame(s);
    s.allies.forEach(a=>{a.hp=0;});
    const [driver]=s.enemies;
    s.enemies=[driver];
    Object.assign(driver,{x:-22,z:7.8,angle:0,gun:0});
    Object.assign(s.player,{x:-14,z:7.8});
    stepGame(s);
    assert.equal(driver.ai.mode,'engage');
    const sight={...driver.ai.lastSeen};
    assert.equal(sight.x,s.player.x);assert.equal(sight.z,s.player.z);
    // Still in range, but the cider house now interrupts the sight line.
    Object.assign(s.player,{x:7,z:-6});
    advance(s,20);
    assert.equal(driver.ai.mode,'search');assert.deepEqual(driver.ai.lastSeen,sight);
    assert.ok(driver.x>-22 && driver.x<sight.x);
    const resumed=structuredClone(s);
    pauseGame(s);
    const frozen=structuredClone(s);
    for(let i=0;i<60;i++)stepGame(s);
    assert.deepEqual(s,frozen);pauseGame(s);
    for(const game of [s,resumed]){
        Object.assign(game.player,{x:92,z:-60});
        advance(game,400);
        const bot=game.enemies[0];
        assert.equal(bot.ai.mode,'patrol');assert.equal(bot.ai.lastSeen,null);
        assert.equal(bot.fired,-10);
        Object.assign(game.player,{x:-14,z:7.8});
        stepGame(game);
        assert.equal(bot.ai.mode,'engage');
        assert.ok(bot.ai.lastSeen.time>sight.time);
    }
    assert.deepEqual(s,resumed);
});
test('a driver reaches a separate parking point beside stationary human or multiple AI teammates',()=>{
    for(const humanMate of [false,true]){
        const s=classicGame(147,'sherman','veteran');beginGame(s);
        const [first,second]=s.enemies;
        const parked=humanMate?s.player:first,moving=humanMate?s.allies[0]:second,opponent=humanMate?first:s.player;
        if(humanMate)s.enemies=[first];else s.allies.forEach(a=>{a.hp=0;});
        for(const [v,x] of [[parked,-22],[moving,-28],[opponent,-14]]){
            Object.assign(v,{x,z:7.8,angle:0,gun:0,nextShotAt:999});
        }
        stepGame(s);
        const berth={...moving.ai.parking};
        assert.equal(moving.ai.mode,'engage');
        assert.ok(Math.hypot(berth.x-parked.x,berth.z-parked.z)>=10);
        const replay=structuredClone(s);
        advance(s,480);advance(replay,480);
        assert.deepEqual(s,replay);
        assert.deepEqual(moving.ai.parking,berth);
        assert.ok(Math.hypot(moving.x-berth.x,moving.z-berth.z)<=1.25);
        assert.ok(moving.travel>3 && moving.speed===0);
        assert.equal(parked.x,-22);
    }
});
test('seeded 6v6 starts vary on both sides with safe pairwise spacing and clear runways',()=>{
    const friends=new Set(),foes=new Set();
    const fullSix={friendlyFaction:'us',mixed:false,friendly:Array(6).fill('sherman'),
        enemy:['tiger2','sdkfz222','tiger2','sdkfz222','sdkfz222','panzer4'],playerIndex:0};
    for(let i=0;i<128;i++){
        const seed=Math.imul(i,2654435761)>>>0,state=createGame(seed,fullSix);
        const teamF=[state.player,...state.allies],teamE=state.enemies;
        assert.equal(teamF.length,6);assert.equal(teamE.length,6);
        for(const [group,bucket] of [[teamF,friends],[teamE,foes]]){
            for(let j=0;j<group.length;j++){
                for(let k=j+1;k<group.length;k++){
                    assert.ok(Math.hypot(group[j].x-group[k].x,group[j].z-group[k].z)>=6.8);
                }
                const v=group[j],c=Math.cos(v.angle),a=Math.sin(v.angle);
                assert.ok(v.friendly?v.x<-55&&c>.9:v.x>55&&c<-.9);
                for(const forward of [-2.8,0,2.8,4])for(const side of [-1.4,0,1.4]){
                    const x=v.x+c*forward-a*side,z=v.z+a*forward+c*side;
                    assert.ok(inField(x,z) && coverHeight(x,z)<=.40 && !brickAt(state,x,z));
                }
            }
            bucket.add(group.map(v=>v.x.toFixed(1)+','+v.z.toFixed(1)).join('|'));
        }
    }
    assert.ok(friends.size>32 && foes.size>32);
    assert.deepEqual(createGame(0,defaultRoster),createGame(0,defaultRoster));
});
test('house and brick lookup grids match the raw footprints across their cell seams',()=>{
    const houses=townBoard.houses;
    assert.ok(houses.length);
    const insideHouse=(x,z)=>houses.some(h=>Math.abs(x-h.x)<h.halfX&&Math.abs(z-h.z)<h.halfZ);
    for(const h of houses){
        for(const dx of [-h.halfX-.01,h.halfX+.01,-h.halfX*.5,0,h.halfX*.5])
            for(const dz of [-h.halfZ-.01,h.halfZ+.01,0,h.halfZ*.5])
                assert.equal(townBoard.inHouse(h.x+dx,h.z+dz),insideHouse(h.x+dx,h.z+dz));
    }
    for(let x=-140;x<=140;x+=7.3)for(let z=-140;z<=140;z+=6.1)
        assert.equal(townBoard.inHouse(x,z),insideHouse(x,z));

    const bricks=[{x:-20.5,z:33.2,hp:2},{x:19.7,z:-8.6,hp:1},{x:0.2,z:0.1,hp:0},{x:55.4,z:12.8,hp:2}];
    const state={bricks};
    const insideBrick=(x,z)=>bricks.find(b=>b.hp>0&&Math.abs(x-b.x)<1.18&&Math.abs(z-b.z)<.54);
    for(const b of bricks){
        for(const dx of [-1.17,1.17,-2.39,2.41,0])for(const dz of [-.53,.53,0])
            assert.equal(brickAt(state,b.x+dx,b.z+dz),insideBrick(b.x+dx,b.z+dz));
    }
    for(let x=-90;x<=90;x+=3.7)for(let z=-90;z<=90;z+=3.1)
        assert.equal(brickAt(state,x,z),insideBrick(x,z));
    // A new brick list rebuilds the grid; a shorter live list does too.
    const moved=[{x:100,z:100,hp:2}];
    assert.equal(brickAt({bricks:moved},-20.5,33.2),undefined);
    assert.equal(brickAt({bricks:moved},100,100),moved[0]);
    bricks.pop();
    assert.equal(brickAt(state,55.4,12.8),undefined);
    bricks.push({x:8,z:8,hp:1});
    assert.equal(brickAt(state,8,8),bricks[bricks.length-1]);
});


test('opened ruins leave the visibility grid when cover changes mid-match',()=>{
    const [first]=townBoard.houses;
    const ruin=h=>({...h,c:Math.cos(h.yaw),s:Math.sin(h.yaw),building:true,kind:'ruin'});
    const damaged=townBoard.withClearings([ruin(first)]);
    assert.equal(damaged.inHouse(first.x,first.z),false);
    assert.equal(townBoard.inHouse(first.x,first.z),true);
});
test('town map footprints contain landmarks, solid buildings and shelled ruins with gaps',()=>{
    assert.ok(orchardBuildings.length>=25);
    assert.ok(townPlaza && townPlaza.length===4);
    assert.deepEqual(townLandmarks.map(l=>l.name),['酒坊','中心广场','教堂']);
    for(const [x,z,w,d,yaw,ruined,kind] of orchardBuildings){
        const samples=[];
        for(let u=-w/2;u<=w/2;u+=.32)for(let v=-d/2;v<=d/2;v+=.32){
            samples.push(coverHeight(x+u*Math.cos(yaw)-v*Math.sin(yaw),z+u*Math.sin(yaw)+v*Math.cos(yaw)));
        }
        assert.ok(Math.max(...samples)>1.7);
        if(ruined)assert.ok(Math.min(...samples)<.4);
        else if(kind!=='monument')assert.ok(coverHeight(x,z)>3);
    }
});
test('sequential handover passes control across multiple surviving allies and 1vN ends immediately on loss',()=>{
    const s=classicGame(147,rosterPresets.town3v3);beginGame(s);
    const first=s.player,second=s.allies[0],third=s.allies[1];
    first.hp=.75;second.hp=.75;second.ammo=2;second.cooldown=.8;third.ammo=3;
    function shell(v,id){
        s.shells.push({id,x:v.x,y:terrainHeight(v.x,v.z)+1.6,z:v.z,dx:1,dy:0,dz:0,player:false,friendly:false,age:0});
    }
    shell(first,988);stepGame(s);
    assert.equal(s.player,second);assert.ok(second.player && !first.player);
    assert.equal(second.ai,undefined);assert.equal(s.mode,'playing');
    assert.equal(second.ammo,2);assert.ok(second.cooldown>0);
    assert.equal(s.events.filter(e=>e.kind==='handover').length,1);

    shell(second,989);stepGame(s);
    assert.equal(s.player,third);assert.equal(s.mode,'playing');assert.equal(third.ammo,3);
    assert.equal(s.events.filter(e=>e.kind==='handover').length,2);

    const frozen=structuredClone(s);pauseGame(s);stepGame(s,{fire:true});pauseGame(s);
    assert.deepEqual(s,frozen);

    const solo=classicGame(147,rosterPresets.soloKing1v4);beginGame(solo);
    solo.player.hp=.75;
    solo.shells.push({id:990,x:solo.player.x,y:terrainHeight(solo.player.x,solo.player.z)+1.6,z:solo.player.z,
        dx:0,dy:0,dz:0,player:false,friendly:false,age:0});
    stepGame(solo);
    assert.equal(solo.mode,'lost');
});
test('street shots follow the sight line closely and a low miss can be corrected manually',()=>{
    function setupRange(dist,startX=-48){
        const s=createGame(147,'sherman');beginGame(s);
        s.allies.forEach(a=>{a.hp=0;a.x=-90;a.z=60;});
        const enemy=s.enemies[0];s.enemies=[enemy];
        Object.assign(s.player,{x:startX,z:-42,angle:.22,gun:0,pitch:0,bloom:aimBloomSpec.base});
        Object.assign(enemy,{x:startX+dist,z:-42,angle:Math.PI,hp:10,maxHp:10,nextShotAt:999});
        const eye={x:s.player.x-9,y:terrainHeight(s.player.x,s.player.z)+5.2,z:s.player.z};
        const targetPos={x:enemy.x,y:terrainHeight(enemy.x,enemy.z)+1.55,z:enemy.z};
        const dir={x:targetPos.x-eye.x,y:targetPos.y-eye.y,z:targetPos.z-eye.z};
        const camHit=traceAimRay(s,eye,dir,s.player,220,10);
        assert.equal(camHit.target,'enemy');assert.equal(camHit.hitUnit.id,enemy.id);
        const solved=solveGunAngles(s,s.player,camHit);
        s.player.gun=solved.yaw;s.player.pitch=solved.pitch;
        const barrelHit=aimPoint(s,s.player,220);
        assert.equal(barrelHit.target,'enemy');assert.equal(barrelHit.hitUnit.id,enemy.id);
        return {s,enemy,solved,targetPos};
    }
    function fireAndCollect(s,yaw,pitch){
        const events=[];
        for(let i=0;i<240;i++){
            stepGame(s,{yaw,pitch,fire:i===0});
            events.push(...s.events);s.events.length=0;
            if(i>0 && !s.shells.length)break;
        }
        return events;
    }
    // Flat trajectory hits directly along sight line at short and mid street ranges (14 m, 45 m, 75 m)
    for(const dist of [14,45,75]){
        const {s,enemy,solved}=setupRange(dist);
        const events=fireAndCollect(s,solved.yaw,solved.pitch);
        const hit=events.find(e=>e.targetId===enemy.id);
        assert.ok(hit && (hit.kind==='hit'||hit.kind==='ricochet'||hit.kind==='nonpen'),`flat aim should hit at ${dist} m`);
    }
    // At the far end of the avenue, a deliberately low first shot lands on the road.
    // Raising the sight onto the same stationary target is enough for the second round.
    {
        const {s,enemy,solved}=setupRange(140,-70);
        enemy.trackTimer=30;
        const first=fireAndCollect(s,solved.yaw,solved.pitch-.025);
        assert.ok(first.some(e=>e.playerShot && e.kind==='earth' && e.x<enemy.x));
        assert.equal(enemy.hp,10);
        advance(s,Math.ceil(s.player.cooldown*60),()=>({yaw:solved.yaw,pitch:solved.pitch}));
        const second=fireAndCollect(s,solved.yaw,solved.pitch);
        assert.ok(second.some(e=>e.playerShot && e.targetId===enemy.id));
    }
    // Brick / building cover interrupts aimPoint accurately
    const s=createGame(147,'sherman');beginGame(s);
    const brick=s.bricks[0];
    Object.assign(s.player,{x:brick.x-10,z:brick.z,angle:0,gun:0,pitch:-.06});
    const blocked=aimPoint(s,s.player,220);
    assert.equal(blocked.target,'cover');
    assert.ok(blocked.distance<12);
});
test('a fired shell follows a shallow arc across the avenue',()=>{
    const s=createGame(147,'sherman');beginGame(s);
    s.allies.forEach(a=>{a.hp=0;a.x=-90;a.z=60;});
    s.enemies.forEach(e=>{e.x=90;e.z=60;e.nextShotAt=999;});
    Object.assign(s.player,{x:-48,z:-42,angle:0,gun:0,pitch:.05,bloom:aimBloomSpec.base});
    stepGame(s,{yaw:0,pitch:.05,fire:true});
    const shell=s.shells[0];
    assert.ok(shell && shell.ballistic);
    const x0=shell.x,y0=shell.y,z0=shell.z,dy0=shell.dy,horiz0=Math.hypot(shell.dx,shell.dz),age0=shell.age;
    let measured=null;
    for(let i=0;i<120 && s.shells.includes(shell);i++){
        stepGame(s,{yaw:0,pitch:.05});
        const horiz=Math.hypot(shell.x-x0,shell.z-z0);
        if(horiz>=72){
            const yStraight=y0+(dy0/horiz0)*horiz;
            measured={horiz,t:shell.age-age0,drop:yStraight-shell.y,dy:shell.dy};
            break;
        }
    }
    assert.ok(measured,'shell should travel past 72 m over North Ring Ave');
    const expected=.5*ballisticSpec.friendlyGravity*measured.t**2;
    assert.ok(measured.drop>.04 && measured.drop<.05);
    assert.ok(Math.abs(measured.drop-expected)<1e-5);
    assert.ok(measured.dy<dy0);
});
test('level shots from either side match the range marks regardless of step size',()=>{
    for(const friendly of [true,false]){
        const speed=friendly?ballisticSpec.friendlySpeed:ballisticSpec.enemySpeed;
        const gravity=friendly?ballisticSpec.friendlyGravity:ballisticSpec.enemyGravity;
        assert.equal(speed,friendly?340:245);
        for(const dt of [1/60,1/120]){
            const s=classicGame();beginGame(s);
            const b={x:-65,y:8,z:-42,dx:1,dy:0,dz:0,speed,gravity,ballistic:true,friendly,age:0};
            s.shells.push(b);
            const steps=Math.round(100/(speed*dt));
            for(let i=0;i<steps;i++)stepGame(s,{},dt);
            assert.ok(s.shells.includes(b));
            const range=b.x+65;
            assert.ok(Math.abs(range-speed*steps*dt)<1e-8);
            assert.ok(Math.abs((8-b.y)-.08*(range/100)**2)<1e-8);
            assert.ok(Math.abs(b.dy*b.speed+gravity*b.age)<1e-8);
        }
    }
});
test('firing triggers physical hull recoil kickback and spikes bloom, which settles when stationary',()=>{
    const run=type=>{
        const s=createGame(147,type);beginGame(s);
        s.allies.forEach(a=>{a.hp=0;a.x=-90;a.z=60;});
        s.enemies.forEach(e=>{e.x=90;e.z=60;e.nextShotAt=999;});
        const p=s.player;
        Object.assign(p,{x:-48,z:-42,angle:0,gun:0,pitch:0,bloom:aimBloomSpec.base});
        const x0=p.x;
        stepGame(s,{yaw:0,pitch:0,fire:true});
        const afterFire={recoilVel:p.recoilVel,bloom:p.bloom};
        advance(s,35,()=>({yaw:0,pitch:0}));
        const shifted=x0-p.x,recoilAfterHalfSec=p.recoilVel;
        advance(s,55,()=>({yaw:0,pitch:0}));
        return {afterFire,shifted,recoilAfterHalfSec,settledBloom:p.bloom,finalRecoil:p.recoilVel};
    };
    const sherman=run('sherman'),tiger2=run('tiger2');
    assert.ok(sherman.afterFire.recoilVel>1.0);
    assert.ok(tiger2.afterFire.recoilVel>sherman.afterFire.recoilVel);
    assert.ok(sherman.afterFire.bloom>aimBloomSpec.base+.03);
    assert.ok(sherman.shifted>.12 && sherman.shifted<.35);
    assert.ok(tiger2.shifted>sherman.shifted);
    assert.ok(sherman.recoilAfterHalfSec<.05 && sherman.finalRecoil===0);
    assert.ok(Math.abs(sherman.settledBloom-aimBloomSpec.base)<1e-6);
});
test('moving and turning increases bloom and produces wider shot dispersion than holding still',()=>{
    function sampleDispersion(moving){
        let totalAngle=0,bloomSum=0;
        const count=30;
        for(let i=0;i<count;i++){
            const seed=Math.imul(i+1,2654435761)>>>0;
            const s=createGame(seed,'sherman');beginGame(s);
            s.allies.forEach(a=>{a.hp=0;a.x=-90;a.z=60;});
            s.enemies.forEach(e=>{e.x=90;e.z=60;e.nextShotAt=999;});
            const p=s.player;
            Object.assign(p,{x:-48,z:-42,angle:0,gun:0,pitch:.03,bloom:aimBloomSpec.base});
            if(moving){
                advance(s,40,({player:v})=>({drive:1,steer:1,yaw:v.gun+.6,pitch:.03}));
            }else{
                advance(s,20,()=>({yaw:0,pitch:.03}));
            }
            const preBloom=p.bloom;
            const aimYaw=moving?p.gun+.6:0;
            stepGame(s,{drive:moving?1:0,steer:moving?1:0,yaw:aimYaw,pitch:.03,fire:true});
            bloomSum+=preBloom;
            const shell=s.shells[0];
            assert.ok(shell);
            const gx=Math.cos(p.gun)*Math.cos(p.pitch),gy=Math.sin(p.pitch),gz=Math.sin(p.gun)*Math.cos(p.pitch);
            const dot=Math.min(1,Math.max(-1,shell.dx*gx+shell.dy*gy+shell.dz*gz));
            totalAngle+=Math.acos(dot);
        }
        return {avgBloom:bloomSum/count,avgAngle:totalAngle/count};
    }
    const still=sampleDispersion(false),moving=sampleDispersion(true);
    assert.ok(moving.avgBloom>still.avgBloom*4);
    assert.ok(moving.avgAngle>still.avgAngle*3);
    // Determinism check: identical seed and inputs produce identical ballistic shell vector
    const runOnce=()=>{
        const s=createGame(4242,'sherman');beginGame(s);
        Object.assign(s.player,{x:-48,z:-42,angle:0,gun:0,pitch:.03});
        advance(s,20,()=>({drive:1,steer:1,yaw:.4,pitch:.03}));
        stepGame(s,{drive:1,steer:1,yaw:.4,pitch:.03,fire:true});
        return s.shells[0];
    };
    assert.deepEqual(runOnce(),runOnce());
});
test('trees, utility poles and light props do not block shells or aim while masonry stays solid',()=>{
    const poles=[[-38,-1.0],[-12,-1.65],[15,-2.1],[28,-1.25],[39,-1.0]];
    for(const [x,z] of poles){
        assert.equal(shellCoverHeight(x,z),0,`pole (${x},${z}) should not block shells`);
        assert.ok(coverHeight(x,z)>1,`pole (${x},${z}) should remain a driving obstacle`);
    }
    assert.equal(shellCoverHeight(6.1,.87),0);
    assert.equal(shellCoverHeight(9,.5),0);
    assert.equal(shellCoverHeight(-19.8,26),0);
    const openTrees=orchardTrees.filter(([x,z])=>shellCoverHeight(x,z)===0);
    assert.ok(openTrees.length>=36,`expected most trees shell-penetrable, got ${openTrees.length}/${orchardTrees.length}`);
    assert.ok(openTrees.some(([x,z])=>coverHeight(x,z)>.4));

    assert.ok(shellCoverHeight(BASE.x,BASE.z)>3);
    assert.ok(shellCoverHeight(-7.5,-51)>1);
    for(const [x,z,w,d,yaw,ruined,kind] of orchardBuildings){
        const samples=[];
        for(let u=-w/2;u<=w/2;u+=.32)for(let v=-d/2;v<=d/2;v+=.32){
            samples.push(shellCoverHeight(x+u*Math.cos(yaw)-v*Math.sin(yaw),z+u*Math.sin(yaw)+v*Math.cos(yaw)));
        }
        assert.ok(Math.max(...samples)>1.7);
        if(!ruined && kind!=='monument')assert.ok(shellCoverHeight(x,z)>3);
    }

    // Fire directly through an orchard tree (-6.7,-2.5) along Z and a 4.5 m utility pole (-12,-1.65) along X
    const cases=[
        {ox:-6.7,oz:-2.5,px:-6.7,pz:-8.5,ex:-6.7,ez:3.5},
        {ox:-12,oz:-1.65,px:-19,pz:-1.65,ex:-5,ez:-1.65},
    ];
    for(const {ox,oz,px,pz,ex,ez} of cases){
        const s=createGame(147,'sherman');beginGame(s);
        s.bricks.length=0;
        s.allies.forEach(a=>{a.hp=0;a.x=-90;a.z=60;});
        const enemy=s.enemies[0];s.enemies=[enemy];
        const yaw0=Math.atan2(ez-pz,ex-px);
        Object.assign(s.player,{x:px,z:pz,angle:yaw0,gun:yaw0,pitch:0,bloom:aimBloomSpec.base});
        Object.assign(enemy,{x:ex,z:ez,angle:yaw0+Math.PI,hp:10,maxHp:10,nextShotAt:999});
        const solved=solveGunAngles(s,s.player,{x:enemy.x,y:terrainHeight(enemy.x,enemy.z)+1.3,z:enemy.z});
        s.player.gun=solved.yaw;s.player.pitch=solved.pitch;
        const aim=aimPoint(s,s.player,100);
        assert.equal(aim.target,'enemy',`aim through (${ox},${oz}) should reach enemy`);
        const events=[];
        for(let i=0;i<60;i++){
            stepGame(s,{yaw:solved.yaw,pitch:solved.pitch,fire:i===0});
            events.push(...s.events);s.events.length=0;
            if(i>0 && !s.shells.length)break;
        }
        assert.equal(events.find(e=>e.kind==='stone'),undefined,`shot through (${ox},${oz}) hit stone`);
        assert.ok(events.some(e=>e.targetId===enemy.id&&(e.kind==='hit'||e.kind==='ricochet'||e.kind==='nonpen')));
    }

    // Masonry cider house still stops shells as 'stone'
    const wallTest=createGame(147,'sherman');beginGame(wallTest);
    wallTest.bricks.length=0;
    wallTest.allies.forEach(a=>{a.hp=0;a.x=-90;a.z=60;});
    wallTest.enemies.forEach(e=>{e.x=90;e.z=60;});
    Object.assign(wallTest.player,{x:BASE.x-9,z:BASE.z,angle:0,gun:0,pitch:0,bloom:aimBloomSpec.base});
    const wallEvents=[];
    for(let i=0;i<40;i++){
        stepGame(wallTest,{yaw:0,pitch:0,fire:i===0});
        wallEvents.push(...wallTest.events);wallTest.events.length=0;
        if(i>0 && !wallTest.shells.length)break;
    }
    assert.ok(wallEvents.some(e=>e.kind==='stone'));
});

test('evaluateArmorHit enforces front < side < rear penetration, slope ricochet, and range decay',()=>{
    for(const shooter of Object.keys(vehicles)){
        for(const target of Object.keys(vehicles)){
            const front=evaluateArmorHit(target,shooter,'front',.9,30,'hull');
            const side=evaluateArmorHit(target,shooter,'left',.9,30,'hull');
            const rear=evaluateArmorHit(target,shooter,'rear',.9,30,'hull');
            assert.ok(front.overallChance<side.overallChance,`${shooter}->${target}: front (${front.overallChance}) < side (${side.overallChance})`);
            assert.ok(side.overallChance<=rear.overallChance,`${shooter}->${target}: side (${side.overallChance}) <= rear (${rear.overallChance})`);

            const angledFront=evaluateArmorHit(target,shooter,'front',.55,30,'hull');
            const angledSide=evaluateArmorHit(target,shooter,'left',.55,30,'hull');
            const angledRear=evaluateArmorHit(target,shooter,'rear',.55,30,'hull');
            assert.ok(angledFront.ricochetChance>=angledSide.ricochetChance);
            assert.ok(angledSide.ricochetChance>=angledRear.ricochetChance);
            assert.ok(angledFront.overallChance<front.overallChance);
        }
    }
    const order=['tiger2','pershing','tiger1','sherman','panzer4','chaffee'];
    for(let i=0;i<order.length-1;i++){
        const heavier=evaluateArmorHit(order[i],'sherman','front',1,20,'hull');
        const lighter=evaluateArmorHit(order[i+1],'sherman','front',1,20,'hull');
        assert.ok(heavier.effectiveArmor>lighter.effectiveArmor);
    }
    const near=evaluateArmorHit('tiger1','sherman','left',.9,10,'hull');
    const far=evaluateArmorHit('tiger1','sherman','left',.9,110,'hull');
    assert.ok(far.shellPen<near.shellPen && far.overallChance<=near.overallChance);
    assert.ok(ricochetSpec.front.cutoff>ricochetSpec.left.cutoff && ricochetSpec.left.cutoff>ricochetSpec.rear.cutoff);
    assert.equal(damageByFace.front,.5);
    assert.equal(damageByFace.left,1);
    assert.equal(damageByFace.rear,1.5);
    assert.ok(damageByFace.front<damageByFace.left && damageByFace.left<damageByFace.rear);
    assert.ok(vehicles.panzer4.armor/damageByFace.front>=4);
});

test('live fire across seeds confirms high frontal survivability and vulnerable side/rear armor',()=>{
    function fireVolley(targetType,facingAngle,seeds=60){
        let pen=0,blocked=0,dmgSum=0;
        for(let i=0;i<seeds;i++){
            const seed=Math.imul(i+1,2654435761)>>>0;
            const s=classicGame(seed,{friendlyFaction:'us',mixed:false,friendly:['sherman'],enemy:[targetType],playerIndex:0});
            beginGame(s);
            const p=s.player,enemy=s.enemies[0];
            Object.assign(p,{x:-40,z:-42,angle:0,gun:0,pitch:0,bloom:aimBloomSpec.base});
            Object.assign(enemy,{x:-12,z:-42,angle:facingAngle,gun:facingAngle,hp:10,maxHp:10,nextShotAt:999});
            const aim=solveGunAngles(s,p,{x:enemy.x,y:terrainHeight(enemy.x,enemy.z)+1.3,z:enemy.z});
            const events=[];
            for(let f=0;f<45;f++){
                stepGame(s,{yaw:aim.yaw,pitch:aim.pitch,fire:f===0});
                events.push(...s.events);s.events.length=0;
                if(f>0 && !s.shells.length)break;
            }
            const hit=events.find(e=>e.targetId===enemy.id);
            assert.ok(hit,`seed ${i} should strike ${targetType}`);
            if(hit.kind==='hit'||hit.kind==='wreck'){pen++;dmgSum+=hit.damage;}
            else{assert.ok(hit.kind==='nonpen'||hit.kind==='ricochet');blocked++;}
        }
        return {pen,blocked,dmgSum};
    }
    for(const targetType of ['tiger1','panzer4']){
        const front=fireVolley(targetType,Math.PI);
        const side=fireVolley(targetType,Math.PI/2);
        const rear=fireVolley(targetType,0);
        assert.ok(front.blocked>front.pen,`${targetType} front blocked (${front.blocked}) should exceed pen (${front.pen})`);
        assert.ok(side.pen>front.pen,`${targetType} side pen (${side.pen}) should exceed front (${front.pen})`);
        assert.ok(rear.pen>=side.pen && rear.dmgSum>side.dmgSum,`${targetType} rear dmg (${rear.dmgSum}) should exceed side (${side.dmgSum})`);
    }
});

test('non-penetration deals zero damage, leaves tank intact, and is deterministic across pause',()=>{
    let hitEvent=null,statePair=null;
    for(let i=0;i<30 && !hitEvent;i++){
        const seed=Math.imul(i+1,1103515245)>>>0;
        const make=()=>{
            const s=createGame(seed,{friendlyFaction:'us',mixed:false,friendly:['chaffee'],enemy:['tiger2'],playerIndex:0});
            beginGame(s);
            s.enemies[0].x=-18;s.enemies[0].z=-42;s.enemies[0].angle=Math.PI;s.enemies[0].gun=Math.PI;s.enemies[0].nextShotAt=999;
            s.player.x=-38;s.player.z=-42;s.player.angle=0;s.player.gun=0;s.player.bloom=aimBloomSpec.base;
            return s;
        };
        const a=make(),b=make();
        const aim=solveGunAngles(a,a.player,{x:a.enemies[0].x,y:terrainHeight(a.enemies[0].x,a.enemies[0].z)+1.2,z:a.enemies[0].z});
        stepGame(a,{yaw:aim.yaw,pitch:aim.pitch,fire:true});
        stepGame(b,{yaw:aim.yaw,pitch:aim.pitch,fire:true});
        pauseGame(a);stepGame(a,{fire:true});pauseGame(a);
        const evA=[],evB=[];
        for(let f=0;f<40 && (a.shells.length||b.shells.length);f++){
            stepGame(a);stepGame(b);
            evA.push(...a.events);evB.push(...b.events);
            a.events.length=b.events.length=0;
        }
        const np=evA.find(e=>e.kind==='nonpen');
        if(np){hitEvent=np;statePair={a,b,evA,evB};}
    }
    assert.ok(hitEvent,'expected at least one chaffee->tiger2 frontal nonpen');
    assert.equal(hitEvent.damage,0);
    assert.equal(statePair.a.enemies[0].hp,statePair.a.enemies[0].maxHp);
    assert.equal(statePair.a.enemies[0].hit,-10);
    assert.equal(statePair.a.enemies[0].invulnerable,0);
    assert.equal(statePair.a.wrecks.length,0);
    assert.equal(statePair.a.score,0);
    assert.equal(statePair.a.shells.length,0);
    assert.deepEqual(statePair.a,statePair.b);
    assert.deepEqual(statePair.evA,statePair.evB);
});

test('aimPoint reports low/medium/high penetration ratings by enemy facing and armor',()=>{
    const s=createGame(147,'sherman');beginGame(s);
    s.allies.forEach(a=>{a.hp=0;a.x=-90;a.z=60;});
    const enemy=s.enemies[0];s.enemies=[enemy];
    Object.assign(s.player,{x:-45,z:-42,angle:0,gun:0,pitch:0});
    const checkFacing=(type,angle)=>{
        enemy.type=type;
        Object.assign(enemy,{x:-15,z:-42,angle,gun:angle,hp:5,maxHp:5});
        const solved=solveGunAngles(s,s.player,{x:enemy.x,y:terrainHeight(enemy.x,enemy.z)+1.3,z:enemy.z});
        s.player.gun=solved.yaw;s.player.pitch=solved.pitch;
        return aimPoint(s,s.player,120);
    };
    const tigerFront=checkFacing('tiger2',Math.PI);
    const tigerSide=checkFacing('tiger2',Math.PI/2);
    const tigerRear=checkFacing('tiger2',0);
    assert.equal(tigerFront.target,'enemy');
    assert.equal(tigerFront.penRating,'low');
    assert.equal(tigerRear.penRating,'high');
    assert.ok(tigerSide.penChance>tigerFront.penChance);
    assert.ok(tigerRear.penChance>tigerSide.penChance);
});

test('armor impact events carry shooterType for caliber-aware audio mixing',()=>{
    const types=['sherman','chaffee','pershing','panzer4','tiger1','tiger2'];
    for(const shooterType of types){
        const s=classicGame(147,{friendlyFaction:vehicles[shooterType].faction,mixed:true,
            friendly:[shooterType],enemy:['tiger1'],playerIndex:0});
        beginGame(s);
        const p=s.player,enemy=s.enemies[0];
        Object.assign(p,{x:-40,z:-42,angle:0,gun:0,pitch:0,bloom:aimBloomSpec.base});
        Object.assign(enemy,{x:-14,z:-42,angle:0,gun:0,hp:5,maxHp:5,nextShotAt:999});
        const aim=solveGunAngles(s,p,{x:enemy.x,y:terrainHeight(enemy.x,enemy.z)+1.2,z:enemy.z});
        const events=[];
        for(let i=0;i<40;i++){
            stepGame(s,{yaw:aim.yaw,pitch:aim.pitch,fire:i===0});
            events.push(...s.events);s.events.length=0;
            if(i>0 && !s.shells.length)break;
        }
        const hit=events.find(e=>e.targetId===enemy.id);
        assert.ok(hit);
        assert.ok(['hit','nonpen','ricochet','wreck'].includes(hit.kind));
        assert.equal(hit.shooterType,shooterType);
    }
});

test('classifyHitZone maps hull and turret contact coordinates to anatomical sub-zones and vulnerability order',()=>{
    const s=createGame(147,'sherman');
    const v=s.player,spec=vehicles[v.type];
    const length=spec.halfLength+.17,width=spec.halfWidth+.14;
    assert.equal(classifyHitZone(v,{part:'hull',lu:length,lw:0,lh:spec.upperHull*.8},'front'),'upperGlacis');
    assert.equal(classifyHitZone(v,{part:'hull',lu:length,lw:0,lh:spec.upperHull*.35},'front'),'lowerGlacis');
    assert.equal(classifyHitZone(v,{part:'hull',lu:length,lw:width*.8,lh:spec.upperHull*.35},'front'),'tracks');
    assert.equal(classifyHitZone(v,{part:'hull',lu:0,lw:width,lh:spec.upperHull*.35},'left'),'tracks');
    assert.equal(classifyHitZone(v,{part:'hull',lu:0,lw:width,lh:spec.upperHull*.75},'left'),'hullSide');
    assert.equal(classifyHitZone(v,{part:'hull',lu:-length,lw:0,lh:spec.upperHull*.7},'rear'),'engine');
    assert.equal(classifyHitZone(v,{part:'hull',lu:-length*.5,lw:0,lh:spec.upperHull},'top'),'engine');
    assert.equal(classifyHitZone(v,{part:'hull',lu:length*.4,lw:0,lh:spec.upperHull},'top'),'hullRoof');
    assert.equal(classifyHitZone(v,{part:'hull',lu:0,lw:0,lh:.06},'bottom'),'belly');
    assert.equal(classifyHitZone(v,{part:'turret',lu:0,lw:0,lh:spec.top*.9},'front'),'mantlet');
    assert.equal(classifyHitZone(v,{part:'turret',lu:0,lw:0,lh:spec.top*.9},'right'),'turretSide');
    assert.equal(classifyHitZone(v,{part:'turret',lu:0,lw:0,lh:spec.top*.9},'rear'),'turretRear');
    assert.equal(classifyHitZone(v,{part:'turret',lu:0,lw:0,lh:spec.top},'top'),'cupola');
    assert.equal(classifyHitZone(v,{part:'hull'},'inside'),'inside');

    const upper=evaluateArmorHit('tiger1','sherman','front',.9,25,'hull','upperGlacis');
    const lower=evaluateArmorHit('tiger1','sherman','front',.9,25,'hull','lowerGlacis');
    const tracks=evaluateArmorHit('tiger1','sherman','left',.9,25,'hull','tracks');
    assert.ok(tracks.overallChance>lower.overallChance && lower.overallChance>upper.overallChance);
    assert.ok(tracks.effectiveArmor<lower.effectiveArmor && lower.effectiveArmor<upper.effectiveArmor);
});

test('module damage slows tracks, engine, and turret traverse and freezes across pause',()=>{
    function measureDriveAndTurret(setupModule){
        const s=createGame(147,'sherman');beginGame(s);
        s.allies.forEach(a=>{a.hp=0;a.x=-90;a.z=60;});
        s.enemies.forEach(e=>{e.x=90;e.z=60;e.nextShotAt=999;});
        Object.assign(s.player,{x:-48,z:-42,angle:0,gun:0,hp:10,maxHp:10});
        setupModule(s);
        const startX=s.player.x,startGun=s.player.gun;
        advance(s,15,()=>({drive:1,yaw:1.5}));
        return {dist:s.player.x-startX,gunTurn:s.player.gun-startGun,player:s.player,game:s};
    }
    const normal=measureDriveAndTurret(()=>{});
    const tracked=measureDriveAndTurret(s=>{s.player.trackTimer=zoneSpec.tracks.duration;});
    const engined=measureDriveAndTurret(s=>{s.player.engineTimer=zoneSpec.engine.duration;});
    const turreted=measureDriveAndTurret(s=>{s.player.turretTimer=zoneSpec.mantlet.duration;});
    assert.ok(tracked.dist<normal.dist*.30);
    assert.ok(engined.dist<normal.dist*.65 && engined.dist>tracked.dist);
    assert.ok(turreted.gunTurn<normal.gunTurn*.65);

    // Pause freezes module timers; advancing unpaused decays them cleanly
    const g=tracked.game,beforePause=g.player.trackTimer;
    pauseGame(g);advance(g,60,()=>({drive:1}));
    assert.equal(g.player.trackTimer,beforePause);
    pauseGame(g);advance(g,300,()=>({}));
    assert.equal(g.player.trackTimer,0);
});

test('faster ballistic shells carry sub-zone, angleDeg, effectiveArmor, and moduleHit metadata',()=>{
    assert.ok(ballisticSpec.friendlySpeed>=130 && ballisticSpec.enemySpeed>=95);
    const s=createGame(147,{friendlyFaction:'us',mixed:false,friendly:['sherman'],enemy:['tiger1'],playerIndex:0});
    beginGame(s);
    const p=s.player,enemy=s.enemies[0],spec=vehicles.tiger1;
    Object.assign(p,{x:-40,z:-42,angle:0,gun:0,pitch:0,bloom:aimBloomSpec.base});
    Object.assign(enemy,{x:-18,z:-42,angle:Math.PI/2,gun:Math.PI/2,hp:5,maxHp:5,nextShotAt:999});
    const trackY=terrainHeight(enemy.x,enemy.z)+spec.upperHull*.28;
    const aim=solveGunAngles(s,p,{x:enemy.x,y:trackY,z:enemy.z});
    const events=[];
    for(let i=0;i<30;i++){
        stepGame(s,{yaw:aim.yaw,pitch:aim.pitch,fire:i===0});
        events.push(...s.events);s.events.length=0;
        if(i>0 && !s.shells.length)break;
    }
    const hit=events.find(e=>e.targetId===enemy.id);
    assert.ok(hit && hit.kind==='hit');
    assert.equal(hit.zone,'tracks');
    assert.equal(hit.moduleHit,'tracks');
    assert.ok(Number.isFinite(hit.angleDeg) && hit.angleDeg>=0);
    assert.ok(hit.effectiveArmor>0);
    assert.ok(enemy.trackTimer>0);
});

test('the default match is the respawn attrition mode with its own rules',()=>{
    const s=createGame(147,'sherman');
    assert.equal(s.playMode,'respawn');
    assert.equal(s.rules.id,'respawn');
    assert.equal(s.rules.respawn,true);
    assert.ok(s.rules.respawnDelay>0 && s.rules.scoreTarget>0);
    assert.equal(s.rules.armorScale<1,true);
    assert.deepEqual(s.respawns,[]);
    const classic=classicGame(147,'sherman');
    assert.equal(classic.playMode,'classic');
    assert.equal(classic.rules.respawn,false);
    assert.equal(classic.rules.armorScale,1);
    assert.equal(classic.rules.detonationChance,0);
});

test('a destroyed vehicle returns to its own side after the respawn delay',()=>{
    const s=createGame(147,'sherman');beginGame(s);
    const enemy=s.enemies[0];
    enemy.hp=1;
    s.shells.push({id:9301,x:enemy.x,y:terrainHeight(enemy.x,enemy.z)+1.3,z:enemy.z,
        dx:0,dy:0,dz:0,player:true,friendly:true,age:0,shooterType:'sherman'});
    stepGame(s);
    assert.equal(s.enemies.length,1);
    assert.equal(s.respawns.length,1);
    const record=s.respawns[0];
    assert.equal(record.type,enemy.type);
    assert.equal(record.friendly,false);
    assert.ok(Math.abs(record.at-s.rules.respawnDelay)<.1);
    const before=s.time;
    advance(s,60*(s.rules.respawnDelay+1));
    assert.equal(s.respawns.length,0);
    const back=s.enemies.find(v=>v.type===enemy.type&&v.hp>0);
    assert.ok(back,'the enemy comes back');
    assert.notEqual(back.id,enemy.id);
    assert.equal(back.lives,1);
    assert.equal(back.hp,back.maxHp*s.rules.respawnArmor);
    assert.ok(back.x>0,'the enemy returns on the far side of the field');
    assert.ok(s.time>before);
});

test('the player waits by the wreck and returns to the same vehicle',()=>{
    const s=createGame(147,'sherman');beginGame(s);
    const player=s.player,allies=s.allies.length;
    player.hp=1;
    s.shells.push({id:9302,x:player.x,y:terrainHeight(player.x,player.z)+1.3,z:player.z,
        dx:0,dy:0,dz:0,player:false,friendly:false,age:0,shooterType:'tiger2'});
    stepGame(s);
    assert.equal(s.player.hp,0);
    assert.equal(s.mode,'playing','the match keeps running while the crew waits');
    assert.equal(s.allies.length,allies,'control is not handed to an ally');
    assert.ok(s.playerRespawnAt>s.time);
    assert.equal(s.respawns.length,1);
    assert.equal(s.respawns[0].player,true);
    advance(s,60*(s.rules.respawnDelay+1));
    assert.ok(s.player.hp>0,'the player is back in the fight');
    assert.equal(s.player.player,true);
    assert.equal(s.player.lives,1);
    assert.equal(s.playerRespawnAt,0);
});

test('the points match defaults to 3000 and takes an adjusted goal',()=>{
    const s=createGame(147,'sherman');
    assert.equal(s.rules.scoreTarget,3000);
    const adjusted=createGame(147,'sherman','hard','town','respawn',4500);
    assert.equal(adjusted.rules.scoreTarget,4500);
    // The elimination mode has no goal and keeps the frozen preset.
    const classic=classicGame(147,'sherman');
    assert.equal(classic.rules.scoreTarget,0);
    assert.equal(classic.rules,battleModes.classic);
    // A points match carries its own rules, so the goal can move during the match.
    assert.notEqual(s.rules,battleModes.respawn);
    s.rules.scoreTarget=400;
    assert.equal(s.rules.scoreTarget,400);
    assert.equal(battleModes.respawn.scoreTarget,3000);
});

test('the score goal only accepts a sane number of points',()=>{
    assert.equal(normalizeScoreTarget(1200),1200);
    assert.equal(normalizeScoreTarget('1725'),1725);
    assert.equal(normalizeScoreTarget(25),100);
    assert.equal(normalizeScoreTarget(99999),10000);
    assert.equal(normalizeScoreTarget('abc'),3000);
    assert.equal(normalizeScoreTarget(0),3000);
    assert.equal(normalizeScoreTarget(-5),3000);
});

test('the respawn match ends on the score goal instead of elimination',()=>{
    const s=createGame(147,'sherman');beginGame(s);
    s.score=s.rules.scoreTarget;
    stepGame(s);
    assert.equal(s.mode,'won');
    const lost=createGame(147,'sherman');beginGame(lost);
    lost.enemyScore=lost.rules.scoreTarget;
    stepGame(lost);
    assert.equal(lost.mode,'lost');
});

test('team kills score for the side, and a returned vehicle is worth less',()=>{
    const s=createGame(147,'sherman');beginGame(s);
    const enemy=s.enemies[0];enemy.hp=.25;
    s.shells.push({id:9303,x:enemy.x,y:terrainHeight(enemy.x,enemy.z)+1.3,z:enemy.z,
        dx:0,dy:0,dz:0,player:false,friendly:true,age:0,shooterType:'sherman'});
    stepGame(s);
    assert.equal(s.score,s.rules.scoreAiKill,'an allied AI kill counts for the team');
    assert.equal(s.defeated,1);
    advance(s,60*(s.rules.respawnDelay+1));
    const back=s.enemies.find(v=>v.type===enemy.type&&v.hp>0);
    back.hp=.25;
    s.shells.push({id:9304,x:back.x,y:terrainHeight(back.x,back.z)+1.3,z:back.z,
        dx:0,dy:0,dz:0,player:false,friendly:true,age:0,shooterType:'sherman'});
    stepGame(s);
    assert.equal(s.score,s.rules.scoreAiKill+s.rules.scoreAiRespawnKill);
});

test('AI-vs-AI fire is damped while player breakthrough, command focus and kills decide the battle',()=>{
    const s=createGame(147,rosterPresets.town3v3,'hard','town','respawn');
    beginGame(s);
    s.rules={...s.rules,detonationChance:1};
    const [e0,e1,e2]=s.enemies;
    // Freeze movement and other shooters so only our test shells resolve cleanly.
    for(const v of [s.player,...s.allies,...s.enemies]){v.nextShotAt=999;v.cooldown=999;}

    // 1. Pure AI crossfire deals 0.45x damped damage and never cooks off ammunition.
    e0.hp=1;e0.maxHp=4;
    s.shells.push({id:9401,x:e0.x,y:terrainHeight(e0.x,e0.z)+1.3,z:e0.z,
        dx:0,dy:0,dz:0,player:false,friendly:true,age:0,shooterType:'sherman'});
    stepGame(s);
    const aiHit=s.events.find(e=>e.shotId===9401);
    assert.equal(aiHit.kind,'hit');
    assert.ok(aiHit.damage<1&&aiHit.damage>=0.375,'pure AI hit is damped below full shell damage');
    assert.equal(aiHit.detonate,false,'pure AI fire cannot trigger ammo detonation');

    // 2. Player breakthrough hit restores 100% allied AI damage and grants assist points on finish.
    const beforeHitHp=e1.hp;
    s.shells.push({id:9402,x:e1.x,y:terrainHeight(e1.x,e1.z)+1.3,z:e1.z,
        dx:0,dy:0,dz:0,player:true,friendly:true,age:0,shooterType:'sherman'});
    stepGame(s);
    assert.ok(e1.hp<beforeHitHp);
    assert.equal(e1.lastPlayerHitAt,s.time);
    const scoreBeforeFinish=s.score;
    e1.hp=1;
    s.shells.push({id:9403,x:e1.x,y:terrainHeight(e1.x,e1.z)+1.3,z:e1.z,
        dx:0,dy:0,dz:0,player:false,friendly:true,age:0,shooterType:'sherman'});
    stepGame(s);
    const finishEv=s.events.find(e=>e.shotId===9403);
    assert.equal(finishEv.assistPoints,s.rules.scoreAssist);
    assert.equal(s.score,scoreBeforeFinish+s.rules.scoreAiKill+s.rules.scoreAssist);
    assert.equal(s.report.player.assists,1);

    // 3. Player command attack order restores 100% allied AI damage without a prior player hit.
    s.allies[0].order={kind:'attack',targetId:e2.id};
    const e2Start=e2.hp=4;
    s.shells.push({id:9404,x:e2.x,y:terrainHeight(e2.x,e2.z)+1.3,z:e2.z,
        dx:0,dy:0,dz:0,player:false,friendly:true,age:0,shooterType:'sherman'});
    stepGame(s);
    assert.ok(e2Start-e2.hp>=1,'attack-ordered target takes full un-damped allied AI damage');

    // 4. Enemy AI deals 0.75x damage to the player, while kills carry ace score and player death gives high points.
    const hpBeforeEnemy=s.player.hp=4;
    s.shells.push({id:9407,x:s.player.x,y:terrainHeight(s.player.x,s.player.z)+1.3,z:s.player.z,
        dx:0,dy:0,dz:0,player:false,friendly:false,age:0,shooterType:'sherman'});
    stepGame(s);
    assert.equal(hpBeforeEnemy-s.player.hp,.75,'enemy AI shot against player deals 0.75x damage');

    const preAce=s.score;
    e2.hp=.5;
    s.shells.push({id:9405,x:e2.x,y:terrainHeight(e2.x,e2.z)+1.3,z:e2.z,
        dx:0,dy:0,dz:0,player:true,friendly:true,age:0,shooterType:'sherman'});
    stepGame(s);
    assert.equal(s.score,preAce+s.rules.scoreKill);

    s.player.hp=.5;
    s.shells.push({id:9406,x:s.player.x,y:terrainHeight(s.player.x,s.player.z)+1.3,z:s.player.z,
        dx:0,dy:0,dz:0,player:false,friendly:false,age:0,shooterType:'panzer4'});
    stepGame(s);
    assert.equal(s.enemyScore,s.rules.scorePlayerDeath);
});

test('a track hit immobilises the vehicle in the respawn match but only slows it in the classic one',()=>{
    function measure(mode,damaged=true){
        const s=createGame(147,'sherman','hard','town',mode);beginGame(s);
        s.allies.forEach(a=>{a.hp=0;a.x=-90;a.z=60;});
        s.enemies.forEach(e=>{e.x=90;e.z=60;e.nextShotAt=999;});
        Object.assign(s.player,{x:-48,z:-42,angle:0,gun:0,hp:10,maxHp:10});
        if(damaged)s.player.trackTimer=s.rules.immobilize?s.rules.immobilizeTime:zoneSpec.tracks.duration;
        const startX=s.player.x,startGun=s.player.gun;
        advance(s,300,()=>({drive:1,yaw:1.5}));
        return {dist:s.player.x-startX,gunTurn:s.player.gun-startGun,timer:s.player.trackTimer};
    }
    const classic=measure('classic'),respawn=measure('respawn');
    assert.equal(respawn.dist,0,'a broken track stops the vehicle dead');
    const clean=measure('classic',false);
    assert.ok(classic.dist>0 && classic.dist<clean.dist*.25,'a damaged track still moves at reduced power');
    assert.ok(respawn.gunTurn>0.2,'the turret still traverses');
    assert.ok(respawn.timer>0);
});

test('a respawn cook-off requires a vehicle already at or below quarter health',()=>{
    function volley(mode,hp,seeds){
        let detonations=0,hits=0;
        for(let i=0;i<seeds;i++){
            const s=createGame((i+1)*2654435761>>>0,'sherman','hard','town',mode);beginGame(s);
            const enemy=s.enemies[0];
            Object.assign(enemy,{hp,maxHp:20,invulnerable:0});
            s.shells.push({id:9400+i,x:enemy.x,y:terrainHeight(enemy.x,enemy.z)+1.3,z:enemy.z,
                dx:0,dy:0,dz:0,player:true,friendly:true,age:0,shooterType:'sherman'});
            stepGame(s);
            const hit=s.events.find(e=>e.targetId===enemy.id);
            assert.ok(hit,'the shell lands');
            if(hit.kind==='detonate'){detonations++;assert.equal(enemy.hp,0);}
            else if(hit.kind==='hit')hits++;
        }
        return {detonations,hits};
    }
    const classic=volley('classic',5,120);
    assert.equal(classic.detonations,0);
    assert.ok(classic.hits>0);
    for(const hp of [20,5.25]){
        assert.deepEqual(volley('respawn',hp,120),{detonations:0,hits:120});
    }
    const respawn=volley('respawn',5,120);
    assert.ok(respawn.detonations>0,'the respawn match can detonate');
    assert.ok(respawn.detonations<respawn.hits*2,'detonations stay occasional');
});

test('a full Panzer IV or Sherman takes seven opposing hull-side penetrations under 0.75x player-defense scaling',()=>{
    for(const [target,shooter,expected] of [['panzer4','sherman',7],['sherman','panzer4',7]]){
        const s=createGame(147,target,'hard','town','respawn');beginGame(s);
        const p=s.player,spec=vehicles[target];
        Object.assign(p,{x:-30,z:7.8,angle:0,gun:0});
        let hits=0;
        for(let i=0;i<100 && p.hp>0;i++){
            const id=9800+i;
            s.shells.push({id,x:p.x,y:terrainHeight(p.x,p.z)+spec.upperHull*.62,z:p.z+spec.halfWidth+.15,
                dx:0,dy:0,dz:-1,friendly:false,player:false,shooterType:shooter,traveled:0,age:0});
            stepGame(s);
            const hit=s.events.find(e=>e.shotId===id);
            assert.equal(hit.zone,'hullSide');
            if(hit.damage>0)hits++;
        }
        assert.equal(p.hp,0,target);
        assert.equal(hits,expected,target);
    }
});

test('the respawn match rolls thinner armour, so the same shot bites deeper',()=>{
    const classic=evaluateArmorHit('tiger1','sherman','side',1,20,'hull','hullSide');
    const respawn=evaluateArmorHit('tiger1','sherman','side',1,20,'hull','hullSide',.88);
    assert.ok(respawn.penChance>classic.penChance);
    assert.ok(respawn.effectiveArmor<classic.effectiveArmor);
    assert.equal(evaluateArmorHit('tiger1','sherman','side',1,20,'hull','hullSide').penChance,classic.penChance);
});
