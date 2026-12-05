"""Exterior details of the two models, grouped by the assembly that carries them."""
import math

from mathutils import Vector
from geometry import Part, TAU

OLIVE='Olive enamel'
CAMO='German camouflage'
IRON='Greased steel'
STEEL='Ground steel'
FADE='Sun-faded olive'


def tarpaulin(p,x,y,base,length,r=.20):
    """A rolled cover with compressed strap stations, turned ends and an overlapping hem."""
    z=base+r*.78
    def surface(u,a,pad=0):
        folds=.055*math.cos(5*a+1.7*u)+.035*math.sin(9*a-4*u)+.034*math.cos(15*u+2*a)
        squeeze=.16*sum(math.exp(-((u-station)/.092)**2) for station in [-.57,.57])
        lip=.045*math.exp(-((math.atan2(math.sin(a-.68),math.cos(a-.68)))/.19)**2)
        radius=r*(1+folds+lip-squeeze-.085*abs(u)**9)+pad
        return (x+radius*1.14*math.cos(a), y+length*.5*u+.013*abs(u)**6*math.sin(3*a),
                z+radius*.80*math.sin(a)+.012*math.sin(u*3.8))
    angles=[-TAU*i/28 for i in range(28)]
    p.rings([[surface(-1+i/18,a) for a in angles] for i in range(37)],'Canvas duck',True)
    for station in (-.57,.57):
        p.rings([[surface(station+du,a,.007) for a in angles] for du in (-.047,.047)],'Khaki webbing',True)
        bx,by,bz=surface(station,2.29,.015)
        p.box((bx,by,bz),(.054,.063,.017),'Aged brass',(0,.65,0))
        p.box((bx-.004,by,bz+.009),(.031,.040,.016),'Leather',(0,.65,0))
    p.rod([surface(-.97+i*.097,.70+.055*math.sin(i*.3),.003) for i in range(21)],.008,'Ochre canvas',6)
    for sign in (-1,1):
        spiral=[]
        for j in range(66):
            a=j*.19
            rr=r*(.15+.69*j/65)
            spiral.append((x+rr*1.1*math.cos(a),y+sign*(length*.5+.014),z+.012*math.sin(sign*3.8)+rr*.73*math.sin(a)))
        p.rod(spiral,.008,'Ochre canvas',5)


def travel_case(p,x,y,z):
    # A slatted field case; the pack bears on the planks, and the metal retainers wrap the edges.
    p.box((x,y,z+.14),(.56,.64,.28),'Creosote')
    for i in range(5):
        yy=y-.254+i*.127
        p.box((x,yy,z+.29),(.57,.121,.04),'Timber' if i%3 else 'Pale timber')
        p.box((x-.283,yy,z+.135),(.029,.121,.241),'Timber')
    for dy in (-.22,.22):
        p.box((x,y+dy,z+.318),(.59,.055,.025),'Khaki webbing')
        p.box((x-.305,y+dy,z+.154),(.016,.055,.311),'Khaki webbing')
        p.box((x-.318,y+dy,z+.198),(.019,.075,.045),IRON)
        p.box((x-.329,y+dy,z+.198),(.006,.046,.019),'Leather')
    for dx in (-.216,.216):
        for dy in (-.267,.267):
            p.tube((x+dx,y+dy,z+.309),(x+dx,y+dy,z+.316),.011,.011,IRON,7)


def lifting_eye(p,x,y,z):
    for yy in [-.10,.10]:
        p.oval((x,y+yy,z),(.068,.068,.034),OLIVE,12,5)
    p.rod([(x,y+.10*math.cos(a*math.pi/12),z+.144*math.sin(a*math.pi/12)) for a in range(13)],.029,OLIVE,9)


def split_hatch(p,x,y,z):
    for side in (-1,1):
        points=[(x+.347*math.cos(i*math.pi/24),y+side*(.008+.344*math.sin(i*math.pi/24))) for i in range(25)]
        if side<0:points.reverse()
        p.rings([[(a,b,z+h) for a,b in points] for h in (0,.045)],OLIVE)
        for dx in (-.15,.15):
            p.box((x+dx,y+side*.298,z+.032),(.075,.111,.038),FADE)
            p.tube((x+dx-.051,y+side*.324,z+.063),(x+dx+.051,y+side*.324,z+.063),.030,.030,IRON,14)
    p.box((x+.064,y+.145,z+.068),(.19,.114,.050),OLIVE)
    p.box((x+.102,y+.145,z+.096),(.043,.087,.013),'Periscope glass')


