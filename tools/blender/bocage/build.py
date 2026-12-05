"""Run with Blender in background mode. Build, render or inspect the orchard diorama."""
import argparse
import math
import random
import subprocess
import tempfile
import sys
from pathlib import Path

import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
ART = ROOT/'runtime'/'bocage'
sys.path.insert(0,str(HERE))
from geometry import Part, collection, root, mat, palette, MATERIALS
from sequence import armada, director
from battle_effects import effects
from story import BEATS, DURATION, POSTER, FPS, cue_times
from soundtrack import write_mix
from landscape import landscape, elevation

VIEWS = {
    'encounter': ((-13,-46,24),(0,1,1.20),32),
    'sherman': ((6,-10,4.7),(0,0,1.45),42),
    'panzer': ((8,10,5),(.4,0,1.55),41),
    'table': ((-16,-74,54),(0,0,1),34),
}


def smoke_material(name,color,density):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    nodes,links=m.node_tree.nodes,m.node_tree.links
    nodes.clear()
    out=nodes.new('ShaderNodeOutputMaterial')
    volume=nodes.new('ShaderNodeVolumePrincipled')
    volume.inputs['Color'].default_value=(*color,1)
    tex=nodes.new('ShaderNodeTexCoord')
    n=nodes.new('ShaderNodeTexNoise')
    n.inputs['Scale'].default_value=4.6
    n.inputs['Detail'].default_value=4
    n.inputs['Distortion'].default_value=.52
    links.new(tex.outputs['Generated'],n.inputs['Vector'])
    dist=nodes.new('ShaderNodeVectorMath')
    dist.operation='DISTANCE'
    dist.inputs[1].default_value=(.5,.5,.5)
    links.new(tex.outputs['Generated'],dist.inputs[0])
    subtract=nodes.new('ShaderNodeMath')
    subtract.operation='SUBTRACT'
    links.new(n.outputs['Fac'],subtract.inputs[0])
    links.new(dist.outputs['Value'],subtract.inputs[1])
    ramp=nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position=.105
    ramp.color_ramp.elements[1].position=.43
    links.new(subtract.outputs[0],ramp.inputs[0])
    strength=nodes.new('ShaderNodeMath')
    strength.operation='MULTIPLY'
    strength.inputs[1].default_value=density
    links.new(ramp.outputs[0],strength.inputs[0])
    fade=nodes.new('ShaderNodeMath')
    fade.operation='MULTIPLY'
    links.new(strength.outputs[0],fade.inputs[0])
    links.new(nodes.new('ShaderNodeObjectInfo').outputs['Alpha'],fade.inputs[1])
    links.new(fade.outputs[0],volume.inputs['Density'])
    links.new(volume.outputs[0],out.inputs['Volume'])
    MATERIALS[name]=m
    return name


