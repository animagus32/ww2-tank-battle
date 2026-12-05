#!/usr/bin/env node
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {MeshoptDecoder} from '../../../runtime/vendor/meshopt-decoder.mjs';
import vehicles from '../../../lib/orchard-vehicles.json' with {type: 'json'};

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const CWEBP = fs.existsSync('/opt/homebrew/bin/cwebp') ? '/opt/homebrew/bin/cwebp' : 'cwebp';
const COMP_SIZE = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4};
const TYPE_COUNT = {SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16};

export function parseGlb(buf) {
    if (buf.readUInt32LE(0) !== 0x46546c67 || buf.readUInt32LE(4) !== 2) {
        throw new Error('Invalid GLB header');
    }
    const jsonLen = buf.readUInt32LE(12);
    if (buf.readUInt32LE(16) !== 0x4e4f534a) throw new Error('Missing JSON chunk');
    const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
    const binOff = 20 + jsonLen;
    let bin = Buffer.alloc(0);
    if (binOff + 8 <= buf.length && buf.readUInt32LE(binOff + 4) === 0x004e4942) {
        const binLen = buf.readUInt32LE(binOff);
        bin = buf.subarray(binOff + 8, binOff + 8 + binLen);
    }
    return {json, bin};
}

export function buildGlb(json, bin) {
    const jsonRaw = Buffer.from(JSON.stringify(json), 'utf8');
    const jsonPad = (4 - (jsonRaw.length % 4)) % 4;
    const jsonLen = jsonRaw.length + jsonPad;
    const binPad = (4 - (bin.length % 4)) % 4;
    const binLen = bin.length + binPad;
    const hasBin = binLen > 0;
    const total = 12 + 8 + jsonLen + (hasBin ? 8 + binLen : 0);
    const out = Buffer.alloc(total);
    out.writeUInt32LE(0x46546c67, 0);
    out.writeUInt32LE(2, 4);
    out.writeUInt32LE(total, 8);
    out.writeUInt32LE(jsonLen, 12);
    out.writeUInt32LE(0x4e4f534a, 16);
    jsonRaw.copy(out, 20);
    if (jsonPad) out.fill(0x20, 20 + jsonRaw.length, 20 + jsonLen);
    if (hasBin) {
        const off = 20 + jsonLen;
        out.writeUInt32LE(binLen, off);
        out.writeUInt32LE(0x004e4942, off + 4);
        bin.copy(out, off + 8);
    }
    return out;
}

function readImageDimensions(raw, mime) {
    if (mime === 'image/png' && raw.length >= 24) {
        return [raw.readUInt32BE(16), raw.readUInt32BE(20)];
    }
    if (mime === 'image/jpeg') {
        let i = 2;
        while (i + 9 < raw.length) {
            if (raw[i] !== 0xff) break;
            const marker = raw[i + 1];
            if ((marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7)
                || (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf)) {
                return [raw.readUInt16BE(i + 7), raw.readUInt16BE(i + 5)];
            }
            if (marker === 0xd9 || marker === 0xda) break;
            i += 2 + raw.readUInt16BE(i + 2);
        }
    }
    return [0, 0];
}

function classifyImageRoles(json) {
    const roles = new Map();
    const texs = json.textures || [];
    const addRole = (texInfo, role) => {
        if (!texInfo || texInfo.index === undefined) return;
        const tex = texs[texInfo.index];
        if (!tex) return;
        const src = tex.extensions?.EXT_texture_webp?.source ?? tex.source;
        if (src === undefined) return;
        if (!roles.has(src)) roles.set(src, new Set());
        roles.get(src).add(role);
    };
    for (const mat of json.materials || []) {
        const pbr = mat.pbrMetallicRoughness || {};
        addRole(pbr.baseColorTexture, 'color');
        addRole(mat.emissiveTexture, 'color');
        addRole(pbr.metallicRoughnessTexture, 'data');
        addRole(mat.normalTexture, 'data');
        addRole(mat.occlusionTexture, 'data');
        const spec = mat.extensions?.KHR_materials_specular;
        if (spec) {
            addRole(spec.specularColorTexture, 'color');
            addRole(spec.specularTexture, 'data');
        }
    }
    return roles;
}

