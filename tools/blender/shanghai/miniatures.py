"""Adapt the two Sketchfab vehicles to the existing Shanghai Crown animation."""
from collections import defaultdict
import json
from pathlib import Path
import struct
import subprocess
import sys
import tempfile

import bpy
import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent / 'bocage'))
from sketchfab_mesh import connected_parts, read_part, rebuild
from vehicle_atlas import atlas_uv, scout_material

# Source Blender coordinates. Both vehicles face -Y, the game's +Z.
# Scale the body length to the existing miniatures and turn around the artist's turret ring.
ASSETS = {
    'light': ('type-95-ha-go', 4.478, (.212, -.012, 1.32), .115),
    'scout': ('type-92-chiyoda', 4.567, (0, .499, .51), .035),
}


def ha_go_faces(meshes):
    # The OBJ conversion split one textured exterior over 13 arbitrary primitives.
    points, faces, normals, uv = [list(items) for items in zip(*meshes)]
    starts = np.cumsum([0] + [len(p) for p in points[:-1]])
    points = np.concatenate(points)
    faces = np.concatenate([f + offset for f, offset in zip(faces, starts)])
    pieces = (points, faces, np.concatenate(normals), np.concatenate(uv))
    masks = defaultdict(list)
    for island in connected_parts(points, faces):
        coords = points[faces[island]].reshape(-1, 3)
        lo = coords.min(0)
        # The casting, hatches and barrel sit above the hull. The ring extends slightly below.
        ring = 1.26 < lo[2] < 1.27 and np.ptp(coords[:, 0]) > 1.4
        masks['Crown' if lo[2] > 1.33 or ring else 'Hull'].append(island)
    return {part: [(*pieces, np.concatenate(indices))] for part, indices in masks.items()}


def build(key, temp):
    stem, length, ring, ratio = ASSETS[key]
    original = ROOT / '参考模型/Sketchfab-上海' / (stem + '.glb')
    with original.open('rb') as stream:
        _, _, _, size, _ = struct.unpack('<4sIII4s', stream.read(20))
        doc = json.loads(stream.read(size))
        stream.read(8)
        binary = stream.read()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(original))
    bpy.context.view_layer.update()
    originals = list(bpy.context.scene.objects)
    meshes = [obj for obj in originals if obj.type == 'MESH']
    if key == 'light':
        parts = ha_go_faces([read_part(o) for o in meshes])
        paint = meshes[0].data.materials[0]
        # The atlas contains holes in the sheet metal. A cutoff gives opaque panels correct depth.
        tree = paint.node_tree
        alpha = next(node for node in tree.nodes if node.type == 'BSDF_PRINCIPLED').inputs['Alpha']
        cutoff = tree.nodes.new('ShaderNodeMath')
        cutoff.operation = 'GREATER_THAN'
        cutoff.inputs[1].default_value = .5
        tree.links.new(alpha.links[0].from_socket, cutoff.inputs[0])
        tree.links.new(cutoff.outputs[0], alpha)
    else:
        paint = scout_material(doc, binary, temp)
        slots = {m['name']: i for i, m in enumerate(doc['materials'])}
        parts = defaultdict(list)
        for obj in meshes:
            p, f, n, uv = read_part(obj)
            parent = obj.parent.name
            turret = parent in ('type 92 turret', 'type 92 mg2') or parent.endswith('type 11.002')
            slot = slots[obj.data.materials[0].name]
            parts['Crown' if turret else 'Hull'].append((p, f, n, atlas_uv(uv, slot), np.arange(len(f))))
    coords = np.concatenate([p[f[idx]].reshape(-1, 3) for p, f, _, _, idx in parts['Hull']])
    low, high = coords.min(0), coords.max(0)
    center = np.array([(low[0]+high[0])/2, (low[1]+high[1])/2, low[2]])
    scale = length / (high[1] - low[1])
    root = bpy.data.objects.new(stem, None)
    bpy.context.collection.objects.link(root)
    for field, value in doc['asset']['extras'].items():
        root[field] = value
    root['changes'] = 'WW2 Fleet: miniature scale, articulated turret, texture and mesh optimization.'
    crown = bpy.data.objects.new('Crown', None)
    bpy.context.collection.objects.link(crown)
    crown.parent = root
    pivot = (ring - center) * scale
    crown.location = pivot
    for part, group in parts.items():
        pieces = [((p-center)*scale, f, n, uv, ids) for p, f, n, uv, ids in group]
        moving = part == 'Crown'
        rebuild(part + ' exterior', pieces, crown if moving else root, pivot if moving else np.zeros(3), paint)

    bpy.data.batch_remove(originals)
    bpy.data.orphans_purge(do_recursive=True)
    raw, packed = Path(temp)/(key+'.raw.glb'), Path(temp)/(key+'.packed.glb')
    bpy.ops.wm.save_as_mainfile(filepath=str(HERE / (key+'.blend')), compress=True)
    bpy.ops.export_scene.gltf(filepath=str(raw), export_extras=True, export_animations=False)
    subprocess.run(['npx', '-y', 'gltfpack@1.3.0', '-i', str(raw), '-o', str(packed),
                    '-cc', '-ce', 'ext', '-kn', '-ke', '-sp', '-si', str(ratio),
                    '-se', '0.004', '-vp', '16', '-vtf'], check=True)
    # Keep the alpha cutouts in the light tank's paint and package all maps for offline use.
    target = ROOT / 'runtime/shanghai' / (key+'.glb')
    subprocess.run(['node', '--input-type=module', '-e',
                    "import {convertGlbTexturesToWebp} from './tools/blender/bocage/optimize_assets.mjs';"
                    "convertGlbTexturesToWebp(process.argv[1],process.argv[2]);", str(packed), str(target)],
                   cwd=ROOT, check=True)


if __name__ == '__main__':
    if not bpy.app.background:
        raise RuntimeError('Run miniatures.py in a separate Blender --background process.')
    keys = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else ASSETS
    for key in keys:
        with tempfile.TemporaryDirectory() as temp:
            build(key, temp)
