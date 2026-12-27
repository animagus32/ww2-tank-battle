import test from 'node:test';
import assert from 'node:assert/strict';
import {beginGame,pauseGame} from '../lib/orchard-game.mjs';
import {mapList} from '../lib/orchard-maps.mjs';
import vehicles from '../lib/orchard-vehicles.json' with {type:'json'};
import {createDuo,driverInput,duoRoster,guestFrame,guestView,applyGuestFrame,smoothGuest,stepDuo,validSetup} from '../lib/orchard-net-battle.mjs';
import {validCode,openLink} from '../lib/orchard-net-peer.mjs';

const setup={map:'town',mode:'duel',host:'sherman',guest:'panzer4'};
const idle={drive:0,steer:0,pitch:0,yaw:0};
const wire=value=>JSON.parse(JSON.stringify(value));

test('two moving hulls share one impact based on closing speed, with seat-relative feedback',()=>{
    for(const facing of [true,false]){
        const c={...setup,map:'airfield',guest:'sherman'},s=createDuo(c,51);
        const a=s.player,b=s.duo.guest;
        Object.assign(a,{x:-5.4,z:0,angle:0,speed:7});
        Object.assign(b,{x:0,z:0,angle:facing?Math.PI:0,speed:6});
        beginGame(s);
        const drive={...idle,drive:1};
        const events=stepDuo(s,drive,drive);
        const g=guestView(c,51,wire(guestFrame(s,events,true)));
        const hits=g.events.filter(e=>e.kind==='collision');
        assert.equal(hits.length,1);
        assert.ok(hits[0].player&&s.events.find(e=>e.kind==='collision').player);
        assert.ok(Math.abs(hits[0].speed-(facing?13:1))<.1);
        const loss=facing?.5:0;
        for(const state of [s,g]){
            assert.deepEqual([state.player.hp,state.enemies[0].hp],[7-loss,7-loss]);
            const p=state.report.player;
            assert.deepEqual([p.damageDealt,p.damageTaken,p.shots,p.hits],[loss,loss,0,0]);
        }
    }
});

test('a collision between a guest and an AI only shakes the guest seat',()=>{
    const s=createDuo({...setup,map:'airfield',mode:'teams'},51);
    Object.assign(s.duo.guest,{x:-5,z:0,angle:0,speed:7});
    const target=s.allies[0];
    target.x=-5+vehicles[target.type].halfLength+vehicles[s.duo.guest.type].halfLength+.01;
    Object.assign(target,{z:0,angle:0,disabledUntil:10});
    beginGame(s);
    const events=stepDuo(s,idle,{...idle,drive:1});
    assert.equal(s.events.find(e=>e.kind==='collision').player,false);
    assert.equal(events.find(e=>e.kind==='collision').player,true);
    assert.equal(s.report.player.damageTaken,0);
    assert.equal(s.duo.report.player.damageTaken,.25);
});

test('duel codes, map, mode and seats are bounded, inputs cannot control someone else or modify rules',()=>{
    assert.ok(validCode('123456'));
    for(const code of ['00000','1234567',123456,null,'ABCDEF','12345\n'])assert.ok(!validCode(code));
    for(const patch of [{map:'__proto__'},{guest:'constructor'},{host:'invalid'},{mode:'invasion'}]){
        const value={...setup,...patch};
        assert.ok(!validSetup(value));
        assert.throws(()=>duoRoster(value));
    }
    for(const raw of [null,{...idle,pitch:NaN},{...idle,drive:'1'},{...idle,steer:Infinity}])assert.equal(driverInput(raw),null);
    const input=driverInput({...idle,drive:300,steer:-99,fire:'true',reload:true,commander:true,takeControl:0,
        skill:'smoke',damage:5,x:999,hp:20,orders:[{kind:'attack'}]});
    assert.deepEqual(input,{...idle,drive:1,steer:-1,fire:false,reload:true});
});

