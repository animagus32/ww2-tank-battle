"""Art-directed recoil and wind-carried smoke for the orchard miniature."""
import math
import random

import bpy
from mathutils import Vector

from geometry import Part, MATERIALS, collection, mat, root
from landscape import elevation
from sequence import key, pulse
from story import BEATS, DURATION, FPS, UNITS, cue_times, sample


def make_forms(volume):
    flame=mat('Flash ivory','fff2aa')
    shader=MATERIALS[flame].node_tree.nodes.get('Principled BSDF')
    shader.inputs['Emission Color'].default_value=(1,.69,.28,1)
    shader.inputs['Emission Strength'].default_value=9
    radiance=volume('Muzzle radiance',(1,.54,.18),.60)
    material=MATERIALS[radiance]
    shader=material.node_tree.nodes.get('Principled Volume')
    gain=material.node_tree.nodes.new('ShaderNodeMath')
    gain.operation='MULTIPLY'
    gain.inputs[1].default_value=12
    material.node_tree.links.new(shader.inputs['Density'].links[0].from_socket,gain.inputs[0])
    material.node_tree.links.new(gain.outputs[0],shader.inputs['Emission Strength'])
    shader.inputs['Emission Color'].default_value=(1,.30,.065,1)
    forms={}
    for splayed in (False,True):
        core,halo=Part(),Part()
        core.oval((.16,0,0),(.23,.092,.085),flame,12,6,.18)
        for y,z,length in [(0,.03,.92),(.08,.06,.65),(-.08,-.05,.57)]:
            core.tube((.13,0,0),(length*(.68 if splayed else 1),y,z),.08,.003,flame,7)
        halo.oval((.44,0,0),(.54,.24,.21),radiance,12,7,.24)
        if splayed:
            for side in (-1,1):
                core.tube((-.09,side*.07,0),(-.23,side*.61,.05),.09,.004,flame,7)
                halo.oval((-.10,side*.31,.02),(.25,.42,.16),radiance,11,6,.2)
        forms['flash',splayed]=[(core,False),(halo,True)]
    for kind,name,color,density in [
        ('smoke','Layered muzzle smoke',(.64,.63,.59),2.2),
        ('wash','Roadside dust sheet',(.51,.37,.23),2.35),
        ('earth','Suspended orchard soil',(.38,.29,.19),3.05),
        ('soot','Drifting cart smoke',(.16,.16,.15),2.2),
        ('wake','Dust off the tracks',(.47,.37,.26),.92),
    ]:
        material=volume(name,color,density)
        p=Part()
        if kind=='wake':
            for i in range(4):
                u=i/3
                p.oval((-.5-2.2*u,.12*u,.25+.36*u),(.72+.45*u,.48+.31*u,.22+.27*u),material,12,7,.16)
        else:
            p.oval((0,0,0),(1,.96,1),material,14,8,.19)
        forms[kind]=[(p,True)]
    for k in range(3):
        p=Part()
        rng=random.Random(391+k)
        for _ in range(10-k*2):
            radius=rng.uniform(.023,.065)
            p.oval((rng.uniform(-.32,.32),rng.uniform(-.31,.31),rng.uniform(0,.25)),
                   (1.45*radius,radius,1.24*radius),rng.choice(['Subsoil','Cut earth','Dust']),5,3,.31,False)
        forms['clods',k]=[(p,False)]
    return forms


