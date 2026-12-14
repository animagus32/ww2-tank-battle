"""Procedural railway crossing and goods yard for the station battlefield.

Blender coordinates: +X east, +Y north. The game reads z = -Y, so a Blender
northing becomes a negative game z. Everything in this file is rebuildable
source; the baked surface and the landscape GLB are regenerated with

    blender -b -P tools/blender/bocage/export_arcade.py -- --map station

The station is a fictional single-line French railway: a through station with
an island platform, a goods shed, two freight yards and a road level crossing.
Masonry, roofs, joinery and signage reuse the vocabulary of the Normandy
town so both battlefields read as the same painted scale model.
"""
import math
import random

import bpy
from mathutils import Vector, noise
from geometry import Part, MATERIALS
from freight import packing_case
from hamlet import cottage
from mapspec import MapSpec
from planted_banks import planted_bank
from town import (
    FIELD_X, FIELD_Y, _add_chimney, _add_clock_face, _add_plaster_patches,
    _add_recessed_door, _ensure_materials, _roof_slabs, _windows_band,
)
from vehicles import lettering

# --- Layout tables ------------------------------------------------------
# Track table: (id, northing, x_start, x_end). Every track runs east-west.
TRACKS = (
    ('T1', 14.0, -100.0, 100.0),   # through line
    ('T2', 32.0, -40.0, 40.0),     # loop line
    ('T3', 5.0, 28.0, 66.0),       # east goods line
    ('T4', 43.0, -48.0, 2.0),      # west goods yard, road one
    ('T5', 53.0, -48.0, 2.0),      # west goods yard, road two
    ('T6', 43.0, 18.0, 66.0),      # east goods yard
    ('T7', 21.0, 50.0, 76.0),      # engine shed spur
)

# Road table: (id, axis, value, a, b, half width).
ROADS = (
    ('R1', 'ns', 12.0, -70.0, 52.0, 3.5),    # station road, crosses T1 and T2
    ('R2', 'ew', -16.0, -76.0, 76.0, 3.5),   # station street
    ('R3', 'ns', -62.0, -48.0, -16.0, 3.0),  # west farm lane
    ('R4', 'ns', 58.0, -16.0, 4.0, 3.0),    # goods yard spur
    ('R5', 'ew', -48.0, -100.0, 100.0, 3.0),  # southern staging road
    ('R6', 'ns', 70.0, -48.0, -16.0, 3.0),  # east connector
)

# Cobbled station forecourt: (x_min, x_max, y_min, y_max)
PLAZA_BOUNDS = (-26.0, 6.0, -13.0, 4.0)

CROSSING_X = 12.0          # the station road crosses the line here
PLATFORM = (-30.0, 2.0, 14.9, 24.4, 0.95)   # x0, x1, y0, y1, height
RAMP_LENGTH = 8.0
STATION_HOUSE = (-14.0, 21.4, 16.0, 3.4, 6.2)  # centre x, y, width, depth, height
PLATFORM_WALK_Y = 16.4    # centre of the open walkway between the platform edge and the house
GOODS_SHED = (38.0, -4.0, 20.0, 6.0, 6.4)    # centre x, y, width, depth, height
LOADING_DOCK = (42.0, 2.5, 24.0, 2.0, 1.1)   # centre x, y, width, depth, height
ENGINE_SHED = (73.0, 21.0, 22.0, 7.0, 8.0)   # centre x, y, width, depth, height
WATER_TOWER = (-70.0, 22.0, 3.2, 12.5)       # centre x, y, radius, height
SIGNAL_BOX = (4.5, 8.5, 6.0, 4.5, 9.0)       # centre x, y, width, depth, height
GATE_HUT = (19.0, 10.0, 4.5, 3.5, 3.2)      # centre x, y, width, depth, height

# Freight wagons: (northing, x, kind). Groups keep a clear gap of ten metres.
WAGONS = (
    (43.0, -42.0, 'box'), (43.0, -31.0, 'open'), (43.0, -10.0, 'flat'),
    (53.0, -40.0, 'tank'), (53.0, -29.0, 'box'), (53.0, -9.0, 'open'),
    (43.0, 24.0, 'box'), (43.0, 35.0, 'open'), (43.0, 56.0, 'flat'),
    (5.0, 34.0, 'tank'), (5.0, 45.0, 'box'),
    (14.0, 74.0, 'open'), (14.0, 85.0, 'flat'),
    (14.0, -80.0, 'box'), (14.0, -69.0, 'tank'),
)

# Village houses: (x, y, width, depth, height, yaw degrees)
HOUSES = (
    (-46.0, -30.0, 9.6, 6.8, 6.2, 2.0),
    (-28.0, -31.0, 8.4, 6.2, 5.6, -4.0),
    (-8.0, -30.0, 10.4, 7.0, 6.6, 3.0),
    (22.0, -30.0, 9.4, 6.6, 5.9, -2.0),
    (40.0, -31.0, 8.6, 6.2, 6.3, 5.0),
    (58.0, -30.0, 8.8, 6.4, 5.7, -3.0),
    (-46.0, -7.0, 8.6, 5.8, 5.8, 1.0),
    (24.0, -7.0, 8.8, 5.8, 6.0, -1.0),
)

# Hawthorn hedges: (x, y, length). Soft cover, never on a road or a track.
HEDGES = (
    (-30.0, -60.0, 22.0), (-4.0, -60.0, 18.0), (24.0, -60.0, 24.0),
    (52.0, -60.0, 16.0), (-78.0, -26.0, 18.0), (-78.0, 2.0, 14.0),
    (-52.0, -62.0, 16.0), (80.0, -60.0, 18.0),
    (-92.0, 40.0, 16.0), (90.0, 30.0, 18.0),
)

# Crest surveyed in Blender metres, profile (fraction, soil rise, hawthorn height),
# and side of the crest facing the railway (+1 left, -1 right along the line).
# The wagon pairs on T4/T5 and T6 leave through passages near X -21 and +44.
RAIL_BANKS = (
    ('West main line',
     ((-86,8.6),(-80,9.2),(-75,7.2),(-70,7.5),(-65,9.0)),
     ((0,.06,.28),(.17,.88,1.35),(.32,1.75,2.05),(.52,1.35,1.48),(.69,.62,.72),(.81,.85,1.05),(1,.08,.30)), 1),
    ('Platform approach',
     ((-50,8.9),(-45,8.4),(-40,7.2),(-36,8.0),(-30,8.8)),
     ((0,.08,.30),(.23,.48,.67),(.39,1.10,1.32),(.56,.68,.55),(.76,1.48,1.62),(1,.06,.27)), 1),
    ('Eastern main line',
     ((68,7.2),(73,8.5),(78,8.7),(84,7.0),(90,8.4)),
     ((0,.08,.28),(.19,1.22,1.30),(.43,1.78,2.22),(.56,1.02,1.40),(.70,.45,.60),(.83,.76,1.05),(1,.09,.27)), 1),
    ('Crossing road shoulder',
     ((5.9,35.5),(5.6,38.5),(6.1,43.5),(5.1,47.8),(5.4,50.5)),
     ((0,.07,.28),(.23,1.10,1.47),(.43,1.80,2.18),(.62,1.56,1.62),(.81,.48,.72),(1,.06,.25)), 1),
    ('West goods outer bank',
     ((-51,57.6),(-46,58.1),(-41,59.7),(-37,58.8),(-29,58.0)),
     ((0,.08,.30),(.19,1.04,1.24),(.38,1.77,2.18),(.54,1.20,1.40),(.70,.58,.66),(.81,.78,1.08),(1,.06,.25)), -1),
    ('West goods exit',
     ((-14.6,58.0),(-11.5,59.0),(-8.1,59.6),(-5,60.5)),
     ((0,.07,.27),(.24,.49,.71),(.49,1.04,1.46),(.72,.78,.86),(1,.08,.30)), -1),
    ('East goods yard',
     ((19.6,50.7),(24,51.1),(28,50.0),(33.6,49.6),(38,50.8)),
     ((0,.07,.28),(.18,.77,1.00),(.40,1.66,1.94),(.58,1.34,1.62),(.76,.48,.68),(1,.07,.25)), -1),
    ('East flatcar siding',
     ((51.2,50.6),(55.8,49.0),(60,49.5),(64.5,51.7)),
     ((0,.06,.26),(.22,.39,.65),(.43,1.08,1.35),(.62,.83,1.04),(.78,.49,.47),(1,.08,.28)), -1),
)

# Field trees: soft cover that frames the yard without blocking the lanes.
TREES = (
    (-92.0, 6.0), (-86.0, -16.0), (-74.0, -6.0), (-90.0, 24.0), (-78.0, 34.0),
    (-46.0, -40.0), (-36.0, -38.0), (-52.0, -24.0), (-40.0, -22.0),
    (28.0, -40.0), (38.0, -36.0), (30.0, -24.0), (46.0, -24.0),
    (-20.0, 62.0), (0.0, 63.0), (26.0, 64.0), (48.0, 63.0), (72.0, 60.0),
    (-88.0, -30.0), (-70.0, -40.0), (52.0, -42.0), (88.0, -8.0),
)

# Poplars: tall narrow accents along the station road and the goods spur.
POPLARS = (
    (-2.0, 24.0), (26.0, 24.0), (-2.0, 30.0), (26.0, 30.0),
    (4.0, -6.0), (20.0, -6.0), (-60.0, -8.0), (-52.0, -8.0),
)

# Destructible brick barricades, set beside the lanes and inside the square.
BRICKS = (
    (-16.0, -4.0), (2.0, -4.0), (-16.0, -9.0), (2.0, -9.0),
    (-30.0, -11.5), (24.0, -11.5), (-48.0, -11.5), (40.0, -11.5),
    (-70.0, -24.0), (-70.0, -44.0), (-34.0, 46.0), (48.0, 38.0),
)

# AI patrol waypoints along the roads and through the yard.
PATROL = (
    (-84.0, -48.0), (-62.0, -48.0), (-62.0, -30.0), (-62.0, -16.0),
    (-40.0, -16.0), (-8.0, -16.0), (12.0, -16.0), (40.0, -16.0),
    (58.0, -16.0), (58.0, -4.0), (70.0, -30.0), (86.0, -48.0),
    (12.0, -6.0), (12.0, 8.0), (12.0, 14.0), (12.0, 24.0),
    (12.0, 40.0), (-30.0, 8.0), (40.0, 8.0),
)

LANDMARKS = (
    ('车站', -14.0, 21.4),
    ('道口', 12.0, 14.0),
    ('货场', 40.0, 43.0),
    ('机务段', 73.0, 21.0),
    ('货棚', 38.0, -4.0),
)

BALLAST_H = 0.22
SLEEPER_H = 0.16
RAIL_H = 0.15
GAUGE = 1.435
LEAF_MATS = ('Leaf shadow', 'Leaf olive', 'Leaf sage', 'Leaf light')


