"""Original Blender source for the US M26 Pershing heavy tank (bow +X, Z-up)."""
import math

import bpy
import numpy as np
from mathutils import Matrix, Vector

from geometry import MATERIALS, Part, TAU, collection, mat, palette, root, surface_grain, weather
from vehicle_finish import lifting_eye, tarpaulin
from vehicles import axle, footprint, grab, lamp, lid

PERSHING_OLIVE = 'Pershing olive drab'
PERSHING_FADE = 'Pershing faded olive'
IRON = 'Greased steel'
STEEL = 'Ground steel'
BLACK = 'Graphite'
SHOE = 'Track shoe'


def ensure_materials():
    if 'Rubber' not in bpy.data.materials:
        MATERIALS.clear()
        palette()
    if PERSHING_OLIVE not in bpy.data.materials:
        mat(PERSHING_OLIVE, '4d583d', .74, .06)
        weather(PERSHING_OLIVE, ['3f4933', '566244'], 1.45, seed=26)
        surface_grain((PERSHING_OLIVE,), False)
    if PERSHING_FADE not in bpy.data.materials:
        mat(PERSHING_FADE, '616b4d', .78, .04)
        weather(PERSHING_FADE, ['545e42', '6d7757'], 1.2, seed=41)
        surface_grain((PERSHING_FADE,), False)


def _track_loop(coll, body, side, offset):
    # Six road wheels, front idler, rear drive sprocket, and five return rollers.
    nodes = [
        (-1.98, .055), (1.98, .055), (2.67, .38), (2.94, .63), (2.94, .82),
        (2.74, 1.03), (2.40, 1.13), (1.66, 1.16), (.80, 1.15), (-.06, 1.15),
        (-.92, 1.15), (-1.78, 1.16), (-2.46, 1.11), (-2.84, .98), (-2.96, .76),
        (-2.95, .54), (-2.72, .34), (-1.98, .055),
    ]
    track_shoes(coll, body, side, offset, nodes, .54, .152, 'M26')


def track_shoes(coll, body, side, offset, nodes, width, pitch, name):
    """A closed centreline drives a whole number of equally spaced, animated shoes."""
    lines = [(Vector(a), Vector(b)) for a, b in zip(nodes, nodes[1:])]
    lengths = [(b - a).length for a, b in lines]
    total = sum(lengths)
    n = round(total / pitch)
    p = Part()
    for i in range(n):
        dist = (i + .5) * total / n
        for (a, b), seg_len in zip(lines, lengths):
            if dist <= seg_len:
                break
            dist -= seg_len
        x, z = a + (b - a) * (dist / seg_len)
        ang = math.atan2(b.y - a.y, b.x - a.x)
        y = side * offset

        def shoe(u, v, h):
            return (
                x + math.cos(ang) * u + math.sin(ang) * h,
                y + v,
                z + math.sin(ang) * u - math.cos(ang) * h,
            )

        p.box((x, y, z), (total / n * .96, width, .072), SHOE, (0, -ang, 0))
        for k in (-1, 1):
            p.box(shoe(k * .026, k * width * .24, .040), (.054, width * .44, .030), SHOE, (0, -ang, 0))
            axle(p, *shoe(.056, k * width * .49, .004), .026, .06, SHOE, 6)
        p.box(shoe(0, 0, -.070), (.064, .054, .10), SHOE, (0, -ang, 0))

    belt = p.finish(name + ' tread ' + ('L' if side > 0 else 'R'), coll, body)
    belt['shoeCount'] = n
    belt['shoePitch'] = total / n
    belt['trackOffset'] = -side * offset
    basis = belt.shape_key_add(name='Rest')
    target = belt.shape_key_add(name='Next shoe')
    pts = np.empty(len(basis.data) * 3, dtype=np.float32)
    basis.data.foreach_get('co', pts)
    stride = len(basis.data) // n
    assert stride * n == len(basis.data)
    target.data.foreach_set('co', np.roll(pts.reshape(-1, 3), stride, axis=0).ravel())


