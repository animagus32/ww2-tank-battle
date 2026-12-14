"""The watch office, workshop yards and hedged dispersals of the fictional airfield."""
import math
import random

import bpy

from forma_assets import load_forma_mesh
from geometry import Part, mat, signwriting, weather
from airfield_banks import field_boundaries
from airfield_verges import leaf_prototype

# Blender X east, Y north. Bays open towards the service lane.
BAYS = [(-89,-64), (24,-31), (102,-61)]
WORKSHOPS = [(-117,48,20,9), (-123,67,22,10), (109,62,24,11), (128,81,16,8),
             (-101,-77,16,8), (121,-73,18,8), (-157,-41,12,7)]
# Straight field edges further out. The curved runway and service-road banks are surveyed separately.
OUTER_HEDGES = [
    ((-189,-72),(-140,-72)), ((-142,-72),(-137,-46)),
    ((158,-19),(185,-22)),
    ((-153,-85),(-109,-85)), ((-67,-90),(-27,-86)), ((-40,-85),(-39,-76)),
    ((17,-96),(34,-94)), ((60,-87),(58,-74)), ((72,-87),(112,-85)),
    ((140,-85),(143,-55)),
    ((-190,40),(-152,33)), ((-152,36),(-143,60)), ((-135,82),(-86,83)),
    ((149,17),(176,19)),
    ((143,37),(141,66)), ((151,68),(192,74)), ((-30,84),(24,84)),
    ((-182,96),(-129,99)), ((51,105),(105,102))]


def building(coll, part, name, x, y, width, depth, kind='shed'):
    obj = part.finish(name,coll)
    obj.location = (x,y,0)
    obj['airfieldSolid'] = True
    obj['plot'],obj['ruined'],obj['kind'] = [width,depth],False,kind
    return obj


