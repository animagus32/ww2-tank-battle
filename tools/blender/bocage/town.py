"""Procedural Normandy small town around the preserved Le Verger orchard."""
import math
import random

import bpy
from mathutils import Vector, noise
from geometry import Part, collection, linear, MATERIALS
from landscape import lane, elevation as orchard_elevation

# Town gameplay bounds in Blender XY: [-100, 100] x [-70, 70]
FIELD_X, FIELD_Y = 100, 70

# Road network geometry (Blender coords: +X East, +Y North)
NORTH_AVE_Y = 42.0
SOUTH_AVE_Y = -40.0
WEST_STAGING_X = -78.0
WEST_TOWN_X = -42.0
EAST_TOWN_X = 46.0
EAST_STAGING_X = 78.0
NORTH_CONN_X = 9.5
SOUTH_CONN_X = 2.0

# Town Square cobblestone rectangle: (x_min, x_max, y_min, y_max)
PLAZA_BOUNDS = (-18.0, 20.0, -47.0, -27.0)

TOWN_LANDMARKS = [
    ('酒坊', -1.15, 1.05),
    ('中心广场', 1.5, -37.0),
    ('教堂', 4.0, 54.0),
]

# Destructible brick barricades (Blender coords); placed as tactical roadside/plaza chicanes,
# clear of buildings and leaving space to maneuver around or blast through.
TOWN_BRICKS = [
    (-10.0, -10.8),
    (10.0, -10.5),
    (6.0, 11.4),
    (20.0, 2.0),
    (-15.0, -32.0),
    (17.0, -32.0),
    (-15.0, -43.5),
    (17.0, -43.5),
    (-38.5, 22.0),
    (42.5, 24.0),
    (-14.0, 38.5),
    (26.0, 38.5),
]


def _smoothstep(edge0, edge1, x):
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def lane_town(x, branch=0):
    """Smoothly extend the inner orchard lanes into straight east-west town avenues."""
    inner = lane(x, branch)
    if abs(x) <= 38.0:
        return inner
    blend = _smoothstep(38.0, 52.0, abs(x))
    if branch:
        outer = 8.0
    else:
        outer = -6.5 if x < 0 else -5.0
    return inner * (1.0 - blend) + outer * blend


def is_plaza(x, y):
    x0, x1, y0, y1 = PLAZA_BOUNDS
    return x0 <= x <= x1 and y0 <= y <= y1


def plaza_distance(x, y):
    x0, x1, y0, y1 = PLAZA_BOUNDS
    dx = max(x0 - x, 0.0, x - x1)
    dy = max(y0 - y, 0.0, y - y1)
    return math.hypot(dx, dy)


def town_road_distance(x, y):
    """Distance in meters from (x, y) to the nearest road centerline or cobblestone square."""
    d_south_lane = abs(y - lane_town(x, 0)) if abs(x) <= 96.0 else 100.0
    d_north_lane = abs(y - lane_town(x, 1)) if abs(x) <= 96.0 else 100.0
    d_north_ave = abs(y - NORTH_AVE_Y) if abs(x) <= 86.0 else math.hypot(abs(x) - 86.0, y - NORTH_AVE_Y)
    d_south_ave = abs(y - SOUTH_AVE_Y) if abs(x) <= 86.0 else math.hypot(abs(x) - 86.0, y - SOUTH_AVE_Y)

    d_west_stage = abs(x - WEST_STAGING_X) if abs(y) <= 56.0 else math.hypot(x - WEST_STAGING_X, abs(y) - 56.0)
    d_west_town = abs(x - WEST_TOWN_X) if abs(y) <= 56.0 else math.hypot(x - WEST_TOWN_X, abs(y) - 56.0)
    d_east_town = abs(x - EAST_TOWN_X) if abs(y) <= 56.0 else math.hypot(x - EAST_TOWN_X, abs(y) - 56.0)
    d_east_stage = abs(x - EAST_STAGING_X) if abs(y) <= 56.0 else math.hypot(x - EAST_STAGING_X, abs(y) - 56.0)

    # Central orchard diagonal connector between the two inner lanes
    lo, hi = lane_town(x, 0), lane_town(x, 1)
    d_mid_conn = abs(x - 8.0 - 0.38 * y) * 1.15 if lo <= y <= hi else 100.0
    # North connector: from north lane up to North Ring Ave
    d_north_conn = abs(x - NORTH_CONN_X) if 6.0 <= y <= NORTH_AVE_Y + 4.0 else 100.0
    # South connector: from south lane straight into Town Square
    d_south_conn = abs(x - SOUTH_CONN_X) if -47.0 <= y <= -4.0 else 100.0

    d_plaza = plaza_distance(x, y)
    return min(
        d_south_lane, d_north_lane, d_north_ave, d_south_ave,
        d_west_stage, d_west_town, d_east_town, d_east_stage,
        d_mid_conn, d_north_conn, d_south_conn, d_plaza,
    )


def town_elevation(x, y):
    """Playable ground height in [0.0, 1.3 m] preserving the inner orchard profile."""
    if abs(x) <= 41.0 and abs(y) <= 17.5:
        return orchard_elevation(x, y, True)
    d = town_road_distance(x, y)
    in_town_core = 1.0 - _smoothstep(65.0, 108.0, max(abs(x) * 0.9, abs(y) * 1.3))
    verge = max(0.0, min(1.0, (d - 2.1) / 1.8))
    n = noise.noise_vector(Vector((x * 0.19, y * 0.19, 1.83))).x
    plaza_flat = _smoothstep(0.0, 4.0, plaza_distance(x, y))
    shoulder = (0.14 + 0.08 * math.sin(0.28 * x + 0.24 * y) + 0.09 * n) * verge * plaza_flat
    rut = -0.032 * math.exp(-((d - 1.25) / 0.36) ** 2) * plaza_flat
    gentle_swell = 0.09 * math.sin(x * 0.045) * math.cos(y * 0.055) * (1.0 - 0.55 * in_town_core)
    base = 0.07 + 0.018 * n + shoulder + rut + gentle_swell
    if abs(x) <= 46.0 and abs(y) <= 21.0:
        blend = _smoothstep(0.0, 1.0, max((abs(x) - 41.0) / 5.0, (abs(y) - 17.5) / 3.5))
        inner = orchard_elevation(x, y, True)
        base = inner * (1.0 - blend) + base * blend
    return max(0.0, min(1.25, base))


# 16 road-intersection waypoints covering all districts (Blender XY)
TOWN_PATROL = [
    (-78.0, lane_town(-78.0, 0)),
    (-42.0, lane_town(-42.0, 0)),
    (2.0, lane_town(2.0, 0)),
    (46.0, lane_town(46.0, 0)),
    (78.0, lane_town(78.0, 0)),
    (78.0, NORTH_AVE_Y),
    (46.0, NORTH_AVE_Y),
    (9.5, NORTH_AVE_Y),
    (-42.0, NORTH_AVE_Y),
    (-78.0, NORTH_AVE_Y),
    (-78.0, lane_town(-78.0, 1)),
    (-42.0, SOUTH_AVE_Y),
    (-10.0, -37.0),
    (14.0, -37.0),
    (46.0, SOUTH_AVE_Y),
    (78.0, SOUTH_AVE_Y),
]


def _ensure_materials():
    """Register Normandy town accent materials without clobbering existing blend materials."""
    extras = {
        'Water': ('1f474e', 0.12, 0.15),
        'Cast iron': ('2a2c2b', 0.46, 0.52),
        'Rust steel': ('504439', 0.68, 0.40),
        'Sandbag': ('a99a74', 0.92, 0.0),
        'Awning red': ('87382e', 0.86, 0.0),
        'Awning blue': ('354e66', 0.86, 0.0),
        'Awning green': ('375743', 0.86, 0.0),
        'Awning cream': ('d8ceb7', 0.88, 0.0),
        'Signboard': ('392d22', 0.72, 0.0),
        'Warm glow': ('f1dfaa', 0.22, 0.05),
        'Curb stone': ('a09885', 0.84, 0.0),
        'Shutter green': ('475d47', 0.78, 0.0),
        'Aged brass': ('ab8c57', 0.44, 0.48),
        'Olive enamel': ('606441', 0.68, 0.12),
    }
    base_mat = bpy.data.materials.get('Dark stone') or next(iter(bpy.data.materials))
    for name, (hex_col, rough, metal) in extras.items():
        if name not in MATERIALS:
            if name in bpy.data.materials:
                MATERIALS[name] = bpy.data.materials[name]
            else:
                m = base_mat.copy()
                m.name = name
                tint = (*linear(list(bytes.fromhex(hex_col))), 1.0)
                bs = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
                bs.inputs['Base Color'].default_value = tint
                bs.inputs['Roughness'].default_value = rough
                bs.inputs['Metallic'].default_value = metal
                m.diffuse_color = tint
                MATERIALS[name] = m


def _part_to_mesh(p, name):
    """Compile a Part directly into a reusable bpy.data.meshes datablock with box-projected UVs."""
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(p.vertices, [], p.faces)
    mesh.update()
    for key in p.slots:
        mesh.materials.append(MATERIALS[key])
    mesh.polygons.foreach_set('material_index', p.indices)
    mesh.polygons.foreach_set('use_smooth', p.smooth)
    if any('tile_size' in m for m in mesh.materials):
        uv = mesh.uv_layers.new(name='Paint projection')
        coords = []
        for poly in mesh.polygons:
            normal = poly.normal
            axis = max(range(3), key=lambda i: abs(normal[i]))
            a, b = ((1, 2), (0, 2), (0, 1))[axis]
            scale = mesh.materials[poly.material_index].get('tile_size', 1.0)
            for idx in poly.vertices:
                pos = p.vertices[idx]
                coords.extend((pos[a] / scale, pos[b] / scale))
        uv.data.foreach_set('uv', coords)
    return mesh


