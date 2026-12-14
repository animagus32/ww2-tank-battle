import {landHitNormal} from './orchard-land-batches.mjs';
import {blastScale} from './orchard-equipment.mjs';
import vehicles from './orchard-vehicles.json' with {type:'json'};
import * as T from '../runtime/vendor/fleet-three.mjs';
import {chipMap} from './orchard-fx.mjs';

function scarMap(){
    const canvas=document.createElement('canvas');canvas.width=canvas.height=96;
    const ctx=canvas.getContext('2d'),pixels=ctx.createImageData(96,96);
    let seed=715;
    for(let y=0;y<96;y++)for(let x=0;x<96;x++){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        const noise=seed/4294967296,u=(x-47.5)/48,v=(y-47.5)/48,a=Math.atan2(v,u);
        const edge=Math.hypot(u,v)*(1+.13*Math.sin(3*a)+.095*Math.cos(7*a))+.09*noise;
        const rim=Math.max(0,1-Math.abs(edge-.40)*9)*(.6+.4*Math.cos(a-.8));
        const i=(y*96+x)*4,tone=23+rim*91+noise*20;
        pixels.data.set([tone+8,tone+3,tone,225*Math.max(0,Math.min(1,(.96-edge)*1.8))],i);
    }
    ctx.putImageData(pixels,0,0);const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;return texture;
}

