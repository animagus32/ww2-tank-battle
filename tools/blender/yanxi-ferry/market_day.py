"""Little street scenes for the square, with silhouettes scaled to the doorways."""
import math
import random

from town import Frame, rounded


def parasol(f,x,y,z,r,pigment,tilt=0):
    """Slightly tilted bamboo ribs with a painted double rim."""
    def point(a,t):
        u=math.cos(a)*r*t
        v=math.sin(a)*r*t
        h=r*(.40-.24*t-.16*t*t)
        return (x+u,y+v,z+h+tilt*u)
    colors=[pigment,'gilt',pigment,'wood']
    stops=[0,.76,.79,.98,1]
    for i in range(24):
        a,b=math.tau*i/24,math.tau*(i+1)/24
        for left,right,mat in zip(stops,stops[1:],colors):
            f.mesh([point(a,left),point(a,right),point(b,right),point(b,left)],[(0,1,2,3)],mat)
        f.line([point(a,t) for t in (0,.5,1)],.009*r,'pale_wood' if i%3 else 'wood')
    f.tube((x,y,z-.12),(x,y,z+.52*r),.033,.024,'wood')
    rounded(f,(x,y,z+.46*r),(.059,.059,.085),'gilt',8)


def market_parasols(api):
    # A red umbrella shop and a smaller indigo stall flank the road.
    for i,(x,y,az,cloth) in enumerate(((20.5,15.8,-17,'silk'),(22.8,15.6,17,'reed'),
                                        (47.2,19.6,63,'indigo'),(47.3,16,-3,'lacquer'),
                                        (26.1,-.88,12,'faded_red'),(31.5,18.9,8,'indigo'))):
        f=Frame(api,'油纸伞 • Market stand %02d'%i,x,y,az,.334 if 21<x<49 and -4<y<20 else .21)
        f.tube((0,0,0),(0,0,2.58),.044,.036,'wood')
        parasol(f,0,0,2.25+(i%3)*.17,1.19 if i<2 else 1.42,cloth,.14*(-1)**i)
        for dx in (-.62,.62):
            f.box((dx,.0,.41),(.12,.72,.84),'wood')
        f.box((0,0,.88),(1.64,.82,.092),'pale_wood')
        for k in range(7):
            v=k*.205-.62
            f.tube((v,-.44,.945),(v,.48,.945),.041,.055,'pale_wood')
            f.tube((v,-.31,.95),(v,.32,1.022),.054,.095,
                   ('silk','jade','indigo','gilt','paper','vermilion','blush')[k])
        f.batch.finish()


