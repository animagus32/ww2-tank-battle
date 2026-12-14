"""Build planted banks from a surveyed crest and a longitudinal earth and leaf profile."""
import math
import random

import bpy
import numpy as np

from airfield_banks import rounded_stations
from airfield_hedges import roadside_hedge
from geometry import MATERIALS, Part, mat


def margin_plants(part, rng, x, y, z, size):
    for _ in range(rng.randint(5,9)):
        angle = rng.uniform(0,math.tau)
        dx,dy = math.cos(angle),math.sin(angle)
        h = size*rng.uniform(.5,1.3)
        w = rng.uniform(.014,.032)
        bx,by = x+.045*dx,y+.045*dy
        part.shape([(bx-dy*w,by+dx*w,z),(bx+dy*w,by-dx*w,z),
                    (bx+.25*h*dx,by+.25*h*dy,z+.68*h),(bx+.76*h*dx,by+.76*h*dy,z+h)],
                   [(0,1,2),(0,2,3)],rng.choice(('Grass','Fern','Leaf olive','Dry seed')))


def bank_materials(ballast):
    turf = 'Cinder and turf' if ballast else 'Orchard turf'
    if turf in MATERIALS:
        return
    mat(turf,'ffffff',.96)
    # Paint the slope in its own coordinates. The toe takes the orchard grass colour
    # while irregular patches on the steeper face expose earth and pale stone chips.
    width,height = 512,256
    v,t = np.mgrid[:height,:width]/np.array([height,width])[:,None,None]
    u = 2*v-1
    rng = np.random.default_rng(629)
    fold = np.sin(math.tau*(2*t+.29*v))
    bare = np.exp(-((abs(u)-.55-.11*fold)/.24)**2)
    bare *= np.clip(.46+.38*fold+.28*np.cos(math.tau*(3*t-1.4*v)),0,1)
    mottle = (4.1*np.cos(math.tau*(3*t+v)) + 2.8*np.sin(math.tau*(7*t+2*v))
              + 2.7*rng.normal(size=(height,width)))
    rgb = np.array((114,124,76))+bare[:,:,None]*[28,-10,-2]+mottle[:,:,None]
    for _ in range(2600):
        x,y = rng.integers(width),rng.integers(height)
        n = rng.integers(2,6)
        rows = np.clip(y-np.arange(n)//2,0,height-1)
        rgb[rows,(x+np.arange(n))%width] += rng.uniform(-13,15)
    if ballast:
        # The shoulder facing the track carries an irregular band of grey cinders.
        # Both outer toes fade back into the surrounding meadow.
        seam = .45+.13*fold+.07*np.sin(math.tau*(8*t+v))
        weight = np.exp(-((u-seam)/.40)**2)*.95
        grit = rng.normal(0,13,size=(height,width))
        gravel = np.array((101,96,83))+(mottle+grit)[:,:,None]
        rgb = rgb*(1-weight[:,:,None])+gravel*weight[:,:,None]
    rgba = np.ones((height,width,4),dtype='f')
    rgba[:,:,:3] = np.clip(rgb/255,0,1)
    label = 'Cinder shoulder and grass' if ballast else 'Orchard turf and worn limestone soil'
    image = bpy.data.images.new(label,width=width,height=height)
    image.pixels.foreach_set(rgba.ravel())
    image.pack()
    tree = MATERIALS[turf].node_tree
    pigment = tree.nodes.new('ShaderNodeTexImage')
    pigment.image = image
    tree.links.new(pigment.outputs['Color'],tree.nodes['Principled BSDF'].inputs['Base Color'])
    # Behind the cutout sprays, use the same leaves over an opaque shaded background.
    if 'Orchard hedge interior' in MATERIALS:
        return
    mat('Orchard hedge interior','ffffff',.96)
    interior = MATERIALS['Orchard hedge interior']
    tex = interior.node_tree.nodes.new('ShaderNodeTexImage')
    atlas = MATERIALS['Airfield hawthorn sprays'].node_tree
    tex.image = next(n.image for n in atlas.nodes if n.type=='TEX_IMAGE')
    interior.node_tree.links.new(tex.outputs['Color'],interior.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
    interior['tile_size'] = 2.0


def planted_bank(coll, name, line, profile, elevation, *, wall_edge=None, ballast_side=0):
    """Return the earth and dense hedge meshes for the calling map's surface bake."""
    stations = rounded_stations(line, spacing=.54)
    length = stations[-1][0]
    fractions,reliefs,heights = zip(*profile)
    rng = random.Random(name)
    bank_rings, core_rings, spine, uvs = [], [], [], []
    margin = Part()
    for i,(along,x,y) in enumerate(stations):
        _,ax,ay = stations[max(0,i-1)]
        _,bx,by = stations[min(len(stations)-1,i+1)]
        span = math.hypot(bx-ax,by-ay)
        nx,ny = (ay-by)/span,(bx-ax)/span
        f = along/length
        rise = np.interp(f,fractions,reliefs)
        leaf = np.interp(f,fractions,heights)
        end = min(1,along/2.1,(length-along)/2.4)
        width = (.67+1.18*end)*(1+.09*math.sin(along*1.13))
        crest = elevation(x,y)+rise
        spine.append((along,x,y,nx,ny,width,crest))

        def point(u):
            shoulder = width*(1.28 if ballast_side and u*ballast_side>0 else 1)
            px,py = x+nx*shoulder*u,y+ny*shoulder*u
            # The foot of the slope butts up to the inside of the masonry.
            if wall_edge:
                wall_y,inward = wall_edge
                py = wall_y+inward*max(.18,inward*(py-wall_y))
            h = rise*(1-u*u)**1.55
            return px,py,elevation(px,py)+h-.15*u*u

        across = np.linspace(1,-1,13)
        section = [point(u) for u in across]
        bank_rings.append(section+[(px,py,pz-.23) for px,py,pz in (section[-1],section[0])])
        repeat = along/12 if ballast_side else f
        uvs.extend((repeat,(u*(ballast_side or 1)+1)/2) for u in (*across,-1,1))

        # A narrow heart of dense growth contributes to sight and contact. The outlying
        # leaf cards remain porous, especially at the low, tapered ends of each run.
        radius = .025+end*(.23+.14*leaf)
        core = []
        for lateral,up in ((.76,-.15),(1,.13),(.64,.43),(.06,.62),(-.54,.49),(-.94,.16),(-.76,-.15)):
            shift = lateral*radius+.10*end*math.sin(along*1.63)
            core.append((x+nx*shift,y+ny*shift,crest+leaf*up-.13))
        core_rings.append(core)
        for side in (-1,1):
            cinder_face = side==ballast_side
            # Ballast washes into pockets at the toe. Grass thickens between
            # the pockets and on the field face, where the soil is undisturbed.
            pocket = cinder_face and math.sin(along*.86+.65*math.sin(along*.4))>-.25
            tufts = 1 if pocket else 4
            for _ in range(tufts):
                px,py,pz = point(side*rng.uniform(.42,.94))
                margin_plants(margin,rng,px,py,pz-.045,rng.uniform(.16,.39))
            if pocket and end>.35:
                for _ in range(rng.randint(4,8)):
                    px,py,pz = point(side*rng.uniform(.46,.91))
                    r = rng.uniform(.055,.14)
                    margin.oval((px,py,pz-.018),(r,1.2*r,.48*r),
                                rng.choice(('Grey stone','Dark stone','Rust steel')),6,2)
            if end>.6 and rng.random()<.32:
                px,py,pz = point(side*rng.uniform(.60,.86))
                r = rng.uniform(.09,.21)
                chips = ('Dark stone','Grey stone') if cinder_face else ('Grey stone','Pale stone')
                margin.oval((px,py,pz-.05),(1.35*r,.85*r,.62*r),rng.choice(chips),7,3)

    leaf_profile = [(max(.035,min(.965,f)),h) for f,_,h in profile]
    roadside_hedge(coll,name,spine,leaf_profile,trailing=True)
    bank_materials(bool(ballast_side))
    turf = Part()
    turf.rings(bank_rings,'Cinder and turf' if ballast_side else 'Orchard turf',True)
    obj = turf.finish(name+' grass bank',coll)
    uv = obj.data.uv_layers.new(name='Along and across the bank')
    uv.data.foreach_set('uv',[value for loop in obj.data.loops for value in uvs[loop.vertex_index]])
    heart = Part()
    heart.rings(core_rings,'Orchard hedge interior',True)
    hedge = heart.finish(name+' hawthorn heart',coll)
    margin.finish(name+' verge grasses and stones' if ballast_side else name+' verge grasses and limestone',coll)
    return obj,hedge
