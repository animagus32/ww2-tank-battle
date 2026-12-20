import {sceneryOf} from './orchard-maps.mjs';
const reducedMotion=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
const finishes=new WeakMap();
export function wornFinish(source,level){
    if(!level)return source;
    if(Array.isArray(source))return source.map(m=>wornFinish(m,level));
    if(!finishes.has(source))finishes.set(source,[]);
    const variants=finishes.get(source);
    if(variants[level])return variants[level];
    const material=source.clone();
    material.roughness=Math.min(1,source.roughness+.1*level);
    material.customProgramCacheKey=()=>source.customProgramCacheKey()+'-battle-wear';
    material.onBeforeCompile=(shader,renderer)=>{
        source.onBeforeCompile(shader,renderer);
        shader.uniforms.uWear={value:level/3};
        shader.fragmentShader='uniform float uWear;\n'+shader.fragmentShader.replace(
            '#include <roughnessmap_fragment>',`
            {
                vec2 p=vDustUv*21.;
                float charred=ocNoise(p)*.68+ocNoise(p*4.2)*.32;
                float soot=smoothstep(.68-uWear*.37,.92-uWear*.29,charred);
                float scrape=smoothstep(.76,.875,ocNoise(vec2(p.x*.92,p.y*22.+p.x*6.)));
                diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.012,.008,.007),soot*.82);
                diffuseColor.rgb+=vec3(.28,.256,.20)*scrape*soot*uWear;
            }
            #include <roughnessmap_fragment>`);
    };
    variants[level]=material;
    return material;
}

// Sample the same raised lip as the crater mesh at the four track corners.
// Derive attitude from position, so pausing or seeking needs no spring state.
export function rideRims(rig,v,marks){
    if(!marks?.length||v.lift>0)return;
    const c=Math.cos(v.angle),a=Math.sin(v.angle);
    const l=rig.spec.halfLength*.77,w=rig.spec.halfWidth*.82;
    const {position,rotation}=rig.vehicle;
    let fl=0,fr=0,bl=0,br=0;
    for(const mark of marks){
        const dx=mark.x-v.x,dz=mark.z-v.z,r=mark.radius;
        if(dx*dx+dz*dz>(r+l+w+1)**2)continue;
        const x=dx*c+dz*a,z=dz*c-dx*a;
        const h=Math.min(.18,r*.089);
        const rise=(i,j)=>h*Math.max(0,1-((Math.hypot(x-i,z-j)-.72*r)/(.35+.26*r))**2)**2;
        fl=Math.max(fl,rise(l,-w));fr=Math.max(fr,rise(l,w));
        bl=Math.max(bl,rise(-l,-w));br=Math.max(br,rise(-l,w));
    }
    position.y+=(fl+fr+bl+br)*.25;
    rotation.z+=(fl+fr-bl-br)/(4*l);
    rotation.x+=(fl+bl-fr-br)/(4*w);
}

// The outer group owns terrain attitude, the inner body owns suspension.
// Apply only the current impulse to the intermediate model, from its rest pose.

export function syncSkirmishDamage(rig,v,s,time,reducedMotionOverride=reducedMotion){
    if(v.destroyed!==undefined)return;
    rig.skirmishHome??={origin:rig.vehicle.position.clone(),angles:rig.vehicle.rotation.clone()};
    const {position,rotation}=rig.vehicle;
    position.copy(rig.skirmishHome.origin);
    rotation.copy(rig.skirmishHome.angles);
    const ratio=v.hp/Math.max(1,v.maxHp);
    const level=ratio>=1?0:ratio>.55?1:ratio>.28?2:3;
    if(rig.skirmishWearLevel!==level){
        for(const {mesh,source} of rig.panels){
            mesh.material=wornFinish(source,level);
        }
        rig.skirmishWearLevel=level;
    }
    if(!reducedMotionOverride)rideRims(rig,v,sceneryOf(s)?.destruction?.craters);
    if(v.hit===undefined||reducedMotionOverride)return;
    const age=time-v.hit;
    if(age<0||age>.72)return;
    const impulse=Math.exp(-5.4*age)*Math.sin(19*age);
    position.y+=Math.abs(impulse)*.032;
    rotation.z-=impulse*.042;
    rotation.x+=Math.sin(v.id*5.3+v.hit)*impulse*.036;
}
