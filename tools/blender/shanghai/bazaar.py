"""Arcade, rickshaws and market furniture for the north bank."""
from math import sin, cos, pi, tau
from random import Random


def rickshaw(p,x,y,paint):
    for side in (-1,1):
        sx=x+side*.74
        path=[(sx,y+.71*cos(i*tau/24),.74+.71*sin(i*tau/24)) for i in range(25)]
        p.rod(path,.05,'Ink',6)
        for point in path[::2]:
            p.tube((sx,y,.74),point,.019,.016,'Iron',4)
        p.tube((sx-.09,y,.74),(sx+.09,y,.74),.13,.13,'Ochre',8)
        p.rod([(sx,y+.48,.73),(sx,y-.52,.47),(x+.48*side,y-2.97,.16)],.063,'Cedar',6)
        p.rod([(sx,y-.21,.82),(sx,y+.17,2.17),(sx,y+.65,2.35)],.044,'Iron',6)
        p.box((sx,y,1.1),(.13,.81,.3),'Bark')
    p.box((x,y,.78),(1.29,.9,.18),'Bark')
    p.box((x,y,1),(1.29,.89,.19),paint)
    p.box((x,y+.45,1.38),(1.37,.22,.95),paint,(-.17,0,0))
    p.box((x,y-.85,.45),(1.21,.57,.17),'Cedar')
    for i in range(7):
        a=i*.265
        p.box((x,y+.58*cos(a),1.78+.63*sin(a)),(1.54,.21,.087),'Ink',(pi/2-a,0,0))
    p.box((x,y-.48,2.31),(1.56,.77,.1),'Shade',(.22,0,0))


def kiosk(api,p,x,y):
    p.box((x,y,1.48),(3.57,1.86,2.97),'Tea')
    for s in (-1,1):
        p.box((x+s*1.66,y-1.02,1.48),(.16,.18,2.96),'Ochre')
    p.box((x,y-1.02,1.86),(3.1,.14,1.4),'Shade')
    p.box((x,y-1.21,1.12),(3.97,.87,.19),'Cedar')
    for j in range(5):
        for i in range(3):
            xx=x-1.2+j*.6
            p.box((xx,y-1.17,1.42+i*.38),(.52,.08,.34),'Newsprint')
            for k in range(3):
                p.box((xx,y-1.22,1.53+i*.38-.08*k),(.39,.019,.04 if not k else .017),'Ink')
    p.box((x,y-1.15,2.89),(3.67,.21,.76),'Red')
    api.letters(p,'申 報 代 售',x,y-1.26,2.9,2.63)
    for s in (-1,1):
        p.box((x,y+s*.71,3.45),(4.5,1.69,.19),'Tile',(-s*.39,0,0))


def build(api):
    common,market=api.Part(),api.Part()
    m=api.crossings.LAYOUT['market']
    coll=api.collection('North bank markets')
    for x,y,words in [(41,21,'大華照相館'),(68,21,'中華郵政'),(-68,21,'滬西茶樓'),(68,-25,'東市菜場')]:
        p=market if (x,y)==(m['x'],-m['z']) else common
        p.box((x,y-6.19,3.75),(9.3,.37,1.47),'Tea' if x==68 else 'Red')
        api.letters(p,words,x,y-6.398,3.75,5.9)
        for i in range(-5,6):
            p.box((x+.83*i,y-7.07,2.67),(.84,2.1,.13),'Bone' if i%2 else 'Tea',(.21,0,0))
        for dx in (-5.08,5.08):
            p.oval((x+dx,y-6.5,3.02),(.36,.36,.72),'Red',10,6)
            p.box((x+dx,y-6.5,2.22),(.12,.12,.35),'Ochre')
    api.crossings.market(market,coll,'MarketFront')
    p=common
    for x,y in [(41,-18),(68,1),(-66,-18)]:
        kiosk(api,p,x,y)
        rickshaw(p,x-3.2,y-1.5,'Red')
    rickshaw(p,20,-15,'Tea')
    rickshaw(p,-6.1,8.7,'Red')
    for x in (-81,81):
        for y in (-25,0,25,52):
            api.streetscape.plane_tree(p,x,y)
    for s in (-1,1):
        for x in (36,62,74):
            for y,d in ((-25,13),(21,13),(54,13)):
                p.box((s*x,y,.042),(1.89,d,.22),'Paving')
    p.finish('Press and rickshaws',coll)
    p=api.Part()
    for xx in [-60,-25]:
        for side in [-1,1]:
            for zz in [94,134]:
                p.box((xx+side*10,-zz,.043),(8.14,2.03,.166),'Paving')
                for col in range(4):
                    p.box((xx+side*(7+2*col),-zz+(.98 if zz==94 else -.98),.138),(1.91,.24,.19),'Granite')
        for yy in [-145,-85]:
            for x in [xx-11,xx+11]:
                api.streetscape.plane_tree(p,x,yy)
        for step in range(5):
            p.box((xx-6.78,-144.4+(.15+step)*.91,.071),(1.2,.42,.02),'Bone',(0,0,.28))
    for x in (-89,-6,7,87):
        for z in range(105,159,10):
            p.box((x,-z,.018),(.124,3.2,.013),'Mortar')
    for row in range(6):
        for x in (18,44,70):
            p.box((x,-100.3+row*.38,.024),(1.61,.17,.028),'Ochre',(0,0,.17))
    p.finish('Mill aprons',coll)
    # This market counter is rendered at each stall in the shared field layout.
    p=api.Part()
    rng=Random(39)
    for dx in (-1.83,1.83):
        for dy in (-.83,.83):
            p.box((dx,dy,1.39),(.11,.11,2.78),'Cedar')
    for s in (-1,1):
        for i in range(11):
            col='Bone' if i%2 else 'Red'
            # Keep the overhang within the counter's 4 m collision width.
            p.box(((i-5)*.36,s*.58,2.87),(.364,1.31,.09),col,(-s*.31,0,0))
            p.box(((i-5)*.36,s*1.18,2.55),(.363,.087,.29),col)
    p.box((0,0,.57),(3.8,1.64,1.02),'Bark')
    for i in range(13):
        p.box(((i-6)*.289,-.834,.57),(.253,.053,.97),'Cedar')
    for i,color in enumerate(('Ochre','Red','Green','Drab')):
        x=(i-1.5)*.94
        for side in (-1,1):
            p.box((x+side*.444,0,1.14),(.051,1.6,.21),'Cedar')
        for k in range(12):
            p.oval((x+(k%3-1)*.276,(k//3-1.5)*.33,1.22+rng.random()*.11),(.17,.17,.16),color,6,3)
    p.vertices[:]=[(x+51,y-15,z) for x,y,z in p.vertices]
    p.finish('Stall',coll)
