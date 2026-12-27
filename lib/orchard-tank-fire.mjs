import * as T from '../runtime/vendor/fleet-three.mjs';
import {WIND} from './orchard-ambient.mjs';

// One seamless, linear texture for the large soot billows, finer flame folds
// and their distortion. Filtering the octaves keeps distant flames stable.
function turbulence(){
    if(typeof document==='undefined')return null;
    const n=256,canvas=document.createElement('canvas');
    canvas.width=canvas.height=n;
    const ctx=canvas.getContext('2d'),image=ctx.createImageData(n,n);
    let seed=48127;
    const table=Float32Array.from({length:n*n},()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296));
    function noise(x,y,period,shift){
        const mask=period-1,a=x*period/n,b=y*period/n;
        const i=Math.floor(a),j=Math.floor(b);
        const u=(a-i)**2*(3-2*(a-i)),v=(b-j)**2*(3-2*(b-j));
        const l=(j&mask)*n,r=((j+1)&mask)*n,p=((i+shift)&mask),q=((i+1+shift)&mask);
        return (table[l+p]*(1-u)+table[l+q]*u)*(1-v)+(table[r+p]*(1-u)+table[r+q]*u)*v;
    }
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
        const i=(y*n+x)*4;
        const a=noise(x,y,8,0),b=noise(x,y,16,5),c=noise(x,y,32,12),d=noise(x,y,64,17);
        image.data[i]=255*(.52*a+.26*b+.15*c+.07*d);
        image.data[i+1]=255*(.52*b+.26*c+.15*d+.07*noise(x,y,128,9));
        image.data[i+2]=255*noise(x,y,8,4);
        image.data[i+3]=255;
    }
    ctx.putImageData(image,0,0);
    const map=new T.CanvasTexture(canvas);
    map.wrapS=map.wrapT=T.RepeatWrapping;
    return map;
}