def _running_gear(coll, body):
    offset = 1.31
    # 6 pairs of rubber-rimmed stamped road wheels, 5 return rollers, front idler, rear drive sprocket.
    road_xs = np.linspace(-1.92, 1.92, 6).tolist()
    return_xs = [-1.78, -.92, -.06, .80, 1.66]
    rows = (
        [(x, .395, .345, 'road', i) for i, x in enumerate(road_xs)]
        + [(x, 1.035, .105, 'return', i) for i, x in enumerate(return_xs)]
        + [(2.62, .67, .315, 'idler', 0), (-2.60, .68, .355, 'drive', 0)]
    )
    for x, z, r, kind, idx in rows:
        for side in (-1, 1):
            p = Part()
            y = side * offset
            if kind == 'drive':
                # Build spoked twin drive sprocket with teeth inside 1.04 * r.
                axle(p, x, y, z, r * .36, .48, IRON, 20)
                for ring_side in (-1, 1):
                    face = y + ring_side * .19
                    steps = 36
                    profile = [(.93, .032), (.93, -.032), (.74, -.032), (.74, .032)]
                    verts = [
                        (x + r * rad * math.cos(i * TAU / steps), face + off, z + r * rad * math.sin(i * TAU / steps))
                        for rad, off in profile for i in range(steps)
                    ]
                    quads = [
                        (j * steps + i, j * steps + (i + 1) % steps, ((j + 1) % 4) * steps + (i + 1) % steps, ((j + 1) % 4) * steps + i)
                        for j in range(4) for i in range(steps)
                    ]
                    p.shape(verts, quads, PERSHING_OLIVE)
                    for sp in range(10):
                        a = sp * TAU / 10
                        def web(rad, tang, off):
                            return (
                                x + r * (rad * math.cos(a) - tang * math.sin(a)),
                                face + off,
                                z + r * (rad * math.sin(a) + tang * math.cos(a)),
                            )
                        p.rings([[web(rad, tang, d) for rad, tang in ((.25, -.10), (.78, -.075), (.78, .075), (.25, .10))] for d in (.024, -.024)], PERSHING_OLIVE)
                    for t_i in range(18):
                        a = t_i * TAU / 18
                        p.box((x + r * .94 * math.cos(a), face, z + r * .94 * math.sin(a)), (r * .11, .064, r * .11), STEEL, (0, -a, 0))
                axle(p, x, y + side * .23, z, r * .36, .08, PERSHING_FADE, 20)
            elif kind == 'return':
                axle(p, x, y, z, r, .38, 'Rubber', 18)
                axle(p, x, y + side * .18, z, r * .72, .05, PERSHING_OLIVE, 14)
                axle(p, x, y + side * .21, z, r * .32, .04, IRON, 10)
            else:
                # Dual dished stamped wheels (road / idler)
                for layer in (y - side * .12, y + side * .12):
                    axle(p, x, layer, z, r, .17, 'Rubber', 28)
                    axle(p, x, layer + side * .02, z, r * .78, .18, PERSHING_OLIVE, 24)
                face = y + side * .195
                axle(p, x, face, z, r * .62, .04, PERSHING_FADE, 20)
                axle(p, x, face + side * .032, z, r * .28, .055, IRON, 14)
                for b in range(6):
                    a = b * TAU / 6
                    axle(p, x + r * .44 * math.cos(a), face + side * .025, z + r * .44 * math.sin(a), .022, .028, STEEL, 6)
                    if kind == 'road':
                        axle(p, x + r * .66 * math.cos(a), face + side * .018, z + r * .66 * math.sin(a), .028, .016, BLACK, 8)
            wheel = p.finish(f'M26 {kind} {idx} {"L" if side > 0 else "R"}', coll, body)
            wheel.data.transform(Matrix.Translation((-x, 0, -z)))
            wheel.location = (x, 0, z)
            wheel['rollingRadius'] = r
            wheel['wheelSide'] = side

    # Torsion-bar suspension arms & bump stops along hull side (non-rotating)
    susp = Part()
    for side in (-1, 1):
        for x in road_xs:
            susp.rod([(x - .18, side * 1.04, .56), (x, side * 1.08, .40)], .042, PERSHING_OLIVE, 8)
            susp.box((x + .14, side * 1.03, .62), (.11, .08, .09), IRON)
        # Tensioning crank for front idler & final drive housing at rear sprocket
        susp.rod([(2.38, side * 1.06, .74), (2.62, side * 1.11, .67)], .052, PERSHING_OLIVE, 8)
        axle(susp, -2.60, side * 1.04, .68, .24, .18, PERSHING_OLIVE, 16)
    susp.finish('M26 torsion suspension and final drives', coll, body)

    for side in (-1, 1):
        _track_loop(coll, body, side, offset)


