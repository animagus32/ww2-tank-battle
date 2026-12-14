// World-space effects confined to the map. The same materials and UVs also
// work without these additions in the editable Blender scene.
import * as T from '../runtime/vendor/fleet-three.mjs';
import {mixColor} from './shanghai-light.mjs';
import {BRIDGES,terrainFor,PIERS} from './shanghai-field.mjs';

const noise=`
float cityHash(vec2 p) {
    vec3 r=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    r+=dot(r,r.yzx+33.33);
    return fract((r.x+r.y)*r.z);
}
float cityNoise(vec2 p){
    vec2 i=floor(p),u=fract(p);
    u=u*u*(3.-2.*u);
    return mix(mix(cityHash(i),cityHash(i+vec2(1.,0.)),u.x),
               mix(cityHash(i+vec2(0.,1.)),cityHash(i+vec2(1.)),u.x),u.y);
}
`;

function finish(material,body,uniforms={},after='',setup='',roughness=''){
    material.onBeforeCompile=shader=>{
        Object.assign(shader.uniforms,uniforms);
        shader.vertexShader='varying vec3 vCity;\n'+shader.vertexShader.replace('#include <project_vertex>',
            '#include <project_vertex>\n vCity=(modelMatrix*vec4(transformed,1.)).xyz;');
        shader.fragmentShader='varying vec3 vCity;\nuniform float cityClock; uniform float dark; uniform vec3 steamers[3]; uniform vec2 ferry; uniform vec2 crossings;\n'+noise+setup+shader.fragmentShader
            .replace('#include <color_fragment>','#include <color_fragment>\n'+body)
            .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n'+roughness)
            .replace('#include <opaque_fragment>',after+'\n#include <opaque_fragment>');
    };
    material.customProgramCacheKey=()=>'creek-'+material.name;
}

// Model positions from south.py, projected onto the street or river.
const quayLights=`
    float quayLamps(vec2 p){
        float east=min(abs(p.x-11.),abs(mod(p.x+5.,26.)-13.));
        float west=min(abs(p.x+11.),min(abs(p.x+46.),min(abs(p.x+74.),abs(p.x+89.))));
        float pole=p.x<0.?west:east;
        return exp(-pole*1.7-abs(p.y-77.1)*.32)*(1.-smoothstep(86.,89.,p.x));
    }
`;

