"""Photo-based exterior fittings for the playable motor pool, in hull coordinates."""
import math

import bpy

from geometry import Part, TAU
from vehicles import axle, exterior_details


def sprocket(part,x,y,z,r,width,paint,spokes):
    # Two open cast wheels on one hub. The space between the rim and hub is real.
    axle(part,x,y,z,r*.34,width,'Greased steel',24)
    steps=48
    for sign in (-1,1):
        face=y+sign*width*.38
        profile=[(.94,.038),(.94,-.038),(.74,-.038),(.74,.038)]
        vertices=[(x+r*rad*math.cos(i*TAU/steps),face+offset,z+r*rad*math.sin(i*TAU/steps))
                  for rad,offset in profile for i in range(steps)]
        quads=[(j*steps+i,j*steps+(i+1)%steps,((j+1)%4)*steps+(i+1)%steps,((j+1)%4)*steps+i)
               for j in range(4) for i in range(steps)]
        part.shape(vertices,quads,paint)
        for i in range(spokes):
            a=i*TAU/spokes
            def web(rad,tangent,offset):
                return (x+r*(rad*math.cos(a)-tangent*math.sin(a)),face+offset,
                        z+r*(rad*math.sin(a)+tangent*math.cos(a)))
            part.rings([[web(rad,tangent,d) for rad,tangent in
                         ((.24,-.115),(.79,-.085),(.79,.085),(.24,.115))] for d in (.029,-.029)],paint)
        axle(part,x,face,z,r*.37,.105,paint,28)
        for i in range(8):
            a=i*TAU/8
            axle(part,x+r*.27*math.cos(a),face+sign*.062,z+r*.27*math.sin(a),.022,.022,'Greased steel',6)
        for i in range(20):
            a=i*TAU/20
            part.box((x+r*.96*math.cos(a),face,z+r*.96*math.sin(a)),
                     (r*.13,.076,r*.15),'Ground steel',(0,-a,0))


def sherman_fittings(rig):
    p=Part()
    # The cast VVSS housing bridges each pair; the lever arms remain visible below.
    outline=[(-.30,.996),(-.32,.92),(-.24,.83),(-.18,.54),(-.12,.47),
             (.12,.47),(.18,.54),(.24,.83),(.32,.92),(.30,.996)]
    for side in (-1,1):
        for x in (-1.52,0,1.52):
            p.rings([[(x+dx,side*y,z) for dx,z in (outline if side<0 else outline[::-1])]
                     for y in (1.40,1.545)],'Olive enamel')
            for dx in (-.16,0,.16):
                p.rod([(x+dx*.70,side*1.553,.54),(x+dx*.92,side*1.57,.81),
                       (x+dx,side*1.556,.932)],.029,'Olive enamel',8)
            for dx in (-.228,.228):
                axle(p,x+dx,side*1.558,.933,.030,.030,'Greased steel',6)
    coll=rig.users_collection[0]
    p.finish('M4 ribbed bogie housings',coll,rig,.006)
    body=next(o for o in rig.children if 'suspensionId' in o)
    nose=Part()
    profile=[(2.34,.51),(2.58,.506),(2.73,.58),(2.84,.70),(2.90,.86),
             (2.91,1.00),(2.86,1.14),(2.78,1.245),(2.73,1.276),(2.36,1.20)]
    nose.rings([[(2.40+(x-2.40)*scale,y,.93+(z-.93)*scale) for x,z in profile[::-1]]
                for y,scale in [(-1.105,.76),(-1.04,.94),(-.88,1),(.88,1),(1.04,.94),(1.105,.76)]],
               'Olive enamel',True)
    nose.finish('M4 rounded transmission housing',coll,body)


def panzer_nose(rig):
    coll=rig.users_collection[0]
    old=next(o for o in rig.children if 'rollingRadius' in o and o.location.x>2.4)
    pair=Part()
    for side in (-1,1):sprocket(pair,0,side*1.27,0,old['rollingRadius'],.36,'German camouflage',8)
    wheel=pair.finish('Pz IV spoked front drive wheels',coll,rig)
    wheel.location=old.location.copy();wheel['rollingRadius']=old['rollingRadius']
    bpy.data.objects.remove(old,do_unlink=True)
    body=next(o for o in rig.children if 'suspensionId' in o)
    # Replace the film's lower spare strip with the upper rack seen in IWM B 6344.
    fittings=next(o for o in body.children if o.name.startswith('GEO-Paint wear, tool clips'))
    bpy.data.objects.remove(fittings,do_unlink=True)
    exterior_details(coll,body,False,lower_spares=False)
    p=Part()
    for i in range(12):
        y=(i-5.5)*.147
        p.box((2.16,y,1.514),(.37,.139,.090),'Track shoe')
        p.box((2.16,y,1.566),(.32,.047,.043),'Ground steel')
        p.rings([[(2.16+dx*k,y+dy*k,zz) for dx,dy in
                  ((-.057,-.038),(.057,-.038),(.057,.038),(-.057,.038))]
                 for k,zz in [(1,1.563),(.52,1.658)]],'Track shoe')
    for y in (-.94,.94):
        p.rod([(1.93,y,1.47),(1.96,y,1.57),(2.32,y,1.57),(2.36,y,1.47)],.025,'Greased steel')
    p.finish('Pz IV row of glacis spare links',coll,body,.004)
