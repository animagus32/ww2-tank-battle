"""Field finish for the AMD 178. Dimensions in each existing rig's local metres.

The Saumur M 99834 photos guide the palette, fasteners and fittings. Paint boundaries,
fastener spacing and tyre pattern are interpretive. No museum pixels are embedded.
https://commons.wikimedia.org/wiki/File:Panhard_AMD_178_‘M_99834’_at_Musée_des_Blindés,_Saumur,_France_(53316756186).jpg
"""

from itertools import pairwise
from math import cos, pi, sin, tau
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy
import numpy as np
from mathutils import Vector
from sketchfab_mesh import array, connected_parts

X, Y, Z = (Vector(axis) for axis in ((1, 0, 0), (0, 1, 0), (0, 0, 1)))
IRON, EDGE, SHADOW, STEEL = 0x43463C, 0x97947A, 0x1D211F, 0x696C61
OLIVE, LIP, RUBBER, TREAD = 0x596044, 0x757957, 0x292B28, 0x3C3C35


def keep_hull(material, pieces):
    """Omit only the original spare, canvas and the seam in the canvas after scaling."""
    if material == 'rubber' or 'lambert' in material:
        return
    if material not in ('main', 'void'):
        yield from pieces
        return
    for points, faces, normals, uv, ids in pieces:
        keep = []
        for part in connected_parts(points, faces[ids]):
            vs = points[faces[ids[part]]].reshape(-1, 3)
            if material == 'main' and vs[:, 1].min() > 0.78 and np.ptp(vs[:, 2]) > 1:
                continue
            if material == 'void' and vs[:, 0].max() < -2.3:
                continue
            keep.append(ids[part])
        if keep:
            yield points, faces, normals, uv, np.concatenate(keep)


def rgb(hexcode):
    return tuple(((hexcode >> shift) & 255) / 255 for shift in (16, 8, 0)) + (1,)


def shader(mat, color, roughness=0.76, metal=0.12):
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    mat.diffuse_color = tuple(c**2.2 for c in rgb(color))
    bsdf.inputs['Base Color'].default_value = mat.diffuse_color
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metal
    return bsdf


def field_paint(objects, mount):
    # Generate one repeatable, tileable sheet. Oblique UVs continue across adjacent
    # plates and hinges, including the turret and gun in their neutral position.
    n = 512
    y, x = np.mgrid[:n, :n] * (tau / n)
    u = x + 0.28 * np.sin(2 * y + x) + 0.12 * np.sin(3 * x - 4 * y) + 0.043 * np.sin(8 * x + 6 * y)
    v = y + 0.36 * np.sin(2 * x - y) + 0.15 * np.cos(4 * x + 3 * y) + 0.06 * np.sin(13 * x - 7 * y)
    field = np.sin(2 * u + v) + 0.68 * np.cos(3 * u - 2 * v) + 0.45 * np.sin(u + 3 * v)
    rng = np.random.default_rng(178)
    field += rng.normal(0, 0.016, field.shape)
    paint = np.full((n, n, 3), [75.0, 86.0, 55.0])
    paint[field < -0.48] = (94, 68, 47)
    paint[field > 0.86] = (146, 125, 78)
    border = np.minimum(abs(field + 0.48), abs(field - 0.86))
    paint *= (0.54 + 0.46 * np.clip((border - 0.012) / 0.09, 0, 1))[:, :, None]
    grain = rng.normal(0, 3.6, (n, n)) + 3 * np.sin(16 * u + 10 * v) + 4 * np.cos(5 * v - 4 * u)
    grain += rng.normal(0, 1.9, (1, n))
    paint += grain[:, :, None]
    pixels = np.ones((n, n, 4), dtype='f')
    pixels[:, :, :3] = np.clip(paint / 255, 0, 1)
    image = bpy.data.images.new('AMD 178 field paint', n, n, alpha=False)
    image.pixels.foreach_set(pixels.ravel())
    with TemporaryDirectory() as directory:
        image.filepath_raw = str(Path(directory) / 'AMD178.jpg')
        image.file_format = 'JPEG'
        image.save()
        image.pack()
    image.filepath_raw = '//AMD178.jpg'
    mat = bpy.data.materials['main']
    bsdf = shader(mat, 0xFFFFFF, 0.73, 0.12)
    tex = mat.node_tree.nodes.new('ShaderNodeTexImage')
    tex.image = image
    tex.location = (-520, 250)
    mat.node_tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    for obj in objects:
        if obj.type != 'MESH' or obj.active_material != mat:
            continue
        mesh = obj.data
        if obj.parent.get('slide'):
            # The original main primitive also contains the bored barrel. Preserve
            # its exact muzzle, but keep the barrel steel when the shield changes side.
            points = array(mesh.vertices, 'co', 3)
            faces = array(mesh.loops, 'vertex_index', 1, np.int32).reshape(-1, 3)
            (barrel,) = [p for p in connected_parts(points, faces) if points[faces[p], 0].max() > 2]
            mesh.materials.append(bpy.data.materials['dark_metal'])
            for index in barrel:
                mesh.polygons[int(index)].material_index = 1
        uv = mesh.uv_layers.active.data
        for loop in mesh.loops:
            x, y, z = mesh.vertices[loop.vertex_index].co
            if obj.parent.get('slide') or obj.parent.get('turretId'):
                x += mount
            uv[loop.index].uv = ((x + 0.56 * z) / 4.6 + 0.112, (y + 0.91 * z + 0.09 * x) / 4.6 + 0.03)


