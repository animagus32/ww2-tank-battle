"""Build the playable motor pool in Blender from the credited Sketchfab downloads."""
import json
import math
from collections import defaultdict
from pathlib import Path
import subprocess
import tempfile

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from pershing import build_pershing
from sketchfab_mesh import compact_source, connected_parts, read_part, rebuild

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
CATALOG = ROOT / 'lib/orchard-vehicles.json'
SOURCES = ROOT / '参考模型/Sketchfab-坦克'
# Artist-space coordinates are Blender Z-up. Distances below register the exterior art to the game.
# file, facing along Y, scale, hull center Y, turret ring Y, elevation hinge Y/Z, hull roof, turret roof
MODELS = {
    'sherman': ('m4-sherman', -1, .92, .10, .02, -.95, 2.19, 1.98, 2.80),
    'chaffee': ('m24-chaffee', -1, .93, .28, .13, -.80, 1.89, 1.63, 2.46),
    'panzer4': ('panzer-iv', -1, .96, .25, .43, -.46, 1.94, 1.67, 2.54),
    'tiger1': ('tiger-i', 1, .91, .18, .30, 1.54, 2.26, 1.87, 3.04),
    'tiger2': ('tiger-ii', -1, .97, .20, .24, -1.22, 2.025, 1.70, 2.74),
    't34': ('t-34-85', 1, 2.1349, -.939, -.755, -.123, .898, .759, 1.084),
    'kv1': ('kv-1-e', 1, .91, .003, .475, 1.35, 2.2625, 1.70, 2.60),
    # The Italian and Soviet heavy models were authored with their own ground plane; the
    # pipeline works with the ground at z=0, so their source z is lifted by GROUND.
    'm1542': ('m15-42', 1, .001225, -73.99, 170, 970, 986.7, 713.48, 1408.75),
    'kv2': ('kv-2', -1, 5.0, .0066, -.0265, -.28, .167, .021, .291),
}
# Source z of the ground plane of the models that are not authored with the ground at z=0.
GROUND = {'m1542': -917.0049, 'kv2': -.291}
# Sources whose length runs along X: turn them onto the pipeline's Y axis, centered on this source Y.
REORIENT = {'t34': -2.300, 'kv1': 0.0}
# Smallest wheel diameter the running gear may report; a smaller part stays with the hull.
WHEEL_MIN = {'t34': .18, 'kv1': .40, 'm1542': 250.0, 'kv2': .09}
# Track centerline sampled on the source exterior, in the longitudinal/vertical plane, bottom first.
BELTS = {
    'sherman': [(-2.80,.70),(-2.70,.42),(-2.04,.04),(1.92,.04),(2.74,.53),(2.83,.77),(2.68,.99),(2.45,1.07),(-2.44,1.07),(-2.70,.98)],
    'chaffee': [(-2.12,.72),(-2.02,.48),(-1.22,.035),(1.72,.035),(2.48,.50),(2.65,.72),(2.54,.99),(2.29,1.05),(1.25,1.12),(-1.81,1.11),(-2.03,1.00)],
    'panzer4': [(-2.40,.70),(-2.29,.42),(-1.57,.025),(2.01,.025),(2.77,.31),(2.96,.57),(2.86,.81),(2.61,.91),(1.80,.99),(-1.1,1.04),(-2.04,1.10),(-2.31,.96)],
    'tiger1': [(-2.64,.58),(-2.46,.30),(-1.9,.04),(2.26,.04),(3.13,.50),(3.32,.75),(3.17,1.06),(2.85,1.19),(2.0,1.04),(0,.99),(-1.91,1.01),(-2.39,.99),(-2.59,.78)],
    'tiger2': [(-2.84,.76),(-2.64,.44),(-1.82,.035),(1.84,.035),(2.54,.33),(2.73,.60),(2.6,.85),(2.37,.95),(1.55,.86),(-1.38,.87),(-2.46,1.17),(-2.70,1.04)],
    't34': [(-1.85,.01),(-2.11,.11),(-2.26,.32),(-2.03,.44),(-1.75,.44),(-1.48,.44),(-1.2,.44),(-0.92,.44),
            (-0.64,.44),(-0.36,.44),(-0.08,.44),(0.2,.44),(0.31,.24),(0.08,.09),(-0.18,0.0),(-0.46,0.0),
            (-0.74,0.0),(-1.02,0.0),(-1.3,-.01),(-1.58,-.01)],
    'kv1': [(-2.51,.06),(-3.19,.36),(-3.34,1.01),(-2.66,1.23),(-1.91,1.29),(-1.16,1.29),(-0.42,1.29),(0.33,1.29),
            (1.08,1.29),(1.83,1.29),(2.57,1.29),(3.3,1.19),(3.3,.54),(2.7,.09),(1.97,0.0),(1.22,0.0),(0.47,0.0),
            (-0.27,0.0),(-1.02,0.0),(-1.77,0.0)],
    'm1542': [(-1430.63,-916.93),(-1958.31,-796.2),(-2461.48,-618.29),(-2433.7,-149.8),(-1907.68,-47.84),
              (-1368.43,-1.2),(-827.67,25.36),(-286.91,51.93),(253.86,78.49),(794.62,105.05),
              (1335.38,131.61),(1876.14,158.18),(2348.7,-26.89),(2265.54,-514.19),(1786.72,-765.2),
              (1276.44,-915.47),(735.03,-915.78),(193.61,-916.09),(-347.8,-916.4),(-889.22,-916.71)],
    'kv2': [(-.56,-.21),(-.57,-.09),(-.45,-.07),(-.32,-.07),(-.19,-.07),(-.06,-.07),(.07,-.07),(.2,-.07),
            (.33,-.07),(.46,-.07),(.58,-.1),(.57,-.22),(.45,-.27),(.33,-.29),(.2,-.29),(.07,-.29),
            (-.06,-.29),(-.19,-.29),(-.32,-.29),(-.45,-.28)],
}


