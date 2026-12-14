import * as T from '../runtime/vendor/fleet-three.mjs';
import {makeProps} from './shanghai-props.mjs';
import {makePlumes,PLUME_TIME} from './shanghai-plumes.mjs';
import {REPAIRS} from './shanghai-field.mjs';
import {LANES,TRACK_LIMIT} from './shanghai-sim.mjs';

// Every fragment is sampled at its age, including its landing and one bounce.
// The same wall is reconstructed when the viewer scrubs backwards.
const variant=i=>{const f=Math.sin(i*113.1+21)*57371.341;return f-Math.floor(f);};
const clamp=t=>Math.min(1,Math.max(0,t));
const archX=[-19.3,6.8,19.3];

function brick(){
    const geo=new T.BufferGeometry(),xyz=[];
    for(let i=0;i<3;i++){
        for(const sign of [-1,1]){
            for(const j of [0,1,2,2,1,3]){
                const p=[];
                p[i]=sign*.5;
                p[(i+1)%3]=(j%2-.5)*sign;
                p[(i+2)%3]=j<2?-.5:.5;
                xyz.push(...p);
            }
        }
    }
    geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    geo.computeVertexNormals();
    return geo;
}
// A flattened sack with pinched corners and a narrow seam at the belly.
function sandbag(){
    const geo=new T.BufferGeometry(),xyz=[],indices=[];
    const rings=[[-.5,.35],[-.39,.456],[-.15,.5],[0,.525],[.1,.5],[.4,.454],[.5,.33]];
    const sides=16;
    const curve=x=>Math.sign(x)*Math.sqrt(Math.abs(x));
    for(const [row,[y,r]] of rings.entries()){
        for(let i=0;i<sides;i++){
            const a=i*Math.PI*2/sides;
            xyz.push(curve(Math.cos(a))*r,y-.045*Math.cos(4*a),curve(Math.sin(a))*r);
            if(row===0)continue;
            const j=row*sides+i,k=row*sides+(i+1)%sides;
            indices.push(j-sides,j,k,k,k-sides,j-sides);
        }
    }
    const top=(rings.length-1)*sides;
    for(let i=1;i<sides-1;i++)indices.push(0,i,i+1,top,top+i+1,top+i);
    geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
}
function texture(cloud){
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=128;
    const ctx=canvas.getContext('2d');
    for(let j=0;j<(cloud?56:1);j++){
        const r=cloud?15+variant(j)*17:64;
        const x=64+(cloud?70*(variant(j+201)-.5):0);
        const y=64+(cloud?70*(variant(j+111)-.5):0);
        const grad=ctx.createRadialGradient(x,y,0,x,y,r);
        grad.addColorStop(0,cloud?'#ffffff44':'#ffffff');
        grad.addColorStop(.35,cloud?'#ffffff28':'#ffffff80');
        grad.addColorStop(1,'#fff0');
        ctx.fillStyle=grad;
        ctx.fillRect(0,0,128,128);
    }
    return new T.CanvasTexture(canvas);
}
function batch(scene,geometry,material,count){
    const mesh=new T.InstancedMesh(geometry,material,count);
    mesh.frustumCulled=false;
    mesh.receiveShadow=mesh.castShadow=!material.isMeshBasicMaterial;
    scene.add(mesh);
    const o=new T.Object3D(),color=new T.Color();
    return {
        reset(){mesh.count=0;},
        add(ink,x,y,z,w,h,d,rx=0,ry=0,rz=0){
            if(mesh.count>=count)return;
            o.position.set(x,y,z);
            o.scale.set(w,h,d);
            o.rotation.set(rx,ry,rz);
            o.updateMatrix();
            mesh.setMatrixAt(mesh.count,o.matrix);
            mesh.setColorAt(mesh.count++,color.set(ink));
        },
        flush(){
            mesh.instanceMatrix.needsUpdate=true;
            if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
        }
    };
}

