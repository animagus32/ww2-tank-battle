import * as T from '../runtime/vendor/fleet-three.mjs';

// Each quad carries its current endpoint and its displacement over the shutter
// interval. Widen in view space, so a spark seen head-on becomes a pin of light.
const vertexShader=`
    attribute vec3 travel;
    attribute vec3 heat;
    varying vec2 vUv;
    varying vec3 vHeat;
    void main(){
        vUv=uv;
        vHeat=heat;
        vec4 head=modelViewMatrix*vec4(position,1.0);
        vec2 corner=uv*2.0-1.0;
        // A negative radius denotes the brief stationary contact glint.
        if(heat.x<0.0){
            head.xy+=corner*abs(heat.x);
        }else{
            vec3 d=mat3(modelViewMatrix)*travel;
            vec2 projected=d.xy+head.xy*d.z/max(.01,-head.z);
            float len2=dot(projected,projected);
            vec2 axis=len2>1e-8?projected*inversesqrt(max(len2,1e-8)):vec2(1.0,0.0);
            float width=max(heat.x,min(65.0,max(0.0,-head.z)/projectionMatrix[1][1])*.0018);
            head.xyz-=(1.0-uv.x)*d;
            head.xy+=width*(axis*corner.x+vec2(-axis.y,axis.x)*corner.y*(.28+.72*uv.x));
        }
        gl_Position=projectionMatrix*head;
    }`;

const fragmentShader=`
    varying vec2 vUv;
    varying vec3 vHeat;
    void main(){
        vec2 p=vUv*2.0-1.0;
        float hot=vHeat.y;
        vec3 color;
        float alpha;
        if(vHeat.x<0.0){
            float r=length(p);
            float core=1.0-smoothstep(.0,.37,r);
            float flare=1.0-smoothstep(.0,1.0,length(p*vec2(1.0,7.0)));
            color=mix(vec3(1.0,.25,.045),vec3(.8,.94,1.0),smoothstep(.1,.6,core+flare));
            alpha=(core+.65*flare+.62*pow(max(0.0,1.0-r),3.0))*hot;
        }else{
            float edge=1.0-smoothstep(.04,1.0,abs(p.y));
            float nose=1.0-smoothstep(.82,1.0,vUv.x);
            float core=smoothstep(.46,.84,vUv.x)*edge*hot;
            color=mix(vec3(1.0,.028,.002),vec3(1.0,.32,.024),hot*vUv.x);
            color=mix(color,vec3(.9,.98,1.0),smoothstep(.26,.76,core));
            alpha=edge*nose*smoothstep(.0,.59,vUv.x)*smoothstep(.0,.39,hot);
        }
        gl_FragColor=vec4(color,min(1.0,alpha*vHeat.z));
        #include <colorspace_fragment>
    }`;

