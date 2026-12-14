"""Grass-topped banks and layered hawthorn along the two farm lanes, in game metres."""
import math
import random

import numpy as np
from PIL import Image, ImageDraw
import trimesh

from hawthorn import branch_pixels
from landscape import EXTENT_X, EXTENT_Z, LANES, height

# Lane, world X limits, side towards +Z/-Z, bank relief, hedge height above the crest.
# The short inner runs keep a view of the mill and the arch between the higher outer runs.
BANKS = (
    (1,-72,-53, 1,2.30,2.38), (1,-38,-19,-1,1.52,2.20),
    (1,-27,-13, 1,.93,.76),   (1, -8, 13,-1,1.45,1.28),
    (1, 17, 28, 1,1.10,1.10), (1, 29, 39,-1,2.16,2.18),
    (1, 55, 70, 1,2.12,1.80), (2,-71,-55,-1,2.12,2.12),
    (2,-38,-22,-1,1.12,.79),  (2,-28,-12, 1,2.23,2.14),
    (2, 12, 28, 1,1.12,1.15), (2, 23, 38,-1,2.28,2.35),
    (2, 54, 71, 1,1.47,1.32),
)


def ridge_mesh(centre, normal, width, base, relief, section, rng):
    """Loft an asymmetric section along the spine. Close the underside for the height bake."""
    ribs, colors = [], []
    for lateral, vertical, color in section:
        points = centre + normal*(width*lateral)[:,None]
        y = height(points[:,0],points[:,1])+base+relief*vertical
        ribs.append(np.column_stack((points[:,0],y,points[:,1])))
        shade = np.array([rng.uniform(.92,1.06) for _ in y])
        rgb = np.asarray(color)/255
        colors.append(255*((rgb+.055)/1.055)**2.4 * shade[:,None])
    vertices = np.stack(ribs,axis=1).reshape(-1,3)
    count = len(section)
    faces = []
    for i in range(len(centre)-1):
        for j in range(count):
            a = i*count+j
            b = i*count+(j+1)%count
            faces.extend(((a,b,a+count),(b,b+count,a+count)))
    end = len(vertices)-count
    for j in range(1,count-1):
        faces.extend(((0,j+1,j),(end,end+j,end+j+1)))
    mesh = trimesh.Trimesh(vertices=vertices,faces=faces,process=False)
    mesh.visual.vertex_colors = np.clip(np.stack(colors,axis=1).reshape(-1,3),0,255).astype('u1')
    return mesh


TURF = ((-1,0,(137,149,82)),(-.78,.24,(141,135,82)),(-.48,.78,(151,133,79)),
        (-.21,.94,(142,153,78)),(.11,1,(158,166,87)),(.42,.80,(135,149,71)),
        (.73,.36,(125,135,73)),(1,0,(128,145,78)))
FOLIAGE = ((-.85,0,(76,97,51)),(-1,.32,(84,111,53)),(-.64,.73,(99,127,61)),
           (-.16,1,(119,142,65)),(.36,.89,(108,131,56)),(.91,.54,(92,115,56)),
           (1,.15,(77,101,52)),(.71,0,(69,89,48)))


def margin_grasses(centre,normal,tangent,width,crest,rng):
    points,faces,colors = [],[],[]
    lateral,vertical,_ = zip(*TURF)
    for i in range(1,len(centre)-1):
        for side in (-1,1):
            for _ in range(4):
                offset = side*rng.uniform(.50,1.10)
                root = centre[i]+offset*width[i]*normal[i]+rng.uniform(-.25,.25)*tangent[i]
                floor = float(height(*root))+max(0,crest[i]*np.interp(offset,lateral,vertical)-.11)-.055
                for _ in range(6):
                    angle = rng.uniform(-math.pi,math.pi)
                    aim = np.array((math.cos(angle),math.sin(angle)))
                    wing = np.array((-aim[1],aim[0]))*rng.uniform(.020,.049)
                    toe = root+rng.uniform(.015,.17)*aim
                    tip = toe+aim*rng.uniform(.065,.25)
                    blade = rng.uniform(.18,.44)
                    # A folded V catches the hill light from both directions.
                    blade_points = [(toe-wing*.8,floor),(toe+wing*.8,floor),(toe+aim*.07,floor+.13),
                                    (tip,floor+blade)]
                    a = len(points)
                    points.extend((x,y,z) for (x,z),y in blade_points)
                    faces.extend(((a,a+2,a+3),(a+3,a+2,a+1)))
                    tone = rng.choice(((46,62,16),(58,76,21),(70,88,26)))
                    colors.extend([tone,tone,tone,tuple(v+14 for v in tone)])
    mesh = trimesh.Trimesh(vertices=points,faces=faces,process=False)
    mesh.visual.vertex_colors = np.array(colors,dtype='u1')
    return mesh