def _us_star(p, side):
    pts = []
    for i in range(10):
        a = math.pi / 2 + i * math.pi / 5
        r = .22 if i % 2 == 0 else .095
        x = -.28 + r * math.cos(a)
        z = 1.98 + r * math.sin(a)
        # Follow exact parametric turret cheek contour so the star sits cleanly flush.
        f = 1.0 - .08 * max(0.0, (z - 2.00) / .22)
        rx = 1.66 * f
        ca = max(-0.95, min(0.0, x / rx))
        y_surf = 1.04 * f * math.sqrt(max(0.0, 1.0 - ca * ca))
        pts.append((x, side * (y_surf + .012), z))
    p.shape(pts, [tuple(range(10)) if side < 0 else tuple(reversed(range(10)))], 'Ivory marking')


def _hull(coll, body):
    h = Part()
    # Lower hull tub + 46-degree sloped glacis + sloped engine deck
    h.rings([
        footprint(-2.54, 2.38, .96, .16, .38),
        footprint(-2.86, 2.78, 1.04, .18, .96),
        footprint(-2.88, 2.52, 1.05, .14, 1.38),
        footprint(-2.82, 1.72, 1.05, .12, 1.60),
    ], PERSHING_OLIVE)
    # Cast rounded differential nose & lower glacis beak
    nose_prof = [(2.42, .42), (2.68, .46), (2.87, .64), (2.93, .82), (2.86, 1.02), (2.66, 1.20), (2.34, 1.24)]
    h.rings(
        [[(x, y, z) for x, z in nose_prof[::-1]] for y in (-.94, -.72, 0, .72, .94)],
        PERSHING_OLIVE,
        True,
    )
    # Prominent sloped upper glacis plate bridging nose to turret deck
    glacis = [
        (1.68, -.96, 1.595), (1.68, .96, 1.595),
        (2.74, .92, 1.02), (2.74, -.92, 1.02),
    ]
    h.rings([glacis, [(x, y, z - .07) for x, y, z in glacis]], PERSHING_OLIVE)

    # Twin forward driver & co-driver oval hatch hoods + periscopes + bow MG ball mount
    for side in (-1, 1):
        lid(h, 1.86, side * .48, 1.585, .28, .062, PERSHING_OLIVE)
        grab(h, 1.86, side * .48, 1.652, .16)
        h.box((2.12, side * .46, 1.48), (.16, .20, .085), PERSHING_OLIVE, (0, .42, 0))
        h.box((2.19, side * .46, 1.50), (.02, .15, .048), 'Periscope glass', (0, .42, 0))
        # Twin headlamps with protective brush guards
        lamp(h, 2.42, side * .84, 1.29, PERSHING_OLIVE)
        h.rod([(2.34, side * .74, 1.22), (2.38, side * .74, 1.38), (2.52, side * .74, 1.38), (2.56, side * .74, 1.21)], .015, IRON, 6)
        h.rod([(2.34, side * .94, 1.22), (2.38, side * .94, 1.38), (2.52, side * .94, 1.38), (2.56, side * .94, 1.21)], .015, IRON, 6)
        # Front towing shackles & hull lifting eyes
        h.rod([(2.82, side * .68, .98), (3.00, side * .68, .93), (2.99, side * .68, .80), (2.81, side * .68, .82)], .028, IRON, 7)
        lifting_eye(h, -2.56, side * .82, 1.58)
    # Bow .30 cal MG ball mount on starboard glacis
    h.oval((2.32, -.45, 1.24), (.11, .11, .10), PERSHING_FADE, 14, 6)
    h.tube((2.36, -.45, 1.24), (2.68, -.45, 1.27), .022, .016, BLACK, 10)
    # Spare track links mounted on lower glacis
    for k in range(5):
        y = (k - 2) * .165
        h.box((2.89, y, .78), (.07, .145, .17), SHOE, (0, -.25, 0))
        h.box((2.93, y, .79), (.025, .11, .045), STEEL, (0, -.25, 0))

    # Full-length curved sheet-metal track fenders & stowage sponsons
    for side in (-1, 1):
        h.box((-.02, side * 1.31, 1.20), (5.04, .52, .055), PERSHING_OLIVE)
        # Turned-down front and rear mudguard lips
        h.box((2.68, side * 1.31, 1.11), (.40, .52, .050), PERSHING_OLIVE, (0, .48, 0))
        h.box((-2.72, side * 1.31, 1.12), (.40, .52, .050), PERSHING_OLIVE, (0, -.44, 0))
        # Side skirt rib supports & hull-side stowage bins
        for bx in (-1.35, -.35, .65):
            h.box((bx, side * 1.17, 1.36), (.84, .22, .26), PERSHING_FADE)
            h.box((bx, side * 1.285, 1.44), (.78, .025, .04), IRON)
        # Braided tow cable clipped along port/starboard upper hull
        h.rod([(-2.35, side * 1.12, 1.52), (-1.20, side * 1.14, 1.50), (.40, side * 1.14, 1.51), (1.32, side * 1.10, 1.49)], .026, 'Cable steel', 7)
        # Twin rear louvered engine intake grilles
        yy = side * .48
        h.box((-1.78, yy, 1.585), (1.42, .74, .032), BLACK)
        for d in (-1, 1):
            h.box((-1.78 + d * .69, yy, 1.608), (.045, .76, .045), PERSHING_FADE)
            h.box((-1.78, yy + d * .36, 1.608), (1.42, .045, .045), PERSHING_FADE)
        for j in range(10):
            h.box((-2.38 + j * .132, yy, 1.612), (.045, .68, .022), PERSHING_OLIVE, (0, -.22, 0))
        # Armored twin exhaust mufflers & rear tail lights
        h.box((-2.88, side * .58, 1.18), (.18, .44, .18), IRON)
        h.tube((-2.88, side * .74, 1.24), (-3.02, side * .74, 1.34), .062, .055, 'Iron oxide', 12)
        h.box((-2.87, side * .96, 1.32), (.05, .08, .05), 'Tail lens')
    # Rear hull engine service doors, pioneer shovel, tarpaulin roll
    h.box((-1.78, 0, 1.61), (1.38, .18, .035), PERSHING_FADE)
    grab(h, -1.35, 0, 1.632, .18)
    grab(h, -2.20, 0, 1.632, .18)
    h.rod([(-1.95, 1.16, 1.54), (-1.15, 1.16, 1.54)], .024, 'Timber', 7)
    tarpaulin(h, -2.62, 0, 1.56, .92, .14)

    h.finish('M26 sloped hull, glacis, grilles and fenders', coll, body, .008)