// One draw for the whole battlefield. On saturation, recycle the oldest ejecta.
export function makeArmorSparks(scene,reducedMotion=false){
    const capacity=reducedMotion?48:192;
    const pool=Array.from({length:capacity},()=>({}));
    const geometry=new T.BufferGeometry(),indices=[],uv=[];
    for(let i=0;i<capacity;i++){
        const k=i*4;
        indices.push(k,k+1,k+2,k+2,k+1,k+3);
        uv.push(0,0,0,1,1,0,1,1);
    }
    geometry.setIndex(indices);
    geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    function dynamic(name){
        const attr=new T.BufferAttribute(new Float32Array(capacity*12),3).setUsage(0x88e8);
        geometry.setAttribute(name,attr);
        return attr;
    }
    const position=dynamic('position'),travel=dynamic('travel'),heat=dynamic('heat');
    const material=new T.ShaderMaterial({vertexShader,fragmentShader,transparent:true,depthWrite:false,
        side:T.DoubleSide,forceSinglePass:true,blending:T.AdditiveBlending,toneMapped:false});
    const mesh=new T.Mesh(geometry,material);
    mesh.name='Armor sparks';
    mesh.frustumCulled=false;
    mesh.renderOrder=2;
    mesh.visible=false;
    scene.add(mesh);
    let cursor=0,size=0;
    const axis=new T.Vector3(),side=new T.Vector3(),up=new T.Vector3(),dir=new T.Vector3();
    function burst(e,point,normal,ground,scale){
        const skip=e.kind==='ricochet',blocked=e.kind==='nonpen',collision=e.kind==='collision';
        const heavy=e.kind==='wreck'||e.kind==='detonate';
        axis.set(e.outX??0,e.outY??0,e.outZ??0);
        if(!skip||!(axis.lengthSq()>1e-8))axis.copy(normal);
        axis.normalize();
        if(Math.abs(axis.y)<.95)side.set(-axis.z,0,axis.x).normalize();
        else side.set(0,axis.z,-axis.y).normalize();
        up.crossVectors(side,axis);
        let seed=Math.imul((e.id??0)+1,7919);
        const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
        const count=Math.round((skip?15:blocked?25:heavy?27:24)*scale*(reducedMotion?.26:1));
        for(let i=0;i<count+(reducedMotion?0:1);i++){
            const s=pool[cursor],glint=i===count;
            cursor=(cursor+1)%capacity;
            size=Math.min(capacity,size+1);
            let speed;
            if(collision){
                // Fan out along the seam, away from the two armour plates.
                dir.copy(side).multiplyScalar(i%2?1:-1).addScaledVector(up,random()*1.2)
                    .addScaledVector(axis,(random()-.5)*.25).normalize();
                speed=4+e.strength*4+random()*4;
            }else{
                // Keep one tracer exactly on the simulated outgoing vector. The
                // other splinters spread over a cone, widest on a stopped shell.
                const spread=(skip?.24:blocked?1.39:heavy?1.18:1.06)*Math.sqrt(random());
                const a=random()*Math.PI*2;
                dir.copy(axis);
                if(i!==0)dir.multiplyScalar(Math.cos(spread))
                    .addScaledVector(side,Math.sin(spread)*Math.cos(a))
                    .addScaledVector(up,Math.sin(spread)*Math.sin(a));
                speed=skip?(i===0?26:11+random()*13):5+random()*(heavy?19:blocked?12:10);
            }
            if(reducedMotion)speed*=.54;
            s.x=point.x;s.y=point.y;s.z=point.z;s.ground=ground;
            s.vx=glint?0:dir.x*speed;
            s.vy=glint?0:dir.y*speed+(skip?0:1.1);
            s.vz=glint?0:dir.z*speed;
            s.birth=e.time;
            s.life=glint?.10:(.22+random()*(heavy?.39:.25))*(reducedMotion?.76:1);
            s.shutter=.022+random()*.029;
            s.radius=scale*(glint?(heavy?-.88:-.63):.011+random()*.019);
            if(collision){
                // The near hull masks the start of the fan in chase view.
                s.life*=.76;
                if(!glint){s.radius+=.018;s.shutter*=1.4;}
            }
            s.opacity=reducedMotion?.61:.82+random()*.18;
        }
    }
    function update(time){
        if(!size)return;
        let count=0,pending=false;
        for(let i=0;i<size;i++){
            const s=pool[i],age=time-s.birth;
            if(age<0){pending=true;continue;}
            if(age>=s.life)continue;
            const hot=1-age/s.life,dt=Math.min(s.shutter,age);
            const x=s.x+s.vx*age,z=s.z+s.vz*age;
            const gravity=s.radius<0?0:9.81;
            const y=s.y+s.vy*age-.5*gravity*age*age;
            if(y<s.ground)continue;
            const dy=dt*(s.vy-gravity*(age-.5*dt));
            const radius=s.radius*(.57+.43*hot);
            for(let k=count*4;k<count*4+4;k++){
                position.setXYZ(k,x,y,z);
                travel.setXYZ(k,s.vx*dt,dy,s.vz*dt);
                heat.setXYZ(k,radius,hot,s.opacity);
            }
            count++;
        }
        if(!count&&!pending){clear();return;}
        mesh.visible=count>0;
        geometry.setDrawRange(0,count*6);
        position.needsUpdate=travel.needsUpdate=heat.needsUpdate=true;
    }
    function clear(){
        size=cursor=0;
        mesh.visible=false;
        geometry.setDrawRange(0,0);
    }
    function warm(sample){
        sample.add(new T.Mesh(geometry,material));
    }
    clear();
    return {burst,update,clear,warm};
}
