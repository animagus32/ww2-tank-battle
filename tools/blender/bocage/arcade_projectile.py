"""Editable, oversized screen prop for the orchard arcade. Local +Z faces forward."""
import math
from pathlib import Path

import bpy
from mathutils import Vector

here = Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
root = bpy.data.objects.new('Flight prop', None)
scene.collection.objects.link(root)


def enamel(name, color, metal, rough):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    shader = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    shader.inputs['Base Color'].default_value = (*color, 1)
    shader.inputs['Metallic'].default_value = metal
    shader.inputs['Roughness'].default_value = rough
    return mat


def surface(name, profile, material):
    count = 36
    vertices = [(r*math.cos(i*math.tau/count), r*math.sin(i*math.tau/count), z)
                for z, r in profile for i in range(count)]
    faces = [(j*count+i, j*count+(i+1)%count, (j+1)*count+(i+1)%count, (j+1)*count+i)
             for j in range(len(profile)-1) for i in range(count)]
    faces.extend([tuple(reversed(range(count))), tuple(range(len(vertices)-count, len(vertices)))])
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    mesh.materials.append(material)
    for polygon in list(mesh.polygons)[:-2]:
        polygon.use_smooth = True
    obj = bpy.data.objects.new('GEO-'+name, mesh)
    scene.collection.objects.link(obj)
    obj.parent = root


steel = enamel('Oxidised graphite', (.105,.119,.106), .57,.38)
ochre = enamel('Ochre enamel stripe', (.80,.47,.10), .29,.34)
copper = enamel('Burnished copper accent', (.52,.28,.13), .68,.34)
surface('Flight silhouette', [(-.26,.061),(-.249,.082),(-.225,.092),(.026,.092),(.073,.088),
        (.134,.073),(.190,.051),(.230,.030),(.259,.008),(.263,.002)], steel)
surface('Painted shoulder', [(.037,.092),(.040,.093),(.060,.091),(.064,.090)], ochre)
for z in (-.210,-.186):
    surface('Aft band', [(z,.092),(z+.003,.095),(z+.014,.095),(z+.017,.092)], copper)
surface('Luminous heel', [(-.265,.043),(-.262,.056),(-.259,.057)], ochre)
for a in bpy.context.screen.areas:
    if a.type=='VIEW_3D':
        region=a.spaces.active.region_3d
        region.view_rotation=Vector((-.82,-.58,-.15)).to_track_quat('-Z','Y')
        region.view_distance=1.15
        a.spaces.active.shading.color_type='MATERIAL'
        a.spaces.active.overlay.show_overlays=False
bpy.ops.wm.save_as_mainfile(filepath=str(here/'Orchard-flight-prop.blend'),compress=True)
bpy.ops.export_scene.gltf(filepath=str(here.parents[2]/'runtime/bocage/flight-prop.glb'),
                          export_animations=False,export_cameras=False,export_lights=False)
