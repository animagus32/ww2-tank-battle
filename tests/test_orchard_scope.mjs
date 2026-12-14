import assert from 'node:assert/strict';
import {test} from 'node:test';
import {beginGame,createGame,stepGame} from '../lib/orchard-game.mjs';
import {terrainHeight} from '../lib/orchard-board.mjs';
import {reconSpec} from '../lib/orchard-recon.mjs';
import {ownSmokeOpacity,scopeFov,scopeMotionScale,visibleScopeImpact} from '../lib/orchard-scope.mjs';
import {updateTankMotion} from '../lib/orchard-treads.mjs';

test('zoom steadies the visible hull while suspension and terrain tracking continue through lens changes',()=>{
    const rig=()=>({group:{rotation:{}},body:{rotation:{},position:{}}});
    const normal=rig(),scoped=rig();
    const v={x:0,z:0,angle:0,gun:.2,hp:5,travel:0,fired:-10};
    const slope=(x,z)=>.06*x-.02*z;
    assert.equal(scopeMotionScale(1),1);
    for(let i=0;i<90;i++){
        const power=i<30?2:i<60?4:1;
        const scale=scopeMotionScale(power);
        const time=i/60;
        v.speed=i<65?5:0;v.turnSpeed=i<25?.25:0;
        v.travel+=v.speed/60;v.x+=v.speed/60;
        if(i===35)v.fired=time;
        updateTankMotion(normal,v,1/60,time,slope,true);
        updateTankMotion(scoped,v,1/60,time,slope,true,scale);
        assert.deepEqual(scoped.susp,normal.susp);
        assert.deepEqual(scoped.group.rotation,normal.group.rotation);
        assert.equal(scoped.body.position.y,normal.body.position.y*scale);
        assert.equal(scoped.body.rotation.x,normal.body.rotation.x*scale);
        assert.equal(scoped.body.rotation.z,normal.body.rotation.z*scale);
        if(power>1)assert.ok(scale>0 && power*scale<1);
    }
    assert.deepEqual(scoped,normal);
});

test('the scope thins nearby vehicle smoke and clears lingering muzzle smoke between shots',()=>{
    for(const power of [2,4]){
        const engine=ownSmokeOpacity(power);
        assert.ok(engine>0 && engine<.3);
        assert.equal(ownSmokeOpacity(power,0),engine);
        assert.ok(ownSmokeOpacity(power,.4)<engine);
        assert.equal(ownSmokeOpacity(power,.8),0);
    }
    assert.ok(ownSmokeOpacity(4)<ownSmokeOpacity(2));
    assert.equal(ownSmokeOpacity(1,1),1);
});

test('both scope powers magnify the turret image and share recon and projectile rules',()=>{
    const imageScale=fov=>1/Math.tan(fov*Math.PI/360);
    function run(power){
        const s=createGame(147,'sherman');beginGame(s);
        Object.assign(s.player,{x:-48,z:-42,gun:0,angle:0});
        const frames=[];
        for(let i=0;i<90;i++){
            stepGame(s,{fire:i===0,yaw:0,pitch:-.025,scoped:power>1});
            frames.push(s.shells.filter(b=>b.player).map(b=>[b.x,b.y,b.z]));
            if(s.events.some(e=>e.playerShot && e.kind!=='fire'))break;
        }
        const impact=s.events.find(e=>e.playerShot && e.kind!=='fire');
        assert.equal(impact?.shooterId,s.player.id);
        assert.equal(s.recon.playerRange,power===1?reconSpec.playerRange:reconSpec.playerZoomRange);
        const {time,kind,x,y,z}=impact;
        return {frames,time,kind,x,y,z};
    }
    const unscoped=run(1);
    for(const power of [2,4]){
        assert.ok(Math.abs(imageScale(scopeFov(power))/imageScale(46)-power)<1e-10);
        assert.deepEqual(run(power),unscoped);
    }
});

test('scope feedback requires a visible contact from the current player vehicle',()=>{
    const s=createGame(147,'sherman');
    s.allies=[];s.enemies=[];
    const eye={x:-48,z:-42,y:terrainHeight(-48,-42)+3};
    const contact={kind:'earth',x:-32,z:-42,y:terrainHeight(-32,-42),playerShot:true,shooterId:s.player.id,shotId:700};
    assert.ok(visibleScopeImpact(s,eye,contact));
    assert.equal(visibleScopeImpact(s,eye,{...contact,shooterId:-1}),false);
    assert.equal(visibleScopeImpact(s,eye,{...contact,kind:'fire'}),false);
    s.smokes.push({x:-40,z:-42,radius:3,height:12});
    assert.equal(visibleScopeImpact(s,eye,contact),false);
    s.smokes=[];
    const brick=s.bricks[0],wallEye={x:brick.x-5,z:brick.z,y:terrainHeight(brick.x,brick.z)+.55};
    assert.equal(visibleScopeImpact(s,wallEye,{...contact,x:brick.x+4,z:brick.z,y:wallEye.y}),false);
    s.enemies.push({id:44,hp:0,spotted:false});
    assert.equal(visibleScopeImpact(s,eye,{...contact,kind:'hit',targetId:44}),false);
    s.player.hp=0;
    assert.equal(visibleScopeImpact(s,eye,contact),false);
});
