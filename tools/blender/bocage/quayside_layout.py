"""Street centre lines, quay and building plots in Blender metres (+Y towards the canal)."""
from math import atan2, cos, floor, hypot, sin
from random import Random

# Each entry is a continuous street with its own bends, width and building line.
HIGH = ((-181,-76),(-145,-68),(-113,-57),(-94,-46),(-67,-24),(-34,-12),
        (-8,-1),(17,9),(48,23),(89,39),(124,60),(153,72),(181,78))
SOUTH = ((-181,-82),(-151,-87),(-123,-89),(-90,-84),(-48,-70),(-7,-57),
         (33,-54),(75,-58),(119,-46),(149,-32),(181,-25))
DOCK = ((-181,58),(-148,62),(-120,66),(-82,72),(-41,81),(1,88),(41,91),
        (88,89),(128,87),(156,84),(181,78))
CHURCH_LANE = ((-181,-16),(-157,-11),(-131,-9),(-106,-14),(-83,-15),(-67,-24))
HALL_LANE = ((-181,24),(-139,26),(-103,27),(-70,32),(-48,40),(-23,48),(6,50),
             (34,54),(62,54),(89,39))
BACK_LANE = ((-181,-105),(-145,-107),(-105,-108),(-64,-102),(-27,-93),(17,-87),
             (59,-90),(109,-83),(146,-73),(181,-69))
CROSS = (
    ((-145,-68),(-154,-53),(-160,-35),(-157,-11),(-139,26),(-148,62)),
    ((-123,-89),(-113,-57)),
    ((-90,-84),(-72,-58),(-67,-24),(-60,0),(-70,32),(-82,72)),
    ((-48,-70),(-31,-49),(-18,-29),(-8,-1)),
    ((-34,-12),(-42,7),(-41,22),(-48,40),(-41,81)),
    ((17,9),(23,28),(34,54),(41,91)),
    ((33,-54),(40,-26),(41,1)),
    ((75,-58),(87,-30),(96,-7),(105,15),(124,60)),
    ((146,-73),(149,-32),(151,-7),(150,24),(153,72)),
    ((-64,-102),(-48,-70)),((109,-83),(119,-46)),
)
MILL_LANE = ((17,9),(41,1),(70,-6),(96,-7),(126,-1),(151,-7),(181,1))
PROMENADE = ((-41,81),(-49,88),(-49,101),(-45,105),(-33,107),(-17,110),
             (0,113),(19,114),(29,107),(41,91))
STREETS = [(HIGH,6.1),(HALL_LANE,4.8),(DOCK,5.7),(SOUTH,5.1),
           (CHURCH_LANE,4.5),(MILL_LANE,4.7),(BACK_LANE,4.4)] + [(p,4.2) for p in CROSS]+[(PROMENADE,4.8),
    (((-120,99),(-100,102),(-82,105),(-59,109),(-49,106),(-45,105)),2.5)]
PLAZA = (-21,16,-5,18)
MARKET = (5,101.8,.13)
QUAY_SHOPS = ((-38,96,9.4),(-28.5,96.65,9.4),(-19.5,97.4,8.4))
QUAY_BLOCK = (-10,104,90,29,.065)
CHURCH = (-127,-38,1.10)
MILL = (112,22,.34)
YARD = ((-153,-50),(-151,-58),(-143,-61),(-124,-54),(-111,-45),
        (-104,-30),(-107,-23),(-127,-19),(-146,-22),(-151,-33))
BANK = ((-440,74),(-210,88),(-173,94),(-143,99),(-108,105),(-73,111),
        (-32,116),(14,120),(62,122),(104,120),(148,116),(190,111),(440,96))
WAREHOUSES = ((-146,82,23,21,12.0,.15),(-121,86.2,25,23,14.2,.16),
              (-95,90.5,26,21,12.9,.17),(-69,95.2,24,20,9.8,.16))
LANDMARKS = [('河埠集市',*MARKET[:2]),('河岸仓库',-121,87),('残钟楼',-132,-48),
             ('染坊后街',70,-6),('东工坊',*MILL[:2])]


def bank_y(x):
    for (ax,ay),(bx,by) in zip(BANK,BANK[1:]):
        if x<=bx:
            return ay+(by-ay)*(x-ax)/(bx-ax)
    return BANK[-1][1]


def plaza_distance(x,y):
    a,b,c,d=PLAZA
    return hypot(max(a-x,0,x-b),max(c-y,0,y-d))


def segments(points):
    for (ax,ay),(bx,by) in zip(points,points[1:]):
        dx,dy=bx-ax,by-ay
        length=hypot(dx,dy)
        yield ax,ay,dx/length,dy/length,length


