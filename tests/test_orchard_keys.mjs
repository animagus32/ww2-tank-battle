import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bindTurretPointer,cameraViews,limitLook,steering,turretJog,wheelPower} from '../lib/orchard-driver.mjs';
import {driveFor,shortcuts,shortcutFor,shortcutHelp} from '../lib/orchard-keys.mjs';

test('escape stays unbound so the browser can always release the mouse',()=>{
    assert.equal(shortcutFor('Escape'),null);
    assert.equal(shortcutFor('escape'),null);
    assert.ok(!Object.hasOwn(shortcuts,'Escape'));
    assert.ok(!Object.hasOwn(shortcuts,'Esc'));
});

test('the one-shot shortcuts cover the camera, screen and match controls',()=>{
    assert.equal(shortcutFor('KeyV'),'camera');
    assert.equal(shortcutFor('KeyZ'),null);
    assert.equal(shortcutFor('KeyM'),'minimap');
    assert.equal(shortcutFor('KeyR'),'reload');
    assert.equal(shortcutFor('KeyP'),'pause');
    assert.equal(shortcutFor('KeyF'),'fullscreen');
    assert.equal(shortcutFor('KeyG'),'revive');
    assert.equal(shortcutFor('KeyL'),'mouse-look');
    assert.equal(shortcutFor('KeyH'),'help');
    assert.equal(shortcutFor('KeyQ'),'turret-left');
    assert.equal(shortcutFor('KeyE'),'turret-right');
    assert.equal(shortcutFor('KeyW'),null);
    assert.equal(shortcutFor('Digit1'),'skill-smoke');
    assert.equal(shortcutFor('Digit2'),null);
    assert.equal(shortcutFor('Digit3'),'skill-repair');
});

test('the driving keys keep their original meaning',()=>{
    assert.equal(driveFor('KeyW'),'up');
    assert.equal(driveFor('ArrowUp'),'up');
    assert.equal(driveFor('KeyS'),'down');
    assert.equal(driveFor('ArrowDown'),'down');
    assert.equal(driveFor('KeyA'),'left');
    assert.equal(driveFor('ArrowLeft'),'left');
    assert.equal(driveFor('KeyD'),'right');
    assert.equal(driveFor('ArrowRight'),'right');
    assert.equal(driveFor('Space'),'fire');
    assert.equal(driveFor('Escape'),null);
});

test('the shortcut sheet lists every binding and explains escape',()=>{
    const listed=new Set(shortcutHelp.flatMap(section=>section.items.map(item=>item.keys)));
    for(const key of ['V','M','R','G','P','F','L','H','Q / E','Esc'])assert.ok(listed.has(key),`${key} is listed`);
    const text=shortcutHelp.flatMap(section=>section.items).map(item=>`${item.keys} ${item.label}`).join('\n');
    assert.match(text,/Esc/);
    assert.match(text,/只释放鼠标/);
});

test('the crosshair and corner button both show when mouse look is off',()=>{
    const html=readFileSync(new URL('../tank-battle.html',import.meta.url),'utf8');
    const play=readFileSync(new URL('../lib/orchard-play.mjs',import.meta.url),'utf8');
    assert.match(html,/class="reticle"[\s\S]*id="reticle-look"[\s\S]*开启鼠标环视/);
    assert.match(html,/id="mouse-look"[^>]*aria-pressed="false"/);
    assert.match(play,/function syncMouseLookUi\(\)[\s\S]*mouse-look-ready[\s\S]*mouse-look-on[\s\S]*reticleLook\.hidden=!supportsMouseLook\|\|locked/);
    assert.match(play,/reticleLook\?\.addEventListener\('click'[\s\S]*enterMouseLook\(false\)/);
});

test('starting or restarting a tank battle enables mouse-look by default on desktop',()=>{
    const playSource=readFileSync(new URL('../lib/orchard-play.mjs',import.meta.url),'utf8');
    assert.match(playSource,/const supportsMouseLook=Boolean\(canvas\.requestPointerLock && !matchMedia\('\(pointer:coarse\)'\)\.matches\)/);
    assert.match(playSource,/function toggle\(lockMouse=true\)[\s\S]*if\(lockMouse\)void enterMouseLook\(true\)/);
    assert.match(playSource,/function reset\(start,seed,lockMouse=start(?:,[^)]*)?\)[\s\S]*if\(lockMouse\)void enterMouseLook\(true\)/);
});

