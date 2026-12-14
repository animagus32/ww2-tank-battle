"""Import prebuilt Forma-Pipe .glb prototypes into Blender meshes sharing scene MATERIALS."""
import re
from pathlib import Path
import bpy
from mathutils import Matrix

HERE = Path(__file__).resolve().parent
FORMA_BUILD = HERE / 'forma/build'
SUFFIX_RE = re.compile(r'\.\d{3}$')


def _ensure_glb(name):
    glb = FORMA_BUILD / f'{name}.glb'
    if not glb.exists():
        import build_forma_props
        build_forma_props.build_all([name])
    if not glb.exists():
        raise FileNotFoundError(f'Missing Forma GLB: {glb}')
    return glb


def _remap_materials(mesh, materials, created_mats):
    for idx, mat in enumerate(list(mesh.materials)):
        if mat is None:
            continue
        base = SUFFIX_RE.sub('', mat.name)
        target = (materials.get(base) if materials else None) or bpy.data.materials.get(base)
        if target is not None and target != mat:
            mesh.materials[idx] = target
        elif target is None and base != mat.name:
            mat.name = base
            created_mats.discard(mat)
        else:
            created_mats.discard(mat)


def _ensure_box_uvs(mesh):
    if mesh.uv_layers:
        return
    uv = mesh.uv_layers.new(name='Paint projection')
    verts = mesh.vertices
    coords = []
    for poly in mesh.polygons:
        normal = poly.normal
        axis = max(range(3), key=lambda i: abs(normal[i]))
        a, b = ((1, 2), (0, 2), (0, 1))[axis]
        mat = mesh.materials[poly.material_index] if poly.material_index < len(mesh.materials) else None
        scale = float(mat.get('tile_size', 1.0)) if mat else 1.0
        for vidx in poly.vertices:
            co = verts[vidx].co
            coords.extend((co[a] / scale, co[b] / scale))
    uv.data.foreach_set('uv', coords)


def load_forma_mesh(name, mesh_name, materials=None):
    """Load a Forma .glb as a single joined Z-up bpy.types.Mesh reusing existing scene materials."""
    glb = _ensure_glb(name)
    scene_coll = bpy.context.scene.collection
    prev_active = bpy.context.view_layer.objects.active
    prev_selected = list(bpy.context.selected_objects)

    before_objs = set(bpy.data.objects)
    before_meshes = set(bpy.data.meshes)
    before_mats = set(bpy.data.materials)

    bpy.ops.object.select_all(action='DESELECT')
    bpy.ops.import_scene.gltf(filepath=str(glb))

    new_objs = [o for o in bpy.data.objects if o not in before_objs]
    created_mats = set(bpy.data.materials) - before_mats
    mesh_objs = [o for o in new_objs if o.type == 'MESH']
    if not mesh_objs:
        raise RuntimeError(f'No mesh objects found inside Forma GLB: {glb}')

    bpy.context.view_layer.update()
    baked_objs = []
    for obj in mesh_objs:
        mw = obj.matrix_world.copy()
        obj.parent = None
        obj.matrix_world = Matrix.Identity(4)
        me = obj.data
        if me.users > 1:
            me = me.copy()
            obj.data = me
        me.transform(mw)
        me.update()
        _remap_materials(me, materials, created_mats)
        if obj.name not in scene_coll.objects:
            scene_coll.objects.link(obj)
        baked_objs.append(obj)

    bpy.ops.object.select_all(action='DESELECT')
    for obj in baked_objs:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = baked_objs[0]
    if len(baked_objs) > 1:
        bpy.ops.object.join()

    joined_obj = bpy.context.view_layer.objects.active
    result_mesh = joined_obj.data.copy()
    result_mesh.name = mesh_name
    _ensure_box_uvs(result_mesh)

    # Remove all temporary imported objects and unused temporary meshes/materials.
    for obj in list(bpy.data.objects):
        if obj not in before_objs:
            bpy.data.objects.remove(obj, do_unlink=True)
    for me in list(bpy.data.meshes):
        if me not in before_meshes and me != result_mesh and me.users == 0:
            bpy.data.meshes.remove(me)
    for mat in list(created_mats):
        if mat.users == 0:
            bpy.data.materials.remove(mat)

    bpy.ops.object.select_all(action='DESELECT')
    for obj in prev_selected:
        if obj.name in bpy.data.objects:
            obj.select_set(True)
    bpy.context.view_layer.objects.active = prev_active if (prev_active and prev_active.name in bpy.data.objects) else None
    return result_mesh


def build_merged_forma_object(name, obj_name, coll, placements, materials=None):
    """Create one merged Blender object placing instances of a Forma prototype at (x, y, z, rot_z, sx, sy, sz)."""
    proto = load_forma_mesh(name, f'_tmp_{name}', materials=materials)
    scene_coll = bpy.context.scene.collection
    prev_active = bpy.context.view_layer.objects.active
    prev_selected = list(bpy.context.selected_objects)

    temp_objs = []
    for idx, (x, y, z, rot_z, sx, sy, sz) in enumerate(placements):
        obj = bpy.data.objects.new(f'_tmp_{obj_name}_{idx}', proto.copy())
        obj.location = (x, y, z)
        obj.rotation_euler = (0.0, 0.0, rot_z)
        obj.scale = (sx, sy, sz)
        scene_coll.objects.link(obj)
        temp_objs.append(obj)

    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action='DESELECT')
    for obj in temp_objs:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = temp_objs[0]
    if len(temp_objs) > 1:
        bpy.ops.object.join()

    merged = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    merged.name = obj_name
    merged.data.name = obj_name
    if merged.name not in coll.objects:
        coll.objects.link(merged)
    if merged.name in scene_coll.objects and coll != scene_coll:
        scene_coll.objects.unlink(merged)

    if proto.users == 0:
        bpy.data.meshes.remove(proto)
    for me in list(bpy.data.meshes):
        if me != merged.data and me.name.startswith(f'_tmp_{name}') and me.users == 0:
            bpy.data.meshes.remove(me)

    bpy.ops.object.select_all(action='DESELECT')
    for obj in prev_selected:
        if obj.name in bpy.data.objects:
            obj.select_set(True)
    bpy.context.view_layer.objects.active = prev_active if (prev_active and prev_active.name in bpy.data.objects) else None
    return merged
