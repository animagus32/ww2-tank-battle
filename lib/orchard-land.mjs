import * as T from '../runtime/vendor/fleet-three.mjs';
import {sceneryOf} from './orchard-maps.mjs';
import {millAngle} from './orchard-land-motion.mjs';
import {townSites,distanceToSite} from './orchard-skirmish-sites.mjs';
import {expandAttributes,makeRoadDamage,openFacade} from './orchard-sections.mjs';

const point=new T.Vector3(),mid=new T.Vector3(),rotation=new T.Matrix4(),translation=new T.Matrix4();
const identity=new T.Matrix4(),hide=new T.Matrix4().makeScale(0,0,0);
const clamp=n=>Math.max(0,Math.min(1,n));
const nameOf=node=>node.userData.name??node.name;
const random=n=>Math.sin(n*71.36+1.28)*.5+.5;

// Old hangars and freight sheds often use one pair of triangles for an entire
// wall. Clip them at the bay boundaries, or the next intact bay would leave a
// visible wall across an open route. Only cut edges need additional vertices.
function divideBays(mesh,sites){
    const {attributes,index}=mesh.geometry,pos=attributes.position;
    const first=sites[0],last=sites.at(-1),dx=last.x-first.x,dz=last.z-first.z;
    const factor=(sites.length-1)/(dx*dx+dz*dz);
    const phase=[],extra=[],groups=new Map();
    for(let i=0;i<pos.count;i++){
        point.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld);
        phase.push(.5+((point.x-first.x)*dx+(point.z-first.z)*dz)*factor);
    }
    const bay=i=>Math.min(sites.length-1,Math.max(0,Math.floor(phase[i])));
    function emit(n,polygon){
        if(polygon.length<3)return;
        const site=sites[n];
        if(!groups.has(site))groups.set(site,[]);
        const list=groups.get(site);
        for(let i=2;i<polygon.length;i++)list.push(polygon[0],polygon[i-1],polygon[i]);
    }
    for(let i=0;i<(index?.count??pos.count);i+=3){
        let polygon=index?[index.getX(i),index.getX(i+1),index.getX(i+2)]:[i,i+1,i+2];
        const a=bay(polygon[0]),b=bay(polygon[1]),c=bay(polygon[2]),end=Math.max(a,b,c);
        for(let cut=Math.min(a,b,c)+1;cut<=end;cut++){
            const left=[],right=[];
            for(let j=0;j<polygon.length;j++){
                const from=polygon[j],to=polygon[(j+1)%polygon.length];
                const u=phase[from]-cut,v=phase[to]-cut;
                if(u<=0)left.push(from);
                if(u>=0)right.push(from);
                if(u*v<0){
                    extra.push({from,to,t:u/(u-v)});
                    const id=phase.push(cut)-1;
                    left.push(id);right.push(id);
                }
            }
            emit(cut-1,left);
            polygon=right;
        }
        emit(end,polygon);
    }
    return {groups,attributes:expandAttributes(attributes,extra)};
}

