"""Two external vehicle studies. Coordinates are local to the hull, bow at +X."""
import math
import random

import bpy
from mathutils import Vector, Matrix
from geometry import Part, TAU, collection, root, MATERIALS
from vehicle_finish import tarpaulin, travel_case, split_hatch, sherman_finish, panzer_finish

OLIVE, FADE, CAMO = 'Olive enamel','Sun-faded olive','German camouflage'
IRON, STEEL, BLACK = 'Greased steel','Ground steel','Graphite'


def footprint(rear, front, width, cut, z, cy=0):
    return [(rear+cut,-width+cy,z),(front-cut,-width+cy,z),(front,-width+cut+cy,z),
            (front,width-cut+cy,z),(front-cut,width+cy,z),(rear+cut,width+cy,z),
            (rear,width-cut+cy,z),(rear,-width+cut+cy,z)]


def axle(part,x,y,z,r,depth,material,n=24):
    part.tube((x,y-depth/2,z),(x,y+depth/2,z),r,r,material,n)


def lid(part,x,y,z,r,h,material,n=28):
    part.tube((x,y,z),(x,y,z+h),r,r,material,n)


def grab(part,x,y,z,length=.20):
    part.rod([(x-length/2,y,z),(x-length/2,y,z+.055),(x+length/2,y,z+.055),(x+length/2,y,z)],.018,IRON)


def lettering(body,loc,size,side,mat,coll,parent,outline=0):
    f = bpy.data.curves.new('Paint stencil '+body,'FONT')
    f.body,f.size,f.align_x,f.align_y = body,size,'CENTER','CENTER'
    f.offset=outline
    o = bpy.data.objects.new('GEO-Stencil '+body,f)
    coll.objects.link(o)
    o.parent = parent
    o.location = loc
    o.rotation_euler = (math.pi/2,0,0 if side < 0 else math.pi)
    f.materials.append(MATERIALS[mat])
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.convert(target='MESH')
    o.select_set(False)


