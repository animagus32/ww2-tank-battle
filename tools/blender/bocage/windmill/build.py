# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2,<3", "pillow>=11,<14", "trimesh>=4.8,<6"]
# ///
"""Rebuild Windmill Hill with: uv run tools/blender/bocage/windmill/build.py"""
import base64
from collections import defaultdict
import json
import math
from pathlib import Path
import random
import shutil
import subprocess
import sys
import tempfile

import numpy as np
import trimesh
from PIL import ImageChops

from landscape import (BRIDGE_Z, EXTENT_X, EXTENT_Z, HALF_X, HALF_Z,
                       flower_plot, height, paint_gardens, paint_ground, terrain_mesh)

HERE = Path(__file__).resolve().parent
sys.path.append(str(HERE.parent))  # Shared procedural hawthorn atlas.
from field_edges import build_field_edges

OUTPUT = HERE.parents[3]/'runtime/bocage'
STEP = .5
NX, NZ = int(2*HALF_X/STEP)+1, int(2*HALF_Z/STEP)+1


def pose(x=0, y=0, z=0, yaw=0, roll=0, scale=(1,1,1)):
    a,b=np.radians([yaw,roll])
    ca,sa,cb,sb=np.cos(a),np.sin(a),np.cos(b),np.sin(b)
    result=np.eye(4)
    result[:3,:3]=np.array([[ca*cb,-ca*sb,sa],[sb,cb,0],[-sa*cb,sa*sb,ca]])*scale
    result[:3,3]=x,y,z
    return result


def on_ground(x,z,**kw):
    return pose(x,float(height(x,z)),z,**kw)