// Each puff has a world-space centre and its own depth test. Feather the
// near plane and shorten vertical jets when looking down in command view.
const vertexShader=`
    attribute vec4 shape,signal;
    varying vec2 vLocal;
    varying vec4 vSignal;
    varying float vOpacity;
    void main(){
        vec4 center=modelViewMatrix*vec4(position,1.);
        vec2 size=shape.xy;
        float overhead=abs(viewMatrix[1].z);
        size.y=mix(size.y,size.x,overhead*overhead);
        vec2 p=uv*2.-1.;
        float c=cos(shape.z),s=sin(shape.z);
        center.xy+=mat2(c,s,-s,c)*(p*size)*.5;
        gl_Position=projectionMatrix*center;
        vLocal=p;
        vSignal=signal;
        vOpacity=shape.w*smoothstep(.35,max(1.5,size.x*.9),-center.z);
    }
`;
// Premultiply radiance and opacity separately. This gives incandescent edges
// a local glow on dark armour in the existing forward renderer.
const fragmentShader=`
    uniform sampler2D uNoise;
    varying vec2 vLocal;
    varying vec4 vSignal;
    varying float vOpacity;
    vec3 fire(float t){
        vec3 c=mix(vec3(.16,.093,.072),vec3(.91,.24,.048),smoothstep(.03,.46,t));
        c=mix(c,vec3(1.,.66,.13),smoothstep(.42,.7,t));
        return mix(c,vec3(1.,.98,.82),smoothstep(.66,1.,t));
    }
    void main(){
        vec2 p=vLocal;
        float r2=dot(p,p);
        if(r2>1.)discard;
        float mode=vSignal.x,seed=vSignal.y,age=vSignal.z,heat=vSignal.w;
        if(mode>2.5&&mode<4.5){
            float glow=mode<3.5?exp(-r2*5.)*(1.-r2):1.-smoothstep(.04,1.,r2);
            gl_FragColor=vec4(mix(vec3(1.,.24,.024),vec3(1.,.83,.41),heat)*glow*vOpacity,0.);
            return;
        }
        vec2 origin=vec2(fract(seed*.7549),fract(seed*.56984));
        bool jet=mode>1.5&&mode<2.5;
        vec2 st=p*(jet?vec2(.37,.23):vec2(.31)) + origin;
        vec2 drift=vec2(.034,jet?-.69:-.088)*age;
        vec3 curl=texture2D(uNoise,st+drift).rgb-.5;
        vec2 q=st+curl.rb*.16+drift*1.35;
        vec3 grain=texture2D(uNoise,q).rgb-.5;
        vec2 detail=texture2D(uNoise,q*3.8+curl.gb*.13+age*.1).rg-.5;
        float f=grain.r+.48*grain.g+.36*curl.b+.29*detail.x+.22*detail.y;
        float edge=1.-smoothstep(.62,1.,r2);
        vec3 color;
        float alpha,light=0.;
        if(jet){
            float h=p.y*.5+.5;
            float x=p.x+(.36+.7*h)*curl.r+.22*grain.b;
            float body=1.-abs(x)*(.92+1.45*h)-.94*h*h+.69*f;
            alpha=smoothstep(.09,.47,body)*smoothstep(0.,.22,h);
            float t=clamp(body*.95+.21-.36*h+.32*f,0.,1.);
            color=fire(t);
            light=t*.34;
        }else{
            float density=1.-r2+.83*f;
            float shade=texture2D(uNoise,q+vec2(-.014,.021)).r;
            float relief=clamp((grain.r+.5-shade)*1.6+.3*grain.g,-.36,.36);
            float top=clamp(.5+.31*p.y+relief+.21*grain.r,0.,1.);
            vec3 soot=mix(vec3(.046,.043,.049),vec3(.34,.335,.348),top);
            if(mode>4.5){
                color=mix(vec3(.46,.37,.28),vec3(.84,.91,1.),heat)*(.65+.43*top);
                alpha=smoothstep(.07,.86,density);
            }else if(mode<.5){
                color=soot+vec3(.62,.20,.048)*heat*max(0.,.64-p.y*.64+.42*f);
                alpha=smoothstep(.01,.83,density)*(.73+.22*grain.g);
            }else{
                float t=clamp(heat-.48*r2-.21*p.y+.9*f+.24*relief,0.,1.);
                color=mix(soot,fire(t),smoothstep(.03,.33,t));
                alpha=smoothstep(.08,.65,density);
                light=t*t*.25;
            }
        }
        alpha*=edge*vOpacity;
        gl_FragColor=vec4(color*alpha*(1.+light),alpha);
    }
`;

