"""Industrial south bank, landings and civilian transport for Suzhou Creek."""
from math import atan2, cos, hypot, sin, tau
from random import Random

import south_mills
import south_transport
from riverfront import freight, strip


def build(api):
    collection=api.collection('South bank')
    south_mills.build(api,collection)
    truck=api.Part()
    south_transport.convoy(truck)
    truck.finish('Convoy',collection)
    works=api.Part()
    boiler_house(api,works)
    works.finish('Boiler house and water tower',collection)
    pavement=api.Part()
    legacy=api.Part()
    roads(api,pavement,legacy)
    pavement.finish('Loading tracks and lanterns',collection)
    yards,docks=api.Part(),api.Part()
    for i,x in enumerate((23,49,75)):
        boat=api.Part()
        south_transport.steamer(boat,x,i)
        boat.finish(f'Steamer{i}',collection)
        side_street=api.crossings.LAYOUT['freight']
        if x==side_street['x']:
            warehouse(api,legacy,x,i)
            freight=api.Part()
            open_shed(api,freight,x,side_street)
            freight.finish('ConquestFreight',collection)
        else:
            warehouse(api,yards,x,i)
        stockyard(yards,x,i)
        jetty(docks,x)
        crane(docks,x,i)
    legacy.finish('LegacyShed',collection)
    yards.finish('Goods sheds and stockpiles',collection)
    docks.finish('Quay cranes',collection)


def gable(p,x,y,width,depth,eaves,rise,tile,masonry,monitor=False):
    """Pitched warehouse with a raised ventilation strip and timber fascia."""
    angle=atan2(rise,width/2)
    p.box((x,y,eaves/2),(width,depth,eaves),masonry)
    p.box((x,y,.48),(width+.21,depth+.21,.97),'Soot')
    p.rings([[(x-width/2,yy,eaves-.04),(x,yy,eaves+rise),
              (x+width/2,yy,eaves-.04)] for yy in (y-depth/2,y+depth/2)],masonry)
    ridge=eaves+rise
    p.box((x,y,ridge+.13),(.458,depth+1,.248),'Eaves')
    for s in (-1,1):
        xx=x+s*width/4
        p.box((xx,y,eaves+rise*.5),(hypot(width/2,rise)+.702,depth+.924,.233),tile,(0,s*angle,0))
        p.box((x+s*width/2,y,eaves-.12),(.603,depth+.815,.33),'Eaves')
        p.box((x,y+s*depth/2,eaves-.15),(width+.12,.401,.315),'Granite')
        for t in (-1,1):
            p.box((xx,y+t*(depth/2+.414),eaves+rise/2),
                  (hypot(width/2,rise)+1,.301,.343),'Mortar',(0,s*angle,0))
        if monitor:
            p.box((x+s*1.611,y,ridge+.341),(.203,depth*.78,1.709),'Glass')
            for i in range(13):
                p.box((x+s*1.611,y+depth*(i-6)*.065,ridge+.361),(.357,.109,1.593),'Steel')
            for h in (-.34,.326,1.034):
                p.box((x+s*1.611,y,ridge+h),(.293,depth*.786,.092),'Iron')
            p.box((x,y+s*depth*.39,ridge+.399),(3.41,.217,1.631),'Eaves')
            p.box((x+s*.859,y,ridge+1.305),(2.169,depth*.8,.205),'Tile',(0,s*.224,0))
    if monitor:
        p.box((x,y,ridge+1.512),(.275,depth*.814,.205),'Steel')


