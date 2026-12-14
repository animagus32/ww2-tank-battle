"""Drive-through spinning sheds. Movable roof shells are separate from the floor."""
from math import atan2, cos, sin, tau

from riverfront import strip


def pane(p, x, y, z, width, depth, height, side, ink='Glass'):
    # Cast iron windows. A single pane inset in the masonry with raised bars.
    def block(u,off,v,w,d,h,m):
        if side=='x':
            p.box((x+off,y+u,z+v),(d,w,h),m)
        else:
            p.box((x+u,y+off,z+v),(w,d,h),m)
    block(0,0,0,width,depth,height,ink)
    for a in (-1,1):
        block(a*width/2,0,0,.128,depth+.17,height+.14,'Iron')
        block(a*width/4,0,0,.063,depth+.084,height,'Steel')
        block(0,0,a*height/6,width+.06,depth+.116,.077,'Steel')
        block(0,0,a*(height/2+.069),width+.38,depth+.42,.187,'Granite')
    block(0,0,0,.091,depth+.143,height+.12,'Iron')


def front(api,p,cx,y,side,index):
    # Counterweighted door panels stand open behind the two gate posts.
    def block(x,off,h,w,d,z,m):
        p.box((cx+x,y+side*off,h),(w,d,z),m)
    for s in (-1,1):
        block(s*10,0,4.56,7.86,.46,9.12,'Brick')
        for dx in (6.527,13.54):
            block(s*dx,.08,4.74,.818,.799,9.48,'Brick')
            for height in (6.37,8.94):
                block(s*dx,.103,height,1.027,.96,.278,'Granite')
        pane(p,cx+10*s,y,3.87,4.7,.54,3.85,'y')
        pane(p,cx+10*s,y,7.49,4.71,.54,1.86,'y','Tea')
        block(s*10,-.46,3.18,6.98,.238,6.32,'Steel')
        for z in (.48,3.17,6.02):
            block(s*10,-.63,z,6.89,.162,.188,'Iron')
        for sz in (-1,1):
            p.rod([(cx+6.73*s,y-side*.67,3.16),(cx+13.22*s,y-side*.67,3.16+sz*2.86)],
                  .077,'Tea',5)
        block(s*6.15,.017,3.22,.242,.859,6.44,'Iron')
        block(s*6.527,.51,5.146,.41,.34,.65,'Paper')
        block(s*6.527,.51,5.567,.641,.56,.227,'Iron')
    block(0,0,7.95,12.87,.61,3.09,'Brick')
    block(0,.111,6.52,13.2,.88,.236,'Granite')
    block(0,.233,9.32,14.05,.76,.244,'Granite')
    block(0,.323,7.993,11.63,.209,2.213,'Lime')
    block(0,.446,7.993,11.11,.096,1.921,'Tea' if not index else 'Red')
    api.letters(p,'廠紗二第華申' if index else '廠紗一第華申',cx,y+side*.511,
                7.971,8.33,'Bone',reverse=side>0)
    block(0,.306,9.663,7.21,.655,.638,'Brick')
    block(0,.306,10.012,7.614,.784,.205,'Granite')
    block(0,.36,10.36,3.19,.606,.581,'Lime')
    block(0,.36,10.746,3.55,.823,.232,'Granite')


