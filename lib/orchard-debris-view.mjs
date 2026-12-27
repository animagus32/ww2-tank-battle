import * as T from '../runtime/vendor/fleet-three.mjs';
import {sceneryOf} from './orchard-maps.mjs';
import {debrisLimit} from './orchard-debris.mjs';

// Counterclockwise outlines in local X/Z. A third coordinate bends a rim up
// or down, so a thin fragment has a readable silhouette even edge-on.
const slab=[[-.5,-.43],[-.38,-.5],[.5,-.5],[.5,.25],[.35,.5],[-.5,.5]];
const rock=[[-.49,-.21,-.48],[-.16,-.5,-.16],[.28,-.39,.07],[.5,.09,-.17],[.17,.5,-.53],[-.37,.36,-.35]];
const profiles={
    wood:{color:0xb37c4c,rim:[[-.5,-.5],[.43,-.5],[.34,-.2],[.5,.02],[.32,.1],[.41,.5],[-.5,.5],[-.36,.2]]},
    stone:{color:0x968471,rim:rock,taper:.67},
    earth:{color:0x745337,rim:rock,taper:.44},
    brick:{color:0xb05d41,rim:slab,taper:.89},
    roof:{color:0xb76748,rim:[[-.5,-.5,-.16],[.44,-.5,-.16],[.5,0,.16],[.47,.5,-.16],[-.36,.5,-.16],[-.5,.1,.16]]},
    glass:{color:0xb8ebff,rim:[[-.5,-.29],[.24,-.5],[.5,-.3],[-.15,.5]],surface:{transparent:true,opacity:.72,depthWrite:false,roughness:.09}},
    metal:{color:0x81909c,rim:[[-.5,-.5,.21],[.21,-.48],[.5,-.3,-.24],[.14,.02],[.45,.35,.27],[-.4,.5]],surface:{metalness:.67,roughness:.37}},
    panel:{color:0x6d7158,rim:slab,taper:.96,surface:{metalness:.44,roughness:.63}},
    case:{color:0xc39d65,rim:[[-.5,-.5],[-.36,-.5],[-.29,-.5],[.29,-.5],[.36,-.5],[.5,-.5],
        [.5,.5],[.36,.5],[.29,.5],[-.29,.5],[-.36,.5],[-.5,.5]],bands:true},
    trackLink:{color:0x3c3e3a,rim:[[-.5,-.42,.08],[-.2,-.5,-.12],[.2,-.5,.12],[.5,-.42,-.08],[.5,.42,.08],[.2,.5,-.12],[-.2,.5,.12],[-.5,.42,-.08]],taper:.88,surface:{metalness:.72,roughness:.46}},
    hatch:{color:0x5d624d,rim:[[-.46,-.22,.05],[-.22,-.48,.05],[.24,-.46,.08],[.48,-.18,.04],[.46,.24,.05],[.18,.48,.08],[-.26,.46,.04],[-.48,.16,.05]],taper:.78,surface:{metalness:.52,roughness:.52}},
    wheel:{color:0x464841,rim:[[-.5,0,-.06],[-.35,-.35,.06],[0,-.5,-.06],[.35,-.35,.06],[.5,0,-.06],[.35,.35,.06],[0,.5,-.06],[-.35,.35,.06]],taper:.84,surface:{metalness:.56,roughness:.58}}
};

