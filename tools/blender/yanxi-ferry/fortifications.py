"""Yanxi's walled town. Dimensions are in metres; the gate openings are true voids."""

import math
import random


GROUND = .18
GATE_WIDTH = 10.8
CIRCUIT = ((-34, -36), (70, -36), (94, -19), (94, 53),
           (78, 65), (-20, 65), (-34, 51))


class Frame:
    """Work in wall coordinates: u follows the rampart and v crosses it."""

    def __init__(self, batch, origin, angle):
        self.batch = batch
        self.x, self.y = origin
        self.angle = angle
        self.c, self.s = math.cos(angle), math.sin(angle)

    def point(self, p):
        u, v, z = p
        return (self.x + self.c*u - self.s*v, self.y + self.s*u + self.c*v, z)

    def box(self, p, size, mat):
        self.batch.box(self.point(p), size, mat, self.angle)

    def line(self, points, radius, mat, sides=5):
        self.batch.line([self.point(p) for p in points], radius, mat, sides)

    def beam(self, a, b, w, h, mat):
        self.batch.beam(self.point(a), self.point(b), w, h, mat)

    def mesh(self, verts, faces, mat):
        self.batch.mesh([self.point(p) for p in verts], faces, mat)

    def cylinder(self, a, b, r1, r2, mat):
        self.batch.tube(self.point(a), self.point(b), r1, r2, mat, 10)

    def slab(self, lo, hi, mat):
        """Solid between two horizontal rectangles (x0,x1,y0,y1,z)."""
        def ring(row):
            x0,x1,y0,y1,z = row
            return [(x0,y0,z),(x1,y0,z),(x1,y1,z),(x0,y1,z)]
        self.mesh(ring(lo)+ring(hi), [(3,2,1,0),(4,5,6,7),(0,1,5,4),
                  (1,2,6,5),(2,3,7,6),(3,0,4,7)], mat)


def _masonry_face(f, low, high, x_ranges, face_y, rng):
    """Chipped faces and short bevels describe staggered masonry, not drawn scratches."""
    def patch(points,material):
        order=tuple(range(len(points)))
        f.mesh(points,[tuple(reversed(order)) if face_y(low)>0 else order],material)

    bottom=low+.07
    row=0
    while bottom<high-.06:
        h=min((.54 if row<2 else .39)*rng.uniform(.89,1.13), high-bottom)
        upper=bottom+h
        for start,end in x_ranges(bottom):
            if end-start<.14:
                continue
            x=start
            while x<end-.06:
                nominal=rng.uniform(1.10,1.68) if row else rng.uniform(1.48,2.10)
                if end-x-nominal<.4:
                    nominal=end-x
                right=min(end,x+nominal)
                a,b=x+.011,right-.011
                if b-a>.06:
                    y0,y1=face_y(bottom),face_y(upper)
                    # The pale lip follows the top arris. Most faces share the body
                    # pigment so the texture reads in longer masses rather than checks.
                    notch=rng.uniform(.014,.055)
                    patch([(a+notch,y0,bottom+.015),(b-.02,y0,bottom+.013),
                            (b,y0,bottom+notch),(b-.012,y1,upper-.051),
                            (b-.05,y1,upper-.026),(a+.02,y1,upper-.021),
                            (a,y1,upper-.062),(a,y0,bottom+notch)],
                           rng.choices(
                               ('stone','mortar','flagstone'),weights=(77,18,5))[0])
                    patch([(a+.022,y1,upper-.022),(b-.05,y1,upper-.027),
                            (b-.072,y1,upper-.011),(a+.065,y1,upper-.005)],
                           'stone_light')
                    if rng.random()<.65:
                        patch([(b-.031,y0,bottom+.045),(b-.008,y0,bottom+.033),
                                (b-.015,y1,upper-.044),(b-.034,y1,upper-.048)],
                               'stone_dark')
                x=right
        row+=1
        bottom=upper


