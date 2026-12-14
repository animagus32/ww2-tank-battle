import * as T from '../runtime/vendor/fleet-three.mjs';
import {SECTORS} from './shanghai-field.mjs';

// Masts sit at the pavement edge instead of on the centre of a traffic lane.
// The fourth point is the apron between the cranes and the freight sheds.
const offsets={A:[-6.6,-3.8],B:[-7.2,-2.7],C:[-6.55,-4.2],D:[-6.8,3.6]};
const inks={ally:0x88efda,enemy:0xff8370,neutral:0xf9ecd5};
const bunting={ally:'#17645d',enemy:'#a33529',neutral:'#685440'};
const tau=Math.PI*2;

function insignia(id,background,reverse=false){
    const canvas=document.createElement('canvas');
    canvas.width=256;canvas.height=192;
    const c=canvas.getContext('2d');
    if(background){
        c.beginPath();c.moveTo(0,0);c.lineTo(256,0);c.lineTo(221,96);c.lineTo(256,192);
        c.lineTo(0,192);c.closePath();c.clip();
        c.fillStyle=background;c.fillRect(0,0,256,192);
        c.fillStyle='#ffffff18';
        for(let i=1;i<192;i+=3)c.fillRect(0,i,256,1);
        c.fillStyle='#ffe6ab';
        for(const y of [8,180])c.fillRect(0,y,256,4);
        c.fillRect(7,0,4,192);
    }
    c.fillStyle='#fff5d9';c.textAlign='center';c.textBaseline='middle';
    c.font='bold 144px Georgia, serif';
    if(reverse){c.translate(230,0);c.scale(-1,1);}
    c.fillText(id,background?115:128,103);
    const map=new T.CanvasTexture(canvas);
    map.colorSpace=T.SRGBColorSpace;
    map.anisotropy=4;
    return map;
}

// The ownership arc and the stencilled letter use one transparent decal. A
// broken brass perimeter remains legible against paving, wet cobbles and mud.
function dial(id,r){
    const material=new T.ShaderMaterial({
        transparent:true,depthWrite:false,toneMapped:false,
        uniforms:{letter:{value:insignia(id)},ink:{value:new T.Color()},amount:{value:0},
            progressInk:{value:new T.Color()},pulse:{value:0}},
        vertexShader:`
            varying vec2 v;
            void main(){
                v=(uv-.5)*2.08;
                gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
            }`,
        fragmentShader:`
            varying vec2 v;
            uniform vec3 ink,progressInk;
            uniform float amount,pulse;
            uniform sampler2D letter;
            void main(){
                float radius=length(v);
                float aa=max(fwidth(radius),.002);
                float edge=1.-smoothstep(1.-aa,1.+aa,radius);
                if(edge<.001)discard;
                float a=fract(atan(v.x,v.y)/6.28318531+1.);
                float ticks=step(.22,fract(a*32.));
                float compass=1.-smoothstep(.04,.05,abs(fract(a*4.+.5)-.5));
                float rail=smoothstep(.944-.036*compass-aa,.944-.036*compass+aa,radius);
                float band=1.-smoothstep(.008,.012+aa,abs(radius-.886));
                float sweep=smoothstep(.802-aa,.802+aa,radius)*
                    (1.-smoothstep(.866-aa,.866+aa,radius))*step(a,amount)*step(.001,amount);
                vec2 mark=v*vec2(1.33,1.78)+.5;
                float glyph=texture2D(letter,clamp(mark,0.,1.)).a;
                float alpha=.086+.084*pow(radius,4.)+.38*glyph+.28*band+.56*rail*(.42+.58*ticks);
                vec3 color=mix(ink,vec3(1.,.59,.17),pulse);
                gl_FragColor=vec4(mix(color,progressInk,sweep),edge*max(.96*sweep,alpha));
                #include <colorspace_fragment>
            }`
    });
    const mesh=new T.Mesh(new T.PlaneGeometry(r*2.08,r*2.08),material);
    mesh.rotation.x=-Math.PI/2;
    mesh.position.y=.115;
    return mesh;
}

function signal(sector){
    const {id,x,z,r}=sector,[ox,oz]=offsets[id];
    const group=new T.Group();
    group.position.set(x,0,z);
    const disc=dial(id,r);
    const uniforms=disc.material.uniforms;
    const pole=new T.Mesh(new T.CylinderGeometry(.058,.097,5.9,8),
        new T.MeshStandardMaterial({color:0x705638,roughness:.61}));
    pole.position.set(ox,2.95,oz);
    const flags=Object.fromEntries(Object.entries(bunting).map(([key,color])=>
        [key,[insignia(id,color),insignia(id,color,true)]]));
    const geo=new T.PlaneGeometry(3.1,2.14,16,4);
    const pennant=new T.Mesh(geo,new T.MeshStandardMaterial({map:flags.neutral[0],
        side:T.DoubleSide,alphaTest:.45,emissive:0xffecc9,roughness:.88}));
    const p=geo.attributes.position;
    pennant.position.set(ox+1.55,4.65,oz);
    group.add(disc,pole,pennant);
    return {group,update(s,t,night,camera){
        const owner=s.owner??'neutral',amount=Math.abs(s.progress);
        uniforms.ink.value.setHex(inks[owner]);
        uniforms.progressInk.value.setHex(s.progress>0?inks.ally:inks.enemy);
        uniforms.amount.value=amount;
        uniforms.pulse.value=s.contested?.71+.29*Math.cos(t*tau):0;
        // Pull the flag down while unclaimed and lift as the capture advances.
        pennant.position.y=3.44+1.16*amount;
        const dx=camera.position.x-(x+ox),dz=camera.position.z-(z+oz);
        pole.visible=pennant.visible=dx*dx+dz*dz>9||camera.position.y>7;
        if(!pennant.visible)return;
        pennant.material.map=pennant.material.emissiveMap=flags[owner][dz<0?1:0];
        pennant.material.emissiveIntensity=.24+night*.64;
        for(let i=0;i<p.count;i++){
            const d=p.getX(i)+1.55;
            p.setZ(i,d*.112*Math.sin(2.96*d-4.27*t+p.getY(i)*.52+x));
        }
        p.needsUpdate=true;
        geo.computeVertexNormals();
    }};
}

export function sectorMarkers(scene){
    let signals;
    const group=new T.Group();
    scene.add(group);
    return (state,t,day,camera)=>{
        group.visible=state.stage==='conquest';
        if(!group.visible)return;
        if(!signals){
            signals=SECTORS.map(signal);
            for(const item of signals)group.add(item.group);
        }
        signals.forEach((item,i)=>item.update(state.sectors[i],t,day.night,camera));
    };
}
