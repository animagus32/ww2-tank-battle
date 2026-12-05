"""Exterior models for the mixed arcade roster. Bow is +X, the track contact plane is Z=0."""
import json
import math
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector

from geometry import Part, TAU, MATERIALS, collection, root, linear, weather
from vehicles import axle, lid, footprint, grab, lamp, lettering
from vehicle_finish import tarpaulin, lifting_eye
from motor_pool_fittings import sprocket

CATALOG=json.loads((Path(__file__).resolve().parents[3]/'lib/orchard-vehicles.json').read_text())
OLIVE='Chaffee olive drab'
OCHRE='Tiger ochre'
IRON='Greased steel'
BLACK='Graphite'


def track_loop(coll,parent,side,heavy):
    axle_x,offset,width,top=(2.66,1.39,.60,1.34) if heavy else (2.08,1.12,.38,1.05)
    nodes=[(-axle_x+.27,.075),(axle_x-.29,.075),(axle_x+.13,.35),(axle_x+.23,.56),
           (axle_x+.18,top-.21),(axle_x-.07,top),(axle_x*.55,top-.05),(0,top-.10),
           (-axle_x*.55,top-.045),(-axle_x+.03,top),(-axle_x-.17,top-.17),
           (-axle_x-.23,.58),(-axle_x-.10,.31),(-axle_x+.27,.075)]
    if heavy:
        nodes[6:9]=[(1.68,1.16),(.96,1.085),(0,1.075),(-1.45,1.10)]
    lines=[(Vector(a),Vector(b)) for a,b in zip(nodes,nodes[1:])]
    lengths=[(b-a).length for a,b in lines]; total=sum(lengths); n=round(total/.165)
    p=Part()
    for i in range(n):
        dist=(i+.5)*total/n
        for (a,b),length in zip(lines,lengths):
            if dist<=length:break
            dist-=length
        x,z=a+(b-a)*dist/length;angle=math.atan2(b.y-a.y,b.x-a.x);y=side*offset
        def shoe(u,v,h):
            return (x+math.cos(angle)*u+math.sin(angle)*h,y+v,z+math.sin(angle)*u-math.cos(angle)*h)
        p.box((x,y,z),(total/n*.97,width,.085),'Track shoe',(0,-angle,0))
        for k in (-1,1):
            p.box(shoe(k*.029,k*width*.23,.046),(.060,width*.46,.036),
                  'Ground steel' if heavy else 'Rubber',(0,-angle,0))
            axle(p,*shoe(.062,k*width*.48,.005),.032,.07,IRON,8)
        p.box(shoe(0,0,-.085),(.074,.06,.13),'Ground steel',(0,-angle,0))
    belt=p.finish('Articulated tread '+str(side),coll,parent)
    belt['shoeCount']=n;belt['shoePitch']=total/n;belt['trackOffset']=-side*offset
    basis=belt.shape_key_add(name='Rest');target=belt.shape_key_add(name='Next shoe')
    points=np.empty(len(basis.data)*3,dtype=np.float32);basis.data.foreach_get('co',points)
    stride=len(basis.data)//n
    assert stride*n==len(basis.data)
    target.data.foreach_set('co',np.roll(points.reshape(-1,3),stride,axis=0).ravel())


