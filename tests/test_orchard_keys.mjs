import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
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
    for(const key of ['V','M','R','P','F','L','H','Q / E','Esc'])assert.ok(listed.has(key),`${key} is listed`);
    const text=shortcutHelp.flatMap(section=>section.items).map(item=>`${item.keys} ${item.label}`).join('\n');
    assert.match(text,/Esc/);
    assert.match(text,/只释放鼠标/);
});

test('starting or restarting a tank battle enables mouse-look by default on desktop',()=>{
    const playSource=readFileSync(new URL('../lib/orchard-play.mjs',import.meta.url),'utf8');
    assert.match(playSource,/const supportsMouseLook=Boolean\(canvas\.requestPointerLock && !matchMedia\('\(pointer:coarse\)'\)\.matches\)/);
    assert.match(playSource,/function toggle\(lockMouse=true\)[\s\S]*if\(lockMouse\)void enterMouseLook\(true\)/);
    assert.match(playSource,/function reset\(start,seed,lockMouse=start(?:,[^)]*)?\)[\s\S]*if\(lockMouse\)void enterMouseLook\(true\)/);
});
