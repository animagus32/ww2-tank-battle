"""Two-bank miniature. Blender X east, Y inland, Z up. Game X east, Z south."""
import math
import os
from pathlib import Path
import random
import sys

import bpy
from mathutils import Vector
import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
sys.path.insert(0, str(HERE.parent / "bocage"))
from geometry import Part, MATERIALS, mat, collection
from types import SimpleNamespace
sys.path.insert(0,str(HERE))
import landmarks, riverfront, shopfronts, streetscape, patina, bazaar, south, crossings

if not bpy.app.background:
    raise RuntimeError("Run in a separate Blender background process")
bpy.ops.wm.read_factory_settings(use_empty=True)
random.seed(1937)
choice, uniform = random.choice, random.uniform
stone, wood, iron, glass = 'Granite', 'Cedar', 'Iron', 'Glass'
for key, color in {
    stone:'c2b398', wood:'79523b', iron:'353733', glass:'3c5054', 'Tea':'426560',
    'Mortar':'8d8370', 'Eaves':'565654', 'Bone':'ead8af', 'Shade':'292725',
    'Red':'9c3021', 'Ochre':'c58442', 'Ink':'262b29', 'Paper':'ebbf6e',
    'Light':'e59042','Drab':'7c794b','Bark':'514433','Fern':'768149','Jade':'4d6142',
    'Green':'95a159','Steel':'44605e','Rust':'865b42','Water':'365e5c',
    'Canopy':'343f28','Olive litter':'978346','Dry leaves':'be8432','Newsprint':'c0ac85',
}.items():
    mat(key,color,.29 if key in (glass,'Water') else .78)

def surface(name, base, length, rows=0, cols=0, seed=7):
    # Axis-projected, seamless bond with irregular clay, pits and lime mortar.
    n = 512
    rng = np.random.default_rng(seed)
    x,y = np.meshgrid(np.arange(n)/n, np.arange(n)/n)
    def cloud(freq):
        grid=rng.normal(size=(freq,freq))
        a,b=x*freq,y*freq
        i,j=a.astype(int),b.astype(int)
        u,v=a-i,b-j
        return (1-v)*((1-u)*grid[j,i]+u*grid[j,(i+1)%freq])+v*((1-u)*grid[(j+1)%freq,i]+u*grid[(j+1)%freq,(i+1)%freq])
    grit = rng.normal(size=(n,n))
    shade = 1+.064*cloud(4)+.055*cloud(13)+.041*cloud(64)+.06*grit
    if rows:
        b=y*rows+.025*cloud(32)
        a=x*cols+np.floor(b)*.5+.009*cloud(32)
        shade += rng.normal(0,.068,(rows,cols))[np.floor(b).astype(int)%rows,np.floor(a).astype(int)%cols]
        seam=np.minimum((.5-np.abs((a%1)-.5))*2,.5-np.abs((b%1)-.5))
        edge=np.clip((seam-.02)/.099,0,1)
        shade += -.28*(1-edge)+.058*np.exp(-((seam-.112)/.05)**2)
        relief=edge+.036*grit+.115*cloud(38)
        if name in ('Clay','Tile'):
            relief+=.57*np.cos(a*np.pi*2)
        if name=='Road':
            shade=shade*.91+.036*cloud(7)
    rgba=np.ones((n,n,4),dtype=np.float32)
    rgba[:,:,:3]=np.clip(np.array(list(bytes.fromhex(base)))*shade[:,:,None]/255,0,1)
    image=bpy.data.images.new(name,width=n,height=n)
    image.pixels.foreach_set(rgba.ravel())
    image.pack()
    m=MATERIALS[mat(name,base)]
    node=m.node_tree.nodes.new('ShaderNodeTexImage')
    node.image=image
    shader=next(node for node in m.node_tree.nodes if node.type=='BSDF_PRINCIPLED')
    m.node_tree.links.new(node.outputs['Color'],shader.inputs['Base Color'])
    m['tile_size']=length
    if name in ('Clay','Tile','Road','Brick','Soot','Paving'):
        patina.relief(m,shader,relief,name,.38 if name=='Road' else .28)

