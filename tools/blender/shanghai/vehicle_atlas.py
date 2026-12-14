"""Combine the Chiyoda's paint and roughness maps for two draw calls per game piece."""
from pathlib import Path
import subprocess

import bpy
import numpy as np


GRID, CELL, BORDER = 5, 256, 3


def atlas_uv(uv, slot):
    # Blender UVs run bottom-up; ffmpeg's image rows run top-down.
    origin = np.array((slot % GRID, GRID - 1 - slot // GRID)) * CELL
    return (origin + BORDER + uv * (CELL - 2 * BORDER)) / (GRID * CELL)


def scout_material(doc, binary, temp):
    paint = bpy.data.materials.new('Chiyoda paint')
    paint.use_nodes = True
    nodes, links = paint.node_tree.nodes, paint.node_tree.links
    shader = nodes.get('Principled BSDF')
    shader.inputs['Metallic'].default_value = 0
    inner = CELL - 2 * BORDER
    for key, role in [('baseColorTexture', 'Paint'), ('metallicRoughnessTexture', 'Roughness')]:
        atlas = np.zeros((CELL * GRID, CELL * GRID, 3), dtype=np.uint8)
        for slot, item in enumerate(doc['materials']):
            pbr = item['pbrMetallicRoughness']
            if key in pbr:
                image = doc['textures'][pbr[key]['index']]['source']
                view = doc['bufferViews'][doc['images'][image]['bufferView']]
                start = view.get('byteOffset', 0)
                data = binary[start:start + view['byteLength']]
                raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', 'pipe:0',
                                      '-vf', f'scale={inner}:{inner}:flags=lanczos',
                                      '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'],
                                     input=data, check=True, stdout=subprocess.PIPE).stdout
                tile = np.frombuffer(raw, np.uint8).reshape(inner, inner, 3)
            else:
                # The single untextured material is black with a 0.6 roughness.
                color = pbr['baseColorFactor'][:3] if role == 'Paint' else [pbr['roughnessFactor']] * 3
                tile = np.full((inner, inner, 3), np.array(color) * 255, np.uint8)
            x, y = (slot % GRID) * CELL, (slot // GRID) * CELL
            atlas[y:y+CELL, x:x+CELL] = np.pad(tile, ((BORDER, BORDER), (BORDER, BORDER), (0, 0)), 'edge')
        path = Path(temp) / f'Chiyoda {role}.png'
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24',
                        '-s', f'{CELL*GRID}x{CELL*GRID}', '-i', 'pipe:0', '-frames:v', '1', str(path)],
                       input=atlas.tobytes(), check=True)
        texture = nodes.new('ShaderNodeTexImage')
        texture.image = bpy.data.images.load(str(path))
        if role == 'Paint':
            links.new(texture.outputs['Color'], shader.inputs['Base Color'])
        else:
            texture.image.colorspace_settings.name = 'Non-Color'
            channels = nodes.new('ShaderNodeSeparateColor')
            links.new(texture.outputs['Color'], channels.inputs['Color'])
            links.new(channels.outputs['Green'], shader.inputs['Roughness'])
        texture.image.pack()
    return paint