def build_field_edges(surface, texture, scale):
    occupancy = Image.new('L',texture.size)
    footprint = ImageDraw.Draw(occupancy)
    paint = ImageDraw.Draw(texture)
    ridges, cards, card_uv, card_faces = [], [], [], []
    for index,(lane,left,right,side,bank_h,hedge_h) in enumerate(BANKS):
        rng = random.Random(3287+index)
        _, road = LANES[lane]
        tangent = np.gradient(road,axis=0)
        normal = tangent[:,::-1]*[-1,1]/np.linalg.norm(tangent,axis=1)[:,None]
        roadside = road+side*normal*(8.2+.4*np.sin(.12*road[:,0]+index))[:,None]
        # Interpolate on the monotone part of the bend, away from the two staging courts.
        keep = (road[:,0] > -77) & (road[:,0] < 77)
        xs = np.linspace(left,right,math.ceil((right-left)/.8)+1)
        zs = np.interp(xs,roadside[keep,0],roadside[keep,1])+.22*np.sin(xs*.43+index)
        centre = np.column_stack((xs,zs))
        tangent = np.gradient(centre,axis=0)
        tangent /= np.linalg.norm(tangent,axis=1)[:,None]
        normal = tangent[:,::-1]*[-1,1]
        distance = np.r_[0,np.cumsum(np.linalg.norm(np.diff(centre,axis=0),axis=1))]
        taper = np.clip(np.minimum(distance,distance[-1]-distance)/3.2,0,1)
        width = (.55+.45*taper)*(2.35+.35*np.cos(.36*xs+index))
        crest = (.16+.84*taper)*bank_h*(.87+.13*np.sin(xs*.34+index))
        leaves = taper*hedge_h*(.78+.27*np.sin(xs*.43+index)+.12*np.cos(xs*.86))
        shoulder = ridge_mesh(centre,normal,width,-.11,crest,TURF,rng)
        thicket = ridge_mesh(centre,normal,width*.36,crest*.67-.07,leaves*.73+.12*taper,FOLIAGE,rng)
        low_bank=bank_h<=1.2
        surface.rasterise(shoulder.vertices,shoulder.faces,drive_surface=low_bank)
        surface.rasterise(thicket.vertices,thicket.faces,blocks_drive=not low_bank)
        ridges.extend((shoulder,thicket))
        ridges.append(margin_grasses(centre,normal,tangent,width,crest,random.Random(4562+index)))
        edges = np.vstack((centre+normal*width[:,None],(centre-normal*width[:,None])[::-1]))
        def pixels(points):
            return [(round((x+EXTENT_X)*scale),round((z+EXTENT_Z)*scale)) for x,z in points]
        footprint.polygon(pixels(edges),fill=255)
        paint.polygon(pixels(edges+[.40,.32]),fill='#83934f')

        for i in range(1,len(xs)-1):
            if taper[i]<.24:
                continue
            # Upright leaders break the skyline; trailing boughs hang across the exposed shoulder.
            for hand,layer in ((-1,'outer'),(1,'outer'),(-1,'leader'),(1,'leader'),(0,'leader'),
                               (-1,'trailing'),(1,'trailing')):
                leader = layer=='leader'
                along = tangent[i]*rng.uniform(-.6,.6)
                base = centre[i]+along+normal[i]*hand*width[i]*(.21 if leader else .31)
                reach = normal[i]*hand*width[i]*rng.uniform(.32,.54)+tangent[i]*rng.uniform(-.65,.65)
                angle = rng.uniform(-.83,.83) if hand else rng.uniform(0,math.pi)
                across = (math.cos(angle)*tangent[i]+math.sin(angle)*normal[i])*rng.uniform(.62,1.06)
                rise = leaves[i]*rng.uniform(.90,1.23) if leader else leaves[i]*rng.uniform(.60,.94)
                root = float(height(*base))+crest[i]*(.81 if leader else .57)-.11
                if layer=='trailing':
                    root += .50*crest[i]+.48*leaves[i]
                    rise = -rng.uniform(.40,.64)*(leaves[i]+crest[i])
                    reach += normal[i]*hand*.25
                start = len(cards)
                tile = rng.randrange(4)
                for v in (0,.5,1):
                    mid = base+reach*v
                    for u in (0,.5,1):
                        edge = 2*u-1
                        x,z = mid+across*edge
                        y = root + rise*v + .20*math.sin(math.pi*v) - .18*v*edge**2
                        cards.append((x,y,z))
                        card_uv.append(((tile%2+u)/2,(tile//2+v)/2))
                for k in (0,1,3,4):
                    a = start+k
                    card_faces.extend(((a,a+1,a+3),(a+1,a+4,a+3)))
    rgba = np.flipud(branch_pixels()).copy()
    rgba[:,:,:3] *= [1.24,1.26,1.12]
    atlas = Image.fromarray(np.clip(rgba*255,0,255).astype('u1'))
    atlas.format = 'PNG'
    material = trimesh.visual.material.PBRMaterial(name='Summer hawthorn sprays',baseColorTexture=atlas,
        doubleSided=True,alphaMode='MASK',alphaCutoff=.4,metallicFactor=0,roughnessFactor=1)
    sprays = trimesh.Trimesh(vertices=cards,faces=card_faces,process=False,
        visual=trimesh.visual.TextureVisuals(uv=card_uv,material=material))
    banks = trimesh.util.concatenate(ridges)
    colors = banks.visual.vertex_colors.copy()
    # Use a matte material for the coloured turf and shaded interior of the hedge.
    # A primitive with vertex colours alone defaults to metallic in glTF.
    tile = Image.new('RGB',(128,128),(240,242,231))
    brush = ImageDraw.Draw(tile)
    flecks = random.Random(791)
    for _ in range(470):
        x,z = flecks.randrange(128),flecks.randrange(128)
        ink = flecks.choice(('#c6c9b9','#dbddca','#faf9e9'))
        brush.line([(x,z),(x+flecks.randrange(1,5),z-2)],fill=ink,width=1)
    tile.format = 'JPEG'
    turf = trimesh.visual.material.PBRMaterial(name='Summer turf and undergrowth',baseColorTexture=tile,
        baseColorFactor=[255,255,255,255],metallicFactor=0,roughnessFactor=1)
    xyz = banks.vertices
    banks.visual = trimesh.visual.TextureVisuals(uv=np.column_stack((xyz[:,0]*.44,
        xyz[:,2]*.44+xyz[:,1]*.32)),material=turf)
    banks.visual.vertex_attributes['color'] = colors
    return banks,sprays,occupancy
