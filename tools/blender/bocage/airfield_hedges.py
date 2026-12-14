"""Layered, leaf-bearing hawthorn branches for the denser stretches of the service road."""
from bisect import bisect_right
import math
import random

import bpy
import numpy as np

from geometry import MATERIALS, Part, mat
from hawthorn import branch_pixels


def hawthorn_atlas():
    """Paint four forked sprays in a local RGBA atlas. The cutouts retain holes between twigs."""
    material = mat('Airfield hawthorn sprays','ffffff',.93)
    atlas = branch_pixels()
    height, width = atlas.shape[:2]
    image=bpy.data.images.new('Hawthorn branch sprays',width=width,height=height,alpha=True)
    image.pixels.foreach_set(atlas.ravel())
    image.pack()
    nodes=MATERIALS[material].node_tree
    tex=nodes.nodes.new('ShaderNodeTexImage')
    tex.image=image
    shader=nodes.nodes['Principled BSDF']
    nodes.links.new(tex.outputs['Color'],shader.inputs['Base Color'])
    # An alpha test gives overlapping foliage stable depth and exports as glTF MASK.
    clip=nodes.nodes.new('ShaderNodeMath')
    clip.operation='GREATER_THAN'
    clip.inputs[1].default_value=.34
    nodes.links.new(tex.outputs['Alpha'],clip.inputs[0])
    nodes.links.new(clip.outputs[0],shader.inputs['Alpha'])


def roadside_hedge(coll,name,spine,profile,*,trailing=False):
    leaf='Airfield hawthorn sprays'
    if leaf not in MATERIALS:
        hawthorn_atlas()
        mat('Airfield hawthorn bark','615741',.96)
    rng=random.Random(name+' branches')
    stems,leaves=Part(),Part()
    uvs=[]
    stations=[point[0] for point in spine]
    fractions,heights=zip(*profile)
    layers=((-1,'low'),(1,'low'),(-1,'outer'),(1,'outer'),(0,'leader'))
    if trailing:
        layers+=((-1,'trailing'),(1,'trailing'))
    length=stations[-1]
    along=fractions[0]*length
    while along<=fractions[-1]*length:
        i=bisect_right(stations,along)-1
        a,b=spine[i:i+2]
        t=(along-a[0])/(b[0]-a[0])
        _,x,y,nx,ny,width,bank_height=[v+(w-v)*t for v,w in zip(a,b)]
        normal=np.array([nx,ny,0])
        tangent=np.array([ny,-nx,0])
        up=np.array([0,0,1])
        root=np.array([x,y,bank_height-.18])+normal*(.38*math.sin(along*.23)+rng.uniform(-.25,.25))
        height=np.interp(along/length,fractions,heights)*rng.uniform(.89,1.09)
        spread=min(width*.38,.48+.32*height)
        # Each stool forks into its neighbours. Uncovered wood is visible under the lowest sprays.
        fork=root+tangent*rng.uniform(-.22,.22)+up*height*.31
        stems.tube(root-up*.12,fork,.060,.039,'Airfield hawthorn bark',5)
        for side in (-1,1):
            end=fork+tangent*side*.67+normal*rng.uniform(-.3,.3)+up*height*.39
            stems.tube(fork,end,.039,.013,'Airfield hawthorn bark',5)

        for side,layer in layers:
            # Low lateral boughs arch back down the shoulder. The leader breaks through the top.
            tilt=rng.uniform(-1.1,1.1) if side else rng.uniform(1,2.2)
            lateral=math.cos(tilt)*tangent+math.sin(tilt)*normal
            reach=normal*side*spread*rng.uniform(.94,1.30)+tangent*rng.uniform(-1.12,1.12)
            if layer=='low':
                base,rise,arch=.02,rng.uniform(.34,.54),rng.uniform(.07,.18)
                tile=rng.choice((0,2))
            elif layer=='outer':
                base,rise,arch=rng.uniform(.21,.36),rng.uniform(.46,.68),rng.uniform(.28,.47)
                tile=rng.choice((1,2,3))
            elif layer=='trailing':
                base,rise,arch=rng.uniform(.41,.65),-rng.uniform(.42,.69),.11
                reach=normal*side*spread*.98+tangent*rng.uniform(-.48,.48)
                tile=rng.randrange(4)
            else:
                base,rise,arch=.10,rng.uniform(.89,1.02),.09
                tile=rng.choice((1,3))
            radius=rng.uniform(.82,1.17)*min(1.14,.56+height*.34)
            if trailing:
                radius*=.74
            start=root+tangent*rng.uniform(-.40,.40)+normal*side*rng.uniform(.18,.52)
            mirror=rng.choice((False,True))
            points=[]
            coords=[]
            for v in (0,.33,.67,1):
                centre=start+reach*v+up*height*(base+v*rise+math.sin(v*math.pi)*arch)
                for u in (0,.5,1):
                    edge=2*u-1
                    points.append(centre+lateral*edge*radius+normal*side*(1-edge*edge)*v*.25
                                  -up*edge*edge*.23*v)
                    coords.append(((tile%2+(1-u if mirror else u))/2,(tile//2+v)/2))
            faces=[(j,j+1,j+4,j+3) for j in (0,1,3,4,6,7)]
            leaves.shape(points,faces,leaf,range(len(faces)))
            uvs.extend(coords[index] for face in faces for index in face)
        along+=rng.uniform(.45,.65) if trailing else rng.uniform(.56,.83)

    stems.finish('Hawthorn stems - '+name,coll)
    obj=leaves.finish('Hawthorn hedge - '+name,coll)
    uv=obj.data.uv_layers.new(name='Hawthorn sprays')
    uv.data.foreach_set('uv',[value for pair in uvs for value in pair])