def wheels(coll,hull,heavy,paint):
    count,radius,span,offset=(8,.47,4.12,1.39) if heavy else (5,.385,3.28,1.12)
    rows=[(-span/2+i*span/(count-1),radius+.102,radius,'road',i) for i in range(count)]
    ends=2.63 if heavy else 2.04
    rows += [(-ends,.65 if heavy else .61,.36 if heavy else .34,'idler',0),
             (ends,.81 if heavy else .64,.44 if heavy else .35,'drive',0)]
    if not heavy:rows += [(x,.92,.115,'return',0) for x in (-1.2,0,1.20)]
    for x,z,r,kind,i in rows:
        pair=Part()
        for side in (-1,1):
            # Offset alternating Tiger wheel dishes so their rims actually interleave.
            y=side*(offset+(.095*(-1)**i if heavy and kind=='road' else 0))
            if heavy and kind=='drive':
                sprocket(pair,x,y,z,r,.47,paint,10)
                continue
            if not heavy and kind in ('road','idler'):
                axle(pair,x,y,z,r,.18,'Rubber',36)
                # A raised lip steps down into a pressed dish; the hub carries a ring of nuts.
                steps=32
                profile=[(.91,.094),(.89,.143),(.81,.143),(.73,.120),(.60,.098),(.28,.099)]
                verts=[(x+r*rad*math.cos(j*TAU/steps),y+side*depth,z+r*rad*math.sin(j*TAU/steps))
                       for rad,depth in profile for j in range(steps)]
                faces=[(k*steps+j,k*steps+(j+1)%steps,(k+1)*steps+(j+1)%steps,(k+1)*steps+j)
                       for k in range(len(profile)-1) for j in range(steps)]
                pair.shape(verts,[f[::-1] if side>0 else f for f in faces],paint,range(len(faces)))
                axle(pair,x,y+side*.106,z,r*.32,.088,paint,24)
                axle(pair,x,y+side*.161,z,r*.19,.056,paint,16)
                for j in range(8):
                    a=j*TAU/8
                    axle(pair,x+r*.415*math.cos(a),y+side*.121,z+r*.415*math.sin(a),
                         .025,.039,'Greased steel',6)
                continue
            layers=[y,y-side*.21] if heavy and kind=='road' else [y]
            for yy in layers:
                axle(pair,x,yy,z,r,.135 if heavy else .20,'Rubber',28)
                face=yy+side*(.080 if heavy else .109)
                axle(pair,x,face,z,r*.88,.047,paint,28)
                axle(pair,x,face+side*.024,z,r*.57,.044,paint,20)
                axle(pair,x,face+side*.054,z,r*.23,.068,IRON,16)
                axle(pair,x,face+side*.092,z,r*.18,.018,paint,12)
                if kind=='return':continue
                for j in range(8):
                    a=j*TAU/8
                    axle(pair,x+r*.40*math.cos(a),face+side*.055,z+r*.40*math.sin(a),
                         .025,.021,'Ground steel',6)
                    if not heavy:
                        axle(pair,x+r*.68*math.cos(a),face+side*.023,z+r*.68*math.sin(a),r*.095,.010,BLACK,10)
            if kind=='drive':
                for j in range(16):
                    a=j*TAU/16
                    pair.box((x+math.cos(a)*r, y,z+math.sin(a)*r),(.09,.25,.072),'Ground steel',(0,-a,0))
        wheel=pair.finish(kind+' axle '+str(i),coll,hull)
        wheel.data.transform(Matrix.Translation((-x,0,-z)));wheel.location=(x,0,z);wheel['rollingRadius']=r
    for side in (-1,1):track_loop(coll,hull,side,heavy)


def roof_fittings(p,z,heavy,paint):
    cx,cy=(-.45,.40) if heavy else (-.28,.37)
    r=.37 if heavy else .295
    height=.251 if heavy else .10
    lid(p,cx,cy,z,r,height,paint)
    h=z+height
    ports=5 if heavy else 6
    for i in range(ports):
        a=i*TAU/ports
        p.box((cx+r*math.cos(a),cy+r*math.sin(a),h-height*.51),
              (.027,.174,.036) if heavy else (.052,.14,.065),'Periscope glass',(0,0,a))
    lid(p,cx,cy,h,r*.96,.055,paint);grab(p,cx,cy,h+.057)
    lid(p,.32,-.43,z,.245,.049,paint);grab(p,.33,-.44,z+.05)
    p.tube((-.64,-.46,z),(-.64,-.46,z+.10),.073,.046,IRON)
    p.tube((-.64,-.46,z+.10),(-.73,-.49,z+(1.03 if heavy else 1.46)),.015,.004,'Insulated wire',7)


def us_star(p,side):
    # The white stencil sits on the sloping turret cheek.
    pts=[]
    for i in range(10):
        a=math.pi/2+i*math.pi/5;r=.245 if i%2==0 else .106
        z=2.08+r*math.sin(a)
        pts.append((-.15+r*math.cos(a),side*(.956-(z-1.90)*.55),z))
    p.shape(pts,[tuple(range(10)) if side<0 else tuple(reversed(range(10)))],'Ivory marking')