// The baker combined the courtyard walls and the first 16 trunks into two groups.
// Split just their index lists, retaining the original quantized vertex buffers.
function separate(node,candidates,record,choose){
    if(!candidates.length&&!choose)return;
    const meshes=[];
    node.traverse(child=>{if(child.isMesh)meshes.push(child);});
    for(const mesh of meshes){
        const geometry=mesh.geometry,index=geometry.index,attribute=geometry.attributes.position;
        let groups=new Map(),attributes=geometry.attributes;
        if(candidates.length>1&&candidates[0].plot!==undefined&&candidates[0].plot===candidates.at(-1).plot){
            ({groups,attributes}=divideBays(mesh,candidates));
        }else for(let i=0;i<(index?.count??attribute.count);i+=3){
            mid.set(0,0,0);
            for(let j=0;j<3;j++)mid.add(point.fromBufferAttribute(attribute,index?index.getX(i+j):i+j));
            mid.multiplyScalar(1/3).applyMatrix4(mesh.matrixWorld);
            let selected=choose?.(mid),distance=Infinity;
            if(!choose)for(const site of candidates){
                const d=distanceToSite(site,mid.x,mid.z);
                if(d<distance){distance=d;selected=site;}
            }
            if(!groups.has(selected))groups.set(selected,[]);
            const bucket=groups.get(selected);
            for(let j=0;j<3;j++)bucket.push(index?index.getX(i+j):i+j);
        }
        if(groups.size===1){
            const selected=groups.keys().next().value;
            if(selected)record(mesh,selected);
            continue;
        }
        for(const [site,group] of groups){
            const fragment=new T.BufferGeometry();
            for(const [key,value] of Object.entries(attributes))fragment.setAttribute(key,value);
            fragment.setIndex(group);
            // A shared position buffer spans the entire garden. Cull individual
            // trees and bays by the vertices in their own index range instead.
            if(geometry.boundingSphere){
                const sphere=fragment.boundingSphere=geometry.boundingSphere.clone();
                sphere.center.set(0,0,0);
                for(const i of group)sphere.center.add(point.fromBufferAttribute(attributes.position,i));
                sphere.center.multiplyScalar(1/group.length);
                let squared=0;
                for(const i of group)squared=Math.max(squared,point.fromBufferAttribute(attributes.position,i).distanceToSquared(sphere.center));
                sphere.radius=Math.sqrt(squared);
            }
            const child=mesh.clone(false);
            child.geometry=fragment;
            mesh.parent.add(child);
            child.updateWorldMatrix(true,false);
            if(site)record(child,site);
        }
        mesh.removeFromParent();
    }
}

function appendRuinStump(site,board,positions,colors){
    const padX=Math.max(.8,site.halfX*.84),padZ=Math.max(.8,site.halfZ*.84);
    const {x,z,c,s,id}=site,color=new T.Color();
    function box(lx,ly,lz,w,h,d,tone,yaw=0){
        const corners=[],cy=Math.cos(yaw),sy=Math.sin(yaw);
        for(const k of [-d/2,d/2])for(const j of [-h/2,h/2])for(const i of [-w/2,w/2]){
            const rx=lx+i*cy-k*sy,rz=lz+i*sy+k*cy;
            const wx=x+rx*c-rz*s,wz=z+rx*s+rz*c;
            corners.push([wx,board.terrainHeight(wx,wz)+ly+j,wz]);
        }
        color.setHex(tone);
        for(const [a,b,e,f] of [[0,2,3,1],[4,5,7,6],[0,4,6,2],[1,3,7,5],[0,1,5,4],[2,6,7,3]]){
            for(const index of [a,b,e,a,e,f]){
                positions.push(...corners[index]);
                colors.push(color.r,color.g,color.b);
            }
        }
    }
    const baseTone=site.material==='metal'?0x2a2e33:0x2b241f;
    const stubTone=site.material==='metal'?0x58626b:site.material==='brick'?0x8a513e:0x76695b;
    const altTone=site.material==='metal'?0x434a52:0x594d42;
    box(0,.025,0,padX*1.88,.045,padZ*1.88,baseTone);
    const stepX=Math.max(1.2,padX*.62),stepZ=Math.max(1.2,padZ*.62);
    for(const side of [-1,1]){
        for(let lx=-padX*.8;lx<=padX*.8;lx+=stepX){
            const n=random(id*31+lx*7+side*13);
            box(lx,.12,side*padZ,.45+n*.55,.16+n*.14,.32,n>.5?stubTone:altTone,(n-.5)*.38);
        }
        for(let lz=-padZ*.75;lz<=padZ*.75;lz+=stepZ){
            const n=random(id*43+lz*9+side*17);
            box(side*padX,.12,lz,.32,.15+n*.13,.45+n*.55,n>.45?stubTone:altTone,(n-.5)*.38);
        }
    }
}

