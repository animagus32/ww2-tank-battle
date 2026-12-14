// One small reflection probe for the existing vehicle finishes. Its sky strip,
// dark warehouse silhouettes and bands of clerestory light are convolved once
// by Three's equirectangular environment path, never captured from the GPU.
import * as T from '../runtime/vendor/fleet-three.mjs';
import {paintNoise,vehicleFinish} from './orchard-finish.mjs';

// Timing is relative to this match. The title holds at sunset and overtime
// remains at night. Rewinding needs no reset or animation state.
const timeline=[['lanes',0],['bridge',.30],['mill',.58],['port',.82]];
export function lightAt(stage,time,duration,preview=false){
    let from=stage,to=stage,k=0;
    if(stage==='conquest'){
        const f=preview?.58:Math.max(0,Math.min(.82,time/duration));
        const next=timeline.findIndex(([,end],i)=>i>0&&f<=end);
        const [a,start]=timeline[next-1],[b,end]=timeline[next];
        from=a;to=b;
        const t=(f-start)/(end-start);
        k=t*t*(3-2*t);
    }
    const weight=name=>(from===name?1-k:0)+(to===name?k:0);
    return {from,to,k,morning:weight('lanes'),dusk:weight('mill'),night:weight('port')};
}

const tint=new T.Color();
export function mixColor(out,a,b,k){
    out.setHex(a);
    if(k>0)out.lerp(tint.setHex(b),k);
}

function riverfrontProbe(){
    const canvas=document.createElement('canvas');
    canvas.width=512;canvas.height=256;
    const c=canvas.getContext('2d');
    const sky=c.createLinearGradient(0,0,0,256);
    for(const [t,ink] of [[0,'#b0d2f1'],[.32,'#eaf5ff'],[.48,'#ffefd7'],[.58,'#796a54'],[1,'#302a25']]){
        sky.addColorStop(t,ink);
    }
    c.fillStyle=sky;c.fillRect(0,0,512,256);
    for(let i=0;i<32;i++){
        if(i%8===2||i%8===3)continue;
        const y=87+(i*37)%33;
        c.fillStyle=i%3?'#413f3c':'#2d353a';c.fillRect(i*16,y,16,154-y);
        c.fillStyle=i%2?'#b3c3c8':'#ffdfb1';
        for(let j=y+5;j<128;j+=9)c.fillRect(i*16+1,j,14,3);
    }
    const probe=new T.CanvasTexture(canvas);
    probe.colorSpace=T.SRGBColorSpace;probe.mapping=T.EquirectangularReflectionMapping;
    return probe;
}

// Sky and horizon reflected in the enamel, moisture, dust, probe intensity.
const finishesByStage={
    classic:[0xb7d4ff,0xffe1af,.12,.86,.37],
    lanes:[0xbddaff,0xffd5a3,.56,.46,.34],
    bridge:[0xbfe3ff,0xfff3df,.12,.74,.28],
    mill:[0xffdec2,0xffad69,.04,1,.34],
    port:[0x96bfff,0x84d6ea,.44,.56,.19]
};

