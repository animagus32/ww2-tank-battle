// Procedural scenery for the Orchard Defense battle scene.
// Everything here is generated at runtime: no new binary assets and no extra fetches.
// The placement rules are pure functions so they can be unit tested in Node.

import {townBoard} from './orchard-board.mjs';

// A small deterministic generator so a fresh match always rebuilds the same scenery.
export function lcg(seed){
    let state=(seed>>>0)||1;
    return()=>{
        state=(Math.imul(state,1664525)+1013904223)>>>0;
        return state/4294967296;
    };
}

// Grass tufts hug the road verges and thin out across the open meadow.
// They stay off the tarmac and out of the buildings so the tanks still read clean.
export function scatterGrass(seed=1337,count=1400,board=townBoard){
    const {fieldBounds}=board;
    const rnd=lcg(seed),tufts=[];
    let guard=0;
    while(tufts.length<count&&guard++<count*40){
        const x=(rnd()*2-1)*(fieldBounds.x-3);
        const z=(rnd()*2-1)*(fieldBounds.z-3);
        const road=board.roadCover(x,z);
        if(road>0.52)continue;
        if(board.coverHeight(x,z)>0.12)continue;
        const verge=road>0.035;
        if(!verge&&rnd()>0.20)continue;
        tufts.push({
            x, z, y:board.terrainHeight(x,z),
            rot:rnd()*Math.PI*2,
            width:0.42+rnd()*0.34,
            height:0.34+rnd()*0.40,
            tint:rnd()
        });
    }
    return tufts;
}

// A treeline that closes the horizon: a dense outer band plus sparse copses further in.
export function treelinePlan(seed=20240504,count=190,board=townBoard){
    const {fieldBounds}=board;
    const rnd=lcg(seed),trees=[];
    let guard=0;
    while(trees.length<count&&guard++<count*40){
        const x=(rnd()*2-1)*(fieldBounds.x-4);
        const z=(rnd()*2-1)*(fieldBounds.z-4);
        const edge=Math.max(Math.abs(x)/fieldBounds.x,Math.abs(z)/fieldBounds.z);
        if(edge<0.80)continue;
        if(edge>0.90&&rnd()>0.88)continue;
        if(board.coverHeight(x,z)>0.10)continue;
        if(board.roadCover(x,z)>0.18)continue;
        trees.push({
            x, z, y:board.terrainHeight(x,z),
            rot:rnd()*Math.PI*2,
            height:4.6+rnd()*4.6,
            width:1.9+rnd()*1.7,
            tint:rnd()
        });
    }
    return trees;
}

// Two crossed quads per tuft, merged into one buffer so the whole lawn costs a single draw call.
export function buildGrassGeometry(T,tufts){
    const quads=tufts.length*2,verts=quads*4;
    const position=new Float32Array(verts*3),normal=new Float32Array(verts*3);
    const uv=new Float32Array(verts*2),color=new Float32Array(verts*3),base=new Float32Array(verts);
    const index=new Uint32Array(quads*6);
    const shade=new T.Color();
    let v=0,i=0;
    for(const tuft of tufts){
        for(let cross=0;cross<2;cross++){
            const angle=tuft.rot+cross*Math.PI/2;
            const dx=Math.cos(angle),dz=Math.sin(angle);
            const nx=-dz,nz=dx;
            const hw=tuft.width*.5;
            // A real rectangle: the tuft runs along (dx,dz) and is widened by the perpendicular.
            const corners=[
                [tuft.x-dx*hw,tuft.z-dz*hw,0,0],
                [tuft.x+dx*hw,tuft.z+dz*hw,0,1],
                [tuft.x+dx*hw+nx*hw,tuft.z+dz*hw+nz*hw,1,1],
                [tuft.x-dx*hw+nx*hw,tuft.z-dz*hw+nz*hw,1,0]
            ];
            const top=tuft.height;
            for(const [px,pz,u,w] of corners){
                position[v*3]=px;
                position[v*3+1]=tuft.y+(w>0?top:0);
                position[v*3+2]=pz;
                // The blade stands upright, so its normal is horizontal and square to the quad.
                normal[v*3]=nx;normal[v*3+1]=0;normal[v*3+2]=nz;
                uv[v*2]=u;uv[v*2+1]=w;
                // The vertex colour only modulates the blade texture, it never tints it dark.
                const shadeMix=0.88+tuft.tint*0.24;
                shade.setRGB(shadeMix,shadeMix,shadeMix*.96);
                color[v*3]=shade.r;color[v*3+1]=shade.g;color[v*3+2]=shade.b;
                base[v]=tuft.y;
                v++;
            }
            index[i++]=v-4;index[i++]=v-3;index[i++]=v-2;
            index[i++]=v-4;index[i++]=v-2;index[i++]=v-1;
        }
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(position,3));
    geometry.setAttribute('normal',new T.Float32BufferAttribute(normal,3));
    geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geometry.setAttribute('color',new T.Float32BufferAttribute(color,3));
    geometry.setAttribute('aBase',new T.Float32BufferAttribute(base,1));
    geometry.setIndex(Array.from(index));
    geometry.computeBoundingSphere();
    return geometry;
}

