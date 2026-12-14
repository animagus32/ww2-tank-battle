"""Render the vehicle selector images from the current arcade Blender workshop."""
from pathlib import Path
import json
import bpy
from mathutils import Vector

root=Path(__file__).resolve().parents[3]
catalog=json.loads((root/'lib/orchard-vehicles.json').read_text())
scene=bpy.context.scene
rigs={obj['unitId']:obj for obj in scene.objects if 'unitId' in obj}
scene.render.engine='CYCLES'
scene.cycles.samples=5
scene.cycles.use_denoising=True
scene.render.resolution_x, scene.render.resolution_y=420,196
scene.render.resolution_percentage=100
scene.render.film_transparent=True
scene.render.image_settings.file_format='WEBP'
scene.render.image_settings.color_mode='RGBA'
scene.render.image_settings.quality=90
world=bpy.data.worlds.new('Soft daylight')
scene.world=world
world.use_nodes=True
world.node_tree.nodes.clear()
background=world.node_tree.nodes.new('ShaderNodeBackground')
output=world.node_tree.nodes.new('ShaderNodeOutputWorld')
world.node_tree.links.new(background.outputs[0],output.inputs['Surface'])
background.inputs[0].default_value=(.73,.79,.84,1)
background.inputs[1].default_value=.95
target=Vector((0,0,1))
for xyz,power,size in [((2,-5,8),1300,6),((-4,4,5),1100,5)]:
    lamp=bpy.data.lights.new('Softbox',type='AREA')
    lamp.energy=power;lamp.shape='DISK';lamp.size=size
    obj=bpy.data.objects.new('Softbox',lamp);scene.collection.objects.link(obj)
    obj.location=xyz;obj.rotation_euler=(target-obj.location).to_track_quat('-Z','Y').to_euler()
camera=bpy.data.objects.new('Vehicle portrait',bpy.data.cameras.new('Vehicle portrait'))
scene.collection.objects.link(camera);scene.camera=camera;camera.data.type='ORTHO'
out=root/'runtime/bocage/garage'
out.mkdir(exist_ok=True)
for key,spec in catalog.items():
    if spec['rig'] not in rigs:
        continue
    rig=rigs[spec['rig']]
    for other in rigs.values():
        for part in other.children_recursive:part.hide_render=other!=rig
    rig.location=(0,0,0)
    bpy.context.view_layer.update()
    # Measure the silhouette in camera space so long barrels and antennas stay in the frame.
    rotation=Vector((-6,12,-4.3)).to_track_quat('-Z','Y')
    inv=rotation.inverted()
    pts=[inv@(obj.matrix_world@Vector(p)) for obj in rig.children_recursive if obj.type=='MESH' for p in obj.bound_box]
    lo=[min(p[i] for p in pts) for i in range(3)];hi=[max(p[i] for p in pts) for i in range(3)]
    center=rotation@Vector([(a+b)/2 for a,b in zip(lo,hi)])
    camera.location=center+rotation@Vector((0,0,18));camera.rotation_euler=rotation.to_euler()
    camera.data.ortho_scale=max(hi[0]-lo[0],(hi[1]-lo[1])*420/196)*1.04
    scene.render.filepath=str(out/(key+'.webp'));bpy.ops.render.render(write_still=True)