def recoil(unit,hull,turret,slide,times):
    coll=hull.users_collection[0]
    body=root('Sprung_body_'+unit.call,coll,parent=hull)
    body['suspensionId']=unit.call
    for part in list(hull.children):
        if part!=body and 'shoeCount' not in part and 'rollingRadius' not in part and 'GEO-Suspension ' not in part.name:
            part.parent=body
    # In the film the barrel snaps in first. The much heavier body rocks once
    # above the planted running gear, with a smaller return in the opposite direction.
    travel=.41 if unit.sherman else .47
    for t in times:
        for f,amount in [(-1,0),(0,0),(1,.91),(2,1),(3,.98),(5,.79),(8,.45),(12,.17),(16,.038),(19,0)]:
            delta=-travel*amount
            key(slide,'location',t+f/FPS,(delta,0,delta*(.038 if unit.sherman else 0)))
        yaw=math.radians(sample(unit.turret,t))
        for f,tilt in [(-1,0),(0,0),(2,.74),(4,1),(7,.49),(10,-.23),(13,-.31),(17,.09),(21,.07),(26,0)]:
            pitch=math.radians(1.22 if unit.sherman else 1.02)*tilt
            key(body,'rotation_euler',t+f/FPS,(pitch*math.sin(yaw),-pitch*math.cos(yaw),0))
            key(body,'location',t+f/FPS,(-.035*tilt*math.cos(yaw),-.035*tilt*math.sin(yaw),-.014*abs(tilt)))