surface('Brick','975c45',4.2,30,12)
surface('Soot','6b6560',4.2,30,12)
surface('Road','8b8275',9,30,14,13)
surface('Clay','a65635',3.5,12,22,17)
surface('Tile','515457',3.5,12,22,23)
surface('Lime','ccb697',6,seed=151)
surface('Paving','928c7e',6,8,6,42)
surface('Silt','665a4e',8,seed=9)

fontfile=os.environ.get('SHANGHAI_FONT','/System/Library/Fonts/STHeiti Medium.ttc')
font=bpy.data.fonts.load(fontfile)
def letters(part, words, x,y,z, width, ink='Bone', along=False, reverse=False):
    curve=bpy.data.curves.new('Shop type','FONT')
    curve.font=font
    curve.body=words
    curve.align_x=curve.align_y='CENTER'
    curve.resolution_u=3
    obj=bpy.data.objects.new('GEO-Letterpress',curve)
    bpy.context.scene.collection.objects.link(obj)
    obj=obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh=obj.to_mesh()
    scale=width/(max(p.co.x for p in mesh.vertices)-min(p.co.x for p in mesh.vertices))
    horizontal=-scale if reverse else scale
    verts=[(x,y+p.co.x*horizontal,z+p.co.y*scale) if along else (x+p.co.x*horizontal,y,z+p.co.y*scale) for p in mesh.vertices]
    part.shape(verts,[tuple(reversed(face.vertices)) if reverse else tuple(face.vertices) for face in mesh.polygons],ink)
    obj.to_mesh_clear()
    bpy.data.objects.remove(obj.original,do_unlink=True)
    bpy.data.curves.remove(curve)

def window(p,x,y,z,w=1.55,h=1.82,side=0,factory=False):
    def panel(offset,dz,a,b,c,m):
        if side:
            p.box((x+side*offset,y,z+dz),(b,a,c),m)
        else:
            p.box((x,y-offset,z+dz),(a,b,c),m)
    panel(.026,0,w+.22,.12,h+.22,'Shade')
    panel(.104,0,w,.052,h,choice([glass,glass,'Shade','Tea','Light' if random.random()<.17 else glass]))
    panel(.14,.21,w,.05,.085,iron)
    panel(.14,0,.079,.06,h,iron)
    panel(.12,-h/2-.076,w+.4,.39,.13,stone)
    if factory:
        for a in [-1,1]:
            p.box((x+side*.14,y+a*w*.32,z) if side else (x+a*w*.32,y-.14,z),
                  (.067,.06,h),iron)
    elif not side:
        panel(.11,h/2+.16,w+.35,.31,.19,'Bone')
        panel(.12,h/2+.15,.32,.36,.32,stone)

def roof(p,x,y,z,w,d,m):
    rise=1.9
    for s in [-1,1]:
        p.box((x,y+s*d/4,z+rise/2),(w+.64,math.hypot(d/2,rise)+.65,.24),m,
              (-s*math.atan2(rise,d/2),0,0))
        p.box((x,y+s*(d/2+.24),z-.10),(w+.65,.22,.28),'Eaves')
        for dy in [-d/4,d/4]:
            p.box((x+s*w/2,y+dy,z+rise/2+.18),(.23,math.hypot(d/2,rise)+.42,.27),
                  'Mortar',(-math.copysign(math.atan2(rise,d/2),dy),0,0))
    p.box((x,y,z+rise+.15),(w+.64,.37,.36),'Eaves')
    for sign in [-1,1]:
        xx=x+sign*w/2
        p.shape([(xx,y-d/2,z),(xx,y+d/2,z),(xx,y,z+rise)],
                [(0,1,2) if sign>0 else (2,1,0)],'Soot')
    # Raised rows catch the low light along each end of the ridge.
    if abs(x)<43 and y<60:
        for a in range(9):
            for s in [-1,1]:
                dy=d/2*(a+1)/10
                p.box((x,y+s*dy,z+rise*(1-2*dy/d)+.135),(w+.53,.079,.068),
                      'Eaves' if m=='Tile' else 'Brick')
    if random.random()<.8:
        p.box((x+w*.32,y+.8,z+1.75),(.72,.85,2.12),'Brick')
        p.box((x+w*.32,y+.8,z+2.75),(.91,1.04,.23),'Eaves')

