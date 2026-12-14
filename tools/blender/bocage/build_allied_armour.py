"""Build the Shermans, M26 Pershing, Churchill VII and Staghound Mk I for the orchard garage."""
from collections import defaultdict
import json
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile

import bpy
import numpy as np
from mathutils import Vector
from mathutils.geometry import convex_hull_2d
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
sys.path.insert(0, str(HERE))
from geometry import Part, collection, mat, MATERIALS, palette, root
from pershing import track_shoes
from pershing_eagle import build_pershing_tracks, fit_pershing_width, pershing_parts
from sherman_tracks import build_sherman_tracks
from sketchfab_mesh import compact_source, connected_parts, read_part, rebuild
from staghound import build_staghound

# Original Blender coordinates, before registering the exterior with the game's +X bow.
# The ring, gun hinge and roof heights are measured on the imported mesh.
TRACKED = {
    'sherman': ('m4-sherman-us', -1, .181, -.239, .442, .32, .67),
    'pershing': ('m26-pershing', -1, -76.6, -130.55, 116.03, 91.7, 143.3),
    'churchill7': ('churchill-vii', 1, 0, 35.1, 75.72, 64.0, 98),
    'm4a2': ('m4a2', -1, .181, -.239, .442, .32, .67),
}
TRACK_BUILDERS = {'sherman': build_sherman_tracks, 'pershing': build_pershing_tracks}


def churchill_parts(obj, data):
    p, faces = data[:2]
    label = obj.parent.name
    if label != 'Churchill VII':
        group = {'Churchill VII_Cannon': 'turret', 'Churchill VII_Gun': 'gun',
                 'Churchill VII_MachineGun': 'hull'}[label]
        yield group, np.arange(len(faces))
        return
    # The two continuous track bands and road wheels are separate islands in the hull mesh.
    islands = connected_parts(p, faces)
    wheel_centres = []
    for idx in islands:
        vs = p[faces[idx]].reshape(-1, 3)
        span = np.ptp(vs, axis=0)
        if 20 < span[0] < 24 and abs(span[0]-span[2]) < .15:
            wheel_centres.append((vs.max(0)+vs.min(0))/2)
    for idx in islands:
        vs = p[faces[idx]].reshape(-1, 3)
        c = (vs.max(0)+vs.min(0))/2
        span = np.ptp(vs, axis=0)
        if span[0] > 270 and vs[:, 2].min() < .1:
            yield 'belt', idx
            continue
        for i, axle in enumerate(wheel_centres):
            if abs(c[1]-axle[1]) < 8 and np.linalg.norm((vs-axle)[:, [0, 2]], axis=1).max() < 11.6:
                yield ('wheel', i), idx
                break
        else:
            yield 'hull', idx


def sherman_parts(obj, data):
    p, faces = data[:2]
    label = obj.data.materials[0].name
    if label.startswith(('M4_Base_Tracks', 'M4A2_Base_Tracks')):
        yield 'belt', np.arange(len(faces))
        return
    # Each original puts its idlers and sprockets in the body material.
    wheel_objects = ('Cylinder.148_174', 'Cylinder.093_127', 'Cylinder.898_86', 'Cylinder.736_183')
    if label in ('M4_Base_Suspension', 'M4A2_Base_Suspension') or obj.parent.name in wheel_objects:
        for idx in connected_parts(p, faces):
            vs = p[faces[idx]].reshape(-1, 3)
            center = (vs.max(0)+vs.min(0))/2
            sx, sy, sz = np.ptp(vs, axis=0)
            radius = np.linalg.norm((vs-center)[:, [0, 2]], axis=1).max()
            if sz > .09 and abs(sx-sz) < .018 and sy < sz and radius <= sz*.53:
                yield ('wheel', *(round(v, 2) for v in center[[0, 2]]), int(center[1] > 0)), idx
            else:
                yield 'hull', idx
        return
    group = 'hull'
    if label in ('M4_Base_Tower', 'M4A2_Base_Tower', 'MG_M4A2', 'MG_M4A2.001', 'Bullet', 'Bullet_Firefly'):
        group = 'turret'
        # Forward of the turret's fixed casting sit the shield, barrel and its fittings.
        if label in ('M4_Base_Tower', 'M4A2_Base_Tower') and p[:, 0].min() > .18 and p[:, 2].mean() < .59:
            group = 'gun'
    yield group, np.arange(len(faces))