def skin(api,p,cx,index,door=None):
    for s in (-1,1):
        front(api,p,cx,-114+s*19.73,s,index)
        x=cx+13.78*s
        if door:
            # Through passage linking the aisles. Keep the lintel and sill
            # ends on separate roof/floor meshes for the overhead camera.
            width=door['width']
            length=(39.72-width)/2
            for sign in (-1,1):
                y=-door['z']+sign*(length+width)/2
                p.box((x,y,4.52),(.419,length,9.04),'Brick')
                p.box((x,-door['z']+sign*(width/2+.36),3.233),(.831,.711,6.47),'Brick')
            p.box((x,-door['z'],7.719),(.594,width,2.641),'Brick')
            p.box((x,-door['z'],6.409),(.861,width+1.34,.324),'Granite')
            p.box((x,-door['z'],7.67),(.861,width-.21,1.713),'Tea')
            api.letters(p,'運貨專道',x+s*.451,-door['z'],7.67,5.94,'Bone',along=True,reverse=s<0)
        else:
            p.box((x,-114,4.52),(.419,39.72,9.04),'Brick')
        p.box((x,-114,8.93),(.63,40.23,.321),'Mortar')
        for i in range(8):
            y=-96.5-i*5
            if door and abs(y+door['z'])<door['width']/2:continue
            pane(p,x,y,4.94,3.45,.473,5.29,'x','Glass' if (i+index)%3 else 'Tea')
            if i:
                p.box((x,y+2.5,4.58),(.783,.61,9.16),'Brick')
        for i in range(5):
            y=-101.67-i*8
            if door and abs(y+door['z'])<door['width']/2:continue
            p.rod([(x+.33*s,y,.26),(x+.33*s,y,8.44),(x+.62*s,y,9.18)],.103,'Iron',6)
            for h in (1.54,6.72):
                p.box((x+.32*s,y,h),(.286,.279,.11),'Mortar')
    # Five glazed north-facing clerestories. Each bay drains to a boxed valley.
    angle=atan2(3.09,8)
    for i in range(5):
        y=-94-i*8
        p.box((cx,y-4,10.685),(28.66,8.802,.244),'Clay' if index else 'Tile',(angle,0,0))
        p.box((cx,y-.121,10.571),(27.93,.106,2.997),'Glass')
        for h in (9.131,10.467,12.12):
            p.box((cx,y-.066,h),(28.49,.199,.14),'Steel')
        p.box((cx,y-.047,12.28),(28.91,.357,.184),'Eaves')
        p.box((cx,y-7.958,9.118),(28.99,.392,.258),'Rust')
        for j in range(-7,8):
            p.box((cx+j*1.94,y-.095,10.59),(.127,.21,3.14),'Steel')
            p.box((cx+j*1.94,y-4,10.818),(.077,8.597,.093),'Eaves',(angle,0,0))
        for s in (-1,1):
            x=cx+s*13.964
            p.shape([(x,y,9),(x,y-8.1,9),(x,y,12.16)],[(0,1,2)],'Brick')
            p.box((x,y-4,10.592),(.38,8.677,.242),'Granite',(angle,0,0))
        p.box((cx,y-.72,7.518),(27.84,.214,.267),'Steel')
        for j in range(-3,4):
            x=cx+3.96*j
            p.rod([(x-2,y-.72,9.05),(x,y-.72,7.53),(x+2,y-.72,9.05)],.092,'Steel',4)
        for x in (cx-7.1,cx,cx+7.1):
            p.tube((x,y-.72,6.58),(x,y-.72,7.489),.04,.04,'Ink',5)
            p.tube((x,y-.72,6.57),(x,y-.72,6.91),.51,.13,'Tea',8)
            p.tube((x,y-.72,6.478),(x,y-.72,6.575),.205,.44,'Paper',8)


def wheel(p,x,y,h,r,ink):
    """A hollow cast flywheel with brass hub and six spokes, axle along X."""
    n=16
    def edge(dx,rad):
        return [(x+dx,y+r*rad*cos(tau*i/n),h+r*rad*sin(tau*i/n)) for i in range(n+1)]
    a,b,c,d=[edge(off,k) for off,k in [(-.122,1),(.122,1),(.122,.845),(-.122,.845)]]
    for u,v in ((a,b),(b,c),(c,d),(d,a)):
        strip(p,u,v,ink)
    for i in range(3):
        p.box((x,y,h),(.122,1.84*r,.088*r),ink,(i*tau/6,0,0))
    p.tube((x-.2,y,h),(x+.2,y,h),r*.174,r*.174,'Ochre',9)


def generator(p,x):
    y=-112
    p.box((x,y,.201),(3.39,5.46,.381),'Soot')
    p.box((x,y,.52),(3.13,5.13,.34),'Iron')
    p.box((x+.56,y,1.15),(1.61,3.06,1.14),'Steel')
    p.tube((x-.847,y,1.93),(x+1.369,y,1.93),1.23,1.23,'Tea',18)
    for j in range(8):
        u=x-.64+.251*j
        p.tube((u,y,1.93),(u+.12,y,1.93),1.282,1.282,'Steel',16)
    p.tube((x-1.567,y,1.93),(x-.65,y,1.93),.346,.346,'Iron',12)
    wheel(p,x-1.111,y,1.93,1.386,'Red')
    for s in (-1,1):
        p.box((x+.232,y+s*1.959,1.39),(1.829,.61,1.603),'Steel')
        p.box((x-.742,y+s*1.959,1.744),(.158,.579,.682),'Iron')
        p.tube((x-.939,y+s*1.959,1.766),(x-.8,y+s*1.959,1.766),.227,.227,'Bone',12)
        p.box((x-.954,y+s*1.959,1.766),(.058,.301,.042),'Ink',(.724*s,0,0))
        pipe=[(x+.31,y+s*1.957,2.177),(x+.31,y+s*1.957,3.39),
              (x+.31,y+s*1.486,3.91),(x+.31,y+s*.351,3.91),(x+.31,y+s*.351,3.08)]
        p.rod(pipe,.159,'Rust',9)
        for elbow in pipe[1:-1]:
            p.oval(elbow,(.193,.193,.193),'Rust',8,4)
        for h in (2.31,3.087):
            p.tube((x+.31,y+s*1.957,h),(x+.31,y+s*1.957,h+.106),.231,.231,'Iron',10)
    p.tube((x+.31,y,3.64),(x+.31,y,4.37),.364,.364,'Iron',10)
    p.tube((x+.31,y,4.31),(x+.31,y,4.482),.449,.449,'Ochre',10)


