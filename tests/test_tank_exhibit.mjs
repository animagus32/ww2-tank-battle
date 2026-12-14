import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import * as T from '../runtime/vendor/fleet-three.mjs';
import {MeshoptDecoder} from '../runtime/vendor/meshopt-decoder.mjs';
import vehicles from '../lib/orchard-vehicles.json' with {type: 'json'};
import {terrainHeight, townBoard} from '../lib/orchard-board.mjs';
import {gunVector, muzzle} from '../lib/orchard-game.mjs';
import {bindGunPivot} from '../lib/orchard-fx.mjs';
import {english} from '../lib/i18n/translate.mjs';
import {
    FACTION_TEXT,
    TURRET_LIMITS,
    clampAim,
    computeMuzzleWorld,
    computeTankView,
    gunBlastScale,
    gunRates,
    hullRecoilShift,
    hullRock,
    isHeavyTank,
    recoilKick,
    tankLenses,
    tankOrder,
    tankRecords,
    turretLimitsFor,
} from '../lib/tank-exhibit-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const MUSEUM_URL_PREFIXES = [
    'https://www.parismuseescollections.paris.fr/', 'https://www.oorlogsmuseum.nl/',
    'https://tankmuseum.org/',
    'https://www.museostorico.com/',
    'https://www.panssarimuseo.fi/',
    'http://cmaf.ru/', 'https://commons.wikimedia.org/wiki/File:',
    'https://americangimuseum.org/', 'https://www.americanheritagemuseum.org/',
];

test('tank exhibit catalog covers the whole battle roster with valid credits', () => {
    assert.deepEqual(tankOrder, [
        'sherman', 'chaffee', 'pershing',
        'panzer4', 'tiger1', 'tiger2',
        't34', 'kv1', 'kv2',
        'm1542', 'greyhound', 'sdkfz222', 'humber4', 'panhard178',
        'churchill7', 'm4a2', 'staghound',
    ]);
    // The exhibit now shows every battle vehicle, so nothing may stay outside the catalogue.
    const battleOnly = Object.keys(vehicles).filter(id => !tankOrder.includes(id)).sort();
    assert.deepEqual(battleOnly, []);
    assert.deepEqual(new Set(Object.keys(tankRecords)), new Set(tankOrder));

    const factions = tankOrder.map(id => tankRecords[id].faction);
    assert.deepEqual(
        factions.reduce((acc, f) => (acc[f] = (acc[f] || 0) + 1, acc), {}),
        {us: 4, de: 4, su: 3, it: 1, gb: 3, fr: 2},
    );
    for (const id of tankOrder) {
        assert.ok(FACTION_TEXT[tankRecords[id].faction], `Missing faction label for ${id}`);
    }

    for (const id of tankOrder) {
        const rec = tankRecords[id];
        const spec = vehicles[id];
        assert.equal(rec.id, id);
        assert.equal(rec.name, spec.name);
        assert.equal(rec.faction, spec.faction);
        assert.equal(rec.armor, spec.armor);
        assert.equal(rec.mobility, spec.mobility);
        assert.ok(rec.credit.url.startsWith('https://sketchfab.com/3d-models/') || MUSEUM_URL_PREFIXES.some(prefix=>rec.credit.url.startsWith(prefix)));
        assert.equal(rec.credit.license, id === 'greyhound' ? 'CC BY-SA 4.0' : 'CC BY 4.0');
        assert.ok(MUSEUM_URL_PREFIXES.some(prefix => rec.museumUrl.startsWith(prefix)), rec.museumUrl);
        if (rec.archive) {
            assert.ok(fs.existsSync(path.join(ROOT, 'runtime/bocage', rec.archive.file)), rec.archive.file);
        }
    }
});

test('each tank has its own gun voice, blast scale and turret travel', () => {
    for (const id of tankOrder) {
        assert.ok(gunRates[id] > 0.5 && gunRates[id] < 1.5, `gun rate for ${id}`);
        assert.ok(gunBlastScale(id) >= 0.8 && gunBlastScale(id) <= 1.6, `blast scale for ${id}`);
        assert.equal(isHeavyTank(id), vehicles[id].role === '重型');
    }
    // The 152 mm howitzer booms deeper and shakes the hull harder than the 47 mm Italian gun.
    assert.ok(gunBlastScale('kv2') > gunBlastScale('tiger1'));
    assert.ok(gunBlastScale('m1542') < 1);
    assert.ok(gunRates['kv2'] < gunRates['m1542']);

    // The KV-2 turret weighs more than twelve tonnes and may barely traverse.
    const kv2 = turretLimitsFor('kv2');
    assert.equal(kv2.yawMin, -4);
    assert.equal(kv2.yawMax, 4);
    assert.equal(kv2.pitchMin, -3);
    assert.equal(kv2.pitchMax, 18);
    assert.deepEqual(clampAim(120, 40, kv2), {yawDeg: 4, pitchDeg: 18});
    assert.deepEqual(clampAim(-120, -40, kv2), {yawDeg: -4, pitchDeg: -3});
    for (const id of tankOrder.filter(id => id !== 'kv2')) {
        assert.deepEqual(turretLimitsFor(id), TURRET_LIMITS, `${id} should keep the generic turret travel`);
    }
});

