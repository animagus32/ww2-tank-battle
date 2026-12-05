"""Convert a Sketchfab glTF download (scene.gltf plus textures) into the single GLB the garage reads.

Sketchfab hands out .gltf + .bin + a textures folder; the garage pipeline works on one embedded
GLB and reads the author, licence and source link from asset.extras, so both survive the conversion.
"""
import argparse
import json
import struct
import sys
from pathlib import Path

import bpy

parser = argparse.ArgumentParser()
parser.add_argument('source', help='scene.gltf to convert')
parser.add_argument('dest', help='GLB to write')
parser.add_argument('--drop', default='', help='comma separated node name prefixes to remove before export')
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])

source = Path(args.source).resolve()
dest = Path(args.dest).resolve()
extras = json.loads(source.read_text()).get('asset', {}).get('extras', {})
if not extras.get('author') or not extras.get('license') or not extras.get('source'):
    raise SystemExit('the glTF carries no author/licence/source credit to keep')

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(source))
for name in [n.strip() for n in args.drop.split(',') if n.strip()]:
    for obj in [o for o in bpy.data.objects if o.name.startswith(name)]:
        # The glTF names its meshes after the material, so a dropped node takes its meshes with it.
        for child in list(obj.children_recursive) + [obj]:
            bpy.data.objects.remove(child, do_unlink=True)
dest.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(dest), export_animations=False, export_extras=True,
                          export_morph_normal=False, export_yup=True, export_image_format='AUTO')

# Blender keeps the credit in scene custom properties, so write it back into the glTF asset block.
with dest.open('rb') as stream:
    data = stream.read()
json_length = struct.unpack_from('<I', data, 12)[0]
doc = json.loads(data[20:20 + json_length])
doc['asset']['extras'] = extras
meta = json.dumps(doc, separators=(',', ':')).encode()
meta += b' ' * (-len(meta) % 4)
binary = data[20 + json_length:]
with dest.open('wb') as stream:
    stream.write(struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(meta) + len(binary)))
    stream.write(struct.pack('<I4s', len(meta), b'JSON'))
    stream.write(meta)
    stream.write(binary)
print('GLTF', source.name, '->', dest.name, dest.stat().st_size, 'bytes;', extras.get('author'), extras.get('license'))
