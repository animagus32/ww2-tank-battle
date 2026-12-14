"""Continuous approach roads, a voussoir bridge and the north timber crossing."""
import math
import random

from mathutils import Vector

WEST_BANK = [(-87,-34),(-77,-20),(-69,-10),(-64,-5.7),(-60,-5)]
SOUTH_LANE = [(23,-43),(23,-39),(23,-36),(24,-26),(36,-19),(50,-11),(50,1),(35,8)]
NORTH_LANE = [(3,69),(3,65),(3,48),(13,39),(34,35),(41,25),(35,8)]
MIDDLE_LANE = [(-36,-5),(-31,-5),(-28,-4.5),(-24,-2.0),(-21,1),(-18,2.5),
               (-16,3),(-12,3),(-2,3),(11,8),(35,8)]
UPSTREAM_WEST = [(-87,-34),(-83,-8),(-78,20),(-66,40),(-59,47)]
UPSTREAM_EAST = [(-41,62),(-32,71),(-16,74),(0,75),(3,69)]
LOWER_BANK = [(-87,-34),(-67,-43),(-48,-51),(-22,-51),(-1,-44.4),(9,-44),
              (16,-43.9),(20.5,-43.7),(23,-43)]


def sample_lane(points,step=1.0):
    pts=[Vector(p) for p in points]
    out=[]
    for i,(a,b) in enumerate(zip(pts,pts[1:])):
        prev=pts[max(i-1,0)]
        nxt=pts[min(i+2,len(pts)-1)]
        n=max(2,math.ceil((b-a).length/step))
        for j in range(n):
            t=j/n
            out.append(.5*((2*a)+(-prev+b)*t+(2*prev-5*a+4*b-nxt)*t*t+
                           (-prev+3*a-3*b+nxt)*t*t*t))
    return out+[pts[-1]]


def road(api,name,points,width,ground,city=False):
    rng=random.Random(name)
    surface=api.batch('Roads and crossings',name)
    path=sample_lane(points)
    start_length=0
    cross=[-1,-.86,-.63,-.34,0,.34,.63,.86,1]
    rows=[]
    edge_values=[]
    for i,p in enumerate(path):
        d=(path[min(i+1,len(path)-1)]-path[max(0,i-1)]).normalized()
        side=Vector((-d.y,d.x))
        if i:
            start_length+=(p-path[i-1]).length
        # Ease the shoal's shoulders inward before the final turn into the gate.
        end_taper=min(1,max(0,(p.x-8)/12)) if points is LOWER_BANK else 0
        local_width=width-1.2*end_taper
        row=[]
        for f in cross:
            off=f*local_width*.5
            if abs(f)==1 and not city:
                off+=.21*math.sin(start_length*.51+f)
            q=p+side*off
            row.append((q.x,q.y,ground(q.x,q.y)+.105+(.026 if city else .05)*(1-f*f)))
            edge_strength=1
            if abs(f)==1:
                edge_strength=0
            elif abs(f)>.80:
                edge_strength=.61+.23*math.sin(start_length*.93+f*4)
            elif not city:
                # Parallel compressed-earth tracks, broken at the ford.
                groove=math.sin(start_length*.33+f*2)
                edge_strength=(.67 if abs(f)==.34 else .90)+groove*.09
            if not city and points[0]==(-87,-34):
                edge_strength*=min(1,start_length/7)
            edge_values.append(edge_strength)
        rows.append(row)
    vs=[q for row in rows for q in row]
    n=len(cross)
    surface.mesh(vs,[(i*n+j,(i+1)*n+j,(i+1)*n+j+1,i*n+j+1) for i in range(len(rows)-1) for j in range(n-1)],
                 'street_surface' if city else 'rural_surface')
    # Short, irregular laid joints, tapering gravel marks and worn edge stones.
    for i in range(1,len(path)-1):
        p=path[i]
        d=(path[i+1]-path[i-1]).normalized()
        side=Vector((-d.y,d.x))
        if city:
            if i%2==0:
                a=p+side*rng.uniform(-width*.47,-.65)
                c=p+side*rng.uniform(.45,width*.48)
                if i%6==0:
                    c=p+side*rng.uniform(.3,1.0)
                surface.line([(q.x,q.y,ground(q.x,q.y)+.151) for q in (a,c)],.021,'mortar',4)
            for sign in (-1,1):
                if i%7==0 or (p.x-35)**2+(p.y-8)**2<13**2:
                    continue
                c=p+side*sign*(width/2-.30)
                a=c-d*.43
                b=c+d*.43
                surface.beam((a.x,a.y,ground(*a)+.113),(b.x,b.y,ground(*b)+.113),
                             .28,.055,rng.choice(('stone','stone_light','mortar')))
        else:
            for _ in range(3):
                a=p+side*rng.uniform(-width*.47,width*.47)
                c=a+d*rng.uniform(.15,.67)
                z=ground(a.x,a.y)+.159
                surface.mesh([(a.x,a.y,z),(c.x,c.y,z),(a.x+side.x*.10,a.y+side.y*.10,z)],[(0,1,2)],'mortar')
    obj=surface.finish()
    colors=obj.data.color_attributes.new(name='RoadWash',type='FLOAT_COLOR',domain='POINT')
    values=[]
    for i in range(len(obj.data.vertices)):
        t=edge_values[i] if i<len(edge_values) else 1
        values.extend((t,t,t,1))
    colors.data.foreach_set('color',values)


def bridge_deck(x):
    t=max(0,min(1,(x+60)/24))
    return .29+2.05*math.sin(math.pi*t)**1.5