export function convertGlbTexturesToWebp(inPath, outPath) {
    const {json, bin} = parseGlb(fs.readFileSync(inPath));
    const imgs = json.images || [];
    const bvs = json.bufferViews || [];
    const texs = json.textures || [];
    const roles = classifyImageRoles(json);
    const convertedImgSet = new Set();
    const imgReplacements = new Map();

    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bocage-webp-'));
    try {
        for (let i = 0; i < imgs.length; i++) {
            const img = imgs[i];
            const mime = img.mimeType || '';
            if (img.bufferView === undefined || (mime !== 'image/png' && mime !== 'image/jpeg')) continue;
            const bv = bvs[img.bufferView];
            if ((bv.buffer ?? 0) !== 0) continue;
            const start = bv.byteOffset ?? 0;
            const orig = bin.subarray(start, start + bv.byteLength);
            const [w, h] = readImageDimensions(orig, mime);
            const isColor = roles.get(i)?.has('color') ?? true;
            const ext = mime === 'image/png' ? '.png' : '.jpg';
            const inFile = path.join(tempDir, `${i}${ext}`);
            const outFile = path.join(tempDir, `${i}.webp`);
            fs.writeFileSync(inFile, orig);

            const args = ['-quiet'];
            if (isColor) {
                args.push('-q', '78', '-alpha_q', '95');
            } else {
                args.push('-q', '74');
                const maxDim = Math.max(w, h);
                if (maxDim > 512 && w > 0 && h > 0) {
                    const scale = 512 / maxDim;
                    args.push('-resize', String(Math.max(1, Math.round(w * scale))), String(Math.max(1, Math.round(h * scale))));
                }
            }
            args.push(inFile, '-o', outFile);
            execFileSync(CWEBP, args);
            const webpBuf = fs.readFileSync(outFile);
            if (webpBuf.length < orig.length) {
                convertedImgSet.add(i);
                imgReplacements.set(i, webpBuf);
                img.mimeType = 'image/webp';
            }
        }
    } finally {
        fs.rmSync(tempDir, {recursive: true, force: true});
    }

    const bvToImgs = new Map();
    for (let i = 0; i < imgs.length; i++) {
        if (imgs[i].bufferView === undefined) continue;
        if (!bvToImgs.has(imgs[i].bufferView)) bvToImgs.set(imgs[i].bufferView, []);
        bvToImgs.get(imgs[i].bufferView).push(i);
    }

    const chunks = [];
    let offset = 0;
    const appendSlice = slice => {
        const pad = (4 - (offset % 4)) % 4;
        if (pad) {
            chunks.push(Buffer.alloc(pad));
            offset += pad;
        }
        const start = offset;
        chunks.push(slice);
        offset += slice.length;
        return start;
    };

    for (let bvIdx = 0; bvIdx < bvs.length; bvIdx++) {
        const bv = bvs[bvIdx];
        const mo = bv.extensions?.EXT_meshopt_compression;
        if (mo && (mo.buffer ?? 0) === 0) {
            const start = mo.byteOffset ?? 0;
            mo.byteOffset = appendSlice(bin.subarray(start, start + mo.byteLength));
        } else if ((bv.buffer ?? 0) === 0) {
            const imgList = bvToImgs.get(bvIdx);
            if (imgList && imgList.length === 1 && imgReplacements.has(imgList[0])) {
                const webpBuf = imgReplacements.get(imgList[0]);
                bv.byteOffset = appendSlice(webpBuf);
                bv.byteLength = webpBuf.length;
            } else {
                const start = bv.byteOffset ?? 0;
                bv.byteOffset = appendSlice(bin.subarray(start, start + bv.byteLength));
            }
        }
    }

    const newBin = Buffer.concat(chunks, offset);
    if (json.buffers?.[0]) json.buffers[0].byteLength = newBin.length;

    if (convertedImgSet.size > 0) {
        for (const tex of texs) {
            const src = tex.extensions?.EXT_texture_webp?.source ?? tex.source;
            if (src !== undefined && convertedImgSet.has(src)) {
                delete tex.source;
                tex.extensions = {...(tex.extensions || {}), EXT_texture_webp: {source: src}};
            }
        }
        json.extensionsUsed = [...new Set([...(json.extensionsUsed || []), 'EXT_texture_webp'])];
        json.extensionsRequired = [...new Set([...(json.extensionsRequired || []), 'EXT_texture_webp'])];
    }

    fs.mkdirSync(path.dirname(outPath), {recursive: true});
    fs.writeFileSync(outPath, buildGlb(json, newBin));
}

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
            runGltfpack(['-i', rawGlb, '-o', packedGlb, '-c', '-ce', 'ext', '-kn', '-ke', '-vtf', '-vp', '16']);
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
        runGltfpack(['-i', glbPath, '-o', packed, '-c', '-ce', 'ext', '-kn', '-ke', '-mi', '-km']);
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

    for (const land of ['drive-orchard.glb', 'drive-station.glb']) {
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