function river(material,uniforms){
    // A broad cross-current and fine parallel ripples break up the bands of
    // reflected sky. Reflections use the bridge and wharf footprints, avoiding
    // another render of the city on every frame.
    material.roughness=.63;
    finish(material,`
        vec2 p=vCity.xz;
        float phase=cityClock;
        float swell=cityNoise(p*vec2(.72,2.25)+phase*vec2(.37,-.26));
        float crest=cityNoise(p*vec2(1.32,8.4)+vec2(phase*.76,swell*2.7-phase*.39));
        float ripple=cityNoise(p*vec2(4.,17.)-vec2(phase*1.21,crest*3.));
        float focus=1.-smoothstep(.06,.26,length(fwidth(p)));
        ripple=mix(.5,ripple,focus);
        float wave=.53*swell+.31*crest+.16*ripple;
        float edge=min(p.y-43.,76.-p.y);
        float bank=smoothstep(-1.,7.,edge+(wave-.5)*5.);
        float bridgeX=p.x+2.3*(swell-.5);
        float arch=smoothstep(4.4,9.,min(abs(bridgeX),min(abs(bridgeX-crossings.x),abs(bridgeX-crossings.y))));
        float hull=1.;
        hull*=smoothstep(.9,1.55,length((p-vec2(-35.,49.))/vec2(8.3,2.4))+.45*(wave-.5));
        hull*=smoothstep(.9,1.55,length((p-vec2(-19.,58.))/vec2(6.7,1.85))+.45*(wave-.5));
        hull*=smoothstep(.9,1.55,length((p-vec2(22.,48.))/vec2(9.3,2.7))+.45*(wave-.5));
        hull*=smoothstep(.9,1.55,length((p-vec2(51.,63.))/vec2(6.3,1.8))+.45*(wave-.5));
        // Intersect the reflected eye ray with the virtual lantern heights.
        // Keep the thin lights tied to the actual quayside posts and cabins.
        vec2 slope=(p-cameraPosition.xz)/max(.5,cameraPosition.y-vCity.y);
        vec2 bend=vec2(1.75*(crest-.5)+.8*(swell-.5),1.45*(ripple-.5));
        float lamps=quayLamps(p+slope*(4.36-vCity.y)+bend);
        float foam=0.;
        for(int i=0;i<3;i++){
            vec2 delta=p-steamers[i].xy;
            float a=steamers[i].z;
            mat2 local=mat2(cos(a),sin(a),-sin(a),cos(a));
            delta=local*delta;
            hull*=smoothstep(.82,1.53,length(delta/vec2(9.1,2.65))+.23*(wave-.5));
            float stern=-delta.x-6.;
            float spread=abs(delta.y)-2.-max(stern,0.)*.175;
            foam+=smoothstep(-2.,2.,stern)*(1.-smoothstep(.1,1.5,abs(spread+wave-.5)))*(1.-smoothstep(0.,11.,stern));
            vec2 cabin=delta+local*(slope*(1.2-vCity.y)+bend)+vec2(4.47,0.);
            lamps+=.62*exp(-.83*abs(cabin.x)-.32*abs(cabin.y));
        }
        float light=.23+.77*arch*bank*hull;
        diffuseColor.rgb=mix(vec3(.024,.065,.061),vec3(.089,.18,.166),wave)*light;
        float glints=smoothstep(.68,.92,crest*.43+ripple*.37+swell*.2)*light;
        vec2 skiff=p-ferry;
        foam+=smoothstep(3.,6.,abs(skiff.x))*(1.-smoothstep(4.,12.,abs(skiff.x)))*
             (1.-smoothstep(.1,.8,abs(abs(skiff.y)-.21*abs(skiff.x)+wave-.5)));
    `,uniforms,`
        vec3 ray=normalize(cameraPosition-vCity);
        float fresnel=pow(clamp(1.-ray.y,0.,1.),3.);
        float reflection=light*smoothstep(.27,.77,wave);
        outgoingLight+=vec3(.25,.28,.24)*reflection*(.11+.68*fresnel);
        outgoingLight+=vec3(1.,.77,.48)*glints*.35;
        vec3 glow=vec3(1.13,.48,.115)*lamps*(.16+.97*smoothstep(.23,.77,ripple));
        vec3 moon=vec3(.017,.035,.083)*light*(.72+crest*.48+fresnel);
        outgoingLight=mix(outgoingLight,outgoingLight*.18+moon+glow,dark);
        outgoingLight+=vec3(.37,.46,.52)*foam*wave*(.39-.23*dark);
    `,quayLights);
}

// One half-metre texel per street sample. The soft edge anchors the kerbs.
// Projecting the same footprint along a reflected view ray gives broken
// silhouettes in puddles without rendering a second copy of the scene.
function streetMask(blocks){
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=512;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#000';ctx.fillRect(0,0,512,512);
    ctx.fillStyle=ctx.shadowColor='#fff';
    ctx.shadowBlur=7;
    for(const {x1,x2,z1,z2} of blocks){
        ctx.fillRect((128+x1)*2,(88+z1)*2,(x2-x1)*2,(z2-z1)*2);
    }
    const map=new T.CanvasTexture(canvas);
    map.flipY=false;
    return map;
}

const paving=`
    uniform sampler2D footprints;
    uniform vec3 skyTint;
    float blockAt(vec2 p){
        return texture2D(footprints,(p+vec2(128.,88.))/256.).r;
    }
`;

