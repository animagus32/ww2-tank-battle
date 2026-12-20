"""Jiangnan shop streets, inkstone market square and ferry buildings, in metres."""
import math
import random


class Frame:
    """A single editable building, drawn in local coordinates with its shopfront towards -Y."""
    def __init__(self, api, name, x, y, yaw=0, z=.18):
        self.batch = api.batch('Houses and market', name)
        self.x, self.y, self.z = x, y, z
        self.a = math.radians(yaw)
        self.c, self.s = math.cos(self.a), math.sin(self.a)

    def point(self, p):
        x, y, z = p
        return (self.x + self.c*x - self.s*y, self.y + self.s*x + self.c*y, self.z + z)

    def box(self, p, size, material, angle=0):
        self.batch.box(self.point(p), size, material, self.a + angle)

    def mesh(self, verts, faces, mat):
        self.batch.mesh([self.point(p) for p in verts], faces, mat)

    def tube(self, a, b, r1, r2, material, sides=8):
        self.batch.tube(self.point(a), self.point(b), r1, r2, material, sides)

    def beam(self, a, b, w, h, material):
        self.batch.beam(self.point(a), self.point(b), w, h, material)

    def line(self, pts, r, mat, sides=5):
        self.batch.line([self.point(p) for p in pts], r, mat, sides)


def roof(frame, width, depth, eave, rise, rng, hip=False, lift=.46):
    """Curved pan-tile pitches, with overlapping courses and raised round tile covers."""
    a, b = width/2, depth/2
    trim = min(a*.40,b*.81) if hip else 0
    def tile(u, v, side, above=0):
        # v runs down the pitch. Hip ridge ends pull back while the four corners kick up.
        return ((a - trim*(1-v))*u, side*b*v,
                eave + rise*(1-v)**1.6 + lift*abs(u)**5*(.28+.72*v**2) + above)
    n, rows = max(10,round(width/.56)), max(5,round(depth/.86))
    clay = rng.choices(('roof','charcoal','roof_light','indigo'),weights=(46,26,22,6))[0]
    for side in (-1,1):
        for iy in range(rows):
            t0,t1 = iy/rows,(iy+1)/rows
            for ix in range(n):
                u0,u1 = -1+2*ix/n,-1+2*(ix+1)/n
                verts = [tile(u0,t0,side), tile(u1,t0,side),tile(u1,t1,side),tile(u0,t1,side)]
                if side<0:
                    verts.reverse()
                material = clay if ix!=0 or iy%3 else 'roof'
                frame.mesh(verts,[(0,1,2,3)],material)
        for k in range(n+1):
            u=-1+2*k/n
            frame.line([tile(u,j/5,side,.032) for j in range(6)],.078,'roof' if k%4 else 'charcoal')
        for j in range(1,rows):
            frame.line([tile(i/4,j/rows,side,.015) for i in range(-4,5)],.028,'charcoal',4)
        # An actual fascia masks the tile undersides when looking up from the street.
        edge=[tile(i/8,1,side) for i in range(-8,9)]
        for p,q in zip(edge,edge[1:]):
            frame.beam(p,q,.19,.22,'wood')
        for sx in (-1,1):
            frame.line([tile(sx,j/6,side,.09) for j in range(7)],.115,'roof_light')
    if hip:
        for sx in (-1,1):
            rings=[]
            for j in range(7):
                t=j/6
                apex=tile(sx,t,1)
                rings.extend([(apex[0],b*t*s,apex[2]-.11*t*(1-abs(s))) for s in (-1,0,1)])
            fs=[(j*3+i,j*3+i+1,j*3+4+i,j*3+3+i) for j in range(6) for i in (0,1)]
            frame.mesh(rings,fs if sx<0 else [tuple(reversed(f)) for f in fs],'roof')
            for s in (-.66,-.33,0,.33,.66):
                frame.line([(tile(sx,j/6,1)[0],b*j/6*s,tile(sx,j/6,1,.05)[2]) for j in range(7)],.07,'roof')
    ridge=[tile(k/8,0,1,.09) for k in range(-8,9)]
    frame.line(ridge,.17,'charcoal',8)
    for end in (-1,1):
        px,_,pz=tile(end,0,1,.10)
        frame.line([(px-end*.24,0,pz),(px,0,pz+.04),(px+end*.19,0,pz+.33)],.115,'roof_light')


def window(f, x, y, bottom, width, height, side=-1):
    f.box((x,y,bottom+height*.5),(width,.13,height),'ink')
    f.box((x,y+side*.075,bottom+height*.5),(width-.17,.045,height-.17),'sand')
    for z in (bottom+.10,bottom+height*.34,bottom+height-.09):
        f.box((x,y+side*.13,z),(width,.074,.083),'wood')
    for u in (-.48,-.24,0,.24,.48):
        f.box((x+u*width,y+side*.13,bottom+height*.5),(.064,.082,height),'wood')


def lantern(f,x,y,z):
    f.tube((x,y,z+.06),(x,y,z+.44),.22,.29,'faded_red',10)
    f.tube((x,y,z+.44),(x,y,z+.79),.29,.19,'faded_red',10)
    for k,r in ((.05,.19),(.79,.18)):
        f.tube((x,y,z+k),(x,y,z+k+.065),r,r,'wood',10)
    f.tube((x,y,z-.16),(x,y,z+.05),.032,.042,'vermilion',6)