def running_gear(coll,hull,sherman):
    wheels = {}
    armor = OLIVE if sherman else CAMO
    for side in (-1,1):
        gear, tread = Part(), Part()
        mid = side*(1.20 if sherman else 1.27)
        face = mid+side*.194
        positions = ([-1.87,-1.17,-.35,.35,1.17,1.87] if sherman
                     else [-1.95,-1.40,-.85,-.30,.25,.80,1.35,1.90])
        radius = .365 if sherman else .275
        z = radius+.115
        for x in positions:
            wheel = wheels.setdefault((x,z,radius),Part())
            axle(wheel,x,mid,z,radius,.37,'Rubber')
            axle(wheel,x,face,z,radius*.83,.055,armor)
            axle(wheel,x,face+side*.029,z,radius*.68,.018,IRON)
            # Stamped wheel webs and their inset hollows remain legible under the bogies.
            axle(wheel,x,face+side*.046,z,radius*.58,.022,armor)
            for i in range(6):
                v = TAU*i/6
                px,pz=x+math.cos(v)*radius*.54,z+math.sin(v)*radius*.54
                wheel.oval((px,face+side*.056,pz),(radius*.104,.009,radius*.107),BLACK,10,4)
                axle(wheel,x+math.cos(v)*radius*.30,face+side*.074,z+math.sin(v)*radius*.30,.019,.032,STEEL,7)
            axle(wheel,x,face+side*.066,z,radius*.35,.054,armor)
            axle(wheel,x,face+side*.100,z,radius*.18,.035,FADE if sherman else armor,12)
        bogies = [-1.52,0,1.52] if sherman else [-1.675,-.575,.525,1.625]
        for x in bogies:
            for sign in (-1,1):
                gear.rod([(x+sign*.30,face,z),(x+sign*.13,face,.64),(x,face,.73)],.059,armor)
            if sherman:
                gear.box((x,face,.80),(.55,.13,.25),OLIVE)
                for dx in (-.15,.15):
                    for k in range(5):
                        z0=.67+.041*k
                        gear.tube((x+dx,face+side*.081,z0),(x+dx,face+side*.081,z0+.037),
                                  .074-k*.006,.068-k*.006,IRON if k%2 else FADE,10)
                    gear.rod([(x+dx*1.8,face+side*.10,.55),(x+dx*1.72,face+side*.10,.85),
                              (x+dx*.70,face+side*.10,.94)],.039,OLIVE)
                axle(gear,x,face+side*.10,.73,.10,.052,OLIVE,16)
                axle(gear,x,face+side*.14,.73,.038,.039,STEEL,6)
                gear.box((x+.06,face,.978),(.62,.14,.06),IRON,(0,-.06,0))
            else:
                for j in range(4):
                    gear.box((x,face,.62+.031*j),(.53-.065*j,.12,.025),IRON)
            axle(gear,x+.18,mid,1.05,.14,.31,'Rubber')
        for x,zend,r in [(-2.49,.69,.40),(2.43,.74,.425)]:
            wheel = wheels.setdefault((x,zend,r),Part())
            axle(wheel,x,mid,zend,r,.37,armor)
            axle(wheel,x,face,zend,r*.84,.04,IRON)
            axle(wheel,x,face+side*.035,zend,r*.66,.046,armor)
            axle(wheel,x,face+side*.065,zend,r*.29,.08,STEEL)
            for i in range(11):
                t = TAU*i/11
                axle(wheel,x+math.cos(t)*r*.50,face+side*.064,zend+math.sin(t)*r*.50,.039,.014,BLACK)
            if x>0:
                for i in range(16):
                    t=TAU*i/16
                    wheel.box((x+math.cos(t)*r,mid,zend+math.sin(t)*r),(.09,.35,.11),STEEL,(0,-t,0))
        # Each shoe follows a closed path, with an outer cleat and projecting end connectors.
        points = [(-1.99,.075),(1.97,.075),(2.66,.39),(2.84,.64),(2.85,.83),(2.71,1.08),
                  (2.47,1.19),(1.31,1.20),(.61,1.16),(-.22,1.20),(-.93,1.16),(-1.72,1.20),
                  (-2.5,1.15),(-2.78,1.01),(-2.9,.78),(-2.89,.58),(-2.72,.40),(-1.99,.075)]
        edges = [(Vector(a),Vector(b)) for a,b in zip(points,points[1:])]
        lengths = [(b-a).length for a,b in edges]
        total = sum(lengths)
        count = round(total/.154)
        for i in range(count):
            distance = total*(i+.5)/count
            for (a,b),length in zip(edges,lengths):
                if distance <= length:
                    break
                distance -= length
            x,h = a+(b-a)*(distance/length)
            angle = math.atan2(b.y-a.y,b.x-a.x)
            out = Vector((math.sin(angle),-math.cos(angle)))
            tread.box((x,mid,h),(total/count*.99,.45,.072),'Track shoe',(0,-angle,0))
            tread.box((x+out.x*.048,mid,h+out.y*.048),(.074,.39,.04),'Rubber' if sherman else STEEL,(0,-angle,0))
            def link_point(along,across,lift):
                return (x+along*math.cos(angle)+out.x*lift,mid+across,h+along*math.sin(angle)+out.y*lift)
            # Raised tread bars have a chevron on the M4 and straight ribbed steel on the Pz IV.
            for sign in (-1,1):
                lean=.046 if sherman else .004
                outline=[(-.039+lean,0),(-.039,sign*.184),(-.009,sign*.189),(-.009+lean,0)]
                tread.rings([[link_point(u,v,lift) for u,v in outline] for lift in (.064,.083)],
                            'Worn pad' if sherman else 'Ground steel')
            if sherman:
                teeth=[(-.049,-.034),(.047,-.034),(.047,.034),(-.049,.034)]
            else:
                teeth=[(-.061,-.042),(.052,-.042),(.052,.042),(-.061,.042)]
            tread.rings([[link_point(u*k,v*k,lift) for u,v in teeth] for k,lift in ((1,-.03),(.42,-.097))],IRON)
            for dy in (-.215,.215):
                axle(tread,x,mid+dy,h,.042,.066,IRON,8)
                axle(tread,x,mid+dy+math.copysign(.032,dy),h,.023,.010,STEEL,8)
        gear.finish('Suspension '+str(side),coll,hull)
        belt=tread.finish('Articulated track shoes '+str(side),coll,hull)
        belt['shoeCount']=count
        belt['shoePitch']=total/count
        belt['trackOffset']=-mid

    for (x,z,radius),pair in wheels.items():
        obj=pair.finish('Paired wheels %.2f'%x,coll,hull)
        obj.data.transform(Matrix.Translation((-x,0,-z)))
        obj.location=(x,0,z)
        obj['rollingRadius']=radius


