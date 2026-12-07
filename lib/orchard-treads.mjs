import {townBoard} from './orchard-board.mjs';
import {enhanceBeltMaterial} from './orchard-belt-shader.mjs';

const TAU = Math.PI * 2;
const MAX_STAMPS = 720;
const MAX_CLODS = 160;
const STAMP_STEP = 0.55;

function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
}

function inPlaza(x, z, plaza) {
    if (!plaza || plaza.length < 4) return false;
    const [x0, z0, x1, z1] = plaza;
    return x >= x0 && x <= x1 && z >= z0 && z <= z1;
}

function stepSpring(pos, vel, target, omega, zeta, dt) {
    const accel = omega * omega * (target - pos) - 2 * zeta * omega * vel;
    const nextVel = vel + accel * dt;
    const nextPos = pos + nextVel * dt;
    return [nextPos, nextVel];
}

function attachRadioAntenna(rig, spec, T) {
    if (!rig.turret) return;
    const halfWidth = spec?.halfWidth ?? 1.3;
    const top = spec?.top ?? 2.5;
    const west = spec?.faction !== 'de';

    const antX = -Math.min(0.84, halfWidth * 0.56);
    const antZ = (west ? -1 : 1) * Math.min(0.52, halfWidth * 0.34);
    const antY = top - 0.14;

    const antenna = new T.Group();
    antenna.position.set(antX, antY, antZ);

    const mountMat = new T.MeshStandardMaterial({color: 0x2a2c27, roughness: 0.65, metalness: 0.55});
    const rodMat = new T.MeshStandardMaterial({color: 0x1e201d, roughness: 0.46, metalness: 0.72});

    // Threaded base collar embedded slightly into turret roof so it never floats
    const base = new T.Mesh(new T.CylinderGeometry(0.028, 0.036, 0.16, 7), mountMat);
    base.position.y = -0.02;
    base.castShadow = false;
    base.receiveShadow = true;
    antenna.add(base);

    // Spring insulator boot
    const springBoot = new T.Mesh(new T.CylinderGeometry(0.022, 0.026, 0.09, 7), mountMat);
    springBoot.position.y = 0.095;
    springBoot.castShadow = false;
    antenna.add(springBoot);

    // Lower whip section
    const lowerLen = 0.92;
    const lowerRod = new T.Mesh(new T.CylinderGeometry(0.0085, 0.014, lowerLen, 6), rodMat);
    lowerRod.position.y = 0.13 + lowerLen * 0.5;
    lowerRod.castShadow = false;
    antenna.add(lowerRod);

    // Upper flexible whip tip (child group bends extra for realistic spring curve)
    const tipGroup = new T.Group();
    tipGroup.position.y = 0.13 + lowerLen;
    const upperLen = 0.88;
    const upperRod = new T.Mesh(new T.CylinderGeometry(0.0042, 0.0085, upperLen, 6), rodMat);
    upperRod.position.y = upperLen * 0.5;
    upperRod.castShadow = false;
    tipGroup.add(upperRod);

    const tipBall = new T.Mesh(new T.SphereGeometry(0.013, 6, 5), rodMat);
    tipBall.position.y = upperLen;
    tipBall.castShadow = false;
    tipGroup.add(tipBall);

    antenna.add(tipGroup);
    rig.turret.add(antenna);
    rig.antenna = antenna;
    rig.antennaTip = tipGroup;
}