// The long footprint and the two narrower contact bands ground the models
// even in the shadow of a street wall. All moving silhouettes use one draw.
function contactShadows(scene){
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=128;
    const ctx=canvas.getContext('2d'),image=ctx.createImageData(128,128);
    for(let i=0;i<128*128;i++){
        const x=Math.abs((i%128-63.5)/64),z=Math.abs(((i>>7)-63.5)/64);
        const soft=clamp((1-Math.hypot(x*x,z*z)) * 1.45);
        const tread=clamp(1-Math.abs(x-.53)*6)*clamp((.74-z)*6);
        image.data[4*i+3]=Math.round(158*soft+80*tread);
    }
    ctx.putImageData(image,0,0);
    const mat=new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),transparent:true,
        depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
    const mesh=new T.InstancedMesh(new T.PlaneGeometry(),mat,80);
    mesh.frustumCulled=false;scene.add(mesh);
    const obj=new T.Object3D();
    const sizes={sherman:[4.55,8.1],panzer4:[4.9,8.1],t34:[5.1,8.5],
        light:[3.8,6.1],guard:[4.6,7.1],scout:[3.25,6],truck:[3.95,8.5]};
    function add(u){
        if(mesh.count>=mesh.instanceMatrix.count)return;
        const [w,d]=sizes[u.type];
        obj.rotation.set(-Math.PI/2,0,u.yaw??-u.heading);
        obj.scale.set(w,d,1);obj.position.set(u.x,.064,u.z);
        obj.updateMatrix();mesh.setMatrixAt(mesh.count++,obj.matrix);
    }
    return (units,goals)=>{
        mesh.count=0;
        units.forEach(add);
        for(const goal of goals)if(goal.type==='truck'&&goal.status==='active')add(goal);
        mesh.instanceMatrix.needsUpdate=true;
    };
}

// Irregular road stains and persistent scorch marks share one instanced decal.
function roadWear(scene){
    const contact=contactShadows(scene);
    const trails=trackImprints(scene);
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=128;
    const ctx=canvas.getContext('2d');
    const image=ctx.createImageData(128,128);
    for(let i=0;i<128*128;i++){
        const dx=i%128-64,dy=Math.floor(i/128)-64;
        const r=Math.hypot(dx,dy)/64;
        const a=Math.atan2(dy,dx);
        const edge=.16*Math.sin(a*11)+.099*Math.cos(a*6);
        image.data.set([54,41,35,200*clamp(1-r*(1.22+edge+variant(i)*.5))],4*i);
    }
    ctx.putImageData(image,0,0);
    const tex=new T.CanvasTexture(canvas);
    tex.colorSpace=T.SRGBColorSpace;
    const marks=new T.InstancedMesh(new T.PlaneGeometry(),new T.MeshBasicMaterial({
        map:tex,transparent:true,opacity:.9,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1
    }),200);
    const o=new T.Object3D();
    marks.frustumCulled=false;
    scene.add(marks);
    function add(x,z,w,h,angle=0){
        if(marks.count>=200)return;
        o.position.set(x,.027,z);
        o.rotation.set(-Math.PI/2,0,angle);
        o.scale.set(w,h,1);o.updateMatrix();
        marks.setMatrixAt(marks.count++,o.matrix);
    }
    return (state,units)=>{
        trails(state);
        marks.count=0;
        for(const w of state.walls.slice(0,3)){
            for(const sign of [-1,1]){
                for(let i=0;i<7;i++){
                    const seed=13*w.lane+21*sign+i;
                    add(LANES[w.lane]+sign*(4.2+variant(seed)*1.8),-54+i*13+variant(seed+2)*8,6.2,9.4,variant(seed));
                }
            }
            add(w.x,w.z,9,4);
        }
        for(const ev of state.events){
            if(ev.kind==='kill'||ev.kind==='collapse')add(ev.x,ev.z,7.8,6.1,ev.id);
        }
        contact(units,state.goals);
        marks.instanceMatrix.needsUpdate=true;
    };
}

