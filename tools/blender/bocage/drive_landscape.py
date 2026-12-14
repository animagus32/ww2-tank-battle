"""Extend the film set into a 200x140 m Normandy small town and bake its ground and cover."""
import base64
import json
import math
import random

import bpy
import numpy as np
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree
from forma_assets import load_forma_mesh
from geometry import Part, collection, MATERIALS, linear
from landscape import FARM_POLES, TREE_SITES, pole_timber
from drive_props import low_field_ridge, wooden_prop
from mapspec import MapSpec
from town import (
    FIELD_X, FIELD_Y, PLAZA_BOUNDS, TOWN_BRICKS, TOWN_LANDMARKS, TOWN_PATROL,
    build_town, is_plaza, plaza_distance, town_elevation, town_road_distance,
)

COLLECTIONS = ('Cutaway landscape', 'Cider farm and lane furniture', 'Orchard and hedgerow')
PRUNE_FILM_MESHES = (
    'Lane crown',
    'Impressed track rows',
    'Lane gravel',
    'Grasses, dry seed heads',
    'Corn poppies',
    'Individual folded orchard',
)
PENETRABLE_PROPS = ('insulator', 'stencil', 'fence', 'road sign', 'hay stook', 'cart shed')


def _prune_film_details():
    for cname in COLLECTIONS:
        for obj in list(bpy.data.collections[cname].objects):
            if any(prefix in obj.name for prefix in PRUNE_FILM_MESHES):
                bpy.data.objects.remove(obj, do_unlink=True)
                continue
            if obj.type == 'MESH' and any(
                tag in obj.name for tag in ('Orchard trunks', 'Hawthorn hedges', 'Hay stooks', 'Limestone walls', 'Broken slate', 'Roof battens')
            ):
                for mod in list(obj.modifiers):
                    if mod.type in ('BEVEL', 'WEIGHTED_NORMAL'):
                        obj.modifiers.remove(mod)
                dec = obj.modifiers.new('GameLOD', 'DECIMATE')
                dec.ratio = 0.42 if 'Limestone walls' in obj.name else 0.35


