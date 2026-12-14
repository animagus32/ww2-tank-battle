#!/usr/bin/env node
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {MeshoptDecoder} from '../../../runtime/vendor/meshopt-decoder.mjs';
import vehicles from '../../../lib/orchard-vehicles.json' with {type: 'json'};

import {parseGlb, buildGlb, convertGlbTexturesToWebp} from './glb-textures.mjs';
export {parseGlb, buildGlb, convertGlbTexturesToWebp};

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const COMP_SIZE = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4};
const TYPE_COUNT = {SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16};

function runGltfpack(args) {
    execFileSync('npx', ['-y', 'gltfpack@1.3.0', ...args], {stdio: 'pipe'});
}

function collectTexIndices(obj, out) {
    if (!obj || typeof obj !== 'object') return;
    if (Array.isArray(obj)) {
        for (const item of obj) collectTexIndices(item, out);
        return;
    }
    if ('index' in obj && typeof obj.index === 'number' && Object.keys(obj).length <= 3) {
        out.add(obj.index);
        return;
    }
    for (const val of Object.values(obj)) collectTexIndices(val, out);
}

export async function splitArcadeTanks(sourceGlb, outDir) {
    await MeshoptDecoder.ready;
    const rigToType = Object.fromEntries(Object.entries(vehicles).map(([type, spec]) => [spec.rig, type]));
    const {json, bin} = parseGlb(fs.readFileSync(sourceGlb));
    const bvs = json.bufferViews || [];
    const nodes = json.nodes || [];
    const meshes = json.meshes || [];
    const accessors = json.accessors || [];
    const materials = json.materials || [];
    const textures = json.textures || [];
    const samplers = json.samplers || [];
    const images = json.images || [];

    const decodedBvs = new Map();
    for (let i = 0; i < bvs.length; i++) {
        const bv = bvs[i];
        const mo = bv.extensions?.EXT_meshopt_compression;
        if (mo) {
            const target = new Uint8Array(mo.count * mo.byteStride);
            const src = bin.subarray(mo.byteOffset ?? 0, (mo.byteOffset ?? 0) + mo.byteLength);
            MeshoptDecoder.decodeGltfBuffer(target, mo.count, mo.byteStride, src, mo.mode, mo.filter || 'NONE');
            decodedBvs.set(i, target);
        } else if ((bv.buffer ?? 0) === 0) {
            const start = bv.byteOffset ?? 0;
            decodedBvs.set(i, bin.subarray(start, start + bv.byteLength));
        }
    }

    fs.mkdirSync(outDir, {recursive: true});
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bocage-split-'));
    const results = [];

    try {
        const sceneNodes = json.scenes?.[json.scene ?? 0]?.nodes || [];
        for (const rootIdx of sceneNodes) {
            const unitId = nodes[rootIdx]?.extras?.unitId;
            const type = rigToType[unitId];
            if (!type) throw new Error(`Unknown unitId "${unitId}" on root node ${rootIdx}`);

            const usedNodes = [];
            const seenNodes = new Set();
            const visitNode = idx => {
                if (seenNodes.has(idx)) return;
                seenNodes.add(idx);
                usedNodes.push(idx);
                for (const child of nodes[idx].children || []) visitNode(child);
            };
            visitNode(rootIdx);

            const usedMeshes = new Set();
            for (const ni of usedNodes) {
                if (nodes[ni].mesh !== undefined) usedMeshes.add(nodes[ni].mesh);
            }

            const usedAccessors = new Set();
            const usedMaterials = new Set();
            for (const mi of usedMeshes) {
                for (const prim of meshes[mi].primitives || []) {
                    for (const ai of Object.values(prim.attributes || {})) usedAccessors.add(ai);
                    if (prim.indices !== undefined) usedAccessors.add(prim.indices);
                    for (const tgt of prim.targets || []) {
                        for (const ai of Object.values(tgt)) usedAccessors.add(ai);
                    }
                    if (prim.material !== undefined) usedMaterials.add(prim.material);
                }
            }
            for (const ai of [...usedAccessors]) {
                const sp = accessors[ai].sparse;
                if (sp) throw new Error(`Unexpected sparse accessor ${ai} in ${type}`);
            }

            const usedTextures = new Set();
            for (const mati of usedMaterials) collectTexIndices(materials[mati], usedTextures);

            const usedSamplers = new Set();
            const usedImages = new Set();
            for (const ti of usedTextures) {
                const t = textures[ti];
                if (t.sampler !== undefined) usedSamplers.add(t.sampler);
                const src = t.extensions?.EXT_texture_webp?.source ?? t.source;
                if (src !== undefined) usedImages.add(src);
            }

            const nodeMap = new Map([...usedNodes].map((oldIdx, newIdx) => [oldIdx, newIdx]));
            const meshMap = new Map([...usedMeshes].sort((a, b) => a - b).map((oldIdx, newIdx) => [oldIdx, newIdx]));
            const accMap = new Map([...usedAccessors].sort((a, b) => a - b).map((oldIdx, newIdx) => [oldIdx, newIdx]));
            const matMap = new Map([...usedMaterials].sort((a, b) => a - b).map((oldIdx, newIdx) => [oldIdx, newIdx]));
            const texMap = new Map([...usedTextures].sort((a, b) => a - b).map((oldIdx, newIdx) => [oldIdx, newIdx]));
            const sampMap = new Map([...usedSamplers].sort((a, b) => a - b).map((oldIdx, newIdx) => [oldIdx, newIdx]));
            const imgMap = new Map([...usedImages].sort((a, b) => a - b).map((oldIdx, newIdx) => [oldIdx, newIdx]));

            const newBvs = [];
            const binChunks = [];
            let binOffset = 0;
            const appendBin = slice => {
                const pad = (4 - (binOffset % 4)) % 4;
                if (pad) {
                    binChunks.push(Buffer.alloc(pad));
                    binOffset += pad;
                }
                const start = binOffset;
                binChunks.push(Buffer.from(slice.buffer, slice.byteOffset, slice.byteLength));
                binOffset += slice.byteLength;
                return start;
            };

            const bvSpans = new Map();
            for (const ai of accMap.keys()) {
                const acc = accessors[ai];
                const bvIdx = acc.bufferView;
                const bv = bvs[bvIdx];
                const stride = bv.byteStride || (COMP_SIZE[acc.componentType] * TYPE_COUNT[acc.type]);
                const start = acc.byteOffset ?? 0;
                const end = start + stride * acc.count;
                if (!bvSpans.has(bvIdx)) bvSpans.set(bvIdx, []);
                bvSpans.get(bvIdx).push({ai, start, end, alignedStart: start & ~3});
            }

            const accBvRemap = new Map();
            for (const [bvIdx, spans] of bvSpans.entries()) {
                spans.sort((a, b) => a.alignedStart - b.alignedStart || a.end - b.end);
                const merged = [];
                for (const s of spans) {
                    const last = merged.at(-1);
                    if (last && s.alignedStart <= last.end) {
                        last.end = Math.max(last.end, s.end);
                        last.items.push(s);
                    } else {
                        merged.push({start: s.alignedStart, end: s.end, items: [s]});
                    }
                }
                const rawBv = decodedBvs.get(bvIdx);
                const oldBv = bvs[bvIdx];
                for (const iv of merged) {
                    const slice = rawBv.subarray(iv.start, iv.end);
                    const off = appendBin(slice);
                    const newBvIdx = newBvs.length;
                    const entry = {buffer: 0, byteOffset: off, byteLength: slice.length};
                    if (oldBv.byteStride !== undefined) entry.byteStride = oldBv.byteStride;
                    if (oldBv.target !== undefined) entry.target = oldBv.target;
                    newBvs.push(entry);
                    for (const item of iv.items) {
                        accBvRemap.set(item.ai, {bufferView: newBvIdx, byteOffset: item.start - iv.start});
                    }
                }
            }

            const imgBvMap = new Map();
            for (const oldImgIdx of imgMap.keys()) {
                const img = images[oldImgIdx];
                const rawImg = decodedBvs.get(img.bufferView);
                const off = appendBin(rawImg);
                const newBvIdx = newBvs.length;
                newBvs.push({buffer: 0, byteOffset: off, byteLength: rawImg.length});
                imgBvMap.set(oldImgIdx, newBvIdx);
            }

            const newNodes = [...nodeMap.keys()].map(oldIdx => {
                const n = structuredClone(nodes[oldIdx]);
                if (n.children) n.children = n.children.map(c => nodeMap.get(c));
                if (n.mesh !== undefined) n.mesh = meshMap.get(n.mesh);
                return n;
            });

            const newMeshes = [...meshMap.keys()].map(oldIdx => {
                const m = structuredClone(meshes[oldIdx]);
                for (const prim of m.primitives || []) {
                    const nextAttrs = {};
                    for (const [k, ai] of Object.entries(prim.attributes || {})) nextAttrs[k] = accMap.get(ai);
                    prim.attributes = nextAttrs;
                    if (prim.indices !== undefined) prim.indices = accMap.get(prim.indices);
                    if (prim.targets) {
                        prim.targets = prim.targets.map(t => Object.fromEntries(
                            Object.entries(t).map(([k, ai]) => [k, accMap.get(ai)])
                        ));
                    }
                    if (prim.material !== undefined) prim.material = matMap.get(prim.material);
                }
                return m;
            });

            const newAccessors = [...accMap.keys()].map(oldIdx => {
                const a = structuredClone(accessors[oldIdx]);
                const loc = accBvRemap.get(oldIdx);
                a.bufferView = loc.bufferView;
                if (loc.byteOffset > 0) a.byteOffset = loc.byteOffset;
                else delete a.byteOffset;
                return a;
            });

            const remapTexRefs = obj => {
                if (!obj || typeof obj !== 'object') return;
                if (Array.isArray(obj)) {
                    for (const item of obj) remapTexRefs(item);
                    return;
                }
                if ('index' in obj && typeof obj.index === 'number' && Object.keys(obj).length <= 3) {
                    obj.index = texMap.get(obj.index);
                    return;
                }
                for (const val of Object.values(obj)) remapTexRefs(val);
            };
            const newMaterials = [...matMap.keys()].map(oldIdx => {
                const mat = structuredClone(materials[oldIdx]);
                remapTexRefs(mat);
                return mat;
            });

            const newTextures = [...texMap.keys()].map(oldIdx => {
                const t = structuredClone(textures[oldIdx]);
                if (t.sampler !== undefined) t.sampler = sampMap.get(t.sampler);
                if (t.source !== undefined) t.source = imgMap.get(t.source);
                if (t.extensions?.EXT_texture_webp?.source !== undefined) {
                    t.extensions.EXT_texture_webp.source = imgMap.get(t.extensions.EXT_texture_webp.source);
                }
                return t;
            });

            const newSamplers = [...sampMap.keys()].map(oldIdx => structuredClone(samplers[oldIdx]));
            const newImages = [...imgMap.keys()].map(oldIdx => {
                const img = structuredClone(images[oldIdx]);
                img.bufferView = imgBvMap.get(oldIdx);
                return img;
            });

            const usesSpecular = newMaterials.some(m => m.extensions?.KHR_materials_specular);
            const extsUsed = (json.extensionsUsed || []).filter(e =>
                e !== 'EXT_meshopt_compression' && (e !== 'KHR_materials_specular' || usesSpecular)
            );
            const extsReq = (json.extensionsRequired || []).filter(e => e !== 'EXT_meshopt_compression');

            const newJson = {
                asset: {version: '2.0', generator: 'bocage-split'},
                scene: 0,
                scenes: [{name: 'Scene', nodes: [0]}],
                nodes: newNodes,
                meshes: newMeshes,
                accessors: newAccessors,
                bufferViews: newBvs,
                buffers: [{byteLength: binOffset}],
            };
            if (newMaterials.length) newJson.materials = newMaterials;
            if (newTextures.length) newJson.textures = newTextures;
            if (newSamplers.length) newJson.samplers = newSamplers;
            if (newImages.length) newJson.images = newImages;
            if (extsUsed.length) newJson.extensionsUsed = extsUsed;
            if (extsReq.length) newJson.extensionsRequired = extsReq;

            const rawGlb = path.join(tempDir, `${type}.raw.glb`);
            const packedGlb = path.join(tempDir, `${type}.packed.glb`);
            const finalGlb = path.join(outDir, `${type}.glb`);
            fs.writeFileSync(rawGlb, buildGlb(newJson, Buffer.concat(binChunks, binOffset)));
            const packArgs = ['-i', rawGlb, '-o', packedGlb, '-c', '-ce', 'ext', '-kn', '-ke', '-vtf', '-vp', '16'];
            if (type === 'sherman') {
                // The full artist mesh has 279k triangles; several M4s can share a battlefield.
                const triangles = newMeshes.flatMap(mesh => mesh.primitives)
                    .reduce((sum, prim) => sum + newAccessors[prim.indices].count / 3, 0);
                if (triangles > 48000) packArgs.push('-si', String(48000 / triangles), '-sp', '-se', '0.006');
            }
            runGltfpack(packArgs);
            convertGlbTexturesToWebp(packedGlb, finalGlb);
            results.push({type, unitId, bytes: fs.statSync(finalGlb).size});
        }
    } finally {
        fs.rmSync(tempDir, {recursive: true, force: true});
    }
    return results;
}

