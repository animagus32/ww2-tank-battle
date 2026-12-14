"""Cameras, handscroll lettering and the two positions of the same Sherman."""
import math
import random
from pathlib import Path

import bpy
from mathutils import Vector

from studio import linear_color

HERE=Path(__file__).resolve().parent
RENDER_SIZES={'overview':(2400,1600),'gate':(1920,1080),'market':(1920,1080)}


def text_mesh(api, name, glyph, font, material, size, align='CENTER'):
    data=bpy.data.curves.new(name,'FONT')
    data.body=glyph
    data.font=font
    data.size=size
    data.align_x=align
    data.align_y='CENTER'
    data.resolution_u=6
    data.materials.append(api.material(material))
    live=bpy.data.objects.new(name,data)
    coll=api.collection('Inscriptions')
    coll.objects.link(live)
    with bpy.context.temp_override(scene=api.scene,view_layer=api.scene.view_layers[0]):
        graph=bpy.context.evaluated_depsgraph_get()
        final=bpy.data.meshes.new_from_object(live.evaluated_get(graph),depsgraph=graph)
    obj=bpy.data.objects.new('GEO-'+name,final)
    coll.objects.link(obj)
    bpy.data.objects.remove(live,do_unlink=True)
    bpy.data.curves.remove(data)
    return obj


def brush_font():
    assets=Path('/System/Library/AssetsV2/com_apple_MobileAsset_Font7')
    for file in ('Xingkai.ttc','Kaiti.ttc'):
        candidates=sorted(assets.glob('*.asset/AssetData/'+file))
        if not candidates:
            root=Path('/System/Library/AssetsV2')
            candidates=sorted(root.glob('*/InstallWithOs/com_apple_MobileAsset_Font7/*.asset/AssetData/'+file))
        if candidates:
            return bpy.data.fonts.load(str(candidates[0]))
    for filename in ('/System/Library/Fonts/Supplemental/Songti.ttc',
                     '/usr/share/fonts/opentype/noto/NotoSerifCJK-Regular.ttc'):
        if Path(filename).exists():
            return bpy.data.fonts.load(filename)
    raise FileNotFoundError('A Chinese typeface is needed to rebuild the converted title meshes.')


def inscription(api,hero):
    font=brush_font()
    for i,char in enumerate('砚溪渡'):
        mark=text_mesh(api,'卷首 • '+char,char,font,'ink',10.5)
        mark.parent=hero
        mark.location=(-104.8,65.5-i*8.2,-7.8)
        mark.visible_shadow=False
    # A small cinnabar seal under the inscription, lettered in reserve.
    block=api.batch('Inscriptions','春汛 • Handscroll seal')
    block.box((0,0,0),(6.8,3.9,.022),'vermilion')
    seal=block.finish()
    seal.parent=hero;seal.location=(-104.8,41.5,-8.0);seal.visible_shadow=False
    stamp=text_mesh(api,'题款 • 春汛','春汛',font,'paper',3.5)
    stamp.parent=hero;stamp.location=(-104.8,41.5,-7.9);stamp.visible_shadow=False
    # Place the horizontal tablet on the river-facing side of the real gate tower.
    tablet=api.batch('Inscriptions','砚溪渡 • Lintel inscription')
    tablet.box((-37.53,-5,6.35),(.16,4.12,.92),'wood')
    tablet.box((-37.622,-5,6.35),(.03,3.88,.74),'charcoal')
    tablet.finish()
    plaque=text_mesh(api,'西门 • 砚溪渡','砚溪渡',font,'paper',.93)
    plaque.location=(-37.646,-5,6.32)
    plaque.rotation_mode='QUATERNION'
    plaque.rotation_quaternion=Vector((-1,0,0)).to_track_quat('Z','Y')
    bpy.data.fonts.remove(font)


def camera(api,name,eye,look):
    data=bpy.data.cameras.new(name)
    obj=bpy.data.objects.new(name,data)
    api.collection('Cameras and light').objects.link(obj)
    obj.location=eye
    obj.rotation_euler=(Vector(look)-obj.location).to_track_quat('-Z','Y').to_euler()
    data.clip_start=.07;data.clip_end=1550
    return obj