def _add_chimney(p, cx, cy, base_z, stack_h, w=0.72, d=0.72, pots=2):
    """Stepped Normandy brick chimney stack with mortar crown and terracotta pots."""
    p.box((cx, cy, base_z + stack_h * 0.5), (w, d, stack_h), 'Old brick')
    top_z = base_z + stack_h
    p.box((cx, cy, top_z + 0.07), (w + 0.14, d + 0.14, 0.14), 'Chalk mortar')
    p.box((cx, cy, top_z + 0.18), (w + 0.04, d + 0.04, 0.09), 'Old brick')
    if pots == 2:
        offsets = (-w * 0.22, w * 0.22)
    else:
        offsets = (0.0,)
    for ox in offsets:
        p.tube((cx + ox, cy, top_z + 0.20), (cx + ox, cy, top_z + 0.56), 0.11, 0.095, 'Terracotta', 6, False)
        p.tube((cx + ox, cy, top_z + 0.54), (cx + ox, cy, top_z + 0.60), 0.12, 0.115, 'Terracotta', 6, False)


def _add_dormer(p, ux, side, d, eaves, pitch, wall_mat, roof_mat):
    """Projecting Normandy roof lucarne dormer with pitched cap, glass, sill and pediment."""
    dw, dh = 1.12, 1.18
    face_y = side * (d * 0.5 - 0.22)
    base_z = eaves + 0.22
    # Cheek box tucked back into the roof slope
    p.box((ux, face_y - side * 0.48, base_z + dh * 0.45), (dw, 1.05, dh), wall_mat)
    # Recessed window + cross mullion + stone sill/lintel
    wy = face_y + side * 0.05
    p.box((ux, wy, base_z + dh * 0.46), (0.68, 0.07, 0.78), 'Periscope glass')
    p.box((ux, wy + side * 0.03, base_z + dh * 0.46), (0.06, 0.04, 0.78), 'Creosote')
    p.box((ux, wy + side * 0.03, base_z + dh * 0.50), (0.68, 0.04, 0.06), 'Creosote')
    p.box((ux, wy + side * 0.04, base_z + 0.04), (0.86, 0.14, 0.09), 'Pale stone')
    p.box((ux, wy + side * 0.03, base_z + dh * 0.90), (0.88, 0.12, 0.10), 'Pale stone')
    # Miniature pitched gable cap
    cap_z = base_z + dh + 0.04
    cap_ridge = cap_z + 0.42
    slope = math.hypot(dw * 0.60, 0.42)
    ang = math.atan2(0.42, dw * 0.60)
    for sx in (-1, 1):
        p.box(
            (ux + sx * dw * 0.30, face_y - side * 0.46, cap_z + 0.21),
            (slope, 1.32, 0.08), roof_mat, (0.0, sx * ang, 0.0),
        )
    p.box((ux, face_y - side * 0.46, cap_ridge + 0.03), (0.12, 1.34, 0.09), 'Dark stone')
    p.rings(
        [[(ux - dw * 0.50, y_g, cap_z - 0.02),
          (ux + dw * 0.50, y_g, cap_z - 0.02),
          (ux, y_g, cap_ridge - 0.02)]
         for y_g in (face_y - side * 0.90, face_y + side * 0.03)],
        wall_mat,
    )


def _roof_slabs(p, w, d, eaves, pitch, roof_mat, trim_mat='Dark stone', gable_mat='Limewash', dormers=0, back_dormer=False):
    """Pitched roof with projecting eaves, exposed timber rafters, fascia, bargeboards & dormers."""
    eave_over = 0.44
    gable_over = 0.38
    half_d = d / 2.0 + eave_over
    ridge_z = eaves + pitch * (d / 2.0)
    slope_len = math.hypot(half_d, pitch * half_d)
    angle = math.atan(pitch)
    eave_z = ridge_z - half_d * pitch

    for side in (-1, 1):
        mid_y = side * half_d * 0.5
        mid_z = ridge_z - abs(mid_y) * pitch + 0.05
        p.box((0.0, mid_y, mid_z), (w + gable_over * 2.0, slope_len, 0.14), roof_mat, (-side * angle, 0.0, 0.0))
        # Dark timber eave fascia board along outer overhang
        p.box((0.0, side * (half_d - 0.04), eave_z - 0.02), (w + gable_over * 2.0, 0.07, 0.17), 'Creosote')
        # Exposed timber rafter tails underneath projecting eaves
        n_rafters = max(5, int(w / 1.05))
        for k in range(n_rafters):
            rx = -w * 0.46 + (w * 0.92) * k / max(1, n_rafters - 1)
            p.box(
                (rx, side * (d / 2.0 + eave_over * 0.45), eaves - 0.12),
                (0.09, eave_over + 0.16, 0.11), 'Creosote', (-side * angle, 0.0, 0.0),
            )

    # Ridge cap & gable wall triangles
    p.box((0.0, 0.0, ridge_z + 0.10), (w + gable_over * 2.04, 0.24, 0.18), trim_mat)
    p.rings([[(x, -d / 2.0, eaves - 0.03), (x, d / 2.0, eaves - 0.03), (x, 0.0, ridge_z)] for x in (-w / 2.0, w / 2.0)], gable_mat)

    # Gable bargeboards framing both ends
    for ex in (-1, 1):
        bx = ex * (w / 2.0 + gable_over - 0.05)
        for side in (-1, 1):
            mid_y = side * half_d * 0.5
            mid_z = ridge_z - abs(mid_y) * pitch - 0.04
            p.box((bx, mid_y, mid_z), (0.09, slope_len, 0.15), 'Creosote', (-side * angle, 0.0, 0.0))

    # Front (-Y) and optional back (+Y) dormers
    if dormers == 1:
        _add_dormer(p, 0.0, -1, d, eaves, pitch, gable_mat, roof_mat)
    elif dormers >= 2:
        for ux in (-w * 0.26, w * 0.26):
            _add_dormer(p, ux, -1, d, eaves, pitch, gable_mat, roof_mat)
    if back_dormer:
        _add_dormer(p, 0.0, 1, d, eaves, pitch, gable_mat, roof_mat)


def _windows_band(p, w, d, z_levels, glass_mat='Periscope glass', shutter_mat='Shutter green', skip_front_ground=False):
    """Windows with stone lintels, stone sills, dark timber 4-pane mullions, and flanking shutters."""
    for z in z_levels:
        is_ground = z < 2.3
        for side in (-1, 1):
            if skip_front_ground and side == -1 and is_ground:
                continue
            for u in (-w * 0.31, 0.0, w * 0.31):
                if is_ground and abs(u) < 0.1:
                    continue
                y = side * (d / 2.0 + 0.04)
                # Window frame + dark glass + 4-pane cross mullion
                p.box((u, y, z), (0.90, 0.08, 1.16), glass_mat)
                p.box((u, y + side * 0.035, z), (0.06, 0.04, 1.14), 'Creosote')
                p.box((u, y + side * 0.035, z + 0.06), (0.88, 0.04, 0.06), 'Creosote')
                # Projecting stone sill and stone lintel
                p.box((u, y + side * 0.04, z - 0.62), (1.08, 0.18, 0.12), 'Pale stone')
                p.box((u, y + side * 0.03, z + 0.64), (1.12, 0.15, 0.16), 'Pale stone')
                # Flanking shutters with horizontal timber battens
                for sx in (-1, 1):
                    p.box((u + sx * 0.58, y + side * 0.02, z), (0.26, 0.06, 1.10), shutter_mat)
        for end in (-1, 1):
            x = end * (w / 2.0 + 0.04)
            p.box((x, 0.0, z), (0.08, 0.90, 1.14), glass_mat)
            p.box((x + end * 0.035, 0.0, z), (0.04, 0.06, 1.12), 'Creosote')
            p.box((x + end * 0.035, 0.0, z + 0.06), (0.04, 0.88, 0.06), 'Creosote')
            p.box((x + end * 0.04, 0.0, z - 0.61), (0.18, 1.08, 0.12), 'Pale stone')
            p.box((x + end * 0.03, 0.0, z + 0.63), (0.15, 1.12, 0.16), 'Pale stone')


def _add_recessed_door(p, w, d, side, porch=True, roof_mat='Slate dark'):
    """Stone-framed doorway with recessed panel door, fanlight transom, steps & optional porch overhang."""
    y = side * (d / 2.0)
    # Stone jamb pilasters and carved lintel
    for sx in (-1, 1):
        p.box((sx * 0.64, y + side * 0.06, 1.18), (0.18, 0.16, 2.28), 'Pale stone')
    p.box((0.0, y + side * 0.07, 2.40), (1.52, 0.20, 0.22), 'Pale stone')
    # Recessed dark timber door + fanlight transom bar above
    p.box((0.0, y + side * 0.02, 0.96), (1.12, 0.09, 1.84), 'Creosote')
    p.box((0.0, y + side * 0.04, 2.08), (1.10, 0.08, 0.34), 'Periscope glass')
    p.box((0.0, y + side * 0.06, 1.90), (1.16, 0.08, 0.07), 'Ivory marking')
    p.box((0.0, y + side * 0.06, 2.08), (0.06, 0.06, 0.34), 'Ivory marking')
    # Stone threshold step
    p.box((0.0, y + side * 0.28, 0.13), (1.66, 0.54, 0.26), 'Grey stone')
    if porch:
        # Timber corbel brackets + pitched miniature porch canopy
        for sx in (-1, 1):
            p.box((sx * 0.72, y + side * 0.30, 2.38), (0.09, 0.56, 0.11), 'Creosote')
            p.box((sx * 0.72, y + side * 0.22, 2.18), (0.08, 0.44, 0.08), 'Creosote', (side * 0.65, 0.0, 0.0))
        p.box((0.0, y + side * 0.36, 2.58), (1.76, 0.78, 0.10), roof_mat, (-side * 0.34, 0.0, 0.0))


