import {armedState,driveSpeed,equipmentStats,spendRound,tickWeapon} from './orchard-equipment.mjs';
import * as T from '../runtime/vendor/fleet-three.mjs';
import {MeshoptDecoder} from '../runtime/vendor/meshopt-decoder.mjs';
import {onModelTap, pickModel} from './fleet-exhibit/model_pick.js';
import {enhanceBeltMaterial} from './orchard-belt-shader.mjs';
import {paintVehicle} from './orchard-livery.mjs';
import {bindGunPivot, smokeSprite, smokeFade} from './orchard-fx.mjs';
import vehicles from './orchard-vehicles.json' with {type: 'json'};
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
} from './tank-exhibit-data.mjs';

const $ = id => document.getElementById(id);
// 页面模块成功启动的标记：file:// 直接打开时模块会被浏览器拦截，页面据此提示正确打开方式。
window.__fleetPageBooted = true;
const canvas = $('gallery');
const stage = $('stage');
const lens = $('lens');
const traverseInput = $('traverse');
const elevationInput = $('elevation');
const traverseAngle = $('traverse-angle');
const elevationAngle = $('elevation-angle');
const fireBtn = $('fire');
const driveBtn = $('drive');
const lightBtn = $('light');
const groundBtn = $('ground');
const orbitBtn = $('orbit');
const soundBtn = $('sound');
const foleyEl = $('foley-bank');

const packedEl = document.getElementById('tank-exhibit-assets');
const packedAssets = packedEl ? JSON.parse(packedEl.textContent) : {};
const asset = name => packedAssets[name] ?? ('runtime/bocage/' + name);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const UP = new T.Vector3(0, 1, 0);

const pressed = (btn, state) => btn.setAttribute('aria-pressed', String(state));

const cardPortraits = {};
for (const btn of $('cards').querySelectorAll('.card[data-id]')) {
    const id = btn.dataset.id;
    const img = btn.querySelector('img');
    if (id && img) cardPortraits[id] = img.src;
    btn.addEventListener('click', () => { ensureAudio(); select(id); });
}

function buildArchiveSheets() {
    const container = $('sheets');
    const factionText = FACTION_TEXT;
    for (const id of tankOrder) {
        const rec = tankRecords[id];
        const sheet = document.createElement('section');
        sheet.className = 'sheet';

        const title = document.createElement('h3');
        title.textContent = rec.name + ' · ' + rec.english.split(' · ').pop();

        const meta = document.createElement('p');
        meta.className = 'sheet-meta';
        meta.textContent = [factionText[rec.faction] + ' · ' + rec.role, rec.gun, rec.dimensions].join(' · ');

        const pair = document.createElement('div');
        pair.className = rec.archive ? 'pair' : 'pair single';

        const figModel = document.createElement('figure');
        const imgModel = new Image();
        imgModel.loading = 'lazy';
        imgModel.src = cardPortraits[id] ?? '';
        imgModel.alt = rec.name;
        const capModel = document.createElement('figcaption');
        capModel.textContent = '本展览模型 · ' + rec.credit.title + '（' + rec.credit.author + '）';
        figModel.append(imgModel, capModel);
        pair.append(figModel);

        if (rec.archive) {
            const figArch = document.createElement('figure');
            const imgArch = new Image();
            imgArch.loading = 'lazy';
            imgArch.src = asset(rec.archive.file);
            imgArch.alt = rec.archive.caption;
            const capArch = document.createElement('figcaption');
            capArch.textContent = rec.archive.caption;
            figArch.append(imgArch, capArch);
            pair.append(figArch);
        }

        const copy = document.createElement('p');
        copy.textContent = rec.note;

        const links = document.createElement('div');
        const modelLink = document.createElement('a');
        modelLink.href = rec.credit.url;
        modelLink.target = '_blank';
        modelLink.rel = 'noopener';
        modelLink.textContent = '原模型来源 (' + rec.credit.license + ') ↗';
        const licenseLink = document.createElement('a');
        licenseLink.href = rec.credit.licenseUrl;
        licenseLink.target = '_blank';
        licenseLink.rel = 'noopener';
        licenseLink.textContent = rec.credit.license;
        links.append(modelLink, licenseLink);

        const museumLink = document.createElement('a');
        museumLink.href = rec.museumUrl;
        museumLink.target = '_blank';
        museumLink.rel = 'noopener';
        museumLink.textContent = rec.museumLabel || '博物馆藏品 ↗';
        links.append(museumLink);

        if (rec.archive) {
            const archLink = document.createElement('a');
            archLink.href = rec.archive.url;
            archLink.target = '_blank';
            archLink.rel = 'noopener';
            archLink.textContent = '档案记录 ↗';
            links.append(archLink);
        }

        sheet.append(title, meta, pair, copy, links);
        container.append(sheet);
    }
}
buildArchiveSheets();

let current = 'sherman';
let chamber=armedState(vehicles[current].weapon), triggerHeld=false, rollerSpeed=0;
let opened = false;
let generation = 0;
let pending = null;

let renderer, scene, cam, orbit, sky, skyMat;
let hemiLight, keyLight, fillLight, lowerFill, flashLamp;
let groundGroup, contactShadow, contactMat, padMesh;
let prototypes = {}, propProto = null, tankLoader = null;
const tankPromises = new Map();
let rig = null;

let dusk = false;
let groundEnabled = true;
let spinning = false;
let driving = false;
let audible = false;

let clock = 0;
let previous = 0;
let frameId = 0;
let trackTravel = 0;
let targetYaw = 0;
let targetPitch = 0;
let currentYaw = 0;
let currentPitch = 0;
let lastShotAt = -10;
let shotSeq = 0;

const particles = [];
const shells = [];
const tracerGeo = new T.CylinderGeometry(0.048, 0.009, 1.05, 10);
const tracerMat = new T.MeshBasicMaterial({
    color: 0xffdc85,
    transparent: true,
    opacity: 0.85,
    blending: T.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
});