def warehouse(api,p,x,i):
    y=-116
    tint=('Tea','Red','Drab')[i]
    gable(p,x,y,15.84,25.86,7.52,2.75,'Tile' if i==1 else 'Clay',
          'Brick' if i!=1 else 'Soot',True)
    for s in (-1,1):
        yy=y+s*12.93
        p.box((x,yy+s*.137,2.68),(7.42,.316,5.33),'Shade')
        for side in (-1,1):
            xx=x+side*1.755
            p.box((xx,yy+s*.324,2.6),(3.47,.261,5.2),tint)
            for h in (.397,2.81,4.886):
                p.box((xx,yy+s*.471,h),(3.46,.161,.162),'Iron')
            for n in range(1,6):
                p.box((xx+(n-3)*.55,yy+s*.451,2.612),(.067,.063,5.14),'Bark')
            for r in (-1,1):
                p.rod([(xx-1.62*side,yy+s*.469,2.811),
                       (xx+1.62*side,yy+s*.469,2.654+r*2.25)],.108,'Steel',4)
            p.box((x+side*.268,yy+s*.568,1.855),(.135,.173,.581),'Iron')
            p.box((x+side*3.71,yy+s*.265,2.677),(.31,.517,5.387),'Granite')
            p.box((x+side*7.511,yy,3.76),(.598,.523,7.5),'Brick')
            south_mills.pane(p,x+side*5.565,yy,3.262,2.27,.217,3.64,'y')
            p.box((x+side*3.731,yy+s*.341,4.34),(.41,.497,.69),'Paper')
            p.box((x+side*3.731,yy+s*.341,4.77),(.58,.61,.19),'Iron')
        p.box((x,yy+s*.754,5.661),(8.87,2.203,.213),'Steel',(-s*.166,0,0))
        p.tube((x,yy+s*1.373,5.45),(x,yy+s*1.373,5.182),.129,.387,'Iron',8)
        p.oval((x,yy+s*1.373,5.156),(.228,.228,.164),'Light',8,4)
        p.box((x,yy+s*.183,7.205),(6.14,.491,1.737),'Lime')
        p.box((x,yy+s*.453,7.207),(5.826,.085,1.443),tint)
        api.letters(p,'庫倉'+'壹貳叁'[i]+'第',x,yy+s*.513,7.193,4.52,'Bone',reverse=s>0)
        south_mills.pane(p,x,yy,8.853,2.72,.212,.785,'y')
        xx=x+s*7.923
        for j in range(6):
            wy=y-10.75+j*4.3
            south_mills.pane(p,xx,wy,4.35,3.146,.118,3.668,'x')
            p.box((xx,wy+2.15,3.756),(.528,.561,7.507),'Brick')
            p.box((xx,wy+2.15,1.1),(.667,.713,.313),'Mortar')
            if j%2:
                p.tube((xx+.342*s,wy+2.15,.4),(xx+.342*s,wy+2.15,7.37),.109,.109,'Iron',6)
    # Stone threshold below the doors.
    for s in (-1,1):
        p.box((x,-103.19 if s==1 else -128.81,.109),(7.13,1.223,.219),'Granite')


def open_shed(api,p,x,street):
    """Two half-warehouses facing the express lane through the cargo block."""
    width=street['width']
    depth=(25.86-width)/2
    for s in (-1,1):
        y=-street['z']+s*(width+depth)/2
        gable(p,x,y,15.84,depth,6.74,2.6,'Tile','Soot')
        for sign in (-1,1):
            yy=y+sign*depth/2
            p.box((x,yy+.115*sign,2.53),(7.42,.261,4.95),'Shade')
            for j in (-1,1):
                xx=x+j*1.773
                p.box((xx,yy+.255*sign,2.512),(3.46,.187,4.824),'Cedar')
                for a in (-1,1):
                    p.rod([(xx-1.604,yy+.371*sign,2.56+a*2.14),
                           (xx+1.604,yy+.371*sign,2.56-a*2.14)],.095,'Bark',5)
                south_mills.pane(p,x+j*5.807,yy,3.57,2.632,.276,3.297,'y')
            p.box((x,yy+sign*.337,5.89),(6.211,.267,1.412),'Red')
            api.letters(p,'庫倉貳第',x,yy+sign*.484,5.89,4.47,'Bone',reverse=sign>0)
            south_mills.pane(p,x+sign*7.93,y,3.62,4.76,.224,3.348,'x')
        for j in range(10):
            p.box((x-7.2+j*1.6,-street['z']+s*(width/2-1.014),.042),(.863,.16,.034),'Ochre',(0,0,.43))