def _add_shopfront(p, w, d, awning_mat):
    """Ground-floor Normandy shopfront on the -Y facade: display windows, signboard & striped awning."""
    y = -d / 2.0
    # Dark painted timber shopfront casing across the lower facade
    p.box((0.0, y - 0.04, 1.38), (w - 0.55, 0.10, 2.55), 'Signboard')
    # Central recessed shop door + fanlight + stone step
    p.box((0.0, y - 0.05, 0.96), (1.06, 0.08, 1.82), 'Creosote')
    p.box((0.0, y - 0.07, 2.06), (1.04, 0.08, 0.32), 'Periscope glass')
    p.box((0.0, y - 0.09, 1.89), (1.10, 0.06, 0.06), 'Ivory marking')
    p.box((0.0, y - 0.26, 0.12), (1.44, 0.48, 0.24), 'Grey stone')
    # Flanking wide multipane shopfront display windows
    win_w = max(1.45, w * 0.28)
    win_x = w * 0.27
    for sx in (-1, 1):
        wx = sx * win_x
        p.box((wx, y - 0.08, 1.36), (win_w, 0.08, 1.44), 'Periscope glass')
        p.box((wx, y - 0.10, 0.62), (win_w + 0.14, 0.16, 0.12), 'Pale stone')
        p.box((wx, y - 0.10, 1.36), (0.05, 0.05, 1.44), 'Ivory marking')
        p.box((wx, y - 0.10, 1.42), (win_w, 0.05, 0.05), 'Ivory marking')
    # Timber signboard fascia with ivory lettering strip directly above awning
    sign_w = w - 0.65
    p.box((0.0, y - 0.11, 2.78), (sign_w, 0.14, 0.44), 'Signboard')
    p.box((0.0, y - 0.15, 2.98), (sign_w + 0.12, 0.20, 0.07), 'Aged brass')
    p.box((0.0, y - 0.16, 2.78), (sign_w * 0.72, 0.05, 0.16), 'Ivory marking')
    # Striped canvas awning projecting 1.02 m from the front wall
    n_stripes = 7
    aw_w = sign_w - 0.16
    stripe_w = aw_w / n_stripes
    proj = 1.02
    slope = math.hypot(proj, 0.36)
    ang = math.atan2(0.36, proj)
    for k in range(n_stripes):
        sx = -aw_w * 0.5 + (k + 0.5) * stripe_w
        smat = awning_mat if k % 2 == 0 else 'Awning cream'
        p.box((sx, y - proj * 0.5 - 0.06, 2.38), (stripe_w - 0.005, slope, 0.05), smat, (ang, 0.0, 0.0))
        # Hanging front valance flap
        p.box((sx, y - proj - 0.06, 2.11), (stripe_w - 0.005, 0.04, 0.20), smat)
    # Cast-iron diagonal awning arms
    for sx in (-aw_w * 0.46, aw_w * 0.46):
        p.tube((sx, y - 0.06, 1.92), (sx, y - proj - 0.04, 2.20), 0.025, 0.025, 'Cast iron', 5, False)


def _add_plaster_patches(p, w, d, h, seed):
    """Weathered exposed-stone patches on limewash walls for tactile relief."""
    rng = random.Random(seed)
    stones = ('Pale stone', 'Grey stone', 'Chalk mortar')
    for side in (-1, 1):
        y = side * (d / 2.0 + 0.015)
        for _ in range(3):
            px = rng.uniform(-w * 0.36, w * 0.36)
            pz = rng.uniform(0.68, min(h - 0.65, 3.8))
            pw = rng.uniform(0.45, 0.95)
            ph = rng.uniform(0.26, 0.52)
            p.box((px, y, pz), (pw, 0.05, ph), rng.choice(stones))
    for end in (-1, 1):
        x = end * (w / 2.0 + 0.015)
        for _ in range(2):
            py = rng.uniform(-d * 0.30, d * 0.30)
            pz = rng.uniform(0.75, min(h - 0.7, 3.6))
            p.box((x, py, pz), (0.05, rng.uniform(0.48, 0.85), rng.uniform(0.28, 0.52)), rng.choice(stones))


def _create_townhouse_mesh(
    name, w, d, h, wall_mat, roof_mat,
    timbered=False, awning_mat=None, shutter_mat='Shutter green', dormers=1, seed=101,
):
    p = Part()
    p.box((0.0, 0.0, h / 2.0 - 0.05), (w, d, h + 0.10), wall_mat)
    p.box((0.0, 0.0, 0.28), (w + 0.16, d + 0.16, 0.62), 'Grey stone')
    # Horizontal stone stringcourse belt on two-story buildings
    if h > 4.8:
        p.box((0.0, 0.0, 3.02), (w + 0.14, d + 0.14, 0.15), 'Pale stone')
    # Corner quoins
    for sx in (-1, 1):
        for sy in (-1, 1):
            for k in range(int(h / 0.65)):
                qx = 0.40 if k % 2 == 0 else 0.30
                qy = 0.30 if k % 2 == 0 else 0.40
                p.box((sx * (w / 2.0 - 0.08), sy * (d / 2.0 - 0.08), 0.74 + k * 0.65), (qx, qy, 0.32), 'Pale stone')
    if wall_mat == 'Limewash':
        _add_plaster_patches(p, w, d, h, seed)

    # Front (-Y) shopfront or porch doorway, plus rear (+Y) doorway
    if awning_mat:
        _add_shopfront(p, w, d, awning_mat)
        _add_recessed_door(p, w, d, 1, porch=False, roof_mat=roof_mat)
    else:
        _add_recessed_door(p, w, d, -1, porch=True, roof_mat=roof_mat)
        _add_recessed_door(p, w, d, 1, porch=False, roof_mat=roof_mat)

    if timbered:
        for side in (-1, 1):
            y = side * (d / 2.0 + 0.035)
            z_start = 3.05 if (awning_mat and side == -1 and h > 4.6) else 0.55
            p.box((0.0, y, h * 0.54), (w + 0.08, 0.09, 0.17), 'Creosote')
            p.box((0.0, y, h - 0.10), (w + 0.08, 0.09, 0.15), 'Creosote')
            for tx in (-w * 0.40, -w * 0.18, w * 0.18, w * 0.40):
                p.box((tx, y, (z_start + h) * 0.5), (0.14, 0.09, h - z_start), 'Creosote')
            # Diagonal Normandy colombage corner braces
            brace_z = max(z_start + 0.65, h - 1.05)
            for sx in (-1, 1):
                p.box((sx * (w * 0.30), y, brace_z), (0.11, 0.08, 1.25), 'Creosote', (0.0, sx * 0.62, 0.0))

    z_levels = (1.68, 4.22) if h > 4.8 else (1.76,)
    _windows_band(p, w, d, z_levels, shutter_mat=shutter_mat, skip_front_ground=bool(awning_mat))
    _roof_slabs(p, w, d, h, 0.72, roof_mat, gable_mat=wall_mat, dormers=dormers, back_dormer=(h > 5.0))
    _add_chimney(p, -w * 0.28, 0.42, h + d * 0.32, 1.35, 0.74, 0.74, pots=2)
    return _part_to_mesh(p, name)


def _add_clock_face(p, center, normal_axis, radius=0.46):
    """Octagonal iron bezel, ivory clock dial, tick marks & angled hands."""
    cx, cy, cz = center
    if normal_axis == '+Y':
        p.tube((cx, cy, cz), (cx, cy + 0.07, cz), radius, radius, 'Cast iron', 8, False)
        p.tube((cx, cy + 0.06, cz), (cx, cy + 0.10, cz), radius * 0.84, radius * 0.84, 'Ivory marking', 8, False)
        for deg in (0, 90, 180, 270):
            rad = math.radians(deg)
            p.box((cx + math.sin(rad) * radius * 0.68, cy + 0.11, cz + math.cos(rad) * radius * 0.68), (0.06, 0.03, 0.06), 'Cast iron')
        p.box((cx + radius * 0.22, cy + 0.12, cz + radius * 0.18), (radius * 0.56, 0.04, 0.05), 'Cast iron', (0.0, -0.58, 0.0))
        p.box((cx - radius * 0.10, cy + 0.12, cz + radius * 0.24), (0.05, 0.04, radius * 0.62), 'Cast iron', (0.0, 0.26, 0.0))
    elif normal_axis == '-Y':
        p.tube((cx, cy, cz), (cx, cy - 0.07, cz), radius, radius, 'Cast iron', 8, False)
        p.tube((cx, cy - 0.06, cz), (cx, cy - 0.10, cz), radius * 0.84, radius * 0.84, 'Ivory marking', 8, False)
        for deg in (0, 90, 180, 270):
            rad = math.radians(deg)
            p.box((cx + math.sin(rad) * radius * 0.68, cy - 0.11, cz + math.cos(rad) * radius * 0.68), (0.06, 0.03, 0.06), 'Cast iron')
        p.box((cx + radius * 0.20, cy - 0.12, cz + radius * 0.18), (radius * 0.54, 0.04, 0.05), 'Cast iron', (0.0, -0.52, 0.0))
        p.box((cx - radius * 0.10, cy - 0.12, cz + radius * 0.22), (0.05, 0.04, radius * 0.60), 'Cast iron', (0.0, 0.28, 0.0))
    elif normal_axis == '-X':
        p.tube((cx, cy, cz), (cx - 0.07, cy, cz), radius, radius, 'Cast iron', 8, False)
        p.tube((cx - 0.06, cy, cz), (cx - 0.10, cy, cz), radius * 0.84, radius * 0.84, 'Ivory marking', 8, False)
        p.box((cx - 0.12, cy + radius * 0.18, cz + radius * 0.16), (0.04, radius * 0.54, 0.05), 'Cast iron', (0.55, 0.0, 0.0))
        p.box((cx - 0.12, cy - radius * 0.08, cz + radius * 0.22), (0.04, 0.05, radius * 0.58), 'Cast iron', (-0.25, 0.0, 0.0))


