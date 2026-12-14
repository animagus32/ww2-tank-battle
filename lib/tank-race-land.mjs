import * as T from '../runtime/vendor/fleet-three.mjs';
import {buildTreelineGeometry, lcg} from './orchard-woodland.mjs';
import {batchStaticLand} from './orchard-land-batches.mjs';
import {LENGTH, BRIDGE_CENTER, PLANK_SPACING, BRIDGE_HALF_PLANKS, PADS, SWEEPERS, TECHNICAL_TURNS, LANDMARKS,
    course, bend, height, roadHalfWidth} from './tank-race-course.mjs';

const box=new T.CylinderGeometry(Math.SQRT1_2,Math.SQRT1_2,1,4).rotateY(Math.PI/4);
const drum=new T.CylinderGeometry(1,1,1,16);
const wedge=new T.CylinderGeometry(0,1,1,4).rotateY(Math.PI/4);
const crown=new T.SphereGeometry(1,9,6);
const materials=new Map();
function paint(color) {
    if (!materials.has(color)) materials.set(color,new T.MeshStandardMaterial({color,roughness:.96}));
    return materials.get(color);
}
function solid(group, geo, color, x,y,z, w,h,d) {
    const mesh=new T.Mesh(geo,paint(color));
    mesh.position.set(x,y,z);
    mesh.scale.set(w,h,d);
    mesh.castShadow=mesh.receiveShadow=true;
    group.add(mesh);
    return mesh;
}
function texture(width,height,draw) {
    const canvas=document.createElement('canvas');
    canvas.width=width; canvas.height=height;
    draw(canvas.getContext('2d'),width,height);
    const tex=new T.CanvasTexture(canvas);
    tex.colorSpace=T.SRGBColorSpace;
    tex.anisotropy=4;
    return tex;
}
function roadTexture(rand) {
    const map=texture(512,512,(g,w,h)=>{
        g.fillStyle='#b7a481'; g.fillRect(0,0,w,h);
        const shaded=g.createLinearGradient(0,0,w,0);
        for (const [stop,tone] of [[0,'#8d815d'],[.1,'#b6a27d'],[.22,'#a99270'],[.29,'#bdaa8b'],
            [.41,'#b3a080'],[.5,'#c4b294'],[.62,'#b8a584'],[.74,'#a99474'],[.85,'#baaa8a'],[1,'#918261']]) shaded.addColorStop(stop,tone);
        g.fillStyle=shaded; g.fillRect(0,0,w,h);
        for(let i=0;i<22000;i++){
            g.fillStyle=i%3?'rgba(73,60,48,.14)':'rgba(251,244,215,.4)';
            g.fillRect(rand()*w,rand()*h,rand()*3+.5,rand()*2+.4);
        }
        for(const x of [104,158,323,377]){
            for(let y=0;y<h;y+=5){
                g.fillStyle='rgba(85,66,46,.115)';
                g.fillRect(x+2*Math.sin(y/32),y,9,1.7);
            }
        }
    });
    map.wrapT=T.RepeatWrapping;
    return map;
}
function road(scene, rand) {
    const pos=[], uv=[], indices=[];
    const steps=Math.ceil(LENGTH/1.1), across=8;
    for(let i=0;i<=steps;i++){
        for(let j=0;j<=across;j++){
            const s=i*LENGTH/steps, p=course(s,(j/across*2-1)*roadHalfWidth(s));
            pos.push(p.x,p.y+.105,p.z); uv.push(j/across,i/steps*Math.round(LENGTH/16));
            if(i && j){
                const v=i*(across+1)+j;
                indices.push(v-across-2,v-across-1,v,v-across-2,v,v-1);
            }
        }
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geo.setIndex(indices); geo.computeVertexNormals();
    const ribbon=new T.Mesh(geo,new T.MeshStandardMaterial({map:roadTexture(rand),roughness:1}));
    ribbon.receiveShadow=true; scene.add(ribbon);
}
// Pairs of shallow polished ruts cross the widened approaches and meet at each apex.
function cornerRuts(scene) {
    const positions=[],uv=[],indices=[];
    for(const {apex,span} of SWEEPERS){
        const center=apex*LENGTH,inside=Math.sign(bend(center));
        for(const wheel of [-1,1]){
            const start=positions.length/3;
            for(let k=0;k<=48;k++){
                const t=k/48,s=center-span+t*2*span;
                const weight=Math.sin(t*Math.PI)**2;
                const path=inside*(-2.5+7.6*weight)+wheel*1.14+.23*Math.sin(t*9);
                for(const edge of [-1,1]){
                    const p=course(s,path+edge*(.12+.14*weight));
                    positions.push(p.x,p.y+.117,p.z);
                    uv.push((edge+1)/2,t);
                }
                if(k){const i=start+k*2;indices.push(i-2,i-1,i+1,i-2,i+1,i);}
            }
        }
    }
    const map=texture(32,256,(g,w,h)=>{
        const image=g.createImageData(w,h);
        for(let y=0;y<h;y++)for(let x=0;x<w;x++){
            const i=(y*w+x)*4,across=Math.sin(Math.PI*(x+.5)/w);
            image.data.set([97,76,54,Math.round(72*across*Math.sin(Math.PI*y/h)**.6*(.79+.21*Math.cos(y*1.37+x*.33)))],i);
        }
        g.putImageData(image,0,0);
    });
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geo.setIndex(indices);
    scene.add(new T.Mesh(geo,new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1})));
}
function grassVerge(scene,rand) {
    const positions=[],uv=[],indices=[],blades=[],tones=[],tint=new T.Color();
    const steps=Math.ceil(LENGTH/1.3);
    for(const side of [-1,1]){
        const first=positions.length/3;
        for(let i=0;i<=steps;i++){
            const s=LENGTH*i/steps,width=roadHalfWidth(s);
            const spread=1.65+.45*Math.cos(14*Math.PI*i/steps)+.23*Math.sin(30*Math.PI*i/steps);
            for(const k of [0,1]){
                const p=course(s,side*(width-.07+k*spread));
                positions.push(p.x,p.y+.065,p.z);uv.push(k,34*i/steps);
            }
            if(i){
                const j=first+i*2;
                if(side>0)indices.push(j-2,j-1,j+1,j-2,j+1,j);
                else indices.push(j-2,j+1,j-1,j-2,j,j+1);
            }
            if(i===steps || rand()>.71 || Math.abs(s-BRIDGE_CENTER)<8)continue;
            const clump=course(s,side*(width+.65+spread*rand()));
            for(let k=0;k<6;k++){
                const x=clump.x+(rand()-.5)*.45,z=clump.z+(rand()-.5)*.45,y=height(x,z)+.075;
                const a=rand()*Math.PI,dx=.042*Math.cos(a),dz=.042*Math.sin(a);
                blades.push(x-dx,y,z-dz,x+dx,y,z+dz,x+dx*2+.07,y+.15+.21*rand(),z-dz*2);
                tint.setHex(k%3?0x8f985a:0xb5a56b).multiplyScalar(.88+.2*rand());
                for(let v=0;v<3;v++)tones.push(tint.r,tint.g,tint.b);
            }
        }
    }
    const map=texture(128,256,(g,w,h)=>{
        const fade=g.createLinearGradient(0,0,w,0);
        for(const [at,color] of [[0,'#a99371'],[.19,'#9b8c68'],[.48,'#a6a06b'],[.75,'#9ba06b'],[1,'#95a06700']])
            fade.addColorStop(at,color);
        g.fillStyle=fade;g.fillRect(0,0,w,h);
        g.globalCompositeOperation='source-atop';
        for(let i=0;i<1700;i++){
            const x=rand()*w,y=rand()*h;
            g.fillStyle=i%3?'rgba(83,80,51,.29)':'rgba(224,212,154,.62)';
            g.fillRect(x,y,1+rand()*3,1+rand()*(x>w*.4?7:2));
        }
    });
    map.wrapT=T.RepeatWrapping;
    const strip=new T.BufferGeometry();strip.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    strip.setAttribute('uv',new T.Float32BufferAttribute(uv,2));strip.setIndex(indices);strip.computeVertexNormals();
    const verge=new T.Mesh(strip,new T.MeshStandardMaterial({map,transparent:true,depthWrite:false,roughness:1}));
    verge.receiveShadow=true;scene.add(verge);
    const tufts=new T.BufferGeometry();tufts.setAttribute('position',new T.Float32BufferAttribute(blades,3));
    tufts.setAttribute('color',new T.Float32BufferAttribute(tones,3));
    scene.add(new T.Mesh(tufts,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide})));
}
function hedgerows(scene,rand){
    const positions=[],colors=[],indices=[],tint=new T.Color();
    const profile=[[-1.15,0,0x776f48],[-1.05,.36,0x56643d],[-.81,.72,0x657744],
        [-.30,1,0x82934e],[.33,.96,0x8c9954],[.91,.61,0x718348],[1.14,0,0x746e49]];
    // Openings serve the mill yard, orchard access and the bridge approach.
    for(const [from,to,side] of [[.166,.266,1],[.293,.36,1],[.378,.394,-1],[.442,.457,-1],[.466,.544,1],
        [.544,.591,-1],[.659,.739,1],[.756,.865,1],[.884,.938,1]]){
        let s=from*LENGTH;
        while(s<to*LENGTH-2){
            const span=Math.min(10+rand()*13,to*LENGTH-s),steps=Math.ceil(span/.85),first=positions.length/3;
            const breadth=.88+.29*rand(),top=.78+.32*rand();
            for(let i=0;i<=steps;i++){
                const at=s+span*i/steps,center=side*(roadHalfWidth(at)+6.3+.47*Math.sin(at*.21));
                const end=Math.min(1,.19+.54*i,.19+.54*(steps-i));
                const high=top*(1+.19*Math.sin(at*.83)+.1*rand())*end;
                for(const [dx,h,color] of profile){
                    const p=course(at+(rand()-.5)*.32,center+(dx*breadth+(rand()-.5)*.32)*(.7+.3*end));
                    positions.push(p.x,p.y-.04+high*h*(.93+.18*rand()),p.z);
                    tint.setHex(color).multiplyScalar(.81+.23*rand());
                    colors.push(tint.r,tint.g,tint.b);
                }
                if(i)for(let k=0;k<profile.length-1;k++){
                    const n=first+i*profile.length+k,prev=n-profile.length;
                    indices.push(prev,prev+1,n+1,prev,n+1,n);
                }
            }
            s+=span+2.3+rand()*3.6;
        }
    }
    const hedges=new T.BufferGeometry();
    hedges.setAttribute('position',new T.Float32BufferAttribute(positions,3));hedges.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    hedges.setIndex(indices);hedges.computeVertexNormals();
    const mesh=new T.Mesh(hedges,new T.MeshStandardMaterial({vertexColors:true,roughness:1,flatShading:true}));
    mesh.castShadow=mesh.receiveShadow=true;scene.add(mesh);
}
function terrain(scene,rand) {
    const geo=new T.PlaneGeometry(720,720,150,150).rotateX(-Math.PI/2);
    const pts=geo.attributes.position, colors=[], color=new T.Color();
    for(let i=0;i<pts.count;i++){
        const x=pts.getX(i), z=pts.getZ(i), outer=Math.min(1,Math.max(0,(Math.hypot(x,z)-152)/80));
        const hill=outer*(13+11*Math.sin(x*.044+z*.008)+8*Math.cos(z*.031));
        pts.setY(i,height(x,z)+hill);
        const cell=Math.sin(Math.floor((x+z*.18)/27)*5+Math.floor((z-x*.13)/35)*3);
        color.setHex(cell>.5?0xb3a269:cell<-.2?0x809353:0x91a667);
        color.multiplyScalar(.91+.08*rand()+.05*Math.cos(z*.24));
        colors.push(color.r,color.g,color.b);
    }
    geo.setAttribute('color',new T.Float32BufferAttribute(colors,3)); geo.computeVertexNormals();
    const detail=texture(128,128,(g,w,h)=>{
        g.fillStyle='#f3f1d5';g.fillRect(0,0,w,h);
        for(let i=0;i<5000;i++){
            g.fillStyle=i%2?'rgba(115,112,76,.13)':'rgba(255,255,242,.6)';
            g.fillRect(rand()*w,rand()*h,1,2+rand()*5);
        }
    });
    detail.wrapT=detail.wrapS=T.RepeatWrapping; detail.repeat.set(130,130);
    const land=new T.Mesh(geo,new T.MeshStandardMaterial({map:detail,vertexColors:true,roughness:1}));
    land.receiveShadow=true;scene.add(land);
}