test('computeTankView frames every tank and lens safely across desktop and mobile aspects', () => {
    for (const id of tankOrder) {
        const spec = vehicles[id];
        const frontTip = spec.mount + spec.tipX;
        for (const aspect of [16 / 9, 9 / 16]) {
            for (const lensKey of Object.keys(tankLenses)) {
                const view = computeTankView(id, lensKey, aspect);
                assert.equal(view.target.length, 3);
                assert.equal(view.eye.length, 3);
                for (const n of [...view.target, ...view.eye, view.minDistance, view.maxDistance]) {
                    assert.ok(Number.isFinite(n), `${id}/${lensKey}/${aspect}`);
                }
                assert.ok(view.maxDistance > view.minDistance);
                if (lensKey === 'front') {
                    assert.ok(view.eye[0] > frontTip + 2.5, `${id} front eye too close to barrel tip`);
                }
                if (lensKey === 'tracks') {
                    assert.ok(view.eye[1] > 0.4, `${id} tracks camera below ground`);
                }
                assert.equal(view.showGround, lensKey !== 'underbody');
                assert.equal(view.lowerFill, lensKey === 'underbody');
            }
        }
    }
    assert.throws(() => computeTankView('unknown'), RangeError);
});

test('computeMuzzleWorld matches orchard-game muzzle and gunVector kinematics', () => {
    const samples = [
        [0, 0],
        [Math.PI / 4, 0.12],
        [-Math.PI * 0.75, -0.08],
        [Math.PI, 0.28],
    ];
    const groundY = terrainHeight(0, 0);
    for (const id of tankOrder) {
        for (const [yaw, pitch] of samples) {
            const v = {type: id, x: 0, z: 0, angle: 0, gun: yaw, pitch};
            const gameOrigin = muzzle(v, townBoard);
            const gameDir = gunVector(v);
            const exhibit = computeMuzzleWorld(id, yaw, pitch);
            assert.ok(Math.abs(exhibit.origin[0] - gameOrigin.x) < 1e-9);
            assert.ok(Math.abs(exhibit.origin[1] - (gameOrigin.y - groundY)) < 1e-9);
            assert.ok(Math.abs(exhibit.origin[2] - gameOrigin.z) < 1e-9);
            assert.ok(Math.abs(exhibit.dir[0] - gameDir.x) < 1e-9);
            assert.ok(Math.abs(exhibit.dir[1] - gameDir.y) < 1e-9);
            assert.ok(Math.abs(exhibit.dir[2] - gameDir.z) < 1e-9);
        }
    }
});

test('clampAim, recoilKick and hullRock respect boundaries and decay cleanly', () => {
    assert.deepEqual(clampAim(999, -99), {yawDeg: TURRET_LIMITS.yawMax, pitchDeg: TURRET_LIMITS.pitchMin});
    assert.deepEqual(clampAim(-999, 99), {yawDeg: TURRET_LIMITS.yawMin, pitchDeg: TURRET_LIMITS.pitchMax});
    assert.deepEqual(clampAim(Number.NaN, 5), {yawDeg: 0, pitchDeg: 5});

    assert.equal(recoilKick(-0.1), 0);
    assert.equal(recoilKick(0), 0);
    assert.ok(recoilKick(0.05) > 0.9);
    assert.ok(recoilKick(0.8) < 0.08);

    assert.deepEqual(hullRock(-0.1, 0), {z: 0, x: 0, squat: 0, impulse: 0});
    assert.deepEqual(hullRock(1.65, 0), {z: 0, x: 0, squat: 0, impulse: 0});
    const fwdRock = hullRock(0.08, 0, false);
    const heavyRock = hullRock(0.08, 0, true);
    const sideRock = hullRock(0.08, Math.PI / 2, false);
    assert.ok(fwdRock.z > 0.04 && Math.abs(fwdRock.x) < 1e-9 && fwdRock.squat < -0.02);
    assert.ok(heavyRock.z > fwdRock.z && heavyRock.squat < fwdRock.squat);
    assert.ok(Math.abs(sideRock.z) < 1e-9 && sideRock.x < -0.03);

    assert.deepEqual(hullRecoilShift(-0.1, 0), {x: 0, z: 0, trackShift: 0});
    assert.deepEqual(hullRecoilShift(1.35, 0), {x: 0, z: 0, trackShift: 0});
    const fwdShift = hullRecoilShift(0.08, 0, false);
    const heavyShift = hullRecoilShift(0.08, 0, true);
    const sideShift = hullRecoilShift(0.08, Math.PI / 2, false);
    assert.ok(fwdShift.x < -0.1 && Math.abs(fwdShift.z) < 1e-9 && fwdShift.trackShift === fwdShift.x);
    assert.ok(heavyShift.x < fwdShift.x);
    assert.ok(Math.abs(sideShift.x) < 1e-9 && sideShift.z < -0.04);

    assert.ok(fs.existsSync(path.join(ROOT, 'tools/blender/bocage/cannon-ref.flac')));
});

