"""Spring on the river: flowering bank trees and a weathered trading boat."""
import math
import random

from mathutils import Vector


def petal_cloud(b, center, size, rng, palette):
    """Loose flower clusters. The irregular rims catch light from either bank."""
    for i in range(5):
        az=math.tau*i/5+rng.uniform(-.11,.11)
        r=size*rng.uniform(.52,1.17)
        tilt=rng.uniform(-.45,.6)
        side=Vector((-math.sin(az),math.cos(az),0))*r
        axis=Vector((math.cos(az),math.sin(az),tilt))*r
        b.mesh([center,center+axis*.52+side*.44,center+axis*.89+side*.39,
                center+axis,center+axis*.96-side*.29,center+axis*.6-side*.51],
               [(0,1,2,3,4,5)],rng.choice(palette))


def flowering_tree(api,ground,x,y,h,seed,heading):
    rng=random.Random(seed)
    origin=Vector((x,y,ground(x,y)-.12))
    b=api.batch('Spring • 杏花汛','杏花 • Boughs in spring %d'%seed)
    bloom=api.batch('Spring • 杏花汛','花信 • Pigment and petals %d'%seed)
    unit=h/7.2
    def vector(angle,r,z):
        return Vector((math.cos(angle)*r,math.sin(angle)*r,z))*unit
    def limb(points,radii,mat):
        for a,c,r,t in zip(points,points[1:],radii,radii[1:]):
            v=(c-a).normalized()
            b.tube(a-v*unit*.025,c+v*unit*.036,r*unit,t*unit,mat,7)
    # Keep the negative space between the crooked trunks.
    trunk=[origin,origin+vector(heading+.3,.42,1.4),origin+vector(heading,.27,2.38),
           origin+vector(heading,.98,3.26),origin+vector(heading+.42,1.12,4.45)]
    limb(trunk,(.47,.34,.27,.211,.115),'ink')
    for i in range(6):
        az=i*math.tau/6
        limb([origin+vector(az,0,.59),origin+vector(az,.63,.18),
              origin+vector(az,1.24,.02)],(.18,.09,.035),'charcoal')
    for i in range(11):
        az=heading+i*2.4
        anchor=trunk[1+i%4]
        length=rng.uniform(2.4,4.05) if i<7 else rng.uniform(1.65,3.1)
        height=rng.uniform(4.25,5.2)+.27*(i%4)
        if i>7:
            height+=.84
        tip=origin+vector(az,length,height)
        bend=anchor.lerp(tip,.32)+vector(az+1.0,.29,.08)
        elbow=anchor.lerp(tip,.63)+vector(az-1.2,.32,.35)
        limb([anchor,bend,elbow,tip],(.164,.12,.086,.032),'charcoal' if i%3 else 'ink')
        for j in range(6):
            point=elbow.lerp(tip,j/6) if j>1 else bend.lerp(elbow,j/2)
            a=az+(1 if j%2 else -1)*rng.uniform(.30,1.46)
            end=point+vector(a,rng.uniform(.56,1.38),rng.uniform(.45,1.42))
            mid=point.lerp(end,.5)+vector(a+.7,.20,-.17)
            limb([point,mid,end],(.057,.033,.009),'wood' if j%2 else 'charcoal')
            for k in range(4):
                stem=mid.lerp(end,k/4)
                aa=a+rng.uniform(-1.65,1.65)
                twig=stem+vector(aa,rng.uniform(.26,.72),rng.uniform(.07,.56))
                limb([stem,twig],(.024,.007),'wood')
                palette=rng.choice((('mulberry','blush','blush'),('blush','petal','apricot'),
                                    ('blush','petal','petal'),('petal','apricot','apricot')))
                for _ in range(rng.randint(4,7)):
                    c=stem.lerp(twig,rng.uniform(.26,1.18))+vector(
                        rng.random()*math.tau,rng.uniform(.018,.21),rng.uniform(-.12,.13))
                    petal_cloud(bloom,c,rng.uniform(.059,.151)*unit,rng,palette)
    b.finish()
    bloom.finish()


def blossom_drift(api,ground):
    from crossings import bridge_deck
    rng=random.Random(4563)
    b=api.batch('Spring • 杏花汛','风过石桥 • Fallen flowers')
    for _ in range(438):
        x=rng.uniform(-61,-39)
        y=rng.gauss(-.48-(x+60)*.13,1.1)
        if not -10.2<y<.3:
            continue
        z=(ground(x,y)+.19 if x<-60 else bridge_deck(x)+.068)
        if rng.random()<.18:
            z+=rng.uniform(.3,4.8)
        center=Vector((x,y,z))
        az=rng.random()*math.tau
        span=rng.uniform(.024,.090)
        axis=Vector((math.cos(az),math.sin(az),rng.uniform(-.27,.27)))*span
        side=Vector((-axis.y,axis.x,.012))
        b.mesh([center-axis,center+side*.59,center+axis,center-side*.49],
               [(0,1,2,3)],rng.choice(('petal','blush','mulberry')))
    b.finish()