def studio(rigs):
    coll=collection('Studio and cameras')
    mat('Studio clay','252d2c')
    p=Part()
    p.box((0,0,-1.10),(1100,1100,.22),'Studio clay')
    p.finish('Studio floor',coll)
    # The studio floor fades into the same charcoal as camera rays at the horizon.
    m=MATERIALS['Studio clay']
    nodes,links=m.node_tree.nodes,m.node_tree.links
    geo=nodes.new('ShaderNodeNewGeometry')
    length=nodes.new('ShaderNodeVectorMath')
    length.operation='LENGTH'
    links.new(geo.outputs['Position'],length.inputs[0])
    fade=nodes.new('ShaderNodeMapRange')
    fade.inputs['From Min'].default_value=28
    fade.inputs['From Max'].default_value=68
    links.new(length.outputs['Value'],fade.inputs[0])
    ink=(.034,.046,.048,1)
    emission=nodes.new('ShaderNodeEmission')
    emission.inputs[0].default_value=ink
    mix=nodes.new('ShaderNodeMixShader')
    links.new(fade.outputs[0],mix.inputs[0])
    links.new(nodes.get('Principled BSDF').outputs[0],mix.inputs[1])
    links.new(emission.outputs[0],mix.inputs[2])
    links.new(mix.outputs[0],nodes.get('Material Output').inputs['Surface'])
    world=bpy.data.worlds.new('Overcast skylight')
    bpy.context.scene.world=world
    world.use_nodes=True
    world.node_tree.nodes.get('Background').inputs[0].default_value=(.55,.68,.85,1)
    world.node_tree.nodes.get('Background').inputs[1].default_value=.31
    nodes,links=world.node_tree.nodes,world.node_tree.links
    sky=nodes.new('ShaderNodeBackground')
    sky.inputs[0].default_value=ink
    sky_mix=nodes.new('ShaderNodeMixShader')
    links.new(nodes.new('ShaderNodeLightPath').outputs['Is Camera Ray'],sky_mix.inputs[0])
    links.new(nodes.get('Background').outputs[0],sky_mix.inputs[1])
    links.new(sky.outputs[0],sky_mix.inputs[2])
    links.new(sky_mix.outputs[0],nodes.get('World Output').inputs[0])
    def light(name,kind,loc,target,color,power,size):
        data=bpy.data.lights.new(name,kind)
        o=bpy.data.objects.new(name,data)
        coll.objects.link(o)
        o.location=loc
        o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()
        data.energy,data.color=power,color
        if kind=='AREA':
            data.shape='DISK'
            data.size=size
        else:
            data.angle=math.radians(size)
    light('Late sun through cloud','SUN',(-9,3.7,7.4),(0,0,0),(1,.80,.54),3.3,5)
    light('Soft orchard rim','AREA',(2,6,11),(0,0,0),(1,.86,.57),1350,9)
    light('Cool bounce','AREA',(2,-9,6),(0,0,1),(.79,.88,1.0),820,9)
    for name,(eye,look,lens) in VIEWS.items():
        data=bpy.data.cameras.new(name)
        obj=bpy.data.objects.new('Camera · '+name,data)
        coll.objects.link(obj)
        obj.location=eye
        obj.rotation_euler=(Vector(look)-obj.location).to_track_quat('-Z','Y').to_euler()
        obj['viewId']=name
        obj['posterTime']=POSTER
        obj['focusDistance']=(Vector(look)-obj.location).length
        data.lens=lens
        data.clip_end=2000
    scene=bpy.context.scene
    scene.camera=bpy.data.objects['Camera · encounter']
    director(coll,rigs)
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=='VIEW_3D':
                area.spaces.active.region_3d.view_perspective='CAMERA'
                area.spaces.active.shading.color_type='MATERIAL'
                area.spaces.active.shading.show_shadows=True
                area.spaces.active.shading.show_cavity=True
                area.spaces.active.overlay.show_overlays=False


def configure_render(scene):
    scene.render.engine='CYCLES'
    prefs=bpy.context.preferences.addons['cycles'].preferences
    for backend in ('METAL','OPTIX','HIP','CUDA'):
        try:
            prefs.compute_device_type=backend
            prefs.get_devices()
            if any(device.type==backend for device in prefs.devices):
                for device in prefs.devices:
                    device.use=device.type==backend
                scene.cycles.device='GPU'
                break
        except (TypeError,RuntimeError):
            pass
    scene.cycles.samples=32
    scene.cycles.use_denoising=True
    scene.cycles.max_bounces=5
    scene.cycles.volume_bounces=1
    scene.render.resolution_x=1680
    scene.render.resolution_y=945
    scene.render.resolution_percentage=100
    scene.view_settings.view_transform='AgX'
    scene.view_settings.look='AgX - Medium High Contrast'


