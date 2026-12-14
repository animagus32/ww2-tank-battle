"""Original street and landmark assemblies for the canal district."""
import math

from geometry import Part
from hamlet import timber
from town import _add_chimney, _add_clock_face, _add_dormer, _add_shopfront


def pitched(p,x,y,z,w,d,rise,material):
    for side in (-1,1):
        pitch=math.atan2(rise,d/2)
        p.box((x,y+side*d/4,z+rise/2),(w,math.hypot(d/2,rise),.18),
              material,(-side*pitch,0,0))
    p.box((x,y,z+rise+.08),(w,.22,.18),'Slate dark')


def fractured_wall(p,length,h,offset,along_x,profile,rng,wall,breach=None):
    """Build piers around real window openings and reveal the core at fractured edges."""
    bays=max(3,round(length/2.7))
    width=length/bays
    for i in range(bays):
        u=(i+.5)*width-length/2
        if breach and breach[0]<u<breach[1]:
            continue
        t=(i+.5)/bays*(len(profile)-1)
        j=int(t)
        top=max(.42,h*(profile[j]+(profile[j+1]-profile[j])*(t-j))+rng.uniform(-.32,.3))
        def panel(pos,z,w,height,material,thick=.50,shift=0):
            if height<=.02:
                return
            loc=(pos,offset+shift,z+height/2) if along_x else (offset+shift,pos,z+height/2)
            dims=(w,thick,height) if along_x else (thick,w,height)
            p.box(loc,dims,material)
        for floor in range(math.ceil(top/3.15)):
            base=floor*3.15
            for delta,dz,w,span in ((0,0,width,.85),(-width*.365,.85,width*.27,1.64),
                                   (width*.365,.85,width*.27,1.64),(0,2.49,width,.66)):
                panel(u+delta,base+dz,w,min(span,top-base-dz),wall)
            if top>base+2.6:
                panel(u,base+.80,width*.59,.13,'Grey stone',.66)
                panel(u,base+2.47,width*.69,.17,'Pale stone',.61)
                if rng.random()<.45:
                    panel(u-width*.12,base+.87,.065,1.6,'Timber',.15)
            if top>base+.7 and rng.random()<.52:
                for row in range(2):
                    panel(u-width*.29+row*.13,base+.22+row*.16,width*(.36-row*.10),.14,
                          'Old brick',.045,.254 if offset>0 else -.254)
            if along_x and top>base+2.74 and wall!='Old brick' and rng.random()<.32:
                # One louvred shutter still hangs beside a missing sash.
                face=offset+math.copysign(.28,offset)
                p.box((u+width*.38,face,base+1.69),(.58,.09,1.63),'Shutter green',(0,.05,0))
                for k in range(5):
                    p.box((u+width*.38,face+math.copysign(.061,offset),base+1.15+k*.25),
                          (.45,.05,.05),'Sage paint')
        panel(u,top,width,.15,'Old brick')
        for k in range(3):
            panel(u+width*(k-1)*.29,top+.13,width*.26,rng.uniform(.12,.50),'Broken brick',.45)


def gable(p,x,d,h,rise,wall,broken=False):
    edge=[(-d/2,h-.1),(d/2,h-.1)]
    edge+=([(d*.28,h+rise*.35),(d*.22,h+rise*.30),(d*.17,h+rise*.67),
            (d*.06,h+rise*.57),(0,h+rise),(-d*.19,h+rise*.65)]
           if broken else [(0,h+rise)])
    p.rings([[(x+s,y,z) for y,z in edge] for s in (-.23,.23)],wall)