function trackImprints(scene){
    const canvas=document.createElement('canvas');
    canvas.width=256;canvas.height=64;
    const c=canvas.getContext('2d');
    for(const left of [8,207]){
        c.fillStyle='#35271d4d';c.fillRect(left,0,41,64);
        for(let i=0;i<4;i++){
            c.fillStyle='#251f18b3';c.fillRect(left+2,16*i+1,37,9);
            c.clearRect(left+14,16*i+5,13,4);
        }
        for(let i=0;i<256;i++)c.clearRect(left+variant(i)*41,variant(300+i)*64,2,2);
    }
    const map=new T.CanvasTexture(canvas);
    map.colorSpace=T.SRGBColorSpace;
    const mat=new T.MeshBasicMaterial({map,transparent:true,opacity:.53,depthWrite:false,
        polygonOffset:true,polygonOffsetFactor:-1});
    const tracks=new T.InstancedMesh(new T.PlaneGeometry(),mat,TRACK_LIMIT);
    tracks.frustumCulled=false;
    scene.add(tracks);
    const tile=new T.Object3D();
    return state=>{
        tracks.count=0;
        for(const mark of state.tracks){
            const age=state.time-mark.time;
            if(age>=14)continue;
            tile.position.set(mark.x,.023,mark.z);
            tile.rotation.set(-Math.PI/2,0,-mark.angle);
            tile.scale.set(mark.width,(mark.length+.028)*clamp((14-age)*.32),1);
            tile.updateMatrix();
            tracks.setMatrixAt(tracks.count++,tile.matrix);
        }
        tracks.instanceMatrix.needsUpdate=true;
    };
}

function plusTexture(){
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=128;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='white';
    ctx.fillRect(43,4,42,120);ctx.fillRect(4,43,120,42);
    return new T.CanvasTexture(canvas);
}

function orderMarkers(scene,light,plus){
    const group=new T.Group();
    scene.add(group);
    function ring(color,radius,width){
        const mesh=new T.Mesh(new T.TorusGeometry(radius,width,6,64),
            new T.MeshBasicMaterial({color,toneMapped:false}));
        mesh.rotation.x=-Math.PI/2;
        group.add(mesh);
        return mesh;
    }
    const selected=ring(0xffcf72,3.56,.14);
    selected.material.transparent=true;
    const target=ring(0xff694f,3.15,.16);
    const destination=ring(0x9effe1,1.28,.14);
    const pads=REPAIRS.map(({x,z,r})=>{
        const band=ring(0x4ce69b,r,.126);
        band.position.set(x,.13,z);
        const pad=new T.Mesh(new T.CylinderGeometry(r,r,.04,64),new T.MeshBasicMaterial({
            color:0x08774d,toneMapped:false,transparent:true,opacity:.42,depthWrite:false
        }));
        pad.position.set(x,.059,z);
        const cross=new T.Mesh(new T.PlaneGeometry(4.3,4.3),new T.MeshBasicMaterial({
            map:plus,color:0xc0ffdb,toneMapped:false,transparent:true,depthWrite:false
        }));
        cross.position.set(x,.105,z);cross.rotation.x=-Math.PI/2;
        cross.renderOrder=1;
        group.add(pad,cross);
        return {band,pad};
    });
    return (opening,time,unit,enemies,driving)=>{
        group.visible=!opening;
        if(opening)return;
        pads.forEach(({band,pad},i)=>{
            const pulse=Math.sin(time*3+i)*.5+.5;
            band.position.y=.116+pulse*.075;
            pad.material.opacity=.38+pulse*.16;
        });
        selected.visible=!!unit?.type&&!driving;
        destination.visible=target.visible=false;
        if(!selected.visible)return;
        selected.position.set(unit.x,.17,unit.z);
        const focus=enemies.find(e=>e.id===unit.focus);
        if(focus){
            target.visible=true;
            target.position.set(focus.x,.24,focus.z);
            for(let i=0;i<4;i++){
                const a=i*Math.PI/2;
                light.add(0xff694f,focus.x+Math.sin(a)*3.25,.24,focus.z+Math.cos(a)*3.25,.38,.145,1.98,0,a);
            }
        }
        let previous=unit;
        for(const node of unit.path){
            const dx=node.x-previous.x,dz=node.z-previous.z;
            const distance=Math.hypot(dx,dz);
            for(let d=.55;d<distance;d+=2){
                const f=d/distance;
                light.add(0x96f8d4,previous.x+dx*f,.12,previous.z+dz*f,.29,.084,1.18,0,Math.atan2(dx,dz));
            }
            previous=node;
        }
        if(unit.path.length&&!focus){
            destination.visible=true;
            destination.position.set(previous.x,.16,previous.z);
            light.add(0xe1fff4,previous.x,.17,previous.z,.63,.23,.63,0,Math.PI/4);
        }
    };
}