// Rotate the broadest facet onto the local tangent, including the bank of
// the flight deck. The same final pose supplies the support height below.
function restOnFacet(chunk,board,rotation,k){
    const {vertices:v,pivot,dx,dz}=chunk;
    const normal=new T.Vector3(),edge=new T.Vector3(),other=new T.Vector3();
    for(let i=0;i<v.length;i+=9){
        point.fromArray(v,i);
        edge.fromArray(v,i+3).sub(point).cross(other.fromArray(v,i+6).sub(point));
        if(edge.lengthSq()>normal.lengthSq())normal.copy(edge);
    }
    if(!normal.lengthSq())return;
    const x=pivot.x+dx*1.12,z=pivot.z+dz*1.12,h=board.terrainHeight;
    const down=new T.Vector3(h(x+.5,z)-h(x-.5,z),-1,h(x,z+.5)-h(x,z-.5)).normalize();
    const pose=new T.Quaternion().setFromUnitVectors(normal.normalize(),down);
    pose.premultiply(new T.Quaternion().setFromAxisAngle(down,random(k+3.2)*Math.PI*2));
    chunk.spin=2*Math.acos(Math.min(1,Math.max(-1,pose.w)));
    chunk.axis.set(pose.x,pose.y,pose.z).normalize();
    rotation.makeRotationFromQuaternion(pose);
}

