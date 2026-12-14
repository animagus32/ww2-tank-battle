"""Original, fictional Normandy canal district. Coordinates are metres, +Y north."""
import math
import random

import bpy
import numpy as np
from mathutils import Vector

from geometry import MATERIALS, Part, mat
from freight import packing_case
from drive_props import low_field_ridge, wooden_prop
from hamlet import timber
from mapspec import MapSpec
from town import _create_townhouse_mesh

from quayside_architecture import depot, open_corner, pitched, house_remnant, nave, roof_hit, sawtooth
from quayside_promenade import granite_paving, quay_courses, dress_paving_uvs, shopfront, bouquet, flower_pail, lime_tree
from quayside_layout import (BANK, CHURCH, LANDMARKS, MARKET, MILL, PLAZA, STREETS,
    QUAY_SHOPS, QUAY_BLOCK, WAREHOUSES, YARD, bank_y, outline, overlaps, plaza_distance, road_distance,
    segments, starts, street_margin, street_plots)


PALETTE = {
    'Limewash':'e5cca6','Pale stone':'c7ac89','Grey stone':'a29786',
    'Dark stone':'535460','Chalk mortar':'e1d0b1','Old brick':'ad6e52',
    'Terracotta':'a65e42','Slate dark':'485363','Slate blue':'566e87',
    'Slate grey':'718398','Timber':'936d4a','Creosote':'453e3e',
    'Pale timber':'b38e62','Shutter green':'547984','Periscope glass':'344657',
    'Ivory marking':'e9debf','Awning red':'bb6153','Awning cream':'e8d9af',
    'Signboard':'485258','Cast iron':'484c52','Aged brass':'ac9261',
    'Wallpaper':'bf9891','Parquet':'927858','Leaf dark':'526446',
    'Leaf sage':'779054','Leaf light':'99a965','Meadow bank':'8c936d',
    'Olive sun':'acac62','Petal rose':'d37581','Heather':'a486ae','Faded coral':'c38172','Quay cobbles':'948d83','Quay flags':'a79a85','Water':'367f87','Produce':'c1a04a',
    'Ochre render':'dbb788','Rose render':'c7957f','Broken brick':'ae7155',
    'Brick dust':'877369','Faded ochre':'a47e61','Leaf deep':'415338','Loam':'79694f',
    'Window shadow':'485661','Stone lip':'c6b59c','Shop window glass':'b5c7c6','Slate washed':'79838f','Slate lead':'6d798a','Limestone wash':'e4cfad','Weathered zinc':'777c7b','Upper sash':'76888a','Soft sky glass':'73858b','Harbour granite':'a49a90','Bark umber':'665644','Bark twig':'857052',
    'Leaf shade':'586343','Leaf olive':'788343','Leaf linden':'96a053',
    'Leaf honey':'b2af59','Leaf silver':'b9b878','Harbour blue':'667e85',
    'French sage':'839287','Window putty':'91a1a0','Wicker shade':'81674d',
    'Reed straw':'b99a71','Geranium':'cb5966','Shell pink':'e2a0a0','Ivory petal':'f1e3c2',
    'Rose canvas':'b87970','Bleached rose':'bd8177','Brick linen':'b77969',
    'Linen stripe':'d6c6a8','Salmon linen':'bf8175','Sunlit linen':'c68b7b',
    'Canvas seam':'b38272','Shop interior':'3f403c','Shelf shadow':'56544b',
    'Honey wood':'a78b69','Bottle jade':'627467','Bottle amber':'867457','Bottle glass':'697877',
    'Roof teal':'425d62','Sage paint':'859b82','Coal':'433f40','Rope':'b09a70',
}


def place(obj,x,y,angle=0,plot=None,kind='house',damaged=False):
    obj.location=(x,y,0)
    obj.rotation_euler.z=angle
    if plot:
        obj['plot']=plot
        obj['ruined']=damaged
        obj['kind']=kind
    return obj


def roof_bays(p,w,d,h,count,covered,roof='Slate blue'):
    """The intact bays carry roof planes; lost bays expose their timber trusses."""
    rise=d*.34
    for i in range(count+1):
        x=w*(i/count-.5)
        for side in (-1,1):
            timber(p,(x,side*d/2,h),(x,0,h+rise),.19,.24)
        p.box((x,0,h),(.19,d,.21),'Timber')
        timber(p,(x,0,h),(x,0,h+rise),.14,.14)
    for i in range(covered):
        x=w*((i+.5)/count-.5)
        for side in (-1,1):
            p.box((x,side*d*.25,h+rise*.5+.13),
                  (w/count,math.hypot(d/2,rise)+.35,.20),
                  roof,(-side*math.atan2(rise,d/2),0,0))


def flower_tub(p,x,y,z,rng,pink=False,scale=1):
    s=scale
    p.tube((x,y,z),(x,y,z+.42*s),.25*s,.32*s,'Grey stone',10)
    p.tube((x,y,z+.37*s),(x,y,z+.46*s),.34*s,.35*s,'Pale stone',10)
    for j in range(15):
        dx,dy=rng.uniform(-.34,.34)*s,rng.uniform(-.27,.27)*s
        h=rng.uniform(.52,.89)*s
        p.oval((x+dx,y+dy,z+h),(.16*s,.14*s,.16*s),'Leaf dark' if j%2 else 'Leaf sage',6,3)
        if j%3:
            p.oval((x+dx,y+dy,z+h+.12*s),(.105*s,.105*s,.08*s),
                   ('Petal rose' if pink else 'Awning cream') if j%4 else 'Heather',7,3)


