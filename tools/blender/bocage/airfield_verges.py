"""Shared, vertex-coloured tree crowns and small verge plants for the driving view."""
import math
import random
from collections import defaultdict

import bpy
from mathutils import Vector

from geometry import mat, MATERIALS, Part


def leaf_prototype(source, shrub):
    """Retain the Forma limbs. Add small sprays along the crown, all in one material batch."""
    name='Airfield hedgerow'
    if name not in MATERIALS:
        mat(name,'ffffff',.94)
        tree=MATERIALS[name].node_tree
        pigment=tree.nodes.new('ShaderNodeVertexColor')
        pigment.layer_name='Foliage'
        tree.links.new(pigment.outputs['Color'],tree.nodes['Principled BSDF'].inputs['Base Color'])
    rng=random.Random(source.name)
    vertices,colors,faces,smoothing=[],[],[],[]
    shared={}
    def vertex(co,rgb):
        vertices.append(tuple(co))
        colors.append((*rgb,1))
        return len(vertices)-1

    source.calc_loop_triangles()
    for tri in source.loop_triangles:
        slot=source.materials[tri.material_index]
        pigment=slot.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value
        leaf=slot.name.startswith('Leaf')
        indices=[]
        points=[source.vertices[i].co for i in tri.vertices]
        for co in points:
            key=(*[round(v,4) for v in co],tri.material_index)
            if key not in shared:
                # A cooler green underside and a continuous value change up the crown.
                lift=.64+.26*min(1,max(0,co.z/(1.3 if shrub else 5.0))) if leaf else 1
                rgb=(pigment[0]*lift*.77,pigment[1]*lift*.89,pigment[2]*lift*1.04)
                shared[key]=vertex(co,rgb)
            indices.append(shared[key])
        if len(set(indices))!=3:continue
        faces.append(indices)
        smoothing.append(leaf)
        if not leaf or tri.normal.z<-.55:continue
        count=tri.area*(14 if shrub else 6)
        for _ in range(int(count+rng.random())):
            a,b=rng.random(),rng.random()
            if a+b>1:a,b=1-a,1-b
            anchor=points[0]+a*(points[1]-points[0])+b*(points[2]-points[0])
            n=tri.normal.normalized()
            t=n.cross(Vector((0,0,1)))
            if t.length<.01:t=Vector((1,0,0))
            t.normalize()
            v=n.cross(t)
            spin=rng.random()*math.tau
            stem=(t*math.cos(spin)+v*math.sin(spin))
            cross=n.cross(stem)
            span=rng.uniform(.10,.18) if shrub else rng.uniform(.14,.28)
            color=rng.uniform(.81,1.30)
            rgb=(min(.63,pigment[0]*color+.025),min(.72,pigment[1]*color+.042),min(.36,pigment[2]*color+.018))
            for sign in (-1,0,1):
                axis=(stem+sign*.99*cross+.56*n).normalized()*span
                width=n.cross(axis).normalized()*span*.29
                base=anchor+n*.018
                mid=base+axis*.51+n*.024
                outline=[base,mid-width,base+axis*1.18,mid+width]
                ids=[vertex(pos,rgb) for pos in outline]
                faces.append(ids)
                smoothing.append(False)
    mesh=bpy.data.meshes.new(source.name+' leafy sprays')
    mesh.from_pydata(vertices,[],faces)
    mesh.materials.append(MATERIALS[name])
    mesh.polygons.foreach_set('use_smooth',smoothing)
    attr=mesh.color_attributes.new(name='Foliage',type='BYTE_COLOR',domain='POINT')
    attr.data.foreach_set('color',[v for rgba in colors for v in rgba])
    mesh.update()
    return mesh


def verge_plants(coll,hedges,service_y,road_distance,bank_grasses):
    rng=random.Random(7024)
    for name,rgb in [('Verge blades','758453'),('Straw tips','a29767'),('Meadow stems','596f44'),
                     ('Wild daisies','d7cfa9')]:
        mat(name,rgb)
    patches=defaultdict(Part)
    def tuft(x,y,size,z=0):
        # Keep local chunks so the ground-level camera only submits nearby stands.
        key=math.floor(x/48),math.floor(y/48)
        part=patches[key]
        for j in range(rng.randint(5,8)):
            a=rng.random()*math.tau
            dx,dy=math.cos(a),math.sin(a)
            spread=size*rng.uniform(.07,.31)
            bx,by=x+spread*dx,y+spread*dy
            w=size*rng.uniform(.05,.11)
            h=size*rng.uniform(.45,1.12)
            bend=h*.53
            part.shape([(bx+dy*w,by-dx*w,z+.014),(bx-dy*w,by+dx*w,z+.014),
                        (bx+dx*bend*.31-dy*w*.47,by+dy*bend*.31+dx*w*.47,z+h*.65),
                        (bx+dx*bend,by+dy*bend,z+h),
                        (bx+dx*bend*.31+dy*w*.47,by+dy*bend*.31-dx*w*.47,z+h*.64)],
                       [(0,1,2,4),(4,2,3)],rng.choice(('Verge blades','Verge blades','Meadow stems','Straw tips')))
        if rng.random()<.09:
            h=size*1.3
            part.tube((x,y,z),(x+.05,y,z+h),.013,.009,'Meadow stems',4)
            for j in range(5):
                a=j*math.tau/5
                dx,dy=math.cos(a)*.054,math.sin(a)*.054
                part.shape([(x+.05,y,z+h),(x+.05+dx-dy*.4,y+dy+dx*.4,z+h+.018),
                            (x+.05+dx*1.3,y+dy*1.3,z+h+.01),(x+.05+dx+dy*.4,y+dy-dx*.4,z+h+.018)],
                           [(0,3,2,1)],'Wild daisies')

    for (x0,y0),(x1,y1) in hedges:
        length=math.hypot(x1-x0,y1-y0)
        nx,ny=-(y1-y0)/length,(x1-x0)/length
        for _ in range(round(length*3.2)):
            t=rng.random()
            offset=rng.choice((-1,1))*rng.uniform(1.35,3.40)
            x,y=x0+t*(x1-x0)+nx*offset,y0+t*(y1-y0)+ny*offset
            if road_distance(x,y)>3.7:
                tuft(x,y,rng.uniform(.22,.58))
    for side in (-1,1):
        for _ in range(540):
            x=rng.uniform(-153,153)
            y=service_y(x)+side*rng.uniform(5.5,7.6)
            if road_distance(x,y)>3.7:tuft(x,y,rng.uniform(.14,.37))
    for x,y,z,size in bank_grasses:
        tuft(x,y,size,z)
    for (ix,iy),part in patches.items():
        part.finish(f'Airfield roadside grasses {ix} {iy}',coll)['fineDetail']=True
