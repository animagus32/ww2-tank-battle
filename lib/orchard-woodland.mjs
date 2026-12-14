import {formaTreelinePrototypes} from './orchard-forma-trees.mjs';

// A small deterministic generator so a fresh match always rebuilds the same scenery.
export function lcg(seed){
    let state=(seed>>>0)||1;
    return()=>{
        state=(Math.imul(state,1664525)+1013904223)>>>0;
        return state/4294967296;
    };
}

// Sculpted Forma broadleaf and evergreen horizon trees merged into one buffer so the treeline costs a single draw call.
// options.paint 用手绘模式的一套更亮的树色；options.smooth 按位置合并法线，让树冠成团而不是一块块棱面。
const PAINT_TONES={
    broadleaf:{trunk:0x6f5d40,shadow:0x3f5a34,mid:0x587a44,light:0x7a9a56},
    conifer:{trunk:0x66563a,shadow:0x35532f,mid:0x486a3c,light:0x628348}
};
function positionKey(array,offset){
    return Math.round(array[offset]*2000)+','+Math.round(array[offset+1]*2000)+','+Math.round(array[offset+2]*2000);
}
export function buildTreelineGeometry(T,trees,options={}){
    const tint=new T.Color();
    const tones=options.paint?PAINT_TONES:{
        broadleaf:{trunk:0x6a5a3c,shadow:0x364d2b,mid:0x456333,light:0x55753d},
        conifer:{trunk:0x635438,shadow:0x2d4827,mid:0x375630,light:0x436438}
    };
    let vTotal=0,iTotal=0;
    const picked=trees.map(tree=>{
        const kind=tree.tint<0.65?'broadleaf':'conifer';
        const proto=formaTreelinePrototypes[kind];
        for(const part of Object.values(proto)){
            vTotal+=part.positions.length/3;
            iTotal+=part.indices.length;
        }
        return {tree,kind,proto};
    });
    const position=new Float32Array(vTotal*3),normal=new Float32Array(vTotal*3);
    const color=new Float32Array(vTotal*3),base=new Float32Array(vTotal),index=new Uint32Array(iTotal);
    let v=0,i=0;
    for(const {tree,kind,proto} of picked){
        const sx=tree.width,sy=tree.height;
        const c=Math.cos(tree.rot),s=Math.sin(tree.rot);
        const palette=tones[kind];
        for(const [role,part] of Object.entries(proto)){
            const shade=role==='trunk'?0.90:(0.86+tree.tint*0.28);
            tint.setHex(palette[role]??palette.mid).multiplyScalar(shade);
            const pArr=part.positions,nArr=part.normals,iArr=part.indices;
            const count=pArr.length/3;
            for(let k=0;k<count;k++){
                const lx=pArr[k*3]*sx,ly=pArr[k*3+1]*sy,lz=pArr[k*3+2]*sx;
                position[(v+k)*3]=tree.x+(lx*c+lz*s);
                position[(v+k)*3+1]=tree.y+ly;
                position[(v+k)*3+2]=tree.z+(-lx*s+lz*c);
                const rnx=nArr[k*3]/sx,rny=nArr[k*3+1]/sy,rnz=nArr[k*3+2]/sx;
                const wx=rnx*c+rnz*s,wy=rny,wz=-rnx*s+rnz*c;
                const inv=1/(Math.hypot(wx,wy,wz)||1);
                normal[(v+k)*3]=wx*inv;normal[(v+k)*3+1]=wy*inv;normal[(v+k)*3+2]=wz*inv;
                color[(v+k)*3]=tint.r;color[(v+k)*3+1]=tint.g;color[(v+k)*3+2]=tint.b;
                base[v+k]=tree.y;
            }
            if(options.smooth){
                // 原型的顶点按面拆开，法线也是面法线。按位置合并后，同一团叶子的受光才一致。
                const sums=new Map();
                for(let k=0;k<count;k++){
                    const key=positionKey(position,(v+k)*3);
                    const sum=sums.get(key)??[0,0,0];
                    sum[0]+=normal[(v+k)*3];sum[1]+=normal[(v+k)*3+1];sum[2]+=normal[(v+k)*3+2];
                    sums.set(key,sum);
                }
                for(let k=0;k<count;k++){
                    const sum=sums.get(positionKey(position,(v+k)*3));
                    const inv=1/(Math.hypot(sum[0],sum[1],sum[2])||1);
                    normal[(v+k)*3]=sum[0]*inv;normal[(v+k)*3+1]=sum[1]*inv;normal[(v+k)*3+2]=sum[2]*inv;
                }
            }
            for(let k=0;k<iArr.length;k++)index[i+k]=iArr[k]+v;
            i+=iArr.length;v+=count;
        }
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
