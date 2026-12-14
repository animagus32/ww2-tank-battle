"""Editable mesh groups and shared ink-wash pigments for the Yanxi handscroll."""
import math

import bpy
from mathutils import Vector


# Deep and light values, specified as paper-print sRGB swatches.
SWATCHES = {
    'ink': ('101b21', '3d4242'), 'charcoal': ('26333b', '5b5c52'),
    'roof': ('23333d', '657573'), 'roof_light': ('617475', 'a2a593'),
    'wood': ('392b26', '7b5540'), 'pale_wood': ('8d7152', 'c4aa88'),
    'plaster': ('c1c2b5', 'eeecdf'), 'paper': ('e9e4d3', 'f6f1e3'),
    'stone': ('697777', 'acaa99'), 'stone_light': ('a8a99c', 'd9d3bc'),
    'stone_dark': ('39484c', '82837a'), 'path': ('c0b99e', 'e5dcc3'),
    'jade': ('314f48', '7c9477'), 'reed': ('998359', 'd6bd87'),
    'water': ('6b958e', 'bed3c5'), 'vermilion': ('992d25', 'c7553c'),
    'faded_red': ('8d5e4e', 'b88b70'), 'sand': ('bcb69d','dad4b7'),
    'shadow': ('53594d','818474'), 'mist1': ('7f8c7e','b7bfac'),
    'mist2': ('a6b2a3','cdd3c0'), 'mist3': ('c9d0bc','e3e4d1'),
    'sherman': ('555b46','868a66'), 'wash': ('b8bba9','e7e3ce'),
    'paving': ('a9a998','d2ceba'), 'flagstone': ('acac9a','cccbb6'),
    'mortar': ('969481','bbb59d'), 'timberdeck': ('998f75','c0b49a'),
    'willow': ('687768','929a79'),
    'lacquer': ('61231b','ae4530'), 'silk': ('c4291a','f36639'),
    'gilt': ('ab7135','e9bf76'), 'moss': ('52674a','96a179'),
    'indigo': ('213442','506675'),
    'blush': ('bb5652','e88d74'), 'petal': ('df897b','ffccad'),
    'apricot': ('f1b297','ffe5ca'), 'mulberry': ('752629','bb463b'),
    'water_ink': ('304f50','748c78'),
    'sun_disk': ('ef8565','f5af7a'),
    'rural_surface': ('c0b99e','e5dcc3'), 'street_surface': ('a9a998','d2ceba'),
}


def linear_color(rgb):
    def channel(i):
        v=int(rgb[i:i+2], 16)/255
        return v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4
    return (*[channel(i) for i in (0,2,4)],1)


class Studio:
    def __init__(self, scene):
        self.scene = scene
        self.collections = {}
        self.materials = {}

    def collection(self, name):
        if name not in self.collections:
            collection=bpy.data.collections.new(name)
            self.scene.collection.children.link(collection)
            self.collections[name]=collection
        return self.collections[name]

    def material(self, key):
        if not isinstance(key,str):
            return key
        if key in self.materials:
            return self.materials[key]
        dark, light=map(linear_color, SWATCHES[key])
        mat=bpy.data.materials.new('Yanxi • '+key)
        mat.diffuse_color=tuple((a+b)/2 for a,b in zip(dark,light))
        mat.use_nodes=True
        tree=mat.node_tree
        tree.nodes.clear()
        n=tree.nodes.new
        link=tree.links.new
        pos=n('ShaderNodeNewGeometry').outputs['Position']
        coarse=n('ShaderNodeTexNoise')
        coarse.inputs['Scale'].default_value=.24 if key in ('paper','roof','sherman','water') else .61
        coarse.inputs['Detail'].default_value=4
        coarse.inputs['Roughness'].default_value=.72
        link(pos,coarse.inputs['Vector'])
        fiber=n('ShaderNodeVectorMath')
        fiber.operation='MULTIPLY'
        fiber.inputs[1].default_value=(3.5,2.8,.48) if key!='water' else (.4,4.5,1)
        link(pos,fiber.inputs[0])
        dry=n('ShaderNodeTexNoise')
        dry.inputs['Scale'].default_value=2.5
        dry.inputs['Detail'].default_value=2.2
        link(fiber.outputs[0], dry.inputs['Vector'])
        pools=n('ShaderNodeMixRGB')
        pools.inputs[0].default_value=.30
        link(coarse.outputs['Fac'],pools.inputs[1])
        link(dry.outputs['Fac'],pools.inputs[2])
        ramp=n('ShaderNodeValToRGB')
        ramp.color_ramp.elements[0].position=.31
        ramp.color_ramp.elements[0].color=dark
        ramp.color_ramp.elements[1].position=.65
        ramp.color_ramp.elements[1].color=light
        link(pools.outputs[0],ramp.inputs[0])
        pigment=ramp.outputs['Color']
        if key=='sherman':
            # The moving tank has its own longitudinal paint coordinate. Retain
            # olive paint at the tail and draw the leading plates into the scroll.
            position=n('ShaderNodeVertexColor')
            position.layer_name='EnteringInk'
            front=n('ShaderNodeMixRGB')
            link(position.outputs['Color'],front.inputs[0])
            link(pigment,front.inputs[1])
            front.inputs[2].default_value=linear_color('485149')
            pigment=front.outputs[0]
        diffuse=n('ShaderNodeBsdfDiffuse')
        diffuse.inputs['Roughness'].default_value=1
        emission=n('ShaderNodeEmission')
        link(pigment,diffuse.inputs['Color'])
        link(pigment,emission.inputs['Color'])
        mix=n('ShaderNodeMixShader')
        fill=.16
        if key.startswith('mist') or key=='paper':
            fill=.62
        if key in ('petal','apricot','silk','gilt','blush','vermilion'):
            fill=.48
        if key=='sun_disk':
            fill=1
        mix.inputs[0].default_value=fill
        link(diffuse.outputs[0],mix.inputs[1])
        link(emission.outputs[0],mix.inputs[2])
        finish=mix.outputs[0]
        if key in ('rural_surface','street_surface'):
            edge=n('ShaderNodeVertexColor')
            edge.layer_name='RoadWash'
            broken=n('ShaderNodeMath')
            broken.operation='MULTIPLY_ADD'
            broken.inputs[1].default_value=.34
            broken.inputs[2].default_value=-.17
            link(coarse.outputs['Fac'],broken.inputs[0])
            opacity=n('ShaderNodeMath')
            opacity.operation='ADD'
            opacity.use_clamp=True
            link(edge.outputs['Color'],opacity.inputs[0])
            link(broken.outputs[0],opacity.inputs[1])
            wash=n('ShaderNodeMixShader')
            link(opacity.outputs[0],wash.inputs[0])
            link(n('ShaderNodeBsdfTransparent').outputs[0],wash.inputs[1])
            link(finish,wash.inputs[2])
            finish=wash.outputs[0]
        link(finish,n('ShaderNodeOutputMaterial').inputs['Surface'])
        self.materials[key]=mat
        return mat

    def batch(self, collection, name):
        return Batch(self, collection, name)


