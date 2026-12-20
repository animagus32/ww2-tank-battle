"""Bake the spring scene's half-metre drive, water and collision grids without modifying the .blend.

blender -b --factory-startup tools/blender/yanxi-ferry/yanxi-ferry-spring.blend \
  --python-exit-code 1 -P tools/blender/yanxi-ferry/export_ground.py
"""
import argparse
import base64
import json
import math
from pathlib import Path
import runpy
import sys

import bpy
import numpy as np
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
BOCAGE = HERE.parent / 'bocage'
sys.path.insert(0, str(BOCAGE))
from drive_landscape import surface_tree
from mapspec import MapSpec

# Both scene builders have modules named town and landscape. Read only Yanxi's lot list.
town = runpy.run_path(str(HERE / 'town.py'))
LOTS, BUILDING_IDS = town['LOTS'], town['BUILDING_IDS']
sys.path.insert(0, str(HERE))
from crossings import MIDDLE_LANE, bridge_deck

STEP = .5
GROUND_BIAS = 300
LANDMARKS = [('松风栈', -50, 55), ('洗砚桥', -48, -5), ('砚坪', 35, 8), ('芦花渡', 14, -44)]
WEST = [(-65,-5,0,'center'), (-76,-19,48,'south'), (-86,-34,52,'south'),
        (-96,-38,15,'south'), (-99,-51,7,'south'), (-78,-43,-18,'south'),
        (-65,-44,-14,'south'), (-84,-9,80,'north'), (-80,7,72,'north'),
        (-75,23,64,'north'), (-70,35,55,'north'), (-96,-24,30,'north')]
EAST = [(49,-5,95,'center'), (24,-28,62,'south'), (37,-18,30,'south'),
        (23,-42,90,'south'), (-2,-45,4,'south'), (14,-44,10,'south'),
        (40,26,-85,'north'), (25,37,-15,'north'), (7,44,-42,'north'),
        (3,58,-90,'north'), (2,73,-83,'north'), (-12,75,2,'north')]
SPEC = MapSpec(id='yanxi', title='Yanxi Ferry', standalone=True, half_width=106, half_depth=86,
               glb='drive-yanxi.glb', surface='yanxi-ground.mjs', plaza_bounds=(26,44,1,15),
               landmarks=LANDMARKS, patrol=[(-65,-5),(-31,-5),(-10,3),(35,8),(49,-7),
                                            (23,-31),(12,-44),(-34,-51),(-84,-33),(-76,22),
                                            (-50,55),(-14,74),(3,60),(14,39),(40,26)],
               spawns={'west':WEST,'east':EAST})


def face_tree(items, accept):
    verts, faces = [], []
    for obj in items:
        offset=len(verts)
        verts.extend(obj.matrix_world @ v.co for v in obj.data.vertices)
        for p in obj.data.polygons:
            if accept(obj,p):
                faces.append([offset+k for k in p.vertices])
    return BVHTree.FromPolygons(verts,faces)


def scene_grids():
    collections=bpy.data.collections
    terrain=collections['Landscape'].objects
    routes=collections['Roads and crossings'].objects
    def named(objects, prefixes):
        return [o for o in objects if o.type=='MESH' and o.name.removeprefix('GEO-').startswith(prefixes)]
    ground=surface_tree(named(terrain,'宣岸'))
    water=surface_tree(named(terrain,('砚溪','回汀')))
    road_objects=named(routes,('茶桥','松坡','北郭','芦渡','瓮城照壁街','马市','河街'))
    roads=face_tree(road_objects,lambda o,p:p.material_index==0)
    town=collections['Houses and market'].objects
    solids=[o for o in town if o.type=='MESH' and not o.name.startswith(
        ('GEO-里坊','GEO-赶集','GEO-砚坪 · market flagstones'))]
    solids+=list(collections['City walls'].objects)
    solids+=named(routes,('洗砚桥 • Pierced','松风栈','乌篷'))
    solids+=named(terrain,('滩石','苔矶','桥头垂柳','溪柳'))
    solids+=named(collections['Spring • 杏花汛'].objects,('杏花','春帆'))
    # Pine crown cards have no physical volume. Their timber meshes include the planted trunks.
    pines=[o for o in next(c for c in collections if c.name.startswith('苍松')).objects if 'wood and cones' in o.name]
    solids+=pines
    parts={'faces':[],'bounds':[]}
    hard=surface_tree(solids,parts=parts)
    # surface_tree appends the evaluated faces of each solid in order.
    deps=bpy.context.evaluated_depsgraph_get()
    owners=[]
    for obj in solids:
        owner=BUILDING_IDS.get(obj.name.removeprefix('GEO-'))
        owners.extend([owner]*len(obj.evaluated_get(deps).data.polygons))
    assert len(owners)==len(parts['faces'])
    parts['owners']=owners
    trees=[[round(o.matrix_world.translation.x,2),round(-o.matrix_world.translation.y,2)] for o in pines]
    # Each courtyard tree begins with a stone planter. Its first four corners
    # locate the trunk even though these individually editable meshes use world coordinates.
    for o in named(town,('樟荫','榉树','秤铺巷','水槐','河柳','砚坪老樟','香樟 ·','西河柳','染坊榆','北库桑树','马市榆')):
        corners=[o.matrix_world @ v.co for v in o.data.vertices[:4]]
        trees.append([round(sum(v.x for v in corners)/4,2),round(-sum(v.y for v in corners)/4,2)])
    return ground, water, roads, hard, parts, trees