export function optimizeLandscape(glbPath) {
    const before = fs.statSync(glbPath).size;
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bocage-land-'));
    try {
        const packed = path.join(tempDir, 'packed.glb');
        // The distant banks span 880 m. A shared 14-bit grid collapses the spacing
        // between shop trim, masonry and paving onto the same depth plane.
        const precision = ['drive-quayside.glb', 'drive-airfield.glb'].includes(path.basename(glbPath)) ? ['-vpf', '-vp', '16'] : [];
        runGltfpack(['-i', glbPath, '-o', packed, '-c', '-ce', 'ext', '-kn', '-ke', '-mi', '-km', ...precision]);
        if (path.basename(glbPath) === 'drive-quayside.glb') {
            // This channel indexes plaster, brick, stone, leaves and timber.
            // Keep the exported building opaque in ordinary glTF viewers too.
            const {json, bin} = parseGlb(fs.readFileSync(packed));
            const paint = json.materials.find(m => m.name === 'Quayside painted stone');
            if (paint) delete paint.alphaMode;
            fs.writeFileSync(packed, buildGlb(json, bin));
        }
        convertGlbTexturesToWebp(packed, glbPath);
    } finally {
        fs.rmSync(tempDir, {recursive: true, force: true});
    }
    return {file: path.basename(glbPath), before, after: fs.statSync(glbPath).size};
}