test('all player tank choices fit the team budget and all battlefields support the three room types',()=>{
    for(const type of Object.keys(vehicles)){
        const r=duoRoster({...setup,host:type,guest:type,mode:'teams'});
        assert.equal(r.friendly[0],type);assert.equal(r.friendly.length,6);
        assert.deepEqual(r.friendly,r.enemy);
    }
    for(const {id:map} of mapList)for(const mode of ['duel','teams','coop']){
        const c={...setup,map,mode},s=createDuo(c,5);
        beginGame(s);
        const g=guestView(c,5,wire(guestFrame(s,[],true)));
        assert.equal(g.player.type,c.guest);
        assert.equal(g.player.id,s.duo.guest.id);
        assert.equal(g.mode,'playing');
        assert.equal(g.map,map);
        assert.equal(g.allies.length,mode==='teams'?5:mode==='coop'?1:0);
        assert.equal(g.enemies.length,mode==='teams'?6:mode==='coop'?4:1);
        assert.equal((mode==='coop'?g.allies:g.enemies)[0].id,s.player.id);
        assert.ok(g.player.friendly&&g.allies.every(v=>v.friendly)&&g.enemies.every(v=>!v.friendly));
        assert.ok(!g.duo);
        assert.equal(g.rules.skills,false);
        for(let i=0;i<5;i++)stepDuo(s,idle,idle);
        assert.ok(applyGuestFrame(g,wire(guestFrame(s))));
    }
});

test('a human driver never gets AI orders, and both clients keep a single simulation clock',()=>{
    const s=createDuo(setup,23);
    beginGame(s);
    const target=s.duo.guest,origin=[target.x,target.z],g=guestView(setup,23,wire(guestFrame(s,[],true)));
    for(let i=0;i<360;i++)stepDuo(s,null,null);
    assert.deepEqual([target.x,target.z],origin);
    assert.equal(target.fired,-10);
    const frame=wire(guestFrame(s));
    assert.ok(!frame.terrain);
    assert.ok(applyGuestFrame(g,frame));
    assert.equal(g.time,6);
    assert.equal(applyGuestFrame(g,frame),false);
    const driver=g.player;
    for(let i=0;i<10;i++)stepDuo(s,null,{...idle,drive:1});
    const moved=wire(guestFrame(s));
    assert.ok(applyGuestFrame(g,moved));
    assert.equal(g.player,driver);
    assert.ok(driver.speed>0);
    for(let i=0;i<30;i++)smoothGuest(g,1/60);
    assert.ok(Math.hypot(driver.x-target.x,driver.z-target.z)<.001);
    assert.equal(applyGuestFrame(g,frame),false);
    pauseGame(s);
    const tick=s.duo.tick;
    stepDuo(s,idle,{...idle,fire:true});
    assert.equal(s.duo.tick,tick);
    const resumed=guestView(setup,23,wire(guestFrame(s,[],true)));
    assert.equal(resumed.mode,'paused');
    assert.equal(resumed.netTick,tick);
    assert.equal(resumed.player.id,driver.id);
});

test('a real shot gives either driver the same damage, kill, result, score and wreck on both screens',()=>{
    for(const remote of [true,false]){
        const c={...setup,guest:'sherman'},s=createDuo(c,147);
        beginGame(s);
        const [gunner,target]=remote?[s.duo.guest,s.player]:[s.player,s.duo.guest];
        Object.assign(gunner,{x:-36,z:7.8,angle:0,gun:0});
        Object.assign(target,{x:-8,z:7.8,angle:0,gun:0,hp:1,maxHp:1});
        const g=guestView(c,147,wire(guestFrame(s,[],true)));
        const fire={...idle,fire:true,pitch:-.025};
        for(let i=0;i<20&&s.mode==='playing';i++){
            const events=stepDuo(s,remote?idle:fire,remote?fire:idle);
            applyGuestFrame(g,wire(guestFrame(s,events)));
        }
        const [winner,loser]=remote?[g,s]:[s,g];
        assert.equal(winner.mode,'won');assert.equal(loser.mode,'lost');
        assert.equal(winner.score,150);assert.equal(loser.enemyScore,150);
        assert.equal(winner.report.player.shots,1);assert.equal(loser.report.player.shots,0);
        assert.equal(winner.report.player.kills,1);assert.equal(loser.report.player.deaths,1);
        assert.equal(winner.report.player.damageDealt,1);assert.equal(loser.report.player.damageTaken,1);
        assert.equal(loser.wrecks[0].id,target.id);assert.ok(loser.wrecks[0].friendly);
        assert.equal(winner.wrecks[0].friendly,false);
        assert.equal(g.events.find(e=>e.kind==='wreck').playerShot,remote);
    }
});