def top_at(tree,x,y):
    point=tree.ray_cast((x,y,60),(0,0,-1))[0]
    return point.z if point is not None else -math.inf


def solid_bands(tree,parts,x,y,floor):
    """As in the orchard bake, pair crossings per mesh piece before merging overlapping solids."""
    cursor=48.0
    crossings={}
    plots={}
    while cursor>floor+.016:
        p,_,face,_=tree.ray_cast((x,y,cursor),(0,0,-1))
        if p is None or p.z<floor+.015:
            break
        part=parts['faces'][face]
        if parts['owners'][face] is not None:plots[part]=parts['owners'][face]
        crossings.setdefault(part,[]).append(max(0,round((p.z-floor)*10)))
        cursor=p.z-.003
    intervals=[]
    owners=[]
    for part,heights in crossings.items():
        bottom,closed=parts['bounds'][part]
        if closed and len(heights)%2:
            heights.append(max(0,min(heights[-1],round((bottom-floor)*10))))
        # Some architectural surfaces (notably vaulted spandrels) have open end caps.
        # Both horizontal crossings still delimit a filled interval at this sample.
        first=len(intervals)
        intervals.extend(zip(heights[1::2],heights[::2]))
        if len(heights)%2:
            intervals.append((heights[-1],heights[-1]))
        owners.extend([plots.get(part)]*(len(intervals)-first))
    # Overlapping eaves have a different profile after either or both lots fall.
    cleared={}
    ids=sorted(set(plots.values()))
    for mask in range(1,1<<len(ids)):
        down=tuple(plot for i,plot in enumerate(ids) if mask&(1<<i))
        cleared[down]=merge_bands(band for band,owner in zip(intervals,owners) if owner not in down)
    return merge_bands(intervals),cleared


def merge_bands(intervals):
    merged=[]
    for lo,hi in sorted(intervals):
        if merged and lo<=merged[-1]+1:
            merged[-1]=max(hi,merged[-1])
        else:
            merged.extend((lo,hi))
    return tuple(merged)


def deck_sampler(terrain):
    ax,ay,bx,by=-59,47,-41,62
    dx,dy=bx-ax,by-ay
    ll=dx*dx+dy*dy
    za=top_at(terrain,ax,ay)+.16
    zb=top_at(terrain,bx,by)+.16
    def deck(x,y):
        if -60<=x<=-36 and abs(y+5)<=5.67:
            return bridge_deck(x)+.048
        t=((x-ax)*dx+(y-ay)*dy)/ll
        side=((y-ay)*dx-(x-ax)*dy)/math.sqrt(ll)
        if -.005<=t<=1.005 and abs(side)<=5.18:
            t=min(1,max(0,t))
            return za*(1-t)+zb*t+.42*math.sin(math.pi*t)+.095
        return -math.inf
    return deck


