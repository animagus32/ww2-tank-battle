"""Stage the eight linked vehicles, miniature effects, and the director's camera cuts."""
import json
import math
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

from geometry import collection
from landscape import elevation, lane
from story import DURATION, FPS, POSTER, SHOTS, UNITS, sample

ROOT = Path(__file__).resolve().parents[3]
VEHICLES = json.loads((ROOT / 'lib/orchard-vehicles.json').read_text())


def position(unit,t):
    x=sample(unit.x,t)
    y=lane(x,unit.branch)
    return Vector((x,y,elevation(x,y)-.010))


def orientation(unit,t):
    x=sample(unit.x,t)
    slope=(lane(x+.1,unit.branch)-lane(x-.1,unit.branch))/.2
    return math.atan(slope)+(0 if unit.sherman else math.pi)


def key(obj,prop,t,value):
    setattr(obj,prop,value)
    obj.keyframe_insert(data_path=prop,frame=round(t*FPS),group='Orchard sequence')


def pulse(obj,seconds,envelope):
    keys={0:(.001,)*3,DURATION:(.001,)*3}
    for sec in seconds:
        for offset,size in envelope:
            keys[sec+offset]=(size,)*3 if isinstance(size,(float,int)) else size
    visible=False
    for t,size in sorted(keys.items()):
        key(obj,'scale',t,size)
        next_visible=max(size)>.002
        if t==0 or next_visible!=visible:
            for child in obj.children:
                if child.display_type=='WIRE':
                    child.hide_render=not next_visible
                    child.keyframe_insert(data_path='hide_render',frame=round(t*FPS))
            visible=next_visible


def import_vehicle(kind, coll):
    before = set(bpy.data.objects)
    path = ROOT / 'runtime/bocage/tanks' / (kind + '.glb')
    bpy.ops.import_scene.gltf(filepath=str(path))
    parts = sorted(set(bpy.data.objects) - before, key=lambda obj: obj.name)
    # The packed GLBs decode positions through nested integer-scale transforms. Bake
    # these into metres, including the morph targets, before quantizing the whole set.
    joints = {obj for obj in parts if any(key in obj for key in
              ('unitId', 'suspensionId', 'turretId', 'slide', 'shoePitch', 'rollingRadius'))}
    geometry = [obj for obj in parts if obj.type == 'MESH']
    for obj in geometry:
        parent = obj.parent
        while parent not in joints:
            parent = parent.parent
        matrix = parent.matrix_world.inverted() @ obj.matrix_world
        if obj.data.users > 1:
            obj.data = obj.data.copy()
        obj.data.transform(matrix, shape_keys=True)
        obj.parent = parent
        obj.matrix_basis = Matrix.Identity(4)
    kept = joints.union(geometry)
    for obj in parts:
        if obj not in kept:
            bpy.data.objects.remove(obj, do_unlink=True)
    parts = sorted(kept, key=lambda obj: obj.name)
    for obj in parts:
        for old in list(obj.users_collection):
            old.objects.unlink(obj)
        coll.objects.link(obj)
        # Road signs convert their selected text to meshes after the vehicles are built.
        obj.select_set(False)
    return parts


