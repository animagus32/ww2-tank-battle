"""Grass shoulders and raised field boundaries for the airfield driving scene."""
import math
import random
from dataclasses import dataclass

import numpy as np

from airfield_hedges import roadside_hedge
from geometry import Part

PAINT_EXTENT = (416, 272)


@dataclass(frozen=True)
class FieldBank:
    name: str
    points: tuple
    height: float
    width: float  # half-width across the slope
    thickets: tuple  # planted intervals along the crest, from 0 to 1
    trees: tuple
    hedge_profile: tuple = ()  # fraction along the bank and canopy height above the crest in metres


# X east, Y north in Blender. Each break is a real opening between separate landforms.
BANKS = (
    FieldBank('West taxi meadow', ((-158,38),(-149,31),(-138,27),(-129,26)), 2.9,5.4, ((.18,.58),(.68,.88)), (.35,.44)),
    FieldBank('J apron shoulder', ((-85,22),(-75,23),(-63,25),(-52,24),(-44,21)), 2.35,4.1, ((.12,.42),(.66,.90)), (.28,)),
    FieldBank('T2 apron shoulder', ((31,21),(42,22),(54,25),(63,24),(74,21)), 2.9,4.8, ((.32,.75),), (.46,.60)),
    FieldBank('East taxi meadow', ((108,43),(117,38),(126,30),(136,27)), 3.35,5.7, ((.12,.36),(.49,.85)), (.62,)),
    FieldBank('West strip knoll', ((-139,-25),(-127,-24),(-118,-27),(-111,-35)), 3.15,4.8, ((.29,.79),), (.57,.70)),
    FieldBank('West strip fold', ((-90,-23),(-76,-23),(-67,-26),(-61,-29)), 2.85,4.3, ((.12,.46),(.65,.84)), (.31,)),
    FieldBank('Strip orchard remnant', ((-56,-27),(-49,-24),(-43,-24),(-38,-26)), 3.3,5.0, ((.10,.35),(.48,.87)), (.56,.67)),
    FieldBank('Short apron-facing rise', ((-13,-34),(-8,-28),(-1,-27),(6,-28)), 1.85,3.8, ((.33,.70),), ()),
    FieldBank('Eastern strip shoulder', ((45,-28),(55,-24),(68,-24),(79,-28),(86,-27)), 2.7,4.6, ((.18,.47),(.66,.89)), (.76,)),
    FieldBank('Threshold meadow', ((112,-36),(120,-29),(134,-25),(144,-27)), 3.25,5.2, ((.23,.78),), (.32,.40)),
    # The taller faces alternate with open pieces of lane and the three dispersal entrances.
    FieldBank('West inner bend', ((-79,-32),(-70,-37),(-60,-42),(-51,-48),(-41,-52)), 3.75,5.7, ((.13,.48),(.57,.90)), (.31,.73),
              ((.08,.52),(.21,2.35),(.34,2.75),(.48,1.48),(.63,1.85),(.76,2.82),(.89,1.66),(.94,.48))),
    FieldBank('West outer bend', ((-69,-59),(-62,-64),(-52,-69),(-42,-75)), 2.6,4.9, ((.32,.75),), (.59,)),
    FieldBank('South inner bend', ((-28,-55),(-18,-59),(-5,-61),(4,-59),(12,-55)), 3.45,5.6, ((.12,.48),(.65,.85)), (.24,.37),
              ((.09,.56),(.18,1.79),(.31,2.58),(.44,2.37),(.55,1.24),(.71,1.62),(.82,1.95),(.91,.46))),
    FieldBank('Outer meadow rise', ((-9,-85),(1,-82),(14,-81),(24,-80)), 2.25,4.7, ((.28,.65),), ()),
    FieldBank('East inner bend', ((46,-51),(51,-48),(57,-44),(65,-40),(73,-38)), 3.9,5.8, ((.14,.57),(.70,.89)), (.36,.77),
              ((.07,.48),(.18,1.9),(.34,2.86),(.48,2.16),(.60,1.37),(.74,2.47),(.84,2.18),(.94,.54))),
    FieldBank('East outer bend', ((46,-73),(58,-65),(69,-59),(77,-54)), 2.85,5.0, ((.12,.34),(.50,.85)), (.69,),
              ((.15,.46),(.31,1.54),(.49,1.10),(.64,1.84),(.77,2.10),(.88,.5))),
)


def rounded_stations(knots, spacing=2.1):
    """Round each survey corner, then sample at short, nearly equal intervals."""
    points = [knots[0]]
    for a,b in zip(knots,knots[1:]):
        points.extend([(a[0]+f*(b[0]-a[0]),a[1]+f*(b[1]-a[1])) for f in (.25,.75)])
    points.append(knots[-1])
    stations = [(0,*points[0])]
    for a,b in zip(points,points[1:]):
        dx,dy=b[0]-a[0],b[1]-a[1]
        length=math.hypot(dx,dy)
        steps=math.ceil(length/spacing)
        start=stations[-1][0]
        for j in range(1,steps+1):
            t=j/steps
            stations.append((start+t*length,a[0]+t*dx,a[1]+t*dy))
    return stations


def field_uv(mesh):
    # One plan projection across grass, gravel and slopes keeps the toe of each bank continuous.
    ex,ey = PAINT_EXTENT
    uv = mesh.uv_layers.new(name='Field survey')
    xy = [((v.co.x/ex+1)/2,(v.co.y/ey+1)/2) for v in mesh.vertices]
    uv.data.foreach_set('uv',[v for loop in mesh.loops for v in xy[loop.vertex_index]])


