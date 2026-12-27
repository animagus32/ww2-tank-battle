import {landHitNormal} from './orchard-land-batches.mjs';
import {blastScale} from './orchard-equipment.mjs';
import vehicles from './orchard-vehicles.json' with {type:'json'};
import * as T from '../runtime/vendor/fleet-three.mjs';
import {chipMap} from './orchard-fx.mjs';
import {makeArmorSparks} from './orchard-armor-sparks.mjs';

function makeCanvasMap(size,draw){
    if(typeof document==='undefined')return null;
    const canvas=document.createElement('canvas');canvas.width=canvas.height=size;
    const ctx=canvas.getContext('2d'),pixels=ctx.createImageData(size,size);
    draw(pixels.data,size);
    ctx.putImageData(pixels,0,0);
    const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
    return texture;
}

function scarMap(){
    return makeCanvasMap(96,(data,size)=>{
        let seed=715;
        for(let y=0;y<size;y++)for(let x=0;x<size;x++){
            seed=(Math.imul(seed,1664525)+1013904223)>>>0;
            const noise=seed/4294967296,u=(x-47.5)/48,v=(y-47.5)/48,a=Math.atan2(v,u);
            const edge=Math.hypot(u,v)*(1+.13*Math.sin(3*a)+.095*Math.cos(7*a))+.09*noise;
            const rim=Math.max(0,1-Math.abs(edge-.40)*9)*(.6+.4*Math.cos(a-.8));
            const core=Math.max(0,1-edge*2.6);
            const i=(y*size+x)*4,tone=18+rim*115+noise*18-core*14;
            data.set([Math.max(0,tone+8),Math.max(0,tone+3),Math.max(0,tone),230*Math.max(0,Math.min(1,(.96-edge)*1.8))],i);
        }
    });
}

function glowRimMap(){
    return makeCanvasMap(64,(data,size)=>{
        for(let y=0;y<size;y++)for(let x=0;x<size;x++){
            const u=(x-31.5)/32,v=(y-31.5)/32,a=Math.atan2(v,u);
            const r=Math.hypot(u,v)*(1+.13*Math.sin(3*a)+.095*Math.cos(7*a));
            const rim=Math.max(0,1-Math.abs(r-.30)/.115);
            const core=Math.max(0,1-r*2.8);
            const glow=rim*(.53+.31*Math.cos(4*a)+.13*Math.sin(15*a))+core*.44;
            const i=(y*size+x)*4;
            data.set([255,Math.round(73+103*glow),Math.round(18+60*core),Math.round(255*glow)],i);
        }
    });
}

function dentScarMap(){
    return makeCanvasMap(64,(data,size)=>{
        let seed=1327;
        for(let y=0;y<size;y++)for(let x=0;x<size;x++){
            seed=(Math.imul(seed,1664525)+1013904223)>>>0;
            const noise=seed/4294967296,u=(x-31.5)/32,v=(y-31.5)/32,r=Math.hypot(u,v);
            const cup=Math.max(0,1-r/.55);
            const glint=Math.max(0,1-Math.abs(r-.44)/.14);
            const i=(y*size+x)*4,tone=52+glint*138+noise*22-cup*26;
            data.set([tone,tone,Math.max(0,tone-6),Math.round(210*Math.max(0,Math.min(1,(0.78-r)*2.5)))],i);
        }
    });
}

function gougeScarMap(){
    return makeCanvasMap(96,(data,size)=>{
        let seed=2803;
        for(let y=0;y<size;y++)for(let x=0;x<size;x++){
            seed=(Math.imul(seed,1664525)+1013904223)>>>0;
            const noise=seed/4294967296,u=(x-47.5)/48,v=(y-47.5)/48;
            const d=Math.hypot(u*.52,v*1.55);
            const furrow=Math.max(0,1-Math.abs(v)/.22)*Math.max(0,1-Math.abs(u)/.82);
            const edge=Math.max(0,1-Math.abs(Math.abs(v)-.24)/.12)*Math.max(0,1-Math.abs(u)/.78);
            const i=(y*size+x)*4,tone=38+furrow*155+edge*75+noise*20;
            data.set([Math.min(255,tone),Math.min(255,tone+2),Math.min(255,tone+6),Math.round(225*Math.max(0,Math.min(1,(1-d)*1.9)))],i);
        }
    });
}

