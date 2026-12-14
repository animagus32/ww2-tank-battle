"""Original Staghound Mk I exterior, based on the Overloon museum vehicle. Bow is +X."""
import math

from geometry import Part, collection, palette, root
from vehicles import axle, footprint, grab, lid

PAINT = 'Olive enamel'
EDGE = 'Sun-faded olive'
IRON = 'Greased steel'


def wheel(coll, body, x, side):
    radius = .61
    pivot = root('Staghound road wheel', coll, (x, side * 1.08, radius), parent=body)
    pivot['rollingRadius'] = radius
    pivot['wheelSide'] = -side
    mesh = Part()
    # A rounded tyre section around a recessed split rim.
    profile = [(.35, -.19), (.46, -.21), (.55, -.175), (.591, -.12),
               (.591, .12), (.55, .175), (.46, .21), (.35, .19)]
    rings = [[(r * math.cos(i * math.tau / 40), y, r * math.sin(i * math.tau / 40))
              for i in range(40)] for r, y in profile]
    mesh.rings(rings, 'Rubber', smooth=True)
    for i in range(40):
        angle = math.tau * i / 40
        for edge in (-1, 1):
            a = angle + edge * .028
            mesh.box((.594 * math.cos(a), edge * .080, .594 * math.sin(a)),
                     (.038, .16, .068), 'Rubber', (edge * .25, -a, 0))
    axle(mesh, 0, 0, 0, .373, .38, PAINT, 32)
    axle(mesh, 0, side * .197, 0, .306, .025, EDGE, 32)
    axle(mesh, 0, side * .215, 0, .16, .055, PAINT)
    for i in range(8):
        a = math.tau * i / 8
        axle(mesh, .225 * math.cos(a), side * .219, .225 * math.sin(a), .025, .03, IRON, 6)
    mesh.finish('Staghound tyre and bolted rim', coll, pivot)


def build_staghound(spec):
    palette()
    coll = collection('T17E1 Staghound Mk I')
    unit = root('Staghound Mk I', coll)
    unit['unitId'] = spec['rig']
    unit['author'] = 'WW2 Fleet'
    unit['license'] = 'CC-BY-4.0 (https://creativecommons.org/licenses/by/4.0/)'
    unit['source'] = 'https://www.oorlogsmuseum.nl/en/the-museum/exhibitions/military-vehicle-collection-overloon/staghound/'
    body = root('Staghound suspension', coll, parent=unit)
    body['suspensionId'] = spec['rig']
    hull = Part()
    hull.rings([footprint(-2.13, 2.06, .64, .27, .46),
                footprint(-2.56, 2.51, .94, .25, 1.02),
                footprint(-2.50, 2.38, 1.03, .29, 1.29),
                footprint(-2.31, 1.52, .86, .22, 1.66)], PAINT)
    for side in (-1, 1):
        for x in (-1.53, 1.54):
            wheel(coll, body, x, side)
            # Mudguard crown with sloping front and rear ends.
            y = side * 1.09
            hull.box((x, y, 1.30), (1.03, .47, .055), EDGE)
            for end in (-1, 1):
                hull.box((x + end * .64, y, 1.20), (.36, .47, .055), PAINT, (0, end * .64, 0))
            if side == 1:
                axle(hull, x, 0, .61, .097, 2.13, IRON)
        # Detachable cylindrical range tank and its two straps between the mudguards.
        hull.tube((-.77, side * 1.06, 1.04), (.74, side * 1.06, 1.04), .217, .217, PAINT, 32)
        for x in (-.53, .52):
            hull.tube((x-.037, side*1.06, 1.04), (x+.037, side*1.06, 1.04), .224, .224, IRON, 32)
        hatch_y = side * .45
        hull.box((1.32, hatch_y, 1.68), (.47, .47, .055), EDGE)
        hull.box((1.45, hatch_y, 1.74), (.10, .24, .095), PAINT)
        hull.box((1.505, hatch_y, 1.75), (.014, .17, .045), 'Periscope glass')
        grab(hull, 1.23, hatch_y, 1.71)
        hull.box((-1.57, hatch_y, 1.68), (1.24, .69, .052), PAINT)
        for i in range(10):
            hull.box((-1.99 + i * .088, hatch_y, 1.715), (.044, .58, .024), IRON)
        hull.oval((2.08, side * .86, 1.45), (.10, .13, .13), IRON)
        hull.tube((2.13, side*.86, 1.45), (2.175, side*.86, 1.45), .098, .094, 'Lamp glass', 20)
        hull.rod([(-2.33, side*.72, 1.55), (-2.57, side*.74, 1.48),
                  (-2.59, side*.74, 1.22)], .066, IRON)
    hull.finish('Staghound hull, mudguards and twin engine deck', coll, body, bevel=.012)
    turret = root('Staghound cast turret', coll, (spec['mount'], 0, 0), parent=body)
    turret['turretId'] = spec['rig']
    shell = Part()
    lid(shell, 0, 0, 1.67, .68, .12, IRON)
    shell.rings([footprint(-.79, .62, .66, .24, 1.75),
                 footprint(-.84, .71, .72, .24, 1.93),
                 footprint(-.65, .55, .54, .21, 2.39)], PAINT, smooth=False)
    for side in (-1, 1):
        lid(shell, -.10, side * .25, 2.395, .238, .032, EDGE)
        grab(shell, -.09, side * .27, 2.43, .16)
    shell.finish('Staghound enclosed turret and hatches', coll, turret, bevel=.026)
    slide = root('Staghound gun recoil', coll, parent=turret)
    slide['slide'] = True
    gun = Part()
    z = spec['pivotZ']
    gun.oval((.63, 0, z), (.21, .38, .255), PAINT, 20, 9)
    gun.tube((.72, 0, z), (1.12, 0, z), .098, .073, PAINT, 20)
    gun.tube((1.10, 0, z), (spec['tipX'], 0, z), .074, .047, EDGE, 20)
    gun.tube((spec['tipX'], 0, z), (spec['tipX']+.001, 0, z), .032, .032, 'Graphite')
    gun.finish('Staghound mantlet and 37 mm barrel', coll, slide)
    return unit