// Audio state (foley bank: 0=idle, 1=drive, 2=nearGun, 3=farGun)
let audioCtx = null;
let foleyBuffer = null;
let foleyLoading = null;
let compressor = null;
let fxGain = null;
let engineIdleSrc = null;
let engineDriveSrc = null;
let engineIdleGain = null;
let engineDriveGain = null;
let pendingShotSound = null;

let audioUnlockArmed = false;
function armAudioUnlock() {
    if (audioUnlockArmed) return;
    audioUnlockArmed = true;
    const unlock = () => {
        if (!opened || !audible) return;
        ensureAudio();
        syncAudio();
        if (audioCtx && audioCtx.state === 'running') {
            audioUnlockArmed = false;
            document.removeEventListener('pointerdown', unlock, true);
            document.removeEventListener('keydown', unlock, true);
        }
    };
    document.addEventListener('pointerdown', unlock, {capture: true, passive: true});
    document.addEventListener('keydown', unlock, {capture: true, passive: true});
}

function ensureAudio() {
    if (!audioCtx) {
        audioCtx = new AudioContext();
        compressor = audioCtx.createDynamicsCompressor();
        compressor.threshold.value = -5;
        compressor.knee.value = 10;
        compressor.ratio.value = 2.2;
        compressor.connect(audioCtx.destination);
        fxGain = audioCtx.createGain();
        fxGain.gain.value = 0.9;
        fxGain.connect(compressor);
    }
    if (audioCtx.state === 'suspended') {
        void audioCtx.resume().catch(() => {});
        armAudioUnlock();
    }
    if (!foleyBuffer && !foleyLoading) {
        foleyLoading = fetch(foleyEl.src)
            .then(r => {
                if (!r.ok) throw Error('Audio fetch ' + r.status);
                return r.arrayBuffer();
            })
            .then(buf => audioCtx.decodeAudioData(buf))
            .then(decoded => {
                foleyBuffer = decoded;
                syncAudio();
                if (pendingShotSound && (performance.now() - pendingShotSound.at) < 250) {
                    const tankId = pendingShotSound.id;
                    pendingShotSound = null;
                    triggerGunVoice(tankId);
                } else {
                    pendingShotSound = null;
                }
            })
            .catch(err => {
                foleyLoading = null;
                pendingShotSound = null;
                audible = false;
                pressed(soundBtn, false);
                console.warn('Tank audio unavailable', err);
            });
    }
}

function stopEngineAudio() {
    for (const src of [engineIdleSrc, engineDriveSrc]) {
        if (!src) continue;
        try { src.stop(); } catch { /* Already stopped. */ }
        src.disconnect();
    }
    engineIdleGain?.disconnect();
    engineDriveGain?.disconnect();
    engineIdleSrc = engineDriveSrc = engineIdleGain = engineDriveGain = null;
}

function syncAudio() {
    if (!audioCtx || !foleyBuffer) return;
    const active = opened && audible && !document.hidden;
    if (!active) {
        stopEngineAudio();
        return;
    }
    if (audioCtx.state === 'suspended') {
        void audioCtx.resume().catch(() => {});
    }
    const tone = vehicles[current]?.engineTone ?? 1;
    if (!engineIdleSrc) {
        engineIdleGain = audioCtx.createGain();
        engineDriveGain = audioCtx.createGain();
        engineIdleGain.connect(fxGain);
        engineDriveGain.connect(fxGain);

        engineIdleSrc = audioCtx.createBufferSource();
        engineIdleSrc.buffer = foleyBuffer;
        engineIdleSrc.loop = true;
        engineIdleSrc.loopStart = 0;
        engineIdleSrc.loopEnd = 2;
        engineIdleSrc.connect(engineIdleGain);
        engineIdleSrc.start(0, 0);

        engineDriveSrc = audioCtx.createBufferSource();
        engineDriveSrc.buffer = foleyBuffer;
        engineDriveSrc.loop = true;
        engineDriveSrc.loopStart = 2;
        engineDriveSrc.loopEnd = 4;
        engineDriveSrc.connect(engineDriveGain);
        engineDriveSrc.start(0, 2);
    }
    const now = audioCtx.currentTime;
    engineIdleSrc.playbackRate.setTargetAtTime(tone + (driving ? 0.16 : 0), now, 0.1);
    engineDriveSrc.playbackRate.setTargetAtTime(0.92 + tone * 0.12, now, 0.1);
    engineIdleGain.gain.setTargetAtTime(driving ? 0.10 : 0.18, now, 0.12);
    engineDriveGain.gain.setTargetAtTime(driving ? 0.22 : 0.0, now, 0.12);
}

function triggerGunVoice(tankId) {
    if (!audioCtx || !foleyBuffer || document.hidden) return;
    if (audioCtx.state === 'suspended') void audioCtx.resume().catch(() => {});
    const heavy = (vehicles[tankId]?.caliber ?? 0) >= 88;
    const slot = heavy ? 3 : 2;
    const src = audioCtx.createBufferSource();
    const lowShelf = audioCtx.createBiquadFilter();
    const gain = audioCtx.createGain();
    lowShelf.type = 'lowshelf';
    lowShelf.frequency.value = 115;
    lowShelf.gain.value = 4.5*gunBlastScale(tankId);
    src.buffer = foleyBuffer;
    src.playbackRate.value = gunRates[tankId] ?? 1.0;
    gain.gain.value = 0.92*gunBlastScale(tankId);
    src.connect(lowShelf).connect(gain).connect(fxGain);
    src.onended = () => {
        src.disconnect();
        lowShelf.disconnect();
        gain.disconnect();
    };
    src.start(0, slot * 2, 2);
}

function playGunSound() {
    if (document.hidden) return;
    ensureAudio();
    if (audioCtx.state === 'suspended') void audioCtx.resume().catch(() => {});
    if (foleyBuffer) {
        triggerGunVoice(current);
    } else {
        pendingShotSound = {id: current, at: performance.now()};
    }
}