class Surface:
    """Rasterise vertical intervals of the same closed solids used for the scenery."""
    def __init__(self):
        self.columns=defaultdict(list)
        self.trees=[]
        self.buildings=[]
        self.plot=None
        self.props=[]
        self.gates=[]
        self.ride_rise=np.zeros((NZ,NX),dtype='u1')

    def rasterise(self, vertices, faces, *, drive_surface=False, blocks_drive=True):
        ij=np.ceil((vertices.min(axis=0)[[0,2]]+[HALF_X,HALF_Z])/STEP).astype(int)
        end=np.floor((vertices.max(axis=0)[[0,2]]+[HALF_X,HALF_Z])/STEP).astype(int)
        left,top=np.maximum(ij,0)
        right,bottom=np.minimum(end,[NX-1,NZ-1])
        if left>right or top>bottom: return
        xs=np.arange(left,right+1)*STEP-HALF_X
        zs=np.arange(top,bottom+1)*STEP-HALF_Z
        x,z=np.meshgrid(xs,zs)
        low=np.full_like(x,np.inf)
        high=np.full_like(x,-np.inf)
        for a,b,c in vertices[faces]:
            ux,uy,uz=b-a
            vx,vy,vz=c-a
            det=ux*vz-uz*vx
            if abs(det)<1e-8: continue
            s=((x-a[0])*vz-(z-a[2])*vx)/det
            t=((z-a[2])*ux-(x-a[0])*uz)/det
            inside=(s>=-1e-6)&(t>=-1e-6)&(s+t<=1.000001)
            y=a[1]+uy*s+vy*t
            np.minimum(low,y,out=low,where=inside)
            np.maximum(high,y,out=high,where=inside)
        terrain=height(x,z)
        if drive_surface:
            rise=np.rint(np.maximum(high-terrain,0)*100).clip(0,255).astype('u1')
            region=self.ride_rise[top:bottom+1,left:right+1]
            np.maximum(region,rise,out=region)
            return
        for row,col in zip(*np.where(high>=terrain)):
            lo=max(0,round(10*(low[row,col]-terrain[row,col])))
            hi=max(lo,round(10*(high[row,col]-terrain[row,col])))
            self.columns[(row+top)*NX+col+left].append((lo,hi,blocks_drive,self.plot))

    def data(self,mask,scale):
        cover=np.zeros(NX*NZ,dtype='u1')
        profiles={():0}
        profile_grid=np.zeros(NX*NZ,dtype='<u2')
        # Preserve adjacent field banks, bridge masonry and the exact vertical
        # profile underneath the sails, even outside the tower footprint.
        clearings=[[] for _ in self.buildings]
        def sample(k,intervals):
            bands=[]
            body=0
            rise=round(int(self.ride_rise.flat[k])/10)
            for lo,hi,blocks_drive,_ in intervals:
                if hi<rise: continue
                lo,hi=max(0,lo-rise),hi-rise
                if bands and lo<=bands[-1]+1:
                    bands[-1]=max(hi,bands[-1])
                else:
                    bands.extend([lo,hi])
                if blocks_drive and lo<=31: body=max(body,hi*2)
            return min(255,body),profiles.setdefault(tuple(bands),len(profiles))
        for k,intervals in self.columns.items():
            intervals.sort(key=lambda row:row[:3])
            cover[k],profile_grid[k]=sample(k,intervals)
            for plot in {row[3] for row in intervals if row[3] is not None}:
                clearings[plot].extend((int(k),*sample(k,[row for row in intervals if row[3]!=plot])))
        heights=np.asarray([min(255,2*b[-1]) if b else 0 for b in profiles],dtype='u1')
        shell=heights[profile_grid]
        xs=np.arange(NX)*STEP-HALF_X
        zs=np.arange(NZ)*STEP-HALF_Z
        ground=np.rint(height(*np.meshgrid(xs,zs))*100+40).astype('u1')
        pix_x=np.rint((xs+EXTENT_X)*scale).astype(int)
        pix_z=np.rint((zs+EXTENT_Z)*scale).astype(int)
        roads=np.asarray(mask)[np.ix_(pix_z,pix_x)]
        def pack(grid):
            return base64.b64encode(grid.tobytes()).decode('ascii')
        return dict(step=STEP,nx=NX,nz=NZ,x=-HALF_X,z=-HALF_Z,halfWidth=HALF_X,halfDepth=HALF_Z,
                    ground=pack(ground),rideRise=pack(self.ride_rise),cover=pack(cover),roads=pack(roads),shellCover=pack(shell),
                    profileGrid=pack(profile_grid),coverProfiles=list(profiles),
                    trees=self.trees,buildings=self.buildings,buildingClearings=clearings,props=self.props,gates=self.gates,plaza=[-9,-9,9,9],
                    landmarks=[['风车广场',0,0],['谷仓',-89,-24],['牧场',89,-24],['石拱桥',0,BRIDGE_Z],['向日葵田',-51,-59]],
                    patrol=[[-75,0],[-55,-44],[0,-41],[55,-46],[76,0],[58,48],[0,52],[0,23],[-55,45],[0,0]])