class Batch:
    def __init__(self, studio, collection, name):
        self.studio=studio
        self.collection=collection
        self.name=name
        self.vertices=[]
        self.faces=[]
        self.indices=[]
        self.slots={}

    def mesh(self, vertices, faces, mat):
        if mat not in self.slots:
            self.slots[mat]=len(self.slots)
        start=len(self.vertices)
        self.vertices.extend(tuple(v) for v in vertices)
        slot=self.slots[mat]
        for face in faces:
            self.faces.append(tuple(start+i for i in face))
            self.indices.append(slot)

    def box(self, center, size, mat, angle=0):
        x,y,z=center
        w,d,h=(v*.5 for v in size)
        c,s=math.cos(angle),math.sin(angle)
        corners=[(-w,-d),(w,-d),(w,d),(-w,d)]
        self.mesh([(x+a*c-b*s,y+a*s+b*c,z+t) for t in (-h,h) for a,b in corners],
                  [(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],mat)

    def _sweep(self, start, end, first, last, mat):
        a,b=Vector(start),Vector(end)
        axis=b-a
        if axis.length<1e-7:
            return
        axis.normalize()
        side=Vector((0,0,1)).cross(axis)
        if side.length<1e-4:
            side=Vector((1,0,0))
        side.normalize()
        up=axis.cross(side)
        vs=[point+side*x+up*y for point,ring in ((a,first),(b,last)) for x,y in ring]
        n=len(first)
        fs=[tuple(reversed(range(n))),tuple(range(n,2*n))]
        fs.extend((i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n))
        self.mesh(vs,fs,mat)

    def beam(self, start, end, width, height, mat):
        w,h=width/2,height/2
        ring=((-w,-h),(w,-h),(w,h),(-w,h))
        self._sweep(start,end,ring,ring,mat)

    def tube(self, start, end, radius1, radius2, mat, sides=8):
        unit=[(math.cos(i*math.tau/sides),math.sin(i*math.tau/sides)) for i in range(sides)]
        self._sweep(start,end,[(x*radius1,y*radius1) for x,y in unit],
                    [(x*radius2,y*radius2) for x,y in unit],mat)

    def line(self, points, radius, mat, sides=5):
        for a,b in zip(points,points[1:]):
            self.tube(a,b,radius,radius,mat,sides)

    def finish(self):
        if not self.faces:
            return None
        mesh=bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.vertices,[],self.faces)
        for key in self.slots:
            mesh.materials.append(self.studio.material(key))
        mesh.polygons.foreach_set('material_index',self.indices)
        mesh.update()
        obj=bpy.data.objects.new('GEO-'+self.name,mesh)
        self.studio.collection(self.collection).objects.link(obj)
        self.vertices.clear()
        self.faces.clear()
        self.indices.clear()
        return obj