function makePadTexture() {
    const size = 512;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#5f6458';
    ctx.fillRect(0, 0, size, size);
    let seed = 4219;
    const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < 4500; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const r = 1 + rand() * 3.5;
        const v = Math.floor(74 + rand() * 44);
        ctx.fillStyle = `rgb(${v},${v + 2},${v - 7})`;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
    }
    // Subtle concentric scale rings on display pad
    ctx.strokeStyle = 'rgba(232, 203, 146, 0.22)';
    ctx.lineWidth = 2;
    for (const r of [140, 210, 245]) {
        ctx.beginPath();
        ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
        ctx.stroke();
    }
    // Cardinal tick marks
    ctx.strokeStyle = 'rgba(232, 203, 146, 0.34)';
    ctx.lineWidth = 2.5;
    for (let a = 0; a < 12; a++) {
        const ang = (a * Math.PI) / 6;
        const inner = a % 3 === 0 ? 228 : 238;
        ctx.beginPath();
        ctx.moveTo(size / 2 + Math.cos(ang) * inner, size / 2 + Math.sin(ang) * inner);
        ctx.lineTo(size / 2 + Math.cos(ang) * 246, size / 2 + Math.sin(ang) * 246);
        ctx.stroke();
    }
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
}

function makeTerrainTexture() {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#4f5845';
    ctx.fillRect(0, 0, size, size);
    let seed = 8817;
    const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < 3200; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const s = 2 + rand() * 6;
        const g = Math.floor(66 + rand() * 34);
        ctx.fillStyle = `rgb(${g - 4},${g + 4},${g - 14})`;
        ctx.fillRect(x, y, s, s);
    }
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace;
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.repeat.set(28, 28);
    return tex;
}