def bale(p,x,y,z):
    # Chamfered, strapped compressed cotton.
    profile=[(-.97,-.53),(-.79,-.737),(.79,-.737),(.97,-.53),(.97,.53),
             (.79,.737),(-.79,.737),(-.97,.53)]
    p.rings([[(x+u*k,y+v*k,z+h) for u,v in profile]
             for h,k in [(0,.88),(.17,1),(.992,1),(1.178,.88)]],'Bone')
    for dx in (-.512,.512):
        p.box((x+dx,y,z+.596),(.091,1.488,1.188),'Bark')


def machine(p,x,y,side,spinning):
    """Low rows of roving bobbins alternate with broad cloth rolls."""
    p.box((x,y,.246),(3.88,5.56,.371),'Iron')
    p.box((x,y,.864),(3.47,5.22,1.059),'Steel')
    p.box((x,y,1.473),(3.85,5.57,.15),'Tea')
    for s in (-1,1):
        p.box((x+s*1.642,y,2.677),(.157,5.404,.189),'Steel')
        p.box((x,y+s*2.53,2.648),(3.53,.15,.174),'Steel')
        for t in (-1,1):
            p.box((x+s*1.639,y+t*2.569,2.01),(.19,.208,2.022),'Tea')
    if spinning:
        for s in (-1,1):
            for j in range(7):
                a,b=x+s*1.308,y-2.076+j*.692
                p.tube((a,b,1.54),(a,b,2.37),.227,.118,'Bone' if j%3 else 'Ochre',7)
                p.tube((a,b,2.34),(a,b,2.68),.056,.056,'Bark',5)
    else:
        for s in (-1,1):
            a=x+s*1.063
            p.tube((a,y-2.64,2.08),(a,y+2.64,2.08),.107,.107,'Iron',8)
            p.tube((a,y-2.316,2.08),(a,y+2.316,2.08),.51,.51,'Bone' if s>0 else 'Mortar',14)
        p.box((x,y,2.571),(2.177,4.61,.063),'Bone')
        for j in range(11):
            p.box((x,y-1.99+j*.398,2.619),(2.191,.048,.048),'Rust')
    shaft=x-side*1.96
    wheel(p,shaft,y+.21,1.61,.966,'Rust')
    p.tube((shaft-.171,y+.21,5.713),(shaft+.171,y+.21,5.713),.339,.339,'Iron',10)
    for s in (-1,1):
        p.box((shaft,y+.21+s*.65,3.68),(.169,.051,4.203),'Bark',(s*.151,0,0))


def plinth(p,cx,s,door):
    """Keep sill-height masonry on the floor mesh when the shell is hidden."""
    xx=cx+13.78*s
    width=door['width'] if door else 0
    for h,w,d,z,m in [(.527,.586,39.941,1.067,'Soot'),(1.373,.569,39.921,.661,'Brick'),
                      (1.747,.765,39.943,.179,'Granite')]:
        if door:
            length=(d-width)/2
            for sign in (-1,1):
                p.box((xx,-door['z']+sign*(length+width)/2,h),(w,length,z),m)
        else:
            p.box((xx,-114,h),(w,d,z),m)
    for j in range(1,8):
        yy=-94-j*5
        if door and abs(yy+door['z'])<width/2:continue
        p.box((xx,yy,.955),(.846,.718,1.91),'Brick')
        p.box((xx,yy,1.981),(.946,.851,.197),'Mortar')
    for end in (-1,1):
        yy=-114+19.73*end
        p.box((cx+s*10,yy,.476),(7.91,.632,.953),'Soot')
        p.box((cx+s*10,yy,1.277),(7.83,.554,.691),'Brick')
        p.box((cx+s*10,yy,1.658),(7.86,.769,.16),'Granite')
        for dx in (6.471,13.499):
            a,b=cx+s*dx,yy+.077*end
            p.box((a,b,.334),(.935,.941,.653),'Soot')
            p.box((a,b,1.38),(.888,.849,1.573),'Brick')
            p.box((a,b,2.201),(.939,.922,.231),'Granite')
            p.box((a,b,.674),(.94,.969,.176),'Mortar')


