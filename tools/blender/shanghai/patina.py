"""Bake local occlusion to vertex colors and matching relief into tiled masonry."""
from math import cos, sin, sqrt
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import numpy as np


def relief(material, shader, height, name, gain):
    # Use the same perturbed seams as the pigments so the stone lips line up.
    slopes = [(np.roll(height, 1, axis)-np.roll(height, -1, axis))*gain for axis in (1,0)]
    normal = np.dstack((*slopes,np.ones_like(height)))
    normal /= np.linalg.norm(normal,axis=2,keepdims=True)
    pixels = np.ones((*height.shape,4),dtype=np.float32)
    pixels[:,:,:3] = .5 + .5*normal
    image = bpy.data.images.new(name+' relief',width=height.shape[1],height=height.shape[0])
    image.colorspace_settings.name='Non-Color'
    image.pixels.foreach_set(pixels.ravel())
    image.pack()
    tree=material.node_tree
    tex=tree.nodes.new('ShaderNodeTexImage')
    tex.image=image
    tex.location=(-700,-400)
    bump=tree.nodes.new('ShaderNodeNormalMap')
    bump.location=(-400,-340)
    tree.links.new(tex.outputs['Color'],bump.inputs['Color'])
    tree.links.new(bump.outputs['Normal'],shader.inputs['Normal'])


def shade_corners():
    """Estimate short-range skylight at corners, avoiding any dynamic shadows."""
    # The Part builder stores all static meshes in world coordinates. Do not
    # bake the collapsing gates into adjacent surfaces.
    objects=[o for o in bpy.context.scene.objects if o.type=='MESH' and not o.name.startswith(('GEO-Arch','GEO-Ferry','GEO-Convoy','GEO-Steamer','GEO-Power'))]
    # The alternate meshes occupy the same space. Bake each set against
    # the shared buildings without imprinting the closed doors on open bays.
    alternate=[o for o in objects if o.name.startswith('GEO-Conquest')]
    base=[o for o in objects if o not in alternate]
    bake(base,base)
    common=[o for o in base if not o.name.startswith(('GEO-Legacy','GEO-Shell','GEO-Mill0','GEO-Mill1'))]
    bake(alternate,common+alternate)


def bake(objects,occluders):
    points,faces=[],[]
    for obj in occluders:
        base=len(points)
        points.extend(v.co[:] for v in obj.data.vertices)
        faces.extend([base+i for i in p.vertices] for p in obj.data.polygons)
    tree=BVHTree.FromPolygons(points,faces)
    probes=[]
    for i in range(12):
        z=(i+.5)/12
        radial=sqrt(1-z*z)
        probes.append(Vector((cos(2.39996*i)*radial,sin(2.39996*i)*radial,z)))
    for obj in objects:
        mesh=obj.data
        colors=np.ones((len(mesh.vertices),4),dtype=np.float32)
        for j,v in enumerate(mesh.vertices):
            x,y,z=v.co
            if abs(x)>90 or y>76 or y< -161 or z<-.12:
                continue
            # Cast outwards, excluding directions that would run inside the mesh.
            normal=v.normal
            start=v.co+normal*.029
            hits=0
            count=0
            for direction in probes:
                if normal.dot(direction)<.08:
                    continue
                hit=tree.ray_cast(start,direction,2.3)[3]
                if hit is not None:
                    hits+=1-hit/2.3
                count+=1
            factor=1-.49*hits/max(2,count)
            if z<.75:
                factor*=.84+max(z,0)*.21
            colors[j,:3]=factor
        paint=mesh.color_attributes.new(name='Courtyard light',type='BYTE_COLOR',domain='POINT')
        paint.data.foreach_set('color',colors.ravel())
        mesh.color_attributes.active_color=paint