def moving_tracks(coll, body, name, vertices):
    # Fit the new shoes to the silhouette of the artist's original belt on each side.
    lateral = np.abs(vertices[:, 1])
    offset = (lateral.min() + lateral.max()) / 2
    for side in (-1, 1):
        vs = vertices[vertices[:, 1] * side > 0]
        outline = [Vector(pair) for pair in np.unique(vs[:, [0, 2]].round(3), axis=0)]
        path = np.array([outline[i][:] for i in convex_hull_2d(outline)])
        if np.sum(path[:, 0] * np.roll(path[:, 1], -1) - path[:, 1] * np.roll(path[:, 0], -1)) < 0:
            path = path[::-1]
        midpoint = (path.max(0) + path.min(0)) / 2
        path = midpoint + (path-midpoint) * (1 - .10 / np.ptp(path, axis=0))
        track_shoes(coll, body, side, offset, [*path, path[0]], np.ptp(vs[:, 1]), .14, name)


def french_markings(shell, coll, turret, height):
    # Project a small national tricolour beside the artist's Allied recognition star.
    mesh = shell.data
    tree = BVHTree.FromPolygons([v.co for v in mesh.vertices], [p.vertices[:] for p in mesh.polygons])
    colours = [mat('French blue', '314f81'), 'Ivory marking', mat('French red', '99443b')]
    paint = Part()
    for side in (-1, 1):
        for index, colour in enumerate(colours):
            x = -.46 + index*.102
            corners = []
            for dx, dz in ((0, 0), (.102, 0), (.102, .17), (0, .17)):
                hit, _, _, _ = tree.ray_cast((x+dx, side*2, height+dz), (0, -side, 0))
                if hit is None:
                    raise ValueError('French turret marking is outside the cast shell')
                corners.append((hit.x, hit.y+side*.008, hit.z))
            paint.shape(corners, [(0, 1, 2, 3) if side < 0 else (3, 2, 1, 0)], colour)
    paint.finish('M4A2 French tricolours', coll, turret)