def lamp(p,x,y,z,armor):
    p.tube((x-.10,y,z),(x+.04,y,z),.115,.12,armor,16)
    p.tube((x+.04,y,z),(x+.053,y,z),.092,.084,'Lamp glass',16)
    p.rod([(x+.025,y-.146,z-.12),(x+.025,y-.145,z+.075),
           (x+.025,y-.09,z+.156),(x+.025,y+.09,z+.156),
           (x+.025,y+.145,z+.075),(x+.025,y+.145,z-.12)],.018,armor)


def cast_star(p,side):
    # Project the stencil onto the actual rings of the rounded turret.
    def point(x,z):
        sections=[(2.07,1.34,1.07,-.04),(2.38,1.39,1.11,-.10),(2.63,1.31,1.04,-.14)]
        lo,hi=sections[:2] if z<2.38 else sections[1:]
        t=(z-lo[0])/(hi[0]-lo[0])
        rx,ry,dx=[lo[k]+(hi[k]-lo[k])*t for k in (1,2,3)]
        return (x,side*(ry*math.sqrt(1-((x-dx)/rx)**2)+.004),z)
    points=[point(-.12,2.39)]
    for i in range(10):
        a=math.pi/2+i*math.pi/5
        r=.218 if i%2==0 else .089
        points.append(point(-.12+r*math.cos(a),2.39+r*math.sin(a)))
    fs=[(0,i+1,(i+1)%10+1) for i in range(10)]
    p.shape(points,fs if side<0 else [f[::-1] for f in fs],'Ivory marking')


def steel_can(p,x,y,z):
    p.box((x,y,z),(.29,.46,.55),'Sun-faded olive')
    for s in [-1,1]:
        p.rod([(x-.144,y+s*.17,z-.20),(x-.162,y,z),(x-.144,y+s*.17,z+.18)],.016,OLIVE)
    for dy in (-.08,0,.08):
        p.rod([(x-.085,y+dy,z+.275),(x-.07,y+dy,z+.34),(x+.085,y+dy,z+.34),
               (x+.10,y+dy,z+.275)],.016,IRON)


