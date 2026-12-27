import {BufferGeometry,BufferAttribute,Matrix3,Matrix4,Mesh,Vector3} from '../runtime/vendor/fleet-three.mjs';

// Reuse the GLB vertex streams, including the moving tread targets. Only an
// alternate index list is needed once a 5 cm detail is smaller than a pixel.
// The same source may be instanced at different scales in a GLB.
const coarse=new WeakMap();
function distantIndices(source,world){
    const position=source.attributes.position,index=source.index.array;
    const e=world.elements;
    const sx=Math.hypot(e[0],e[1],e[2])/.05;
    const sy=Math.hypot(e[4],e[5],e[6])/.05;
    const sz=Math.hypot(e[8],e[9],e[10])/.05;
    const scale=[sx,sy,sz].map(s=>s.toPrecision(6)).join(',');
    if(!coarse.has(source))coarse.set(source,new Map());
    const variants=coarse.get(source);
    if(variants.has(scale))return variants.get(scale);
    // A whole tank fits comfortably inside 4096 five-centimetre cells per axis.
    const remap=new Uint32Array(position.count),cells=new Map();
    for(let i=0;i<position.count;i++){
        const x=Math.round(position.getX(i)*sx),y=Math.round(position.getY(i)*sy),z=Math.round(position.getZ(i)*sz);
        const key=(x*4096+y)*4096+z;
        let vertex=cells.get(key);
        if(vertex===undefined){vertex=i;cells.set(key,i);}
        remap[i]=vertex;
    }
    const indices=new index.constructor(index.length);
    let n=0;
    for(let i=0;i<index.length;i+=3){
        const a=remap[index[i]],b=remap[index[i+1]],c=remap[index[i+2]];
        if(a===b||b===c||a===c)continue;
        indices[n++]=a;indices[n++]=b;indices[n++]=c;
    }
    let result=source;
    if(n>0&&n<.75*index.length){
        result=new BufferGeometry();
        result.attributes=source.attributes;
        result.morphAttributes=source.morphAttributes;
        result.morphTargetsRelative=source.morphTargetsRelative;
        result.boundingBox=source.boundingBox;
        result.boundingSphere=source.boundingSphere;
        result.setIndex(new BufferAttribute(indices.slice(0,n),1));
    }
    variants.set(scale,result);
    return result;
}

export function prepareVehicleDetail(rig){
    const parts=[];
    rig.vehicle.traverse(mesh=>{
        const geometry=mesh.geometry;
        if(!mesh.isMesh||mesh.isSkinnedMesh||geometry.groups.length||!geometry.index||
            geometry.index.count<12000||Array.isArray(mesh.material)||mesh.material.transparent)return;
        const far=distantIndices(geometry,mesh.matrixWorld);
        if(far!==geometry)parts.push({mesh,full:geometry,far});
    });
    return parts;
}

// Road wheels are the bulk of a tracked vehicle's mesh count (20-40 separate
// meshes). Merge their rest pose into one mesh per material so distant hulls
// stop paying a draw call for every wheel; close hulls keep spinning wheels.
const supportedWheelAttributes=new Set(['position','normal','uv','uv1','color']);
const wheelLodCache=new WeakMap();

function readComponent(attr,index,component,fallback){
    if(component>=attr.itemSize)return fallback;
    // Three.js normalizes integer attributes when the getter reads them.
    return component===0?attr.getX(index):component===1?attr.getY(index):component===2?attr.getZ(index):attr.getW(index);
}
function mergeWheelParts(parts){
    const names=[];
    for(const name of ['position','normal','uv','uv1','color'])if(parts.some(part=>part.geometry.attributes[name]))names.push(name);
    for(const part of parts){
        if(!part.geometry.attributes.position)return null;
        for(const name of Object.keys(part.geometry.attributes))if(!supportedWheelAttributes.has(name))return null;
    }
    const size={position:3,normal:3,uv:2,uv1:2,color:3};
    for(const part of parts)for(const name of names){
        const attr=part.geometry.attributes[name];
        if(attr&&attr.itemSize>size[name])size[name]=attr.itemSize;
    }
    let vertexCount=0,indexCount=0;
    for(const part of parts){
        const count=part.geometry.attributes.position.count;
        vertexCount+=count;
        indexCount+=part.geometry.index?part.geometry.index.count:count;
    }
    const arrays={};
    for(const name of names)arrays[name]=new Float32Array(vertexCount*size[name]);
    const indices=new Uint32Array(indexCount);
    const v=new Vector3(),nm=new Matrix3();
    let vo=0,io=0;
    for(const part of parts){
        const g=part.geometry,a=g.attributes,n=a.position.count,m=part.matrix;
        nm.getNormalMatrix(m);
        for(let i=0;i<n;i++){
            for(const name of names){
                const attr=a[name],width=size[name],out=arrays[name],base=(vo+i)*width;
                if(name==='position'){
                    v.set(readComponent(attr,i,0,0),readComponent(attr,i,1,0),readComponent(attr,i,2,0)).applyMatrix4(m);
                    out[base]=v.x;out[base+1]=v.y;out[base+2]=v.z;
                }else if(name==='normal'){
                    if(attr)v.set(readComponent(attr,i,0,0),readComponent(attr,i,1,0),readComponent(attr,i,2,1)).applyMatrix3(nm).normalize();
                    else v.set(0,0,1);
                    out[base]=v.x;out[base+1]=v.y;out[base+2]=v.z;
                }else{
                    const fallback=name==='color'?1:0;
                    for(let c=0;c<width;c++)out[base+c]=attr?readComponent(attr,i,c,fallback):fallback;
                }
            }
        }
        const index=g.index;
        for(let i=0;i<(index?index.count:n);i++)indices[io++]=vo+(index?index.getX(i):i);
        vo+=n;
    }
    const geometry=new BufferGeometry();
    for(const name of names)geometry.setAttribute(name,new BufferAttribute(arrays[name],size[name]));
    geometry.setIndex(new BufferAttribute(indices,1));
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
}