# --- Ground --------------------------------------------------------------
def station_plaza_distance(x, y):
    x0, x1, y0, y1 = PLAZA_BOUNDS
    return math.hypot(max(x0 - x, 0.0, x - x1), max(y0 - y, 0.0, y - y1))


def station_is_plaza(x, y):
    x0, x1, y0, y1 = PLAZA_BOUNDS
    return x0 <= x <= x1 and y0 <= y <= y1


def station_road_distance(x, y):
    """Distance in metres from (x, y) to the nearest road centreline or square."""
    best = 1e9
    for _rid, axis, value, a, b, _half in ROADS:
        if axis == 'ns':
            dx, dy = abs(x - value), max(a - y, y - b, 0.0)
        else:
            dx, dy = max(a - x, x - b, 0.0), abs(y - value)
        best = min(best, math.hypot(dx, dy))
    return min(best, station_plaza_distance(x, y))


def station_elevation(x, y):
    """Yard floor: graded flat around the platforms, gently rolling beyond."""
    n = noise.noise_vector(Vector((x * 0.16, y * 0.16, 3.7))).x
    d = station_road_distance(x, y)
    verge = max(0.0, min(1.0, (d - 2.0) / 1.9))
    shoulder = (0.09 + 0.05 * math.sin(0.19 * x + 0.12 * y) + 0.07 * n) * verge
    rut = -0.028 * math.exp(-((d - 1.15) / 0.36) ** 2)
    yard = max(0.0, min(1.0, (26.0 - max(abs(x) * 0.5, abs(y))) / 16.0))
    swell = 0.08 * math.sin(x * 0.029 + 0.6) * math.cos(y * 0.034) * (1.0 - yard)
    return max(0.0, min(1.2, 0.05 + 0.018 * n + shoulder + rut + swell))


def _rail_head(x, y):
    """Height of the rail head above the local ground."""
    return station_elevation(x, y) + BALLAST_H + SLEEPER_H + RAIL_H


def station_drive_surface(x, y):
    x0, x1, y0, y1, _ = PLATFORM
    # Half-metre samples along the drop. Leave the west ramp mouth open.
    edge = ((x0-RAMP_LENGTH < x <= x1 and min(abs(y-y0), abs(y-y1)) <= .25)
            or (y0 <= y <= y1 and abs(x-x1) <= .25))
    for tid, cy, left, right in TRACKS:
        if not left <= x <= right or abs(y-cy) >= 1.95:
            continue
        if tid in ('T1', 'T2') and abs(x-CROSSING_X) <= 4.6:
            break
        # The narrow rail heads fall between raster samples. Bridge the two
        # heads under the tracks and ease the support down across the ballast.
        shoulder = min(1.0, (1.95-abs(y-cy))/(1.95-GAUGE/2))
        return station_elevation(x, cy) + shoulder*(BALLAST_H+SLEEPER_H+RAIL_H), edge
    return -1.0, edge


# --- Shared building helpers --------------------------------------------
def _masonry(p, w, d, h, wall='Old brick', seed=None, quoins=True):
    """Brick shell with a stone plinth, corner quoins and a soldier course."""
    rng = random.Random(seed) if seed is not None else None
    p.box((0.0, 0.0, h / 2.0 - 0.02), (w, d, h + 0.04), wall)
    p.box((0.0, 0.0, 0.28), (w + 0.16, d + 0.16, 0.60), 'Grey stone')
    p.box((0.0, 0.0, h - 0.14), (w + 0.12, d + 0.12, 0.18), 'Pale stone')
    if quoins:
        for sx in (-1, 1):
            for sy in (-1, 1):
                for k in range(int(h / 0.70)):
                    qx = 0.38 if k % 2 == 0 else 0.28
                    qy = 0.28 if k % 2 == 0 else 0.38
                    p.box((sx * (w / 2.0 - 0.07), sy * (d / 2.0 - 0.07), 0.76 + k * 0.70),
                          (qx, qy, 0.30), 'Pale stone')
    if rng is not None:
        _add_plaster_patches(p, w, d, h, seed)


def _gable_roof(p, w, d, eaves, pitch, roof_mat, trim='Dark stone', gable='Limewash'):
    """Pitched roof with projecting eaves, a ridge cap and closed gable ends."""
    half_d = d / 2.0 + 0.32
    ridge_z = eaves + pitch * (d / 2.0)
    slope = math.hypot(half_d, pitch * half_d)
    angle = math.atan(pitch)
    for side in (-1, 1):
        mid_y = side * half_d * 0.5
        mid_z = ridge_z - abs(mid_y) * pitch + 0.05
        p.box((0.0, mid_y, mid_z), (w + 0.5, slope, 0.15), roof_mat, (-side * angle, 0.0, 0.0))
        p.box((0.0, side * (half_d - 0.05), ridge_z - half_d * pitch - 0.03), (w + 0.54, 0.08, 0.16), 'Creosote')
    p.box((0.0, 0.0, ridge_z + 0.10), (w + 0.58, 0.22, 0.18), trim)
    p.rings([[(x, -d / 2.0, eaves - 0.02), (x, d / 2.0, eaves - 0.02), (x, 0.0, ridge_z)]
             for x in (-w / 2.0, w / 2.0)], gable)


def _sign(coll, parent, text, loc, size, mat='Ivory marking', side=-1):
    """Stencilled lettering on a painted board."""
    lettering(text, loc, size, side, mat, coll, parent)


def _mark(obj, solid=False, soft=False):
    if solid:
        obj['solid'] = True
    if soft:
        obj['soft'] = True
    return obj


def _plot(obj, x, y, w, d, yaw_deg, kind, ruined=False, z=None):
    obj.location = (x, y, station_elevation(x, y) - 0.05 if z is None else z)
    obj.rotation_euler.z = math.radians(yaw_deg)
    obj['plot'] = [w, d]
    obj['ruined'] = ruined
    obj['kind'] = kind
    return _mark(obj, solid=True)


def _bucket(p, x, y, z, r=0.28, h=0.52, mat='Rust steel'):
    """Riveted drum or churn with iron hoops."""
    p.tube((x, y, z), (x, y, z + h), r, r, mat, 12, False)
    for hz in (h * 0.22, h * 0.68):
        p.tube((x, y, z + hz), (x, y, z + hz + 0.04), r * 1.08, r * 1.08, 'Cast iron', 12, False)
    p.tube((x, y, z + h), (x, y, z + h + 0.05), r * 0.92, r * 0.88, 'Cast iron', 12, False)


def _barrow(p, x, y, z, yaw=0.0, load='Timber'):
    """Platform barrow with a plank bed, iron handles and a single wheel."""
    p.box((x, y, z + 0.52), (1.45, 0.78, 0.10), 'Pale timber', (0.0, 0.0, yaw))
    for side in (-1, 1):
        p.box((x - math.sin(yaw) * side * 0.38, y + math.cos(yaw) * side * 0.38, z + 0.64),
              (1.45, 0.08, 0.24), 'Pale timber', (0.0, 0.0, yaw))
    p.tube((x + math.cos(yaw) * 0.78, y + math.sin(yaw) * 0.78, z + 0.52),
           (x + math.cos(yaw) * 0.78, y + math.sin(yaw) * 0.78, z + 0.16), 0.16, 0.16, 'Rust steel', 10)
    p.box((x, y, z + 0.62), (0.80, 0.55, 0.34), load, (0.0, 0.0, yaw + 0.12))


# --- Track bed, sleepers and rails ---------------------------------------
def _ballast(part, x0, x1, y, gap=None, step=9.0):
    """Ballast prism 3.9 m across the foot and 0.22 m high."""
    spans = [(x0, x1)]
    if gap:
        spans = [(x0, gap[0]), (gap[1], x1)]
    for a, b in spans:
        if b - a < 0.4:
            continue
        n = max(1, int(math.ceil((b - a) / step)))
        for i in range(n):
            xa = a + (b - a) * i / n
            xb = a + (b - a) * (i + 1) / n
            za = station_elevation(xa, y) - 0.05
            zb = station_elevation(xb, y) - 0.05
            part.shape([(xa, y - 1.55, za + BALLAST_H), (xb, y - 1.55, zb + BALLAST_H),
                        (xb, y + 1.55, zb + BALLAST_H), (xa, y + 1.55, za + BALLAST_H)],
                       [(0, 1, 2, 3)], 'Grey stone')
            part.shape([(xa, y + 1.55, za + BALLAST_H), (xb, y + 1.55, zb + BALLAST_H),
                        (xb, y + 1.95, zb), (xa, y + 1.95, za)],
                       [(0, 1, 2, 3)], 'Dust')
            part.shape([(xa, y - 1.95, za), (xb, y - 1.95, zb),
                        (xb, y - 1.55, zb + BALLAST_H), (xa, y - 1.55, za + BALLAST_H)],
                       [(0, 1, 2, 3)], 'Dust')


def _sleepers(part, x0, x1, y, gap=None):
    spans = [(x0, x1)]
    if gap:
        spans = [(x0, gap[0]), (gap[1], x1)]
    for a, b in spans:
        n = int((b - a) / 0.78)
        for i in range(n):
            x = a + 0.4 + i * 0.78
            z = station_elevation(x, y) + BALLAST_H + SLEEPER_H * 0.5 - 0.02
            part.box((x, y, z), (0.28, 2.62, SLEEPER_H), 'Creosote')


def _rails(part, x0, x1, y, gap=None):
    spans = [(x0, x1)]
    if gap:
        spans = [(x0, gap[0]), (gap[1], x1)]
    for a, b in spans:
        if b - a < 0.4:
            continue
        za = station_elevation((a + b) * 0.5, y) + BALLAST_H + SLEEPER_H + RAIL_H * 0.5
        for side in (-1, 1):
            part.box(((a + b) * 0.5, y + side * GAUGE * 0.5, za), (b - a, 0.08, RAIL_H), 'Rust steel')
            part.box(((a + b) * 0.5, y + side * GAUGE * 0.5, za - RAIL_H * 0.5 - 0.04),
                     (b - a, 0.15, 0.08), 'Rust steel')


def _build_tracks(coll):
    bed, ties, rails = Part(), Part(), Part()
    for tid, y, x0, x1 in TRACKS:
        gap = (CROSSING_X - 4.6, CROSSING_X + 4.6) if tid in ('T1', 'T2') else None
        _ballast(bed, x0, x1, y, gap)
        _sleepers(ties, x0, x1, y, gap)
        _rails(rails, x0, x1, y, gap)
    _mark(bed.finish('Station ballast beds', coll))
    _mark(ties.finish('Station sleepers', coll))
    _mark(rails.finish('Station rails', coll))