def _resample_closed(pts, count):
    nxt = np.roll(pts, -1, axis=0)
    lens = np.linalg.norm(nxt - pts, axis=1)
    cum = np.concatenate(([0.0], np.cumsum(lens)))
    total = cum[-1]
    s = np.linspace(0.0, total, count, endpoint=False)
    idx = np.clip(np.searchsorted(cum, s, side='right') - 1, 0, len(pts) - 1)
    t = (s - cum[idx]) / np.maximum(lens[idx], 1e-12)
    return pts[idx] * (1.0 - t[:, None]) + nxt[idx] * t[:, None], total


def _smooth_closed(pts, sigma):
    rad = int(math.ceil(sigma * 3.5))
    k = np.arange(-rad, rad + 1)
    w = np.exp(-0.5 * (k / sigma) ** 2)
    w /= w.sum()
    padded = np.concatenate((pts[-rad:], pts, pts[:rad]), axis=0)
    return np.column_stack((
        np.convolve(padded[:, 0], w, mode='valid'),
        np.convolve(padded[:, 1], w, mode='valid'),
    ))


def _loop_frames(curve):
    d = np.roll(curve, -1, axis=0) - np.roll(curve, 1, axis=0)
    tangent = d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-12)
    normal = np.column_stack((-tangent[:, 1], tangent[:, 0]))
    return tangent, normal


def _project_to_loop(pts, curve):
    A = curve
    B = np.roll(curve, -1, axis=0)
    E = B - A
    L2 = np.sum(E * E, axis=1)
    L = np.sqrt(np.maximum(L2, 1e-12))
    cum = np.concatenate(([0.0], np.cumsum(L)))
    total = cum[-1]
    M = len(curve)
    _, N_loop = _loop_frames(curve)
    s_out = np.empty(len(pts), dtype=np.float64)
    n_out = np.empty(len(pts), dtype=np.float64)
    for i0 in range(0, len(pts), 4096):
        p = pts[i0:i0 + 4096]
        best_v = np.argmin((p[:, None, 0] - A[None, :, 0]) ** 2 + (p[:, None, 1] - A[None, :, 1]) ** 2, axis=1)
        best_d2 = np.full(len(p), 1e30)
        best_s = np.zeros(len(p))
        best_n = np.zeros(len(p))
        for off in (-2, -1, 0, 1):
            seg = (best_v + off) % M
            u = np.clip(np.sum((p - A[seg]) * E[seg], axis=1) / np.maximum(L2[seg], 1e-12), 0.0, 1.0)
            diff = p - (A[seg] + u[:, None] * E[seg])
            d2 = np.sum(diff * diff, axis=1)
            mask = d2 < best_d2
            best_d2[mask] = d2[mask]
            best_s[mask] = (cum[seg[mask]] + u[mask] * L[seg[mask]]) % total
            nf = N_loop[seg[mask]] * (1.0 - u[mask, None]) + N_loop[(seg[mask] + 1) % M] * u[mask, None]
            nf /= np.maximum(np.linalg.norm(nf, axis=1, keepdims=True), 1e-12)
            best_n[mask] = np.sum(diff[mask] * nf, axis=1)
        s_out[i0:i0 + 4096] = best_s
        n_out[i0:i0 + 4096] = best_n
    return s_out, n_out, cum, total


