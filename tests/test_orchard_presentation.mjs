import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../runtime/vendor/fleet-three.mjs';
import {CLOUD_SPEED, WIND, addTrauma, compassBearing, compassLabel, createRing, gust, impactWeight, shakeOffset} from '../lib/orchard-ambient.mjs';
import {buildGrassGeometry, buildTreelineGeometry, lcg, scatterGrass, treelinePlan} from '../lib/orchard-scenery.mjs';
import {coverHeight, fieldBounds, roadCover, terrainHeight} from '../lib/orchard-board.mjs';

test('the shared wind vector and cloud speed stay usable by every presentation layer', () => {
    const length = Math.hypot(WIND.x, WIND.z);
    assert.ok(length > .9 && length < 1.1, 'wind should be a normalised direction');
    assert.ok(CLOUD_SPEED > 0);
    assert.ok(Object.isFrozen(WIND));
});

test('the gust envelope stays inside 0..1 and repeats for the same clock', () => {
    for (let t = 0; t < 120; t += .37) {
        const value = gust(t);
        assert.ok(value >= 0 && value <= 1, 'gust out of range at ' + t);
        assert.equal(value, gust(t));
    }
});

test('the compass reads the model heading as a bearing from north', () => {
    // The minimap is north up and north is -z, so +x is east and +z is south.
    assert.equal(compassBearing(0), 90);
    assert.equal(compassBearing(Math.PI / 2), 180);
    assert.equal(compassBearing(-Math.PI / 2), 0);
    assert.equal(compassBearing(Math.PI), 270);
    assert.equal(compassLabel(0), '北');
    assert.equal(compassLabel(90), '东');
    assert.equal(compassLabel(45), '东北');
    assert.equal(compassLabel(315), '西北');
    assert.equal(compassLabel(360), '北');
});

test('camera shake is driven by the impact kind and dies away with distance', () => {
    assert.equal(impactWeight('fire'), .10);
    assert.equal(impactWeight('fire', {playerShot: true}), .26);
    assert.equal(impactWeight('wreck'), .55);
    assert.equal(impactWeight('handover'), 0);
    const near = addTrauma(0, 'hit', 4, {targetPlayer: true});
    const far = addTrauma(0, 'hit', 28, {targetPlayer: true});
    assert.ok(near > far && far > 0, 'a close hit must shake harder');
    assert.ok(addTrauma(1, 'wreck', 0) <= 1);
    const shake = shakeOffset(.5, 3.1);
    assert.ok(Math.abs(shake.x) < .05 && Math.abs(shake.y) < .05);
    assert.deepEqual(shakeOffset(0, 1), {x: 0, y: 0, z: 0});
});

test('the ring buffer keeps the newest entries and can be cleared', () => {
    const ring = createRing(3);
    for (const n of [1, 2, 3, 4]) ring.push(n);
    assert.equal(ring.size, 3);
    assert.deepEqual(ring.values(), [2, 3, 4]);
    ring.clear();
    assert.equal(ring.size, 0);
});

test('the seeded generator is deterministic', () => {
    const first = lcg(7), second = lcg(7);
    for (let i = 0; i < 12; i++) assert.equal(first(), second());
});

test('grass tufts stay off the tarmac and out of the buildings', () => {
    const tufts = scatterGrass(2024, 600);
    assert.equal(tufts.length, 600);
    for (const tuft of tufts) {
        assert.ok(roadCover(tuft.x, tuft.z) <= .52, 'a tuft grew on the road');
        assert.ok(coverHeight(tuft.x, tuft.z) <= .12, 'a tuft grew inside a building');
        assert.ok(Math.abs(tuft.x) < fieldBounds.x && Math.abs(tuft.z) < fieldBounds.z);
        assert.equal(tuft.y, terrainHeight(tuft.x, tuft.z));
        assert.ok(tuft.width > 0 && tuft.height > 0);
    }
    const again = scatterGrass(2024, 600);
    assert.deepEqual(again.map(t => [t.x, t.z]), tufts.map(t => [t.x, t.z]));
});

test('the treeline closes the horizon outside the field edge', () => {
    const trees = treelinePlan(99, 220);
    assert.equal(trees.length, 220);
    for (const tree of trees) {
        const edge = Math.max(Math.abs(tree.x) / fieldBounds.x, Math.abs(tree.z) / fieldBounds.z);
        assert.ok(edge >= .80, 'a tree stood inside the open field');
        assert.ok(Math.abs(tree.x) < fieldBounds.x && Math.abs(tree.z) < fieldBounds.z);
    }
});

function triangleAreas(geometry) {
    const position = geometry.attributes.position;
    const index = geometry.index.array;
    const areas = [];
    for (let i = 0; i < index.length; i += 3) {
        const a = index[i], b = index[i + 1], c = index[i + 2];
        const ax = position.getX(a), ay = position.getY(a), az = position.getZ(a);
        const bx = position.getX(b), by = position.getY(b), bz = position.getZ(b);
        const cx = position.getX(c), cy = position.getY(c), cz = position.getZ(c);
        const ux = bx - ax, uy = by - ay, uz = bz - az;
        const vx = cx - ax, vy = cy - ay, vz = cz - az;
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        areas.push(Math.hypot(nx, ny, nz) / 2);
    }
    return areas;
}

test('the grass buffer is made of real quads with an upright normal', () => {
    const tufts = scatterGrass(11, 120);
    const geometry = buildGrassGeometry(T, tufts);
    assert.equal(geometry.attributes.position.count, tufts.length * 8);
    assert.equal(geometry.attributes.aBase.count, tufts.length * 8);
    const areas = triangleAreas(geometry);
    assert.equal(areas.length, tufts.length * 4);
    for (const area of areas) assert.ok(area > .01, 'a grass triangle was degenerate');
    const normal = geometry.attributes.normal;
    for (let i = 0; i < normal.count; i++) {
        assert.equal(normal.getY(i), 0, 'a blade normal pointed up');
        assert.ok(Math.abs(Math.hypot(normal.getX(i), normal.getZ(i)) - 1) < 1e-5);
    }
});

test('the treeline buffer is solid geometry anchored on the ground', () => {
    const trees = treelinePlan(5, 40);
    const geometry = buildTreelineGeometry(T, trees);
    const areas = triangleAreas(geometry);
    assert.ok(areas.length > 0);
    for (const area of areas) assert.ok(area > .0005, 'a treeline triangle was degenerate');
    const base = geometry.attributes.aBase, position = geometry.attributes.position;
    for (let i = 0; i < base.count; i++) {
        assert.ok(position.getY(i) >= base.getX(i) - 1e-3, 'a tree part sank under the ground');
    }
});