# --- Platform, station house and the crossing ---------------------------
def _build_platform(coll):
    x0, x1, y0, y1, h = PLATFORM
    deck, coping, fittings = Part(), Part(), Part()
    seg = 4.0
    n = int(math.ceil((x1 - x0) / seg))
    for i in range(n):
        xa = x0 + (x1 - x0) * i / n
        xb = x0 + (x1 - x0) * (i + 1) / n
        za = station_elevation((xa + xb) * 0.5, y0) - 0.25
        zb = station_elevation((xa + xb) * 0.5, y1) - 0.25
        deck.shape([(xa, y0, za), (xb, y0, za), (xb, y0, za+h+.25), (xa, y0, za+h+.25)], [(0, 1, 2, 3)], 'Grey stone')
        deck.shape([(xb, y1, zb), (xa, y1, zb), (xa, y1, zb+h+.25), (xb, y1, zb+h+.25)], [(0, 1, 2, 3)], 'Grey stone')
        if i == n-1:
            deck.shape([(xb,y0,za), (xb,y1,zb), (xb,y1,zb+h+.25), (xb,y0,za+h+.25)],
                       [(0,1,2,3)], 'Grey stone')
        deck.shape([(xa, y0, za + h + 0.25), (xb, y0, za + h + 0.25),
                    (xb, y1, zb + h + 0.25), (xa, y1, zb + h + 0.25)],
                   [(0, 1, 2, 3)], 'Curb stone')
    # Flagstone paving laid course by course, each slab a shade apart from its neighbours.
    cols, rows = 20, 6
    for ix in range(cols):
        for iy in range(rows):
            xa = x0 + (x1 - x0) * ix / cols + 0.035
            xb = x0 + (x1 - x0) * (ix + 1) / cols - 0.035
            ya = y0 + (y1 - y0) * iy / rows + 0.035
            yb = y0 + (y1 - y0) * (iy + 1) / rows - 0.035
            za = station_elevation((xa + xb) * 0.5, ya) + h + 0.015
            zb = station_elevation((xa + xb) * 0.5, yb) + h + 0.015
            lift = ((ix * 7 + iy * 5) % 5 - 2) * 0.009
            mat = 'Curb stone' if (ix + iy) % 3 else 'Pale stone'
            deck.shape([(xa, ya, za + lift), (xb, ya, za + lift),
                        (xb, yb, zb + lift), (xa, yb, zb + lift)], [(0, 1, 2, 3)], mat)
    for side, y in ((-1, y0), (1, y1)):
        z = station_elevation((x0 + x1) * 0.5, y) + h - 0.01
        coping.box(((x0 + x1) * 0.5, y + side * 0.16, z), (x1 - x0, 0.32, 0.12), 'Pale stone')
        # Painted white platform edge line just behind the coping.
        coping.box(((x0 + x1) * 0.5, y + side * 0.48, z + 0.02), (x1 - x0, 0.16, 0.02), 'Ivory marking')
    # Platform lamps along the open walkway, a canopy and running-in boards.
    for x in (-27.0, -23.5, -5.0):
        z = station_elevation(x, PLATFORM_WALK_Y) + h
        y = PLATFORM_WALK_Y - 0.7
        fittings.tube((x, y, z), (x, y, z + 3.1), 0.07, 0.05, 'Cast iron', 6, False)
        fittings.tube((x, y, z + 3.05), (x, y, z + 3.35), 0.09, 0.19, 'Cast iron', 6, False)
        fittings.tube((x, y, z + 3.30), (x, y, z + 3.62), 0.15, 0.17, 'Warm glow', 6, False)
        fittings.tube((x, y, z + 3.58), (x, y, z + 3.80), 0.20, 0.05, 'Cast iron', 6, False)
    for x in (-2.0, 3.0):
        for y in (y0 + 0.6, y1 - 0.6):
            z = station_elevation(x, y) + h
            fittings.tube((x, y, z), (x, y, z + 3.5), 0.09, 0.07, 'Cast iron', 6, False)
    # Open shelter over the east end of the walkway with a scalloped valance.
    cx_can, cy_can = 0.0, 17.6
    z = station_elevation(cx_can, cy_can) + h + 3.6
    fittings.box((cx_can, cy_can, z), (6.6, 5.4, 0.12), 'Slate dark')
    fittings.box((cx_can, cy_can + 2.6, z + 0.16), (6.6, 0.22, 0.20), 'Dark stone')
    for x in (-2.6, 0.4):
        for y in (cy_can - 2.1, cy_can + 2.1):
            fittings.tube((x, y, station_elevation(x, y) + h), (x, y, z - 0.10),
                          0.09, 0.07, 'Cast iron', 6, False)
    fittings.box((cx_can, cy_can - 2.72, z - 0.26), (6.6, 0.09, 0.28), 'Creosote')
    for k in range(15):
        fittings.box((cx_can - 3.0 + k * 0.44, cy_can - 2.76, z - 0.48), (0.20, 0.07, 0.20), 'Creosote')
    # Running-in boards beside the house: a step and a kerb ramp down to the ballast.
    for x in (-24.0, -4.0):
        z = station_elevation(x, y0 + 1.1) + h
        fittings.box((x, y0 + 0.95, z - 0.24), (2.60, 1.90, 0.24), 'Grey stone')
        fittings.box((x, y0 + 0.35, z - 0.30), (2.20, 0.70, 0.18), 'Pale stone')
    _mark(deck.finish('Station platform', coll), solid=True)['driveSurface'] = True
    ramp = Part()
    foot = x0-RAMP_LENGTH
    low = [station_elevation(foot, y) for y in (y0, y1)]
    high = [station_elevation(x0, y)+h for y in (y0, y1)]
    ramp.shape([(foot,y0,low[0]), (x0,y0,high[0]), (x0,y1,high[1]), (foot,y1,low[1]),
                (x0,y0,high[0]-h-.10), (x0,y1,high[1]-h-.10)],
               [(0,1,2,3), (0,4,1), (2,5,3)], 'Curb stone')
    ramp.finish('Station west platform ramp', coll)['driveSurface'] = True
    _mark(coping.finish('Platform coping stones', coll))
    _mark(fittings.finish('Platform lamps and canopy', coll))


def _build_station_house(coll):
    cx, cy, w, d, h = STATION_HOUSE
    rng = random.Random(4471)
    p = Part()
    _masonry(p, w, d, h, seed=4471)
    _roof_slabs(p, w, d, h, 0.66, 'Slate dark', dormers=1)
    # Tall booking-hall windows with stone sills, lintels and green shutters.
    for u in (-w * 0.36, -w * 0.12, w * 0.12, w * 0.36):
        y = -d / 2.0 - 0.03
        p.box((u, y, 2.25), (1.12, 0.09, 2.30), 'Periscope glass')
        p.box((u, y - 0.05, 2.25), (0.06, 0.05, 2.26), 'Creosote')
        p.box((u, y - 0.05, 2.25), (1.08, 0.05, 0.06), 'Creosote')
        p.box((u, y - 0.06, 1.02), (1.34, 0.18, 0.14), 'Pale stone')
        p.box((u, y - 0.05, 3.46), (1.38, 0.16, 0.18), 'Pale stone')
        for sx in (-1, 1):
            p.box((u + sx * 0.66, y + 0.02, 2.25), (0.26, 0.06, 2.34), 'Shutter green')
    # Booking-hall doorway with stone jambs and a fanlight.
    p.box((0.0, -d / 2.0 - 0.02, 1.20), (1.24, 0.10, 2.34), 'Creosote')
    p.box((0.0, -d / 2.0 - 0.07, 2.52), (1.22, 0.08, 0.36), 'Periscope glass')
    for sx in (-1, 1):
        p.box((sx * 0.72, -d / 2.0 - 0.06, 1.22), (0.20, 0.18, 2.40), 'Pale stone')
        # Panelled door leaf with a moulded rail and an iron handle.
        p.box((sx * 0.29, -d / 2.0 - 0.09, 1.16), (0.52, 0.06, 2.26), 'Shutter green')
        p.box((sx * 0.29, -d / 2.0 - 0.13, 1.60), (0.42, 0.04, 0.70), 'Shutter green')
        p.box((sx * 0.29, -d / 2.0 - 0.13, 0.72), (0.42, 0.04, 0.62), 'Shutter green')
        p.box((sx * 0.07, -d / 2.0 - 0.14, 1.16), (0.04, 0.04, 2.26), 'Shutter green')
        p.box((sx * 0.12, -d / 2.0 - 0.17, 1.10), (0.06, 0.06, 0.26), 'Aged brass')
    p.box((0.0, -d / 2.0 - 0.08, 2.48), (1.66, 0.22, 0.20), 'Pale stone')
    p.box((0.0, -d / 2.0 - 0.30, 0.15), (1.86, 0.60, 0.30), 'Grey stone')
    # Booking-office windows on the rear face.
    for u in (-w * 0.30, 0.0, w * 0.30):
        y = d / 2.0 + 0.03
        p.box((u, y, 2.20), (1.18, 0.09, 2.10), 'Periscope glass')
        p.box((u, y + 0.05, 2.20), (0.06, 0.05, 2.06), 'Creosote')
        p.box((u, y + 0.05, 2.26), (1.14, 0.05, 0.06), 'Creosote')
        p.box((u, y + 0.06, 1.04), (1.36, 0.18, 0.14), 'Pale stone')
    # Platform canopy on iron columns with a scalloped timber valance.
    for u in (-w * 0.40, -w * 0.14, w * 0.14, w * 0.40):
        p.box((u, -d / 2.0 - 1.05, 2.90), (0.14, 0.14, 2.94), 'Cast iron')
        p.box((u, -d / 2.0 - 0.62, 4.22), (0.12, 1.10, 0.12), 'Cast iron', (0.30, 0.0, 0.0))
    p.box((0.0, -d / 2.0 - 0.98, 4.40), (w + 0.7, 2.55, 0.12), 'Slate grey')
    p.box((0.0, -d / 2.0 - 2.24, 4.12), (w + 0.7, 0.09, 0.30), 'Creosote')
    for k in range(int((w + 0.7) / 0.42)):
        p.box((-w / 2.0 - 0.2 + k * 0.42, -d / 2.0 - 2.24, 3.94), (0.20, 0.07, 0.20), 'Creosote')
    # Nameboard hanging from the canopy edge over the platform, and a clock on the gable end.
    p.box((0.0, -d / 2.0 - 2.18, 3.52), (5.0, 0.12, 0.72), 'Signboard')
    p.box((0.0, -d / 2.0 - 2.25, 3.52), (4.6, 0.05, 0.05), 'Aged brass')
    p.box((0.0, -d / 2.0 - 2.25, 3.52), (5.2, 0.05, 0.09), 'Aged brass')
    for sx in (-2.0, 2.0):
        p.rod([(sx, -d / 2.0 - 2.18, 3.86), (sx, -d / 2.0 - 2.18, 4.10)], 0.035, 'Cast iron', 6)
    _add_clock_face(p, (w / 2.0 + 0.04, 0.0, h + 1.20), '+X', 0.46)
    _add_chimney(p, -w * 0.28, d * 0.20, h + 0.95, 2.40, 0.80, 0.80, 2)
    obj = p.finish('Station house', coll)
    _plot(obj, cx, cy, w, d, 0.0, 'station', z=station_elevation(cx, cy) + PLATFORM[4] - 0.05)
    _sign(coll, obj, 'GARE DU VERGER', (0.0, -d / 2.0 - 2.29, 3.52), 0.30, 'Ivory marking', -1)