def quay_shops(coll,rng):
    for idx,(x,y,w) in enumerate(QUAY_SHOPS):
        p=Part()
        d=9.2; h=(8.7,9.4,7.8)[idx]; f=-d/2
        wall=('Limestone wash','Limestone wash','Limestone wash')[idx]
        # A masonry return on each side reveals the thickness of the storefront.
        p.box((0,0,(h+3.12)/2),(w,d,h-3.12),wall)
        p.box((0,.91,1.56),(w,d-1.82,3.12),wall)
        for side in (-1,1):
            p.box((side*(w/2-.125),f+.91,1.56),(.25,1.82,3.12),wall)
        paint=shopfront(p,f,w,idx,rng)
        for u in (-w*.33,0,w*.33):
            for edge in (-1,1):
                for j in range(5):
                    p.box((u+edge*.682,f-.13,5.08+j*.435),(.19,.28,.414),'Stone lip')
            p.box((u,f-.15,7.07),(1.59,.28,.23),'Pale stone')
            p.box((u,f-.12,5.95),(1.25,.22,2.08),'Creosote')
            p.box((u,f-.25,5.95),(1.0,.06,1.82),'Soft sky glass')
            for xx in (-.25,.25):
                p.box((u+xx,f-.292,6.52),(.435,.019,.62),'Window shadow')
            p.box((u,f-.32,5.95),(.059,.09,1.86),'Upper sash')
            p.box((u,f-.32,6.03),(1.01,.09,.063),'Upper sash')
            p.box((u,f-.32,5.62),(1.01,.09,.045),'Upper sash')
            p.box((u,f-.26,4.88),(1.53,.54,.18),'Pale stone')
            for side in (-1,1):
                p.box((u+side*.95,f-.19,5.94),(.56,.15,1.95),paint)
                for j in range(13):
                    p.box((u+side*.95,f-.284,5.09+j*.143),(.43,.065,.075),paint,(-.40,0,0))
                for xrail in (-.23,.23):
                    p.box((u+side*.95+xrail,f-.29,5.94),(.052,.08,1.85),paint)
            p.box((u,f-.43,5.03),(1.06,.28,.23),'Terracotta')
            for j in range(3):
                bouquet(p,u+(j-1)*.33,f-.46,5.11,.18,'Geranium',rng)
        for side in (-1,1):
            for j in range(int(h/.45)):
                p.box((side*(w/2-.19),f-.095,.22+j*.45),(.44 if j%2 else .65,.23,.40),'Chalk mortar')
        pitched(p,0,0,h,w+.35,d+.65,2.8,('Slate grey','Slate blue','Slate dark')[idx])
        p.box((-w*.32,1,h+2.24),(.82,1.04,3.7),'Old brick')
        for k in (-1,1):
            p.tube((-w*.32+k*.19,1,h+4),(-w*.32+k*.19,1,h+4.65),.16,.185,'Terracotta',10)
        p.box((0,f-.35,h),(w+.30,.47,.29),'Pale stone')
        p.tube((w*.46,f-.28,.15),(w*.46,f-.28,h-.14),.09,.09,'Cast iron',8)
        a=math.pi+.065
        place(p.finish(('Fleuriste','Boulangerie','Chandlery')[idx],coll),x,y,a,[w,d],'shop')
        glazing=Part()
        door=.58 if idx==1 else -.48
        for lo,hi in ((-w*.5+.29,door-.73),(door+.73,w*.5-.29)):
            glazing.shape([(lo,f-.07,.87),(hi,f-.07,.87),(hi,f-.07,2.48),(lo,f-.07,2.48)],[(0,1,2,3)],'Shop window glass')
        panes=place(glazing.finish('Display glazing',coll),x,y,a)
        panes['keepMaterial']=True
        nx,ny=math.sin(a),-math.cos(a)
        painted_sign(coll,x+nx*(d/2+.324),y+ny*(d/2+.324),a,w,
                     ('FLEURS DU QUAI','BOULANGERIE','ÉPICERIE')[idx],3.19,.29)
        flowers=Part()
        if idx!=1:
            flower_pail(flowers,w*.40,f-1.35,.15,.37,.56,rng)
            flower_pail(flowers,-w*.42,f-1.30,.15,.28,.43,rng)
        flowers.box((0,f-.92,.074),(w+.14,2.13,.148),'Quay flags')
        for j in range(10):
            u=(j-4.5)*w/10
            hw=w/20-.008
            rubble=rng.uniform(-.026,.018)
            pts=[(u-hw+.06,f-2.19+rubble),(u+hw-.06,f-2.19+rubble),(u+hw,f-2.13),
                 (u+hw,f-1.87),(u-hw,f-1.87),(u-hw,f-2.12)]
            flowers.rings([[(px,py,z) for px,py in pts] for z in (.015,.174+rubble)],
                          rng.choice(('Grey stone','Pale stone','Chalk mortar')))
        place(flowers.finish('Steps and pavement planters',coll),x,y,a)