def _wall(api, name, a, b, height=5.35, thickness=4.0, seed=0):
    dx, dy = b[0]-a[0], b[1]-a[1]
    length = math.hypot(dx, dy)
    if length < .2:
        return
    batch = api.batch('City walls', name)
    f = Frame(batch, a, math.atan2(dy, dx))
    rng = random.Random(417+seed)
    half, shoulder = thickness*.5, thickness*.5-.46
    top = GROUND + height
    f.slab((-.06,length+.06,-half,half,GROUND-.12),
           (-.03,length+.03,-shoulder,shoulder,top), 'stone')
    f.box((length/2,0,top+.09), (length+.12,2*shoulder+.36,.21), 'stone_light')
    for side in (-1, 1):
        def wall_y(z):
            return side*(half-(half-shoulder)*(z-GROUND)/height+.022)
        _masonry_face(f,GROUND,top-.09,lambda z:[(.0,length)],wall_y,rng)
        f.box((length/2,side*(shoulder-.15),top+.42),
              (length+.08,.44,.57),'stone')
        f.box((length/2,side*(shoulder-.15),top+.70),
              (length+.1,.5,.095),'stone_light')
    # The exterior of the counterclockwise circuit lies on the minus-v side.
    count=max(1,round(length/2.32))
    pitch=length/count
    for i in range(count):
        u=(i+.5)*pitch
        w=min(1.52,pitch*.66)
        v=-shoulder+.15
        f.slab((u-w/2,u+w/2,v-.24,v+.24,top+.66),
               (u-w/2+.055,u+w/2-.055,v-.19,v+.19,top+1.34),'stone')
        f.box((u,v,top+1.36),(w+.05,.53,.11),'stone_light')
    batch.finish()


