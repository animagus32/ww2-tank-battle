"""The orchard lane, broken cider house and hedgerows of the fictional hamlet."""
import math
import random
import numpy as np

from mathutils import Vector, noise
from geometry import Part, TAU, collection, root, mat, linear, MATERIALS
from vehicles import lettering

R = random.Random(194407)
X, Y = 41.5, 17.8


def lane(x, branch=0):
    if branch:
        return 7.7 + 1.85*math.sin(.103*x+.65) - .036*x
    return -5.35 + 2.25*math.sin(.091*x) + .04*x


def road_distance(x,y,outer=False):
    across = abs(x-8.0-.38*y) if lane(x)<y<lane(x,1) else 100
    if outer and lane(x)<y<lane(x,1):
        across=min(across,abs(abs(x)-46)/1.32)
    return min(abs(y-lane(x)), abs(y-lane(x,1)), across*1.32)


def elevation(x,y,outer=False):
    d = road_distance(x,y,outer)
    verge = max(0,min(1,(d-1.78)/1.48))
    n = noise.noise_vector(Vector((x*.44,y*.44,1.83))).x
    shoulder = (.20+.13*math.sin(.57*x+.53*y)+.14*n)*verge
    rut = -.054*math.exp(-((d-1.18)/.31)**2)
    return .043+.022*n+shoulder+rut


def edge(y,width=X,depth=Y):
    return width-max(0,abs(y)-depth+1.45)*.84