def build_tracked(key, spec, temp):
    stem, sign, ring, hinge, pivot_z, roof, top = TRACKED[key]
    path = temp / (stem+'.glb')
    credit = compact_source(ROOT/'参考模型/Sketchfab-坦克'/path.name, path, static=True)
    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    bpy.context.view_layer.update()
    originals = [obj for obj in bpy.context.scene.objects if obj not in before]
    classify = {'churchill7': churchill_parts, 'pershing': pershing_parts}.get(key, sherman_parts)
    groups = defaultdict(lambda: defaultdict(list))
    bounds = defaultdict(list)
    if key not in TRACK_BUILDERS:
        palette()
    for obj in originals:
        if obj.type != 'MESH':
            continue
        points, faces, normals, uv = read_part(obj)
        if key == 'pershing':
            # Eagle 7 faces Blender -X. Rotate the mesh and its corner normals together.
            p = points * [-1, -1, 1]
            normals = normals * [-1, -1, 1]
        else:
            p = np.column_stack((sign*points[:, 1], -sign*points[:, 0], points[:, 2]))
            normals = np.stack((sign*normals[:,:,1], -sign*normals[:,:,0], normals[:,:,2]), axis=-1)
        data = (p, faces, normals, uv)
        by_group = defaultdict(list)
        for group, indices in classify(obj, data):
            by_group[group].append(indices)
        for group, slices in by_group.items():
            indices = np.concatenate(slices)
            vs = p[faces[indices]].reshape(-1, 3)
            bounds[group].extend((vs.min(0), vs.max(0)))
            material = obj.data.materials[0]
            if key == 'churchill7':
                material = MATERIALS['Olive enamel' if group != 'belt' else 'Track shoe']
            groups[group][material].append((*data, indices))

    coll = collection(spec['name'])
    unit = root(spec['rig'], coll)
    unit['unitId'] = spec['rig']
    for field in ('author', 'source', 'license', 'title'):
        unit[field] = credit[field]
    unit['changes'] = ('WW2 Fleet: scaled, rigged and optimized for the game.'
                       if key in TRACK_BUILDERS else 'WW2 Fleet: scale, articulated running gear and turret, paint and game registration.')
    body = root('Sprung hull', coll, parent=unit)
    body['suspensionId'] = spec['rig']
    hull = np.array(bounds['hull'] + bounds['belt'])
    scale = spec['halfLength'] * 2 / float(np.ptp(hull[:, 0]))
    if key == 'pershing':
        fit_pershing_width(groups, bounds, spec['halfWidth'] / (np.abs(hull[:, 1]).max() * scale))
        hull = np.array(bounds['hull'] + bounds['belt'])
        unit['changes'] = 'WW2 Fleet: fitted chassis, restored a missing track pad pair, rigged and optimized.'
    center = np.array([(hull[:,0].min()+hull[:,0].max())/2, 0, hull[:,2].min()])
    mount = (sign*ring-center[0])*scale
    turret = root('Turret traverse', coll, (mount, 0, 0), parent=body)
    turret['turretId'] = spec['rig']
    slide = root('Recoil', coll, parent=turret)
    slide['slide'] = True
    for group, materials in groups.items():
        if group == 'belt' and key in TRACK_BUILDERS:
            normalized = {material: [((p-center)*scale, f, n, uv, ids) for p,f,n,uv,ids in pieces]
                          for material, pieces in materials.items()}
            TRACK_BUILDERS[key](body, spec['rig'], normalized)
            continue
        if group == 'belt':
            vs = np.concatenate([p[f[idx]].reshape(-1,3) for pieces in materials.values()
                                 for p,f,_,_,idx in pieces])
            moving_tracks(coll, body, spec['rig'], (vs-center)*scale)
            continue
        parent, origin = body, np.zeros(3)
        if group in ('turret', 'gun'):
            parent = slide if group == 'gun' else turret
            origin = np.array([mount, 0, 0])
        elif group == 'shield':
            origin = np.array([mount, 0, 0])
            parent = root('Elevating shield', coll, parent=turret)
            parent['elevates'] = True
        elif group == 'antenna':
            lo, hi = np.min(bounds[group], axis=0), np.max(bounds[group], axis=0)
            base = np.array([(lo[0]+hi[0])/2, (lo[1]+hi[1])/2, lo[2]])
            origin = (base-center)*scale
            parent = root('Radio whip', coll, origin - [mount, 0, 0], parent=turret)
            parent['radioWhip'] = True
        elif isinstance(group, tuple):
            lo, hi = np.min(bounds[group], axis=0), np.max(bounds[group], axis=0)
            origin = ((lo+hi)/2-center)*scale
            parent = root('Road wheel', coll, origin, parent=body)
            parent['wheelSide'] = -1 if origin[1] > 0 else 1
            parent['rollingRadius'] = float((hi[2]-lo[2])*scale/2)
        for material, pieces in materials.items():
            normalized = [((p-center)*scale, f, n, uv, ids) for p,f,n,uv,ids in pieces]
            mesh, _ = rebuild(f'GEO-{parent.name} {material.name}', normalized, parent, origin, material)
            if key == 'm4a2' and group == 'turret' and material.name == 'M4A2_Base_Tower':
                french_markings(mesh, coll, turret, (pivot_z-center[2])*scale)
    gun = np.concatenate([p[f[idx]].reshape(-1,3) for pieces in groups['gun'].values()
                          for p,f,_,_,idx in pieces])
    lip = gun[gun[:,0] >= gun[:,0].max()-.001/scale]
    tip = ((lip.min(0)+lip.max(0))/2-center)*scale
    spec.update(mount=round(mount,4), pivotX=round(sign*(hinge-ring)*scale,4),
                pivotZ=round((pivot_z-center[2])*scale,4), tipX=round(tip[0]-mount,4),
                tipZ=round(tip[2],4), tipSide=round(-tip[1],4),
                upperHull=round((roof-center[2])*scale,4), top=round((top-center[2])*scale,4),
                halfWidth=round(float(np.max(np.abs(hull[:,1])))*scale,4))
    bpy.data.batch_remove(originals)
    print('Registered', key, spec, flush=True)
    return unit


def main():
    catalog_path = ROOT/'lib/orchard-vehicles.json'
    catalog = json.loads(catalog_path.read_text())
    keys = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [*TRACKED, 'staghound']
    for key in keys:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        MATERIALS.clear()
        with tempfile.TemporaryDirectory() as name:
            temp = Path(name)
            if key == 'staghound':
                build_staghound(catalog[key])
            else:
                build_tracked(key, catalog[key], temp)
            raw = temp/(key+'.glb')
            bpy.ops.export_scene.gltf(filepath=str(raw), export_format='GLB', export_extras=True,
                                      export_animations=False, export_morph_normal=False, export_apply=True)
            subprocess.run(['node', '--input-type=module', '-e',
                            "import {splitArcadeTanks} from './tools/blender/bocage/optimize_assets.mjs';"
                            "await splitArcadeTanks(process.argv[1],process.argv[2]);",
                            str(raw), str(ROOT/'runtime/bocage/tanks')], cwd=ROOT, check=True)
            runpy.run_path(str(HERE/'garage_portraits.py'), run_name='__main__')
        catalog_path.write_text(json.dumps(catalog, ensure_ascii=False, indent=2)+'\n')


if __name__ == '__main__':
    main()
