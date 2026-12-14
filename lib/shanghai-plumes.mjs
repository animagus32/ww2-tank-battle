// The same layered smoke and flash as Orchard, sampled by event age instead
// of advancing a sprite list. Seeking straight into a burst is therefore safe.
import * as T from '../runtime/vendor/fleet-three.mjs';
import {smokeSprite,smokeFade} from './orchard-fx.mjs';
import {ownSmokeOpacity} from './orchard-lens.mjs';
import {blastScale} from './orchard-equipment.mjs';
import vehicles from './orchard-vehicles.json' with {type:'json'};

export const PLUME_TIME=5.2;
const flash=new T.Color(0xffbc72),smoke=new T.Color(0xe0dcd0),plume=new T.Color(0xd5d3cb);
const wash=new T.Color(0xd3b58e),earth=new T.Color(0xb69b75),soot=new T.Color(0x68635b);

// Bake a handful of variations once. Forward and lateral distances are local
// to the flash, so the smoke stays behind when a vehicle changes direction.
function pattern(seed){
    const sprites=[],distant=[];
    function rand(){
        seed=(Math.imul(1664525,seed)+1013904223)>>>0;
        return seed/4294967296;
    }
    function add(color,birth,life,offset,angle,reach,rise,radius,strength,showAtDistance=false){
        const ground=color===wash||color===earth;
        const sprite={color,birth,life,offset,dx:reach*Math.cos(angle),dz:reach*Math.sin(angle),
            rise,radius,strength,ground,spin:(rand()-.5)*(ground?.19:1)};
        sprites.push(sprite);
        if(showAtDistance)distant.push(sprite);
    }
    for(let i=0;i<3;i++)add(flash,i*.004,.08+rand()*.03,.18+i*.15,0,1.2+rand(),.04,1.35+rand()*.75,1,true);
    for(let i=0;i<7;i++)add(i%2?plume:smoke,i*.012,2.4+rand()*1.5,.65,(rand()-.5)*.9,
        2.8+rand()*3.8,1.3+rand()*1.3,1.7+rand()*1.8,.84,i<2);
    for(let i=0;i<4;i++)add(i%2?plume:smoke,.008,1.9+rand()*1.1,.12,(i<2?1:-1)*Math.PI/2+(rand()-.5)*.5,
        1.7+rand()*1.7,1.1+rand()*.9,1.3+rand()*1.2,.76,i%2===0);
    for(let i=0;i<5;i++)add(i%2?wash:earth,.015,1.8+rand()*1.2,.8,(rand()-.5)*4.8,
        2+rand()*2.6,.55+rand()*.55,1.8+rand()*1.5,.50,i===0);
    for(let i=0;i<7;i++)add(i%3?smoke:soot,.18+i*.24,2.2+rand()*1.3,0,(rand()-.5)*.8,
        .45+rand()*.95,1.9+rand()*1.3,.85+rand()*1.05,.56);
    return {sprites,distant};
}
const patterns=Array.from({length:8},(_,i)=>pattern(1937+i*917));

// Only the selected vehicle in a driving view gets the complete effect.
// Other vehicles get a short, thin plume, with no lingering wisps.
export function samplePlume(origin,age,lens,power,emit){
    if(age<0||age>=PLUME_TIME||(!lens&&age>=2.2))return;
    const {x,y,z,angle,scale,seed}=origin;
    const frontX=Math.sin(angle),frontZ=-Math.cos(angle);
    let density=.67;
    if(lens==='scope')density=ownSmokeOpacity(power,age);
    else if(lens==='turret')density=.28;
    else if(!lens)density=.48*Math.min(1,(2.2-age)/.62);
    const sprites=lens?patterns[seed].sprites:patterns[seed].distant;
    for(const p of sprites){
        const hot=p.color===flash;
        const u=(age-p.birth)/p.life;
        if(u<0||u>=1)continue;
        const alpha=hot?(1-u)*(lens==='scope'?.15:lens==='turret'?.45:1):density*p.strength*smokeFade(u);
        if(alpha<.01)continue;
        const size=p.radius*scale*(hot?1-u:.27+Math.sqrt(u));
        const move=(1-Math.exp(-4*u))*scale;
        const fwd=p.offset+p.dx*move,side=p.dz*move;
        emit(hot,p.color,x+frontX*fwd-frontZ*side+.22*u*u,(p.ground?.14:y)+p.rise*u,
            z+frontZ*fwd+frontX*side-.1*u*u,size*1.35,size*(p.ground?.41:1),p.spin*(1+u),alpha);
    }
}

