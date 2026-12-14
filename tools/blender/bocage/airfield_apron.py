"""Park the CC0 Piper L-4H by mgg8 on the grass airfield apron."""
import json
import math
from pathlib import Path
import struct
import subprocess
import tempfile

import bpy
from mathutils import Matrix

from geometry import Part, mat

SOURCE = Path(__file__).resolve().parents[3] / '参考模型/Sketchfab-坦克/piper-l4h.glb'


def parked_liaison(coll):
    with SOURCE.open('rb') as stream:
        _, _, _, size, _ = struct.unpack('<4sIII4s', stream.read(20))
        credit = json.loads(stream.read(size))['asset']['extras']
    before = set(bpy.data.objects)
    with tempfile.TemporaryDirectory() as temp:
        reduced = Path(temp) / 'piper.glb'
        # Simplify this static prop separately from the hangars, terrain and collision bake.
        subprocess.run(['npx', '-y', 'gltfpack@1.3.0', '-i', str(SOURCE), '-o', str(reduced),
                        '-kn', '-noq', '-si', '0.17', '-sp', '-se', '0.001'], check=True)
        bpy.ops.import_scene.gltf(filepath=str(reduced))
    bpy.context.view_layer.update()
    imported = set(bpy.data.objects) - before
    meshes = sorted((obj for obj in imported if obj.type == 'MESH'), key=lambda obj: obj.name)
    turn = Matrix.Translation((-.68, 0, 0)) @ Matrix.Rotation(math.pi/2, 4, 'Z')
    for obj in meshes:
        transform = turn @ obj.matrix_world
        obj.parent = None
        obj.matrix_world = Matrix.Identity(4)
        obj.data.transform(transform)
        for owner in list(obj.users_collection):
            owner.objects.unlink(obj)
        coll.objects.link(obj)
    bpy.data.batch_remove(imported - set(meshes))

    amber = mat('Liaison chock timber', 'd5ad4e', .7)
    chocks = Part()
    # The artist's two main tyres sit 1.80 m apart at source Y = -2.06.
    for side in (-1, 1):
        for end in (-1, 1):
            chocks.box((1.38 + end*.235, side*.9, .066), (.14, .29, .132), amber, (0, -end*.21, 0))
    aircraft = chocks.finish('Parked liaison aircraft and chocks', coll)
    bpy.ops.object.select_all(action='DESELECT')
    for obj in [aircraft, *meshes]:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = aircraft
    bpy.ops.object.join()
    # The untextured chocks had no active UV layer before the aircraft was joined.
    # Blender's glTF exporter uses the render layer for textures without an explicit UV Map node.
    aircraft.data.uv_layers['UVMap'].active_render = True
    aircraft.location = (-35, 32, 0)
    aircraft.rotation_euler.z = math.radians(-32)
    aircraft['airfieldSolid'] = True
    for field, value in credit.items():
        aircraft[field] = value
    aircraft['changes'] = 'WW2 Fleet: simplified exterior, parking orientation and timber wheel chocks.'