def exterior_details(coll,hull,sherman,lower_spares=True):
    p=Part()
    rng=random.Random(27 if sherman else 51)
    armor=OLIVE if sherman else CAMO
    for side in (-1,1):
        # Scuffed enamel along exposed fender edges, hinges and fastener heads.
        yy=side*(1.49 if sherman else 1.525)
        z=1.322 if sherman else 1.352
        for j in range(90):
            x=rng.uniform(-2.71,2.62)
            a,b=rng.uniform(.009,.048),rng.uniform(.005,.018)
            p.shape([(x-a,yy,z+.001),(x+a,yy-side*b,z+.001),(x+a*.4,yy-side*b*1.7,z+.001)],
                    [(0,1,2)],rng.choice(['Dust','Ground steel','Iron oxide']))
        for j in range(15):
            lid(p,-2.48+j*.354,side*1.40,z-.001,.020,.013,'Ground steel',6)
        for j in range(165):
            x=rng.uniform(-2.65,2.69)
            h=rng.uniform(.11,.34)+.43*max(0,abs(x)-1.98)
            r=rng.uniform(.007,.032)
            # Finer dried earth collects on the lower track connectors and wheel rims.
            yy=side*((1.20 if sherman else 1.27)+.224)
            near_shoe=h < .145+.55*max(0,abs(x)-1.96)
            if near_shoe:
                p.oval((x,yy,h),(r*1.28,r*.57,r),rng.choice(['Dust','Track shoe','Subsoil']),6,3,.26,False)
        if sherman:
            # Sloping front seam and transmission housing bolts.
            for j in range(7):
                x=2.47+j*.055
                zz=1.21+(2.83-x)*.764
                p.oval((x,side*.92,zz),(.03,.025,.023),FADE,7,3)
            p.rod([(1.98,side*.79,1.87),(2.01,side*.79,1.97),(2.13,side*.79,1.91),
                   (2.16,side*.79,1.79)],.031,OLIVE)
            for j in range(9):
                y=side*(.1+j*.109)
                p.tube((2.817,y,1.267),(2.850,y,1.29),.027,.027,FADE,6)
            for j in range(7):
                x=-1.40+j*.32
                axle(p,x,side*1.145,1.828,.025,.03,FADE,7)
        else:
            # Inspection covers, hinges and rows of spare track links across the glacis.
            p.box((2.07,side*.57,1.482),(.48,.62,.043),CAMO)
            for dy in (-.2,.2):
                p.box((1.91,side*.57+dy,1.51),(.09,.105,.048),IRON)
            grab(p,2.19,side*.57,1.511,.12)
            p.rod([(2.61,side*.93,1.30),(2.85,side*.93,1.24),(2.85,side*.93,1.15),
                   (2.69,side*.93,1.13)],.048,IRON)
            for j in range(5 if lower_spares else 0):
                y=side*(.086+j*.171)
                p.box((2.77,y,1.20),(.095,.166,.35),'Track shoe',(0,.14,0))
                p.box((2.83,y,1.21),(.055,.147,.12),'Ground steel',(0,.14,0))
            for j in range(8):
                x=-2.3+j*.58
                p.box((x,side*1.39,1.36),(.48,.15,.019),CAMO)
    # Rear service fittings follow the rake of the hull, including their catches
    # and folded metal lips. These are especially visible when circling the table.
    for side in (-1,1):
        if sherman:
            p.box((-2.68,side*.46,1.54),(.069,.77,.43),OLIVE,(0,.27,0))
            for y in (side*.18,side*.76):
                p.box((-2.69,y,1.72),(.097,.125,.061),FADE)
            p.rod([(-2.755,side*.43,1.46),(-2.805,side*.43,1.46),
                   (-2.805,side*.57,1.46),(-2.755,side*.57,1.46)],.014,IRON)
            p.box((-2.69,side*.98,1.59),(.13,.13,.20),OLIVE)
            p.box((-2.763,side*.98,1.625),(.018,.085,.054),'Oxide marking')
            for j in range(6):
                p.box((-2.63-j*.007,side*.41,1.03+j*.038),(.17,.71,.027),
                      IRON,(0,-.28,0))
        else:
            p.box((-2.577,side*.65,1.77),(.059,.78,.25),CAMO,(0,.27,0))
            for j in range(5):
                p.box((-2.632+j*.016,side*.65,1.685+j*.038),(.040,.62,.022),IRON,(0,-.32,0))
            p.box((-2.886,side*.66,1.176),(.19,.054,.31),IRON)
        # Paired towing shackles and central rear coupling.
        p.rod([(-2.57,side*.83,.82),(-2.74,side*.83,.76),(-2.76,side*.83,.66),
               (-2.65,side*.83,.61),(-2.55,side*.83,.67)],.041,IRON,9)
    p.box((-2.60,0,.73),(.20,.25,.14),armor)
    p.tube((-2.75,0,.65),(-2.75,0,.81),.048,.048,STEEL,10)
    if sherman:
        p.oval((2.25,-.46,1.645),(.14,.18,.155),OLIVE,18,7)
        p.tube((2.34,-.46,1.66),(2.62,-.46,1.69),.054,.034,IRON,12)
        steel_can(p,-2.78,.55,1.71)
        # Side-mounted pioneer tools and their two retention clips.
        p.rod([(-2.29,-1.237,1.58),(-1.38,-1.26,1.59)],.029,'Timber')
        p.box((-2.23,-1.253,1.59),(.25,.048,.117),IRON)
        for x in (-1.94,-1.52):
            p.box((x,-1.278,1.593),(.038,.048,.093),'Leather')
    else:
        p.oval((1.79,-.66,1.70),(.14,.18,.16),CAMO,18,7)
        p.tube((1.80,-.66,1.70),(2.24,-.66,1.70),.059,.034,IRON,12)
        p.rod([(-2.31,1.15,1.96),(-2.56,1.18,3.18)],.013,IRON)
        for x in [-.56,.0,.55]:
            p.box((x,1.39,1.46),(.48,.32,.16),'Track shoe')
    p.finish('Paint wear, tool clips, exterior fittings and fasteners',coll,hull,.005)