def wreckage(p,x,y,rx,ry,high,rng):
    """Contiguous heap with its steep face next to the breach, and thinning streetward toes."""
    count=13
    rim=[]
    for i in range(count):
        a=math.tau*i/count
        rim.append((math.cos(a)*rx*rng.uniform(.83,1.05),math.sin(a)*ry*rng.uniform(.84,1.08)))
    rings=[[(x+dx,y+dy,.063) for dx,dy in rim],
           [(x+dx*.64,y+dy*.61+.16*ry,high*rng.uniform(.32,.66)) for dx,dy in rim],
           [(x+dx*.23,y+dy*.21+.21*ry,high*rng.uniform(.81,1.15)) for dx,dy in rim]]
    shades=('Brick dust','Grey stone','Broken brick','Brick dust','Old brick')
    faces=[]
    for bottom,top in zip(rings,rings[1:]):
        for i in range(count):
            j=(i+1)%count
            faces.extend(((bottom[i],bottom[j],top[j]),(bottom[i],top[j],top[i])))
    faces.extend((rings[-1][0],rings[-1][i],rings[-1][i+1]) for i in range(1,count-1))
    weights=[]
    lookup={point:i for i,point in enumerate(pt for ring in rings for pt in ring)}
    triangles=[tuple(lookup[pt] for pt in face) for face in faces]
    p.shape(lookup,triangles+[tuple(reversed(range(count)))],'Brick dust')
    first=len(p.indices)-len(triangles)-1
    for i,(a,b,c) in enumerate(faces):
        shade=rng.choice(shades)
        if shade not in p.slots:
            p.slots.append(shade)
        p.indices[first+i]=p.slots.index(shade)
        weights.append(abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])))
    for a,b,c in rng.choices(faces,weights,k=round(rx*15)+34):
        u,v=rng.random(),rng.random()
        if u+v>1:
            u,v=1-u,1-v
        px,py,pz=(a[k]+u*(b[k]-a[k])+v*(c[k]-a[k]) for k in range(3))
        size=rng.uniform(.14,.71)
        p.box((px,py,pz+.12*size),
              (size*rng.uniform(1.2,2.3),size,rng.uniform(.36,.92)*size),
              rng.choice(('Old brick','Broken brick','Grey stone','Chalk mortar','Slate grey')),
              (rng.uniform(-.47,.47),rng.uniform(-.48,.48),rng.uniform(-math.pi,math.pi)))
    for i in range(3):
        ax=x+rng.uniform(-rx*.75,rx*.6)
        timber(p,(ax,y-ry*.73,.18),(ax+rng.uniform(-2,2),y+ry*.4,high*.93),.17,.23,'Creosote')


def house_remnant(w,d,h,rng,kind):
    p=Part()
    wall=rng.choice(('Limewash','Pale stone','Ochre render','Rose render'))
    p.box((0,0,.13),(w+.24,d+.24,.26),'Grey stone')
    # Four different spans survive across the frontage and depth.
    front,back,wing={
        'corner':((1,.94,.1,.04),(.98,1,.91,.69),.43),
        'facade':((1,1,.96,.66),(.22,.15,.12,.42),0),
        'gable':((.94,.37,.12,.20),(1,.76,.36,.20),0),
        'low':((.41,.20,.09,.03),(.68,.34,.10,.23),0)
    }[kind]
    fractured_wall(p,w,h,-d/2,True,front,rng,wall)
    fractured_wall(p,w,h,d/2,True,back,rng,wall)
    fractured_wall(p,d,h,-w/2,False,(front[0],max(front[0],back[0]),back[0]),rng,wall)
    fractured_wall(p,d,h,w/2,False,(front[-1],.20,back[-1]),rng,wall)
    rise=d*.36
    if kind in ('corner','gable'):
        gable(p,-w/2,d,h,rise,wall,True)
    if wing:
        x=-w/2+w*wing/2
        pitched(p,x,0,h,w*wing+.12,d+.42,rise,'Slate grey')
        # Party wall, floral wallpaper panels, chair rail and torn floor ends.
        cut=x+w*wing/2
        p.box((cut,0,h/2),(.27,d-.15,h),'Wallpaper')
        for z in (2.97,6.12):
            if z>h-.50:
                continue
            for j in range(8):
                length=w*(wing+.17+rng.random()*.18)
                p.box((-w/2+length/2,-d*.44+j*d*.125,z),(length,d*.115,.17),'Parquet')
                p.box((-w*.45+length/2,-d*.44+j*d*.125,z-.17),(length,.14,.20),'Creosote')
            p.box((cut+.16,0,z-1.68),(.07,d-.2,.11),'Pale timber')
            for j in range(14):
                p.box((cut+.143,-d*.46+j*d*.068,z-.88),(.025,.042,1.39),'Faded ochre')
        _add_chimney(p,x,0,h+rise-.25,1.30)
    elif kind=='facade':
        for z in (3.05,6.17):
            if z<h:
                for j in range(7):
                    dy=rng.uniform(.8,2.1)
                    p.box((w*(j/7-.43),-d/2+dy/2,z),(.21,dy,.24),'Creosote')
        for j in (-1,0,1):
            p.box((j*w*.28,-d/2-.30,1.64),(.12,.22,2.72),'Shutter green')
    if kind=='gable':
        _add_chimney(p,-w/2+.15,.12,h+rise-.55,1.72,.95,.81)
    wreckage(p,w*.17,-d*.34,w*.51,d*.35,2.0 if kind=='low' else 1.55,rng)
    return p