test('tank-exhibit.html contains all vehicle cards, valid runtime asset paths, and complete English i18n coverage', () => {
    const html = fs.readFileSync(path.join(ROOT, 'tank-exhibit.html'), 'utf8');
    for (const id of tankOrder) {
        assert.ok(html.includes(`data-id="${id}"`), `Missing card for ${id}`);
    }
    assert.equal((html.match(/class="card" data-id=/g) || []).length, tankOrder.length);
    for (const match of html.matchAll(/src="(runtime\/[^"]+)"/g)) {
        assert.ok(fs.existsSync(path.join(ROOT, match[1])), `Missing asset ${match[1]}`);
    }

    const stringsToCheck = [
        ...Object.values(tankLenses),
        ...tankOrder.flatMap(id => {
            const rec = tankRecords[id];
            return [
                rec.name,
                rec.role,
                rec.gun,
                rec.dimensions,
                rec.note,
                `装甲 ${rec.armor}`,
                `机动 ${Math.round(rec.mobility * 100)}%`,
                `本展览模型 · ${rec.credit.title}（${rec.credit.author}）`,
                `原模型来源 (${rec.credit.license}) ↗`,
                '博物馆藏品 ↗',
                ...(rec.museumLabel ? [rec.museumLabel] : []),
                ...(rec.archive ? [rec.archive.caption, '档案记录 ↗'] : []),
            ];
        }),
        '果园装甲 · 坦克三维展览',
        '果园装甲',
        '场景导航',
        '场景目录 ↗',
        '壁纸',
        '模型资料',
        '果园短片 ↗',
        '进入坦克对战 ↗',
        '坦克三维展览',
        '诺曼底乡道上的美德两军坦克',
        '三维坦克藏品，可拖动旋转，滚轮或双指缩放，点击炮塔或炮管可试射',
        '诺曼底　／　1944 年夏',
        '装甲图鉴',
        '十七款二战装甲车辆三维检视',
        '本页面需由本机服务提供：在项目目录运行 make run，再访问 http://127.0.0.1:8023/tank-exhibit.html；离线单文件版本请直接打开 dist/tank-exhibit.html。直接双击 HTML 时浏览器会按跨源策略拦截模块脚本，所以按钮没有响应。',
        '浏览三维模型　→',
        '观察位置',
        '炮塔转角',
        '炮管仰角',
        '黄昏',
        '地面',
        '全屏',
        '车辆参数',
        '演示主炮射击，也可直接点击模型上的炮塔或炮管',
        '主炮试射',
        '开关履带与负重轮运转演示，也可点击模型履带',
        '履带试转',
        '环绕',
        '环境声',
        '缩小',
        '放大',
        '复位视角',
        '复位视角与炮塔',
        '正在打开模型…',
        '参战坦克藏品',
        '装甲藏品',
        '美军三款 · 德军三款',
        '美军四款 · 德军四款 · 苏军三款 · 意军一款 · 英军三款 · 法军两款',
        '关闭',
        '点击主炮试射',
        '点击开关履带试转',
        '三维模型未能打开。可重选坦克，或在「模型资料」查看详情。',
        '图形设备已中断，请稍候或刷新页面。',
        '主炮音效以美国西点军校公有领域实录（',
        '）为底音，叠加近距冲击波与炮闩回弹合成 75 mm 与 88 mm 两种口径。',
        '主炮实录底音取自美国西点军校军乐团公有领域录音 ',
        '，经变调采样与冲击波叠加生成 75 mm 与 88 mm 炮声。',
        '本展览改编了十六款 Sketchfab 模型，其中 M8 灰狗沿用 CC BY-SA 4.0，其余十五款采用 CC BY 4.0。T17E1 猎鹿犬由本项目建模。各车具有独立的炮塔和行走机构。美军 M4 谢尔曼和 M26 潘兴保留原作贴图。装甲格数、机动系数及主炮表现沿用「果园防线」街机对战设定。苏军三款与意军一款属同一街机设定，未参加诺曼底战斗；KV-2 的炮塔重逾十二吨，按史实只在平地微幅回转。',
    ];

    for (const s of stringsToCheck) {
        const translated = english(s);
        assert.ok(!/\p{Script=Han}/u.test(translated), `Untranslated Han characters in "${s}" -> "${translated}"`);
    }
});