def turret_pack(p):
    # The folded lower corners of the canvas pouch clear the deck as the turret turns.
    x,y,z=-1.61,.19,2.22
    outline=[(-.17,-.38),(-.10,-.46),(.10,-.44),(.19,-.30),(.18,.36),(.08,.45),(-.12,.42),(-.18,.30)]
    p.rings([[(x+dx*s+offset,y+dy*s,z+h+.014*math.cos(8*dy)) for dx,dy in outline]
             for h,s,offset in [(0,.75,.035),(.062,.99,0),(.22,1.05,0),(.33,.94,.015),(.374,.75,.045)]],
            'Canvas duck',True)
    p.rod([(x-.165,y+a,z+.268+.044*abs(a/.35)) for a in (-.32,-.24,-.12,0,.12,.24,.32)],
          .014,'Ochre canvas',8)
    for side in (-1,1):
        yy=y+side*.251
        p.box((x-.178,yy,z+.215),(.025,.052,.183),'Khaki webbing',(0,-.09,0))
        p.box((x-.197,yy,z+.174),(.014,.072,.052),'Aged brass')
        p.box((x-.206,yy,z+.174),(.009,.044,.027),'Leather')
        p.rod([(x+.03,yy,z+.34),(x+.12,yy,z+.40),(x+.24,yy,z+.41)],.023,'Khaki webbing',8)


def cable(p):
    # Build the strands as bound curves so the highlights twist continuously around the lead.
    points=[]
    for i in range(69):
        u=i/68
        points.append(Vector((-2.41+3.82*u,-1.326-.018*math.sin(7*u),1.378+.047*math.sin(2*math.pi*u)**2)))
    for j in range(3):
        rings=[]
        for i,pos in enumerate(points):
            a=i*.90+j*TAU/3
            center=pos+Vector((0,.017*math.cos(a),.017*math.sin(a)))
            rings.append([(center.x,center.y+.016*math.cos(k*TAU/6),center.z+.016*math.sin(k*TAU/6)) for k in range(6)])
        p.rings(rings,'Cable steel' if j!=1 else IRON,True)
    for x,sign in [(-2.41,-1),(1.41,1)]:
        p.tube((x,-1.326,1.378),(x+sign*.107,-1.326,1.378),.049,.039,STEEL,12)
        p.rod([(x+sign*(.14+.092*math.cos(a*TAU/18)),-1.326+.052*math.sin(a*TAU/18),1.378)
               for a in range(19)],.023,IRON,8)
    for x in (-1.86,-.44,.89):
        p.rod([(x,-1.39,1.325),(x,-1.38,1.424),(x,-1.27,1.44),(x,-1.255,1.33)],.014,FADE,6)


def sherman_finish(coll,hull,turret):
    deck,top=Part(),Part()
    # Twin grille surrounds leave the deep slots on the deck visible behind the turret.
    for sign in (-1,1):
        yy=sign*.421
        for y in (sign*.816,sign*.041):
            deck.box((-1.68,y,1.967),(1.29,.046,.038),FADE)
        for xx in (-2.32,-1.04):
            deck.box((xx,yy,1.964),(.046,.81,.042),OLIVE)
            for y in (yy-.319,yy+.319):
                deck.tube((xx,y,1.984),(xx,y,1.998),.020,.020,STEEL,6)
        for xx in (-1.98,-1.36):
            deck.tube((xx-.07,sign*.827,1.995),(xx+.07,sign*.827,1.995),.025,.025,IRON,12)
        lifting_eye(top,-.78,sign*.58,2.806)
        deck.box((-2.754,sign*.98,1.62),(.043,.189,.088),IRON)
        deck.oval((-2.783,sign*.98,1.624),(.020,.072,.035),'Tail lens',14,5)
    cable(deck)
    # Sheet-metal shelf and slotted brackets beneath the rear luggage.
    deck.box((-2.734,0,1.447),(.39,1.90,.043),OLIVE)
    deck.box((-2.927,0,1.48),(.032,1.89,.10),FADE)
    for yy in (-.83,-.34,.36,.83):
        deck.rod([(-2.69,yy,1.25),(-2.89,yy,1.43)],.023,IRON,7)
    top.tube((-.85,.56,2.78),(-.85,.56,2.88),.098,.075,OLIVE,20)
    for i in range(5):
        top.tube((-.85-.004*i,.56,2.88+i*.029),(-.85-.004*i,.56,2.90+i*.029),.049-i*.004,.046-i*.004,IRON,16)
    turret_pack(top)
    # A field helmet hangs beside the pouch, with its rolled lip against the casting.
    hx,hy,hz=-1.39,-.58,2.41
    angles=[-TAU*i/32 for i in range(32)]
    def rim(a,depth,scale):
        y=.158*math.cos(a)
        z=.182*math.sin(a)
        return (hx-depth+.20*z-.26*y,hy+y*scale,hz+z*scale)
    top.rings([[rim(a,d,s) for a in angles] for d,s in
               [(0,.97),(.012,1.04),(.024,1.03),(.032,.91),(.087,.83),(.132,.60),(.155,.32),(.159,.05)]],FADE,True)
    top.rod([(hx+.04,hy-.12,hz+.06),(hx+.015,hy-.09,hz+.20),(hx+.12,hy+.025,hz+.29)],.014,'Leather',8)
    # A retaining band crosses the embossed petrol can above the folding shelf.
    deck.box((-2.94,.55,1.69),(.023,.48,.049),'Khaki webbing')
    for yy in (.311,.789):
        deck.box((-2.79,yy,1.69),(.31,.019,.049),'Khaki webbing')
    deck.box((-2.957,.65,1.69),(.016,.079,.060),'Aged brass')
    deck.box((-2.967,.65,1.69),(.008,.048,.034),'Leather')
    deck.finish('M4 deck frames, braided cable and rear rack',coll,hull,.004)
    top.finish('M4 turret canvas, eyelets and antenna socket',coll,turret,.003)


