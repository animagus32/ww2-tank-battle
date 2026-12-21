"""Adapt Sketchfab scout cars to the orchard rig and render their portraits."""
from collections import defaultdict
from pathlib import Path
import re
import runpy
import sys
import tempfile

import bpy
import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
SOURCES = ROOT / '参考模型/Sketchfab-坦克'
sys.path.insert(0, str(HERE))
from sketchfab_mesh import compact_source, connected_parts, read_part, rebuild


def empty(name, parent=None, **tags):
    obj = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = parent
    for key, value in tags.items():
        obj[key] = value
    return obj


def greyhound_parts(obj, data):
    # The artist's named joints enclose many small Minecraft cuboids.
    ancestor = obj
    while ancestor:
        name = ancestor.name
        if re.fullmatch(r'wheel\d*_\d+', name):
            group = name
            break
        if name.startswith(('gun_', 'turret_')):
            group = 'gun' if name.startswith('gun_') else 'turret'
            break
        ancestor = ancestor.parent
    else:
        group = 'hull'
    yield group, np.arange(len(data[1]))


def scout_222_parts(obj, data):
    points, faces = data[:2]
    material = obj.data.materials[0].name
    for part, indices in enumerate(connected_parts(points, faces)):
        group = 'hull'
        if material == 'turret-222':
            # Connected components of Ravrt's separate gun fittings and barrels.
            group = 'gun' if part in {14, 27, 39, 40, 41, 44, 45, 46, 47,
                                      48, 49, 50, 51, 52, 54, 55, 56} else 'turret'
        elif material == 'Material.002':
            vertices = points[faces[indices]].reshape(-1, 3)
            x, y, _ = (vertices.min(0) + vertices.max(0)) / 2
            # The tire and hub lie outboard of the suspension and axle links.
            if abs(y + 119.3075) > 1.51:
                group = f'wheel-{int(x > -58.3)}-{int(y > -119.3075)}'
        yield group, indices


def humber_parts(obj, data):
    points, faces = data[:2]
    parent = obj.parent.name
    if parent.startswith('Wheel'):
        yield 'wheel-' + parent, np.arange(len(faces))
    elif obj.name.startswith('Tower_Assets'):
        for indices in connected_parts(points, faces):
            vertices = points[faces[indices]].reshape(-1, 3)
            lo, hi = vertices.min(0), vertices.max(0)
            # Projecting barrels, and the shared mantlet on the turret front.
            mantlet = lo[0] > .29 and lo[1] < -.13 and hi[1] > .26
            yield ('gun' if lo[0] > .395 or mantlet else 'turret'), indices
    else:
        assert parent in ('Tower', 'Hull'), parent
        yield ('turret' if parent == 'Tower' else 'hull'), np.arange(len(faces))


def panhard_parts(obj, data):
    points, faces = data[:2]
    parent = obj.parent.name
    if parent == 'polySurface115':
        # Measure the entire original body (including the rear bundle) before replacing fittings.
        yield 'hull', np.arange(len(faces))
        return
    for indices in connected_parts(points, faces):
        vertices = points[faces[indices]].reshape(-1, 3)
        if parent in ('polySurface32', 'polySurface62'):
            side = 'left' if vertices[:, 1].mean() > 0 else 'right'
            group = f'wheel-{parent}-{side}'
        else:
            assert parent == 'polySurface45', parent
            forward = vertices[:, 0].min()
            gun = forward > 8.6 or (forward > 7 and obj.name.startswith('polySurface45_main'))
            group = 'gun' if gun else 'turret'
        yield group, indices


