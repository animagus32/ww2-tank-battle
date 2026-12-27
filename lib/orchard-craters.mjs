import * as T from '../runtime/vendor/fleet-three.mjs';
import {lcg} from './orchard-woodland.mjs';
import {sceneryOf} from './orchard-maps.mjs';

const defaultCapacity=48,steps=32,stones=14,facets=5;
const tau=2*Math.PI;
// Floor, scorched rim, exposed edge, shoulders and scattered chips.
const palettes={
    soil:[0x191410,0x211a15,0x2a1f18,0x412b20,0x664731,0x846143,0x483428,0x897c6a,0x59422e],
    road:[0x171514,0x211e1b,0x292724,0x393530,0x625a50,0x8b8475,0x49433d,0x9c9380,0x564f46],
    cobble:[0x1b1918,0x262422,0x34312d,0x524c45,0x7e776d,0xa29b8e,0x5b554e,0xb5afa2,0x6f6960],
    alloy:[0x080912,0x12111c,0x272434,0x584657,0x9ba8bd,0x647285,0x3a4450,0xb2becb,0x3a4254]
};

function emberMap(){
    if(typeof document==='undefined')return null;
    const size=64,canvas=document.createElement('canvas');
    canvas.width=canvas.height=size;
    const ctx=canvas.getContext('2d'),pixels=ctx.createImageData(size,size);
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
        const u=(x-31.5)/32,v=(y-31.5)/32,r=Math.hypot(u,v);
        const glow=Math.max(0,1-r)*Math.max(0,1-r*r);
        const i=(y*size+x)*4;
        pixels.data[i]=255;pixels.data[i+1]=185;pixels.data[i+2]=82;
        pixels.data[i+3]=Math.round(230*glow);
    }
    ctx.putImageData(pixels,0,0);
    const tex=new T.CanvasTexture(canvas);
    tex.colorSpace=T.SRGBColorSpace;
    return tex;
}

// Build the fixed topology once. The solid earth writes depth, the last band
// fades into the original road without obscuring overlapping chunks.
function layer(scene,name,transparent,capacity,decorateMaterial){
    const faces=[];
    let stride=0;
    function rings(count,sides,withCenter){
        const first=stride;
        if(withCenter)stride++;
        for(let i=0;i<sides;i++){
            const next=(i+1)%sides;
            if(withCenter)faces.push(first,stride+next,stride+i);
            for(let row=1;row<count;row++){
                const a=stride+(row-1)*sides+i,b=stride+(row-1)*sides+next;
                faces.push(a,b,a+sides,b,b+sides,a+sides);
            }
        }
        stride+=sides*count;
    }
    if(transparent)rings(3,steps,false);
    else{
        rings(6,steps,true);
        for(let i=0;i<stones;i++)rings(2,facets,true);
    }
    const indices=new Uint16Array(capacity*faces.length);
    for(let slot=0;slot<capacity;slot++){
        for(let i=0;i<faces.length;i++)indices[slot*faces.length+i]=slot*stride+faces[i];
    }
    const geometry=new T.BufferGeometry();
    const positions=new T.BufferAttribute(new Float32Array(capacity*stride*3),3);
    const colors=new T.BufferAttribute(new Float32Array(capacity*stride*4),4);
    const normals=new T.BufferAttribute(new Float32Array(positions.count*3),3);
    for(let i=0;i<normals.count;i++)normals.setY(i,1);
    geometry.setAttribute('position',positions);
    geometry.setAttribute('normal',normals);
    geometry.setAttribute('color',colors);
    geometry.setIndex(new T.BufferAttribute(indices,1));
    const material=new T.MeshStandardMaterial({
        vertexColors:true,roughness:1,flatShading:true,transparent,depthWrite:!transparent,
        polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2
    });
    if(decorateMaterial&&!transparent)decorateMaterial(material);
    const mesh=new T.Mesh(geometry,material);
    mesh.name=name;
    mesh.receiveShadow=true;
    mesh.frustumCulled=false;
    scene.add(mesh);
    const tint=new T.Color();
    function vertex(i,x,y,z,hex,light,alpha=1){
        positions.setXYZ(i,x,y,z);
        tint.setHex(hex).multiplyScalar(light);
        colors.setXYZW(i,tint.r,tint.g,tint.b,alpha);
    }
    function computeSlotNormals(slot){
        const base=slot*stride;
        for(let i=base;i<base+stride;i++)normals.setXYZ(i,0,0,0);
        for(let f=0;f<faces.length;f+=3){
            const ia=base+faces[f],ib=base+faces[f+1],ic=base+faces[f+2];
            const ax=positions.getX(ia),ay=positions.getY(ia),az=positions.getZ(ia);
            const abx=positions.getX(ib)-ax,aby=positions.getY(ib)-ay,abz=positions.getZ(ib)-az;
            const acx=positions.getX(ic)-ax,acy=positions.getY(ic)-ay,acz=positions.getZ(ic)-az;
            const nx=aby*acz-abz*acy,ny=abz*acx-abx*acz,nz=abx*acy-aby*acx;
            for(const k of [ia,ib,ic]){
                normals.setXYZ(k,normals.getX(k)+nx,normals.getY(k)+ny,normals.getZ(k)+nz);
            }
        }
        for(let i=base;i<base+stride;i++){
            let nx=normals.getX(i),ny=normals.getY(i),nz=normals.getZ(i);
            const len=Math.hypot(nx,ny,nz)||1;
            nx/=len;ny=Math.max(.25,ny/len);nz/=len;
            const norm=Math.hypot(nx,ny,nz)||1;
            normals.setXYZ(i,nx/norm,ny/norm,nz/norm);
        }
    }
    function show(count,dirty){
        mesh.visible=count>0;
        geometry.setDrawRange(0,count*faces.length);
        if(dirty){positions.needsUpdate=colors.needsUpdate=normals.needsUpdate=true;}
    }
    return {stride,vertex,computeSlotNormals,show,geometry,material};
}