// Reuse the original triangles from the hit building. Bin the facade, roof and masonry
// into separate rigid chunks. Transform each from its rest pose at the current match
// time, so a checkpoint can be drawn even if the preceding frames were never rendered.
function fracture(site,parts,board,material,stamp,onChunkImpact=null){
    const bins=new Map(),colors=[],base=board.terrainHeight(site.x,site.z);
    const deck=site.kind==='bridge'||site.kind==='roadplate';
    const detail=parts.reduce((n,{mesh:{geometry:g}})=>n+(g.index?.count??g.attributes.position.count),0);
    const smallFace=site.breakable?0:detail>48000?.055:detail>12000?.016:0;
    const edge=new T.Vector3(),cross=new T.Vector3();
    const corners=[new T.Vector3(),new T.Vector3(),new T.Vector3()];
    const cell=2.9,layer=3.2;
    const ox=site.x-site.halfX,oz=site.z-site.halfZ;
    for(const part of parts){
        const {mesh}=part;
        let world=part.world;
        if(stamp.prior){
            const delta=swing(site,stamp.prior,stamp.prior.age,base,part);
            if(delta===hide)continue;
            world=new T.Matrix4().multiplyMatrices(delta,world);
        }
        const {geometry,material:finish}=mesh,pos=geometry.attributes.position;
        const index=geometry.index,roof=/slate|terracotta|awning/i.test(finish.name),paint=geometry.attributes.color;
        // Pre-cut solids have one U value per fragment. Keep
        // their back faces, stripes and metal trim in the same moving piece.
        const islands=site.breakable&&geometry.attributes.uv;
        if(/glass/i.test(finish.name))continue;
        for(let i=0;i<(index?.count??pos.count);i+=3){
            mid.set(0,0,0);
            for(let j=0;j<3;j++){
                const vertex=index?index.getX(i+j):i+j;
                mid.add(corners[j].fromBufferAttribute(pos,vertex).applyMatrix4(world));
            }
            // Skip individual rivets, window leading and shingles on the detailed
            // quayside facades. The stone and timber remain as the large rigid pieces.
            if(smallFace&&edge.subVectors(corners[1],corners[0]).cross(cross.subVectors(corners[2],corners[0]))
                .lengthSq()<smallFace*smallFace)continue;
            mid.multiplyScalar(1/3);
            const key=islands?islands.getX(index?index.getX(i):i):
                Math.floor((mid.x-ox)/cell)+64*Math.floor((mid.z-oz)/cell)
                +4096*Math.floor((mid.y-base)/layer)+(roof?65536:0);
            if(!bins.has(key))bins.set(key,{vertices:[],color:[],pivot:new T.Vector3()});
            const chunk=bins.get(key),tone=finish.color;
            const nuance=(roof?.92:0.86)+.18*random(i+site.id*7);
            for(let j=0;j<3;j++){
                const v=corners[j],k=index?index.getX(i+j):i+j;
                chunk.vertices.push(v.x,v.y,v.z);
                chunk.pivot.add(v);
                chunk.color.push(tone.r*nuance*(paint?.getX(k)??1),tone.g*nuance*.98*(paint?.getY(k)??1),
                    tone.b*nuance*.95*(paint?.getZ(k)??1));
            }
        }
    }
    const chunks=[],positions=[];
    const siteHeight=Math.max(1.5,site.height);
    for(const chunk of bins.values()){
        const {vertices,pivot}=chunk,k=chunks.length+17*site.id;
        pivot.multiplyScalar(3/vertices.length);
        const relY=clamp((pivot.y-base)/siteHeight);
        const angle=stamp.angle+(random(k)-.5)*(4.4-1.4*relY);
        const spread=deck?.25:(.25+1.8*random(k+.2))*(1+.85*relY);
        chunk.dx=Math.cos(angle)*spread;
        chunk.dz=Math.sin(angle)*spread;
        chunk.delay=random(k+.4)*.14+Math.min(.22,Math.hypot(pivot.x-site.x,pivot.z-site.z)*.018);
        chunk.axis=new T.Vector3(Math.sin(angle),.3*random(k+.6),-Math.cos(angle)).normalize();
        chunk.spin=(.6+1.45*random(k+.9))*(1+.65*relY);
        chunk.pop=deck?0:(.28+.82*relY)*(.4+.6*random(k+1.5));
        if(stamp.ram){
            // The bow pushes light pieces forward and sheds them to either
            // side. A shell has no moving hull and uses the blast fan above.
            const c=Math.cos(stamp.angle),s=Math.sin(stamp.angle);
            const side=(pivot.z-stamp.ram.z)*c-(pivot.x-stamp.ram.x)*s;
            const push=Math.min(1,stamp.ram.speed/9);
            const sideways=(side<0?-1:1)*(.85+1.38*push+random(k+1.3))*(1-.33*Math.min(2,Math.abs(side)));
            const forward=1.2+push*(1.6+2*random(k+.8));
            chunk.dx=forward*c-sideways*s;
            chunk.dz=forward*s+sideways*c;
            chunk.delay*=.13;
        }
        rotation.makeRotationAxis(chunk.axis,chunk.spin);
        if(site.breakable)restOnFacet(chunk,board,rotation,k);
        let top=-Infinity,low=Infinity;
        for(let j=0;j<vertices.length;j+=3){
            point.fromArray(vertices,j).sub(pivot).toArray(vertices,j);
            top=Math.max(top,point.applyMatrix4(rotation).y);
            low=Math.min(low,point.y);
        }
        // Bury the fallen sections up to their uneven top edge, leaving low, driveable rubble.
        const land=site.breakable?1.12:1;
        const level=board.terrainHeight(pivot.x+chunk.dx*land,pivot.z+chunk.dz*land);
        if(site.breakable){
            // A light board rests on its broad face. Sink only the excess
            // depth of thick masonry so rubble remains below track clearance.
            const exposed=.29;
            chunk.drop=pivot.y-level+Math.max(low-.016,top-exposed);
        }else chunk.drop=Math.max(.12,pivot.y-level+top-(deck?-3.4:.09+random(k+1.3)*.34));
        chunk.duration=Math.min(1.68,Math.sqrt(2*Math.max(.2,chunk.drop)/12));
        for(const color of chunk.color)colors.push(color);
        for(const value of vertices)positions.push(value);
        delete chunk.color;
        chunks.push(chunk);
    }
    const staticStart=positions.length/3;
    if(!deck&&site.building&&site.halfX>=1.4&&site.halfZ>=1.4){
        appendRuinStump(site,board,positions,colors);
    }
    const geometry=new T.BufferGeometry();
    const attribute=new T.Float32BufferAttribute(positions,3);
    geometry.setAttribute('position',attribute);
    geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    // Flat shading derives the face normal in the fragment shader. A stable bias
    // direction is sufficient here for shadow lookup while the pieces rotate.
    const normals=new T.BufferAttribute(new Float32Array(positions.length),3);
    for(let i=0;i<normals.count;i++)normals.setY(i,1);
    geometry.setAttribute('normal',normals);
    const finish=material;
    const mesh=new T.Mesh(geometry,finish);
    mesh.castShadow=mesh.receiveShadow=true;
    mesh.frustumCulled=false;
    let prevAge=-1;
    // A prop can contain dozens of little islands landing at once. Repeat
    // the material puff only for a few substantial pieces.
    let contacts=site.breakable?(site.crushable?2:5):Infinity;
    function update(age){
        let idx=0,impacts=0;
        for(const chunk of chunks){
            const {pivot,vertices}=chunk;
            const landAt=chunk.delay+chunk.duration,settleEnd=landAt+.34;
            const u=clamp((age-chunk.delay)/chunk.duration);
            const fall=u*u;
            let bounceY=0,drift=0,rock=0;
            if(!deck&&age>landAt){
                const b=clamp((age-landAt)/.34);
                bounceY=Math.max(0,Math.min(.42,chunk.drop*.08))*Math.sin(Math.PI*b)*(1-b);
                drift=.12*b;
                rock=.14*Math.sin(Math.PI*b)*(1-b);
            }
            if(contacts>0&&onChunkImpact&&!deck&&prevAge>=0&&prevAge<landAt&&age>=landAt&&vertices.length>=36&&impacts<5){
                impacts++;contacts--;
                const ix=pivot.x+chunk.dx,iz=pivot.z+chunk.dz;
                onChunkImpact({x:ix,y:board.terrainHeight(ix,iz)+.18,z:iz,material:site.material??'stone'});
            }
            const dx=pivot.x+chunk.dx*(u+drift),dy=pivot.y-chunk.drop*fall+chunk.pop*4*u*(1-u)+bounceY,dz=pivot.z+chunk.dz*(u+drift);
            rotation.makeRotationAxis(chunk.axis,chunk.spin*(.35*u+.65*fall)+rock);
            for(let j=0;j<vertices.length;j+=3){
                point.fromArray(vertices,j).applyMatrix4(rotation);
                attribute.setXYZ(idx++,point.x+dx,point.y+dy,point.z+dz);
            }
        }
        prevAge=age;
        attribute.needsUpdate=true;
        if(age>=2.5){
            if(deck)mesh.visible=false;
            geometry.computeBoundingSphere();
            mesh.frustumCulled=true;
            chunks.length=0;
        }
    }
    return {mesh,update};
}

