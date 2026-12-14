"""Street trees, tramway fittings, gutters and distant roofs for the north bank."""
import math
from random import Random
from mathutils import Vector


def plane_tree(p, x, y):
    rng = Random(873*x + 53*y)
    r = rng.uniform
    h = r(3.5, 4.65)
    width = r(1.3, 1.78) if y != -40 else r(1.55, 2.14)
    root = Vector((x,y,.1))
    fork = Vector((x+r(-.27,.27), y+r(-.25,.25), h-.63))
    p.tube(root, fork, .195, .118, 'Bark', 8)
    p.tube(root, root+Vector((0,0,.64)), .28, .165, 'Bark', 7)
    # Windblown leaves in layered sprays. Bent facets catch the sun on the
    # outer surface while the undersides stay in deep, cool shadow.
    for i in range(6):
        angle = i*math.tau/5 + r(-.21,.21)
        end = Vector((x+math.cos(angle)*width*.77, y+math.sin(angle)*width*.77, h+r(.57,1.51)))
        if i == 5:
            end = Vector((x,y,h+2.16))
        joint = fork.lerp(end,.52) + Vector((r(-.2,.2),r(-.2,.2),-.16))
        p.tube(fork,joint,.111,.074,'Bark',5)
        p.tube(joint,end,.075,.026,'Bark',5)
        for j in range(4):
            az = angle+j*1.618
            tip = end+Vector((.61*math.cos(az),.61*math.sin(az),r(-.45,.57)))
            p.tube(joint,tip,.049,.013,'Bark',4)
            for _ in range(24):
                a = rng.random()*math.tau
                dz = r(-1,1)
                d = math.sqrt(1-dz*dz)
                outward = Vector((math.cos(a)*d,math.sin(a)*d,dz))
                pos = tip+outward*r(.06,.84)
                side = Vector((math.sin(a),-math.cos(a),0))*r(.115,.305)
                front = outward.cross(side).normalized()*r(.2,.36)
                stem = pos-front
                verts = [stem, pos+side, pos+front+Vector((0,0,-.08)), pos-side]
                # Shape two leaves around a shared crease with consistent outward winding.
                shade = (pos.z-h)*.47 + r(-.48,.3)
                ink = 'Canopy' if shade<.16 else 'Jade' if shade<.76 else 'Fern' if shade<1.25 else 'Green'
                p.shape(verts,[(0,1,2),(0,2,3)],ink)
    if abs(x)<42:
        p.tube((x,y,.006),(x,y,.035),.71,.72,'Iron',12)
        for i in range(12):
            a = i*math.pi/6
            p.box((x+.48*math.cos(a),y+.48*math.sin(a),.043),(.36,.096,.036),'Rust',(0,0,a))
        for i in range(23):
            a = r(0,math.tau)
            d = r(.48,2.35)
            xx,yy = x+d*math.cos(a),y+d*math.sin(a)
            p.shape([(xx-.13,yy,.023),(xx,yy-.075,.031),(xx+.095,yy,.023),(xx+.02,yy+.071,.06)],
                    [(0,1,2),(0,2,3)],rng.choice(['Fern','Olive litter','Drab','Dry leaves']))


def drain(p, x, y):
    # Cast grate, inset between edges of the gutter.
    p.box((x,y,.013),(.52,.93,.038),'Ink')
    for i in range(8):
        p.box((x,y+i*.117-.41,.04),(.49,.041,.026),'Iron')
    for side in (-1,1):
        p.box((x+side*.253,y,.045),(.041,.96,.04),'Rust')


def manhole(p,x,y):
    p.tube((x,y,.007),(x,y,.026),.61,.61,'Ink',24)
    p.tube((x,y,.026),(x,y,.037),.53,.53,'Iron',24)
    for i in range(-3,4):
        span=math.sqrt(.21-(.124*i)**2)
        p.box((x,y+.124*i,.044),(2*span,.034,.018),'Eaves')
    for sign in (-1,1):
        p.box((x+sign*.23,y,.048),(.035,.76,.024),'Rust')


def avenue(api):
    p=api.Part()
    rng=Random(9325)
    for lane in (-26,0,26):
        for i in range(5):
            manhole(p,lane+(-1 if i%2 else 1)*rng.uniform(2.15,3.3),i*19-27+rng.uniform(-2,4))
        for side in (-1,1):
            x=lane+side*5.79
            for y,n in [(-28.9,10),(6.3,9),(34.6,11)]:
                if x<-30 and y==6.3:
                    continue
                for j in range(n):
                    p.box((x,y+j*2,.011),(.59,1.96,.019),'Silt')
                for off in [1.2,2*n-2.77]:
                    drain(p,x,y+off)
    # Short joints and tie plates along the tram rails.
    for sign in (-1,1):
        x=sign*.79
        p.box((x,-6,.007),(.22,143.92,.018),'Rust')
        for i in range(-73,67,3):
            p.box((x,i,.024),(.318,.14,.039),'Iron')
            for dx in (-.127,.127):
                p.box((x+dx,i,.053),(.051,.058,.04),'Steel')
    # Stamped newsprint on scattered, slightly turned scraps.
    for _ in range(72):
        lane=rng.choice([-26,0,26])
        x=lane+rng.choice([-1,1])*rng.uniform(3.78,5.48)
        y=rng.uniform(-34,53)
        a=rng.uniform(-math.pi,math.pi)
        p.box((x,y,.025),(.327,.437,.022),'Newsprint',(0,0,a))
        def print_line(u,v,w,d):
            p.box((x+u*math.cos(a)-v*math.sin(a),y+v*math.cos(a)+u*math.sin(a),.038),
                  (w,d,.003),'Eaves',(0,0,a))
        print_line(0,.15,.263,.044)
        for j in range(4):
            print_line((j-1.5)*.07,-.04,.022,rng.uniform(.19,.265))
    p.finish('Gutters, castings and rail joints',api.collection('Street hardware'))