def chaffee(coll,body,turret):
    h,p=Part(),Part()
    h.rings([footprint(-2.09,2.12,.86,.20,.40),footprint(-2.32,2.44,1.09,.24,.95),
             footprint(-2.28,2.43,1.22,.21,1.04),footprint(-2.05,1.59,1.01,.19,1.57)],OLIVE)
    for side in (-1,1):
        h.box((-.02,side*1.13,1.08),(4.63,.45,.068),OLIVE)
        for x in (-1.63,-.71,.68,1.52):
            h.box((x,side*1.20,1.04),(.08,.32,.13),IRON)
        lid(h,1.29,side*.49,1.575,.294,.066,OLIVE)
        h.box((1.37,side*.48,1.67),(.19,.23,.105),OLIVE)
        h.box((1.47,side*.48,1.68),(.016,.17,.060),'Periscope glass')
        lamp(h,1.91,side*.86,1.38,OLIVE)
        lifting_eye(h,-1.93,side*.83,1.59)
        h.box((-1.40,side*.52,1.59),(1.06,.79,.055),OLIVE)
        h.box((-1.40,side*.52,1.63),(.79,.59,.04),BLACK)
        for k in range(11):
            h.box((-1.78+k*.075,side*.52,1.66),(.043,.59,.036),OLIVE,(0,-.16,0))
        for x in (-1.90,-1.08):
            h.box((x,side*1.09,1.22),(.22,.29,.23),OLIVE)
        # Raised shoulders and turned-down lips above the track noses.
        for x,z,length,slope in [(1.93,1.14,.43,-.29),(2.26,1.195,.30,.12),(2.46,1.11,.17,.71)]:
            h.box((x,side*1.13,z),(length,.47,.065),OLIVE,(0,slope,0))
        h.rod([(1.72,side*.84,1.45),(1.75,side*.84,1.64),(1.88,side*.84,1.65),
               (2.05,side*.84,1.50)],.022,OLIVE,8)
        h.rod([(2.26,side*.82,.93),(2.43,side*.82,.91),(2.44,side*.82,.79),(2.26,side*.82,.81)],.031,IRON)
    # Project the wide clipped-corner access cover and its rim onto the glacis.
    cover=[(-.33,-.49),(-.19,-.73),(.20,-.73),(.36,-.50),(.36,.50),(.20,.73),(-.19,.73),(-.33,.49)]
    def plate(dx,y,scale,lift):
        x=2.02+dx*scale
        return (x,y*scale,1.57-(x-1.59)*(.53/.84)+lift)
    for scale,low,high,material in [(1.045,.004,.024,IRON),(1,.023,.056,OLIVE)]:
        h.rings([[plate(dx,y,scale,offset) for dx,y in cover] for offset in (low,high)],material)
    for i,(x,y) in enumerate(cover):
        nx,ny=cover[(i+1)%len(cover)]
        for t in (.17,.70):
            pos=Vector(plate(x+(nx-x)*t,y+(ny-y)*t,.93,.055))
            h.tube(pos,pos+Vector((.012,0,.018)),.021,.020,OLIVE,6)
    h.box((-2.29,0,1.10),(.18,1.20,.18),IRON)
    h.rod([(-1.95,-1.18,1.22),(-1.57,-1.19,1.18),(-.65,-1.19,1.18)],.030,'Timber')
    tarpaulin(h,-1.93,0,1.61,.82,.12)
    h.finish('M24 glacis, engine doors and fenders',coll,body,.009)
    p.rings([footprint(-1.22,.96,.73,.30,1.57),footprint(-1.27,1.08,.95,.33,1.90),
             footprint(-.95,.76,.69,.29,2.37)],OLIVE)
    p.rings([[(x,-width,z-.18),(x,-width,z+.11),(x,-width*.79,z+.27),
              (x,width*.79,z+.27),(x,width,z+.11),(x,width,z-.18)] for x,width,z in
             [(.78,.62,2.04),(1.06,.61,2.04),(1.22,.51,2.04)]],OLIVE)
    for side in (-1,1):
        p.rod([(.85,side*.55,2.23),(1.05,side*.52,2.27),(1.20,side*.44,2.25)],.025,OLIVE)
    p.box((-1.09,0,2.0),(.36,1.12,.39),OLIVE,(0,-.13,0))
    for side in (-1,1):
        us_star(p,side)
        for xx in (-1.03,-.58):grab(p,xx,side*.64,2.33,.18)
    roof_fittings(p,2.37,False,OLIVE)
    p.finish('M24 faceted bustle turret and periscopes',coll,turret,.004)


