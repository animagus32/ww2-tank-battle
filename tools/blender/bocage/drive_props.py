"""Individual breakable props, with a ground-level local origin for their fall."""
import math

from geometry import MATERIALS, Part, mat


def wooden_prop(coll, key, kind, x, y, z, yaw=0, width=4.2):
    post,board,trim = 'Seasoned oak posts','Weathered packing boards','Pale cut timber'
    for name,color in ((post,'655441'),(board,'9d8159'),(trim,'be9e70')):
        if name not in MATERIALS:
            mat(name,color)
    p = Part()
    if kind == 'fence':
        depth = .22
        for u in (-width/2+.09, width/2-.09):
            p.box((u,0,.53),(.18,.18,1.13),post)
        for h in (.4,.85):
            p.box((0,-.035,h),(width,.15,.15),board)
    else:
        depth, high = 1.03, 1.06
        for j in range(4):
            p.box((0,0,(j+.5)*high/4),(width,depth,high/4-.012),board)
        for side in (-1,1):
            for u in (-.43*width,.43*width):
                p.box((u,side*depth/2,high/2),(.12,.08,high),trim)
            p.box((0,side*depth/2,high/2),(math.hypot(width*.75,.82),.07,.10),trim,
                  (0,-math.atan2(.82,width*.75),0))
        depth += .08
    obj = p.finish(key,coll)
    tag_prop(obj,key,kind,x,y,z,yaw,width,depth)


def tag_prop(obj,key,kind,x,y,z,yaw,width,depth):
    obj.location = (x,y,z)
    obj.rotation_euler.z = yaw
    obj['gateId'], obj['woodKind'] = key, kind
    obj['width'], obj['depth'] = width, depth


def low_field_ridge(coll,name,x,y,z,yaw):
    """A bare, tapered turf ridge at a field or garden entrance."""
    p = Part()
    rings = []
    for u,scale in ((-7,.04),(-5,.68),(-2,1),(1,.91),(4,.76),(7,.04)):
        rings.append([(u,v*(.7+.3*scale),h*scale) for v,h in
                      ((-2.5,-.04),(-1.6,.20),(-.55,.62),(.38,.72),(1.5,.29),(2.5,-.04),(0,-.15))])
    p.rings(rings,mat('Worn grassy field ridge','838055'),True)
    obj = p.finish(name,coll)
    obj.location=(x,y,z)
    obj.rotation_euler.z=yaw
    obj['driveSurface']=True