test('steering, turret and scope controls follow the battle shortcuts',()=>{
    const keys=new Set(['ArrowUp','KeyW','KeyA','KeyE']);
    const drive=()=>steering(action=>[...keys].some(k=>driveFor(k)===action));
    assert.deepEqual(drive(),{drive:1,steer:-1});
    keys.add('ArrowDown');keys.add('ArrowRight');
    assert.deepEqual(drive(),{drive:0,steer:0});
    assert.equal(turretJog(keys,1,1),1.65);
    keys.add('KeyQ');
    assert.equal(turretJog(keys,1,2),0);
    keys.delete('KeyE');
    assert.equal(turretJog(keys,1,4),-1.65/4);
    assert.equal(limitLook(9),.24);
    assert.equal(limitLook(-9),-.24);
    assert.equal(limitLook(-9,true),-.58);
    assert.equal(limitLook(9,true),.72);
    assert.equal(cameraViews.chase.next,'turret');
    assert.equal(cameraViews.turret.next,'scope');
    assert.equal(cameraViews.scope.next,'chase');
    assert.equal(wheelPower(1,{deltaY:-100}),1);
    assert.equal(wheelPower(2,{deltaY:-100}),4);
    assert.equal(wheelPower(4,{deltaY:100}),2);
    assert.equal(wheelPower(2,{deltaY:-100,ctrlKey:true}),2);
    assert.equal(wheelPower(4,{deltaY:0}),4);
});

test('mouse clicks, held fire and either-button aiming are isolated from command view and lock changes',()=>{
    const doc=new EventTarget();
    const canvas=Object.assign(new EventTarget(),{ownerDocument:doc,focus(){},setPointerCapture(){}});
    const send=(type,props={})=>canvas.dispatchEvent(Object.assign(new Event(type),{
        pointerId:7,pointerType:'mouse',button:0,clientX:30,clientY:36,...props
    }));
    let shots=0,active=true;
    const angles=[];
    const pointer=bindTurretPointer(canvas,{active:()=>active,power:()=>2,
        tap(){shots++;},aim(x,y){angles.push([x,y]);}});
    send('pointerdown');send('pointerup');send('lostpointercapture');
    assert.equal(shots,1);
    send('pointerdown');
    assert.equal(pointer.firing(performance.now()+220),true);
    send('pointercancel');
    assert.equal(pointer.firing(performance.now()+220),false);
    for(const button of [0,2]){
        send('pointerdown',{button});
        send('pointermove',{button,clientX:44,clientY:47});
        assert.equal(pointer.firing(performance.now()+220),false);
        send('pointerup',{button});
    }
    assert.equal(shots,1);
    assert.deepEqual(angles[0],angles[1]);
    assert.ok(angles[0][0]>0&&angles[0][1]<0);
    doc.pointerLockElement=canvas;doc.dispatchEvent(new Event('pointerlockchange'));
    send('pointermove',{movementX:14,movementY:11});
    assert.ok(angles[2][0]>0&&angles[2][0]<angles[0][0]);
    send('pointerdown');
    assert.equal(shots,2);
    assert.equal(pointer.firing(performance.now()),true);
    doc.pointerLockElement=null;doc.dispatchEvent(new Event('pointerlockchange'));
    assert.equal(pointer.firing(performance.now()+220),false);
    active=false;
    send('pointerdown');send('pointermove',{clientX:60});send('pointerup');
    assert.equal(shots,2);
    assert.equal(angles.length,3);
});