def build_church(coll, x, y, yaw_deg):
    w, d, h = 12.6, 7.0, 5.8
    p = Part()
    # Nave & stone plinth
    p.box((1.2, 0.0, h / 2.0 - 0.05), (w - 2.8, d, h + 0.10), 'Pale stone')
    p.box((1.2, 0.0, 0.34), (w - 2.55, d + 0.24, 0.72), 'Grey stone')
    # East polygonal stone apse extension with sloped slate cap
    p.tube((6.05, 0.0, 0.0), (6.05, 0.0, h - 0.65), 2.45, 2.38, 'Pale stone', 6, False)
    p.tube((6.05, 0.0, h - 0.65), (6.05, 0.0, h + 1.15), 2.65, 0.25, 'Slate dark', 6, False)
    # Stepped buttresses with sloped weatherings along north/south walls
    for bx in (-2.6, 0.8, 4.2):
        for sy in (-1, 1):
            p.box((bx, sy * (d / 2.0 + 0.28), 1.45), (0.68, 0.56, 2.95), 'Grey stone')
            p.box((bx, sy * (d / 2.0 + 0.20), 3.85), (0.56, 0.40, 2.20), 'Pale stone')
            p.box((bx, sy * (d / 2.0 + 0.24), 5.05), (0.62, 0.48, 0.18), 'Chalk mortar', (-sy * 0.38, 0.0, 0.0))
    # Tall gothic lancet windows with pointed arch hoods & tracery mullions
    for bx in (-0.9, 2.5):
        for sy in (-1, 1):
            wy = sy * (d / 2.0 + 0.05)
            p.box((bx, wy, 3.05), (0.94, 0.10, 2.35), 'Periscope glass')
            p.box((bx, wy + sy * 0.04, 3.05), (0.08, 0.08, 2.35), 'Pale stone')
            p.box((bx, wy + sy * 0.04, 3.15), (0.94, 0.08, 0.08), 'Pale stone')
            p.box((bx, wy + sy * 0.05, 1.82), (1.18, 0.20, 0.14), 'Grey stone')
            for sx in (-1, 1):
                p.box((bx + sx * 0.52, wy + sy * 0.04, 3.05), (0.14, 0.16, 2.40), 'Grey stone')
                p.box((bx + sx * 0.28, wy + sy * 0.05, 4.42), (0.64, 0.18, 0.15), 'Grey stone', (0.0, sx * 0.68, 0.0))
    # Nave roof with projecting eaves & exposed timber rafters
    ridge_z = h + 0.82 * (d / 2.0)
    half_d = d / 2.0 + 0.42
    slope_len = math.hypot(half_d, 0.82 * half_d)
    ang = math.atan(0.82)
    for sy in (-1, 1):
        p.box((1.2, sy * half_d * 0.5, ridge_z - 0.82 * half_d * 0.5 + 0.05),
              (w - 2.1, slope_len, 0.16), 'Slate dark', (-sy * ang, 0.0, 0.0))
        for k in range(8):
            rx = -3.2 + 9.0 * k / 7.0
            p.box((rx, sy * (d / 2.0 + 0.22), h - 0.14), (0.10, 0.52, 0.12), 'Creosote', (-sy * ang, 0.0, 0.0))
    p.box((1.2, 0.0, ridge_z + 0.09), (w - 2.05, 0.28, 0.20), 'Dark stone')
    p.rings([[(gx, -d / 2.0, h - 0.03), (gx, d / 2.0, h - 0.03), (gx, 0.0, ridge_z)] for gx in (-3.7, 6.1)], 'Pale stone')

    # Bell tower at west end (-X), total height ~14.6 m
    tx = -4.2
    tw, th = 4.2, 10.6
    p.box((tx, 0.0, th / 2.0 - 0.05), (tw, tw, th + 0.10), 'Pale stone')
    p.box((tx, 0.0, 0.42), (tw + 0.28, tw + 0.28, 0.88), 'Grey stone')
    # Stone stringcourse belts dividing tower stages
    for cz in (4.2, 7.2, th - 0.15):
        p.box((tx, 0.0, cz), (tw + 0.24, tw + 0.24, 0.20), 'Grey stone')
    # Recessed gothic south portal + stone archivolt + rose window above
    p.box((tx, -tw / 2.0 - 0.05, 1.38), (1.56, 0.14, 2.72), 'Creosote')
    for sx in (-1, 1):
        p.box((tx + sx * 0.86, -tw / 2.0 - 0.10, 1.40), (0.24, 0.24, 2.80), 'Grey stone')
        p.box((tx + sx * 0.46, -tw / 2.0 - 0.12, 3.02), (1.02, 0.26, 0.20), 'Grey stone', (0.0, sx * 0.62, 0.0))
    p.box((tx, -tw / 2.0 - 0.34, 0.16), (2.20, 0.65, 0.32), 'Grey stone')
    # Rose window medallion on south & west faces
    p.tube((tx, -tw / 2.0 - 0.02, 5.25), (tx, -tw / 2.0 - 0.12, 5.25), 0.72, 0.72, 'Grey stone', 8, False)
    p.tube((tx, -tw / 2.0 - 0.06, 5.25), (tx, -tw / 2.0 - 0.14, 5.25), 0.56, 0.56, 'Periscope glass', 8, False)
    # Church tower clock faces (south facing North Ave and west)
    _add_clock_face(p, (tx, -tw / 2.0 - 0.02, 6.35), '-Y', radius=0.56)
    _add_clock_face(p, (tx - tw / 2.0 - 0.02, 0.0, 6.35), '-X', radius=0.56)
    # Louvered twin belfry openings with pointed stone hoods
    for face in range(4):
        for sl in (-0.42, 0.42):
            if face < 2:
                fy = (face * 2 - 1) * (tw / 2.0 + 0.04)
                p.box((tx + sl, fy, 8.75), (0.48, 0.10, 1.85), 'Creosote')
                p.box((tx + sl, fy + (face * 2 - 1) * 0.04, 9.75), (0.64, 0.16, 0.14), 'Grey stone')
            else:
                fx = tx + ((face - 2) * 2 - 1) * (tw / 2.0 + 0.04)
                p.box((fx, sl, 8.75), (0.10, 0.48, 1.85), 'Creosote')
                p.box((fx + ((face - 2) * 2 - 1) * 0.04, sl, 9.75), (0.16, 0.64, 0.14), 'Grey stone')
    # Pyramidal slate spire + wrought-iron cross
    spire_h = 3.9
    p.rings([
        [(tx - tw / 2.0 - 0.22, -tw / 2.0 - 0.22, th), (tx + tw / 2.0 + 0.22, -tw / 2.0 - 0.22, th),
         (tx + tw / 2.0 + 0.22, tw / 2.0 + 0.22, th), (tx - tw / 2.0 - 0.22, tw / 2.0 + 0.22, th)],
        [(tx - 0.11, -0.11, th + spire_h), (tx + 0.11, -0.11, th + spire_h),
         (tx + 0.11, 0.11, th + spire_h), (tx - 0.11, 0.11, th + spire_h)],
    ], 'Slate blue')
    p.box((tx, 0.0, th + spire_h + 0.42), (0.11, 0.11, 0.86), 'Cast iron')
    p.box((tx, 0.0, th + spire_h + 0.56), (0.56, 0.09, 0.09), 'Cast iron')

    obj = p.finish('Town Church', coll)
    obj.location = (x, y, town_elevation(x, y) - 0.08)
    obj.rotation_euler.z = math.radians(yaw_deg)
    obj['plot'] = [w, d]
    obj['ruined'] = False
    obj['kind'] = 'church'
    return obj


def build_town_hall(coll, x, y, yaw_deg):
    w, d, h = 13.6, 6.8, 6.2
    p = Part()
    p.box((0.0, 0.0, h / 2.0 - 0.05), (w, d, h + 0.10), 'Limewash')
    p.box((0.0, 0.0, 0.36), (w + 0.22, d + 0.22, 0.74), 'Grey stone')
    p.box((0.0, 0.0, 3.22), (w + 0.18, d + 0.18, 0.18), 'Pale stone')
    # Corner quoins
    for sx in (-1, 1):
        for sy in (-1, 1):
            for k in range(int(h / 0.65)):
                p.box((sx * (w / 2.0 - 0.08), sy * (d / 2.0 - 0.08), 0.78 + k * 0.65), (0.42, 0.42, 0.34), 'Pale stone')
    _add_plaster_patches(p, w, d, h, seed=707)

    # Grand classical stone portico & steps facing the square (+Y)
    p.box((0.0, d / 2.0 + 0.62, 0.18), (4.6, 1.35, 0.36), 'Grey stone')
    p.box((0.0, d / 2.0 + 0.42, 0.44), (4.0, 0.95, 0.24), 'Pale stone')
    # 4 classical stone portico columns
    for cx in (-1.65, -0.78, 0.78, 1.65):
        p.box((cx, d / 2.0 + 0.68, 1.72), (0.28, 0.28, 2.38), 'Pale stone')
        p.box((cx, d / 2.0 + 0.68, 2.94), (0.38, 0.38, 0.14), 'Chalk mortar')
    # Entablature & triangular portico pediment
    p.box((0.0, d / 2.0 + 0.44, 3.16), (4.2, 0.88, 0.34), 'Pale stone')
    for sx in (-1, 1):
        p.box((sx * 1.05, d / 2.0 + 0.48, 3.66), (2.25, 0.84, 0.14), 'Grey stone', (0.0, sx * 0.32, 0.0))
    # Recessed grand timber double door + fanlight
    p.box((0.0, d / 2.0 + 0.05, 1.40), (1.78, 0.14, 2.15), 'Creosote')
    p.box((0.0, d / 2.0 + 0.07, 2.66), (1.72, 0.10, 0.40), 'Periscope glass')
    p.box((0.0, d / 2.0 + 0.09, 2.46), (1.82, 0.08, 0.08), 'Ivory marking')
    p.box((0.0, d / 2.0 + 0.09, 1.40), (0.08, 0.08, 2.15), 'Aged brass')

    # Ornate clock pediment & cupola pinnacle on front roof edge (+Y)
    p.box((0.0, d / 2.0 + 0.10, h + 0.85), (2.75, 0.42, 1.78), 'Pale stone')
    p.box((0.0, d / 2.0 + 0.12, h + 1.80), (2.98, 0.52, 0.18), 'Grey stone')
    for sx in (-1, 1):
        p.box((sx * 0.72, d / 2.0 + 0.12, h + 2.18), (1.58, 0.50, 0.14), 'Grey stone', (0.0, sx * 0.42, 0.0))
    _add_clock_face(p, (0.0, d / 2.0 + 0.30, h + 0.92), '+Y', radius=0.54)
    # Small slate bell-turret cupola & flagpole atop ridge
    p.box((0.0, 0.0, h + d * 0.34 + 0.55), (1.25, 1.25, 1.10), 'Pale stone')
    p.tube((0.0, 0.0, h + d * 0.34 + 1.08), (0.0, 0.0, h + d * 0.34 + 2.25), 0.95, 0.08, 'Slate dark', 6, False)
    p.tube((0.0, 0.0, h + d * 0.34 + 2.20), (0.0, 0.0, h + d * 0.34 + 3.15), 0.03, 0.02, 'Cast iron', 5, False)

    _windows_band(p, w, d, (1.88, 4.48), shutter_mat='Slate blue')
    _roof_slabs(p, w, d, h, 0.68, 'Slate grey', gable_mat='Limewash', dormers=2, back_dormer=False)
    for ux in (-w * 0.30, w * 0.30):
        _add_dormer(p, ux, 1, d, h, 0.68, 'Limewash', 'Slate grey')
    for cx in (-w * 0.34, w * 0.34):
        _add_chimney(p, cx, 0.0, h + d * 0.30, 1.45, 0.80, 0.80, pots=2)

    obj = p.finish('Town Hall', coll)
    obj.location = (x, y, town_elevation(x, y) - 0.08)
    obj.rotation_euler.z = math.radians(yaw_deg)
    obj['plot'] = [w, d]
    obj['ruined'] = False
    obj['kind'] = 'hall'
    return obj