export function makeCraters(scene,board,options={}){
    const capacity=options.capacity??defaultCapacity;
    const decorateMaterial=options.decorateMaterial??null;
    const soil=layer(scene,'Upturned earth',false,capacity,decorateMaterial);
    const soot=layer(scene,'Scorched verge',true,capacity,null);
    const emberMesh=new T.InstancedMesh(
        new T.PlaneGeometry(2,2).rotateX(-Math.PI/2),
        new T.MeshBasicMaterial({map:emberMap(),transparent:true,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false}),
        capacity
    );
    emberMesh.name='Crater embers';
    emberMesh.frustumCulled=false;
    emberMesh.visible=false;
    scene.add(emberMesh);
    const emberPose=new T.Object3D(),emberTint=new T.Color();
    const history=[];
    let head=0;
    const height=board.terrainHeight;
    function stamp(mark,slot){
        const {x,z,at,radius,angle}=mark;
        const color=palettes[mark.surface]??palettes.soil;
        const alloy=mark.surface==='alloy';
        const random=lcg(Math.round(x*3253+z*17389+at*971));
        const phase=random()*tau,tilt=.78+random()*.16;
        const start=slot*soil.stride,edge=slot*soot.stride;
        // The dark floor sits just over the ground. A broken crown of earth
        // rises around it, with a steep inner face and a shallow outer slope.
        const relief=Math.min(.36,radius*.18);
        soil.vertex(start,x,height(x,z)+.017,z,color[0],1);
        for(let i=0;i<steps;i++){
            const a=i*tau/steps;
            const forward=-Math.cos(a);
            const shape=1+.088*Math.sin(3*a+phase)+.057*Math.sin(7*a-phase)+.15*(random()-.5);
            const reach=radius*shape*(1-(1-tilt)*Math.sin(a)**2)*(1+.18*forward);
            const dx=reach*Math.cos(angle+a),dz=reach*Math.sin(angle+a);
            const lip=relief*(.17+.92*random())*(.77+.24*Math.sin(5*a+phase))*(1+.34*Math.max(0,forward))*(alloy&&i%4===1?.11:1);
            const brightness=.72+.54*random();
            function ring(row,r,lift,tone,alpha=1){
                const px=x+dx*r,pz=z+dz*r,y=height(px,pz)+lift;
                if(row<6)soil.vertex(start+1+row*steps+i,px,y,pz,tone,brightness);
                else soot.vertex(edge+(row-6)*steps+i,px,y,pz,tone,brightness,alpha);
            }
            ring(0,.22,.018,color[1]);
            ring(1,.44,.021,color[2]);
            ring(2,.61,.023+lip*.13,color[3]);
            ring(3,.68+.07*random(),.022+lip,color[4]);
            ring(4,.79+.07*random(),.019+lip*(.35+.55*random()),color[5]);
            ring(5,.96,.012,color[6]);
            ring(6,.86,.011,color[3],.92);
            ring(7,1.06+.14*Math.max(0,forward),.017,color[2],.4+.28*random());
            ring(8,1.16+.35*Math.max(0,forward)+.35*random(),.018,color[3],0);
        }
        for(let i=0;i<stones;i++){
            const a=angle+i*2.4+random()*.48;
            const distance=radius*(i<2?.19+.29*random():.79+.58*random());
            const cx=x+distance*Math.cos(a),cz=z+distance*Math.sin(a);
            const size=Math.min(.24,radius*(.035+.103*random()));
            const base=start+1+6*steps+i*(1+2*facets);
            const tone=random()<.28?color[7]:color[8];
            soil.vertex(base,cx,height(cx,cz)+size*1.21,cz,tone,1.13);
            for(let j=0;j<facets;j++){
                const dir=a+tau*j/facets,length=size*(.79+.62*random());
                const dx=Math.cos(dir)*length,dz=Math.sin(dir)*length;
                const px=cx+dx*.64,pz=cz+dz*.64;
                soil.vertex(base+j+1,px,height(px,pz)+size*(.35+.62*random()),pz,tone,.6+.45*random());
                soil.vertex(base+j+1+facets,cx+dx,height(cx+dx,cz+dz)-.014,cz+dz,tone,.37);
            }
        }
        soil.computeSlotNormals(slot);
    }
    function clear(){
        head=0;
        history.length=0;
        soil.show(0,false);
        soot.show(0,false);
        emberMesh.count=0;
        emberMesh.visible=false;
    }
    function update(s,time=s.time,budget=capacity){
        const all=sceneryOf(s)?.destruction?.craters;
        const limit=Math.max(0,Math.min(capacity,Math.floor(budget)));
        if(!all?.length||limit<1){clear();return;}
        const marks=all.length>limit?all.slice(all.length-limit):all;
        // Reuse the evicted slot of a full history. A rewind packs the
        // visible prefix at the beginning so both draw ranges remain tight.
        if(marks.length<capacity||marks.at(-1).at>time||all.length>limit)head=0;
        else if(history[head]!==marks[0])head=Math.max(0,history.indexOf(marks[0]));
        let count=0,dirty=false,embers=0;
        for(const mark of marks){
            if(mark.at>time)continue;
            const slot=(head+count)%capacity;
            if(history[slot]!==mark){
                stamp(mark,slot);
                history[slot]=mark;
                dirty=true;
            }
            const age=time-mark.at;
            if(age>=0&&age<1.45){
                const cool=Math.pow(1-age/1.45,1.6);
                emberPose.position.set(mark.x,height(mark.x,mark.z)+.028,mark.z);
                emberPose.scale.setScalar(mark.radius*(.44+.12*(1-age/1.45)));
                emberPose.updateMatrix();
                emberMesh.setMatrixAt(embers,emberPose.matrix);
                emberTint.setRGB(cool,.36*cool*cool,.08*cool*cool*cool);
                emberMesh.setColorAt(embers++,emberTint);
            }
            count++;
        }
        history.length=count;
        soil.show(count,dirty);
        soot.show(count,dirty);
        emberMesh.count=embers;
        emberMesh.visible=embers>0;
        if(embers>0){
            emberMesh.instanceMatrix.needsUpdate=true;
            if(emberMesh.instanceColor)emberMesh.instanceColor.needsUpdate=true;
        }
    }
    function prepare(renderer){
        // Compile the coloured instance variant used on the first ground hit.
        emberMesh.setColorAt(0,emberTint);
        if(emberMesh.material.map)renderer.initTexture(emberMesh.material.map);
    }
    function warm(sample){
        sample.add(new T.Mesh(soil.geometry,soil.material));
        sample.add(new T.Mesh(soot.geometry,soot.material));
        const embers=new T.InstancedMesh(emberMesh.geometry,emberMesh.material,1);
        embers.setMatrixAt(0,new T.Matrix4());
        embers.setColorAt(0,emberTint);
        sample.add(embers);
    }
    clear();
    return {prepare,update,clear,warm};
}
