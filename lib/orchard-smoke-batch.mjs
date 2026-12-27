import * as T from '../runtime/vendor/fleet-three.mjs';
import {smokeAtlas,smokeTones} from './orchard-fx.mjs';

// Keep all the original puff profiles, but submit the transparent clouds and
// additive muzzle flashes as two draws. Centres and corners are in view space.
function layer(scene,texture,limit,flash){
    const geometry=new T.BufferGeometry();
    function attribute(name,width){
        const a=new T.BufferAttribute(new Float32Array(limit*4*width),width);
        geometry.setAttribute(name,a);
        return a;
    }
    const position=attribute('position',3),uv=attribute('uv',2),rgba=attribute('color',4);
    const index=new T.BufferAttribute(new Uint16Array(limit*6),1);
    geometry.setIndex(index);
    const dynamic=[position,uv,rgba,index];
    for(const a of dynamic)a.setUsage(0x88e8);
    const material=new T.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,vertexColors:true});
    if(flash)material.blending=T.AdditiveBlending;
    const mesh=new T.Mesh(geometry,material);
    mesh.name=flash?'Muzzle flashes':'Battlefield smoke';
    mesh.frustumCulled=false;mesh.matrixAutoUpdate=false;
    mesh.renderOrder=flash?1:0;
    mesh.visible=false;
    scene.add(mesh);
    const order=[],depth=new Float32Array(limit);
    const byDepth=(a,b)=>depth[a]-depth[b];
    let count=0;
    function add(p,w,h,angle,alpha,color,tile){
        if(count>=limit)return;
        const i=count++,j=i*4;
        order[i]=i;
        depth[i]=p.z;
        const c=Math.cos(angle)*.5,s=Math.sin(angle)*.5;
        const ax=c*w,ay=s*w,bx=-s*h,by=c*h;
        position.setXYZ(j,p.x-ax-bx,p.y-ay-by,p.z);
        position.setXYZ(j+1,p.x+ax-bx,p.y+ay-by,p.z);
        position.setXYZ(j+2,p.x+ax+bx,p.y+ay+by,p.z);
        position.setXYZ(j+3,p.x-ax+bx,p.y-ay+by,p.z);
        const u=tile*.2;
        uv.setXY(j,u,0);uv.setXY(j+1,u+.2,0);uv.setXY(j+2,u+.2,1);uv.setXY(j+3,u,1);
        for(let k=j;k<j+4;k++)rgba.setXYZW(k,color.r,color.g,color.b,alpha);
    }
    function flush(camera){
        mesh.visible=count>0;
        geometry.setDrawRange(0,count*6);
        if(!count)return;
        mesh.matrix.copy(camera.matrixWorld);
        mesh.matrixWorldNeedsUpdate=true;
        order.length=count;
        if(!flash)order.sort(byDepth);
        const a=index.array;
        for(let i=0;i<count;i++){
            const j=order[i]*4,b=i*6;
            a[b]=j;a[b+1]=j+1;a[b+2]=j+2;a[b+3]=j;a[b+4]=j+2;a[b+5]=j+3;
        }
        for(const attr of dynamic){
            attr.clearUpdateRanges();
            attr.addUpdateRange(0,count*(attr===index?6:4*attr.itemSize));
            attr.needsUpdate=true;
        }
        count=0;
    }
    return {add,flush,geometry,material};
}

export function makeSmokeBatch(scene,camera,limit){
    const p=new T.Vector3(),color=new T.Color();
    let clouds,flashes,atlas;
    function add(type,seed,x,y,z,width,height,angle,opacity,tint){
        if(opacity<.002)return;
        p.set(x,y,z).applyMatrix4(camera.matrixWorldInverse);
        const projection=camera.projectionMatrix.elements;
        const extent=(width+height)*.5;
        if(p.z>=-camera.near||p.z< -camera.far||
            Math.abs(p.x*projection[0]+p.z*projection[8])>extent*projection[0]-p.z||
            Math.abs(p.y*projection[5]+p.z*projection[9])>extent*projection[5]-p.z)return;
        atlas??=smokeAtlas();
        // Reserve space for concealment smoke even in a saturated firefight.
        const target=type==='flash'?(flashes??=layer(scene,atlas,limit,true)):
            (clouds??=layer(scene,atlas,limit+180,false));
        target.add(p,width,height,angle,opacity,color.setHex(tint??smokeTones[type]),Math.abs(seed%5));
    }
    function flush(){
        clouds?.flush(camera);
        flashes?.flush(camera);
    }
    // Create both layers up front so their program is linked with the rest of
    // the battle shaders instead of on the first muzzle blast.
    function prepare(){
        atlas??=smokeAtlas();
        clouds??=layer(scene,atlas,limit+180,false);
        flashes??=layer(scene,atlas,limit,true);
    }
    function warm(sample){
        if(!clouds)return;
        sample.add(new T.Mesh(clouds.geometry,clouds.material));
        sample.add(new T.Mesh(flashes.geometry,flashes.material));
    }
    return {add,flush,prepare,warm};
}
