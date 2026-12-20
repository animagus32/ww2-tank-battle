"""Export spring Yanxi Ferry as a tiled, vertex-painted game environment.

blender --background --factory-startup --python tools/blender/yanxi-ferry/export_web.py
Optional Blender script arguments: -- --source FILE.blend --out FILE.glb
"""
import argparse
import json
import math
import os
from pathlib import Path
import runpy
import shutil
import struct
import subprocess
import sys
import tempfile
from collections import defaultdict

import bpy
import numpy as np


HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
SOURCE = HERE / 'yanxi-ferry-spring.blend'
OUTPUT = ROOT / 'runtime' / 'bocage' / 'drive-yanxi.glb'
PINE_GROUP = '苍松 • Wind-bent pine groves'
INK = 'Yanxi pigment'
SIGN_PREFIX = 'Yanxi inscription — '
BUILDING_IDS = runpy.run_path(str(HERE/'town.py'))['BUILDING_IDS']


def values(items, prop, size=1, dtype=np.float32):
    data = np.empty((len(items),size), dtype=dtype)
    items.foreach_get(prop, data.ravel())
    return data


def colors(material):
    ramps = [n for n in material.node_tree.nodes if n.type == 'VALTORGB'] if material.use_nodes else []
    if not ramps:
        color = np.array(material.diffuse_color[:3], dtype=np.float32)
        return [(color, color)]
    return [(np.array(node.color_ramp.elements[0].color[:3], dtype=np.float32),
             np.array(node.color_ramp.elements[-1].color[:3], dtype=np.float32))
            for node in ramps]


def paint_mesh(mesh, transform, material):
    """Sample the two pigment stops and the stored ink, road and mist fields."""
    coords = values(mesh.vertices,'co',3)
    matrix = np.asarray(transform, dtype=np.float32)
    x,y,z = (coords @ matrix[:3,:3].T + matrix[:3,3]).T
    # A low-frequency wash survives vertex quantisation. Screen-scale paper
    # fibres are supplied by the scene renderer, independent of tessellation.
    wash = (.50+.17*np.sin(.35*x+.16*y+.29*z)+.10*np.sin(.18*x-.46*y+.36*z)).astype(np.float32)
    lookup = values(mesh.loops,'vertex_index',dtype=np.int32).ravel()
    lengths = values(mesh.polygons,'loop_total',dtype=np.int32).ravel()
    slots = np.repeat(values(mesh.polygons,'material_index',dtype=np.int32).ravel(), lengths)
    source_materials = list(mesh.materials)
    rgba = np.ones((len(lookup),4), dtype=np.float32)
    pigment = mesh.attributes.get('Pooled mountain ink')
    pooled = values(pigment.data,'value').ravel() if pigment is not None else None
    for idx, source in enumerate(source_materials):
        if source is None:
            continue
        mask = slots == idx
        ix = lookup[mask]
        stops = colors(source)
        def interpolate(pair):
            lo,hi = pair
            return lo+(hi-lo)*wash[ix,None]
        rgb = interpolate(stops[0])
        if pooled is not None and len(stops)>1:
            rgb += (interpolate(stops[1])-rgb)*pooled[ix,None]
        rgba[mask,:3] = rgb
    mist = mesh.attributes.get('谷雾 • Valley mist')
    if mist is not None:
        rgba[:,3] = values(mist.data,'value').ravel()[lookup]
    edges = mesh.color_attributes.get('RoadWash')
    if edges is not None:
        rgba[:,3] = values(edges.data,'color',4)[lookup,0]
    for layer in list(mesh.color_attributes):
        mesh.color_attributes.remove(layer)
    ink = mesh.color_attributes.new(INK,'BYTE_COLOR','CORNER')
    ink.data.foreach_set('color',rgba.ravel())
    mesh.color_attributes.active_color = ink
    mesh.color_attributes.render_color_index = mesh.color_attributes.find(INK)
    mesh.materials.clear()
    mesh.materials.append(material)
    mesh.polygons.foreach_set('material_index',np.zeros(len(mesh.polygons),dtype=np.int32))