function attachHeadlights(rig, spec, T) {
    if (!rig.body) return;
    const halfLength = spec?.halfLength ?? 2.6;
    const halfWidth = spec?.halfWidth ?? 1.3;
    const upperHull = spec?.upperHull ?? 1.65;
    const west = spec?.faction !== 'de';

    const hlX = halfLength - 0.38;
    const hlY = upperHull * 0.72;
    const hlZ = halfWidth * 0.68;

    const housingMat = new T.MeshStandardMaterial({
        color: west ? 0x3b402c : 0x4b4c45,
        roughness: 0.72,
        metalness: 0.35
    });
    const bezelMat = new T.MeshStandardMaterial({
        color: 0x2d2f2b,
        roughness: 0.45,
        metalness: 0.68
    });
    const lensMat = new T.MeshStandardMaterial({
        color: 0xf7eacc,
        emissive: 0x5c4b28,
        emissiveIntensity: 0.42,
        roughness: 0.14,
        metalness: 0.22
    });

    const stalkGeo = new T.CylinderGeometry(0.015, 0.020, 0.18, 6);
    const bucketGeo = new T.CylinderGeometry(0.066, 0.056, 0.11, 10);
    const bezelGeo = new T.TorusGeometry(0.064, 0.010, 6, 12);
    const lensGeo = new T.CylinderGeometry(0.057, 0.057, 0.014, 10);

    const lights = [];
    for (const side of [-1, 1]) {
        const lamp = new T.Group();
        lamp.position.set(hlX, hlY, side * hlZ);

        const stalk = new T.Mesh(stalkGeo, housingMat);
        stalk.position.set(-0.02, -0.09, 0);
        stalk.castShadow = false;
        lamp.add(stalk);

        const bucket = new T.Mesh(bucketGeo, housingMat);
        bucket.rotation.z = Math.PI / 2;
        bucket.castShadow = false;
        bucket.receiveShadow = true;
        lamp.add(bucket);

        const bezel = new T.Mesh(bezelGeo, bezelMat);
        bezel.position.x = 0.055;
        bezel.rotation.y = Math.PI / 2;
        bezel.castShadow = false;
        lamp.add(bezel);

        const lens = new T.Mesh(lensGeo, lensMat);
        lens.position.x = 0.056;
        lens.rotation.z = Math.PI / 2;
        lens.castShadow = false;
        lamp.add(lens);

        rig.body.add(lamp);
        lights.push(lamp);
    }
    rig.headlights = lights;
}

export function enhanceTankRig(rig, vehicle, spec, T) {
    rig.spec = spec;
    if (rig.group) rig.group.rotation.order = 'YXZ';

    const root = rig.vehicle || vehicle;
    if (root) root.updateMatrixWorld(true);

    const invBody = new T.Matrix4();
    if (rig.body) invBody.copy(rig.body.matrixWorld).invert();

    const style = spec?.faction === 'de' ? 1.0 : 0.0;
    const tempBox = new T.Box3();

    for (const belt of rig.belts || []) {
        const part = belt.part;
        if (!part || !part.geometry) continue;
        part.updateMatrixWorld(true);
        const bodyFromPart = new T.Matrix4().multiplyMatrices(invBody, part.matrixWorld);

        if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
        tempBox.copy(part.geometry.boundingBox).applyMatrix4(bodyFromPart);

        const uTrackTravel = {value: 0};
        const beltInfo = {
            uTrackTravel,
            uBeltToBody: {value: bodyFromPart},
            uBeltPitch: {value: Math.max(0.06, belt.pitch || 0.12)},
            uBeltBounds: {value: new T.Vector4(tempBox.min.x, tempBox.max.x, tempBox.min.y, tempBox.max.y)},
            uBeltZ: {value: new T.Vector2(0.5 * (tempBox.min.z + tempBox.max.z), Math.max(0.10, 0.5 * (tempBox.max.z - tempBox.min.z)))},
            uBeltStyle: {value: style}
        };

        if (Array.isArray(part.material)) {
            part.material = part.material.map(m => enhanceBeltMaterial(m, beltInfo));
        } else if (part.material) {
            part.material = enhanceBeltMaterial(part.material, beltInfo);
        }
        belt.uTrackTravel = uTrackTravel;
    }

    attachRadioAntenna(rig, spec, T);
    attachHeadlights(rig, spec, T);

    // Record base wheel Y positions and tag lower road wheels for jounce
    let minWheelY = Infinity;
    for (const wheel of rig.wheels || []) {
        wheel.userData.baseY = wheel.position.y;
        if (wheel.position.y < minWheelY) minWheelY = wheel.position.y;
    }
    for (const wheel of rig.wheels || []) {
        wheel.userData.isRoadWheel = wheel.position.y <= minWheelY + 0.15;
    }

    rig.susp = {
        pitch: 0,
        roll: 0,
        prevSpeed: 0,
        antennaPitch: 0,
        antennaRoll: 0,
        rumble: 0,
        pitchVel: 0,
        rollVel: 0,
        antennaPitchVel: 0,
        antennaRollVel: 0,
        terrainPitch: 0,
        terrainRoll: 0,
        prevGun: null,
        lastFired: -10
    };
}