def _town_soil(coll, width, depth, spec):
    """Build the playable ground mesh with cobblestone square, lanes, and meadow vertex colors."""
    p = Part()
    nx, ny = 140, 98
    points = []
    for j in range(ny + 1):
        y = depth * (2 * j / ny - 1)
        for i in range(nx + 1):
            x = width * (2 * i / nx - 1)
            points.append((x, y, spec.elevation(x, y)))
    p.vertices = points
    p.slots = ['Meadow']
    for j in range(ny):
        for i in range(nx):
            a = j * (nx + 1) + i
            b, c, e = a + 1, a + nx + 2, a + nx + 1
            p.faces.extend([(a, b, c), (a, c, e)])
            p.indices.extend([0, 0])
            p.smooth.extend([True, True])
    top = p.finish(spec.ground_match + ', lanes and square', coll)
    color = top.data.color_attributes.new(name='Earth pigments', type='BYTE_COLOR', domain='POINT')
    values = []
    for x, y, _ in points:
        d = spec.road_distance(x, y)
        n = noise.noise_vector(Vector((x * 0.45, y * 0.45, 17.0))).x
        fine = noise.noise_vector(Vector((x * 2.1, y * 2.1, 6.0))).y
        blend = max(0.0, min(1.0, (d - 2.25 + n * 0.55) * 1.35))
        rut = math.exp(-((d - 1.25) / 0.28) ** 2)
        in_sq = max(0.0, 1.0 - spec.plaza_distance(x, y) / 3.5)
        cobble = np.array((148.0, 142.0, 128.0)) * (1.0 + 0.08 * fine)
        dirt = np.array((156.0, 136.0, 102.0)) * (1.0 - 0.14 * rut)
        road = dirt * (1.0 - in_sq) + cobble * in_sq
        field = np.array((109.0, 119.0, 75.0)) if n < 0.21 else np.array((128.0, 129.0, 80.0))
        rgb = (road * (1.0 - blend) + field * blend) * (1.0 + 0.13 * n + 0.08 * fine)
        values.extend((*linear(rgb), 1.0))
    color.data.foreach_set('color', values)
    m = MATERIALS['Meadow']
    vc = next((n for n in m.node_tree.nodes if n.type == 'VERTEX_COLOR'), None) or m.node_tree.nodes.new('ShaderNodeVertexColor')
    vc.layer_name = color.name
    m.node_tree.links.new(vc.outputs['Color'], next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Base Color'])
    return top


def _build_foliage_crown(part, rng, leaf_mats, branches, crown_scale=1.0, z_shift=0.0):
    """Populate 14-18 varied faceted foliage clusters organically around forked boughs."""
    # Lower shaded skirt clusters nestled beneath main boughs
    n_skirt = 5
    for i in range(n_skirt):
        ang = math.tau * (i + rng.uniform(-0.18, 0.18)) / n_skirt
        dist = rng.uniform(0.92, 1.38) * crown_scale
        cz = (rng.uniform(2.05, 2.38) + z_shift)
        rx = rng.uniform(0.68, 0.96) * crown_scale
        ry = rng.uniform(0.64, 0.92) * crown_scale
        rz = rng.uniform(0.46, 0.66) * crown_scale
        mat_name = leaf_mats[0] if i % 2 == 0 else leaf_mats[1]
        part.oval(
            (math.cos(ang) * dist, math.sin(ang) * dist, cz),
            (rx, ry, rz), mat_name, 6, 2, rng.uniform(0.24, 0.32), False,
        )

    # Mid canopy clusters anchored near forked branch tips
    for idx, tip in enumerate(branches):
        tx, ty, tz = tip
        rx = rng.uniform(0.62, 0.94) * crown_scale
        ry = rng.uniform(0.58, 0.88) * crown_scale
        rz = rng.uniform(0.50, 0.76) * crown_scale
        mat_name = leaf_mats[1 + (idx % 2)]
        part.oval(
            (tx + rng.uniform(-0.16, 0.16), ty + rng.uniform(-0.16, 0.16), tz + rng.uniform(0.08, 0.30)),
            (rx, ry, rz), mat_name, 6, 2, rng.uniform(0.24, 0.33), False,
        )

    # Sunlit upper crown tufts (3-4 tighter apex clusters)
    n_top = 4
    for i in range(n_top):
        ang = math.tau * (i + 0.35 + rng.uniform(-0.16, 0.16)) / n_top
        dist = rng.uniform(0.18, 0.78) * crown_scale if i > 0 else rng.uniform(0.0, 0.28) * crown_scale
        cz = (rng.uniform(3.05, 3.58) if i > 0 else rng.uniform(3.35, 3.78)) + z_shift
        rx = rng.uniform(0.58, 0.86) * crown_scale
        ry = rng.uniform(0.54, 0.82) * crown_scale
        rz = rng.uniform(0.46, 0.68) * crown_scale
        mat_name = leaf_mats[3] if i in (0, 2) else leaf_mats[2]
        part.oval(
            (math.cos(ang) * dist, math.sin(ang) * dist, cz),
            (rx, ry, rz), mat_name, 6, 2, rng.uniform(0.25, 0.34), False,
        )


def _canopy_forms(coll):
    """Load 3 sculpted Forma tree meshes and 3 yaw-varied inner orchard crown meshes."""
    forms = [
        load_forma_mesh('tree_apple', 'Canopy form 0', MATERIALS),
        load_forma_mesh('tree_oak', 'Canopy form 1', MATERIALS),
        load_forma_mesh('tree_elm', 'Canopy form 2', MATERIALS),
    ]
    crown_base = load_forma_mesh('inner_crown', 'Inner crown 0', MATERIALS)
    crown_forms = [crown_base]
    for variant, ang in ((1, math.tau / 3.0), (2, 2.0 * math.tau / 3.0)):
        c = crown_base.copy()
        c.name = f'Inner crown {variant}'
        c.transform(Matrix.Rotation(ang, 4, 'Z'))
        c.update()
        crown_forms.append(c)
    return forms, crown_forms


def countryside(spec):
    coll = collection('Distant countryside')
    rng = random.Random(812)
    MATERIALS.clear()
    MATERIALS.update({m.name: m for m in bpy.data.materials})
    if spec.prune_film:
        _prune_film_details()
    _town_soil(coll, FIELD_X + 4, FIELD_Y + 4, spec)

    def horizon_height(x, y):
        d = max(abs(x) - (FIELD_X + 6), abs(y) - (FIELD_Y + 6), 0.0)
        return -0.10 + (1.0 - math.exp(-d / 46.0)) * (1.8 + 4.4 * math.sin(x * 0.018 + y * 0.015) + 2.4 * math.cos(y * 0.036 - x * 0.011) + 0.022 * d)

    pastures = []
    for i, color in enumerate(['737d59', '858663', '8d8963', '768465', '969069']):
        m = bpy.data.materials['Grass'].copy()
        m.name = 'Far meadow ' + str(i)
        tint = (*linear(list(bytes.fromhex(color))), 1.0)
        bs = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        bs.inputs['Base Color'].default_value = tint
        m.diffuse_color = tint
        MATERIALS[m.name] = m
        pastures.append(m.name)

    p = Part()
    step = 10
    for x in range(-340, 340, step):
        for y in range(-340, 340, step):
            # Skip inner playable rectangle where Town ground already provides high-res surface
            if abs(x + step * 0.5) < FIELD_X and abs(y + step * 0.5) < FIELD_Y:
                continue
            points = [(xx, yy, horizon_height(xx, yy)) for xx, yy in [(x, y), (x + step, y), (x + step, y + step), (x, y + step)]]
            pigment = pastures[(math.floor((x + 0.24 * y) / 37) * 19 + math.floor((y - 0.14 * x) / 35) * 13) % 5]
            p.shape(points, [(0, 1, 2), (0, 2, 3)], pigment)
    p.finish('Pastures beyond the orchard', coll)

    tree_forms, crown_forms = _canopy_forms(coll)
    index = 0
    # Restore lightweight canopies for the 14 living inner orchard trees
    if spec.inner_canopies:
        for x, y, h, dead in TREE_SITES:
            if dead:
                continue
            crown = bpy.data.objects.new(f'Inner canopy {index:02d}', crown_forms[index % len(crown_forms)])
            coll.objects.link(crown)
            crown.location = (x, y, spec.elevation(x, y) + (h - 1.75) * 0.6)
            crown.rotation_euler.z = rng.random() * math.tau
            s = h / 1.82
            crown.scale = (s, s, s)
            index += 1

    # Town park, churchyard, and roadside trees (carefully clear of roads & buildings)
    for x, y in spec.field_trees:
        tree = bpy.data.objects.new(f'Field apple {index:03d}', tree_forms[index % len(tree_forms)])
        coll.objects.link(tree)
        tree.location = (x, y, spec.elevation(x, y))
        tree.rotation_euler.z = rng.random() * math.tau
        sz = rng.uniform(0.88, 1.18)
        tree.scale = (sz, sz, sz)
        index += 1

    # Outer windbreak tree belts outside the 200x140 m town perimeter
    for y0, begin, end in [(-78, -130, 130), (78, -130, 130), (-102, -145, 145), (102, -145, 145)]:
        for xx in range(begin, end, 10):
            if rng.random() < 0.25:
                continue
            x = xx + rng.uniform(-2.2, 2.2)
            y = y0 + 2.8 * math.sin(x * 0.06) + rng.uniform(-1.8, 1.8)
            tree = bpy.data.objects.new(f'Windbreak apple {index:03d}', tree_forms[index % len(tree_forms)])
            coll.objects.link(tree)
            tree.location = (x, y, horizon_height(x, y))
            tree.rotation_euler.z = rng.random() * math.tau
            sz = rng.uniform(0.95, 1.42)
            tree.scale = (sz, sz, sz * rng.uniform(0.92, 1.12))
            index += 1
    for x0 in (-112, -138, 112, 138):
        for zz in range(-76, 80, 9):
            if rng.random() < 0.22:
                continue
            x = x0 + 2.2 * math.sin(zz * 0.11) + rng.uniform(-1.2, 1.2)
            y = zz + rng.uniform(-1.5, 1.5)
            tree = bpy.data.objects.new(f'Windbreak apple {index:03d}', tree_forms[index % len(tree_forms)])
            coll.objects.link(tree)
            tree.location = (x, y, horizon_height(x, y))
            tree.rotation_euler.z = rng.random() * math.tau
            sz = rng.uniform(0.95, 1.40)
            tree.scale = (sz, sz, sz)
            index += 1

    # Distant horizon farmsteads outside playable perimeter
    farms = Part()
    for x, y, w, d, h in [
        (145, 28, 9, 5, 4.2), (156, 36, 7, 4.5, 3.4), (138, -42, 9, 5, 3.9),
        (-142, -38, 8, 4.5, 3.8), (-154, -30, 10, 5.2, 4.2), (48, 132, 8, 5, 3.8), (-62, -126, 9, 5, 4.0),
    ]:
        z = horizon_height(x, y)
        farms.box((x, y, z + h / 2), (w, d, h), 'Pale stone')
        for sign in (-1, 1):
            farms.box((x, y + sign * d * 0.25, z + h + d * 0.145), (w + 0.4, d * 0.61, 0.15), 'Terracotta', (-sign * 0.50, 0, 0))
    farms.finish('Farmsteads on the horizon', coll)

    spec.build(coll)
    if spec.id=='town':
        # The film asset batches these panels together with the telephone poles.
        old=bpy.data.objects['GEO-Boundary fences, posts and crossarms']
        film_coll=old.users_collection[0]
        bpy.data.objects.remove(old,do_unlink=True)
        wood=Part()
        for x,y in FARM_POLES:
            pole_timber(wood,x,y)
        wood.finish('Fence line telephone poles and crossarms',film_coll)
        # The larger battle map has buildings where four of the film's fence runs stood.
        field_edges=((-43,-32,36.4),(-16,-8,1.8),(8,19,13.5),(-42,-31,-35.9),(33,48,-36.5))
        for i,(start,end,y) in enumerate(field_edges):
            count=round((end-start)/4)
            width=(end-start)/count
            for j in range(count):
                x=start+(j+.5)*width
                wooden_prop(coll,f'town-fence-{i}-{j}','fence',x,y,town_elevation(x,y),width=width)
        for i,(x,y) in enumerate(((-69,-5),(47,-9))):
            wooden_prop(coll,f'town-case-{i}','crate',x,y,town_elevation(x,y),.17,1.48)
        low_field_ridge(coll,'Low orchard field entrance',-72,-52,town_elevation(-72,-52),.18)
    return coll


def mesh_parts(mesh):
    """Identify closed pieces inside one assembly, including inward-wound pieces."""
    parent=list(range(len(mesh.vertices)))
    def root(i):
        while parent[i]!=i:
            parent[i]=parent[parent[i]]
            i=parent[i]
        return i
    for edge in mesh.edges:
        a,b=edge.vertices
        parent[root(a)]=root(b)
    ids={}
    vertex_parts=[ids.setdefault(root(i),len(ids)) for i in range(len(parent))]
    face_parts=[vertex_parts[p.vertices[0]] for p in mesh.polygons]
    counts=[0]*len(ids)
    for face,part in zip(mesh.polygons,face_parts):
        counts[part]+=face.loop_total
    for edge in mesh.edges:
        counts[vertex_parts[edge.vertices[0]]]-=2
    return vertex_parts,face_parts,[count==0 for count in counts]


def surface_tree(objects, low_only=False, parts=None):
    verts, faces = [], []
    cached_parts={}
    deps = bpy.context.evaluated_depsgraph_get()
    for orig in objects:
        obj = orig.evaluated_get(deps)
        mesh = obj.to_mesh()
        offset = len(verts)
        vv = [obj.matrix_world @ v.co for v in mesh.vertices]
        verts.extend(vv)
        if parts is not None:
            key=orig.data.as_pointer()
            if key not in cached_parts:
                cached_parts[key]=mesh_parts(mesh)
            vertex_ids,face_ids,closed=cached_parts[key]
            first=len(parts['bounds'])
            bottom=[float('inf')]*len(closed)
            for v,i in zip(vv,vertex_ids):
                bottom[i]=min(bottom[i],v.z)
            parts['bounds'].extend(zip(bottom,closed))
            parts['faces'].extend(first+i for i in face_ids)
        faces.extend(
            tuple(v + offset for v in p.vertices)
            for p in mesh.polygons
            if not low_only or min(vv[v].z for v in p.vertices) < 1.15
        )
        obj.to_mesh_clear()
    return BVHTree.FromPolygons(verts, faces)


def town_obstacles(extra, film):
    """The town keeps its buildings, courtyard walls and cider-farm furniture as cover."""
    buildings = [o for o in extra.objects if 'plot' in o]
    courtyard = [o for o in extra.objects if 'Courtyard Walls' in o.name or
                 (o.get('orchardBank') and not o.get('driveSurface')) or o.name.startswith('Supply Crates ')]
    farm = [o for o in film if o.users_collection[0].name == COLLECTIONS[1]
            and 'insulator' not in o.name.lower() and 'stencil' not in o.name.lower()]
    hard_farm = [o for o in film if o.users_collection[0].name == COLLECTIONS[1]
                 and not any(tag in o.name.lower() for tag in PENETRABLE_PROPS)]
    trunks = [o for o in film if 'Orchard trunks' in o.name]
    return buildings + [o for o in courtyard if not o.get('softCrest')] + farm, buildings + courtyard + hard_farm, [], trunks


TOWN_SPEC = MapSpec(
    id='town',
    glb='drive-orchard.glb',
    surface='orchard-ground.mjs',
    title='诺曼底小镇',
    film_collections=COLLECTIONS,
    prune_film=True,
    inner_canopies=True,
    elevation=town_elevation,
    road_distance=town_road_distance,
    is_plaza=is_plaza,
    plaza_distance=plaza_distance,
    plaza_bounds=PLAZA_BOUNDS,
    ground_match='Town ground',
    landmarks=TOWN_LANDMARKS,
    bricks=TOWN_BRICKS,
    patrol=TOWN_PATROL,
    field_trees=[
        (-21.0, 52.0), (-13.0, 52.0), (19.5, 52.0), (35.0, 52.0),
        (-33.0, 24.0), (-20.0, 24.0), (19.0, 24.0), (32.0, 24.0),
        (-35.0, -24.0), (-28.0, -24.0), (26.0, -24.0), (37.0, -24.0),
        (-66.0, 16.0), (-66.0, -14.0), (-66.0, 34.0), (-66.0, -34.0),
        (66.0, 16.0), (66.0, -14.0), (66.0, 34.0), (66.0, -34.0),
        (-34.0, -53.0), (34.0, -53.0), (-88.0, 22.0), (-88.0, -22.0),
        (88.0, 22.0), (88.0, -22.0),
    ],
    build=build_town,
    obstacle_sets=town_obstacles,
)


def driving_surface(path, extra, spec):
    objects = [o for name in spec.film_collections for o in bpy.data.collections[name].objects if o.type == 'MESH']
    land = surface_tree([o for o in extra.objects if spec.ground_match in o.name or o.get('driveSurface')])
    masonry_objs, hard_objs, soft_objs, trunk_objs = spec.obstacle_sets(extra, objects)
    parts={'faces':[],'bounds':[]} if spec.layered_cover else None
    shared=hard_objs is masonry_objs
    masonry = surface_tree(masonry_objs,parts=parts if shared else None)
    hard_cover = masonry if shared else surface_tree(hard_objs,parts=parts)
    soft_cover = surface_tree(soft_objs) if soft_objs else None
    trunks = surface_tree(trunk_objs, True) if trunk_objs else None

    def level(tree, x, z):
        point = tree.ray_cast((x, -z, 24), (0, 0, -1))[0]
        return point.z if point else -0.3

    # Pair crossings per connected solid before unioning them. Blender arches
    # and lintels can overlap or have opposite winding in a single assembly.
    def vertical_profile(x, z, floor):
        cursor=48.0
        crossings={}
        while cursor > floor:
            point, _, face, _ = hard_cover.ray_cast((x, -z, cursor), (0, 0, -1))
            if point is None or point.z < floor - .05:
                break
            height = max(0, round((point.z - floor) * 10))
            crossings.setdefault(parts['faces'][face],[]).append(height)
            cursor = point.z - .002
        bands=[]
        for part,heights in crossings.items():
            bottom,closed=parts['bounds'][part]
            if closed:
                if len(heights)%2:
                    heights.append(min(heights[-1],max(0,round((bottom-floor)*10))))
                bands.extend(zip(heights[1::2],heights[::2]))
            else:
                bands.extend((h,h) for h in heights)
        merged = []
        for low, high in sorted(bands):
            if merged and low <= merged[-1] + 1:
                merged[-1] = max(merged[-1], high)
            else:
                merged.extend((low, high))
        return tuple(merged)

    tree_sites = [(x, -y) for x, y, _, _ in TREE_SITES] if spec.inner_canopies else []
    field_trees = [
        (o.location.x, -o.location.y)
        for o in extra.objects
        if o.name.startswith(('Field apple', 'Windbreak apple'))
        and abs(o.location.x) < spec.half_width + 2
        and abs(o.location.y) < spec.half_depth + 2
    ]
    ground, cover, shell_cover, roads = bytearray(), bytearray(), bytearray(), bytearray()
    profiles, profile_grid = {}, bytearray()
    width, depth = spec.half_width + 2, spec.half_depth + 2
    nx, nz = width * 4 + 1, depth * 4 + 1
    for j in range(nz):
        for i in range(nx):
            x, z = -width + i * 0.5, -depth + j * 0.5
            top = level(land, x, z)
            blocked_edge = False
            if spec.drive_surface:
                rail_top, blocked_edge = spec.drive_surface(x, -z)
                top = max(top, rail_top)
            ground.append(min(255, max(0, round(top * 100) + 40)))
            masonry_top = level(masonry, x, z)
            if spec.drive_clearance and masonry_top > top + spec.drive_clearance:
                # Inside a solid the ray exits through its underside. Under an
                # overhang it sees the actual pavement or rubble below the roof.
                ceiling = top + spec.drive_clearance
                hit, normal, _, _ = masonry.ray_cast((x, -z, ceiling), (0, 0, -1))
                if hit is None or normal.z >= 0:
                    masonry_top = hit.z if hit is not None else top
            levels = [masonry_top]
            if soft_cover is not None:
                levels.append(level(soft_cover, x, z))
            if trunks is not None:
                levels.append(level(trunks, x, z))
            obstacle = max(levels) - top
            if blocked_edge:
                obstacle = max(obstacle, 1.0)
            if spec.is_water and spec.is_water(x, -z):
                obstacle = max(obstacle, 1.8)
            if any((x - tx) ** 2 + (z - tz) ** 2 < 0.45 ** 2 for tx, tz in field_trees):
                obstacle = max(1.8, obstacle)
            cover.append(min(255, round(obstacle * 20)) if obstacle > 0.30 else 0)
            hard_obstacle = level(hard_cover, x, z) - top
            shell_cover.append(min(255, round(hard_obstacle * 20)) if hard_obstacle > 0.30 else 0)
            if spec.layered_cover:
                profile = vertical_profile(x, z, top)
                number = profiles.setdefault(profile, len(profiles))
                profile_grid.extend(number.to_bytes(2, 'little'))
            dist = spec.road_distance(x, -z)
            road_val = 1.0 if spec.is_plaza(x, -z) else max(0.0, min(1.0, (3.2 - dist) * 1.4))
            roads.append(round(road_val * 255))

    x0, x1, y0, y1 = spec.plaza_bounds
    values = dict(
        x=-width, z=-depth, nx=nx, nz=nz, step=0.5, halfWidth=spec.half_width, halfDepth=spec.half_depth,
        buildings=[
            [round(o.location.x, 2), round(-o.location.y, 2), *o['plot'], round(-o.rotation_euler.z, 4), bool(o['ruined']), str(o.get('kind', 'house'))]
            for o in extra.objects if 'plot' in o
        ],
        landmarks=[[name, round(lx, 2), round(-ly, 2)] for name, lx, ly in spec.landmarks],
        plaza=[x0, -y1, x1, -y0],
        bricks=[[round(bx, 2), round(-by, 2)] for bx, by in spec.bricks],
        patrol=[[round(px, 2), round(-py, 2)] for px, py in spec.patrol],
        trees=[[round(x, 2), round(z, 2)] for x, z in tree_sites + field_trees],
        roads=base64.b64encode(roads).decode(),
        ground=base64.b64encode(ground).decode(),
        cover=base64.b64encode(cover).decode(),
        shellCover=base64.b64encode(shell_cover).decode(),
    )
    if spec.layered_cover:
        values['coverProfiles'] = list(profiles)
        values['profileGrid'] = base64.b64encode(profile_grid).decode()
        values['solidBases'] = [[o.location.x,-o.location.y,*o['plot'],-o.rotation_euler.z]
                                for o in extra.objects if o.get('solidBase')]
    gates = [dict(id=o['gateId'], x=o.location.x+o['armLength']/2, z=-o.location.y,
                  halfX=o['armLength']/2, halfZ=o['armDepth']/2)
             for o in extra.objects if 'armLength' in o]
    gates.extend(dict(id=o['gateId'],kind=o['woodKind'],x=o.location.x,z=-o.location.y,
                      angle=-o.rotation_euler.z,halfX=o['width']/2,halfZ=o['depth']/2)
                 for o in extra.objects if 'woodKind' in o)
    if gates:
        values['gates'] = gates
    if spec.spawns:
        values['spawns'] = {
            side: [[round(x, 2), round(-y, 2), round(math.radians(-yaw), 4), band]
                   for x, y, yaw, band in rows]
            for side, rows in spec.spawns.items()
        }
    if spec.props:
        values['props'] = [
            [round(x, 2), round(-y, 2), round(w, 2), round(d, 2), round(-yaw, 4), kind]
            for x, y, w, d, yaw, kind in spec.props(extra)
        ]
    path.write_text('// Baked from the Blender Normandy town by drive_landscape.py.\nexport const surface=' + json.dumps(values, separators=(',', ':')) + ';\n')