def bake(spec,path):
    terrain,water_tree,road_tree,hard,parts,trees=scene_grids()
    deck=deck_sampler(terrain)
    hx,hz=spec.half_width,spec.half_depth
    nx,nz=round(2*(hx+2)/STEP)+1,round(2*(hz+2)/STEP)+1
    shape=(nz,nx)
    ground=np.zeros(shape,dtype='<u2')
    roads,water,cover,shell=[np.zeros(shape,dtype='u1') for _ in range(4)]
    profile_grid=np.zeros(shape,dtype='<u2')
    profiles={}
    clearings=[[] for _ in range(len(LOTS)+1)]
    shared={}
    def clearance(bands,deep):
        body=max((hi for lo,hi in zip(bands[::2],bands[1::2]) if lo<=27),default=0)
        return min(255,max(36 if deep else 0,2*body))
    for j in range(nz):
        y=hz+2-j*STEP
        for i in range(nx):
            x=-hx-2+i*STEP
            # A submillimetre nudge keeps rays off coincident triangle and masonry edges.
            px,py=x+.00037,y+.00027
            base=top_at(terrain,px,py)
            road=top_at(road_tree,px,py)
            road=max(road,deck(x,y))
            if 21<=x<=49 and -4<=y<=20:
                road=max(road,.334)
            level=max(base,road)
            if not math.isfinite(level):
                raise ValueError(f'Ground missing at {(x,y)}')
            ground[j,i]=round(level*100)+GROUND_BIAS
            surface=top_at(water_tree,px,py)
            wet=surface>level+.015
            deep=surface-level>.28
            water[j,i]=wet
            roads[j,i]=255 if math.isfinite(road) else 0
            bands,cleared=solid_bands(hard,parts,px,py,level)
            profile_grid[j,i]=profiles.setdefault(bands,len(profiles))
            shell[j,i]=min(255,2*bands[-1]) if bands else 0
            cover[j,i]=clearance(bands,deep)
            for down,static in cleared.items():
                cells=clearings[down[0]] if len(down)==1 else shared.setdefault(down,[])
                cells.extend((j*nx+i,clearance(static,deep),profiles.setdefault(static,len(profiles))))
    # Rocky escarpments around the playable valley and the edge of a raised deck
    # retain a barrier at the drop, while the road centre remains a continuous surface.
    gz,gx=np.gradient(ground.astype(float)/100,STEP)
    steep=(np.hypot(gx,gz)>.79)&(roads==0)
    cover[steep]=np.maximum(cover[steep],30)
    for cells in [*clearings,*shared.values()]:
        assert cells
        for i in range(0,len(cells),3):
            if steep.flat[cells[i]]:cells[i+1]=max(cells[i+1],30)
    def pack(arr):return base64.b64encode(arr.tobytes()).decode()
    buildings=[[x,-y,w,d,round(-math.radians(yaw),5),False,'house'] for _,x,y,w,d,yaw,*_ in LOTS]
    buildings.append([64,-30,21.4,15.7,round(math.radians(10),5),False,'tower'])
    x0,x1,y0,y1=spec.plaza_bounds
    rows=dict(step=STEP,nx=nx,nz=nz,x=-hx-2,z=-hz-2,halfWidth=hx,halfDepth=hz,
              groundBytes=2,groundBias=GROUND_BIAS,ground=pack(ground),roads=pack(roads),
              water=pack(water),cover=pack(cover),shellCover=pack(shell),
              profileGrid=pack(profile_grid),coverProfiles=list(profiles),
              plaza=[x0,-y1,x1,-y0],buildings=buildings,buildingClearings=clearings,trees=trees,
              sharedClearings=sorted(shared.items(),key=lambda pair:len(pair[0])),
              driveRoute=[[WEST[0][0],-WEST[0][1]]]+[[x,-y] for x,y in MIDDLE_LANE],
              landmarks=[[name,x,-y] for name,x,y in spec.landmarks],
              patrol=[[x,-y] for x,y in spec.patrol],
              spawns={key:[[x,-y,round(math.radians(-degrees),6),band] for x,y,degrees,band in entries]
                      for key,entries in spec.spawns.items()})
    path.write_text('// Generated by tools/blender/yanxi-ferry/export_ground.py.\nexport const surface='
                    +json.dumps(rows,separators=(',',':'),ensure_ascii=False)+';\n')
    print(f'{path}: {nx} × {nz} samples, {len(profiles)} vertical profiles, '
          f'heights {(ground.min().item()-GROUND_BIAS)/100} to {(ground.max().item()-GROUND_BIAS)/100} m')


if __name__=='__main__':
    args=argparse.ArgumentParser()
    args.add_argument('--output',type=Path,default=HERE.parents[2]/'runtime/bocage'/SPEC.surface)
    opts=args.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    bake(SPEC,opts.output)