class Village:
    def __init__(self,kit,surface):
        self.parts=defaultdict(list)
        self.batches=defaultdict(list)
        self.sails=defaultdict(list)
        self.plots=defaultdict(lambda:defaultdict(list))
        self.breakables=[]
        self.materials={}
        self.surface=surface
        # Forma exports Y-up glTF, including local transforms for repeated meshes.
        for name in sorted(kit.graph.nodes_geometry):
            transform,geom=kit.graph[name]
            mesh=kit.geometry[geom]
            mat=mesh.visual.material
            self.materials[mat.name]=mat
            self.parts[name.split('_')[0]].append((name,mesh,transform))
        self.rng=random.Random(1944)

    def place(self,model,world,palette=None,solid=True):
        for name,mesh,local in self.parts[model]:
            matrix=world@local
            points=trimesh.transform_points(mesh.vertices,matrix)
            normals=mesh.vertex_normals@np.linalg.inv(matrix[:3,:3])
            normals/=np.maximum(1e-8,np.linalg.norm(normals,axis=1,keepdims=True))
            mat=mesh.visual.material.name
            material=(palette or {}).get(mat,mat)
            if model in ('sail','batten'):
                # Preserve the mill's axle as a pivot while still batching by
                # material. Rasterise the original world-space pose below.
                self.sails[material].append((points-self.hub[:3,3],normals,mesh.faces))
            else:
                batches=self.batches if self.surface.plot is None else self.plots[self.surface.plot]
                batches[material].append((points,normals,mesh.faces))
            if solid and (model not in ('tree','poplar') or name.endswith('trunk')):
                self.surface.rasterise(points,mesh.faces)

    def breakable(self,key,model,x,z,yaw,half_x,half_z):
        self.surface.gates.append(dict(id=key,kind=model,x=x,z=z,angle=-math.radians(yaw),
                                       halfX=half_x,halfZ=half_z))
        self.breakables.append((key,model,on_ground(x,z,yaw=yaw)))

    def cottage(self,x,z,yaw,scale,kind='house',blue=False):
        world=on_ground(x,z,yaw=yaw,scale=scale)
        palette={'Terracotta pantiles':'Slate blue'} if blue else {}
        self.surface.plot=len(self.surface.buildings)
        self.place('house',world,palette)
        for side in [-1,1]:
            for u in [-2.38,2.38]:
                facade=world@pose(u,1.55,3.61*side,yaw=0 if side==1 else 180)
                self.place('window',facade,solid=False)
                if kind=='house': self.place('boxflowers',facade@pose(0,-.30,.18),solid=False)
            for v in [-1.83,1.83]:
                self.place('window',world@pose(side*4.07,1.55,v,yaw=side*90),solid=False)
        if kind=='barn':
            self.place('barnpanel',world@pose(0,.05,3.74),solid=False)
        self.surface.buildings.append([x,z,8*scale[0],7*scale[2],-math.radians(yaw),False,kind])
        self.surface.plot=None

    def landmarks(self):
        mill=on_ground(0,-20)
        self.surface.plot=len(self.surface.buildings)
        self.place('mill',mill)
        self.surface.buildings.append([0,-20,10.1,10.1,0,False,'tower'])
        for yaw in [0,90,180,270]:
            for y,rad in [(6.8,4.42),(10.7,3.99)]:
                self.place('window',mill@pose(yaw=yaw)@pose(0,y,rad,scale=(.75,.86,.8)),solid=False)
        for angle in range(0,360,18):
            self.place('baluster',mill@pose(yaw=angle)@pose(0,7.74,4.85))
        self.hub=mill@pose(0,13.25,5.43)
        for roll in [34,124,214,304]:
            blade=self.hub@pose(roll=roll)
            self.place('sail',blade)
            for h in np.arange(3.45,10.9,.80):
                self.place('batten',blade@pose(0,h,.02))
        self.surface.plot=None
        bridge=on_ground(0,BRIDGE_Z)
        for x in [-12,0,12]:
            self.place('arch',bridge@pose(x))
            for z in [-1.93,1.93]:
                for angle in range(-82,83,15):
                    self.place('voussoir',bridge@pose(x,2.5,z,roll=angle))
        for x in [-17.5,-6,6,17.5]:
            self.place('pier',bridge@pose(x))
            self.surface.props.append([x,BRIDGE_Z,2.3,4.2,0,'tower'])
        self.cottage(-89,-24,27,(1.55,1.32,1.64),'barn')
        self.cottage(89,-24,-31,(1.52,1.23,1.35),'hall',True)
        for x,z in [(-97,-31),(97,-32)]:
            self.place('silo',on_ground(x,z))
            self.surface.props.append([x,z,4.8,4.8,0,'tower'])
        for x,z,yaw,s,blue in [(-51,-15,18,1,False),(-23,-17,-9,.90,False),(23,-19,16,.93,False),
                                (52,-12,-11,.97,True),(-50,18,171,.93,False),(-21,17,-166,.89,False),
                                (22,18,166,.88,True),(53,24,199,.91,False)]:
            self.cottage(x,z,yaw,(s,s,s),blue=blue)

    def gardens(self,mask,reserved,scale):
        rng=self.rng
        pixels=mask.load()
        field_edges=reserved.load()
        def touches(bitmap,x,z,r):
            return any(bitmap[round((x+dx+EXTENT_X)*scale),round((z+dz+EXTENT_Z)*scale)]
                       for dx,dz in [(0,0),(r,0),(-r,0),(0,r),(0,-r)])
        # The small plots beyond the bridge have a separate seed from the original north field.
        for rows,plants in [(np.arange(-68,-25,1.73),rng), (np.arange(35,67,1.73),random.Random(834))]:
            for z in rows:
                for x in np.arange(-99,100,1.55):
                    u=x+.23*math.sin(z*.18)+plants.uniform(-.4,.4)
                    v=z+plants.uniform(-.45,.45)
                    if not flower_plot(u,v) or touches(pixels,u,v,1.0): continue
                    if any(math.hypot(u-bx,v-bz)<8 for bx,bz,*_ in self.surface.buildings+self.surface.props): continue
                    size=plants.uniform(.81,1.21)
                    yaw=plants.uniform(-26,44)
                    if not touches(field_edges,u,v,.65):
                        self.place('flower',on_ground(u,v,yaw=yaw,scale=(size,size,size)),solid=False)
        # Break up the village lawns with low masonry, leaving all junctions open.
        for x,z,turn in [(-24,-9,8),(24,-10,-9),(-23,10,-7),(24,11,9),(-50,9,13),(54,13,-21),
                         (-49,-22,10),(55,-23,-9),(-18,30,13),(19,30,-15)]:
            for off in [-2.87,2.87]:
                angle=math.radians(turn)
                bx,bz=x+off*math.cos(angle),z-off*math.sin(angle)
                self.place('wall',on_ground(bx,bz,yaw=turn))
                self.surface.props.append([bx,bz,5.78,1.02,-angle,'wall'])
        # Short runs of split rails border the northern fields; openings remain between runs.
        for run,(start,z,slope) in enumerate([(-64,-56,-.07),(-36,-57,.15),(19,-56,-.10),(45,-55,.08),
                                              (-58,-33,-.08),(47,-32,.10)]):
            for n in range(4):
                x=start+4*n
                bz=z+slope*4*n
                if not touches(field_edges,x,bz,2.2):
                    self.breakable(f'windmill-fence-{run}-{n}','fence',x,bz,-math.degrees(math.atan(slope)),2.11,.20)
        for i,(x,z,yaw) in enumerate(((-74,-9,12),(76,-8,-8))):
            self.breakable(f'windmill-case-{i}','crate',x,z,yaw,.84,.56)
        # Groups at the road bends frame the landmarks, with taller cypresses along the field edges.
        groups=[(-61,-15),(-19,-28),(18,-28),(62,-17),(-58,18),(-32,28),(35,29),(64,16),
                (-49,-64),(48,-65),(-94,39),(95,38),(-60,65),(55,66)]
        occupied=[]
        for gx,gz in groups:
            for _ in range(8):
                x,z=round(gx+rng.uniform(-8,8),2),round(gz+rng.uniform(-5,5),2)
                if touches(pixels,x,z,3.6) or any(math.hypot(x-a,z-b)<5.2 for a,b in occupied): continue
                if any(math.hypot(x-a,z-b)<max(w,d)*.64+1 for a,b,w,d,*_ in self.surface.buildings): continue
                k=rng.uniform(.8,1.18)
                yaw=rng.uniform(0,360)
                occupied.append((x,z))
                if touches(field_edges,x,z,2.2): continue
                self.place('tree',on_ground(x,z,yaw=yaw,scale=(k,k,k)))
                self.surface.trees.append([x,z])
        for side in [-1,1]:
            for x in [-98,-83,-65,-43,-20,0,22,44,63,84,98]:
                z=side*rng.uniform(75,83)
                for dx in [0,3.3,7.4]:
                    k=rng.uniform(.87,1.26)
                    self.place('poplar',on_ground(x+dx,z+rng.uniform(-1.8,1.8),scale=(k,k,k)),solid=False)

    def scene(self,ground):
        scene=trimesh.Scene()
        scene.add_geometry(ground,node_name='Painted pastures')
        for key,model,world in self.breakables:
            scene.graph.update(frame_from=scene.graph.base_frame,frame_to=key,matrix=world,
                               metadata={'gateId':key,'woodKind':model})
            for name,mesh,local in self.parts[model]:
                scene.add_geometry(mesh,node_name=key+'-'+name,parent_node_name=key,transform=local)
        scene.graph.update(frame_from=scene.graph.base_frame,frame_to='Mill axle',matrix=self.hub,
                           metadata={'millSails':True,'siteId':0})
        for plot,batches in self.plots.items():
            root=f'Building {plot}'
            scene.graph.update(frame_from=scene.graph.base_frame,frame_to=root,matrix=pose(),
                               metadata={'siteId':plot})
            self.add_batches(scene,batches,root)
        self.add_batches(scene,self.batches)
        self.add_batches(scene,self.sails,'Mill axle')
        return scene

    def add_batches(self,scene,batches,parent=None):
        for name,parts in batches.items():
            points,normals,faces=zip(*parts)
            offsets=np.cumsum([0]+[len(p) for p in points[:-1]])
            faces=np.vstack([f+i for f,i in zip(faces,offsets)])
            mesh=trimesh.Trimesh(np.vstack(points),faces,vertex_normals=np.vstack(normals),process=False,
                visual=trimesh.visual.TextureVisuals(material=self.materials[name]))
            scene.add_geometry(mesh,node_name=(('Sails' if parent=='Mill axle' else parent)+' '+name if parent else name),parent_node_name=parent)


