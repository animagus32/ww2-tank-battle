import {rideFrames} from './shanghai-ride.mjs';
import {enhanceTankRig} from './orchard-rig.mjs';
import {bindGunPivot} from './orchard-fx.mjs';
import {scopeMotionScale} from './orchard-lens.mjs';
import specs from './orchard-vehicles.json' with {type:'json'};
import * as T from '../runtime/vendor/fleet-three.mjs';
import {paintVehicle} from './orchard-livery.mjs';
import {MeshoptDecoder} from '../runtime/vendor/meshopt-decoder.mjs';
import {makeEffects} from './shanghai-fx.mjs';
import {streetMaterials} from './shanghai-street.mjs';
import {districts} from './shanghai-districts.mjs';
import {driverCamera,inForeground,cameraResponse} from './shanghai-camera.mjs';
import {stageCenter} from './shanghai-field.mjs';
import {vehicleLight,highWindows,lightAt,mixColor} from './shanghai-light.mjs';
import {sectorMarkers} from './shanghai-sector-markers.mjs';
import {batchScenery} from './shanghai-batches.mjs';

function sky(){
    return new T.Mesh(new T.SphereGeometry(790,32,20),new T.ShaderMaterial({
        side:T.BackSide,depthWrite:false,
        uniforms:{dusk:{value:0},night:{value:0},morning:{value:0},sunDir:{value:new T.Vector3()}},
        vertexShader:'varying vec3 ray;void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:`
        varying vec3 ray;
        uniform float dusk,night,morning;
        uniform vec3 sunDir;
        float hash(vec2 p){return fract(sin(dot(p,vec2(67.29,98.37)))*37538.1);}
        float noise(vec2 p){
            vec2 i=floor(p),f=fract(p);
            f=f*f*(3.-2.*f);
            return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
        }
        void main(){
            vec3 d=normalize(ray);
            float a=max(.0,d.y);
            vec2 p=d.xz/(a+.19)*1.36;
            float f=noise(p)*.48+noise(p*2.3)*.28+noise(p*5.2)*.16+noise(p*13.7)*.08;
            float alt=smoothstep(-.06,.49,a);
            vec3 sky=mix(vec3(.87,.92,.94),vec3(.18,.46,.72),sqrt(alt));
            vec3 dawn=mix(vec3(1.,.85,.65),vec3(.39,.59,.71),alt);
            vec3 amber=mix(vec3(1.,.65,.33),vec3(.27,.30,.49),sqrt(alt));
            sky=mix(mix(sky,dawn,morning),amber,dusk);
            float glow=max(0.,dot(d,sunDir));
            float cover=smoothstep(.39,.70,f)*smoothstep(.0,.19,a);
            vec3 cloud=mix(vec3(.99,.97,.89),vec3(.5,.62,.72),smoothstep(.46,.88,f));
            cloud=mix(cloud,vec3(.98,.50,.29)*(1.34-f*.74),dusk);
            sky=mix(sky,cloud,cover*.95);
            sky+=vec3(.36,.25,.16)*pow(glow,8.)+vec3(1.,.81,.53)*pow(glow,190.);
            vec3 blue=mix(vec3(.226,.307,.46),vec3(.021,.048,.132),sqrt(alt));
            blue+=cover*.054+pow(glow,17.)*vec3(.16,.24,.29);
            gl_FragColor=vec4(mix(sky,blue,night),1.);
        }`
    }));
}
function flag(scene,x,z){
    const pole=new T.Mesh(new T.CylinderGeometry(.05,.085,6.8,10),new T.MeshStandardMaterial({color:0x463931}));
    pole.position.set(x,3.4,z);scene.add(pole);
    const canvas=document.createElement('canvas');
    canvas.width=300;canvas.height=200;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#c33321';ctx.fillRect(0,0,300,200);
    ctx.fillStyle='#173974';ctx.fillRect(0,0,150,100);
    ctx.translate(75,50);ctx.fillStyle='#fff';
    for(let j=0;j<12;j++){
        ctx.rotate(Math.PI/6);ctx.beginPath();ctx.moveTo(-5,-19);
        ctx.lineTo(0,-37);ctx.lineTo(5,-19);ctx.fill();
    }
    ctx.beginPath();ctx.arc(0,0,17.4,0,2*Math.PI);ctx.fill();
    const texture=new T.CanvasTexture(canvas);
    texture.colorSpace=T.SRGBColorSpace;
    const geo=new T.PlaneGeometry(3.24,2.16,16,5);
    const cloth=new T.Mesh(geo,new T.MeshStandardMaterial({map:texture,side:T.DoubleSide}));
    cloth.position.set(x+1.62,5.64,z);cloth.castShadow=true;scene.add(cloth);
    const p=geo.attributes.position;
    return t=>{
        for(let i=0;i<p.count;i++){
            const f=p.getX(i)+1.62;
            p.setZ(i,f*.134*Math.sin(f*3+t*4.5+p.getY(i)*.62));
        }
        p.needsUpdate=true;geo.computeVertexNormals();
    };
}

async function loadModels(assets,scene){
    const loader=new T.GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const templates={};
    await Promise.all(['map','panzer4','t34','sherman','light','scout'].map(async type=>{
        const local=['map','light','scout'].includes(type);
        const path='runtime/'+(local?'shanghai/':'bocage/tanks/')+type+'.glb';
        const {scene:root}=await loader.loadAsync(assets[path]??path);
        let model=root;
        root.traverse(node=>{
            if(node.userData.unitId)model=node;
            if(node.isMesh){
                node.castShadow=true;
                node.receiveShadow=true;
                if(node.material.map)node.material.map.anisotropy=4;
                if(node.material.normalMap)node.material.normalMap.anisotropy=4;
                if(node.material.name==='Light')node.material.emissive.setHex(0x99572d);
            }
        });
        if(!local){
            model.position.set(0,0,0);
            model.rotation.set(0,0,0);
            model.scale.setScalar(1);
        }
        // The title parade uses the same three defender templates as the match.
        if(type!=='map')paintVehicle(model,type,local?'jp':'cn');
        templates[type]=model;
    }));
    scene.add(templates.map);
    return templates;
}

const poses={
    title:[[-20.5,4.2,25.8],[-30,2.67,10],43],
    bridge:[[27,27,79],[-11,4,2],49],
    overview:[[0,119,73],[0,0,-3],43],
    drive:[[0,4.42,10],[0,1.5,0],49]
};
const previews={
    classic:poses.title,
    conquest:[[-44,106,219],[0,2,60],47],
    lanes:[[-21.5,4.25,25.1],[-29.8,2.22,7],44],
    bridge:[[24,18,33],[-6,3,66],47],
    mill:[[-4,21,75],[-51,5,115],48],
    port:[[12,14,46],[58,3,80],44]
};
const hours={
    // sky light, ground bounce, intensity, sun, intensity, fog and heading
    classic:[0xcde3ff,0x988977,1.43,0xffdfb1,2.83,0xe1c4ab,.013,69,91,52],
    lanes:[0xc3e0ff,0xb69278,1.65,0xffd092,3.24,0xe0cfb8,.013,42,58,-86],
    bridge:[0xc2e6ff,0xbda588,1.77,0xfff3df,3.38,0xabc6d4,.006,50,108,-37],
    mill:[0xffead8,0x9887a6,1.79,0xffaa59,4.1,0xe3aa87,.009,-83,48,-42],
    port:[0x9ec9ff,0x9789a3,1.01,0x93bcff,1.96,0x2b4467,.009,-56,81,-34]
};
const parade=[
    {id:0,x:-25,z:14,type:'sherman',yaw:Math.PI-.32},
    {id:1,x:-29.7,z:8.1,type:'panzer4',yaw:Math.PI+.2},
    {id:2,x:-22,z:7,type:'t34',yaw:Math.PI}
];
// Reserve taps and short clicks for issuing orders, even on a touch screen.
function orbitGestures(canvas,controls,zoom){
    let press=null;
    canvas.addEventListener('pointerdown',e=>{
        press=e.isPrimary?{x:e.clientX,y:e.clientY}:null;
        controls.enableRotate=controls.enablePan=true;
    },true);
    canvas.addEventListener('pointermove',e=>{
        if(!press||!controls.enabled)return;
        if(Math.hypot(e.clientX-press.x,e.clientY-press.y)>5)press=null;
        controls.enableRotate=controls.enablePan=!press;
    },true);
    for(const event of ['pointerup','pointercancel']){
        canvas.addEventListener(event,()=>{
            press=null;
            controls.enableRotate=controls.enablePan=true;
        },true);
    }
    canvas.addEventListener('wheel',e=>{
        if(controls.enabled)return;
        e.preventDefault();
        zoom(e.deltaY*(e.deltaMode===1?16:1));
    },{passive:false});
}

export async function makeView(canvas,assets){
    const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
    renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
    renderer.toneMapping=T.ACESFilmicToneMapping;
    renderer.toneMappingExposure=1.11;
    const scene=new T.Scene(),camera=new T.PerspectiveCamera(42,1,.23,1024);
    const dome=sky();
    scene.fog=new T.FogExp2(0xe1c4ab,.007);
    const sun=new T.DirectionalLight(0xffdfb1,2.83);
    sun.castShadow=true;
    sun.shadow.mapSize.set(2048,2048);
    Object.assign(sun.shadow.camera,{left:-60,right:60,top:60,bottom:-60,near:1,far:241});
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.normalBias=.037;sun.shadow.bias=-.00019;
    const ambient=new T.HemisphereLight(0xcde3ff,0x988977,1.43);
    // Give the board a dark base when a wide or zoomed-out view sees its edges.
    const base=new T.Mesh(new T.PlaneGeometry(720,720),new T.MeshBasicMaterial({color:0x645b50}));
    base.rotation.x=-Math.PI/2;base.position.y=-3;
    scene.add(sun,sun.target,ambient,dome,base);
    const models=await loadModels(assets,scene);
    batchScenery(models.map);
    const lightVehicles=vehicleLight(models),lightWindows=highWindows(models.map);
    const drawEffects=makeEffects(scene,models.map);
    const paintStreet=streetMaterials(models.map);
    const city=districts(scene,models.map);
    const sectors=sectorMarkers(scene);
    const oldFlags=new T.Group();
    scene.add(oldFlags);
    const flags=[flag(oldFlags,-31.35,12),flag(oldFlags,5.45,34),flag(oldFlags,31,34)];
    const controls=new T.OrbitControls(camera,canvas);
    const orbitButtons={...controls.mouseButtons};
    controls.enableDamping=false;controls.minDistance=7;
    controls.minPolarAngle=.02;controls.maxPolarAngle=1.46;
    controls.screenSpacePanning=false;
    const point=new T.Vector3(),vehicles=new Map();
    const driver=driverCamera(),ride=rideFrames();
    const wide=matchMedia('(min-width: 1100px) and (min-height: 680px) and (pointer: fine)');
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    let width=1,height=1,preset='',stage='classic';
    orbitGestures(canvas,controls,delta=>{
        if(preset==='drive')driver.zoom(delta);
    });
    function project(x,y,z){
        point.set(x,y,z).project(camera);
        return {x:(.5+point.x/2)*width,y:(.5-point.y/2)*height,visible:point.z<1&&point.z>-1&&Math.abs(point.x)<1&&Math.abs(point.y)<1};
    }
    function pointerRay(clientX,clientY){
        const rect=canvas.getBoundingClientRect();
        const u=(clientX-rect.left)/rect.width,v=(clientY-rect.top)/rect.height;
        point.set(u*2-1,1-v*2,.5).unproject(camera).sub(camera.position).normalize();
    }
    function ground(clientX,clientY,height=0){
        pointerRay(clientX,clientY);
        if(point.y>=-.0001)return null;
        const distance=(height-camera.position.y)/point.y;
        if(distance<=0)return null;
        point.multiplyScalar(distance).add(camera.position);
        return {x:point.x,z:point.z};
    }
    function setView(name,key=stage){
        preset=name;stage=key;
        const center=stageCenter(key);
        const scale=Math.max(1,.98/camera.aspect);
        const conquest=key==='conquest',command=conquest&&name==='overview';
        // Leave left-button selection to the commander. Touch orbit still
        // uses OrbitControls' independent touches binding.
        Object.assign(controls.mouseButtons,command?
            {LEFT:null,MIDDLE:orbitButtons.RIGHT,RIGHT:orbitButtons.LEFT}:orbitButtons);
        const pose=name==='title'?previews[key]:
            name==='atlas'?[[0,228*scale,164*scale+50],[0,0,50],51]:
            name==='ending'?previews.port:
            command?[[0,304,117],[0,0,50],52]:
            name==='overview'&&key!=='classic'?
                [[center.x,119,center.z+49],[center.x,0,center.z],48]:poses[name];
        const [[x,y,z],[tx,ty,tz],fov]=pose;
        controls.enabled=name==='overview'||name==='bridge';
        controls.target.set(tx,ty,tz);
        camera.position.set(x,y,z);
        controls.maxDistance=660;
        if(name==='overview'){
            const scale=command?Math.max(height<560?1.19:1,.79/camera.aspect):Math.max(height<560?1.22:1,.81/camera.aspect);
            camera.position.sub(controls.target).multiplyScalar(scale).add(controls.target);
            controls.maxDistance=Math.max(305,camera.position.distanceTo(controls.target));
        }
        if(name==='title'&&conquest){
            const compact=height>width;
            const zoom=compact?Math.max(1.15,1.15/camera.aspect):Math.max(1,1.55/camera.aspect);
            camera.position.sub(controls.target).multiplyScalar(Math.min(3.5,zoom)).add(controls.target);
        }
        if(name==='title'&&camera.aspect<1&&['classic','lanes'].includes(stage)){
            controls.target.set(-27.1,.72,12.6);
        }
        camera.fov=name==='title'&&camera.aspect<1?55:fov;
        camera.near=.23;
        camera.clearViewOffset();
        if(name==='title'&&conquest){
            const compact=height>width;
            camera.setViewOffset(width,height,compact?0:-width*.202,compact?height*.215:height*.013,width,height);
        }
        if(name==='atlas'){
            const compact=width<=1024&&height>width;
            camera.setViewOffset(width,height,compact?0:-width*.165,compact?height*.14:-height*.02,width,height);
        }
        if(name==='overview'){
            const dy=command?.033:(height<690?.065:.046);
            camera.setViewOffset(width,height,0,Math.round(height*dy),width,height);
        }
        camera.updateProjectionMatrix();
        controls.update();
        camera.updateMatrixWorld();
    }
    function panTo(x,z){
        if(!controls.enabled||!Number.isFinite(x)||!Number.isFinite(z))return;
        const offset=camera.position.sub(controls.target);
        if(offset.length()>116)offset.setLength(116);
        controls.target.set(x,0,z);
        camera.position.add(controls.target);
        controls.update();
        camera.updateMatrixWorld();
    }
    function follow(unit,t,events,lookDelta,walls){
        const eye=driver.pose(unit,camera.aspect,height<570,wide.matches,lookDelta,walls);
        const pose=reduced?eye:cameraResponse(eye,driver,unit,t,events);
        camera.position.set(pose.x,pose.y,pose.z);
        controls.target.set(unit.x,1.5,unit.z);
        camera.rotation.set(pose.pitch,-pose.heading,pose.roll??0,'YXZ');
        if(camera.near!==pose.near||camera.fov!==pose.fov){
            camera.near=pose.near;
            camera.fov=pose.fov;
            camera.updateProjectionMatrix();
        }
    }
    function resize(){
        const w=canvas.clientWidth,h=canvas.clientHeight;
        if(width===w&&height===h)return;
        width=w;height=h;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.5));
        renderer.setSize(w,h,false);
        camera.aspect=w/h;
        setView(preset||'title',stage);
    }
    // Per-slot rigs own their belt uniforms and lamps. Reuse them on restart,
    // after seeking to a different vehicle, and when returning to the menu.
    const reserves=new Map();
    function createVehicle(type,id,enemy){
        const key=id+':'+type;
        if(!enemy&&reserves.has(key))return reserves.get(key);
        const group=new T.Group(),vehicle=models[type==='guard'?'light':type].clone();
        const rig={group,vehicle,type,belts:[],wheels:[],dustTracks:[]};
        vehicle.traverse(node=>{
            const data=node.userData;
            if(data.turretId||node.name==='Crown')rig.turret=node;
            if(data.slide)rig.slide=node;
            if(data.suspensionId)rig.body=node;
            if(data.radioWhip)rig.antenna=node;
            if(data.rollingRadius)rig.wheels.push(node);
            if(data.shoePitch){
                const offset=data.trackOffset;
                rig.dustTracks.push({offset});
                node.traverse(part=>{
                    if(part.morphTargetInfluences?.length)rig.belts.push({part,pitch:data.shoePitch,offset});
                });
            }
        });
        group.add(vehicle);
        if(type==='guard')group.scale.set(1.24,1.22,1.14);
        if(!enemy){
            const spec=specs[type];
            rig.pivot=bindGunPivot(rig.slide,spec);
            enhanceTankRig(rig,vehicle,spec,T);
            rig.rest={...rig.susp};
            reserves.set(key,rig);
        }
        return rig;
    }
    function updateModels(state,opening,selected,t){
        const units=opening&&['lanes','classic'].includes(state.stage)&&preset==='title'?parade:[...state.slots.filter(u=>u.type),...state.enemies];
        for(const [id,rig] of vehicles){
            if(!units.some(u=>id===u.id&&u.type===rig.type)){
                scene.remove(rig.group);vehicles.delete(id);
            }
        }
        for(const unit of units){
            const {type,x,z,id}=unit,enemy=unit.side==='enemy';
            if(!vehicles.has(id)){
                const rig=createVehicle(type,id,enemy);
                vehicles.set(id,rig);
                scene.add(rig.group);
            }
            const rig=vehicles.get(id),root=rig.group;
            root.visible=preset!=='drive'||!selected?.type||(unit===selected?
                driver.lens==='chase':!inForeground(camera.position,selected,unit));
            root.position.set(x,.05,z);
            if(!enemy){
                const scale=unit===selected&&preset==='drive'?scopeMotionScale(driver.power):1;
                ride.draw(rig,state,unit,t,reduced?.25:scale);
                continue;
            }
            const event=state.events.findLast(e=>e.kind==='shot'&&e.id===id);
            const age=event?t-event.time:Infinity;
            const sway=age<.3?Math.sin(age*14)*.042:0;
            const {heading=Math.PI,aim=heading}=unit;
            root.rotation.set(-sway,Math.PI-heading,0,'YXZ');
            if(rig.turret)rig.turret.rotation.y=heading-aim;
        }
        return units;
    }
    function draw(state,titleTime=0,selectedId=0,substep=0,lookRate=0){
        resize();
        const opening=preset==='title'||preset==='atlas',closing=preset==='ending';
        const t=opening?titleTime:state.time+(closing?titleTime:substep);
        const selected=state.slots[selectedId];
        if(preset==='drive'){
            const unit=selected?.type?selected:state.slots.find(u=>u.type)??selected;
            if(unit?.type)follow(unit,t,state.events,lookRate*substep,state.walls);
        }else{
            controls.target.clamp(new T.Vector3(-93,0,-62),new T.Vector3(93,8,162));
            controls.update();
        }
        const key=preset==='atlas'?'bridge':state.stage;
        const day=lightAt(key,t,state.duration,opening);
        const fleet=city(state,t,preset,selected,camera,titleTime,day);
        dome.position.copy(camera.position);
        const distance=camera.position.distanceTo(controls.target);
        const {from,to,k,night,dusk,morning}=day;
        const a=hours[from],b=hours[to],mix=i=>T.MathUtils.lerp(a[i],b[i],k);
        const dx=mix(7),dy=mix(8),dz=mix(9);
        const uniforms=dome.material.uniforms;
        uniforms.sunDir.value.set(dx,dy,dz).normalize();
        lightVehicles(day);lightWindows(day);
        uniforms.dusk.value=dusk;uniforms.night.value=night;uniforms.morning.value=morning;
        mixColor(scene.fog.color,a[5],b[5],k);
        scene.fog.density=Math.min(mix(6),.37/distance+.00042);
        if(preset==='atlas')scene.fog.density=.00068;
        if(key==='conquest'&&opening)scene.fog.density=.31/distance+.00028;
        if(key==='conquest'&&preset==='overview')scene.fog.density=Math.min(scene.fog.density,.32/distance);
        mixColor(ambient.color,a[0],b[0],k);
        mixColor(ambient.groundColor,a[1],b[1],k);
        ambient.intensity=mix(2);
        mixColor(sun.color,a[3],b[3],k);
        sun.intensity=mix(4);
        mixColor(base.material.color,preset==='atlas'?0x3f514f:0x706453,0x162034,night);
        base.scale.setScalar(key==='conquest'&&opening?3:1);
        const radius=Math.min(125,Math.max(49,distance*.61));
        const shadow=sun.shadow.camera;
        if(radius!==shadow.right){
            Object.assign(shadow,{left:-radius,right:radius,bottom:-radius,top:radius,far:342});
            shadow.updateProjectionMatrix();
        }
        const snap=v=>Math.round(v/(radius/1024))*radius/1024;
        const x=snap(closing?74:controls.target.x),z=snap(closing?64:controls.target.z);
        sun.target.position.set(x,0,z);sun.position.set(x+dx,dy,z+dz);
        const units=updateModels(state,opening,selected,t);
        paintStreet(t,state,day,fleet);
        drawEffects(state,t,opening||closing,units,selected,preset==='drive'?camera.position:null,
            preset==='drive'?driver.lens:null,driver.power,day,fleet);
        sectors(state,t,day,camera);
        oldFlags.visible=state.stage!=='conquest';
        if(oldFlags.visible)for(const update of flags)update(t);
        renderer.render(scene,camera);
    }
    resize();
    return {draw,project,ground,panTo,stepRide:ride.advance,setView,driver,screenHeading:()=>-controls.getAzimuthalAngle()};
}
