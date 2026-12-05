"""Occupied farm plots and damaged masonry on the playable orchard's verges."""
import math
import random
from mathutils import Vector
from geometry import Part
from landscape import elevation


def timber(p, a, b, width, depth, material='Creosote'):
    start, end = Vector(a), Vector(b)
    line = end-start
    p.box((start+end)*.5, (width,depth,line.length), material, line.to_track_quat('Z','Y').to_euler())


def tiled_roof(p,w,d,eaves,pitch,colors,rng,broken=False):
    span=d/2+.24
    courses=math.ceil(span/.30)
    columns=math.ceil((w+.48)/.39)
    tile=(w+.48)/columns
    ridge=eaves+pitch*d/2
    for side in (-1,1):
        for j in range(courses):
            y=side*(j+.5)*span/courses
            for k in range(columns):
                x=(k+.5-columns/2)*tile+(j%2)*.07
                if broken and x>-.10*w-.36*side+.38*math.sin(j*.93+side):
                    continue
                p.box((x,y,ridge-abs(y)*pitch+.055), (tile+.012,span/courses*math.hypot(1,pitch)+.08,.062),
                      rng.choice(colors),(-side*math.atan(pitch),0,rng.uniform(-.009,.009)))
    count=math.ceil((w+.5)/.38)
    for i in range(count):
        x=(i+.5-count/2)*.38
        if not broken or x<-.13*w:
            p.tube((x-.19,0,ridge+.085),(x+.19,0,ridge+.085),.105,.115,colors[1],8)


def cottage(p,w,d,framed,rng):
    h=3.45 if framed else 3.92
    pitch=.78 if framed else .85
    p.box((0,0,h/2-.03),(w,d,h+.10),'Limewash')
    p.box((0,0,.20),(w+.10,d+.10,.63),'Grey stone')
    p.rings([[(x,-d/2,h-.04),(x,d/2,h-.04),(x,0,h+d*pitch/2)] for x in (-w/2,w/2)], 'Limewash')
    def window(u,face,z,shutters=True):
        width=.84
        def panel(x,y,zz,dimensions,material):
            p.box((u+x,face*(d/2+y),z+zz),dimensions,material)
        panel(0,.035,0,(width+.16,.085,1.15),'Pale stone')
        panel(0,.086,0,(width,.052,.99),'Periscope glass')
        panel(0,.128,0,(.052,.048,.99),'Pale timber')
        panel(0,.128,.05,(width,.048,.06),'Pale timber')
        panel(0,.16,-.56,(width+.26,.30,.10),'Chalk mortar')
        if shutters:
            for side in (-1,1):
                for j in range(4):
                    panel(side*(width/2+.09+j*.09),.08,0,(.085,.09,1.04),'Shutter green')
                for zz in (-.35,.32):
                    panel(side*.68,.15,zz,(.38,.06,.055),'Creosote')
    for side in (-1,1):
        for x in (-w*.34,w*.33):
            window(x,side,1.82)
        for j in range(11):
            p.box(((j-5)*.097,side*(d/2+.065),1.03),(.093,.10,1.98),'Timber')
        p.box((0,side*(d/2+.13),2.09),(1.39,.24,.19),'Pale stone')
        for z in (.51,1.57):
            p.box((0,side*(d/2+.14),z),(1.09,.04,.066),'Graphite')
        p.box((0,side*(d/2+.36),.11),(1.5,.65,.27),'Grey stone')
        if framed:
            p.box((0,side*(d/2+.04),h-.12),(w+.08,.16,.20),'Creosote')
            for x in (-w*.49,-w*.23,w*.23,w*.49):
                p.box((x,side*(d/2+.04),h/2),(.17,.16,h),'Creosote')
            for x in (-w*.13,w*.13):
                timber(p,(x,side*(d/2+.08),2.28),(x+math.copysign(.61,x),side*(d/2+.08),h-.12),.12,.11)
        else:
            for x in (-w/2,w/2):
                for j in range(8):
                    p.box((x,side*d/2,.58+j*.40),(.42 if j%2 else .53,.29,.28),'Pale stone')
    for end in (-1,1):
        x=end*(w/2+.035)
        p.box((x,0,h+.37),(.085,.65,.81),'Creosote')
        p.box((x+end*.05,0,h+.37),(.055,.05,.82),'Pale timber')
        for y in (-d*.23,d*.23):
            p.box((x,y,1.66),(.10,.96,1.33),'Pale stone')
            p.box((x+end*.06,y,1.66),(.07,.80,1.13),'Periscope glass')
            p.box((x+end*.11,y,1.66),(.05,.06,1.13),'Pale timber')
            p.box((x+end*.11,y,1.71),(.05,.80,.06),'Pale timber')
            p.box((x+end*.10,y,1.01),(.25,1.06,.11),'Chalk mortar')
        if framed:
            p.box((x,0,h-.10),(.15,d+.10,.19),'Creosote')
            p.box((x,0,h*.50),(.15,.15,h),'Creosote')
            for side in (-1,1):
                timber(p,(x,side*d*.36,h),(x,side*d*.13,h+.88),.12,.12)
        for side in (-1,1):
            timber(p,(x,0,h+d*pitch/2-.06),(x,side*d/2,h-.04),.13,.14)
    colors=('Slate dark','Slate blue','Slate grey') if framed else ('Old brick','Terracotta','Terracotta')
    tiled_roof(p,w,d,h,pitch,colors,rng)
    x=-w*.30
    for j in range(11):
        for k in range(2):
            p.box((x+(k-.5)*.29,.50,h+.10+j*.21),(.283,.53,.205),rng.choice(('Old brick','Terracotta')))
    p.box((x,.50,h+2.35),(.77,.67,.17),'Chalk mortar')
    for dx in (-.16,.16):
        p.tube((x+dx,.50,h+2.40),(x+dx,.50,h+2.82),.12,.145,'Terracotta',10)
        p.tube((x+dx,.50,h+2.82),(x+dx,.50,h+2.83),.099,.099,'Graphite',10)