export function buildWheelLod(rig,prototype){
    if(!rig.body||!rig.wheels?.length)return null;
    const panelOf=new Map();
    for(const panel of rig.panels)panelOf.set(panel.mesh,panel);
    rig.body.updateMatrixWorld(true);
    const invBody=new Matrix4().copy(rig.body.matrixWorld).invert();
    const groups=new Map(),wheelMeshes=[];
    let valid=true;
    for(const node of rig.wheels){
        node.traverse(mesh=>{
            if(!mesh.isMesh)return;
            wheelMeshes.push(mesh);
            if(!valid)return;
            const panel=panelOf.get(mesh);
            if(!panel||Array.isArray(panel.base)||Array.isArray(mesh.material)||
                mesh.morphTargetInfluences?.length||!mesh.geometry?.attributes?.position){valid=false;return;}
            for(const name of Object.keys(mesh.geometry.attributes))if(!supportedWheelAttributes.has(name)){valid=false;return;}
            let list=groups.get(panel.base);
            if(!list){list=[];groups.set(panel.base,list);}
            list.push({geometry:mesh.geometry,matrix:new Matrix4().multiplyMatrices(invBody,mesh.matrixWorld),mesh,panel});
        });
    }
    if(!valid||!groups.size)return null;
    let cache=wheelLodCache.get(prototype);
    if(!cache)wheelLodCache.set(prototype,cache=new Map());
    const built=[];
    for(const [base,list] of groups){
        let geometry=cache.get(base);
        if(geometry===undefined){
            geometry=mergeWheelParts(list);
            cache.set(base,geometry);
        }
        if(!geometry)return null;
        built.push({base,geometry,panel:list[0].panel});
    }
    const meshes=[];
    for(const {base,geometry,panel} of built){
        const mesh=new Mesh(geometry,panel.mesh.material);
        mesh.name='Merged road wheels';
        mesh.castShadow=true;mesh.receiveShadow=true;mesh.visible=false;mesh.matrixAutoUpdate=false;
        rig.body.add(mesh);
        rig.panels.push({mesh,base,source:panel.source});
        meshes.push(mesh);
    }
    // Individual wheels sit inside the track and hull shadow; dropping their
    // shadow submission keeps the merged LOD from adding a second shadow cost.
    for(const mesh of wheelMeshes)mesh.castShadow=false;
    return {active:false,meshes,nodes:rig.wheels};
}

export function updateVehicleDetail(rig,pixelsPerMetre){
    // Two thresholds prevent flicker near the switch. The scope's narrower
    // field of view immediately restores the original parts on the same frame.
    // The flexible antenna and lamp rims are only 1–3 cm wide. Cull
    // fittings independently while the rest of the model still uses full LOD.
    const tiny=pixelsPerMetre<(rig.tinyFittings?34:28);
    if(Boolean(rig.tinyFittings)!==tiny){
        rig.tinyFittings=tiny;
        if(rig.antennaTip)rig.antenna.visible=!tiny;
        for(const lamp of rig.headlights??[])lamp.visible=!tiny;
    }
    const wheelLod=rig.wheelLod;
    const mergeWheels=Boolean(wheelLod)&&pixelsPerMetre<(wheelLod.active?24:18);
    if(wheelLod&&mergeWheels!==wheelLod.active){
        wheelLod.active=mergeWheels;
        for(const mesh of wheelLod.meshes)mesh.visible=mergeWheels;
        for(const node of wheelLod.nodes)node.visible=!mergeWheels;
    }
    const distant=pixelsPerMetre<(rig.distant?14:11);
    if(Boolean(rig.distant)===distant)return;
    rig.distant=distant;
    rig.detailParts??=prepareVehicleDetail(rig);
    for(const part of rig.detailParts)part.mesh.geometry=distant?part.far:part.full;
}