def boiler_house(api,p):
    x,y=-83.5,-121
    gable(p,x,y,10.46,17.63,8.19,2.259,'Tile','Brick')
    for s in (-1,1):
        xx=x+s*5.23
        for j in range(4):
            yy=y-6.57+j*4.38
            p.box((xx,yy+2.1,4.031),(.551,.593,8.036),'Brick')
            south_mills.pane(p,xx,yy,4.694,3.386,.207,4.801,'x','Tea')
        yy=y+s*8.836
        p.box((x,yy,2.465),(4.94,.453,4.91),'Tea')
        for j in range(13):
            p.box((x,yy+s*.217,.254+j*.362),(4.86,.157,.083),'Iron')
        p.box((x,yy,6.53),(5.051,.584,1.759),'Granite')
        api.letters(p,'房爐鍋',x,yy+s*.314,6.502,3.912,'Ink',reverse=s>0)
        for t in (-1,1):
            south_mills.pane(p,x+t*3.688,yy,4.11,1.681,.201,5.191,'y')
    for side,height in [(-1,17),(1,26)]:
        xx=x+side*2.67
        yy=y-side*3.596
        p.tube((xx,yy,7),(xx,yy,height),1.482,.884,'Brick',18)
        for top in (height-6.51,height-3.17,height-1.59,height-.64,height):
            radius=.956+.598*(height-top)/(height-7)
            p.tube((xx,yy,top-.179),(xx,yy,top),radius,radius,'Iron',18)
        p.tube((xx,yy,height),(xx,yy,height+.239),1.11,1.14,'Granite',18)
        p.tube((xx,yy,height+.237),(xx,yy,height+.247),.788,.788,'Ink',18)
    y=-104.65
    # A plank water tank on a braced steel tower. The feed pipe crosses the
    # boiler house wall above the cornice and turns down past the cistern.
    for s in (-1,1):
        for t in (-1,1):
            xx,yy=x+3.17*s,y+3.17*t
            p.box((xx,yy,.639),(1.176,1.176,1.273),'Soot')
            p.box((xx,yy,6.017),(.378,.378,10.21),'Steel')
            for j in range(3):
                h=1.219+j*3.231
                if t==1:
                    p.box((xx,y,h),(.277,6.653,.266),'Iron')
                if s==1:
                    p.box((x,yy,h),(6.653,.277,.266),'Iron')
                p.rod([(xx,yy,h),(xx,y-3.17*t,h+3.231)],.091,'Tea',5)
                p.rod([(xx,yy,h),(x-3.17*s,yy,h+3.231)],.091,'Tea',5)
    p.box((x,y,11.083),(8.87,8.87,.411),'Steel')
    p.tube((x,y,11.243),(x,y,17.303),3.691,3.87,'Cedar',32,False)
    for j in range(32):
        a=tau*j/32
        p.rod([(x+3.692*cos(a),y+3.692*sin(a),11.261),
               (x+3.876*cos(a),y+3.876*sin(a),17.303)],.047,'Bark',4)
    for j in range(6):
        h=11.48+j*1.109
        r=3.796+j*.035
        p.tube((x,y,h),(x,y,h+.169),r,r,'Iron',24)
    p.tube((x,y,17.27),(x,y,19.144),4.408,.232,'Steel',24,False)
    p.tube((x,y,19.09),(x,y,19.743),.192,.061,'Ochre',8)
    for j in (-1,1):
        p.rod([(x+1.74*j,-113,7.19),(x+1.74*j,y-1.59,7.19),
               (x+1.74*j,y-.93,7.85),(x+1.74*j,y-.93,11.35)],.377,'Rust',10)
        p.box((x+j*.448,y+4.57,6.39),(.085,.121,12.8),'Iron')
    for j in range(27):
        p.box((x,y+4.57,.331+j*.421),(.975,.138,.067),'Iron')
    for h in (1.31,4.54,7.612,10.929):
        p.box((x,y+3.914,h),(.88,1.373,.107),'Steel')