function fragmentGeometry({rim,taper=1,bands=false}){
    const vertices=[],colors=[];
    const top=rim.map(([x,z,bend=0])=>[taper*x,.5+bend,taper*z]);
    const base=rim.map(([x,z,bend=0])=>[x,-.5+bend,z]);
    function face(a,b,c,shade){
        vertices.push(...a,...b,...c);
        for(let i=0;i<3;i++)colors.push(shade,shade,shade);
    }
    for(let i=0;i<rim.length;i++){
        const j=(i+1)%rim.length;
        const topShade=i%2?.96:1.06;
        face([0,.5,0],top[j],top[i],topShade);
        face([0,-.5,0],base[i],base[j],.48);
        const edge=bands?(i%6===1||i%6===3?.24:.92):i%2?.74:1.18;
        face(base[i],top[i],top[j],edge);
        face(base[i],top[j],base[j],edge*.92);
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    geometry.computeVertexNormals();
    return geometry;
}

export function makeDebrisView(scene,decorateMaterial=null){
    const root=new T.Group(),pose=new T.Object3D(),tint=new T.Color();
    root.name='Scenery debris';
    scene.add(root);
    const batches={},emittedBounce=new WeakMap();
    function createBatch(kind){
        const profile=profiles[kind];
        const material=new T.MeshStandardMaterial({vertexColors:true,...profile.surface});
        if(decorateMaterial&&kind!=='glass')decorateMaterial(material);
        const mesh=new T.InstancedMesh(fragmentGeometry(profile),material,debrisLimit);
        mesh.name=kind;
        mesh.count=0;
        mesh.frustumCulled=false;
        mesh.receiveShadow=true;
        mesh.castShadow=kind!=='glass'&&kind!=='earth';
        root.add(mesh);
        return mesh;
    }
    function clear(){
        for(const mesh of root.children)mesh.count=0;
        root.visible=false;
    }
    function update(s,time=s.time,budget=debrisLimit,onBounce=null){
        const pieces=sceneryOf(s)?.debris;
        if(!pieces?.length||budget<1){clear();return;}
        root.visible=true;
        for(const mesh of root.children)mesh.count=0;
        // Keep recent impacts when a slower device requests a smaller drawing budget.
        for(let i=Math.max(0,pieces.length-Math.floor(budget));i<pieces.length;i++){
            const p=pieces[i];
            if(onBounce&&p.bouncedAt>=0&&time>=p.bouncedAt&&time-p.bouncedAt<.12&&emittedBounce.get(p)!==p.bouncedAt){
                emittedBounce.set(p,p.bouncedAt);
                onBounce(p);
            }
            const mesh=batches[p.kind]??=createBatch(p.kind);
            const fade=Math.min(1,p.life);
            pose.position.set(p.x,p.y-p.height*(1-fade)*.5,p.z);
            pose.rotation.set(p.pitch,-p.yaw,p.roll,'YXZ');
            pose.scale.set(p.length*fade,p.height*fade,p.width*fade);
            pose.updateMatrix();
            mesh.setMatrixAt(mesh.count,pose.matrix);
            tint.setHex(profiles[p.kind].color).multiplyScalar(.35+p.tint*.94);
            mesh.setColorAt(mesh.count++,tint);
        }
        for(const mesh of root.children){
            mesh.visible=mesh.count>0;
            if(!mesh.visible)continue;
            mesh.instanceMatrix.clearUpdateRanges();
            mesh.instanceMatrix.addUpdateRange(0,mesh.count*16);
            mesh.instanceColor.clearUpdateRanges();
            mesh.instanceColor.addUpdateRange(0,mesh.count*3);
            mesh.instanceMatrix.needsUpdate=true;
            mesh.instanceColor.needsUpdate=true;
        }
    }
    function prepare(){
        // One opaque program shared by all masonry and one transparent one.
        // Allocate instanceColor before compile, just as on a real impact.
        for(const kind of ['stone','glass']){
            if(batches[kind])continue;
            const mesh=batches[kind]=createBatch(kind);
            mesh.setColorAt(0,tint);
            mesh.visible=false;
        }
    }
    function warm(sample){
        for(const kind of ['stone','glass']){
            const source=batches[kind];
            if(!source)continue;
            const mesh=new T.InstancedMesh(source.geometry,source.material,1);
            mesh.setMatrixAt(0,new T.Matrix4());
            mesh.setColorAt(0,tint);
            mesh.frustumCulled=false;
            sample.add(mesh);
        }
    }
    return {prepare,update,clear,warm};
}