function makeContactTexture() {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 64;
    const ctx = c.getContext('2d');
    ctx.scale(2, 1);
    const g = ctx.createRadialGradient(32, 32, 6, 32, 32, 32);
    g.addColorStop(0, 'rgba(14, 15, 11, 0.56)');
    g.addColorStop(0.65, 'rgba(14, 15, 11, 0.34)');
    g.addColorStop(1, 'rgba(14, 15, 11, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace;
    return tex;
}

async function init() {
    await MeshoptDecoder.ready;
    renderer = new T.WebGLRenderer({canvas, antialias: true, powerPreference: 'high-performance'});
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.toneMapping = T.ACESFilmicToneMapping;

    scene = new T.Scene();
    cam = new T.PerspectiveCamera(40, 1, 0.1, 900);
    orbit = new T.OrbitControls(cam, canvas);
    orbit.enableDamping = true;
    orbit.dampingFactor = 0.08;
    orbit.autoRotateSpeed = 1.25;
    orbit.addEventListener('change', schedule);

    skyMat = new T.ShaderMaterial({
        side: T.BackSide,
        depthWrite: false,
        uniforms: {uDusk: {value: 0}},
        vertexShader: `varying vec3 dir;
            void main() {
                dir = position;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
            }`,
        fragmentShader: `varying vec3 dir;
            uniform float uDusk;
            float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
            float noise(vec2 p) {
                vec2 i = floor(p), f = fract(p);
                f = f * f * (3. - 2. * f);
                return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x),
                           mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y);
            }
            float fbm(vec2 p) {
                return .51 * noise(p) + .26 * noise(p * 2.03 + 7.) + .14 * noise(p * 4.1) + .07 * noise(p * 8.13);
            }
            void main() {
                vec3 d = normalize(dir);
                float y = max(d.y, 0.);
                vec3 dayHorizon = vec3(.75, .78, .71), dayHigh = vec3(.38, .56, .68);
                vec3 duskHorizon = vec3(.72, .50, .38), duskHigh = vec3(.17, .24, .34);
                vec3 horizon = mix(dayHorizon, duskHorizon, uDusk);
                vec3 high = mix(dayHigh, duskHigh, uDusk);
                vec3 color = mix(horizon, high, smoothstep(-.02, .78, y));
                vec2 p = d.xz / (y + .14) * 1.4 + vec2(3.2, -1.1);
                float cloud = smoothstep(.46, .73, fbm(p)) * smoothstep(.008, .14, y);
                vec3 cloudDay = mix(vec3(.76, .77, .74), vec3(.95, .94, .88), fbm(p + .12));
                vec3 cloudDusk = mix(vec3(.50, .38, .34), vec3(.93, .67, .48), fbm(p + .12));
                color = mix(color, mix(cloudDay, cloudDusk, uDusk), cloud * .82);
                vec3 sunDir = normalize(mix(vec3(-.65, .36, -.66), vec3(-.76, .18, -.62), uDusk));
                vec3 sunGlow = mix(vec3(.13, .08, .02), vec3(.32, .16, .06), uDusk);
                color += sunGlow * pow(max(dot(d, sunDir), 0.), 8.);
                gl_FragColor = vec4(color, 1.);
            }`,
    });
    sky = new T.Mesh(new T.SphereGeometry(520, 32, 18), skyMat);
    sky.frustumCulled = false;
    sky.renderOrder = -4;
    scene.add(sky);

    hemiLight = new T.HemisphereLight(0xffeed6, 0x4b5444, 1.38);
    scene.add(hemiLight);

    keyLight = new T.DirectionalLight(0xffe6c0, 2.75);
    keyLight.position.set(-14, 18, -11);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    Object.assign(keyLight.shadow.camera, {left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 45});
    keyLight.shadow.camera.updateProjectionMatrix();
    keyLight.shadow.bias = -0.0002;
    keyLight.shadow.normalBias = 0.022;
    scene.add(keyLight, keyLight.target);

    fillLight = new T.DirectionalLight(0xbcd0df, 0.82);
    fillLight.position.set(12, 9, 13);
    scene.add(fillLight);

    lowerFill = new T.DirectionalLight(0xd9e4de, 1.75);
    lowerFill.position.set(6, -12, 8);
    lowerFill.visible = false;
    scene.add(lowerFill);

    flashLamp = new T.PointLight(0xffbc79, 0, 14, 2);
    scene.add(flashLamp);

    groundGroup = new T.Group();
    const terrain = new T.Mesh(
        new T.PlaneGeometry(360, 360),
        new T.MeshStandardMaterial({map: makeTerrainTexture(), roughness: 0.96, metalness: 0.02})
    );
    terrain.rotation.x = -Math.PI / 2;
    terrain.position.y = -0.015;
    terrain.receiveShadow = true;

    const padMat = new T.MeshStandardMaterial({map: makePadTexture(), roughness: 0.9, metalness: 0.05});
    padMesh = new T.Mesh(new T.CylinderGeometry(6.2, 6.45, 0.02, 48), padMat);
    padMesh.position.y = -0.01;
    padMesh.receiveShadow = true;

    contactMat = new T.MeshBasicMaterial({
        map: makeContactTexture(),
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
    });
    contactShadow = new T.Mesh(new T.PlaneGeometry(1, 1), contactMat);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.004;

    groundGroup.add(terrain, padMesh, contactShadow);
    scene.add(groundGroup);

    tankLoader = new T.GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const propGlb = await tankLoader.loadAsync(asset('flight-prop.glb'));
    propProto = propGlb.scene;
    updateLighting();
}

async function ensureTank(id) {
    const rigId = vehicles[id].rig;
    if (prototypes[rigId]) return;
    let p = tankPromises.get(id);
    if (!p) {
        p = tankLoader.loadAsync(asset('tanks/' + id + '.glb')).then(glb => {
            paintVehicle(glb.scene,id,vehicles[id].faction);
            glb.scene.traverse(o => {
                if (o.userData.unitId) prototypes[o.userData.unitId] = o;
            });
            if (!prototypes[rigId]) throw Error('Missing tank prototype: ' + rigId);
        }).catch(err => {
            tankPromises.delete(id);
            throw err;
        });
        tankPromises.set(id, p);
    }
    await p;
}

function updateLighting() {
    if (!renderer || !skyMat) return;
    skyMat.uniforms.uDusk.value = dusk ? 1 : 0;
    keyLight.color.setHex(dusk ? 0xffae6a : 0xffe8c6);
    keyLight.intensity = dusk ? 3.05 : 2.72;
    keyLight.position.set(dusk ? -18 : -14, dusk ? 11 : 18, dusk ? -15 : -11);
    hemiLight.color.setHex(dusk ? 0xd9a882 : 0xffeed6);
    hemiLight.groundColor.setHex(dusk ? 0x2c322b : 0x4b5444);
    hemiLight.intensity = dusk ? 1.05 : 1.38;
    fillLight.color.setHex(dusk ? 0x8ea7c2 : 0xbcd0df);
    fillLight.intensity = dusk ? 0.88 : 0.80;
    renderer.toneMappingExposure = dusk ? 1.04 : 1.10;
    updateEnvironmentVisibility();
}

function updateEnvironmentVisibility() {
    if (!scene || !groundGroup) return;
    const view = computeTankView(current, lens.value || 'threeQuarter', cam?.aspect || (16 / 9));
    const showGround = groundEnabled && view.showGround;
    groundGroup.visible = showGround;
    lowerFill.visible = !showGround || view.lowerFill;
    scene.fog = showGround
        ? new T.FogExp2(dusk ? 0x8a6d5a : 0xa5ad99, dusk ? 0.0052 : 0.0044)
        : null;
    if (orbit) {
        orbit.maxPolarAngle = showGround ? Math.PI * 0.492 : Math.PI;
    }
}

function clearEffects() {
    for (const p of particles) {
        scene.remove(p.sprite);
        p.sprite.material.dispose();
    }
    particles.length = 0;
    for (const sh of shells) {
        scene.remove(sh.mesh);
    }
    shells.length = 0;
    if (flashLamp) flashLamp.intensity = 0;
    lastShotAt = -10;triggerHeld=false;rollerSpeed=0;
    fireBtn.disabled = false;
}

function buildRig(id) {
    const spec = vehicles[id];
    const group = new T.Group();
    const vehicle = prototypes[spec.rig].clone(true);
    vehicle.position.set(0, 0, 0);
    vehicle.rotation.set(0, 0, 0);
    vehicle.scale.setScalar(1);

    const built = {id, group, vehicle, wheels: [], belts: [], turret: null, slide: null, body: null, pivot: null};
    vehicle.traverse(o => {
        if (o.userData.turretId) built.turret = o;
        if (o.userData.slide) built.slide = o;
        if (o.userData.suspensionId) built.body = o;
        if (o.userData.shoePitch) {
            o.traverse(part => {
                if (part.morphTargetInfluences?.length) {
                    built.belts.push({part, pitch: o.userData.shoePitch, offset: o.userData.trackOffset});
                }
            });
        }
        if (o.userData.rollingRadius) built.wheels.push(o);
        if (o.isMesh) {
            o.castShadow = true;
            o.receiveShadow = true;
            for (const m of [].concat(o.material)) {
                if (m?.map) m.map.anisotropy = 4;
            }
        }
    });
    built.pivot = bindGunPivot(built.slide, spec);
    let minWheelY = Infinity;
    for (const wheel of built.wheels) {
        wheel.userData.baseY = wheel.position.y;
        if (wheel.position.y < minWheelY) minWheelY = wheel.position.y;
    }
    for (const wheel of built.wheels) {
        wheel.userData.isRoadWheel = wheel.position.y <= minWheelY + 0.15;
    }
    group.add(vehicle);
    vehicle.updateMatrixWorld(true);
    const invBody = new T.Matrix4();
    if (built.body) invBody.copy(built.body.matrixWorld).invert();
    const beltBox = new T.Box3();
    const beltStyle = spec.faction === 'de' ? 1.0 : 0.0;
    for (const belt of built.belts) {
        const {part, pitch} = belt;
        const mats = [].concat(part.material || []);
        if (!part.geometry || !mats.some(m => m && !m.map)) continue;
        part.updateMatrixWorld(true);
        const bodyFromPart = new T.Matrix4().multiplyMatrices(invBody, part.matrixWorld);
        if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
        beltBox.copy(part.geometry.boundingBox).applyMatrix4(bodyFromPart);
        const uTrackTravel = {value: 0};
        const beltInfo = {
            uTrackTravel,
            uBeltToBody: {value: bodyFromPart},
            uBeltPitch: {value: Math.max(0.06, pitch || 0.12)},
            uBeltBounds: {value: new T.Vector4(beltBox.min.x, beltBox.max.x, beltBox.min.y, beltBox.max.y)},
            uBeltZ: {value: new T.Vector2(0.5 * (beltBox.min.z + beltBox.max.z), Math.max(0.10, 0.5 * (beltBox.max.z - beltBox.min.z)))},
            uBeltStyle: {value: beltStyle},
        };
        part.material = Array.isArray(part.material)
            ? part.material.map(m => (m && !m.map ? enhanceBeltMaterial(m, beltInfo) : m))
            : enhanceBeltMaterial(part.material, beltInfo);
        belt.uTrackTravel = uTrackTravel;
    }
    return built;
}

function renderSpecs(id) {
    const rec = tankRecords[id];
    const items = [
        FACTION_TEXT[rec.faction] || rec.faction,
        rec.role,
        rec.gun,
        '装甲 ' + rec.armor,
        ...equipmentStats(vehicles[id]),
        rec.dimensions,
    ];
    $('specs').replaceChildren(...items.map(text => {
        const span = document.createElement('span');
        span.textContent = text;
        return span;
    }));
}

function syncAimInputs() {
    const degYaw = Math.round(T.MathUtils.radToDeg(targetYaw));
    const degPitch = Math.round(T.MathUtils.radToDeg(targetPitch));
    traverseInput.value = degYaw;
    traverseAngle.value = degYaw + '°';
    elevationInput.value = degPitch;
    elevationAngle.value = degPitch + '°';
}

// Turret travel differs per tank: the KV-2 can barely turn its 12-tonne turret, so its sliders
// shrink to the real firing arc instead of the generic range.
function applyTurretLimits(id) {
    const limits = turretLimitsFor(id);
    traverseInput.min = limits.yawMin;
    traverseInput.max = limits.yawMax;
    elevationInput.min = limits.pitchMin;
    elevationInput.max = limits.pitchMax;
}

function projection() {
    if (!renderer || !canvas.clientWidth || !canvas.clientHeight) return;
    cam.aspect = canvas.clientWidth / canvas.clientHeight;
    cam.updateProjectionMatrix();
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
}

function setView() {
    if (!rig || !orbit) return;
    const view = computeTankView(current, lens.value || 'threeQuarter', cam.aspect || (16 / 9));
    orbit.target.set(...view.target);
    cam.position.set(...view.eye);
    orbit.minDistance = view.minDistance;
    orbit.maxDistance = view.maxDistance;
    updateEnvironmentVisibility();
    orbit.update();
    schedule();
}

function fireShot() {
    if (!opened || !rig || chamber.cooldown>0) return;
    spendRound(chamber,vehicles[current].weapon);
    lastShotAt = clock;
    fireBtn.disabled = !triggerHeld;
    const {origin, dir} = computeMuzzleWorld(current, currentYaw, currentPitch);
    const [ox, oy, oz] = origin;
    const [dx, dy, dz] = dir;
    const yaw = Math.atan2(dz, dx);
    const heavyGun = gunBlastScale(current);

    shotSeq++;
    let seed = shotSeq * 977 + 31;
    const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    const addPuff = (type, opts) => {
        const sprite = smokeSprite(type, shotSeq + particles.length + (opts.salt ?? 0));
        scene.add(sprite);
        particles.push({sprite, ...opts});
    };

    if (!reducedMotion) {
        for (let i = 0; i < 3; i++) {
            addPuff('flash', {
                salt: i, birth: clock + i * 0.004, life: 0.08 + rand() * 0.03,
                x: ox + dx * (0.18 + i * 0.14), z: oz + dz * (0.18 + i * 0.14), y: oy + dy * (0.18 + i * 0.14),
                dx: dx * (1.2 + rand()), dz: dz * (1.2 + rand()),
                rise: 0.04, radius: (1.25 + rand() * 0.65) * heavyGun, strength: 1, hot: true, ground: false, spin: rand() - 0.5,
            });
        }
        for (let i = 0; i < 6; i++) {
            const a = yaw + (rand() - 0.5) * 0.85;
            const reach = (2.4 + rand() * 3.2) * heavyGun;
            addPuff(i % 2 ? 'plume' : 'smoke', {
                salt: 10 + i, birth: clock + i * 0.012, life: 2.0 + rand() * 1.2,
                x: ox + dx * 0.55, z: oz + dz * 0.55, y: oy + (rand() - 0.4) * 0.18,
                dx: Math.cos(a) * reach, dz: Math.sin(a) * reach,
                rise: 1.1 + rand() * 1.1, radius: (1.5 + rand() * 1.5) * heavyGun, strength: 0.82, hot: false, ground: false, spin: rand() - 0.5,
            });
        }
        for (let i = 0; i < 4; i++) {
            const side = i < 2 ? 1 : -1;
            const a = yaw + side * (Math.PI / 2) + (rand() - 0.5) * 0.45;
            const reach = (1.5 + rand() * 1.5) * heavyGun;
            addPuff(i % 2 ? 'plume' : 'smoke', {
                salt: 20 + i, birth: clock + 0.008, life: 1.6 + rand() * 0.9,
                x: ox + dx * 0.12, z: oz + dz * 0.12, y: oy,
                dx: Math.cos(a) * reach, dz: Math.sin(a) * reach,
                rise: 0.9 + rand() * 0.8, radius: (1.1 + rand() * 1.0) * heavyGun, strength: 0.72, hot: false, ground: false, spin: rand() - 0.5,
            });
        }
        if (groundGroup.visible) {
            for (let i = 0; i < 5; i++) {
                const a = yaw + (rand() - 0.5) * 4.5;
                const reach = (1.8 + rand() * 2.4) * heavyGun;
                addPuff(i % 2 ? 'wash' : 'earth', {
                    salt: 30 + i, birth: clock + 0.015, life: 1.6 + rand() * 1.0,
                    x: ox + dx * 0.7, z: oz + dz * 0.7, y: 0.12,
                    dx: Math.cos(a) * reach, dz: Math.sin(a) * reach,
                    rise: 0.45 + rand() * 0.45, radius: (1.6 + rand() * 1.3) * heavyGun, strength: 0.46, hot: false, ground: true, spin: rand() - 0.5,
                });
            }
        }
        for (let i = 0; i < 6; i++) {
            const a = yaw + (rand() - 0.5) * 0.7;
            const reach = 0.4 + rand() * 0.8;
            addPuff(i % 3 === 0 ? 'soot' : 'smoke', {
                salt: 40 + i, birth: clock + 0.16 + i * 0.22, life: 1.8 + rand() * 1.1,
                x: ox, z: oz, y: oy + 0.04,
                dx: Math.cos(a) * reach, dz: Math.sin(a) * reach,
                rise: 1.6 + rand() * 1.1, radius: (0.75 + rand() * 0.9) * heavyGun, strength: 0.54, hot: false, ground: false, spin: rand() - 0.5,
            });
        }
    }

    if (propProto) {
        const mesh = new T.Group();
        mesh.add(propProto.clone(true));
        const trail = new T.Mesh(tracerGeo, tracerMat);
        trail.position.y = -0.78;
        mesh.add(trail);
        const dirVec = new T.Vector3(dx, dy, dz).normalize();
        mesh.position.set(ox, oy, oz);
        mesh.quaternion.setFromUnitVectors(UP, dirVec);
        scene.add(mesh);
        shells.push({mesh, birth: clock, life: 0.45, origin: new T.Vector3(ox, oy, oz), dir: dirVec, speed: 135});
    }

    flashLamp.position.set(ox, oy, oz);
    playGunSound();
    schedule();
}

function toggleDrive() {
    driving = !driving;
    pressed(driveBtn, driving);
    syncAudio();
    schedule();
}

const clearCanvasHover = onModelTap(canvas, event => {
    if (!opened || !rig) return;
    const hit = pickModel(event, canvas, cam, rig.group);
    if (!hit) return;
    for (let node = hit.object; node; node = node.parent) {
        if (node === rig.turret) {
            return {label: '点击主炮试射', activate: fireShot};
        }
        if (node.userData.shoePitch || node.userData.rollingRadius) {
            return {label: vehicles[current].wheels ? '点击开关车轮试转' : '点击开关履带试转', activate: toggleDrive};
        }
    }
});

function schedule() {
    if (opened && !document.hidden && !frameId) {
        frameId = requestAnimationFrame(draw);
    }
}

function needAnimation() {
    return Boolean(
        spinning
        || driving || rollerSpeed>0 || chamber.cooldown>0 || triggerHeld
        || particles.length
        || shells.length
        || (clock - lastShotAt) < 1.7
        || Math.abs(currentYaw - targetYaw) > 0.0008
        || Math.abs(currentPitch - targetPitch) > 0.0008
    );
}

function stepTowards(value, target, maxStep) {
    const diff = target - value;
    return Math.abs(diff) <= maxStep ? target : value + Math.sign(diff) * maxStep;
}

const savedCamPos = new T.Vector3();

function draw(now) {
    frameId = 0;
    if (!opened || !rig || !renderer) return;
    const dt = previous ? Math.min(0.1, (now - previous) / 1000) : 0;
    previous = now;
    clock += dt;

    if (reducedMotion || dt === 0) {
        currentYaw = targetYaw;
        currentPitch = targetPitch;
    } else {
        currentYaw = stepTowards(currentYaw, targetYaw, dt * 4.8);
        currentPitch = stepTowards(currentPitch, targetPitch, dt * 3.2);
    }

    const spec = vehicles[current];
    const heavy = isHeavyTank(current);
    rig.turret.rotation.y = -currentYaw;
    rig.pivot.rotation.z = currentPitch;

    tickWeapon(chamber,spec.weapon,dt);
    if(triggerHeld && spec.weapon.burst && chamber.cooldown===0)fireShot();
    fireBtn.disabled=chamber.cooldown>0 && !triggerHeld;
    const shotAge = clock - lastShotAt;

    const kick = reducedMotion ? 0 : recoilKick(shotAge);
    rig.slide.position.x = -rig.pivot.position.x - (heavy ? 0.78 : 0.68) * kick;

    const rock = reducedMotion ? {z: 0, x: 0, squat: 0, impulse: 0} : hullRock(shotAge, currentYaw, heavy);
    const shift = reducedMotion ? {x: 0, z: 0, trackShift: 0} : hullRecoilShift(shotAge, currentYaw, heavy);
    const engineVib = driving && !reducedMotion ? 0.0035 * Math.sin(clock * 28) : 0;
    rig.body.rotation.z = rock.z + engineVib;
    rig.body.rotation.x = rock.x;
    rig.body.position.y = rock.squat;
    rig.group.position.set(shift.x, 0, shift.z);
    if (contactShadow) contactShadow.position.set(shift.x, 0.004, shift.z);

    const recoilActive = !reducedMotion && shotAge >= 0 && shotAge < 1.65;
    rollerSpeed=driveSpeed(rollerSpeed,driving?spec.drive.forwardKmh/3.6:0,spec.drive,dt);
    trackTravel+=dt*rollerSpeed;
    if (rollerSpeed>0 || (shotAge >= 0 && shotAge < 1.35)) {
        const effectiveTravel = trackTravel + shift.trackShift;
        for (const wheel of rig.wheels) {
            wheel.rotation.z = -effectiveTravel / wheel.userData.rollingRadius;
        }
        for (const belt of rig.belts) {
            const phase = effectiveTravel / belt.pitch;
            belt.part.morphTargetInfluences[0] = phase - Math.floor(phase);
            if (belt.uTrackTravel) belt.uTrackTravel.value = effectiveTravel;
        }
    }

    const scale = heavy ? 1.25 : 1.0;
    const cr = Math.cos(currentYaw);
    const sr = Math.sin(currentYaw);
    for (const wheel of rig.wheels) {
        if (!wheel.userData.isRoadWheel) continue;
        if (recoilActive) {
            const side = wheel.userData.wheelSide || 1;
            const wDot = (wheel.position.x / Math.max(1.2, spec.halfLength)) * cr
                + (side * spec.halfWidth / Math.max(0.8, spec.halfWidth)) * sr;
            const recoilComp = Math.max(0, rock.impulse) * scale * (0.018 + Math.max(0, -wDot) * 0.048);
            wheel.position.y = wheel.userData.baseY + T.MathUtils.clamp(recoilComp, -0.02, 0.072);
        } else if (Math.abs(wheel.position.y - wheel.userData.baseY) > 1e-4) {
            wheel.position.y += (wheel.userData.baseY - wheel.position.y) * (1 - Math.exp(-(dt || 1 / 60) * 12));
        } else {
            wheel.position.y = wheel.userData.baseY;
        }
    }

    for (let i = shells.length - 1; i >= 0; i--) {
        const sh = shells[i];
        const age = clock - sh.birth;
        if (age >= sh.life) {
            scene.remove(sh.mesh);
            shells.splice(i, 1);
            continue;
        }
        sh.mesh.position.copy(sh.origin).addScaledVector(sh.dir, age * sh.speed);
        if (groundGroup.visible && sh.mesh.position.y < 0.02) {
            scene.remove(sh.mesh);
            shells.splice(i, 1);
        }
    }

    for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        const u = (clock - p.birth) / p.life;
        if (u >= 1) {
            scene.remove(p.sprite);
            p.sprite.material.dispose();
            particles.splice(i, 1);
            continue;
        }
        p.sprite.visible = u >= 0;
        if (u < 0) continue;
        const thrust = 1 - Math.exp(-4 * u);
        const size = p.radius * (p.hot ? 1 - u : 0.27 + Math.sqrt(u));
        p.sprite.position.set(p.x + p.dx * thrust + 0.18 * u * u, p.y + p.rise * u, p.z + p.dz * thrust - 0.08 * u * u);
        p.sprite.scale.set(size * 1.35, size * (p.ground ? 0.41 : 1), 1);
        p.sprite.material.opacity = p.strength * (p.hot ? 1 - u : smokeFade(u));
        p.sprite.material.rotation = p.spin * (1 + u);
    }

    flashLamp.intensity = reducedMotion ? 0 : Math.max(0, 1 - shotAge * 14) * 38;

    sky.position.copy(cam.position);
    orbit.autoRotate = spinning;
    orbit.update(dt);
    if (!reducedMotion && shotAge >= 0 && shotAge < 0.28) {
        savedCamPos.copy(cam.position);
        const camPunch = Math.min(1, shotAge / 0.03) * Math.exp(-Math.max(0, shotAge - 0.03) * 14) * scale;
        const camShake = Math.sin(shotAge * 42) * Math.exp(-shotAge * 15) * scale;
        cam.position.x += -cr * 0.085 * camPunch;
        cam.position.z += -sr * 0.085 * camPunch;
        cam.position.y += 0.055 * camPunch + 0.03 * camShake;
        sky.position.copy(cam.position);
        renderer.render(scene, cam);
        cam.position.copy(savedCamPos);
    } else {
        renderer.render(scene, cam);
    }

    if (needAnimation()) {
        schedule();
    } else {
        previous = 0;
    }
}

