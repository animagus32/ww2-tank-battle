import * as T from '../runtime/vendor/fleet-three.mjs';
import {MeshoptDecoder} from '../runtime/vendor/meshopt-decoder.mjs';
import vehicles from './orchard-vehicles.json' with {type:'json'};
import {paintVehicle} from './orchard-livery.mjs';
import {smokeSprite} from './orchard-fx.mjs';
import {recoilKick,hullRock,hullRecoilShift} from './tank-exhibit-data.mjs';
import {makeDriftTracks,makeRaceEffects} from './tank-race-fx.mjs';
import {aimAt, chassisPose, lateralSlipSpeed} from './tank-race-sim.mjs';
import {VEHICLES} from './tank-race-field.mjs';
import {runningSurface} from './tank-race-audio.mjs';
import {course,roadHalfWidth} from './tank-race-course.mjs';
import {buildLand} from './tank-race-land.mjs';

function sky() {
    return new T.Mesh(new T.SphereGeometry(540,28,14),new T.ShaderMaterial({
        side:T.BackSide,depthWrite:false,
        vertexShader:'varying vec3 ray; void main(){ray=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:`
            varying vec3 ray;
            float hash(vec2 p){return fract(sin(dot(p,vec2(53.31,97.17)))*43758.54);}
            float noise(vec2 p){vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
                return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
            float cloud(vec2 p){return .54*noise(p)+.27*noise(p*2.04)+.13*noise(p*4.03)+.06*noise(p*8.1);}
            void main(){vec3 d=normalize(ray); float y=max(d.y,0.);
                vec3 c=mix(vec3(.88,.88,.75),vec3(.33,.62,.78),smoothstep(-.04,.62,y));
                vec2 p=d.xz/(y+.13)*2.7; float n=cloud(p);
                vec3 vapor=mix(vec3(.76,.80,.80),vec3(1.,.97,.87),smoothstep(.45,.62,n+.8*(n-cloud(p+.12))));
                c=mix(c,vapor,smoothstep(.48,.64,n)*smoothstep(.008,.12,y)*.86);
                c+=vec3(.22,.15,.04)*pow(max(dot(d,normalize(vec3(.85,.33,-.42))),0.),15.);
                gl_FragColor=vec4(c,1.);
            }`
    }));
}
async function loadRig(entry,loader,assets) {
    const file='tanks/'+entry.type+'.glb';
    const glb=await loader.loadAsync(assets[file] ?? 'runtime/bocage/'+file);
    const spec=vehicles[entry.type];
    paintVehicle(glb.scene,entry.type,spec.faction);
    let hull,slide,turret,body;
    const wheels=[],belts=[];
    glb.scene.traverse(node=>{
        if(node.userData.unitId===spec.rig) hull=node;
        if(node.userData.suspensionId) body=node;
        if(node.userData.turretId) turret=node;
        if(node.userData.slide) slide=node;
        if(node.userData.rollingRadius) wheels.push(node);
        if(node.userData.shoePitch) node.traverse(part=>{
            if(part.morphTargetInfluences?.length) belts.push({part,pitch:node.userData.shoePitch});
        });
        if(node.isMesh) node.castShadow=node.receiveShadow=true;
    });
    if(!hull)throw Error('Missing model '+entry.tag);
    hull.position.set(0,0,0); hull.rotation.set(0,0,0); hull.scale.setScalar(1);
    const root=new T.Group(); root.add(hull);
    const jets=[];
    for(const side of [-1,1]){
        const jet=new T.Mesh(new T.CylinderGeometry(.14,.025,1,9).rotateZ(-Math.PI/2),
            new T.MeshBasicMaterial({color:0x8afcf0,transparent:true,opacity:.83,toneMapped:false}));
        jet.position.set(-spec.halfLength-.35,.68,side*spec.halfWidth*.63);
        root.add(jet);jets.push(jet);
    }
    return {root,hull,body,spec,heavy:spec.role==='重型',jets,wheels,belts,slide,slideX:slide.position.x,turret};
}
export async function makeView(canvas) {
    const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.65));
    renderer.shadowMap.enabled=true; renderer.shadowMap.type=T.PCFSoftShadowMap;
    renderer.toneMapping=T.ACESFilmicToneMapping;
    const scene=new T.Scene(), camera=new T.PerspectiveCamera(52,1,.14,600);
    scene.fog=new T.FogExp2(0xd4dac4,.0061);
    const dome=sky();scene.add(dome);
    const sun=new T.DirectionalLight(0xffe3af,2.65);
    sun.castShadow=true;
    sun.shadow.mapSize.set(1536,1536);
    Object.assign(sun.shadow.camera,{left:-33,right:33,top:33,bottom:-33,near:1,far:150});
    sun.shadow.camera.updateProjectionMatrix(); sun.shadow.normalBias=.025;sun.shadow.bias=-.00022;
    scene.add(sun,sun.target,new T.HemisphereLight(0xfff0d4,0xa4a074,1.65));
    const packed=document.getElementById('race-assets');
    const assets=packed ? JSON.parse(packed.textContent) : {};
    const loader=new T.GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const rigs=new Map(await Promise.all(VEHICLES.map(async entry=>{
        const rig=await loadRig(entry,loader,assets);
        scene.add(rig.root);
        return [entry.type,rig];
    })));
    const sails=buildLand(scene);
    const dust=Array.from({length:44},(_,i)=>{
        const sprite=smokeSprite('wash',i%2); sprite.name='Tread dust';sprite.visible=false;scene.add(sprite);
        return {sprite,born:-10,boost:false,slip:0,x:0,y:0,z:0,vx:0,vz:0};
    });
    const target=new T.Vector3(),eye=new T.Vector3(),look=new T.Vector3(),projected=new T.Vector3();
    const forward=new T.Vector3(1,0,0);
    const fx=makeRaceEffects(scene,rigs.size);
    const tracks=makeDriftTracks(scene);
    const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
    let lastTime=-1, lastDust=-1, dustIndex=0, lastMode='',lastW=0,lastH=0;
    let displayedRace;
    function resetEffects() {
        fx.reset();tracks.reset();
        for(const d of dust){d.born=-10;d.sprite.visible=false;}
        lastDust=-1;lastTime=-1;lastMode='';dustIndex=0;
    }
    function draw(race,elapsed,dt) {
        const w=canvas.clientWidth,h=canvas.clientHeight;
        if(!w || !h)return;
        if(lastW!==w || lastH!==h){
            renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
            lastW=w;lastH=h;
        }
        const grid=race.phase==='grid', player=race.racers[0], p=course(player.distance,player.lane);
        const mode=grid?'grid':'chase';
        if(race!==displayedRace || race.time<lastTime)resetEffects();
        displayedRace=race;
        const playerSpec=rigs.get(race.field[0].type).spec;
        const extraLength=playerSpec.halfLength-vehicles.chaffee.halfLength;
        const extraHeight=playerSpec.top-vehicles.chaffee.top;
        const emitDust=race.time-lastDust>.095;
        let cameraSlip=0;
        for(const r of race.racers){
            const rig=rigs.get(race.field[r.id].type);
            // Finished opponents roll clear of the line while their time stays fixed.
            const coast=r.finish===null ? 0 : 1-Math.exp(-(race.time-r.finish)*.55);
            const distance=r.distance+coast*(19+3*r.id), lane=r.lane+(11-r.lane)*coast;
            const q=chassisPose(coast?{...r,distance,lane}:r);
            const surface=runningSurface(distance,lane);
            const scrub=lateralSlipSpeed(r),slide=T.MathUtils.clamp(Math.abs(scrub)/12,0,1);
            const slip=Math.max(slide,r.cornerScrub*.55);
            if(r.id===0){
                tracks.update(r,q,race.time,slip,surface,rig.spec);
                cameraSlip=Math.sign(scrub)*slide*(reducedMotion.matches?0:1);
            }
            rig.root.position.set(q.x,q.y,q.z);
            rig.root.rotation.order='YXZ';
            rig.root.rotation.set(q.bank,-q.yaw,q.pitch);
            const age=race.time-r.shotTime;
            const aim=aimAt(race,r), targetPose=aim && course(aim.distance,aim.lane);
            const rel=age<.13 ? r.shotHeading-q.yaw : targetPose ? Math.atan2(targetPose.z-q.z,targetPose.x-q.x)-q.yaw : 0;
            rig.turret.rotation.y=-rel;
            const shotRel=r.shotHeading-q.yaw;
            const rock=hullRock(age,shotRel,rig.heavy),shift=hullRecoilShift(age,shotRel,rig.heavy);
            const motion=reducedMotion.matches?.28:1;
            rig.slide.position.x=rig.slideX-(rig.heavy?.78:.68)*recoilKick(age);
            rig.hull.position.set(shift.x*motion,0,shift.z*motion);
            rig.body.rotation.z=rock.z*motion;rig.body.rotation.x=rock.x*motion;
            rig.body.position.y=rock.squat*motion;
            const travel=distance+shift.trackShift*motion;
            for(const wheel of rig.wheels) wheel.rotation.z=-travel/wheel.userData.rollingRadius;
            for(const {part,pitch} of rig.belts) part.morphTargetInfluences[0]=T.MathUtils.euclideanModulo(travel/pitch,1);
            for(const jet of rig.jets){
                jet.visible=r.boosting;
                jet.scale.x=1.2+.42*Math.sin(race.time*39+r.id);
            }
            if(emitDust && r.speed>4 && lastTime!==race.time && surface!=='timber'){
                const tx=Math.cos(q.yaw),tz=Math.sin(q.yaw),twin=slip>.24;
                const firstSide=Math.floor(race.time*10+r.id)%2?1:-1;
                for(let i=0;i<(twin?2:1);i++){
                    const d=dust[dustIndex++%dust.length],side=i?-firstSide:firstSide;
                    const across=side*rig.spec.halfWidth*.82,back=rig.spec.halfLength*.72;
                    d.born=race.time;d.boost=r.boosting;d.slip=slip;
                    d.x=q.x-tx*back-tz*across;d.y=q.y+.12;d.z=q.z-tz*back+tx*across;
                    const sweep=T.MathUtils.clamp(-scrub*.46,-7,7)+side*.5;
                    d.vx=-tx*.9-tz*sweep;d.vz=-tz*.9+tx*sweep;
                    d.sprite.material.color.setHex(surface==='grass'?0x928362:0xc3aa7e);
                }
            }
        }
        if(emitDust) lastDust=race.time;
        for(const d of dust){
            const age=race.time-d.born;
            d.sprite.visible=age>=0 && age<.88;
            if(!d.sprite.visible)continue;
            const size=.6+age*(2.5+1.8*d.slip);
            d.sprite.scale.set(size*(1.15+.4*d.slip),size,1);
            d.sprite.material.opacity=(1-age/.88)*(d.boost?.7:.48+.27*d.slip);
            d.sprite.position.set(d.x+age*d.vx,d.y+age*.52,d.z+age*d.vz);
        }
        fx.draw(race);
        if(grid) {
            // A low three-quarter view across the starting row. Leave the left
            // of a wide frame free for the printed course card.
            const back=course(player.distance-(w<620?12.5:10.6)-extraLength*1.8,player.lane+5.8+extraLength*.6);
            eye.set(back.x,back.y+3.4+extraHeight*.55,back.z);
            const focus=course(player.distance+2,player.lane+(w>760?-2.3:0));
            target.set(focus.x,focus.y+(w/h<.85?-2:1.6)+extraHeight*.5,focus.z);
        } else {
            // Stay outside the swinging tail and keep the exit of the bend in view.
            const slide=Math.abs(cameraSlip),rear=player.distance-(player.boosting?11.8:10.8)-slide*1.8-extraLength*1.4;
            const width=roadHalfWidth(rear)-.8;
            const back=course(rear,T.MathUtils.clamp(player.lane*.92-cameraSlip*2.2,-width,width));
            const focus=course(player.distance+8+slide*1.4,player.lane*.8+cameraSlip*.95);
            eye.set(back.x,back.y+5.4+slide*.35+extraHeight*.6,back.z);
            target.set(focus.x,focus.y+1.15+extraHeight*.5,focus.z);
        }
        const frameTime=grid?dt:Math.max(0,race.time-lastTime);
        const follow=lastMode!==mode?1:1-Math.exp(-frameTime*(12-4*Math.abs(cameraSlip)));
        camera.position.lerp(eye,follow);look.lerp(target,follow);camera.lookAt(look);
        forward.subVectors(look,camera.position);forward.y=0;forward.normalize();
        const fov=grid?52:player.boosting?64:55+2*Math.abs(cameraSlip);
        if(Math.abs(camera.fov-fov)>.01){camera.fov+=(fov-camera.fov)*follow;camera.updateProjectionMatrix();}
        dome.position.copy(camera.position);
        sun.target.position.set(p.x,p.y,p.z);sun.position.set(p.x-28,p.y+53,p.z-38);
        sails.rotation.z=.35+(grid?elapsed:race.time)*.35;
        lastMode=mode;lastTime=race.time;
        renderer.render(scene,camera);
        const rival=aimAt(race,player);
        if(!rival || race.phase!=='running')return null;
        const q=course(rival.distance,rival.lane);
        projected.set(q.x,q.y+3.3,q.z).project(camera);
        if(projected.z<0 || projected.z>1 || Math.abs(projected.x)>1 || Math.abs(projected.y)>1)return null;
        return {x:(projected.x+1)*50,y:(1-projected.y)*50,tag:race.field[rival.id].tag};
    }
    return {draw,forward,effect:fx.event,resetEffects};
}
