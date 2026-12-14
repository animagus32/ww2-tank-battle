"""Two street landmarks for the Shanghai miniature. Coordinates in Blender metres."""

from math import cos, pi, sin, tau
from random import Random


class _Face:
    """Local right, up and outward distance, viewed from the street."""

    def __init__(self, part, x, y, nx, ny):
        self.part = part
        self.x, self.y = x, y
        self.nx, self.ny = nx, ny

    def point(self, u, z, depth):
        return self.x + self.nx*depth - self.ny*u, self.y + self.ny*depth + self.nx*u, z

    def box(self, u, z, depth, width, height, thick, paint):
        size = (thick, width, height) if self.nx else (width, thick, height)
        self.part.box(self.point(u, z, depth), size, paint)

    def patch(self, points, depth, paint):
        verts = [self.point(u, z, depth) for u, z in points]
        self.part.shape(verts, [tuple(range(len(verts)))], paint)

    def stripe(self, u, z, depth, width, height, paint, slope=0):
        l, r = u - width/2, u + width/2
        b, t = z - height/2, z + height/2
        self.patch([(l,b-slope), (r,b+slope), (r,t+slope), (l,t-slope)], depth, paint)

    def label(self, api, text, u, z, depth, width, ink='Bone'):
        # Rotate the type mesh with the board. Never mirror the glyphs.
        glyphs = api.Part()
        api.letters(glyphs, text, 0, 0, 0, width, ink)
        verts = [self.point(u+a, z+b, depth) for a, _, b in glyphs.vertices]
        self.part.shape(verts, glyphs.faces, ink)


def _crest(api, face):
    # Outside the cornice, with the bottom supported by the extended cap.
    face.box(0, 20.57, .50, 17.4, .29, .90, 'Mortar')
    face.box(0, 22.00, .55, 16.4, 2.75, .63, 'Lime')
    face.box(0, 23.43, .54, 16.9, .18, .86, 'Granite')
    for sign in (-1, 1):
        face.box(sign*7.91, 21.99, .61, .46, 2.85, .66, 'Granite')
        face.box(sign*7.91, 23.39, .61, .69, .41, .83, 'Mortar')
        face.stripe(0, 22+sign*1.245, .878, 15.5, .052, 'Mortar')
    face.label(api, '庫 倉 行 四', 0, 22, .89, 10.92, 'Shade')


def _sheet(face, u, z, width, length, dye):
    """Folded cloth hanging from a window, including a frayed lower edge."""
    p = face.part
    p.rod([face.point(u+side*width*.64, z, .52) for side in (-1, 1)], .045, 'Cedar', 6)
    for side in (-1, 1):
        p.rod([face.point(u+side*width*.56, z, d) for d in (.05,.53)], .049, 'Iron', 5)
    verts, faces = [], []
    for row in range(7):
        t = row/6
        for j in range(15):
            s = j/14
            drop = t*length + .17*sin(pi*s) + (.19*sin(j*2.1) if row==6 else 0)
            out = .57 + .079*sin(j*1.5+t) + t*(.23+.19*sin(j*.85+3*t))
            verts.append(face.point(u+(s-.5)*width+.27*t*t, z-drop, out))
            if row and j:
                a = row*15+j
                faces.append((a-1,a,a-15,a-16))
    p.shape(verts, faces, dye)


def _scar(api, face, u, z, depth, radius):
    # Uneven chipped lip with a darker centre. Each radial contour is built
    # from the same number of seeded samples as the old rough ellipsoid.
    rim, pit = [], []
    for j in range(10):
        angle = tau*j/10
        scale = radius*api.uniform(.66, 1.22)
        dx, dz = scale*cos(angle), scale*sin(angle)
        k = api.uniform(.32, .62)
        rim.append(face.point(u+dx, z+dz, depth))
        pit.append(face.point(u+k*dx, z+k*dz, depth+.017))
    verts = rim + pit
    face.part.shape(verts, [(i, (i+1)%10, 10+(i+1)%10, 10+i) for i in range(10)], 'Mortar')
    face.part.shape(pit, [tuple(range(10))], 'Shade')


