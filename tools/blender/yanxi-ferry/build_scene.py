"""Rebuild a standalone Yanxi Ferry file, or finalize a scene staged from live MCP.

From the project root:
  blender --background --factory-startup --python tools/blender/yanxi-ferry/build_scene.py
  blender --background tools/blender/yanxi-ferry/yanxi-ferry-spring.blend --python tools/blender/yanxi-ferry/render.py
"""
import argparse
from pathlib import Path
import sys

import bpy

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
from studio import Studio
from crossings import build_crossings
from fortifications import build_fortifications
from landscape import build_landscape, ground_height
from town import build_town
from waterfront import build_waterfront
from spring import build_spring
from market_day import build_market_day
from presentation import configure, add_sherman, tracks
from print_surface import setup_print

SCENE_NAME='砚溪渡 · 春汛开市 | Yanxi Ferry'


def build():
    scene=bpy.data.scenes.new(SCENE_NAME)
    studio=Studio(scene)
    build_landscape(studio)
    build_fortifications(studio)
    build_crossings(studio,ground_height)
    build_town(studio)
    build_waterfront(studio,ground_height)
    build_spring(studio,ground_height)
    build_market_day(studio)
    configure(studio)
    add_sherman(studio)
    tracks(studio,ground_height)
    setup_print(scene)
    return scene


def from_live(library):
    with bpy.data.libraries.load(str(library),link=False) as (source,dest):
        dest.scenes=[n for n in source.scenes if n.startswith(SCENE_NAME)]
    if len(dest.scenes)!=1:
        raise ValueError('The staged library must contain exactly one Yanxi scene.')
    return dest.scenes[0]


def save_independent(scene,path):
    # This routine is called only by the independent background build process.
    bpy.context.window.scene=scene
    for other in list(bpy.data.scenes):
        if other!=scene:
            bpy.data.scenes.remove(other)
    for obj in list(bpy.context.selected_objects):
        obj.select_set(False)
    scene.frame_set(1)
    scene.camera=next(m.camera for m in scene.timeline_markers if m.frame==1)
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=='VIEW_3D':
                space=area.spaces.active
                space.region_3d.view_perspective='CAMERA'
                space.region_3d.view_camera_zoom=2
                space.overlay.show_overlays=False
                space.shading.color_type='MATERIAL'
                space.clip_end=1700
    bpy.data.orphans_purge(do_recursive=True)
    scene.render.filepath='//renders/spring/overview.png'
    bpy.context.preferences.filepaths.save_version=0
    path.parent.mkdir(parents=True,exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(path),compress=True)
    print('Editable file:',path,scene.name,len(scene.objects))


if __name__=='__main__':
    if not bpy.app.background:
        raise RuntimeError('Launch the rebuild in a separate background Blender instance.')
    parser=argparse.ArgumentParser()
    parser.add_argument('--from-live',type=Path)
    parser.add_argument('--output',type=Path,default=HERE/'yanxi-ferry-spring.blend')
    args=parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    scene=from_live(args.from_live) if args.from_live else build()
    save_independent(scene,args.output.resolve())
