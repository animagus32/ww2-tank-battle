"""Build the Grass Airfield from its layout and two credited Sketchfab hangars."""
from math import cos, hypot, pi, sin
from pathlib import Path
import random

import bpy
import numpy as np
from mathutils import Matrix, Vector

from airfield_works import BAYS, OUTER_HEDGES, WORKSHOPS, dispersals, structures
from airfield_apron import parked_liaison
from airfield_banks import PAINT_EXTENT, bank_paint_masks, field_uv
from airfield_finishes import paint_workshop_surfaces
from airfield_verges import verge_plants
from geometry import Part, mat, signwriting
from mapspec import MapSpec
from drive_props import tag_prop, wooden_prop

SOURCES = Path(__file__).resolve().parents[3] / '参考模型/Sketchfab-珍珠港'
STRIP_X, STRIP_Y = 150, 18
APRON = (-84, 85, 18, 52)
CAPTURE = (-12, 12, 19, 35)
EXTENT_X, EXTENT_Y = PAINT_EXTENT
HANGARS = [('j_type_hanger.glb', 'J', -51, 69, .65),
           ('t2_hangar.glb', 'T2', 54, 69, .64)]


def service_y(x):
    # A swept grassland lane, tangent to the runway at each threshold.
    return -71 * (1 - (x / 162) ** 2) ** 2


YARDS = [(-172,-47,23,19), (174,49,22,18)] + [(x,y,11,8) for x,y in BAYS] + [
    (x,y,w/2+4,d/2+4) for x,y,w,d in WORKSHOPS]

# Wheel-worn approaches link work yards and gravel pads to the two through roads.
TRACKS = [((-168,-47),(-154,-35)),((-154,-35),(-144,-11)),
          ((168,49),(156,46)),((156,46),(145,28)),((145,28),(139,13)),
          ((-122,67),(-112,47)),((-112,47),(-90,34)),((-90,34),(-77,31)),
          ((127,81),(107,60)),((107,60),(86,44)),((86,44),(75,40))]
for bx,by in BAYS:
    mouth = by + (-10 if by>-40 else 10)
    TRACKS.append(((bx,mouth),(bx,service_y(bx))))
    TRACKS.append(((bx,by),(bx,mouth)))
TRACKS.append(((-101,-77),(-105,-55)))
TRACKS.append(((-105,-55),(-99,service_y(-99))))
TRACKS.append(((120,-74),(125,-48)))
TRACKS.append(((125,-48),(117,service_y(117))))


TRACK_BOUNDS = [(ax,ay,bx-ax,by-ay,1/((bx-ax)**2+(by-ay)**2),
                 min(ax,bx)-5,max(ax,bx)+5,min(ay,by)-5,max(ay,by)+5)
                for (ax,ay),(bx,by) in TRACKS]