def cli(binary,package):
    local=shutil.which(binary)
    return [local] if local else ['npx','--yes','--package',package,'--',binary]


def main():
    with tempfile.TemporaryDirectory(prefix='windmill-hill-') as tmp:
        tmp=Path(tmp)
        kit_path=tmp/'kit.glb'
        subprocess.run([*cli('forma','forma-3d@0.4.6'),'eval','--strict','--scene','--out',
                        str(kit_path),str(HERE/'village.forma')],check=True)
        surface=Surface()
        village=Village(trimesh.load_scene(kit_path,process=False),surface)
        texture,mask,crossings,scale=paint_ground()
        texture.format='JPEG'
        village.landmarks()
        banks,sprays,bank_mask=build_field_edges(surface,texture,scale)
        village.gardens(mask,ImageChops.lighter(crossings,bank_mask),scale)
        paint_gardens(texture,scale,surface)
        scene=village.scene(terrain_mesh(texture))
        scene.add_geometry(banks,node_name='Grassed field banks and hedge crowns')
        scene.add_geometry(sprays,node_name='Hawthorn branches on the field banks')
        scene.export(tmp/'land.glb')
        packed=tmp/'drive-windmill.glb'
        subprocess.run([*cli('gltfpack','gltfpack@1.3.0'),'-i',str(tmp/'land.glb'),'-o',str(packed),
                        '-c','-ce','ext','-kn','-ke','-vpf','-vp','16'],check=True)
        data=json.dumps(surface.data(ImageChops.lighter(mask,crossings),scale),ensure_ascii=False,separators=(',',':'))
        shutil.copyfile(packed,OUTPUT/packed.name)
        (OUTPUT/'windmill-ground.mjs').write_text('// Generated by windmill/build.py.\nexport const surface='+data+';\n')
        print(f'{packed.name}: {packed.stat().st_size:,} bytes, {len(scene.geometry)} material batches')


if __name__=='__main__':
    main()