def _turret(coll, turret, mount):
    p = Part()
    # Rounded cast M26 turret shell with characteristic long rear counterweight bustle
    rings = []
    for z, f, rear_ext in [(1.58, .86, 1.48), (1.72, .99, 1.62), (2.00, 1.00, 1.66), (2.22, .92, 1.54), (2.34, .82, 1.36)]:
        ring = []
        for i in range(40):
            ang = i * TAU / 40
            ca, sa = math.cos(ang), math.sin(ang)
            rx = (1.14 if ca >= 0 else rear_ext) * f
            ry = 1.04 * f * (1.0 - .14 * max(0.0, ca))
            ring.append((rx * ca, ry * sa, z))
        rings.append(ring)
    p.rings(rings, PERSHING_OLIVE, True)
    # Overhanging turret bustle under-plate & counterweight bevel
    p.box((-.85, 0, 1.72), (1.28, 1.28, .22), PERSHING_OLIVE)

    # Wide bolted cast M67 gun mantlet & tapered side rotor cheeks
    p.rings([
        [(1.00 + .26 * s * math.cos(i * TAU / 18), y, 2.02 + .25 * s * math.sin(i * TAU / 18)) for i in reversed(range(18))]
        for y, s in ((-.62, .72), (-.54, 1.0), (.54, 1.0), (.62, .72))
    ], PERSHING_FADE, True)
    p.box((1.16, 0, 2.02), (.26, 1.02, .46), PERSHING_OLIVE)
    # Coaxial .30 cal MG port & telescopic sight hood on mantlet
    p.tube((1.25, -.30, 2.04), (1.37, -.30, 2.04), .024, .018, BLACK, 10)
    p.oval((1.27, .31, 2.03), (.045, .045, .045), BLACK, 10, 4)
    for sy in (-.54, .54):
        for sz in (1.84, 2.20):
            p.tube((1.14, sy, sz), (1.29, sy, sz), .024, .024, IRON, 8)

    # All-round vision commander's cupola (right rear) + loader's oval hatch (left) + ventilator
    cx, cy, cz = -.36, -.44, 2.34
    lid(p, cx, cy, cz, .33, .22, PERSHING_OLIVE, 24)
    for i in range(6):
        a = i * TAU / 6
        p.box((cx + .32 * math.cos(a), cy + .32 * math.sin(a), cz + .12), (.028, .15, .040), 'Periscope glass', (0, 0, a))
    lid(p, cx, cy, cz + .22, .31, .05, PERSHING_FADE, 24)
    grab(p, cx, cy, cz + .272, .16)
    # Loader's hatch & dome ventilator
    lid(p, -.10, .42, 2.34, .25, .055, PERSHING_OLIVE, 20)
    grab(p, -.10, .42, 2.398, .14)
    p.oval((-.92, .10, 2.35), (.16, .16, .07), PERSHING_FADE, 14, 5)
    # Turret cheek lifting eyes, grab rails anchored to turret curve, rear antenna & US stars
    for side in (-1, 1):
        _us_star(p, side)
        for gx, gy, gz in ((-1.10, .58, 2.22), (-.66, .74, 2.22)):
            grab(p, gx, side * gy, gz, .18)
        p.box((-1.54, side * .38, 1.98), (.18, .34, .26), PERSHING_FADE)
    p.tube((-1.10, .48, 2.33), (-1.10, .48, 2.44), .06, .04, IRON, 10)
    p.tube((-1.10, .48, 2.44), (-1.18, .50, 3.65), .014, .004, 'Insulated wire', 7)

    p.finish('M26 cast turret, bustle and cupola', coll, turret, .005)