function cobbles(material,uniforms){
    material.roughness=.84;
    finish(material,`
        vec2 stone=vCity.xz;
        float laneDistance=abs(mod(stone.x+13.,26.)-13.);
        float gutter=smoothstep(3.4,6.3,laneDistance);
        float dirt=cityNoise(stone*vec2(.48,.27));
        float grit=cityNoise(stone*vec2(1.83,1.26));
        float detail=1.-smoothstep(.04,.18,length(fwidth(stone)));
        float grain=mix(.5,cityNoise(stone*11.),detail);
        float mud=smoothstep(.44,.84,.68*dirt+.32*grit+.13*gutter);
        float moisture=.56*dirt+.29*grit+.15*grain+.055*gutter;
        float film=smoothstep(.435,.76,moisture);
        float puddle=smoothstep(.62,.75,moisture)*(.54+.46*detail);
        float oil=1.-smoothstep(.07,.42,abs(abs(stone.x)-.79));
        diffuseColor.rgb*=1.-.15*gutter-.22*mud-.22*oil-.23*film;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.048,.042,.036),.2*film+.27*puddle);
    `,uniforms,`
        vec3 eyeDir=normalize(cameraPosition-vCity);
        vec2 slope=-eyeDir.xz/max(.18,eyeDir.y)+vec2(grain-.5,grit-.5)*.18;
        float occlusion=blockAt(stone);
        float upperFloor=blockAt(stone+slope*3.7);
        float front=max(blockAt(stone+slope*1.4),upperFloor);
        float upper=max(blockAt(stone+slope*6.5),blockAt(stone+slope*10.));
        float facade=max(front,.85*upper);
        vec3 reflected=mix(skyTint,vec3(.039,.029,.021),facade);
        if(dark>0.){
            float lamps=quayLamps(stone+slope*4.36);
            float window=upperFloor*smoothstep(.39,.84,grit);
            reflected+=dark*vec3(1.,.45,.13)*(1.97*lamps+.63*window);
        }
        float grazing=pow(clamp(1.-eyeDir.y,0.,1.),3.);
        float wet=(.16*film+.84*puddle)*(.063+.42*grazing)*(.78+.38*grain);
        outgoingLight=mix(outgoingLight,reflected,wet);
        outgoingLight*=1.-.58*occlusion;
    `,paving+quayLights,'roughnessFactor-=.17*film+.24*puddle;');
}

function panes(material,dark){
    material.roughness=.29;
    finish(material,`
        vec2 uv=vec2(vCity.x+vCity.z,vCity.y);
        float smear=cityNoise(uv*vec2(13.,1.1));
        float pane=cityNoise(floor(uv*vec2(.84,1.3)));
        diffuseColor.rgb*=.51+.68*pane+.22*smear;
    `,{dark},`
        float reflectivity=pow(clamp(1.-abs(dot(normal,normalize(vViewPosition))),0.,1.),3.);
        float bulb=cityHash(floor(uv*vec2(.29,.28)));
        outgoingLight+=vec3(1.25,.56,.14)*dark*smoothstep(.55,.72,bulb)*(.35+.49*smear);
        outgoingLight+=vec3(.087,.099,.111)*(.21+reflectivity)*(.67+pane*.55+smear*.28);
    `);
}

export function streetMaterials(map){
    const clock={value:0},dark={value:0};
    const steamers={value:PIERS.map(()=>new T.Vector3())};
    const footprints={value:null},skyTint={value:new T.Color()};
    const masks=new WeakMap();
    const tints={classic:0xc6bfb2,lanes:0xc6bfb2,bridge:0xabc4d7,mill:0xe6a573,port:0x51688c};
    const ferry={value:new T.Vector2()},crossings={value:new T.Vector2()};
    const west=BRIDGES.find(b=>b.id==='west'),east=BRIDGES.find(b=>b.id==='east');
    const painted=new Set();
    map.traverse(node=>{
        if(!node.isMesh)return;
        const m=node.material;
        if(m.name==='Water')node.castShadow=false;
        if(painted.has(m))return;
        painted.add(m);
        if(m.name==='Road')cobbles(m,{footprints,skyTint,dark});
        if(m.name==='Paving')finish(m,'',{footprints},
            'outgoingLight*=1.-.54*blockAt(vCity.xz);',paving);
        if(m.name==='Water')river(m,{cityClock:clock,dark,steamers,ferry,crossings});
        if(m.name==='Glass')panes(m,dark);
    });
    return (t,state,day,fleet)=>{
        const {blocks}=terrainFor(state.walls);
        if(!masks.has(blocks))masks.set(blocks,streetMask(blocks));
        footprints.value=masks.get(blocks);
        clock.value=t%8192;
        mixColor(skyTint.value,tints[day.from],tints[day.to],day.k);
        dark.value=day.night+.17*day.dusk;
        if(state.stage==='conquest')crossings.value.set(west.x,east.x);
        else crossings.value.set(0,0);
        ferry.value.set(fleet.ferry.position.x,fleet.ferry.position.z);
        fleet.ships.forEach(({position,rotation},i)=>{
            steamers.value[i].set(position.x,position.z,rotation.y);
        });
    };
}