def structures(coll):
    sand = mat('Airfield rendered brick','c1ad86')
    rim = mat('Watch office concrete','817a65')
    pane = mat('Watch office glazing','59717a',.32)
    iron = mat('Watch office steel','4d5852')
    paint = mat('Civilian signal red','994737')
    white = mat('Signal ivory','e0d7bf')
    zinc = 'Workshop corrugation'
    seam = mat('Workshop rolled seams','48574d')
    brick = 'Workshop red brick'
    weather(sand,['928874','cec0a6'],3.7,seed=21)
    watch = Part()
    watch.box((0,0,3.55),(9,7.5,7.1),sand)
    watch.box((0,0,.29),(9.3,7.8,.58),rim)
    watch.box((0,0,7.13),(10,8.5,.33),rim)
    watch.box((0,0,8.62),(7.8,6.4,2.75),pane)
    for side in (-1,1):
        for x in (-3.91,-2,0,2,3.91):
            watch.box((x,3.22*side,8.6),(.15,.13,2.8),white)
        for y in (-3.2,-1.07,1.07,3.2):
            watch.box((3.92*side,y,8.6),(.13,.15,2.8),white)
        for x in (-2.6,0,2.6):
            watch.box((x,side*3.78,4.55),(1.55,.18,1.74),iron)
            watch.box((x,side*3.86,4.56),(.09,.1,1.74),white)
    # The gallery wraps three sides. The two flights meet on a single half landing.
    deck = 7.14
    watch.box((0,-4.13,deck),(11.1,1.45,.22),rim)
    watch.box((4.60,0,deck),(1.82,8.5,.22),rim)
    for y in (-4.80,4.12):
        watch.rod([(-4.95,y,deck+1),(5.37,y,deck+1)],.056,iron,7)
        watch.rod([(-4.95,y,deck+.50),(5.37,y,deck+.50)],.036,iron,6)
        for i in range(8):
            x=-4.96+1.47*i
            watch.tube((x,y,deck),(x,y,deck+1.02),.047,.047,iron,7)
    for x in (-4.95,5.37):
        y0=-2.35 if x>0 else -4.8
        for z in (.50,1):
            watch.tube((x,y0,deck+z),(x,4.12,deck+z),.048,.048,iron,7)
        for y in (-1.87,.15,2.17):
            watch.tube((x,y,deck),(x,y,deck+1.02),.045,.045,iron,6)
    for flight,(cx,y0,direction) in enumerate([(6.70,-3.25,1),(5.49,2.06,-1)]):
        z0=flight*deck/2
        length=5.31
        for j in range(18):
            y=y0+direction*(j+.5)*length/18
            z=z0+(j+1)*deck/36
            watch.box((cx,y,z-.065),(1.13,.34,.13),iron)
        for dx in (-.54,.54):
            watch.tube((cx+dx,y0,z0-.04),(cx+dx,y0+direction*length,z0+deck/2-.04),.085,.085,iron,6)
            watch.tube((cx+dx,y0,z0+.92),(cx+dx,y0+direction*length,z0+deck/2+.92),.049,.049,iron,7)
            for j in (0,6,12,18):
                y=y0+direction*length*j/18
                z=z0+deck*j/36
                watch.tube((cx+dx,y,z),(cx+dx,y,z+.93),.041,.041,iron,6)
    watch.box((6.10,2.56,deck/2-.07),(2.44,1.1,.14),iron)
    watch.box((5.28,-3.68,deck-.07),(1.86,1.02,.14),iron)
    for x in (5.06,7.18):
        watch.tube((x,2.97,0),(x,2.97,deck/2),.089,.089,iron,8)
    for side in (-1,1):
        for y in (-1.65,1.65):
            watch.box((side*4.53,y,4.57),(.18,1.42,1.73),rim)
            watch.box((side*4.62,y,4.59),(.10,1.20,1.48),pane)
            watch.box((side*4.69,y,4.58),(.06,.085,1.49),white)
            watch.box((side*4.69,y,4.71),(.06,1.20,.095),white)
    watch.box((-2.65,-3.79,1.31),(1.52,.21,2.62),iron)
    watch.box((-2.65,-3.918,1.81),(1.03,.065,.85),pane)
    for j in range(3):
        watch.box((-2.65,-4.73+j*.30,.076*(j+1)),(2.05,.53,.152*(j+1)),rim)
    watch.box((.32,-3.86,2.15),(3.68,.18,.83),iron)
    signwriting(watch,'WATCH OFFICE',(.32,-3.962,2.13),0,.46,white)
    # Tall numerals on the blank west elevation read from the runway threshold.
    watch.box((-4.53,0,2.02),(.13,2.42,2.32),iron)
    signwriting(watch,'01',(-4.61,0,2.02),-math.pi/2,1.85,white)
    for y in (-3.38,3.38):
        watch.rod([(-4.52,y,7.0),(-4.74,y,6.72),(-4.74,y,.6),(-4.92,y,.4)],.09,iron,8)
    watch.box((0,0,10.12),(8.6,7.2,.30),iron)
    for i in range(8):
        for j in range(2):
            watch.box((i-3.5,-3.26,7.5+j*.45),(1,.12,.45),white if (i+j)%2 else paint)
    watch.tube((3,1.8,10.25),(3,1.8,13.4),.08,.045,iron)
    building(coll,watch,'Apron watch office',13,44,9,7.5,'tower')

    for i,(x,y,w,d) in enumerate(WORKSHOPS):
        shed = Part()
        radius = d/2
        arch = [(-radius*math.cos(j*math.pi/16),.32+radius*math.sin(j*math.pi/16)) for j in range(17)]
        ends = [[(u,v,z) for v,z in arch] for u in (-w/2,w/2)]
        # The closed extrusion supplies both the curved skin and the baked solid interior.
        faces = [(j,j+1,18+j,17+j) for j in range(16)]
        faces.extend([(0,17,33,16),tuple(reversed(range(17))),tuple(range(17,34))])
        shed.shape(ends[0]+ends[1],faces,zinc)
        shed.slots.append(brick)
        shed.indices[-2:] = [1,1]
        shed.box((0,0,.18),(w+.2,d+.2,.36),rim)
        for u in range(1,int(w),2):
            shed.rod([(u-w/2,v,z+.035) for v,z in arch[::2]],.08,seam,5)
        for side in (-1,1):
            shed.box((side*(w/2+.05),0,1.55),(.16,d*.47,3.1),iron)
            for k in (-1,1):
                shed.box((side*(w/2+.14),k*d*.12,2.32),(.08,d*.17,.69),pane)
        for side in (-1,1):
            # Split doors, sliding gear and hooded vents give the end wall a sense of scale.
            face=side*(w/2+.17)
            shed.box((face,0,1.53),(.065,.078,2.95),seam)
            shed.box((face,0,3.16),(.24,d*.55,.13),rim)
            for dy in (-.38,.38):
                shed.tube((face+side*.06,dy,1.24),(face+side*.06,dy,1.60),.035,.035,white,6)
            for z in (3.62,3.79,3.96):
                shed.box((side*(w/2+.07),0,z),(.17,1.04,.095),seam)
            plate_y = -.35*d
            shed.box((face,plate_y,1.90),(.10,1.10,.70),seam)
            signwriting(shed,f'{i+1:02d}',(face+side*.061,plate_y,1.89),side*math.pi/2,.59,white)
        building(coll,shed,f'Corrugated workshop {i+1}',x,y,w,d)