def roof_hit(w,d,h,rng):
    """A roof opened from the rear leaves a recognisable, still furnished shop on the street."""
    p=Part()
    wall=rng.choice(('Ochre render','Limewash','Rose render'))
    fractured_wall(p,w,h,-d/2,True,(1.01,1,1,.99),rng,wall)
    fractured_wall(p,w,h,d/2,True,(1,.90,.2,.39),rng,wall)
    fractured_wall(p,d,h,-w/2,False,(1,1,1),rng,wall)
    fractured_wall(p,d,h,w/2,False,(1,.52,.31),rng,wall)
    gable(p,-w/2,d,h,d*.41,wall)
    _add_shopfront(p,w,d,'Shutter green' if h>8 else 'Awning red')
    rise=d*.41
    for i in range(8):
        x=w*(i/7-.5)
        timber(p,(x,-d/2,h),(x,0,h+rise),.14,.19,'Pale timber')
        if i<6:
            timber(p,(x,0,h+rise),(x,d/2,h),.14,.20,'Creosote')
    for side in (-1,1):
        cover=.87 if side<0 else .39
        p.box((-w*(1-cover)/2,side*d/4,h+rise/2+.09),
              (cover*w,math.hypot(d/2,rise),.15),'Slate blue',(-side*math.atan2(rise,d/2),0,0))
    _add_dormer(p,-w*.20,-1,d,h,.82,wall,'Slate dark')
    _add_chimney(p,-w*.38,.1,h+rise-.20,1.4)
    for z in (3.06,6.17):
        if z<h:
            p.box((0,-d*.24,z),(w-.30,d*.46,.22),'Parquet')
            for i in range(7):
                p.box((w*(i/7-.43),0,z-.16),(.18,d*.60,.22),'Timber')
    wreckage(p,w*.30,d*.34,w*.30,d*.30,1.10,rng)
    return p


def arch(p,x,y,spring,r,thick,depth,material,axis='x'):
    """Radial voussoirs bridge an actual opening, with individual shadow joints."""
    for i in range(11):
        a,b=math.pi*(i+.016)/11,math.pi*(i+.984)/11
        section=[(rad*math.cos(t),spring+rad*math.sin(t))
                 for rad,t in ((r,a),(r+thick,a),(r+thick,b),(r,b))]
        def point(u,z,off):
            return (x+u,y+off,z) if axis=='x' else (x+off,y+u,z)
        p.rings([[point(u,z,o) for u,z in section] for o in (-depth/2,depth/2)],material)