def gable(f,x,d,h,rise,stepped):
    profile=[(-d/2,h)]
    if stepped:
        profile += [(-d/2,h+.44),(-d*.32,h+.44),(-d*.32,h+rise*.72),(-d*.13,h+rise*.72),
                    (-d*.13,h+rise+.46),(d*.13,h+rise+.46),(d*.13,h+rise*.72),
                    (d*.32,h+rise*.72),(d*.32,h+.44),(d/2,h+.44)]
    else:
        profile += [(0,h+rise-.12)]
    profile += [(d/2,h)]
    vs = [(x+dx,y,z) for dx in (-.11,.11) for y,z in profile]
    n=len(profile)
    fs=[tuple(reversed(range(n))),tuple(range(n,2*n))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    f.mesh(vs,fs,'plaster')
    if stepped:
        for (a,z),(b,z2) in zip(profile,profile[1:]):
            if b>a:
                f.box((x,(a+b)/2,z+.055),(.37,b-a+.16,.15),'charcoal')


def house(api,name,x,y,w,d,yaw,levels,kind,seed):
    rng = random.Random(seed)
    f = Frame(api,name,x,y,yaw)
    floor=.42
    eave=floor+3.13*levels+rng.uniform(-.10,.16)
    rise=d*(.27 if kind=='hall' else rng.uniform(.23,.31))
    hip=kind in ('hall','gallery')
    f.box((0,0,.18),(w+.32,d+.34,.36),'stone_dark')
    f.box((0,0,.37),(w+.43,d+.43,.11),'stone')
    f.box((0,0,(floor+eave)*.5),(w,d,eave-floor),'plaster')
    f.box((0,0,.66),(w+.09,d+.10,.48),'stone_light')
    bays=max(2,round(w/3.18)); span=w/bays
    for side in (-1,1):
        y0=side*(d/2+.058)
        f.box((0,y0,eave-.20),(w+.13,.18,.24),'wood')
        for j in range(bays+1):
            f.box((-w/2+j*span,y0,(floor+eave)*.5),(.17,.19,eave-floor),'wood')
        for j in range(bays):
            xc=-w/2+(j+.5)*span
            if kind=='teashop' and side<0:
                # The market-facing counter is open, with a single recessed public door.
                if j==0:
                    f.box((xc,y0,1.74),(2.49,.18,1.52),'ink')
                    f.box((xc,y0-.35,.98),(2.60,.82,.17),'wood')
                    for i in range(4):
                        jar(f,xc-.76+i*.49,y0-.40,1.07,.36)
                    for i in (-1,1):
                        f.box((xc+i*1.10,y0-.10,1.78),(.29,.09,1.39),'pale_wood')
                elif j==1:
                    f.box((xc,y0,1.76),(1.68,.16,2.72),'ink')
                    f.box((xc-.60,y0-.21,1.70),(.42,.13,2.56),'wood',-.36)
                else:
                    window(f,xc,y0,1.16,1.82,1.18,-1)
                if j==2:
                    window(f,xc,y0,4.30,1.73,1.23,-1)
                else:
                    f.box((xc,y0,4.92),(2.76,.19,2.19),'ink')
                    for s in (-1,1):
                        f.box((xc+s*1.22,y0-.13,4.92),(.30,.17,2.01),'lacquer')
                continue
            if side==-1 and (j==bays//2 or kind in ('hall','gallery') and j in (1,2)):
                f.box((xc,y0-.02,1.65),(span*.65,.16,2.46),'ink')
                for door in (-1,1):
                    f.box((xc+door*span*.159,y0-.112,1.62),(span*.28,.10,2.28),'wood')
                    for z in (.85,1.35,2.35):
                        f.box((xc+door*span*.159,y0-.166,z),(span*.23,.036,.059),'pale_wood')
                f.box((xc,y0-.35,.22),(span*.90,.75,.23),'stone_light')
            else:
                window(f,xc,y0,.98,span*.68,1.49,side)
            if levels==2:
                window(f,xc,y0,3.93,span*.79,1.74,side)
        if levels==2:
            f.box((0,y0,3.42),(w+.20,.28,.25),'wood')
    for side in (-1,1):
        f.box((side*w/2,0,eave-.23),(.2,d+.1,.24),'wood')
        if not hip:
            gable(f,side*(w/2+.04),d+.20,eave,rise,kind=='firewall')
    if kind in ('hall','gallery','shop','teashop'):
        balcony=levels==2 and (hip or kind=='teashop')
        proj=.98 if balcony else .80
        f.box((0,-d/2-proj*.48,3.41),(w+.25,proj+.24,.21),'wood')
        for j in range(bays+1):
            xc=-w/2+j*span
            f.box((xc,-d/2-proj,1.93),(.19,.19,3.18),'wood')
            if balcony:
                f.box((xc,-d/2-proj,3.97),(.115,.115,1.05),'wood')
        if balcony:
            f.box((0,-d/2-proj,4.44),(w+.23,.14,.13),'pale_wood')
            for j in range(bays*4):
                f.box((-w/2+(j+.5)*span/4,-d/2-proj,3.95),(.072,.09,.89),'wood')
        else:
            vs=[(-w*.52,-d/2,3.57),(w*.52,-d/2,3.57),(w*.52,-d/2-proj-.27,3.27),(-w*.52,-d/2-proj-.27,3.27)]
            f.mesh(vs,[(3,2,1,0)],rng.choice(('reed','sand','jade')))
        for sx in (-1,1):
            lantern(f,sx*w*.37,-d/2-proj,2.33)
    if kind=='teashop':
        y0=-d/2
        for j in range(8):
            t=j/7
            awning=[(-4.32,y0-.12-t*1.56,3.54-t*.59),(-.90,y0-.12-t*1.56,3.54-t*.59),
                    (-.90,y0-.12-(t+.11)*1.56,3.54-(t+.11)*.59),(-4.32,y0-.12-(t+.11)*1.56,3.54-(t+.11)*.59)]
            f.mesh(awning,[(3,2,1,0)],'indigo' if j%4 else 'moss')
        f.box((2.95,y0-1.11,5.13),(1.36,.18,1.74),'gilt')
        f.box((2.95,y0-1.23,5.13),(1.21,.09,1.58),'lacquer')
        lettering(api,f,'茶 · tea house tablet','茶',(2.95,y0-1.29,5.13),1.19,'paper')
        for xc in (-3.58,-.22):
            f.line([(xc,y0-1.76,2.94),(xc,y0-1.76,3.03),(xc,y0-.22,3.75)],.047,'wood')
    roof(f,w+.93,d+1.46,eave+.13,rise,rng,hip, .73 if hip else .29)
    f.batch.finish()


# Shop fronts face a shared lane. Alternating deep and shallow lots give each block a back lane.
# x, y, frontage, depth, clockwise-from-south orientation, storeys, treatment.
LOTS = [
    ('West granary',-23,-25,12,6,0,1,'firewall'),('Vat makers',-9,-26,10.1,6.2,0,1,'shop'),
    ('Rice exchange',5,-25,12,7.2,0,2,'gallery'),
    ('Oil press',-5.7,-14,7.6,5.3,180,2,'firewall'),('Dyer workshop',5,-10.1,10.3,5.3,180,1,'shop'),
    ('Bamboo merchants',15.2,-15.9,7.1,5.1,-88,1,'plain'),('Salt measure office',1,15.6,9.0,5.5,4,1,'shop'),
    ('Hinge makers',-12,16.1,10.6,6.3,-3,1,'shop'),('Mulberry court',-24,16.5,9.2,6.3,0,2,'firewall'),
    ('Weavers south hall',-19,27.0,13.4,6,-3,1,'shop'),('Weavers east wing',-5.8,29.3,9.6,5.4,90,1,'plain'),
    ('Weavers north hall',-19.6,38.0,12,6,177,1,'firewall'),('Ink shop',-21.0,49.4,8,6,-16,2,'gallery'),
    ('Mountain herb shop',-9.7,53.1,9.8,5.6,92,1,'shop'),('North gate inn',-18,57.8,7,4,0,1,'plain'),
    ('Paper merchants',13.3,27,9.2,5.1,-11,1,'shop'),('Letter block cutters',24.0,25.4,7.4,4.4,0,1,'firewall'),
    ('North cloth hall',19,54.6,14,7.4,-9,2,'firewall'),('Tea leaf depot',36.6,56.0,9,6,84,1,'shop'),
    ('Rear silk mill',58.3,55.8,20,6.7,5,2,'firewall'),('Mill store',79.3,50.5,9.1,5.3,73,1,'plain'),
    ('Stonecutters',27.8,45.8,7.5,4.6,13,1,'plain'),('Indigo dye house',44,46.6,14.8,6,-6,1,'firewall'),
    ('Loom shed',82.6,41.1,8.2,6.1,76,1,'shop'),('Eastern lantern workshop',85,24,9.8,6,90,1,'firewall'),
    ('East court gate house',78.0,13.9,8.9,5.0,96,1,'plain'),('听潮茶楼 · square-front tea house',59.8,5.4,9.2,5.0,-90,2,'teashop'),
    ('Brush makers',70.6,5.1,9.8,5.6,-5,1,'firewall'),('East clay workshop',85.4,4.5,10,5.8,90,1,'plain'),
    ('Stable loft',65,-6.1,10,6.2,-12,2,'shop'),('Stable block',79.2,-6.6,10,4.7,84,1,'plain'),
    ('Tanners yard',78.8,-17.7,10.5,5.5,2,1,'firewall'),('Rear packhouse',63.2,-24,11,6,-4,2,'firewall'),
    ('South lane inn',47.1,-28.1,14.1,5.3,174,2,'gallery'),
]

# Keep the original lot order in both the collision bake and packed GLB.
BUILDING_IDS={row[0]:i for i,row in enumerate(LOTS)}
BUILDING_IDS.update({
    '望潮阁 · three-storey river belvedere':len(LOTS),
    '望潮阁 · gilded tower board':len(LOTS),
    '茶 · tea house tablet':next(i for i,row in enumerate(LOTS) if row[-1]=='teashop'),
    '南街 · merchant banners and silk dryers':BUILDING_IDS['South lane inn'],
})


def rounded(f, center, radii, mat, segments=10):
    """Faceted sack, jar belly or other rounded form, with small flat caps."""
    x,y,z=center
    rx,ry,rz=radii
    rings=[(.07,-1),(.64,-.76),(.95,-.28),(1,.16),(.82,.67),(.32,.95),(.06,1)]
    vs=[(x+rx*r*math.cos(i*math.tau/segments),y+ry*r*math.sin(i*math.tau/segments),z+rz*h)
        for r,h in rings for i in range(segments)]
    fs=[(j*segments+i,j*segments+(i+1)%segments,(j+1)*segments+(i+1)%segments,(j+1)*segments+i)
        for j in range(len(rings)-1) for i in range(segments)]
    fs.extend([tuple(reversed(range(segments))),tuple(range((len(rings)-1)*segments,len(vs)))])
    f.mesh(vs,fs,mat)


def crate(f,x,y,z,w=.94,d=.72,h=.71):
    f.box((x,y,z+h/2),(w,d,h),'pale_wood')
    for s in (-1,1):
        xp=x+s*w*.37
        f.box((xp,y,z+h+.009),(.061,d+.025,.043),'wood')
        for front in (-1,1):
            f.box((xp,y+front*d*.51,z+h*.5),(.065,.038,h),'wood')
    f.beam((x-w*.46,y-d*.52,z+.06),(x+w*.46,y-d*.52,z+h-.08),.045,.076,'wood')


def jar(f,x,y,z,s):
    rounded(f,(x,y,z+.41*s),(.36*s,.36*s,.44*s),'jade')
    f.tube((x,y,z+.73*s),(x,y,z+.91*s),.17*s,.185*s,'roof',10)
    f.tube((x,y,z+.88*s),(x,y,z+.94*s),.216*s,.216*s,'jade',10)


def store_goods(f,x,y,flavour,rng):
    if flavour=='tea':
        for j in range(3):
            for k in range(2):
                crate(f,x+k*.96,y+j*.75,0,h=.66)
        for j in range(2):
            crate(f,x+.28,y+j*.8,.67,h=.62)
    elif flavour=='jars':
        for j in range(2):
            for k in range(3):
                jar(f,x+.8*k,y+.85*j,0,rng.uniform(.78,1.19))
    else:
        for j in range(3):
            for k in range(2):
                rounded(f,(x+k*.90,y+j*.67,.35),(.51,.38,.37),'reed')
            rounded(f,(x+.45,y+j*.67,.86),(.46,.33,.31),'sand')


def canopy(f,x,y,z,w,d,mat):
    # A dipped cloth membrane is stretched between four pegged bamboo poles.
    for sx in (-1,1):
        for sy in (-1,1):
            f.tube((x+sx*w*.48,y+sy*d*.47,0),(x+sx*w*.48,y+sy*d*.47,z+.28),.075,.050,'pale_wood',7)
    nx,ny=12,5
    def p(i,j):
        u,v=i/nx,j/ny
        return (x+w*(u-.5),y+d*(v-.5),
                z-.39*math.sin(math.pi*u)-.14*math.sin(math.pi*v)+(v-.5)*.29+.026*math.sin(12*math.pi*u))
    vs=[p(i,j) for j in range(ny+1) for i in range(nx+1)]
    fs=[(j*(nx+1)+i,j*(nx+1)+i+1,(j+1)*(nx+1)+i+1,(j+1)*(nx+1)+i)
        for j in range(ny) for i in range(nx)]
    f.mesh(vs,fs,mat)
    for j in (0,ny):
        edge=[p(i,j) for i in range(nx+1)]
        f.line(edge,.047,'wood',4)
        for i in range(nx):
            a,b=edge[i:i+2]
            f.mesh([a,b,(b[0],b[1],b[2]-.12),(a[0],a[1],a[2]-.14)],[(0,1,2,3)],mat)


def stall(api,name,x,y,angle,flavour,mat,width=4.34):
    rng=random.Random(name)
    f=Frame(api,name,x,y,angle)
    depth=2.23 if width<6 else 3.65
    height=2.72 if width<6 else 3.68
    canopy(f,0,0,height,width,depth,mat)
    if width>6:
        # Side boards, fringe and stacked merchandise fill both wings of the market tent.
        for side in (-1,1):
            x0=side*(width/2-1.13)
            f.box((x0,-.05,1.03),(1.88,1.38,.14),'wood')
            for foot in (-1,1):
                f.box((x0+foot*.66,-.05,.55),(.15,.84,.93),'wood')
            for j in (-1,0,1):
                if flavour=='jars':
                    jar(f,x0+j*.5,-.12,1.10,.57)
                else:
                    rounded(f,(x0+j*.47,-.16,1.29),(.27,.38,.21),'reed')
        for j in range(3):
            rounded(f,(-width*.37+j*.96,depth*.28,.41),(.57,.40,.40),'sand')
    f.box((0,-.13,1.06),(3.75,1.15,.14),'pale_wood')
    for sx in (-1,1):
        for sy in (-1,1):
            f.box((sx*1.61,sy*.43,.51),(.13,.13,1.02),'wood')
    if flavour=='jars':
        for i in range(6):
            jar(f,-1.47+i*.55,-.12,1.13,rng.uniform(.42,.66))
    elif flavour=='tea':
        for i in range(5):
            crate(f,-1.32+i*.64,-.10,1.13,.50,.52,rng.uniform(.28,.39))
    else:
        for i in range(4):
            rounded(f,(-1.23+i*.79,-.10,1.30),(.34,.26,.21),'sand')
    for sx in (-1,1):
        rounded(f,(sx*1.03,-.17,.36),(.51,.37,.36),'reed')
    f.batch.finish()


def market_square(api):
    rng=random.Random(4102)
    f=Frame(api,'砚坪 · market flagstones and hand-cut seal',35,8)
    w,d=28,24
    # A continuous pale slab is cut by sets of irregular, flush paving joints.
    f.box((0,0,.076),(w,d,.14),'stone_light')
    for side in (-1,1):
        f.box((0,side*(d*.5-.24),.154),(w-.04,.42,.025),'stone')
        f.box((side*(w*.5-.24),0,.155),(.42,d-.03,.025),'stone')
    rows=13
    for j in range(rows):
        y=-d*.5+.43+(d-.86)*j/rows
        for a in range(4):
            x=-w*.5+.44+a*(w-.88)/4
            f.box((x+(w-.88)/8,y,.155),((w-.88)/4-.16,.025,.016),'stone')
        step=2.95
        x=-w*.5+.44+((.6+j*.47)%1)*step
        while x<w*.5-.40:
            f.box((x,y+(d-.86)/rows*.5,.156),(.026,(d-.86)/rows-.06,.018),'stone')
            x+=rng.uniform(2.65,3.4)
    # The square's worn cinnabar seal reads 山水, drawn as two incised seal characters.
    f.box((0,0,.177),(6.04,4.42,.048),'vermilion')
    for side in (-1,1):
        f.box((0,side*1.96,.205),(5.65,.094,.026),'sand')
        f.box((side*2.76,0,.205),(.094,3.97,.026),'sand')
    letters=[[(-2.28,.9),(-2.28,-1.23),(-.38,-1.23),(-.38,.97)],
             [(-1.34,1.43),(-1.34,-1.25)],[(1.36,1.46),(1.36,-1.17),(1.18,-1.44),(.85,-1.40)],
             [(.23,.52),(.97,.52),(.86,-.13),(.57,-.62),(.17,-.91)],
             [(2.35,1.0),(1.92,.60),(1.58,.42)],[(1.41,.72),(1.69,.02),(1.97,-.51),(2.45,-.90)]]
    for path in letters:
        f.line([(x,y,.213) for x,y in path],.079,'paper',6)
    for _ in range(50):
        x=rng.uniform(-2.97,2.97)
        y=rng.choice((-1,1))*rng.uniform(2.04,2.20)
        f.box((x,y,.209),(rng.uniform(.025,.22),rng.uniform(.022,.062),.016),'stone_light',rng.uniform(-.6,.6))
    f.batch.finish()


def pony(f,x,y,s,mat):
    def p(u,v,z):
        return (x+s*u,y+s*v,z*s)
    rounded(f,p(0,0,1.05),(.78*s,.27*s,.38*s),mat)
    rounded(f,p(-.48,0,1.06),(.39*s,.30*s,.44*s),mat)
    f.tube(p(.43,0,1.18),p(.78,0,1.74),.247*s,.158*s,mat,8)
    rounded(f,p(.84,0,1.73),(.245*s,.156*s,.218*s),mat)
    f.tube(p(.93,0,1.69),p(1.18,0,1.55),.128*s,.117*s,mat,8)
    for side in (-1,1):
        f.tube(p(.76,.085*side,1.85),p(.72,.12*side,2.06),.067*s,.014*s,'wood',5)
        for pos in (-.50,.48):
            delta=.115*side if pos>0 else -.095*side
            mid=(pos+delta,.175*side,.55)
            f.tube(p(pos,.162*side,.91),p(*mid),.113*s,.070*s,mat,6)
            f.tube(p(*mid),p(pos+delta*1.5,.20*side,.08),.067*s,.046*s,mat,6)
            f.tube(p(pos+delta*1.5,.20*side,.045),p(pos+delta*1.5+.035,.20*side,.135),.080*s,.052*s,'ink',6)
    f.line([p(-.68,0,1.28),p(-.92,0,1.06),p(-.91,.05,.74),p(-.96,.09,.52)],.105*s,'charcoal')
    f.line([p(.40,0,1.42),p(.55,0,1.62),p(.73,0,1.88)],.082*s,'charcoal')


def horse_market(api):
    f=Frame(api,'马市 · paddock and tethering rails',66,-15,-5)
    for y in (-3.1,3.1):
        for x in (-5,-2.5,0,2.5,5):
            f.tube((x,y,0),(x,y,1.46),.117,.098,'wood')
        for z in (.66,1.22):
            f.beam((-5,y,z),(5,y,z),.12,.12,'pale_wood')
    for x in (-5,5):
        for z in (.62,1.23):
            f.beam((x,-3,z),(x,3,z),.11,.12,'pale_wood')
    for x,y,s,mat in ((-2.8,-1,1.10,'wood'),(.4,1.26,1.02,'stone_dark'),(2.6,-1.06,.94,'pale_wood')):
        pony(f,x,y,s,mat)
    f.box((-1.3,2.40,.49),(3,.55,.57),'wood')
    f.box((-1.3,2.40,.79),(2.83,.42,.08),'reed')
    f.batch.finish()


def court_wall(f,a,b,h):
    ax,ay=a
    bx,by=b
    for z,width,height,mat in ((h/2,.27,h,'plaster'),(.22,.33,.44,'stone'),(h+.035,.39,.16,'roof')):
        f.beam((ax,ay,z),(bx,by,z),width,height,mat)
    for x,y in (a,b):
        f.box((x,y,h*.51),(.42,.42,h*1.03),'plaster')
        f.box((x,y,h+.13),(.56,.54,.20),'charcoal')


def yards(api):
    rows=[('织户内院 · weavers court',-19,32.5,0,6.8,2.15),('茶栈内院 · depot court',37,59.1,4,6.6,2.05),
          ('纸行内院 · drying yard',70.7,36.3,-4,6.5,2.2),('油坊内院 · press yard',-5.0,-19.7,0,5.3,1.9)]
    for i,(name,x,y,angle,w,h) in enumerate(rows):
        f=Frame(api,name,x,y,angle)
        for s in (-1,1):
            court_wall(f,(s*w,-1.90),(s*w,1.90),h)
        court_wall(f,(-w,-1.90),(-w*.55,-1.90),h*.86)
        court_wall(f,(w*.42,-1.90),(w,-1.90),h*.86)
        store_goods(f,-w+.8,.02,('jars','tea','sacks','jars')[i],random.Random(i))
        f.batch.finish()


def teahouse(api):
    from landscape import ground_height
    x,y = -70.5,4.4
    h=ground_height(x,y)+.06
    f=Frame(api,'溪亭 · open teahouse on the mountain path',x,y,15,h)
    f.box((0,0,.14),(7.6,4.8,.28),'stone')
    for x0 in (-3.25,0,3.25):
        for y0 in (-1.88,1.88):
            f.tube((x0,y0,.27),(x0,y0,3.56),.145,.114,'wood',8)
            for dx in (-.46,.46):
                if abs(x0+dx)<3.7:
                    f.beam((x0,y0,2.84),(x0+dx,y0,3.41),.1,.11,'wood')
    for y0 in (-1.88,1.88):
        f.box((0,y0,3.46),(7.31,.24,.30),'wood')
    roof(f,8.48,5.84,3.57,1.58,random.Random(792),True,.65)
    for j in (-1,1):
        tx=j*1.58
        f.box((tx,.09,1.06),(1.45,.92,.10),'pale_wood')
        f.box((tx,.09,.68),(.23,.25,.70),'wood')
        for by in (-.68,.89):
            f.box((tx,by,.68),(1.40,.36,.11),'wood')
            for side in (-1,1):
                f.box((tx+side*.48,by,.46),(.14,.18,.38),'wood')
        jar(f,tx,.10,1.11,.38)
        lantern(f,tx,-1.90,2.31)
    hanger_x = -3.18
    f.box((hanger_x,-2.54,2.59),(.12,1.2,.12),'wood')
    f.box((hanger_x,-3.01,1.91),(.095,.87,1.28),'sand')
    f.batch.finish()


def ferry_shed(api):
    # The southern bank meets the deck by way of a timber landing; boats belong to the landscape.
    f=Frame(api,'埠头 · stilt warehouse and parcel landing',14,-54,-3,-.26)
    w,d=9.1,4.6
    for x in (-w*.45,0,w*.45):
        for y in (-2.3,0,2.3,4.0):
            f.tube((x,y,-2.0),(x,y,.59),.18,.155,'wood')
    for j in range(19):
        f.box((0,-2.5+j*.356,.54),(w,.345,.15),'pale_wood' if j%3 else 'wood')
    for x in (-3.65,3.65):
        for y in (-1.87,1.87):
            f.box((x,y,2.57),(.19,.19,3.94),'wood')
        f.box((x,0,4.47),(.24,4.06,.22),'wood')
        f.beam((x,-1.85,3.12),(x,-.58,4.40),.14,.15,'wood')
    f.box((0,-1.88,2.06),(7.5,.16,2.84),'pale_wood')
    for i in range(29):
        f.box((-3.64+i*.26,-1.98,2.06),(.025,.06,2.81),'wood')
    roof(f,8.63,5.60,4.51,1.22,random.Random(111),False,.22)
    for j in range(3):
        for k in range(2):
            crate(f,-2.92+j*1.14,-1.13+k*.85,.63)
            if j%2==0:
                crate(f,-2.85+j*1.14,-1.10+k*.85,1.35,.79,.67,.58)
    for j in range(5):
        rounded(f,(1.0+j*.46, .2+.25*(j%2),.96),(.46,.38,.34),'reed')
    for x in (-3.78,3.79):
        f.tube((x,3.85,.56),(x,3.85,1.45),.145,.165,'wood')
    f.batch.finish()


def build_town(api):
    lived_in_streets(api)
    tide_pavilion(api)
    merchant_lanes(api)
    market_square(api)
    for i, row in enumerate(LOTS):
        name, x,y,w,d,yaw,levels,kind=row
        house(api,name,x,y,w,d,yaw,levels,kind,1801+i)
    for row in [('陶市 · cinnabar cloth and glazed jars',25.0,18.7,-7,'jars','faded_red',9.25),
                ('盐摊 · salt measures',26.3,-3.6,4,'tea','jade',8.25),('药材 · herb seller',34.1,-3.8,-7,'sacks','reed',4.55),
                ('东街茶引 · tea broker',51.4,14.8,83,'tea','jade',7.45),('布庄 · bolts of cloth',17.7,-1.8,2,'sacks','sand',4.4)]:
        stall(api,*row)
    yards(api)
    horse_market(api)
    teahouse(api)
    ferry_shed(api)


def foliage(f,p,rx,ry,height,rng,pigment):
    """An open-brushed mass, made from three offset contours with broken edges."""
    x,y,z=p
    n=13
    start=rng.random()*math.tau
    outline=[rng.uniform(.77,1.14) for _ in range(n)]
    vs=[]
    for layer,(radius,dz) in enumerate(((.52,-.56),(1,-.03),(.83,.35),(.31,.64))):
        for i in range(n):
            angle=start+math.tau*i/n+(layer%2)*.12
            r=radius*outline[i]*rng.uniform(.92,1.07)
            vs.append((x+rx*r*math.cos(angle),y+ry*r*math.sin(angle),z+height*(dz+rng.uniform(-.12,.12))))
    fs=[(k*n+i,k*n+(i+1)%n,(k+1)*n+(i+1)%n,(k+1)*n+i) for k in range(3) for i in range(n)]
    fs.extend([tuple(reversed(range(n))),tuple(range(3*n,4*n))])
    f.mesh(vs,fs,pigment)


def courtyard_tree(api,name,x,y,h,r,seed,willow=False):
    rng=random.Random(seed)
    f=Frame(api,name,x,y,rng.uniform(0,360))
    f.box((0,0,.10),(2.03,1.77,.19),'stone')
    f.box((0,0,.21),(1.72,1.46,.08),'shadow')
    elbow=(.21,-.17,h*.34)
    fork=(-.19,.09,h*.59)
    f.tube((0,0,.1),elbow,.31,.225,'ink')
    f.tube(elbow,fork,.23,.15,'ink')
    spread=rng.uniform(-.5,.5)
    centers=[]
    for i in range(6):
        a=math.tau*i/6+spread+rng.uniform(-.18,.18)
        reach=r*rng.uniform(.60,.77)
        dx,dy=math.cos(a),math.sin(a)
        mid=(dx*reach*.43,dy*reach*.43,h*rng.uniform(.61,.72))
        tip=(dx*reach,dy*reach,h*rng.uniform(.68,.88))
        start=elbow if i%3==0 else fork
        f.tube(start,mid,.18 if i%3==0 else .13,.093,'charcoal')
        f.tube(mid,tip,.10,.052,'wood')
        centers.append((tip[0],tip[1],tip[2]+h*.037))
        for side in (-1,1):
            tx=tip[0]+side*dy*r*.27
            ty=tip[1]-side*dx*r*.27
            tz=tip[2]+rng.uniform(.56,1.08)
            f.tube(mid,(tx,ty,tz),.065,.024,'wood',6)
            centers.append((tx,ty,tz))
    centers.extend([(-.33,.11,h),(.46,-.15,h*.95)])
    for i,(cx,cy,cz) in enumerate(centers):
        rad=r*rng.uniform(.29,.48)
        mat=rng.choices(('ink','charcoal','jade','shadow'),weights=(18,39,26,17))[0]
        foliage(f,(cx,cy,cz),rad,rad*rng.uniform(.70,1),rad*(.96 if willow else 1.21),rng,mat)
        if willow and i<18:
            for _ in range(4):
                a=rng.uniform(0,math.tau)
                u,v=math.cos(a),math.sin(a)
                sx,sy=cx+u*rad*.78,cy+v*rad*.78
                drop=rng.uniform(1.3,2.65)
                # Three flat leaves on one drooping brush stroke read at the driver's distance.
                end=(sx+u*.22,sy+v*.22,cz-drop)
                f.line([(sx,sy,cz+.04),(sx+u*.25,sy+v*.25,cz-drop*.56),end],.022,'jade',4)
                for j in range(3):
                    t=.25+j*.26
                    lx=sx+u*.21; ly=sy+v*.21; lz=cz-drop*t
                    direction=-1 if j%2 else 1
                    f.mesh([(lx,ly,lz),(lx+.15*direction+.06,ly-.09,lz-.16),
                            (lx+.25*direction,ly-.14,lz-.38),(lx+.12*direction-.05,ly-.04,lz-.20)],
                           [(0,1,2,3)],'jade')
    f.batch.finish()


def blocks_and_alleys(api):
    floor=Frame(api,'里坊 · courtyard aprons and stone alleys',0,0)
    # Interlocking ground patches identify neighbourhoods. The three paved roads pass above.
    blocks=[
        ('sand',[(-30,-32),(16,-32),(18,-27),(17,-20),(12,-16),(14,-11),(11,-5),(-1,-4),(-10,-7),(-10,-18),(-30,-19)]),
        ('stone_light',[(-30,12),(-1,10),(8,17),(6,26),(1,37),(-5,45),(-4,60),(-18,61),(-29,49)]),
        ('sand',[(7,19),(16,13),(25,14),(30,22),(32,30),(16,34),(7,29)]),
        ('stone_light',[(9,61),(11,48),(21,42),(37,40),(48,34),(59,35),(64,43),(81,42),(86,51),(76,60)]),
        ('sand',[(49,28),(53,13),(55,1),(57,-11),(73,-21),(88,-15),(89,32),(82,39),(58,38)]),
        ('stone_light',[(39,-32),(67,-31),(81,-23),(77,-17),(59,-15),(48,-20)])]
    for mat,p in blocks:
        floor.mesh([(x,y,.033) for x,y in p],[tuple(range(len(p)))],mat)
    paths=[([(-28,21),(-15,21.7),(-4,21.6),(4.4,21),(12,19.5),(20,16.4)],2.35),
           ([(-29,44),(-20,44.3),(-10.6,44.8),(-1,42),(7,38.3)],2.05),
           ([(18,61),(19,48.9),(31,48.8),(49,50),(66,49.1),(81,48.1)],2.08),
           ([(47,25.4),(59,24.6),(72,23.9),(82,25.1),(88,29.2)],2.6),
           ([(52,11.2),(58,11.4),(69,10.3),(76.4,9.5),(83,10.6)],2.1),
           ([(-27,-20.5),(-11.4,-20.4),(2.4,-20.2),(11.5,-17.9),(18.3,-14.5),(21,-11)],2.25),
           ([(60,-17.2),(54,-21),(51,-23),(47,-21)],1.9)]
    for pts,w in paths:
        vs=[]
        for i,(x,y) in enumerate(pts):
            last=pts[max(i-1,0)]; nxt=pts[min(i+1,len(pts)-1)]
            dx,dy=nxt[0]-last[0],nxt[1]-last[1]
            mag=math.hypot(dx,dy)
            vs.extend([(x-dy/mag*w*s,y+dx/mag*w*s,.056) for s in (-.5,.5)])
        floor.mesh(vs,[(2*j,2*j+2,2*j+3,2*j+1) for j in range(len(pts)-1)],'stone')
        for j in range(len(pts)-1):
            ax,ay=pts[j]; bx,by=pts[j+1]; dx,dy=bx-ax,by-ay
            dist=math.hypot(dx,dy); nx,ny=-dy/dist,dx/dist
            for i in range(1,math.ceil(dist/1.33)):
                t=i*1.33/dist; x,y=ax+dx*t,ay+dy*t
                floor.line([(x-nx*w*.46,y-ny*w*.46,.073),(x+nx*w*.46,y+ny*w*.46,.073)],.024,'stone_dark',4)
    floor.batch.finish()

    courtyards=[('香樟巷 · camphor and dyers’ brick wall',[(0,24.2),(.4,30.1),(-4.1,34.7)],2.0),
                ('石库门 · market storeroom wall',[(20.3,-9.9),(24.8,-11.2),(30,-11.4)],1.65),
                ('北郭书坊 · printer courtyard',[(48.8,38.9),(50.7,40.0),(53.2,41.1)],1.85)]
    for i,(name,pts,h) in enumerate(courtyards):
        f=Frame(api,name,0,0)
        for a,b in zip(pts,pts[1:]):
            court_wall(f,a,b,h)
            ax,ay=a; bx,by=b
            for j in range(1,5):
                f.beam((ax,ay,h*j/5),(bx,by,h*j/5),.285,.031,'stone_dark')
        x,y=pts[0]
        store_goods(f,x+.49,y+.52,('jars','tea','sacks','jars')[i],random.Random(611+i))
        f.batch.finish()


def lived_in_streets(api):
    blocks_and_alleys(api)
    trees=[('樟荫 · west weavers’ camphor',-5.5,42.1,9.2,4.1,True),
           ('榉树 · paper-makers’ garden',3.1,24,7.2,3.5,False),
           ('秤铺巷 · old courtyard pear',14,16.9,6.2,2.8,False),
           ('水槐 · southern dye yard',14.1,-26.5,8.6,3.6,False),
           ('河柳 · reed market willow',12.4,-3.7,8.5,3.5,True),
           ('砚坪老樟 · market camphor',32.3,-9.1,9.6,4.0,False),
           ('香樟 · silk merchants’ court',17.4,47.5,8.0,2.9,False),
           ('西河柳 · west square willow',53.2,15.0,7.6,2.7,True),
           ('染坊榆 · east yard elm',55.2,42.3,8.7,3.3,False),
           ('北库桑树 · northern mulberry',83.8,35.4,7.8,3.2,False),
           ('马市榆 · stable shade',58.8,-17.7,7.4,3.1,False)]
    for i,(name,x,y,h,r,willow) in enumerate(trees):
        courtyard_tree(api,name,x,y,h,r,1917+i,willow)
    for name,x,y,ang,w,d,cloth in [('染布天井 · drying fabric',-13.0,32.5,2,6.0,2.80,'jade'),
            ('会馆廊棚 · tea guild work yard',44.9,59.2,8,6.8,2.6,'reed'),
            ('篾匠铺 · wicker workshop',57,10.4,4,5.4,2.87,'faded_red')]:
        f=Frame(api,name,x,y,ang)
        canopy(f,0,0,3.0,w,d,cloth)
        store_goods(f,-w*.32,-d*.31,'sacks',random.Random(name))
        f.batch.finish()


def swept_roof(f,w,d,h,rise,gable=False):
    """A tiled hip roof, or the pavilion's half-hip roof with vertical upper gables."""
    a,b=w*.5,d*.5
    cx=a-.73*b
    shoulder=.39 if gable else 0
    angles=range(15)
    def pos(u,v,s):
        flare=max(0,(v-shoulder)/(1-shoulder))
        span=cx+(a-cx)*flare
        z=h+rise*(1-v)**1.55+abs(u)**5*(.18+1.12*v**2)
        return (u*span,s*b*v,z)
    for side in (-1,1):
        verts=[pos(-1+2*i/32,j/14,side) for j in angles for i in range(33)]
        faces=[(j*33+i,j*33+i+1,(j+1)*33+i+1,(j+1)*33+i) for j in range(14) for i in range(32)]
        f.mesh(verts,faces if side>0 else [tuple(reversed(q)) for q in faces],'roof')
        for i in range(47):
            u=-1+2*i/46
            pts=[pos(u,j/8,side) for j in range(9)]
            f.line([(x,y,z+.063) for x,y,z in pts],.083,'charcoal' if i%6 else 'roof_light',5)
        for i in range(16):
            start=pos(-1+i/8,1,side);end=pos(-1+(i+1)/8,1,side)
            f.beam(start,end,.25,.27,'lacquer')
        for sx in (-1,1):
            pts=[pos(sx,shoulder+(1-shoulder)*j/9,side) for j in range(10)]
            f.line([(x,y,z+.12) for x,y,z in pts],.163,'charcoal',7)
            x,y,z=pts[-1]
            f.line([(x-sx*.37,y-side*.40,z+.02),(x,y,z+.23),(x+sx*.40,y+side*.32,z+.72)],.12,'charcoal')
    for sx in (-1,1):
        verts=[]
        for j in range(13):
            v=shoulder+(1-shoulder)*j/12
            edge=pos(sx,v,1)
            for i in range(13):
                u=-1+i/6
                verts.append((edge[0],b*v*u,edge[2]-(1-abs(u)**2)*.36*v))
        f.mesh(verts,[(j*13+i,j*13+i+1,(j+1)*13+i+1,(j+1)*13+i) for j in range(12) for i in range(12)],'roof')
        for i in range(15):
            u=-1+i/7
            f.line([(pos(sx,v,1)[0],b*v*u,pos(sx,v,1)[2]-(1-abs(u)**2)*.36*v+.06)
                    for v in [shoulder+(1-shoulder)*j/8 for j in range(9)]],.075,'charcoal')
        if gable:
            base=pos(sx,shoulder,1)[2]
            pts=[(sx*cx,-b*shoulder,base),(sx*cx,b*shoulder,base),(sx*cx,0,h+rise+.12)]
            f.mesh(pts,[(0,1,2)],'lacquer')
            for side in (-1,1):
                f.beam(pts[2],pts[0 if side<0 else 1],.19,.20,'gilt')
            f.beam((sx*cx,-b*shoulder,base),(sx*cx,b*shoulder,base),.19,.22,'gilt')
    f.line([(x,0,h+rise+.20+.17*(abs(x)/cx)**4) for x in [-cx+2*cx*i/12 for i in range(13)]],.205,'charcoal',8)
    for sx in (-1,1):
        x=sx*cx;z=h+rise+.20
        f.line([(x-sx*.56,0,z),(x+.04*sx,0,z+.19),(x+.32*sx,0,z+.75),(x+.19*sx,0,z+1.02)],.16,'charcoal',7)
        f.tube((x+.16*sx,0,z+.88),(x-.13*sx,0,z+1.06),.17,.044,'gilt',6)


def side_lattice(f,x,cy,cz,a,b,shape):
    n=32 if shape=='moon' else 4
    contour=[(x,cy+a*math.cos(i*math.tau/n),cz+b*math.sin(i*math.tau/n)) for i in range(n)]
    f.mesh(contour,[tuple(range(n))],'ink')
    f.line(contour+[contour[0]],.115,'wood',8)
    inset=[(x-.062,cy+(y-cy)*.88,cz+(z-cz)*.88) for _,y,z in contour]
    f.line(inset+[inset[0]],.050,'gilt',6)
    # A diagonal grill clipped to a circular or diamond opening, with no bars on plaster.
    for sign in (-1,1):
        for offset in (-.98,-.52,0,.52,.98):
            pts=[]
            for j in range(97):
                u=-1+j/48;v=u*sign+offset
                inside=u*u+v*v<.79 if shape=='moon' else abs(u)+abs(v)<.89
                if inside: pts.append((x-.096,cy+a*u,cz+b*v))
            if len(pts)>1:f.beam(pts[0],pts[-1],.047,.047,'pale_wood')


def lettering(api,f,name,text,center,size,material):
    from presentation import brush_font, text_mesh
    import bpy
    from mathutils import Vector
    font=brush_font()
    plaque=text_mesh(api,name,text,font,material,size)
    plaque.location=f.point(center)
    plaque.rotation_mode='QUATERNION'
    plaque.rotation_quaternion=Vector((f.s,-f.c,0)).to_track_quat('Z','Y')
    bpy.data.fonts.remove(font)


def pavilion_stage(f,w,d,z0,ze,bays,upper=False):
    """Recessed enclosed hall, wraparound gallery, timber column rings and bracket sets."""
    w2,d2=w/2,d/2
    f.box((0,0,z0),(w+1.13,d+1.18,.32),'wood')
    corew,cored=w-3.6,d-3.15
    f.box((0,0,(z0+ze)*.5),(corew,cored,ze-z0),'plaster')
    west=-corew/2-.065
    for y in (-cored*.49,0,cored*.49):
        f.box((west,y,(z0+ze)*.5),(.21,.21,ze-z0),'lacquer')
    for z in (z0+.70,ze-.59):
        f.box((west,0,z),(.23,cored+.11,.18),'wood')
    if z0<4:
        for s in (-1,1):
            side_lattice(f,west-.13,s*cored*.244,z0+3.20,1.31,1.40,'moon')
    elif z0<14:
        for s in (-1,1):
            side_lattice(f,west-.13,s*cored*.245,z0+2.45,1.11,1.39,'diamond')
    else:
        side_lattice(f,west-.15,0,z0+2.05,1.41,1.16,'moon')
    for y in (-d*.27,d*.27):
        f.tube((-w2-.22,y,ze-.79),(-w2-.22,y,ze-.40),.029,.029,'wood',6)
        lantern(f,-w2-.22,y,ze-1.61)
    for side in (-1,1):
        for i in range(bays):
            xc=corew*((i+.5)/bays-.5)
            wall=side*(cored/2+.05)
            if side<0 and i==bays//2:
                dw=corew/bays*.86
                dh=min(4.00,ze-z0-.60)
                f.box((xc,wall,z0+dh*.50),(dw,.20,dh),'ink')
                for s in (-1,1):
                    f.box((xc+s*dw*.37,wall-.17,z0+dh*.5),(dw*.25,.19,dh-.11),'lacquer',s*.25)
                    for z in (.39,dh*.36,dh-.29):
                        f.box((xc+s*dw*.37,wall-.29,z0+z),(dw*.20,.065,.10),'gilt')
                if ze-z0-dh>.51:
                    window(f,xc,wall,z0+dh+.15,dw,ze-z0-dh-.35,side)
            else:
                outer=i in (0,bays-1)
                sill=1.32 if outer else .77
                window(f,xc,wall,z0+sill,corew/bays*(.61 if outer else .81),
                       ze-z0-sill-(.92 if outer else .73),side)
                if outer:
                    wpanel=corew/bays*.69
                    f.box((xc,wall+side*.094,z0+.81),(wpanel,.12,.56),'lacquer')
                    for j in (-1,1):
                        f.box((xc+j*wpanel*.26,wall+side*.166,z0+.81),(wpanel*.39,.035,.35),'wood')
        for i in range(bays+1):
            x=-w2+i*w/bays;y=side*d2
            f.tube((x,y,z0+.06),(x,y,ze-.31),.218,.183,'lacquer',10)
            f.tube((x,y,z0+.10),(x,y,z0+.40),.275,.242,'stone_light',10)
            for k in range(3):
                z=ze-.76+k*.235
                f.box((x,y+side*k*.13,z),(.46+.56*k,.47+.41*k,.20),'lacquer' if k%2==0 else 'gilt')
            if 0<i<bays:
                f.beam((x-.59,y,ze-.32),(x,y,ze-.90),.16,.15,'lacquer')
                f.beam((x,y,ze-.90),(x+.59,y,ze-.32),.16,.15,'lacquer')
        f.box((0,side*d2,ze-.12),(w+.93,.52,.38),'indigo')
        f.box((0,side*(d2+.28),ze-.1),(w+.75,.06,.082),'gilt')
    for side in (-1,1):
        for yy in (-d*.18,d*.18):
            x=side*w2
            f.tube((x,yy,z0),(x,yy,ze),.204,.186,'lacquer',8)
            f.box((x,yy,ze-.46),(.80,1.03,.31),'lacquer')
        f.box((side*w2,0,ze-.12),(.52,d+.91,.38),'indigo')
    for side in (-1,1):
        for is_front in (True,False):
            total=w+.70 if is_front else d+.7
            def at(t,z):
                return (t,side*(d2+.36),z) if is_front else (side*(w2+.35),t,z)
            n=max(4,round(total/1.30))
            for j in range(n+1):
                p=-total/2+j*total/n
                if is_front and not upper and side<0 and abs(p)<2.5: continue
                f.tube(at(p,z0+.1),at(p,z0+1.18),.086,.095,'lacquer',6)
                if j<n and not (is_front and not upper and side<0 and abs(p+total/(2*n))<3):
                    q=p+total/n
                    for h in (.39,1.03): f.beam(at(p,z0+h),at(q,z0+h),.11,.10,'lacquer')
                    f.beam(at(p,z0+.43),at(q,z0+.91),.071,.065,'pale_wood')


def tide_pavilion(api):
    f=Frame(api,'望潮阁 · three-storey river belvedere',64,30,-10)
    for z,w,d,thick,mat in ((.30,21.4,15.7,.60,'stone_dark'),(1,20.7,15,1.1,'stone'),
                              (1.72,21,15.3,.36,'stone_light'),(1.96,21.5,15.6,.17,'stone')):
        f.box((0,0,z),(w,d,thick),mat)
    for j in range(10):
        h=.2*(j+1);y=-12.2+j*.46
        f.box((0,y,h/2),(7,.47,h),'stone_light')
        for s in (-1,1):
            f.box((3.64*s,y,h/2+.14),(.36,.47,h+.28),'stone')
    for row in range(3):
        for j in range(9):
            yy=-6.65+j*1.64+(row%2)*.32
            f.box((-10.374,yy,.57+.43*row),(.075,1.56,.37),'stone_light' if (j+row)%5==0 else 'stone')
    for side in (-1,1):
        for j in range(5):
            y=-12.06+j*.94;z=.21+j*.40
            f.box((side*3.77,y,z+.39),(.43,.42,.84),'stone_light')
            f.tube((side*3.77,y,z+.79),(side*3.77,y,z+.99),.20,.081,'stone',8)
            if j<4:
                f.beam((side*3.77,y,z+.64),(side*3.77,y+.94,z+1.04),.13,.12,'stone')
    pavilion_stage(f,17.6,11.5,2.12,8.55,5)
    swept_roof(f,22.95,16.72,8.56,2.95)
    pavilion_stage(f,14.35,8.92,10.28,14.94,5,True)
    swept_roof(f,19.15,13.72,14.9,2.33)
    pavilion_stage(f,10.9,6.95,16.67,20.78,3,True)
    swept_roof(f,15.60,11.96,20.68,4.06,True)
    # A projecting board hangs from the upper gallery, darkened lacquer picked out in gold leaf.
    f.box((0,-3.86,19.70),(4.32,.28,1.16),'gilt')
    f.box((0,-4.025,19.70),(4.13,.09,1.0),'ink')
    for x in (-4.87,4.87):
        lantern(f,x,-3.99,19.14)
    f.batch.finish()
    lettering(api,f,'望潮阁 · gilded tower board','望潮阁',(0,-4.078,19.70),1.11,'gilt')


def covered_walk(api,name,x,y,angle,w):
    f=Frame(api,name,x,y,angle)
    n=max(3,round(w/3.1))
    f.box((0,0,.15),(w+.22,2.66,.30),'stone')
    for side in (-1,1):
        for i in range(n+1):
            xx=-w/2+w*i/n
            f.tube((xx,side*.99,.27),(xx,side*.99,3.24),.118,.102,'lacquer' if i in (0,n) else 'wood')
            f.tube((xx,side*.99,.25),(xx,side*.99,.52),.163,.152,'stone_light')
            f.beam((xx,side*.99,2.74),(xx+(.41 if i<n else -.41),side*.99,3.16),.12,.12,'wood')
        f.box((0,side*.99,3.21),(w+.49,.22,.27),'wood')
    roof(f,w+.65,3.55,3.22,.81,random.Random(name),False,.24)
    for i in range(n):
        if i%3:
            xx=-w/2+(i+.5)*w/n
            f.box((xx,.92,.70),(w/n-.31,.51,.13),'pale_wood')
            for d in (-.30,.30):
                f.box((xx+d*w/n,.92,.45),(.12,.41,.45),'wood')
    f.batch.finish()


def trade_flag(f,x,y,h,mat,p):
    f.tube((x,y,.1),(x,y,h+.55),.092,.059,'wood')
    f.beam((x-.11,y,h+.32),(x+1.47,y,h+.32),.09,.09,'pale_wood')
    verts=[];faces=[]
    for j in range(9):
        t=j/8
        for i in range(6):
            u=i/5
            sway=.18*math.sin(2.7*t+p)+.26*math.sin(5*u+3*t)*(.24+.76*t)
            verts.append((x+.17+1.18*u+.18*t,y+sway,h+.30-t*(2.33+.16*math.sin(math.pi*u))))
            if i and j:
                a=j*6+i
                faces.append((a-7,a-6,a,a-1))
    f.mesh(verts,faces,mat)
    for j in range(4):
        a=j*(math.pi/3)
        f.line([(x+.37,y-.31,h-.55-.33*j),(x+.72,y-.31,h-.52-.33*j+.05*math.cos(a)),
                (x+.94,y-.28,h-.62-.33*j)],.063,'paper',4)


def garden_pine(api):
    f=Frame(api,'阁前听涛松 · split-trunk pine',48.4,34,24)
    rng=random.Random(341)
    trunk=[(0,0,0),(-.21,.1,1.5),(.35,0,3.24),(-.05,.3,4.54),(.50,0,5.92),(1.30,.30,7.52)]
    for i,(a,b) in enumerate(zip(trunk,trunk[1:])):
        f.tube(a,b,.37-.052*i,.30-.043*i,'ink')
    for i,(x,y,z) in enumerate(((-3.1,1.3,4.28),(2.86,.91,4.86),(-3.25,-1.17,5.47),
                                  (2.37,-1.62,6.12),(-1.71,1.48,6.83),(1.23,.56,7.71))):
        base=trunk[min(4,i//2+2)]
        j=(x*.69,y*.71,z-.37)
        f.tube(base,j,.15,.091,'ink',7)
        f.tube(j,(x,y,z),.094,.055,'charcoal',6)
        for k in range(4):
            t=math.tau*k/4+rng.random()*.30
            q=(x+math.cos(t)*.74,y+math.sin(t)*.61,z+.38+rng.uniform(-.10,.13))
            foliage(f,q,rng.uniform(.99,1.40),rng.uniform(.89,1.18),.92,rng,'charcoal' if k%3 else 'moss')
    f.batch.finish()


def merchant_lanes(api):
    covered_walk(api,'望潮阁北回廊 · guild lantern walk',65,47.5,4,18)
    covered_walk(api,'松院曲廊 · west garden screen',50.8,31.6,84,8.8)
    covered_walk(api,'织坊夹廊 · connecting gallery',-11.4,33.5,88,10.1)
    garden_pine(api)
    # Woven indigo and madder lengths hang from the upper story of the cloth merchants.
    f=Frame(api,'南街 · merchant banners and silk dryers',47.1,-28.1,174)
    for i,(x,mat) in enumerate(((-5.83,'indigo'),(-4.13,'faded_red'),(-2.38,'reed'),(.96,'indigo'),(2.66,'silk'))):
        verts=[]
        for j in range(12):
            t=j/11
            for k in range(6):
                u=k/5
                z=4.44-2.48*t+.05*math.sin(4*u)*t
                verts.append((x+u*1.21,-3.75-.24*math.sin(4*t+4*u+i)*(.4+.6*t),z))
        fs=[(j*6+k,j*6+k+1,j*6+k+7,j*6+k+6) for j in range(11) for k in range(5)]
        f.mesh(verts,fs,mat)
    for x in (-5.92,5.73):
        trade_flag(f,x,-4.04,5.82,'lacquer' if x<0 else 'indigo',x)
    f.batch.finish()
    g=Frame(api,'江南街市 · hanging signs and tea chests',18.2,-3.9,6)
    trade_flag(g,.3,.08,5.5,'lacquer',1)
    store_goods(g,1.45,-.27,'tea',random.Random(123))
    g.batch.finish()