async function main() {
    const args = process.argv.slice(2);
    let source = null;
    const srcIdx = args.indexOf('--source');
    if (srcIdx !== -1 && args[srcIdx + 1]) source = path.resolve(args[srcIdx + 1]);
    else {
        const legacy = path.join(ROOT, 'runtime', 'bocage', 'arcade-tanks.glb');
        if (fs.existsSync(legacy)) source = legacy;
    }

    if (source) {
        const tanksDir = path.join(ROOT, 'runtime', 'bocage', 'tanks');
        const beforeTanks = fs.statSync(source).size;
        const splitResults = await splitArcadeTanks(source, tanksDir);
        const totalTanks = splitResults.reduce((s, r) => s + r.bytes, 0);
        console.log(`Split ${path.basename(source)} (${(beforeTanks / 1e6).toFixed(2)} MB) -> ${splitResults.length} files (${(totalTanks / 1e6).toFixed(2)} MB total):`);
        for (const r of splitResults.sort((a, b) => b.bytes - a.bytes)) {
            console.log(`  tanks/${r.type}.glb (${r.unitId}): ${(r.bytes / 1e6).toFixed(2)} MB`);
        }
    }

    for (const land of ['drive-orchard.glb', 'drive-station.glb', 'drive-quayside.glb']) {
        const res = optimizeLandscape(path.join(ROOT, 'runtime', 'bocage', land));
        console.log(`Landscape ${res.file}: ${(res.before / 1e6).toFixed(2)} MB -> ${(res.after / 1e6).toFixed(2)} MB`);
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main().catch(err => {
        console.error(err);
        process.exitCode = 1;
    });
}