def stone_bridge(api):
    span=api.batch('Roads and crossings','洗砚桥 • Arch barrel, piers and carved spandrels')
    walk=api.batch('Roads and crossings','洗砚桥 • Cambered flagstone deck')
    bal=api.batch('Roads and crossings','洗砚桥 • Pierced balustrades and lotus finials')
    xa,xb=-60,-36
    yc=-5
    half=5.67
    rng=random.Random(363)
    def underside(x):
        t=(x+48)/9.65
        return -2.15+3.52*math.sqrt(max(0,1-t*t))
    xs=[xa]+[-48-9.65*math.cos(math.pi*i/32) for i in range(33)]+[xb]
    for a,b in zip(xs,xs[1:]):
        verts=[]
        for x in (a,b):
            bot=underside(x)
            for y,z in ((-half,bot),(half,bot),(half,bridge_deck(x)),(-half,bridge_deck(x))):
                verts.append((x,yc+y,z))
        span.mesh(verts,[(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)],'stone')
    for i in range(27):
        u,v=math.pi*i/27+.004,math.pi*(i+1)/27-.004
        for side in (-1,1):
            vs=[]
            for y in (side*(half-.05),side*(half+.090)):
                for ang,r in ((u,0),(v,0),(v,.39),(u,.39)):
                    vs.append((-48-(9.65+r)*math.cos(ang),yc+y,-2.15+(3.52+r)*math.sin(ang)))
            span.mesh(vs,[(0,1,2,3),(4,5,6,7),(0,4,7,3),(1,5,4,0),(2,6,5,1),(3,7,6,2)],
                      'stone_light' if i%5 else 'stone')
    for i in range(22):
        x1=xa+24*i/22+.011
        x2=xa+24*(i+1)/22-.010
        ys=[-half]+[v+(i%2)*.48 for v in (-3.9,-2.1,-.1,2.1,3.9)]+[half]
        for y1,y2 in zip(ys,ys[1:]):
            pts=[(x,yc+y,bridge_deck(x)+.048) for x,y in ((x1,y1+.009),(x2,y1+.009),(x2,y2-.009),(x1,y2-.009))]
            walk.mesh(pts,[(0,1,2,3)],rng.choice(('paving','paving','flagstone')))
    for side in (-1,1):
        y=yc+side*(half-.22)
        for i in range(11):
            x=xa+24*i/10
            z=bridge_deck(x)
            bal.box((x,y,z+.105),(.59,.63,.21),'stone_dark')
            bal.box((x,y,z+.62),(.38,.44,1.13),'stone_light')
            bal.box((x,y,z+1.18),(.50,.55,.105),'stone')
            for h0,h1,r0,r1 in ((1.23,1.32,.15,.21),(1.32,1.51,.21,.14),(1.51,1.67,.14,.016)):
                bal.tube((x,y,z+h0),(x,y,z+h1),r0,r1,'stone_light',8)
            if i==10:
                continue
            nx=x+2.4; zn=bridge_deck(nx)
            for h,w,t in ((.24,.32,.16),(.98,.33,.155)):
                bal.beam((x,y,z+h),(nx,y,zn+h),w,t,'stone_light')
            # Lozenge-shaped openings in the railing.
            m=x+1.2; zm=bridge_deck(m)
            for a,b,c,d in ((x+.23,.60,m,.92),(x+.23,.60,m,.32),(m,.92,nx-.23,.60),(m,.32,nx-.23,.60)):
                bal.beam((a,y,bridge_deck(a)+b),(c,y,bridge_deck(c)+d),.15,.105,'stone')
    span.finish();walk.finish();bal.finish()


def trestle(api,ground):
    b=api.batch('Roads and crossings','松风栈 • Pegged pine trestle')
    a,end=Vector((-59,47)),Vector((-41,62))
    delta=end-a
    tangent=delta.normalized(); side=Vector((-tangent.y,tangent.x))
    za,zb=ground(*a)+.16,ground(*end)+.16
    def point(t,v=0,h=0):
        p=a+delta*t+side*v
        return (p.x,p.y,za*(1-t)+zb*t+.42*math.sin(t*math.pi)+h)
    for s in (-1,1):
        for i in range(6):
            t=i/5
            x,y,z=point(t,4.96*s)
            b.tube((x,y,ground(x,y)-.6),(x,y,z+1.02),.19,.14,'wood',7)
            if i:
                p=(i-1)/5
                b.beam(point(p,4.96*s,-.18),point(t,4.96*s,-.18),.36,.37,'wood')
                for h in (.4,.93):
                    b.beam(point(p,4.96*s,h),point(t,4.96*s,h),.11,.13,'pale_wood')
                b.beam(point(p,4.96*s,-1.62),point(t,4.96*s,-.19),.16,.19,'wood')
    for i in range(70):
        t=i/69
        b.beam(point(t,-5.18),point(t,5.18),delta.length/69*.98,.19,
               ('pale_wood','timberdeck','timberdeck','timberdeck')[i%4])
    b.finish()


def build_crossings(api,ground):
    for name,points,w,city in (
        ('茶桥驿道 • West approach',WEST_BANK,10.7,False),
        ('松坡山道 • North approach',UPSTREAM_WEST,10,False),
        ('北郭 • North gate bend',UPSTREAM_EAST,10,False),
        ('芦渡 • Reed ford',LOWER_BANK,10.6,False),
        ('瓮城照壁街 • Gate street',MIDDLE_LANE,10.15,True),
        ('马市 • Horse market lane',NORTH_LANE,10.15,True),
        ('河街 • Quay lane',SOUTH_LANE,10.15,True)):
        road(api,name,points,w,ground,city)
    stone_bridge(api)
    trestle(api,ground)