async function select(id) {
    if (!Object.hasOwn(tankRecords, id)) return;
    const token = ++generation;
    const firstOpen = !opened;
    opened = true;
    clearCanvasHover();
    $('intro').hidden = $('cover').hidden = true;
    $('home').hidden = canvas.hidden = $('gallery-ui').hidden = false;
    if (firstOpen) {
        spinning = !reducedMotion;
        audible = true;
        pressed(orbitBtn, spinning);
        pressed(soundBtn, audible);
        ensureAudio();
    }
    $('loading').textContent = '正在打开模型…';
    $('loading').hidden = false;

    for (const b of $('cards').children) {
        b.setAttribute('aria-pressed', String(b.dataset.id === id));
    }

    try {
        pending ||= init().catch(err => { pending = null; throw err; });
        await pending;
        if (token !== generation) return;
        await ensureTank(id);
        if (token !== generation) return;

        clearEffects();
        if (rig) scene.remove(rig.group);
        current = id;
        chamber=armedState(vehicles[id].weapon);
        applyTurretLimits(id);
        rig = buildRig(id);
        scene.add(rig.group);

        const spec = vehicles[id];
        contactShadow.scale.set(2 * spec.halfLength + 1.2, 2 * spec.halfWidth + 0.9, 1);

        const rec = tankRecords[id];
        $('name').textContent = rec.name;
        $('english').textContent = rec.english;
        $('note').textContent = rec.note;
        renderSpecs(id);

        if (!lens.options.length) {
            lens.replaceChildren(...Object.entries(tankLenses).map(([key, label]) => new Option(label, key)));
        }

        driveBtn.textContent = spec.wheels ? '车轮试转' : '履带试转';
        driveBtn.title = spec.wheels ? '开关车轮运转演示' : '开关履带与负重轮运转演示，也可点击模型履带';
        const runningGearLens = lens.querySelector('option[value="tracks"]');
        runningGearLens.textContent = spec.wheels ? '车轮与悬挂' : tankLenses.tracks;
        trackTravel = 0;
        targetYaw = currentYaw = 0;
        targetPitch = currentPitch = 0;
        syncAimInputs();

        previous = 0;
        projection();
        setView();
        syncAudio();
        $('loading').hidden = true;
        try { history.replaceState(history.state, '', '#' + id); } catch { /* Ignore file URL restrictions. */ }
    } catch (error) {
        if (token !== generation) return;
        console.warn('坦克模型加载失败', error);
        $('loading').textContent = '三维模型未能打开。可重选坦克，或在「模型资料」查看详情。';
    }
}

