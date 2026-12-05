"""Export the arcade motor pool, its editable workshop, and the battleground collision surface."""
import argparse
import subprocess
import sys
import tempfile
from pathlib import Path
import bpy
from mathutils import noise

# Blender seeds its Perlin table per process; pin it so every bake of the same
# source produces the same ground heights.
noise.seed_set(20240607)

here=Path(__file__).resolve().parent
sys.path.insert(0,str(here))
from drive_landscape import TOWN_SPEC, countryside, driving_surface
from station import STATION_SPEC
from sketchfab_garage import export_vehicles
parser=argparse.ArgumentParser()
parser.add_argument('packer',nargs='?')
selection=parser.add_mutually_exclusive_group()
selection.add_argument('--vehicles-only',action='store_true')
selection.add_argument('--landscape-only',action='store_true')
parser.add_argument('--map',choices=('town','station','all'),default='town',
                    help='battle map to build: town, station or all')
parser.add_argument('--out',default=None,help='output directory for the baked surface and landscape GLB')
args=parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
art=Path(args.out).resolve() if args.out else here.parents[2]/'runtime/bocage'
art.mkdir(parents=True,exist_ok=True)

SPECS={'town':TOWN_SPEC,'station':STATION_SPEC}


def selected_specs():
    wanted=('town','station') if args.map=='all' else (args.map,)
    return [SPECS[key] for key in wanted]


def export_landscape(output):
    with tempfile.TemporaryDirectory(dir=output.parent) as temp:
        raw=Path(temp)/'rigs.glb'
        bpy.ops.export_scene.gltf(filepath=str(raw),use_selection=True,export_apply=True,export_animations=False,
                                  export_morph=False,export_extras=True,export_image_format='JPEG',export_jpeg_quality=83)
        if args.packer:
            packed=Path(temp)/'packed.glb'
            subprocess.run([args.packer,'-i',str(raw),'-o',str(packed),'-c','-ce','ext','-ke','-mi','-km'],check=True)
            packed.replace(output)
        else:
            raw.replace(output)


if not args.vehicles_only:
    for spec in selected_specs():
        bpy.ops.wm.open_mainfile(filepath=str(here/'Le-Verger.blend'))
        bpy.context.scene.frame_set(0)
        bpy.ops.object.select_all(action='DESELECT')
        extra=countryside(spec)
        for name in (*spec.film_collections,extra.name):
            for obj in bpy.data.collections[name].objects:
                if 'Earth section' in obj.name: continue
                if obj.type=='MESH' and any(word in obj.name.lower() for word in ('gravel','grasses','folded','impressed','poppies','pastures','windbreak')):
                    obj['fineDetail']=True
                obj.select_set(True)
        bpy.context.view_layer.update()
        driving_surface(art/spec.surface,extra,spec)
        export_landscape(art/spec.glb)

if not args.landscape_only:
    export_vehicles(args.packer)