def ruin(p,w,d,tall,rng):
    stone=('Grey stone','Pale stone','Dark stone','Chalk mortar','Grey stone')
    h=3.30 if tall else 1.94
    course=.255
    for wall in range(4):
        length=w if wall<2 else d
        for j in range(math.ceil((h+1.65)/course)):
            z=(j+.5)*course
            left=-length/2
            while left<length/2-.025:
                span=min(rng.uniform(.39,.71),length/2-left)
                u=left+span/2;left+=span
                if wall==0:
                    top=max(.39,h-max(0,u+w*.15)*.82)
                    opening=-w*.30<u<-w*.12 and z<1.89
                elif wall==1:
                    top=h*.84-max(0,u-w*.04)*.53
                    opening=abs(u+w*.23)<.48 and 1.08<z<2.11
                elif wall==2:
                    top=h+(1-abs(u)/(d/2))*(1.51 if tall else .79)
                    opening=abs(u)<.40 and h-.91<z<h-.11
                else:
                    top=.42+.4*(1+math.sin(u*1.7))
                    opening=False
                if opening or z>top+.12*math.sin(4*u+wall):
                    continue
                loc=(u,(wall-.5)*d,z) if wall<2 else ((wall-2.5)*w,u,z)
                p.box(loc,(max(.035,span-.018),.42+rng.uniform(-.025,.025),course-.012),
                      rng.choice(stone),(0,rng.uniform(-.023,.023),0 if wall<2 else math.pi/2))
                if z+.34<top and math.sin(u*1.52+z*2.3)+math.cos(u*2.14-z*.59)>.1:
                    xx,yy,zz=loc
                    if wall<2:p.box((xx,yy+(.22 if wall else -.22),zz),(span+.008,.045,course+.008),'Limewash')
                    else:p.box((xx+(.22 if wall==3 else -.22),yy,zz),(.045,span+.008,course+.008),'Limewash')
    p.box((-w*.21,-d/2,1.97),(w*.21,.51,.18),'Creosote')
    if tall:
        for i in range(7):
            x=(i-3)*w/7
            for side in (-1,1):
                length=d*.54 if i<3 else rng.uniform(.32,d*.39)
                timber(p,(x,0,h+d*.35),(x,side*length,h+d*.35-length*.70),.13,.17)
            if i<4:timber(p,(x,-d*.50,h),(x,d*.50,h),.13,.17,'Timber')
        timber(p,(-w*.52,0,h+d*.35),(w*.43,0,h+d*.35),.15,.16)
        tiled_roof(p,w,d,h,.7,('Slate dark','Slate grey','Slate blue'),rng,True)
    for i in range(60 if tall else 38):
        x=rng.uniform(-w*.16,w*.62);y=rng.uniform(-d*.61,d*.55)
        r=rng.uniform(.10,.32)
        p.box((x,y,.11+r*.33),(r*1.6,r,r*.79),rng.choice(stone+('Old brick','Slate dark')),
              (rng.uniform(-.45,.45),rng.uniform(-.30,.30),rng.uniform(0,math.pi)))
    for i in range(4):
        x=w*(.18+i*.07)
        timber(p,(x,-d*.40,.13),(x-.46+i*.34,d*.26,.27+i*.055),.11,.12,'Timber')


def build_hamlet(coll):
    # Blender Y points north. Each building carries the dimensions used by the inset map.
    plots=(
        ('West dairy cottage',-12.6,-15.7,6.35,4.15,167,'timber'),
        ('Orchard farmhouse',11.8,16.3,6.8,4.5,-12,'tile'),
        ('Broken threshing barn',6.6,-14.1,7.5,4.9,172,'barn'),
        ('Old bakehouse ruins',-15.3,-2.05,4.45,2.85,-7,'ruin'),
        ('East stable ruins',37.1,11.85,5.0,3.0,12,'ruin'),
    )
    for i,(name,x,y,w,d,angle,kind) in enumerate(plots):
        p=Part();rng=random.Random(273+i)
        broken=kind in ('barn','ruin')
        if broken:ruin(p,w,d,kind=='barn',rng)
        else:cottage(p,w,d,kind=='timber',rng)
        obj=p.finish(name,coll)
        obj.location=(x,y,elevation(x,y,True)-.07)
        obj.rotation_euler.z=math.radians(angle)
        obj['plot']=[w,d]
        obj['ruined']=broken