def house(p,x,y,w,d,floors,words='',simple=False):
    wall=choice(['Lime','Brick','Soot','Brick'])
    f=y-d/2
    h=floors*3.22+.44
    p.box((x,y,h/2),(w,d,h),wall)
    p.box((x,y,.52),(w+.2,d+.2,1.03),'Soot')
    for i in range(floors):
        at=3.22*i
        p.box((x,y,at+3.38),(w+.31,d+.29,.17),stone)
        for j in range(-1,2):
            if j==0 and i==0:
                p.box((x,f-.13,1.6),(2.34,.26,3.1),'Shade')
                for dx in [-1.25,1.25]:
                    p.box((x+dx,f-.24,1.47),(.29,.45,2.89),stone)
                p.box((x,f-.26,2.97),(3.3,.61,.31),'Bone')
                p.box((x,f-.28,3.2),(2.86,.45,.18),stone)
                for s in [-1,1]:
                    p.box((x+s*.54,f-.22,1.49),(1,.13,2.53),choice([wood,iron]))
                    p.oval((x+s*.2,f-.33,1.5),(.09,.07,.09),'Ochre',6,3)
            elif not simple:
                window(p,x+j*w*.316,f,at+1.86)
        if simple: continue
        for s in (-1,1):
            for j in range(int(d/3)):
                window(p,x+s*w/2,f+1.6+j*3,at+1.83,side=s)
    roof(p,x,y,h,w,d,choice(['Clay','Tile','Tile']))
    if simple:
        for i in range(floors):
            for col in [-1,0,1]:
                p.box((x+col*w*.3,f-.09,1.91+3.22*i),(1.69,.2,1.8),glass)
                p.box((x+col*w*.3,f-.16,1.01+3.22*i),(1.96,.27,.13),stone)
    if abs(x) in (41,68) and y<60:
        for i in range(floors):
            for dx in (-3.38,0,3.38):
                p.box((x+dx,y+d/2+.08,2+i*3.22),(1.8,.18,1.78),'Glass')
                p.box((x+dx,y+d/2+.19,2+i*3.22),(.09,.09,1.85),wood)
                p.box((x+dx,y+d/2+.16,1.08+i*3.22),(2.21,.35,.12),stone)
            if abs(x)==68:
                for side in (-1,1):
                    for dy in (-3.66,0,3.66):
                        p.box((x+side*5.66,y+dy,2+i*3.22),(.18,1.85,1.78),'Glass')
                        p.box((x+side*5.79,y+dy,1+i*3.22),(.36,2.12,.13),stone)
    if not words: return
    sign=choice(['Red','Tea','Shade'])
    p.box((x,f-.34,3.76),(w*.84,.46,1.36),sign)
    for zz in [3.13,4.39]:
        p.box((x,f-.59,zz),(w*.85,.058,.082),'Ochre')
    letters(p,words,x,f-.59,3.76,4.6)
    for j in [-1,1]:
        xx=x+j*.33*w
        p.box((xx,f-1,2.69),(2.86,2.18,.14),sign,(.26,0,0))
        for col in [-1,0,1]:
            p.box((xx+col*.92,f-1,2.77),(.42,2.18,.038),'Bone',(.26,0,0))
        p.oval((x+j*1.62,f-1,2.46),(.32,.32,.47),'Red',10,5)
        p.box((x+j*1.62,f-1,2.01),(.22,.23,.14),'Ochre')