def build_fountain(coll, x, y):
    p = Part()
    # Stepped octagonal apron + molded stone basin rim
    p.tube((0.0, 0.0, -0.04), (0.0, 0.0, 0.14), 2.30, 2.26, 'Grey stone', 8, False)
    p.tube((0.0, 0.0, 0.14), (0.0, 0.0, 0.64), 2.16, 2.08, 'Grey stone', 8, False)
    p.tube((0.0, 0.0, 0.64), (0.0, 0.0, 0.76), 2.26, 2.20, 'Pale stone', 8, False)
    # Shimmering dark-teal water surface disc nestled inside basin
    p.tube((0.0, 0.0, 0.50), (0.0, 0.0, 0.58), 1.94, 1.94, 'Water', 8, False)
    # Central stepped memorial plinth, brass water spouts & tapered obelisk
    p.tube((0.0, 0.0, 0.54), (0.0, 0.0, 0.88), 0.92, 0.78, 'Grey stone', 8, False)
    p.box((0.0, 0.0, 1.44), (1.16, 1.16, 1.18), 'Pale stone')
    p.box((0.0, 0.0, 2.06), (1.30, 1.30, 0.14), 'Grey stone')
    # Four bronze memorial plaques + brass fountain spout pipes
    for ang_deg in (0, 90, 180, 270):
        rad = math.radians(ang_deg)
        dx, dy = math.cos(rad), math.sin(rad)
        p.box((dx * 0.60, dy * 0.60, 1.46), (0.06 if abs(dx) > 0.5 else 0.68, 0.68 if abs(dx) > 0.5 else 0.06, 0.58), 'Aged brass')
        p.tube((dx * 0.74, dy * 0.74, 0.84), (dx * 1.06, dy * 1.06, 0.74), 0.04, 0.025, 'Aged brass', 5, False)
    # Tapered stone obelisk + carved cap finial
    p.rings([
        [(-0.46, -0.46, 2.12), (0.46, -0.46, 2.12), (0.46, 0.46, 2.12), (-0.46, 0.46, 2.12)],
        [(-0.18, -0.18, 3.48), (0.18, -0.18, 3.48), (0.18, 0.18, 3.48), (-0.18, 0.18, 3.48)],
        [(-0.02, -0.02, 3.82), (0.02, -0.02, 3.82), (0.02, 0.02, 3.82), (-0.02, 0.02, 3.82)],
    ], 'Chalk mortar')
    obj = p.finish('Town Square Memorial', coll)
    obj.location = (x, y, town_elevation(x, y) - 0.04)
    obj['plot'] = [3.8, 3.8]
    obj['ruined'] = False
    obj['kind'] = 'monument'
    return obj


def build_ruin_lite(coll, name, x, y, w, d, yaw_deg, tall, seed):
    rng = random.Random(seed)
    p = Part()
    stone = ('Grey stone', 'Pale stone', 'Dark stone', 'Chalk mortar')
    h = 3.45 if tall else 2.25
    course = 0.34
    for wall in range(4):
        length = w if wall < 2 else d
        rows = math.ceil((h + 1.1) / course)
        for j in range(rows):
            z = (j + 0.5) * course
            segs = 5
            seg_len = length / segs
            for k in range(segs):
                u = -length / 2.0 + (k + 0.5) * seg_len
                if wall == 0:
                    top = max(0.55, h - max(0.0, u + w * 0.1) * 0.75)
                    gap = -w * 0.28 < u < -w * 0.06 and z < 1.95
                elif wall == 1:
                    top = h * 0.85 - max(0.0, u - w * 0.05) * 0.55
                    gap = abs(u + w * 0.18) < 0.55 and 0.9 < z < 2.15
                elif wall == 2:
                    top = h + (1.0 - abs(u) / (d / 2.0)) * (1.2 if tall else 0.65)
                    gap = abs(u) < 0.45 and h - 0.95 < z < h - 0.15
                else:
                    top = 0.48 + 0.45 * (1.0 + math.sin(u * 1.6))
                    gap = False
                if gap or z > top + 0.15 * math.sin(3.5 * u + wall):
                    continue
                loc = (u, (wall - 0.5) * d, z) if wall < 2 else ((wall - 2.5) * w, u, z)
                rot = (0.0, 0.0, 0.0 if wall < 2 else math.pi / 2.0)
                p.box(loc, (seg_len - 0.03, 0.42, course - 0.02), rng.choice(stone), rot)
    if tall:
        # Charred exposed floor joists & broken slanted roof rafters
        for i in (-1, 0, 1):
            bx = i * w * 0.24
            p.box((bx, 0.0, h), (0.16, d * 0.95, 0.16), 'Creosote')
        for sy in (-1, 1):
            p.box((-w * 0.34, sy * d * 0.22, h + 0.62), (0.14, d * 0.58, 0.14), 'Creosote', (-sy * 0.55, 0.15, 0.0))
        # Shelled brick chimney stump on intact west gable
        p.box((-w * 0.46, 0.35, h + 0.95), (0.68, 0.68, 1.35), 'Old brick')
    for _ in range(20):
        rx = rng.uniform(-w * 0.25, w * 0.45)
        ry = rng.uniform(-d * 0.45, d * 0.45)
        r = rng.uniform(0.14, 0.34)
        p.box((rx, ry, r * 0.42), (r * 1.7, r, r * 0.8), rng.choice(stone + ('Old brick', 'Slate dark', 'Creosote')),
              (rng.uniform(-0.3, 0.3), rng.uniform(-0.25, 0.25), rng.uniform(0.0, math.pi)))
    obj = p.finish(name, coll)
    obj.location = (x, y, town_elevation(x, y) - 0.06)
    obj.rotation_euler.z = math.radians(yaw_deg)
    obj['plot'] = [w, d]
    obj['ruined'] = True
    obj['kind'] = 'ruin'
    return obj


def build_courtyard_walls(coll):
    """Low stone garden/churchyard walls with piers, clear of all roads and buildings."""
    p = Part()
    stone = ('Grey stone', 'Pale stone', 'Dark stone')
    walls = [
        # Churchyard flank walls (north of North Ave)
        (-7.5, 51.0, 0.5, 9.0, 1.22, 0.0),
        (16.5, 51.0, 0.5, 9.0, 1.22, 0.0),
        # West & East orchard-edge stone walls
        (-54.0, 22.0, 11.0, 0.48, 1.18, 0.0),
        (58.0, 22.0, 10.0, 0.48, 1.18, 0.0),
        (-54.0, -21.0, 11.0, 0.48, 1.18, 0.0),
        (58.0, -20.0, 10.0, 0.48, 1.18, 0.0),
        # Town square low corner parapets
        (-22.5, -24.5, 5.5, 0.48, 1.15, 0.0),
        (24.5, -24.5, 5.5, 0.48, 1.15, 0.0),
    ]
    rng = random.Random(905)
    for x, y, sx, sy, h, yaw in walls:
        z = town_elevation(x, y)
        p.box((x, y, z + h * 0.5 - 0.04), (sx, sy, h), rng.choice(stone), (0.0, 0.0, yaw))
        p.box((x, y, z + h - 0.02), (sx + 0.12, sy + 0.12, 0.13), 'Chalk mortar', (0.0, 0.0, yaw))
        # End stone gate piers
        for end in (-1, 1):
            px = x + (end * (sx * 0.5) if sx >= sy else 0.0)
            py = y + (end * (sy * 0.5) if sy > sx else 0.0)
            pz = town_elevation(px, py)
            p.box((px, py, pz + h * 0.55), (0.64, 0.64, h + 0.24), 'Pale stone')
            p.box((px, py, pz + h + 0.22), (0.76, 0.76, 0.14), 'Chalk mortar')
    return p.finish('Town Courtyard Walls', coll)