export function updateTankMotion(rig, v, dt, time, terrainHeight, running) {
    if (!rig.susp) {
        rig.susp = {
            pitch: 0,
            roll: 0,
            prevSpeed: v.speed || 0,
            antennaPitch: 0,
            antennaRoll: 0,
            rumble: 0,
            pitchVel: 0,
            rollVel: 0,
            antennaPitchVel: 0,
            antennaRollVel: 0,
            terrainPitch: 0,
            terrainRoll: 0,
            prevGun: v.gun,
            lastFired: -10
        };
    }
    const susp = rig.susp;
    const step = clamp(Number.isFinite(dt) && dt > 0 ? dt : 1 / 60, 1 / 240, 0.08);
    const alive = v.hp > 0;
    const speed = v.speed || 0;
    const turnSpeed = v.turnSpeed || 0;
    const travel = v.travel || 0;

    // 1. Sample 4 corners around (v.x, v.z) to align tank pitch & roll to terrain slope
    const halfL = (rig.spec?.halfLength ?? 2.6) * 0.78;
    const halfW = (rig.spec?.halfWidth ?? 1.3) * 0.85;
    const c = Math.cos(v.angle);
    const s = Math.sin(v.angle);
    const hFL = terrainHeight(v.x + c * halfL + s * halfW, v.z + s * halfL - c * halfW);
    const hFR = terrainHeight(v.x + c * halfL - s * halfW, v.z + s * halfL + c * halfW);
    const hRL = terrainHeight(v.x - c * halfL + s * halfW, v.z - s * halfL - c * halfW);
    const hRR = terrainHeight(v.x - c * halfL - s * halfW, v.z - s * halfL + c * halfW);

    const targetSlopePitch = clamp(Math.atan2(0.5 * ((hFL + hFR) - (hRL + hRR)), 2 * halfL), -0.28, 0.28);
    const targetSlopeRoll = clamp(-Math.atan2(0.5 * ((hFR + hRR) - (hFL + hRL)), 2 * halfW), -0.24, 0.24);
    const slopeBlend = running ? 1 - Math.exp(-step * 10) : 1;
    susp.terrainPitch += (targetSlopePitch - susp.terrainPitch) * slopeBlend;
    susp.terrainRoll += (targetSlopeRoll - susp.terrainRoll) * slopeBlend;

    if (rig.group) {
        if (rig.group.rotation.order !== 'YXZ') rig.group.rotation.order = 'YXZ';
        rig.group.rotation.z = susp.terrainPitch;
        rig.group.rotation.x = susp.terrainRoll;
    }

    // 2. Hull suspension dynamics: acceleration squat/dive, turn roll, track rumble, recoil
    let accel = 0;
    if (running && alive) {
        accel = clamp((speed - susp.prevSpeed) / step, -14, 14);
        susp.prevSpeed = speed;

        const targetPitch = clamp(accel * 0.0054, -0.052, 0.052);
        const turnSign = speed < -0.2 ? -1 : 1;
        const turnDrive = turnSpeed * (0.38 + 0.62 * Math.min(1, Math.abs(speed) / 4.5)) * turnSign;
        const targetRoll = clamp(-turnDrive * 0.030, -0.044, 0.044);

        [susp.pitch, susp.pitchVel] = stepSpring(susp.pitch, susp.pitchVel, targetPitch, 8.6, 0.56, step);
        [susp.roll, susp.rollVel] = stepSpring(susp.roll, susp.rollVel, targetRoll, 7.6, 0.60, step);

        const moving = Math.abs(speed) > 0.15 || Math.abs(turnSpeed) > 0.15;
        const targetRumble = moving ? Math.min(1, (Math.abs(speed) + Math.abs(turnSpeed) * 1.45) / 4.2) : 0;
        susp.rumble += (targetRumble - susp.rumble) * (1 - Math.exp(-step * 9));
    } else if (!alive) {
        const settle = 1 - Math.exp(-step * 6);
        susp.pitch *= 1 - settle;
        susp.roll *= 1 - settle;
        susp.pitchVel *= 1 - settle;
        susp.rollVel *= 1 - settle;
        susp.rumble *= 1 - settle;
        susp.prevSpeed = 0;
    }

    const age = time - v.fired;
    const gunScale = Math.min(1.3, Math.sqrt((rig.spec?.caliber ?? 75) / 75));
    const recoilActive = alive && age >= 0 && age < 1.65;
    // Sharp cannon-blast kickback + heavy underdamped torsion-bar rock
    const recoilKick = recoilActive
        ? (1 - Math.exp(-age * 46)) * Math.exp(-age * 3.1) * (0.42 + 0.72 * Math.cos(age * 11.2 - 0.55))
        : 0;
    const rel = v.gun - v.angle;
    const cr = Math.cos(rel);
    const sr = Math.sin(rel);
    const recoilZ = 0.13 * gunScale * recoilKick * cr;
    const recoilX = -0.10 * gunScale * recoilKick * sr;
    const recoilSquat = recoilActive ? -0.075 * gunScale * Math.max(0, recoilKick) : 0;

    const rumblePitch = alive && susp.rumble > 0.005
        ? susp.rumble * (0.0038 * Math.sin(travel * 14.5 + time * 5.2) + 0.0022 * Math.cos(travel * 26.5))
        : 0;
    const rumbleRoll = alive && susp.rumble > 0.005
        ? susp.rumble * (0.0042 * Math.sin(travel * 11.4 + 1.2) + 0.0022 * Math.cos(time * 22.0))
        : 0;

    if (rig.body) {
        rig.body.rotation.z = susp.pitch + rumblePitch + recoilZ;
        rig.body.rotation.x = susp.roll + rumbleRoll + recoilX;
        const rumbleHeave = alive && susp.rumble > 0.005
            ? susp.rumble * 0.0075 * Math.sin(travel * 16.0)
            : 0;
        rig.body.position.y = rumbleHeave + recoilSquat;
    }

    // 3. Update belt shader uTrackTravel in exact sync with left/right belt travel
    const deltaAngle = v.angle - (rig.startAngle ?? v.angle);
    for (const belt of rig.belts || []) {
        if (belt.uTrackTravel) {
            belt.uTrackTravel.value = travel - belt.offset * deltaAngle;
        }
    }

    // 4. Individual road-wheel vertical suspension jounce & firing recoil compression
    const trackSpan = rig.dustTracks?.[0] ? Math.abs(rig.dustTracks[0].offset) : halfW;
    for (const wheel of rig.wheels || []) {
        if (wheel.userData.baseY === undefined) wheel.userData.baseY = wheel.position.y;
        if (!wheel.userData.isRoadWheel) continue;
        if (alive && (susp.rumble > 0.008 || Math.abs(susp.pitch) > 0.003 || recoilActive)) {
            const side = wheel.userData.wheelSide || 1;
            const wTravel = travel - side * trackSpan * deltaAngle;
            const wave = susp.rumble * (
                0.021 * Math.sin(wTravel * 6.4 - wheel.position.x * 2.8 + side * 1.1) +
                0.010 * Math.cos(wTravel * 13.8 + wheel.position.x * 5.1)
            );
            const loadShift = -susp.pitch * wheel.position.x * 0.24;
            // Compress road wheels on the rear/side opposite the gun blast into the hull
            const wDot = (wheel.position.x / Math.max(1.2, halfL)) * cr
                + (side * trackSpan / Math.max(0.8, halfW)) * sr;
            const recoilComp = recoilActive
                ? Math.max(0, recoilKick) * gunScale * (0.016 + Math.max(0, -wDot) * 0.044)
                : 0;
            wheel.position.y = wheel.userData.baseY + clamp(wave + loadShift + recoilComp, -0.036, 0.068);
        } else {
            wheel.position.y += (wheel.userData.baseY - wheel.position.y) * (1 - Math.exp(-step * 10));
        }
    }

    // 5. Radio whip antenna inertial sway (projected into turret local axes)
    if (rig.antenna) {
        if (running && alive) {
            let gunRate = 0;
            if (susp.prevGun !== null) {
                let dGun = v.gun - susp.prevGun;
                while (dGun > Math.PI) dGun -= TAU;
                while (dGun < -Math.PI) dGun += TAU;
                gunRate = clamp(dGun / step, -4, 4);
            }
            susp.prevGun = v.gun;

            // Project hull inertial forces (accel along hull +X, lateral centrifugal along hull +Z) into turret space
            const hullAx = accel;
            const hullAz = turnSpeed * (0.6 + Math.abs(speed) * 0.35);

            const turretAx = hullAx * cr + hullAz * sr;
            const turretAz = -hullAx * sr + hullAz * cr;

            // Strong cannon-firing whip-back shock impulse
            if (v.fired !== susp.lastFired && age >= 0 && age < 0.18) {
                susp.lastFired = v.fired;
                susp.antennaPitchVel += 4.6 * gunScale;
                susp.antennaRollVel += Math.sin(v.id * 7.1 + v.fired * 13.3) * 1.45 * gunScale;
            }

            const rumbleA = susp.rumble * 0.045 * Math.sin(travel * 15.0 + time * 9.0);
            const rumbleB = susp.rumble * 0.040 * Math.cos(travel * 12.0 + time * 7.5);
            const blastPush = recoilActive && age < 0.11 ? (1 - age / 0.11) * 0.28 * gunScale : 0;

            // +rotation.z tilts whip tip backward toward turret -X
            const targetAntPitch = clamp(turretAx * 0.022 + rumbleA + blastPush, -0.44, 0.48);
            const targetAntRoll = clamp(-turretAz * 0.042 - gunRate * 0.065 + rumbleB, -0.38, 0.38);

            [susp.antennaPitch, susp.antennaPitchVel] = stepSpring(
                susp.antennaPitch, susp.antennaPitchVel, targetAntPitch, 6.6, 0.18, step
            );
            [susp.antennaRoll, susp.antennaRollVel] = stepSpring(
                susp.antennaRoll, susp.antennaRollVel, targetAntRoll, 6.2, 0.19, step
            );
            susp.antennaPitch = clamp(susp.antennaPitch, -0.58, 0.58);
            susp.antennaRoll = clamp(susp.antennaRoll, -0.52, 0.52);
        } else if (!alive) {
            const settle = 1 - Math.exp(-step * 4);
            susp.antennaPitch *= 1 - settle;
            susp.antennaRoll *= 1 - settle;
            susp.antennaPitchVel *= 1 - settle;
            susp.antennaRollVel *= 1 - settle;
        }

        rig.antenna.rotation.z = susp.antennaPitch;
        rig.antenna.rotation.x = susp.antennaRoll;
        if (rig.antennaTip) {
            rig.antennaTip.rotation.z = susp.antennaPitch * 1.42;
            rig.antennaTip.rotation.x = susp.antennaRoll * 1.42;
        }
    }
}