test('seat handover uses surviving AI in team matches and never takes the co-op partner',()=>{
    const team=createDuo({...setup,mode:'teams'},8);
    beginGame(team);
    const crew=team.duo.guest,host=team.player;
    crew.hp=host.hp=0;
    stepDuo(team,idle,idle);
    assert.ok(team.player!==host&&team.player.friendly&&team.player.hp>0);
    assert.ok(team.duo.guest!==crew&&!team.duo.guest.friendly&&team.duo.guest.hp>0);
    assert.equal(team.mode,'playing');
    for(const remote of [true,false]){
        const c={...setup,mode:'coop'},s=createDuo(c,8);
        beginGame(s);
        const guest=s.duo.guest,player=s.player;
        (remote?guest:player).hp=0;
        stepDuo(s,idle,idle);
        assert.equal(s.mode,'playing');assert.equal(s.player,player);assert.equal(s.duo.guest,guest);
        (remote?player:guest).hp=0;
        stepDuo(s,idle,idle);
        assert.equal(s.mode,'lost');assert.equal(guestFrame(s).mode,'lost');
    }
});

test('shots, supplies and newly damaged terrain transfer without leaking AI decisions',()=>{
    const c={...setup,mode:'teams'},s=createDuo(c,4);
    beginGame(s);
    const g=guestView(c,4,wire(guestFrame(s,[],true)));
    const events=stepDuo(s,idle,{...idle,fire:true});
    s.scenery.destruction.craters.push({x:3,z:3});
    s.pickups.items.push({id:1,x:7,z:3,until:30});
    const frame=wire(guestFrame(s,events));
    assert.ok(frame.terrain);
    assert.ok(!JSON.stringify(frame).includes('nextRoute'));
    assert.ok(applyGuestFrame(g,frame));
    assert.equal(g.events.find(e=>e.kind==='fire').playerShot,true);
    assert.deepEqual(g.scenery.destruction,s.scenery.destruction);
    assert.deepEqual(g.pickups.items,s.pickups.items);
    assert.ok(!guestFrame(s).terrain);
    assert.ok(guestFrame(s,[],true).terrain);
    assert.throws(()=>applyGuestFrame(g,{...frame,tick:2,mode:'invasion'}));
});

// A controllable PeerJS-shaped channel keeps signalling tests independent of public service availability.
class Emitter{
    handlers={};
    on(name,fn){this.handlers[name]=fn;}
    emit(name,data){this.handlers[name]?.(data);}
}
class Channel extends Emitter{
    label='iron-duel';
    packets=[];
    open=true;
    send(raw){this.packets.push(raw);}
    close(){this.open=false;this.emit('close');}
    receive(data){this.emit('data',JSON.stringify(data));}
}
test('the host permits one human, rejects extra peers, reassembles large packets and reserves a disconnected seat',()=>{
    let peer,connected=[],received=[],reason,retrying=false;
    class Peer extends Emitter{
        constructor(id,options){super();peer=this;this.id=id;this.options=options;}
        destroy(){}
    }
    const link=openLink(Peer,null,{
        room:code=>assert.equal(peer.id,'iron-duel-'+code),connected:r=>connected.push(r),
        message:m=>received.push(m),failed:r=>reason=r,retrying:()=>{retrying=true;},latency:()=>{}
    });
    const join=(key='12345678901234567890')=>{
        const channel=new Channel();
        peer.emit('connection',channel);channel.emit('open');
        channel.receive({type:'hello',version:1,key});return channel;
    };
    try{
        peer.emit('open');
        assert.ok(peer.options.config.iceServers.every(i=>i.urls.startsWith('stun:')));
        const first=join();
        assert.ok(link.connected);assert.deepEqual(connected,[false]);
        const other=join();
        assert.equal(JSON.parse(other.packets[0]).type,'busy');
        other.receive({type:'input'});assert.equal(received.length,0);
        const large={type:'frame',terrain:'a'.repeat(76000)};
        link.send(large);
        for(const raw of first.packets.slice(1))first.emit('data',raw);
        assert.deepEqual(received,[large]);
        first.close();
        assert.ok(retrying&&!link.connected);
        join('00000000000000000000');
        assert.ok(!link.connected);
        const second=join();
        assert.deepEqual(connected,[false,true]);
        second.receive({type:'leave'});assert.equal(reason,'left');
    }finally{link.close(false);}
});