def build_blocks():
    blocks=collection('Bund and lane houses')
    p=Part()
    landmarks.warehouse(api,p)
    p.finish('Warehouse',blocks)
    p=Part()
    for x,words in [(-13,['泰豐米行','順昌南貨','永安布莊']),(13,['新華書局','和記茶莊','德興藥房'])]:
        for i,y in enumerate([-22,15,43]):
            house(p,x,y,10.9,14 if i!=1 else 15,[2,3,2][i],words[i])
            if i!=1: house(p,x,y+10,10.8,6,2)
    p.finish('Shikumen',blocks)
    p=Part()
    legacy,market=Part(),Part()
    m=crossings.LAYOUT['market']
    arc=crossings.LAYOUT['arcades']
    for x in [-41,41,68,-68]:
        for i,y in enumerate([-25,-10,6,21,38,53,70]):
            if x==-41 and 1<=i<=3: continue
            if x==41 and i in (1,2): continue
            if abs(x)==68 and i in (1,4): continue
            side_street=x in arc['xs'] and y==-arc['z']
            group=market if (x,y)==(m['x'],-m['z']) else legacy if side_street else p
            house(group,x,y,11.2,12,random.randint(2,4),simple=abs(x)>46 or y>55)
    legacy.finish('LegacyHouses',blocks)
    crossings.market(market,blocks,'Market')
    for x in range(-84,85,12):
        house(p,x,83,11,18,random.randint(2,5),simple=True)
    for x,y in [(-69,58),(14,68),(68,22),(-18,92)]:
        p.tube((x,y,0),(x,y,34),2.6,1.52,'Brick',18)
        for z in [18,25,30,33]:
            r=2.79-z*.032
            p.tube((x,y,z),(x,y,z+.36),r,r,'Eaves',18)
    p.finish('Mill district',blocks)



def deck(p):
    p.box((0,-60,-.451),(12.5,36,.9),'Road')

def bridge(p):
    for s in [-1,1]:
        x=s*5.9
        p.box((x,-60,.14),(.93,36,.44),'Mortar')
        for j in range(9):
            y=-42-j*4.5
            z=4.4+2.8*math.sin(j*math.pi/8)
            p.box((x,y,z/2),(.33,.34,z),'Steel')
            p.box((x,y,1),(.57,.63,.75),iron)
            if j:
                last=4.4+2.8*math.sin((j-1)*math.pi/8)
                p.rod([(x,y,z),(x,y+4.5,last)],.31,'Steel',6)
                p.rod([(x,y,z if j%2 else .35),(x,y+4.5,.35 if j%2 else last)],.186,'Steel',5)
                p.rod([(x,y,1.5),(x,y+4.5,1.5)],.098,iron)
                p.rod([(x,y,z-.9),(-x,y+4.5,last-.9)],.085,iron)
            if s>0:
                p.box((0,y,z), (12,.35,.36),'Steel')
    for x in [-.79,.79]:
        p.box((x,-6,0.021),(.094,144,.034),iron)
        p.box((x+.022,-6,.044),(.061,144,.014),stone)

def lines(p,x,ys):
    for i,y in enumerate(ys):
        p.tube((x,y,0),(x,y,6.7),.14,.09,wood,7)
        p.box((x,y,6.34),(2.04,.18,.14),wood)
        for j in [-.86,0,.86]:
            p.box((x+j,y,6.54),(.14,.14,.27),'Bone')
            if i:
                points=[(x+j,y+(ys[i-1]-y)*t/6,6.6-.86*math.sin(t*math.pi/6)) for t in range(7)]
                p.rod(points,.026,iron,4)
        p.rod([(x,y,4.55),(x+1,y,5.18),(x+1.62,y,5.18)],.068,iron,5)
        p.tube((x+1.56,y,5.19),(x+1.56,y,4.89),.09,.44,iron,9)
        p.oval((x+1.56,y,4.88),(.235,.235,.26),'Paper',7,4)

