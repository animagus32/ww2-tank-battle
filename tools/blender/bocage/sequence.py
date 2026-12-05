"""Stage the eight linked vehicles, miniature effects, and the director's camera cuts."""
import math
import numpy as np

import bpy
from mathutils import Vector

from geometry import collection, root
from landscape import elevation, lane
from story import DURATION, FPS, POSTER, SHOTS, UNITS, sample
from vehicles import lettering, vehicle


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


def armada():
    originals={}
    rigs={}
    for unit in UNITS:
        if unit.sherman not in originals:
            coll=vehicle(unit.sherman,(0,0,0),0,0)
            originals[unit.sherman]=list(coll.objects)
            hull=next(o for o in coll.objects if o.parent is None)
            turret=next(o for o in coll.objects if o.type=='EMPTY' and o.parent==hull)
        else:
            coll=collection(('Sherman ' if unit.sherman else 'Panzer ')+unit.call)
            copies={}
            for source in originals[unit.sherman]:
                if 'Stencil' in source.name:
                    continue
                obj=source.copy()
                obj.animation_data_clear()
                coll.objects.link(obj)
                copies[source]=obj
            for source,obj in copies.items():
                obj.parent=copies.get(source.parent)
            hull=next(o for o in copies.values() if o.parent is None)
            turret=next(o for o in copies.values() if o.type=='EMPTY' and o.parent==hull)
            for side in (-1,1):
                if unit.sherman:
                    lettering('USA  304'+unit.call,(-1.74,side*1.168,1.76),.103,side,
                              'Ivory marking',coll,hull)
                else:
                    for y,col,outline in [(1.201,'Ivory marking',.010),(1.203,'Oxide marking',0)]:
                        lettering(unit.call,(-.05,side*y,2.40),.373,side,col,coll,turret,outline)
        hull.name=('Sherman_' if unit.sherman else 'Panzer_')+unit.call
        turret.name='Turret_'+unit.call
        hull['unitId']=unit.call
        turret['turretId']=unit.call
        rigs[unit.call]=(hull,turret)
    for unit in UNITS:
        hull,turret=rigs[unit.call]
        wheels=[o for o in hull.children if 'rollingRadius' in o]
        belts=[]
        for obj in hull.children:
            if 'shoeCount' not in obj: continue
            if obj.data.users>1:
                obj.data=obj.data.copy()
            basis=obj.shape_key_add(name='Rest')
            target=obj.shape_key_add(name='One shoe around the loop')
            coords=np.empty(len(basis.data)*3,dtype=np.float32)
            basis.data.foreach_get('co',coords)
            stride=len(basis.data)//obj['shoeCount']
            assert stride*obj['shoeCount']==len(basis.data)
            target.data.foreach_set('co',np.roll(coords.reshape(-1,3),stride,axis=0).ravel())
            belts.append((target,obj['shoePitch']))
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