def _sample_curve(curve, cum, total, s_vals):
    M = len(curve)
    _, N_loop = _loop_frames(curve)
    s = np.mod(s_vals, total)
    idx = np.clip(np.searchsorted(cum, s, side='right') - 1, 0, M - 1)
    nxt = (idx + 1) % M
    u = (s - cum[idx]) / np.maximum(cum[idx + 1] - cum[idx], 1e-12)
    pos = curve[idx] * (1.0 - u[:, None]) + curve[nxt] * u[:, None]
    nor = N_loop[idx] * (1.0 - u[:, None]) + N_loop[nxt] * u[:, None]
    nor /= np.maximum(np.linalg.norm(nor, axis=1, keepdims=True), 1e-12)
    return pos, nor


def morph_track_belt(obj, verts, seed_artist, sign, scale, center, pitch, ground=0.0):
    """Advance track vertices along a smooth closed curve fitted to the belt silhouette."""
    seed = np.asarray(seed_artist, dtype=np.float64)
    seed = np.column_stack((sign * (seed[:, 0] - center), seed[:, 1] - ground)) * scale
    area = 0.5 * np.sum(seed[:, 0] * np.roll(seed[:, 1], -1) - np.roll(seed[:, 0], -1) * seed[:, 1])
    if area > 0:
        seed = seed[::-1].copy()

    edges_arr = np.empty(len(obj.data.edges) * 2, dtype=np.int32)
    obj.data.edges.foreach_get('vertices', edges_arr)
    edges_arr = edges_arr.reshape(-1, 2)
    xz = verts[:, [0, 2]]
    p0, p1 = xz[edges_arr[:, 0]], xz[edges_arr[:, 1]]
    elens = np.linalg.norm(p1 - p0, axis=1)
    extra = [xz]
    for ei in np.flatnonzero(elens > 0.03):
        steps = max(2, int(math.ceil(elens[ei] / 0.02)))
        ts = np.linspace(0.0, 1.0, steps, endpoint=False)[1:, None]
        extra.append(p0[ei] * (1.0 - ts) + p1[ei] * ts)
    cloud = np.vstack(extra)

    M = 512
    C, _ = _resample_closed(seed, M)
    C = _smooth_closed(C, 4.0)
    C, _ = _resample_closed(C, M)

    for sig in (4.5, 3.0, 2.0, 1.5):
        s_c, n_c, _, total = _project_to_loop(cloud, C)
        _, N_loop = _loop_frames(C)
        bins = np.floor(s_c / total * M).astype(np.int32) % M
        shift = np.zeros(M)
        has = np.zeros(M, dtype=bool)
        for b in range(M):
            d = np.abs(((bins - b + M // 2) % M) - M // 2)
            vals = n_c[d <= 2]
            if len(vals) >= 3:
                shift[b] = np.percentile(vals, 98)
                has[b] = True
        if not np.all(has):
            good = np.flatnonzero(has)
            shift = np.interp(
                np.arange(M),
                np.concatenate((good - M, good, good + M)),
                np.concatenate((shift[good], shift[good], shift[good])),
            )
        C = _smooth_closed(C + (0.75 * shift[:, None]) * N_loop, sig)
        C, _ = _resample_closed(C, M)

    _, N_outer = _loop_frames(C)
    C_mid = _smooth_closed(C - 0.035 * N_outer, 2.0)
    C_mid, _ = _resample_closed(C_mid, M)

    s_v, n_v, cum, total = _project_to_loop(xz, C_mid)
    pos1, nor1 = _sample_curve(C_mid, cum, total, s_v + pitch)
    xz1 = pos1 + n_v[:, None] * nor1
    nxt = verts.copy()
    nxt[:, 0] = xz1[:, 0]
    nxt[:, 2] = xz1[:, 1]
    return nxt


def empty(name, parent=None, **props):
    obj = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    for k, v in props.items():
        obj[k] = v.item() if isinstance(v, np.generic) else v
    return obj


def painted(name, color, metallic=0):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*color, 1)
    m.use_nodes = True
    shader = m.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (*color, 1)
    shader.inputs['Metallic'].default_value = metallic
    shader.inputs['Roughness'].default_value = .77
    return m


def weather_paint(mesh, points, material):
    # A continuous wash across the welded plates, darkening near the dusty running gear.
    x,y,z=points.T
    grain=.07*np.sin(5*x+8*y+3*z)*np.cos(7*z-2*x)
    shade=.78+.19*np.clip(z/2.2,0,1)+grain
    rgba=np.ones((len(points),4),dtype='f')
    rgba[:,:3]=shade[:,None]*np.array(material.diffuse_color[:3])
    layer=mesh.color_attributes.new('Paint', 'FLOAT_COLOR','POINT')
    layer.data.foreach_set('color',rgba.ravel())
    tree=material.node_tree
    if not tree.nodes.get('Paint'):
        color=tree.nodes.new('ShaderNodeVertexColor')
        color.name='Paint';color.layer_name='Paint'
        tree.links.new(color.outputs['Color'],tree.nodes.get('Principled BSDF').inputs['Base Color'])


def sherman_stars(turret, shell, paint):
    # Project the marking onto each curved cheek of the artist's cast turret.
    tree = BVHTree.FromPolygons([v.co for v in shell.data.vertices], [p.vertices[:] for p in shell.data.polygons])
    for side in (-1, 1):
        verts = []
        for i in range(11):
            a = (i-1)*math.pi/5 + math.pi/2
            radius = 0 if i == 0 else (.245 if i % 2 else .102)
            x, z = -.12 + math.cos(a)*radius, 2.075 + math.sin(a)*radius
            hit, _, _, _ = tree.ray_cast((x, side*3, z), (0, -side, 0))
            if hit is None:
                break
            verts.append((x, hit.y+side*.009, z))
        if len(verts) != 11:
            continue
        mesh = bpy.data.meshes.new('Painted star')
        mesh.from_pydata(verts, [], [(0, i+1, (i+1)%10+1) for i in range(10)])
        mesh.materials.append(paint)
        star = bpy.data.objects.new('GEO-M4 turret marking', mesh)
        bpy.context.collection.objects.link(star)
        star.parent = turret


def turn_source(part, ymid):
    """Rotate a source whose length runs along X onto the pipeline's Y axis, centering the hull."""
    points, faces, normals, uv = part
    turn = lambda v: np.column_stack((v[:, 1] - ymid, -v[:, 0], v[:, 2]))
    return turn(points), faces, turn(normals.reshape(-1, 3)).reshape(normals.shape), uv


def build_vehicle(kind, spec, folder):
    stem, sign, scale, center, ring, hinge, hinge_z, hull_z, roof = MODELS[kind]
    ground = GROUND.get(kind, 0.0)
    root = empty(stem, unitId=spec['rig'])
    body = empty(stem+' suspension', root, suspensionId=spec['rig'])
    turret = empty(stem+' turret', body, turretId=spec['rig'])
    mount = sign*(ring-center)*scale
    turret.location.x = mount
    slide = empty(stem+' recoil', turret, slide=True)
    local = folder/(stem+'.glb')
    credit = compact_source(SOURCES/local.name, local)
    for key in ('author', 'license', 'source'):
        root[key] = credit[key]
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(local))
    imported = set(bpy.data.objects) - before
    ymid = REORIENT.get(kind)
    batches = defaultdict(list)
    for o in sorted(imported, key=lambda o: o.name):
        if o.type == 'MESH':
            mat = o.data.materials[0]
            label = mat.name if kind in ('tiger2', 'chaffee', 't34') else o.parent.name
            part = read_part(o)
            batches[(label, mat)].append(part if ymid is None else turn_source(part, ymid))

    if kind == 'sherman':
        olive = painted('M4 olive drab', (.115,.135,.065), .25)
        rubber = painted('M4 running gear', (.052,.057,.043), .30)
        iron = painted('M4 graphite track', (.092,.087,.066), .65)
        stowage = painted('M4 deck stowage', (.19,.15,.080))
    paths = np.asarray(BELTS[kind])
    def nearest_path(yz):
        edge = np.roll(paths, -1, axis=0) - paths
        delta = yz[:, None, :] - paths
        u = np.clip(np.sum(delta*edge, axis=2)/np.sum(edge*edge, axis=1), 0, 1)
        segment = np.argmin(np.sum((delta-u[:,:,None]*edge)**2,axis=2), axis=1)
        tangent = edge[segment]
        return tangent/np.linalg.norm(tangent, axis=1, keepdims=True), np.linalg.norm((delta-u[:,:,None]*edge)[np.arange(len(yz)),segment],axis=1)

    data, wheels = [], []
    for (label, mat), chunks in batches.items():
        ps, fs, ns, us = zip(*chunks)
        offsets = np.cumsum([0]+[len(p) for p in ps[:-1]])
        p = np.concatenate(ps)
        t = np.concatenate([f+i for f,i in zip(fs,offsets)])
        norm, uv = np.concatenate(ns), np.concatenate(us)
        components = []
        label = label.lower().split('_low')[0] if kind in ('tiger1','panzer4','kv1') else label.lower()
        gear = (kind=='tiger2' and label.endswith(('.003','.004')) or kind=='chaffee' and label=='tracks'
                or kind=='sherman' and label.startswith(('wheel_road','wheel_sprocket'))
                or kind=='tiger1' and label.startswith('tigerwheel') and 'shock' not in label
                or kind=='panzer4' and (label.startswith(('wheel','roller')) or label in ('drivesprocket_001','rearidler'))
                or kind=='t34' and label=='t_detalles'
                or kind=='kv1' and label in ('katoksa','lenivets','opora','zvezda')
                or kind=='m1542' and label in ('wheels_and_bogies','rubber','rubber_2')
                or kind=='kv2' and label=='wheels')
        for idx in connected_parts(p,t):
            xyz = p[t[idx].ravel()]
            lo,hi = xyz.min(0),xyz.max(0)
            c, span = (lo+hi)*.5, hi-lo
            components.append((idx,lo,hi,c,span))
            if gear and span[2]>WHEEL_MIN.get(kind,.24) and abs(span[1]/span[2]-1)<.09:
                wheel = (round(c[1],2),round(c[2],2),round(span[2]*.5,2))
                wheels.append(wheel)
        data.append((label,mat,p,t,norm,uv,gear,components))
    # Consolidate hubs, rims and discs on a common axle.
    axles = []
    for y,z,r in sorted(wheels,key=lambda w:-w[2]):
        if not any(math.hypot(y-ay,z-az)<.055 for ay,az,_ in axles):
            axles.append((y,z,r))
    groups = defaultdict(list)
    end = []
    lateral = []
    for label,mat,p,t,norm,uv,gear,components in data:
        items = defaultdict(list)
        for idx,lo,hi,c,d in components:
            x,y,z = c
            part = 'hull'
            if kind=='sherman':
                if label.startswith('tower'):part='turret'
                if label.startswith('gunshield'):part='slide'
            elif kind=='panzer4':
                if mat.name.lower()=='turret':part='turret'
                if label in ('barrel','muzzle','gun_002'):part='slide'
            elif kind=='tiger1':
                if 'turret' in label:part='turret'
                if label=='tigercannon':part='slide'
                if label.startswith('tigerparts') and lo[2]>1.92:part='turret'
            elif kind=='chaffee':
                if label=='turret':part='turret'
                if label=='material':part='slide'
            elif kind=='tiger2' and label.endswith('grid'):
                if hi[2]>1.80 and lo[2]>1.62:part='turret'
                if y<-.98 and z>1.88 and abs(x)<.40:part='slide'
            elif kind=='t34':
                # Everything above the hull roof inside the turret's footprint turns with it.
                if label in ('t_t34','t_modulos') and lo[2]>.64 and lo[1]>-1.40:part='turret'
                if label=='t_t34' and hi[1]>-.16 and lo[2]>.78:part='slide'
            elif kind=='kv1':
                if label in ('head','defence_head','peripheral_head') or (label=='mg42' and lo[2]>2.0):part='turret'
                # The mantlet and the coaxial gun ride with the barrel.
                if label=='gun' or (label=='head' and lo[1]>ring+.35) or (label=='mg42' and lo[2]>2.0 and lo[1]>ring+.9):part='slide'
            elif kind=='m1542':
                # The Italian model keeps its gun in a group of its own and its turret in another.
                if label=='turret':part='turret'
                if label=='gun':part='slide'
            elif kind=='kv2':
                if label=='turret':
                    part='turret'
                    # The M-10 barrel is the long, narrow turret part that carries the muzzle.
                    if (hi[1]-lo[1])>.30 and (hi[0]-lo[0])<.10:part='slide'
            track = (kind=='sherman' and label.startswith('track_') or kind=='panzer4' and label=='track_001'
                     or kind=='tiger1' and label=='tigertracks' or kind=='kv1' and label=='track'
                     or kind=='m1542' and label=='track' or kind=='kv2' and label=='tracks'
                     or kind=='t34' and abs(x)>.40 and hi[2]<.46
                     and not (d[2]>WHEEL_MIN.get(kind,.24) and abs(d[1]/d[2]-1)<.09))
            if gear:
                ay,az,r=min(axles,key=lambda w:math.hypot(y-w[0],z-w[1]))
                distance=math.hypot(y-ay,z-az)
                if kind=='t34':
                    wheel=distance<.055 and abs(x)>.40
                elif kind=='kv1':
                    # A wheel is many welded parts; only those inside its rim may spin.
                    xyz=p[t[idx].ravel()]
                    wheel=distance<.055 or (abs(x)>.8 and float(np.hypot(xyz[:,1]-ay,xyz[:,2]-az).max())<=r*1.03)
                elif kind=='m1542':
                    # The Italian running gear welds its rims and bogies together, so only the
                    # parts that fit inside the disc of an axle may spin with it.
                    xyz=p[t[idx].ravel()]
                    wheel=float(np.hypot(xyz[:,1]-ay,xyz[:,2]-az).max())<=r*1.08
                elif kind=='kv2':
                    # The Soviet model's wheels carry welded brackets and sprocket teeth, so a
                    # part only spins when it fits inside the disc of the axle it belongs to.
                    xyz=p[t[idx].ravel()]
                    wheel=float(np.hypot(xyz[:,1]-ay,xyz[:,2]-az).max())<=r*1.08
                else:
                    wheel=distance<.055 or (kind not in ('chaffee','tiger2') and distance<r*1.03)
                if wheel:
                    part=('wheel',ay,az,r,1 if x>0 else -1)
                elif kind in ('chaffee','tiger2'):
                    track=nearest_path(c[None,1:])[1][0]<.17
            if track:
                # Some complete belts are one fused object; split the two sides by face.
                face_side=p[t[idx],0].mean(axis=1)>0
                for positive in (False,True):
                    faces=idx[face_side==positive]
                    if len(faces):items[('belt',1 if positive else -1)].append(faces)
                continue
            if part=='slide':
                end.append(p[t[idx].ravel()])
            items[part].append(idx)
        # Orient every rigid piece once; the game always drives along +X.
        xyz = np.column_stack((sign*(p[:,1]-center),-sign*p[:,0],p[:,2]-ground))*scale
        normals = np.stack((sign*norm[:,:,1],-sign*norm[:,:,0],norm[:,:,2]),axis=-1)
        for part,indices in items.items():
            material=mat
            if kind=='sherman':
                material=iron if isinstance(part,tuple) and part[0]=='belt' else rubber if label.startswith('wheel_road') else olive
                if label.startswith('extra_stowage'):material=stowage
            groups[(part,material)].append((xyz,t,normals,uv,np.concatenate(indices)))
    barrel=np.concatenate(end)
    front=(sign*barrel[:,1]).max()
    lip=barrel[(sign*barrel[:,1])>front-.024]
    lip_mid=(lip.min(0)+lip.max(0))*.5
    # Align the artist's slightly off-center barrel with the game's centerline.
    shift=-sign*lip_mid[0]*scale
    parents={'hull':(body,np.zeros(3)), 'turret':(turret,np.array([mount,0,0])), 'slide':(slide,np.array([mount,0,0]))}
    belts={}
    turret_shell=None
    for (part,mat),pieces in groups.items():
        if part not in parents:
            if part[0]=='belt':
                belt=empty(stem+' belt '+str(part[1]),body)
                belts[part]=belt
                parents[part]=(belt,np.zeros(3))
            else:
                _,y,z,r,side=part
                origin=np.array([sign*(y-center)*scale,0,(z-ground)*scale])
                axle=empty(stem+' axle',body,rollingRadius=r*scale,wheelSide=sign*side)
                axle.location=origin.tolist()
                parents[part]=(axle,origin)
        parent,origin=parents[part]
        obj,verts=rebuild('GEO-'+stem+' '+parent.name+' '+mat.name,pieces,parent,origin+np.array([0,shift,0]),mat)
        if kind=='sherman' and mat in (olive,stowage):
            weather_paint(obj.data,verts+origin,mat)
        if part=='turret' and kind=='sherman':turret_shell=obj
        if isinstance(part,tuple) and part[0]=='belt':
            # Move one shoe pitch along the actual loop; forward travel carries the ground run backwards.
            pitch={'sherman':.142,'panzer4':.125,'chaffee':.144,'tiger1':.151,'tiger2':.142,'t34':.1106,'kv1':.1647,
                   'm1542':126.6,'kv2':.0303}[kind]*scale
            parent['shoePitch']=pitch
            lateral.append(float(np.median(np.abs(verts[:,1]))))
            nxt=morph_track_belt(obj,verts,paths,sign,scale,center,pitch,ground)
            obj.shape_key_add(name='Rest')
            obj.shape_key_add(name='Next shoe').data.foreach_set('co',nxt.astype('f').ravel())
    for part,belt in belts.items():
        belt['trackOffset']=sign*part[1]*float(np.mean(lateral))
    if turret_shell:sherman_stars(turret,turret_shell,painted('M4 worn white marking',(.72,.72,.55)))
    for o in imported:bpy.data.objects.remove(o,do_unlink=True)
    assert len(belts)==2 and axles and end, stem
    spec.update(mount=round(mount,4),pivotX=round(sign*(hinge-ring)*scale,4),pivotZ=round((hinge_z-ground)*scale,4),
                tipX=round(float(front-sign*ring)*scale,4),tipZ=round(float(lip_mid[2]-ground)*scale,4),
                upperHull=round((hull_z-ground)*scale,4),top=round((roof-ground)*scale,4))
    print('GARAGE',stem,len(axles),'axles',spec['tipX'],spec['tipZ'],flush=True)
    return root


def export_vehicles(packer=None):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    catalog=json.loads(CATALOG.read_text())
    with tempfile.TemporaryDirectory(dir=HERE) as temp:
        folder=Path(temp)
        rigs=[build_vehicle(kind,catalog[kind],folder) for kind in MODELS]
        rigs.append(build_pershing(catalog['pershing']))
        bpy.data.orphans_purge(do_recursive=True)
        raw=folder/'arcade-tanks.glb'
        bpy.ops.export_scene.gltf(filepath=str(raw),export_animations=False,export_extras=True,
                                  export_morph_normal=False,export_yup=True,export_image_format='AUTO')
        if packer:
            packed=folder/'packed.glb'
            subprocess.run([packer,'-i',str(raw),'-o',str(packed),'-c','-ce','ext','-kn','-ke','-vtf','-vp','16',
                            '-si','0.34','-sp','-se','0.006'],check=True)
            raw=packed
        for rig,(x,y) in zip(rigs,[(-4,-6),(-4,0),(-4,6),(4,-6),(4,0),(4,6),(-4,12),(4,12),(-4,18),(4,18)]):
            rig.location=(x,y,0)
        scene=bpy.context.scene
        scene.name='Orchard motor pool'
        camera=bpy.data.objects.new('Workshop overview',bpy.data.cameras.new('Overview'))
        scene.collection.objects.link(camera)
        target=Vector((.6,3,1))
        camera.location=(12,-18,15)
        rotation=(target-camera.location).to_track_quat('-Z','Y')
        camera.rotation_euler=rotation.to_euler()
        camera.data.type='ORTHO';camera.data.ortho_scale=30
        scene.camera=camera
        scene.render.engine='BLENDER_WORKBENCH'
        scene.render.resolution_x,scene.render.resolution_y=1440,900
        scene.display.shading.color_type='TEXTURE'
        scene.display.shading.show_shadows=True
        for screen in bpy.data.screens:
            for area in screen.areas:
                if area.type=='VIEW_3D':
                    view=area.spaces.active
                    view.region_3d.view_rotation=rotation
                    view.region_3d.view_location=target
                    view.region_3d.view_distance=30
                    view.shading.color_type='TEXTURE'
                    view.overlay.show_extras=False
        native=folder/'Orchard-motor-pool.blend'
        bpy.ops.wm.save_as_mainfile(filepath=str(native),compress=True)
        metadata=json.dumps(catalog,ensure_ascii=False,indent=2)+'\n'
        native.replace(HERE/native.name)
        raw.replace(ROOT/'runtime/bocage/arcade-tanks.glb')
        CATALOG.write_text(metadata)