def _build_goods_shed(coll):
    cx, cy, w, d, h = GOODS_SHED
    p = Part()
    _masonry(p, w, d, h, seed=9153)
    _roof_slabs(p, w, d, h, 0.50, 'Slate grey')
    # Sliding freight doors hung from an iron track, with a timber loading ramp.
    for u in (-w * 0.27, w * 0.27):
        p.box((u, d / 2.0 + 0.07, h * 0.42), (4.6, 0.13, h * 0.84), 'Creosote')
        for k in range(5):
            p.box((u - 1.9 + k * 0.95, d / 2.0 + 0.14, h * 0.42), (0.18, 0.07, h * 0.84), 'Pale timber')
        p.box((u, d / 2.0 + 0.16, h * 0.42), (0.16, 0.06, h * 0.84), 'Cast iron')
        p.box((u + 1.7, d / 2.0 + 0.16, h * 0.42), (0.10, 0.10, 0.44), 'Cast iron')
        p.box((u, d / 2.0 + 0.10, h * 0.87), (5.0, 0.20, 0.26), 'Pale stone')
    p.box((0.0, d / 2.0 + 0.10, h * 0.92), (w - 1.0, 0.14, 0.10), 'Cast iron')
    for u in (-w * 0.40, w * 0.40):
        p.box((u, d / 2.0 + 0.05, 3.4), (1.12, 0.09, 1.30), 'Periscope glass')
        p.box((u, d / 2.0 + 0.09, 3.4), (0.06, 0.05, 1.26), 'Creosote')
        p.box((u, d / 2.0 + 0.09, 3.46), (1.08, 0.05, 0.06), 'Creosote')
    # Ridge ventilator and downpipes.
    for u in (-w * 0.30, 0.0, w * 0.30):
        p.box((u, 0.0, h + d * 0.25 + 0.26), (1.10, 0.90, 0.42), 'Rust steel')
    for u in (-w / 2.0 + 0.2, w / 2.0 - 0.2):
        p.tube((u, d / 2.0 + 0.08, 0.2), (u, d / 2.0 + 0.08, h - 0.2), 0.08, 0.08, 'Cast iron', 8, False)
    # Brick pilasters and a corbelled brick cornice.
    for u in (-w * 0.38, -w * 0.13, w * 0.13, w * 0.38):
        p.box((u, d / 2.0 + 0.12, h / 2.0), (0.72, 0.30, h), 'Old brick')
        p.box((u, d / 2.0 + 0.14, h - 0.18), (0.88, 0.40, 0.22), 'Pale stone')
    p.box((0.0, d / 2.0 + 0.10, h - 0.42), (w + 0.10, 0.26, 0.20), 'Old brick')
    p.box((0.0, d / 2.0 + 0.12, h - 0.24), (w + 0.22, 0.34, 0.16), 'Old brick')
    p.box((0.0, d / 2.0 + 0.09, h * 0.60), (3.2, 0.12, 0.46), 'Signboard')
    obj = p.finish('Goods shed', coll)
    _plot(obj, cx, cy, w, d, 0.0, 'shed')
    _sign(coll, obj, 'MARCHANDISES', (0.0, d / 2.0 + 0.17, h * 0.60), 0.24, 'Ivory marking', 1)


def _build_loading_dock(coll):
    cx, cy, w, d, h = LOADING_DOCK
    p = Part()
    p.box((0.0, 0.0, h * 0.5 - 0.1), (w, d, h + 0.2), 'Grey stone')
    p.box((0.0, 0.0, h + 0.03), (w + 0.1, d + 0.1, 0.14), 'Pale stone')
    for i in range(6):
        x = -w * 0.5 + 2.0 + i * (w - 4.0) / 5.0
        p.box((x, 0.0, h + 0.32), (0.16, d * 0.8, 0.42), 'Timber')
    # Sack barrow, churns and a stacked crate waiting on the dock.
    _barrow(p, -w * 0.30, 0.1, h + 0.10, 0.22, 'Straw')
    _bucket(p, w * 0.22, -0.2, h + 0.10, 0.26, 0.72, 'Rust steel')
    packing_case(p, w*.06, .25, h+.10, 1.10, .80, .76, .18, 'P.V.')
    obj = p.finish('Loading dock', coll)
    obj.location = (cx, cy, station_elevation(cx, cy) - 0.2)
    _mark(obj, solid=True)
    obj['plot'] = [w, d]
    obj['ruined'] = False
    obj['kind'] = 'platform'


def _build_engine_shed(coll):
    cx, cy, w, d, h = ENGINE_SHED
    p = Part()
    _masonry(p, w, d, h, seed=5510)
    # Open the west end for the rail portal: piers, lintel and a timber frame.
    p.box((-w / 2.0 + 0.25, 0.0, h / 2.0), (0.5, d, h), 'Old brick')
    for side in (-1, 1):
        p.box((-w / 2.0 + 0.25, side * (d / 4.0 + 0.55), h / 2.0), (0.5, d / 2.0 - 1.1, h), 'Old brick')
    p.box((-w / 2.0 + 0.25, 0.0, h - 1.0), (0.5, d - 1.1, 2.0), 'Old brick')
    p.box((-w / 2.0 + 0.25, 0.0, 5.1), (0.62, d - 1.0, 0.5), 'Pale stone')
    for side in (-1, 1):
        p.box((-w / 2.0 + 0.12, side * 1.85, 2.6), (0.30, 0.34, 5.2), 'Creosote')
    p.box((-w / 2.0 + 0.12, 0.0, 5.0), (0.30, 4.0, 0.34), 'Creosote')
    p.box((0.0, 0.0, 0.14), (w - 0.4, d - 0.4, 0.28), 'Grey stone')
    _roof_slabs(p, w, d, h, 0.30, 'Slate dark')
    for i in range(5):
        x = -w * 0.36 + i * w * 0.18
        p.box((x, 0.0, h + d * 0.15 + 0.55), (0.90, 1.20, 0.70), 'Cast iron')
        p.box((x, 0.0, h + d * 0.15 + 0.92), (1.05, 1.35, 0.10), 'Cast iron')
    for side in (-1, 1):
        for u in (-w * 0.30, w * 0.30):
            p.box((u, side * (d / 2.0 + 0.05), 4.2), (1.20, 0.10, 1.40), 'Periscope glass')
            p.box((u, side * (d / 2.0 + 0.09), 4.2), (0.06, 0.05, 1.36), 'Creosote')
    # Brick pilasters with stone caps break up the long facade.
    for side in (-1, 1):
        for u in (-w * 0.36, -w * 0.12, w * 0.12, w * 0.36):
            p.box((u, side * (d / 2.0 + 0.12), h / 2.0), (0.72, 0.30, h), 'Old brick')
            p.box((u, side * (d / 2.0 + 0.14), h - 0.18), (0.88, 0.40, 0.22), 'Pale stone')
            p.box((u, side * (d / 2.0 + 0.14), 0.72), (0.88, 0.40, 0.22), 'Pale stone')
    # Inspection pit kerb, walkway and a stack of spare sleepers.
    p.box((0.0, d / 2.0 - 0.9, 0.30), (w - 3.0, 1.20, 0.60), 'Grey stone')
    for i in range(5):
        p.box((-w * 0.36 + i * 0.42, d / 2.0 - 1.0, 0.66 + (i % 2) * 0.16), (0.28, 2.4, 0.16), 'Creosote')
    obj = p.finish('Engine shed', coll)
    _plot(obj, cx, cy, w, d, 0.0, 'shed')
    _sign(coll, obj, 'DEPOT', (w * 0.22, -d / 2.0 - 0.10, 4.9), 0.34, 'Ivory marking', -1)


def _build_water_tower(coll):
    cx, cy, r, h = WATER_TOWER
    p = Part()
    for i in range(4):
        a = math.tau * i / 4.0 + math.pi / 4.0
        px, py = math.cos(a) * (r * 0.72), math.sin(a) * (r * 0.72)
        p.tube((px, py, -0.2), (math.cos(a) * r * 0.46, math.sin(a) * r * 0.46, h * 0.66),
               0.30, 0.20, 'Rust steel', 7, False)
        p.box((px, py, 0.16), (0.9, 0.9, 0.32), 'Grey stone')
    for ring in (0.30, 0.48, 0.66):
        rr = r * (1.0 - ring * 0.42)
        for i in range(4):
            a = math.tau * i / 4.0 + math.pi / 4.0
            a2 = math.tau * (i + 1) / 4.0 + math.pi / 4.0
            p.rod([(math.cos(a) * rr, math.sin(a) * rr, h * ring),
                   (math.cos(a2) * rr, math.sin(a2) * rr, h * (ring + 0.18))], 0.06, 'Rust steel', 5)
    p.tube((0.0, 0.0, h * 0.66), (0.0, 0.0, h), r, r, 'Rust steel', 18, False)
    for hz in (0.70, 0.78, 0.86, 0.94):
        p.tube((0.0, 0.0, h * hz), (0.0, 0.0, h * hz + 0.05), r * 1.03, r * 1.03, 'Cast iron', 18, False)
    p.tube((0.0, 0.0, h), (0.0, 0.0, h + 0.16), r * 1.04, r * 1.02, 'Cast iron', 18, False)
    p.tube((0.0, 0.0, h + 0.16), (0.0, 0.0, h + 0.52), r * 0.98, r * 0.30, 'Rust steel', 18, False)
    p.tube((0.0, 0.0, h + 0.52), (0.0, 0.0, h + 0.60), r * 0.26, r * 0.06, 'Cast iron', 10, False)
    # Gallery deck and railing around the tank.
    for i in range(16):
        a = math.tau * i / 16.0
        p.box((math.cos(a) * r * 1.08, math.sin(a) * r * 1.08, h * 0.72), (0.07, 0.07, 0.95), 'Cast iron')
    p.rod([(math.cos(math.tau * i / 16.0) * r * 1.08, math.sin(math.tau * i / 16.0) * r * 1.08, h * 0.72 + 0.48)
           for i in range(17)], 0.045, 'Cast iron', 5)
    # Ladder and the spout arm over the track.
    for i in range(int(h / 0.38)):
        p.box((r * 0.62, -0.28 + i * 0.02, 0.4 + i * 0.38), (0.60, 0.05, 0.05), 'Cast iron')
    for side in (-1, 1):
        p.box((r * 0.62, side * 0.28, h * 0.5), (0.06, 0.06, h), 'Cast iron')
    p.rod([(r * 0.10, 0.0, h * 0.52), (r * 1.45, 0.0, h * 0.52)], 0.13, 'Rust steel', 8)
    p.tube((r * 1.45, 0.0, h * 0.52), (r * 1.45, 0.0, h * 0.42), 0.15, 0.15, 'Cast iron', 10, False)
    p.tube((r * 1.45, 0.0, h * 0.42), (r * 1.45, 0.0, 0.3), 0.09, 0.09, 'Rust steel', 8, False)
    obj = p.finish('Water tower', coll)
    obj.location = (cx, cy, station_elevation(cx, cy) - 0.1)
    _mark(obj, solid=True)
    obj['plot'] = [r * 2.0, r * 2.0]
    obj['ruined'] = False
    obj['kind'] = 'tower'