def track_distance(x,y):
    distance = np.inf
    for (ax,ay),(bx,by) in TRACKS:
        dx,dy = bx-ax,by-ay
        t = np.clip(((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy),0,1)
        distance = np.minimum(distance,np.hypot(x-ax-t*dx,y-ay-t*dy))
    return distance


def apron_front(x):
    # Two turf tongues reclaim the lip of the apron either side of the central entrance.
    positive = np.maximum if isinstance(x,np.ndarray) else max
    return APRON[2] + 14*positive(0,1-((x+64)/27)**2)**2 + 15*positive(0,1-((x-53)/29)**2)**2


def road_distance(x, y):
    strip = max(abs(x) - STRIP_X, abs(y) - STRIP_Y)
    left, right, _, upper = APRON
    apron = max(left-x, x-right, apron_front(x)-y, y-upper)
    service = max(abs(y-service_y(x)), abs(x)-162)
    link = max(abs(y - (162-abs(x))*.48), abs(x)-162, 76-abs(x))
    yard = min(max(abs(x-cx)-w,abs(y-cy)-d) for cx,cy,w,d in YARDS)
    lane = min(strip+2.5, apron+2.5, service-1, link-1,yard+2.5)
    if lane>0:
        for ax,ay,dx,dy,inv,left,right,lower,upper in TRACK_BOUNDS:
            if left<=x<=right and lower<=y<=upper:
                t = max(0,min(1,((x-ax)*dx+(y-ay)*dy)*inv))
                lane = min(lane,hypot(x-ax-t*dx,y-ay-t*dy)-.5)
    return lane


def elevation(x, y):
    outer = max(0, abs(x)-201, abs(y)-121)
    return min(1, outer / 72) ** 2 * (9+4*sin(x*.026)+3*cos(y*.044)+2*sin((x+y)*.063))


def ground(coll):
    # One continuous surface under grass, wheel tracks and gravel, without decals at grazing angles.
    xs = np.linspace(-EXTENT_X, EXTENT_X, 105)
    ys = np.linspace(-EXTENT_Y, EXTENT_Y, 69)
    verts = [(x, y, elevation(x, y)) for y in ys for x in xs]
    faces = [(j*len(xs)+i, j*len(xs)+i+1, (j+1)*len(xs)+i+1, (j+1)*len(xs)+i)
             for j in range(len(ys)-1) for i in range(len(xs)-1)]
    turf = Part()
    turf.shape(verts, faces, mat('Airfield turf', '778952'), range(len(faces)))
    obj = turf.finish('Airfield ground', coll)
    # This continuous, nearly flat receiver does not need to cast into its own shadow map.
    obj['fineDetail'] = True
    field_uv(obj.data)

    scale = 4
    w, h = 2*EXTENT_X*scale, 2*EXTENT_Y*scale
    x = (np.arange(w, dtype='f')+.5)/scale-EXTENT_X
    apron_lip = apron_front(x)
    ys=(np.arange(h,dtype='f')+.5)/scale-EXTENT_Y
    bank_grass,bank_soil=bank_paint_masks(x,ys,scale)
    rng = np.random.default_rng(1944)
    pixels = np.ones((h, w, 4), dtype='f')
    for row in range(h):
        y = (row+.5)/scale-EXTENT_Y
        grain = rng.normal(0, 1, w)
        broad=np.sin(x*.073+1.4*sin(y*.062))+np.cos(y*.117+.72*np.sin(x*.111))
        fine=np.sin(x*.48+y*.35)+np.cos(x*.29-y*.754)
        mottling = 3.3*broad + 1.9*fine + 1.4*np.cos(x*.16+np.sin(y*.26+x*.1))
        # Fields on the far hills have irregular boundaries and alternating crops.
        parcel = np.floor((x+8*sin(y*.037))/47) + np.floor((y+6*np.sin(x*.042))/36)
        distant = np.clip(np.maximum(abs(x)-195, abs(y)-114)/24, 0, 1)
        meadow = np.array([95, 122, 80]) + (mottling + 5*grain +
                  distant * (10*np.cos(parcel*3.3)+7*np.sin(parcel*1.7)))[:, None]
        stripe = np.tanh(2.2*np.sin(pi*y/4.5))
        strip = np.clip(.7-np.maximum(abs(x)-STRIP_X,abs(y)-STRIP_Y) + grain*.2, 0, 1)
        wheel = np.exp(-((abs(abs(y)-4.8)-.8)/.46)**2) * (3+3*np.sin(x*.033))
        cut = np.array([122, 148, 94]) + (stripe*7+grain*3+mottling-wheel)[:, None]
        rgb = meadow + strip[:, None]*(cut-meadow)
        # Weathered grass wears thin along the two wheel lines.
        worn = np.exp(-((abs(y-1.15*np.sin(x*.024))-4.7)/.48)**2)
        rgb += (strip*worn*(.55+.45*np.cos(x*.062)))[:,None]*np.array([15,1,-5])
        left,right,_,upper = APRON
        apron_dist = np.maximum.reduce([left-x,x-right,apron_lip-y,np.full(w,y-upper)])
        apron = np.clip(.7-apron_dist + grain*.18, 0, 1)
        link_dist = np.maximum.reduce([abs(y-(162-abs(x))*.48),abs(x)-162,76-abs(x)])
        lane_dist = np.maximum(abs(y-service_y(x)),abs(x)-162)
        dist = np.minimum(link_dist,lane_dist)
        lane = np.clip(4.3-dist+grain*.22,0,1)
        ruts = np.exp(-((dist-1.1)/.42)**2)
        gravel = np.array([154, 142, 116])+(grain*8+mottling-ruts*18*(1-apron))[:,None]
        yard = np.zeros(w)
        for cx,cy,hw,hd in YARDS:
            edge = np.maximum(abs(x-cx)-hw,abs(y-cy)-hd)
            yard = np.maximum(yard,np.clip(.5-edge+grain*.24,0,1))
        approach = track_distance(x,y)
        path = np.clip(3.5-approach+grain*.24,0,1)
        hard=np.maximum.reduce([lane,apron,yard,path])
        # Grass and gravel interleave along the shoulders. Low-frequency marks survive mipmapping.
        fringe=np.clip(1-np.minimum.reduce([abs(dist-4.1),abs(apron_dist),abs(approach-3.5)])/2.1,0,1)
        hard=np.clip(hard+fringe*(.22*broad+.14*fine+grain*.09),0,1)
        rgb += hard[:,None]*(gravel-rgb)
        # Sweeping tyre marks on the apron from the sliding hangar doors to the grass.
        for cx,cy,r in [(-48,61,25),(43,57,22)]:
            arc=np.hypot(x-cx,y-cy)
            tracks=np.exp(-((abs(arc-r)-.9)/.39)**2)*np.clip((cy-y)/9,0,1)
            rgb-=((.72+.13*broad)*tracks*apron)[:,None]*np.array([24,22,16])
        pair = np.exp(-((approach-1.0)/.43)**2)
        rgb -= pair[:,None]*np.array([13,13,10])
        # The banks sample this same painting. The eroded side reappears in short sections.
        shoulder=bank_grass[row].astype('f')/255
        soil=bank_soil[row].astype('f')/255
        rgb+=shoulder[:,None]*(meadow-rgb)
        rgb+=soil[:,None]*np.array([31,8,-8])
        pixels[row,:,:3] = np.clip(rgb/255,0,1)
    image = bpy.data.images.new('Airfield painted grounds', width=w, height=h)
    image.pixels.foreach_set(pixels.ravel())
    image.pack()
    nodes = obj.data.materials[0].node_tree
    tex = nodes.nodes.new('ShaderNodeTexImage')
    tex.image = image
    nodes.links.new(tex.outputs['Color'], nodes.nodes['Principled BSDF'].inputs['Base Color'])


def import_hangar(coll, filename, code, x, y, scale):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(SOURCES / filename))
    imported = set(bpy.data.objects)-before
    meshes = sorted((o for o in imported if o.type=='MESH'), key=lambda o:o.name)
    corners = [o.matrix_world @ Vector(v) for o in meshes for v in o.bound_box]
    low = np.min(corners,axis=0)
    high = np.max(corners,axis=0)
    center = (low+high)/2
    # Both originals include embedded foundations below the authored ground datum.
    local = Matrix.Diagonal((scale,scale,scale,1)) @ Matrix.Translation((-center[0],-center[1],0))
    for i,o in enumerate(meshes):
        transform = local @ o.matrix_world
        o.parent = None
        o.matrix_world = Matrix.Identity(4)
        o.data.transform(transform)
        o.location = (x,y,0)
        for owner in list(o.users_collection):
            owner.objects.unlink(o)
        coll.objects.link(o)
        o.name = f'GEO-{code} hangar {i+1}'
        o['airfieldHangar'] = True
        for m in o.data.materials:
            m.name = code+' hangar skin'
    # The door rails overhang the brickwork. The rectangular interior is enclosed
    # up to the eaves. Its extents are taken from the original walls at sill height.
    width,depth,eaves = (57.9,87.0,10.0) if code=='J' else (38.0,72.3,8.1)
    inside = Part()
    inside.box((0,0,scale*eaves/2-.1),(width*scale,depth*scale,scale*eaves+.2),'Airfield turf')
    proxies = bpy.data.collections.get('Airfield bake geometry')
    if proxies is None:
        proxies = bpy.data.collections.new('Airfield bake geometry')
        bpy.context.scene.collection.children.link(proxies)
    proxy = inside.finish(code+' enclosed interior',proxies)
    proxy.location = (x,y,0)
    proxy.display_type = 'WIRE'
    proxy.hide_render = True
    meshes[0]['plot'] = [float(scale*(high[i]-low[i])) for i in (0,1)]
    meshes[0]['ruined'] = False
    meshes[0]['kind'] = 'hall'
    for o in imported-set(meshes):
        bpy.data.objects.remove(o,do_unlink=True)