def frame_rear_study():
    # Start the modelling workspace beside the lead tank at the saved frame.
    hull=bpy.data.objects['Sherman_218'].matrix_world
    focus=hull @ Vector((.08,0,1.44))
    eye=hull @ Vector((-8.5,-5.5,5.6))
    for screen in bpy.context.workspace.screens:
        for area in screen.areas:
            if area.type=='VIEW_3D':
                region=area.spaces.active.region_3d
                region.view_perspective='PERSP'
                region.view_rotation=(focus-eye).to_track_quat('-Z','Y')
                region.view_location=focus
                region.view_distance=(focus-eye).length


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version=0
    random.seed(1944)
    palette()
    scene=bpy.context.scene
    scene.frame_start,scene.frame_end,scene.render.fps=0,DURATION*FPS,FPS
    rigs=armada()
    landscape()
    effects(rigs,smoke_material)
    studio(rigs)
    soundtrack=ART/'orchard-mix.mp3'
    perspectives=[]
    for i,(_,who,(x,y)) in enumerate(BEATS):
        pair=[]
        for j,t in enumerate(cue_times(i)):
            scene.frame_set(round(t*FPS))
            camera=scene.camera.matrix_world
            source=(bpy.data.objects['Flash_'+who].matrix_world.translation
                    if j==0 else Vector((x,y,elevation(x,y))))
            offset=source-camera.translation
            right=camera.to_quaternion() @ Vector((1,0,0))
            pair.append((offset.length, max(-.78,min(.78,2.1*offset.normalized().dot(right)))))
        perspectives.append(pair)
    scene.frame_set(round(POSTER*FPS))
    write_mix(soundtrack,perspectives)
    editor=scene.sequence_editor_create()
    strip=editor.strips.new_sound('Orchard engines and reports',str(soundtrack),1,0)
    strip.sound.pack()
    scene.render.use_sequencer=False
    configure_render(scene)
    frame_rear_study()
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active=None
    bpy.ops.wm.save_as_mainfile(filepath=str(HERE/'Le-Verger.blend'),compress=True)


def export(packer=None):
    bpy.ops.object.select_all(action='DESELECT')
    for coll in bpy.data.collections:
        if coll.name.startswith(('Studio','Atmosphere')): continue
        for obj in coll.objects:
            obj.select_set(True)
    for obj in bpy.data.objects:
        if obj.type=='CAMERA': obj.select_set(True)
    output=ART/'le-verger.glb'
    with tempfile.TemporaryDirectory(dir=ART) as temp:
        raw=Path(temp)/'scene.glb'
        bpy.ops.export_scene.gltf(filepath=str(raw),use_selection=True,
                              export_format='GLB',export_apply=True,export_animations=True,
                              export_animation_mode='SCENE',export_anim_scene_split_object=False,
                              export_frame_range=True,export_frame_step=1,
                              export_cameras=True,export_extras=True,export_lights=False,export_image_format='JPEG',
                              export_jpeg_quality=85)
        if packer:
            packed=Path(temp)/'packed.glb'
            subprocess.run([packer,'-i',str(raw),'-o',str(packed),'-c','-ce','ext','-vtf','-vp','16','-kn','-ke'],check=True)
            packed.replace(output)
        else:
            raw.replace(output)


def render(views,preview):
    sc=bpy.context.scene
    configure_render(sc)
    # Exhibition plates use the named gallery lenses. Camera-bound markers are
    # detached only in this render process; the saved project retains its shot cuts.
    for marker in sc.timeline_markers:
        marker.camera=None
    sc.frame_set(round(POSTER*FPS))
    for name in views:
        sc.camera=bpy.data.objects['Camera · '+name]
        sc.render.resolution_percentage=50 if preview else 100
        sc.cycles.samples=5 if preview else 18
        sc.render.image_settings.file_format='WEBP'
        sc.render.image_settings.quality=83 if preview else 92
        sc.render.filepath=str((Path(tempfile.gettempdir()) if preview else ART)/('bocage-'+name+'.webp'))
        bpy.ops.render.render(write_still=True)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--build',action='store_true')
    parser.add_argument('--export',action='store_true')
    parser.add_argument('--render',nargs='*',choices=VIEWS)
    parser.add_argument('--gltfpack',help='optional gltfpack 1.3 executable for a smaller web model')
    parser.add_argument('--preview',action='store_true')
    args=parser.parse_args(sys.argv[sys.argv.index('--')+1:])
    ART.mkdir(exist_ok=True,parents=True)
    if args.build: build()
    else: bpy.ops.wm.open_mainfile(filepath=str(HERE/'Le-Verger.blend'))
    if args.export: export(args.gltfpack)
    if args.render is not None: render(args.render or VIEWS,args.preview)