def nave(rng):
    p=Part()
    width,depth,h=29,13,9.6
    # Nave buttresses and arched windows carry the surviving four bays.
    for side in (-1,1):
        y=side*depth/2
        p.box((2,y,1.16),(24,.72,2.32),'Grey stone')
        for i in range(5):
            x=-10+i*5.8
            height=h if i<3 or side==1 else (6.8 if i==3 else 4.0)
            p.box((x,y,height/2),(2.35,.85,height),'Pale stone')
            for z,w,dz in ((1.7,1.26,3.4),(4.25,1.00,1.8),(5.63,.78,1.0)):
                p.box((x,y+side*.58,z),(w,1.35,dz),'Grey stone')
            if i<4 and (side==1 or i<2):
                mx=x+2.9
                for dx in (-1.68,1.68):
                    p.box((mx+dx,y,4.14),(.45,.7,3.75),'Pale stone')
                arch(p,mx,y,5.90,1.46,.42,.75,'Chalk mortar')
                p.box((mx,y,4.32),(.14,.2,4.0),'Grey stone')
                p.box((mx,y,8.96),(3.60,.68,1.35),'Pale stone')
    for x in (-10,-4.2,1.6):
        for side in (-1,1):
            timber(p,(x,side*6.45,h),(x,0,h+4.8),.27,.31,'Timber')
        p.box((x,0,h),(.27,13,.28),'Timber')
    for side in (-1,1):
        p.box((-4.2,side*2.9,h+2.64),(12.3,.22,.25),'Creosote')
    pitched(p,-4.8,0,h,10.9,13.6,4.8,'Slate blue')
    fractured_wall(p,depth,7.8,14.2,False,(.58,1,.42),rng,'Pale stone')
    wreckage(p,10,-3.7,5.4,4.1,2.0,rng)
    # The western belfry: portal, clock, open bell chamber, two broken corner pinnacles.
    cx=-12.3
    p.box((cx,0,6.2),(7.8,8.3,12.4),'Pale stone')
    for z in (.5,5.4,10.6,12.4):
        p.box((cx,0,z),(8.4,8.85,.42),'Grey stone')
    for sx in (-1,1):
        for sy in (-1,1):
            x,y=cx+sx*3.15,sy*3.42
            p.box((x,y,14.8),(1.52,1.58,10.2),'Pale stone')
            p.box((x+sx*.62,y+sy*.55,4.1),(1.08,1.04,8.2),'Grey stone')
            top=21.2+(1.6 if sx==sy else -.85)
            p.box((x,y,(top+19.5)/2),(1.48,1.50,top-19.5),'Pale stone')
            if sx==sy:
                p.tube((x,y,top),(x+.04,y,top+1.56),.90,.14,'Slate grey',4,False)
    for sy in (-1,1):
        arch(p,cx,sy*3.46,16.32,2.32,.65,.85,'Pale stone')
        p.box((cx-.88,sy*3.49,19.38),(5.7,1.03,.44),'Grey stone')
        for i,dh in enumerate((1.8,2.3,1.2,.57,.25)):
            p.box((cx-3.1+i*.86,sy*3.47,19.62+dh/2),(.86,.87,dh),'Pale stone')
    for sx in (-1,1):
        arch(p,cx+sx*3.16,0,16.30,2.62,.64,.86,'Pale stone','y')
    p.tube((cx,0,15.6),(cx,0,16.9),1.28,.6,'Aged brass',12)
    p.tube((cx,0,16.9),(cx,0,17.55),.14,.14,'Cast iron',7)
    p.tube((cx,0,15.48),(cx,0,15.78),.19,.13,'Cast iron',8)
    p.box((cx,0,17.5),(.42,6.6,.39),'Creosote')
    for sy in (-1,1):
        p.box((cx,sy*4.17,2.16),(2.52,.13,4.32),'Creosote')
        arch(p,cx,sy*4.22,3.1,1.32,.33,.29,'Grey stone')
        for z in (6.0,10.85):
            p.box((cx,sy*4.23,z),(7.62,.42,.23),'Chalk mortar')
        for dx in (-3.46,3.46):
            for k in range(12):
                p.box((cx+dx,sy*4.17,1.07+k*.79),(.82 if k%2 else .54,.34,.39),'Grey stone')
    for y in (-6.5,6.5):
        for dx in (-7.09,-1.25):
            for side in (-1,1):
                timber(p,(dx+side*.98,y,6.84),(dx,y,5.46),.14,.17,'Grey stone')
    _add_clock_face(p,(cx,-4.24,9.0),'-Y',1.40)
    _add_clock_face(p,(cx-4.0,0,9.0),'-X',1.32)
    return p


def open_corner(w,d,h,rng,industrial=False):
    p=Part()
    for side in (-1,1):
        fractured_wall(p,w,h,side*d/2,True,(.99,.63,.13,.05),rng,
                       'Old brick' if industrial else 'Limewash',(-w*.21,w*.51))
    fractured_wall(p,d,h,-w/2,False,(.94,.72,.62),rng,'Grey stone')
    for side in (-1,1):
        p.box((w*.42,side*d/2,.30),(.95,.62,.60),'Old brick')
        wreckage(p,-w*.34,side*(d*.44),1.7,1.35,1.05,rng)
    p.box((-w*.32,0,3.22),(w*.35,d,.27),'Parquet')
    for i in range(5):
        p.box((-w*.17,(i-2)*d*.19,3.02),(1.9,.17,.24),'Timber',(0,-.12,0))
    if industrial:
        p.box((w*.27,d*.28,.26),(w*.38,.52,.52),'Old brick')
        p.box((w*.37,-d*.34,.32),(w*.23,.48,.64),'Old brick')
        p.tube((-w*.46,-d*.35,3.8),(-w*.46,d*.36,3.8),.15,.15,'Cast iron',8)
    else:
        p.box((-w*.48,0,4.4),(.12,d*.80,1.9),'Wallpaper')
    return p