def build_sidewalks_and_curbs(coll):
    """Low (~0.14 m) raised stone sidewalks & granite curbs strictly outside drivable roads."""
    p = Part()
    # (x0, x1, y0, y1, curb_edge) where curb_edge in ('N','S','E','W') faces the street
    strips = [
        # Town Square perimeter sidewalks (leaves South Ave y=-40 & South Conn x=2.0 >= 11 m clear)
        (-22.5, -4.5, -26.2, -23.0, 'S'),
        (8.5, 25.5, -26.2, -23.0, 'S'),
        (-22.5, 25.5, -52.0, -47.6, 'N'),
        (-23.6, -19.2, -34.6, -24.5, 'E'),
        (-23.6, -19.2, -51.2, -45.4, 'E'),
        (21.0, 26.0, -34.6, -24.5, 'W'),
        (21.0, 26.0, -51.2, -45.4, 'W'),
        # North Ring Ave (y=42) sidewalks (leaves y in [37.3, 46.7] = 9.4 m clear!)
        (-33.5, -8.5, 46.8, 49.6, 'S'),
        (-3.5, 13.5, 46.8, 50.2, 'S'),
        (18.0, 35.5, 46.8, 49.6, 'S'),
        (-21.5, -6.5, 33.0, 37.2, 'N'),
        (19.5, 35.0, 33.0, 37.2, 'N'),
        # West Town Street (x=-42) & East Town Street (x=46) sidewalks (>= 9.8 m clear!)
        (-51.8, -47.2, 24.0, 35.8, 'E'),
        (-51.8, -47.2, -4.8, 5.8, 'E'),
        (-51.8, -47.2, -34.8, -23.2, 'E'),
        (51.0, 56.2, 24.0, 35.8, 'W'),
        (51.0, 56.2, -3.8, 6.8, 'W'),
        (51.0, 56.2, -34.8, -23.2, 'W'),
    ]
    curb_w = 0.34
    for x0, x1, y0, y1, edge in strips:
        dx, dy = x1 - x0, y1 - y0
        along_x = dx >= dy
        length = dx if along_x else dy
        segs = max(1, int(round(length / 4.5)))
        for k in range(segs):
            t0, t1 = k / segs, (k + 1) / segs
            sx0 = x0 + dx * t0 if along_x else x0
            sx1 = x0 + dx * t1 if along_x else x1
            sy0 = y0 if along_x else y0 + dy * t0
            sy1 = y1 if along_x else y0 + dy * t1
            cx, cy = (sx0 + sx1) * 0.5, (sy0 + sy1) * 0.5
            z = town_elevation(cx, cy)
            # Flagstone walkway slab (height 0.13 m above terrain, sunk 0.14 m so slopes never expose gaps)
            p.box((cx, cy, z - 0.005), (sx1 - sx0 - 0.03, sy1 - sy0 - 0.03, 0.27), 'Curb stone')
            # Slightly proud lighter granite curb stone along the road edge (height 0.14 m)
            if edge == 'S':
                p.box((cx, sy0 + curb_w * 0.5, z + 0.005), (sx1 - sx0 - 0.02, curb_w, 0.27), 'Pale stone')
            elif edge == 'N':
                p.box((cx, sy1 - curb_w * 0.5, z + 0.005), (sx1 - sx0 - 0.02, curb_w, 0.27), 'Pale stone')
            elif edge == 'E':
                p.box((sx1 - curb_w * 0.5, cy, z + 0.005), (curb_w, sy1 - sy0 - 0.02, 0.27), 'Pale stone')
            elif edge == 'W':
                p.box((sx0 + curb_w * 0.5, cy, z + 0.005), (curb_w, sy1 - sy0 - 0.02, 0.27), 'Pale stone')
    return p.finish('Town Sidewalks and Curbs', coll)


def _create_streetlamp_mesh():
    """Cast-iron vintage Normandy streetlamp with hexagonal lantern head (~3.9 m)."""
    p = Part()
    p.tube((0.0, 0.0, -0.06), (0.0, 0.0, 0.55), 0.16, 0.11, 'Cast iron', 6, False)
    p.tube((0.0, 0.0, 0.55), (0.0, 0.0, 0.72), 0.13, 0.08, 'Cast iron', 6, False)
    p.tube((0.0, 0.0, 0.70), (0.0, 0.0, 3.25), 0.072, 0.048, 'Cast iron', 6, False)
    # Ladder rest crossbar near top
    p.box((0.0, 0.0, 2.92), (0.52, 0.045, 0.045), 'Cast iron')
    # Lantern base, warm glass panes & tiered iron cap
    p.tube((0.0, 0.0, 3.22), (0.0, 0.0, 3.34), 0.08, 0.17, 'Cast iron', 6, False)
    p.tube((0.0, 0.0, 3.34), (0.0, 0.0, 3.74), 0.15, 0.20, 'Warm glow', 6, False)
    for k in range(3):
        ang = math.pi * k / 3.0
        p.box((0.0, 0.0, 3.54), (0.37, 0.025, 0.42), 'Cast iron', (0.0, 0.0, ang))
    p.tube((0.0, 0.0, 3.74), (0.0, 0.0, 3.94), 0.24, 0.05, 'Cast iron', 6, False)
    p.tube((0.0, 0.0, 3.94), (0.0, 0.0, 4.06), 0.035, 0.015, 'Cast iron', 5, False)
    return _part_to_mesh(p, 'Prop · Cast Iron Streetlamp')


def _create_bollard_mesh():
    """Chamfered Normandy granite plaza bollard (~0.80 m)."""
    p = Part()
    p.tube((0.0, 0.0, -0.05), (0.0, 0.0, 0.18), 0.19, 0.17, 'Grey stone', 6, False)
    p.tube((0.0, 0.0, 0.18), (0.0, 0.0, 0.70), 0.15, 0.13, 'Pale stone', 6, False)
    p.tube((0.0, 0.0, 0.70), (0.0, 0.0, 0.82), 0.13, 0.05, 'Pale stone', 6, False)
    return _part_to_mesh(p, 'Prop · Stone Bollard')


def _create_sandbag_arc_mesh():
    """Curved 3-course sandbag defensive emplacement (~2.6 m wide, ~0.95 m high)."""
    p = Part()
    rng = random.Random(4406)
    radius = 1.45
    for row in range(3):
        z = 0.13 + row * 0.24
        count = 6 - (row % 2)
        span = 1.45 - row * 0.08
        for k in range(count):
            t = -0.5 + (k + 0.5) / count
            ang = t * span
            bx = math.sin(ang) * radius
            by = math.cos(ang) * radius - radius * 0.65
            bw = rng.uniform(0.56, 0.64)
            bd = rng.uniform(0.32, 0.37)
            bh = rng.uniform(0.22, 0.26)
            p.box((bx, by, z), (bw, bd, bh), 'Sandbag', (rng.uniform(-0.05, 0.05), rng.uniform(-0.04, 0.04), -ang))
    # Rear timber duckboard firing step
    p.box((0.0, -0.42, 0.06), (1.35, 0.45, 0.08), 'Timber')
    return _part_to_mesh(p, 'Prop · Sandbag Emplacement')


def _create_hedgehog_mesh():
    """Steel Czech hedgehog anti-tank obstacle (3 crossed riveted girders, ~1.25 m)."""
    p = Part()
    length = 1.65
    girders = [
        (0.58, 0.48, 0.25),
        (-0.56, 0.52, -0.35),
        (0.08, -0.68, 0.62),
    ]
    for rot in girders:
        p.box((0.0, 0.0, 0.62), (length, 0.13, 0.13), 'Rust steel', rot)
        p.box((0.0, 0.0, 0.62), (length * 0.98, 0.16, 0.045), 'Cast iron', rot)
    # Center gusset plate
    p.box((0.0, 0.0, 0.62), (0.28, 0.28, 0.24), 'Cast iron')
    return _part_to_mesh(p, 'Prop · Czech Hedgehog')


def _create_market_stall_mesh(name, awning_mat):
    """Wooden Normandy market stall with plank counter, produce crates & striped canvas canopy."""
    p = Part()
    w, d = 2.65, 1.45
    # Four corner timber posts
    for sx in (-1, 1):
        p.box((sx * (w * 0.47), -d * 0.44, 1.24), (0.09, 0.09, 2.52), 'Timber')
        p.box((sx * (w * 0.47), d * 0.44, 1.08), (0.09, 0.09, 2.20), 'Timber')
    # Plank sales counter & apron
    p.box((0.0, 0.0, 0.86), (w - 0.06, d * 0.78, 0.09), 'Pale timber')
    p.box((0.0, -d * 0.36, 0.44), (w - 0.12, 0.07, 0.76), 'Timber')
    # Produce crates on counter
    p.box((-0.68, -0.05, 1.04), (0.56, 0.44, 0.28), 'Pale timber', (0.0, 0.0, 0.14))
    p.box((0.05, 0.04, 1.04), (0.52, 0.42, 0.26), 'Timber', (0.0, 0.0, -0.08))
    p.box((0.72, -0.02, 1.06), (0.48, 0.42, 0.30), 'Pale timber', (0.0, 0.0, 0.06))
    # Striped canvas canopy roof sloped gently back
    n_stripes = 5
    sw = (w + 0.30) / n_stripes
    for k in range(n_stripes):
        sx = -(w + 0.30) * 0.5 + (k + 0.5) * sw
        smat = awning_mat if k % 2 == 0 else 'Awning cream'
        p.box((sx, 0.0, 2.34), (sw - 0.005, d + 0.36, 0.06), smat, (-0.21, 0.0, 0.0))
        p.box((sx, -d * 0.5 - 0.17, 2.38), (sw - 0.005, 0.04, 0.20), smat)
    return _part_to_mesh(p, name)


def _create_crate_stack_mesh():
    """Cluster of military supply crates and 200L fuel drums."""
    p = Part()
    # Bottom crates
    p.box((-0.42, -0.18, 0.34), (0.94, 0.62, 0.68), 'Timber', (0.0, 0.0, 0.08))
    p.box((-0.42, -0.18, 0.34), (0.98, 0.66, 0.10), 'Creosote', (0.0, 0.0, 0.08))
    p.box((0.46, 0.18, 0.28), (0.72, 0.56, 0.56), 'Pale timber', (0.0, 0.0, -0.22))
    # Stacked upper ammo crate
    p.box((-0.34, -0.14, 0.88), (0.68, 0.44, 0.42), 'Pale timber', (0.0, 0.0, -0.18))
    # Two ribbed fuel drums
    for dx, dy, dmat in ((0.52, -0.52, 'Olive enamel'), (-0.08, 0.54, 'Rust steel')):
        p.tube((dx, dy, 0.0), (dx, dy, 0.88), 0.29, 0.29, dmat, 8, False)
        for hz in (0.28, 0.60):
            p.tube((dx, dy, hz), (dx, dy, hz + 0.045), 0.31, 0.31, 'Cast iron', 8, False)
    return _part_to_mesh(p, 'Prop · Crates and Fuel Drums')


def _create_barrel_cluster_mesh():
    """Normandy oak cider barrels with iron hoops (two standing, one cradled)."""
    p = Part()
    for bx, by in ((-0.36, -0.18), (0.38, -0.10)):
        p.tube((bx, by, 0.0), (bx, by, 0.46), 0.26, 0.31, 'Timber', 8, False)
        p.tube((bx, by, 0.46), (bx, by, 0.92), 0.31, 0.26, 'Timber', 8, False)
        for hz, hr in ((0.16, 0.285), (0.44, 0.32), (0.74, 0.285)):
            p.tube((bx, by, hz), (bx, by, hz + 0.04), hr, hr, 'Rust steel', 8, False)
    # Third barrel resting horizontally on timber chocks
    p.box((0.02, 0.48, 0.08), (0.76, 0.14, 0.16), 'Creosote')
    p.tube((-0.42, 0.48, 0.36), (0.02, 0.48, 0.36), 0.25, 0.30, 'Timber', 8, False)
    p.tube((0.02, 0.48, 0.36), (0.46, 0.48, 0.36), 0.30, 0.25, 'Timber', 8, False)
    return _part_to_mesh(p, 'Prop · Cider Barrels')