def configure(api):
    s=api.scene
    s.unit_settings.system='METRIC'
    s.render.engine='CYCLES'
    s.cycles.samples=16;s.cycles.use_denoising=True
    s.cycles.max_bounces=3;s.cycles.diffuse_bounces=2
    s.cycles.transparent_max_bounces=4
    s.render.resolution_x,s.render.resolution_y=RENDER_SIZES['overview']
    s.render.resolution_percentage=100
    s.render.image_settings.file_format='PNG'
    s.render.image_settings.color_mode='RGB'
    s.view_settings.view_transform='Standard'
    world=bpy.data.worlds.new('Warm unprinted mulberry paper')
    world.use_nodes=True
    bg=next(n for n in world.node_tree.nodes if n.type=='BACKGROUND')
    bg.inputs['Color'].default_value=linear_color('f6f3e8')
    lightpath=world.node_tree.nodes.new('ShaderNodeLightPath')
    daylight=world.node_tree.nodes.new('ShaderNodeMath')
    daylight.operation='MULTIPLY_ADD'
    daylight.inputs[1].default_value=.57
    daylight.inputs[2].default_value=.415
    world.node_tree.links.new(lightpath.outputs['Is Camera Ray'],daylight.inputs[0])
    world.node_tree.links.new(daylight.outputs[0],bg.inputs['Strength'])
    s.world=world
    lamp=bpy.data.lights.new('Soft window to the west','SUN')
    lamp.energy=2.9
    lamp.color=linear_color('fff1d9')[:3]
    lamp.angle=math.radians(8)
    obj=bpy.data.objects.new('LIGHT-Soft paper daylight',lamp)
    api.collection('Cameras and light').objects.link(obj)
    obj.rotation_euler=Vector((.45,1,-.94)).to_track_quat('-Z','Y').to_euler()
    # A paper ground underneath the river also carries the distant mountain forms.
    back=api.batch('Landscape','宣底 • Paper horizon')
    back.mesh([(-1100,-1000,-2.54),(1100,-1000,-2.54),(1100,1300,-2.54),(-1100,1300,-2.54)],
              [(0,1,2,3)],'paper')
    back.finish()
    hero=camera(api,'CAM-01 • 全城山水',(-129,-227,222),(1,8,3.0))
    hero.data.type='ORTHO';hero.data.ortho_scale=244
    low=camera(api,'CAM-02 • 谢尔曼入城',(-70.65,-7.76,3.59),(-35.0,-4.40,4.93))
    low.data.lens=31
    low.data.sensor_width=36
    market=camera(api,'CAM-03 • 砚坪望潮', (8.0,1.8,10.95),(50,25,8.09))
    market.data.lens=26
    s.frame_start=1;s.frame_end=3
    s.timeline_markers.new('卷首鸟瞰',frame=1).camera=hero
    s.timeline_markers.new('西门车上',frame=2).camera=low
    s.timeline_markers.new('砚坪开市',frame=3).camera=market
    s.camera=hero
    inscription(api,hero)
    return hero,low,market


def add_sherman(api):
    s=api.scene
    source=HERE.parents[2]/'runtime/bocage/tanks/sherman.glb'
    old_scene=bpy.context.window.scene
    bpy.context.window.scene=s
    before=set(s.objects)
    try:
        bpy.ops.import_scene.gltf(filepath=str(source))
        imported=set(s.objects)-before
        roots=[o for o in imported if o.parent not in imported]
        if len(roots)!=1:
            raise ValueError('Expected one vehicle root')
        root=roots[0]
        # Fold the glTF quantisation matrices into editable mechanical parts.
        # This also removes compression carrier empties from the saved diorama.
        graph=bpy.context.evaluated_depsgraph_get()
        collection=api.collection('Sherman • Moving scale reference')
        vehicle=bpy.data.objects.new('M4 Sherman • crossing the scroll',None)
        collection.objects.link(vehicle)
        vehicle.empty_display_size=.75
        palette={'M4 olive drab':'sherman','M4 graphite track':'charcoal',
                 'M4 running gear':'shadow','M4 deck stowage':'wood','M4 worn white marking':'plaster'}
        all_z=[]
        for obj in sorted(imported,key=lambda o:o.name):
            if obj.type!='MESH':
                continue
            evaluated=obj.evaluated_get(graph)
            mesh=bpy.data.meshes.new_from_object(evaluated,depsgraph=graph)
            mesh.transform(evaluated.matrix_world)
            label=obj.name
            owner=obj
            while owner and not owner.name.startswith('GEO-'):
                owner=owner.parent
            if owner:
                label=owner.name.removeprefix('GEO-m4-sherman ')
            ink=mesh.color_attributes.new(name='EnteringInk',type='FLOAT_COLOR',domain='POINT')
            factors=[]
            for v in mesh.vertices:
                t=min(1,max(0,(v.co.x+1.8)/4.3))
                t=t*t*(3-2*t)
                factors.extend((t,t,t,1))
            ink.data.foreach_set('color',factors)
            part=bpy.data.objects.new('M4 • '+label,mesh)
            collection.objects.link(part)
            all_z.extend(v.co.z for v in mesh.vertices)
            for i,m in enumerate(list(mesh.materials)):
                key=next((v for k,v in palette.items() if m and m.name.startswith(k)),'sherman')
                mesh.materials[i]=api.material(key)
            part.parent=vehicle
        for obj in imported:
            bpy.data.objects.remove(obj,do_unlink=True)
        base=min(all_z)
        for frame,x,y,z,yaw in ((1,-87,-34,.37,39),(2,-65.8,-6.10,.39,3)):
            vehicle.location=(x,y,z-base)
            vehicle.rotation_euler.z=math.radians(yaw)
            vehicle.keyframe_insert(data_path='location',frame=frame)
            vehicle.keyframe_insert(data_path='rotation_euler',frame=frame)
        s.frame_set(1)
        return vehicle
    finally:
        bpy.context.window.scene=old_scene


def tracks(api,ground):
    rng=random.Random(387)
    b=api.batch('Roads and crossings','入画 • Ink left by the two tracks')
    heading=Vector((math.cos(math.radians(39)),math.sin(math.radians(39))))
    side=Vector((-heading.y,heading.x))
    for i in range(37):
        p=Vector((-87,-34))-heading*(2.18+i*.30)
        for lane in (-1,1):
            q=p+side*(lane*1.16+rng.uniform(-.03,.03))
            r=.37*rng.uniform(.84,1.13)
            z=ground(q.x,q.y)+.205
            for sign in (-1,1):
                a=q+side*sign*r
                c=q+heading*.15
                b.beam((a.x,a.y,z),(c.x,c.y,z),.090,.013,'stone_dark' if i%7 else 'wood')
    b.finish()