def _cargo(p, x, y, bottom, paint):
    p.box((x,y,bottom+.46), (1.17,.95,.92), paint)
    for sign in (-1, 1):
        p.box((x+.39*sign,y,bottom+.46), (.073,.986,.958), 'Iron')
        p.box((x,y-.49,bottom+.46+sign*.37), (1.20,.042,.086), 'Bark')
    p.box((x,y-.494,bottom+.46), (1.28,.055,.11), 'Bark', (0,.56,0))
    p.box((x-.19,y-.504,bottom+.55), (.21,.025,.15), 'Bone')


def _loading_dock(api, front):
    p = front.part
    front.box(0, .23, 1.13, 22.8, .45, 2.46, 'Mortar')
    front.box(0, .45, 1.17, 22.98, .09, 2.52, 'Granite')
    for j in range(6):
        u = j*4-10
        front.box(u, 1.85, .235, 3.24, 2.83, .17, 'Shade')
        if j in (1,4):
            front.box(u, 3.07, .4, 3.13, .36, .24, 'Iron')
            _cargo(p, front.x+u-.5, front.y-.94, .49, 'Cedar')
            _cargo(p, front.x+u+.74, front.y-.94, .49, 'Rust')
            _cargo(p, front.x+u+.33, front.y-.94, 1.43, 'Cedar')
        else:
            for k in range(9):
                front.box(u, .66+k*.29, .36, 2.95, .265, .09, 'Eaves' if k%3 else 'Iron')
            for a in (-1,1):
                front.stripe(u+a*.9, 1.84, .42, .07, 2.58, 'Mortar')
        depth = 2.59 if abs(u)>2 else .53
        front.box(u, 3.49, depth, .78, .48, .18, 'Tea')
        front.label(api, f'0{j+1}', u, 3.5, depth+.11, .43)
    for u in (-10, -6, 6, 10):
        front.box(u, 3.74, 1.48, 2.7, .14, 2.17, 'Steel')
        front.box(u, 3.66, 2.53, 2.76, .21, .10, 'Iron')
        for side in (-1, 1):
            v = u+side*1.21
            p.rod([front.point(v, 3.75, 2.5),front.point(v, 4.48, .02)], .039, 'Iron', 5)
    for n, u in enumerate((-8.5,-7.27,-2.2,2.9,6.1,7.36)):
        _cargo(p, front.x+u, front.y-1.84, .49, 'Rust' if n%2 else 'Cedar')
    for u in (-6, 5):
        for j in range(3):
            front.box(u, .09+j*.145, 3.10-j*.27, 2.68, .18, .36, 'Granite')


def _rear_walls(p, x, y):
    # The unglazed party wall carries patches of lost render. The opposite
    # yard has high, barred lights, simpler than the street-facing bays.
    north = _Face(p,x,y+16.5,0,1)
    west = _Face(p,x-12,y,-1,0)
    rng = Random(1037)
    for face,bays,pitch in ((north,6,4),(west,8,4.125)):
        for j in range(bays+1):
            face.box((j-bays/2)*pitch,10.1,.17,.45,20.21,.47,'Granite')
        for i in range(1,6):
            for j in range(bays):
                u, z = (j-(bays-1)/2)*pitch, i*3.26+1.99
                if face is north:
                    face.stripe(u,z,.035,2.69,1.35,'Iron')
                    for k in (-1,0,1):
                        face.stripe(u+k*.856,z,.057,.78,1.19,rng.choice(('Glass','Shade')))
                    face.stripe(u,z+.13,.081,2.67,.063,'Iron')
                    face.box(u,z-.73,.13,2.85,.15,.28,'Mortar')
                elif rng.random()<.48:
                    chips = [(u+rng.uniform(.47,1.68)*cos(k*tau/10),
                              z+rng.uniform(.34,1.24)*sin(k*tau/10)) for k in range(10)]
                    face.patch(chips,.015,'Soot')
                    for k in range(9):
                        a, b = u+rng.uniform(-1.66,1.66), z+rng.uniform(-.92,.91)
                        face.stripe(a,b,.04,rng.uniform(.16,.44),.13,'Mortar')
        for a in (-1,1):
            p.rod([face.point(a*pitch,0,.48),face.point(a*pitch,20.26,.48)],.11,'Iron',7)
    for j in (-1,0,1):
        north.box(j*5,1.56,.26,3.62,3.03,.20,'Shade')
        for k in range(7):
            north.stripe(j*5,.38+k*.40,.38,3.29,.34,'Cedar')