def spring_banks(api,ground):
    for spec in ((-59.9,2.6,7.65,45,-1.74),(-67.5,13.4,6.8,62,1.2),
                 (-40.2,14.5,7.8,21,1.44),(-39.1,32.1,5.8,77,1.68),
                 (-73.7,-29.2,6.5,99,.4),(34.5,-42.7,7.3,14,-1.2),
                 (66,-46.7,8.7,67,.9),(-27,-66.5,6.3,52,.2)):
        flowering_tree(api,ground,*spec)
    blossom_drift(api,ground)


def merchant_boat(api,x,y,angle,scale,cloth):
    """A curved clinker hull, a reefed batten sail, cargo and a mooring sweep."""
    origin=Vector((x,y,-1.45))
    cut=Vector((math.cos(angle),math.sin(angle),0))*scale
    side=Vector((-math.sin(angle),math.cos(angle),0))*scale
    up=Vector((0,0,scale))
    def at(u,v,z):
        return origin+cut*u+side*v+up*z
    b=api.batch('Spring • 杏花汛','春帆 • River trader %d'%x)
    edges=[]
    for i in range(25):
        t=i/24
        u=-7.2+t*14.4
        w=.22+1.57*math.sin(math.pi*t)**.63
        lip=.78+1.25*abs(t*2-1)**3.45
        edges.append([at(u,q*w,z) for q,z in ((-1,lip),(-.96,lip-.26),(-.82,-.22),
                                               (.82,-.22),(.96,lip-.26),(1,lip))])
    for j in range(5):
        b.mesh([v for row in edges for v in row],[(6*i+j,6*i+j+1,6*i+j+7,6*i+j+6)
                 for i in range(24)],'lacquer' if j in (0,4) else 'wood')
    for j in (0,-1):
        b.line([row[j] for row in edges],.065,'ink')
    for i in range(33):
        u=-6.96+i*.433
        t=(u+7.2)/14.4
        z=.60+1.19*abs(t*2-1)**3.4
        w=.14+1.52*math.sin(math.pi*t)**.63
        b.beam(at(u,-w,z),at(u,w,z),.43*scale,.11*scale,'timberdeck' if i%3 else 'pale_wood')
    def spar(a,c,r,mat='wood'):
        b.tube(at(*a),at(*c),r*scale,r*.83*scale,mat,7)
    spar((.6,0,.1),(.3,0,12.25),.185)
    for u in (-6.6,6.6):
        spar((u,0,1.47),(.34,0,11.3),.035,'wood')
    for i in range(8):
        a=i/7
        left=-4.45+1.62*a*a
        right=2.07-.66*a
        base=2.46+7.13*a
        def corner(j,k):
            t=j/12
            return at(left+(right-left)*t,-.15-.85*math.sin(math.pi*t)-.15*math.sin(math.pi*k),
                      base+t*(.53+a*.76)+k*(.96+.06*t))
        b.line([corner(j,0) for j in range(13)],.056*scale,'pale_wood',5)
        if i<7:
            b.mesh([corner(j,k/3) for k in range(4) for j in range(13)],
                   [(k*13+j,k*13+j+1,k*13+j+14,k*13+j+13) for j in range(12) for k in range(3)],
                   cloth if i!=1 else 'sand')
    spar((.3,0,11.9),(-1.7,0,11.55),.027)
    b.mesh([at(.32,0,12),at(-1.1,.16,11.96),at(-2.38,.32,11.61),
            at(-1.3,.22,11.33),at(.3,0,11.48)],[(0,1,2,3,4)],'silk')
    for i in range(4):
        for j in (-1,1):
            b.box(at(-4.45+i*1.04,.62*j,1.07),(.96*scale,.90*scale,.94*scale),'wood',angle)
    for i in range(6):
        u=-5.2+i*.96
        for j in (-1,1):
            spar((u,j*1.37,.7),(u,j*1.37,2.09),.066)
    for j in (-1,1):
        spar((-5.2,j*1.37,2.12),(-.4,j*1.37,2.12),.096)
    for i in range(15):
        u=-5.25+i*.35
        for j in (-1,1):
            spar((u,0,2.57),(u,j*1.49,2.03),.183,'roof' if i%3 else 'indigo')
    b.finish()


def build_spring(api,ground):
    spring_banks(api,ground)
    merchant_boat(api,49,-52,-.20,.92,'faded_red')
    merchant_boat(api,-49.9,27,1.58,.75,'reed')
    merchant_boat(api,-12,-89,1.11,.72,'sand')
    # The dye sits beyond the peaks so the far ridge cuts across the lower rim.
    sun=api.batch('Spring • 杏花汛','旭日 • Cinnabar above the eastern ridge')
    center=Vector((306,131,85))
    tangent=Vector((-.355,.935,0))
    up=Vector((-.193,-.073,.978))
    angles=[math.tau*i/96 for i in range(96)]
    rim=[center+17.8*(tangent*math.cos(t)+up*math.sin(t)) for t in angles]
    sun.mesh(rim,[tuple(range(len(rim)))],'sun_disk')
    sun.finish().visible_shadow=False