const limit=768;
function makeBatch(scene){
    const geo=new T.BufferGeometry(),indices=[];
    function attribute(name,size){
        const attr=new T.BufferAttribute(new Float32Array(4*limit*size),size);
        geo.setAttribute(name,attr);
        return attr;
    }
    const xyz=attribute('position',3),shape=attribute('shape',4),signal=attribute('signal',4);
    const uv=attribute('uv',2);
    for(let i=0;i<limit;i++){
        const j=4*i;
        uv.setXY(j,0,0);uv.setXY(j+1,1,0);uv.setXY(j+2,1,1);uv.setXY(j+3,0,1);
        indices.push(j,j+1,j+2,j,j+2,j+3);
    }
    geo.setIndex(indices);
    const dynamic=[xyz,shape,signal,geo.index];
    for(const attr of dynamic)attr.setUsage(0x88e8); // DYNAMIC_DRAW
    const noise={value:null};
    // Off the initial scene construction path. A shot fired before the
    // browser has an idle slot still gets its texture on that same frame.
    if(typeof requestIdleCallback==='function')requestIdleCallback(()=>{noise.value??=turbulence();});
    const material=new T.ShaderMaterial({
        uniforms:{uNoise:noise},vertexShader,fragmentShader,
        premultipliedAlpha:true,transparent:true,depthWrite:false,toneMapped:false
    });
    const mesh=new T.Mesh(geo,material);
    mesh.visible=false;mesh.frustumCulled=false;mesh.renderOrder=2;
    mesh.name='Armour flash, combustion and smoke';scene.add(mesh);
    const order=new Uint16Array(limit),depth=new Float32Array(limit);
    let count=0,view,projection;
    function begin(camera){
        count=0;
        view=camera.matrixWorldInverse.elements;
        projection=camera.projectionMatrix.elements;
    }
    function add(mode,x,y,z,width,height,angle,opacity,seed,age,heat){
        if(count>=limit||opacity<.003)return;
        const d=x*view[2]+y*view[6]+z*view[10]+view[14];
        if(d>=-.35)return;
        // Avoid sorting and uploading quads outside the viewport. Include
        // their full rotated radius, including the top-down flame expansion.
        const r=Math.max(width,height)*.72;
        const px=x*view[0]+y*view[4]+z*view[8]+view[12];
        const py=x*view[1]+y*view[5]+z*view[9]+view[13];
        if(Math.abs(px*projection[0]+d*projection[8])>r*projection[0]-d||
            Math.abs(py*projection[5]+d*projection[9])>r*projection[5]-d)return;
        let i=count;
        while(i>0&&depth[order[i-1]]>d){order[i]=order[i-1];i--;}
        order[i]=count;depth[count]=d;
        const j=count++*4;
        for(let k=j;k<j+4;k++){
            xyz.setXYZ(k,x,y,z);
            shape.setXYZW(k,width,height,angle,opacity);
            signal.setXYZW(k,mode,seed,age,heat);
        }
    }
    function flush(){
        geo.setDrawRange(0,count*6);mesh.visible=count>0;
        if(!count)return;
        noise.value??=turbulence();
        const a=geo.index.array;
        for(let i=0;i<count;i++){
            const j=order[i]*4,b=i*6;
            a[b]=j;a[b+1]=j+1;a[b+2]=j+2;a[b+3]=j;a[b+4]=j+2;a[b+5]=j+3;
        }
        for(const attr of dynamic){
            attr.clearUpdateRanges();
            attr.addUpdateRange(0,count*(attr===geo.index?6:4*attr.itemSize));
            attr.needsUpdate=true;
        }
    }
    function warm(sample){
        noise.value??=turbulence();
        sample.add(new T.Mesh(geo,material));
    }
    return {begin,add,flush,mesh,warm};
}

const clamp=t=>Math.min(1,Math.max(0,t));
const smooth=(a,b,t)=>T.MathUtils.smoothstep(t,a,b);
const smoke=0,blast=1,flame=2,glow=3,ember=4,dust=5;

// The imported traverse pivot can be at ground level. Rotate about the mass
// of the turret instead, and measure its side once in the final orientation.
export function makeTurretThrow(rig,v,board){
    const {turret,turretHome,spec}=rig;
    const centerY=(spec.upperHull+spec.top)*.5;
    const offset=centerY-turretHome.pos.y;
    const x0=v.x+Math.cos(v.angle)*spec.mount,z0=v.z+Math.sin(v.angle)*spec.mount;
    const y0=rig.group.position.y+centerY;
    const heading=(v.wreckAngle??v.angle)+((v.id*29)%7-3)*.19;
    const speed=2.5+(v.id*13)%5*.36,up=8.2+(v.id*17)%5*.48;
    const vx=Math.cos(heading)*speed,vz=Math.sin(heading)*speed;
    const spin=(v.id%2?1:-1)*Math.PI*1.5,yaw=((v.id*31)%5-2)*1.1;
    const arm=new T.Vector3(),parentRotation=new T.Quaternion();
    function pose(x,y,z,u,rock){
        const arc=Math.sin(Math.PI*u);
        turret.parent.updateWorldMatrix(true,false);
        turret.parent.getWorldQuaternion(parentRotation);
        turret.rotation.set(spin*u+rock,-v.gun+yaw*u,.53*arc,'YXZ');
        turret.quaternion.premultiply(parentRotation.invert());
        arm.set(0,offset,0).applyQuaternion(turret.quaternion);
        turret.parent.worldToLocal(turret.position.set(x,y,z)).sub(arm);
    }
    pose(x0,y0,z0,1,0);
    const clearance=y0-new T.Box3().setFromObject(turret,true).min.y;
    const surface=t=>board.terrainHeight(x0+vx*t,z0+vz*t)+clearance;
    const g=9.81;
    const drop=y0-surface(2*up/g);
    const hit=(up+Math.sqrt(Math.max(0,up*up+2*g*drop)))/g;
    const bounce=2*Math.abs(up-g*hit)*.24/g;
    const landing={x:x0+vx*hit,y:surface(hit)-clearance,z:z0+vz*hit,time:hit};
    const first=surface(hit),last=surface(hit+bounce*.36);
    function update(age){
        const u=clamp(age/hit),b=clamp((age-hit)/Math.max(.001,bounce));
        const travel=Math.min(age,hit)+bounce*.36*b*(2-b);
        const height=u<1?y0+(first-y0)*u+.5*g*age*(hit-age):
            first+(last-first)*b*(2-b)+.5*g*bounce*bounce*b*(1-b);
        pose(x0+vx*travel,height,z0+vz*travel,u,.23*Math.sin(b*Math.PI*2)*(1-b));
    }
    return {update,landing};
}