def _build_signal_box(coll):
    cx, cy, w, d, h = SIGNAL_BOX
    p = Part()
    _masonry(p, w, d, 6.8, seed=7712)
    # Glazed operating floor carried on a wider frame with deep eaves.
    p.box((0.0, 0.0, 7.6), (w + 1.2, d + 1.2, 0.34), 'Pale stone')
    p.box((0.0, 0.0, 8.2), (w + 0.6, d + 0.6, 1.05), 'Periscope glass')
    for side in (-1, 1):
        p.box((0.0, side * (d / 2.0 + 0.28), 8.2), (w + 0.6, 0.12, 1.05), 'Creosote')
        p.box((side * (w / 2.0 + 0.28), 0.0, 8.2), (0.12, d + 0.6, 1.05), 'Creosote')
    for u in (-w * 0.30, 0.0, w * 0.30):
        for side in (-1, 1):
            p.box((u, side * (d / 2.0 + 0.29), 8.2), (0.07, 0.05, 1.02), 'Creosote')
    p.box((0.0, 0.0, 9.3), (w + 1.6, d + 1.6, 0.22), 'Slate dark')
    _gable_roof(p, w + 1.2, d + 1.2, 9.4, 0.42, 'Slate dark')
    p.tube((0.0, 0.0, 9.4 + (d + 1.2) * 0.21), (0.0, 0.0, 10.4), 0.10, 0.05, 'Cast iron', 8, False)
    # External timber stair with a handrail.
    for i in range(11):
        p.box((-w * 0.42, -d * 0.5 - 0.42 - i * 0.02, 0.4 + i * 0.56), (1.1, 0.34, 0.12), 'Timber')
    p.box((-w * 0.42 - 0.58, -d * 0.5 - 0.52, 3.5), (0.1, 0.14, 6.6), 'Creosote')
    p.box((-w * 0.42 + 0.58, -d * 0.5 - 0.52, 3.5), (0.1, 0.14, 6.6), 'Creosote')
    p.box((0.0, -d * 0.5 - 0.05, 4.2), (1.2, 0.12, 1.6), 'Periscope glass')
    p.box((0.0, -d * 0.5 - 0.09, 4.2), (0.05, 0.05, 1.56), 'Creosote')
    p.box((0.0, -d * 0.5 - 0.10, 5.30), (1.6, 0.12, 0.44), 'Signboard')
    # Lever frame silhouette behind the glass.
    for i in range(6):
        p.box((-w * 0.30 + i * w * 0.12, d * 0.18, 7.4), (0.09, 0.09, 1.5), 'Greased steel',
              (0.30, 0.0, 0.0))
    obj = p.finish('Signal box', coll)
    obj.location = (cx, cy, station_elevation(cx, cy) - 0.05)
    _mark(obj, solid=True)
    obj['plot'] = [w, d]
    obj['ruined'] = False
    obj['kind'] = 'tower'
    _sign(coll, obj, 'POSTE', (0.0, -d * 0.5 - 0.17, 5.30), 0.24, 'Ivory marking', -1)


def _build_gate_hut(coll):
    cx, cy, w, d, h = GATE_HUT
    p = Part()
    _masonry(p, w, d, h, seed=3311)
    _roof_slabs(p, w, d, h, 0.72, 'Terracotta')
    _add_recessed_door(p, w, d, -1, porch=True, roof_mat='Terracotta')
    p.box((w * 0.28, -d / 2.0 - 0.04, 1.45), (0.86, 0.09, 1.10), 'Periscope glass')
    p.box((w * 0.28, -d / 2.0 - 0.09, 1.45), (0.05, 0.05, 1.06), 'Creosote')
    p.box((w * 0.28, -d / 2.0 - 0.08, 0.86), (1.02, 0.14, 0.12), 'Pale stone')
    _add_chimney(p, -w * 0.22, d * 0.18, h + 0.30, 1.60, 0.62, 0.62, 1)
    # Stove pipe, a milk churn by the door and a hanging lamp.
    p.tube((w * 0.34, d * 0.22, h + 0.55), (w * 0.34, d * 0.22, h + 1.70), 0.11, 0.10, 'Rust steel', 8, False)
    _bucket(p, -w * 0.42, -d * 0.5 - 0.5, 0.0, 0.24, 0.70, 'Rust steel')
    p.box((0.0, -d / 2.0 - 0.35, 2.55), (0.22, 0.22, 0.30), 'Warm glow')
    obj = p.finish('Gate keeper hut', coll)
    _plot(obj, cx, cy, w, d, 0.0, 'house')


def _build_village_houses(coll):
    for index, (x, y, w, d, h, yaw) in enumerate(HOUSES):
        rng = random.Random(3100 + index)
        p = Part()
        cottage(p, w, d, index % 3 == 0, rng)
        obj = p.finish(f'Village house {index:02d}', coll)
        _plot(obj, x, y, w, d, yaw, 'house')


# --- Freight wagons ------------------------------------------------------
def _wagon_body(p, kind, rng):
    length, width = 9.6, 2.86
    deck = 1.10
    p.box((0.0, 0.0, deck - 0.18), (length - 0.3, width - 0.16, 0.36), 'Creosote')
    p.box((0.0, 0.0, deck - 0.44), (length - 1.4, width - 0.9, 0.30), 'Greased steel')
    for end in (-1, 1):
        p.box((end * (length / 2.0 + 0.10), 0.0, deck - 0.24), (0.44, 0.46, 0.42), 'Rust steel')
        for side in (-1, 1):
            p.box((end * (length / 2.0 + 0.20), side * 0.88, deck - 0.26), (0.40, 0.22, 0.38), 'Greased steel')
        p.box((end * (length / 2.0 + 0.42), 0.0, deck - 0.32), (0.52, 0.16, 0.20), 'Rust steel')
    for bx in (-3.1, 3.1):
        p.box((bx, 0.0, 0.66), (2.5, 2.1, 0.36), 'Greased steel')
        for side in (-1, 1):
            p.box((bx, side * 1.02, 0.66), (2.1, 0.22, 0.52), 'Greased steel')
            p.box((bx, side * 1.16, 0.52), (0.44, 0.20, 0.44), 'Cast iron')
        for ax in (-0.86, 0.86):
            for side in (-1, 1):
                p.tube((bx + ax, side * 0.70, 0.45), (bx + ax, side * 0.76, 0.45), 0.45, 0.45, 'Greased steel', 14)
                p.tube((bx + ax, side * 0.70, 0.45), (bx + ax, side * 0.76, 0.45), 0.12, 0.12, 'Rust steel', 8)
    if kind == 'box':
        p.box((0.0, 0.0, deck + 1.30), (length - 0.5, width, 2.60), 'Old brick')
        p.box((0.0, 0.0, deck + 2.66), (length - 0.2, width + 0.08, 0.16), 'Slate grey')
        for side in (-1, 1):
            p.box((0.0, side * (width / 2.0 + 0.02), deck + 1.30), (length - 0.6, 0.06, 0.10), 'Creosote')
            p.box((0.0, side * (width / 2.0 + 0.02), deck + 2.30), (length - 0.6, 0.06, 0.10), 'Creosote')
            for k in range(6):
                p.box((-length * 0.42 + k * length * 0.17, side * (width / 2.0 + 0.04), deck + 1.30),
                      (0.14, 0.05, 2.60), 'Creosote')
            # Sliding door with its runner, hasp and brake wheel.
            p.box((length * 0.06, side * (width / 2.0 + 0.05), deck + 1.10), (2.60, 0.08, 2.20), 'Pale timber')
            p.box((length * 0.06, side * (width / 2.0 + 0.08), deck + 2.22), (2.70, 0.05, 0.12), 'Creosote')
            p.box((length * 0.06, side * (width / 2.0 + 0.09), deck + 1.10), (0.10, 0.05, 2.20), 'Creosote')
            p.box((length * 0.06 + 1.1, side * (width / 2.0 + 0.10), deck + 1.10), (0.16, 0.08, 0.22), 'Cast iron')
        p.box((length * 0.40, width / 2.0 + 0.03, deck + 1.40), (1.10, 0.08, 1.90), 'Pale timber')
        p.box((length * 0.40, width / 2.0 + 0.08, deck + 1.40), (0.06, 0.05, 1.86), 'Creosote')
        # End ladder, roof walk and brake gear.
        p.box((-length / 2.0 - 0.08, 0.0, deck + 1.40), (0.14, 0.60, 2.60), 'Creosote')
        for i in range(7):
            p.box((-length / 2.0 - 0.16, 0.0, deck + 0.35 + i * 0.36), (0.10, 0.52, 0.06), 'Creosote')
        p.tube((length / 2.0 - 0.6, 0.0, deck + 2.66), (length / 2.0 - 0.6, 0.0, deck + 3.20), 0.06, 0.06, 'Cast iron', 6, False)
        p.tube((length / 2.0 - 0.6, 0.0, deck + 3.16), (length / 2.0 - 0.6, 0.0, deck + 3.16), 0.34, 0.34, 'Cast iron', 12, False)
    elif kind == 'open':
        p.box((0.0, 0.0, deck + 0.04), (length - 0.5, width, 0.12), 'Pale timber')
        for side in (-1, 1):
            p.box((0.0, side * (width / 2.0 - 0.06), deck + 0.62), (length - 0.5, 0.12, 1.20), 'Pale timber')
            for k in range(7):
                p.box((-length * 0.44 + k * length * 0.145, side * (width / 2.0 - 0.06), deck + 0.62),
                      (0.13, 0.16, 1.34), 'Creosote')
        for end in (-1, 1):
            p.box((end * (length / 2.0 - 0.28), 0.0, deck + 0.62), (0.12, width - 0.2, 1.20), 'Pale timber')
        # A heaped load of stone chippings and a folded tarpaulin.
        for k in range(6):
            p.oval((rng.uniform(-length * 0.32, length * 0.32), rng.uniform(-0.7, 0.7), deck + 0.34),
                   (rng.uniform(0.7, 1.4), rng.uniform(0.5, 0.9), rng.uniform(0.3, 0.5)),
                   rng.choice(('Grey stone', 'Dust', 'Dark stone')), 8, 3, 0.22, False)
        p.box((length * 0.18, 0.10, deck + 0.62), (2.40, 1.90, 0.30), 'Canvas duck', (0.0, 0.04, 0.10))
    elif kind == 'flat':
        p.box((0.0, 0.0, deck + 0.04), (length - 0.4, width, 0.14), 'Timber')
        for side in (-1, 1):
            for k in range(8):
                p.box((-length * 0.44 + k * length * 0.125, side * (width / 2.0 - 0.08), deck + 0.42),
                      (0.11, 0.12, 0.80), 'Creosote')
        p.box((0.0, 0.0, deck + 0.78), (length - 1.2, 0.14, 0.12), 'Creosote')
        # A crate of boiler fittings and a coil of rope on the deck.
        p.box((-length * 0.22, 0.0, deck + 0.60), (1.60, 1.20, 0.98), 'Timber', (0.0, 0.0, 0.12))
        p.box((-length * 0.22, 0.0, deck + 1.10), (1.66, 1.26, 0.08), 'Creosote')
        for i in range(3):
            p.tube((length * 0.24 - i * 0.12, 0.0, deck + 0.14 + i * 0.10),
                   (length * 0.24 - i * 0.12, 0.0, deck + 0.20 + i * 0.10), 0.42 - i * 0.03, 0.42 - i * 0.03,
                   'Straw', 14)
    else:  # tank wagon
        p.tube((-length * 0.42, 0.0, deck + 1.28), (length * 0.42, 0.0, deck + 1.28), 1.32, 1.32, 'Rust steel', 18)
        for end in (-1, 1):
            p.tube((end * length * 0.42, 0.0, deck + 1.28), (end * (length * 0.42 + 0.10), 0.0, deck + 1.28),
                   1.32, 1.24, 'Rust steel', 18)
        p.tube((0.0, 0.0, deck + 2.42), (0.0, 0.0, deck + 2.86), 0.46, 0.42, 'Cast iron', 12)
        p.box((0.0, 0.0, deck + 2.92), (0.72, 0.72, 0.14), 'Cast iron')
        for k in range(6):
            p.box((-length * 0.36 + k * length * 0.145, -1.40, deck + 1.28), (0.10, 0.10, 1.70), 'Rust steel')
        p.box((0.0, -1.40, deck + 2.20), (length * 0.80, 0.08, 0.08), 'Rust steel')
        # Tank dome, walkway and the pipe frame under the barrel.
        p.box((length * 0.30, 0.0, deck + 2.46), (0.90, 0.90, 0.30), 'Cast iron')
        p.box((length * 0.30, 0.0, deck + 2.64), (0.60, 0.60, 0.12), 'Cast iron')