def tiger(coll,body,turret):
    h,p=Part(),Part()
    h.rings([footprint(-2.61,2.68,1.02,.13,.43),footprint(-2.97,2.92,1.16,.16,1.18)],OCHRE)
    h.rings([footprint(-2.94,2.89,1.53,.12,1.17),footprint(-2.91,2.80,1.53,.12,1.52),
             footprint(-2.85,2.42,1.52,.105,1.69),footprint(-2.82,2.37,1.50,.10,1.96)],OCHRE)
    for side in (-1,1):
        for i in range(4):
            x=-2.19+i*1.43
            h.box((x,side*1.57,1.46),(1.40,.44,.065),OCHRE)
            h.box((x,side*1.765,1.39),(1.40,.060,.15),OCHRE,(side*.15,0,0))
            for xx in (x-.49,x+.50):h.box((xx,side*1.55,1.51),(.11,.065,.057),IRON)
        lid(h,1.73,side*.66,1.963,.316,.058,OCHRE);grab(h,1.72,side*.66,2.025)
        # Large forward screens and shorter rear screens sit in framed cast grilles.
        yy=side*1.02
        for x,length,cols in [(-1.59,1.12,13),(-2.54,.59,7)]:
            h.box((x,yy,1.971),(length,.83,.036),BLACK)
            for d in (-1,1):
                h.box((x+d*(length/2-.022),yy,2.006),(.046,.84,.067),OCHRE)
                h.box((x,yy+d*.397,2.006),(length,.046,.067),OCHRE)
            for j in range(4):
                h.box((x,yy+(j-1.5)*.18,2.002),(length-.05,.067,.054),OCHRE)
            for j in range(1,cols):
                h.box((x-length/2+j*length/cols,yy,2.035),(.012,.77,.009),IRON)
            for j in range(-4,5):
                h.box((x,yy+j*.078,2.040),(length-.055,.010,.008),IRON)
        h.box((-1.99,side*.31,1.978),(1.56,.58,.030),OCHRE)
        for x in (-2.38,-1.62):grab(h,x,side*.49,1.99,.13)
        for dz in (.81,1.08):h.box((-2.94,side*.72,dz),(.20,.55,.12),OCHRE)
        h.tube((-3.04,side*.72,.81),(-3.04,side*.72,1.91),.144,.145,'Iron oxide',20)
        h.tube((-3.04,side*.72,1.91),(-3.04,side*.72,1.935),.117,.115,BLACK,20)
        # Curved exhaust shrouds leave the pipes visible from above.
        for j in range(9):
            a=math.pi*(.43+j*.143)
            h.box((-3.04+.23*math.cos(a),side*.72+.23*math.sin(a),1.32),
                  (.11,.045,.94),OCHRE,(0,0,a+math.pi/2))
        h.rod([(-2.48,side*1.50,1.76),(-1.54,side*1.53,1.65),(.30,side*1.53,1.73),(1.02,side*1.50,1.81)],.034,'Cable steel')
        for color,length,stroke,depth in [('Ivory marking',.31,.10,.012),(BLACK,.27,.052,.020)]:
            h.box((.49,side*(1.51+depth),1.81),(length,.014,stroke),color)
            h.box((.49,side*(1.51+depth),1.81),(stroke,.014,length),color)
    for k in range(11):
        y=(k-5)*.135
        for z in (.95,1.18):
            h.box((2.91,y,z),(.11,.128,.19),'Track shoe',(0,.12,0))
            h.box((2.974,y,z+.014),(.032,.118,.041),'Ground steel')
    for side in (-1,1):
        h.rod([(2.83,side*.91,1.18),(3.05,side*.91,1.06),(3.03,side*.91,.88),(2.81,side*.91,.88)],.046,'Ground steel')
    h.box((2.42,.63,1.85),(.1,.54,.16),OCHRE);h.box((2.48,.63,1.855),(.02,.39,.056),'Periscope glass')
    # The fitting opposite the driver's visor is a rounded casting with a dark opening.
    h.oval((2.39,-.70,1.82),(.158,.227,.164),OCHRE,24,10)
    h.oval((2.527,-.70,1.81),(.042,.115,.080),IRON,20,7)
    h.oval((2.561,-.70,1.816),(.014,.082,.043),BLACK,16,6)
    h.finish('Tiger stepped front, deck grilles and exhaust shrouds',coll,body,.011)
    rings=[]
    for z,f in [(1.96,.91),(2.07,1),(2.79,.98),(2.86,.93)]:
        rings.append([(max(-1.38,min(1.05,1.47*math.cos(i*TAU/48)))*f,
                       1.18*math.sin(i*TAU/48)*f,z) for i in range(48)])
    p.rings(rings,OCHRE,True)
    # The stowage bin wraps around the rounded turret tail; the two lids open separately.
    bin_edge=[(-1.84,0),(-1.80,-.58),(-1.61,-.90),(-1.09,-1.08),(-.88,-1.04),
              (-1.15,-.78),(-1.36,-.46),(-1.43,0),(-1.36,.46),(-1.15,.78),
              (-.88,1.04),(-1.09,1.08),(-1.61,.90),(-1.80,.58)]
    p.rings([[(x,y,z) for x,y in bin_edge] for z in (2.19,2.70)],OCHRE)
    for side in (-1,1):
        lid_edge=[(x,side*(abs(y)+.012)) for x,y in bin_edge[:8]]
        if side>0:lid_edge.reverse()
        p.rings([[(x-.009,y,z) for x,y in lid_edge] for z in (2.70,2.746)],OCHRE)
        p.box((-1.813,side*.52,2.61),(.065,.07,.17),IRON)
        p.box((-1.85,side*.52,2.64),(.033,.093,.043),OCHRE)
        lettering('231',(-.12,side*1.182,2.43),.30,side,'Ivory marking',coll,turret,.009)
        lettering('231',(-.12,side*1.186,2.43),.30,side,'Oxide marking',coll,turret)
    # Broad cast mantlet, straight across the face with rounded upper and lower lips.
    p.rings([[(1.04+math.cos(i*TAU/20)*depth,y,2.49+math.sin(i*TAU/20)*height)
              for i in reversed(range(20))] for y,depth,height in
             [(-.85,.20,.31),(-.75,.31,.38),(.72,.31,.38),(.84,.19,.31)]],OCHRE,True)
    p.oval((1.31,0,2.50),(.22,.26,.25),OCHRE,20,7)
    for side in (-1,1):
        for z in (2.31,2.66):p.tube((1.32,side*.60,z),(1.36,side*.60,z),.046,.042,IRON,6)
    roof_fittings(p,2.86,True,OCHRE)
    p.finish('Tiger rounded turret, bustle bin and drum cupola',coll,turret,.005)


