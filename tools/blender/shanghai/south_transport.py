"""Original civilian transport miniatures. Blender +Y points north."""
from math import cos, pi, sin, tau

from riverfront import freight, strip


def hoop(p, x, y, h, r, color='Rust', n=14):
    """Open rim in the vertical XZ plane."""
    def edge(radius,depth):
        return [(x+radius*cos(tau*i/n),y+depth,h+radius*sin(tau*i/n)) for i in range(n+1)]
    a,b,c,d=[edge(r*s,r*t) for s,t in [(1,-.11),(1,.11),(.76,.11),(.76,-.11)]]
    for start,end in ((a,b),(b,c),(c,d),(d,a)):
        strip(p,start,end,color)


def steamer(p, cx, number):
    # The flat-bottomed hull flares out to a raised bow. Its sides cross the
    # waterline at -1.77. Every item travels with the same named mesh.
    y=-70
    stations=[(-8.47,1.38,.24),(-7.68,2.16,.07),(-6.4,2.43,0),(4.64,2.44,0),
              (6.72,1.91,.18),(7.78,1.16,.41),(8.48,.18,.64)]
    def contour(scale,height):
        a=[(cx+x,y-w*scale,height+rise) for x,w,rise in stations]
        a.extend((cx+x,y+w*scale,height+rise) for x,w,rise in reversed(stations))
        return a+[a[0]]
    trim=['Tea','Rust','Steel'][number]
    prev=contour(.74,-2.94)
    for radius,h,m in [(.92,-1.46,'Rust'),(.99,-.46,trim),(1,-.39,'Bark'),
                       (1,-.23,'Iron'),(.97,-.22,'Ochre'),(.97,-.09,trim),
                       (.99,-.03,'Iron'),(.91,-.03,'Cedar'),(.91,-.46,'Bark')]:
        edge=contour(radius,h)
        strip(p,prev,edge,m)
        prev=edge
    strip(p,prev[:7],list(reversed(prev[7:14])),'Cedar')
    # Wheelhouse, front panes with framing, weather boards and signal box.
    x=cx-4.47
    p.box((x,y,.68),(4.11,3.36,2.29),'Bone')
    p.box((x,y,-.13),(4.23,3.51,.56),trim)
    p.box((x,y,1.86),(4.63,3.94,.24),'Iron')
    p.box((x,y,2.01),(4.54,3.83,.081),trim)
    for side in (-1,1):
        for i in range(4):
            p.box((x-1.47+.981*i,y+side*1.692,1.196),(.825,.08,.79),'Glass')
        p.box((x,y+side*1.76,.728),(4.21,.135,.105),'Bark')
        p.box((x+.43,y+side*1.763,.082),(1.08,.053,.95),'Cedar')
        p.box((x+.74,y+side*1.83,.255),(.19,.081,.074),'Ochre')
        for i in range(3):
            p.box((x+side*2.069,y+(i-1)*1.051,1.2),(.088,.879,.78),'Glass')
        hoop(p,x-1.11,y+side*1.85,.23,.461,'Red')
        for j in (-1,1):
            p.box((x-1.11,y+side*1.85,.23+j*.389),(.168,.121,.132),'Bone')
        for i in range(6):
            a=cx-6.86+i*2.45
            p.box((a,y+side*2.117,.269),(.067,.067,.94),'Iron')
        p.box((cx-.72,y+side*2.117,.74),(12.42,.076,.08),'Steel')
        p.box((cx-.72,y+side*2.117,.31),(12.42,.046,.045),'Iron')
        for j in (-6.23,.4,4.16):
            hoop(p,cx+j,y+side*2.437,-.978,.554,'Ink')
            p.rod([(cx+j,y+side*2.22,-.04),(cx+j,y+side*2.466,-.624)],.047,'Bark',5)
    for h,end,a,b,m in [(1.96,2.27,.77,.7,'Iron'),(2.25,3.62,.591,.531,trim),
                        (3.61,3.92,.533,.522,'Bone'),(3.91,4.27,.53,.49,'Iron'),
                        (4.26,4.39,.56,.56,'Ink')]:
        p.tube((x-.51,y,h),(x-.51,y,end),a,b,m,14)
    p.tube((x-.51,y,4.389),(x-.51,y,4.395),.459,.459,'Shade',14)
    p.box((x+1.2,y,2.27),(.72,1.88,.47),'Bone')
    p.box((x+1.2,y,2.52),(.82,1.98,.089),'Bark')
    # Cargo hatch and wood-braced loading mast.
    p.box((cx+1.493,y,-.239),(7.02,3.61,.49),'Iron')
    p.box((cx+1.493,y,.047),(6.86,3.39,.14),'Mortar')
    for i in range(4):
        for j in (-1,0,1):
            if (i+2*j+number)%5==0:
                continue
            xx=cx-1.03+i*1.52
            if number==1:
                p.tube((xx,y+j*1.1,.117),(xx,y+j*1.1,1.35),.503,.503,'Steel',10)
                for height in (.28,1.15):
                    p.tube((xx,y+j*1.1,height),(xx,y+j*1.1,height+.06),.531,.531,'Iron',10)
            else:
                freight(p,xx,y+j*1.1,.117,1.13)
                if (i+j+number)%3==1:
                    freight(p,xx,y+j*1.1,1.113,1.084)
    mast=cx+5.91
    p.tube((mast,y,-.45),(mast,y,4.59),.145,.086,'Cedar',8)
    p.box((mast,y,3.86),(.108,2.1,.106),'Bark')
    p.rod([(mast,y,1.57),(mast-3.32,y,2.84)],.106,'Cedar',6)
    p.rod([(mast-3.32,y,2.84),(mast,y,4.29),(cx+7.76,y,.24)],.036,'Iron',5)
    for side in (-1,1):
        p.rod([(mast,y,4.35),(cx+4.83,y+side*2.09,-.067)],.033,'Iron',4)
        p.box((mast,y+side*.92,4.05),(.19,.21,.31),'Paper')
        p.tube((cx+6.7,y+side*.93,-.25),(cx+6.7,y+side*.93,.48),.111,.108,'Iron',7)
    p.shape([(mast,y,4.56),(mast-1.27,y+.16,4.4),(mast,y,4.09)],[(0,1,2)],'Red')


