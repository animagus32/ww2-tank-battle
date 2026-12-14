import * as T from '../runtime/vendor/fleet-three.mjs';

// These roles are updated independently by streetMaterials and districts.
const separate=new Set(['Road','Paving','Water','Glass','Paper','Light']);
const identity=new T.Matrix4();

function matte(node){
    if(!node.isMesh||node.isSkinnedMesh||node.isInstancedMesh||!node.visible||node.children.length)return false;
    const m=node.material,g=node.geometry;
    if(!m.isMeshStandardMaterial||m.isMeshPhysicalMaterial||separate.has(m.name)||
        m.side!==T.DoubleSide||m.transparent||m.opacity!==1||m.alphaTest||m.metalness!==0||
        Math.abs(m.roughness-.78)>1e-6||m.emissive.getHex()!==0||
        Object.values(m).some(value=>value?.isTexture))return false;
    if(!g.index||!g.attributes.position||!g.attributes.normal||g.groups.length||node.morphTargetInfluences||
        g.drawRange.start||g.drawRange.count!==Infinity||
        Object.keys(g.attributes).some(key=>!['position','normal','color'].includes(key)))return false;
    if(node.matrixAutoUpdate)node.updateMatrix();
    return node.matrix.equals(identity);
}

// gltfpack pads VEC3 attributes to 4 elements. Keep quantized positions and
// signed, normalized normals in their original storage instead of expanding
// the whole city to floats or applying the parent scale twice.
function packAttribute(parts,key,count){
    const source=parts[0].geometry.attributes[key];
    const array=new source.array.constructor(count*3);
    let offset=0;
    for(const part of parts){
        const a=part.geometry.attributes[key];
        if(!a.isInterleavedBufferAttribute){
            array.set(a.array,offset);
            offset+=a.count*3;
        }else{
            const stride=a.data.stride;
            for(let i=0,p=a.offset;i<a.count;i++,p+=stride){
                array[offset++]=a.array[p];
                array[offset++]=a.array[p+1];
                array[offset++]=a.array[p+2];
            }
        }
    }
    return new T.BufferAttribute(array,3,source.normalized);
}

function combine(parts){
    let count=0,size=0;
    for(const {geometry:g} of parts){
        count+=g.attributes.position.count;
        size+=g.index.count;
    }
    const geometry=new T.BufferGeometry();
    const indices=count>=65535?new Uint32Array(size):new Uint16Array(size);
    const colors=new Float32Array(count*4);
    let vertex=0,index=0,p=0;
    for(const {geometry:g,material:m} of parts){
        const c=m.vertexColors&&g.attributes.color;
        const {r,g:green,b}=m.color;
        for(let j=0;j<g.index.count;j++)indices[index++]=vertex+g.index.getX(j);
        for(let j=0;j<g.attributes.position.count;j++){
            colors[p++]=c?r*c.getX(j):r;
            colors[p++]=c?green*c.getY(j):green;
            colors[p++]=c?b*c.getZ(j):b;
            colors[p++]=c&&c.itemSize===4?c.getW(j):1;
        }
        vertex+=g.attributes.position.count;
    }
    geometry.setIndex(new T.BufferAttribute(indices,1));
    geometry.setAttribute('position',packAttribute(parts,'position',count));
    geometry.setAttribute('normal',packAttribute(parts,'normal',count));
    geometry.setAttribute('color',new T.BufferAttribute(colors,4));
    return geometry;
}

// Run once before material hooks and cutaway clones. Each named landmark owns
// a gltfpack transform with identity mesh children. Never cross that boundary.
export function batchScenery(map){
    let shared;
    for(const landmark of map.children){
        if(!landmark.name.startsWith('GEO-'))continue;
        for(const group of landmark.children){
            if(!group.isGroup)continue;
            const parts=group.children.filter(matte);
            if(parts.length<2)continue;
            const first=parts[0];
            if(parts.some(o=>o.castShadow!==first.castShadow||o.receiveShadow!==first.receiveShadow||
                o.renderOrder!==first.renderOrder||o.layers.mask!==first.layers.mask||
                ['position','normal'].some(key=>{
                    const a=o.geometry.attributes[key],b=first.geometry.attributes[key];
                    return a.itemSize!==3||a.array.constructor!==b.array.constructor||a.normalized!==b.normalized;
                })))continue;
            if(!shared){
                shared=first.material.clone();
                shared.name='Scenery matte';shared.vertexColors=true;
                shared.color.setHex(0xffffff);
            }
            first.geometry=combine(parts);
            first.material=shared;
            for(let i=1;i<parts.length;i++)group.remove(parts[i]);
        }
    }
}