def field_furniture(coll):
    chalk = mat('Whitewashed timber','eee8ce')
    red = mat('Windsock vermilion','cf4f32')
    steel = mat('Airfield iron','575c52')
    ochre = 'Crate slats'
    green = mat('Service olive','59634a')
    tar = mat('Felt roofing','414741')
    wood = 'Weathered siding'
    furniture = Part()
    # Low triangular wooden boundary boards, presenting the white face to traffic.
    for x in range(-150,151,25):
        for sign in (-1,1):
            y = sign*(STRIP_Y+1.6)
            furniture.box((x,y,.32),(2.5,.14,.65),chalk,(-sign*.19,0,0))
    fabric = Part()
    for x,y in [(-153,-24),(153,24)]:
        furniture.tube((x,y,0),(x,y,9.25),.14,.085,steel)
        furniture.tube((x,y,9.16),(x+.65,y,9.16),.075,.075,steel)
        # A crosswind presents the striped sleeve broadside down the runway.
        rings = []
        for i in range(6):
            r = .88-.11*i
            rings.append([(x+.64+.32*i+r*cos(a), y+1.12*i-.28*r*cos(a),
                           9.16-.059*i*i+r*sin(a)) for a in (j*pi/8 for j in range(16))])
        for i in range(5):
            fabric.shape(rings[i]+rings[i+1],
                         [(j,(j+1)%16,16+(j+1)%16,16+j) for j in range(16)],
                         red if i%2==0 else chalk, range(16))
    furniture.finish('Runway boards and windsock masts',coll)['airfieldSolid'] = True
    fabric.finish('Striped windsock sleeves',coll)
    huts = Part()
    for x in (-6,9):
        huts.box((x,66,1.65),(10,6,3.3),wood)
        for side in (-1,1):
            huts.box((x,66+1.58*side,3.84),(10.6,3.45,.17),tar,(-side*.32,0,0))
        huts.box((x-2.7,62.94,1.27),(1.75,.18,2.54),green)
        for dx in (0,2.8):
            huts.box((x+dx,62.86,1.82),(1.9,.13,1.22),chalk)
            huts.box((x+dx,62.77,1.82),(1.66,.09,1),steel)
        for side in (-1,1):
            huts.box((x,66+side*3.10,.15),(10.1,.16,.27),green)
        for dx in (-4.9,-1.65,1.7,4.9):
            huts.box((x+dx,62.93,1.62),(.11,.15,3.23),ochre)
        huts.box((x-2.7,62.35,.13),(2.3,1.12,.26),steel)
        huts.box((x-3.27,62.80,1.36),(.11,.12,.24),chalk)
        huts.tube((x+3.5,66.85,3.9),(x+3.5,66.85,5.68),.16,.16,tar)
        huts.tube((x+3.5,66.85,5.64),(x+3.5,66.85,5.81),.25,.25,steel)
        marker = bpy.data.objects.new('Service hut footprint',None)
        coll.objects.link(marker)
        marker.location = (x,66,0)
        marker['plot'],marker['ruined'],marker['kind'] = [10,6],False,'shed'
    for i,(cx,cy) in enumerate([(-23,48),(-19,50),(29,48),(27,50)]):
        case = Part()
        case.box((0,0,.62),(2.5,1.45,1.24),ochre)
        for dx in (-.88,.88):
            case.box((dx,0,.64),(.14,1.53,1.31),wood)
        for side in (-1,1):
            case.box((0,side*.752,.60),(2.42,.08,.15),wood,(0,-.34,0))
            for dx in (-.91,.91):
                case.box((dx,side*.773,1.04),(.18,.07,.29),steel)
        for dx in (-.86,0,.86):
            case.box((dx,0,1.265),(.72,1.39,.065),ochre)
        case.box((.31,-.745,.78),(.72,.04,.33),chalk)
        signwriting(case,'STORES',(.31,-.78,.785),0,.16,steel)
        tag_prop(case.finish(f'Stores case {i+1}',coll),f'airfield-case-{i}','crate',cx,cy,0,0,2.5,1.62)
    for i in range(8):
        x,y = 20+1.05*(i%4),48+i//4
        huts.tube((x,y,0),(x,y,1.14),.43,.43,green,16)
        huts.tube((x+.2,y,1.14),(x+.2,y,1.18),.076,.074,steel,10)
        for h in (.29,.84):
            huts.tube((x,y,h),(x,y,h+.05),.45,.45,steel,16)
    huts.finish('Service huts and supplies',coll)['airfieldSolid'] = True