def panzer_finish(coll,hull,turret):
    deck,top=Part(),Part()
    for sign in (-1,1):
        yy=sign*.73
        for y in (yy-.36,yy+.36):
            deck.box((-1.73,y,1.999),(1.08,.029,.037),CAMO)
        # Dish of the spare wheel with a clamping nut and scalloped face.
        cx,cy=-2.08,sign*.86
        for i in range(6):
            a=TAU*i/6
            deck.oval((cx+.113*math.cos(a),cy+.113*math.sin(a),2.100),(.036,.030,.013),IRON,9,4)
        deck.tube((cx,cy,2.091),(cx,cy,2.144),.074,.055,CAMO,18)
        deck.tube((cx,cy,2.140),(cx,cy,2.161),.029,.029,STEEL,6)
        # Straps, flanges and riveted ends on the horizontal exhaust silencer.
        for y in (sign*.44,sign*.645):
            deck.tube((-2.86,y-.016,1.18),(-2.86,y+.016,1.18),.169,.169,IRON,24)
        for k in range(6):
            a=k*TAU/6
            deck.tube((-2.86+.113*math.cos(a),sign*.661,1.18+.113*math.sin(a)),
                      (-2.86+.113*math.cos(a),sign*.675,1.18+.113*math.sin(a)),.015,.015,'Iron oxide',7)
        # Shoulder of the storage bin remains visible inside the spaced skirts.
        top.box((-1.245,sign*.724,2.61),(.49,.052,.096),FADE)
        top.box((-1.446,sign*.48,2.612),(.046,.087,.14),IRON)
        top.box((-1.472,sign*.48,2.63),(.027,.064,.041),STEEL)
        for x in (-.46,.36):
            top.tube((x-.082,sign*1.20,2.53),(x+.082,sign*1.20,2.53),.024,.024,IRON,12)
        for x in (-1.34,-.71,.57):
            for zz in (2.13,2.64):
                yy=sign*(1.20 if x>-.70 else 1.17-(abs(x)-.66)*.40)
                top.tube((x,yy,zz),(x,yy+sign*.022,zz),.027,.027,STEEL,6)
    top.box((-1.235,0,2.628),(.53,1.49,.065),CAMO)
    top.box((-1.467,0,2.665),(.056,1.45,.022),FADE)
    for i in range(8):
        a=i*TAU/8
        cx,cy=-.48+.35*math.cos(a),.35*math.sin(a)
        top.box((cx,cy,2.924),(.021,.098,.042),'Periscope glass',(0,0,a))
    top.tube((.34,.33,2.76),(.34,.33,2.825),.164,.131,CAMO,22)
    top.tube((.34,.33,2.814),(.34,.33,2.852),.154,.148,CAMO,22)
    for yy in (-.21,.24):
        top.tube((-.82,yy,3.029),(-.73,yy,3.029),.023,.023,IRON,12)
    # Retained spade with an actual dished blade on the outside fender.
    deck.tube((-.75,-1.35,1.40),(.35,-1.35,1.40),.034,.027,'Timber',12)
    deck.rings([[(x,-1.35+y,1.414+z) for x,y in [(.26,-.05),(.55,-.12),(.73,-.09),(.80,0),(.73,.09),(.55,.12),(.26,.05)]]
                for z in (0,.025)],IRON)
    for x in (-.50,.18):
        deck.rod([(x,-1.41,1.352),(x,-1.405,1.446),(x,-1.298,1.445),(x,-1.29,1.354)],.014,STEEL,6)
    deck.finish('Pz IV rear deck, exhaust bands, spare wheels and spade',coll,hull,.004)
    top.finish('Pz IV vision glass, bin lid and skirt fittings',coll,turret,.003)
