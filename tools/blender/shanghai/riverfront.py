"""Riveted tram bridge, freight quays and covered boats for the Suzhou Creek board.

Coordinates follow map.py, with Z up and the near quay at Y = -43.
The water, bridge deck, principal trusses and jetty planks are built there.
"""
from math import atan2, cos, hypot, pi, sin


def strip(p, a, b, material):
    """Join two open profiles, e.g. a hull plank or curved canopy section."""
    n = len(a)
    faces = [(i, i+1, n+i+1, n+i) for i in range(n-1)]
    p.shape(a+b, faces, material)


def freight(p, x, y, base, size):
    p.box((x, y, base+.43*size), (size, .93*size, .86*size), 'Cedar')
    for side in (-1, 1):
        p.box((x+side*.34*size, y, base+.44*size),
              (.085*size, .97*size, .89*size), 'Ochre')


def boat(api, p, x, y, scale):
    """Planked workboat with a raised sheer and a split bamboo canopy."""
    def at(u, v, w):
        return x+u*scale, y+v*scale, -.39+w*scale

    # Closed waterline contours. The first and last station slope upward.
    sections = [(-7, .96, .37), (-5.9, 1.56, .18), (-3.8, 1.83, .05),
                (.5, 1.94, 0), (4.3, 1.81, .06), (6.4, 1.28, .26), (7.86, .26, .56)]

    def frame(width, height):
        edge = [at(u, -v*width, height+rise) for u,v,rise in sections]
        edge += [at(u, v*width, height+rise) for u,v,rise in reversed(sections)]
        return edge+[edge[0]]

    # Bottom extends below the creek even for the smallest boat.
    last = frame(.76, -2.55)
    for width,height,paint in [(.90, -.86, 'Bark'), (.92, -.78, 'Rust'),
                               (.975, -.41, 'Cedar'), (.988, -.34, 'Bark'),
                               (1, -.09, 'Cedar'), (1.04, .02, 'Iron'),
                               (1.04, .105, 'Bark'), (.925, .105, 'Ochre'),
                               (.925, -.055, 'Cedar')]:
        edge = frame(width, height)
        strip(p, last, edge, paint)
        last = edge
    n = len(sections)
    strip(p, last[:n], list(reversed(last[n:2*n])), 'Mortar')

    def arch(u, width):
        return [at(u, width*cos(pi*i/10), .085+width*sin(pi*i/10)) for i in range(11)]

    cloth = 'Drab' if x < 0 else 'Tea'
    hoops = [-4.73, -2.87, -.98, 1.13, 2.58]
    for j,(a,b) in enumerate(zip(hoops, hoops[1:])):
        strip(p, arch(a,1.51), arch(b,1.51), cloth if j != 1 else 'Eaves')
    for u in hoops:
        strip(p, arch(u-.063,1.54), arch(u+.063,1.54), 'Cedar')
    for i in range(1,10):
        a = i*pi/10
        p.box(at(-1.08,1.515*cos(a),.085+1.515*sin(a)),
              (7.31*scale,.043*scale,.033*scale),'Bark',(a,0,0))
    for u in (hoops[0],hoops[-1]):
        strip(p, arch(u,1.54), arch(u,1.39), 'Bark')
        for v in (-1.25,1.25):
            p.box(at(u,v,.5), (.12*scale,.11*scale,1.11*scale), 'Bark')
        p.box(at(u,0,1.02), (.095*scale,2.39*scale,.099*scale), 'Cedar')
    for side in (-1,1):
        p.box(at(-1.08,side*1.52,.12), (7.52*scale,.092*scale,.21*scale), 'Bark')
        p.rod([at(-5.3,side*1.53,.36),at(2.95,side*1.53,.36)], .048*scale,'Ochre',5)
        for u in (-3.6,2.13):
            # Rope-slung fenders. Join the four rims to leave an open centre.
            def hoop(radius,offset):
                return [at(u+radius*cos(i*pi/5),side*offset,-.45+radius*sin(i*pi/5))
                        for i in range(11)]
            a,b,c,d = (hoop(.37,1.88),hoop(.37,2.09),hoop(.213,2.09),hoop(.213,1.88))
            for left,right in ((a,b),(b,c),(c,d)):
                strip(p,left,right,'Ink')
            p.rod([at(u,side*1.72,.21),at(u,side*2.077,-.25)],.048*scale,'Bark',4)
        for u in (-5.36,5.6):
            p.box(at(u,side*.93,.27), (.16*scale,.17*scale,.49*scale), 'Iron')
        freight(p, *at(3.64,side*.58,.007), 1.05*scale)
    p.box(at(-5.94,0,.23), (.55*scale,2.78*scale,.135*scale), 'Cedar')
    p.box(at(6.42,0,.31), (.57*scale,2.13*scale,.135*scale), 'Cedar')
    p.rod([at(-8.36,3.12,-2.08),at(-5.34,1.78,.51),at(-4.41,1.31,1.31)],
          .073*scale, 'Bark',6)
    p.tube(at(-5.34,1.66,-.03),at(-5.34,1.78,.58),.095*scale,.071*scale,'Iron',6)
    p.rod([at(4.75,-.95,.055),at(4.75,-.95,2.21)],.053*scale,'Bark',5)
    p.tube(at(4.75,-.95,1.62),at(4.75,-.95,2.05),.18*scale,.18*scale,'Red',8)
    p.tube(at(4.75,-.95,2.05),at(4.75,-.95,2.15),.22*scale,.075*scale,'Iron',8)