def sherman_parts(coll,hull,turret):
    p,fit,t = Part(),Part(),Part()
    p.rings([footprint(-2.43,2.38,.83,.18,.40),footprint(-2.64,2.72,1.14,.19,1.21)],OLIVE)
    p.rings([footprint(-2.77,2.83,1.31,.14,1.21),footprint(-2.58,1.94,1.11,.13,1.89)],OLIVE)
    p.oval((2.45,0,1.12),(.43,1.105,.34),OLIVE,26,9)
    for s in [-1,1]:
        fit.box((-.03,s*1.29,1.285),(5.58,.43,.067),OLIVE)
        for x in [-2.50,-1.28,-.05,1.26,2.57]:
            fit.box((x,s*1.37,1.32),(.055,.28,.032),FADE)
        for x in (-.62,.53):
            fit.box((x,s*1.235,1.56),(.86,.069,.40),OLIVE,(-s*.28,0,0))
        lamp(fit,2.05,s*.98,1.81,OLIVE)
        # Driver's protruding hood, split hatch, vision block and its raised guard.
        p.oval((1.69,s*.60,1.87),(.42,.37,.16),OLIVE,18,6)
        lid(fit,1.65,s*.6,2.0,.256,.045,OLIVE)
        fit.box((1.70,s*.60,2.067),(.17,.15,.068),FADE)
        fit.box((1.79,s*.60,2.07),(.014,.11,.042),BLACK)
        grab(fit,1.55,s*.75,2.045,.12)
        fit.rod([(2.69,s*.82,1.11),(2.88,s*.82,1.05),(2.93,s*.82,.97),(2.80,s*.82,.94)],.042,IRON)
    p.finish('M4 welded hull and rounded final drive',coll,hull,.032)
    fit.box((-1.67,0,1.908),(1.39,1.70,.05),IRON)
    for j in range(22):
        fit.box((-2.30+j*.061,0,1.943),(.032,1.59,.045),OLIVE,(0,.18,0))
    for yy in [-.91,.91]:
        lid(fit,-1.75,yy,1.9,.111,.041,FADE)
        grab(fit,-.99,yy,1.908)
    # Lash down folded canvas and an inset timber ammunition case on the rear deck.
    tarpaulin(fit,-2.39,-.33,1.966,1.28,.214)
    travel_case(fit,-2.23,.67,1.949)
    fit.rod([(-2.4,-1,1.65),(-1.5,-1.27,1.47),(-.28,-1.29,1.43),(.16,-1.27,1.54)],.028,IRON)
    fit.finish('M4 fenders, hatches, rear deck and luggage',coll,hull,.012)
    lid(t,0,0,1.875,.99,.16,IRON)
    rings=[]
    for z,rx,ry,dx in [(1.97,1.12,.91,0),(2.07,1.34,1.07,-.04),(2.38,1.39,1.11,-.10),
                        (2.63,1.31,1.04,-.14),(2.80,1.15,.91,-.11),(2.86,.97,.77,-.10)]:
        ring=[]
        for i in range(56):
            a=TAU*i/56
            # The cast bustle projects behind the ring and blends back into the turret cheeks.
            rear=max(0,-math.cos(a))**3
            extension=.17*math.exp(-((z-2.51)/.30)**2)*rear
            ring.append((dx+rx*math.cos(a)-extension,ry*math.sin(a),z))
        rings.append(ring)
    casting=Part()
    casting.rings(rings,OLIVE,True)
    shell=casting.finish('M4 cast turret shell',coll,turret)
    # Wrap the painted casting continuously around the cheeks and rear bustle.
    mesh=shell.data
    uv=mesh.uv_layers.active.data
    count=len(rings[0])
    tile=mesh.materials[0]['tile_size']
    for face in list(mesh.polygons)[:-2]:
        segment=face.index%count
        for corner,loop in enumerate(face.loop_indices):
            z=mesh.vertices[mesh.loops[loop].vertex_index].co.z
            u=(segment+(corner in (1,2)))/count
            uv[loop].uv=(u*8/tile,(z-1.97)/tile)
    t.oval((1.13,0,2.42),(.36,.69,.39),OLIVE,24,10)
    t.box((1.36,0,2.41),(.18,.99,.46),OLIVE)
    slide=Part()
    slide.tube((1.39,0,2.42),(1.92,0,2.44),.174,.124,OLIVE,24)
    slide.tube((1.90,0,2.44),(3.42,0,2.50),.12,.083,OLIVE,24)
    slide.tube((3.417,0,2.5),(3.426,0,2.5),.064,.064,BLACK,20)
    slide.finish('M4 barrel slide',coll,turret)['slide']=True
    for y in (-.4,.4):
        for z in (2.24,2.59):
            t.tube((1.44,y,z),(1.47,y,z),.034,.034,FADE,6)
    lid(t,-.48,-.35,2.795,.374,.10,IRON)
    split_hatch(t,-.48,-.35,2.892)
    grab(t,-.46,-.49,2.943)
    t.box((.14,.42,2.84),(.24,.17,.095),OLIVE)
    lid(t,-.49,.54,2.79,.106,.077,FADE)
    t.tube((-.85,.56,2.77),(-.93,.58,4.0),.015,.005,IRON)
    for side in (-1,1):
        cast_star(t,side)
        t.rod([(-1.16,side*.68,2.47),(-1.23,side*.73,2.54),(-1.12,side*.82,2.58)],.029,IRON)
    t.finish('M4 mantlet, split hatch, aerial and recognition stars',coll,turret,.012)
    for side in (-1,1):
        lettering('USA  304218',(-1.74,side*1.168,1.76),.103,side,'Ivory marking',coll,hull)