def colliery(p,x,rng):
    # A sampled low, angular heap with distinct dark facets. Rock fragments
    # follow the same height field, including the thin edges by the bunker.
    def surface(u,v):
        r=hypot(u/7.21,v/5.41)
        return .53+max(0,1-r)*4.29+.27*sin(u*1.38+v*.794)+.22*cos(u+1.94*v)
    def profile(v):
        return [(x+u,-148+v,surface(u,v)) for u in range(-7,8)]
    a=profile(-5)
    for v in range(-4,6):
        b=profile(v)
        strip(p,a,b,'Ink')
        a=b
    for j in range(126):
        u,v=rng.uniform(-6.93,6.93),rng.uniform(-4.962,4.962)
        r=rng.uniform(.116,.522)
        p.oval((x+u,-148+v,surface(u,v)),(r,r*.854,r*.719),rng.choice(('Ink','Shade','Iron')),
               5,3,smooth=False)


def stockyard(p,x,i):
    y=-148
    p.box((x,y,.139),(15.64,11.89,.28),'Soot')
    for side in (-1,1):
        p.box((x+side*7.79,y,1.099),(.391,11.891,2.207),'Brick')
        p.box((x+side*7.79,y,2.241),(.577,11.948,.261),'Granite')
        for j in range(5):
            p.box((x+side*7.74,y-5.569+2.781*j,1.279),(.577,.463,2.536),'Mortar')
        for j in (-1,1):
            p.box((x+side*5.647,y+j*5.66,1.087),(4.287,.412,2.201),'Brick')
            p.box((x+side*5.647,y+j*5.66,2.249),(4.436,.608,.268),'Granite')
            p.box((x+side*3.581,y+j*5.661,1.292),(.537,.639,2.582),'Mortar')
    if i==0:
        colliery(p,x,Random(1937))
        for side in (-1,1):
            for j in range(4):
                p.box((x,y+side*5.661,.504+j*.399),(7.13,.203,.347),'Bark')
        return
    for j in range(6):
        for n in range(5):
            levels=1+(j*3+n*2+i)%4
            for k in range(levels):
                xx,yy=x-5.672+j*2.212,y-3.884+n*1.902
                if i==1:
                    south_mills.bale(p,xx,yy,.28+1.19*k)
                else:
                    freight(p,xx,yy,.28+1.581*k,1.784)
    # Weather shelter with one open side over the cotton stacks.
    if i==1:
        for side in (-1,1):
            for j in range(4):
                yy=y-5.562+j*3.691
                p.box((x+7.452*side,yy,3.297),(.243,.243,6.501),'Steel')
                p.box((x,yy,6.292),(15.27,.288,.292),'Iron')
                p.rod([(x+7.45*side,yy,4.671),(x+5.731*side,yy,6.334)],.106,'Steel',5)
            p.box((x+3.922*side,y,6.886),(8.357,12.478,.209),'Tile',(0,.141*side,0))
        p.box((x,y,7.466),(.323,12.515,.179),'Eaves')


def jetty(p,x):
    """Planked quay on pilings. Keep the travelling steamer envelope clear."""
    y=-74.62
    p.box((x,y,.216),(17.494,3.141,.449),'Bark')
    for j in range(34):
        p.box((x-8.417+j*.51,y,.473),(.483,3.116,.123),'Cedar' if j%5 else 'Rust')
    for j in range(9):
        xx=x-8.21+2.05*j
        p.tube((xx,-73.333,-2.47),(xx,-73.333,.906),.286,.294,'Bark',8)
        p.tube((xx,-73.333,.741),(xx,-73.333,.921),.313,.313,'Iron',8)
        p.rod([(xx,-75.81,-1.461),(xx,-73.408,.024)],.157,'Cedar',6)
    for s in (-1,1):
        for j in range(3):
            for k in range(2):
                xx=x+s*(4.401+j*1.27)
                yy=y-.727+k*1.239
                freight(p,xx,yy,.543,1.154)
                if (j+k)%2:
                    freight(p,xx,yy,1.572,1.116)
        p.tube((x+s*2.82,y,.461),(x+s*2.82,y,1.103),.219,.217,'Iron',8)
        p.tube((x+s*2.82,y,1.071),(x+s*2.82,y,1.222),.291,.327,'Iron',8)