def build(key, source, rig, length, classify, forward_axis, centerline, mount_src, pivot_src, wheel_count):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    with tempfile.TemporaryDirectory() as temp:
        compact = Path(temp) / 'source.glb'
        credit = compact_source(SOURCES / source, compact, static=True)
        bpy.ops.import_scene.gltf(filepath=str(compact))
    bpy.context.view_layer.update()
    imported = list(bpy.context.scene.objects)
    # Align the source nose with game +X while preserving handedness.
    forward = np.array(forward_axis)
    up = np.array([0, 0, 1])
    rotation = np.array([forward, np.cross(up, forward), up])
    groups = defaultdict(lambda: defaultdict(list))
    bounds = {}
    for obj in imported:
        if obj.type != 'MESH':
            continue
        points, faces, normals, uv = read_part(obj)
        transformed = points @ rotation.T
        data = (transformed, faces, normals @ rotation.T, uv)
        for group, indices in classify(obj, data):
            groups[group][obj.data.materials[0]].append((*data, indices))
            vertices = transformed[faces[indices]].reshape(-1, 3)
            lo, hi = vertices.min(0), vertices.max(0)
            if group in bounds:
                lo, hi = np.minimum(lo, bounds[group][0]), np.maximum(hi, bounds[group][1])
            bounds[group] = lo, hi

    hull_lo, hull_hi = bounds['hull']
    center = (hull_lo + hull_hi) / 2
    center[1] = centerline
    center[2] = min(lo[2] for lo, _ in bounds.values())
    scale = length / (hull_hi[0] - hull_lo[0])
    mount = np.array([(mount_src - center[0]) * scale, 0, 0])
    # Keep the source author and licence on the redistributable GLB itself.
    root = empty(rig, unitId=rig, **credit,
                 changes='WW2 Fleet: aligned and scaled, batched meshes, adapted textures and articulated joints.')
    body = empty('Sprung hull', root, suspensionId=rig)
    turret = empty('Turret traverse', body, turretId=rig)
    turret.location = mount
    slide = empty('Recoil', turret, slide=True)
    wheels = [g for g in groups if g.startswith('wheel')]
    assert len(wheels) == wheel_count, wheels
    axles = []
    for group, materials in groups.items():
        lo, hi = bounds[group]
        parent, origin = body, np.zeros(3)
        if group in ('turret', 'gun'):
            parent, origin = (slide if group == 'gun' else turret), mount
        elif group in wheels:
            origin = ((lo + hi) / 2 - center) * scale
            parent = empty(group, body, rollingRadius=(hi[2] - lo[2]) * scale / 2,
                           wheelSide=-1 if origin[1] > 0 else 1)
            parent.location = origin
            axles.append(parent)
            if key == 'panhard178':
                continue  # Preserve the measured centres and replace the wheel meshes below.
        for material, pieces in materials.items():
            # Transform the shared vertex arrays once for each source mesh.
            normalized = [((p - center) * scale, f, n, uv, ids) for p, f, n, uv, ids in pieces]
            if key == 'panhard178' and group == 'hull':
                from panhard_detail import keep_hull
                normalized = list(keep_hull(material.name, normalized))
                if not normalized:
                    continue
            rebuild(group + ' ' + material.name, normalized, parent, origin, material)

    gun_points = np.concatenate([p[f[ids]].reshape(-1, 3) for pieces in groups['gun'].values()
                                 for p, f, _, _, ids in pieces])
    tip = gun_points[gun_points[:, 0] >= gun_points[:, 0].max() - .002]
    muzzle = ((tip.min(0) + tip.max(0)) / 2 - center) * scale - mount
    print('RIG', key, 'mount', mount.round(3), 'tip', muzzle.round(3),
          'pivotX', round((pivot_src - mount_src) * scale, 3),
          'hull', ((hull_hi - center) * scale).round(3),
          'turret', ((bounds['turret'][1] - center) * scale).round(3), flush=True)
    bpy.data.batch_remove(imported)
    if key == 'panhard178':
        from panhard_detail import finish_panhard
        finish_panhard(root, body, turret, slide, axles)
        bpy.ops.wm.save_as_mainfile(filepath=str(HERE / 'Panhard-178.blend'), compress=True)
    bpy.ops.export_scene.gltf(filepath=str(ROOT / 'runtime/bocage/tanks' / (key + '.glb')),
                              export_format='GLB', export_extras=True, export_animations=False)
    runpy.run_path(str(HERE / 'garage_portraits.py'), run_name='__main__')


# Dimensions and pivots are measured in the source scene after aligning its nose.
CARS = {
    'greyhound': ('m8-greyhound.glb', 'M8', 5.0, greyhound_parts, (0, 1, 0), -.032575, -.0045125, .386, 6),
    'sdkfz222': ('sdkfz-222.glb', 'Sd222', 4.44, scout_222_parts, (1, 0, 0), -119.306, -59.067, -58.22, 4),
    'humber4': ('humber-iv.glb', 'HumberIV', 4.57, humber_parts, (0, -1, 0), .001, .028, .405, 4),
    'panhard178': ('panhard-178.glb', 'AMD178', 4.79, panhard_parts, (0, -1, 0), -.3885, 1.05, 8.626, 4),
}
selected = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else CARS
for key in selected:
    build(key, *CARS[key])
