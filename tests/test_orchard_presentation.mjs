import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../runtime/vendor/fleet-three.mjs';
import {CLOUD_SPEED, WIND, addTrauma, compassBearing, compassLabel, createRing, gust, impactWeight, shakeOffset} from '../lib/orchard-ambient.mjs';
import {buildGrassGeometry, buildTreelineGeometry, lcg, scatterGrass, treelinePlan} from '../lib/orchard-scenery.mjs';
import {coverHeight, fieldBounds, roadCover, terrainHeight} from '../lib/orchard-board.mjs';
import {qualityKey, qualityPresets, renderRatio} from '../lib/orchard-quality.mjs';
import {sampleTrackDust,trackSurface} from '../lib/orchard-track-dust.mjs';
import {getMap} from '../lib/orchard-maps.mjs';
import {buildingSites} from '../lib/orchard-skirmish-sites.mjs';
import {landMotion} from '../lib/orchard-land-motion.mjs';
import {batchStaticLand} from '../lib/orchard-land-batches.mjs';
import {dressSkirmish} from '../lib/orchard-skirmish-detail.mjs';

test('mill sails keep their pivot through batching and return to the same pose after a seek',()=>{
    const root=new T.Group(),pivot=new T.Group();
    pivot.userData.millSails=true;
    pivot.position.set(0,14.8,-14.57);
    const sail=new T.Mesh(new T.PlaneGeometry(1,7),new T.MeshStandardMaterial());
    root.add(pivot,sail.clone());
    pivot.add(sail);
    batchStaticLand(root);
    assert.equal(sail.parent,pivot);
    const update=landMotion(root,{id:'windmill'});
    update(2);
    const start=pivot.rotation.z;
    update(5);
    assert.ok(pivot.rotation.z<start);
    update(2);
    assert.equal(pivot.rotation.z,start);
    assert.deepEqual(pivot.position.toArray(),[0,14.8,-14.57]);
});

test('striped sleeves remain attached and move together without accumulating offsets',()=>{
    const root=new T.Group(),fabric=new T.Group();
    fabric.name='GEO-Striped_windsock_sleeves';
    root.add(fabric);
    for(const sign of [-1,1]){
        const g=new T.BufferGeometry(),x=153*sign+.64,z=-24*sign;
        g.setAttribute('position',new T.Float32BufferAttribute([x,9.16,z,x+1.6,7.68,z-5.6],3));
        fabric.add(new T.Mesh(g));
    }
    const update=landMotion(root,{id:'airfield'});
    const points=()=>fabric.children.map(o=>Array.from(o.geometry.attributes.position.array));
    const initial=points();
    update(11);
    const first=points();
    for(let i=0;i<2;i++){
        assert.deepEqual(first[i].slice(0,3),initial[i].slice(0,3));
        assert.notDeepEqual(first[i].slice(3),initial[i].slice(3));
    }
    update(22);assert.notDeepEqual(points(),first);
    update(11);assert.deepEqual(points(),first);
    update(11);assert.deepEqual(points(),first);
});

test('skirmish dressing stays on existing building plots',()=>{
    for(const key of ['town','station','quayside','airfield']){
        const root=new T.Group(),{board}=getMap(key),sites=buildingSites(board);
        dressSkirmish(root,board);
        assert.ok(root.children.length>0);
        for(const piece of root.children){
            const site=sites[piece.userData.siteId];
            assert.ok(site?.building&&!site.facility);
        }
    }
});

test('track dust follows the land classification and stops when the vehicle is airborne',()=>{
    const board=getMap('town').board;
    const v={id:1,type:'sherman',speed:6,turnSpeed:0,angle:0,x:0,z:0};
    const sample=()=>sampleTrackDust({offset:1,distance:.6,sequence:0},v,1/60,2,
        board,trackSurface(board));
    assert.ok(sample());
    assert.deepEqual(sample(),sample());
    v.lift=.5;
    assert.equal(sample(),undefined);
});

test('graphics presets retain the balanced default and bound Retina and large-screen buffers', () => {
    assert.equal(qualityKey(null), 'balanced');
    assert.equal(qualityKey('constructor'), 'balanced');
    const {performance, balanced, high} = qualityPresets;
    assert.deepEqual([performance, balanced, high].map(p => renderRatio(p, 1440, 900, 2)), [1, 1.5, 2]);
    assert.equal(renderRatio(high, 1440, 900, 1), 1.25);
    for (const p of Object.values(qualityPresets)) {
        const ratio = renderRatio(p, 7680, 4320, 2);
        assert.ok(7680 * 4320 * ratio ** 2 <= p.pixels + 1);
    }
});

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
    const {normal, position, uv} = geometry.attributes;
    for (let base = 0; base < position.count; base += 4) {
        const edgeX = position.getX(base + 1) - position.getX(base);
        const edgeZ = position.getZ(base + 1) - position.getZ(base);
        const alignment = (-edgeZ * normal.getX(base) + edgeX * normal.getZ(base)) / Math.hypot(edgeX, edgeZ);
        assert.ok(alignment > .999, 'lighting normal disagrees with the triangle winding');
        for (const [bottom, top] of [[base, base + 3], [base + 1, base + 2]]) {
            assert.equal(uv.getX(bottom), uv.getX(top));
            assert.equal(uv.getY(bottom), 0);
            assert.equal(uv.getY(top), 1);
            assert.equal(position.getX(bottom), position.getX(top));
            assert.equal(position.getZ(bottom), position.getZ(top));
            assert.ok(position.getY(top) > position.getY(bottom));
        }
    }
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

test('the puff helper is declared before the branches that lift dust or smoke', async () => {
    const {readFile} = await import('node:fs/promises');
    const source = await readFile(new URL('../lib/orchard-render.mjs', import.meta.url), 'utf8');
    const declared = source.indexOf('const addPuff=(type,opts)=>');
    assert.ok(declared > 0, 'the puff helper is missing');
    const firstPuff=source.indexOf("addPuff('");
    assert.ok(firstPuff > declared, 'the first effect uses the puff helper after its declaration');
    assert.equal(source.match(/const addPuff=\(type,opts\)=>/g).length, 1, 'the puff helper is declared twice');
});