def depot(w,d,h,rng,variant):
    p=Part()
    # Tall masonry loading arches on the street side, collapsed bays on the eastern end.
    count=4
    bay=w/count
    front=-d/2
    fractured_wall(p,w,h,d/2,True,(1,1,.71,.66) if variant%2 else (.93,.78,.52,.31),rng,'Old brick',
                   (-w*.28,w*.03) if variant==2 else None)
    for i in range(count+1):
        x=-w/2+i*bay
        top=h if i<count-1 or variant==1 else h*(.38+.12*(i%2))
        p.box((x,front,top/2),(.94,.85,top),'Old brick')
        p.box((x,front-.22,.7),(1.25,1.0,1.4),'Grey stone')
        if i<count-1:
            arch(p,x+bay/2,front,3.75,bay/2-.50,.46,.82,'Broken brick')
            if variant%2 and i==0:
                p.box((x+bay/2,front+.14,2.1),(bay-.8,.12,4.2),'Creosote')
        if i<count and (i<2 or variant==1):
            mid=x+bay/2
            crown=3.75+bay/2
            p.box((mid,front,crown+.25),(bay,.81,.52),'Old brick')
            for side in (-1,1):
                p.box((mid+side*bay*.35,front,(h+crown)/2),(bay*.30,.83,h-crown),'Old brick')
                p.box((mid+side*bay*.42,front-.44,crown-.76),(bay*.16,.15,1.65),'Broken brick')
            p.box((mid,front,h-.53),(bay,.81,1.06),'Old brick')
            p.box((mid,front-.10,h-1.08),(bay*.52,.93,.19),'Grey stone')
            p.box((mid,front-.12,crown+.56),(bay*.52,1.05,.19),'Pale stone')
            for k in (-1,1):
                p.box((mid+k*.43,front,crown+(h-crown)/2),(.07,.14,h-crown-1.17),'Cast iron')
            if (i+variant)%2==0:
                # Scalloped scar of pale render around the ghost of the painted goods sign.
                left=mid-bay*.47
                verts=[(left,front-.418,h-.22),(mid+bay*.45,front-.418,h-.22),
                       (mid+bay*.39,front-.418,h-.66),(mid+.16,front-.418,h-.78),
                       (mid-.25,front-.418,h-.57),(left+.17,front-.418,h-.74)]
                p.shape(verts,[tuple(reversed(range(6)))],'Ochre render')
    fractured_wall(p,d,h,-w/2,False,(1,1,1),rng,'Old brick')
    gable(p,-w/2,d,h,d*.35,'Old brick',variant!=1)
    for i in range(6):
        x=w*(i/5-.5)
        if variant==3 and i>1 or variant==0 and i in (3,4):
            continue
        for side in (-1,1):
            p.box((x,side*(d/2-.4),h/2),(.38,.41,h),'Creosote')
            timber(p,(x,side*(d/2-.3),h),(x,0,h+d*.36),.24,.30,'Timber')
            timber(p,(x,side*d*.46,h),(x,0,h+d*.18),.16,.19,'Pale timber')
        p.box((x,0,h),(.25,d,.26),'Creosote')
    covered=(.16,.62,.0,.24)[variant]
    if covered:
        pitched(p,-w*(1-covered)/2,0,h,w*covered,d+.38,d*.36,'Slate grey' if variant==1 else 'Terracotta')
    for side in (-1,1):
        for i in range(1,4):
            if variant in (1,2):
                p.box((0,side*d*i/9,h+d*.36*(1-2*i/9)),(w,.15,.14),'Timber')
    wreckage(p,w*.28,-d*.36,w*.29,4.5,2.05,rng)
    return p


def sawtooth(rng):
    p=Part()
    w,d,h=32,18,7.4
    fractured_wall(p,w,h,-d/2,True,(1,1,.99,.74),rng,'Old brick')
    fractured_wall(p,w,h,d/2,True,(1,1,1,.95),rng,'Old brick')
    for x in (-w/2,w/2):
        fractured_wall(p,d,h,x,False,(1,.99,1),rng,'Old brick')
    bay=w/4
    for i in range(4):
        x=-w/2+i*bay
        # North lights: glazed clerestory upstand and a long asymmetric roof pitch.
        p.box((x+bay*.5,0,h+1.55),(math.hypot(bay,3.1),d+.4,.22),'Terracotta',(0,-math.atan2(3.1,bay),0))
        p.box((x+bay-.12,0,h+1.52),(.20,d,3.04),'Periscope glass')
        for y in range(-8,9,2):
            p.box((x+bay,y,h+1.50),(.23,.13,3.0),'Timber')
        for y in (-d/2,d/2):
            p.rings([[(x,yy,h),(x+bay,yy,h),(x+bay,yy,h+3.1)]
                     for yy in (y-.20,y+.20)],'Old brick')
    return p