def build_variants():
    MATERIALS.update({m.name:m for m in bpy.data.materials})
    for name,ramp,seed in [(OLIVE,['465342','626c52'],74),(OCHRE,['8b805b','a29770'],91)]:
        paint=bpy.data.materials['Olive enamel'].copy();paint.name=name
        paint.diffuse_color=(*linear(list(bytes.fromhex(ramp[0]))),1)
        MATERIALS[name]=paint;weather(name,ramp,1.7,seed=seed)
    roots=[]
    for kind in ('chaffee','tiger1'):
        spec=CATALOG[kind];heavy=kind=='tiger1';paint=OCHRE if heavy else OLIVE
        coll=collection(spec['rig']+' arcade');hull=root(spec['rig']+' chassis',coll)
        body=root(spec['rig']+' sprung body',coll,parent=hull)
        turret=root(spec['rig']+' turret',coll,(spec['mount'],0,0),parent=body)
        hull['unitId']=body['suspensionId']=turret['turretId']=spec['rig']
        wheels(coll,hull,heavy,paint)
        (tiger if heavy else chaffee)(coll,body,turret)
        slide=Part();pivot=spec['pivotX'];tip=spec['tipX'];z=spec['tipZ']
        slide.tube((pivot-.20,0,z),(pivot+.48,0,z),.183 if heavy else .143,.135 if heavy else .107,paint,24)
        slide.tube((pivot+.46,0,z),(tip-.02,0,z),.136 if heavy else .105,.086 if heavy else .069,paint,24)
        if heavy:
            for dx,ra,rb in [(-.35,.14,.18),(-.19,.18,.15)]:
                slide.tube((tip+dx,0,z),(tip+dx+.19,0,z),ra,rb,paint,24)
                for side in (-1,1):slide.oval((tip+dx+.09,side*.156,z),(.058,.014,.061),BLACK,12,5)
        slide.tube((tip-.021,0,z),(tip,0,z),.074 if heavy else .056,.073 if heavy else .055,BLACK,20)
        slide.finish('Recoiling barrel '+spec['rig'],coll,turret)['slide']=True
        roots.append(hull)
    return roots
