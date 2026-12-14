import test from 'node:test';
import assert from 'node:assert/strict';
import {keyBindings, raceControls} from '../lib/tank-race-controls.mjs';
import {newRace, stepRace} from '../lib/tank-race-sim.mjs';

test('a second press of the same direction requests drift until released', () => {
    const controls = raceControls();
    const race = newRace();
    race.phase = 'running';
    Object.assign(race.racers[0], {speed: 18, distance: 12, lane: 0});
    controls.press('KeyW', 'gas', 0);
    controls.press('KeyA', 'left', 10);
    controls.press('KeyA', 'left', 80);
    stepRace(race, controls.read());
    assert.equal(race.racers[0].drifting, false);
    controls.release('KeyA');
    controls.press('KeyA', 'left', 230);
    stepRace(race, controls.read());
    assert.equal(race.racers[0].driftDirection, -1);
    controls.release('KeyA');
    stepRace(race, controls.read());
    assert.equal(race.racers[0].drifting, false);
    assert.equal(controls.read().gas, true);
});

test('a long first hold, a changed direction, and overlapping keys do not count as a double tap', () => {
    const controls = raceControls();
    controls.press('ArrowRight', 'right', 0);
    controls.release('ArrowRight');
    controls.press('ArrowRight', 'right', 500);
    assert.equal(controls.read().drift, false);
    controls.release('ArrowRight');
    controls.press('ArrowLeft', 'left', 550);
    controls.release('ArrowLeft');
    controls.press('ArrowRight', 'right', 600);
    assert.equal(controls.read().drift, false);
    controls.press('KeyD', 'right', 650);
    assert.equal(controls.read().drift, false);
    controls.release('KeyD');
    assert.equal(controls.read().steer, 1);
    controls.release('ArrowRight');
    controls.press('ArrowRight', 'right', 700);
    assert.equal(controls.read().drift, false);
});

test('a touch double tap powers the slide across different pointer IDs and releases independently', () => {
    const controls = raceControls();
    controls.press(11, 'right', 0);
    assert.equal(controls.read().gas, false);
    controls.release(11);
    controls.release(11, true); // lostpointercapture following a regular pointerup
    controls.press(17, 'right', 160);
    assert.equal(controls.read().drift, true);
    assert.equal(controls.read().gas, true);
    controls.press(18, 'fire', 210);
    controls.release(17, true);
    assert.equal(controls.read().drift, false);
    assert.equal(controls.read().gas, false);
    assert.equal(controls.read().fire, true);
});

test('cancelled touches, brakes, countdown and pause clear gesture memory', () => {
    const controls = raceControls();
    controls.press(1, 'left', 0);
    controls.release(1, true);
    controls.press(2, 'left', 40);
    assert.equal(controls.read().drift, false);
    controls.release(2);
    controls.press(3, 'left', 90);
    controls.press('KeyS', 'brake', 100);
    controls.release('KeyS');
    assert.equal(controls.read().drift, false);
    controls.release(3);
    controls.press('KeyW', 'gas', 110);
    controls.press('KeyA', 'left', 120);
    controls.release('KeyA');
    controls.clearGesture();
    controls.press('KeyA', 'left', 200);
    assert.equal(controls.read().gas, true);
    assert.equal(controls.read().drift, false);
    controls.clear();
    controls.press('KeyA', 'left', 250);
    assert.equal(controls.read().gas, false);
    assert.equal(controls.read().drift, false);
});

test('J and F fire independently of steering and register a quick tap once', () => {
    for (const key of ['KeyJ', 'KeyF']) {
        const controls = raceControls();
        controls.press('KeyA', keyBindings.KeyA, 0);
        controls.press(key, keyBindings[key], 10);
        controls.release(key);
        const tap = controls.read();
        assert.ok(tap.fire && !tap.drift && tap.steer === -1);
        assert.equal(controls.read().fire, false);
        controls.press(key, keyBindings[key], 100);
        assert.equal(controls.read().fire, true);
        assert.equal(controls.read().fire, true);
        controls.clear();
        assert.equal(controls.read().fire, false);
    }
});

test('dedicated keyboard and touch drift controls still allow neutral or countersteering', () => {
    const controls = raceControls();
    controls.press('Space', keyBindings.Space, 0);
    assert.equal(controls.read().drift, true);
    assert.equal(controls.read().gas, false);
    controls.press('KeyA', 'left', 10);
    controls.release('KeyA');
    controls.press('KeyD', 'right', 40);
    assert.equal(controls.read().steer, 1);
    assert.equal(controls.read().drift, true);
    controls.release('Space');
    controls.press(1, 'drift', 60);
    assert.equal(controls.read().gas, true);
    assert.equal(controls.read().drift, true);
});
