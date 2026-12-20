import * as T from '../runtime/vendor/fleet-three.mjs';
import {parts,light} from './orchard-scenery-parts.mjs';
import {pickupSpec} from './orchard-pickups.mjs';

function supplyCase(){
    const p=parts(),edge=pickupSpec.halfSize,trim=0x293934,enamel=0x103b29,green=light(0x0ba73e);
    p.box(0,.44,0,1.32,.78,1.32,0x637354);
    p.box(0,.09,0,1.36,.14,1.36,trim);
    p.box(0,.82,0,1.4,.08,1.4,trim);
    p.box(0,.93,0,1.39,.14,1.39,0x889060);
    for(const sign of [-1,1]){
        p.box(sign*.51,.54,0,.095,.97,1.41,trim);
        p.box(0,.54,sign*.51,1.41,.97,.095,trim);
        for(const side of [-1,1])p.box(sign*.51,.8,side*.71,.13,.23,.04,0xd7b474);
        for(const a of [0,Math.PI/2]){
            const badge=(offset,w,h,color)=>p.box(Math.cos(a)*sign*offset,.47,Math.sin(a)*sign*offset,.018,h,w,color,a);
            badge(edge-.03,.57,.57,enamel);
            badge(edge-.015,.43,.15,green);
            badge(edge-.015,.15,.43,green);
        }
    }
    p.box(0,1.01,0,.77,.03,.77,enamel);
    p.box(0,1.03,0,.6,.02,.2,green);
    p.box(0,1.03,0,.2,.02,.6,green);
    const mesh=p.bake('Armor supply');
    mesh.castShadow=false;
    return mesh;
}

function badgeMaterial(){
    const face=document.createElement('canvas');
    face.width=face.height=96;
    const ctx=face.getContext('2d');
    ctx.fillStyle='#103e2b';ctx.strokeStyle='#dcffcf';ctx.lineWidth=5;
    ctx.beginPath();ctx.arc(48,48,43,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.fillStyle='#7dff9e';ctx.fillRect(20,39,56,18);ctx.fillRect(39,20,18,56);
    const map=new T.CanvasTexture(face);map.colorSpace=T.SRGBColorSpace;
    return new T.SpriteMaterial({map,transparent:true,depthWrite:false,toneMapped:false});
}

// Reuse the same two cases and shared geometry across restarts and map changes.
export function makePickupView(scene,reducedMotion){
    const pool=[],up=new T.Vector3(0,1,0),normal=new T.Vector3();
    function add(){
        const root=new T.Group(),first=pool[0];
        const body=first?first.body.clone():supplyCase();
        const badge=new T.Sprite(first?.badge.material??badgeMaterial());
        const ring=first?first.ring.clone():new T.Mesh(new T.TorusGeometry(1.36,.055,6,48),
            new T.MeshBasicMaterial({color:0x74ff91,toneMapped:false,transparent:true,opacity:.85,depthWrite:false}));
        ring.rotation.x=-Math.PI/2;ring.position.y=.1;
        root.add(body,ring,badge);scene.add(root);
        pool.push({root,body,badge,ring});
    }
    return function sync(items,board,camera,time){
        while(pool.length<(items?.length??0))add();
        for(const [i,{root,badge}] of pool.entries()){
            const pack=items?.[i];
            root.visible=!!pack;
            if(!pack)continue;
            const {x,z}=pack,h=board.terrainHeight;
            root.position.set(x,h(x,z),z);
            normal.set(h(x-1,z)-h(x+1,z),2,h(x,z-1)-h(x,z+1)).normalize();
            root.quaternion.setFromUnitVectors(up,normal);
            const size=T.MathUtils.clamp(camera.position.distanceTo(root.position)*.032,1.05,3);
            badge.scale.setScalar(size);
            badge.position.y=1.75+size*.5+(reducedMotion?0:.12*Math.sin(3*time+pack.id));
        }
    };
}