// Cone on a trunk, merged into one buffer so the treeline costs a single draw call as well.
export function buildTreelineGeometry(T,trees){
    const parts=[],tint=new T.Color();
    const matrix=new T.Matrix4();
    for(const tree of trees){
        const trunk=new T.CylinderGeometry(tree.width*.055,tree.width*.085,tree.height*.42,6);
        matrix.makeRotationY(tree.rot);
        matrix.setPosition(tree.x,tree.y+tree.height*.21,tree.z);
        trunk.applyMatrix4(matrix);
        parts.push({geometry:trunk,tone:0x6a5a3c,shade:.9,base:tree.y});
        const layers=3;
        for(let layer=0;layer<layers;layer++){
            const ratio=1-layer*.26;
            const cone=new T.CylinderGeometry(0,tree.width*ratio*.5,tree.height*.42,7);
            matrix.makeRotationY(tree.rot+layer*.4);
            matrix.setPosition(tree.x,tree.y+tree.height*(.30+layer*.21),tree.z);
            cone.applyMatrix4(matrix);
            const green=layer===0?0x35502c:layer===1?0x3d5c31:0x476639;
            parts.push({geometry:cone,tone:green,shade:.85+tree.tint*.3,base:tree.y});
        }
    }
    let vTotal=0,iTotal=0;
    for(const part of parts){
        vTotal+=part.geometry.attributes.position.count;
        iTotal+=part.geometry.index?part.geometry.index.count:part.geometry.attributes.position.count;
    }
    const position=new Float32Array(vTotal*3),normal=new Float32Array(vTotal*3);
    const color=new Float32Array(vTotal*3),base=new Float32Array(vTotal),index=new Uint32Array(iTotal);
    let v=0,i=0;
    for(const part of parts){
        const g=part.geometry;
        position.set(g.attributes.position.array,v*3);
        normal.set(g.attributes.normal.array,v*3);
        tint.setHex(part.tone).multiplyScalar(part.shade);
        const count=g.attributes.position.count;
        for(let k=0;k<count;k++){
            color[(v+k)*3]=tint.r;color[(v+k)*3+1]=tint.g;color[(v+k)*3+2]=tint.b;
            base[v+k]=part.base;
        }
        const gi=g.index?g.index.array:null;
        const n=gi?gi.length:count;
        for(let k=0;k<n;k++)index[i+k]=(gi?gi[k]:k)+v;
        i+=n;v+=count;
        g.dispose();
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(position,3));
    geometry.setAttribute('normal',new T.Float32BufferAttribute(normal,3));
    geometry.setAttribute('color',new T.Float32BufferAttribute(color,3));
    geometry.setAttribute('aBase',new T.Float32BufferAttribute(base,1));
    geometry.setIndex(Array.from(index));
    geometry.computeBoundingSphere();
    return geometry;
}