class Batch:
    """One mesh per moving part, with compact vertex colours for small fittings."""

    def __init__(self):
        self.points, self.colors, self.faces, self.smooth = [], [], [], []

    def add(self, points, faces, color, smooth=False):
        start = len(self.points)
        self.points.extend(points)
        self.colors.extend([rgb(color)] * (len(self.points) - start))
        for face in faces:
            self.faces.append(tuple(start + i for i in face))
            self.smooth.append(smooth)

    def box(self, center, a, b, c, color):
        # Axes span the full dimensions. Accept either handedness for mirrored details.
        if a.cross(b).dot(c) < 0:
            c = -c
        corners = [
            Vector(center) + (a * i + b * j + c * k) * 0.5
            for k in (-1, 1)
            for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))
        ]
        self.add(
            corners,
            [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)],
            color,
        )

    def lathe(self, origin, axis, profile, color, sides=16, smooth=True, caps=True):
        # Profile pairs are (axial position, radius). Ascending sections face out.
        axis = axis.normalized()
        u = axis.orthogonal().normalized()
        v = axis.cross(u)
        circle = [u * cos(t * tau / sides) + v * sin(t * tau / sides) for t in range(sides)]
        pts = [Vector(origin) + axis * h + d * r for h, r in profile for d in circle]
        faces = []
        for k in range(len(profile) - 1):
            for j in range(sides):
                a, b = k * sides + j, k * sides + (j + 1) % sides
                faces.append((a, b, b + sides, a + sides))
        if caps:
            faces.extend([tuple(reversed(range(sides))), tuple(range(len(pts) - sides, len(pts)))])
        self.add(pts, faces, color, smooth)
        if caps:
            self.smooth[-2:] = [False, False]

    def pin(self, point, axis, r=0.016, color=EDGE):
        # The underside is inside the plate. A single tapered course is enough
        # to catch the light on a fastener even in the battle chase camera.
        self.lathe(point, axis, [(-0.005, r), (0.012, r * 0.74)], color, 6, False, caps=False)
        self.faces.append(tuple(range(len(self.points) - 6, len(self.points))))
        self.smooth.append(False)

    def tube(self, path, radius, color, sides=8):
        for a, b in pairwise(path):
            a, b = Vector(a), Vector(b)
            self.lathe(
                a, b - a, [(-radius * 0.4, radius), ((b - a).length + radius * 0.4, radius)], color, sides
            )

    def mesh(self, name, material):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.points, [], self.faces)
        mesh.update()
        assert not mesh.validate(), name
        mesh.polygons.foreach_set('use_smooth', self.smooth)
        colors = mesh.color_attributes.new(name='Color', type='BYTE_COLOR', domain='POINT')
        colors.data.foreach_set('color_srgb', np.array(self.colors, dtype='f').ravel())
        mesh.color_attributes.active_color = colors
        mesh.materials.append(material)
        return mesh