def lantern(p, x, y, z):
    p.tube((x,y,z),(x,y,z+2.87),.092,.063,'Iron',7)
    p.tube((x,y,z),(x,y,z+.48),.185,.119,'Steel',7)
    for h,a,b,depth,m in [(2.8,.101,.283,.18,'Steel'), (2.98,.215,.302,.55,'Paper'),
                          (3.53,.375,.07,.29,'Iron'), (3.79,.07,.01,.21,'Ochre')]:
        p.tube((x,y,z+h),(x,y,z+h+depth),a,b,m,6,False)


def bridge(api, p):
    for sign in (-1,1):
        x=5.9*sign
        # Cantilevered pedestrian walks sit outside the existing through truss.
        p.box((sign*7.05,-60,.072),(1.58,36,.34),'Paving')
        p.box((sign*7.8,-60,-.194),(.21,36,.58),'Steel')
        for height in (.06,-.455):
            p.box((sign*7.8,-60,height),(.35,36,.071),'Iron')
        for z in (.59,1.14,1.39):
            p.box((sign*7.75,-60,z),(.094,36,.089),'Steel' if z<1.2 else 'Iron')
        for j in range(9):
            y=-42-j*4.5
            h=4.4+2.8*sin(j*pi/8)
            p.box((sign*7.75,y,.84),(.18,.18,1.46),'Iron')
            if j in (2,4,6):
                lantern(p,sign*7.75,y,.22)
            p.rod([(sign*5.93,y,-.81),(sign*7.81,y,-.11)],.147,'Steel',4)
            p.box((x,y,h-.37),(.57,.89,1.28),'Steel')
            p.box((x,y,h+.256),(.68,1.11,.125),'Iron')
            p.box((x,y,.65),(.61,.91,.49),'Steel')
            # Four rivet heads per cheek plate, facing the walkway.
            for dy in (-.29,.29):
                for dz in (-.78,-.023):
                    p.tube((x+sign*.26,y+dy,h+dz),(x+sign*.333,y+dy,h+dz),
                           .078,.054,'Iron',5)
            # Gussets under the crossbeam and its diagonal wind braces.
            p.rod([(x,y,h-1.67),(x-sign*1.66,y,h)],.112,'Steel',5)
            if not j:
                continue
            for k in range(1,4):
                p.box((sign*7.75,y+k*1.125,.81),(.056,.056,1.09),'Steel')
            for side in (-1,1):
                p.box((sign*7.75,y+2.25,.83),(.045,4.58,.067),'Steel',(side*.22,0,0))
            p.box((sign*7.03,y,.254),(1.45,.076,.03),'Mortar')
            last=4.4+2.8*sin((j-1)*pi/8)
            p.box((x,y+2.25,(h+last)/2+.264),(.67,hypot(4.5,h-last),.095),
                  'Steel',(atan2(last-h,4.5),0,0))

        for y in (-42.62,-77.56):
            for z,w,d,h,m in [(-.93,2.33,2.48,2.44,'Soot'),(.34,1.77,2.12,.42,'Mortar'),
                              (1.18,1.45,1.67,1.46,'Granite'),(1.93,1.71,1.97,.23,'Bone'),
                              (2.12,1.34,1.6,.17,'Mortar')]:
                p.box((sign*7.97,y,z),(w,d,h),m)
            lantern(p,sign*7.97,y,2.2)

    # Twin overhead contact wires follow the tram rails.
    for x in (-.79,.79):
        for j in range(5):
            y=-42-j*9
            z=4.4+2.8*sin(j*pi/4)
            p.rod([(x,y,z),(x,y,3.88)],.04,'Iron',4)
            if j:
                p.rod([(x,y,3.88),(x,y+4.5,3.76),(x,y+9,3.88)],.032,'Iron',4)
    p.box((0,-42.03,4.47),(5.4,.29,1.17),'Iron')
    p.box((0,-42.202,4.47),(5.18,.076,.976),'Tea')
    api.letters(p,'河 州 蘇',0,-42.25,4.47,3.36,'Bone')
    p.box((0,-41.858,4.47),(5.18,.076,.976),'Tea')
    api.letters(p,'河 州 蘇',0,-41.808,4.47,3.36,'Bone',reverse=True)