export function makeEffects(scene,map){
    const wear=roadWear(scene);
    const arches=archX.map((_,i)=>map.getObjectByName('GEO-Arch'+i));
    const archPaint=arches.map(arch=>{
        const materials=[];
        arch.traverse(node=>{
            if(!node.isMesh)return;
            node.material=node.material.clone();
            materials.push(node.material);
        });
        return materials;
    });
    // Fade only the moving camera's sightline through an arch. Its shadow,
    // ground barricade and simulation state remain intact until collapse.
    function clearCrossing(unit,eye){
        for(const [index,x] of archX.entries()){
            let opacity=1;
            if(eye&&unit?.type){
                for(let y=1.5;y<=5.25;y+=.5){
                    const f=(y-1.5)/(eye.y-1.5);
                    const dx=Math.abs(unit.x+(eye.x-unit.x)*f-x);
                    const dz=Math.abs(unit.z+(eye.z-unit.z)*f-3);
                    const gap=Math.max(dx-.9,dz-3.4);
                    opacity=Math.min(opacity,.13+.87*clamp((gap-1.1)/1.65));
                }
            }
            for(const material of archPaint[index]){
                material.opacity=opacity;
                if(material.transparent!==(opacity<1)){
                    material.transparent=opacity<1;
                    material.needsUpdate=true;
                }
            }
        }
    }
    const blocks=batch(scene,brick(),new T.MeshStandardMaterial({roughness:.9}),920);
    const bags=batch(scene,sandbag(),new T.MeshStandardMaterial({roughness:1}),24*LANES.length);
    const hot=batch(scene,brick(),new T.MeshBasicMaterial({toneMapped:false}),340);
    const normalBlend=new T.SpriteMaterial().blending;
    const dust=texture(true),flash=texture(false),plus=plusTexture(),pool=[];
    const markers=orderMarkers(scene,hot,plus);
    let used=0;
    function puff(x,y,z,r,tint,alpha,angle=0,fire=false,map=fire?flash:dust){
        if(alpha<.01||used>=144)return;
        if(!pool[used]){
            const sprite=new T.Sprite(new T.SpriteMaterial({depthWrite:false,transparent:true,toneMapped:false}));
            pool.push(sprite);scene.add(sprite);
        }
        const v=pool[used++];
        v.visible=true;v.position.set(x,y,z);v.scale.setScalar(r);
        v.material.map=map;
        v.material.blending=fire?T.AdditiveBlending:normalBlend;
        v.material.rotation=angle;
        v.material.color.set(tint);
        v.material.opacity=alpha;
    }
    function fragment(i,t,x,y,z,size,ink,speed){
        const a=variant(i)*6.283;
        const vy=variant(i+2)*speed,flight=(vy+Math.sqrt(vy*vy+24*y))/12;
        const bounce=Math.max(0,t-flight),f=Math.min(t,flight)+Math.min(.23,bounce)*.37;
        const distance=f*speed*(.26+variant(i+8)*.74);
        const h=t<flight?y+vy*t-6*t*t:Math.max(0,2.1*bounce-7*bounce*bounce);
        blocks.add(ink,x+distance*Math.cos(a),h+.34*size,z+distance*Math.sin(a),size*1.35,size*.64,size,
            f*4.6,a+3*f,f*2.6);
    }
    function wall(w,t){
        const a=archX[w.lane];
        arches[w.lane].visible=t<0;
        for(let i=0;i<24;i++){
            const row=Math.floor(i/6),x=w.x+(i%6-2.5)*.8+(row%2-.5)*.18;
            const y=.18+row*.34,z=w.z+variant(i)*.13;
            const ink=[0x8a765c,0xaa9771,0x766351,0xb69470][i%4];
            if(t>=0)fragment(i,t,x,y,z,.58,ink,4.8);
            else if(w.hp>50||row<3||i%3===0)bags.add(ink,x,y,z,.837,.386,.81,0,.22*(variant(i)-.5),.064*(variant(i+12)-.5));
        }
        if(t<0){
            for(const s of [-1,1])blocks.add(0x433c31,w.x+s*1.76,.9,w.z+.52,.22,2.15,.22,.16);
            return;
        }
        for(let i=0;i<60;i++){
            const x=a+variant(i+11)*.62-.31;
            const y=i<32?(i%16)*.217:3.2+variant(i+20)*1.61;
            const z=i<32?3+(i<16?2.65:-2.65):variant(i)*6;
            fragment(i+90,Math.max(0,t-y*.045),x,y,z,.64,[0x8f5940,0x6e5346,0x635e56,0xad9677][i%4],3.1);
        }
        for(let i=0;i<8;i++)puff(a+1.3*Math.sin(i),2+t*2,variant(i)*6,4+t*5,0xc9b497,.68*clamp(1-t/3),i+t*.24);
    }
    function burst(ev,t,large){
        const {x,z,id}=ev;
        const r=large?2.3:1;
        puff(x,1.45,z,7*r,0xff8325,clamp(1-t*3),0,true);
        puff(x,1.45,z,3*r,0xfffbd6,clamp(1-t*5),0,true);
        for(let i=0;i<(large?7:2);i++){
            const a=i*2.4;
            puff(x+r*Math.sin(a)*t,1.6+t*(2+i*.3),z+r*Math.cos(a)*t,
                (1.3+t*2.7)*r,t<.29?0xe78c41:large?0x433f3a:0xb8aba0,
                .74*clamp(1-t/(large?3.4:1.1)),i+t*.43);
        }
        for(let i=0;i<(large?18:6);i++){
            const seed=i+id*19;
            if(large)fragment(seed,Math.min(t,1.8),x,.92,z,.19+variant(i)*.35,0x39352c,5.62);
            if(t>.56)continue;
            const a=i*2.4,dist=t*(5+variant(seed+2)*7);
            hot.add(i%2?0xffb62a:0xfff3bc,x+Math.sin(a)*dist,
                1+t*(3+variant(seed)*9)-11*t*t,z+Math.cos(a)*dist,.092,.09,.71, -.39,a);
        }
    }
    const plumes=makePlumes(scene);
    // Orchard's tapered, additive streaks share one draw even during a volley.
    const trails=batch(scene,new T.CylinderGeometry(.056,.009,1.48,10).rotateX(Math.PI/2),
        new T.MeshBasicMaterial({transparent:true,opacity:.8,blending:T.AdditiveBlending,
            depthWrite:false,toneMapped:false}),64);
    function tracer(ev,t,units,origin,power){
        const target=units.find(u=>u.id===ev.targetId);
        const dx=(target?.x??ev.tx)-origin.x,dz=(target?.z??ev.tz)-origin.z;
        const a=Math.atan2(dx,dz),ally=ev.side==='ally';
        const f=clamp(t/ev.duration);
        const width=1/power;
        trails.add(ally?0xffdc85:0xffa15b,origin.x+dx*f,origin.y,origin.z+dz*f,width,width,1,0,a);
    }
    const props=makeProps(blocks,hot,puff,fragment);
    return function render(state,time,opening,units,selected,driverEye,lens=null,power=1,day,fleet){
        wear(state,units);
        used=0;
        blocks.reset();bags.reset();hot.reset();
        markers(opening,time,selected,state.enemies,!!driverEye);
        clearCrossing(selected,driverEye);
        for(const u of units)if(u.repairing){
            for(let i=0;i<5;i++){
                const f=(time*.84+i/5)%1,a=2.4*i;
                puff(u.x+Math.sin(a)*2.51,.58+f*3.92,u.z+Math.cos(a)*2.51,
                    .72+f*.36,0x62ffb2,Math.sin(f*Math.PI),0,false,plus);
            }
        }
        const collapse=[];
        for(const ev of state.events)if(ev.kind==='collapse')collapse[ev.lane]=ev.time;
        for(const w of state.walls.slice(0,3))wall(w,w.hp?-1:time-collapse[w.lane]);
        plumes.begin();
        trails.reset();
        for(let i=state.events.length-1;i>=0;i--){
            const ev=state.events[i],t=time-ev.time;
            if(t>PLUME_TIME)break;
            if(t<0)continue;
            if(ev.kind==='shot'){
                const own=driverEye&&selected?.id===ev.id;
                const origin=plumes.shot(ev,t,own?(lens??'chase'):null,power);
                if(t<ev.duration)tracer(ev,t,units,origin,own?power:1);
            }
            if(t>3.4)continue;
            if(ev.kind==='shot'&&ev.targetId===null&&t>=ev.duration&&t<ev.duration+.62){
                const age=t-ev.duration;
                puff(ev.tx,.4+age,ev.tz,2.6+age*4,0xe3c8a2,.78*(1-age/.62),age);
            }
            if(ev.kind==='hit'&&t<1.1)burst(ev,t,false);
            if(ev.kind==='kill'||ev.kind==='collapse'||ev.kind==='breach')burst(ev,t,true);
        }
        plumes.end();
        trails.flush();
        props(state,time,collapse,day,fleet);
        // Distant drifting smoke and small fires at the edges of the diorama.
        for(const [x,z,y] of [[-32,-14,1.3],[-49,-32,3],[38,3,2],[-15,-60,3],[13,-59,2],[54,-33,4],[-69,-58,34],[88,149,2],[-84,135,2]]){
            if(y<30){
                puff(x,y,z,7+Math.sin(time*11+x),0xff832e,.93,0,true);
                puff(x,y-.61,z,3.7,0xffd23e,.81,0,true);
                for(let j=0;j<9;j++){
                    const f=(time*(.45+.3*variant(j))+variant(x+j))%1;
                    const size=.073*(1-f);
                    hot.add(j%2?0xff9c49:0xffd382,x+f*f*2+Math.sin(j+f*2),y+f*5,
                        z+Math.cos(j*7+f),size,size*2.2,size,0,0,-f);
                }
            }
            for(let i=0;i<9;i++){
                const f=((time*.121+i/9+variant(x))%1);
                puff(x+f*f*9+Math.sin(i),y+f*23,z+Math.cos(i)*1.52,6+f*14,
                    i%2?0x403b36:0x574d46,.68*(1-f),f*1.69+i);
            }
        }
        if(opening)for(let i=0;i<45;i++){
            const f=(time*.14+variant(i))%1;
            hot.add(0xffac4e,-31+variant(i+7)*16+f*1.5,8*f,5+variant(i+100)*15,.014,.033,.014,0,0,-.53);
        }
        for(let i=used;i<pool.length;i++)pool[i].visible=false;
        blocks.flush();bags.flush();hot.flush();
    };
}