test('both tank pages explain how to open them when the browser blocks the modules', () => {
    for (const page of ['tank-exhibit.html', 'tank-battle.html']) {
        const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
        assert.ok(html.includes('id="file-hint"'), `${page} should carry the file:// hint`);
        assert.ok(html.includes('window.__fleetPageBooted = false'), `${page} should watch the boot flag`);
    }
    for (const module of ['lib/tank-exhibit.mjs', 'lib/orchard-play.mjs']) {
        const src = fs.readFileSync(path.join(ROOT, module), 'utf8');
        assert.ok(src.includes('window.__fleetPageBooted = true'), `${module} should mark the boot`);
    }
});

test('split tank GLBs keep belt morph targets wrapping around sprockets without front/rear bulge', async () => {
    const prevSelf = Object.getOwnPropertyDescriptor(globalThis, 'self');
    const prevBitmap = Object.getOwnPropertyDescriptor(globalThis, 'createImageBitmap');
    const prevImage = Object.getOwnPropertyDescriptor(globalThis, 'Image');
    if (typeof globalThis.self === 'undefined') globalThis.self = globalThis;
    if (typeof globalThis.createImageBitmap === 'undefined') {
        globalThis.createImageBitmap = async () => ({width: 1, height: 1});
    }
    if (typeof globalThis.Image === 'undefined') {
        globalThis.Image = class {
            set src(_) {
                queueMicrotask(() => {
                    this.height = 1;
                    this.onload?.();
                });
            }
        };
    }
    try {
        const loader = new T.GLTFLoader();
        loader.setMeshoptDecoder(MeshoptDecoder);

        const seen = new Set();
        const roots = [];
        for (const type of Object.keys(vehicles)) {
            const buf = fs.readFileSync(path.join(ROOT, 'runtime/bocage/tanks', `${type}.glb`));
            const gltf = await loader.parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '');
            gltf.scene.updateMatrixWorld(true);
            gltf.scene.traverse(o => { if (o.userData?.unitId) roots.push(o); });
        }
        assert.equal(roots.length, tankOrder.length);

        // The Eagle 7 shield pitches with the barrel, but stays put during recoil.
        const pershing = roots.find(root => root.userData.unitId === 'M26').clone(true);
        let slide, shield;
        pershing.traverse(node => {
            if (node.userData.slide) slide = node;
            if (node.userData.elevates) shield = node;
        });
        assert.ok(slide && shield);
        const pivot = bindGunPivot(slide, vehicles.pershing);
        const atRest = shield.getWorldPosition(new T.Vector3());
        pivot.rotation.z = 0.2;
        const before = shield.getWorldPosition(new T.Vector3());
        assert.ok(atRest.distanceTo(before) > 0.1);
        assert.ok(before.distanceTo(slide.getWorldPosition(new T.Vector3())) < 1e-5);
        slide.position.x -= 0.78;
        assert.ok(before.equals(shield.getWorldPosition(new T.Vector3())));
        assert.ok(Math.abs(before.distanceTo(slide.getWorldPosition(new T.Vector3())) - 0.78) < 1e-5);

        const v0 = new T.Vector3();
        const v1 = new T.Vector3();
        const dm = new T.Vector3();
        for (const root of roots) {
            seen.add(root.userData.unitId);
            const invRoot = root.matrixWorld.clone().invert();
            const belts = [];
            root.traverse(o => { if (o.isMesh && o.morphTargetInfluences?.length) belts.push(o); });
            const spec=Object.values(vehicles).find(v=>v.rig===root.userData.unitId);
            assert.equal(belts.length, spec.wheels?0:2, `${root.name} should have 2 belt meshes`);
            for (const belt of belts) {
                const pos = belt.geometry.attributes.position;
                const morph = belt.geometry.morphAttributes.position[0];
                const mat = invRoot.clone().multiply(belt.matrixWorld);
                let rMinX = Infinity, rMaxX = -Infinity, rMinY = Infinity, rMaxY = -Infinity;
                let maxDelta = 0;
                const rest = [];
                const delta = [];
                for (let i = 0; i < pos.count; i++) {
                    v0.fromBufferAttribute(pos, i);
                    dm.fromBufferAttribute(morph, i);
                    v1.copy(v0).add(dm);
                    v0.applyMatrix4(mat);
                    v1.applyMatrix4(mat);
                    const dx = v1.x - v0.x;
                    const dy = v1.y - v0.y;
                    const dz = v1.z - v0.z;
                    maxDelta = Math.max(maxDelta, Math.hypot(dx, dy, dz));
                    rMinX = Math.min(rMinX, v0.x);
                    rMaxX = Math.max(rMaxX, v0.x);
                    rMinY = Math.min(rMinY, v0.y);
                    rMaxY = Math.max(rMaxY, v0.y);
                    rest.push([v0.x, v0.y]);
                    delta.push([dx, dy]);
                }
                assert.ok(maxDelta > 0.05, `${root.name} belt morph appears inactive (${maxDelta})`);
                for (const t of [0.25, 0.5, 0.75, 1.0]) {
                    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
                    for (let i = 0; i < rest.length; i++) {
                        const x = rest[i][0] + t * delta[i][0];
                        const y = rest[i][1] + t * delta[i][1];
                        if (x < minX) minX = x;
                        if (x > maxX) maxX = x;
                        if (y < minY) minY = y;
                        if (y > maxY) maxY = y;
                    }
                    assert.ok(maxX - rMaxX <= 0.008, `${root.name} front bulge ${(maxX - rMaxX).toFixed(4)}m at t=${t}`);
                    assert.ok(rMinX - minX <= 0.008, `${root.name} rear bulge ${(rMinX - minX).toFixed(4)}m at t=${t}`);
                    assert.ok(maxY - rMaxY <= 0.012, `${root.name} top bulge ${(maxY - rMaxY).toFixed(4)}m at t=${t}`);
                    assert.ok(rMinY - minY <= 0.012, `${root.name} bottom bulge ${(rMinY - minY).toFixed(4)}m at t=${t}`);
                }
            }
            const axles = [];
            root.traverse(o => { if (o.userData?.rollingRadius) axles.push(o); });
            assert.ok(axles.length > 0, `${root.name} should have spinning axles`);
            for (const axle of axles) {
                const invAxle = axle.matrixWorld.clone().invert();
                let rMax = 0;
                axle.traverse(child => {
                    if (!child.isMesh) return;
                    const p = child.geometry.attributes.position;
                    const mat = invAxle.clone().multiply(child.matrixWorld);
                    for (let i = 0; i < p.count; i++) {
                        v0.fromBufferAttribute(p, i).applyMatrix4(mat);
                        rMax = Math.max(rMax, Math.hypot(v0.x, v0.y));
                    }
                });
                const limit = axle.userData.rollingRadius * 1.08;
                assert.ok(rMax <= limit, `${root.name} ${axle.name} exceeds rollingRadius (${rMax.toFixed(3)}m > ${limit.toFixed(3)}m)`);
            }
        }
        assert.deepEqual(seen, new Set(['218', '413', 'M24', 'M26', 'TigerI', 'TigerII', 'T34', 'KV1', 'M1542', 'KV2', 'M8', 'Sd222', 'HumberIV', 'AMD178', 'ChurchillVII', 'M4A2', 'StaghoundI']));

        let chaffeeBody = null;
        for (const root of roots) {
            root.traverse(o => {
                if (!o.isMesh) return;
                for (const m of [].concat(o.material || [])) {
                    assert.equal(m.transparent, false, `${root.name} ${m.name} must not use alpha blending`);
                    assert.equal(m.depthWrite, true, `${root.name} ${m.name} must write to depth buffer`);
                    if (root.userData.unitId === 'M24' && m.name === 'Body') chaffeeBody = m;
                }
            });
        }
        assert.ok(chaffeeBody, 'Missing M24 Chaffee Body material');
        assert.ok(chaffeeBody.alphaTest >= 0.45, `Expected M24 Body alphaTest >= 0.45, got ${chaffeeBody.alphaTest}`);
    } finally {
        if (prevSelf) Object.defineProperty(globalThis, 'self', prevSelf);
        else delete globalThis.self;
        if (prevBitmap) Object.defineProperty(globalThis, 'createImageBitmap', prevBitmap);
        else delete globalThis.createImageBitmap;
        if (prevImage) Object.defineProperty(globalThis, 'Image', prevImage);
        else delete globalThis.Image;
    }
});
