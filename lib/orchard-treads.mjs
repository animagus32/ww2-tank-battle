import {treadWidth} from './orchard-hulls.mjs';
import {boardOf} from './orchard-maps.mjs';
export {enhanceTankRig,updateTankMotion} from './orchard-rig.mjs';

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

// Keep vegetation contact and the printed marks aligned across vehicle types.
export function trackFootprint(rig) {
    const halfWidth = rig?.spec?.halfWidth ?? 1.3;
    const span = Math.abs(rig?.dustTracks?.[0]?.offset ?? halfWidth * 0.82);
    const width = treadWidth(rig?.spec??{halfWidth});
    return {span, width};
}

export function makeTrackEffects(scene, T, board = boardOf()) {
    let activeBoard = board;

    function prepare(mesh) {
        // Allocate the colour attribute before shader warm-up. A zero count
        // lets the renderer prepare the material without drawing empty slots.
        mesh.setColorAt(0, new T.Color());
        mesh.count = 0;
        mesh.instanceMatrix.setUsage(0x88e8); // DYNAMIC_DRAW
        mesh.instanceColor.setUsage(0x88e8);
        scene.add(mesh);
    }

    function upload(attr, count, end = count) {
        const size = attr.itemSize;
        attr.clearUpdateRanges();
        // A burst of stamps may straddle the end of the circular buffer.
        if (count > end) attr.addUpdateRange((attr.count + end - count) * size, (count - end) * size);
        if (end) attr.addUpdateRange(Math.max(0, end - count) * size, Math.min(count, end) * size);
        attr.needsUpdate = true;
    }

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
    prepare(treads);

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
    prepare(clodsMesh);

    const clods = Array.from({length: MAX_CLODS}, () => ({
        active: false,
        color: new T.Color(),
        birth: -10,
        life: 0.5,
        x: 0, y: 0, z: 0,
        vx: 0, vy: 0, vz: 0,
        ground: 0,
        size: 1,
        rx: 0, ry: 0, rz: 0
    }));
    const tracker = new Map();
    let stampCursor = 0;
    let newStamps = 0;
    let clodCursor = 0;
    let clodsDirty = false;

    // Scratch math objects (zero allocations per frame)
    const normal = new T.Vector3();
    const fwd = new T.Vector3();
    const right = new T.Vector3();
    const basis = new T.Matrix4();
    const scaleVec = new T.Vector3();
    const stampColor = new T.Color();
    const dummy = new T.Object3D();

    const roadRutColor = new T.Color(0x2b2016);
    const grassRutColor = new T.Color(0x5c5338);
    const plazaRutColor = new T.Color(0x8e877a);

    function spawnClod(x, y, z, vx, vy, vz, ground, time, road, rand) {
        const slot = clods[clodCursor];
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
            slot.color.setHex(rand() > 0.4 ? 0x4b3926 : 0x624d36);
        } else {
            slot.color.setHex(rand() > 0.45 ? 0x4c442b : 0x5c4b34);
        }
        clodCursor = (clodCursor + 1) % MAX_CLODS;
        clodsDirty = true;
    }

    function stamp(v, rig, dt, time, terrainHeight, roadCover, surface='soil') {
        if (!v || v.hp <= 0 || v.lift > 0 || !dt || dt <= 0) return;
        let state = tracker.get(v.id);
        if (!state) {
            state = {left: 0.25, right: 0.08, seq: v.id * 97 + 13};
            tracker.set(v.id, state);
        }

        const spec = rig?.spec;
        const halfLength = spec?.halfLength ?? 2.6;
        const {span: trackSpan, width: trackWidth} = rig?.footprint ?? trackFootprint(rig);
        const stampLen = 0.78;

        const c = Math.cos(v.angle);
        const s = Math.sin(v.angle);
        const speed = v.speed || 0;
        const turnSpeed = v.turnSpeed || 0;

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
                if (surface === 'deck') {
                    stampColor.setHex(0x354557);
                } else if (surface === 'rain') {
                    stampColor.setHex(0x333441);
                } else if (onPlaza || surface === 'stone') {
                    stampColor.copy(plazaRutColor);
                } else {
                    stampColor.copy(grassRutColor).lerp(roadRutColor, clamp(road * 1.15, 0, 1));
                }

                treads.setMatrixAt(stampCursor, basis);
                treads.setColorAt(stampCursor, stampColor);
                stampCursor = (stampCursor + 1) % MAX_STAMPS;
                newStamps++;

                // Emit 3D flying dirt/mud clods off trailing track end when moving fast or pivoting
                const pivoting = Math.abs(turnSpeed) > 0.42;
                if (surface === 'soil' && !onPlaza && (absBeltSpeed > 1.7 || pivoting)) {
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
    }

    function update(time) {
        // Several tanks and fixed simulation steps may precede a single draw.
        if (newStamps) {
            treads.count = Math.min(MAX_STAMPS, treads.count + newStamps);
            const count = Math.min(MAX_STAMPS, newStamps);
            upload(treads.instanceMatrix, count, stampCursor);
            upload(treads.instanceColor, count, stampCursor);
            newStamps = 0;
        }
        if (!clodsDirty && !clodsMesh.count) return;
        let colorsChanged = clodsDirty;
        clodsDirty = false;
        let remaining = 0;

        for (let i = 0; i < MAX_CLODS; i++) {
            const clod = clods[i];
            if (!clod.active) continue;
            const age = time - clod.birth;
            const y = clod.y + clod.vy * age - 4.9 * age * age;
            if (age < 0 || age >= clod.life || y < clod.ground + 0.015) {
                clod.active = false;
                colorsChanged = true;
                continue;
            }
            const fade = Math.min(1, (1 - age / clod.life) * 3.5);
            dummy.position.set(clod.x + clod.vx * age, y, clod.z + clod.vz * age);
            dummy.rotation.set(age * clod.rx, age * clod.ry, age * clod.rz);
            dummy.scale.setScalar(clod.size * fade);
            dummy.updateMatrix();
            // Keep the circular pool intact but draw a dense prefix.
            clodsMesh.setMatrixAt(remaining, dummy.matrix);
            if (colorsChanged) clodsMesh.setColorAt(remaining, clod.color);
            remaining++;
        }

        clodsMesh.count = remaining;
        if (!remaining) return;
        upload(clodsMesh.instanceMatrix, remaining);
        if (colorsChanged) upload(clodsMesh.instanceColor, remaining);
    }

    function clear() {
        tracker.clear();
        stampCursor = newStamps = 0;
        clodCursor = 0;
        clodsDirty = false;
        treads.count = clodsMesh.count = 0;
        for (const clod of clods) clod.active = false;
    }

    return {stamp, update, clear, setBoard(next) { activeBoard = next; }};
}