function home() {
    ++generation;
    opened = false;
    clearCanvasHover();
    clearEffects();
    if (frameId) cancelAnimationFrame(frameId);
    frameId = previous = 0;
    audible = false;
    driving = false;
    spinning = false;
    pressed(soundBtn, false);
    pressed(driveBtn, false);
    pressed(orbitBtn, false);
    stopEngineAudio();
    $('intro').hidden = $('cover').hidden = false;
    $('home').hidden = canvas.hidden = $('gallery-ui').hidden = $('loading').hidden = true;
    for (const b of $('cards').children) b.setAttribute('aria-pressed', 'false');
}

$('enter').onclick = () => { ensureAudio(); select(current); };
$('home').onclick = home;
$('info').onclick = () => $('archive').showModal();
fireBtn.addEventListener('pointerdown',event=>{
    if(event.button!==0 || !vehicles[current].weapon.burst)return;
    fireBtn.setPointerCapture(event.pointerId);
    triggerHeld=true;
    fireShot();
});
const releaseTrigger=()=>{triggerHeld=false;};
for(const event of ['pointerup','pointercancel','lostpointercapture'])fireBtn.addEventListener(event,releaseTrigger);
window.addEventListener('blur',releaseTrigger);
document.addEventListener('visibilitychange',()=>{if(document.hidden)releaseTrigger();});
fireBtn.onclick = event=>{if(!vehicles[current].weapon.burst || event.detail===0)fireShot();};
driveBtn.onclick = () => { ensureAudio(); toggleDrive(); };
orbitBtn.onclick = () => {
    spinning = !spinning;
    pressed(orbitBtn, spinning);
    previous = 0;
    schedule();
};
lightBtn.onclick = () => {
    dusk = !dusk;
    pressed(lightBtn, dusk);
    updateLighting();
    schedule();
};
groundBtn.onclick = () => {
    groundEnabled = !groundEnabled;
    pressed(groundBtn, groundEnabled);
    updateEnvironmentVisibility();
    schedule();
};
soundBtn.onclick = () => {
    audible = !audible;
    pressed(soundBtn, audible);
    if (audible) ensureAudio();
    syncAudio();
};
lens.onchange = () => {
    setView();
};
$('reset').onclick = () => {
    targetYaw = 0;
    targetPitch = 0;
    syncAimInputs();
    setView();
};