def _roof(f, width, depth, base, rise, ridge, neck=0, curl=.54, ceremonial=False):
    """Four flared tile fields, with continuous raised hips, ridge and eave lips."""
    a,b=width/2,depth/2
    for front in (True, False):
        for sign in (-1,1):
            def surface(k,t):
                t=min(1.0,max(0.0,t))
                x=ridge+(a-ridge)*t
                y=neck+(b-neck)*t
                z=base+rise*(1-t)**1.57+curl*abs(k)**3.8*t**2
                return (k*x,sign*y,z) if front else (sign*x,k*y,z)
            n,m=18,7
            vertices=[surface(2*i/n-1,j/m) for j in range(m+1) for i in range(n+1)]
            faces=[]
            for j in range(m):
                for i in range(n):
                    k=j*(n+1)+i
                    face=(k,k+1,k+n+2,k+n+1)
                    faces.append(face if (sign>0)==front else tuple(reversed(face)))
            f.mesh(vertices, faces, 'roof')
            # Tile ridges are narrow curved strokes running downhill. Clamp them
            # at the hip so close-ups show correctly cut courses at the corners.
            extent=a if front else b
            narrow=ridge if front else neck
            tracks=max(3,round(2*extent/.52))
            for i in range(1,tracks):
                run=(2*i/tracks-1)*extent
                t0=max(0,(abs(run)-narrow)/(extent-narrow))
                points=[]
                for j in range(7):
                    t=t0+(1-t0)*j/6
                    k=run/max(.001,narrow+(extent-narrow)*t)
                    x,y,z=surface(k,t)
                    points.append((x,y,z+.023))
                f.line(points,.042,'roof_light',5)
            if ceremonial:
                # Receding overlaps and individual convex ends of the fired pan tiles.
                for t in (.36,.53,.69,.83,.95):
                    f.line([surface(2*j/20-1,t) for j in range(21)],.018,'charcoal',4)
                for j in range(1,tracks):
                    x,y,z=surface(2*j/tracks-1,1)
                    vx,vy=(0,sign) if front else (sign,0)
                    f.cylinder((x,y,z-.045),(x+.093*vx,y+.093*vy,z-.063),.076,.086,'roof_light')
            edge=[surface(i/9-1,1) for i in range(19)]
            f.line(edge,.12,'ink',6)
            f.line([(x,y,z-.135) for x,y,z in edge],.075,'wood',5)
            if front:
                for end in (-1,1):
                    hip=[surface(end,i/8) for i in range(9)]
                    hip=[(x,y,z+.055) for x,y,z in hip]
                    x,y,z=hip[-1]
                    hip.extend([(x+end*.24,y+sign*.20,z+.15),
                                (x+end*.46,y+sign*.33,z+.41)])
                    f.line(hip,.105,'ink',6)
                    if ceremonial:
                        # Three downsized ceramic ridge guardians travel up the hip.
                        for t in (.68,.77,.865):
                            x,y,z=surface(end,t)
                            f.cylinder((x,y,z+.052),(x+.05*end,y+.05*sign,z+.22),
                                       .13,.075,'charcoal')
                            f.line([(x+.04*end,y,z+.18),(x+.11*end,y+.10*sign,z+.32),
                                    (x+.17*end,y+.11*sign,z+.27)],.058,'charcoal',6)
                        x,y,z=hip[-2]
                        f.line([(x,y,z),(x,y,z-.58)],.014,'ink',4)
                        f.cylinder((x,y,z-.59),(x,y,z-.77),.055,.111,'gilt')
    if neck==0:
        z=base+rise+.08
        f.line([(-ridge-.42,0,z+.38),(-ridge-.22,0,z+.16),(-ridge,0,z),
                (ridge,0,z),(ridge+.22,0,z+.16),(ridge+.42,0,z+.38)],
               .145,'charcoal',7)
        if ceremonial:
            f.box((0,0,z+.12),(2*ridge,.24,.23),'roof')
            for end in (-1,1):
                # Folded swallowtail chiwen silhouette, with a curling inner rib.
                profile=[(-.28,0),(.29,-.01),(.55,.15),(.70,.47),(.77,.92),
                         (.56,.72),(.41,.61),(.32,.63),(.38,.94),(.20,.83),
                         (.01,.52),(-.30,.37),(-.51,.25)]
                verts=[(end*(ridge+a),v,z+h) for v in (-.13,.13) for a,h in profile]
                n=len(profile)
                fs=[tuple(range(n)),tuple(reversed(range(n,2*n)))]+[
                    (i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
                f.mesh(verts,fs,'charcoal')
                f.line([(end*(ridge+a),.146,z+h) for a,h in
                        [(-.29,.17),(.05,.24),(.30,.40),(.49,.64)]],.044,'roof_light')


def _timber_storey(f, width, depth, z, h, bays, carved=False):
    a,b=width/2,depth/2
    f.box((0,0,z+.13),(width+.38,depth+.38,.28),'wood')
    # Recessed white wall fields, shuttered openings and dark timber rhythm.
    f.box((0,0,z+h*.52),(width-.32,depth-.34,h*.9),'plaster')
    for side in (-1,1):
        for i in range(bays+1):
            u=-a+width*i/bays
            v=side*b
            f.cylinder((u,v,z+.08),(u,v,z+h-.05),.15,.13,'lacquer' if carved else 'wood')
            f.box((u,v,z+h-.18),(.37,.46,.19),'wood')
            f.box((u,v,z+h-.045),(.66,.54,.14),'pale_wood')
            if carved:
                # Graduated bracket arms step out to carry the deep eaves.
                for tier in range(3):
                    reach=.26+tier*.29
                    arm=.27+tier*.14
                    pivot=v+side*(reach*.70)
                    zh=z+h-.29+tier*.175
                    f.box((u,pivot,zh),(arm*.88,reach+.26,.17),'lacquer')
                    for hand in (-1,1):
                        f.beam((u,pivot,zh),(u+hand*arm,pivot+side*.12,zh+.13),
                               .18,.145,'indigo')
                        f.box((u+hand*arm,pivot+side*.12,zh+.17),
                              (.24,.25,.12),'pale_wood')
            if i<bays:
                middle=u+width/bays/2
                win_w=width/bays*(.84 if carved else .68)
                f.box((middle,side*(b-.136),z+h*.53),(win_w,.085,h*.52),'charcoal')
                for slot in (-1,0,1):
                    f.box((middle+slot*win_w*.25,side*(b-.08),z+h*.52),
                          (.052,.069,h*.48),'pale_wood')
                f.box((middle,side*(b-.07),z+h*.51),(win_w,.075,.071),'wood')
                if carved:
                    # Rice paper alternates with opened dark shutters behind the sill.
                    hv=h*.55
                    f.box((middle,side*(b-.027),z+h*.54),(win_w-.10,.064,hv),'sand' if i%3==1 else 'paper')
                    for p in (-.5,-.32,0,.32,.5):
                        f.box((middle+win_w*p,side*(b+.027),z+h*.54),(.053,.065,hv+.035),'wood')
                    for p in (-.5,-.27,.27,.5):
                        f.box((middle,side*(b+.025),z+h*.54+p*hv),(win_w,.062,.051),'wood')
                    for sign in (-1,1):
                        xx=middle+sign*win_w*.16
                        for left,right in [((-.13,0),(0,.24)),((0,.24),(.13,0)),
                                    ((.13,0),(0,-.24)),((0,-.24),(-.13,0))]:
                            f.beam((xx+left[0]*win_w,side*(b+.07),z+h*.54+left[1]*hv),
                                   (xx+right[0]*win_w,side*(b+.07),z+h*.54+right[1]*hv),
                                   .047,.048,'wood')
                    f.box((middle,side*(b+.04),z+.25),(win_w,.16,.18),'lacquer')
        for hz in (.24,h-.22):
            f.box((0,side*b,z+hz),(width+.50,.27,.20),'wood')
        for hz in (.24,h-.22):
            f.box((side*a,0,z+hz),(.27,depth+.49,.20),'wood')
        if carved:
            for hz in (.21,h-.22):
                f.box((0,side*(b+.155),z+hz),(width+.38,.055,.043),'gilt')


def _vault(f, half_span, depth, top, width):
    """Extrude spandrels and elliptical soffit around a clear rectangular passage."""
    r=width*.5
    spring=2.63+GROUND
    rise=2.47
    for side in (-1,1):
        w=half_span-r
        f.box((side*(r+w/2),0,(GROUND+top)/2),
              (w,depth,top-GROUND),'stone')
    def point(t,v,dr=0):
        return ((r+dr)*math.cos(t),v,spring+(rise+dr)*math.sin(t))
    n=21
    for i in range(n):
        a=math.pi*i/n
        b=math.pi*(i+1)/n
        u,v=-depth/2,depth/2
        a0,a1=point(a,u),point(a,v)
        b0,b1=point(b,u),point(b,v)
        top0=(a0[0],u,top); top1=(a1[0],v,top)
        top2=(b0[0],u,top); top3=(b1[0],v,top)
        f.mesh([a0,a1,b0,b1,top0,top1,top2,top3],
               [(0,2,3,1),(0,4,6,2),(1,3,7,5),(4,5,7,6)],'stone')
        for face in (-1,1):
            out=face*(depth/2+.12)
            inset=face*(depth/2-.08)
            d=.46 if i==n//2 else .37
            t0,t1=a+.005,b-.005
            verts=[point(t,y,rad) for y in (inset,out)
                   for t,rad in ((t0,0),(t1,0),(t1,d),(t0,d))]
            quads=[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),
                   (2,3,7,6),(3,0,4,7)]
            f.mesh(verts,quads,'stone_light' if i%4!=1 else 'stone')
    for face in (-1,1):
        v=face*depth/2
        for side in (-1,1):
            for i in range(4):
                h=(spring-GROUND)/4
                f.box((side*(r+.19),v,GROUND+(i+.5)*h),
                      (.39,.29,h-.025),'stone_light')
            # The doors are folded into the tunnel's side reveals.
            f.box((side*(r+.035),face*(depth*.24),GROUND+1.37),
                  (.11,depth*.43,2.72),'wood')
            for i in (0,1):
                f.box((side*(r-.031),face*depth*.24,GROUND+.57+i*1.37),
                      (.052,depth*.43,.115),'charcoal')
        f.box((0,v,top-.36),(2*half_span+.08,.24,.17),'stone_light')
    f.box((0,0,top+.11),(2*half_span+.22,depth+.37,.24),'stone_light')


def _gate_face(f,half,depth,top):
    rng=random.Random(823)
    face=depth/2+.033
    spring=GROUND+2.63
    r=GATE_WIDTH/2+.44
    def shoulders(z):
        if z>=spring+2.91:
            return [(-half+.045,half-.045)]
        cut=r*math.sqrt(max(0,1-(max(0,z-spring)/2.91)**2))
        return [(-half+.045,-cut),(cut,half-.045)]
    _masonry_face(f,GROUND,top-.42,shoulders,lambda z:face,rng)
    for s in (-1,1):
        start=r+.07
        end=half-.05
        width=(end-start)/3
        for i in range(3):
            x=s*(start+(i+.5)*width)
            f.box((x,face,GROUND+.24),(width-.025,.42,.48),'stone')
            f.box((x,face+.02,GROUND+.50),(width-.025,.47,.075),'stone_light')
    # A few tapered water stains under the coping retain the colour of weathered lime.
    for u in (-8.85,-7.77,-5.55,5.2,7.63,8.71):
        x=u+rng.uniform(-.11,.11)
        y=face+.008
        z=top-.446
        w=rng.uniform(.11,.22)
        length=rng.uniform(.32,.97)
        f.mesh([(x-w,y,z),(x-.64*w,y,z-length*.27),(x-.30*w,y,z-length*.80),
                (x-.21*w,y,z-length),(x-.05*w,y,z-length*.47),
                (x+.32*w,y,z-length*.50),(x+.35*w,y,z-length*.19),(x+w,y,z)],
               [tuple(reversed(range(8)))],'mortar')
    # Oversized interlocking quoins protect the exposed podium corners. Water
    # leaves a grey-green tide line below the two projecting granite scuppers.
    for side in (-1,1):
        for row in range(11):
            h=.48
            w=.58 if row%2 else 1.02
            f.box((side*(half-w/2+.012),face-.03,GROUND+.55+(row+.5)*h),
                  (w,.22,h-.022),'stone_light' if row%4==1 else 'mortar')
        x=side*7.08
        z=top-1.58
        f.box((x,face+.09,z),(.77,.69,.16),'stone_light')
        for lip in (-1,1):
            f.box((x+lip*.32,face+.09,z+.13),(.15,.71,.24),'stone')
        f.box((x,face+.036,z+.12),(.46,.06,.18),'ink')
        for group in range(5):
            u=x+rng.uniform(-.26,.26)
            length=rng.uniform(.43,1.42)
            width=rng.uniform(.024,.11)
            y=face+.012
            f.mesh([(u-width,y,z-.11),(u+width,y,z-.11),(u+width*.34,y,z-length*.67),
                    (u+.07,y,z-length),(u-.026,y,z-length*.76)],[(0,1,2,3,4)],'moss')
        # Moss cushions grow from horizontal bed joints, with fine hanging tips.
        for group in range(12):
            cx=side*rng.uniform(6.02,8.91)
            zz=GROUND+.54+rng.choice((0,0,1,2,4,6))*.40
            for dab in range(rng.randint(3,8)):
                u=cx+rng.uniform(-.45,.45); w=rng.uniform(.042,.14)
                h=rng.uniform(.022,.075)
                v=face+.115
                f.mesh([(u-w,v,zz),(u-.31*w,v,zz+h*.71),(u+.17*w,v,zz+h),
                        (u+w,v,zz+h*.12),(u+.30*w,v,zz-h*.65)],
                       [(0,1,2,3,4)],'moss' if dab%4 else 'jade')
    # Three fan-shaped ridges follow the vault. A keystone catches the warm
    # light, while the recessed dark doors carry staggered bronze boss heads.
    for face_side in (-1,1):
        z=GROUND+2.63
        for radius in (.39,.49):
            pts=[((GATE_WIDTH/2+radius)*math.cos(math.pi*i/48),
                  face_side*(depth/2+.19),z+(2.47+radius)*math.sin(math.pi*i/48))
                 for i in range(49)]
            f.line(pts,.048,'mortar' if radius>.4 else 'stone_light')
        for jamb in (-1,1):
            for row in range(5):
                for col in range(3):
                    v=face_side*depth*(.09+.11*col)
                    zz=GROUND+.34+.46*row
                    f.cylinder((jamb*(GATE_WIDTH/2-.039),v,zz),
                               (jamb*(GATE_WIDTH/2-.096),v,zz),.062,.031,'gilt')


def _hanging_lantern(f,u,v,z):
    f.cylinder((u,v,z+.44),(u,v,z+1.07),.021,.021,'wood')
    levels=[(-.45,.15),(-.38,.29),(-.25,.38),(-.05,.43),(.15,.40),(.32,.32),(.42,.18)]
    for (z0,r0),(z1,r1) in zip(levels,levels[1:]):
        f.cylinder((u,v,z+z0),(u,v,z+z1),r0,r1,'silk')
    for h,r in ((-.45,.17),(.44,.18)):
        f.cylinder((u,v,z+h-.045),(u,v,z+h+.045),r,r,'gilt')
    for n in range(10):
        angle=math.tau*n/10
        f.line([(u+(r+.013)*math.cos(angle),v+(r+.013)*math.sin(angle),z+h)
                for h,r in levels],.012,'lacquer',4)
    f.cylinder((u,v,z-.64),(u,v,z-.50),.045,.046,'gilt')
    f.cylinder((u+.015,v,z-.91),(u,v,z-.63),.074,.038,'silk')


def _pennon(f,u,v,z,length,shade,phase):
    f.cylinder((u,v,z),(u,v,z+4.22),.091,.055,'wood')
    f.cylinder((u,v,z+4.17),(u,v,z+4.51),.095,.006,'gilt')
    def cloth(t,k):
        # The two forked tails flutter freely past their shared cut-out.
        d=t*(1-.27*(1-abs(k))**.75)
        y=v+.32*math.sin(d*math.pi*2.9+phase)*d+.15*k*math.sin(d*5)*d
        h=z+3.51+.52*k*(1-.18*d)-.36*d**1.4+.16*math.sin(d*7+phase)*d
        return (u+length*d,y,h)
    us,ks=21,8
    vs=[cloth(i/us,2*j/ks-1) for i in range(us+1) for j in range(ks+1)]
    for band in range(ks):
        fs=[(i*(ks+1)+band,(i+1)*(ks+1)+band,(i+1)*(ks+1)+band+1,i*(ks+1)+band+1)
            for i in range(us)]
        f.mesh(vs,fs,'gilt' if band in (0,ks-1) else shade)
    # One small woven lozenge, read at close range rather than a large emblem.
    f.mesh([(x,y+.024,h) for x,y,h in (cloth(.18,0),cloth(.31,.53),
            cloth(.44,0),cloth(.31,-.53))],[(0,1,2,3)],'gilt')


def _spirit_screen(api):
    """Whitewashed shadow wall with an inset ink-landscape relief and pan-tile cap."""
    batch=api.batch('City walls','瓮城照壁 • Landscape in low relief')
    f=Frame(batch,(-13.4,-8.3),math.pi/2)
    f.box((0,0,2.04),(7.75,.32,3.35),'stone_light')
    f.box((0,0,.48),(8.07,.55,.38),'stone')
    f.box((0,.035,.74),(7.96,.58,.17),'stone_light')
    f.box((0,.16,2.16),(7.20,.11,2.54),'stone')
    f.box((0,.226,2.16),(7.01,.045,2.38),'plaster')
    # Three cut-paper-like ridges rise from a narrow sliver of uncarved water.
    def ridge(profile,v,mat):
        verts=[q for x,z in profile for q in ((x,v,1.17),(x,v,z))]
        faces=[(2*i,2*i+1,2*i+3,2*i+2) for i in range(len(profile)-1)]
        f.mesh(verts,faces,mat)
    ridge([(-3.35,1.69),(-2.91,1.75),(-2.39,2.18),(-1.96,2.26),(-1.50,2.67),
           (-1.35,2.70),(-.92,2.30),(-.58,2.47),(-.14,2.32),(.44,2.90),
           (.63,2.86),(1.04,2.49),(1.32,2.52),(1.84,2.12),(2.31,2.21),
           (2.83,1.80),(3.35,1.61)],.254,'mist2')
    ridge([(-3.35,2.38),(-3.12,2.44),(-2.89,2.13),(-2.63,2.22),(-2.34,2.06),
           (-2.11,2.08),(-1.8,1.77),(-1.26,1.81),(-.87,1.58),(-.30,1.50),
           (0,1.53),(.4,1.40),(.98,1.39)],.263,'stone')
    ridge([(.32,1.20),(1.01,1.35),(1.40,1.31),(2.07,1.76),(2.35,1.79),
           (2.85,2.03),(3.35,2.14)],.272,'stone_dark')
    # A pine on the nearer bank, spreading its broken crown in two strokes.
    f.line([(2.73,.29,1.91),(2.67,.29,2.28),(2.79,.29,2.46),(2.76,.29,2.69)],
           .043,'charcoal')
    for x,z,w in ((2.54,2.41,.28),(2.90,2.53,.33),(2.69,2.68,.26)):
        vs=[(x-w,.294,z-.035),(x-w*.66,.294,z+.059),(x-w*.32,.294,z+.071),
            (x-.11*w,.294,z+.13),(x+w*.55,.294,z+.086),(x+w,.294,z),
            (x+w*.35,.294,z-.006)]
        f.mesh(vs,[tuple(range(len(vs)))],'charcoal')
    for x,z,w in ((-.46,1.30,.99),(-1.95,1.28,.69),(.34,1.26,.43)):
        f.line([(x-w*.5,.285,z),(x,.286,z+.023),(x+w*.5,.285,z)],
               .015,'stone_light',4)
    for side in (-1,1):
        f.box((side*3.74,0,2.26),(.26,.45,2.97),'stone_light')
    f.box((0,0,3.63),(7.96,.52,.23),'stone')
    _roof(f,8.20,1.17,3.73,.46,3.66,curl=.20)
    batch.finish()


def _gate(api, name, origin, angle, kind):
    primary=kind=='west'
    inner=kind=='inner'
    half=6.05 if inner else (9.3 if primary else 7.9)
    depth=3.25 if inner else (6.8 if primary else 5.35)
    top=GROUND+(5.94 if inner else (6.65 if primary else 6.05))
    batch=api.batch('City walls',name)
    f=Frame(batch,origin,angle)
    _vault(f,half,depth,top,GATE_WIDTH)
    if inner:
        # A flat parapet leaves a clear sight line beyond the first gatehouse.
        for sign in (-1,1):
            for i in range(6):
                f.box(((i-2.5)*1.91,sign*1.38,top+.60),(1.20,.46,.82),'stone')
        batch.finish()
        return
    if primary:
        _gate_face(f,half,depth,top)
        _timber_storey(f,14.1,5.4,top+.22,2.04,5,carved=True)
        _roof(f,18.0,9.4,top+2.31,1.31,5.85,1.88,curl=.61,ceremonial=True)
        for u in (-7.62,-5.62,-2.8,2.8,5.62,7.62):
            _hanging_lantern(f,u,4.30,top+1.65+.17*(abs(u)/7.62)**3)
        _timber_storey(f,11.67,3.78,top+3.58,1.63,5,carved=True)
        _roof(f,15.72,7.65,top+5.11,2.26,4.35,curl=.65,ceremonial=True)
        for u,shade,phase in ((-14.2,'indigo',.2),(13.0,'lacquer',1.7)):
            _pennon(f,u,-.53,GROUND+5.51,3.2,shade,phase)
    else:
        _timber_storey(f,10.2,3.93,top+.18,1.65,3)
        _roof(f,13.2,6.8,top+1.87,1.93,3.31,curl=.48)
    batch.finish()


def _corner(api,name,p,angle):
    batch=api.batch('City walls',name)
    f=Frame(batch,p,angle)
    f.slab((-3.25,3.25,-3.25,3.25,GROUND-.12),
           (-2.67,2.67,-2.67,2.67,GROUND+5.48),'stone')
    f.box((0,0,GROUND+5.55),(5.78,5.78,.26),'stone_light')
    for s in (-1,1):
        for t in (-1,1):
            f.cylinder((s*1.88,t*1.88,GROUND+5.62),
                       (s*1.88,t*1.88,GROUND+7.65),.18,.135,'wood')
            f.box((s*1.88,t*1.88,GROUND+7.49),(.53,.49,.23),'pale_wood')
        f.box((0,s*1.88,GROUND+7.52),(4.6,.20,.24),'wood')
        f.box((s*1.88,0,GROUND+7.52),(.20,4.6,.24),'wood')
        f.box((s*1.98,0,GROUND+6.15),(.13,4.0,.16),'wood')
        f.box((0,s*1.98,GROUND+6.15),(4.0,.13,.16),'wood')
    _roof(f,6.42,5.93,GROUND+7.65,1.56,.76,curl=.46)
    batch.finish()


def build_fortifications(api):
    """Build the gate precinct and a linked counterclockwise city-wall circuit."""
    for i,a in enumerate(CIRCUIT):
        b=CIRCUIT[(i+1)%len(CIRCUIT)]
        gaps={
            0:((15.1,-36),(30.9,-36)),       # South land gate by the river
            4:((10.9,65),(-4.9,65)),         # North market gate
            6:((-34,4.3),(-34,-14.3)),       # West gatehouse
        }
        if i in gaps:
            start,end=gaps[i]
            _wall(api,f'Curtain {i+1}a',a,start,seed=2*i)
            _wall(api,f'Curtain {i+1}b',end,b,seed=2*i+1)
        else:
            _wall(api,f'Curtain {i+1}',a,b,seed=2*i)
    _gate(api,'West gate • double-eaved tower',(-34,-5),math.pi/2,'west')
    _gate(api,'North gate • mountain approach',(3,65),0,'north')
    _gate(api,'South gate • reed-bank approach',(23,-36),0,'south')
    _wall(api,'Barbican • south curtain',(-34,-17),(-12,-17),4.13,2.62)
    _wall(api,'Barbican • eastern curtain',(-12,-17),(-12,-3.05),4.13,2.62,2)
    _wall(api,'Barbican • inner gate return',(-12,9.05),(-12,10.2),4.13,2.62,4)
    _wall(api,'Barbican • north curtain',(-12,10.2),(-34,10.2),4.13,2.62,3)
    _gate(api,'Barbican • open inner vault',(-12,3),math.pi/2,'inner')
    _spirit_screen(api)
    for i in (0,2,4,6):
        _corner(api,f'Corner {i+1} • hipped watch pavilion',CIRCUIT[i],0)