def streets():
    quay=collection('Suzhou Creek')
    p=Part()
    p.box((0,51,-1.28),(220,188,2.56),'Road')
    p.box((0,-128,-1.28),(220,104,2.56),'Road')
    p.box((0,-60,-2.32),(570,38,1.1),'Water')
    legacy=Part()
    for x in range(-100,101,4):
        if abs(x)<7: continue
        barrier=legacy if crossings.in_approach(x,2.1) else p
        barrier.box((x,-42.8,-.8),(3.95,1,2.14),'Soot')
        barrier.box((x,-42.8,.35),(3.94,1.24,.24),'Mortar')
        barrier.box((x,-42.83,.71),(.52,.54,1.34),stone)
        if x not in [-48,-24,-8,32,100]:
            rail=legacy if crossings.in_approach(x+2,2.4) else p
            rail.box((x+2,-42.8,1.18),(4,.12,.11),iron)
    for x in [-48,-24,34]:
        for j in range(20):
            p.box((x,-43.5-j*.46,-.48),(5.78,.43,.42),wood)
        for side in [-2.6,2.6]:
            for y in [-44,-48,-52]:
                p.tube((x+side,y,-2.6),(x+side,y,.34),.24,.22,'Bark')
    for a,b,c in [(-35,-49,1),(-19,-58,.8),(22,-48,1.13),(51,-63,.75)]:
        riverfront.boat(api,p,a,b,c)
    deck(p)
    p.finish('Creek and steel bridge',quay)
    p=Part()
    riverfront.boat(api,p,-55,-66,.73)
    p.finish('Ferry',quay)
    p=Part()
    bridge(p)
    p.finish('Bridge uprights',quay)
    p=Part()
    for x in [-13,13,-41,41]:
        for y,d in [(-19,22),(15,18),(46,23)]:
            p.box((x,y,.035),(13.34,d,.28),'Paving')
            for s in [-1,1]:
                for k in range(d//2):
                    p.box((x+s*6.68,y-d/2+1+k*2,.089),(.31,1.95,.31),'Mortar')
        lines(p,x-6.15,[-31,-11,8.9,34.5 if x==13 else 32,54])
    trees=Part()
    for s in [-1,1]:
        for x in [13,39,52]:
            for y in [-32,-10,6,34]:
                if x==39 and y==6 and s<0: continue
                tx=s*x+choice([-4,4])
                obstructs=((y<=-30 and crossings.in_approach(tx,1)) or
                           (y==-10 and 50<tx<60) or (y==6 and tx>30))
                streetscape.plane_tree(legacy if obstructs else trees,tx,y)
        for x in range(9,75,12):
            streetscape.plane_tree(legacy if crossings.in_approach(s*x,1) else trees,s*x,-40)
    legacy.finish('LegacyBank',quay)
    trees.finish("Plane trees",quay)
    for lane in [-26,0,26]:
        for j in range(86):
            y=uniform(-35,65)
            x=lane+choice([-1,1])*uniform(3.4,6.1)
            p.box((x,y,.073),(uniform(.12,.46),uniform(.14,.37),uniform(.08,.31)),
                  choice(['Soot','Mortar','Rust','Brick']), (uniform(-.31,.31),.17,uniform(0,3)))
    stacks=[]
    for _ in range(43):
        x,y=choice([-1,1])*uniform(9,53),choice([-38,-36,1,29])+uniform(-1.6,1.6)
        if abs(abs(x)-26)<6: continue
        if abs(x)<20 and y>-34: continue
        if any((x-cx)**2+(y-cy)**2<1.8 for cx,cy in stacks): continue
        stacks.append((x,y))
        riverfront.freight(p,x,y,0,uniform(.73,1.08))
    landmarks.tram(api,p)
    p.finish('Tram junction and sidewalks',quay)

def damaged_corner(p,x,y):
    # A ruined street corner, open to the sky with cut floorboards and irregular courses.
    for j in range(17):
        xx=x+j*.57
        n=round(3+10*math.exp(-j*.21)+uniform(-1.2,1))
        for k in range(n):
            p.box((xx,y,.34+k*.54),(.56,.57,.53),choice(['Soot','Brick','Mortar']))
        if j%4==0:
            p.box((xx,y,n*.28),(.22,.62,n*.56+.75),'Mortar')
    for k in range(14):
        p.box((x,y+k*.5,2.7),(.49,.5,5.4+uniform(-1,1)),'Soot')
    for j in range(7):
        p.box((x+uniform(1.4,8.7),y+uniform(.5,4),.54),(.26,4.8,.27),wood,(.17,.12,uniform(.1,2)))
    for _ in range(110):
        p.box((x+uniform(-.1,9),y+uniform(-1,3),uniform(.22,.67)),(.62,.49,.56),choice(['Soot','Mortar','Rust']),
              (uniform(-.6,.6),uniform(-.6,.6),uniform(0,3)))

def ruins():
    rubble=collection('Shells and fragments')
    p=Part()
    for x,y in [(-18,58),(9,56),(-52,29)]:
        damaged_corner(p,x,y)
    p.finish('Open ruins',rubble)
    # One removable street-front per lane. The run-time animates the bricks separately.
    for lane,x in enumerate([-19.3,6.8,19.3]):
        q=Part()
        for j in [-2.65,2.65]:
            q.box((x,-3+j,1.97),(.98,.87,3.92),'Brick')
            q.box((x,-3+j,.4),(1.23,1.17,.76),'Mortar')
        q.box((x,-3,3.87),(1.01,6.16,1.34),'Brick')
        q.box((x,-3,4.53),(1.22,6.57,.31),stone)
        for j in [-1,1]:
            q.box((x+j*.38,-3,4.86),(.98,6.8,.19),'Tile',(0,.45*j,0))
        for s in (-1,1):
            xx=x+s*.535
            q.box((xx,-3,3.91),(.17,2.84,.96),'Soot')
            q.box((xx+s*.098,-3,3.91),(.071,2.63,.81),'Granite')
            for zz in (3.53,4.29):
                q.box((xx+s*.14,-3,zz),(.082,2.66,.073),'Mortar')
            letters(q,['民安里','景華里','永康里'][lane],x+s*.69,-3,3.93,1.93,'Ink',True,s<0)
        for k in range(24):
            q.tube((x-.76,-6.24+.279*k,4.71),(x,-6.24+.279*k,5.097),.072,.071,'Eaves',6)
            q.tube((x+.76,-6.24+.279*k,4.71),(x,-6.24+.279*k,5.097),.072,.071,'Eaves',6)
        q.finish('Arch'+str(lane),rubble)

def details():
    p=Part()
    # Fire escapes, barred windows, period enamel boards and hand carts.
    for x in [-13,13]:
        for y,h in [(-22,2),(15,3),(43,2)]:
            f=y-(7.5 if h==3 else 7)
            for side in [-1,1]:
                xx=x+side*5.63
                p.tube((xx,f+.39,.25),(xx,f+.39,h*3.22+.34),.087,.087,iron,6)
                for i in range(1,h):
                    z=i*3.22+1.03
                    p.box((xx+side*.38,y,z),(.93,4.5,.18),'Mortar')
                    p.box((xx+side*.86,y,z+.92),(.064,4.51,.09),iron)
                    for j in range(-5,6):
                        p.box((xx+side*.86,y+j*.444,z+.47),(.067,.07,.94),iron)
                p.box((xx+side*.53,f+2.5,3.66),(1.22,.17,3.62),'Red' if x<0 else 'Tea')
                for j in [-1,1]:
                    p.box((xx+side*.53,f+2.5,3.66+j*1.77),(1.4,.34,.14),'Ochre')
                for j,ch in enumerate('大旅社' if y==43 else '綢緞莊' if x<0 else '茶葉店'):
                    letters(p,ch,xx+side*.53,f+2.4,4.69-j*1.03,.81)
                    letters(p,ch,xx+side*.53,f+2.6,4.69-j*1.03,.81,reverse=True)
    for x,y in [(-32.1,-19),(31.9,-8),(18.3,3),(-6.75,45),(-17,-35)]:
        streetscape.handcart(p,x,y)
    streetscape.rubble(p)
    for x,y in [(-13,68),(40,59)]:
        p.tube((x,y,18),(x,y,24),3.8,3.8,'Rust',18)
        p.tube((x,y,24),(x,y,25.42),4.2,.1,'Eaves',18)
        for h in [18,20,23.6]:
            p.tube((x,y,h),(x,y,h+.32),3.95,3.95,'Shade',18)
        for i in range(4):
            a=math.pi*.5*i
            dx,dy=math.sin(a),math.cos(a)
            p.tube((x+4*dx,y+4*dy,0),(x+3*dx,y+3*dy,18),.65,.53,'Mortar',8)
            for h in [6,12]:
                p.rod([(x+3.6*dx,y+3.6*dy,h),(x+3.6*dy,y-3.6*dx,h+5)],.22,iron)
    # Warehouse roof with curtain parapets, a stair head and rainwater pipes.
    for s in [-1,1]:
        p.box((-47+s*11.66,9,21),(.44,33,.89),stone)
        p.box((-47,9+s*16.23,21),(23,.51,.91),stone)
    for j in [-3,3,5]:
        p.tube((-34.44,8+j*2.68,0),(-34.44,8+j*2.68,20),.12,.12,iron,8)
    for j in [-3,0,3]:
        p.box((-47+j,9,21.43),(1.8,4,.92),glass)
        p.box((-47+j,9,21.98),(2.2,4.32,.23),iron)
    p.finish('Signs balconies water towers and carts', collection('Street details'))


def save():
    scene=bpy.context.scene
    sun=bpy.data.objects.new('West light',bpy.data.lights.new('Warm','SUN'))
    scene.collection.objects.link(sun)
    sun.data.energy=3.6
    sun.data.color=(1,.83,.61)
    sun.rotation_euler=(.49,-.58,-.22)
    scene.world=bpy.data.worlds.new('River haze')
    scene.world.color=(.54,.65,.71)
    cam=bpy.data.objects.new('Overview',bpy.data.cameras.new('Overview'))
    scene.collection.objects.link(cam)
    cam.location=(20,-91,73)
    cam.rotation_euler=(Vector((0,0,3))-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.data.lens=30
    scene.camera=cam
    bpy.data.fonts.remove(font)
    bpy.context.preferences.filepaths.save_version=0
    project=Path(os.environ.get('SHANGHAI_PROJECT',HERE/'Suzhou-Creek.blend'))
    out=Path(os.environ.get('SHANGHAI_OUT',ROOT/'dist'/'shanghai-review'))
    out.mkdir(parents=True,exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(out/'raw.glb'),export_format='GLB',export_image_format='JPEG',
                             export_vertex_color="ACTIVE",export_jpeg_quality=88,export_yup=True,export_cameras=False,export_lights=False)
    # The runtime selects branches in one GLB. Save a clean, inspectable
    # native composition without overlapping the alternate building variants.
    active=os.environ.get('SHANGHAI_LAYOUT')=='conquest'
    if active:
        cam.location=(-86,-198,173)
        cam.rotation_euler=(Vector((0,-56,0))-cam.location).to_track_quat('-Z','Y').to_euler()
        cam.data.lens=25
    for obj in scene.objects:
        variant=obj.name.startswith('GEO-Conquest')
        classic=obj.name.startswith(('GEO-Legacy','GEO-Shell','GEO-Power','GEO-Mill0','GEO-Mill1'))
        if variant or classic:
            obj.hide_render=classic if active else variant
            obj.hide_set(obj.hide_render)
        if active and obj.name=='GEO-Convoy':
            obj.hide_render=True
            obj.hide_set(True)
        if active and obj.name in ('GEO-Ferry','GEO-Steamer1','GEO-Steamer2'):
            obj.location.x={'GEO-Ferry':21,'GEO-Steamer1':-4,'GEO-Steamer2':4}[obj.name]
    if active:
        stall=bpy.data.objects['GEO-Stall']
        for offset in [(7,0,0),(-104,-11,0)]:
            copy=stall.copy()
            copy.location=offset
            stall.users_collection[0].objects.link(copy)
    bpy.ops.wm.save_as_mainfile(filepath=str(project),compress=True)

if __name__=='__main__':
    api=SimpleNamespace(**globals())
    build_blocks()
    streets()
    ruins()
    details()
    shopfronts.build(api)
    riverfront.build(api)
    streetscape.avenue(api)
    streetscape.skyline(api)
    bazaar.build(api)
    south.build(api)
    crossings.build(api)
    patina.shade_corners()
    save()