def market(coll):
    p=Part()
    w,d,h=28,13,5.4
    p.box((0,0,.38),(w+1,d+1,.76),'Pale stone')
    for i in range(8):
        x=w*(i/7-.5)
        for s in (-1,1):
            y=s*d/2
            p.box((x,y,1),(.78,.78,.8),'Grey stone')
            p.box((x,y,3.12),(.32,.32,4.65),'Timber')
            timber(p,(x,y,4.1),(x+(.95 if i<7 else -.95),y,h),.17,.19)
            if i in (1,3,5):
                p.box((x,y*.76,1.15),(3.1,1.1,1.0),'Pale timber')
                for j in range(6):
                    p.oval((x+(j-2.5)*.43,y*.76,1.77),(.29,.37,.21),
                           ('Produce','Leaf sage','Awning red')[i//2],6,3)
    # Striped stall valances give the surviving west bays a readable street frontage.
    for i in range(19):
        x=-12.8+i*.67
        p.box((x,-d*.5-.42,3.48),(.67,1.68,.10),
              'Awning red' if i%2 else 'Awning cream',(.18,0,0))
        p.box((x,-d*.5-1.2,3.25),(.66,.08,.22),'Awning red' if i%2 else 'Awning cream')
    for i in range(14):
        x=3.1+i*.61
        p.box((x,-d*.36,1.0),(.57,1.28,.13),'Pale timber',(0,.23,-.17))
    roof_bays(p,w,d,h,7,7)
    rng=random.Random(174)
    for side in (-1,1):
        for col in range(7):
            x=-12+col*4
            timber(p,(x,side*d/2,h),(x+2,side*d/2,h),.29,.31)
            timber(p,(x,side*d/2,h-1.4),(x-1.05,side*d/2,h),.19,.23)
            for j in range(3):
                u=x+(j-1)*.99
                p.box((u,side*4.82,1.67),(.94,.91,.19),'Pale timber',(-side*.14,0,0))
                for k in range(10):
                    p.oval((u+rng.uniform(-.36,.36),side*4.82+rng.uniform(-.32,.32),1.87),
                           (.135,.135,.12),('Awning red','Produce','Leaf sage')[(col+j)%3],7,3)
        for x in (-11,9,12):
            flower_tub(p,x,side*5.73,.78,rng,x!=9,1.25)
    for x in (-14,14):
        for side in (-1,1):
            timber(p,(x,side*5.5,h),(x,side*2.15,h+2.85),.23,.24,'Pale timber')
        p.box((x,0,h+.1),(.39,d+.39,.27),'Pale timber')
    for i in range(65):
        x=-13.8+i*.43
        p.tube((x,0,h+d*.34+.24),(x+.40,0,h+d*.34+.24),.16,.15,'Slate grey',7)
    for j in range(14):
        x=rng.uniform(5.0,9.1); u=rng.uniform(3.4,5.6)
        p.box((x,u,h+(d/2-u)*.68+.287),(.58,.45,.075),rng.choice(('Slate grey','Slate blue')),(-.597,0,0))
    # Raised louvred lantern on the intact half, and shop counters under the eaves.
    p.box((-6.0,0,10.63),(9.2,2.1,1.54),'Timber')
    for side in (-1,1):
        for j in range(5):
            p.box((-6.0,side*1.07,10.15+j*.21),(8.7,.16,.09),'Creosote')
        p.box((-6.0,side*.67,11.53),(10.0,1.58,.15),'Slate dark',(-side*.42,0,0))
    # Slatted fruit crates, aisle steps and a pair of suspended iron market lamps.
    for x in (-10,-6,6,10):
        for k in range(3):
            px=x+(k-1)*.90
            p.box((px,-4,1.74),(.86,.63,.12),'Timber')
            for side in (-1,1):
                for z in (1.82,2.01):
                    p.box((px,-4+side*.32,z),(.89,.065,.12),'Pale timber')
    for x in (-8,5):
        p.tube((x,0,5.4),(x,0,4.6),.034,.034,'Cast iron',5)
        p.tube((x,0,4.34),(x,0,4.61),.36,.08,'Cast iron',9)
    for i in range(3):
        p.box((-6,-7.9+i*.34,.12+i*.11),(10,.42,.22+i*.22),'Grey stone')
    # The western gable faces the quay. Plank ends and fan braces show above the tie.
    for x in (-w*.5-.17,w*.5+.17):
        p.box((x,0,h+2.16),(.24,.28,4.26),'Honey wood')
        for side in (-1,1):
            timber(p,(x,side*(d*.5+.12),h+.09),(x,0,h+4.52),.22,.22,'Honey wood')
            timber(p,(x,0,h+.14),(x,side*3.3,h+2.20),.21,.21,'Honey wood')
            timber(p,(x,side*4.35,h+.12),(x,side*3.55,h+1.98),.19,.19,'Timber')
    for side in (-1,1):
        for j in range(1,7):
            u=j*d/14
            p.box((0,side*u,h+(d/2-u)*.68-.11),(w+.24,.14,.14),'Timber')
        for row in range(20):
            outer=d*.5+.12-row*.34
            for col in range(44):
                a=max(-14.06,-14.06+(col-.5*(row%2))*.66)
                b=min(14.06,-14.06+(col+1-.5*(row%2))*.66)
                if b<=a+.015: continue
                u=outer+rng.uniform(-.021,.021)
                def tilepoint(xx,yy,dz):
                    return (xx,side*yy,h+(d*.5-yy)*.68+.28+dz)
                p.shape([tilepoint(a+.007,u-.31,0),tilepoint(b-.007,u-.31,0),
                         tilepoint(b-.010,u-.015,.023),tilepoint(b-.054,u+.014,.025),
                         tilepoint(a+.033,u+.014,.025),tilepoint(a+.006,u-.014,.023)],
                        [(5,4,3,2,1,0)] if side>0 else [(0,1,2,3,4,5)],
                        rng.choice(('Slate lead','Slate lead','Slate blue','Slate grey','Slate washed')))
    hall=place(p.finish('Riverside covered market',coll),*MARKET,[w+1,d+1],'hall',False)
    hall['solidBase']=True


def waterfront(coll):
    p=Part()
    # Stepped coping and the vertical face follow the same surveyed bank as the water.
    for ax,ay,ux,uy,length in segments(BANK):
        for offset,height,width,z,material in ((0,3.0,1.4,-.72,'Dark stone'),(-.05,.27,1.62,.94,'Pale stone')):
            p.box((ax+ux*length/2,ay+uy*length/2+offset,z),(length+.18,width,height),
                  material,(0,0,math.atan2(uy,ux)))
    for x in range(-190,190,5):
        y=bank_y(x)
        p.box((x,y,1.02),(1.02,1.61,.36),'Grey stone')
        if x%15==0:
            p.tube((x,y-2.1,0),(x,y-2.1,.89),.32,.27,'Cast iron',8)
    p.finish('Stone quay parapet',coll)['solid']=True
    p=Part()
    hull=[(-18,-2.2),(-15,-3.4),(14,-3.4),(18,-1.8),(18,1.8),(14,3.4),(-15,3.4),(-18,2.2)]
    p.rings([[(x*.95,y*.85,-1.7) for x,y in hull],[(x,y,.2) for x,y in hull]],'Cast iron')
    p.box((0,0,.39),(26,5.7,.34),'Timber')
    p.box((-11,0,1.6),(5,4.2,2.3),'Pale timber')
    p.box((-11,0,2.86),(5.4,4.7,.23),'Slate dark')
    for x in (-12.3,-10):
        p.box((x,-2.13,1.98),(1.3,.08,.75),'Periscope glass')
    for x in (-5,0,5):
        p.box((x,0,.66),(4.6,4.5,.35),'Creosote')
        for j in range(7):
            p.box((x-1.88+j*.62,0,.89),(.53,4.16,.13),'Pale timber')
    for y in (-2.65,2.65):
        for x in range(-13,14,3):
            p.tube((x,y,.47),(x,y,1.29),.048,.045,'Cast iron',5)
        p.tube((-14,y,1.28),(14,y,1.28),.048,.048,'Cast iron',5)
    for x in (-12,12):
        p.rod([(x,-2.7,.94),(x-.9,-4.2,.64),(x-2.6,-7.1,1.05)],.09,'Rope',8)
        for j in range(2):
            p.oval((x+j*2.4,-3.28,.17),(.36,.21,.56),'Coal',12,5)
    for x in range(-5,8,2):
        p.rings([[(x+u,y,z) for y,z in ((-2.22,.91),(-1.75,2.03),(-.1,2.34),(1.73,2.06),(2.20,.91))]
                 for u in (0,1.97)],'Leaf dark' if x%4==1 else 'Leaf sage')
    # A rain-brow above the cabin, working rails, fenders and tarpaulin lashings.
    for side in (-1,1):
        p.box((-11,side*2.21,2.51),(5.24,.29,.13),'Awning cream')
        for u in (-12.95,-11.85,-10.75,-9.65):
            p.box((u,side*2.16,1.96),(.77,.10,.82),'Soft sky glass')
            p.box((u,side*2.229,1.97),(.046,.045,.79),'Pale timber')
        p.box((0,side*3.25,.04),(28,.17,.17),'Terracotta')
        for u in (-8,-2,4,10):
            p.tube((u,side*2.89,.6),(u+.12,side*3.40,.05),.048,.048,'Rope',6)
            p.oval((u+.12,side*3.40,-.25),(.34,.18,.47),'Coal',10,4)
    p.tube((-12,1.1,2.96),(-12,1.1,3.62),.14,.14,'Creosote',9)
    place(p.finish('Moored canal lighter',coll),19,bank_y(19)+5,.08)
    p=Part()
    for s in (-1,1):
        for q in (-1,1):
            timber(p,(s*2,q*2,0),(s*.95,q*.95,9),.32,.32,'Cast iron')
        timber(p,(0,s*1.1,6),(12,s*.45,16),.28,.32,'Cast iron')
        timber(p,(0,s*1.1,9),(12,s*.45,16),.28,.32,'Cast iron')
    p.box((0,0,8),(3.5,3.4,2.7),'Weathered zinc')
    p.box((0,0,9.39),(3.88,3.78,.14),'Slate dark')
    for side in (-1,1):
        for u in (-.87,0,.87):
            p.box((u,side*1.73,8.46),(.70,.095,.93),'Bottle glass')
        for u in (-.65,.46):
            p.box((side*1.78,u,8.46),(.095,.86,.93),'Bottle glass')
        for j in range(5):
            a=j/5; b=(j+1)/5
            timber(p,(12*a,side*(1.1-.65*a),9+7*a),
                   (12*b,side*(1.1-.65*b),6+10*b),.092,.095,'Cast iron')
    p.tube((12,0,16),(12,0,6),.065,.065,'Cast iron',6)
    for i in range(5):
        x=2+i*1.85
        timber(p,(x,-.90,7.3+.82*x),(x+1.8,-.7,9.1+.58*(x+1.8)),.14,.14,'Cast iron')
    place(p.finish('Quayside derrick',coll),24,bank_y(24)-1.6,1.28)


def courtyard_tree(p,x,y,h,rng):
    p.tube((x,y,0),(x+.22,y,h*.67),h*.041,h*.018,'Timber',7)
    for i in range(7):
        angle=i*math.tau/7+rng.uniform(-.36,.36)
        dx,dy=math.cos(angle)*h*.22,math.sin(angle)*h*.22
        z=h*rng.uniform(.59,.83)
        timber(p,(x+.14,y,h*.36),(x+dx,y+dy,z),h*.036,h*.040,'Timber')
        p.oval((x+dx,y+dy,z),(h*.24,h*.20,h*.22),'Leaf dark' if i%3==0 else 'Leaf sage',7,3)
        p.oval((x+dx*1.24-.12,y+dy*1.24,z+h*.105),(h*.15,h*.14,h*.12),'Leaf light',6,3)
    p.oval((x,y,h*.89),(h*.24,h*.24,h*.17),'Leaf sage',7,3)


def build_ground(coll,rng):
    # One continuous cobbled surface ends against the curved quay.
    ground,water,far=Part(),Part(),Part()
    for (ax,ay),(bx,by) in zip(BANK,BANK[1:]):
        depth=24 if -73<=ax and bx<=62 else 0
        ground.shape([(ax,-210,0),(bx,-210,0),(bx,by-depth,0),(ax,ay-depth,0)],[(0,1,2,3)],'Quay cobbles')
        if depth:
            quay_courses(ground,ax,ay,bx,by)
        water.shape([(ax,ay,-1.2),(bx,by,-1.2),(bx,by+42,-1.2),(ax,ay+42,-1.2)],
                    [(0,1,2,3)],'Water')
        far.shape([(ax,ay+42,-.9),(bx,by+42,-.9),(bx,by+49,1),(ax,ay+49,1)],
                  [(0,1,2,3)],'Meadow bank')
        far.shape([(ax,ay+49,1),(bx,by+49,1),(bx,440,1),(ax,440,1)],[(0,1,2,3)],'Meadow bank')
    bed=ground.finish('Quayside ground',coll)
    bed['keepMaterial']=True
    dress_paving_uvs(bed)
    water.finish('Canal water',coll)['keepMaterial']=True
    for i in range(106):
        x=rng.uniform(-290,290)
        y=bank_y(x)+rng.uniform(46,78)
        courtyard_tree(far,x,y,rng.uniform(4.3,10.7),rng)
    for i in range(16):
        x=-346+i*45
        y=bank_y(x)+50
        far.shape([(x,y,1.04),(x+44,y+1,1.04),(x+53,y+64,1.04),(x+8,y+62,1.04)],
                  [(0,1,2,3)],('Meadow bank','Leaf sage','Faded ochre','Leaf light')[i%4])
        for j in range(10):
            far.oval((x+7+j*.15,y+5*j,1.9),(2.1,3.8,1.5),'Leaf dark',6,3)
    # Houses on the opposite bank give the port a middle distance behind the boat.
    for j in range(31):
        x=-170+j*10.3; y=bank_y(x)+49+rng.uniform(-1.1,2.4)
        w=rng.uniform(7.1,10.1); h=rng.uniform(5.5,9.5)
        far.box((x,y,1+h/2),(w,8,h),rng.choice(('Pale stone','Limewash','Ochre render')))
        pitched(far,x,y,h+1,w+.35,8.6,2.7,rng.choice(('Slate grey','Slate blue','Terracotta')))
        far.box((x+w*.32,y,3.1+h),(.65,.83,2.8),'Old brick')
        for u in (-w*.29,0,w*.29):
            for z in (2.5,h-.6):
                far.box((x+u,y-4.055,z),(1.04,.12,1.54),'Shutter green')
                far.box((x+u,y-4.13,z),(.64,.09,1.42),'Periscope glass')
    # Farms and hedgerows soften the silhouette beyond the playable southern edge.
    far.box((0,-258,-.42),(870,237,.68),'Meadow bank')
    for i in range(72):
        x=rng.uniform(-237,237)
        courtyard_tree(far,x,rng.uniform(-151,-129),rng.uniform(4.7,10.3),rng)
    far.finish('Distant banks and hedgerows',coll)


def stone_wall(p,start,end,h,base='Grey stone'):
    x,y=start
    dx,dy=end[0]-x,end[1]-y
    length=math.hypot(dx,dy)
    rot=(0,0,math.atan2(dy,dx))
    p.box((x+dx/2,y+dy/2,h/2),(length+.09,.58,h),base,rot)
    p.box((x+dx/2,y+dy/2,h+.075),(length+.12,.72,.15),'Pale stone',rot)


def churchyard(coll,rng):
    p,green,stones=Part(),Part(),Part()
    green.shape([(x,y,.05) for x,y in YARD],[tuple(range(len(YARD)))],'Meadow bank')
    for i,(a,b) in enumerate(zip(YARD,YARD[1:]+YARD[:1])):
        if i!=3:
            stone_wall(p,a,b,.54 if i in (4,5) else 1.27)
        p.box((*a,.86),(.89,.97,1.72),'Grey stone')
        p.box((*a,1.79),(1.04,1.12,.17),'Chalk mortar')
    for x,y in ((-146,-44),(-140,-28),(-113,-32),(-121,-25)):
        courtyard_tree(green,x,y,rng.uniform(5.5,8.6),rng)
        mark_tree(coll,x,y)
    for row in range(2):
        for i in range(5):
            x,y=-144+i*1.75,-47+row*2.7+i*.4
            stones.box((x,y,.48),(.62,.26,.91),'Grey stone',(0,-.065,.19))
            stones.tube((x,y-.13,.94),(x,y+.13,.94),.31,.31,'Pale stone',8,False)
    green.finish('Parish orchard',coll)
    stones.finish('Parish gravestones',coll)['solid']=True
    p.finish('Curved churchyard wall and gatepiers',coll)['solid']=True


def dye_works(coll,rng):
    place(sawtooth(rng).finish('Dye works north lights',coll),*MILL,[32,18],'warehouse',True)
    p=Part()
    p.box((0,0,1.40),(4.2,4.2,2.8),'Old brick')
    p.tube((0,0,2.3),(0,0,21.5),1.83,1.06,'Old brick',18)
    for i in range(8):
        z=3.4+2.52*i
        r=1.85-(z-2.3)*.039
        p.tube((0,0,z),(0,0,z+.16),r,r,'Dark stone',18)
    p.tube((0,0,21.3),(0,0,22.1),1.28,1.20,'Broken brick',18)
    p.tube((0,0,22.10),(0,0,22.13),.89,.89,'Coal',16)
    place(p.finish('Ringed brick chimney',coll),127,17,0,[4.2,4.2],'tower')


def mark_tree(coll,x,y):
    marker=bpy.data.objects.new('Field apple trunk',None)
    coll.objects.link(marker)
    marker.location=(x,y,0)


def painted_sign(coll,x,y,a,width,words,z=2.76,letter_height=None):
    # Convert the few hero signs into meshes so they survive GLB and the offline export.
    curve=bpy.data.curves.new(words,'FONT')
    curve.body=words
    curve.size=letter_height or min(.68,width*.076)
    curve.align_x='CENTER'
    curve.extrude=.003
    obj=bpy.data.objects.new(words,curve)
    coll.objects.link(obj)
    obj.location=(x,y,z)
    obj.rotation_euler=(math.pi/2,0,a)
    deps=bpy.context.evaluated_depsgraph_get()
    mesh=bpy.data.meshes.new_from_object(obj.evaluated_get(deps))
    mesh.materials.append(MATERIALS['Awning cream'])
    sign=bpy.data.objects.new(words+' signwriting',mesh)
    coll.objects.link(sign)
    sign.matrix_world=obj.matrix_world.copy()
    bpy.data.objects.remove(obj,do_unlink=True)
    bpy.data.curves.remove(curve)


def produce_cart(p,x,y,a):
    # Narrow vendor's barrow, wheels with an open hub and eight wooden spokes.
    def pt(u,v,z):
        return (x+u*math.cos(a)-v*math.sin(a),y+u*math.sin(a)+v*math.cos(a),z)
    rot=(0,0,a)
    p.box(pt(0,0,1.18),(2.6,1.3,.16),'Pale timber',rot)
    for side in (-1,1):
        for k in range(3):
            p.box(pt(0,side*.62,1.36+.18*k),(2.67,.1,.14),'Timber',rot)
        p.box(pt(1.6,side*.45,.91),(1.6,.13,.15),'Timber',(0,-.17,a))
        rim=[pt(.69*math.cos(t*math.tau/12),side*.84,.75+.69*math.sin(t*math.tau/12)) for t in range(12)]
        p.rod(rim+[rim[0]],.074,'Cast iron',5)
        for i in range(0,12,2):
            timber(p,pt(0,side*.84,.75),rim[i],.066,.075,'Timber')
    for i in range(7):
        p.oval(pt((i%4-.9)*.47,(i%2-.5)*.5,1.51),(.34,.25,.28),'Produce',7,3)


def market_furniture(coll,rng):
    p=Part()
    # Detached canvas stalls form the short western wing of the market.
    for i,(x,y,a) in enumerate(((22,99,-.25),(22,94,-.46),(15,94,.18))):
        for sx in (-1,1):
            for sy in (-1,1):
                p.box((x+sx*1.86,y+sy*1.18,1.80),(.11,.12,3.6),'Creosote')
        for j in range(11):
            xx=x-2.16+j*.43
            shade=('Shutter green' if i==0 else 'Awning red') if j%2 else 'Awning cream'
            for sy in (-1,1):
                p.box((xx,y+sy*.72,3.72),(.431,1.60,.07),shade,(-sy*.25,0,0))
                p.box((xx,y+sy*1.49,3.43),(.427,.045,.24),shade)
        p.box((x,y,1.14),(3.85,1.8,.16),'Pale timber')
        for j in range(3):
            px=x+(j-1)*1.1
            p.box((px,y,1.32),(.96,1.27,.22),'Timber')
            for k in range(10):
                p.oval((px+rng.uniform(-.35,.35),y+rng.uniform(-.43,.43),1.52),
                       (.16,.16,.15),('Produce','Leaf light','Awning red')[j],5,2)
    produce_cart(p,-3,94,-.21)
    produce_cart(p,26,96,.84)
    for x,y in ((19,99),(21,96),(14,94)):
        for j in range(4):
            p.box((x+(j%2)*.85,y+(j//2)*.76,.36),(.81,.70,.69),'Timber')
            for k in range(3):
                p.box((x+(j%2)*.85,y+(j//2)*.76-.36,.17+k*.22),(.8,.065,.12),'Pale timber')
    furniture=p.finish('Market stalls, produce carts and cases',coll)
    # This small group of stalls occupies the sheltered inland side of the hall.
    furniture['solid']=True
    x,y,a=MARKET
    nx,ny=math.sin(a),-math.cos(a)
    board=Part()
    board.box((x-5*math.cos(a)+nx*6.64,y-5*math.sin(a)+ny*6.64,4.80),
              (8.8,.22,.98),'Shutter green',(0,0,a))
    board.finish('Enamel market nameboard',coll)
    painted_sign(coll,x-5*math.cos(a)+nx*6.77,y-5*math.sin(a)+ny*6.77,a,11,'HALLES DU QUAI',4.57)


def port_cargo(coll,rng):
    p=Part()
    # Freight sits on the street-facing loading aprons, just beyond each warehouse wall.
    for i,(cx,cy,w,d,_,yaw) in enumerate(WAREHOUSES):
        cs,sn = math.cos(yaw),math.sin(yaw)
        def apron(u,v):
            return cx+cs*u-sn*v,cy+sn*u+cs*v
        u,v = -w*.27,-d/2-1.03
        x,y = apron(u,v)
        packing_case(p,x,y,.02,2.85,1.34,1.06,yaw,'QUAI')
        x,y = apron(u+.26,v+.03)
        packing_case(p,x,y,1.09,1.65,1.02,.71,yaw-.045,f'LOT {i+1}')
        for j in range(2):
            x,y = apron(w*.28+j*1.35,v)
            p.tube((x,y,0),(x,y,1.29),.57,.55,'Timber',12)
            for h in (.21,.96):
                p.tube((x,y,h),(x,y,h+.10),.59,.59,'Cast iron',12)
    # Timber for the lighter lies parallel to the water, between the mooring posts.
    for x in (-152,-142,-132):
        y=bank_y(x)-3.45
        for k in range(3):
            p.box((x,y,.15+k*.30),(3.8-.24*k,1.18,.30),'Timber',(0,0,.16))
    # Fallen bricks trail out from the loading arches where the quay meets the street.
    for x,y in ((-146,72),(-119,75),(-94,80),(-67,84)):
        for _ in range(38):
            dx,dy=rng.uniform(-7,7),rng.uniform(-2.3,2.1)
            r=rng.uniform(.12,.38)
            p.box((x+dx,y+dy,.09+r*.22),(r*1.45,r,r*.55),rng.choice(('Broken brick','Grey stone','Slate grey')),
                  (rng.uniform(-.25,.25),rng.uniform(-.2,.2),rng.random()*math.pi))
    p.finish('Bonded stores and fallen loading-bay masonry',coll)['solid']=True


def street_repairs(coll,rng):
    p=Part()
    # Broken setts at the lips of the breaches, scattered slates and shallow road repairs.
    for x,y,rx,ry in ((-17,11,3.1,1.8),(-30,0,2.6,1.1),(14,15,2.2,1.4),(-106,-44,3.4,1.7),
                       (-92,-41,2.6,1.7),(-81,66,3.9,1.1),(-112,72,3.4,1.5),
                       (51,19,2.7,1.9),(124,49,3.7,1.8),(30,-50,2.1,1.5)):
        outer=[]
        for i in range(16):
            a=math.tau*i/16
            size=rng.uniform(.79,1.18)
            outer.append((x+rx*math.cos(a)*size,y+ry*math.sin(a)*size,.027))
        p.shape(outer,[tuple(range(16))],'Brick dust')
        for i in range(60):
            dx,dy=rng.gauss(0,rx*.64),rng.gauss(0,ry*.61)
            size=rng.uniform(.13,.49)
            p.box((x+dx,y+dy,.034+size*.12),(size*1.4,size*.87,size*.32),
                  rng.choice(('Slate grey','Old brick','Grey stone','Quay flags')),
                  (rng.uniform(-.25,.25),rng.uniform(-.26,.26),rng.random()*math.tau))
    p.finish('Road repairs and scattered slates',coll)
    # A shuttered news kiosk stands on the outside of the church-road bend.
    kiosk=Part()
    kiosk.box((0,0,.14),(4.36,3.62,.28),'Grey stone')
    kiosk.box((0,0,1.54),(4.12,3.42,2.85),'Sage paint')
    for side in (-1,1):
        kiosk.box((0,side*1.74,1.86),(3.62,.12,1.71),'Shutter green')
        for k in range(7):
            kiosk.box((0,side*1.82,1.18+k*.21),(3.49,.07,.11),'Pale timber')
        for k in (-1,1):
            kiosk.box((side*2.09,k*1.27,1.64),(.12,.62,1.22),'Awning cream')
    pitched(kiosk,0,0,3.0,4.55,3.85,.87,'Slate grey')
    place(kiosk.finish('Boarded newspaper kiosk',coll),-64,-29.45,.38)['solid']=True


def suburbs(coll,library,rng):
    # Extend each road into a staggered neighbouring terrace beyond the two deployment edges.
    meshes=[mesh for (kind,_),mesh in library.items() if kind in ('shop','roof','home')]
    for side in (-1,1):
        for j in range(8):
            y=-115+29*j
            if y>bank_y(side*199)-15:
                continue
            a=rng.uniform(-.28,.32)
            for k in range(rng.randrange(3,6)):
                x=side*(191+k*10)
                obj=bpy.data.objects.new('Outer faubourg',rng.choice(meshes))
                coll.objects.link(obj)
                place(obj,x,y+math.tan(a)*side*k*10,a)
                obj.scale=(rng.uniform(.90,1.08),1,rng.uniform(.86,1.12))
    for j in range(5):
        x=-153+j*69
        for k in range(rng.randrange(3,6)):
            obj=bpy.data.objects.new('South lane cottages',rng.choice(meshes))
            coll.objects.link(obj)
            place(obj,x+k*9,-126+.19*k*9,.19)
            obj.scale=(.86,.86,.85)



def housing(coll,plots,rng):
    library={}
    kerbs,props=Part(),Part()
    signs=('ÉPICERIE','BOULANGERIE','CAFÉ DES HALLES','PAPETERIE','BROCANTE')
    # Each of these addresses faces a different street. Bind to the closest
    # terrace so plot ordering changes cannot move the breaches across town.
    addresses=((-100,-32),(-29,4),(-23,37),(9,38),(87,5),(82,22))
    breached={min(range(len(plots)),key=lambda i:math.dist(plots[i][:2],pt)) for pt in addresses}
    for index,(x,y,w,d,a,street) in enumerate(plots):
        seed=rng.randrange(100)
        kind=('corner','roof','facade','gable','roof','low','roof')[seed%7] if seed<61 else 'shop' if seed<85 else 'home'
        # Market shops keep their striped fronts, punctuated by a house opened to the street.
        if street in (0,1) and math.hypot(x+7,y-29)<62:
            kind=('shop','corner','roof','facade','home')[index%5]
        if index in breached:
            kind='annex' if x>60 else 'breach'
        key=(kind,index%5)
        if key not in library:
            version=key[1]
            h=(6.40,9.48,7.06,9.18,6.72)[version]
            if kind in ('shop','home'):
                mesh=_create_townhouse_mesh('Quayside '+kind,10.5,11.4,h,
                    ('Limewash','Ochre render','Rose render','Pale stone','Grey stone')[version],
                    ('Slate dark','Slate blue','Slate grey','Roof teal','Terracotta')[version],
                    timbered=version==2,awning_mat=('Awning red','Shutter green','Faded ochre','Roof teal','Awning red')[version] if kind=='shop' else None,
                    dormers=(1,2,0,1,2)[version],seed=version+29)
            else:
                damage_rng=random.Random(911+index)
                if kind in ('annex','breach'):
                    part=open_corner(10.5,11.4,h,damage_rng,kind=='annex')
                elif kind=='roof':
                    part=roof_hit(10.5,11.4,h,damage_rng)
                else:
                    part=house_remnant(10.5,11.4,h,damage_rng,kind)
                proxy=part.finish(kind,coll)
                mesh=proxy.data
                bpy.data.objects.remove(proxy,do_unlink=True)
            library[key]=mesh
        obj=bpy.data.objects.new('Terrace / '+kind,library[key])
        coll.objects.link(obj)
        place(obj,x,y,a,[w,d],'house',kind not in ('shop','home'))
        obj.scale=(w/10.5,d/11.4,1)
        nx,ny=math.sin(a),-math.cos(a)
        fx,fy=x+nx*d/2,y+ny*d/2
        rot=(0,0,a)
        kerbs.box((fx+nx*.62,fy+ny*.62,.076),(w,1.78,.15),'Quay flags',rot)
        for j in range(max(2,round(w/2))):
            n=round(w/2);u=w*((j+.5)/n-.5)
            kerbs.box((fx+1.49*nx+math.cos(a)*u,fy+1.49*ny+math.sin(a)*u,.11),
                      (w/n-.046,.24,.21),'Pale stone',rot)
        if kind=='shop' and street<=2 and index%3==0:
            # Lettering sits above the awning on a dark painted fascia.
            props.box((fx+.29*nx,fy+.29*ny,2.94),(w*.90,.23,.71),'Signboard',rot)
            painted_sign(coll,fx+.422*nx,fy+.422*ny,a,w,signs[index%len(signs)])
        if index%8==1:
            lx=fx+nx*1.30+math.cos(a)*w*.36
            ly=fy+ny*1.30+math.sin(a)*w*.36
            props.tube((lx,ly,.14),(lx,ly,4.05),.13,.074,'Cast iron',7)
            for z,r in ((.30,.23),(.52,.16),(3.96,.18)):
                props.tube((lx,ly,z),(lx,ly,z+.12),r,r,'Cast iron',7)
            props.rings([[(lx+sx*r,ly+sy*r,z) for sx,sy in ((-1,-1),(1,-1),(1,1),(-1,1))]
                         for r,z in ((.13,4.03),(.28,4.55))],'Awning cream')
            props.tube((lx,ly,4.55),(lx,ly,4.88),.44,.06,'Cast iron',4,False)
    suburbs(coll,library,rng)
    kerbs.finish('Quayside ground kerbstones',coll)['keepMaterial']=True
    props.finish('Street furniture and enamelled shop fascias',coll)


def back_gardens(coll,plots,rng):
    ground,growth,walls=Part(),Part(),Part()
    occupied=[outline(x,y,w+.8,d+.8,a) for x,y,w,d,a,_ in plots]
    occupied.extend([outline(*QUAY_BLOCK),outline(*MARKET[:2],32,17,MARKET[2]),outline(-129,-40,49,40,.28),
                     outline(*MILL[:2],39,26,MILL[2])])
    occupied.extend(outline(x,y,w+1,d+1,a) for x,y,w,d,h,a in WAREHOUSES)
    # Plant trees in the remaining courtyard corners even where a full garden cannot fit.
    for i,(x,y,w,d,a,_) in enumerate(plots):
        if i%3:
            continue
        tx=x-math.sin(a)*(d/2+2.2)+math.cos(a)*w*.28
        ty=y+math.cos(a)*(d/2+2.2)+math.sin(a)*w*.28
        patch=outline(tx,ty,2.3,2.3,a)
        if street_margin(tx,ty)<1.9 or ty>bank_y(tx)-3 or any(overlaps(patch,q) for q in occupied):
            continue
        occupied.append(patch)
        courtyard_tree(growth,tx,ty,rng.uniform(5.3,9.4),rng)
        mark_tree(coll,tx,ty)
        for j in range(4):
            growth.oval((tx+rng.uniform(-1.3,1.3),ty+rng.uniform(-1.3,1.3),.59),
                        (.85,.68,.57),'Leaf sage' if j%2 else 'Leaf dark',6,3)
    # Small gardens, washing yards and sheds occupy the deep spaces BEHIND the terraces.
    for i in range(1000):
        x,y=rng.uniform(-181,181),rng.uniform(-125,103)
        w,d=rng.uniform(7,15),rng.uniform(7,13)
        a=rng.uniform(-.26,.40)
        poly=outline(x,y,w,d,a)
        if any(street_margin(px,py)<1.7 or py>bank_y(px)-9 for px,py in poly+[(x,y)]):
            continue
        if any(overlaps(poly,q) for q in occupied):
            continue
        occupied.append(poly)
        planted=i%3!=1
        ground.shape([(px,py,.042) for px,py in poly],[(0,1,2,3)],'Meadow bank' if planted else 'Brick dust')
        stone_wall(walls,poly[2],poly[3],rng.uniform(.64,1.42))
        if i%3==0:
            stone_wall(walls,poly[3],poly[0],.64)
        if planted:
            tx,ty=poly[2]
            courtyard_tree(growth,tx,ty,rng.uniform(4.2,8.4),rng)
            mark_tree(coll,tx,ty)
            for j in range(4):
                u=(j-1.5)*w*.16
                gx,gy=x+math.cos(a)*u,y+math.sin(a)*u
                ground.box((gx,gy,.068),(.67,d*.61,.075),'Loam',(0,0,a))
                for k in range(5):
                    v=(k-2)*d*.11
                    growth.oval((gx-math.sin(a)*v,gy+math.cos(a)*v,.28),(.36,.45,.25),
                                'Leaf sage' if k%2 else 'Leaf light',5,2)
        else:
            gx,gy=poly[2]
            sx,sy=(x+gx)/2,(y+gy)/2
            walls.box((sx,sy,1.17),(3.6,3.4,2.34),'Timber',(0,0,a))
            walls.box((sx,sy,2.52),(4.1,3.9,.19),'Slate grey',(.16,0,a))
    # A little greenery on the street edge connects the gardens and paving.
    for x,y,w,d,a,_ in plots[::3]:
        px=x+math.cos(a)*w*.44+math.sin(a)*(d/2+.40)
        py=y+math.sin(a)*w*.44-math.cos(a)*(d/2+.40)
        for j in range(8):
            dx,dy=rng.uniform(-.58,.58),rng.uniform(-.44,.44)
            growth.oval((px+dx,py+dy,.22),(.28,.21,.27),'Leaf sage',5,2)
    ground.finish('Kitchen gardens and soil',coll)
    growth.finish('Pears, limes and kitchen herbs',coll)
    walls.finish('Garden walls and wash houses',coll)['solid']=True



def color_meshes(coll):
    """One vertex-colour draw per assembly in WebGL, including all window trim."""
    shared=mat('Quayside painted stone','ffffff')
    material=MATERIALS[shared]
    shader=material.node_tree.nodes.get('Principled BSDF')
    attr=material.node_tree.nodes.new('ShaderNodeVertexColor')
    attr.layer_name='Paint'
    material.node_tree.links.new(attr.outputs['Color'],shader.inputs['Base Color'])
    seen=set()
    for obj in coll.objects:
        if obj.type!='MESH' or obj.get('keepMaterial') or obj.data in seen:
            continue
        mesh=obj.data
        seen.add(mesh)
        palette=np.array([m.diffuse_color[:] for m in mesh.materials],dtype=np.float32)
        # The opaque paint's fourth channel selects the appropriate brushwork in WebGL.
        for i,m in enumerate(mesh.materials):
            if m.name in ('Limewash','Ochre render','Rose render','Wallpaper'):
                palette[i,3]=.50
            elif m.name in ('Old brick','Broken brick','Terracotta'):
                palette[i,3]=.60
            elif m.name in ('Grey stone','Pale stone','Chalk mortar','Dark stone'):
                palette[i,3]=.70
            elif m.name in ('Leaf shade','Leaf olive','Leaf linden','Leaf honey','Leaf silver'):
                palette[i,3]=.32
            elif m.name=='Limestone wash':
                palette[i,3]=.42
            elif m.name.startswith('Leaf '):
                palette[i,3]=.80
            elif m.name in ('Timber','Creosote','Parquet','Pale timber','Seasoned oak posts',
                            'Weathered packing boards','Pale cut timber'):
                palette[i,3]=.90
        colors=mesh.color_attributes.new(name='Paint',type='BYTE_COLOR',domain='CORNER')
        indices=np.array([p.material_index for p in mesh.polygons])
        counts=np.array([p.loop_total for p in mesh.polygons])
        colors.data.foreach_set('color',np.repeat(palette[indices],counts,axis=0).ravel())
        mesh.materials.clear()
        mesh.materials.append(material)


def build(coll):
    MATERIALS.clear()
    for name,color in PALETTE.items():
        mat(name,color)
    glass=MATERIALS['Shop window glass']
    glass_bs=glass.node_tree.nodes.get('Principled BSDF')
    glass_bs.inputs['Alpha'].default_value=.105
    glass_bs.inputs['Roughness'].default_value=.23
    glass.surface_render_method='BLENDED'
    granite_paving()
    rng=random.Random(809)
    build_ground(coll,rng)
    place(nave(rng).finish('Saint Clair, ruined parish church',coll),*CHURCH,[33,15],'church',True)
    market(coll)
    for i,(x,y,w,d,h,a) in enumerate(WAREHOUSES):
        place(depot(w,d,h,rng,i).finish('Canal bonded warehouse',coll),x,y,a,[w,d],'warehouse',True)
    waterfront(coll)
    port_cargo(coll,rng)
    quay_shops(coll,random.Random(341))
    for x,y,h,seed in ((-51,112.1,10.0,191),(-24,115.1,8.0,893),(33,116.6,8.9,840)):
        mark_tree(coll,x,y)
        lime_tree(coll,x,y,h,seed)
    # The other districts keep the 809 stream at its published post-quay position.
    # Detail edits on the promenade must not redistribute gardens or street debris.
    rng=random.Random(809)
    rng.getrandbits(41521*32)
    market_furniture(coll,rng)
    street_repairs(coll,rng)
    dye_works(coll,rng)
    churchyard(coll,rng)
    plots=street_plots()
    housing(coll,plots,rng)
    back_gardens(coll,plots,rng)
    # Loose cases and timber panels border the southern goods yard.
    for i,(x,y,a) in enumerate(((-77,-34,-.22),(71,-59,.15))):
        wooden_prop(coll,f'quayside-fence-{i}','fence',x,y,0,a,5.2)
    for i,(x,y,a) in enumerate(((-80,-43,.23),(75,-56,-.16))):
        wooden_prop(coll,f'quayside-case-{i}','crate',x,y,0,a,1.65)
    low_field_ridge(coll,'Grassed spoil at the goods yard',-78,-25,0,.15)
    color_meshes(coll)
    # The working .blend opens with a whole-district camera and daylight for F12.
    scene=bpy.context.scene
    camera=bpy.data.objects.new('Quayside overview',bpy.data.cameras.new('Overview'))
    scene.collection.objects.link(camera)
    camera.location=(13,-249,289)
    camera.rotation_euler=(Vector((0,8,0))-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.type='ORTHO'
    camera.data.ortho_scale=390
    camera.data.clip_end=850
    scene.camera=camera
    sun=bpy.data.objects.new('Afternoon sun',bpy.data.lights.new('Afternoon sun','SUN'))
    scene.collection.objects.link(sun)
    sun.rotation_euler=Vector((.89,.59,-1)).to_track_quat('-Z','Y').to_euler()
    sun.data.energy=3.4
    sun.data.angle=math.radians(2)
    scene.world=bpy.data.worlds.new('Canal daylight')
    scene.world.color=(.45,.49,.52)
    scene.render.engine='CYCLES'
    scene.cycles.samples=8
    scene.render.resolution_x,scene.render.resolution_y=1440,960
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=='VIEW_3D':
                area.spaces.active.region_3d.view_perspective='CAMERA'
                area.spaces.active.shading.color_type='VERTEX'


def obstacles(coll,_film):
    solid=[o for o in coll.objects if 'plot' in o or o.get('solid')]
    return solid,solid,[],[]


QUAYSIDE_SPEC=MapSpec(id='quayside',title='Quayside Market',standalone=True,
    half_width=180,half_depth=120,glb='drive-quayside.glb',surface='quayside-ground.mjs',
    ground_match='Quayside ground',road_distance=road_distance,is_water=lambda x,y:y>bank_y(x),
    is_plaza=lambda x,y:plaza_distance(x,y)==0,drive_clearance=3.0,layered_cover=True,
    plaza_distance=plaza_distance,plaza_bounds=PLAZA,landmarks=LANDMARKS,
    bricks=[(-57,-14),(55,16),(-39,52),(82,-48),(-29,19),(10,25)],
    patrol=list(dict.fromkeys(pt for street,_ in STREETS for pt in street if abs(pt[0])<177)),
    spawns={'west':starts(-1),'east':starts(1)},build=build,obstacle_sets=obstacles)