def bank(coll,name,points,height,width,kind):
    """A turf bank with sloping sides, shared by the render and obstacle bake."""
    base = Part()
    rng = random.Random(name)
    sections = []
    for i,(x,y) in enumerate(points):
        a,b = points[max(i-1,0)],points[min(i+1,len(points)-1)]
        dx,dy = b[0]-a[0],b[1]-a[1]
        span = math.hypot(dx,dy)
        nx,ny = -dy/span,dx/span
        end = .12 if i in (0,len(points)-1) else 1
        w = width*end*rng.uniform(.87,1.16)
        h = height*end*rng.uniform(.78,1.17)
        sections.append([(x+nx*r*w,y+ny*r*w,z) for r,z in
                        [(-1,-.12),(-.79,.20*h),(-.28,.94*h),(.30,h),(.81,.26*h),(1,-.12)]])
    # Make a single closed volume, including its underside, so the half-metre
    # sampler can distinguish soil below the crest from open space above it.
    materials = ['Exposed earth','Sod face',kind,'Sod face','Exposed earth','Exposed earth']
    faces = [(6*i+j,6*i+6+j,6*i+6+(j+1)%6,6*i+(j+1)%6)
             for i in range(len(sections)-1) for j in range(6)]
    last = 6*(len(sections)-1)
    faces.extend([tuple(range(6)),tuple(range(last+5,last-1,-1))])
    base.shape([point for section in sections for point in section],faces,kind)
    base.slots = list(dict.fromkeys(materials))
    base.indices = [base.slots.index(m) for m in materials]*(len(sections)-1)+[0,0]
    base.finish(name,coll)['airfieldSolid'] = True


def dispersals(coll,service_y):
    mat('Sod face','8c875d')
    mat('Exposed earth','89724f')
    mat('Bank grasses','788457')
    mat('Hedge undergrowth','5d7046')
    weather('Sod face',['746b4a','829054'],2.8,seed=93)
    canvas = mat('Service canvas','7e7960')
    tyre = mat('Trolley tyres','393b34')
    frame = mat('Trailer steel','5c6953')
    trailers = Part()
    for i,(x,y) in enumerate(BAYS):
        # The centre bay opens south. The two outer bays open north.
        side = -1 if i==1 else 1
        points=[(x+dx,y+side*dy) for dx,dy in
                [(-12,3),(-12,-3),(-9,-8),(-4,-10),(4,-10),(9,-8),(12,-3),(12,3)]]
        bank(coll,f'Dispersal berm {i+1}',points,2.1,2.35,'Bank grasses')
        # A canvas stores trailer sits inside the bank, clear of the entrance.
        tx,ty = x+5,y-4*side
        trailers.box((tx,ty,.79),(3.9,1.8,.27),frame)
        trailers.box((tx,ty,1.34),(3.56,1.74,1.02),canvas)
        for sign in (-1,1):
            trailers.box((tx,ty+sign*.47,1.94),(3.69,1.02,.12),canvas,(-sign*.24,0,0))
            trailers.tube((tx+.28,ty+sign*.86,.49),(tx+.28,ty+sign*1.08,.49),.48,.48,tyre,12)
            trailers.tube((tx+.28,ty+sign*1.07,.49),(tx+.28,ty+sign*1.10,.49),.19,.19,frame,10)
        trailers.tube((tx-1.87,ty,.75),(tx-2.65,ty,.46),.10,.075,frame,7)
    trailers.finish('Dispersal stores trailers',coll)['airfieldSolid'] = True

    rng = random.Random(441)
    prototypes = {}
    for name in ('tree_oak','tree_elm','shrub_hawthorn_a'):
        original=load_forma_mesh(name,name)
        prototypes[name]=leaf_prototype(original,name.startswith('shrub'))
        bpy.data.meshes.remove(original)
    def plant(name,x,y,z,scale):
        obj = bpy.data.objects.new('GEO-Airfield '+name,prototypes[name])
        coll.objects.link(obj)
        obj.location = (x,y,z)
        obj.rotation_euler.z = rng.uniform(0,math.tau)
        obj.scale = scale
    for i,((x1,y1),(x2,y2)) in enumerate(OUTER_HEDGES):
        n = max(2,round(math.hypot(x2-x1,y2-y1)/2.45))
        run = []
        for j in range(n+1):
            x = x1+(x2-x1)*j/n
            y = y1+(y2-y1)*j/n
            # Preserve breaks for the service road, taxi lanes and the runway itself.
            clear = ((abs(x)<164 and abs(y-service_y(x))<9) or
                     (76<abs(x)<165 and abs(y-(162-abs(x))*.48)<8) or
                     (abs(x)<=150 and abs(y)<19.8))
            if clear or j==n:
                if not clear:run.append((x,y))
                if len(run)>1:
                    bank(coll,f'Hedgebank {i+1}-{j}',run,1.32,1.68,'Hedge undergrowth')
                run=[]
            if clear:continue
            if j<n:run.append((x,y))
            size = rng.uniform(1.2,1.65)
            plant('shrub_hawthorn_a',x+rng.uniform(-.28,.28),y+rng.uniform(-.38,.38),.57,
                  (rng.uniform(1.7,2.2),1.60,size))
            if (i+j)%5==0:
                tree = 'tree_oak' if j%2 else 'tree_elm'
                scale = rng.uniform(1.1,1.65)
                plant(tree,x+.22,y,0,(scale,scale,scale))
    return field_boundaries(coll,plant)