def _create_shrub_mesh(name, seed):
    """Low Normandy hawthorn/hedge shrub cluster (6-8 faceted leaf clumps + woody stems)."""
    rng = random.Random(seed)
    random.seed(seed)
    p = Part()
    mats = ('Leaf shadow', 'Leaf olive', 'Leaf sage', 'Leaf light')
    for i in range(4):
        ang = math.tau * (i + rng.uniform(-0.2, 0.2)) / 4.0
        p.tube((0.0, 0.0, -0.04), (math.cos(ang) * 0.42, math.sin(ang) * 0.42, rng.uniform(0.32, 0.56)), 0.055, 0.025, 'Twig', 5, False)
    for i in range(7):
        ang = math.tau * (i + rng.uniform(-0.2, 0.2)) / 7.0
        dist = rng.uniform(0.08, 0.62) if i > 0 else 0.0
        cz = rng.uniform(0.32, 0.72) if i > 0 else rng.uniform(0.54, 0.82)
        rx = rng.uniform(0.36, 0.62)
        ry = rng.uniform(0.34, 0.58)
        rz = rng.uniform(0.28, 0.46)
        p.oval((math.cos(ang) * dist, math.sin(ang) * dist, cz), (rx, ry, rz), mats[i % len(mats)], 5, 2, 0.28, False)
    return _part_to_mesh(p, name)


def _create_grass_tuft_mesh(name, seed):
    """Lightweight verge grass & dry seed tuft patch (named with 'grasses' for fineDetail)."""
    rng = random.Random(seed)
    p = Part()
    mats = ('Grass', 'Leaf olive', 'Straw', 'Dry seed')
    for _ in range(9):
        gx = rng.uniform(-0.68, 0.68)
        gy = rng.uniform(-0.68, 0.68)
        gh = rng.uniform(0.26, 0.52)
        yaw = rng.uniform(0.0, math.tau)
        tilt = rng.uniform(0.14, 0.36)
        p.box((gx, gy, gh * 0.45), (0.09, 0.025, gh), rng.choice(mats), (tilt, 0.0, yaw))
    return _part_to_mesh(p, name)


def _is_prop_safe(x, y, buildings=(), pad=0.75, allow_plaza_margin=False):
    """Verify a street prop never enters inner orchard, road lanes, brick sites, spawns, or buildings."""
    if abs(x) < 39.5 and abs(y) < 17.5:
        return False
    if abs(x) > FIELD_X - 4.0 or abs(y) > FIELD_Y - 4.0:
        return False
    for bx, by in TOWN_BRICKS:
        if math.hypot(x - bx, y - by) < 2.5:
            return False
    for b_x, b_y, bw, bd, yaw in buildings:
        dx, dy = x - b_x, y - b_y
        c, s = math.cos(-yaw), math.sin(-yaw)
        lx, ly = c * dx - s * dy, s * dx + c * dy
        if abs(lx) < bw * 0.5 + pad and abs(ly) < bd * 0.5 + pad:
            return False
    # Never encroach on staging spawn runways (x around +-78)
    if abs(x) >= 65.0 and town_road_distance(x, y) < 6.2:
        return False
    if allow_plaza_margin:
        # Keep South Ave (y=-40), South Conn (x=2.0), and Fountain (1.5,-37) wide open
        if abs(y - SOUTH_AVE_Y) < 4.8 and -24.5 < x < 26.5:
            return False
        if abs(x - SOUTH_CONN_X) < 5.0 and -34.0 < y < -17.0:
            return False
        if math.hypot(x - 1.5, y + 37.0) < 5.2:
            return False
        return True
    return town_road_distance(x, y) >= 4.7


def _place_instances(coll, prefix, mesh, placements, buildings=(), pad=0.75, z_offset=-0.03, allow_plaza_margin=False):
    """Instantiate a shared mesh at verified placements sitting flush on terrain."""
    count = 0
    for idx, item in enumerate(placements):
        if len(item) == 3:
            x, y, yaw_deg = item
            sc = 1.0
        else:
            x, y, yaw_deg, sc = item
        if not _is_prop_safe(x, y, buildings=buildings, pad=pad, allow_plaza_margin=allow_plaza_margin):
            continue
        obj = bpy.data.objects.new(f'{prefix} {idx:02d}', mesh)
        coll.objects.link(obj)
        obj.location = (x, y, town_elevation(x, y) + z_offset)
        obj.rotation_euler.z = math.radians(yaw_deg)
        if sc != 1.0:
            obj.scale = (sc, sc, sc)
        count += 1
    return count


def build_street_props(coll):
    """Populate instanced Normandy streetlamps, bollards, defenses, stalls, crates & verges."""
    buildings = [
        (o.location.x, o.location.y, float(o['plot'][0]), float(o['plot'][1]), float(o.rotation_euler.z))
        for o in coll.objects if 'plot' in o
    ]
    lamp_mesh = _create_streetlamp_mesh()
    bollard_mesh = _create_bollard_mesh()
    sandbag_mesh = _create_sandbag_arc_mesh()
    hedgehog_mesh = _create_hedgehog_mesh()
    stall_red = _create_market_stall_mesh('Prop · Market Stall Red', 'Awning red')
    stall_green = _create_market_stall_mesh('Prop · Market Stall Green', 'Awning green')
    crate_mesh = _create_crate_stack_mesh()
    barrel_mesh = _create_barrel_cluster_mesh()
    shrub_a = _create_shrub_mesh('Prop · Hawthorn Shrub A', 601)
    shrub_b = _create_shrub_mesh('Prop · Hawthorn Shrub B', 602)
    grass_a = _create_grass_tuft_mesh('Prop · Verge Grasses A', 701)
    grass_b = _create_grass_tuft_mesh('Prop · Verge Grasses B', 702)

    # 1. Cast-iron vintage streetlamps along Town Square, North Ave & West/East streets
    lamp_sites = [
        # Town Square perimeter sidewalks (framing corners & Town Hall)
        (-19.8, -26.0, 0.0), (-5.2, -26.0, 0.0), (9.2, -26.0, 0.0), (21.6, -26.0, 0.0),
        (-19.8, -48.0, 0.0), (-6.5, -48.0, 0.0), (9.5, -48.0, 0.0), (21.6, -48.0, 0.0),
        # North Ring Ave sidewalks (Church forecourt & avenue fronts)
        (-28.0, 47.4, 0.0), (-11.0, 47.4, 0.0), (-2.5, 47.4, 0.0), (11.5, 47.4, 0.0), (26.5, 47.4, 0.0),
        (-15.5, 36.6, 0.0), (27.5, 36.6, 0.0),
        # West & East Town Streets
        (-47.8, 30.0, 0.0), (-47.8, -28.0, 0.0),
        (51.6, 30.0, 0.0), (51.6, -28.0, 0.0),
    ]
    _place_instances(coll, 'Streetlamp', lamp_mesh, lamp_sites, buildings, pad=0.65, z_offset=0.10, allow_plaza_margin=True)

    # 2. Stone corner bollards around Town Square perimeter curbs
    bollard_sites = [
        (-19.5, -26.4, 0.0), (-12.5, -26.4, 0.0), (-5.8, -26.4, 0.0),
        (9.8, -26.4, 0.0), (15.5, -26.4, 0.0), (21.2, -26.4, 0.0),
        (-19.5, -34.2, 0.0), (-19.5, -45.8, 0.0),
        (21.2, -34.2, 0.0), (21.2, -45.8, 0.0),
        (-19.5, -47.9, 0.0), (-11.0, -47.9, 0.0), (-3.5, -47.9, 0.0),
        (6.5, -47.9, 0.0), (14.0, -47.9, 0.0), (21.2, -47.9, 0.0),
    ]
    _place_instances(coll, 'Plaza Bollard', bollard_mesh, bollard_sites, buildings, pad=0.65, z_offset=0.10, allow_plaza_margin=True)

    # 3. Curved low sandbag defensive emplacements at tactical corners (strictly off-road)
    sandbag_sites = [
        (-20.8, -33.2, -40.0), (22.6, -33.2, 40.0),
        (-20.8, -46.8, -140.0), (22.6, -46.8, 140.0),
        (-5.6, 47.6, 175.0), (15.2, 47.6, -175.0),
        (-21.2, 36.2, 20.0), (20.4, 36.2, -20.0),
        (-48.6, 22.8, -65.0), (52.6, 22.8, 65.0),
        (-48.6, -22.2, -115.0), (52.6, -22.2, 115.0),
    ]
    _place_instances(coll, 'Sandbag Emplacement', sandbag_mesh, sandbag_sites, buildings, pad=0.85, z_offset=-0.02, allow_plaza_margin=True)

    # 4. Steel Czech hedgehog anti-tank obstacles at roadside flanks (never blocking roads!)
    hedgehog_sites = [
        (-22.2, -34.4, 15.0), (23.8, -34.4, -18.0),
        (-22.2, -45.6, 32.0), (23.8, -45.6, -26.0),
        (-33.5, 47.6, 12.0), (36.0, 47.6, -15.0),
        (-33.0, 36.0, 22.0), (35.5, 36.0, -28.0),
        (-48.4, 35.4, 10.0), (-48.4, -34.4, -20.0),
        (52.4, 35.4, -14.0), (52.4, -34.4, 24.0),
    ]
    _place_instances(coll, 'Czech Hedgehog', hedgehog_mesh, hedgehog_sites, buildings, pad=0.85, z_offset=-0.02, allow_plaza_margin=True)

    # 5. Wooden Normandy market stalls with striped canvas awnings around Town Square sidewalks
    _place_instances(coll, 'Market Stall Red', stall_red, [
        (-13.8, -24.6, 0.0),
        (23.2, -29.2, -90.0),
    ], buildings, pad=0.80, z_offset=0.10, allow_plaza_margin=True)
    _place_instances(coll, 'Market Stall Green', stall_green, [
        (15.2, -24.6, 0.0),
        (-21.4, -29.2, 90.0),
    ], buildings, pad=0.80, z_offset=0.10, allow_plaza_margin=True)

    # 6. Stacked wooden supply crates, fuel drums & Normandy cider barrels along walls & yards
    crate_sites = [
        (-21.8, -49.5, 8.0), (23.5, -49.5, -14.0),
        (-11.2, -49.8, 4.0), (13.8, -49.8, -8.0),
        (-29.2, 48.8, 12.0), (32.5, 48.8, -16.0),
        (-19.2, 34.4, 180.0), (32.5, 34.4, 174.0),
        (-50.2, 27.5, 92.0), (-50.2, -3.0, 86.0),
        (54.2, 27.5, -88.0), (54.2, -25.5, -94.0),
        (33.5, -24.8, 18.0), (-32.4, 29.2, -12.0),
    ]
    _place_instances(coll, 'Supply Crates', crate_mesh, crate_sites, buildings, pad=0.80, z_offset=0.0, allow_plaza_margin=True)

    barrel_sites = [
        (-8.6, -24.4, 10.0), (11.6, -24.4, -15.0),
        (-21.8, -26.8, 82.0), (23.8, -26.8, -84.0),
        (-20.0, 48.8, 5.0), (22.5, 48.8, -10.0),
        (-50.4, 3.8, 95.0), (54.2, 4.8, -92.0),
        (-50.4, -31.8, 88.0), (54.2, -31.5, -85.0),
    ]
    _place_instances(coll, 'Cider Barrels', barrel_mesh, barrel_sites, buildings, pad=0.75, z_offset=0.0, allow_plaza_margin=True)

    # 7. Low roadside hawthorn/shrub clusters along stone walls, ruins & field verges
    rng = random.Random(944)
    shrub_sites = [
        # Churchyard & North Ave verges
        (-8.5, 48.2), (-6.4, 55.2), (17.6, 48.2), (15.4, 55.2),
        (-34.5, 51.0), (37.0, 51.0), (-26.5, 34.5), (36.5, 34.5),
        # Orchard-edge stone walls & ruins
        (-50.5, 23.2), (-58.0, 23.2), (54.5, 23.2), (62.0, 23.2),
        (-50.5, -22.2), (-58.0, -22.2), (54.5, -21.2), (62.0, -21.2),
        (-33.5, 27.5), (37.5, -20.5), (-55.0, 50.5), (58.0, -49.5),
        # Outer town green margins (clear of staging lanes)
        (-64.5, 28.0), (-64.5, -28.0), (68.5, 28.0), (68.5, -28.0),
        (-33.5, -55.5), (35.5, -55.5), (-49.5, -49.5), (53.5, -49.5),
        (-88.0, 32.0), (-88.0, -32.0), (88.0, 32.0), (88.0, -32.0),
    ]
    shrub_a_list, shrub_b_list = [], []
    for idx, (sx, sy) in enumerate(shrub_sites):
        entry = (sx, sy, rng.uniform(0.0, 360.0), rng.uniform(0.82, 1.24))
        (shrub_a_list if idx % 2 == 0 else shrub_b_list).append(entry)
    _place_instances(coll, 'Hawthorn Shrub A', shrub_a, shrub_a_list, buildings, pad=0.85, z_offset=-0.04)
    _place_instances(coll, 'Hawthorn Shrub B', shrub_b, shrub_b_list, buildings, pad=0.85, z_offset=-0.04)

    # 8. Verge grass tufts (named with 'grasses' -> auto fineDetail=True, no shadow cost!)
    grass_a_list, grass_b_list = [], []
    for idx in range(90):
        gx = rng.uniform(-90.0, 90.0)
        gy = rng.uniform(-62.0, 62.0)
        # Prefer verges near roads/walls (4.8 m to 12.5 m from road centerlines)
        d = town_road_distance(gx, gy)
        if not (4.8 <= d <= 12.5):
            continue
        entry = (gx, gy, rng.uniform(0.0, 360.0), rng.uniform(0.85, 1.35))
        (grass_a_list if idx % 2 == 0 else grass_b_list).append(entry)
    # Plus deterministic tufts framing courtyard walls & churchyard
    for idx, (gx, gy) in enumerate([
        (-8.6, 49.5), (17.6, 49.5), (-51.5, 21.0), (55.5, 21.0),
        (-51.5, -20.0), (55.5, -19.0), (-36.0, 47.2), (38.0, 47.2),
        (-36.0, -45.5), (38.0, -45.5), (-22.0, 33.8), (20.5, 33.8),
    ]):
        entry = (gx, gy, rng.uniform(0.0, 360.0), rng.uniform(0.95, 1.25))
        (grass_a_list if idx % 2 == 0 else grass_b_list).append(entry)
    _place_instances(coll, 'Verge grasses A', grass_a, grass_a_list, buildings, pad=0.85, z_offset=-0.03)
    _place_instances(coll, 'Verge grasses B', grass_b, grass_b_list, buildings, pad=0.85, z_offset=-0.03)