// Two draw calls for the entire fight. Keep the plane camera-facing, including
// in the overhead view. The unused local Z scale carries per-instance opacity.
function cards(scene,kind,seed,limit){
    const source=smokeSprite(kind,seed).material;
    const material=new T.MeshBasicMaterial({map:source.map,blending:source.blending,
        transparent:true,depthWrite:false});
    source.dispose();
    material.onBeforeCompile=shader=>{
        shader.vertexShader='varying float density;\n'+shader.vertexShader.replace('#include <project_vertex>',`
            vec4 mvPosition=modelViewMatrix*instanceMatrix[3];
            mvPosition.xy+=(instanceMatrix*vec4(transformed,0.)).xy;
            gl_Position=projectionMatrix*mvPosition;
            density=instanceMatrix[2].z;
        `);
        shader.fragmentShader='varying float density;\n'+shader.fragmentShader.replace(
            '#include <color_fragment>','#include <color_fragment>\n diffuseColor.a*=density;');
    };
    material.customProgramCacheKey=()=>'shanghai-plumes';
    const mesh=new T.InstancedMesh(new T.PlaneGeometry(),material,limit);
    mesh.frustumCulled=false;
    mesh.renderOrder=kind==='flash'?3:2;
    mesh.setColorAt(0,flash);
    scene.add(mesh);
    return mesh;
}

export function makePlumes(scene){
    const smokeCards=cards(scene,'smoke',1,216),fireCards=cards(scene,'flash',3,48);
    const lamp=new T.PointLight(0xffbc79,0,14,2);
    scene.add(lamp);
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
    const matrix=new T.Matrix4(),size=new T.Vector3();
    const origin={};
    function add(hot,color,x,y,z,w,h,angle,opacity){
        const mesh=hot?fireCards:smokeCards;
        if(mesh.count>=mesh.instanceMatrix.count)return;
        matrix.makeRotationZ(angle).scale(size.set(w,h,hot&&reduced.matches?opacity*.36:opacity));
        mesh.setMatrixAt(mesh.count,matrix.setPosition(x,y,z));
        mesh.setColorAt(mesh.count++,color);
    }
    function flush(mesh){
        mesh.visible=mesh.count>0;
        if(mesh.visible)mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true;
    }
    return {
        begin(){smokeCards.count=fireCards.count=lamp.intensity=0;},
        shot(ev,age,lens,power){
            const angle=ev.aim??Math.atan2(ev.tx-ev.x,ev.z-ev.tz),heading=ev.heading??angle;
            const model=vehicles[ev.type],reach=model?.tipX??1.72,base=model?.mount??0;
            origin.angle=angle;
            origin.x=ev.x+base*Math.sin(heading)+reach*Math.sin(angle);
            origin.z=ev.z-base*Math.cos(heading)-reach*Math.cos(angle);
            origin.y=model?.tipZ??1.63;
            origin.scale=model?blastScale(model.caliber):.75;
            origin.seed=(ev.id+Math.round(ev.time*31))&7;
            samplePlume(origin,age,lens,power,add);
            if(lens&&!lamp.intensity&&age>=0&&age<1/14&&!reduced.matches){
                lamp.position.set(origin.x,origin.y,origin.z);
                lamp.intensity=46*(1-age*14);
            }
            return origin;
        },
        end(){flush(smokeCards);flush(fireCards);}
    };
}