function onAimInput() {
    const limits = turretLimitsFor(current);
    const clamped = clampAim(traverseInput.valueAsNumber, elevationInput.valueAsNumber, limits);
    targetYaw = T.MathUtils.degToRad(clamped.yawDeg);
    targetPitch = T.MathUtils.degToRad(clamped.pitchDeg);
    traverseAngle.value = clamped.yawDeg + '°';
    elevationAngle.value = clamped.pitchDeg + '°';
    previous = 0;
    schedule();
}
traverseInput.addEventListener('input', onAimInput);
elevationInput.addEventListener('input', onAimInput);
traverseInput.min = TURRET_LIMITS.yawMin;
traverseInput.max = TURRET_LIMITS.yawMax;
elevationInput.min = TURRET_LIMITS.pitchMin;
elevationInput.max = TURRET_LIMITS.pitchMax;

for (const [id, factor] of [['in', 0.77], ['out', 1.3]]) {
    $(id).onclick = () => {
        if (!rig || !orbit) return;
        const offset = cam.position.clone().sub(orbit.target);
        offset.setLength(T.MathUtils.clamp(offset.length() * factor, orbit.minDistance, orbit.maxDistance));
        cam.position.copy(orbit.target).add(offset);
        orbit.update();
        schedule();
    };
}