def armada():
    originals = {}
    rigs = {}
    for unit in UNITS:
        kind = 'sherman' if unit.sherman else 'panzer4'
        coll = collection(('Sherman ' if unit.sherman else 'Panzer ') + unit.call)
        if kind not in originals:
            parts = import_vehicle(kind, coll)
            originals[kind] = parts
        else:
            copies = {part: part.copy() for part in originals[kind]}
            for part, obj in copies.items():
                obj.parent = copies.get(part.parent)
                coll.objects.link(obj)
            parts = list(copies.values())
        hull = next(part for part in parts if 'unitId' in part)
        body = next(part for part in parts if 'suspensionId' in part)
        turret = next(part for part in parts if 'turretId' in part)
        hull.name = ('Sherman_' if unit.sherman else 'Panzer_') + unit.call
        turret.name = 'Turret_' + unit.call
        body.name = 'Sprung_body_' + unit.call
        hull['unitId'] = body['suspensionId'] = turret['turretId'] = unit.call
        hull['changes'] = 'WW2 Fleet: scaled, rigged and animated for the orchard film.'
        for part in (hull, body, turret):
            part.rotation_mode = 'XYZ'
        # The tracks stay planted while the sprung hull rocks at each report.
        for part in list(body.children):
            if 'rollingRadius' in part or 'shoePitch' in part:
                part.parent = hull
        rigs[unit.call] = (hull, turret)
    for unit in UNITS:
        hull, turret = rigs[unit.call]
        wheels = [o for o in hull.children if 'rollingRadius' in o]
        for wheel in wheels:
            wheel.rotation_mode = 'XYZ'
        belts = []
        for belt in hull.children:
            if 'shoePitch' not in belt:
                continue
            for part in belt.children_recursive:
                if part.type == 'MESH' and part.data.shape_keys:
                    # Track phase differs per vehicle. Only these animated meshes need separate data.
                    if part.data.users > 1:
                        part.data = part.data.copy()
                    belts.append((part.data.shape_keys.key_blocks[1], belt['shoePitch']))
        if len(belts) != 2 or not wheels:
            raise ValueError(f'Missing moving running gear on {hull.name}')
        prev=position(unit,0)
        travel=0
        for f in range(DURATION*FPS+1):
            t=f/FPS
            point=position(unit,t)
            dx=point.x-prev.x
            travel+=(point-prev).length*(1 if dx*(1 if unit.sherman else -1)>=0 else -1)
            prev=point
            for target,pitch in belts:
                target.value=(travel/pitch)%1
                target.keyframe_insert(data_path='value',frame=f)
            if f%6==0:
                key(hull,'location',t,point)
                key(hull,'rotation_euler',t,(.009*math.sin(point.x*2.1),.013*math.cos(point.x*1.7),orientation(unit,t)))
                key(turret,'rotation_euler',t,(0,0,math.radians(sample(unit.turret,t))))
                for wheel in wheels:
                    key(wheel,'rotation_euler',t,(0,travel/wheel['rollingRadius'],0))
    return rigs


def director(coll,rigs):
    scene=bpy.context.scene
    units={u.call:u for u in UNITS}
    for i,shot in enumerate(SHOTS):
        finish=SHOTS[i+1].start if i+1<len(SHOTS) else DURATION
        cam=bpy.data.cameras.new('Sequence lens %02d'%(i+1))
        cam.lens=shot.lens
        cam.clip_end=2000
        o=bpy.data.objects.new('Shot_%02d'%(i+1),cam)
        coll.objects.link(o)
        o['cutTime']=round(shot.start*FPS)/FPS
        o['caption']=shot.title
        t0,t1=round(shot.start*FPS),round(finish*FPS)
        for frame in sorted(set([*range(t0,t1,8),t1])):
            t=frame/FPS
            f=(frame-t0)/(t1-t0)
            base=position(units[shot.subject],t) if shot.subject else Vector((0,0,0))
            eye=base+Vector(shot.eye).lerp(Vector(shot.end_eye),f)
            target=base+Vector(shot.look).lerp(Vector(shot.end_look),f)
            key(o,'location',t,eye)
            key(o,'rotation_euler',t,(target-eye).to_track_quat('-Z','Y').to_euler())
        marker=scene.timeline_markers.new(shot.title,frame=t0)
        marker.camera=o
    # Follow-view cameras are mounted on the hull, clear of other vehicles.
    for name,who,eye,look in [('sherman','218',(6.6,-10,4.7),(.25,0,1.45)),
                               ('panzer','413',(8.2,10.4,5.0),(.50,0,1.6))]:
        o=bpy.data.objects['Camera · '+name]
        o.parent=rigs[who][0]
        o.location=eye
        aim=Vector(look)-Vector(eye)
        o.rotation_euler=aim.to_track_quat('-Z','Y').to_euler()
        o['focusDistance']=aim.length
    scene.frame_set(round(POSTER*FPS))