function makeTreadStampTexture(T) {
    if (typeof document === 'undefined') return null;
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(size, size);
    const data = img.data;

    let seed = 4219;
    const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);

    for (let y = 0; y < size; y++) {
        const v = y / (size - 1); // across track width
        const edgeV = Math.min(v / 0.14, (1 - v) / 0.14, 1);
        const smoothEdgeV = edgeV * edgeV * (3 - 2 * edgeV);
        const centerSlot = 1 - Math.exp(-Math.pow((v - 0.5) / 0.085, 2)) * 0.58;

        for (let x = 0; x < size; x++) {
            const u = x / (size - 1); // along travel direction
            const edgeU = Math.min(u / 0.18, (1 - u) / 0.18, 1);
            const smoothEdgeU = edgeU * edgeU * (3 - 2 * edgeU);

            // 3 distinct pressed-earth tread bars per stamp quad
            const cleatWave = 0.5 + 0.5 * Math.cos((u * 3.0 - 0.5) * TAU);
            const cleatBar = Math.pow(cleatWave, 1.45);
            const grit = rand();

            // Pressed rut shadow base + deep cleat bars
            const alpha = smoothEdgeU * smoothEdgeV * centerSlot * (0.34 + 0.66 * cleatBar) * (0.86 + 0.14 * grit);
            const shade = Math.round((0.52 + 0.34 * (1 - cleatBar) + 0.14 * grit) * 255);

            const idx = (y * size + x) * 4;
            data[idx] = shade;
            data[idx + 1] = shade;
            data[idx + 2] = shade;
            data[idx + 3] = Math.round(clamp(alpha, 0, 1) * 255);
        }
    }

    ctx.putImageData(img, 0, 0);
    const tex = new T.CanvasTexture(canvas);
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
}