$('expand').onclick = async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (stage.classList.contains('expanded')) stage.classList.remove('expanded');
    else try { await stage.requestFullscreen(); } catch { stage.classList.add('expanded'); }
};

canvas.addEventListener('keydown', event => {
    if (!opened || !rig || !orbit) return;
    if (event.key === 'Home') {
        event.preventDefault();
        $('reset').click();
        return;
    }
    const offset = cam.position.clone().sub(orbit.target);
    const polar = new T.Spherical().setFromVector3(offset);
    switch (event.key) {
        case 'ArrowLeft': polar.theta -= 0.11; break;
        case 'ArrowRight': polar.theta += 0.11; break;
        case 'ArrowUp': polar.phi -= 0.08; break;
        case 'ArrowDown': polar.phi += 0.08; break;
        case '+': case '=': polar.radius /= 1.14; break;
        case '-': polar.radius *= 1.14; break;
        default: return;
    }
    event.preventDefault();
    polar.phi = T.MathUtils.clamp(polar.phi, 0.04, orbit.maxPolarAngle);
    polar.radius = T.MathUtils.clamp(polar.radius, orbit.minDistance, orbit.maxDistance);
    cam.position.copy(orbit.target).add(offset.setFromSpherical(polar));
    orbit.update();
    schedule();
});

document.addEventListener('keydown', event => {
    if (event.key === 'Escape') stage.classList.remove('expanded');
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(event.target.tagName)) return;
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    // 1-9 pick the first nine tanks, 0 picks the tenth.
    const idx = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].indexOf(event.key);
    if (idx >= 0 && tankOrder[idx]) {
        void select(tankOrder[idx]);
    }
});

document.addEventListener('visibilitychange', () => {
    previous = 0;
    syncAudio();
    schedule();
});

canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    if (frameId) cancelAnimationFrame(frameId);
    frameId = 0;
    $('loading').textContent = '图形设备已中断，请稍候或刷新页面。';
    $('loading').hidden = false;
});
canvas.addEventListener('webglcontextrestored', () => {
    $('loading').hidden = true;
    previous = 0;
    schedule();
});

new ResizeObserver(() => {
    projection();
    schedule();
}).observe(canvas);

const queryTank = new URLSearchParams(location.search).get('tank');
const hashTank = location.hash.slice(1);
const initial = Object.hasOwn(tankRecords, hashTank) ? hashTank
    : Object.hasOwn(tankRecords, queryTank) ? queryTank : null;
if (initial) {
    void select(initial);
}