def derrick(p, x, y, sign):
    """Timber loading derrick with a double boom, pulley and hanging chain."""
    head=(x,y,5.46)
    tip=(x+sign*4.84,y-.45,4.13)
    p.box((x,y,-.16),(1.19,1.23,.26),'Bark')
    p.tube((x,y,-.23),head,.24,.168,'Cedar',7)
    for dz in (.41,4.94,5.39):
        p.tube((x,y,dz-.102),(x,y,dz+.07),.243,.245,'Iron',7)
    for side in (-1,1):
        p.rod([(x,y+.8*side,-.26),(x,y,1.57)],.093,'Bark',5)
        p.rod([(x,y+side*.21,.59),tip],.101,'Ochre',5)
        p.rod([head,(x-sign*2.52,y+side*1.21,-.27)],.038,'Iron',4)
    p.rod([head,tip,(tip[0],tip[1],1.74)],.044,'Iron',5)
    p.tube((tip[0],tip[1]-.16,tip[2]),(tip[0],tip[1]+.16,tip[2]),.217,.217,'Iron',8)
    freight(p,tip[0],tip[1],.68,1.16)
    p.box((tip[0],tip[1],1.74),(.17,.18,.26),'Iron')


def quays(p):
    for x in (-48,-24,34):
        for side in (-1,1):
            p.box((x+side*2.54,-47.79,-.8),(.34,9.44,.4),'Bark')
            for y in (-44,-48,-52):
                p.tube((x+side*2.6,y,-.1),(x+side*2.6,y,.066),.257,.26,'Rust',7)
                p.tube((x+side*2.6,y,.306),(x+side*2.6,y,.41),.258,.26,'Iron',7)
        for y in (-44,-48,-52):
            p.box((x,y,-.75),(5.84,.36,.52),'Cedar')
        for i in range(4):
            freight(p,x+(-1.2+i%2*1.38),-45.53-i//2*1.45,-.253,1.26)
        freight(p,x-1.2,-45.53,.867,1.15)
        # A sloping shore gangway rises from the low floating stage.
        ramp=x+(1.33 if x<0 else 0)
        p.box((ramp,-43.62,.042),(1.72,2.22,.18),'Mortar',(.31,0,0))
        for i in range(5):
            p.box((ramp,-44.46+i*.395,-.124+i*.126),(1.74,.088,.092),'Cedar',(.31,0,0))
    derrick(p,-25.3,-49.26,-1)
    derrick(p,32.68,-49.61,-1)

    # Bow and stern lines sag under their own weight between fairlead and pile.
    for start,end in [((-29.4,-48.07,.086),(-26.6,-48,.13)),
                      ((-23.288,-57.256,-.01),(-21.4,-52,.17)),
                      ((28.328,-46.949,.13),(31.4,-44,.13))]:
        path=[]
        for i in range(7):
            t=i/6
            a,b,c=(v+(w-v)*t for v,w in zip(start,end))
            path.append((a,b,c-.42*4*t*(1-t)))
        p.rod(path,.052,'Bark',5)


def mill(p, x, y, h, walls):
    """River-facing warehouse bays with clerestories and lean-to roofs."""
    p.box((x,y,h/2),(18.84,14,h),walls)
    for z in (.43,h-.14):
        p.box((x,y,z),(19.18,14.35,.52),'Mortar')
    for j in range(3):
        mid=x-6.24+j*6.24
        p.box((mid,y,h+1.26),(6.91,14.57,.25),'Tile',(0,-.366,0))
        p.box((mid+2.94,y,h+1.12),(.23,13.89,2.32),'Glass')
        for sign in (-1,1):
            front=y+sign*7.02
            p.shape([(mid-3.12,front,h),(mid+3.12,front,h),(mid+3.12,front,h+2.48)],
                    [(0,1,2)],walls)
            p.box((mid,front,2.29),(3.18,.17,4.42),'Bark')
            p.box((mid+2.97,front,h/2),(.53,.47,h),'Mortar')
            for z in (5.91,h-1.31):
                p.box((mid,front,z),(4.96,.206,1.58),'Glass')
                p.box((mid,front+.115*sign,z),(.115,.069,1.73),'Mortar')
    for side in (-1,1):
        p.box((x+side*9.43,y,h-1.43),(.16,11.97,1.76),'Glass')


def clock_house(p):
    # A stepped clock tower terminates the street across the creek.
    p.box((0,-112,-1.4),(204,13,2.48),'Soot')
    for x in range(-90,91,20):
        if abs(x)<17:
            continue
        h=12+(x*7)%13
        p.box((x,-112,h/2-.12),(19.68,12.42,h),'Soot')
        p.box((x,-112,h+.89),(14,11,2.31),'Mortar')
        for z in range(9,h,4):
            p.box((x,-105.78,z),(17,.21,1.62),'Glass')
    for z,w,d,h,m in [(6.4,34,13,13.3,'Brick'),(13.28,34.4,13.47,.53,'Granite'),
                      (15.39,17.24,12.57,4.1,'Lime'),(17.53,17.74,13.01,.45,'Mortar'),
                      (21.64,10.82,11.98,8.51,'Brick'),(26,11.34,12.44,.65,'Granite'),
                      (27.53,8.89,9.6,2.47,'Mortar'),(29.1,7.08,7.45,1.23,'Glass'),
                      (29.77,7.61,7.95,.31,'Steel')]:
        p.box((0,-109,z),(w,d,h),m)
    p.box((0,-102.52,3.46),(9.89,.53,6.98),'Shade')
    p.box((0,-102.15,7.27),(12.02,1.48,.53),'Steel')
    for side in (-1,1):
        for x in (5.45,10.84,16.46):
            p.box((x*side,-102.32,6.52),(.77,.71,13.18),'Granite')
        for x in (8.12,13.69):
            for z in (3.86,9.68):
                p.box((x*side,-102.45,z),(3.31,.47,4.38),'Glass')
                p.box((x*side,-102.19,z),(.21,.19,4.39),'Mortar')
                p.box((x*side,-102.14,z+1.08),(3.37,.14,.22),'Mortar')
        p.box((side*4.92,-103,21.68),(.57,.58,8.32),'Granite')
    for i in range(-2,3):
        p.box((i*3.12,-102.65,15.35),(2.41,.31,2.6),'Glass')
        p.box((i*3.12,-102.46,15.35),(.19,.13,2.74),'Mortar')
    for r,y,m in [(3.66,-102.75,'Mortar'),(3.37,-102.6,'Iron'),(3.14,-102.5,'Bone')]:
        p.tube((0,y-.32,21.78),(0,y,21.78),r,r,m,24)
    for i in range(12):
        a=i*pi/6
        p.box((2.71*sin(a),-102.44,21.78+2.71*cos(a)),(.23,.14,.58),'Iron',(0,a,0))
    for a,length in ((-.94,1.64),(.94,2.43)):
        p.rod([(0,-102.37,21.78),(length*sin(a),-102.37,21.78+length*cos(a))],.158,'Iron',5)


def industrial_bank(api,p):
    # Retain the clock as the vanishing point beyond the new factory road.
    clock_house(p)
    p.vertices[:]=[(x,y-62,z) for x,y,z in p.vertices]
    legacy=api.Part()
    for x in range(-96,97,4):
        if abs(x)<8:
            continue
        barrier=legacy if api.crossings.in_approach(x,2.1) else p
        barrier.box((x,-76.08,-.73),(3.97,.61,2.37),'Soot')
        barrier.box((x,-76.11,.47),(3.98,.76,.19),'Granite')
    for side in (-1,1):
        for x in (15,37,58,79):
            post=legacy if api.crossings.in_approach(x*side,.6) else p
            post.tube((x*side,-76,.55),(x*side,-76,1.09),.18,.18,'Iron',7)
            post.tube((x*side,-76,1.04),(x*side,-76,1.2),.273,.28,'Iron',7)
        rail=.79*side
        p.box((rail,-90.25,.021),(.094,24.5,.034),'Iron')
        p.box((rail+.022,-90.25,.044),(.061,24.5,.014),'Granite')
        p.rod([(rail,-78,3.88),(rail,-90,3.71),(rail,-102,4.39)],.038,'Iron',4)
        for y in (-82,-99):
            p.tube((side*5.11,y,0),(side*5.11,y,5.18),.15,.096,'Steel',7)
            p.rod([(side*5.11,y,3.46),(side*3.72,y,4.68),(side*5.11,y,4.68)],.058,'Iron',4)
    for y in (-82,-99):
        p.box((0,y,4.71),(10.48,.097,.13),'Iron')
    legacy.finish('LegacySouthBank',api.collection('Original river walls'))
    # Close the skyline to the west of the warehouse in the bridge camera.
    for side in (-1,1):
        for i,y in enumerate((-162,-139,-116,-93,-28,-5,18,41,64,87)):
            x=side*(104+i%2*3)
            h=13+i*3%11
            p.box((x,y,h/2),(22,21.87,h),'Brick' if i%3==1 else 'Soot')
            for z in range(3,h,4):
                p.box((x-side*11,y,z),(.17,18,1.66),'Glass')
                p.box((x,y-10.94,z),(17,.16,1.66),'Glass')
            p.box((x,y,h),(22.29,22.22,.42),'Mortar')
            p.box((x,y,h+1.29),(7.8,10.15,2.41),'Soot')
    for x,y,h in [(-99,12,34),(-96,39,41),(98,21,36),(-96,-97,28),(98,-97,33)]:
        p.tube((x,y,0),(x,y,h),2.59,1.33,'Brick',12)
        for z in (h-7,h-1.4,h):
            radius=2.67-z/h*1.2
            p.tube((x,y,z),(x,y,z+.37),radius,radius,'Iron',12)


def build(api):
    collection=api.collection('River works')
    for name,draw in [('Cantilever walks and lamps',lambda p: bridge(api,p)),
                      ('Freight jetties',quays),('South shore mills',lambda p: industrial_bank(api,p))]:
        p=api.Part()
        draw(p)
        p.finish(name,collection)