def panzer_parts(coll,hull,turret):
    p,fit,t = Part(),Part(),Part()
    p.rings([footprint(-2.63,2.45,.91,.12,.45),footprint(-2.91,2.80,1.11,.14,1.24)],CAMO)
    p.rings([footprint(-2.83,2.74,1.22,.11,1.23),footprint(-2.69,2.42,1.26,.12,1.46)],CAMO)
    p.rings([footprint(-2.60,1.95,1.30,.13,1.44),footprint(-2.47,1.68,1.23,.13,1.94)],CAMO)
    p.finish('Pz IV stepped hull and glacis',coll,hull,.026)
    for s in [-1,1]:
        fit.box((-.04,s*1.33,1.31),(5.68,.44,.08),CAMO)
        fit.box((2.835,s*1.33,1.215),(.32,.48,.049),CAMO,(0,.55,0))
        fit.box((2.995,s*1.33,1.095),(.169,.49,.038),CAMO,(0,.85,0))
        fit.box((-2.876,s*1.33,1.195),(.32,.47,.044),CAMO,(0,-.64,0))
        for yy in [-.17,.17]:
            fit.tube((2.695,s*1.33+yy-.043,1.331),(2.695,s*1.33+yy+.043,1.331),
                     .027,.027,IRON,10)
        fit.box((-1.72,s*.73,1.955),(1.02,.71,.044),BLACK)
        for j in range(12):
            fit.box((-2.19+j*.081,s*.73,1.985),(.045,.65,.05),CAMO)
        lid(fit,1.11,s*.67,1.94,.28,.048,CAMO)
        grab(fit,1.11,s*.67,1.99)
        for xx in (-2.27,-.85,.54,2.15):
            fit.rod([(xx,s*1.22,1.59),(xx,s*1.61,1.77),(xx,s*1.62,1.56)],.036,IRON)
        fit.box((-.04,s*1.61,1.70),(4.93,.052,.065),IRON)
        for j in range(5):
            if s>0 and j==1:  # A lost skirt panel exposes the road wheels.
                continue
            x = -2.12+j*1.02
            w = .99
            outlines = [[(x-w/2,y,1.70),(x-w/2,y,.77+.07*(j%2)),(x+w/2-.08,y,.74),
                         (x+w/2,y,.87),(x+w/2,y,1.70)] for y in (s*1.62-.026,s*1.62+.026)]
            fit.rings(outlines,CAMO)
            wear=random.Random(120+j+10*s)
            for k in range(46):
                # Chips accumulate on the bottom lip and near the hooks.
                dx=wear.uniform(-.44,.44)
                zz=.77+(.07*(j%2))*(.5-dx)+wear.uniform(-.005,.046)
                ww=wear.uniform(.004,.032)
                yy=s*1.649
                fit.shape([(x+dx-ww,yy,zz),(x+dx+ww,yy,zz+.006),(x+dx,yy,zz+wear.uniform(.012,.031))],
                          [(0,1,2)],wear.choice(['Iron oxide','Dust','Ground steel']))
            for dx in (-.32,.32):
                axle(fit,x+dx,s*1.659,1.61,.029,.022,STEEL,7)
        for w,h,m in [(.30,.095,'Ivory marking'),(.094,.30,'Ivory marking'),(.26,.052,BLACK),(.053,.26,BLACK)]:
            fit.box((.93,s*(1.656+(.005 if m==BLACK else 0)),1.26),(w,.006,h),m)
        fit.box((1.724,s*.65,1.807),(.085,.43,.14),CAMO,(0,.22,0))
        fit.box((1.779,s*.65,1.817),(.023,.30,.039),BLACK)
    lamp(fit,2.15,-1.21,1.49,CAMO)
    fit.tube((-2.86,-.66,1.18),(-2.86,.66,1.18),.16,.16,'Iron oxide',24)
    fit.rod([(-2.84,.54,1.2),(-3.05,.54,1.34),(-3.17,.54,1.32)],.058,'Iron oxide')
    for y in [-.86,.86]:
        lid(fit,-2.08,y,1.98,.242,.095,'Rubber')
        lid(fit,-2.08,y,2.073,.184,.026,CAMO)
    fit.finish('Pz IV skirt plates, brackets, vents and exhaust',coll,hull,.011)
    lid(t,0,0,1.93,.98,.12,IRON)
    t.rings([footprint(-1.28,1.20,1.03,.36,2.00),footprint(-.99,.99,.82,.30,2.77)],CAMO)
    t.box((-1.20,0,2.38),(.58,1.61,.45),CAMO)
    # Bolted turret skirts form separate stand-off panels with a gap at the mantlet.
    for s in (-1,1):
        line = [(1.03,.76),(.65,1.17),(-.66,1.17),(-1.51,.79),(-1.55,.0)]
        for (x,y),(xx,yy) in zip(line,line[1:]):
            a,b=Vector((x,s*y,0)),Vector((xx,s*yy,0))
            center=(a+b)*.5
            angle=math.atan2(b.y-a.y,b.x-a.x)
            t.box((center.x,center.y,2.39),((b-a).length-.018,.055,.66),CAMO,(0,0,angle))
            t.box((center.x,center.y*.90,2.62),(.082,.26,.05),IRON)
    t.rings([[(x,-y,z-.20),(x,-y,z+.14),(x,-y*.67,z+.28),(x,y*.67,z+.28),
              (x,y,z+.14),(x,y,z-.20)] for x,y,z in [(.95,.57,2.37),(1.21,.49,2.37),(1.36,.35,2.37)]],CAMO)
    for side in [-1,1]:
        for z in (2.23,2.50):
            t.tube((1.195,side*.48,z),(1.228,side*.48,z),.035,.035,STEEL,6)
    slide=Part()
    for start,end,r1,r2 in [(1.13,1.72,.18,.15),(1.70,2.05,.14,.113),(2.04,4.23,.112,.075),
                             (4.18,4.31,.111,.127),(4.31,4.48,.13,.12)]:
        slide.tube((start,0,2.39),(end,0,2.39),r1,r2,CAMO,24)
    for sign in (-1,1):
        for xx in [4.255,4.39]:
            slide.oval((xx,sign*.116,2.40),(.035,.009,.067),BLACK,10,5)
    slide.tube((4.476,0,2.39),(4.487,0,2.39),.076,.075,BLACK,18)
    slide.finish('Panzer barrel slide',coll,turret)['slide']=True
    lid(t,-.48,0,2.76,.36,.19,IRON)
    for j in range(8):
        a=TAU*j/8
        t.box((-.48+.331*math.cos(a),.331*math.sin(a),2.89),(.10,.17,.13),CAMO,(0,0,a))
    lid(t,-.48,0,2.95,.36,.071,CAMO)
    lid(t,-.48,0,3.02,.285,.05,CAMO)
    grab(t,-.5,0,3.07)
    for s in [-1,1]:
        lettering('413',(-.05,s*1.201,2.40),.373,s,'Ivory marking',coll,turret,.010)
        lettering('413',(-.05,s*1.203,2.40),.373,s,'Oxide marking',coll,turret)
    t.finish('Pz IV turret with spaced skirt, cupola and mantlet',coll,turret,.012)


def vehicle(sherman,loc,yaw,turret_yaw):
    name = 'M4 Sherman' if sherman else 'Panzer IV'
    coll = collection(name)
    hull = root(name,coll,loc,math.radians(yaw))
    turret = root(name+' turret',coll,(.20 if sherman else .11,0,0),math.radians(turret_yaw),hull)
    running_gear(coll,hull,sherman)
    (sherman_parts if sherman else panzer_parts)(coll,hull,turret)
    exterior_details(coll,hull,sherman)
    (sherman_finish if sherman else panzer_finish)(coll,hull,turret)
    return coll
