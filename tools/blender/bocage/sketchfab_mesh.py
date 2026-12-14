"""Prepare embedded artist textures and recover connected parts across glTF primitive seams."""
import json
import struct
import subprocess

import bpy
import numpy as np


def compact_source(source, dest, *, static=False):
    with source.open('rb') as stream:
        _, _, _, size, _ = struct.unpack('<4sIII4s', stream.read(20))
        doc = json.loads(stream.read(size))
        stream.read(8)
        binary = stream.read()
    if static:
        doc.pop('animations', None)
    images = {im['bufferView']: im for im in doc.get('images', [])}
    colors = {doc['textures'][m['pbrMetallicRoughness']['baseColorTexture']['index']]['source']
              for m in doc['materials'] if 'baseColorTexture' in m['pbrMetallicRoughness']}
    # Alpha-tested materials keep a PNG base colour, or the JPEG rewrite drops their cutouts.
    cutouts = {doc['textures'][m['pbrMetallicRoughness']['baseColorTexture']['index']]['source']
               for m in doc['materials']
               if m.get('alphaMode') in ('BLEND', 'MASK') and 'baseColorTexture' in m['pbrMetallicRoughness']}
    out = bytearray()
    for idx, view in enumerate(doc['bufferViews']):
        start = view.get('byteOffset', 0)
        chunk = binary[start:start + view['byteLength']]
        if idx in images:
            im = images[idx]
            index = doc['images'].index(im)
            alpha = (source.stem == 'm24-chaffee' and index in colors) or (source.stem in {'kv-1-e', 'sdkfz-222', 'm8-greyhound', 'm4a2', 'm4-sherman-us'} and index in cutouts)
            codec = ['-c:v', 'png'] if alpha else ['-c:v', 'mjpeg', '-q:v', '3', '-pix_fmt', 'yuvj444p']
            chunk = subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-i', 'pipe:0',
                                    '-vf', "scale=w='min(iw,1024)':h='min(ih,1024)':force_original_aspect_ratio=decrease",
                                    '-frames:v', '1', *codec, '-f', 'image2pipe', 'pipe:1'],
                                   input=chunk, stdout=subprocess.PIPE, check=True).stdout
            im['mimeType'] = 'image/png' if alpha else 'image/jpeg'
        out.extend(bytes(-len(out) % 4))
        view.update(byteOffset=len(out), byteLength=len(chunk))
        out.extend(chunk)
    out.extend(bytes(-len(out) % 4))
    doc['buffers'][0]['byteLength'] = len(out)
    for mat in doc.get('materials', []):
        if mat.get('alphaMode') == 'BLEND':
            mat['alphaMode'] = 'MASK'
            # KV-1E's lamp glass is already 46% opaque, so a 0.5 cutoff would cut all of it.
            mat.setdefault('alphaCutoff', .05 if source.stem == 'kv-1-e' else .5)
    meta = json.dumps(doc, separators=(',', ':')).encode()
    meta += b' ' * (-len(meta) % 4)
    with dest.open('wb') as stream:
        stream.write(struct.pack('<4sIII4s', b'glTF', 2, 28 + len(meta) + len(out), len(meta), b'JSON'))
        stream.write(meta)
        stream.write(struct.pack('<I4s', len(out), b'BIN\0'))
        stream.write(out)
    return doc['asset']['extras']


def array(collection, property_name, width, dtype=np.float32):
    data = np.empty((len(collection), width), dtype=dtype)
    collection.foreach_get(property_name, data.ravel())
    return data


def read_part(obj):
    mesh = obj.data
    mesh.calc_loop_triangles()
    faces = array(mesh.loop_triangles, 'vertices', 3, np.int32)
    loops = array(mesh.loop_triangles, 'loops', 3, np.int32)
    world = np.asarray(obj.matrix_world)
    if np.linalg.det(world[:3, :3]) < 0:
        faces, loops = faces[:, ::-1], loops[:, ::-1]
    points = array(mesh.vertices, 'co', 3) @ world[:3, :3].T + world[:3, 3]
    normals = array(mesh.corner_normals, 'vector', 3)[loops] @ np.linalg.inv(world[:3, :3])
    normals /= np.maximum(np.linalg.norm(normals, axis=2, keepdims=True), 1e-12)
    uv = array(mesh.uv_layers.active.data, 'uv', 2)[loops] if mesh.uv_layers.active else np.zeros((*loops.shape, 2))
    return points, faces, normals, uv


def connected_parts(points, faces):
    # The Sketchfab converter splits OBJ geometry at seams and the 16-bit index limit.
    _, welded = np.unique(np.rint(points * 1e5).astype(np.int64), axis=0, return_inverse=True)
    triangles = welded.ravel()[faces]
    parents = np.arange(welded.max() + 1)
    left, right = triangles.ravel(), triangles[:, [1, 2, 0]].ravel()
    while True:
        a, b = parents[left], parents[right]
        if np.array_equal(a, b):
            break
        np.minimum.at(parents, np.maximum(a, b), np.minimum(a, b))
        while not np.array_equal(parents, parents[parents]):
            parents = parents[parents]
    labels = parents[triangles[:, 0]]
    order = np.argsort(labels, kind='stable')
    return np.split(order, np.flatnonzero(np.diff(labels[order])) + 1)


def rebuild(name, pieces, parent, origin, material):
    coords, triangles, uvs, normals = [], [], [], []
    start = 0
    for points, faces, norm, uv, indices in pieces:
        vertices, remap = np.unique(faces[indices], return_inverse=True)
        coords.append(points[vertices] - origin)
        triangles.append(remap.reshape(-1, 3) + start)
        normals.append(norm[indices].reshape(-1, 3))
        uvs.append(uv[indices].reshape(-1, 2))
        start += len(vertices)
    v, t = np.concatenate(coords).astype('f'), np.concatenate(triangles).astype('i')
    mesh = bpy.data.meshes.new(name)
    mesh.vertices.add(len(v))
    mesh.vertices.foreach_set('co', v.ravel())
    mesh.loops.add(t.size)
    mesh.loops.foreach_set('vertex_index', t.ravel())
    mesh.polygons.add(len(t))
    mesh.polygons.foreach_set('loop_start', np.arange(0, t.size, 3, dtype='i'))
    mesh.update(calc_edges=True)
    mesh.uv_layers.new().data.foreach_set('uv', np.concatenate(uvs).astype('f').ravel())
    mesh.polygons.foreach_set('use_smooth', np.ones(len(t), dtype=bool))
    mesh.normals_split_custom_set(np.concatenate(normals).tolist())
    mesh.materials.append(material)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    return obj, v