function transform(part,delta){
    const {mesh,batch,instance,world,inverse}=part;
    const pose=translation.multiplyMatrices(inverse,delta).multiply(world);
    if(batch){
        batch.setMatrixAt(instance,pose);
        batch.instanceMatrix.needsUpdate=true;
    }else{
        mesh.matrixAutoUpdate=false;
        mesh.matrix.copy(pose);
        mesh.matrixWorldNeedsUpdate=true;
        mesh.visible=delta!==hide;
    }
}

function swing(site,stamp,age,base,part){
    const {kind,x,z}=site;
    const {angle,down}=stamp;
    const finish=part.mesh.material.name;
    if(!down){
        if(kind==='bridge'||kind==='roadplate'){
            return translation.makeTranslation(0,-.018*clamp(age*4),0);
        }
        if(/glass|shutter|awning|signboard/i.test(finish))return hide;
        // Dormers, pots and roof laps share the wall's deformation up to
        // collapse. Splitting by material here would leave the caps in midair.
        if(site.building||!/slate|terracotta/i.test(finish)){
            if(!site.building)return identity;
            const f=clamp(age/.63)**2;
            // A first strike buckles the upper storey while the ground line stays fixed.
            const dx=.065*f*Math.cos(angle),dz=.065*f*Math.sin(angle);
            return rotation.set(1,dx,0,-dx*base,0,1-.12*f,0,.12*f*base,0,dz,1,-dz*base,0,0,0,1);
        }
    }
    const tree=kind==='tree',pole=tree||kind==='lamp'||kind==='sign'||kind==='post'||kind==='pole'||kind==='windsock';
    const u=clamp(age/(tree?1.14:pole?.74:.63));
    const drop=u*u;
    const dx=Math.cos(angle),dz=Math.sin(angle);
    const roll=!down?.087*drop:pole?1.59*drop:1.2*drop;
    const rebound=age-(tree?1.14:.74);
    const bounce=pole&&rebound>0?.13*Math.sin(rebound*17)*Math.exp(-6*rebound):0;
    const hop=pole?0:down?1.3*4*u*(1-u):0;
    const shift=down&&!pole?.78*u:0;
    // Rotate about the foot of a lamp or tree, with a small bounce at ground contact.
    rotation.makeRotationAxis(point.set(dz,0,-dx),roll-bounce);
    rotation.multiply(translation.makeTranslation(-x,-base,-z));
    const sink=!down?.47*drop:tree?.35*drop:pole?-.09*drop:site.height*.55*drop;
    rotation.premultiply(translation.makeTranslation(x+shift*dx,base-sink+hop,z+shift*dz));
    return rotation;
}