// Rebuild the plume from the wreck's age instead of emitting a puff per
// frame. Its buoyancy, cooling and wind shear then survive pause and replay.
export function makeTankFire(scene,reducedMotion){
    const batch=makeBatch(scene),add=batch.add;
    const lamp=new T.PointLight(0xff9b42,0,12,2);
    lamp.name='Armour and fire light';scene.add(lamp);
    const strikes=[];
    let time,cheap,eye,best;
    function begin(camera,clock,performanceMode){
        batch.begin(camera);
        time=clock;eye=camera.position;
        cheap=performanceMode;
        best=0;lamp.intensity=0;
    }
    function light(x,y,z,power){
        if(power<=0)return;
        const value=power/(64+(x-eye.x)**2+(y-eye.y)**2+(z-eye.z)**2);
        if(value<=best)return;
        best=value;lamp.position.set(x,y,z);
        lamp.intensity=power;
    }
    function strike(e,scale){
        if(strikes.length===32)strikes.shift();
        strikes.push({e,scale});
    }
    function touchdown(landing,age){
        const u=(age-landing.time)/.73;
        if(u<0||u>=1)return;
        for(let i=0;i<6;i++){
            const a=i*2.4,d=.54+1.55*Math.sqrt(u);
            add(dust,landing.x+d*Math.cos(a),landing.y+.22+.43*u,landing.z+d*Math.sin(a),
                1.45+u*1.3,.67+.75*u,.12*Math.sin(a),.65*(1-u)**2,i,u,0);
        }
    }
    function drawStrike(e,scale,t){
        const pierce=e.kind==='hit'||e.kind==='wreck'||e.kind==='detonate';
        const bounce=e.kind==='ricochet'||e.kind==='glance';
        const nx=Math.cos(e.angle),nz=Math.sin(e.angle);
        const phase=clamp(t/(pierce?.84:bounce?.25:.49));
        const r=scale*(pierce?1.65:bounce?.65:1.13);
        const x=e.x+nx*.07,z=e.z+nz*.07;
        const kick=1-Math.exp(-8*phase);
        const opacity=(pierce?.69:.5)*(1-phase);
        add(smoke,x+nx*.58*kick,e.y+.72*phase,z+nz*.58*kick,
            r*(.48+kick),r*(.24+kick),.26*kick,opacity,e.id,t,pierce?.7*(1-kick):0);
        if(!reducedMotion&&t<.18){
            const flash=(1-t/.18)**3*(pierce?1:.53);
            light(x+nx*.66,e.y+.35,z+nz*.66,flash*85*scale);
            add(glow,x,e.y,z,r*2,r*2,0,flash*.55,0,0,.44);
        }
        if(pierce&&t<.28){
            // A hot puff of spall vents back out of the penetration. It has
            // cooled to a grey wisp by the time the last fragments land.
            const u=t/.28;
            add(blast,x+nx*.26*kick,e.y+.31*u,z+nz*.26*kick,
                r*(.32+.54*kick),r*(.29+.5*kick),e.id+u,
                (reducedMotion?.34:.8)*(1-u),e.id,u,.93-1.34*u);
        }
    }

    function wreck(v,spec,y,lifetime){
        const age=time-v.destroyed;
        if(age<0||age>=lifetime)return;
        const boom=v.detonated,seed=v.id*19+3;
        const s=clamp((spec.halfLength-2.5)*.31+.8)+.12;
        const c=Math.cos(v.angle),a=Math.sin(v.angle);
        const fade=clamp((lifetime-age)/.65);
        const rear=-spec.halfLength*.63;
        const mount=boom?spec.mount:rear;
        const x=v.x+mount*c,z=v.z+mount*a,base=y+spec.upperHull-.08;
        const cool=1-smooth(2.2,Math.min(14,lifetime+.6),age);
        const burn=(.18+.82*cool)*fade*smooth(.02,.25,age);
        const flicker=reducedMotion?1:.95+.09*Math.sin(age*13+seed)+.07*Math.sin(age*21);
        const size=s*(boom?1.42:1);
        const rush=1-smooth(.05,boom?.62:.38,age);
        const flash=reducedMotion?0:(1-smooth(0,.22,age))**2;
        light(x,base+1.08,z,(flash*290+rush*85+burn*29*flicker)*size*size);
        if(flash>0)add(glow,x,base+.73,z,10*size,7*size,0,.73*flash,0,0,.61);

        // Low expanding ground wash throws soil clear of the tracks.
        if(age<1.2&&!reducedMotion){
            const u=age/1.2;
            for(let i=0;i<(cheap?5:9);i++){
                const angle=seed+i*2.4;
                const q=size*(.45+(.9+.13*Math.cos(5*i))*(1-Math.exp(-5*u))*4.2);
                add(dust,v.x+Math.cos(angle)*q,y+.18+u*.62,v.z+Math.sin(angle)*q,
                    size*(1+3.6*Math.sqrt(u)),.39+1.58*u,.08*Math.sin(i),
                    .59*smooth(0,.075,u)*(1-u)**2,seed+i,u,0);
            }
        }

        // A lateral fuel flash on a normal kill. A cook-off vents vertically
        // through the ring and fans out below the rising turret.
        if(age<1.65){
            const n=boom?10:6;
            for(let i=0;i<n;i++){
                if(cheap&&i%3===2)continue;
                const t=age-.025*(i%4);
                const u=t/((boom?1.1:.78)+.3*Math.sin(i*13+seed));
                if(u<0||u>=1)continue;
                const angle=i*2.4+seed,k=1-Math.exp(-9*u);
                const spread=k*(.25+(i%4)*.29)*size,theta=angle+u*.28;
                const lift=(boom?2.45:1.57)*(.7+.41*Math.cos(i*3))*Math.sqrt(u);
                const radius=size*(.48+1.92*k+.6*u)*(.94+.18*Math.sin(5*i));
                const heat=1.06-smooth(.04,.81,u)*1.14;
                add(blast,x+Math.cos(theta)*spread+WIND.x*u*.58,base+lift,z+Math.sin(theta)*spread+WIND.z*u*.58,
                    radius,radius*(boom?1.3:1),angle+.46*u,
                    (1-smooth(.45,1,u))*(reducedMotion?.61:.94),seed+i,u,heat);
            }
        }

        // Short-lived incandescent splinters leave the roof with the gases.
        // A rising arc clears the turret instead of covering its silhouette.
        if(!reducedMotion&&!cheap&&age<1.24){
            for(let i=0;i<(boom?42:23);i++){
                const angle=seed+i*2.4,t=age-.017*(i%9);
                const u=t/(.68+.38*Math.sin(i*5.3)+.04*(i%2));
                if(u<0||u>=1)continue;
                const d=size*(.16+(1-Math.exp(-2.8*t))*(1.9+1.42*Math.sin(angle*7)));
                const h=t*(size*(5.4+2.9*Math.sin(angle*3))-4.9*t);
                if(h<0)continue;
                add(ember,x+Math.cos(angle)*d,base+h,z+Math.sin(angle)*d,.043,
                    .064+.21*(1-u),angle,.97*(1-u*u),0,0,.76*(1-u));
            }
        }
        // Stagger flame tongues across the engine hatches and open ring.
        const speed=reducedMotion?.27:1;
        const jets=cheap?3:6;
        for(let i=0;i<jets;i++){
            const phase=seed+i*2.4;
            const t=age*speed*(1.4+.28*Math.cos(i*7))+phase;
            const flick=.86+.23*Math.sin(t*4.7)+.15*Math.sin(t*7.6);
            const h=size*(.72+2.38*cool+.9*rush)*flick*(i===0?1:.72);
            const side=i===0?0:.56*Math.cos(phase);
            const along=boom&&i===2?rear-mount:.39*Math.sin(phase);
            const px=x+c*along-a*side,pz=z+a*along+c*side;
            add(flame,px+.13*h*WIND.x,base+h*.33,pz+.13*h*WIND.z,
                size*(.77+.65*cool),h,.14*Math.sin(t*2.3),burn*.96,phase,t,1);
        }
        add(glow,x,base+.38,z,3.8*size,3.2*size,0,burn*.43*flicker,seed,age,.07);

        // Drift increases with altitude. The oldest smoke cools first.
        const interval=cheap?.34:.21;
        const last=Math.floor(age/interval);
        for(let i=last;i>=0&&i>last-16;i--){
            const t=age-i*interval,u=t/3.15;
            if(u>=1)break;
            const phase=seed+1.73*i;
            const drift=t*(.45+.45*t)*(.95+.17*Math.sin(phase));
            const radius=size*(1.08+3.05*Math.sqrt(u))*(.84+.19*Math.cos(phase)+.19*cool);
            const alpha=smooth(0,.115,u)*(1-smooth(.3,1,u))*(.31+.64*cool)*fade;
            add(smoke,x+WIND.x*drift+Math.sin(phase)*.33,base+.25+t*(1.85+.7*cool+.22*Math.cos(phase)),
                z+WIND.z*drift+Math.cos(phase)*.49,radius*1.23,radius,.42*phase+t*.17,
                alpha,phase,t,cool*.68*(1-smooth(.1,.96,t)));
        }
        if(reducedMotion||cheap||burn<.16)return;
        for(let i=0;i<22;i++){
            const angle=i*2.4+seed;
            const t=(age*(.62+.23*Math.sin(i*13))+i*.618)%1;
            const d=.2+t*(.62+.56*Math.cos(angle*3));
            const h=t*(2.5+2.13*Math.cos(i*4.1));
            add(ember,x+Math.sin(angle)*d+WIND.x*t*t,base+.17+h,z+Math.cos(angle)*d+WIND.z*t*t,
                .035,.12+.055*Math.cos(i),.44*Math.cos(angle+t),burn*(1-t*t)*smooth(0,.18,t),0,0,.33);
        }
    }
    function end(hidden){
        for(let i=strikes.length-1;i>=0;i--){
            const {e,scale}=strikes[i],age=time-e.time;
            if(age<0||age>.85){strikes.splice(i,1);continue;}
            if(!hidden.has(e.targetId))drawStrike(e,scale,age);
        }
        batch.flush();
    }
    function clear(){
        lamp.intensity=0;strikes.length=0;batch.mesh.visible=false;
    }
    function warm(sample){batch.warm(sample);}
    return {begin,strike,wreck,touchdown,end,clear,warm};
}