# The rasterizer calls this once per half-metre sample. Only nearby segments matter.
_nearby={}
for street,radius in STREETS:
    for ax,ay,ux,uy,length in segments(street):
        bx,by=ax+ux*length,ay+uy*length
        pad=radius+12
        for i in range(floor((min(ax,bx)-pad)/20),floor((max(ax,bx)+pad)/20)+1):
            for j in range(floor((min(ay,by)-pad)/20),floor((max(ay,by)+pad)/20)+1):
                _nearby.setdefault((i,j),[]).append((ax,ay,ux,uy,length,radius))


def street_margin(x,y):
    best=plaza_distance(x,y)
    for ax,ay,ux,uy,length,radius in _nearby.get((floor(x/20),floor(y/20)),()):
        t=max(0,min(length,(x-ax)*ux+(y-ay)*uy))
        best=min(best,hypot(x-ax-t*ux,y-ay-t*uy)-radius)
    return best


def road_distance(x,y):
    return max(0,street_margin(x,y)+2.45)


def starts(sign):
    streets=(HIGH,CHURCH_LANE,DOCK) if sign<0 else (SOUTH,MILL_LANE,HIGH)
    slots=[]
    for street,band in zip(streets,('south','center','north')):
        (ax,ay),(bx,by)=street[:2] if sign<0 else street[-2:]
        for x in (sign*163,sign*174):
            y=ay+(by-ay)*(x-ax)/(bx-ax)
            for offset in (-2.65,2.65):
                slots.append((x,y+offset,0 if sign<0 else 180,band))
    return slots


def outline(x,y,w,d,a):
    u,v=cos(a),sin(a)
    return [(x+u*s-v*t,y+v*s+u*t) for s,t in
            ((-w/2,-d/2),(w/2,-d/2),(w/2,d/2),(-w/2,d/2))]


def overlaps(a,b):
    for poly in (a,b):
        for p,q in ((poly[0],poly[1]),(poly[1],poly[2])):
            nx,ny=p[1]-q[1],q[0]-p[0]
            aa=[nx*x+ny*y for x,y in a]
            bb=[nx*x+ny*y for x,y in b]
            if max(aa)<=min(bb) or max(bb)<=min(aa):
                return False
    return True


def street_plots():
    rng=Random(194412)
    occupied=[outline(*QUAY_BLOCK),outline(-8,28,27,14,.18),outline(-129,-40,47,39,.28),
              outline(*MILL[:2],35,22,MILL[2]),outline(127,17,6,7,0)]
    occupied.extend(outline(x,y,w+.4,d+.8,a) for x,y,w,d,h,a in WAREHOUSES)
    for sign in (-1,1):
        for x,y,_,_ in starts(sign):
            occupied.append(outline(x,y,10,6,0))
    plots=[]
    # Tight terraces hug the old market itself. Their rear yards open to Hall Lane.
    for x,y,w,d,a in ((-34,24,8.5,10,-1.36),(-33,33,8.3,10,-1.36),
                      (9,38,9.5,9,.20),(0,40,8.6,8,.20),
                      (-23,37,8.5,9,.20),(-19,-19,9,9,3.52),(-9,-15,9,9,3.52)):
        poly=outline(x,y,w,d,a)
        if not any(overlaps(poly,q) for q in occupied) and all(street_margin(px,py)>.10 for px,py in poly):
            occupied.append(poly)
            plots.append((x,y,w,d,a,0))
    for si,(street,radius) in enumerate(STREETS):
        for side in (1,-1):
            for ax,ay,ux,uy,length in segments(street):
                along=0
                while along+5.8<length:
                    w=min(length-along,rng.uniform(7.3,11.9))
                    d=rng.uniform(8.8,12.8)
                    offset=side*(radius+d/2+rng.uniform(1.35,1.85))
                    t=along+w/2
                    x,y=ax+t*ux-offset*uy,ay+t*uy+offset*ux
                    a=atan2(uy,ux)+(0 if side==1 else 3.14159265)
                    # Shared walls within a terrace, passage into the court every few houses.
                    gap=rng.uniform(1.8,3.1) if rng.random()<.10 else .12
                    footprint=outline(x,y,w,d,a)
                    probes=footprint+[((px+qx)/2,(py+qy)/2)
                                      for (px,py),(qx,qy) in zip(footprint,footprint[1:]+footprint[:1])]
                    if any(abs(px)>181 or py>bank_y(px)-3 or py< -120 or street_margin(px,py)<.22 for px,py in probes):
                        along+=1.0
                        continue
                    if any(overlaps(footprint,q) for q in occupied):
                        along+=1.0
                        continue
                    along+=w+gap
                    occupied.append(footprint)
                    plots.append((x,y,w,d,a,si))
    return plots