def attach(parent, mesh, location=(0, 0, 0), turn=0):
    obj = bpy.data.objects.new('GEO-' + mesh.name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = parent
    obj.location = location
    obj.rotation_euler.z = turn
    return obj


def road_wheel(radius):
    # All four wheels share a single mesh. Profile and lugs stay within the original
    # rolling radius. The spare uses the same casing with a separate hold-down.
    wheel = Batch()
    wheel.lathe(
        (0, 0, 0),
        Y,
        [
            (-0.141, 0.30),
            (-0.145, 0.407),
            (-0.132, 0.478),
            (-0.096, 0.521),
            (-0.066, 0.532),
            (0.066, 0.532),
            (0.096, 0.521),
            (0.132, 0.478),
            (0.145, 0.407),
            (0.141, 0.302),
        ],
        RUBBER,
        40,
        caps=False,
    )
    for sign in (-1, 1):
        for k in range(32):
            theta = tau * (k + sign * 0.12) / 32
            radial = X * cos(theta) + Z * sin(theta)
            tangent = Z * cos(theta) - X * sin(theta)
            # Chevron blocks wrap over the shoulder. The radial profile chamfers each end.
            pts = []
            for y, r, skew in [
                (0.105, 0.519, 0.024),
                (0.081, radius - 0.004, 0.012),
                (0.004, radius, -0.026),
            ]:
                for along, depth in ((-0.026, -0.039), (0.026, -0.039), (0.026, 0), (-0.026, 0)):
                    pts.append(radial * (r + depth) + Y * (y * sign) + tangent * (skew + along))
            faces = [(8, 9, 10, 11)]
            for j in (0, 4):
                for i in (1, 2, 3):  # The underside is buried in the casing.
                    a, b = j + i, j + (i + 1) % 4
                    faces.append((a, b, b + 4, a + 4))
            if sign > 0:
                faces = [tuple(reversed(f)) for f in faces]
            wheel.add(pts, faces, TREAD if k % 3 else 0x383933)
    for offset, r, width, color in [
        (0.142, 0.395, 0.006, 0x43453C),
        (0.137, 0.448, 0.004, 0x44443A),
        (0.142, 0.35, 0.004, 0x1E211D),
    ]:
        wheel.lathe(
            (0, 0, 0),
            Y,
            [
                (offset - 0.01, r + width),
                (offset + 0.005, r + width),
                (offset + 0.005, r - width),
                (offset - 0.01, r - width),
            ],
            color,
            40,
            caps=False,
        )
    wheel.lathe(
        (0, 0, 0),
        Y,
        [
            (-0.144, 0.31),
            (0.125, 0.312),
            (0.151, 0.324),
            (0.16, 0.315),
            (0.16, 0.298),
            (0.11, 0.28),
            (0.099, 0.243),
            (0.118, 0.209),
            (0.133, 0.183),
        ],
        0x666947,
        32,
    )
    wheel.lathe((0, 0, 0), Y, [(0.158, 0.321), (0.163, 0.318), (0.163, 0.309)], LIP, 32, caps=False)
    wheel.lathe(
        (0, 0, 0),
        Y,
        [(0.129, 0.177), (0.14, 0.172), (0.14, 0.117), (0.159, 0.098), (0.16, 0.065)],
        IRON,
        24,
    )
    wheel.lathe((0, 0, 0), Y, [(0.157, 0.079), (0.165, 0.07)], LIP, 20)
    for k in range(8):
        angle = tau * k / 8
        p = X * cos(angle) + Z * sin(angle)
        wheel.pin(p * 0.142 + Y * 0.141, Y, 0.021, EDGE)
        wheel.lathe(p * 0.244, Y, [(0.098, 0.036), (0.112, 0.034)], SHADOW, 8)
        wheel.pin(p * 0.286 + Y * 0.133, Y, 0.011, STEEL)
    return wheel


def engine_deck(hull):
    # Interpolate both skewed louvre recesses on the source's pitched engine covers.
    for a, b, c, d, count in (
        (
            (-1.707, 0.154, 1.271),
            (-0.901, 0.154, 1.345),
            (-1.709, 0.406, 1.228),
            (-0.901, 0.542, 1.287),
            13,
        ),
        (
            (-1.731, -0.047, 1.294),
            (-1.306, -0.055, 1.331),
            (-1.729, -0.414, 1.235),
            (-1.305, -0.507, 1.263),
            7,
        ),
    ):
        a, b, c, d = map(Vector, (a, b, c, d))
        for k in range(count):
            t = (k + 0.5) / count
            p, q = a.lerp(b, t), c.lerp(d, t)
            blade = X * 0.034 + Z * 0.021
            hull.box((p + q) * 0.5 + Z * 0.015, blade, q - p, Z * 0.012, OLIVE)
            hull.box((p + q + blade) * 0.5 + Z * 0.016, X * 0.008, q - p, Z * 0.011, LIP)
    # Two bent grab irons on the maintenance cover.
    for x in (-1.13, -0.86):
        z = 1.35 + 0.09 * (x + 1.13)
        hull.tube(
            [(x, -0.48, z - 0.04), (x, -0.48, z + 0.025), (x, -0.32, z + 0.05), (x, -0.32, z - 0.015)],
            0.011,
            STEEL,
        )
    for side in (-1, 1):
        for x in np.linspace(-2.04, -1.0, 7):
            hull.pin((x, 0.785 * side, 1.172 + (x + 2.122) * 0.065), Z)
        for y in (0.24, 0.34, 0.52, 0.72, 0.853):
            hull.pin((-2.125, side * y, 1.133), -X)
        # Outboard towing eyes and the paired rear light bezels.
        hull.box((-2.13, 0.765 * side, 0.93), X * 0.035, Y * 0.135, Z * 0.169, IRON)
        hull.lathe((-2.14, 0.765 * side, 0.93), -X, [(0, 0.058), (0.035, 0.053), (0.042, 0.035)], STEEL, 12)
        hull.lathe((-2.18, 0.765 * side, 0.93), -X, [(0, 0.038), (0.012, 0.032)], 0xA43720, 12)
        y = side * 0.29
        hull.tube(
            [
                (-2.08, y - 0.062, 0.65),
                (-2.18, y - 0.06, 0.61),
                (-2.19, y + 0.06, 0.61),
                (-2.08, y + 0.062, 0.65),
            ],
            0.021,
            IRON,
        )
    # Rolled canvas, with folds gathered below the straps and visible end coils.
    roll = Vector((-2.24, 0, 0.937))
    half = [
        (0.0, 0.144),
        (0.08, 0.147),
        (0.14, 0.141),
        (0.18, 0.149),
        (0.29, 0.14),
        (0.315, 0.146),
        (0.36, 0.128),
        (0.4, 0.128),
        (0.46, 0.144),
        (0.51, 0.147),
        (0.546, 0.139),
        (0.57, 0.108),
    ]
    hull.lathe(roll, Y, [(-h, r) for h, r in half[:0:-1]] + half, 0x887552, 18)
    for sign in (-1, 1):
        for r in (0.096, 0.065, 0.038):
            hull.lathe(
                roll,
                Y * sign,
                [(0.568, r), (0.58, r - 0.007), (0.58, r - 0.014), (0.568, r - 0.019)],
                0x574A33,
                14,
                caps=False,
            )
        p = roll + Y * (sign * 0.38)
        hull.lathe(p, Y, [(-0.032, 0.139), (0.032, 0.139)], 0x4B3022, 18, caps=False)
        hull.box(p - X * 0.141, X * 0.014, Y * 0.077, Z * 0.065, EDGE)
        hull.box(p - X * 0.151, X * 0.009, Y * 0.047, Z * 0.04, 0x483927)
        hull.tube([p + Z * 0.107, p + X * 0.143 + Z * 0.147], 0.021, IRON)
    # A long-handled tool and retaining clips on the far rear guard.
    hull.tube([(-2.02, 0.704, 1.217), (-0.916, 0.704, 1.29)], 0.024, 0x795433, 10)
    for x in (-1.78, -1.08):
        z = 1.265 + (x + 1.78) * 0.067
        hull.tube([(x, 0.65, z - 0.073), (x, 0.65, z), (x, 0.753, z), (x, 0.753, z - 0.073)], 0.013, IRON)
    hull.box((-1.94, 0.704, 1.224), X * 0.249 + Z * 0.017, Y * 0.186, Z * 0.027, STEEL)
    hull.box((-1.943, 0.704, 1.241), X * 0.225 + Z * 0.015, Y * 0.039, Z * 0.019, IRON)


def hull_kit(hull):
    engine_deck(hull)
    # Driver's armoured visor follows the slanted front plate. Leave the dark slit open.
    axis = Vector((0.241, 0, 0.094)).normalized()
    slope = Vector((-0.094, 0, 0.241)).normalized()
    center = Vector((1.475, 0, 1.42))
    for sign in (-1, 1):
        hull.box(
            center + slope * (sign * 0.043) + axis * 0.006, Y * 0.284, slope * 0.036, axis * 0.027, IRON
        )
        hull.box(center + Y * (sign * 0.124) + axis * 0.009, Y * 0.036, slope * 0.105, axis * 0.024, STEEL)
        hull.pin(center + Y * (sign * 0.119) + axis * 0.023, axis, 0.014)
        hull.box(center + Y * (sign * 0.335) + Z * 0.026, Y * 0.015, slope * 0.245, axis * 0.013, IRON)
        for offset in (-0.06, 0.008, 0.085):
            hull.pin(center + Y * (sign * 0.383) + slope * offset, axis)
        # Front deck joints and the lower edge of the glacis.
        down = Vector((0.784, 0, -0.366))
        normal = Vector((0.366, 0, 0.784)).normalized()
        at = Vector((1.512, sign * 0.413, 1.326))
        hull.box(at + down * 0.5, down, Y * 0.022, normal * 0.014, IRON)
        for t in (0.06, 0.24, 0.42, 0.60, 0.78, 0.94):
            hull.pin(at + down * t - Y * (sign * 0.034), normal)
        hull.tube(
            [
                (2.281, sign * 0.326, 0.815),
                (2.36, sign * 0.326, 0.806),
                (2.366, sign * 0.22, 0.806),
                (2.281, sign * 0.22, 0.815),
            ],
            0.019,
            STEEL,
        )
        # Mudguard return, front sidelight and a wire lens guard on each lamp.
        for x, z in ((1.593, 1.18), (1.717, 1.18), (1.83, 1.143), (2.04, 1.052), (2.24, 0.956)):
            hull.pin((x, 0.948 * sign, z), Y * sign, 0.012)
        y = 0.524 if sign > 0 else -0.443
        lens = Vector((2.308, y, 1.185))
        hull.lathe(
            lens, X, [(-0.035, 0.079), (0.004, 0.083), (0.019, 0.075), (0.02, 0.061)], IRON, 16, caps=False
        )
        hull.lathe(lens, X, [(0.017, 0.067), (0.022, 0.065), (0.022, 0.06)], EDGE, 16, caps=False)
        for dz in (-0.028, 0.028):
            hull.tube(
                [lens + Vector((0.026, -0.071, dz)), lens + Vector((0.026, 0.071, dz))], 0.004, IRON, 6
            )
        # Paired undercarriage springs, visible in the gaps between mudguards.
        for x in (-1.231, 1.67):
            for layer in range(3):
                hull.box(
                    (x, 0.539 * sign, 0.57 + 0.028 * layer),
                    X * (0.62 + 0.12 * layer),
                    Y * 0.094,
                    Z * 0.026,
                    IRON,
                )
            hull.lathe((x, 0, 0.552), Y * sign, [(0.395, 0.088), (0.736, 0.088)], SHADOW, 10)
    for y in np.linspace(-0.398, 0.398, 9):
        hull.pin((2.296, y, 0.925), X, 0.015)
    hull.box((2.302, 0, 0.797), X * 0.021, Y * 0.394, Z * 0.1, SHADOW)
    # Tricolour and the number from the Saumur vehicle, on the vehicle's front plate.
    for i, col in enumerate((0x324B6B, 0xD4CDB1, 0x9B3425)):
        hull.box((2.315, -0.158 + i * 0.027, 0.797), X * 0.006, Y * 0.027, Z * 0.068, col)
    segments = {'9': 'abcdef', '8': 'abcdefg', '3': 'abcde', '4': 'bcdf'}
    lines = [
        (0, 0.032),
        (0.016, 0.016),
        (0, 0),
        (0.016, -0.016),
        (0, -0.032),
        (-0.016, 0.016),
        (-0.016, -0.016),
    ]
    for i, digit in enumerate('99834'):
        for code, (y, z) in zip('abcdefg', lines):
            if code in segments[digit]:
                hull.box(
                    (2.315, -0.07 + 0.056 * i + y, 0.797 + z),
                    X * 0.005,
                    Y * (0.008 if y else 0.038),
                    Z * (0.03 if y else 0.008),
                    0xE3DCC2,
                )
    # Door jamb with recessed inspection port and a hinged latch.
    hull.tube(
        [
            (x, -0.803, z)
            for x, z in [
                (-0.11, 0.874),
                (-0.07, 0.837),
                (0.56, 0.837),
                (0.61, 0.88),
                (0.61, 1.52),
                (0.56, 1.559),
                (-0.07, 1.559),
                (-0.11, 1.52),
                (-0.11, 0.874),
            ]
        ],
        0.007,
        IRON,
        6,
    )
    for z in (0.969, 1.192, 1.417):
        hull.lathe((-0.095, -0.812, z), Z, [(-0.067, 0.018), (0.067, 0.018)], STEEL, 8)
    for x in (-0.054, 0.552):
        for z in (0.902, 1.039, 1.189, 1.35, 1.502):
            hull.pin((x, -0.804, z), -Y, 0.014)
    for x in (0.063, 0.188, 0.313, 0.438):
        for z in (0.901, 1.498):
            hull.pin((x, -0.804, z), -Y, 0.014)
    hull.box((0.243, -0.814, 1.351), X * 0.306, Y * 0.027, Z * 0.128, IRON)
    hull.box((0.243, -0.83, 1.344), X * 0.246, Y * 0.012, Z * 0.052, SHADOW)
    hull.box((0.243, -0.84, 1.388), X * 0.282, Y * 0.044, Z * 0.021, LIP)
    for x in (0.112, 0.374):
        hull.pin((x, -0.832, 1.354), -Y, 0.012)
    hull.tube(
        [(0.105, -0.8, 1.096), (0.105, -0.866, 1.096), (0.28, -0.866, 1.096), (0.28, -0.8, 1.096)],
        0.013,
        STEEL,
    )
    hull.tube(
        [(-0.047, -0.74, 0.707), (-0.047, -0.87, 0.707), (0.512, -0.87, 0.707), (0.512, -0.74, 0.707)],
        0.019,
        IRON,
    )
    for x in (0.085, 0.405):
        hull.tube([(x, -0.865, 0.71), (x, -0.72, 0.836)], 0.015, STEEL)
    # Exhaust clamps. Main stack is on a sloping hull cheek.
    for z in (0.78, 1.084):
        hull.lathe((-0.543, -0.788, z), Z, [(-0.024, 0.094), (0.024, 0.094)], IRON, 14)
        hull.pin((-0.543, -0.882, z), -Y, 0.012)
    # The spare is rigidly attached here rather than to a rolling joint.
    for angle in (0, tau / 3, 2 * tau / 3):
        p = X * cos(angle) + Z * sin(angle)
        hub = Vector((0.099, 1.078, 1.007))
        hull.box(hub + p * 0.123, p * 0.241, Y * 0.02, Y.cross(p) * 0.044, STEEL)
        hull.pin(hub + p * 0.206 + Y * 0.012, Y, 0.018)
    hull.lathe((0.099, 1.076, 1.007), Y, [(0, 0.083), (0.033, 0.061)], IRON, 10)
    hull.pin((0.099, 1.112, 1.007), Y, 0.035)


def turret_kit(turret, gun):
    # Wrap the rivet lines around the original APX-style curved rear wall.
    path = [
        (-0.845, 0, 2.152),
        (-0.789, 0.288, 2.157),
        (-0.627, 0.531, 2.172),
        (-0.385, 0.694, 2.193),
        (-0.099, 0.751, 2.218),
        (0.195, 0.68, 2.244),
    ]
    for sign in (-1, 1):
        for i, (a, b) in enumerate(pairwise(path)):
            a, b = Vector(a), Vector(b)
            a.y *= sign
            b.y *= sign
            outward = Z.cross(b - a).normalized() * sign
            for t in (0.22, 0.76):
                p = a.lerp(b, t)
                for z in (1.622, p.z - 0.057):
                    turret.pin((p.x, p.y, z), outward, 0.015)
            if i in (2, 4):
                turret.tube([(a.x, a.y, 1.6), a - Z * 0.016], 0.007, IRON, 6)
            turret.tube([a + outward * 0.001 - Z * 0.01, b + outward * 0.001 - Z * 0.01], 0.009, LIP, 6)
        # Armoured observation hood, shadowed channel and glass glint.
        wall = Vector((-0.244, 0.723 * sign, 1.919))
        normal = Vector((-0.057, 0.286 * sign, 0)).normalized()
        tangent = Vector((0.286, 0.057 * sign, 0)).normalized()
        for dist, w, h, col in (
            (0.008, 0.218, 0.14, IRON),
            (0.026, 0.177, 0.087, LIP),
            (0.042, 0.154, 0.043, SHADOW),
        ):
            turret.box(wall + normal * dist, tangent * w, normal * 0.024, Z * h, col)
        turret.box(wall + normal * 0.057 + Z * 0.008, tangent * 0.124, normal * 0.008, Z * 0.008, 0x788F90)
        turret.box(wall + normal * 0.031 + Z * 0.071, tangent * 0.234, normal * 0.077, Z * 0.026, OLIVE)
        for step in (-0.093, 0.093):
            turret.pin(wall + tangent * step + normal * 0.02, normal, 0.012)
        # Twin roof hatch handles and raised hinge pins.
        y = 0.294 * sign
        turret.tube(
            [(-0.168, y, 2.203), (-0.168, y, 2.279), (0.004, y, 2.293), (0.004, y, 2.231)], 0.014, STEEL
        )
        for off in (-0.17, 0.17):
            turret.lathe((-0.31, y + off, 2.224), Y, [(-0.079, 0.018), (0.079, 0.018)], STEEL, 8)
        for x in (-0.21, -0.065, 0.066):
            turret.pin((x, y + sign * 0.191, 2.242 + x * 0.093), Z, 0.012)
        # Turret rear access hatch.
        for z in (1.757, 1.989):
            turret.pin((-0.874, sign * 0.15, z), -X, 0.014)
        turret.box((-0.876, sign * 0.166, 1.875), X * 0.022, Y * 0.043, Z * 0.114, IRON)
    turret.tube(
        [(-0.859, -0.09, 1.898), (-0.924, -0.09, 1.898), (-0.924, 0.09, 1.898), (-0.859, 0.09, 1.898)],
        0.012,
        STEEL,
    )
    # Gun collar, recoil sleeve, muzzle lip and coaxial cooling jacket follow Recoil.
    axis = Vector((0, -0.073, 1.865))
    for a, b, r, col in (
        (0.901, 0.951, 0.106, IRON),
        (0.951, 0.976, 0.089, LIP),
        (1.018, 1.068, 0.074, STEEL),
        (1.086, 1.113, 0.061, IRON),
        (2.33, 2.361, 0.062, STEEL),
    ):
        gun.lathe(
            axis, X, [(a, r * 0.94), (a + 0.005, r), (b - 0.005, r), (b, r * 0.94)], col, 16, caps=False
        )
    for k in range(8):
        p = Y * cos(k * tau / 8) + Z * sin(k * tau / 8)
        gun.pin(axis + X * 0.952 + p * 0.091, X, 0.011)
    for y in (-0.126, 0.177):
        for z in (1.7, 1.766, 1.952):
            gun.pin((0.912, y, z), X, 0.015)
    gun.lathe((0.913, 0.17, 1.88), X, [(0, 0.052), (0.045, 0.052), (0.06, 0.031)], IRON, 12)
    gun.lathe((1.015, 0.17, 1.88), X, [(0, 0.025), (0.029, 0.025), (0.029, 0.012)], STEEL, 10, caps=False)


def finish_panhard(root, body, turret, slide, axles):
    root['changes'] += ' New treaded wheels, fasteners, vents, optics and field camouflage.'
    field_paint(body.children_recursive, turret.location.x)
    for name, color in {
        'metal': 0x593B2C,
        'dark_metal': IRON,
        'light': 0xFFEDBF,
        'glass': 0x293F44,
        'second': SHADOW,
        'void': 0x11130F,
        'red_lights': 0x982A1D,
        'material': 0xA13225,
        'blue': 0x294570,
        'white': 0xE2DAC4,
    }.items():
        reflective = name in ('light', 'glass', 'red_lights')
        shader(bpy.data.materials[name], color, 0.22 if reflective else 0.78)
    mat = bpy.data.materials.new('AMD 178 hardware')
    bsdf = shader(mat, 0xFFFFFF, 0.65, 0.29)
    attr = mat.node_tree.nodes.new('ShaderNodeVertexColor')
    attr.layer_name = 'Color'
    attr.location = (-480, 230)
    mat.node_tree.links.new(attr.outputs['Color'], bsdf.inputs['Base Color'])
    wheels = mat.copy()
    wheels.name = 'AMD 178 wheels'
    shader(wheels, 0xFFFFFF, 0.85, 0.055)
    wheel = road_wheel(axles[0]['rollingRadius']).mesh('AMD 178 wheel', wheels)
    for axle in axles:
        attach(axle, wheel, turn=pi if axle.location.y < 0 else 0)
    attach(body, wheel, (0.099, 0.91, 1.007))
    hull, head, gun = Batch(), Batch(), Batch()
    hull_kit(hull)
    turret_kit(head, gun)
    for batch, parent, name in [
        (hull, body, 'Hull fittings'),
        (head, turret, 'Turret fittings'),
        (gun, slide, 'Gun fittings'),
    ]:
        attach(parent, batch.mesh(name, mat))