def build_town(coll):
    """Populate the 200x140 m Normandy small town while leaving the inner Le Verger orchard clear."""
    _ensure_materials()

    variants = [
        (8.6, 5.6, _create_townhouse_mesh(
            'Townhouse A · Slate Shop', 8.6, 5.6, 5.6, 'Limewash', 'Slate dark',
            timbered=False, awning_mat='Awning red', shutter_mat='Shutter green', dormers=2, seed=101,
        )),
        (8.2, 5.4, _create_townhouse_mesh(
            'Townhouse B · Terracotta Inn', 8.2, 5.4, 5.5, 'Pale stone', 'Terracotta',
            timbered=False, awning_mat='Awning blue', shutter_mat='Slate blue', dormers=2, seed=102,
        )),
        (7.4, 5.0, _create_townhouse_mesh(
            'Townhouse C · Timber Cafe', 7.4, 5.0, 3.8, 'Limewash', 'Slate blue',
            timbered=True, awning_mat='Awning green', shutter_mat='Creosote', dormers=1, seed=103,
        )),
        (6.8, 4.6, _create_townhouse_mesh(
            'Cottage D · Farm', 6.8, 4.6, 3.6, 'Pale stone', 'Old brick',
            timbered=False, awning_mat=None, shutter_mat='Shutter green', dormers=1, seed=104,
        )),
        (8.6, 5.6, _create_townhouse_mesh(
            'Townhouse E · Slate Residential', 8.6, 5.6, 5.6, 'Limewash', 'Slate dark',
            timbered=False, awning_mat=None, shutter_mat='Slate blue', dormers=2, seed=105,
        )),
        (8.2, 5.4, _create_townhouse_mesh(
            'Townhouse F · Corner Timber Shop', 8.2, 5.4, 5.5, 'Limewash', 'Slate grey',
            timbered=True, awning_mat='Awning red', shutter_mat='Shutter green', dormers=1, seed=106,
        )),
    ]

    # Key landmarks
    build_church(coll, 4.0, 54.0, 0.0)
    build_town_hall(coll, 1.5, -55.5, 0.0)
    build_fountain(coll, 1.5, -37.0)

    # Intact houses, shops & farmhouses outside inner orchard [-39, 39] x [-17, 17] and >=5.5 m from road centers.
    # Oriented so local -Y shopfront/porch facade always faces the adjacent Town Square or street!
    house_plots = [
        # Around Town Square (keep South Market Ave y=-40 clear!)
        ('Square West North Shop', -26.5, -28.0, 90.0, 0),
        ('Square West South Shop', -26.5, -51.5, 90.0, 2),
        ('Square East North Inn', 29.0, -28.0, -90.0, 1),
        ('Square East South Inn', 29.0, -51.5, -90.0, 5),
        ('Square NW Corner', -15.5, -55.0, 184.0, 2),
        ('Square NE Corner', 18.5, -55.0, 176.0, 0),
        ('Square North-West Bakery', -11.5, -20.5, -2.0, 1),
        ('Square North-East Cafe', 15.0, -20.5, 0.0, 5),
        # North Ring Avenue (y ~ 42)
        ('North Ave West House', -24.5, 52.5, 0.0, 1),
        ('North Ave East House', 27.5, 52.5, 0.0, 4),
        ('North Ave Inner West', -14.5, 30.0, 180.0, 2),
        ('North Ave Inner East', 27.5, 30.0, 180.0, 3),
        # West Town District (around x=-42)
        ('West Street North', -55.0, 30.0, 90.0, 3),
        ('West Street Mid', -56.0, 0.5, 90.0, 2),
        ('West Street South', -55.5, -29.0, 90.0, 4),
        ('West Entry Cottage', -67.5, -19.5, 6.0, 3),
        # East Town District (around x=+46)
        ('East Street North', 61.0, 30.0, -90.0, 4),
        ('East Street Mid', 60.5, 1.5, -90.0, 3),
        ('East Street South', 61.0, -29.0, -90.0, 5),
        ('East Entry Cottage', 66.5, 20.5, -6.0, 4),
    ]
    for name, x, y, yaw_deg, vid in house_plots:
        w, d, mesh = variants[vid]
        obj = bpy.data.objects.new(name, mesh)
        coll.objects.link(obj)
        obj.location = (x, y, town_elevation(x, y) - 0.07)
        obj.rotation_euler.z = math.radians(yaw_deg)
        obj['plot'] = [w, d]
        obj['ruined'] = False
        obj['kind'] = 'house'

    # Shelled ruins with interior gaps (must stay clear of inner orchard & road corridors)
    ruin_plots = [
        ('West Dairy Ruin', -27.5, 29.0, 6.6, 4.4, 168.0, False, 301),
        ('East Mill Ruin', 32.5, -21.0, 7.6, 4.8, -10.0, True, 302),
        ('North Chapel Barn Ruin', -60.5, 52.5, 7.4, 4.8, 175.0, True, 303),
        ('South West Ruin', -60.5, -51.5, 6.2, 4.2, 12.0, False, 304),
        ('East Outer Ruin', 63.0, -51.0, 6.8, 4.4, -14.0, True, 305),
        ('Orchard East Ruin', 37.5, 20.5, 5.4, 3.4, 15.0, False, 306),
    ]
    for name, x, y, w, d, yaw_deg, tall, seed in ruin_plots:
        build_ruin_lite(coll, name, x, y, w, d, yaw_deg, tall, seed)

    build_courtyard_walls(coll)
    build_sidewalks_and_curbs(coll)
    build_street_props(coll)