def horizon(coll):
    rng = random.Random(7144)
    woods = Part()
    bark = mat('Distant trunks','544b37')
    leaves = [mat('Airfield leaves '+str(i),c) for i,c in enumerate(('61764c','708450','819156','526c4c'))]
    def crown(x,y,z,radius,depth,height,shade):
        # Irregular rings break the skyline without individual leaf geometry at this distance.
        rings = []
        lean = rng.uniform(-.24,.24)*radius
        for level,spread in [(-1,.16),(-.65,.81),(-.08,1),(.58,.85),(1,.27)]:
            ring = []
            for j in range(8):
                angle = 2*pi*j/8+.19*level
                r = spread*rng.uniform(.79,1.17)
                ring.append((x+lean*level+radius*r*cos(angle),y+depth*r*sin(angle),
                             z+height*(level+rng.uniform(-.12,.12))))
            rings.append(ring)
        woods.rings(rings,shade,True)

    # Small irregular copses sit beyond the driving boundary with gaps between them.
    for i in range(90):
        a = 2*pi*i/90+rng.uniform(-.05,.05)
        ring = rng.uniform(.99,1.46)
        cx,cy = 275*cos(a)*ring,188*sin(a)*ring
        tint = rng.randrange(len(leaves))
        for _ in range(rng.randrange(3,9)):
            x,y = cx+rng.uniform(-14,14),cy+rng.uniform(-6,6)
            if (abs(x)<206 and abs(y)<126) or abs(y)>EXTENT_Y-7 or abs(x)>EXTENT_X-7:
                continue
            z = elevation(x,y)-.3
            h = rng.uniform(6,15)
            w = rng.uniform(.24,.51)*h
            woods.tube((x,y,z),(x+.08*w,y,z+h*.61),.038*h,.018*h,bark,7)
            for j in range(4):
                angle = 2*pi*j/3+i+rng.uniform(-.4,.4)
                offset = w*rng.uniform(.41,.72) if j<3 else 0
                dx,dy = offset*cos(angle),offset*sin(angle)
                level = rng.uniform(.43,.63) if j<3 else .76
                crown(x+dx,y+dy,z+h*level,w*rng.uniform(.63,.88),w*rng.uniform(.61,.84),
                      h*rng.uniform(.22,.32),leaves[(tint+(j==3))%len(leaves)])
    woods.finish('Boundary copses',coll)


