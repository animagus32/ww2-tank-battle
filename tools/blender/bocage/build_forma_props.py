#!/usr/bin/env python3
"""Evaluate Forma-Pipe .forma assets into GLBs, optional studio previews, and baked JS horizon trees."""
import argparse
import json
import math
import os
import struct
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
FORMA_DIR = HERE / 'forma'
BUILD_DIR = FORMA_DIR / 'build'
ROOT = HERE.parents[2]
HORIZON_MODULE = ROOT / 'lib/orchard-forma-trees.mjs'

HORIZON_ROLES = {
    'Trunk': 'trunk',
    'Canopy shadow': 'shadow',
    'Canopy mid': 'mid',
    'Canopy light': 'light',
}

COMPONENT_FMT = {
    5120: ('b', 1),
    5121: ('B', 1),
    5122: ('h', 2),
    5123: ('H', 2),
    5125: ('I', 4),
    5126: ('f', 4),
}
TYPE_SIZE = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def _mat_mul(a, b):
    out = [0.0] * 16
    for col in range(4):
        for row in range(4):
            out[col * 4 + row] = sum(a[k * 4 + row] * b[col * 4 + k] for k in range(4))
    return out


def _mat_trs(t=(0.0, 0.0, 0.0), r=(0.0, 0.0, 0.0, 1.0), s=(1.0, 1.0, 1.0)):
    qx, qy, qz, qw = r
    x2, y2, z2 = qx + qx, qy + qy, qz + qz
    xx, xy, xz = qx * x2, qx * y2, qx * z2
    yy, yz, zz = qy * y2, qy * z2, qz * z2
    wx, wy, wz = qw * x2, qw * y2, qw * z2
    sx, sy, sz = s
    return [
        (1.0 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0.0,
        (xy - wz) * sy, (1.0 - (xx + zz)) * sy, (yz + wx) * sy, 0.0,
        (xz + wy) * sz, (yz - wx) * sz, (1.0 - (xx + yy)) * sz, 0.0,
        t[0], t[1], t[2], 1.0,
    ]


def _transform_point(m, p):
    x, y, z = p
    return (
        m[0] * x + m[4] * y + m[8] * z + m[12],
        m[1] * x + m[5] * y + m[9] * z + m[13],
        m[2] * x + m[6] * y + m[10] * z + m[14],
    )


def _transform_dir(m, d):
    x, y, z = d
    nx = m[0] * x + m[4] * y + m[8] * z
    ny = m[1] * x + m[5] * y + m[9] * z
    nz = m[2] * x + m[6] * y + m[10] * z
    ln = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
    return (nx / ln, ny / ln, nz / ln)


def _read_accessor(glb_json, bin_data, idx):
    acc = glb_json['accessors'][idx]
    bv = glb_json['bufferViews'][acc['bufferView']]
    fmt_char, comp_bytes = COMPONENT_FMT[acc['componentType']]
    n_comp = TYPE_SIZE[acc['type']]
    stride = bv.get('byteStride', comp_bytes * n_comp)
    base_off = bv.get('byteOffset', 0) + acc.get('byteOffset', 0)
    out = []
    for i in range(acc['count']):
        off = base_off + i * stride
        vals = struct.unpack_from(f'<{n_comp}{fmt_char}', bin_data, off)
        out.append(vals[0] if n_comp == 1 else vals)
    return out


def _extract_glb_parts(glb_path):
    raw = glb_path.read_bytes()
    magic, version, _ = struct.unpack_from('<3I', raw, 0)
    if magic != 0x46546C67 or version != 2:
        raise ValueError(f'Not a valid GLB 2.0 file: {glb_path}')
    json_len, json_type = struct.unpack_from('<2I', raw, 12)
    assert json_type == 0x4E4F534A
    glb_json = json.loads(raw[20:20 + json_len].decode('utf-8'))
    bin_off = 20 + json_len
    bin_len, bin_type = struct.unpack_from('<2I', raw, bin_off)
    assert bin_type == 0x004E4942
    bin_data = raw[bin_off + 8:bin_off + 8 + bin_len]

    materials = glb_json.get('materials', [])
    nodes = glb_json.get('nodes', [])
    meshes = glb_json.get('meshes', [])
    scenes = glb_json.get('scenes', [])
    root_nodes = scenes[glb_json.get('scene', 0)]['nodes'] if scenes else []

    buckets = {role: {'positions': [], 'normals': [], 'indices': []} for role in HORIZON_ROLES.values()}
    ident = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]

    def walk(node_idx, parent_m):
        node = nodes[node_idx]
        if 'matrix' in node:
            local = node['matrix']
        else:
            local = _mat_trs(
                node.get('translation', (0.0, 0.0, 0.0)),
                node.get('rotation', (0.0, 0.0, 0.0, 1.0)),
                node.get('scale', (1.0, 1.0, 1.0)),
            )
        world = _mat_mul(parent_m, local)
        if 'mesh' in node:
            for prim in meshes[node['mesh']]['primitives']:
                mat_idx = prim.get('material', 0)
                mat_name = materials[mat_idx].get('name', 'Canopy mid') if mat_idx < len(materials) else 'Canopy mid'
                role = HORIZON_ROLES.get(mat_name, 'mid')
                bucket = buckets[role]
                pos = [_transform_point(world, p) for p in _read_accessor(glb_json, bin_data, prim['attributes']['POSITION'])]
                nrm = [_transform_dir(world, n) for n in _read_accessor(glb_json, bin_data, prim['attributes']['NORMAL'])]
                idx = _read_accessor(glb_json, bin_data, prim['indices']) if 'indices' in prim else list(range(len(pos)))

                # Rebuild filtered non-degenerate indexed triangles, keeping Y >= 0 for ground anchoring.
                rounded_pos = [(round(px, 4), round(max(0.0, py), 4), round(pz, 4)) for px, py, pz in pos]
                vert_map = {}
                for k in range(0, len(idx), 3):
                    a, b, c = idx[k], idx[k + 1], idx[k + 2]
                    pa, pb, pc = rounded_pos[a], rounded_pos[b], rounded_pos[c]
                    ux, uy, uz = pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]
                    vx, vy, vz = pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]
                    nx = uy * vz - uz * vy
                    ny = uz * vx - ux * vz
                    nz = ux * vy - uy * vx
                    area = 0.5 * math.sqrt(nx * nx + ny * ny + nz * nz)
                    if area <= 2.5e-4:
                        continue
                    for orig in (a, b, c):
                        mapped = vert_map.get(orig)
                        if mapped is None:
                            mapped = len(bucket['positions']) // 3
                            vert_map[orig] = mapped
                            qx, qy, qz = nrm[orig]
                            bucket['positions'].extend(rounded_pos[orig])
                            bucket['normals'].extend((round(qx, 4), round(qy, 4), round(qz, 4)))
                        bucket['indices'].append(mapped)
        for child in node.get('children', []):
            walk(child, world)

    for rn in root_nodes:
        walk(rn, ident)

    return {role: data for role, data in buckets.items() if data['indices']}