def _build_wagons(coll):
    for index, (y, x, kind) in enumerate(WAGONS):
        rng = random.Random(6200 + index)
        p = Part()
        _wagon_body(p, kind, rng)
        obj = p.finish(f'Freight wagon {index:02d} {kind}', coll)
        obj.location = (x, y, _rail_head(x, y) - 0.03)
        _mark(obj, solid=True)


# --- Hedges, poplars and yard furniture -----------------------------------
def _build_hedgerows(coll):
    rng = random.Random(7714)
    p = Part()
    for x, y, length in HEDGES:
        count = max(2, int(length / 0.85))
        for i in range(count):
            bx = x - length / 2.0 + (i + 0.5) * length / count
            r = rng.uniform(0.58, 0.86)
            p.oval((bx, y + rng.uniform(-0.26, 0.26), 0.62 + r * 0.30),
                   (r * 1.20, r * 0.82, r * 0.78),
                   rng.choice(LEAF_MATS[:2]), 9, 5, 0.11, True)
        for i in range(int(length / 2.2)):
            bx = x - length / 2.0 + rng.uniform(0.4, length - 0.4)
            p.box((bx, y + rng.uniform(-0.24, 0.24), 0.36), (0.11, 0.11, 0.72), 'Twig')
    _mark(p.finish('Station hedgerows', coll), soft=True)


def _build_poplars(coll):
    """Tall narrow Lombardy poplars sculpted via Forma along the station road and goods spur."""
    from forma_assets import build_merged_forma_object
    rng = random.Random(5501)
    placements = []
    for x, y in POPLARS:
        z = station_elevation(x, y)
        sc = rng.uniform(0.92, 1.12)
        placements.append((x, y, z, rng.uniform(0.0, math.tau), sc, sc, sc * rng.uniform(0.95, 1.08)))
    _mark(build_merged_forma_object('tree_poplar', 'GEO-Station poplars', coll, placements, MATERIALS), soft=True)


def _build_yard_props(coll):
    rng = random.Random(8821)
    crates, kit, light = Part(), Part(), Part()
    # Crate and drum stacks in both freight yards.
    stacks = ((-30.0, 36.0), (-16.0, 36.0), (-38.0, 47.0), (30.0, 37.0),
              (48.0, 37.0), (44.0, 1.5), (33.0, 1.5), (-44.0, 24.0))
    for index, (x, y) in enumerate(stacks):
        z = station_elevation(x, y)
        packing_case(crates, x, y, z, 1.50, 1.10, .88, rng.uniform(-.2, .2), 'P.V.')
        packing_case(crates, x+.10, y+.20, z+.88, 1.10, .90, .80, rng.uniform(-.3, .3), f'{index+1:02}')
        for dx in (0.9, -0.9):
            _bucket(crates, x + dx, y - 0.7, z, 0.29, 0.88, 'Rust steel')
        # A folded tarpaulin and a coil of rope on top of the stack.
        crates.box((x - 0.3, y + 0.4, z + 1.76), (1.2, 0.8, 0.22), 'Canvas duck', (0.0, 0.03, 0.24))
    # Sandbag positions beside the crossing and the loading dock.
    for x, y in ((-4.0, 12.0), (17.5, 17.0), (6.5, 30.0), (26.0, 1.5)):
        z = station_elevation(x, y)
        for row in range(3):
            for k in range(5 - row):
                bx = x - 1.0 + k * 0.5 + row * 0.25
                kit.box((bx, y, z + 0.13 + row * 0.24), (0.58, 0.34, 0.24), 'Sandbag',
                        (0.0, 0.0, rng.uniform(-0.12, 0.12)))
        kit.box((x - 1.3, y, z + 0.62), (0.60, 0.30, 0.22), 'Canvas duck')
    # Buffer stops closing the sidings, with a red lamp on the beam.
    for x, y, yaw in ((-40.0, 32.0, 0.0), (40.0, 32.0, math.pi), (28.0, 5.0, math.pi),
                      (66.0, 5.0, 0.0), (-48.0, 43.0, 0.0), (2.0, 43.0, math.pi),
                      (-48.0, 53.0, 0.0), (2.0, 53.0, math.pi), (18.0, 43.0, math.pi),
                      (66.0, 43.0, 0.0), (50.0, 21.0, math.pi)):
        z = station_elevation(x, y)
        kit.box((x, y, z + 0.36), (1.3, 2.6, 0.72), 'Creosote', (0.0, 0.0, yaw))
        kit.box((x, y, z + 0.80), (0.26, 2.5, 0.34), 'Ivory marking', (0.0, 0.0, yaw))
        for side in (-1, 1):
            kit.rod([(x - math.cos(yaw) * 1.4, y + side * GAUGE * 0.5, z + 0.2),
                     (x + math.cos(yaw) * 0.6, y + side * GAUGE * 0.5, z + 1.05)], 0.10, 'Rust steel', 6)
        kit.box((x + math.cos(yaw) * 0.5, y, z + 1.02), (0.22, 0.22, 0.26), 'Cast iron')
        kit.tube((x + math.cos(yaw) * 0.5, y, z + 1.14), (x + math.cos(yaw) * 0.5, y, z + 1.18),
                 0.11, 0.11, 'Oxide marking', 8, False)
    # Telegraph poles along the yard and a permanent-way hut in the west field.
    pole_sites = [(float(x), 58.0) for x in range(-60, 61, 15)]
    pole_sites += [(-70.0, float(y)) for y in (-30, -20, -10, 0)]
    pole_sites += [(16.0, float(y)) for y in (24, 32, 40)]
    for x, y in pole_sites:
        z = station_elevation(x, y)
        light.tube((x, y, z), (x + 0.08, y, z + 5.0), 0.11, 0.07, 'Creosote', 8, False)
        light.box((x + 0.08, y, z + 4.72), (0.16, 1.1, 0.12), 'Timber')
        for dy in (-0.40, 0.40):
            for h, r in ((4.79, 0.05), (4.85, 0.07)):
                light.tube((x + 0.08, y + dy, z + h), (x + 0.08, y + dy, z + h + 0.045), r, r, 'Porcelain', 10, False)
    # Permanent-way hut with a stove chimney and a stack of sleepers.
    hx, hy = -34.0, 40.0
    z = station_elevation(hx, hy)
    kit.box((hx, hy, z + 1.55), (3.6, 2.6, 3.1), 'Limewash')
    kit.box((hx, hy, z + 0.22), (3.8, 2.8, 0.44), 'Grey stone')
    kit.box((hx, hy, z + 3.30), (4.3, 3.2, 0.26), 'Slate grey')
    kit.box((hx - 1.1, hy - 1.35, z + 1.25), (0.86, 0.10, 1.90), 'Creosote')
    kit.box((hx + 0.9, hy - 1.35, z + 1.75), (0.76, 0.10, 0.90), 'Periscope glass')
    kit.tube((hx + 1.2, hy + 0.7, z + 3.4), (hx + 1.2, hy + 0.7, z + 4.6), 0.11, 0.10, 'Rust steel', 8, False)
    for i in range(5):
        kit.box((hx + 3.4, hy + 0.4, z + 0.10 + i * 0.17), (0.30, 2.4, 0.17), 'Creosote')
    _mark(crates.finish('Station crates and drums', coll), solid=True)
    _mark(kit.finish('Station buffers, sandbags and kit', coll), solid=True)
    _mark(light.finish('Station telegraph poles', coll))


