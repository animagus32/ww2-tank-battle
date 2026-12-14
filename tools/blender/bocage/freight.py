"""Board-built shipping cases for the railway yard and canal warehouses."""
import math

from geometry import signwriting


def packing_case(part, x, y, base, width, depth, height, yaw, mark):
    cs, sn = math.cos(yaw), math.sin(yaw)

    def point(u, v, h):
        return x + cs*u - sn*v, y + sn*u + cs*v, base + h

    def board(u, v, h, size, material, tilt=0):
        part.box(point(u, v, h), size, material, (0, tilt, yaw))

    board(0, 0, height/2, (width-.05, depth-.06, height-.03), 'Creosote')
    for i in range(4):
        h = height*(i+.5)/4
        board(0, 0, h, (width, depth, height/4-.014), ('Timber', 'Pale timber', 'Timber', 'Timber')[i])
    for side in (-1, 1):
        face = side*depth/2
        for u in (-.42*width, .42*width):
            board(u, face, height/2, (.075*width, .065, height), 'Pale timber')
        run, rise = width*.77, height*.72
        board(0, face, height/2, (math.hypot(run, rise), .045, .10*height),
              'Pale timber', -math.atan2(rise, run))
    for i in range(3):
        board(0, depth*(i-1)/3, height-.012, (width, depth/3-.012, .035), 'Pale timber')
    # A pale dispatch label is nailed over the brace on the front long side.
    label = min(width*.43, .81)
    face = -depth/2-.039
    board(width*.09, face, height*.65, (label, .022, .21*height), 'Ivory marking')
    signwriting(part, mark, point(width*.09, face-.014, height*.65), yaw,
                min(height*.15, label/(len(mark)*.68)), 'Creosote')