def _roof(p, x, y):
    # Leave the parapets, skylights and downpipes in map.details unobstructed.
    for dy in (-8,7):
        yy = y+dy
        p.box((x,yy,21.78), (9,5,1.96), 'Soot')
        p.box((x,yy,22.85), (9.52,5.5,.23), 'Granite')
        p.box((x,yy,23.01), (9.14,5.11,.13), 'Eaves')
        p.box((x+4.51,yy,21.8), (.09,1.26,1.91), 'Cedar')
        for j in (-3,0,3):
            p.box((x+j,yy-2.51,21.91), (1.67,.09,1.06), 'Shade')
            for h in range(4):
                p.box((x+j,yy-2.58,21.52+h*.23), (1.58,.09,.058), 'Steel')
            p.box((x+j,yy,23.1), (.10,5.08,.088), 'Mortar')
    # Painted seams across the tarpaper and wrapped pipes at the perimeter.
    for i in range(-6,7):
        p.box((x,y+i*2.37,20.845), (22.56,.047,.019), 'Mortar')
    for offset in (0,.41):
        p.rod([(x+4.4,y-8+offset,21.25), (x+8+offset,y-8+offset,21.25),
               (x+8+offset,y+12+offset,21.25), (x+8+offset,y+12+offset,20.8)], .12, 'Steel', 7)
    for j in range(-2,4):
        p.box((x+8.2,y+3.1*j,21), (.95,.18,.34), 'Mortar')
    for u,v in ((-8,-10),(-8,-6),(-7,12),(7,-12),(7,7)):
        p.box((x+u,y+v,21.04), (1.21,1.18,.45), 'Mortar')
        p.tube((x+u,y+v,21.2),(x+u,y+v,22.02),.39,.39,'Rust',10)
        p.tube((x+u,y+v,21.93),(x+u,y+v,22.18),.69,.17,'Iron',10)
    xx, yy = x-7, y+5
    p.box((xx,yy,21.39), (3.2,3.2,1.25), 'Soot')
    p.tube((xx,yy,21.94),(xx,yy,24.78),1.74,1.74,'Cedar',18,False)
    for h in (22,22.57,24.04,24.7):
        p.tube((xx,yy,h),(xx,yy,h+.11),1.8,1.8,'Iron',18)
    p.tube((xx,yy,24.8),(xx,yy,25.4),1.96,.20,'Steel',18)
    for a in (-.42,.42):
        p.box((xx+1.89,yy+a,23), (.061,.065,4.38), 'Iron')
    for j in range(11):
        p.box((xx+1.9,yy,21.11+j*.36), (.072,.87,.06), 'Iron')


def warehouse(api, p):
    x, y, w, d = -47, 9, 24, 33
    front = _Face(p,x,y-d/2,0,-1)
    east = _Face(p,x+w/2,y,1,0)
    rng = Random(193710)
    p.box((x,y,10.2), (w,d,20.4), 'Lime')
    p.box((x,y,1.6), (w+.38,d+.38,3.2), 'Soot')
    for i in range(6):
        z = i*3.26
        p.box((x,y,z+3.48), (w+.63,d+.63,.29), 'Granite')
        for face,bays,pitch in ((front,6,4),(east,8,4.125)):
            if not i and face is front:
                continue
            for j in range(bays):
                u = (j-(bays-1)/2)*pitch
                wide = pitch-1.26
                base = 0 if i else .19
                xx,yy,zz = face.point(u, z+1.91, base)
                api.window(p,xx,yy,zz,wide,1.74,face.nx,True)
                face.stripe(u, zz-.39, base+.18, wide, .054, 'Iron')
                face.stripe(u, zz+.49, base+.18, wide, .056, 'Iron')
                face.stripe(u, zz+.78, base+.18, wide, .09, 'Eaves')
                if rng.random()<.12:
                    face.stripe(u,zz-.3,base+.22,wide+.12,.17,'Cedar',.33)
                    face.stripe(u,zz+.32,base+.24,wide+.16,.16,'Bark',-.38)
                else:
                    a = u+rng.choice((-.67,0,.67))
                    face.stripe(a,zz-.09,base+.135,.56,.49,rng.choice(('Shade','Tea','Glass')))
                if i:
                    for k in range(2):
                        a = u+rng.uniform(-1.36,1.36)
                        face.patch([(a,zz-.96-rng.uniform(.26,.87)),(a+.10,zz-.97),
                                    (a-.055,zz-.97)], .012, 'Mortar')
    for face,count,pitch in ((front,6,4),(east,8,4.125)):
        for j in range(count+1):
            u = (j-count/2)*pitch
            face.box(u,10.14,.235,.54,20.34,.55,'Granite')
            face.box(u,1.75,.29,.77,3.5,.56,'Mortar')
            face.box(u,19.85,.25,.82,.86,.67,'Mortar')
        _crest(api,face)
    _loading_dock(api,front)
    for i in range(95):
        face = east if i%4 else front
        spread = api.uniform(-.12,.12)
        z = api.uniform(4.5,18.65)
        radius = api.uniform(.044,.17)
        pitch = 4.125 if face is east else 4
        bay = rng.choice((-3,-2,-2,0,1,2,3)) if face is east else rng.choice((-2,0,1,2))
        _scar(api,face,bay*pitch+spread,z,.526,radius)
    _sheet(east,-6.19,17.4,1.93,5.7,'Drab')
    _sheet(east,10.31,14.08,2.19,3.7,'Bone')
    _sheet(front,-2,17.47,1.92,4.4,'Rust')
    _rear_walls(p,x,y)
    p.box((x,y,20.41), (w+1.22,d+1.22,.52), 'Mortar')
    p.box((x,y,20.7), (w-1,d-1,.28), 'Eaves')
    _roof(p,x,y)


