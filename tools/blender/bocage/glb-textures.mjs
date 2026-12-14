import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CWEBP = fs.existsSync('/opt/homebrew/bin/cwebp') ? '/opt/homebrew/bin/cwebp' : 'cwebp';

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

export function convertGlbTexturesToWebp(inPath, outPath, colorLimit = Infinity) {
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
            }
            const limit = isColor ? colorLimit : 512;
            const maxDim = Math.max(w, h);
            if (maxDim > limit && w > 0 && h > 0) {
                const scale = limit / maxDim;
                args.push('-resize', String(Math.max(1, Math.round(w * scale))), String(Math.max(1, Math.round(h * scale))));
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