export function bindTownDestruction(root,board,includeProps=false,options={}){
    const {decorateMaterial=null,onChunkImpact=null}=options;
    const {all,near}=townSites(board);
    const rows=all.map(site=>({site,parts:[],last:null}));
    const named=new Map(all.filter(site=>site.breakable).map(site=>[site.node,site]));
    const bindings=new WeakMap(),material=new T.MeshStandardMaterial({vertexColors:true,flatShading:true,roughness:1,side:T.DoubleSide});
    if(decorateMaterial)decorateMaterial(material);
    const roads=makeRoadDamage(root,board,includeProps?all:[],material);
    root.updateWorldMatrix(true,true);
    const rootInverse=root.matrixWorld.clone().invert();
    const town=includeProps&&board.id==='town';
    const quay=board.id==='quayside';
    const farm=all.filter(s=>['cart','shed','boundary'].includes(s.kind));
    const plots=board.buildings.map((_,i)=>all.filter(site=>site.plot===i));
    function record(mesh,site){
        if(!mesh.isMesh||bindings.has(mesh)||(!includeProps&&!site.building&&!site.breakable))return;
        const part={mesh,world:mesh.matrixWorld.clone(),inverse:mesh.parent.matrixWorld.clone().invert()};
        if(mesh.parent.userData.millSails)part.axle=mesh.parent.matrixWorld.clone();
        bindings.set(mesh,part);
        rows[site.id].parts.push(part);
    }
    function nearest({x,z},trees,max){
        let match;
        for(const site of near(x,z)){
            if(trees?site.kind!=='tree':!site.building)continue;
            const distance=distanceToSite(site,x,z);
            if(distance<max){match=site;max=distance;}
        }
        return match;
    }
    for(const node of [...root.children]){
        const name=nameOf(node),data=node.userData;
        const samePivot=site=>Math.abs(site.x-node.position.x)<.025&&Math.abs(site.z-node.position.z)<.025;
        if(named.has(node.name)){
            const site=named.get(node.name);
            node.traverse(mesh=>record(mesh,site));
        }else if(Number.isInteger(data.siteId)&&all[data.siteId]){
            node.traverse(mesh=>record(mesh,all[data.siteId]));
        }else if(quay&&/Linden|signwriting|market.nameboard/i.test(name)){
            node.traverse(mesh=>{
                if(!mesh.isMesh)return;
                if(!mesh.geometry.boundingSphere)mesh.geometry.computeBoundingSphere();
                mid.copy(mesh.geometry.boundingSphere.center).applyMatrix4(mesh.matrixWorld);
                const site=nearest(mid,/Linden/i.test(name),3);
                if(site)record(mesh,site);
            });
        }else if(includeProps&&quay&&/Parish.orchard|Pears,.limes/i.test(name)){
            separate(node,[],record,p=>nearest(p,true,p.y<1?.5:5));
        }else if(quay&&/shop.fascias/i.test(name)){
            separate(node,[],record,p=>nearest(p,false,.62));
        }else if(board.id==='airfield'&&/Service.huts.and.supplies/i.test(name)){
            separate(node,all.filter(o=>o.plot===2||o.plot===3),record);
        }else if(data.plot||data.airfieldHangar||/Display.glazing/i.test(name)){
            const i=board.buildings.findIndex(([x,z])=>samePivot({x,z}));
            if(plots[i]?.length>1)separate(node,plots[i],record);
            else if(plots[i])node.traverse(mesh=>record(mesh,plots[i][0]));
        }else if(town&&/Orchard.trunks/i.test(name)){
            separate(node,all.filter(s=>s.kind==='tree').slice(0,16),record);
        }else if(town&&/Courtyard.Walls/i.test(name)){
            separate(node,all.filter(s=>s.kind==='wall'),record);
        }else if(town&&/Cart.sheds|Outfarm.tile/i.test(name)){
            separate(node,farm,record);
        }else if(town&&/Hawthorn.hedges/i.test(name)){
            separate(node,all.filter(s=>s.kind==='hedge'),record);
        }else if(town&&/telephone.poles|insulators.and.sagging/i.test(name)){
            separate(node,all.filter(s=>s.kind==='pole'),record);
        }else if(!data.gateId&&/Freight.wagon|cider.house|apple|canopy|Streetlamp|Barrels|Crates|Bollard|Market.Stall|Emplacement|Hedgehog|Shrub|direction.board/i.test(name)){
            const site=all.find(samePivot);
            if(site)node.traverse(mesh=>record(mesh,site));
        }
    }
    function bindInstance(node,batch,instance){
        const part=bindings.get(node);
        if(part)Object.assign(part,{batch,instance,inverse:rootInverse});
    }
    let history=null;
    function clear(){
        history=null;
        roads.clear();
        for(const row of rows){
            if(!row.last)continue;
            for(const p of row.parts){
                if(p.rest){p.world=p.rest;delete p.rest;}
                transform(p,identity);
            }
            if(row.cut){row.cut.dispose();delete row.cut;}
            if(row.fragments){
                row.fragments.mesh.removeFromParent();
                row.fragments.mesh.geometry.dispose();
                delete row.fragments;
            }
            row.last=null;
        }
    }
    function update(s,time=s.time){
        const destruction=sceneryOf(s)?.destruction;
        if(!destruction){
            if(!history)return false;
            clear();
            return true;
        }
        const {objects}=destruction;
        let changed=!!history&&history!==objects;
        if(changed)clear();
        history=objects;
        if(roads.update(destruction,time))changed=true;
        for(const stamp of Object.values(objects)){
            const row=rows[stamp.id],age=Math.min(2.5,Math.max(0,time-stamp.at));
            if(!row||!row.parts.length||row.last===stamp&&row.age===age)continue;
            const {site,parts}=row;
            // Freeze the rotating blades at the first impact, including when a
            // snapshot is first drawn after the mill has already fallen.
            if(!row.last&&parts.some(p=>p.axle)){
                const turn=new T.Matrix4().makeRotationZ(millAngle(stamp.prior?.at??stamp.at));
                for(const p of parts)if(p.axle){
                    p.rest=p.world;
                    p.world=p.axle.clone().multiply(turn).multiply(p.mesh.matrix);
                }
            }
            if(stamp.departed){
                for(const p of parts)transform(p,hide);
            }else if(stamp.down&&(site.building||site.breakable&&site.kind!=='post'||site.facility&&site.kind!=='windsock'
                ||['bridge','roadplate','wall','stall','shed','boundary'].includes(site.kind))){
                if(row.fragments&&row.age>=2.5&&age<2.5){
                    row.fragments.mesh.removeFromParent();
                    row.fragments.mesh.geometry.dispose();
                    delete row.fragments;
                }
                if(!row.fragments){
                    for(const p of parts)transform(p,hide);
                    if(stamp.prior?.face)row.cut??=openFacade(root,parts,site,stamp.prior.face,board,material);
                    row.fragments=fracture(site,row.cut?.parts??parts,board,material,stamp,onChunkImpact);
                    if(row.cut){row.cut.dispose();delete row.cut;}
                    root.add(row.fragments.mesh);
                }
                row.fragments.update(age);
            }else{
                const ground=board.terrainHeight(site.x,site.z);
                if(stamp.face&&!row.cut){
                    for(const p of parts)transform(p,hide);
                    row.cut=openFacade(root,parts,site,stamp.face,board,material);
                }
                for(const p of row.cut?.parts??parts)transform(p,swing(site,stamp,age,ground,p));
            }
            row.last=stamp;
            row.age=age;
            changed=true;
        }
        return changed;
    }
    function dispose(){
        clear();
        roads.dispose();
        material.dispose();
    }
    return {bindInstance,clear,update,dispose};
}
