"""A near-bank willow and moored bamboo-canopy sampan at the west crossing."""
import math
import random

from mathutils import Vector


def willow(api,ground):
    b=api.batch('Landscape','桥头垂柳 • Forked trunk, willow curtains and fine leaves')
    rng=random.Random(1926)
    x,y=-59.85,-15.38
    base=ground(x,y)
    def p(a,d,h):
        return Vector((x+a,y+d,base+h))
    trunk=[p(0,0,-.20),p(.15,.08,1.12),p(-.08,.21,2.21),p(.28,.47,3.11)]
    for j,(a,c) in enumerate(zip(trunk,trunk[1:])):
        b.tube(a,c,.42-j*.073,.36-j*.075,'wood',9)
    for i in range(11):
        theta=i*2.399+.28
        side=Vector((math.cos(theta),math.sin(theta),0))
        start=trunk[2+i%2].copy()
        reach=rng.uniform(2.6,4.2)
        joint=start+side*rng.uniform(.8,1.65)+Vector((0,0,rng.uniform(.72,1.5)))
        crown=start+side*reach+Vector((0,0,rng.uniform(2.2,3.15)))
        b.tube(start,joint,.20,.12,'wood',7)
        b.tube(joint,crown,.13,.018,'charcoal',7)
        for j in range(14):
            # Willow sprays leave the bough at successive leaf nodes.
            anchor=joint.lerp(crown,.18+.80*j/14)
            sweep=Vector((-side.y,side.x,0))*rng.uniform(-.92,.92)
            tip=anchor+sweep+side*rng.uniform(.28,1.25)+Vector((0,0,rng.uniform(-.17,.43)))
            mid=anchor.lerp(tip,.48)+Vector((0,0,.11))
            b.tube(anchor,mid,.039,.025,'wood',6)
            b.tube(mid,tip,.026,.012,'wood',6)
            end=tip+sweep*.24+side*rng.uniform(.15,.68)+Vector((0,0,-rng.uniform(1.0,2.7)))
            bow=side*rng.uniform(.11,.31)+Vector((0,0,.12))
            def trailing(t):
                return tip.lerp(end,t)+bow*math.sin(math.pi*t)
            b.line([trailing(t/6) for t in range(7)],.0085,'jade',5)
            count=rng.randint(13,22)
            for k in range(1,count):
                t=k/count
                a=trailing(t)
                az=theta+(1 if k%2 else -1)*rng.uniform(.5,1.5)
                length=rng.uniform(.14,.30)*(1-.27*t)
                axis=Vector((math.cos(az)*.70,math.sin(az)*.70,-.80))*length
                cross=Vector((-math.sin(az),math.cos(az),.08))*rng.uniform(.014,.025)
                bend=Vector((0,0,.024))
                b.mesh([a,a+axis*.35+cross+bend,a+axis*.7+cross*.52,a+axis,
                        a+axis*.61-cross],[(0,1,2,3,4)],
                       ('jade','willow','shadow','willow','reed')[rng.randrange(5)])
    b.finish()


def sampan(api):
    b=api.batch('Roads and crossings','乌篷 • Moored ferry beneath the bridge')
    origin=Vector((-49.2,-18.9,-1.45))
    heading=Vector((.28,.96,0)).normalized()
    side=Vector((-heading.y,heading.x,0)); up=Vector((0,0,1))
    def at(u,v,z):
        return origin+heading*u+side*v+up*z
    hull=[]
    for i in range(21):
        t=i/20; u=(t-.5)*6.8
        width=.08+1.04*math.sin(t*math.pi)**.70
        rise=.20+.39*abs(2*t-1)**2.8
        hull.extend(at(u,width*q,z) for q,z in ((-1,rise),(-.72,-.16),(.72,-.16),(1,rise)))
    b.mesh(hull,[(i*4+j,i*4+j+1,(i+1)*4+j+1,(i+1)*4+j) for i in range(20) for j in range(3)],'wood')
    for s in (-1,1):
        b.line([hull[i*4+(0 if s<0 else 3)] for i in range(21)],.042,'pale_wood',5)
    for i in range(15):
        u=-2.91+i*.412
        w=.92*math.sin(math.pi*(u/6.8+.5))**.7
        b.beam(at(u,-w,.14),at(u,w,.14),.39,.072,'timberdeck')
    for section in range(3):
        u=-1.72+section*.91
        pts=[]
        for off in (0,.895):
            for i in range(15):
                a=math.pi*i/14
                pts.append(at(u+off,math.cos(a)*.94,.17+1.06*math.sin(a)))
        b.mesh(pts,[(i,i+1,15+i+1,15+i) for i in range(14)],'charcoal' if section==1 else 'roof')
        b.line(pts[:15],.043,'pale_wood',5)
    b.beam(at(-2.15,-.75,.28),at(-2.15,.75,.28),.28,.11,'wood')
    b.tube(at(-2.86,-.18,.30),at(-.20,-.89,.86),.045,.038,'pale_wood',6)
    b.line([at(3.27,0,.48),at(3.41,.89,.03),at(3.5,1.7,.05)],.024,'wood',5)
    b.finish()


def build_waterfront(api,ground):
    willow(api,ground)
    sampan(api)