function makeClodGeometry(T) {
    const geo = new T.SphereGeometry(0.055, 5, 4);
    const pos = geo.attributes.position;
    let seed = 9187;
    const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < pos.count; i++) {
        const s = 0.68 + rand() * 0.64;
        pos.setXYZ(i, pos.getX(i) * s * 1.15, pos.getY(i) * s * 0.85, pos.getZ(i) * s);
    }
    geo.computeVertexNormals();
    return geo;
}

export function makeTrackEffects(scene, T, board = townBoard) {
    let activeBoard = board;
    const hidden = new T.Matrix4().makeScale(0, 0, 0);

    // 1. Pooled persistent ground tread-cleat imprints
    const treadGeo = new T.PlaneGeometry(1, 1);
    treadGeo.rotateX(-Math.PI / 2);

    const treadTex = makeTreadStampTexture(T);
    const treadMat = new T.MeshStandardMaterial({
        map: treadTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0.82,
        roughness: 0.96,
        metalness: 0.0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2
    });
    treadMat.customProgramCacheKey = () => 'orchard-tread-imprint-v1';
    treadMat.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <color_fragment>',
            `#include <color_fragment>
#if defined( USE_COLOR )
float rutLum = sqrt(max(0.0, dot(vColor.rgb, vec3(0.333))));
diffuseColor.a *= clamp(1.18 - rutLum * 1.55, 0.32, 1.0);
#endif`
        );
    };

    const treads = new T.InstancedMesh(treadGeo, treadMat, MAX_STAMPS);
    treads.frustumCulled = false;
    treads.receiveShadow = true;
    treads.castShadow = false;
    const initColor = new T.Color(0x3a2e20);
    for (let i = 0; i < MAX_STAMPS; i++) {
        treads.setMatrixAt(i, hidden);
        treads.setColorAt(i, initColor);
    }
    treads.instanceMatrix.needsUpdate = true;
    if (treads.instanceColor) treads.instanceColor.needsUpdate = true;
    scene.add(treads);

    // 2. Pooled flying 3D dirt / mud clods kicked up by tracks
    const clodGeo = makeClodGeometry(T);
    const clodMat = new T.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.94,
        metalness: 0.02
    });
    const clodsMesh = new T.InstancedMesh(clodGeo, clodMat, MAX_CLODS);
    clodsMesh.frustumCulled = false;
    clodsMesh.castShadow = false;
    clodsMesh.receiveShadow = true;

    const clods = Array.from({length: MAX_CLODS}, () => ({
        active: false,
        birth: -10,
        life: 0.5,
        x: 0, y: 0, z: 0,
        vx: 0, vy: 0, vz: 0,
        ground: 0,
        size: 1,
        rx: 0, ry: 0, rz: 0
    }));
    const initClodColor = new T.Color(0x4f3e2b);
    for (let i = 0; i < MAX_CLODS; i++) {
        clodsMesh.setMatrixAt(i, hidden);
        clodsMesh.setColorAt(i, initClodColor);
    }
    clodsMesh.instanceMatrix.needsUpdate = true;
    if (clodsMesh.instanceColor) clodsMesh.instanceColor.needsUpdate = true;
    scene.add(clodsMesh);

    const tracker = new Map();
    let stampCursor = 0;
    let clodCursor = 0;
    let clodsDirty = false;
    let activeClods = 0;

    // Scratch math objects (zero allocations per frame)
    const normal = new T.Vector3();
    const fwd = new T.Vector3();
    const right = new T.Vector3();
    const basis = new T.Matrix4();
    const scaleVec = new T.Vector3();
    const stampColor = new T.Color();
    const clodColor = new T.Color();
    const dummy = new T.Object3D();

    const roadRutColor = new T.Color(0x2b2016);
    const grassRutColor = new T.Color(0x5c5338);
    const plazaRutColor = new T.Color(0x8e877a);

    function spawnClod(x, y, z, vx, vy, vz, ground, time, road, rand) {
        const slot = clods[clodCursor];
        if (!slot.active) activeClods++;
        slot.active = true;
        slot.birth = time;
        slot.life = 0.36 + rand() * 0.34;
        slot.x = x;
        slot.y = y;
        slot.z = z;
        slot.vx = vx;
        slot.vy = vy;
        slot.vz = vz;
        slot.ground = ground;
        slot.size = 0.72 + rand() * 0.95;
        slot.rx = (rand() - 0.5) * 14;
        slot.ry = (rand() - 0.5) * 14;
        slot.rz = (rand() - 0.5) * 14;

        if (road > 0.45) {
            clodColor.setHex(rand() > 0.4 ? 0x4b3926 : 0x624d36);
        } else {
            clodColor.setHex(rand() > 0.45 ? 0x4c442b : 0x5c4b34);
        }
        clodsMesh.setColorAt(clodCursor, clodColor);
        if (clodsMesh.instanceColor) clodsMesh.instanceColor.needsUpdate = true;
        clodCursor = (clodCursor + 1) % MAX_CLODS;
        clodsDirty = true;
    }

    function stamp(v, rig, dt, time, terrainHeight, roadCover) {
        if (!v || v.hp <= 0 || !dt || dt <= 0) return;
        let state = tracker.get(v.id);
        if (!state) {
            state = {left: 0.25, right: 0.08, seq: v.id * 97 + 13};
            tracker.set(v.id, state);
        }

        const spec = rig?.spec;
        const halfLength = spec?.halfLength ?? 2.6;
        const halfWidth = spec?.halfWidth ?? 1.3;
        const trackSpan = rig?.dustTracks?.[0] ? Math.abs(rig.dustTracks[0].offset) : halfWidth * 0.82;
        const trackWidth = halfWidth > 1.5 ? 0.72 : halfWidth > 1.3 ? 0.56 : 0.48;
        const stampLen = 0.78;

        const c = Math.cos(v.angle);
        const s = Math.sin(v.angle);
        const speed = v.speed || 0;
        const turnSpeed = v.turnSpeed || 0;
        let stamped = false;

        for (const side of [-1, 1]) {
            const key = side < 0 ? 'left' : 'right';
            const offset = side * trackSpan;
            const beltSpeed = speed - turnSpeed * offset;
            const absBeltSpeed = Math.abs(beltSpeed);
            if (absBeltSpeed < 0.05) continue;

            state[key] += absBeltSpeed * dt;
            let count = 0;
            while (state[key] >= STAMP_STEP && count < 2) {
                state[key] -= STAMP_STEP;
                count++;
                state.seq = (Math.imul(state.seq, 1664525) + 1013904223) >>> 0;
                let bits = state.seq;
                const rand = () => ((bits = (Math.imul(bits, 1664525) + 1013904223) >>> 0) / 4294967296);

                const dir = Math.sign(beltSpeed) || 1;
                const along = -dir * (halfLength * 0.62);
                const sx = v.x + along * c - offset * s;
                const sz = v.z + along * s + offset * c;
                const ground = terrainHeight(sx, sz);

                // Compute ground slope normal via finite difference
                const hL = terrainHeight(sx - 0.45, sz);
                const hR = terrainHeight(sx + 0.45, sz);
                const hD = terrainHeight(sx, sz - 0.45);
                const hU = terrainHeight(sx, sz + 0.45);
                normal.set(hL - hR, 0.90, hD - hU).normalize();

                // Orthonormal basis aligned to heading & ground slope (X=fwd, Y=normal, Z=right)
                fwd.set(c, 0, s);
                right.crossVectors(fwd, normal).normalize();
                fwd.crossVectors(normal, right).normalize();

                basis.makeBasis(fwd, normal, right);
                basis.scale(scaleVec.set(stampLen, 1, trackWidth));
                basis.setPosition(sx, ground + 0.028, sz);

                const road = roadCover ? roadCover(sx, sz) : 0;
                const onPlaza = inPlaza(sx, sz, activeBoard.plaza);
                if (onPlaza) {
                    stampColor.copy(plazaRutColor);
                } else {
                    stampColor.copy(grassRutColor).lerp(roadRutColor, clamp(road * 1.15, 0, 1));
                }

                treads.setMatrixAt(stampCursor, basis);
                treads.setColorAt(stampCursor, stampColor);
                stampCursor = (stampCursor + 1) % MAX_STAMPS;
                stamped = true;

                // Emit 3D flying dirt/mud clods off trailing track end when moving fast or pivoting
                const pivoting = Math.abs(turnSpeed) > 0.42;
                if (!onPlaza && (absBeltSpeed > 1.7 || pivoting)) {
                    const clodCount = absBeltSpeed > 4.2 || pivoting ? 2 : 1;
                    const rearAlong = -dir * (halfLength * 0.86);
                    for (let k = 0; k < clodCount; k++) {
                        const jOff = offset + (rand() - 0.5) * trackWidth * 0.7;
                        const cx = v.x + rearAlong * c - jOff * s;
                        const cz = v.z + rearAlong * s + jOff * c;
                        const cg = terrainHeight(cx, cz);
                        const backV = -dir * (1.5 + rand() * 1.9 + absBeltSpeed * 0.42);
                        const sideV = side * (0.25 + rand() * 0.95) + (rand() - 0.5) * 0.5;
                        const vx = c * backV - s * sideV;
                        const vz = s * backV + c * sideV;
                        const vy = 1.65 + rand() * 1.85 + absBeltSpeed * 0.22;
                        spawnClod(cx, cg + 0.14 + rand() * 0.20, cz, vx, vy, vz, cg, time, road, rand);
                    }
                }
            }
        }

        if (stamped) {
            treads.instanceMatrix.needsUpdate = true;
            if (treads.instanceColor) treads.instanceColor.needsUpdate = true;
        }
    }

    function update(time) {
        if (!clodsDirty && activeClods === 0) return;
        let changed = clodsDirty;
        clodsDirty = false;
        let remaining = 0;

        for (let i = 0; i < MAX_CLODS; i++) {
            const clod = clods[i];
            if (!clod.active) continue;
            const age = time - clod.birth;
            if (age < 0 || age >= clod.life) {
                clod.active = false;
                clodsMesh.setMatrixAt(i, hidden);
                changed = true;
                continue;
            }
            const y = clod.y + clod.vy * age - 4.9 * age * age;
            if (y < clod.ground + 0.015) {
                clod.active = false;
                clodsMesh.setMatrixAt(i, hidden);
                changed = true;
                continue;
            }
            remaining++;
            const fade = Math.min(1, (1 - age / clod.life) * 3.5);
            dummy.position.set(clod.x + clod.vx * age, y, clod.z + clod.vz * age);
            dummy.rotation.set(age * clod.rx, age * clod.ry, age * clod.rz);
            dummy.scale.setScalar(clod.size * fade);
            dummy.updateMatrix();
            clodsMesh.setMatrixAt(i, dummy.matrix);
            changed = true;
        }

        activeClods = remaining;
        if (changed) clodsMesh.instanceMatrix.needsUpdate = true;
    }

    function clear() {
        tracker.clear();
        stampCursor = 0;
        clodCursor = 0;
        activeClods = 0;
        clodsDirty = false;
        for (let i = 0; i < MAX_STAMPS; i++) treads.setMatrixAt(i, hidden);
        treads.instanceMatrix.needsUpdate = true;
        for (let i = 0; i < MAX_CLODS; i++) {
            clods[i].active = false;
            clodsMesh.setMatrixAt(i, hidden);
        }
        clodsMesh.instanceMatrix.needsUpdate = true;
    }

    return {stamp, update, clear, setBoard(next) { activeBoard = next; }};
}