def effects(rigs,volume):
    fx=collection('Battle · animated effects')
    air=collection('Atmosphere · Cycles volumes and spill light')
    forms=make_forms(volume)
    meshes={}
    def stamp(kind,label,position,parent=None,variant=None):
        anchor=root(label,fx,position,parent=parent)
        anchor['cue']=kind
        form=kind if variant is None else (kind,variant)
        for i,(part,is_volume) in enumerate(forms[form]):
            coll=air if is_volume else fx
            if (form,i) in meshes:
                o=bpy.data.objects.new('GEO-'+label+' '+str(i),meshes[form,i])
                coll.objects.link(o)
                o.parent=anchor
            else:
                o=part.finish(label+' '+str(i),coll,anchor)
                meshes[form,i]=o.data
            if is_volume:
                o.display_type='WIRE'
        return anchor

    def puff(kind,label,start,life,source,radii,thrust,drift,gain,seed):
        start=round(start*FPS)/FPS
        life=round(life*FPS)/FPS
        p=stamp(kind,label,source)
        p['birth'],p['life'],p['gain'],p['seed']=start,life,gain,seed
        ball=p.children[0]
        for f,show in [(0,False),(round(start*FPS),True),(round((start+life)*FPS),False)]:
            ball.hide_render=not show
            ball.keyframe_insert(data_path='hide_render',frame=f)
        # Keep growing as the density falls. Each lobe has its own travel and
        # wind drift, and remains in world space when the firing vehicle moves on.
        for u,opacity in [(0,0),(.10,1),(.30,.94),(.60,.53),(.82,.18),(1,0)]:
            t=start+life*u
            growth=.22+1.04*math.sqrt(u)
            key(p,'location',t,source+thrust*(1-math.exp(-5*u))+drift*(u**1.35))
            key(p,'scale',t,tuple(r*growth for r in radii))
            key(ball,'color',t,(1,1,1,opacity*gain))
        return p

    for unit in UNITS:
        hull,turret=rigs[unit.call]
        slide=next(o for o in turret.children if o.get('slide'))
        mouth=(3.426,0,2.50) if unit.sherman else (4.487,0,2.39)
        times=[cue_times(i)[0] for i,(_,who,_) in enumerate(BEATS) if who==unit.call]
        recoil(unit,hull,turret,slide,times)
        flash=stamp('flash','Flash_'+unit.call,mouth,slide,not unit.sherman)
        flash['splayed']=not unit.sherman
        pulse(flash,times,[(-1/FPS,.001),(0,1.42),(1/FPS,.59),(2/FPS,.001)])
        light=bpy.data.lights.new('Firelight '+unit.call,'POINT')
        light.color=(1,.57,.24)
        light.shadow_soft_size=.6
        lamp=bpy.data.objects.new('Muzzle spill '+unit.call,light)
        air.objects.link(lamp)
        lamp.parent=slide
        lamp.location=(mouth[0]+.24,0,mouth[2])
        for t in times:
            for f,power in [(-1,0),(0,1100),(1,270),(2,0)]:
                key(light,'energy',t+f/FPS,power)
        wake=stamp('wake','Track_dust_'+unit.call,(-2.28,0,.03),hull)
        for f in range(0,DURATION*FPS+1,12):
            t=f/FPS
            speed=abs(sample(unit.x,t+.15)-sample(unit.x,t-.15))/.30
            size=.09+min(1.9,speed*1.62)
            key(wake,'scale',t,(size,size*.96,size*.83))
    for i,(_,who,(x,y)) in enumerate(BEATS):
        t,impact=cue_times(i)
        bpy.context.scene.frame_set(round(t*FPS))
        flash=bpy.data.objects['Flash_'+who]
        origin=flash.matrix_world.translation.copy()
        forward=flash.matrix_world.to_quaternion() @ Vector((1,0,0))
        side=Vector((-forward.y,forward.x,0)).normalized()
        rng=random.Random(813+i)
        # A rolling head, side lobes and two thinner wisps close to the aperture.
        for j,(ahead,across,r,delay) in enumerate([(1.95,0,1.03,0),(1.29,-.69,.85,0),
                (1.48,.63,.94,.035),(.65,-.18,.71,.075),(2.55,.25,.89,.04),(.26,.20,.49,.14)]):
            sideways=across*(1.65 if flash['splayed'] else .88)
            thrust=ahead*forward+side*sideways+Vector((0,0,rng.uniform(-.12,.32)))
            wind=Vector((rng.uniform(1.30,2.10),rng.uniform(.42,.96),rng.uniform(.8,1.68)))
            puff('smoke','Report_%02d_%d'%(i,j),t+delay,rng.uniform(2.15,3.85),
                 origin,(r*1.16,r,r*.90),thrust,wind,rng.uniform(.66,.87),i*30+j)
        center=origin+forward*.72
        center.z=elevation(center.x,center.y)+.12
        for j,(sign,r) in enumerate([(-1,1.24),(1,1.04),(0,1.31)]):
            thrust=side*(sign*rng.uniform(1.2,1.7))+forward*rng.uniform(.42,1.45)
            puff('wash','Wash_%02d_%d'%(i,j),t+.06+j*.022,rng.uniform(1.9,2.6),
                 center,(r,r*.85,.38+.07*j),thrust,Vector((.98,.38,.40)),.52,i*30+8+j)
        ground=Vector((x,y,elevation(x,y)+.035))
        for j,(r,lift) in enumerate([(.64,1.70),(.81,.98),(1.08,.44),(.68,.65)]):
            angle=rng.uniform(0,math.tau)
            thrust=Vector((math.cos(angle)*(.23+j*.22),math.sin(angle)*(.24+j*.22),lift))
            puff('earth','Verge_%02d_%d'%(i,j),impact+j*.034,rng.uniform(2.3,3.5),ground,
                 (r,r*.86,r*(1.2 if j==0 else .77)),thrust,Vector((1.24,.61,.53)),.88,i*30+14+j)
        for j in range(3):
            clods=stamp('clods','Clods_%02d_%d'%(i,j),ground,variant=j)
            angle=rng.uniform(0,math.tau)
            toss=Vector((math.cos(angle),math.sin(angle),0))*(.85+.36*j)
            end=ground+toss
            end.z=elevation(end.x,end.y)+.035
            span=.70+.13*j
            for u in [0,.24,.48,.75,1]:
                pos=ground.lerp(end,u)
                pos.z+=(1.05+.36*j)*4*u*(1-u)
                key(clods,'location',impact+span*u,pos)
            pulse(clods,[impact],[(-1/FPS,.001),(0,.25),(.13,.83),(.37,1.22),(span,.8),(span+.16,.001)])
    # Individual wisps rise off the cart and detach into the same breeze.
    for j in range(28):
        rng=random.Random(614+j)
        start=28.46+j*.89
        r=rng.uniform(.72,1.06)*min(1,.44+j*.14)
        puff('soot','Cart_smoke_%02d'%j,start,4.7,Vector((9+rng.uniform(-.32,.32),-.50,.22)),
             (r*1.30,r,1.2*r),Vector((.26,0,1.28)),Vector((2.8,.84,3.45)),min(.89,.35+j*.12),700+j)