export function makeImpacts(scene,landScene,options={}){
    let land=landScene;
    const use3DCraters=Boolean(options.use3DCraters),reducedMotion=Boolean(options.reducedMotion);
    const armorSparks=makeArmorSparks(scene,reducedMotion);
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
    const scar=new T.PlaneGeometry(1,1);
    const scarMaterial=new T.MeshBasicMaterial({map:scarMap(),
        transparent:true,opacity:.92,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
    // Create impact textures on demand. The rally has no masonry strikes.
    let dentMaterial,gougeMaterial,chipMaterial;
    function markMaterial(kind){
        if(kind==='nonpen')return dentMaterial??=new T.MeshBasicMaterial({map:dentScarMap(),
            transparent:true,opacity:.88,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
        if(kind==='ricochet')return gougeMaterial??=new T.MeshBasicMaterial({map:gougeScarMap(),
            transparent:true,opacity:.90,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
        return scarMaterial;
    }
    const glowMap=glowRimMap();
    const fragments=[],groundMarks=[],wallMarks=[],armorMarks=[],glowMarks=[],ray=new T.Raycaster();
    // One reusable draw per material, even when several shells land in the
    // same tick. Allocate a batch only if that surface is actually struck.
    const capacity=384,batches=new Map(),pose=new T.Object3D();
    function batchFor(material){
        let mesh=batches.get(material);
        if(!mesh){
            const hot=material==='spark'||material==='bright';
            mesh=new T.InstancedMesh(hot?spark:shard,mats[material],capacity);
            mesh.name='Impact fragments · '+material;
            mesh.instanceMatrix.setUsage(0x88e8);
            mesh.count=0;mesh.visible=false;mesh.frustumCulled=false;
            scene.add(mesh);batches.set(material,mesh);
        }
        return mesh;
    }
    const normal=new T.Vector3(),direction=new T.Vector3(),up=new T.Vector3(0,1,0),front=new T.Vector3(0,0,1);
    const contact=new T.Vector3(),origin=new T.Vector3(),inward=new T.Vector3();
    // Limit projection to the vicinity of the collision hull. Hidden damage
    // parts, the barrel and older decals must never receive the next mark.
    const hits=[];
    function project(rig,part){
        origin.copy(contact).addScaledVector(direction,1.4);
        ray.set(origin,inward.copy(direction).negate());ray.far=2.8;
        let nearest=null,receiver;
        // Cull whole subtrees before Three walks the triangles. Tighten the
        // search after a hit so surfaces behind the plate can be rejected.
        function visit(node,host){
            if(!node.visible||node.userData.scar||node===rig.slide)return;
            if(node===rig.turret&&part==='hull')return;
            if(node===rig.body||node===rig.turret)host=node;
            if(node.isMesh&&node.material?.visible!==false&&(part!=='turret'||host===rig.turret)){
                const geo=node.geometry;
                if(!geo.boundingBox&&!node.isSkinnedMesh)geo.computeBoundingBox();
                ray.intersectObject(node,false,hits);
                for(const hit of hits){
                    if(!hit.face||nearest&&hit.distance>=nearest.distance)continue;
                    nearest=hit;receiver=host;ray.far=hit.distance;
                }
                hits.length=0;
            }
            for(const child of node.children)visit(child,host);
        }
        visit(rig.vehicle,rig.vehicle);
        if(!nearest)return;
        normal.copy(landHitNormal(nearest));
        if(normal.dot(direction)<0)normal.negate();
        contact.copy(nearest.point).addScaledVector(normal,.018);
        return receiver;
    }
    function mark(e,rig,ground,scale,{projection,markOnly}){
        contact.set(e.x,e.y,e.z);
        if(e.face==='top'||e.face==='bottom')direction.set(0,e.face==='top'?1:-1,0);
        else direction.set(Math.cos(e.angle),0,Math.sin(e.angle));
        normal.copy(direction);
        if(rig){
            rig.group.updateWorldMatrix(true,true);
            let host;
            if(projection?.contact){
                contact.copy(projection.contact);normal.copy(projection.normal);
                host=projection.hostKey&&rig[projection.hostKey];
            }else host=project(rig,e.part);
            if(!projection?.contact&&!host&&['front','rear','left','right'].includes(e.face)){
                // A glancing shell may miss the mesh inside the broad-phase hull.
                direction.set(e.face==='front'?1:e.face==='rear'?-1:0,0,e.face==='left'?-1:e.face==='right'?1:0);
                direction.transformDirection((e.part==='turret'?rig.turret:rig.group).matrixWorld);
                normal.copy(direction);
                host=project(rig,e.part);
            }
            // Store the recorded pose's result, never a reference to a pooled rig.
            if(projection&&!projection.contact){
                projection.hostKey=!host?null:host===rig.body?'body':host===rig.turret?'turret':'vehicle';
                projection.contact=contact.clone();projection.normal=normal.clone();
            }
            if(!host)return;
            const decal=new T.Mesh(scar,markMaterial(e.kind));
            decal.position.copy(contact);
            decal.quaternion.setFromUnitVectors(front,normal);
            if(e.kind==='ricochet'&&Number.isFinite(e.outX)&&Number.isFinite(e.outZ)){
                const outVec=new T.Vector3(e.outX,e.outY??0,e.outZ).normalize();
                const tangent=new T.Vector3(1,0,0).applyQuaternion(decal.quaternion);
                const bitangent=new T.Vector3(0,1,0).applyQuaternion(decal.quaternion);
                decal.rotateZ(Math.atan2(outVec.dot(bitangent),outVec.dot(tangent)));
                decal.scale.set(.68,.19,1);
            }else{
                decal.rotateZ(e.id*1.16);
                decal.scale.set(...(e.kind==='nonpen'?[.34,.28,1]:[.49,.36,1]));
            }
            decal.scale.multiplyScalar(scale);
            decal.userData.scar=true;
            host.attach(decal);
            armorMarks.push(decal);
            if(armorMarks.length>48)armorMarks.shift().removeFromParent();
            if(!markOnly&&(e.kind==='hit'||e.kind==='wreck'||e.kind==='detonate')){
                const glowMat=new T.MeshBasicMaterial({map:glowMap,transparent:true,opacity:1,
                    blending:T.AdditiveBlending,depthWrite:false,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-3});
                const glow=new T.Mesh(scar,glowMat);
                glow.position.z=.004;
                glow.scale.setScalar(1.22);
                glow.userData.scar=true;
                decal.add(glow);
                glowMarks.push({mesh:glow,time:e.time});
            }
        }else if(e.kind==='earth'&&!use3DCraters){
            const decal=new T.Mesh(scar,scarMaterial);
            decal.position.set(e.x,ground+.020,e.z);decal.rotation.x=-Math.PI/2;decal.rotateZ(e.id);
            decal.scale.set(1.06,.78,1);scene.add(decal);groundMarks.push(decal);
            if(groundMarks.length>32)scene.remove(groundMarks.shift());
        }
    }
    // Mesh.raycast tests an infinite ray against the local box. Reject chunks
    // beyond our short probe before touching any of their triangle buffers.
    const probe=new T.Box3(),bounds=new T.Box3(),end=new T.Vector3(),surfaces=[];
    function collectSurface(node){
        if(!node.visible||node.userData.fineDetail)return;
        // These entire-basin decorations do not contribute to the shot
        // collision grid. Keep other fittings, including the landing bay.
        if(/^GEO-(?:Distant_shelf|Scattered_crystals_and_submarine_cables)/.test(node.name))return;
        if(node.isMesh&&node.material?.visible!==false){
            // An instance batch's local box encloses all copies. Its geometry
            // alone would only test the prototype at the origin.
            const box=node.isInstancedMesh?node.boundingBox:node.geometry.boundingBox;
            if(!box||node.isSkinnedMesh||bounds.copy(box).applyMatrix4(node.matrixWorld).intersectsBox(probe)){
                surfaces.push(node);
            }
        }
        for(const child of node.children)collectSurface(child);
    }
    function landProbe(start,dir,reach){
        ray.set(start,dir);ray.far=reach;
        probe.setFromPoints([start,ray.ray.at(reach,end)]).expandByScalar(.001);
        collectSurface(land);
        hits.length=0;
        ray.intersectObjects(surfaces,false,hits);
        surfaces.length=0;
        return hits;
    }
    // A shell that struck masonry leaves a crater on the visible wall. The collision grid is
    // coarser than the meshes, so the contact point can sit half a metre off the surface.
    function markWall(e){
        if(!land||e.kind!=='stone')return;
        const dir=new T.Vector3(-Math.cos(e.angle),0,-Math.sin(e.angle));
        origin.set(e.x,e.y,e.z).addScaledVector(dir,-1.7);
        let hit=null,normal=null;
        for(const candidate of landProbe(origin,dir,3.4)){
            if(!candidate.face)continue;
            const n=landHitNormal(candidate);
            if(Math.abs(n.y)>.75)continue;
            hit=candidate;normal=n;break;
        }
        if(!hit){
            for(const candidate of landProbe(origin.set(e.x,e.y+1.5,e.z),dir.set(0,-1,0),3.2)){
                if(!candidate.face)continue;
                hit=candidate;normal=landHitNormal(candidate);break;
            }
        }
        hits.length=0;
        if(!hit||!normal)return;
        const decal=new T.Mesh(scar,wallMaterial());
        decal.position.copy(hit.point).addScaledVector(normal,.02);
        decal.quaternion.setFromUnitVectors(front,normal);
        decal.rotateZ(e.id*1.16);
        decal.scale.set(1.15,.95,1);
        scene.add(decal);
        wallMarks.push(decal);
        while(wallMarks.length>48){const oldest=wallMarks.shift();scene.remove(oldest);}
    }
    function burst(e,rig,ground,opts={}){
        // Two touching hulls share a contact point. No shell hole or debris.
        if(e.kind==='collision'){
            normal.set(Math.cos(e.angle),0,Math.sin(e.angle));
            if(!opts.markOnly)armorSparks.burst(e,e,normal,ground,.28+.37*e.strength);
            return;
        }
        const skip=e.kind==='ricochet',blocked=e.kind==='nonpen';
        const armor=skip||blocked||['hit','glance','wreck','detonate'].includes(e.kind),heavy=e.kind==='wreck'||e.kind==='detonate';
        // A blast or collision can reach a specific plate without a shell.
        if(e.kind==='fire'||e.kind==='glance'||(e.shotId===undefined&&!(armor&&e.targetType)))return;
        const scale=blastScale(vehicles[e.shooterType]?.caliber??75);
        mark(e,armor?rig:null,ground,scale,opts);
        // Use the visible armour surface for every layer. Keep the original
        // simulation event intact and never retain the scratch vector.
        const start=armor?{...e,x:contact.x,y:contact.y,z:contact.z}:e;
        if(opts.markOnly)return start;
        if(armor)armorSparks.burst(e,contact,normal,ground,scale);
        if(!opts.skipWallDecal)markWall(e);
        let seed=e.id*1781;
        const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
        const count=Math.round(scale*(skip?0:blocked?2:heavy?6:armor?3:e.kind==='earth'?13:17)*(reducedMotion?.4:1));
        if(fragments.length+count>capacity)fragments.splice(0,fragments.length+count-capacity);
        for(let i=0;i<count;i++){
            const hot=!armor&&opts.skipWallDecal&&i<(reducedMotion?2:6);
            const material=hot?(i%3?'spark':'bright'):armor?'metal':e.kind==='base'?'brick':e.kind;
            const a=e.angle+(random()-.5)*(armor?2.65:5.85);
            const velocity=(hot?5:2.2)+random()*(hot?8:4.4);
            const size=hot?.017+random()*.021:.048+random()*(heavy?.18:.105);
            const life=hot?.12+random()*.22:.48+random()*.42;
            fragments.push({batch:batchFor(material),hot,size,start,life,ground,
                vx:Math.cos(a)*velocity,vz:Math.sin(a)*velocity,vy:(hot?1:2)+random()*(heavy?7:4),
                spin:random()*8-4});
        }
        if(armor)return start;
    }
    function update(time){
        armorSparks.update(time);
        for(const mesh of batches.values())mesh.count=0;
        for(let i=fragments.length-1;i>=0;i--){
            const f=fragments[i],t=time-f.start.time;
            if(t>=f.life){fragments.splice(i,1);continue;}
            if(t<0)continue;
            const decay=1-t/f.life,fall=f.hot?8:14;
            const y=f.start.y+f.vy*t-fall*t*t;
            pose.position.set(f.start.x+f.vx*t,Math.max(f.ground+.022,y),f.start.z+f.vz*t);
            if(f.hot){
                direction.set(f.vx,f.vy-2*fall*t,f.vz).normalize();
                pose.quaternion.setFromUnitVectors(up,direction);
                pose.scale.set(f.size*decay,(.19+.044*Math.hypot(f.vx,f.vz))*decay,f.size*decay);
            }else{
                pose.rotation.set(t*f.spin,t*(f.spin+5),t*3);
                const size=f.size*Math.min(1,decay*5);
                if(f.batch.material===mats.metal)pose.scale.set(size*.7,size*.16,size*.38);
                else pose.scale.setScalar(size);
            }
            pose.updateMatrix();
            f.batch.setMatrixAt(f.batch.count++,pose.matrix);
        }
        for(const mesh of batches.values()){
            mesh.visible=mesh.count>0;
            if(!mesh.visible)continue;
            mesh.instanceMatrix.clearUpdateRanges();
            mesh.instanceMatrix.addUpdateRange(0,mesh.count*16);
            mesh.instanceMatrix.needsUpdate=true;
        }
        for(let i=glowMarks.length-1;i>=0;i--){
            const g=glowMarks[i],age=time-g.time;
            const cool=age>=0&&age<1.4?Math.pow(1-age/1.4,1.6):0;
            g.mesh.visible=cool>.01;
            g.mesh.material.opacity=cool*(reducedMotion?.5:1);
            g.mesh.material.color.setRGB(1,.18+.82*cool,.04+.96*cool*cool);
            if(age>=1.4){
                g.mesh.removeFromParent();
                g.mesh.material.dispose();
                glowMarks.splice(i,1);
            }
        }
    }
    function clear(){
        armorSparks.clear();
        for(const mesh of batches.values()){mesh.count=0;mesh.visible=false;}
        for(const m of groundMarks)scene.remove(m);
        for(const m of wallMarks)scene.remove(m);
        for(const m of armorMarks)m.removeFromParent();
        for(const g of glowMarks){g.mesh.removeFromParent();g.mesh.material.dispose();}
        fragments.length=groundMarks.length=wallMarks.length=armorMarks.length=glowMarks.length=0;
    }
    function wallMaterial(){
        return chipMaterial??=new T.MeshBasicMaterial({map:typeof document!=='undefined'?chipMap():null,
            transparent:true,opacity:.94,depthWrite:false,toneMapped:false,
            polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3});
    }
    // The battle renderer opts into warming decals and both instanced
    // variants. Other scenes retain the cheaper lazy path.
    function prepare(renderer,sample){
        batchFor('stone');batchFor('spark');
        if(!renderer)return;
        const marks=[scarMaterial,markMaterial('nonpen'),markMaterial('ricochet'),wallMaterial()];
        for(const mat of marks){
            if(mat.map)renderer.initTexture(mat.map);
            sample.add(new T.Mesh(scar,mat));
        }
        if(glowMap)renderer.initTexture(glowMap);
        // Fragments and impact glow appear on the first hit; allocate their
        // instanced programs up front with the same geometry and attributes.
        const identity=new T.Matrix4();
        for(const key of ['stone','spark','bright','brick','earth','metal']){
            const hot=key==='spark'||key==='bright';
            const mesh=new T.InstancedMesh(hot?spark:shard,mats[key],1);
            mesh.setMatrixAt(0,identity);
            mesh.frustumCulled=false;
            sample.add(mesh);
        }
        const glow=new T.MeshBasicMaterial({map:glowMap,transparent:true,opacity:1,
            blending:T.AdditiveBlending,depthWrite:false,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-3});
        sample.add(new T.Mesh(scar,glow));
        armorSparks.warm(sample);
    }
    return {prepare,burst,update,clear,setLand(next){land=next;}};
}