def soil(coll,width=X,depth=Y,outer=False):
    p = Part()
    nx,ny=round(220*width/X),round(100*depth/Y)
    points=[]
    for j in range(ny+1):
        for i in range(nx+1):
            y=depth*(2*j/ny-1)
            if 0<j<ny and 0<i<nx:
                y+=R.uniform(-.042,.042)
            x=edge(y,width,depth)*(2*i/nx-1)
            if 0<i<nx and 0<j<ny:
                x+=R.uniform(-.053,.053)
            points.append((x,y,elevation(x,y,outer)))
    p.vertices=points
    p.slots=['Meadow']
    for j in range(ny):
        for i in range(nx):
            a=j*(nx+1)+i
            b,c,e=a+1,a+nx+2,a+nx+1
            p.faces.extend([(a,b,c),(a,c,e)])
            p.indices.extend([0,0])
            p.smooth.extend([True,True])
    top=p.finish('Lane crown, wheel ruts and grassy banks',coll)
    color=top.data.color_attributes.new(name='Earth pigments',type='BYTE_COLOR',domain='POINT')
    values=[]
    for x,y,z in points:
        d=road_distance(x,y,outer)
        n=noise.noise_vector(Vector((x*.73,y*.73,17))).x
        fine=noise.noise_vector(Vector((x*3.6,y*3.6,6))).y
        blend=max(0,min(1,(d-2.08+n*.64)*1.45))
        rut=math.exp(-((d-1.2)/.23)**2)
        road=np.array((154,135,102))*(1-.16*rut)
        field=np.array((109,119,75)) if n<.21 else np.array((128,129,80))
        rgb=(road*(1-blend)+field*blend)*(1+.15*n+.09*fine)
        values.extend((*linear(rgb),1))
    color.data.foreach_set('color',values)
    m=MATERIALS['Meadow']
    vc=next((n for n in m.node_tree.nodes if n.type=='VERTEX_COLOR'),None) or m.node_tree.nodes.new('ShaderNodeVertexColor')
    vc.layer_name=color.name
    m.node_tree.links.new(vc.outputs['Color'],next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED').inputs['Base Color'])
    if outer:
        return top
    ring = ([points[i] for i in range(nx+1)]
            + [points[j*(nx+1)+nx] for j in range(1,ny+1)]
            + [points[ny*(nx+1)+i] for i in range(nx-1,-1,-1)]
            + [points[j*(nx+1)] for j in range(ny-1,0,-1)])
    strata=Part()
    for high,low,material in [(None,-.43,'Cut earth'),(-.43,-.55,'Subsoil'),(-.55,-.72,'Dark oak'),
                               (-.72,-.75,'Aged brass'),(-.75,-.98,'Ebony plinth')]:
        for i,(x,y,z) in enumerate(ring):
            xx,yy,zz=ring[(i+1)%len(ring)]
            z1=high if high is not None else z
            z2=high if high is not None else zz
            strata.shape([(x,y,low),(xx,yy,low),(xx,yy,z2),(x,y,z1)],[(0,1,2,3)],material)
    strata.shape([(x,y,-.98) for x,y,z in reversed(ring)],[tuple(range(len(ring)))],'Ebony plinth')
    strata.finish('Earth section, oak foot and brass reveal',coll)
    # Compressed shoe impressions and small stones in the lane.
    marks,stones=Part(),Part()
    for branch in (0,1):
        for i in range(470):
            x=-40.55+i*.173
            for side in (-1,1):
                y=lane(x,branch)+side*1.20+.045*math.sin(x*.7)
                h=elevation(x,y)
                for k in (-1,1):
                    marks.box((x,y+k*.095,h+.005),(.053,.20,.014),'Track bed',(0,0,k*.26+.12))
    for i in range(4300):
        x,y=R.uniform(-X+.2,X-.2),R.uniform(-Y+.16,Y-.16)
        if abs(x)>edge(y)-.12: continue
        d=road_distance(x,y)
        r=R.uniform(.013,.063)*(1.4 if d>2.1 else .72)
        if 1.9<d<2.7: r*=1.45
        stones.oval((x,y,elevation(x,y)+.006),(r*1.45,r,r*.65),R.choice(['Grey stone','Dark stone','Dust']),5,2,.18,False)
    marks.finish('Impressed track rows',coll)
    stones.finish('Lane gravel',coll)


def orchard_house(coll):
    p,wood,roof=Part(),Part(),Part()
    base=root('Ruined cider house',coll,(-1.15,1.05,.16),math.radians(-5))
    width,depth=5.22,3.40
    stones=['Pale stone','Grey stone','Dark stone','Pale stone','Chalk mortar']
    # Build masonry through the wall depth, preserving real openings and a stepped break.
    def wall(length, transform, height, openings):
        for j in range(16):
            h=.248
            z=(j+.5)*h
            x=-length/2
            while x<length/2-.015:
                w=min(R.uniform(.43,.82) if x>-length/2+.001 else R.uniform(.23,.62),length/2-x)
                cx=x+w/2
                hit=any(l-w*.18<cx<r+w*.18 and bottom<z<top for l,r,bottom,top in openings)
                if z<height(cx) and not hit:
                    pos,angle=transform(cx,z)
                    p.box(pos,(max(.035,w-.018),.31+R.uniform(-.035,.035),h-.014),R.choice(stones),(0,0,angle))
                    # Aged lime covering groups of stones, interspersed with exposed blocks.
                    field=math.sin(cx*2.2+z*1.7)+math.sin(z*3.2-cx*.6)
                    if field>-.79 and z<height(cx)-.22:
                        offset=Vector((math.sin(angle),-math.cos(angle),0))*.174
                        p.box(Vector(pos)+offset,(w+.005,.042,h+.008),'Limewash',(0,0,angle))
                x+=w
    front=lambda x,z: ((x,-depth/2,z),0)
    back=lambda x,z: ((-x,depth/2,z),math.pi)
    left=lambda x,z: ((-width/2,-x,z),-math.pi/2)
    right=lambda x,z: ((width/2,x,z),math.pi/2)
    front_top=lambda x: min(3.10,1.00+max(0,1.43-x)*1.32) if x>-.8 else 3.10
    openings=[(-1.75,-.82,0,1.94),(-.30,.56,.83,1.87)]
    wall(width,front,front_top,openings)
    wall(width,back,lambda x: 3.03 if x>-.7 else 2.4+.31*math.sin(x*4),[(-.2,.8,.9,1.94)])
    wall(depth,left,lambda x:3.1+1.01*(1-abs(x)/(depth/2)),[(-.39,.38,1.25,2.10)])
    wall(depth,right,lambda x:1.64+.56*x,[])
    for x1,x2,z,h in [(-1.84,-.73,1.94,.14),(-.40,.64,1.88,.15),(-.41,.66,.83,.13)]:
        p.box(((x1+x2)/2,-1.72,z),(x2-x1,.45,h),'Pale stone')
    for x in [-1.86,-.74,-.39,.66]:
        for j in range(5):
            z=.22+j*.38 if x<-.70 else 1.+j*.19
            p.box((x,-1.74,z),(.21,.40,.17 if x>-.70 else .34),'Chalk mortar')
    # Planked door hangs half open; a single louvered shutter survives.
    door=root('Hanging plank door',coll,(-1.74,-1.72,.035),-.57,base)
    d=Part()
    for j in range(7):
        d.box((j*.115,0,.92),(.112,.075,1.81),'Timber')
    for z in [.23,1.51]:
        d.box((.32,-.046,z),(.78,.05,.09),'Creosote')
    d.finish('Cider house plank door',coll,door,.007)
    for i in range(8):
        wood.box((-.65,-1.94,.94+i*.115),(.34,.08,.075),'Shutter green',(.12,0,0))
    for xx in [-.83,-.47]:
        wood.box((xx,-1.94,1.36),(.050,.093,1.03),'Shutter green')
    wood.box((.12,-1.71,1.36),(.047,.12,.95),'Timber')
    wood.box((.12,-1.71,1.43),(.81,.12,.049),'Timber')
    wood.box((-1.29,-1.935,2.34),(1.88,.087,.41),'Shutter green')
    lettering('CIDRERIE',(-1.29,-1.983,2.345),.278,-1,'Ivory marking',coll,base)
    def beam(a,b,w,h,material):
        a,b=Vector(a),Vector(b)
        wood.box((a+b)*.5,(w,h,(b-a).length),material,(b-a).to_track_quat('Z','Y').to_euler())
    for i in range(9):
        x=-2.56+i*.64
        for s in (-1,1):
            end=1.90 if x < -.7 or s==1 else (R.uniform(.35,1.3) if x<1.7 else .32)
            beam((x,0,4.22),(x,s*end,4.22-.61*end),.10,.14,'Creosote')
        if i%2==0:
            beam((x,-1.66,3.09),(x,1.66,3.09),.13,.14,'Timber')
    beam((-2.81,0,4.19),(2.74,0,4.19),.16,.18,'Timber')
    for s in [-1,1]:
        for j in range(8):
            y=s*(.11+j*.247)
            end=R.uniform(-.67,.12) if s<0 else R.uniform(.79,1.90)
            beam((-2.77,y,4.20-.61*abs(y)),(end,y,4.20-.61*abs(y)),.058,.055,'Pale timber')
            for k in range(18):
                x=-2.72+k*.31+(j%2)*.145
                if x>end-.12*math.sin(j) or R.random()<.04: continue
                roof.box((x,y,4.26-.61*abs(y)),(.303,.334,.038),R.choice(['Slate dark','Slate blue','Slate grey']),
                         (-s*.55,R.uniform(-.015,.015),R.uniform(-.014,.014)))
    for j in range(10):
        for k in range(2):
            p.box((-2.13+k*.235,-.46,3.20+j*.146),(.227,.37,.136),R.choice(['Terracotta','Old brick']))
    for k in range(2):
        p.tube((-2.15+k*.25,-.46,4.64),(-2.15+k*.25,-.46,4.91),.105,.12,'Terracotta',12)
    # Coopered cider casks have individual staves, iron hoops and an inset head.
    for bx,by,h,r in [(-2.39,-2.18,.86,.33),(-3.03,-1.92,.71,.28)]:
        for j in range(16):
            a=TAU*j/16
            b=a+TAU/16-.009
            rows=[]
            for zz,f in [(0,.84),(h*.17,.96),(h*.5,1.03),(h*.85,.96),(h,.84)]:
                rows.append([(bx+math.cos(c)*r*k,by+math.sin(c)*r*k,zz) for c,k in [(a,f),(b,f),(b,f-.14),(a,f-.14)]])
            wood.rings(rows,R.choice(['Timber','Pale timber','Timber']))
        for zz,f in [(h*.12,.945),(h*.29,1.007),(h*.76,1.007),(h*.91,.937)]:
            wood.tube((bx,by,zz),(bx,by,zz+.035),r*f,r*f,'Greased steel',24)
        wood.tube((bx,by,h-.03),(bx,by,h-.012),r*.81,r*.80,'Timber',24)
        for off in [-.29,0,.29]:
            wood.box((bx,by+off*r,h-.008),(r*1.28,.009,.006),'Creosote')
    for j in range(140):
        x,y=R.gauss(2.8,.68),R.gauss(-.62,.94)
        if x>4.35 or y>1.9:continue
        r=R.uniform(.045,.23)
        p.box((x,y,r*.49),(r*1.6,r,.75*r),R.choice(stones+['Terracotta','Slate grey']),
              (R.random()*.45,R.random()*.32,R.random()*TAU))
    p.finish('Limestone walls, quoins, exposed rubble and chimney',coll,base,.014)
    roof.finish('Broken slate courses',coll,base,.006)
    wood.finish('Roof battens, rafters, shutter and lintels',coll,base,.007)


TREE_SITES=[(-6.7,2.5,1.85,False),(2.4,3.8,1.65,False),
           (-20,13.1,2.00,False),(-26,12.9,1.88,False),(-32,13.3,1.68,False),
           (-13,14.2,1.82,False),(-5,14.0,1.78,False),(4.2,14.0,1.97,False),
           (20.2,12.7,2.14,False),(26.9,12.2,1.81,False),(33.3,12.1,2.07,False),
           (-31,-.5,1.76,False),(-22,1.0,1.68,False),(27.3,-.25,1.48,False),
           (-34,-14.8,1.38,True),(23,-11.4,1.34,True)]


def branches(coll):
    wood,leaves=Part(),Part()
    leaf_palette=['Leaf shadow','Leaf olive','Leaf sage','Leaf light']
    def crown(point,radius,density):
        for j in range(density):
            dx,dy,dz=[R.uniform(-1,1) for k in range(3)]
            if dx*dx+dy*dy+dz*dz>1: continue
            center=point+Vector((dx*radius,dy*radius,dz*radius*.82))
            color=R.choices(leaf_palette,weights=(1,3,3,1) if dz>-.1 else (3,4,2,1))[0]
            a=R.uniform(0,TAU)
            l=R.uniform(.055,.118)
            along=Vector((math.cos(a)*l,math.sin(a)*l,R.uniform(-.25,.6)*l))
            across=Vector((-math.sin(a)*l*.64,math.cos(a)*l*.64,R.uniform(-.7,.7)*l))
            leaves.shape([center-along,center+across,center+along,center-across,center+Vector((0,0,l*.25))],
                         [(0,1,4),(1,2,4),(2,3,4),(3,0,4)],color)
    def limb(a,angle,length,r,level,dead):
        end=a+Vector((math.cos(angle)*length,math.sin(angle)*length,length*R.uniform(.49,1.18)))
        mid=a.lerp(end,.52)+Vector((R.uniform(-.12,.12),R.uniform(-.12,.12),.09))
        wood.tube(a,mid,r,.78*r,'Bough',8)
        wood.tube(mid,end,.78*r,r*.54,'Twig' if r<.07 else 'Bough',7)
        if level:
            for shift in [-.71,.74]:
                limb(end,angle+shift+R.uniform(-.52,.52),length*R.uniform(.55,.78),r*.54,level-1,dead)
        if level<=1 and not dead:
            crown(end,.42 if level==0 else .51,76)
    for x,y,h,dead in TREE_SITES:
        z=elevation(x,y)
        foot=Vector((x,y,z-.04))
        fork=foot+Vector((.20,.08,h))
        wood.tube(foot,fork,h*.135,h*.086,'Bough',11)
        for j in range(8):
            angle=TAU*(j+R.random()*.53)/8
            limb(foot.lerp(fork,R.uniform(.65,1)),angle,h*R.uniform(.42,.72),h*.066,2 if dead else 3,dead)
    wood.finish('Orchard trunks and tapering boughs',coll)

    # Smaller hedge interspersed with gaps along the field boundary.
    hedge=Part()
    borders=[(-34,1.0,4),(-16,1.8,3.3),(19,14.2,4.8),(34,1,2.7),(-26,-14,3.1),
             (18,-10.6,3.1),(-8,14.5,4.2),(4,14,3.2),(32,13.9,4.0),(-34,14.8,3.8)]
    for x0,y0,spread in borders:
        for j in range(55):
            x=x0+R.gauss(0,.44)*spread
            y=y0+R.gauss(0,.39)
            if abs(x)>edge(y)-.48: continue
            z=elevation(x,y)
            r=R.uniform(.17,.40)
            hedge.oval((x,y,z+.13+r*.23),(.92*r,.69*r,.69*r),R.choice(leaf_palette[:2]),9,5,.09,True)
            crown(Vector((x,y,z+.22+r*.33)),r*1.26,105)
    leaves.finish('Individual folded orchard and hedge leaves',coll)
    hedge.finish('Hawthorn hedges',coll)


def ground_cover(coll):
    grasses,bloom=Part(),Part()
    for i in range(23500):
        x,y=R.uniform(-X+.06,X-.06),R.uniform(-Y+.10,Y-.10)
        if abs(x)>edge(y)-.09 or (-4.1<x<2 and -.8<y<3.1): continue
        d=road_distance(x,y)
        if d<2.22+R.uniform(-.24,.48): continue
        field=noise.noise_vector(Vector((x*.57,y*.57,3.3))).x
        if field<-.24 and R.random()<.83:continue
        z=elevation(x,y)-.012
        color=R.choice(['Grass','Fern','Leaf olive','Straw'] if field<.2 else ['Straw','Grass','Dry seed'])
        h=R.uniform(.055,.23)
        for j in range(R.randrange(3,7)):
            a=R.uniform(0,TAU)
            dx,dy=math.cos(a),math.sin(a)
            xx,yy=x+dx*.036,y+dy*.036
            w=R.uniform(.007,.018)
            grasses.shape([(xx-dy*w,yy+dx*w,z),(xx+dy*w,yy-dx*w,z),
                           (xx+dx*h*.40,yy+dy*h*.40,z+h*.64),(xx+dx*h*.95,yy+dy*h*.95,z+h)],
                          [(0,1,2),(0,2,3)],color)
        if i%24==0 and d<4.9:
            tip=(x+.034,y+.018,z+h*1.4)
            bloom.tube((x,y,z),tip,.009,.006,'Fern',4)
            bloom.oval(tip,(.044,.043,.019),'Poppy' if field>-.1 else 'Daisy',6,3,.22,False)
    grasses.finish('Grasses, dry seed heads and cut verge',coll)
    bloom.finish('Corn poppies and field flowers',coll)


FARM_FENCES = [(-35,-24,2.4),(-16,-8,1.8),(14,25,11.5),(-38,-27,-11.9),(21,36,-10.5)]
FARM_POLES = [(-38,1.0),(-25,1.3),(-12,1.65),(1,2.5),(15,2.1),(28,1.25),(39,1.0)]


def pole_timber(wood,x,y):
    wood.tube((x,y,elevation(x,y)),(x+.08,y,4.88),.11,.071,'Creosote',10)
    wood.box((x+.08,y,4.64),(.17,1.15,.12),'Timber')


def farm_fittings(coll):
    wood,metal=Part(),Part()
    def plank(a,b,w,h,material):
        a,b=Vector(a),Vector(b)
        wood.box((a+b)*.5,(w,h,(b-a).length),material,(b-a).to_track_quat('Z','Y').to_euler())
    for start,end,y in FARM_FENCES:
        count=round((end-start)/1.64)+1
        for j in range(count):
            x=start+(end-start)*j/(count-1)
            yy=y+math.sin(x*.81)*.20
            z=elevation(x,yy)
            wood.box((x,yy,z+.46),(.135,.143,.99),'Creosote',(0,.055*math.sin(x),0))
            if j==count-1: continue
            xx=x+(end-start)/(count-1)
            y2=y+math.sin(xx*.81)*.20
            for k,h in enumerate([.35,.73]):
                broken=(j==1 and k==1)
                plank((x,yy,z+h),(x+(xx-x)*.83 if broken else xx,y2,elevation(xx,y2)+(.12 if broken else h)),.067,.098,'Timber')
    # Telephone wires sag between two ceramic crossarms across the back of the lane.
    poles=FARM_POLES
    for x,y in poles:
        pole_timber(wood,x,y)
        for dy in [-.44,.44]:
            for h,r in [(4.71,.052),(4.77,.077),(4.82,.065)]:
                metal.tube((x+.08,y+dy,h),(x+.08,y+dy,h+.048),r,r,'Porcelain',12)
    for a,b in zip(poles,poles[1:]):
        for d in [-.44,.44]:
            path=[]
            for j in range(17):
                u=j/16
                path.append((a[0]+.08+(b[0]-a[0])*u,a[1]+d+(b[1]-a[1])*u,4.84-1.32*u*(1-u)))
            metal.rod(path,.012,'Insulated wire',5)
    # Small field gate and wayfinding post in the foreground margin.
    sign=root('Orchard direction board',coll,(6.1,-.87,elevation(6.1,-.87)),-.18)
    s=Part()
    s.box((0,0,.77),(.14,.17,1.61),'Creosote')
    s.rings([[(-.73,y,1.29),(.54,y,1.29),(.77,y,1.46),(.54,y,1.63),(-.73,y,1.63)] for y in (-.077,-.144)],'Limewash')
    s.finish('Road sign',coll,sign,.012)
    lettering('LE VERGER',(-.075,-.149,1.455),.186,-1,'Graphite',coll,sign)
    wood.finish('Boundary fences, posts and crossarms',coll)
    metal.finish('Porcelain insulators and sagging wires',coll)


def outlying_farms(coll):
    timber, tile, crop = Part(), Part(), Part()
    def barn(x,y,w,d,height):
        z=elevation(x,y)
        for sx in (-1,1):
            for sy in (-1,1):
                timber.box((x+sx*w*.47,y+sy*d*.44,z+height/2),(.18,.18,height),'Creosote')
        # Slatted rear wall and gabled tiled roof over an open cart shed.
        for i in range(round(w/.22)):
            timber.box((x-w*.48+i*.22,y+d*.44,z+height*.49),(.207,.12,height*.92),
                       R.choice(['Timber','Creosote','Pale timber']))
        ridge=z+height+d*.28
        for side in (-1,1):
            for j in range(7):
                yy=(j+.5)*d*.084
                for k in range(round(w/.46)+1):
                    xx=x-w/2+k*.46+(j%2)*.09
                    tile.box((xx,y+side*yy,ridge-.56*yy),(.465,d*.102,.065),
                             R.choice(['Old brick','Terracotta','Terracotta']),(-side*.51,0,0))
        for i in range(4):
            crop.oval((x-w*.33+i*w*.20,y+.29,z+.55),(.63,.53,.59),'Straw',12,6,.12)
    barn(-28,3.0,5.4,3.7,2.5)
    barn(24.4,13.7,6.6,3.8,2.75)
    # Harvested strips, stooks and a low stone boundary give the larger fields scale.
    for x0,x1,y0 in [(-38,-17,-16.1),(12,38,-16.0),(-38,-16,14.0)]:
        for r in range(7):
            y=y0+.52*r
            for i in range(round((x1-x0)/1.15)):
                x=x0+i*1.15
                crop.oval((x,y,elevation(x,y)+.038),(.74,.115,.09),
                          R.choice(['Dry seed','Straw','Grass']),6,3,.23,False)
        for i in range(7):
            x=R.uniform(x0+1,x1-1)
            y=y0+R.uniform(.1,3.5)
            crop.oval((x,y,elevation(x,y)+.34),(.67,.54,.54),'Dry seed',11,5,.16)
    for start,y,n in [(-37,-1.1,22),(13,.35,18),(-14,12.9,18)]:
        for row in range(3):
            for k in range(n):
                x=start+k*.64+row%2*.28
                tile.box((x,y,elevation(x,y)+.13+row*.224),(.62,.45,.215),
                         R.choice(['Grey stone','Pale stone','Dark stone']),(0,R.uniform(-.035,.035),0))
    # The abandoned farm cart remains visible beneath the final smoke plume.
    cx,cy=9,-.5
    z=elevation(cx,cy)
    for i in range(6):
        timber.box((cx,cy-.54+i*.21,z+.61),(2.28,.20,.095),'Timber',(0,-.08,.04))
    for side in (-1,1):
        timber.rod([(cx-1.0,cy+side*.48,z+.58),(cx-2.52,cy+side*.36,z+.18)],.051,'Creosote')
        yy=cy+side*.71
        for i in range(14):
            a=i*TAU/14
            b=(i+1)*TAU/14
            pa=(cx+.36*math.cos(a),yy,z+.37+.36*math.sin(a))
            pb=(cx+.36*math.cos(b),yy,z+.37+.36*math.sin(b))
            timber.rod([pa,pb],.039,'Creosote')
            if i%2==0: timber.rod([(cx,yy,z+.37),pa],.024,'Timber')
    timber.finish('Cart sheds and slatted walls',coll)
    tile.finish('Outfarm tile roofs and field walls',coll)
    crop.finish('Hay stooks and windrows',coll)


def landscape():
    for name,color in [('Meadow','75814f'),('Dry verge','a09670'),('Track bed','877559'),
                       ('Lane dust','a59370'),('Shutter green','5c685b')]:
        mat(name,color)
    terrain=collection('Cutaway landscape')
    soil(terrain)
    buildings=collection('Cider farm and lane furniture')
    orchard_house(buildings)
    farm_fittings(buildings)
    outlying_farms(buildings)
    coll=collection('Orchard and hedgerow')
    branches(coll)
    ground_cover(coll)