def bank_spine(bank):
    stations=rounded_stations(bank.points)
    length=stations[-1][0]
    phase=random.Random(bank.name).uniform(0,math.tau)
    spine=[]
    for i,(along,x,y) in enumerate(stations):
        _,ax,ay=stations[max(0,i-1)]
        _,bx,by=stations[min(len(stations)-1,i+1)]
        tangent=math.hypot(bx-ax,by-ay)
        nx,ny=(ay-by)/tangent,(bx-ax)/tangent
        end=min(1,along/7.5,(length-along)/8.5)
        taper=end*end*(3-2*end)
        width=bank.width*(.46+.54*taper)*(1+.11*math.sin(along*.28+phase))
        high=bank.height*taper*(.91+.14*math.sin(along*.18+phase))
        spine.append((along,x,y,nx,ny,width,high))
    return spine


def bank_paint_masks(xs,ys,scale):
    """Feather grass onto the road shoulder and expose soil on patches of the steeper face."""
    masks=np.zeros((2,len(ys),len(xs)),dtype=np.uint8)
    for bank in BANKS:
        spine=bank_spine(bank)
        for a,b in zip(spine,spine[1:]):
            along,ax,ay,nx,ny,wa,_=a
            _,bx,by,_,_,wb,_=b
            dx,dy=bx-ax,by-ay
            pad=max(wa,wb)+3
            def bounds(start,stop,origin):
                return slice(math.floor((min(start,stop)-pad-origin)*scale),
                             math.ceil((max(start,stop)+pad-origin)*scale)+1)
            cols,rows=bounds(ax,bx,xs[0]),bounds(ay,by,ys[0])
            x,y=xs[None,cols]-ax,ys[rows,None]-ay
            t=np.clip((x*dx+y*dy)/(dx*dx+dy*dy),0,1)
            width=wa+(wb-wa)*t
            dist=np.hypot(x-t*dx,y-t*dy)
            rough=.28*np.sin(x+ax+.6*(y+ay))+.23*np.sin(.51*(y+ay)-.33*(x+ax))
            grass=np.clip((width+2.1-dist+rough)/2.6,0,1)
            cross=(nx*x+ny*y)/width
            patch=np.clip(np.cos((along+t*(b[0]-along))*.45)+rough,0,1)
            soil=np.clip(1-np.abs(cross-.57)*4.5,0,1)*patch*grass
            for channel,values in enumerate((grass,soil)):
                area=masks[channel,rows,cols]
                np.maximum(area,np.rint(values*255).astype('B'),out=area)
    return masks


def on_section(section, across):
    pos=(across+1)*8
    j=min(15,int(pos))
    t=pos-j
    return tuple(a+(b-a)*t for a,b in zip(section[j],section[j+1]))


def field_boundaries(coll,plant):
    grasses=[]
    for bank in BANKS:
        rng=random.Random(bank.name)
        spine=bank_spine(bank)
        length=spine[-1][0]
        phase=rng.uniform(0,math.tau)
        tree_stations={min(range(len(spine)),key=lambda i:abs(spine[i][0]/length-f)) for f in bank.trees}
        rings=[]
        next_shrub=0
        for i,(along,x,y,nx,ny,width,high) in enumerate(spine):
            f=along/length
            skew=.15*math.sin(along*.15+phase)
            section=[]
            for j in range(17):
                u=(j-8)/8
                profile=max(0,1-u*u)**1.65*(1+skew*u)
                section.append((x+nx*width*u,y+ny*width*u,high*profile-.075))
            # Reverse the cross section so the closed volume has outward-facing normals.
            rings.append(list(reversed(section))+[(section[0][0],section[0][1],-.30),
                                                  (section[-1][0],section[-1][1],-.30)])
            if i in tree_stations:
                size=rng.uniform(1.48,2.06)
                px,py,pz=on_section(section,rng.uniform(-.30,.30))
                plant(rng.choice(('tree_elm','tree_oak')),px,py,max(0,pz-.12),(size,size,size*rng.uniform(.92,1.12)))
            if along>=next_shrub and any(lo<=f<=hi for lo,hi in bank.thickets):
                lean=rng.uniform(-.34,.34)
                for offset in [lean,-lean-.12] if rng.random()<.48 else [lean]:
                    px,py,pz=on_section(section,offset)
                    width_scale=rng.uniform(1.7,2.5)
                    scale=(width_scale,rng.uniform(1.32,1.96),rng.uniform(1.35,2.10))
                    if bank.hedge_profile:
                        scale=tuple(.54*v for v in scale)
                    plant('shrub_hawthorn_a',px,py,max(0,pz-.30),scale)
                next_shrub=along+rng.uniform(1.9,3.4)
            # Root each tuft on the triangulated bank profile, including the bare stretches.
            for _ in range(6):
                px,py,pz=on_section(section,rng.uniform(-.94,.94))
                grasses.append((px,py,max(0,pz-.018),rng.uniform(.27,.64)))
        surface=Part()
        surface.rings(rings,'Airfield turf',True)
        # Only the upper skin interpolates its normals. The buried skirt has a hard edge.
        sides=(len(rings)-1)*len(rings[0])
        surface.smooth=[i<sides and i%len(rings[0])<16 for i in range(len(surface.faces))]
        obj=surface.finish(bank.name,coll)
        field_uv(obj.data)
        if bank.height <= 1.85:
            obj['driveSurface']=True
        else:
            obj['airfieldSolid']=True
        if bank.hedge_profile:
            roadside_hedge(coll,bank.name,spine,bank.hedge_profile)
    return grasses