def skyline(api):
    # Stepped silhouettes and vertical masonry piers break up the mill roofs.
    rng=Random(1573)
    p=api.Part()
    for x in range(-132,133,12):
        for y in (109,136):
            h=rng.uniform(12,35)+(15 if abs(x+24)<14 else 0)
            ink=rng.choice(['Soot','Lime','Brick','Mortar'])
            p.box((x,y,h/2),(11.7,15,h),ink)
            p.box((x,y,h),(12,15.34,.74),'Mortar')
            if rng.random()<.47:
                p.box((x,y,h+1.82),(9.2,13.2,3.61),ink)
                p.box((x,y,h+4.35),(5.1,7.6,2.14),'Soot')
                if rng.random()<.47:
                    p.tube((x,y,h+5.4),(x,y,h+12),.15,.072,'Iron',5)
            for i in range(-2,3):
                p.box((x+i*2.14,y-7.53,h*.52),(1.31,.12,h*.82),'Shade')
            for z in range(4,int(h)-2,4):
                p.box((x,y-7.61,z),(11.58,.17,1.22),ink)
    p.finish('Riverside skyline',api.collection('Beyond the mill district'))
    p=api.Part()
    # Extend the river to both horizons, behind the playable quays.
    for s in (-1,1):
        for x in range(122,290,15):
            for y in (-96,-22):
                h=rng.uniform(9,36)
                p.box((x*s,y,h/2-3),(14.78,39,h+3),'Soot')
                p.box((x*s,y,h-1.8),(14.94,39.1,.46),'Mortar')
                for a in range(4,int(h)-3,4):
                    for j in range(3):
                        p.box((x*s+(j-1)*4.3,y+(-19.54 if y==-22 else 19.54),a),
                              (2,.15,1.9),'Glass')
    for x in range(-144,146,16):
        h=rng.uniform(17,44)
        p.box((x,-191,h/2-3),(15.89,23,h),'Soot')
        p.box((x,-191,h-3),(12.5,17.1,4),'Lime')
        for i in range(4,int(h)-5,4):
            p.box((x,-179.43,i),(12.9,.28,1.95),'Glass')
    p.finish('River distances',api.collection('Distant embankments'))


def handcart(p,x,y):
    for k in range(7):
        p.box((x+(k-3)*.228,y,.756),(.216,2.18,.127),'Cedar')
    p.tube((x-1.1,y,.606),(x+1.1,y,.606),.085,.085,'Iron',7)
    for s in (-1,1):
        for i in range(3):
            p.box((x+s*.82,y,.89+i*.148),(.076,2.21,.14),'Cedar')
        for end in (-1,1):
            p.box((x+s*.872,y+end*.94,1.043),(.079,.13,.62),'Rust')
        p.box((x+s*.66,y-1.74,.86),(.098,2.23,.115),'Cedar',(-.134,0,0))
        p.box((x,y+s*1.09,1.015),(1.59,.087,.395),'Cedar')
        for i in range(3):
            p.oval((x+s*.373,y-.633+i*.643,1.244),(.385,.336,.332),'Drab',8,5,.16)
        xx=x+s*.971
        ring=[(xx,y+.57*math.cos(k*math.pi/10),.6+.57*math.sin(k*math.pi/10)) for k in range(21)]
        p.rod(ring,.049,'Iron',5)
        for a in range(0,20,2):
            p.tube((xx,y,.6),ring[a],.037,.028,'Cedar',4)
        p.tube((xx-.117,y,.606),(xx+.117,y,.606),.119,.119,'Ochre',10)


def rubble(p):
    """Half-buried timbers and chipped bricks on the edges of the open streets."""
    rng=Random(815)
    r=rng.uniform
    for x,y,ratio in [(-32,14,1),(-5.4,4,.62),(4,33,.78),(20.4,10,.6),(32,26,.75),
                      (5.1,-25,.45),(-20.6,-27,.56),(-31.9,52,.95),(31.75,51,.89)]:
        for i in range(4):
            dx,dy=r(-.89,.89)*ratio,r(-1.26,1.26)*ratio
            p.box((x+dx,y+dy,.15*ratio),(.19*ratio,2.41*ratio,.23*ratio),
                  'Bark',(.132,-.05,r(-.7,.7)))
        for i in range(55):
            spread=r(.24,1.85)
            a=r(0,math.tau)
            dx,dy=spread*math.cos(a),spread*math.sin(a)
            width=ratio*r(.15,.54)
            z=ratio*max(.04,(1.53-spread)*.29*r(.42,1))
            paint=rng.choice(['Mortar','Brick','Soot','Soot','Rust','Eaves'])
            p.box((x+dx*ratio,y+dy*ratio*1.37,z),(width,.6*width,.45*width),paint,
                  (r(-.4,.4),r(-.27,.27),a))
        for _ in range(42):
            px,py=x+r(-2.1,2.1)*ratio,y+r(-3.2,3.2)*ratio
            edge=r(.036,.167)
            p.shape([(px-edge,py,.017),(px,py-.82*edge,.024),(px+.66*edge,py,.018),(px,py+.43*edge,.095)],
                    [(0,1,3),(3,1,2)],rng.choice(['Mortar','Bark','Rust','Eaves']))