export function vehicleLight(models){
    const probe=riverfrontProbe();
    const surfaces=new Map();
    const uSkyTint={value:new T.Color()},uHorizonTint={value:new T.Color()};
    const uWetPaint={value:0},uDustLoad={value:1};
    const varyings='varying vec3 vOrchardPos,vOrchardNorm; varying vec2 vDustUv;\n';
    function coat(source){
        if(!source.isMeshStandardMaterial)return source;
        if(surfaces.has(source))return surfaces.get(source);
        // A moving belt can share its source material with a stationary panel.
        const m=source.clone();
        m.envMap=probe;
        m.customProgramCacheKey=()=>source.customProgramCacheKey()+'-riverfront-vehicle';
        m.onBeforeCompile=(shader,renderer)=>{
            Object.assign(shader.uniforms,{uSkyTint,uHorizonTint,uWetPaint,uDustLoad});
            shader.vertexShader=varyings+shader.vertexShader.replace('#include <project_vertex>',`
                #include <project_vertex>
                vDustUv=uv;
                vOrchardPos=(modelMatrix*vec4(transformed,1.)).xyz;
                vOrchardNorm=mat3(modelMatrix)*objectNormal;
            `);
            shader.fragmentShader=varyings+`
                uniform vec3 uSkyTint,uHorizonTint;
                uniform float uWetPaint,uDustLoad;
                ${paintNoise}
            `+shader.fragmentShader;
            vehicleFinish(shader,'float groundY=0.; float inBoard=1.;');
            // Both hooks insert after color_fragment. Inserting the livery last
            // runs it first in GLSL, so the dust settles on the painted hull.
            source.onBeforeCompile(shader,renderer);
        };
        surfaces.set(source,m);
        return m;
    }
    for(const [name,model] of Object.entries(models)){
        if(name==='map')continue;
        model.traverse(part=>{
            if(!part.isMesh||part.morphTargetInfluences?.length)return;
            part.material=Array.isArray(part.material)?part.material.map(coat):coat(part.material);
        });
    }
    let last;
    return day=>{
        const {from,to,k}=day;
        if(last&&last.from===from&&last.to===to&&last.k===k)return;
        last=day;
        const a=finishesByStage[from],b=finishesByStage[to];
        mixColor(uSkyTint.value,a[0],b[0],k);
        mixColor(uHorizonTint.value,a[1],b[1],k);
        uWetPaint.value=T.MathUtils.lerp(a[2],b[2],k);
        uDustLoad.value=T.MathUtils.lerp(a[3],b[3],k);
        const energy=T.MathUtils.lerp(a[4],b[4],k);
        for(const m of surfaces.values())m.envMapIntensity=energy;
    };
}

// The existing distant banks have stepped roofs but almost no facade
// detail. Break up their monotonous silhouette without creating window meshes.
export function highWindows(map){
    const evening={value:0};
    const finishes=new Map();
    for(const name of ['River_distances','Riverside_skyline']){
        const group=map.getObjectByName('GEO-'+name);
        group?.traverse(o=>{
            if(!o.isMesh)return;
            o.castShadow=false;
            const m=o.material;
            if(!finishes.has(m)){
                const coat=m.clone();
                coat.customProgramCacheKey=()=> 'creek-skyline';
                coat.onBeforeCompile=shader=>{
                    shader.uniforms.evening=evening;
                    shader.vertexShader='varying vec3 block;\n'+shader.vertexShader.replace('#include <project_vertex>',
                        '#include <project_vertex>\n block=(modelMatrix*vec4(transformed,1.)).xyz;');
                    shader.fragmentShader='varying vec3 block;uniform float evening;\n'+shader.fragmentShader.replace('#include <fog_fragment>',`
                        #include <fog_fragment>
                        vec2 cell=vec2((block.x+block.z)*.472,block.y*.245);
                        vec2 bay=abs(fract(cell)-.5);
                        vec2 edge=max(fwidth(cell),vec2(.03));
                        vec2 bars=1.-smoothstep(vec2(.245,.26)-edge,vec2(.245,.26)+edge,bay);
                        float wall=1.-smoothstep(.08,.62,abs(normal.y));
                        float windows=bars.x*bars.y*wall*smoothstep(2.,8.,block.y);
                        vec3 q=fract(floor(cell).xyx*vec3(.1031,.103,.0973));
                        q+=dot(q,q.yzx+33.33);
                        float on=fract((q.x+q.y)*q.z);
                        gl_FragColor.rgb*=1.-windows*(.18-.14*fogFactor)*(.64+.36*on);
                        gl_FragColor.rgb+=windows*evening*smoothstep(.60,.95,on)*vec3(.63,.38,.15);
                    `);
                };
                finishes.set(m,coat);
            }
            o.material=finishes.get(m);
        });
    }
    return day=>{evening.value=day.night+.27*day.dusk;};
}