def emit_horizon_module():
    proto_specs = [
        ('broadleaf', BUILD_DIR / 'treeline_broadleaf.glb'),
        ('conifer', BUILD_DIR / 'treeline_conifer.glb'),
    ]
    prototypes = {}
    for name, path in proto_specs:
        prototypes[name] = _extract_glb_parts(path)

    payload = json.dumps(prototypes, separators=(',', ':'))
    HORIZON_MODULE.write_text(
        '// Auto-generated from tools/blender/bocage/forma/treeline_*.forma via build_forma_props.py.\n'
        f'export const formaTreelinePrototypes={payload};\n',
        encoding='utf-8',
    )
    counts = {
        name: sum(len(part['indices']) // 3 for part in proto.values())
        for name, proto in prototypes.items()
    }
    print(f'Wrote {HORIZON_MODULE.relative_to(ROOT)} ({counts} tris)')


def build_all(only=None, preview_dir=None, view='quad'):
    BUILD_DIR.mkdir(parents=True, exist_ok=True)
    if preview_dir:
        preview_dir.mkdir(parents=True, exist_ok=True)

    scripts = sorted(FORMA_DIR.glob('*.forma'))
    if only:
        wanted = set(only)
        scripts = [s for s in scripts if s.stem in wanted]
    if not scripts:
        raise SystemExit('No matching .forma scripts found')

    env = dict(os.environ, npm_config_prefer_offline='true')
    for script in scripts:
        out_glb = BUILD_DIR / f'{script.stem}.glb'
        cmd = ['npx', '-y', 'forma-3d', 'eval', '--strict', '--scene', '--out', str(out_glb)]
        if preview_dir:
            cmd.extend(['--render', str(preview_dir / f'{script.stem}.png'), '--view', view])
        cmd.append(str(script))
        res = subprocess.run(cmd, env=env, text=True, capture_output=True)
        if res.returncode != 0:
            raise RuntimeError(f'Forma build failed for {script.name}:\n{res.stdout}\n{res.stderr}')
        summary = [ln for ln in res.stdout.splitlines() if ln.startswith('OK') or ln.startswith('- ')]
        print(f'[{script.stem}] ' + (' | '.join(summary[:2]) if summary else 'OK'))

    if (BUILD_DIR / 'treeline_broadleaf.glb').exists() and (BUILD_DIR / 'treeline_conifer.glb').exists():
        emit_horizon_module()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--only', nargs='*', help='optional asset stems to rebuild')
    parser.add_argument('--preview', action='store_true', help='render studio PNG previews')
    parser.add_argument('--preview-dir', type=Path, default=BUILD_DIR / 'previews')
    parser.add_argument('--view', default='quad', choices=('quad', 'iso', 'front', 'back', 'left', 'right', 'top'))
    args = parser.parse_args()
    build_all(args.only, args.preview_dir if args.preview else None, args.view)


if __name__ == '__main__':
    main()