def shopper(api,idx,x,y,z,az,coat,pose):
    """A pen-sized figure with billowed sleeves and a two-piece wrap robe."""
    f=Frame(api,'赶集 • Riverside figure %02d'%idx,x,y,az,z)
    rng=random.Random(131+idx)
    step=.155 if pose=='load' else .063
    for s in (-1,1):
        f.tube((s*.12,s*step,.09),(s*.109,0,.75),.082,.112,'charcoal',7)
        rounded(f,(s*.12,s*step-.06,.075),(.09,.14,.07),'ink',7)
    rings=[(.29,.237,.21),(.50,.23,.187),(.93,.167,.144),
           (1.19,.208,.142),(1.36,.216,.131),(1.42,.098,.094)]
    vs=[]
    for h,w,d in rings:
        for j in range(16):
            a=math.tau*j/16
            pleat=.016*(-1)**j*(1.5-h)
            vs.append(((w+pleat)*math.cos(a),d*math.sin(a)+(.02 if h<.7 else -.02),h))
    f.mesh(vs,[(i*16+k,i*16+(k+1)%16,(i+1)*16+(k+1)%16,(i+1)*16+k)
               for i in range(len(rings)-1) for k in range(16)],coat)
    f.tube((0,0,.88),(0,0,.969),.19,.187,'ink')
    f.line([(-.10,-.094,1.423),(.06,-.162,1.18),(.167,-.07,1.04)],.023,'sand')
    f.tube((0,-.02,1.39),(0,-.04,1.58),.071,.08,'pale_wood')
    rounded(f,(0,-.045,1.577),(.13,.125,.164),'pale_wood')
    rounded(f,(0,.001,1.646),(.145,.136,.116),'ink')
    rounded(f,(0,.064,1.753),(.074,.087,.073),'ink')
    for s in (-1,1):
        wrist=(s*.138,-.303,1.034)
        if pose=='load':
            wrist=(s*.28,-.13,1.432)
        if s>0 and pose=='umbrella':
            wrist=(.24,-.206,1.21)
        elbow=(s*.29,-.057,1.044 if pose!='load' else 1.16)
        f.tube((s*.179,0,1.334),elbow,.114,.123,coat)
        f.tube(elbow,wrist,.127,.10,coat)
        rounded(f,wrist,(.049,.073,.056),'pale_wood',7)
    if pose=='umbrella':
        f.tube((.24,-.206,1.17),(.24,-.206,2.11),.019,.019,'wood')
        parasol(f,.24,-.206,1.887,.735,rng.choice(('silk','paper','sand')),-.2)
    if pose=='load':
        f.line([(-.96,0,1.338),(0,0,1.463),(.96,0,1.338)],.027,'wood')
        for sign in (-1,1):
            u=.90*sign
            for arm in (-1,1):
                f.line([(u,0,1.35),(u,.26*arm,.65)],.013,'wood')
            f.tube((u,0,.29),(u,0,.66),.218,.286,'reed',10)
            f.tube((u,0,.62),(u,0,.66),.292,.291,'wood',10)
            for k in range(5):
                rounded(f,(u+.134*math.cos(k*1.25),.134*math.sin(k*1.25),.67),
                        (.109,.096,.083),rng.choice(('gilt','moss','vermilion')),7)
    if pose=='hat':
        f.tube((0,0,1.665),(0,0,1.89),.309,.056,'reed',14)
    f.batch.finish()


def lamp_walk(api):
    """Sagging shop cords define the two edges of the approach to the seal."""
    for sign,y in ((1,15.1),(-1,.74)):
        f=Frame(api,'灯市 • Lantern walk %d'%sign,0,0)
        start,end=(13.2,30.4) if sign>0 else (12.76,30.5)
        for x in (start,end):
            f.tube((x,y,0),(x,y,5.24),.099,.077,'wood')
            f.tube((x,y,0),(x,y,.51),.211,.187,'stone_dark')
            rounded(f,(x,y,5.24),(.115,.115,.144),'gilt')
        def cord(t):
            return (start+(end-start)*t,y+.29*math.sin(t*math.pi),5.10-4.4*t*(1-t))
        f.line([cord(i/30) for i in range(31)],.021,'ink')
        for i in range(9):
            x,v,z=cord(.061+i*.11)
            f.tube((x,v,z),(x,v,z-.348),.02,.018,'wood')
            z-=.54
            rounded(f,(x,v,z),(.205,.205,.289),'silk' if i%3 else 'vermilion',10)
            for j in (-1,1):
                f.tube((x,v,z+.232*j),(x,v,z+.289*j),.13,.12,'gilt')
            f.tube((x,v,z-.255),(x,v,z-.48),.021,.042,'silk')
        f.batch.finish()


def build_market_day(api):
    market_parasols(api)
    lamp_walk(api)
    visitors=[(19.1,16,.23,63,'indigo','load'),(23.8,14.48,.335,168,'lacquer','hat'),
              (27.15,16.18,.335,167,'jade','hat'),(27.9,15.64,.335,211,'sand','umbrella'),
              (24.46,1.01,.335,21,'indigo','hat'),(25.41,.83,.335,-21,'silk','umbrella'),
              (31.1,-1.41,.335,13,'wood','load'),(36.23,-1.07,.335,-1,'jade','hat'),
              (44.8,16.51,.335,153,'plaster','hat'),(45.31,15.87,.335,127,'lacquer','umbrella'),
              (49.5,13.77,.23,92,'indigo','load'),(53.8,18.95,.21,118,'jade','umbrella'),
              (61,16,.24,150,'indigo','hat'),(61.9,16.6,.24,192,'reed','hat'),
              (17.25,-.1,.23,12,'wood','hat'),(30.1,-2.4,.334,48,'indigo','hat')]
    for i,entry in enumerate(visitors):
        shopper(api,i,*entry)
