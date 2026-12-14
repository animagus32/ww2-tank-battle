"""Render the spring edition from the standalone Yanxi file."""
import argparse
from pathlib import Path
import sys

import bpy

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
from presentation import RENDER_SIZES


def select_device(scene):
    addon=bpy.context.preferences.addons.get('cycles')
    if addon:
        prefs=addon.preferences
        for backend in ('METAL','OPTIX','HIP','CUDA','ONEAPI'):
            try:
                prefs.compute_device_type=backend
                prefs.refresh_devices()
                gpus=[d for d in prefs.devices if d.type==backend]
                if gpus:
                    for d in prefs.devices:
                        d.use=d.type==backend
                    scene.cycles.device='GPU'
                    print('Cycles device:',backend,[d.name for d in gpus],flush=True)
                    return
            except (TypeError,RuntimeError):
                continue
    scene.cycles.device='CPU'


def render(scene,directory,percentage=100,samples=16,view='all'):
    select_device(scene)
    directory.mkdir(parents=True,exist_ok=True)
    scene.cycles.samples=samples
    for frame,(name,(width,height)) in enumerate(RENDER_SIZES.items(),1):
        if view not in ('all',name) and not (view=='both' and frame<=2):
            continue
        scene.frame_set(frame)
        marker=next(m for m in scene.timeline_markers if m.frame==frame)
        scene.camera=marker.camera
        scene.render.resolution_x=width
        scene.render.resolution_y=height
        scene.render.resolution_percentage=percentage
        scene.render.filepath=str(directory/(name+'.png'))
        bpy.ops.render.render(scene=scene.name,write_still=True)


if __name__=='__main__':
    args=argparse.ArgumentParser()
    args.add_argument('--output',type=Path,default=HERE/'renders'/'spring')
    args.add_argument('--scale',type=int,default=100)
    args.add_argument('--samples',type=int,default=16)
    args.add_argument('--view',choices=['all','both',*RENDER_SIZES],default='all')
    opts=args.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    render(bpy.context.scene,opts.output.resolve(),opts.scale,opts.samples,opts.view)