def game_material(category):
    material = bpy.data.materials.new('Yanxi '+category)
    material.use_nodes = True
    shader = next(n for n in material.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    shader.inputs['Base Color'].default_value = (1,1,1,1)
    shader.inputs['Roughness'].default_value = 1
    shader.inputs['Metallic'].default_value = 0
    return material


def role(collection, obj):
    name = obj.name
    if obj.type != 'MESH' or collection.startswith('Sherman') or obj.parent and obj.parent.type=='CAMERA':
        return None
    if 'Ink left by the two tracks' in name:
        return None
    if obj.data.attributes.get('谷雾 • Valley mist') is not None:
        return 'mist'
    if 'Deep water' in name or 'Heron pools' in name:
        return 'water'
    if 'Paper banks' in name or 'Paper horizon' in name:
        return 'earth'
    if obj.data.color_attributes.get('RoadWash') is not None:
        return 'road'
    if collection==PINE_GROUP or any(token in name for token in
            ('Petals','petals','Boughs','willow','thickets','canopy','Wind-bent','sedg','崖松','花信')):
        return 'foliage'
    return 'paint'


def reduced_copy(obj, stage, ratio):
    """Collapse twigs and pollen-scale geometry once per distinct mesh."""
    if ratio>=1:
        return obj.data.copy()
    temporary = bpy.data.objects.new('Yanxi detail reduction',obj.data)
    stage.collection.objects.link(temporary)
    modifier=temporary.modifiers.new('Driving distance','DECIMATE')
    modifier.ratio=ratio
    graph=bpy.context.evaluated_depsgraph_get()
    mesh=bpy.data.meshes.new_from_object(temporary.evaluated_get(graph),depsgraph=graph)
    bpy.data.objects.remove(temporary,do_unlink=True)
    mesh.validate()
    return mesh


def make_stage(source):
    stage = bpy.data.scenes.new('Yanxi game landscape')
    bpy.context.window.scene = stage
    materials = {r:game_material(r) for r in ('paint','foliage','earth','road','water','mist')}
    tiles = defaultdict(list)
    pines = {}
    for collection in source.collection.children:
        for obj in collection.objects:
            category = role(collection.name,obj)
            if category is None:
                continue
            pine = collection.name==PINE_GROUP
            if pine and obj.data in pines:
                mesh = pines[obj.data]
            else:
                ratio = 1.0
                if pine:
                    ratio = .19 if 'pine sprays' in obj.data.name else .15
                elif 'Pigment and petals' in obj.name:
                    ratio=.32
                mesh = reduced_copy(obj,stage,ratio)
                paint_mesh(mesh,obj.matrix_world,materials[category])
                if pine:
                    pines[obj.data]=mesh
            copy = bpy.data.objects.new('Pine instance' if pine else obj.name,mesh)
            stage.collection.objects.link(copy)
            copy.matrix_world = obj.matrix_world.copy()
            if pine:
                continue
            if collection.name=='Inscriptions' or 'hand-cut seal' in obj.name:
                copy.name=SIGN_PREFIX+obj.name.removeprefix('GEO-')
                continue
            plot=BUILDING_IDS.get(obj.name.removeprefix('GEO-'))
            if plot is not None:
                copy.name='Yanxi building '+str(plot)+' '+str(len(stage.objects))
                continue
            if category in ('mist','earth','water') or 'Cinnabar above' in obj.name:
                copy.name='Yanxi '+obj.name.removeprefix('GEO-')
                continue
            center=np.asarray(obj.bound_box).mean(axis=0)
            world=np.asarray(obj.matrix_world)
            x,y,_ = world[:3,:3]@center+world[:3,3]
            tile=(category,math.floor(x/36),math.floor(y/36))
            tiles[tile].append(copy)
    stage.view_layers[0].update()
    for (category,x,y),objects in tiles.items():
        root = objects[0]
        if len(objects)>1:
            with bpy.context.temp_override(active_object=root,object=root,
                                           selected_objects=objects,selected_editable_objects=objects):
                bpy.ops.object.join()
        root.name=f'Yanxi {category} {x:+d} {y:+d}'
    return stage


def glb(path):
    data=path.read_bytes()
    length=struct.unpack_from('<I',data,12)[0]
    return json.loads(data[20:20+length]), data[28+length:]


def write_glb(path,doc,binary):
    text=json.dumps(doc,separators=(',',':'),ensure_ascii=False).encode()
    text+=b' '*(-len(text)%4)
    binary+=b'\0'*(-len(binary)%4)
    header=struct.pack('<4sIIII',b'glTF',2,28+len(text)+len(binary),len(text),0x4e4f534a)
    path.write_bytes(header+text+struct.pack('<II',len(binary),0x004e4942)+binary)


def prepare_packed_materials(path):
    doc,binary=glb(path)
    for material in doc['materials']:
        if material['name'] in ('Yanxi mist','Yanxi road'):
            material['alphaMode']='BLEND'
    write_glb(path,doc,binary)


def preserve_inscriptions(doc,binary,source_path):
    """Copy the original lettering accessors verbatim, including their positions.

    These planar strokes can have zero area after a city-scale simplification
    or quantisation. Only the lettering, signboard and cut seal need full precision.
    """
    source,payload=glb(source_path)
    target_nodes={n['name']:n for n in doc['nodes'] if 'name' in n}
    materials={m['name']:i for i,m in enumerate(doc['materials'])}
    copied={}
    def accessor(index):
        if index in copied:
            return copied[index]
        a=source['accessors'][index].copy()
        view=source['bufferViews'][a['bufferView']]
        components={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']]
        unit={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4}[a['componentType']]
        width=unit*components
        start=view.get('byteOffset',0)+a.pop('byteOffset',0)
        rows=np.ndarray((a['count'],width),dtype=np.uint8,buffer=payload,
                        offset=start,strides=(view.get('byteStride',width),1))
        binary.extend(b'\0'*(-len(binary)%4))
        a['bufferView']=len(doc['bufferViews'])
        doc['bufferViews'].append({'buffer':0,'byteOffset':len(binary),'byteLength':rows.size,
                                   'target':view['target']})
        binary.extend(rows.tobytes())
        copied[index]=len(doc['accessors'])
        doc['accessors'].append(a)
        return copied[index]
    for node in source['nodes']:
        if not node.get('name','').startswith(SIGN_PREFIX):
            continue
        target=target_nodes[node['name']]
        mesh={'name':node['name'],'primitives':[]}
        for p in source['meshes'][node['mesh']]['primitives']:
            mesh['primitives'].append({
                'material':materials[source['materials'][p['material']]['name']],
                'indices':accessor(p['indices']),
                'attributes':{name:accessor(index) for name,index in p['attributes'].items()}})
        mesh_index=target.get('mesh',len(doc['meshes']))
        if mesh_index==len(doc['meshes']):
            doc['meshes'].append(mesh)
        else:
            doc['meshes'][mesh_index]=mesh
        target.clear()
        target.update(node,mesh=mesh_index)


def finish_geometry(path,source_path):
    # Keeping the city tiles separate for frustum culling disables gltfpack's
    # global automatic instancing. Batch just the repeating pine crowns/trunks.
    # Node transforms are already in glTF coordinates at this point.
    doc,payload=glb(path)
    binary=bytearray(payload[:doc['buffers'][0]['byteLength']])
    preserve_inscriptions(doc,binary,source_path)
    groups=defaultdict(list)
    kept=[]
    for node in doc['nodes']:
        name=node.get('name','')
        if name.startswith('Yanxi building '):
            node['extras']={'siteId':int(name.split()[2])}
        elif name.startswith(SIGN_PREFIX) and name[len(SIGN_PREFIX):] in BUILDING_IDS:
            node['extras']={'siteId':BUILDING_IDS[name[len(SIGN_PREFIX):]]}
        if name.startswith('Pine instance'):
            groups[node['mesh']].append(node)
        else:
            kept.append(node)
    if any('children' in n for n in doc['nodes']):
        raise ValueError('Expected a flat tiled environment')
    for mesh,nodes in groups.items():
        attributes={}
        for field,default in [('translation',(0,0,0)),('rotation',(0,0,0,1)),('scale',(1,1,1))]:
            data=np.asarray([n.get(field,default) for n in nodes],dtype='<f4')
            binary.extend(b'\0'*(-len(binary)%4))
            view=len(doc['bufferViews'])
            doc['bufferViews'].append({'buffer':0,'byteOffset':len(binary),'byteLength':data.nbytes})
            binary.extend(data.tobytes())
            attributes[field.upper()]=len(doc['accessors'])
            doc['accessors'].append({'bufferView':view,'componentType':5126,'count':len(nodes),
                                     'type':'VEC'+str(len(default))})
        kept.append({'name':'Yanxi pines '+str(mesh),'mesh':mesh,
                     'extensions':{'EXT_mesh_gpu_instancing':{'attributes':attributes}}})
    doc['nodes']=kept
    doc['scenes'][doc.get('scene',0)]['nodes']=list(range(len(kept)))
    doc['buffers'][0]['byteLength']=len(binary)
    for key in ('extensionsUsed','extensionsRequired'):
        doc.setdefault(key,[]).append('EXT_mesh_gpu_instancing')
    write_glb(path,doc,binary)
    return doc


def export(source_path,output):
    bpy.ops.wm.open_mainfile(filepath=str(source_path))
    source=bpy.context.scene
    make_stage(source)
    output.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='.yanxi-',dir=output.parent) as temp:
        raw=Path(temp)/'pigments.glb'
        packed=Path(temp)/'compressed.glb'
        bpy.ops.export_scene.gltf(filepath=str(raw),export_format='GLB',use_active_scene=True,
            export_animations=False,export_cameras=False,export_lights=False,export_extras=False,
            export_texcoords=False,export_vertex_color='NAME',export_vertex_color_name=INK,export_all_vertex_colors=False,
            export_attributes=False,export_image_format='NONE',export_yup=True)
        prepare_packed_materials(raw)
        pack=[shutil.which('gltfpack')] if shutil.which('gltfpack') else ['npx','--yes','gltfpack@1.3.0']
        subprocess.run([*pack,'-i',str(raw),'-o',str(packed),'-c','-ce','ext',
                        '-kn','-km','-vpf','-vp','16','-si','0.38','-sp','-se','0.0025'],check=True)
        doc=finish_geometry(packed,raw)
        primitives=[p for m in doc['meshes'] for p in m['primitives']]
        if any('COLOR_0' not in p['attributes'] for p in primitives):
            raise ValueError('Packed environment lost its pigment data')
        triangles=sum(doc['accessors'][p['indices']]['count']//3 for p in primitives)
        os.replace(packed,output)
        print(f'{output}: {output.stat().st_size:,} bytes, {len(primitives)} primitives, '
              f'{triangles:,} unique triangles, {doc.get("extensionsUsed",[])}')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source',type=Path,default=SOURCE)
    parser.add_argument('--out',type=Path,default=OUTPUT)
    args=parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    export(args.source.resolve(),args.out.resolve())