def interior(p,cx,index,door=None):
    p.box((cx,-114,-.077),(27.1,39.91,.201),'Paving')
    for s in (-1,1):
        plinth(p,cx,s,door)
        x=cx+s*6.425
        for j in range(16):
            p.box((cx+s*5.88,-95.11-j*2.5,.03),(.108,1.68,.017),'Ochre')
        # Leave the generator face unobstructed beside the service aisle.
        anchors=[-94.75-j*7.733 for j in range(6)]
        if door:
            anchors[2]=-door['z']+door['width']/2+.526
            anchors[3]=-door['z']-door['width']/2-.526
            for i in range(8):
                p.box((cx-12.25+3.5*i,-door['z']+s*(door['width']/2-.321),.032),(2.022,.106,.012),'Ochre')
        elif s>0:
            anchors[2]=-108.91
        for a,b in zip(anchors,anchors[1:]):
            if (door or s>0) and a==anchors[2]:
                continue
            for y in (a,b):
                toward=1 if y==b else -1
                p.box((x,y+1.57*toward,.589),(.104,.105,1.132),'Iron')
                p.box((x,y+.79*toward,1.146),(.128,1.667,.096),'Steel')
                p.box((x,y+.79*toward,.637),(.106,1.651,.076),'Iron')
        for y in anchors:
            p.box((x,y,3.781),(.261,.452,7.554),'Steel')
            for dx in (-.173,.173):
                p.box((x+dx,y,3.819),(.097,.544,7.498),'Tea')
            p.box((x,y,.454),(.761,.833,.844),'Soot')
            p.box((x,y,7.34),(.763,.977,.321),'Iron')
            p.box((x+s*3.617,y,6.11),(7.13,.113,.16),'Steel')
            p.rod([(x,y,5.04),(x+s*1.868,y,6.169)],.076,'Iron',5)
            p.box((cx+s*8.032,y,5.941),(.22,.17,.529),'Steel')
            edge=cx+s*13.39
            p.box((edge,y,3.936),(.229,.235,4.542),'Iron')
            p.rod([(edge,y,4.86),(edge-s*1.276,y,6.127)],.081,'Steel',5)
            p.box((cx+s*11.447,y,6.228),(1.362,.231,.196),'Tea')
            for dx,h,r in [(11.05,6.411,.26),(11.82,6.47,.19)]:
                xx=cx+s*dx
                p.tube((xx,y-.118,h),(xx,y+.118,h),r,r,'Iron',8)
        for dx,h,r,m in [(8.032,5.713,.113,'Iron'),(11.05,6.411,.21,'Rust'),(11.82,6.47,.143,'Steel')]:
            xx=cx+s*dx
            p.tube((xx,-133.45,h),(xx,-94.58,h),r,r,m,8)
        for j in range(4):
            y=-100.65-j*9.025
            if door and j in (1,2):continue
            if not (s>0 and j==1):
                machine(p,cx+s*9.992,y,s,not index)
        for y in (-96.43,-105.08,-123.37,-131.86):
            for j in range(2):
                bale(p,cx+s*(8.51+j*2.23),y,.024)
            bale(p,cx+s*10.74,y,1.21)


def build(api,collection):
    door=api.crossings.LAYOUT['mills']
    for index,cx in enumerate(door['xs']):
        shell,body,drive=api.Part(),api.Part(),api.Part()
        skin(api,shell,cx,index)
        interior(body,cx,index)
        generator(drive,cx+8)
        shell.finish(f'Shell{index}',collection)
        body.finish(f'Mill{index}',collection)
        drive.finish(f'Power{index}',collection)
        shell,body=api.Part(),api.Part()
        skin(api,shell,cx,index,door)
        interior(body,cx,index,door)
        shell.finish(f'ConquestShell{index}',collection)
        body.finish(f'ConquestMill{index}',collection)