// Stubble and parallel cut rows below the start straight give the driver a reference for sideways speed.
function harvestField(scene,rand) {
    const geometry=new T.PlaneGeometry(75,23,28,12).rotateX(-Math.PI/2);
    const pts=geometry.attributes.position;
    for(let i=0;i<pts.count;i++){
        const z=pts.getZ(i)+15,x=pts.getX(i)+9+(z-15)*.28;
        pts.setXYZ(i,x,height(x,z)+.06,z);
    }
    geometry.computeVertexNormals();
    const map=texture(256,256,(g,w,h)=>{
        g.fillStyle='#bca273';g.fillRect(0,0,w,h);
        for(let y=0;y<h;y+=16){
            g.fillStyle='#9b855b';g.fillRect(0,y,w,2);
            g.fillStyle='#d1b680';g.fillRect(0,y+3,w,4);
        }
        for(let i=0;i<5800;i++){
            g.fillStyle=i%3?'rgba(117,91,52,.21)':'rgba(246,224,149,.55)';
            g.fillRect(rand()*w,rand()*h,1+rand()*5,1+rand());
        }
    });
    map.wrapS=map.wrapT=T.RepeatWrapping;map.repeat.set(5,1.15);
    const field=new T.Mesh(geometry,new T.MeshStandardMaterial({map,roughness:1}));
    field.receiveShadow=true;scene.add(field);
}
function atTrack(group,s,lane) {
    const p=course(s,lane), frame=new T.Group();
    frame.position.set(p.x,p.y+.12,p.z); frame.rotation.y=-Math.atan2(p.tz,p.tx);
    group.add(frame); return frame;
}
function banner(group,words,x,y,z,w,h,bg='#203b38',fg='#ffdfa1') {
    const map=texture(1024,128,(g,cw,ch)=>{
        g.fillStyle=bg;g.fillRect(0,0,cw,ch);
        const cell=ch/4;
        g.fillStyle=fg;
        for(let i=0;i<4;i++) for(let j=0;j<4;j++) if((i+j)%2===0) {
            g.fillRect(i*cell,j*cell,cell,cell);
            g.fillRect(cw-(i+1)*cell,j*cell,cell,cell);
        }
        g.font='italic 900 84px Helvetica, sans-serif';g.textAlign='center';g.textBaseline='middle';
        g.fillText(words,cw/2,ch*.54,cw*.72);
    });
    const sign=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshStandardMaterial({map,side:T.DoubleSide,roughness:1}));
    sign.position.set(x,y,z); sign.rotation.y=-Math.PI/2; group.add(sign);
}
// Each yellow board diagrams the actual approach and exit as seen from overhead by the driver.
function brakingBoard(group,turn) {
    const distance=30,s=turn.entry-distance;
    const sign=atTrack(group,s,-turn.direction*(roadHalfWidth(s)+4.85));
    const map=texture(256,240,(g,w,h)=>{
        g.fillStyle='#293b33';g.fillRect(0,0,w,h);
        g.fillStyle='#f6c452';g.fillRect(5,5,w-10,h-10);
        const begin=course(s+9),line=[];
        for(let at=s+9;at<=turn.exit+6;at+=.5){
            const p=course(at),dx=p.x-begin.x,dz=p.z-begin.z;
            line.push({x:dz*begin.tx-dx*begin.tz,y:-dx*begin.tx-dz*begin.tz});
        }
        const xs=line.map(p=>p.x),ys=line.map(p=>p.y);
        const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
        const scale=Math.min((w-66)/(x1-x0),128/(y1-y0));
        const path=line.map(p=>({x:w*.5+(p.x-(x1+x0)/2)*scale,y:90+(p.y-(y1+y0)/2)*scale}));
        g.strokeStyle=g.fillStyle='#263931';g.lineWidth=16;g.lineJoin=g.lineCap='round';
        g.beginPath();g.moveTo(path[0].x,path[0].y);for(const p of path.slice(1))g.lineTo(p.x,p.y);g.stroke();
        const tip=path.at(-1),back=path.at(-4),a=Math.atan2(tip.y-back.y,tip.x-back.x);
        g.save();g.translate(tip.x,tip.y);g.rotate(a);g.beginPath();
        g.moveTo(14,0);g.lineTo(-13,-18);g.lineTo(-13,18);g.closePath();g.fill();g.restore();
        g.fillRect(5,177,w-10,h-182);g.fillStyle='#f9eed3';g.font='bold 48px Helvetica,sans-serif';
        g.textAlign='center';g.textBaseline='middle';g.fillText(distance+' m',w/2,207);
    });
    for(const side of [-1,1])solid(sign,box,0x66543c,.1,1.5,side*1.15,.16,3,.16);
    const face=new T.Mesh(new T.PlaneGeometry(3.65,3.42),new T.MeshStandardMaterial({map,side:T.DoubleSide}));
    face.position.y=2.62;face.rotation.y=-Math.PI/2;sign.add(face);
}
function trackFurniture(group) {
    const gate=atTrack(group,0,0);
    for (const side of [-1,1]) {
        solid(gate,box,0x394b43,0,3,side*9.3,.42,7,.5);
        solid(gate,box,0xe9c265,0,1,side*9.3,.8,2,.85);
    }
    solid(gate,box,0x29453e,0,6.2,0,.4,1.48,19.4);
    banner(gate,'MOULIN RALLY',-.22,6.2,0,19,1.36);
    for(let j=0;j<2;j++) for(let i=0;i<20;i++) {
        const cell=atTrack(group,(j-.5)*.78,(i-9.5)*.78);
        solid(cell,box,(i+j)%2?0xe9e2c8:0x3e4540,0,.045,0,.79,.07,.79);
    }
    for(const pad of PADS) for(let k=0;k<3;k++){
        const f=atTrack(group,pad.at*LENGTH+k*1.7+.5,pad.lane);
        for(const side of [-1,1]){
            const stripe=solid(f,box,0x44ccb6,0,.055,side*.92,.48,.08,2.16);
            stripe.rotation.y=-side*.52;
        }
    }
    for(let s=6;s<LENGTH-3;s+=5.2){
        const curvature=bend(s), acute=Math.abs(curvature)>.026;
        for(const side of [-1,1]){
            if(acute && side*curvature<0){
                const f=atTrack(group,s,side*(roadHalfWidth(s)+.06));
                solid(f,box,Math.floor(s/5.2)%2?0xc45e42:0xeadeb7,0,.035,0,4.75,.085,.6);
            } else if(Math.floor(s/5.2)%3===0){
                const f=atTrack(group,s,side*(roadHalfWidth(s)+2.7));
                solid(f,box,0xf2e6bc,0,.55,0,.16,1.3,.22);
                solid(f,box,0xb74e34,0,.99,0,.17,.26,.23);
            }
        }
    }
    for(const turn of TECHNICAL_TURNS){
        brakingBoard(group,turn);
        for(const s of [turn.entry+2,turn.apex+3]){
            const f=atTrack(group,s,-turn.direction*(roadHalfWidth(s)+3.65));
            solid(f,box,0x6e5a43,0,.86,0,.16,1.72,.18);
            solid(f,box,0xe4bd58,0,1.95,0,.13,1.15,2.48);
            for(const dz of [-.51,.46])for(const half of [-1,1]){
                const bar=solid(f,box,0x344038,-.085,1.95+half*.20,dz,.045,.64,.18);
                bar.rotation.x=-turn.direction*half*.82;
            }
        }
        const s=turn.entry-10,f=atTrack(group,s,-turn.direction*(roadHalfWidth(s)+4.75));
        solid(f,box,0x71563c,0,1,0,.2,2,.2);
        banner(f,{mill:'MOULIN',orchard:'VERGER',meadow:'PRAIRIE'}[turn.id],0,1.85,0,3.7,.86,'#e6c56b','#263d36');
    }
}
function mill(group,x,z) {
    const base=new T.Group();base.position.set(x,height(x,z),z);base.rotation.y=-1.78;group.add(base);
    const tower=new T.CylinderGeometry(2.55,3.6,11.5,16);
    solid(base,tower,0xd9c6a1,0,5.5,0,1,1,1);
    solid(base,new T.CylinderGeometry(.16,3.25,3.4,16),0x805046,0,12.8,0,1,1,1);
    solid(base,drum,0x9b8a71,0,.46,0,3.65,.88,3.65);
    for(let i=0;i<22;i++){
        const a=i*2.4, y=1.1+(i%7)*1.27, radius=3.62-y*.091;
        const stone=solid(base,box,0xb1a084,Math.cos(a)*radius,y,Math.sin(a)*radius,.48,.19,.14);
        stone.rotation.y=Math.PI/2-a;
    }
    solid(base,box,0x564a38,0,1.25,3.45,1.45,2.5,.15);
    for(const y of [4.2,7.8]) solid(base,box,0x534e42,0,y,3.13-y*.044,.88,1.2,.26);
    const sails=new T.Group(); sails.position.set(0,9.5,3.3);base.add(sails);
    for(let i=0;i<4;i++){
        const arm=new T.Group();arm.rotation.z=i*Math.PI/2;sails.add(arm);
        solid(arm,box,0x543f30,0,3.25,0,.18,6.7,.17);
        solid(arm,box,0xe7daba,.72,4.55,0,1.35,3.7,.08);
        for(let j=0;j<6;j++) solid(arm,box,0x947b56,.69,2.72+j*.68,.07,1.5,.08,.09);
        solid(arm,box,0x84694d,1.4,4.4,.07,.09,4.2,.09);
    }
    // Sails share a moving frame; masonry can be batched separately.
    batchStaticLand(sails);
    base.remove(sails);batchStaticLand(base);base.add(sails);
    return sails;
}
function farm(group,x,z,yaw,scale=1) {
    const g=new T.Group();g.position.set(x,height(x,z),z);g.rotation.y=yaw;g.scale.setScalar(scale);group.add(g);
    solid(g,box,0xd1bd99,0,1.75,0,8,3.8,5);
    for(const side of [-1,1]){
        const roof=solid(g,box,0x925b48,0,4.08,side*1.36,8.7,.25,3.4);
        roof.rotation.x=side*.48;
    }
    solid(g,wedge,0xbca580,0,3.55,0,5.65,2.4,3.5);
    solid(g,box,0x815c48,-2.6,5,0,.72,2.8,.85);
    solid(g,box,0x5c503e,0,1.3,2.53,1.3,2.65,.12);
    solid(g,box,0x9c8970,0,.2,0,8.1,.55,5.12);
    for(const side of [-1,1]){
        solid(g,box,0x4f6158,side*2.7,2.15,2.53,1.1,1.25,.14);
        for(const dx of [-.73,.73])solid(g,box,0x71816d,side*2.7+dx,2.15,2.55,.27,1.35,.12);
        solid(g,box,0xe7d8b8,side*2.7,2.15,2.62,.07,1.25,.09);
        solid(g,box,0xe7d8b8,side*2.7,2.13,2.62,1.1,.08,.09);
        solid(g,box,0x7a644f,side*3.7,1.8,2.55,.16,3.6,.12);
        const seam=solid(g,box,0x765141,0,4.12,side*1.43,8.72,.07,.12);
        seam.rotation.x=side*.48;
    }
    solid(g,box,0x6c4939,0,4.94,0,8.7,.15,.22);
    for(let i=-3;i<=3;i++)solid(g,box,0xab7956,i,1.7,-2.51,.11,3.3,.12);
}
// A short plank crossing and two visible reaches of the mill leat share the road height.
function crossing(group) {
    const center=BRIDGE_CENTER;
    const boards=[],colors=[],indices=[];
    for(let n=-BRIDGE_HALF_PLANKS;n<=BRIDGE_HALF_PLANKS;n++){
        const s=center+n*PLANK_SPACING,tone=new T.Color(n%3?0xa18b6c:0x90795e),first=boards.length/3;
        for(const ds of [-.246,.246])for(const lane of [-8.2,0,8.2]){
            const p=course(s+ds,lane);
            boards.push(p.x,p.y+.15,p.z);colors.push(tone.r,tone.g,tone.b);
        }
        for(let j=0;j<2;j++){
            const i=first+j;indices.push(i,i+1,i+4,i,i+4,i+3);
        }
        if(n%4===0)for(const side of [-1,1]){
            const f=atTrack(group,s,side*8.4);
            solid(f,box,0x655b48,0,.65,0,.19,1.55,.19);
            if(n<BRIDGE_HALF_PLANKS){
                const q=course(s+4*PLANK_SPACING,side*8.4);
                const rail=new T.Mesh(box,paint(0x857862)),a=f.position,b=new T.Vector3(q.x,q.y+.12,q.z);
                const along=b.clone().sub(a);
                rail.position.copy(a).addScaledVector(along,.5);rail.position.y+=1.22;
                rail.scale.set(along.length()+.12,.15,.14);rail.quaternion.setFromUnitVectors(new T.Vector3(1,0,0),along.normalize());
                rail.castShadow=rail.receiveShadow=true;group.add(rail);
            }
        }
    }
    const deck=new T.BufferGeometry();
    deck.setAttribute('position',new T.Float32BufferAttribute(boards,3));deck.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    deck.setIndex(indices);deck.computeVertexNormals();
    const surface=new T.Mesh(deck,new T.MeshStandardMaterial({vertexColors:true,roughness:1}));
    surface.receiveShadow=true;group.add(surface);
    millLeat(group);
    // Sandstone parapet ends mark the narrower deck before its timber rail comes into view.
    for(const side of [-1,1])for(const end of [-1,1]){
        const f=atTrack(group,center+end*(BRIDGE_HALF_PLANKS+.65)*PLANK_SPACING,side*8.65);
        for(let i=0;i<3;i++)for(let j=0;j<3;j++)
            solid(f,box,(i+j)%2?0xab9c80:0xb6a98a,end*(.34+i*.64),.13+j*.29,side*i*.14,.63,.28,.74);
        solid(f,box,0xd1c4a3,end*.99,.91,side*.14,2.15,.18,1.05);
    }
}
function millLeat(group){
    const points=[],colors=[],indices=[],rand=lcg(4822),tint=new T.Color();
    const bed=[[-1.48,.035,0x99945e],[-1.26,.13,0x958361],[-1.06,.086,0xaa9470],[-.96,.068,0x708a72],
        [-.7,.065,0x72958b],[0,.066,0x7eaaa2],[.74,.068,0x7c9c8b],[.97,.072,0x789077],
        [1.07,.088,0xaa9470],[1.26,.14,0x958361],[1.48,.035,0x9b975f]];
    for(const side of [-1,1]){
        const first=points.length/3;
        for(let j=0;j<=54;j++){
            const lane=side*(8+j*.75),s=BRIDGE_CENTER+side*(1.6*Math.sin(j*.13)+.04*j);
            const width=(2.45+.34*Math.cos(j*.27))*(.04+.96*Math.min(1,(54-j)*.089));
            for(const [dx,y,tone] of bed){
                const p=course(s+dx*width+(rand()-.5)*.27,lane);
                points.push(p.x,p.y+y,p.z);tint.setHex(tone).multiplyScalar(.94+.10*rand());
                colors.push(tint.r,tint.g,tint.b);
            }
            if(j)for(let k=0;k<bed.length-1;k++){
                const n=first+j*bed.length+k,prev=n-bed.length;
                if(side>0)indices.push(prev,n,n+1,prev,n+1,prev+1);
                else indices.push(prev,prev+1,n+1,prev,n+1,n);
            }
            if(j<2 || j>50)continue;
            if(j%3===1){
                const f=atTrack(group,s+(rand()-.5)*width,lane);
                solid(f,box,0xa9c9ad,0,-.036,0,.45+rand()*.88,.014,.045+rand()*.04);
            }
            if(j%3!==0)continue;
            const bank=rand()>.48?1:-1,f=atTrack(group,s+(1.04+rand()*.28)*bank*width,lane);
            const rock=solid(f,crown,0x938971,.42,.015,.12,.25+rand()*.25,.12+rand()*.1,.22+rand()*.29);
            rock.rotation.y=rand()*3;
            for(let k=0;k<6;k++){
                const h=.48+rand()*.65,x=(rand()-.5)*.62,z=(rand()-.5)*.73;
                const stalk=solid(f,box,k%2?0x687b4e:0x82905b,x,h*.49,z,.06,h,.065);
                stalk.rotation.z=(rand()-.5)*.42;
                if(!k)solid(f,box,0x816748,x,h-.04,z,.09,.22,.09);
            }
        }
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(points,3));geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    geo.setIndex(indices);geo.computeVertexNormals();
    const brook=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,roughness:.78}));
    brook.receiveShadow=true;group.add(brook);
}
function orchard(group,rand) {
    for(let row=0;row<3;row++)for(let i=0;i<8;i++){
        const tree=atTrack(group,LENGTH*(.386+.011*i),-15-5.1*row);
        tree.rotation.y+=rand()*2;
        solid(tree,drum,0x776247,0,.92,0,.24,2.1,.27);
        for(let j=0;j<3;j++){
            const a=j*2.09+rand()*.4, x=Math.cos(a)*.9,z=Math.sin(a)*.9;
            solid(tree,crown,j%2?0x7d914b:0x698547,x,2.75+rand()*.65,z,1.48,1.34,1.48);
            solid(tree,crown,0xb36a42,x+.73,2.62,z+1.07,.12,.13,.12);
        }
    }
}
function ciderWagon(group) {
    const cart=atTrack(group,LENGTH*.417,-14);
    cart.rotation.y+=.18;
    solid(cart,box,0x6d503a,0,.84,0,3.4,.20,1.65);
    for(const side of [-1,1]){
        for(let j=0;j<3;j++)solid(cart,box,0x965843,0,1.04+j*.19,side*.81,3.32,.15,.09);
        for(const x of [-1.45,1.45])solid(cart,box,0x694c37,x,1.25,side*.85,.12,.77,.12);
        const shaft=solid(cart,box,0x8e714c,2.65,.64,side*.57,2.4,.13,.13);
        shaft.rotation.z=-.13;
        for(const x of [-1.07,1.06]){
            const wheel=solid(cart,drum,0x47483f,x,.53,side*.98,.51,.13,.51);wheel.rotation.x=Math.PI/2;
            const hub=solid(cart,drum,0x9e7c50,x,.53,side*1.06,.37,.036,.37);hub.rotation.x=Math.PI/2;
            for(let angle=0;angle<3;angle++){
                const spoke=solid(cart,box,0x5b523e,x,.53,side*1.09,.71,.064,.035);
                spoke.rotation.z=angle*Math.PI/3;
            }
        }
    }
    for(let j=0;j<3;j++){
        const x=(j-1)*.97;
        solid(cart,box,0xb38b53,x,1.32,0,.90,.58,1.22);
        for(let k=0;k<6;k++){
            solid(cart,crown,k%3?0xa4563c:0xb79a4a,x+(k%3-1)*.26,1.63,.23*(k%2?1:-1),.15,.12,.15);
        }
    }
}
function marshalPost(group) {
    const g=atTrack(group,5,13.8);
    solid(g,box,0xaa8a60,0,.63,0,5.7,1.2,2.4);
    for(const x of [-2.5,2.5])for(const z of [-1,1])solid(g,box,0x544e3e,x,2.2,z,.13,2.85,.13);
    for(let i=0;i<9;i++)solid(g,box,i%2?0xd7c79a:0xb96849,(i-4)*.67,3.77,0,.67,.19,2.98);
    for(const z of [-1.13,1.13])solid(g,box,0x635743,0,1.82,z,5.4,.14,.1);
    // Alternating pennants make the grid legible from the return bend.
    for(const side of [-1,1])for(let i=0;i<4;i++){
        const pole=atTrack(group,8+8*i,side*10.5);
        solid(pole,drum,0xbda477,0,2.25,0,.07,4.55,.07);
        const flag=solid(pole,box,i%2?0xe9c158:0xb36349,.38,3.86,0,.74,1.18,.045);
        flag.rotation.y=.23;
    }
}
export function buildLand(scene) {
    const rand=lcg(707);
    terrain(scene,rand);harvestField(scene,rand);road(scene,rand);cornerRuts(scene);
    const vergeSeed=lcg(191);
    grassVerge(scene,vergeSeed);hedgerows(scene,vergeSeed);
    const fixed=new T.Group();scene.add(fixed);
    trackFurniture(fixed);crossing(fixed);orchard(fixed,rand);ciderWagon(fixed);marshalPost(fixed);
    const moving=new T.Group();scene.add(moving);
    const {mill:millSite,farm:farmSite}=LANDMARKS;
    const sails=mill(moving,millSite.x,millSite.z);
    const yard=course(.291*LENGTH,28);
    farm(fixed,yard.x,yard.z,-.4,1.15);
    farm(fixed,yard.x-4,yard.z-12,1.1,.78);
    farm(fixed,farmSite.x,farmSite.z,2.3,1.3);
    farm(fixed,farmSite.x+9,farmSite.z+6,.8,.9);
    const trees=[];
    // At a hairpin an inner verge can face a different part of the course.
    const roadClearance=[];
    for(let s=0;s<LENGTH;s+=2)roadClearance.push({...course(s),radius:roadHalfWidth(s)+3.2});
    const warnings=TECHNICAL_TURNS.map(turn=>{
        const s=turn.entry-30;
        return course(s,-turn.direction*(roadHalfWidth(s)+4.85));
    });
    for(let i=0;i<165;i++){
        const s=rand()*LENGTH, side=rand()>.38?1:-1;
        const p=course(s,side*(roadHalfWidth(s)+6+rand()*19));
        if((p.x>-30 && p.x<54 && p.z>0 && p.z<57) || (s/LENGTH>.33 && s/LENGTH<.47 && side<0)
            || Math.hypot(p.x-millSite.x,p.z-millSite.z)<26 || Math.hypot(p.x-farmSite.x,p.z-farmSite.z)<20
            || Math.abs(s-BRIDGE_CENTER)<8
            || roadClearance.some(q=>(q.x-p.x)**2+(q.z-p.z)**2<q.radius*q.radius)
            || warnings.some(q=>Math.hypot(q.x-p.x,q.z-p.z)<6))continue;
        const h=4.3+rand()*5;
        trees.push({...p,rot:rand()*6.28,height:h,width:h*(.22+rand()*.14),tint:rand()*.64});
    }
    const grove=new T.Mesh(buildTreelineGeometry(T,trees,{paint:true}),new T.MeshStandardMaterial({vertexColors:true,roughness:1}));
    grove.castShadow=grove.receiveShadow=true; scene.add(grove);
    // Split-rail fences follow the outer pasture, with breaks for the starting grid.
    for(let s=19;s<LENGTH;s+=4.2){
        if(Math.sin(s*.032)<-.35 || TECHNICAL_TURNS.some(t=>t.direction>0 && s>t.entry-7 && s<t.exit+7))continue;
        const f=atTrack(fixed,s,roadHalfWidth(s)+5);
        solid(f,box,0x766247,0,.7,0,.18,1.5,.2);
        for(const y of [.5,1.04]) solid(f,box,0xa28b64,2.08,y,0,4.35,.13,.11);
    }
    for(let i=0;i<13;i++){
        const f=atTrack(fixed,35+i*2.7,-15-rand()*9);
        f.rotation.y+=rand()*2;
        const bale=solid(f,drum,0xc9aa6e,0,.81,0,.85,1.62,.85);
        bale.rotation.z=Math.PI/2;
        for(const side of [-1,1]){
            const twine=solid(f,drum,0x9b8357,side*.47,.81,0,.859,.044,.859);
            twine.rotation.z=Math.PI/2;
            for(const radius of [.58,.31]){
                const coil=solid(f,drum,0xb9985c,side*(.814+.01/radius),.81,0,radius,.028,radius);
                coil.rotation.z=Math.PI/2;
            }
        }
    }
    batchStaticLand(fixed);
    return sails;
}