def _build_lineside(coll):
    """Mileposts, whistle boards, water columns and a rail trolley."""
    p = Part()
    for x, y in ((-60.0, 10.8), (-10.0, 10.8), (40.0, 10.8), (90.0, 10.8)):
        z = station_elevation(x, y)
        p.tube((x, y, z), (x, y, z + 1.05), 0.09, 0.07, 'Creosote', 7, False)
        p.box((x, y, z + 1.22), (0.42, 0.09, 0.34), 'Ivory marking')
    for x, y in ((-36.0, 10.8), (30.0, 10.8)):
        z = station_elevation(x, y)
        p.tube((x, y, z), (x, y, z + 2.20), 0.09, 0.07, 'Creosote', 7, False)
        p.box((x, y, z + 2.50), (0.46, 0.10, 0.56), 'Ivory marking')
        p.box((x, y - 0.03, z + 2.50), (0.16, 0.06, 0.40), 'Graphite')
    # Water column with a leather bag and a standpipe beside the goods shed.
    for x, y in ((-1.0, 11.5), (28.0, 9.5)):
        z = station_elevation(x, y)
        p.tube((x, y, z), (x, y, z + 2.30), 0.18, 0.15, 'Cast iron', 10, False)
        p.tube((x, y, z + 2.30), (x, y, z + 2.48), 0.26, 0.22, 'Cast iron', 10, False)
        p.tube((x + 0.6, y, z + 2.30), (x + 0.6, y, z + 1.90), 0.09, 0.08, 'Rust steel', 8, False)
        p.box((x, y, z + 1.30), (0.62, 0.52, 0.90), 'Canvas duck')
        p.tube((x, y, z), (x, y, z + 1.10), 0.26, 0.22, 'Rust steel', 10, False)
    # A rail trolley parked on the engine shed spur.
    tx, ty = 54.0, 21.0
    z = _rail_head(tx, ty)
    p.box((tx, ty, z + 0.62), (3.20, 1.90, 0.16), 'Timber')
    for side in (-1, 1):
        p.box((tx, ty + side * 0.95, z + 0.78), (3.20, 0.10, 0.26), 'Pale timber')
        p.box((tx, ty + side * 0.95, z + 0.34), (3.20, 0.08, 0.22), 'Creosote')
    for ax in (-1.0, 1.0):
        for side in (-1, 1):
            p.tube((tx + ax, ty + side * 0.72, z + 0.34), (tx + ax, ty + side * 0.78, z + 0.34),
                   0.34, 0.34, 'Greased steel', 12)
    p.box((tx + 0.4, ty, z + 0.80), (0.90, 0.80, 0.30), 'Rust steel')
    p.rod([(tx - 1.4, ty, z + 0.74), (tx - 2.6, ty, z + 0.50)], 0.05, 'Creosote', 5)
    obj = p.finish('Station lineside furniture', coll)
    _mark(obj, solid=True)


def _build_platform_props(coll):
    """Benches, trolleys, churns, a nameboard and a coal bunker on the platform."""
    p = Part()
    x0, x1, y0, y1, h = PLATFORM
    walk = PLATFORM_WALK_Y
    for x in (-21.0, -2.5):
        z = station_elevation(x, walk) + h
        # Cast-iron bench with a slatted seat, a scroll back and an arm rest.
        for side in (-1, 1):
            p.box((x + side * 0.74, walk + 0.30, z + 0.22), (0.10, 0.60, 0.44), 'Cast iron')
            p.box((x + side * 0.74, walk + 0.64, z + 0.64), (0.08, 0.08, 0.66), 'Cast iron')
            p.box((x + side * 0.74, walk + 0.12, z + 0.64), (0.10, 0.46, 0.08), 'Cast iron')
        for k in range(3):
            p.box((x, walk + 0.10 + k * 0.17, z + 0.46), (1.62, 0.13, 0.07), 'Pale timber')
        for k in range(3):
            p.box((x, walk + 0.64, z + 0.62 + k * 0.19), (1.62, 0.07, 0.13), 'Pale timber')
    # Platform nameboard on an iron post, facing the through line.
    z = station_elevation(-1.0, walk) + h
    p.tube((-1.0, walk + 0.30, z), (-1.0, walk + 0.30, z + 2.10), 0.10, 0.08, 'Cast iron', 8, False)
    p.box((-1.0, walk + 0.24, z + 2.35), (2.40, 0.10, 0.50), 'Signboard')
    p.box((-1.0, walk + 0.18, z + 2.55), (2.10, 0.05, 0.05), 'Aged brass')
    # Luggage trolley, a barrow of canvas and a stack of mail sacks.
    tx, ty = -8.6, walk + 0.55
    tz = station_elevation(tx, ty) + h
    p.box((tx, ty, tz + 0.30), (2.60, 1.40, 0.12), 'Pale timber')
    for sx in (-0.95, 0.95):
        for sy in (-0.52, 0.52):
            p.tube((tx + sx, ty + sy, tz + 0.16), (tx + sx, ty + sy + 0.10, tz + 0.16),
                   0.16, 0.16, 'Greased steel', 10)
    p.box((tx, ty, tz + 0.58), (1.20, 0.86, 0.44), 'Canvas duck')
    p.box((tx - 0.75, ty, tz + 0.50), (0.72, 0.62, 0.28), 'Timber')
    p.rod([(tx + 1.30, ty, tz + 0.28), (tx + 1.75, ty, tz + 0.52)], 0.05, 'Creosote', 5)
    _barrow(p, -12.5, walk + 0.9, station_elevation(-12.5, walk + 0.9) + h, 0.35, 'Canvas duck')
    for i in range(3):
        p.oval((-25.6 + i * 0.12, walk + 0.6, station_elevation(-25.6, walk) + h + 0.24),
               (0.52, 0.40, 0.24), 'Canvas duck', 8, 3, 0.16, True)
    # Timetable case with printed rows, standing against the house wall.
    cx0, cy0 = -18.6, walk + 1.6
    cz = station_elevation(cx0, cy0) + h
    for sx in (-0.44, 0.44):
        p.box((cx0 + sx, cy0, cz + 0.60), (0.10, 0.40, 1.10), 'Cast iron')
    p.box((cx0, cy0 - 0.02, cz + 1.24), (1.06, 0.16, 0.92), 'Signboard')
    p.box((cx0, cy0 - 0.11, cz + 1.24), (0.82, 0.05, 0.68), 'Ivory marking')
    for k in range(5):
        p.box((cx0, cy0 - 0.14, cz + 1.50 - k * 0.13), (0.68, 0.03, 0.05), 'Graphite')
    # Queue rail in front of the booking-office door.
    for x in (-14.9, -14.0, -13.1):
        p.box((x, walk + 2.5, station_elevation(x, walk) + h + 0.42), (0.09, 0.09, 0.84), 'Cast iron')
    for hz in (0.72, 0.36):
        p.box((-14.0, walk + 2.5, station_elevation(-14.0, walk) + h + hz), (1.90, 0.07, 0.07), 'Cast iron')
    # Coal bunker and a water butt at the far end of the platform.
    bx, by = -4.0, 22.8
    bz = station_elevation(bx, by) + h
    p.box((bx, by, bz + 0.55), (2.60, 1.60, 1.10), 'Creosote')
    for i in range(4):
        p.oval((bx - 0.4 + i * 0.30, by, bz + 1.16), (0.46, 0.40, 0.30), 'Dust', 7, 3, 0.26, False)
    _bucket(p, bx+2.6, by-.4, bz, 0.42, 0.90, 'Timber')
    # Cast-iron drinking fountain and a pair of milk churns by the platform edge.
    fx, fy = -4.8, walk - 0.9
    fz = station_elevation(fx, fy) + h
    p.tube((fx, fy, fz), (fx, fy, fz + 0.95), 0.13, 0.11, 'Cast iron', 8, False)
    p.box((fx, fy, fz + 1.02), (0.46, 0.36, 0.16), 'Cast iron')
    p.box((fx, fy - 0.02, fz + 1.12), (0.34, 0.24, 0.08), 'Pale stone')
    for dx in (-0.55, 0.55):
        _bucket(p, fx + dx, fy + 0.1, fz, 0.26, 0.58, 'Timber')
    obj = p.finish('Station platform furniture', coll)
    _mark(obj, solid=True)
    _sign(coll, obj, 'LE VERGER', (-1.0, walk + 0.14, station_elevation(-1.0, walk) + h + 2.35),
          0.24, 'Ivory marking', -1)