def _tram_body(p, x, y):
    def profile(rx,ry,z):
        cut = .31
        return [(x+a,y+b,z) for a,b in (
            (-rx+cut,-ry),(rx-cut,-ry),(rx,-ry+cut),(rx,ry-cut),
            (rx-cut,ry),(-rx+cut,ry),(-rx,ry-cut),(-rx,-ry+cut))]
    p.rings([profile(5.36,1.22,.65),profile(5.5,1.30,.88),profile(5.5,1.30,1.82)],'Tea')
    p.rings([profile(5.55,1.33,.71),profile(5.55,1.33,.82)],'Iron')
    p.rings([profile(5.54,1.33,1.68),profile(5.54,1.33,1.78)],'Ochre')
    p.rings([profile(5.47,1.255,1.77),profile(5.47,1.255,3.06)],'Bone')
    p.rings([profile(5.69,1.42,2.98),profile(5.69,1.42,3.07)],'Cedar')
    p.rings([profile(5.76,1.43,3.07),profile(5.69,1.38,3.20),
             profile(5.43,1.17,3.31)],'Granite')
    p.box((x,y,3.40), (8.31,1.86,.22), 'Cedar')
    p.box((x,y,3.55), (8.52,2,.13), 'Bone')
    for k in range(-6,7):
        p.box((x+k*.63,y,3.63), (.052,1.98,.062), 'Mortar')
        for side in (-1,1):
            p.box((x+k*.63,y+side*.935,3.40), (.48,.05,.13), 'Glass')


def _tram_gear(p, x, y):
    p.box((x,y,.61), (10.2,2.09,.33), 'Shade')
    for side in (-1,1):
        p.box((0,y+.78*side,.021), (62,.10,.042), 'Iron')
        p.box((0,y+.78*side,.049), (62,.054,.02), 'Granite')
        for end in (-1,1):
            xc = x+end*2.82
            for a in (-.69,.69):
                xx = xc+a
                for offset, depth, radius, paint in (
                    (.69,.24,.374,'Shade'),(.93,.095,.298,'Iron'),(1.02,.12,.127,'Rust')):
                    p.tube((xx,y+side*offset,.41),(xx,y+side*(offset+depth),.41),
                           radius,radius,paint,10)
            p.box((xc,y+side*1.05,.50), (2.07,.11,.16), 'Iron')
            p.box((xc,y+side*1.11,.53), (.61,.09,.22), 'Eaves')
    # Ceramic insulators and the trailing trolley pole, hinged at the roof.
    for side in (-1,1):
        p.tube((x-.77,y+side*.32,3.6),(x-.77,y+side*.32,3.84),.12,.088,'Bone',7)
    p.box((x-.77,y,3.86), (.73,.96,.11), 'Iron')
    p.tube((x-.77,y-.31,3.97),(x-.77,y+.31,3.97),.14,.14,'Rust',9)
    p.rod([(x-.77,y,4),(x+3.21,y,5.74),(x+3.41,y,5.78)], .053, 'Iron', 7)
    p.tube((x+3.39,y-.09,5.78),(x+3.39,y+.09,5.78),.12,.12,'Cedar',8)
    for side in (-1,1):
        p.rod([(x-1.57,y+side*.30,3.63),(x+.10,y+side*.07,4.36)], .039, 'Steel', 6)
    p.rod([(x+3.36,y,5.71),(x+4.71,y,3.29)], .017, 'Iron', 4)
    for side in (-1,1):
        u = side*34.7
        p.tube((u,y+1.62,0),(u,y+1.62,6.7),.143,.089,'Cedar',8)
        p.rod([(u,y+1.62,5.19),(u,y+.31,6.33),(u,y-.22,6.33)], .051, 'Iron', 6)
        p.rod([(u,y+1.62,6.33),(u,y,6.33)], .057, 'Iron', 6)
        p.tube((u,y,6.23),(u,y,6.49),.101,.101,'Bone',8)
        p.rod([(u,y,6.26),(x+3.39,y,5.9)], .022, 'Iron', 4)