def _barrel(coll, turret, pivot_x, pivot_z, tip_x):
    # Recoiling 90 mm M3 L/53 barrel + sleeve + signature double-baffle T-shaped muzzle brake.
    s = Part()
    s.tube((pivot_x - .18, 0, pivot_z), (pivot_x + .58, 0, pivot_z), .165, .128, PERSHING_FADE, 24)
    s.tube((pivot_x + .56, 0, pivot_z), (tip_x - .42, 0, pivot_z), .112, .082, PERSHING_OLIVE, 24)
    # Double-baffle T-shaped muzzle brake with recessed blast chambers
    s.tube((tip_x - .43, 0, pivot_z), (tip_x - .34, 0, pivot_z), .105, .125, PERSHING_OLIVE, 20)
    s.box((tip_x - .21, 0, pivot_z), (.28, .24, .19), PERSHING_OLIVE)
    for bx in (tip_x - .28, tip_x - .14):
        for side in (-1, 1):
            s.oval((bx, side * .121, pivot_z), (.042, .016, .052), BLACK, 10, 4)
    s.tube((tip_x - .07, 0, pivot_z), (tip_x, 0, pivot_z), .108, .105, PERSHING_FADE, 20)
    s.tube((tip_x - .018, 0, pivot_z), (tip_x + .001, 0, pivot_z), .058, .057, BLACK, 18)
    obj = s.finish('Recoiling 90mm M3 barrel M26', coll, turret)
    obj['slide'] = True


def build_pershing(spec):
    ensure_materials()
    coll = collection(spec['rig'] + ' arcade')
    hull = root(spec['rig'] + ' chassis', coll)
    body = root(spec['rig'] + ' sprung body', coll, parent=hull)
    mount = 0.22
    turret = root(spec['rig'] + ' turret', coll, (mount, 0, 0), parent=body)
    hull['unitId'] = body['suspensionId'] = turret['turretId'] = spec['rig']
    hull['author'] = 'WW2 Fleet Blender Source (pershing.py)'
    hull['license'] = 'CC-BY-4.0'
    hull['source'] = 'https://tankmuseum.org/tank-nuts/tank-collection/m26-pershing'

    _running_gear(coll, body)
    _hull(coll, body)
    _turret(coll, turret, mount)

    pivot_x, pivot_z, tip_x = 1.15, 2.02, 4.90
    _barrel(coll, turret, pivot_x, pivot_z, tip_x)

    spec.update(
        mount=round(mount, 4),
        pivotX=round(pivot_x, 4),
        pivotZ=round(pivot_z, 4),
        tipX=round(tip_x, 4),
        tipZ=round(pivot_z, 4),
        halfLength=2.95,
        halfWidth=1.56,
        upperHull=1.60,
        top=2.66,
    )
    print('GARAGE', spec['rig'], 'built M26 Pershing', spec['tipX'], spec['tipZ'], flush=True)
    return hull