def _build_forecourt(coll):
    """Village street furniture around the cobbled station forecourt."""
    p = Part()
    # Stone water trough with a cast-iron pump at the square.
    tx, ty = -18.0, -8.0
    z = station_elevation(tx, ty)
    p.box((tx, ty, z + 0.44), (3.20, 1.10, 0.88), 'Grey stone')
    p.box((tx, ty, z + 0.86), (2.90, 0.86, 0.14), 'Water')
    p.box((tx, ty, z + 0.42), (3.36, 1.24, 0.14), 'Pale stone')
    p.tube((tx - 1.9, ty, z), (tx - 1.9, ty, z + 1.50), 0.13, 0.10, 'Cast iron', 8, False)
    p.rod([(tx - 2.15, ty, z + 1.44), (tx - 1.65, ty, z + 1.44)], 0.05, 'Cast iron', 6)
    p.tube((tx - 1.9, ty, z + 1.50), (tx - 1.9, ty, z + 1.72), 0.10, 0.07, 'Cast iron', 8, False)
    # Bus shelter with a pitched roof, a glazed back wall and timber end panels.
    bx, by = -12.0, 1.0
    z = station_elevation(bx, by)
    for dx in (-2.0, 2.0):
        p.tube((bx + dx, by, z), (bx + dx, by, z + 2.30), 0.09, 0.07, 'Cast iron', 6, False)
        p.box((bx + dx, by + 0.76, z + 1.15), (0.09, 0.09, 2.30), 'Cast iron')
        p.box((bx + dx, by + 0.36, z + 0.46), (0.08, 0.80, 0.92), 'Pale timber')
        p.box((bx + dx, by + 0.36, z + 1.55), (0.05, 0.80, 1.14), 'Periscope glass')
    for side in (-1, 1):
        p.box((bx, by + side * 0.52, z + 2.62), (4.70, 1.12, 0.12), 'Slate dark', (-side * 0.24, 0.0, 0.0))
    p.box((bx, by, z + 2.90), (4.86, 0.24, 0.14), 'Dark stone')
    p.box((bx, by - 1.06, z + 2.34), (4.70, 0.08, 0.26), 'Creosote')
    for k in range(11):
        p.box((bx - 2.20 + k * 0.44, by - 1.10, z + 2.18), (0.20, 0.06, 0.20), 'Creosote')
    # Glazed back wall with a timber dado and cast-iron mullions.
    p.box((bx, by + 0.74, z + 0.42), (4.40, 0.09, 0.84), 'Pale timber')
    p.box((bx, by + 0.74, z + 1.62), (4.40, 0.06, 1.44), 'Periscope glass')
    for k in range(5):
        p.box((bx - 1.76 + k * 0.88, by + 0.70, z + 1.62), (0.07, 0.07, 1.44), 'Cast iron')
    p.box((bx, by + 0.70, z + 2.34), (4.44, 0.10, 0.12), 'Cast iron')
    # Bench under the shelter.
    p.box((bx - 0.9, by + 0.40, z + 0.46), (2.20, 0.40, 0.09), 'Pale timber')
    for dx in (-1.75, -0.05):
        p.box((bx + dx, by + 0.40, z + 0.22), (0.12, 0.38, 0.44), 'Cast iron')
    # Market stall with a striped awning, crates and a barrel on the square.
    mx, my = -21.0, -2.0
    z = station_elevation(mx, my)
    for sx in (-1.5, 1.5):
        for sy in (-0.9, 0.9):
            p.tube((mx + sx, my + sy, z), (mx + sx, my + sy, z + 2.10), 0.07, 0.05, 'Pale timber', 6, False)
    for k in range(7):
        p.box((mx - 1.5 + k * 0.5, my, z + 2.26), (0.50, 2.40, 0.09),
              'Awning cream' if k % 2 == 0 else 'Awning red')
    p.box((mx, my, z + 2.38), (3.60, 2.60, 0.10), 'Canvas duck')
    p.box((mx, my, z + 0.92), (3.40, 1.10, 0.12), 'Pale timber')
    for sx in (-1.3, 1.3):
        p.box((mx + sx, my, z + 0.42), (0.90, 0.90, 0.84), 'Timber')
        p.box((mx + sx, my, z + 0.84), (0.95, 0.95, 0.08), 'Creosote')
    for k in range(3):
        _bucket(p, mx - 0.4 + k * 0.45, my + 0.72, z + 0.98, 0.24, 0.52, 'Pale timber')
    # Handcart with a pair of barrels beside the shelter.
    hx, hy = -8.0, -2.0
    z = station_elevation(hx, hy)
    p.box((hx, hy, z + 0.52), (1.90, 1.10, 0.10), 'Pale timber')
    for side in (-1, 1):
        p.box((hx, hy + side * 0.52, z + 0.66), (1.90, 0.08, 0.26), 'Pale timber')
    p.tube((hx - 0.92, hy - 0.06, z + 0.30), (hx - 0.92, hy + 0.06, z + 0.30),
           0.30, 0.30, 'Greased steel', 12)
    p.rod([(hx + 0.95, hy - 0.42, z + 0.50), (hx + 1.85, hy - 0.60, z + 0.86)], 0.05, 'Creosote', 5)
    p.rod([(hx + 0.95, hy + 0.42, z + 0.50), (hx + 1.85, hy + 0.60, z + 0.86)], 0.05, 'Creosote', 5)
    for dy in (-0.62, 0.62):
        p.tube((hx + 0.25, hy + dy, z), (hx + 0.25, hy + dy, z + 0.86), 0.34, 0.34, 'Timber', 12, False)
        p.tube((hx + 0.25, hy + dy, z + 0.28), (hx + 0.25, hy + dy, z + 0.32), 0.36, 0.36, 'Cast iron', 12, False)
    # Cast-iron notice board with bill posters.
    nx, ny = -15.5, 2.6
    z = station_elevation(nx, ny)
    for sx in (-0.62, 0.62):
        p.tube((nx + sx, ny, z), (nx + sx, ny, z + 2.30), 0.08, 0.06, 'Cast iron', 6, False)
    p.box((nx, ny, z + 1.42), (1.60, 0.12, 1.36), 'Signboard')
    for k in range(4):
        p.box((nx - 0.36 + (k % 2) * 0.72, ny - 0.08, z + 1.70 - (k // 2) * 0.62),
              (0.62, 0.04, 0.50), 'Ivory marking')
    p.box((nx, ny, z + 2.24), (1.76, 0.20, 0.10), 'Cast iron')
    px, py = -6.0, 0.4
    z = station_elevation(px, py)
    p.box((px, py, z + 1.20), (1.05, 1.05, 2.40), 'Olive enamel')
    p.box((px, py, z + 1.32), (0.72, 0.72, 1.70), 'Periscope glass')
    p.box((px, py, z + 2.44), (1.20, 1.20, 0.14), 'Olive enamel')
    p.box((px, py - 0.52, z + 1.30), (0.66, 0.06, 1.60), 'Olive enamel')
    p.box((px + 0.30, py - 0.50, z + 1.05), (0.09, 0.12, 0.30), 'Aged brass')
    # Granite bollards along the station road approach.
    for y in (-14.0, -22.0, -30.0, -38.0, -46.0):
        x = 6.2
        z = station_elevation(x, y)
        p.tube((x, y, z - 0.05), (x, y, z + 0.18), 0.19, 0.17, 'Grey stone', 6, False)
        p.tube((x, y, z + 0.18), (x, y, z + 0.70), 0.15, 0.13, 'Pale stone', 6, False)
        p.tube((x, y, z + 0.70), (x, y, z + 0.82), 0.13, 0.05, 'Pale stone', 6, False)
    # Direction post with painted arms at the fork of the station road.
    sx, sy = 18.0, -13.0
    z = station_elevation(sx, sy)
    p.tube((sx, sy, z), (sx, sy, z + 2.60), 0.13, 0.10, 'Creosote', 8, False)
    p.box((sx - 1.30, sy, z + 2.30), (2.40, 0.10, 0.40), 'Limewash')
    p.box((sx + 1.10, sy, z + 2.30), (2.00, 0.10, 0.40), 'Limewash')
    obj = p.finish('Station forecourt furniture', coll)
    _mark(obj, solid=True)
    _sign(coll, obj, 'VERGER 2 km', (sx - 1.30, sy - 0.06, z + 2.30), 0.17, 'Graphite', -1)
    _sign(coll, obj, 'HALTE DU MARCHE', (sx + 1.10, sy - 0.06, z + 2.30), 0.13, 'Graphite', -1)


def _build_level_crossing(coll):
    p, decks = Part(), Part()
    for y in (14.0, 32.0):
        z = station_elevation(CROSSING_X, y)
        # Timber deck between and beside the rails.
        decks.box((CROSSING_X, y, z + 0.02), (9.0, 4.0, 0.24), 'Creosote')
        decks.box((CROSSING_X, y, z + 0.15), (9.0, 0.36, 0.06), 'Pale timber')
        decks.box((CROSSING_X, y, z + 0.15), (0.36, 4.0, 0.06), 'Pale timber')
        for side in (-1, 1):
            if y == 14.0 and side == -1:
                continue  # replaced by the working barrier at the south entrance
            bx = CROSSING_X + side * 5.0
            p.tube((bx, y + 1.9, z), (bx, y + 1.9, z + 1.35), 0.11, 0.09, 'Cast iron', 8, False)
            p.box((bx, y + 1.5, z + 1.5), (0.14, 3.2, 0.30), 'Ivory marking')
            p.box((bx, y + 1.5, z + 1.5), (0.16, 3.2, 0.12), 'Oxide marking')
            p.box((bx, y + 1.9, z + 0.55), (0.22, 0.22, 0.42), 'Cast iron')
            p.tube((bx, y + 1.9, z + 0.80), (bx, y + 1.9, z + 0.84), 0.13, 0.13, 'Oxide marking', 8, False)
        # Semaphore post with a red arm and a spectacle plate.
        sx = CROSSING_X + 4.0
        p.tube((sx, y - 2.6, z), (sx, y - 2.6, z + 4.2), 0.09, 0.06, 'Cast iron', 8, False)
        p.box((sx - 0.45, y - 2.6, z + 3.4), (0.95, 0.06, 0.26), 'Oxide marking')
        p.tube((sx - 0.52, y - 2.6, z + 4.05), (sx - 0.52, y - 2.6, z + 4.05), 0.22, 0.22, 'Ivory marking', 10, False)
        # Crossing warning board on the road side.
        wx = CROSSING_X + 6.4
        p.tube((wx, y - 5.2, z), (wx, y - 5.2, z + 2.60), 0.09, 0.07, 'Creosote', 7, False)
        p.box((wx, y - 5.2, z + 2.95), (1.70, 0.10, 0.62), 'Ivory marking')
        p.box((wx, y - 5.26, z + 2.95), (1.56, 0.05, 0.48), 'Oxide marking')
    obj = p.finish('Level crossing decks and barriers', coll)
    _mark(obj)
    decks.finish('Crossing timber decks', coll)['driveSurface'] = True
    px, py = CROSSING_X-4.5, 11.5
    floor = station_elevation(px, py)
    post, arm = Part(), Part()
    post.box((px,py,floor+.68), (.30,.36,1.36), 'Cast iron')
    _mark(post.finish('South crossing hinge', coll), solid=True)
    length, depth = 9.0, .18
    for i in range(12):
        arm.box(((i+.5)*length/12,0,0), (length/12,depth,.23),
                'Ivory marking' if i%2 == 0 else 'Oxide marking')
    obj = arm.finish('South crossing barrier arm', coll)
    obj.location = (px, py, floor+1.18)
    obj['gateId'], obj['armLength'], obj['armDepth'] = 'station-south', length, depth


# --- Map specification ---------------------------------------------------
def station_props(extra):
    """Minimap props: wagons, platform, dock, tower and signal box."""
    props = [(x, y, 9.6, 2.86, 0.0, 'wagon') for y, x, _kind in WAGONS]
    px0, px1, py0, py1, _h = PLATFORM
    props.append(((px0 + px1) * 0.5, (py0 + py1) * 0.5, px1 - px0, py1 - py0, 0.0, 'platform'))
    dx, dy, dw, dd, _dh = LOADING_DOCK
    props.append((dx, dy, dw, dd, 0.0, 'platform'))
    wx, wy, wr, _wh = WATER_TOWER
    props.append((wx, wy, wr * 2.0, wr * 2.0, 0.0, 'tower'))
    sx, sy, sw, sd, _sh = SIGNAL_BOX
    props.append((sx, sy, sw, sd, 0.0, 'tower'))
    return props


def station_obstacles(extra, film):
    """Hard cover blocks shells, soft cover only hides a tank."""
    hard = [o for o in extra.objects if o.get('solid')]
    soft = [o for o in extra.objects if o.get('soft')]
    return hard + soft, hard, soft, []


def build_station(coll):
    """Build the whole station yard into the given collection."""
    _ensure_materials()
    random.seed(7411)
    _build_tracks(coll)
    _build_platform(coll)
    _build_station_house(coll)
    _build_goods_shed(coll)
    _build_loading_dock(coll)
    _build_engine_shed(coll)
    _build_water_tower(coll)
    _build_signal_box(coll)
    _build_gate_hut(coll)
    _build_village_houses(coll)
    _build_wagons(coll)
    _build_hedgerows(coll)
    for name,line,profile,rail_side in RAIL_BANKS:
        bank,heart = planted_bank(coll,name,line,profile,station_elevation,ballast_side=rail_side)
        bank['driveSurface'] = True
        _mark(heart,solid=True)
    _build_poplars(coll)
    _build_yard_props(coll)
    _build_lineside(coll)
    _build_platform_props(coll)
    _build_forecourt(coll)
    _build_level_crossing(coll)


STATION_SPEC = MapSpec(
    id='station',
    glb='drive-station.glb',
    surface='station-ground.mjs',
    title='铁路道口站场',
    film_collections=('Cutaway landscape',),
    prune_film=True,
    inner_canopies=False,
    elevation=station_elevation,
    road_distance=station_road_distance,
    is_plaza=station_is_plaza,
    plaza_distance=station_plaza_distance,
    plaza_bounds=PLAZA_BOUNDS,
    ground_match='Station ground',
    drive_surface=station_drive_surface,
    landmarks=LANDMARKS,
    bricks=BRICKS,
    patrol=PATROL,
    field_trees=list(TREES),
    build=build_station,
    obstacle_sets=station_obstacles,
    props=station_props,
)
