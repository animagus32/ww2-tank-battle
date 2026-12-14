// Procedural scenery for the Orchard Defense battle scene.
// Everything here is generated at runtime: no new binary assets and no extra fetches.
// The placement rules are pure functions so they can be unit tested in Node.

import {boardOf} from './orchard-maps.mjs';
import {buildTreelineGeometry, lcg} from './orchard-woodland.mjs';

export {buildTreelineGeometry, lcg};

// Grass tufts hug the road verges and thin out across the open meadow.
// They stay off the tarmac and out of the buildings so the tanks still read clean.
export function scatterGrass(seed=1337,count=1400,board=boardOf()){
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
export function treelinePlan(seed=20240504,count=190,board=boardOf()){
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
            const corners=[
                [tuft.x-dx*hw,tuft.z-dz*hw,0,0],
                [tuft.x+dx*hw,tuft.z+dz*hw,1,0],
                [tuft.x+dx*hw,tuft.z+dz*hw,1,1],
                [tuft.x-dx*hw,tuft.z-dz*hw,0,1]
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