def crane(p,x,i):
    y=-77.516
    tint=('Ochre','Rust','Tea')[i]
    p.box((x,y,.49),(3.95,2.978,.978),'Soot')
    for s in (-1,1):
        for t in (-1,1):
            p.rod([(x+1.689*s,y+1.196*t,.94),(x+1.19*s,y+.881*t,4.49)],.253,'Steel',6)
            p.rod([(x+1.689*s,y+1.196*t,.94),(x-1.19*s,y+.881*t,4.49)],.119,'Iron',5)
    p.box((x,y,4.521),(3.67,2.979,.52),'Iron')
    p.tube((x,y,4.719),(x,y,5.14),1.409,1.423,'Rust',12)
    p.box((x,y,5.236),(4.111,3.179,.332),'Steel')
    p.box((x,y-.521,6.724),(3.921,2.21,2.891),tint)
    p.box((x,y-.521,8.179),(4.213,2.616,.217),'Iron')
    for j in range(4):
        p.box((x-1.39+j*.936,y+.6,7.288),(.811,.09,1.27),'Glass')
    for side in (-1,1):
        p.box((x+1.966*side,y-.491,7.269),(.103,1.677,1.271),'Glass')
        p.box((x+1.971*side,y-.45,7.13),(.171,.093,1.367),'Steel')
        p.rod([(x+1.4*side,y-1.522,5.271),(x+.957*side,y-.877,11.923),
               (x+.369*side,y+8.434,12.662)],.061,'Iron',5)
        p.rod([(x+.957*side,y-.877,11.923),(x+1.116*side,y+1.241,5.793)],.149,'Steel',6)
        p.rod([(x+.957*side,y-.877,11.923),(x+1.4*side,y-1.522,5.271)],.141,'Steel',6)
    p.box((x,y-.877,11.93),(2.31,.268,.269),'Steel')
    # Slender riveted lattice boom, tapered in two dimensions.
    def chord(t,s,h):
        return (x+s*(1.108-.661*t),y+1.236+7.248*t-.353*h,
                5.912+6.637*t+.431*h)
    for s in (-1,1):
        for h in (-1,1):
            p.rod([chord(0,s,h),chord(1,s,h)],.117,tint,6)
        for j in range(8):
            t=j/8
            h=(-1)**j
            p.rod([chord(t,s,h),chord(t+.125,s,-h)],.077,tint,4)
            p.rod([chord(t,-1,s),chord(t+.125,1,s)],.058,'Iron',4)
    yy=y+8.48
    p.tube((x-.64,yy,12.66),(x+.64,yy,12.66),.393,.393,'Iron',10)
    for s in (-1,1):
        p.rod([(x+s*.301,yy,12.622),(x+s*.137,yy,6.739)],.045,'Iron',4)
    p.box((x,yy,6.632),(.578,.51,.816),tint)
    p.rod([(x,yy,6.292),(x,yy,6.052),(x-.137,yy,5.878),
           (x-.054,yy,5.66),(x+.198,yy,5.601),(x+.328,yy,5.823)],.079,'Iron',6)


def lamp(p,x,y):
    for a,b,r,t,m in [(0,.31,.33,.302,'Soot'),(.301,1.151,.244,.188,'Steel'),
                      (1.132,4.012,.128,.083,'Iron'),(3.978,4.116,.148,.306,'Steel'),
                      (4.087,4.651,.21,.298,'Paper'),(4.651,4.924,.421,.071,'Tea'),
                      (4.914,5.023,.086,.082,'Ochre')]:
        p.tube((x,y,a),(x,y,b),r,t,m,8)
    for side in (-1,1):
        for t in (-1,1):
            p.rod([(x+side*.143,y+t*.143,4.086),(x+side*.215,y+t*.215,4.699)],.028,'Iron',4)


def roads(api,p,legacy):
    for x in (-89,-74,-46,-11,11,34,60,86):
        lamp(legacy if api.crossings.in_approach(x,.5) else p,x,-77.1)
    for x in (-74,-46,-11):
        for y in (-93.36,-134.64):
            lamp(p,x,y)
    # Inset rails over the loading yard. The bridge tram takes priority at
    # its crossing, so the branch terminates at the east shoulder.
    for y in (-86,-137):
        for side in (-1,1):
            yy=y+.799*side
            p.box((49,yy,.018),(84,.208,.028),'Ink')
            p.box((49,yy,.039),(84,.108,.022),'Mortar')
        for x in range(8,91):
            p.box((x,y,.012),(.169,2.268,.017),'Bark')