export function makeImpacts(scene,landScene){
    let land=landScene;
    const shard=new T.BufferGeometry();
    const points=[[-.85,-.58,-.42],[.84,-.46,-.53],[.55,-.42,.72],[-.63,-.56,.59],[.07,.83,.05]];
    const faces=[[0,1,4],[1,2,4],[2,3,4],[3,0,4],[0,3,2],[0,2,1]];
    shard.setAttribute('position',new T.Float32BufferAttribute(faces.flatMap(f=>f.flatMap(i=>points[i])),3));shard.computeVertexNormals();
    const spark=new T.CylinderGeometry(.32,.87,1,5);
    const mats={spark:new T.MeshBasicMaterial({color:0xffcf73,toneMapped:false}),
        bright:new T.MeshBasicMaterial({color:0xfff3ba,toneMapped:false})};
    for(const [key,color] of Object.entries({brick:0xaf6850,earth:0x776347,stone:0xa59b82,metal:0x494740})){
        mats[key]=new T.MeshStandardMaterial({color,roughness:.86,side:T.DoubleSide});
    }
    const scar=new T.PlaneGeometry(1,1),scarMaterial=new T.MeshBasicMaterial({map:scarMap(),
        transparent:true,opacity:.90,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
    const chip=new T.PlaneGeometry(1,1),chipMaterial=new T.MeshBasicMaterial({map:chipMap(),
        transparent:true,opacity:.94,depthWrite:false,toneMapped:false,
        polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3});
    const fragments=[],groundMarks=[],wallMarks=[],ray=new T.Raycaster();
    const normal=new T.Vector3(),direction=new T.Vector3(),up=new T.Vector3(0,1,0),front=new T.Vector3(0,0,1),matrix=new T.Matrix3();
    function mark(e,rig,ground,scale){
        const decal=new T.Mesh(scar,scarMaterial);
        if(rig){
            direction.set(Math.cos(e.angle),0,Math.sin(e.angle));
            const origin=new T.Vector3(e.x,e.y,e.z).addScaledVector(direction,2.7);
            ray.set(origin,direction.clone().negate());ray.far=5.6;
            rig.group.updateWorldMatrix(true,true);
            const hit=ray.intersectObject(rig.vehicle,true).find(h=>h.face && !h.object.userData.scar);
            if(!hit)return;
            normal.copy(hit.face.normal).applyMatrix3(matrix.getNormalMatrix(hit.object.matrixWorld)).normalize();
            if(normal.dot(direction)<0)normal.negate();
            decal.position.copy(hit.point).addScaledVector(normal,.014);
            decal.quaternion.setFromUnitVectors(front,normal);decal.rotateZ(e.id*1.16);
            decal.scale.set(...(e.kind==='nonpen'?[.32,.24,1]:[.47,.33,1]));
            decal.scale.multiplyScalar(scale);
            decal.userData.scar=true;
            scene.add(decal);
            let part=hit.object;
            while(part.parent && part!==rig.turret && part!==rig.body)part=part.parent;
            (part===rig.turret?rig.turret:rig.body).attach(decal);
        }else if(e.kind==='earth'){
            decal.position.set(e.x,ground+.020,e.z);decal.rotation.x=-Math.PI/2;decal.rotateZ(e.id);
            decal.scale.set(1.06,.78,1);scene.add(decal);groundMarks.push(decal);
            if(groundMarks.length>32)scene.remove(groundMarks.shift());
        }
    }
    // A shell that struck masonry leaves a crater on the visible wall. The collision grid is
    // coarser than the meshes, so the contact point can sit half a metre off the surface.
    function markWall(e){
        if(!land||e.kind!=='stone')return;
        const dir=new T.Vector3(-Math.cos(e.angle),0,-Math.sin(e.angle));
        ray.set(new T.Vector3(e.x,e.y,e.z).addScaledVector(dir,-1.7),dir);
        ray.far=3.4;
        let hit=null,normal=null;
        for(const candidate of ray.intersectObject(land,true)){
            if(!candidate.face||candidate.object.userData.fineDetail)continue;
            const n=landHitNormal(candidate);
            if(Math.abs(n.y)>.75)continue;
            hit=candidate;normal=n;break;
        }
        if(!hit){
            ray.set(new T.Vector3(e.x,e.y+1.5,e.z),new T.Vector3(0,-1,0));
            ray.far=3.2;
            for(const candidate of ray.intersectObject(land,true)){
                if(!candidate.face||candidate.object.userData.fineDetail)continue;
                hit=candidate;normal=landHitNormal(candidate);break;
            }
        }
        if(!hit||!normal)return;
        const decal=new T.Mesh(chip,chipMaterial);
        decal.position.copy(hit.point).addScaledVector(normal,.02);
        decal.quaternion.setFromUnitVectors(front,normal);
        decal.rotateZ(e.id*1.16);
        decal.scale.set(1.15,.95,1);
        scene.add(decal);
        wallMarks.push(decal);
        while(wallMarks.length>48){const oldest=wallMarks.shift();scene.remove(oldest);}
    }
    function burst(e,rig,ground){
        if(e.shotId===undefined || e.kind==='fire')return;
        const skip=e.kind==='ricochet',blocked=e.kind==='nonpen';
        const armor=skip||blocked||['hit','glance','wreck','detonate'].includes(e.kind),heavy=e.kind==='wreck'||e.kind==='detonate';
        if(e.kind==='glance')return;
        const scale=blastScale(vehicles[e.shooterType]?.caliber??75);
        if(!skip)mark(e,armor?rig:null,ground,scale);
        markWall(e);
        let seed=e.id*1781;
        const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
        const count=Math.round(scale*(skip?11:blocked?14:heavy?37:armor?20:e.kind==='earth'?13:17));
        for(let i=0;i<count;i++){
            const hot=armor && i<(heavy?24:blocked?12:17);
            const material=hot?(i%3?'spark':'bright'):armor?'metal':e.kind==='base'?'brick':e.kind;
            const obj=new T.Mesh(hot?spark:shard,mats[material]);
            const a=skip?Math.atan2(e.outZ,e.outX)+(random()-.5)*.68:e.angle+(random()-.5)*(armor?2.65:5.85);
            const velocity=(hot?5:2.2)+random()*(hot?8:4.4);
            const size=hot?.017+random()*.021:.048+random()*(heavy?.18:.105);
            const life=hot?.12+random()*.22:.48+random()*.42;
            obj.position.set(e.x,e.y,e.z);scene.add(obj);
            fragments.push({obj,hot,size,start:e,life,ground,
                vx:Math.cos(a)*velocity,vz:Math.sin(a)*velocity,vy:skip?e.outY*velocity+.4+random()*1.8:(hot?1:2)+random()*(heavy?7:4),
                spin:random()*8-4});
        }
    }
    function update(time){
        for(let i=fragments.length-1;i>=0;i--){
            const f=fragments[i],t=time-f.start.time;
            if(t>=f.life){scene.remove(f.obj);fragments.splice(i,1);continue;}
            const decay=1-t/f.life,fall=f.hot?8:14;
            const y=f.start.y+f.vy*t-fall*t*t;
            f.obj.position.set(f.start.x+f.vx*t,Math.max(f.ground+.022,y),f.start.z+f.vz*t);
            if(f.hot){
                direction.set(f.vx,f.vy-2*fall*t,f.vz).normalize();
                f.obj.quaternion.setFromUnitVectors(up,direction);
                f.obj.scale.set(f.size*decay,(.19+.044*Math.hypot(f.vx,f.vz))*decay,f.size*decay);
            }else{
                f.obj.rotation.set(t*f.spin,t*(f.spin+5),t*3);
                f.obj.scale.setScalar(f.size*Math.min(1,decay*5));
            }
        }
    }
    function clear(){
        for(const f of fragments)scene.remove(f.obj);
        for(const m of groundMarks)scene.remove(m);
        for(const m of wallMarks)scene.remove(m);
        fragments.length=groundMarks.length=wallMarks.length=0;
    }
    return {burst,update,clear,setLand(next){land=next;}};
}