def tram(api, p):
    x, y = 12, 31
    _tram_gear(p,x,y)
    _tram_body(p,x,y)
    for sign in (-1, 1):
        side = _Face(p,x,y+sign*1.25,0,sign)
        for i in range(-3,4):
            u = i*1.078
            side.box(u,2.39,.036,.996,1.11,.064,'Cedar')
            side.stripe(u,2.40,.08,.898,.99,'Glass' if i%3 else 'Shade')
            side.stripe(u,2.66,.091,.893,.064,'Cedar')
            side.stripe(u,2.83,.10,.872,.049,'Mortar')
            side.stripe(u-.14,2.21,.099,.34,.038,'Steel',.16)
        side.label(api,'車 電 海 上',0,1.26,.075,3.36)
        for a in (-1,1):
            side.stripe(a*2.77,1.27,.069,1.76,.034,'Paper')
            side.box(a*4.44,1.86,.082,1.05,2.18,.084,'Cedar')
            for k in (-1,1):
                u = a*4.44+k*.244
                side.stripe(u,2.32,.136,.396,.97,'Shade')
                side.stripe(u,1.32,.136,.38,.70,'Tea')
                side.box(u,1.82,.154,.36,.055,.062,'Ochre')
            side.box(a*4.44,.57,.033,1.25,.11,.31,'Iron')
            side.box(a*4.44,.37,.047,1.24,.085,.36,'Rust')
            for k in (-1,1):
                side.box(a*4.44+k*.53,1.44,.18,.036,1.65,.06,'Paper')
        end = _Face(p,x+sign*5.47,y,sign,0)
        for a in (-1,0,1):
            u = a*.61
            end.box(u,2.18,.022,.57,.78,.060,'Cedar')
            end.stripe(u,2.19,.068,.495,.696,'Glass')
            end.stripe(u,2.41,.078,.49,.041,'Cedar')
            end.stripe(u-.09,2.13,.08,.26,.03,'Ink',.18)
        end.box(0,2.765,.072,1.72,.422,.14,'Cedar')
        end.stripe(0,2.765,.16,1.60,.366,'Shade')
        end.label(api,'站北' if sign>0 else '灘外',0,2.765,.176,.60)
        end.stripe(-.57,2.765,.17,.27,.31,'Red')
        end.label(api,'5',-.57,2.741,.18,.126)
        end.label(api,'172',-.56,1.36,.052,.47,'Paper')
        end.box(0,.56,.099,2.32,.19,.285,'Iron')
        end.box(0,.37,.055,.36,.14,.43,'Shade')
        for a in (-1,1):
            p.tube(end.point(.79*a,1.03,.024),end.point(.79*a,1.03,.095),.091,.084,'Red',8)
        p.tube(end.point(0,1.24,.02),end.point(0,1.24,.18),.236,.196,'Iron',14)
        p.tube(end.point(0,1.24,.17),end.point(0,1.24,.21),.199,.19,'Ochre',14)
        p.tube(end.point(0,1.24,.2),end.point(0,1.24,.256),.16,.13,'Bone',14)