def airfield(coll):
    ground(coll)
    for row in HANGARS:
        import_hangar(coll,*row)
    paint_workshop_surfaces()
    field_furniture(coll)
    for i,(x,y,yaw) in enumerate(((-86,28,.11),(97,32,-.23))):
        wooden_prop(coll,f'airfield-fence-{i}','fence',x,y,0,yaw,5.4)
    structures(coll)
    parked_liaison(coll)
    bank_grasses = dispersals(coll,service_y)
    verge_plants(coll,OUTER_HEDGES,service_y,road_distance,bank_grasses)
    horizon(coll)


def obstacles(coll,film):
    solid = [o for o in coll.objects if o.get('airfieldSolid')]
    solid.extend(bpy.data.collections['Airfield bake geometry'].objects)
    skins = [o for o in coll.objects if o.get('airfieldHangar')]
    return solid,solid+skins,[],[]


AIRFIELD_SPEC = MapSpec(id='airfield', title='Grass Airfield', glb='drive-airfield.glb',
    surface='airfield-ground.mjs', standalone=True, half_width=200, half_depth=120,
    elevation=elevation, layered_cover=True, ground_match='Airfield ground', build=airfield, obstacle_sets=obstacles,
    road_distance=road_distance, plaza_bounds=CAPTURE,
    is_plaza=lambda x,y: CAPTURE[0]<=x<=CAPTURE[1] and CAPTURE[2]<=y<=CAPTURE[3],
    landmarks=[('主机库',-51,69),('维修机库',54,69),('草地跑道',0,0),('勤务路',0,-71),('停机坪',0,27),('机场控制塔',13,44),('分散停机位',24,-31)],
    patrol=[(-164,0),(-100,0),(0,0),(100,0),(164,0),(120,service_y(120)),
            (0,service_y(0)),(-120,service_y(-120)),(-161,0),(-80,38),(0,27),(80,38)],
    spawns={side:[(sign*x,sign*(48+offset),yaw,band) for x in (168,180,190)
                  for offset,band in [(0,'center'),(9,'north'),(-10,'south'),(18,'north'),(-19,'south')]]
            for side,sign,yaw in [('west',-1,29),('east',1,209)]})