def convoy(p):
    # A small commercial lorry. The lower centre is its steering pivot.
    p.box((0,0,.62),(1.79,5.25,.36),'Iron')
    p.box((0,-1.14,1.01),(2.48,3.1,.3),'Bark')
    p.box((0,.945,1.293),(2.02,1.31,1.142),'Tea')
    p.box((0,.914,2.026),(1.88,1.107,.787),'Glass')
    p.box((0,.931,2.47),(2.244,1.568,.145),'Steel')
    p.box((0,.94,2.567),(2.089,1.369,.081),'Tea')
    p.box((0,1.475,2.096),(.087,.087,.84),'Iron')
    p.box((0,2.067,1.254),(1.42,1.274,.87),'Steel')
    p.box((0,2.01,1.682),(1.19,1.016,.085),'Tea')
    p.box((0,2.694,1.26),(1.06,.074,.763),'Ink')
    for i in range(-5,6):
        p.box((i*.091,2.74,1.26),(.032,.03,.719),'Mortar')
    p.box((0,2.7,.686),(2.492,.173,.196),'Iron')
    p.box((0,-2.692,.703),(2.47,.142,.144),'Iron')
    for axle in (-1.71,1.91):
        p.tube((-.93,axle,.482),(.93,axle,.482),.126,.126,'Ink',8)
        for s in (-1,1):
            for a,b,r,m in [(.791,1.196,.48,'Ink'),(1.18,1.242,.419,'Shade'),
                             (1.23,1.254,.311,'Steel'),(1.25,1.276,.196,'Iron'),
                             (1.27,1.304,.118,'Ochre')]:
                p.tube((s*a,axle,.48),(s*b,axle,.48),r,r,m,16)
            for j in range(6):
                a=tau*j/6
                p.box((s*1.284,axle+.231*cos(a),.48+.231*sin(a)),(.035,.05,.05),'Mortar')
    for s in (-1,1):
        for y in (.423,1.449):
            p.box((s*.941,y,2.112),(.116,.132,.682),'Tea')
        p.box((s*1.011,.949,1.381),(.038,1.042,.841),'Steel')
        p.box((s*1.044,.619,1.677),(.06,.237,.062),'Mortar')
        p.box((s*1.07,.739,.714),(.48,1.072,.089),'Bark')
        p.box((s*1.024,1.947,1.006),(.568,1.21,.1),'Tea')
        for j in (-1,1):
            p.box((s*1.024,1.947+j*.602,.91),(.57,.259,.092),'Tea',(-j*.89,0,0))
        p.tube((s*.918,2.368,1.269),(s*.918,2.639,1.269),.177,.181,'Iron',12)
        p.tube((s*.918,2.634,1.269),(s*.918,2.661,1.269),.156,.154,'Paper',12)
        for j in range(6):
            p.box((s*.718,1.762+j*.105,1.412),(.036,.051,.302),'Ink',(-.17,0,0))
        for j in range(3):
            p.box((s*1.161,-1.18,1.26+j*.199),(.108,3.012,.183),'Cedar')
        for j in range(4):
            p.box((s*1.227,.165-j*.932,1.45),(.069,.106,.844),'Steel')
        p.box((s*.954,-2.71,.852),(.21,.125,.13),'Red')
    for j in range(3):
        p.box((0,-2.649,1.26+j*.199),(2.352,.102,.177),'Cedar')
    for s in (-1,1):
        freight(p,s*.548,-2.064,1.143,.941)
    # Hooped canvas and raised rear flap.
    def bow(y,r):
        return [(-r,y,1.743)]+[(-r*cos(i*pi/10),y,2.18+.53*r*sin(i*pi/10))
                                for i in range(11)]+[(r,y,1.743)]
    for i in range(4):
        y=.253-i*.726
        strip(p,bow(y,1.227),bow(y-.728,1.227),'Drab')
    for i in range(5):
        y=.253-i*.726
        strip(p,bow(y,1.24),bow(y-.064,1.24),'Bark')
    p.rings([bow(.221,1.18),bow(.249,1.18)],'Drab')
    p.tube((-1.04,-2.665,2.313),(1.04,-2.665,2.313),.117,.117,'Drab',9)
    for x in (-.67,.67):
        p.tube((x-.061,-2.665,2.313),(x+.061,-2.665,2.313),.125,.125,'Bark',8)
