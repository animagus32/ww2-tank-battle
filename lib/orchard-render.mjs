import {tankApproach} from './orchard-map-preview.mjs';
import {makeSmokeBatch} from './orchard-smoke-batch.mjs';
import {makeTankFire,makeTurretThrow} from './orchard-tank-fire.mjs';
import {syncTankRig} from './orchard-rig.mjs';
import {shotMotion,chaseBoom} from './orchard-lens.mjs';
import {vehicleFinish,paintNoise} from './orchard-finish.mjs';
import {daylightFor,daylightSky} from './orchard-daylight.mjs';
import {landMotion} from './orchard-land-motion.mjs';
import {detailCulling,dressSkirmish} from './orchard-skirmish-detail.mjs';
import {blastScale} from './orchard-equipment.mjs';
import * as T from '../runtime/vendor/fleet-three.mjs';
import {MeshoptDecoder} from '../runtime/vendor/meshopt-decoder.mjs';
import {bindGunPivot,smokeFade} from './orchard-fx.mjs';
import {CLOUD_SPEED,WIND,addTrauma,shakeOffset} from './orchard-ambient.mjs';
import {aimBloomSpec,aimPoint,ballisticSpec,campOf,enemyFactionOf,gunVector,solveGunAngles,traceAimRay,turretPivot,wreckLife} from './orchard-game.mjs';
import {makePickupView} from './orchard-pickup-view.mjs';
import {paintedMaterial} from './orchard-livery.mjs';
import {makeImpacts} from './orchard-impacts.mjs';
import {ownSmokeOpacity,scopeFov,scopeMotionScale,visibleScopeImpact} from './orchard-scope.mjs';
import {sampleTrackDust,trackSurface} from './orchard-track-dust.mjs';
import {buildGrassGeometry,buildTreelineGeometry,lcg,scatterGrass,treelinePlan} from './orchard-scenery.mjs';
import {enhanceTankRig,makeTrackEffects,trackFootprint} from './orchard-treads.mjs';
import {batchStaticLand} from './orchard-land-batches.mjs';
import {finishYanxi,yanxiSky} from './orchard-yanxi.mjs';
import {boardOf,loadBoard,sceneryOf} from './orchard-maps.mjs';
import {makeDebrisView} from './orchard-debris-view.mjs';
import {bindTownDestruction} from './orchard-land.mjs';
import {buildWheelLod,prepareVehicleDetail,updateVehicleDetail} from './orchard-vehicle-detail.mjs';
import {enhanceBeltMaterial} from './orchard-belt-shader.mjs';
import {syncSkirmishDamage,wornFinish} from './orchard-vehicle.mjs';
import {makeCraters} from './orchard-craters.mjs';
import {makeLoadTracker} from './orchard-loading.mjs';
import {PAINT} from './orchard-style.mjs';
import {battleResolution,qualityPresets,qualityKey,renderRatio} from './orchard-quality.mjs';
import vehicles from './orchard-vehicles.json' with {type:'json'};

export function syncVehiclePaint(rig,v,roster){
    const home=roster.friendlyFaction;
    let faction;
    if(home==='allies'||home==='axis'){
        const sideCamp=v.friendly?home:enemyFactionOf(home);
        const nativeFaction=vehicles[v.type]?.faction;
        faction=campOf(nativeFaction)===sideCamp?nativeFaction:(sideCamp==='axis'?'de':'us');
    }else{
        faction=v.friendly?home:(home==='de'?'us':'de');
    }
    if(rig.faction===faction)return;
    rig.skirmishWearLevel=null;
    rig.faction=faction;
    for(const panel of rig.panels){
        panel.source=paintedMaterial(panel.base,v.type,faction);
        panel.mesh.material=panel.source;
    }

}

export async function makeGameView(canvas,map,onProgress,initialTypes=Object.keys(vehicles),quality='balanced'){
    const packed=document.getElementById('tank-assets');
    const assets=packed?JSON.parse(packed.textContent):{};
    const tracker=makeLoadTracker(assets,onProgress,{
        createLoader:manager=>new T.GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder)
    });
    const loader=tracker.loader;
    const tankFile=type=>'tanks/'+type+'.glb';
    const initialList=[...new Set(initialTypes)].filter(t=>vehicles[t]);
    // Map decoding and context creation can overlap the vehicle downloads.
    const opening=Promise.all([
        loadBoard(map),tracker.download('map',map.glb).then(buffer=>tracker.parse('map',buffer)),
        tracker.download('prop','flight-prop.glb'),
        Promise.resolve().then(()=>new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'}))
    ]);
    const initialTanks=tracker.loadGroup('tanks',initialList.map(tankFile));
    initialTanks.catch(()=>{});
    const [openingBoard,landScene,propBuffer,renderer]=await opening;
    let board=openingBoard;
    let preset=qualityPresets[qualityKey(quality)];
    renderer.shadowMap.enabled=true; renderer.shadowMap.type=T.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate=false;
    renderer.toneMapping=T.ACESFilmicToneMapping; renderer.toneMappingExposure=1.12;
    const scene=new T.Scene(),camera=new T.PerspectiveCamera(48,1,.12,720);
    // 手绘模式下雾色对齐地平线并略增浓度，让远景退成蓝灰色块。
    scene.fog=new T.FogExp2();
    const inkSky={value:0};
    const weather={
        uHorizon:{value:new T.Color()},uZenith:{value:new T.Color()},
        uCloudTop:{value:new T.Color()},uShadowCloud:{value:new T.Color()},
        uSunDir:{value:new T.Vector3()},uBank:{value:new T.Vector3()}
    };
    let daylight;
    const resolution=battleResolution();
    function resolutionRatio(w,h){
        return renderRatio(preset,w,h,devicePixelRatio)*resolution.scale;
    }
    let bufferWidth=0,bufferHeight=0,bufferRatio=0;
    function applyBufferSize(w,h,ratio){
        bufferWidth=w;bufferHeight=h;bufferRatio=ratio;
        renderer.setDrawingBufferSize(w,h,ratio);
    }
    function refreshBuffer(){
        const w=canvas.clientWidth,h=canvas.clientHeight;
        if(!w||!h)return;
        const ratio=resolutionRatio(w,h);
        if(w===bufferWidth&&h===bufferHeight&&Math.abs(ratio-bufferRatio)<1e-6)return;
        applyBufferSize(w,h,ratio);
    }
    function updateHorizon(power,overview=false){
        inkSky.value=board.id==='yanxi'?1:0;
        if(inkSky.value){
            scene.fog.color.setHex(0xf5f1e4);
            scene.fog.density=overview?.0021:power>1?.0036:.0047;
            return;
        }
        const sky=daylightFor(board.id);
        scene.fog.color.setHex(PAINT?sky.horizon:0xbfc4ab);
        scene.fog.density=(PAINT?sky.density:.0042)*(power>1?.78:1);
    }
    updateHorizon(1);
    // Presentation clocks. Every new effect reads the same in-match time as the simulation,
    // so a pause freezes the scene and a fresh match restarts it from a known state.
    const sceneTime={value:0},waterTime={value:0};
    const cloudOffset={value:new T.Vector2(0,0)};
    const windDir=new T.Vector2(WIND.x,WIND.z).normalize();
    const SKY_FRAGMENT=`
        varying vec3 dir;
          uniform float uSceneTime;
          uniform float uInk;
          float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
          float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
            return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
          float fbm(vec2 p){return .51*noise(p)+.26*noise(p*2.03+7.)+.14*noise(p*4.1)+.07*noise(p*8.13)+.035*noise(p*16.3);}
          ${PAINT?daylightSky:''}
          void main(){vec3 d=normalize(dir);float y=max(d.y,0.);
            if(uInk>.5){${yanxiSky}}
            ${PAINT?'vec3 color=daytime(d,y);':`
            vec3 horizon=vec3(.76,.78,.71),high=vec3(.39,.58,.69);
            vec3 color=mix(horizon,high,smoothstep(-.015,.80,y));
            vec2 p=d.xz/(y+.14)*1.4+vec2(3.2,-1.1)+vec2(uSceneTime*.0038,uSceneTime*.0016);
            float n=fbm(p);
            float cloud=smoothstep(.46,.73,n)*smoothstep(.008,.14,y);
            float lit=clamp(.5+(n-fbm(p+vec2(.10,.06)))*2.6,0.,1.);
            color=mix(color,mix(vec3(.60,.62,.62),vec3(.97,.96,.90),lit),cloud*.86);
            vec2 cp=d.xz/(y+.30)*vec2(.55,1.9)+vec2(uSceneTime*.0021,uSceneTime*.0009);
            float cirrus=smoothstep(.55,.80,fbm(cp))*smoothstep(.22,.58,y);
            color=mix(color,vec3(.96,.95,.92),cirrus*.42);
            color=mix(color,vec3(.749,.769,.671),1.-smoothstep(-.03,.16,d.y));
            color+=vec3(.14,.087,.025)*pow(max(dot(d,normalize(vec3(-.65,.29,-.69))),0.),9.);`}
            gl_FragColor=vec4(color,1.);}`;
    const sky=new T.Mesh(new T.SphereGeometry(560,36,20),new T.ShaderMaterial({
        side:T.BackSide,depthWrite:false,uniforms:{...weather,uDrift:cloudOffset,uSceneTime:sceneTime,uInk:inkSky},
        vertexShader:`varying vec3 dir;
          void main(){dir=position;vec4 clip=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=clip.xyww;}`,
        fragmentShader:SKY_FRAGMENT
    }));
    // Opaque scenery fills depth first. Only the remaining sky pixels need the cloud shader.
    sky.renderOrder=1000;sky.frustumCulled=false;scene.add(sky);
    const sun=new T.DirectionalLight(0xffddb0,2.85);
    sun.position.set(-61,68,-30);sun.castShadow=true;
    Object.assign(sun.shadow.camera,{left:-68,right:68,top:68,bottom:-68,near:1,far:210});
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.mapSize.setScalar(Math.min(preset.shadowSize,renderer.capabilities.maxTextureSize));
    sun.shadow.normalBias=.025;sun.shadow.bias=-.00018;
    const fill=new T.DirectionalLight(0xd6e3ec,.80);fill.position.set(3,8,10);
    const hemisphere=new T.HemisphereLight(0xffeed2,0x979375,1.52);
    scene.add(sun,sun.target,fill,hemisphere);
    function setDaylight(){
        const palette=daylightFor(board.id);
        daylight=PAINT&&board.id!=='yanxi'?palette:null;
        weather.uSunDir.value.set(...palette.direction).normalize();
        weather.uBank.value.set(palette.scale,palette.stretch,palette.cover);
        for(const [name,hex] of [['uHorizon',palette.horizon],['uZenith',palette.zenith],
            ['uCloudTop',palette.cloud],['uShadowCloud',palette.shade]]){
            weather[name].value.setHex(hex).convertLinearToSRGB();
        }
        sun.color.setHex(daylight?.sun??0xffddb0);
        sun.intensity=daylight?3.2:2.85;
        hemisphere.color.setHex(daylight?.sky??0xffeed2);
        hemisphere.groundColor.setHex(daylight?.ground??0x979375);
        hemisphere.intensity=daylight?1.55:1.52;
    }
    setDaylight();
    let follow=true,magnification=1,scopeMotion=1,lastDraw=null,lastAim=null,shadowTime=-9;
    let trauma=0;
    const shakeTimes=new Map();
    const reducedMotion=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
    const syncPickups=makePickupView(scene,reducedMotion);
    const shadowCenter={x:Infinity,z:Infinity};
    let viewportHeight=1,approach=null;
    const trimDistance=()=>preset===qualityPresets.performance||
        (preset===qualityPresets.balanced&&resolution.scale<.84);
    function resize(){
        const w=canvas.clientWidth,h=canvas.clientHeight;
        if(!w||!h)return;
        viewportHeight=h;
        approach=null;
        camera.aspect=w/h;camera.updateProjectionMatrix();
        refreshBuffer();
        if(lastDraw){
            updateCamera(lastDraw,lastAim?.yaw??lastDraw.player.gun,lastAim?.pitch??lastDraw.player.pitch,lastDraw.time,lastAim?.showcase??null);
            for(const rig of units.values())if(rig.armorTag)sizeTag(rig.armorTag);
            renderer.render(scene,camera);
        }
    }
    new ResizeObserver(resize).observe(canvas);resize();
    function setQuality(key){
        const next=qualityPresets[qualityKey(key)];
        if(next===preset)return;
        preset=next;resolution.reset();
        const size=Math.min(preset.shadowSize,renderer.capabilities.maxTextureSize);
        sun.shadow.mapSize.setScalar(size);
        sun.shadow.map?.setSize(size,size);
        renderer.shadowMap.needsUpdate=true;
        refreshBuffer();
    }
    const prop=await tracker.parse('prop',propBuffer);
    let land=landScene;
    let styledMaterials=new Set();
    function makeBoardMap(board){
        const size=256,halfX=board.fieldBounds.x+2,halfZ=board.fieldBounds.z+2;
        const mapCanvas=document.createElement('canvas');
        mapCanvas.width=size;mapCanvas.height=size;
        const ctx=mapCanvas.getContext('2d'),img=ctx.createImageData(size,size),data=img.data;
        for(let iz=0;iz<size;iz++){
            const z=((iz+.5)/size*2-1)*halfZ;
            for(let ix=0;ix<size;ix++){
                const x=((ix+.5)/size*2-1)*halfX,k=(iz*size+ix)*4;
                data[k]=Math.round(T.MathUtils.clamp(board.roadCover(x,z),0,1)*255);
                data[k+1]=Math.round(T.MathUtils.clamp((board.terrainHeight(x,z)+.4)/2.55,0,1)*255);
                data[k+2]=Math.round(T.MathUtils.clamp(board.coverHeight(x,z)/3,0,1)*255);
                data[k+3]=255;
            }
        }
        // Reuse the board texture's alpha for a soft contact under each crown.
        for(const [x,z] of board.trees){
            const cx=(.5+.5*x/halfX)*size-.5,cz=(.5+.5*z/halfZ)*size-.5;
            const rx=3.7*size/(2*halfX),rz=3.7*size/(2*halfZ);
            for(let j=Math.max(0,Math.ceil(cz-rz));j<=cz+rz&&j<size;j++){
                for(let i=Math.max(0,Math.ceil(cx-rx));i<=cx+rx&&i<size;i++){
                    const strength=Math.max(0,1-((i-cx)/rx)**2-((j-cz)/rz)**2);
                    const alpha=(j*size+i)*4+3;
                    data[alpha]=Math.min(data[alpha],255-125*strength**2);
                }
            }
        }
        ctx.putImageData(img,0,0);
        const tex=new T.CanvasTexture(mapCanvas);
        tex.flipY=false;tex.colorSpace=T.NoColorSpace;tex.needsUpdate=true;
        // Refresh the baked ground contact shade only when cover changes.
        let previous=board,revision=0;
        function syncCover(current){
            if(previous===current&&revision===current.changes.length)return;
            const start=current===previous?revision:0;
            const zones=current===previous?current.changes.slice(start):[...previous.changes,...current.changes];
            for(const site of zones){
                const r=Math.hypot(site.halfX,site.halfZ)+4;
                const left=Math.max(0,Math.floor(((site.x-r)/halfX+1)*size/2));
                const top=Math.max(0,Math.floor(((site.z-r)/halfZ+1)*size/2));
                const right=Math.min(size,Math.ceil(((site.x+r)/halfX+1)*size/2));
                const bottom=Math.min(size,Math.ceil(((site.z+r)/halfZ+1)*size/2));
                for(let iz=top;iz<bottom;iz++)for(let ix=left;ix<right;ix++){
                    const x=((ix+.5)/size*2-1)*halfX,z=((iz+.5)/size*2-1)*halfZ;
                    data[(iz*size+ix)*4+2]=Math.round(T.MathUtils.clamp(current.coverHeight(x,z)/3,0,1)*255);
                }
            }
            previous=current;revision=current.changes.length;
            ctx.putImageData(img,0,0);
            tex.needsUpdate=true;
        }
        return {tex,half:new T.Vector2(halfX,halfZ),syncCover};
    }
    const boardMap=makeBoardMap(board);
    const uBoardMap={value:boardMap.tex},uBoardHalf={value:boardMap.half};
    const uPlaza={value:board.plaza?new T.Vector4(...board.plaza):new T.Vector4(0,0,0,0)};
    const uHasPlaza={value:board.plaza?1:0};
    const WORLD_FRAG_HEAD=`
        #define OC_PAINT ${PAINT?1:0}
        varying vec3 vOrchardPos;
        varying vec3 vOrchardNorm;
        uniform vec2 uCloudOffset;
        ${paintNoise}
        float ocTri(vec3 p,vec3 w,float s){return ocNoise(p.yz*s)*w.x+ocNoise(p.xz*s)*w.y+ocNoise(p.xy*s)*w.z;}
        // 把连续值压成 n 段软阶色块：段内保持不变，段间用 soft 宽度过渡。
        float ocSteps(float v,float n,float soft){
            float s=v*n,f=fract(s);
            return (floor(s)+smoothstep(0.5-soft,0.5+soft,f))/n;
        }
        // Slow moving cloud shadows. They only dim the direct sun, the sky fill stays.
        float ocCloudShade(vec2 p){
            vec2 q=(p-uCloudOffset)*0.011;
            float n=ocNoise(q)*0.62+ocNoise(q*2.3+vec2(5.2,1.7))*0.38;
            return mix(1.0,0.72,smoothstep(0.46,0.74,n));
        }`;
    // One shader hook per material: the direct light dimming is shared by every world material.
    function injectCloudShade(shader){
        if(shader.fragmentShader.includes('#include <lights_fragment_end>')){
            shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>',
                `#include <lights_fragment_end>
                {float ocCs=ocCloudShade(vOrchardPos.xz);reflectedLight.directDiffuse*=ocCs;reflectedLight.directSpecular*=ocCs;}`);
            return true;
        }
        return false;
    }
    // 环境材质的光照钩子。写实模式只做云影；手绘模式再把直射光压成三段软阶，
    // 暗部偏冷、亮部偏暖，并把高光压低。分段阈值用世界空间的笔触噪声扰动，
    // 明暗交界看起来像手涂而不是渐变。底色纹理和色相不参与分段，所以材质细节保持不变。
    function injectWorldLight(shader,{specular=.2}={}){
        if(!shader.fragmentShader.includes('#include <lights_fragment_end>'))return false;
        shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>',
            `#include <lights_fragment_end>
            {
                float ocCs=ocCloudShade(vOrchardPos.xz);
                reflectedLight.directDiffuse*=ocCs;reflectedLight.directSpecular*=ocCs;
                #if OC_PAINT
                {
                    float ocNear=1.0-smoothstep(46.0,130.0,length(vViewPosition));
                    float ocBrush=ocNoise(vOrchardPos.xz*0.85+vOrchardPos.y*0.6)+0.5*ocNoise(vOrchardPos.xz*2.3+vOrchardPos.y*1.7)-0.75;
                    float ocAlb=max(dot(diffuseColor.rgb,vec3(0.3333)),0.02);
                    float ocE=dot(reflectedLight.directDiffuse,vec3(0.3333))/ocAlb;
                    float ocE2=ocE+ocBrush*0.10*ocNear;
                    float ocS1=smoothstep(0.06,0.17,ocE2),ocS2=smoothstep(0.36,0.52,ocE2);
                    float ocQ=0.26*ocS1+(0.24+0.22*ocE)*ocS2;
                    reflectedLight.directDiffuse*=clamp(ocQ/max(ocE,0.001),0.0,3.0)*vec3(1.05,1.0,0.93);
                    // 暗部压深并偏冷，亮部保持原亮度。
                    reflectedLight.indirectDiffuse*=mix(vec3(0.74,0.80,0.96),vec3(1.0),ocS1);
                    // 斜向拉伸的笔触纹理：近处可见，远处淡出，避免闪烁。
                    vec2 ocSp=vec2(vOrchardPos.x*1.9+vOrchardPos.z*0.7,vOrchardPos.z*0.8-vOrchardPos.x*0.5);
                    float ocStroke=ocNoise(ocSp*1.3+vOrchardPos.y*1.1)+0.5*ocNoise(ocSp*3.3+vOrchardPos.y*2.9)-0.75;
                    float ocPaint=1.0+ocStroke*0.16*ocNear;
                    reflectedLight.directDiffuse*=ocPaint;reflectedLight.indirectDiffuse*=ocPaint;
                    reflectedLight.directSpecular*=${specular.toFixed(3)};
                    reflectedLight.indirectSpecular*=${(specular*1.4).toFixed(3)};
                }
                #endif
            }`);
        return true;
    }
    function injectWorldVert(src){
        return src
            .replace('#include <common>','#include <common>\nvarying vec3 vOrchardPos;\nvarying vec3 vOrchardNorm;')
            .replace('#include <project_vertex>',`#include <project_vertex>
                vec4 ocWPos=vec4(transformed,1.0);
                #ifdef USE_INSTANCING
                    ocWPos=instanceMatrix*ocWPos;
                #endif
                ocWPos=modelMatrix*ocWPos;
                vOrchardPos=ocWPos.xyz;
                vec3 ocWNorm=objectNormal;
                #ifdef USE_INSTANCING
                    ocWNorm=mat3(instanceMatrix)*ocWNorm;
                #endif
                vec3 ocWN=mat3(modelMatrix)*ocWNorm;
                vOrchardNorm=dot(ocWN,ocWN)>1e-6?normalize(ocWN):vec3(0.0,1.0,0.0);`);
    }
    function styleDestructionMaterial(mat,tag){
        mat.customProgramCacheKey=()=>'orchard-destruct-'+tag+(PAINT?'-paint':'-real');
        mat.onBeforeCompile=shader=>{
            shader.uniforms.uCloudOffset=cloudOffset;
            shader.vertexShader=injectWorldVert(shader.vertexShader);
            shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>\n${WORLD_FRAG_HEAD}`);
            injectWorldLight(shader,{specular:.14});
        };
        return mat;
    }
    const debrisView=makeDebrisView(scene,mat=>styleDestructionMaterial(mat,'debris'));
    const craters=makeCraters(scene,{terrainHeight:(x,z)=>board.terrainHeight(x,z),get plaza(){return board.plaza;}},{
        decorateMaterial:mat=>styleDestructionMaterial(mat,'crater')
    });
    function pigment(m){
        // The meadow is an open, double-sided surface. Its sunlit face receives shadows
        // but must not draw itself into the depth map at the same depth.
        m.shadowSide=T.BackSide;
        if(styledMaterials.has(m))return;
        styledMaterials.add(m);
        m.customProgramCacheKey=()=>'orchard-ground'+(PAINT?'-paint':'');
        m.onBeforeCompile=shader=>{
            shader.uniforms.uBoardMap=uBoardMap;shader.uniforms.uBoardHalf=uBoardHalf;
            shader.uniforms.uPlaza=uPlaza;shader.uniforms.uHasPlaza=uHasPlaza;
            shader.uniforms.uCloudOffset=cloudOffset;
            shader.vertexShader=injectWorldVert(shader.vertexShader);
            shader.fragmentShader=shader.fragmentShader
                .replace('#include <common>',`#include <common>
                    uniform sampler2D uBoardMap;
                    uniform vec2 uBoardHalf;
                    uniform vec4 uPlaza;
                    uniform float uHasPlaza;
                    ${WORLD_FRAG_HEAD}`)
                .replace('#include <color_fragment>',`#include <color_fragment>
                    float ocRoughShift=0.0;
                    {
                        vec2 p=vOrchardPos.xz;
                        float viewDist=length(vViewPosition);
                        #if OC_PAINT
                        // 手绘模式：细节只在近处保留，稍远就合并成色块。
                        float nearDetail=1.0-smoothstep(14.0,40.0,viewDist);
                        float microDetail=1.0-smoothstep(8.0,22.0,viewDist);
                        #else
                        float nearDetail=1.0-smoothstep(26.0,84.0,viewDist);
                        float microDetail=1.0-smoothstep(14.0,52.0,viewDist);
                        #endif
                        vec2 bEdge=abs(p)-uBoardHalf;
                        float inBoard=1.0-smoothstep(-2.0,0.5,max(bEdge.x,bEdge.y));
                        vec2 bUv=clamp((p+uBoardHalf)/(2.0*uBoardHalf),0.002,0.998);
                        float roadMask=texture2D(uBoardMap,bUv).r*inBoard;
                        vec2 pCenter=0.5*(uPlaza.xy+uPlaza.zw);
                        vec2 pHalf=0.5*(uPlaza.zw-uPlaza.xy);
                        vec2 pDelta=abs(p-pCenter)-pHalf;
                        float pDist=length(max(pDelta,vec2(0.0)))+min(max(pDelta.x,pDelta.y),0.0);
                        float plazaMask=uHasPlaza*(1.0-smoothstep(-0.35,0.70,pDist));
                        float roadOnly=clamp(roadMask*(1.0-plazaMask),0.0,1.0);
                        float fieldMask=clamp(1.0-max(roadMask,plazaMask),0.0,1.0);

                        // Multi-octave organic grass and clover variation on fields
                        float gMacro=ocNoise(p*0.13);
                        float gMid=ocNoise(p*0.42+vec2(11.3,5.7));
                        float gTuft=ocNoise(p*1.95+vec2(3.1,8.4));
                        float gClover=ocNoise(p*8.6+vec2(17.2,2.9));
                        float gBlade=ocNoise(p*19.5);
                        float fieldVal=0.78+0.14*gMacro+0.14*gMid+0.16*gTuft+(0.09*(gClover-0.5)+0.05*(gBlade-0.5))*nearDetail;
                        vec3 cloverTint=mix(vec3(0.91,1.04,0.90),vec3(1.08,1.01,0.86),gMacro*0.65+gMid*0.35);
                        float vergeDry=smoothstep(0.04,0.48,roadMask)*fieldMask;
                        vec3 fieldMul=cloverTint*fieldVal*mix(vec3(1.0),vec3(1.06,1.01,0.90),vergeDry*0.55);
                        float cloverSpot=smoothstep(0.84,0.96,gBlade)*smoothstep(0.55,0.85,gMid)*microDetail;
                        #if OC_PAINT
                        // 草地压成四阶色块：团块之间是软边，近处保留一点草叶级变化。
                        // 噪声值集中在中段，先拉开到满量程，色块才有明显的深浅。
                        float ocFv=clamp((0.50*gMacro+0.32*gMid+0.18*gTuft-0.28)/0.44,0.0,1.0);
                        float ocDab=ocSteps(ocFv,4.0,0.20);
                        float ocPatch=ocSteps(gMacro,3.0,0.25);
                        // 远处色块对比收窄，避免掠射角下噪声边缘出现波纹。
                        float ocDabAmt=mix(1.0,0.35,smoothstep(18.0,70.0,viewDist));
                        cloverTint=mix(vec3(0.84,1.01,0.82),vec3(1.14,1.04,0.78),mix(0.5,ocDab,ocDabAmt));
                        fieldMul=cloverTint*mix(1.0,mix(0.74,1.16,ocDab),ocDabAmt)*mix(0.88,1.06,ocPatch)*mix(vec3(1.0),vec3(1.06,1.01,0.90),vergeDry*0.55);
                        // Preserve small, broken brush marks in the foreground.
                        float detail=1.-smoothstep(.018,.088,length(fwidth(p)));
                        fieldMul*=1.+detail*(.27*(gClover-.5)+.15*(gBlade-.5));
                        cloverSpot=smoothstep(.73,.96,gClover)*detail;
                        #endif
                        fieldMul=mix(fieldMul,vec3(1.16,1.13,0.98),cloverSpot*0.22);

                        // Directional compacted earth & pebble road texture
                        vec2 ts=vec2(1.0/256.0);
                        float rXp=texture2D(uBoardMap,clamp(bUv+vec2(ts.x,0.0),0.002,0.998)).r;
                        float rXm=texture2D(uBoardMap,clamp(bUv-vec2(ts.x,0.0),0.002,0.998)).r;
                        float rZp=texture2D(uBoardMap,clamp(bUv+vec2(0.0,ts.y),0.002,0.998)).r;
                        float rZm=texture2D(uBoardMap,clamp(bUv-vec2(0.0,ts.y),0.002,0.998)).r;
                        vec2 rGrad=vec2(rXp-rXm,rZp-rZm);
                        float gLen=length(rGrad);
                        float dirConf=smoothstep(0.012,0.08,gLen);
                        vec2 across=gLen>0.001?rGrad/gLen:vec2(0.0,1.0);
                        vec2 along=vec2(-across.y,across.x);
                        vec2 rCoord=vec2(dot(p,along),dot(p,across));
                        float dirStreak=ocNoise(vec2(rCoord.x*0.45,rCoord.y*2.8));
                        float isoSoil=ocNoise(p*1.4+vec2(6.2,13.4));
                        float roadGrain=mix(isoSoil,dirStreak,dirConf*0.72);
                        float gravel=ocNoise(p*6.8+vec2(2.7,9.1));
                        float pebbles=ocNoise(p*18.5+vec2(14.1,3.3));
                        float rutBand=smoothstep(0.32,0.68,roadMask)*(1.0-smoothstep(0.84,0.99,roadMask));
                        #if OC_PAINT
                        // 土路改成沿路向的宽笔触：两阶色块，碎石只在近处留一点，整体压向深褐。
                        float ocStroke=ocSteps(mix(isoSoil,dirStreak,dirConf*0.85),2.0,0.20);
                        float roadVal=.94+.22*(ocStroke-.5)+.16*(gravel-.5)*nearDetail;
                        roadVal+=detail*(.16*(pebbles-.5)+.17*smoothstep(.78,.98,gravel));
                        vec3 roadMul=mix(vec3(0.84,0.76,0.66),vec3(0.64,0.57,0.49),rutBand*0.60)*roadVal;
                        #else
                        float roadVal=0.98+0.20*(roadGrain-0.5)+(0.14*(gravel-0.5)+0.08*(pebbles-0.5))*nearDetail;
                        vec3 roadMul=mix(vec3(1.02,1.00,0.96),vec3(0.87,0.84,0.79),rutBand*0.52)*roadVal;
                        float chalkPebble=smoothstep(0.75,0.93,pebbles)*microDetail;
                        roadMul=mix(roadMul,vec3(1.18,1.15,1.08),chalkPebble*0.28);
                        #endif

                        // Crisp Town Square cobblestone paver blocks with mortar grooves
                        vec2 cUv=p/vec2(0.38,0.24);
                        cUv+=0.045*vec2(ocNoise(p*0.5),ocNoise(p*0.5+vec2(19.3,7.1)));
                        float cRow=floor(cUv.y);
                        vec2 cCellPos=vec2(cUv.x+0.5*mod(cRow,2.0),cUv.y);
                        vec2 cId=floor(cCellPos);
                        vec2 cF=fract(cCellPos);
                        float ch1=ocHash(cId);
                        float ch2=ocHash(cId+vec2(37.1,17.3));
                        float aa=clamp(viewDist*0.0036,0.032,0.22);
                        float gx=smoothstep(0.035,0.035+aa,cF.x)*smoothstep(0.035,0.035+aa,1.0-cF.x);
                        float gy=smoothstep(0.055,0.055+aa*1.25,cF.y)*smoothstep(0.055,0.055+aa*1.25,1.0-cF.y);
                        float stoneMask=gx*gy;
                        float crown=clamp(16.0*cF.x*(1.0-cF.x)*cF.y*(1.0-cF.y),0.0,1.0);
                        float stoneGrit=0.93+0.14*ocNoise(p*13.5);
                        vec3 stoneTint=mix(vec3(0.88,0.87,0.84),vec3(1.10,1.06,0.98),ch1)
                            *mix(vec3(0.95,0.97,1.03),vec3(1.04,1.00,0.95),ch2)
                            *(0.94+0.10*sqrt(crown))*stoneGrit;
                        #if OC_PAINT
                        vec3 mortarTint=vec3(0.68,0.66,0.60);
                        #else
                        vec3 mortarTint=vec3(0.50,0.48,0.43);
                        #endif
                        vec3 cobbleNear=mix(mortarTint,stoneTint,stoneMask);
                        float borderBand=smoothstep(-0.78,-0.46,pDist)*(1.0-smoothstep(-0.08,0.25,pDist));
                        cobbleNear=mix(cobbleNear,vec3(1.06,1.03,0.97)*stoneGrit,borderBand*0.45);
                        float plazaMacro=0.99+0.16*(ocNoise(p*0.22+vec2(4.0,9.0))-0.5);
                        vec3 cobbleFar=vec3(0.93,0.92,0.89)*plazaMacro;
                        vec3 plazaMul=mix(cobbleFar,cobbleNear*plazaMacro,nearDetail);

                        diffuseColor.rgb*=fieldMul*fieldMask+roadMul*roadOnly+plazaMul*plazaMask;
                        #if OC_PAINT
                        {
                            // 草地整体往橄榄绿收：降一点饱和，暖黄偏移。
                            float ocL=dot(diffuseColor.rgb,vec3(0.299,0.587,0.114));
                            diffuseColor.rgb=mix(diffuseColor.rgb,ocL*vec3(1.03,1.02,0.80),0.20*fieldMask);
                        }
                        #endif
                        // Trodden bare ground beside masonry, yard walls and tree trunks.
                        vec2 cts=vec2(1.0/256.0);
                        vec4 contactMap=texture2D(uBoardMap,bUv);
                        diffuseColor.rgb*=mix(1.,contactMap.a,inBoard);
                        float c0=contactMap.b*inBoard;
                        float cXp=texture2D(uBoardMap,clamp(bUv+vec2(cts.x,0.0),0.002,0.998)).b*inBoard;
                        float cXm=texture2D(uBoardMap,clamp(bUv-vec2(cts.x,0.0),0.002,0.998)).b*inBoard;
                        float cZp=texture2D(uBoardMap,clamp(bUv+vec2(0.0,cts.y),0.002,0.998)).b*inBoard;
                        float cZm=texture2D(uBoardMap,clamp(bUv-vec2(0.0,cts.y),0.002,0.998)).b*inBoard;
                        float halo=(c0*2.0+cXp+cXm+cZp+cZm)/6.0;
                        float scuff=smoothstep(0.04,0.40,halo);
                        float grit=ocNoise(p*7.4+vec2(3.3,8.8));
                        vec3 scuffCol=mix(vec3(0.44,0.38,0.28),vec3(0.58,0.52,0.40),grit);
                        diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*scuffCol*2.0,scuff*0.46);
                        diffuseColor.rgb*=1.0-scuff*0.14;
                        float plazaRough=mix(0.09,-0.14,stoneMask)*nearDetail-0.06*(1.0-nearDetail);
                        float roadRough=-0.07*rutBand+0.05*(gravel-0.5)*nearDetail;
                        ocRoughShift=plazaRough*plazaMask+roadRough*roadOnly+scuff*0.10;
                    }`)
                .replace('#include <roughnessmap_fragment>',
                    '#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor+ocRoughShift,0.12,0.99);');
            injectWorldLight(shader,{specular:.15});
        };
    }
    const ARCH_BODIES={
        plaster:`
            float grain=ocTri(p,triW,5.4);
            float mottle=ocTri(p,triW,0.85);
            float streakA=ocNoise(vec2((p.x+p.z)*2.6,p.y*0.40));
            float streakB=ocNoise(vec2((p.x-p.z)*6.2,p.y*0.82));
            float rainStreak=wallSlope*smoothstep(0.45,0.88,streakA*0.65+streakB*0.35);
            float shade=1.0+0.14*(mottle-0.5)+0.12*(grain-0.5)*detailFade-0.12*rainStreak;
            vec3 tint=mix(vec3(0.96,0.97,0.99),vec3(1.04,1.01,0.95),mottle);
            diffuseColor.rgb*=tint*shade*groundAO*dampTint;
            ocRoughShift=0.09*(grain-0.5)*detailFade+0.05*rainStreak;`,
        stone:`
            float rowY=p.y/0.36;
            float rowId=floor(rowY);
            float rowF=fract(rowY);
            float hCoord=(p.z*triW.x+p.x*triW.z)/max(triW.x+triW.z,0.001)/0.68+0.5*mod(rowId,2.0);
            float colId=floor(hCoord);
            float colF=fract(hCoord);
            float aa=clamp(viewDist*0.0032,0.03,0.20);
            float jointY=smoothstep(0.035,0.035+aa,rowF)*smoothstep(0.035,0.035+aa,1.0-rowF);
            float jointX=smoothstep(0.025,0.025+aa,colF)*smoothstep(0.025,0.025+aa,1.0-colF);
            float ashlar=mix(1.0,jointX*jointY,wallSlope*detailFade);
            float blockH=ocHash(vec2(colId,rowId));
            float fine=ocTri(p,triW,6.2);
            float mottle=ocTri(p,triW,0.95);
            float rain=wallSlope*smoothstep(0.50,0.90,ocNoise(vec2((p.x+p.z)*2.9,p.y*0.45)));
            float shade=(1.0+0.14*(blockH-0.5)*wallSlope+0.12*(mottle-0.5)+0.11*(fine-0.5)*detailFade-0.09*rain)*mix(0.76,1.0,ashlar);
            vec3 tint=mix(vec3(0.95,0.97,1.01),vec3(1.05,1.01,0.94),blockH*0.5+mottle*0.5);
            diffuseColor.rgb*=tint*shade*groundAO*dampTint;
            ocRoughShift=0.10*(1.0-ashlar)+0.07*(fine-0.5)*detailFade;`,
        brick:`
            float rowY=p.y/0.092;
            float rowId=floor(rowY);
            float rowF=fract(rowY);
            float hCoord=(p.z*triW.x+p.x*triW.z)/max(triW.x+triW.z,0.001)/0.24+0.5*mod(rowId,2.0);
            float colId=floor(hCoord);
            float colF=fract(hCoord);
            float aa=clamp(viewDist*0.0045,0.04,0.25);
            float jY=smoothstep(0.06,0.06+aa,rowF)*smoothstep(0.06,0.06+aa,1.0-rowF);
            float jX=smoothstep(0.035,0.035+aa,colF)*smoothstep(0.035,0.035+aa,1.0-colF);
            float brickMask=mix(1.0,jX*jY,wallSlope*detailFade);
            float bh=ocHash(vec2(colId,rowId));
            float grain=ocTri(p,triW,7.5);
            float soot=wallSlope*smoothstep(0.52,0.92,ocNoise(vec2((p.x+p.z)*2.4,p.y*0.55)));
            vec3 brickCol=diffuseColor.rgb*mix(vec3(0.84,0.78,0.76),vec3(1.16,1.04,0.92),bh)*(1.0+0.10*(grain-0.5)*detailFade-0.11*soot);
            vec3 mortarCol=mix(diffuseColor.rgb*0.65,vec3(0.36,0.34,0.30),0.55);
            diffuseColor.rgb=mix(mortarCol,brickCol,brickMask)*groundAO*dampTint;
            ocRoughShift=0.08*(1.0-brickMask);`,
        terracotta:`
            float pitchMask=1.0-smoothstep(0.86,0.98,nAbs.y);
            float coursePos=p.y*4.3;
            float courseId=floor(coursePos);
            float courseF=fract(coursePos);
            float horiz=(p.z*triW.x+p.x*triW.z)/max(triW.x+triW.z,0.001)*4.6;
            float tileId=floor(horiz);
            float tileF=fract(horiz);
            float lipShadow=mix(0.74,1.05,smoothstep(0.0,0.28,courseF));
            float flute=0.93+0.12*sin(tileF*6.2831853);
            float th=ocHash(vec2(tileId,courseId));
            float moss=smoothstep(0.64,0.92,ocTri(p,triW,0.75));
            float courseDetail=mix(1.0,lipShadow*flute,detailFade*pitchMask*0.85);
            vec3 tileTint=mix(vec3(0.88,0.82,0.78),vec3(1.12,1.03,0.91),th);
            tileTint=mix(tileTint,vec3(0.76,0.84,0.66),moss*0.28);
            diffuseColor.rgb*=tileTint*courseDetail*groundAO;
            ocRoughShift=0.08*(1.0-smoothstep(0.0,0.30,courseF))*detailFade*pitchMask-0.04*(th-0.5);`,
        slate:`
            float pitchMask=1.0-smoothstep(0.86,0.98,nAbs.y);
            float coursePos=p.y*4.9;
            float courseId=floor(coursePos);
            float courseF=fract(coursePos);
            float horiz=(p.z*triW.x+p.x*triW.z)/max(triW.x+triW.z,0.001)*3.8+0.5*mod(courseId,2.0);
            float slateId=floor(horiz);
            float slateF=fract(horiz);
            float aa=clamp(viewDist*0.004,0.03,0.22);
            float seamX=smoothstep(0.025,0.025+aa,slateF)*smoothstep(0.025,0.025+aa,1.0-slateF);
            float lip=mix(0.72,1.06,smoothstep(0.0,0.22,courseF));
            float sh=ocHash(vec2(slateId,courseId));
            float lichen=smoothstep(0.72,0.95,ocTri(p,triW,1.2));
            float courseMul=mix(1.0,lip*mix(0.82,1.0,seamX),detailFade*pitchMask*0.9);
            vec3 slateTint=mix(vec3(0.84,0.87,0.93),vec3(1.13,1.11,1.06),sh);
            slateTint=mix(slateTint,vec3(0.86,0.92,0.78),lichen*0.24);
            diffuseColor.rgb*=slateTint*courseMul*groundAO;
            ocRoughShift=-0.07*smoothstep(0.25,0.9,courseF)*detailFade*pitchMask+0.09*lichen;`,
        timber:`
            float grainA=ocNoise(vec2(p.x*1.4+p.z*1.4,p.y*12.0));
            float grainB=ocNoise(vec2(p.y*1.6,(p.x+p.z)*11.5));
            float fibers=mix(grainB,grainA,wallSlope);
            float plank=fract((p.x+p.z)*3.4+p.y*3.4);
            float seam=smoothstep(0.03,0.09,plank)*smoothstep(0.03,0.09,1.0-plank);
            float fine=ocTri(p,triW,4.8);
            float shade=(1.0+0.22*(fibers-0.5)*detailFade+0.12*(fine-0.5))*mix(0.86,1.0,mix(1.0,seam,detailFade*0.65));
            vec3 woodTint=mix(vec3(0.92,0.88,0.83),vec3(1.08,1.02,0.93),fibers);
            diffuseColor.rgb*=woodTint*shade*groundAO*dampTint;
            ocRoughShift=0.08*(fibers-0.5)*detailFade;`,
        burlap:`
            float sack=ocTri(p,triW,1.35);
            float thread=0.5+0.5*sin((p.x+p.z)*120.0)*sin(p.y*120.0);
            float bagTone=0.88+0.20*(sack-0.5);
            vec3 burlapTint=mix(vec3(0.92,0.87,0.74),vec3(1.08,1.02,0.86),sack);
            float rowLine=1.0-smoothstep(0.03,0.09,abs(fract(p.y*3.1)-0.5));
            float low=1.0-smoothstep(0.55,1.30,p.y-groundY);
            diffuseColor.rgb*=burlapTint*bagTone*(0.90+0.18*thread*detailFade)*groundAO;
            diffuseColor.rgb*=1.0-rowLine*0.20*wallSlope;
            diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(0.74,0.70,0.60),low*0.45);
            ocRoughShift=0.10*(thread-0.5)*detailFade+0.05*(sack-0.5);`,
        awning:`
            float stripe=step(0.5,fract((p.x+p.z)*2.6));
            vec3 cloth=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.14,1.12,1.06),stripe);
            float fold=0.5+0.5*sin((p.x+p.z)*11.0+p.y*3.0);
            float low=1.0-smoothstep(0.60,1.90,p.y-groundY);
            diffuseColor.rgb=cloth*(0.90+0.16*fold*detailFade)*mix(0.86,1.0,low)*groundAO;
            diffuseColor.rgb*=1.0-0.16*detailFade*(1.0-fold);
            ocRoughShift=0.06*(fold-0.5);`,
        iron:`
            float grain=ocTri(p,triW,6.4);
            float pit=ocTri(p,triW,1.7);
            float rust=smoothstep(0.62,0.92,pit)*(0.30+0.60*detailFade);
            diffuseColor.rgb*=mix(vec3(1.0),vec3(1.22,0.80,0.52),rust)*(0.93+0.12*(grain-0.5));
            diffuseColor.rgb*=1.0-0.16*rust*detailFade;
            ocRoughShift=0.12*rust+0.05*(grain-0.5);`,
        rust:`
            float grain=ocTri(p,triW,5.2);
            float blotch=ocTri(p,triW,1.15);
            float rust=smoothstep(0.40,0.86,blotch);
            vec3 rustTint=mix(vec3(0.72,0.38,0.20),vec3(1.18,0.66,0.34),rust);
            diffuseColor.rgb*=rustTint*(0.92+0.16*(grain-0.5)*detailFade);
            diffuseColor.rgb*=1.0-0.18*detailFade*smoothstep(0.70,0.95,blotch);
            ocRoughShift=0.24*rust+0.06*(grain-0.5);`,
        paintedWood:`
            float plank=abs(fract((p.x+p.z)*2.2+p.y*2.2)-0.5);
            float seam=1.0-smoothstep(0.02,0.07,plank);
            float chip=smoothstep(0.62,0.88,ocTri(p,triW,2.6));
            float grain=ocNoise(vec2((p.x+p.z)*2.2,p.y*9.0));
            diffuseColor.rgb*=0.90+0.16*(grain-0.5)*detailFade;
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.46,0.38,0.30),chip*0.50*wallSlope);
            diffuseColor.rgb*=1.0-seam*0.26*detailFade;
            ocRoughShift=0.10*chip+0.05*(grain-0.5);`,
        signboard:`
            float grain=ocNoise(vec2((p.x+p.z)*1.8,p.y*7.5));
            float wear=smoothstep(0.56,0.90,ocTri(p,triW,2.2));
            diffuseColor.rgb*=0.92+0.18*(grain-0.5);
            diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*1.7+vec3(0.04),wear*0.45*detailFade);
            ocRoughShift=0.08*(grain-0.5);`,
        brass:`
            float patina=smoothstep(0.48,0.86,ocTri(p,triW,1.9));
            float polish=ocTri(p,triW,7.0);
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.34,0.44,0.30),patina*0.45);
            diffuseColor.rgb*=0.94+0.14*(polish-0.5);
            ocRoughShift=0.34*patina+0.05*(polish-0.5);`,
        glass:`
            float upness=clamp(ocN.y,0.0,1.0);
            vec3 skyRefl=mix(vec3(0.24,0.29,0.32),vec3(0.62,0.72,0.78),1.0-upness);
            float interior=ocTri(p,triW,1.1);
            float frame=1.0-smoothstep(0.035,0.075,abs(fract((p.x+p.z)*1.1)-0.5));
            diffuseColor.rgb=mix(diffuseColor.rgb,skyRefl,0.58);
            diffuseColor.rgb*=0.86+0.26*interior;
            diffuseColor.rgb*=1.0-frame*0.20*wallSlope;
            ocRoughShift=-0.40+0.05*(interior-0.5);`
    };
    function archKind(name){
        if(!name)return null;
        if(/^(Limewash|Chalk mortar)/i.test(name))return 'plaster';
        if(/^(Pale stone|Grey stone|Dark stone|Sidewalk|Curb|Cobble|Limestone|Stone)/i.test(name))return 'stone';
        if(/^(Old brick|Brick|Workshop red brick|Airfield rendered brick)/i.test(name))return 'brick';
        if(/^Terracotta/i.test(name))return 'terracotta';
        if(/^Slate (dark|blue|grey)/i.test(name))return 'slate';
        if(/^(Timber|Pale timber|Creosote|Weathered siding|Seasoned oak posts|Weathered packing boards)/i.test(name))return 'timber';
        if(/^Sandbag/i.test(name))return 'burlap';
        if(/^Awning/i.test(name))return 'awning';
        if(/^Rust steel/i.test(name))return 'rust';
        if(/^(Cast iron|Greased steel|Graphite|Insulated wire)/i.test(name))return 'iron';
        if(/^Shutter green/i.test(name))return 'paintedWood';
        if(/^Signboard/i.test(name))return 'signboard';
        if(/^Aged brass/i.test(name))return 'brass';
        if(/^(Periscope glass|Watch office glazing|Reflecting sky)/i.test(name))return 'glass';
        return null;
    }
    function archFinish(m,kind){
        if(styledMaterials.has(m))return;
        styledMaterials.add(m);
        m.customProgramCacheKey=()=>'orchard-arch-'+kind+(PAINT?'-paint':'');
        m.onBeforeCompile=shader=>{
            shader.uniforms.uBoardMap=uBoardMap;shader.uniforms.uBoardHalf=uBoardHalf;
            shader.uniforms.uCloudOffset=cloudOffset;
            shader.vertexShader=injectWorldVert(shader.vertexShader);
            shader.fragmentShader=shader.fragmentShader
                .replace('#include <common>',`#include <common>
                    uniform sampler2D uBoardMap;
                    uniform vec2 uBoardHalf;
                    ${WORLD_FRAG_HEAD}`)
                .replace('#include <color_fragment>',`#include <color_fragment>
                    float ocRoughShift=0.0;
                    {
                        vec3 p=vOrchardPos;
                        vec3 ocN=dot(vOrchardNorm,vOrchardNorm)>1e-6?normalize(vOrchardNorm):vec3(0.0,1.0,0.0);
                        vec3 nAbs=abs(ocN);
                        vec3 triW=pow(nAbs,vec3(4.0));
                        triW/=max(triW.x+triW.y+triW.z,0.0001);
                        float viewDist=length(vViewPosition);
                        #if OC_PAINT
                        // 手绘模式：砖缝、灰缝、木纹只在近处保留，远处房屋退成平涂色块。
                        float detailFade=1.0-smoothstep(12.0,34.0,viewDist);
                        #else
                        float detailFade=1.0-smoothstep(24.0,86.0,viewDist);
                        #endif
                        vec2 bEdge=abs(p.xz)-uBoardHalf;
                        float inBoard=1.0-smoothstep(-2.0,0.5,max(bEdge.x,bEdge.y));
                        vec2 bUv=clamp((p.xz+uBoardHalf)/(2.0*uBoardHalf),0.002,0.998);
                        float groundY=texture2D(uBoardMap,bUv).g*2.55-0.4;
                        float hAbove=max(0.0,p.y-groundY);
                        float wallSlope=1.0-smoothstep(0.55,0.92,nAbs.y);
                        float contact=inBoard*(1.0-smoothstep(0.0,0.95,hAbove));
                        float groundAO=1.0-contact*mix(0.05,0.27,wallSlope);
                        vec3 dampTint=mix(vec3(1.0),vec3(0.93,0.95,0.87),contact*wallSlope*0.45);
                        vec3 ocBase=diffuseColor.rgb;
                        ${ARCH_BODIES[kind]}
                        ${kind==='plaster'?`
                            // Chipped render reveals courses of the old wall. Reuse the
                            // limewash grain and streaks to keep chips tied to the plaster.
                            vec2 q=vec2(p.x+p.z,p.y)*vec2(2.32,4.8);
                            vec2 pixel=fwidth(q);
                            q.x+=.5*mod(floor(q.y),2.);
                            vec2 edge=.5-abs(fract(q)-.5);
                            vec2 mortar=smoothstep(vec2(.032)-pixel,vec2(.032)+pixel,edge);
                            float cut=smoothstep(.62,.68,mottle*.48+streakA*.28+grain*.24+.11*contact);
                            float worn=cut*wallSlope*detailFade*(1.-smoothstep(.25,.8,max(pixel.x,pixel.y)));
                            vec3 under=vec3(.73,.54,.43)*(.71+.56*ocHash(floor(q)));
                            diffuseColor.rgb*=mix(vec3(1.),mix(vec3(.43,.39,.36),under,mortar.x*mortar.y),worn);
                        `:''}
                        ${kind==='stone'?`
                            float bevel=(smoothstep(.07,.24,rowF)-smoothstep(.78,.98,rowF));
                            diffuseColor.rgb*=1.+wallSlope*detailFade*(.19*(blockH-.5)+.18*(bevel-.56)-.19*rain);
                        `:''}
                        #if OC_PAINT
                        {
                            // 保留底色，再叠一层竖向雨痕笔触。
                            diffuseColor.rgb=mix(ocBase,diffuseColor.rgb,.87);
                            float ocStreak=ocNoise(vec2((p.x+p.z)*1.7,p.y*0.30));
                            diffuseColor.rgb*=mix(0.90,1.05,ocSteps(ocStreak,2.0,0.22))*groundAO;
                        }
                        #endif
                    }`)
                .replace('#include <roughnessmap_fragment>',
                    '#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor+ocRoughShift,0.12,0.99);');
            injectWorldLight(shader,{specular:kind==='glass'?1:.2});
        };
    }
    function waterFinish(m,canal){
        if(styledMaterials.has(m))return;
        styledMaterials.add(m);
        m.roughness=.12;m.metalness=.15;
        m.customProgramCacheKey=()=>'orchard-water'+(PAINT?'-paint':'')+(canal?'-canal':'');
        m.onBeforeCompile=shader=>{
            shader.uniforms.uTime=waterTime;
            shader.uniforms.uCloudOffset=cloudOffset;
            if(canal){
                // The canal strip has two rows of vertices 42 m apart. Interpolating
                // distance across the strip follows all bends of the actual embankment.
                // Extend the far row under the meadow to close its 30 cm gap to the water.
                shader.vertexShader='varying float vAcross;\n'+shader.vertexShader.replace('#include <project_vertex>',
                    `#include <project_vertex>
                    float farSide=step(134.-.075*abs(vOrchardPos.x-50.),-vOrchardPos.z);
                    vAcross=50.*farSide;
                    vOrchardPos.z-=8.*farSide;
                    mvPosition=viewMatrix*vec4(vOrchardPos,1.);
                    gl_Position=projectionMatrix*mvPosition;`);
                shader.fragmentShader='varying float vAcross;\n'+shader.fragmentShader;
            }
            shader.vertexShader=injectWorldVert(shader.vertexShader);
            shader.fragmentShader=shader.fragmentShader
                .replace('#include <common>',`#include <common>\nuniform float uTime;\n${WORLD_FRAG_HEAD}`)
                .replace('#include <color_fragment>',`#include <color_fragment>
                    float ocRoughShift=0.0;
                    {
                        vec2 wp=vOrchardPos.xz;
                        ${canal?`
                        // Long wavelets travel down the canal. Fade out scales finer
                        // than a pixel, especially in the low driving view.
                        float footprint=length(fwidth(wp));
                        float broad=1.-smoothstep(.12,.82,footprint);
                        float fine=1.-smoothstep(.035,.25,footprint);
                        float r1=mix(.5,ocNoise(vec2(.72*wp.x-.19*uTime,1.4*wp.y+.32*uTime)),broad);
                        float r2=mix(.5,ocNoise(vec2(2.3*wp.x-.42*uTime,5.6*wp.y+.63*uTime+r1)),fine);
                        float ripple=.61*r1+.39*r2;
                        #if OC_PAINT
                        ripple=mix(ripple,ocSteps(ripple,4.,.22),.55);
                        #endif
                        vec3 eye=normalize(cameraPosition-vOrchardPos);
                        float sky=pow(1.-clamp(eye.y+.23*(ripple-.5),0.,1.),3.);
                        vec3 lightTint=vec3(.31,.58,.78);
                        vec3 water=diffuseColor.rgb*vec3(.92,.68,.94)*(.52+.96*ripple);
                        water=mix(water,lightTint,.015+.43*sky);

                        // The opposite row of houses in quayside.py is spaced 10.3 m
                        // apart. A soft, broken reflection needs no second scene pass.
                        float reach=max(0.,46.-vAcross)/max(.08,eye.z);
                        float facade=(wp.x-eye.x*reach+170.+2.7*(ripple-.5))/10.3;
                        float bay=abs(fract(facade+.5)-.5);
                        float roof=9.+3.*ocHash(vec2(floor(facade+.5),.7))-5.*bay;
                        float height=eye.y*reach+2.4*(r2-.5);
                        float shadow=(1.-smoothstep(roof-1.,roof+1.,height))*smoothstep(.14,.45,eye.z)
                            *(1.-smoothstep(.37,.65,bay))*(1.-smoothstep(14.,16.,abs(facade-15.)));
                        float windows=1.-smoothstep(.06,.21,abs(fract(3.45*bay+.5)-.5));
                        water=mix(water,vec3(.057,.090,.130)*(.65+ripple-.38*windows),.52*shadow*(.3+.7*broad));
                        // Follow the fixed moored lighter as well as both banks.
                        vec2 hull=abs(vec2(wp.x-19.,wp.y+125.2+.08*(wp.x-19.)));
                        float edge=min(min(vAcross-.70,42.-vAcross),length(max(hull-vec2(14.,0.),0.))-3.);
                        edge+=.36*(r1-.5);
                        water*=.43+.57*smoothstep(-.2,2.8,edge);
                        float lace=(1.-smoothstep(.07,.43,abs(edge-.24)))*smoothstep(.35,.72,r2);
                        float glint=smoothstep(.70,.88,ripple);
                        diffuseColor.rgb=water+lightTint*(.30*lace+.38*glint);
                        ocRoughShift=.07*(.58-ripple);
                        `:`
                        #if OC_PAINT
                        // 手绘水面：波纹放大放慢，压成三阶色带，高光斑减少。
                        float r1=ocNoise(wp*1.6+vec2(uTime*0.22,-uTime*0.18));
                        float r2=ocNoise(wp*3.4+vec2(-uTime*0.26,uTime*0.20));
                        float ripple=ocSteps(0.55*r1+0.45*r2,3.0,0.14);
                        float glint=smoothstep(0.74,0.90,0.55*r1+0.45*r2);
                        diffuseColor.rgb*=mix(vec3(0.90,0.97,1.03),vec3(1.08,1.12,1.14),ripple);
                        diffuseColor.rgb+=vec3(0.05,0.06,0.07)*glint;
                        ocRoughShift=0.05*(0.5-ripple);
                        #else
                        float r1=ocNoise(wp*3.2+vec2(uTime*0.35,-uTime*0.28));
                        float r2=ocNoise(wp*6.8+vec2(-uTime*0.42,uTime*0.31));
                        float ripple=0.55*r1+0.45*r2;
                        float glint=smoothstep(0.66,0.92,ripple);
                        diffuseColor.rgb*=mix(vec3(0.88,0.96,1.02),vec3(1.12,1.16,1.18),ripple);
                        diffuseColor.rgb+=vec3(0.07,0.09,0.10)*glint;
                        ocRoughShift=0.07*(0.5-ripple);
                        #endif
                        `}
                    }`)
                .replace('#include <roughnessmap_fragment>',
                    '#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor+ocRoughShift,0.06,0.35);');
            injectWorldLight(shader,{specular:1});
        };
    }
    // Foliage sway. Leaves share one glTF material across trees, hedges, shrubs and grass,
    // so each kind gets its own styled clone.
    const FOLIAGE={
        canopy:{pattern:/^(Leaf|Twig|Cypress )/,amp:.12,ref:4.6,freq:1.1},
        shrub:{pattern:/^(Leaf|Twig)/,amp:.04,ref:1.1,freq:1.4},
        hedge:{pattern:/^(Leaf|Twig)/,amp:.03,ref:.9,freq:1.6},
        grass:{pattern:/^(Leaf olive|Straw|Grass|Dry seed)$/,amp:.05,ref:.45,freq:2.6}
    };
    // glTF node names arrive sanitized (spaces become underscores), so every test accepts both forms.
    const FOLIAGE_NODES=[
        {test:/^(?:Field|Windbreak)[ _]apple/i,kind:'canopy'},
        {test:/^Inner[ _]canopy/i,kind:'canopy'},
        {test:/^GEO-Station[ _]poplars/i,kind:'canopy'},
        {test:/^Hawthorn[ _]Shrub/i,kind:'shrub'},
        {test:/^GEO-Hawthorn[ _]hedges/i,kind:'hedge'},
        {test:/^GEO-Station[ _]hedgerows/i,kind:'hedge'},
        {test:/^Verge[ _]grasses/i,kind:'grass'}
    ];
    const foliageCache=new Map();
    function foliageFinish(source,kind){
        const cfg=FOLIAGE[kind];
        const mat=source.clone();
        mat.customProgramCacheKey=()=>'orchard-foliage-'+kind+(PAINT?'-paint':'');
        mat.onBeforeCompile=shader=>{
            shader.uniforms.uSceneTime=sceneTime;
            shader.uniforms.uSwayAmp={value:cfg.amp*(source.name==='Twig'?.5:1)};
            shader.uniforms.uSwayRef={value:cfg.ref};
            shader.uniforms.uSwayFreq={value:cfg.freq};
            shader.vertexShader='uniform float uSceneTime;uniform float uSwayAmp;uniform float uSwayRef;uniform float uSwayFreq;\n'+
                shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
                {
                    mat4 ocModel=modelMatrix;
                    #ifdef USE_INSTANCING
                        ocModel=ocModel*instanceMatrix;
                    #endif
                    vec3 ocM0=ocModel[0].xyz,ocM1=ocModel[1].xyz,ocM2=ocModel[2].xyz;
                    float ocScale=max(dot(ocM0,ocM0),1e-4);
                    vec3 ocWp=(ocModel*vec4(transformed,1.0)).xyz;
                    float ocPhase=ocWp.x*0.37+ocWp.z*0.23;
                    float ocH=clamp(transformed.y/max(uSwayRef,0.05),0.0,1.0);
                    float ocGust=0.55+0.45*sin(uSceneTime*0.33+ocPhase*0.11)*sin(uSceneTime*0.19+ocPhase*0.07+1.3);
                    float ocSway=sin(uSceneTime*uSwayFreq+ocPhase+transformed.y*0.55)*0.62+sin(uSceneTime*uSwayFreq*1.71+ocPhase*1.6)*0.38;
                    vec3 ocWorld=vec3(${WIND.x.toFixed(3)},0.0,${WIND.z.toFixed(3)})*(uSwayAmp*ocH*ocH*ocGust*(0.35+ocSway));
                    transformed+=(ocWorld*mat3(ocM0,ocM1,ocM2))/ocScale;
                }`);
            if(PAINT){
                shader.uniforms.uCloudOffset=cloudOffset;
                shader.vertexShader=injectWorldVert(shader.vertexShader);
                shader.fragmentShader=shader.fragmentShader
                    .replace('#include <common>',`#include <common>\n${WORLD_FRAG_HEAD}`)
                    .replace('#include <color_fragment>',`#include <color_fragment>
                    {
                        float ocL=dot(diffuseColor.rgb,vec3(0.299,0.587,0.114));
                        diffuseColor.rgb=mix(ocL*vec3(0.98,1.05,0.84),diffuseColor.rgb,0.64);
                        ${kind==='canopy'?`
                        vec2 bough=vOrchardPos.xz+vOrchardPos.y*vec2(.66,-.81);
                        float lightPatch=ocNoise(bough*1.4)+.42*ocNoise(bough*3.75);
                        float leaf=smoothstep(.57,.8,lightPatch);
                        vec3 dapple=mix(vec3(.65,.74,.78),vec3(1.31,1.18,.94),leaf);
                        diffuseColor.rgb*=mix(vec3(1.),dapple,1.-smoothstep(28.,92.,length(vViewPosition)));
                        `:''}
                    }`);
                injectWorldLight(shader,{specular:.12});
            }
        };
        mat.needsUpdate=true;
        return mat;
    }
    function foliageKindOf(o){
        // The plant group can sit several levels above the mesh, so the whole chain is checked.
        let node=o;
        while(node&&node!==land.scene){
            for(const entry of FOLIAGE_NODES)if(entry.test.test(node.name))return entry.kind;
            node=node.parent;
        }
        return null;
    }
    function urbanFinish(material,paving){
        if(styledMaterials.has(material))return;
        styledMaterials.add(material);
        const street=material.name==='Quay cobbles';
        material.customProgramCacheKey=()=>street?'quayside-road':paving?'quayside-setts':'quayside-cel';
        material.onBeforeCompile=shader=>{
            shader.vertexShader=injectWorldVert(shader.vertexShader);
            shader.fragmentShader=shader.fragmentShader.replace('#include <common>',
                `#include <common>
${WORLD_FRAG_HEAD}`);
            if(paving){
                shader.uniforms.uBoardMap=uBoardMap;
                shader.uniforms.uBoardHalf=uBoardHalf;
                shader.fragmentShader=shader.fragmentShader.replace('#include <common>',
                    '#include <common>\nuniform sampler2D uBoardMap;\nuniform vec2 uBoardHalf;');
                shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',
                    `#include <color_fragment>
                    vec2 streetPos=vOrchardPos.xz;
                    // Long courses follow the bend of the waterfront. Randomised row
                    // offsets and bevels read as individual stones at driving height.
                    float alongQuay=1.-smoothstep(13.,39.,abs(streetPos.y+107.));
                    streetPos.y+=alongQuay*(.13*streetPos.x+3.*sin(streetPos.x*.047));
                    vec2 sett=streetPos*vec2(2.8,4.7);
                    sett+=.13*vec2(ocNoise(streetPos*3.2),ocNoise(streetPos*3.2+18.));
                    vec2 aa=max(fwidth(sett),vec2(.015));
                    sett.x+=.5*mod(floor(sett.y),2.)+.29*ocHash(vec2(floor(sett.y),.7));
                    vec2 edge=min(fract(sett),1.0-fract(sett));
                    vec2 fill=smoothstep(vec2(.022)-aa,vec2(.022)+aa,edge);
                    float nearSetts=(1.0-smoothstep(14.0,62.0,length(vViewPosition)))
                        *(1.0-smoothstep(.28,.90,max(aa.x,aa.y)));
                    float grain=ocHash(floor(sett));
                    vec3 stone=mix(vec3(.69,.71,.78),vec3(1.22,1.12,.96),grain);
                    vec2 facets=smoothstep(vec2(.01)-aa,vec2(.24)+aa,fract(sett))
                               -smoothstep(vec2(.70)-aa,vec2(.98)+aa,fract(sett));
                    float bevel=.82+.19*facets.y+.09*facets.x;
                    diffuseColor.rgb*=mix(vec3(1.),mix(vec3(.54,.52,.49),stone*bevel,fill.x*fill.y),nearSetts);
                    diffuseColor.rgb*=.94+.09*ocNoise(vOrchardPos.xz*.16);
                    ${street?`
                    vec2 boardUV=clamp(.5+.5*vOrchardPos.xz/uBoardHalf,0.,1.);
                    vec3 masks=texture2D(uBoardMap,boardUV).rba;
                    float dust=ocNoise(vOrchardPos.xz*.36)+.5*ocNoise(vOrchardPos.xz*.09);
                    float lane=smoothstep(.02,.92,masks.x+.16*(dust-.70));
                    vec3 earth=mix(vec3(.63,.58,.51),vec3(.74,.76,.59),smoothstep(.48,1.02,dust));
                    diffuseColor.rgb*=mix(earth,vec3(1.09,1.09,1.12),lane);
                    diffuseColor.rgb*=(1.-.30*masks.y)*masks.z;
                    `:''}`);
            }
            if(!paving){
                shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',
                    `#include <color_fragment>
                    vec3 quayN=abs(normalize(vOrchardNorm));
                    vec3 faceDir=normalize(vOrchardNorm);
                    vec2 alongWall=normalize(vec2(-faceDir.z,faceDir.x)+vec2(.00001));
                    vec2 wallUv=vec2(dot(vOrchardPos.xz,alongWall),vOrchardPos.y);
                    float vertical=1.0-smoothstep(.18,.60,quayN.y);
                    float paintTag=1.;
                    #ifdef USE_COLOR_ALPHA
                    paintTag=vColor.a;
                    #endif
                    float plaster=1.-smoothstep(.02,.045,abs(paintTag-.50));
                    float limestone=1.-smoothstep(.02,.04,abs(paintTag-.42));
                    float brick=1.-smoothstep(.02,.045,abs(paintTag-.60));
                    float ashlar=1.-smoothstep(.02,.045,abs(paintTag-.70));
                    float leaf=1.-smoothstep(.02,.045,abs(paintTag-.80));
                    float timberMask=1.-smoothstep(.02,.045,abs(paintTag-.90));
                    vec2 joint=(wallUv+.026*vec2(ocNoise(wallUv*2.1),ocNoise(wallUv*1.9+11.)))*mix(vec2(1.65,2.8),vec2(3.15,5.2),brick);
                    vec2 aa=max(fwidth(joint),vec2(.012));
                    joint.x+=mod(floor(joint.y),2.0)*.5;
                    vec2 e=min(fract(joint),1.0-fract(joint));
                    vec2 surfaces=smoothstep(vec2(.035)-aa,vec2(.035)+aa,e);
                    float closeUp=1.0-smoothstep(21.0,78.0,length(vViewPosition));
                    float jointDetail=1.0-smoothstep(.28,.90,max(aa.x,aa.y));
                    float masonry=vertical*closeUp*max(ashlar,brick)*jointDetail;
                    diffuseColor.rgb*=mix(1.0,.85+.14*ocHash(floor(joint)),masonry);
                    diffuseColor.rgb*=mix(1.0,.68+.32*surfaces.x*surfaces.y,masonry);
                    float weather=ocNoise(wallUv*vec2(.8,.21));
                    float soot=smoothstep(.37,.68,weather+.13*ocNoise(wallUv*3.0));
                    diffuseColor.rgb*=1.0-.32*vertical*soot*(.35+.65*closeUp);
                    float damp=1.-smoothstep(.1,2.8,vOrchardPos.y+.65*weather);
                    diffuseColor.rgb*=1.-damp*vertical*.26;
                    float flake=ocNoise(wallUv*1.5)*.59+ocNoise(wallUv*5.1)*.21+.20*weather;
                    float bare=smoothstep(.63,.68,flake+damp*.075)*plaster*vertical;
                    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.77,.62,.55)*
                        mix(.93,.60+.40*surfaces.x*surfaces.y,jointDetail),bare);
                    float limeGrain=.48*ocNoise(wallUv*3.)+.32*ocNoise(wallUv*9.)+.20*ocNoise(wallUv*22.);
                    float chipping=smoothstep(.59,.71,.54*weather+.46*limeGrain);
                    diffuseColor.rgb*=mix(vec3(1.),mix(vec3(1.13,1.13,1.16),vec3(.88,.81,.76),chipping)
                        *(.91+.17*limeGrain),limestone*vertical);
                    float pen=ocNoise(wallUv*vec2(6.5,.47));
                    diffuseColor.rgb*=1.+timberMask*closeUp*(pen-.5)*.60;
                    vec2 canopyUV=vOrchardPos.xz+vOrchardPos.y*vec2(.43,.61);
                    float dapples=ocNoise(canopyUV*2.4)+.35*ocNoise(canopyUV*6.1);
                    diffuseColor.rgb*=mix(vec3(1.),mix(vec3(.71,.79,.71),vec3(1.16,1.13,1.),smoothstep(.53,.66,dapples)),leaf*closeUp);
                    diffuseColor.rgb*=mix(vec3(1.),mix(vec3(.83,.85,.89),vec3(1.12,1.07,.96),weather),vertical*max(plaster,masonry));
                    float slate=smoothstep(.005,.050,diffuseColor.b-diffuseColor.r)*smoothstep(.32,.64,quayN.y);
                    vec2 tileUv=wallUv*vec2(2.1,4.2);
                    vec2 tileAA=max(fwidth(tileUv),vec2(.01));
                    tileUv.x+=.5*mod(floor(tileUv.y),2.);
                    vec2 tileEdge=min(fract(tileUv),1.-fract(tileUv));
                    vec2 tile=smoothstep(vec2(.035)-tileAA,vec2(.035)+tileAA,tileEdge);
                    float tileDetail=1.0-smoothstep(.28,.90,max(tileAA.x,tileAA.y));
                    diffuseColor.rgb*=mix(1.,(.66+.34*tile.x*tile.y)*(.80+.34*ocHash(floor(tileUv))),slate*closeUp*tileDetail);`);
            }
            shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>',
                `#include <lights_fragment_end>
                float lightLevel=dot(reflectedLight.directDiffuse,vec3(.3333))
                    /max(.006,dot(diffuseColor.rgb,vec3(.3333)));
                float band=.20*smoothstep(.04,.22,lightLevel)+.57*smoothstep(.23,.71,lightLevel);
                reflectedLight.directDiffuse*=band/max(lightLevel,.001);
                reflectedLight.indirectDiffuse*=mix(vec3(.51,.62,.77),vec3(.89),smoothstep(.08,.16,lightLevel));
                float facing=abs(dot(normal,normalize(vViewPosition)));
                float ink=(1.0-smoothstep(.06,.17,facing))*(1.0-smoothstep(20.0,64.0,length(vViewPosition)));
                reflectedLight.indirectDiffuse*=1.0-.38*ink;
                reflectedLight.directSpecular*=.08;
                ${!paving?`
                // Sunlight filters through thin linden blades even when their underside faces us.
                float linden=1.-smoothstep(.02,.042,abs(paintTag-.32));
                reflectedLight.indirectDiffuse+=linden*diffuseColor.rgb*vec3(.36,.41,.23);
                `:''}`);
        };
    }
    function paintedTurf(material){
        material.customProgramCacheKey=()=>'airfield-turf';
        material.onBeforeCompile=shader=>{
            shader.vertexShader=injectWorldVert(shader.vertexShader);
            shader.uniforms.uCloudOffset=cloudOffset;
            shader.uniforms.uBoardMap=uBoardMap;
            shader.uniforms.uBoardHalf=uBoardHalf;
            shader.fragmentShader=shader.fragmentShader.replace('#include <common>',
                `#include <common>
                uniform sampler2D uBoardMap;
                uniform vec2 uBoardHalf;
${WORLD_FRAG_HEAD}`).replace('#include <color_fragment>',
                `#include <color_fragment>
                vec2 p=vOrchardPos.xz;
                vec2 fieldUv=.5+.5*p/uBoardHalf;
                float inside=1.-smoothstep(.482,.5,max(abs(fieldUv.x-.5),abs(fieldUv.y-.5)));
                vec4 field=texture2D(uBoardMap,clamp(fieldUv,.002,.998));
                float grass=smoothstep(-.015,.035,diffuseColor.g-diffuseColor.r);
                vec2 stubble=vec2(p.x+.34*p.y,p.y)*mix(vec2(9.),vec2(5.,18.),grass);
                float pixel=max(fwidth(stubble.x),fwidth(stubble.y));
                float grain=(ocNoise(stubble)-.5)*(1.-smoothstep(.20,.75,pixel));
                float clumps=ocNoise(p*1.7)-.5;
                float broken=ocNoise(p*.45+clumps*.17);
                float chips=smoothstep(.69,.91,ocNoise(p*4.6))*(1.-smoothstep(.07,.21,length(fwidth(p))));
                diffuseColor.rgb*=1.+.36*grain+.17*clumps+.24*(broken-.5)+.26*chips;
                diffuseColor.rgb*=mix(1.,field.a*(1.-.23*field.b),inside);
                // Rolling furrows in the cut turf, scuffed arcs of pale gravel
                // and narrow worn wheel paths along the grass strip.
                float strip=(1.-smoothstep(16.,18.,abs(p.y)))*(1.-smoothstep(147.,151.,abs(p.x)));
                float ruts=abs(abs(p.y+1.15*sin(p.x*.024))-4.7);
                float rubber=(1.-smoothstep(.13,.59,ruts))*strip;
                float cut=sin(p.y*.69813)*strip;
                float skid=abs(length(p-vec2(-154.,43.))-21.+clumps*.12);
                float arc=(1.-smoothstep(.12,.41,abs(skid-.86)))*(1.-grass);
                diffuseColor.rgb*=1.+cut*.072-(.12+.24*broken)*(rubber+.65*arc);
                diffuseColor.rgb*=mix(vec3(.89,.85,.79),vec3(.92,1.,.91),grass);
                `);
            injectWorldLight(shader,{specular:.12});
        };
    }
    function brokenBoards(prop,gate){
        const chip=new T.Object3D();
        const material=new T.MeshStandardMaterial({color:0x987f59,roughness:.96});
        const boardShape=new T.CylinderGeometry(Math.SQRT1_2,Math.SQRT1_2,1,4,1,false,Math.PI/4);
        const pile=new T.InstancedMesh(boardShape,material,4);
        for(const [i,[x,z,yaw]] of [[-.5,.6,-.32],[.6,.4,.48],[-.3,-.65,-.7],[.55,-.5,.22]].entries()){
            chip.position.set(x*gate.halfX,.045+i*.025,z*gate.halfZ*2);
            chip.rotation.y=yaw;
            chip.scale.set(gate.halfX*1.65,.065,.22);
            chip.updateMatrix();
            pile.setMatrixAt(i,chip.matrix);
        }
        pile.position.copy(prop.position);pile.quaternion.copy(prop.quaternion);
        pile.castShadow=pile.receiveShadow=true;
        pile.visible=false;
        prop.parent.add(pile);
        return pile;
    }
    const dustKind=material=>material==='brick'?'brick':'earth';
    function styleLand(root,board){
        const props=[];
        foliageCache.clear();
        styledMaterials=new Set();
        if(board.id==='yanxi'){
            finishYanxi(root,waterTime);
        }else root.traverse(o=>{
            if(o.userData.gateId)props.push({prop:o,height:o.position.y,
                rotation:o.quaternion.clone(),scale:o.scale.clone(),lastPhase:-1});
            if(!o.isMesh)return;
            o.castShadow=!o.userData.fineDetail && !/gravel|grasses|folded|impressed|poppies|pastures|windbreaks|water/i.test(o.name);
            o.receiveShadow=true;
            const kind=foliageKindOf(o);
            const list=[].concat(o.material);
            let replaced=false;
            for(let i=0;i<list.length;i++){
                const m=list[i];
                if(m.map)m.map.anisotropy=4;
                if(m.name==='Harbour granite'){
                    const filtering=Math.min(8,renderer.capabilities.getMaxAnisotropy());
                    if(m.map)m.map.anisotropy=filtering;
                    if(m.normalMap)m.normalMap.anisotropy=filtering;
                }
                if(m.name==='Shop window glass')o.castShadow=false;
                if(m.name==='Quayside painted stone'){m.transparent=false;m.depthWrite=true;}
                if(PAINT && (m.name==='Quayside painted stone'||m.name.startsWith('Quay ')))urbanFinish(m,m.name.startsWith('Quay '));
                else if(m.name==='Airfield turf')paintedTurf(m);
                else if(/Far meadow|^Meadow$/.test(m.name))pigment(m);
                else if(/water/i.test(m.name))waterFinish(m,board.id==='quayside');
                else {
                    const arch=archKind(m.name);
                    if(arch)archFinish(m,arch);
                    else if(kind&&FOLIAGE[kind].pattern.test(m.name)){
                        const key=kind+'|'+m.uuid;
                        let styled=foliageCache.get(key);
                        if(!styled){styled=foliageFinish(m,kind);foliageCache.set(key,styled);}
                        list[i]=styled;replaced=true;
                    }
                }
            }
            if(replaced)o.material=Array.isArray(o.material)?list:list[0];
        });
        for(const item of props){
            if(item.prop.userData.woodKind==='crate'){
                const gate=board.gates.find(g=>g.id===item.prop.userData.gateId);
                item.boards=brokenBoards(item.prop,gate);
            }
        }
        dressSkirmish(root,board);
        const damage=bindTownDestruction(root,board,false,{
            decorateMaterial:mat=>styleDestructionMaterial(mat,'rubble'),
            onChunkImpact:hit=>{
                if(!preset.secondaryDust||particles.length>=MAX_PARTICLES||!lastDraw)return;
                const time=lastDraw.time;
                for(let i=0;i<3;i++){
                    if(particles.length>=MAX_PARTICLES)break;
                    const a=i*2.1+hit.x*.7;
                    spawnParticle(dustKind(hit.material),Math.floor(time*17)+i,{
                        birth:time,life:.85+i*.18,x:hit.x+Math.cos(a)*.45,z:hit.z+Math.sin(a)*.45,y:hit.y,
                        dx:Math.cos(a)*1.4,dz:Math.sin(a)*1.4,rise:.55+.25*i,radius:1.15+.35*i,
                        strength:.34,hot:false,ground:true,spin:.4*(i-1)
                    });
                }
            }
        });
        batchStaticLand(root,damage.bindInstance);
        root.userData.updateDetail=detailCulling(root);
        root.userData.animateLand=landMotion(root,board);
        return {props,damage};
    }
    let {props:breakableProps,damage:townDamage}=styleLand(land.scene,board);
    scene.add(land.scene);
    // Procedural scenery: a verge of grass tufts and a treeline that closes the horizon.
    // Both are generated here, so the page still loads without a single extra request.
    function swayMaterial(mat,key,cfg){
        mat.customProgramCacheKey=()=>key+(PAINT?'-paint':'');
        mat.onBeforeCompile=shader=>{
            shader.uniforms.uSceneTime=sceneTime;
            shader.vertexShader=`uniform float uSceneTime;attribute float aBase;varying float vSway;\n`+
                shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
                {
                    float ocH=clamp((transformed.y-aBase)/${cfg.ref.toFixed(3)},0.0,1.0);
                    vec3 ocWp=(modelMatrix*vec4(transformed,1.0)).xyz;
                    float ocPhase=ocWp.x*0.37+ocWp.z*0.23;
                    float ocGust=0.55+0.45*sin(uSceneTime*0.33+ocPhase*0.11)*sin(uSceneTime*0.19+ocPhase*0.07+1.3);
                    float ocSway=sin(uSceneTime*${cfg.freq.toFixed(3)}+ocPhase+transformed.y*0.55)*0.62+sin(uSceneTime*${(cfg.freq*1.71).toFixed(3)}+ocPhase*1.6)*0.38;
                    vSway=ocH;
                    transformed.xz+=vec2(${WIND.x.toFixed(3)},${WIND.z.toFixed(3)})*(${cfg.amp.toFixed(3)}*ocH*ocH*ocGust*(0.35+ocSway));
                }`);
            shader.fragmentShader=`varying float vSway;\n`+shader.fragmentShader
                .replace('#include <color_fragment>',`#include <color_fragment>
                ${PAINT?`
                {
                    // 草叶和远树线的自下而上渐变压成三阶，再叠一层叶簇色块，打散几何棱面。
                    float ocT=ocSteps(vSway,3.0,0.18);
                    diffuseColor.rgb*=mix(${(cfg.shadeLow*.86).toFixed(3)},${(cfg.shadeHigh*1.08).toFixed(3)},ocT);
                    float ocClump=ocNoise(vec2(vOrchardPos.x+vOrchardPos.z,vOrchardPos.y*1.3)*1.25);
                    diffuseColor.rgb*=mix(0.80,1.18,ocSteps(ocClump,3.0,0.20));
                }`:`
                diffuseColor.rgb*=mix(${cfg.shadeLow.toFixed(3)},${cfg.shadeHigh.toFixed(3)},vSway);`}`);
            if(PAINT){
                shader.uniforms.uCloudOffset=cloudOffset;
                shader.vertexShader=injectWorldVert(shader.vertexShader);
                shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>\n${WORLD_FRAG_HEAD}`);
                injectWorldLight(shader,{specular:.1});
            }
        };
        mat.needsUpdate=true;
        return mat;
    }
    function grassTexture(){
        const size=96;
        const canvas=document.createElement('canvas');
        canvas.width=canvas.height=size;
        const ctx=canvas.getContext('2d');
        ctx.clearRect(0,0,size,size);
        const rnd=lcg(4242);
        for(let i=0;i<20;i++){
            const spread=rnd()*2-1;
            const baseX=size*(.5+spread*.25);
            const tipX=baseX+spread*size*.20+(rnd()-.5)*10;
            const tipY=4+Math.abs(spread)*25+rnd()*24;
            const half=1.0+rnd()*1.9;
            const grad=ctx.createLinearGradient(0,size,0,tipY);
            grad.addColorStop(0,'rgba(98,116,56,1)');
            grad.addColorStop(.55,'rgba(136,152,76,1)');
            grad.addColorStop(1,'rgba(178,178,110,1)');
            ctx.fillStyle=grad;
            ctx.beginPath();
            ctx.moveTo(baseX-half,size);
            ctx.quadraticCurveTo(baseX-half*.45,size*.55,tipX,tipY);
            ctx.quadraticCurveTo(baseX+half*.45,size*.55,baseX+half,size);
            ctx.closePath();
            ctx.fill();
        }
        const texture=new T.CanvasTexture(canvas);
        texture.colorSpace=T.SRGBColorSpace;
        texture.needsUpdate=true;
        return texture;
    }
    function addScenery(group,board){
        if(board.urban || board.id==='airfield')return; // These maps supply their own vegetation.
        const tufts=scatterGrass(1337,1400,board);
        const grassMaterial=swayMaterial(new T.MeshStandardMaterial({
            map:grassTexture(),vertexColors:true,alphaTest:.4,alphaToCoverage:true,side:T.DoubleSide,
            roughness:.95,metalness:0,emissive:0x252915}),
            'orchard-grass-v2',{amp:.20,ref:.55,freq:2.4,shadeLow:.88,shadeHigh:1.04});
        const grass=new T.Mesh(buildGrassGeometry(T,tufts),grassMaterial);
        grass.castShadow=false;grass.receiveShadow=true;
        group.add(grass);
        const trees=treelinePlan(20240504,190,board);
        const treeMaterial=swayMaterial(new T.MeshStandardMaterial({
            // 手绘模式下远树线用平滑着色：明暗由光照分段给出，不再是低多边形的硬棱面。
            vertexColors:true,roughness:.94,metalness:0,flatShading:!PAINT}),
            'orchard-treeline-v1',{amp:.26,ref:6.0,freq:.85,shadeLow:.74,shadeHigh:1.04});
        const treeline=new T.Mesh(buildTreelineGeometry(T,trees,{paint:PAINT,smooth:PAINT}),treeMaterial);
        treeline.castShadow=false;treeline.receiveShadow=false;
        group.add(treeline);
    }
    let scenery=new T.Group();
    addScenery(scenery,board);
    scene.add(scenery);
    const prototypes={},labelHeights={},tankPromises=new Map();
    // The tank models land after the landscape, so the rigs are installed later and the
    // scene runs without vehicles until they arrive.
    // Burnt materials drop the custom vehicle program and compile an alpha-hash
    // standard shader. Compile those variants while the model is installed
    // instead of hitching when the first hull takes damage mid-battle.
    const charredPreviews=new WeakMap(),charredTint=new T.Color(0x3b3430);
    function charredPreviewMaterial(mat){
        let copy=charredPreviews.get(mat);
        if(!copy){
            copy=mat.clone();
            copy.color.lerp(charredTint,.76);copy.metalness=.12;copy.roughness=.91;copy.alphaHash=true;
            charredPreviews.set(mat,copy);
        }
        return copy;
    }
    const warmGeometry=new T.BufferGeometry();
    warmGeometry.setAttribute('position',new T.BufferAttribute(new Float32Array([0,0,0,1,0,0,0,1,0]),3));
    warmGeometry.setAttribute('normal',new T.BufferAttribute(new Float32Array([0,0,1,0,0,1,0,0,1]),3));
    warmGeometry.setAttribute('uv',new T.BufferAttribute(new Float32Array([0,0,1,0,0,1]),2));
    const beltWarmInfo={uTrackTravel:{value:0},uBeltToBody:{value:new T.Matrix4()},uBeltPitch:{value:.1},
        uBeltBounds:{value:new T.Vector4(-1,-1,1,1)},uBeltZ:{value:new T.Vector2(0,1)},uBeltStyle:{value:0}};
    // Collect every material variant a rig can wear (paint, wear and burnt
    // finish) so the driver links their programs while the model loads. The
    // async compile polls KHR_parallel_shader_compile; a plain compile leaves
    // the first in-battle use to wait ~40 ms for the link to finish.
    function warmTankPrograms(root,type){
        const sample=new T.Group();
        const add=(geometry,material)=>{
            if(!material)return;
            const part=new T.Mesh(geometry,material);
            part.frustumCulled=false;
            sample.add(part);
        };
        root.traverse(mesh=>{
            if(!mesh.isMesh || mesh.userData.scar)return;
            const materials=Array.isArray(mesh.material)?mesh.material:[mesh.material];
            for(const material of materials){
                if(!material)continue;
                add(mesh.geometry,charredPreviewMaterial(material));
                if(mesh.morphTargetInfluences?.length){
                    add(mesh.geometry,enhanceBeltMaterial(material,beltWarmInfo));
                    continue;
                }
                const base=vehicleMaterial(material);
                const painted=paintedMaterial(base,type,'allies');
                const wear=wornFinish(painted,1);
                add(mesh.geometry,wear);
                if(wear!==painted)add(mesh.geometry,painted);
                add(mesh.geometry,charredPreviewMaterial(wear));
            }
        });
        if(!sample.children.length)return Promise.resolve();
        return renderer.compileAsync(sample,camera,scene).then(()=>{warmSamples.push(sample);});
    }
    const warmSamples=[];
    // KHR_parallel_shader_compile reports a program ready before three first reads
    // its uniforms; that first read can still stall ANGLE for 10-40 ms on Metal.
    // Drawing the warm samples once with the real scene resolves that cost while
    // the loading overlay is up instead of on the first live frame.
    function warmRender(sample){
        if(!sample)return;
        sample.traverse(o=>{
            o.visible=true;
            if(!(o.isMesh||o.isSprite||o.isPoints||o.isLine))return;
            o.frustumCulled=false;
            if(o.isSprite)o.scale.setScalar(.001);
        });
        sample.position.set(0,-400,0);
        scene.add(sample);
        try{renderer.render(scene,camera);}
        finally{scene.remove(sample);sample.position.set(0,0,0);}
    }
    function warmCollected(){
        if(!warmSamples.length)return;
        const group=new T.Group();
        for(const sample of warmSamples)group.add(sample);
        warmSamples.length=0;
        warmRender(group);
    }
    async function installTank(gltf,type){
        const expectedRig=vehicles[type]?.rig;
        let installed=null;
        gltf.scene.traverse(o=>{
            if(!o.userData.unitId)return;
            prototypes[o.userData.unitId]=o;
            labelHeights[o.userData.unitId]=new T.Box3().setFromObject(o).max.y+.28;
            installed??=o;
        });
        if(expectedRig && !prototypes[expectedRig])throw Error('Missing vehicle '+expectedRig);
        if(installed)await warmTankPrograms(installed,type);
    }
    function hasTank(type){
        const spec=vehicles[type];
        return Boolean(spec && prototypes[spec.rig]);
    }
    async function ensureTanks(types){
        const missing=[...new Set(types)].filter(t=>vehicles[t] && !prototypes[vehicles[t].rig]);
        if(!missing.length)return;
        for(const t of missing){
            if(tankPromises.has(t))continue;
            const file=tankFile(t);
            const bgLoader=new T.GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
            const p=bgLoader.loadAsync(assets[file]??'runtime/bocage/'+file)
                .then(gltf=>installTank(gltf,t))
                .catch(err=>{tankPromises.delete(t);throw err;});
            tankPromises.set(t,p);
        }
        await Promise.all(missing.map(t=>tankPromises.get(t)));
        warmCollected();
    }
    const units=new Map(),shells=new Map(),particles=[];
    // Enemy rigs stay hidden throughout the tour. Upload their textures in
    // separate frames so they don't all reach the GPU on the first live tick.
    function* prepareTankTextures(){
        const textures=new Set(),materials=new Set();
        for(const {vehicle} of units.values())vehicle.traverse(o=>{
            if(o.isMesh)for(const m of [].concat(o.material))materials.add(m);
        });
        for(const m of materials)for(const value of Object.values(m)){
            if(!value?.isTexture||textures.has(value))continue;
            textures.add(value);
            renderer.initTexture(value);
            yield;
        }
    }
    const MAX_PARTICLES=480;
    const smokeBatch=makeSmokeBatch(scene,camera,MAX_PARTICLES);
    function spawnParticle(type,seed,opts){
        if(particles.length>=MAX_PARTICLES)return null;
        opts.type=type;opts.seed=seed;
        particles.push(opts);
        return opts;
    }
    const armorMaterials=new Map();
    function armorLabel(v){
        const {hp,maxHp,friendly}=v,text=hp+'/'+maxHp,key=v.type+text+friendly;
        if(armorMaterials.has(key))return armorMaterials.get(key);
        const face=document.createElement('canvas');
        face.width=174;face.height=48;
        const pen=face.getContext('2d');
        pen.fillStyle='rgba(25,34,31,.91)';pen.fillRect(1,1,172,45);
        pen.fillStyle='#65534b';pen.fillRect(9,33,155,7);
        pen.fillStyle=friendly?'#98deba':'#ffa181';pen.fillRect(9,33,155*hp/maxHp,7);
        pen.fillStyle='#232b25';
        for(let i=1;i<maxHp;i++)pen.fillRect(9+155*i/maxHp-1,33,2,7);
        pen.fillStyle='#fff4d8';pen.font='bold 22px sans-serif';pen.fillText(vehicles[v.type].tag,9,25);
        pen.font='bold 22px monospace';pen.textAlign='right';pen.fillText(text,164,25);
        const map=new T.CanvasTexture(face);map.colorSpace=T.SRGBColorSpace;
        const material=new T.SpriteMaterial({map,transparent:true,depthWrite:false,sizeAttenuation:false,toneMapped:false,fog:false});
        armorMaterials.set(key,material);
        return material;
    }
    function sizeTag(tag){
        const scale=2*Math.tan(camera.fov*Math.PI/360)/viewportHeight;
        tag.scale.set(70*scale,20*scale,1);
    }
    const tracer=new T.CylinderGeometry(.056,.009,1.48,10);
    const bulletMats=[0xffdc85,0xffa15b].map(color=>new T.MeshBasicMaterial({
        color,transparent:true,opacity:.80,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false}));
    const skipTrail=new T.MeshBasicMaterial({color:0xfff4c9,transparent:true,opacity:.94,
        blending:T.AdditiveBlending,depthWrite:false,toneMapped:false});
    const tankFire=makeTankFire(scene,reducedMotion);
    const impacts=makeImpacts(scene,land.scene,{use3DCraters:true,reducedMotion}),trackEffects=makeTrackEffects(scene,T,board),flightUp=new T.Vector3(0,1,0),flightDir=new T.Vector3();
    const ruinSmokeSlot=new Map();
    let lastFrameTime=null;
    const flashLamp=new T.PointLight(0xffbc79,0,14,2);scene.add(flashLamp);
    const brickGeo=new T.CylinderGeometry(1,1,1,4);
    const stacks=[],brickMaterial=new T.MeshStandardMaterial({roughness:.94});
    if(PAINT){
        // 可破坏砖垛也走手绘光照，和建筑保持同一套明暗。
        brickMaterial.customProgramCacheKey=()=>'orchard-brick-paint';
        brickMaterial.onBeforeCompile=shader=>{
            shader.uniforms.uCloudOffset=cloudOffset;
            shader.vertexShader=injectWorldVert(shader.vertexShader);
            shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>\n${WORLD_FRAG_HEAD}`);
            injectWorldLight(shader,{specular:.15});
        };
    }
    const block=new T.Object3D(),missing=new T.Matrix4().makeScale(0,0,0);
    function updateCover(s){
        for(const item of breakableProps){
            const {prop,rotation,scale,height,boards}=item;
            const broken=s.brokenGates?.[prop.userData.gateId];
            const phase=broken?Math.min(1,Math.max(0,(s.time-broken.time)/.4)):0;
            const direction=broken?.direction??1;
            if(phase===item.lastPhase && direction===item.lastDirection)continue;
            item.lastPhase=phase;item.lastDirection=direction;
            const fall=phase*(2-phase);
            prop.quaternion.copy(rotation);
            if(boards){
                prop.scale.set(scale.x*(1+.14*fall),scale.y*(1-.90*fall),scale.z*(1+.2*fall));
                boards.visible=phase>0;
                boards.scale.setScalar(fall);
            }else if(prop.userData.woodKind==='fence'){
                prop.rotateX(direction*Math.PI*.5*fall);
            }else{
                prop.rotateY(-direction*Math.PI*.5*fall);
                prop.position.y=height-1.04*phase*phase;
            }
            renderer.shadowMap.needsUpdate=true;
        }
        for(const [i,b] of s.bricks.entries()){
            if(!stacks[i]){
                const stack=new T.InstancedMesh(brickGeo,brickMaterial,50);
                stack.userData.rows=[];
                for(let row=0;row<5;row++)for(let j=0;j<5;j++)for(let k=0;k<2;k++){
                    const n=row*10+j*2+k;
                    block.rotation.y=Math.PI/4;block.scale.set(.315,.245,.30);
                    block.position.set((j-2)*.449+(row%2)*.10,.128+row*.255,(k-.5)*.434);block.updateMatrix();
                    stack.userData.rows[n]=block.matrix.clone();
                    stack.setColorAt(n,new T.Color([0x9e6956,0x97725e,0xad8067][(row+j+k)%3]));
                }
                stack.castShadow=stack.receiveShadow=true;stacks.push(stack);scene.add(stack);
            }
            const stack=stacks[i];
            if(stack.position.x!==b.x||stack.position.z!==b.z||stack.userData.hp===undefined){
                stack.position.set(b.x,board.terrainHeight(b.x,b.z),b.z);
                renderer.shadowMap.needsUpdate=true;
            }
            stack.visible=b.hp>0;
            if(stack.userData.hp===b.hp)continue;
            stack.userData.hp=b.hp;
            stack.userData.rows.forEach((matrix,n)=>stack.setMatrixAt(n,b.hp===1 && n>=30?missing:matrix));
            stack.instanceMatrix.needsUpdate=true;renderer.shadowMap.needsUpdate=true;
        }
        for(let i=s.bricks.length;i<stacks.length;i++){
            if(stacks[i].visible)renderer.shadowMap.needsUpdate=true;
            stacks[i].visible=false;stacks[i].userData.hp=undefined;
        }
    }
    // Two broad reflection lobes keep the paint legible in shadow. Reuse the
    // sky colours across every vehicle, including cached liveries and damage.
    const skyTint={value:new T.Color()},horizonTint={value:new T.Color()};
    const wetPaint={value:0},dustLoad={value:1};
    function vehicleLight(){
        skyTint.value.setHex(daylight?.sky??0xb7d4ff);
        horizonTint.value.setHex(daylight?.horizon??0xffe1af);
    }
    const filtering=Math.min(4,renderer.capabilities.getMaxAnisotropy());
    const vehicleCache=new WeakMap();
    function vehicleMaterial(source){
        if(vehicleCache.has(source))return vehicleCache.get(source);
        const mat=source.clone();
        for(const map of [mat.map,mat.normalMap])if(map)map.anisotropy=filtering;
        mat.customProgramCacheKey=()=>'orchard-vehicle-v3';
        mat.onBeforeCompile=shader=>{
            shader.uniforms.uSkyTint=skyTint;
            shader.uniforms.uHorizonTint=horizonTint;
            shader.uniforms.uWetPaint=wetPaint;
            shader.uniforms.uDustLoad=dustLoad;
            shader.uniforms.uCloudOffset=cloudOffset;
            shader.uniforms.uBoardMap=uBoardMap;
            shader.uniforms.uBoardHalf=uBoardHalf;
            shader.vertexShader='varying vec2 vDustUv;\n'+injectWorldVert(shader.vertexShader)
                .replace('#include <uv_vertex>', '#include <uv_vertex>\nvDustUv=uv;');
            shader.fragmentShader=shader.fragmentShader
                .replace('#include <common>',`#include <common>
                    varying vec2 vDustUv;
                    uniform vec3 uSkyTint,uHorizonTint;
                    uniform float uWetPaint,uDustLoad;
                    uniform sampler2D uBoardMap;
                    uniform vec2 uBoardHalf;
                    ${WORLD_FRAG_HEAD}`);
            vehicleFinish(shader,`
                        vec2 bEdge=abs(p.xz)-uBoardHalf;
                        float inBoard=1.0-smoothstep(-2.0,0.5,max(bEdge.x,bEdge.y));
                        vec2 bUv=clamp((p.xz+uBoardHalf)/(2.0*uBoardHalf),0.002,0.998);
                        float groundY=texture2D(uBoardMap,bUv).g*2.55-0.4;
            `);
            injectCloudShade(shader);
        };
        mat.needsUpdate=true;
        vehicleCache.set(source,mat);
        return mat;
    }
    // Submit all surface variants together, including parts outside the current camera.
    const compiledTanks=new Set();
    // Contact occlusion from the hull, independent of the directional shadow's texel size.
    // Rigs share one soft footprint texture and plane. The rig's four-corner terrain pose
    // tilts the footprint with the road while the suspended body can recoil above it.
    const contactPlane=new T.PlaneGeometry(1,1).rotateX(-Math.PI/2);
    function makeContactMap(){
        const face=document.createElement('canvas');
        face.width=128;face.height=96;
        const ctx=face.getContext('2d'),image=ctx.createImageData(face.width,face.height);
        for(let y=0;y<face.height;y++)for(let x=0;x<face.width;x++){
            const u=Math.abs((x+.5)*2/face.width-1),v=Math.abs((y+.5)*2/face.height-1);
            const edge=Math.hypot(Math.max(0,u-.54)/.46,Math.max(0,v-.43)/.57);
            const fade=1-T.MathUtils.smoothstep(edge,0,1);
            image.data[(y*face.width+x)*4+3]=Math.round(160*fade);
        }
        ctx.putImageData(image,0,0);
        return new T.CanvasTexture(face);
    }
    const contactMap=makeContactMap();
    function model(v,s){
        const spec=vehicles[v.type],prototype=prototypes[spec.rig];
        if(!prototype)return null;
        const group=new T.Group(),vehicle=prototype.clone(true);
        vehicle.position.set(0,-.018,0);vehicle.rotation.set(0,0,0);vehicle.scale.setScalar(1);
        const rig={group,vehicle,wheels:[],belts:[],dustTracks:[],panels:[],startAngle:v.angle};
        const beltMeshes=new Set();
        vehicle.traverse(o=>{
            if(o.userData.turretId)rig.turret=o;
            if(o.userData.slide)rig.slide=o;
            if(o.userData.radioWhip)rig.antenna=o;
            if(o.userData.suspensionId)rig.body=o;
            if(o.userData.shoePitch){
                const offset=o.userData.trackOffset;
                rig.dustTracks.push({offset,distance:offset>0?.36:.19,sequence:0});
                o.traverse(part=>{
                    if(part.morphTargetInfluences?.length){
                        rig.belts.push({part,pitch:o.userData.shoePitch,offset:o.userData.trackOffset});
                        beltMeshes.add(part);
                    }
                });
            }
            if(o.userData.rollingRadius)rig.wheels.push(o);
            if(!o.isMesh)return;
            o.castShadow=true;o.receiveShadow=true;
            if(beltMeshes.has(o))return;
            const base=Array.isArray(o.material)?o.material.map(vehicleMaterial):vehicleMaterial(o.material);
            rig.panels.push({mesh:o,base});
        });
        syncVehiclePaint(rig,v,s.roster);
        rig.pivot=bindGunPivot(rig.slide,spec);
        rig.turretHome={pos:rig.turret.position.clone(),rot:rig.turret.rotation.clone(),order:rig.turret.rotation.order};
        group.add(vehicle);
        enhanceTankRig(rig,v,spec,T);
        rig.footprint=trackFootprint(rig);
        rig.wheelLod=buildWheelLod(rig,prototype);
        if(preset!==qualityPresets.high)rig.detailParts=prepareVehicleDetail(rig);
        const ringRadius=Math.max(.42,spec.halfWidth*.54);
        const turretRing=new T.Group();
        turretRing.position.copy(rig.turretHome.pos);
        const ringHole=new T.Mesh(
            new T.CylinderGeometry(ringRadius*.9,ringRadius*.84,.16,14),
            new T.MeshStandardMaterial({color:0x151210,roughness:.96,metalness:.15})
        );
        ringHole.position.y=-.05;
        const ringCollar=new T.Mesh(
            new T.TorusGeometry(ringRadius*.93,.062,6,14).rotateX(Math.PI/2),
            new T.MeshStandardMaterial({color:0x362f29,roughness:.88,metalness:.42})
        );
        ringCollar.position.y=.02;
        turretRing.add(ringHole,ringCollar);
        turretRing.visible=false;
        (rig.turret.parent??rig.body).add(turretRing);
        rig.turretRing=turretRing;
        // Only these generated fittings and cloned materials belong to this
        // instance. The GLB, its textures and the contact plane remain shared.
        rig.owned=new Set([ringHole.geometry,ringHole.material,ringCollar.geometry,ringCollar.material]);
        const fittings=[...(rig.headlights??[])];
        if(rig.antennaTip)fittings.push(rig.antenna);
        for(const root of fittings)root.traverse(mesh=>{
            if(mesh.isMesh){rig.owned.add(mesh.geometry);rig.owned.add(mesh.material);}
        });
        for(const {part} of rig.belts)for(const m of [].concat(part.material))rig.owned.add(m);
        rig.contact=new T.Mesh(contactPlane,new T.MeshBasicMaterial({
            map:contactMap,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,
        }));
        rig.contact.scale.set((spec.halfLength+.85)*2,1,(spec.halfWidth+.76)*2);
        rig.contact.position.y=.045;
        rig.contact.renderOrder=-1;
        group.add(rig.contact);
        rig.armorTag=new T.Sprite(armorLabel(v));
        rig.armorTag.position.y=Math.max(spec.top+.64,labelHeights[spec.rig]);
        rig.armorTag.visible=!v.player;
        group.add(rig.armorTag);
        if(!compiledTanks.has(v.type)){
            renderer.compile(group,camera,scene);
            compiledTanks.add(v.type);
        }
        scene.add(group);units.set(v.id,rig);return rig;
    }
    function prepareWreck(rig){
        const copies=new Map(),char=new T.Color(0x3b3430);
        const burn=mat=>{
            if(!copies.has(mat)){
                const m=mat.clone();m.color.lerp(char,.76);m.metalness=.12;m.roughness=.91;
                m.alphaHash=true;copies.set(mat,m);
            }
            return copies.get(mat);
        };
        rig.wreckSurfaces=[];
        rig.vehicle.traverse(mesh=>{
            if(!mesh.isMesh || mesh.userData.scar)return;
            const material=Array.isArray(mesh.material)?mesh.material.map(burn):burn(mesh.material);
            rig.wreckSurfaces.push([mesh,material]);
        });
        rig.charred=[...copies.values()];
    }
    function sampleTracks(s,dt){
        const allies=s.allies??(s.ally?[s.ally]:[]);
        const liveBoard=boardOf(s),surface=trackSurface(liveBoard);
        for(const v of [s.player,...allies,...s.enemies]){
            if(v.hp<=0 || (lastAim?.command&&s.recon?.enabled&&!v.friendly&&!v.spotted))continue;
            const rig=units.get(v.id)||model(v,s);
            if(!rig)continue;
            const heightAt=(x,z)=>liveBoard.rideHeight(x,z,rig.spec);
            trackEffects.stamp(v,rig,dt,s.time,heightAt,liveBoard.roadCover,surface);
            for(const track of rig.dustTracks){
                const puff=sampleTrackDust(track,v,dt,s.time,liveBoard,surface);
                if(!puff||particles.length>=MAX_PARTICLES)continue;
                puff.smokeOwner=v.id;
                puff.type='wake';
                if(surface==='rain')puff.tint=0xbecfe1;
                particles.push(puff);
            }
        }
    }
    function syncVehicle(rig,v,time,running,dt,hullMotionScale,liveBoard=board){
        const heightAt=(x,z)=>liveBoard.rideHeight(x,z,rig.spec);
        syncTankRig(rig,v,dt,time,heightAt,running,hullMotionScale);
        const baseY=rig.susp?.rideY??heightAt(v.x,v.z);
        rig.group.position.set(v.x,baseY+(v.lift??0),v.z);
        rig.contact.position.y=.045-(v.lift??0);
        rig.contact.material.opacity=1-.7*Math.min(1,v.lift??0);
        rig.group.rotation.y=-v.angle;
        if(rig.armorTag){
            rig.armorTag.visible=!lastAim?.preview&&!lastAim?.command?.tactical&&v.hp>0 && !v.player && !v.captured;
            if(rig.armorTag.visible){rig.armorTag.material=armorLabel(v);sizeTag(rig.armorTag);}
        }
        if(running && v.hp>0){
            const pulse=Math.floor(time*4+v.id*.37);
            const moving=Math.abs(v.speed)>.2 || Math.abs(v.turnSpeed)>.2;
            const engineDamaged=(v.engineTimer??0)>0;
            if(pulse!==rig.exhaustPulse && (moving || engineDamaged || pulse%3===0)){
                const c=Math.cos(v.angle),a=Math.sin(v.angle),side=v.friendly?(pulse%2?.42:-.42):.58;
                const rear=vehicles[v.type].halfLength+.24;
                const x=v.x-rear*c-side*a,z=v.z-rear*a+side*c;
                spawnParticle('soot',pulse+v.id,{smokeOwner:v.id,birth:time,life:engineDamaged?1.45:moving?1.04:.82,x,z,y:baseY+1.12,
                    dx:-c*.52+.17,dz:-a*.52+.08,rise:engineDamaged?1.35:moving?.57:.72,radius:engineDamaged?1.25:moving?.79:.51,
                    strength:engineDamaged?.48:moving?.23:.16,hot:false,ground:false,spin:.18*Math.sin(pulse)});
                if(engineDamaged&&pulse%4===0){
                    spawnParticle('fire',pulse+v.id+7,{birth:time,life:.55,x,z,y:baseY+1.05,
                        dx:-c*.2,dz:-a*.2,rise:1.9,radius:.55,strength:.7,hot:true,ground:false,spin:.2});
                }
            }
            rig.exhaustPulse=pulse;
            // A nearly finished tank trails smoke so the crew can read the state at a glance.
            if(v.hp<=1 && time-(rig.smokeAt??-9)>.35){
                rig.smokeAt=time;
                const c=Math.cos(v.angle),a=Math.sin(v.angle);
                const rear=vehicles[v.type].halfLength+.12;
                spawnParticle('soot',Math.floor(time*3)+v.id,{smokeOwner:v.id,birth:time,life:1.7,x:v.x-rear*c,z:v.z-rear*a,
                    y:baseY+1.28,dx:-c*.28,dz:-a*.28,rise:1.75,radius:.95,strength:.34,hot:false,ground:false,spin:.1});
            }
        }
        if(v.destroyed===undefined){
            if(rig.turretHome){
                rig.turret.position.copy(rig.turretHome.pos);
                rig.turret.rotation.order=rig.turretHome.order;
                rig.turret.rotation.x=rig.turretHome.rot.x;
                rig.turret.rotation.z=rig.turretHome.rot.z;
            }
            if(rig.turretRing)rig.turretRing.visible=false;
            if(lastDraw)syncSkirmishDamage(rig,v,lastDraw,time,reducedMotion);
        }
        // Start compiling the burnt finish on first damage, before the destruction frame.
        if(!rig.charred && (v.hp<v.maxHp || v.destroyed!==undefined))prepareWreck(rig);
        if(v.destroyed!==undefined){
            if(rig.wreckSurfaces){
                for(const [mesh,material] of rig.wreckSurfaces)mesh.material=material;
                rig.wreckSurfaces=null;
            }
            const age=Math.max(0,time-v.destroyed);
            const lifetime=wreckLife;
            tankFire.wreck(v,vehicles[v.type],rig.group.position.y,lifetime);
            const opacity=T.MathUtils.clamp((lifetime-age)/.65,0,1);
            for(const mat of rig.charred)mat.opacity=opacity;
            rig.contact.material.opacity=opacity;
            // A burnt out hull slumps and keeps burning for the rest of its short life.
            if(!rig.wreckPose){
                const seed=(v.id*37)%11;
                rig.wreckPose={yaw:(seed/11-.5)*.44,droop:-.10-(v.id%5)*.015,tilt:((v.id%2)?1:-1)*.055};
            }
            rig.pivot.rotation.z=rig.wreckPose.droop;
            if(rig.body)rig.body.rotation.x+=rig.wreckPose.tilt;
            if(v.detonated&&!reducedMotion&&rig.turretHome){
                if(rig.turretRing)rig.turretRing.visible=true;
                rig.throw??=makeTurretThrow(rig,v,board);
                rig.throw.update(age);
                tankFire.touchdown(rig.throw.landing,age);
            }else{
                rig.turret.rotation.y+=rig.wreckPose.yaw;
            }
        }
    }
    const smokeGround=new WeakMap();
    function syncSmokes(s,time){
        for(const smoke of s.smokes??[]){
            const fade=Math.min(1,Math.max(0,(smoke.until-time)/2.5));
            let heights=smokeGround.get(smoke);
            if(!heights){
                heights=[];
                for(let i=0;i<18;i++){
                    const x=smoke.x+(i%6-2.5)*2.1,z=smoke.z+(Math.floor(i/6)%3-1)*2.4;
                    heights.push(board.terrainHeight(x,z));
                }
                smokeGround.set(smoke,heights);
            }
            for(let i=0;i<18;i++){
                const phase=i*.83,t=time*.4+phase;
                const x=smoke.x+(i%6-2.5)*2.1,z=smoke.z+(Math.floor(i/6)%3-1)*2.4;
                smokeBatch.add('smoke',i*5+11,x+Math.sin(t)*.55,
                    heights[i]+1.5+Math.sin(t*.7)*.35,z+Math.cos(t*.8)*.55,3.6,3.6,phase,.42*fade);
            }
        }
    }
    function burst(event,s){
        const {kind,x,y,z,angle,id}=event;
        if(kind==='handover'||kind==='loaded'||kind==='gateBreak'||kind==='pack-spawn'||kind==='pack-taken'||kind==='wave-recovery')return;
        let seed=id+1;
        const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
        const addPuff=(type,opts)=>{
            if(particles.length>=MAX_PARTICLES)return;
            opts.smokeOwner=opts.hot?undefined:event.shooterId;
            opts.firedAt=event.time;
            spawnParticle(type,id+particles.length+(opts.salt??0),opts);
        };
        if(kind==='collision'){
            const ground=board.terrainHeight(x,z),strength=event.strength;
            impacts.burst(event,null,ground);
            if(reducedMotion)return;
            if(event.aId===s.player.id||event.bId===s.player.id)trauma=Math.min(1,trauma+.22*strength);
            if(!preset.secondaryDust)return;
            // A short, low puff escapes on either side of the tracks.
            for(let side=-1;side<=1;side+=2){
                const tx=-Math.sin(angle)*side,tz=Math.cos(angle)*side,drift=1+strength+.3*rand();
                addPuff('wash',{birth:event.time,life:.48+.34*strength,
                    x:x+tx*.65,z:z+tz*.65,y:ground+.19,dx:tx*drift,dz:tz*drift,
                    rise:.24+.32*strength,radius:1.05+strength,strength:.33+.4*strength,ground:true,spin:rand()-.5});
            }
            return;
        }
        if(kind==='fracture'){
            const large=event.major;
            if(large&&!reducedMotion)trauma=Math.min(1,trauma+.37*event.volume);
            for(let i=0;i<(large?17:4);i++){
                const a=i*2.4,r=rand()*(large?3.2:.85),drift=(large?2.7:.87)*rand();
                addPuff(dustKind(event.material),{birth:event.time+rand()*(large?.85:.12),
                    x:x+r*Math.cos(a),z:z+r*Math.sin(a),y:large?board.terrainHeight(x,z)+.36+rand()*1.7:y,
                    dx:Math.cos(a)*drift,dz:Math.sin(a)*drift,life:large?2.1+rand():.87,
                    rise:large?2.5+rand():.68,radius:large?2.8+rand()*1.9:.82+rand(),
                    strength:large?.62:.34,hot:false,ground:false,spin:rand()-.5});
            }
            return;
        }
        const scale=blastScale(vehicles[event.vehicleType??event.shooterType]?.caliber??75);
        const shakeKey=kind+':'+(event.targetId??event.shooterId);
        if(!reducedMotion&&s.player && event.time-(shakeTimes.get(shakeKey)??-Infinity)>.25){
            if(shakeTimes.size>120)shakeTimes.clear();
            shakeTimes.set(shakeKey,event.time);
            const d=Math.hypot(x-s.player.x,z-s.player.z);
            trauma=Math.min(1,trauma+scale*(addTrauma(trauma,kind,d,{targetPlayer:event.targetPlayer,playerShot:event.playerShot})-trauma));
        }
        if(kind==='hit'&&event.moduleHit==='tracks'){
            const rig=units.get(event.targetId);
            if(rig)rig.brokenSide=event.face==='left'?-1:event.face==='right'?1:(event.id%2?1:-1);
        }
        // The matching fracture supplies the chips and powder for these hits.
        if(event.breakMaterial==='wood')return;
        // Only fixed surfaces keep decals. Dynamic facades still emit hit sparks/shards.
        const contact=impacts.burst(event,units.get(event.targetId),board.terrainHeight(x,z),{skipWallDecal:event.siteId!==undefined});
        if(event.targetType&&['hit','nonpen','ricochet','glance','wreck','detonate'].includes(kind)){
            tankFire.strike(contact||event,scale);
            return;
        }
        if(kind==='ricochet'||kind==='glance')return;
        if(kind==='fire'){
            const heavyGun=scale;
            const cx=Math.cos(angle),cz=Math.sin(angle);
            // 1. Muzzle flash core
            for(let i=0;i<3;i++){
                addPuff('flash',{salt:i,birth:event.time+i*.004,life:.08+rand()*.03,
                    x:x+cx*(.18+i*.15),z:z+cz*(.18+i*.15),y,dx:cx*(1.2+rand()),dz:cz*(1.2+rand()),
                    rise:.04,radius:(1.35+rand()*.75)*heavyGun,strength:1,hot:true,ground:false,spin:rand()-.5});
            }
            // 2. Forward billowing propellant cloud
            for(let i=0;i<7;i++){
                const a=angle+(rand()-.5)*.9,reach=(2.8+rand()*3.8)*heavyGun;
                addPuff(i%2?'plume':'smoke',{salt:10+i,birth:event.time+i*.012,life:2.4+rand()*1.5,
                    x:x+cx*.65,z:z+cz*.65,y:y+(rand()-.4)*.2,dx:Math.cos(a)*reach,dz:Math.sin(a)*reach,
                    rise:1.3+rand()*1.3,radius:(1.7+rand()*1.8)*heavyGun,strength:.84,hot:false,ground:false,spin:rand()-.5});
            }
            // 3. Side muzzle-brake blast jets
            for(let i=0;i<4;i++){
                const side=i<2?1:-1,a=angle+side*(Math.PI/2)+(rand()-.5)*.5,reach=(1.7+rand()*1.7)*heavyGun;
                addPuff(i%2?'plume':'smoke',{salt:20+i,birth:event.time+.008,life:1.9+rand()*1.1,
                    x:x+cx*.12,z:z+cz*.12,y,dx:Math.cos(a)*reach,dz:Math.sin(a)*reach,
                    rise:1.1+rand()*.9,radius:(1.3+rand()*1.2)*heavyGun,strength:.76,hot:false,ground:false,spin:rand()-.5});
            }
            // 4. Ground overpressure dust ring
            for(let i=0;i<5;i++){
                const a=angle+(rand()-.5)*4.8,reach=(2.0+rand()*2.6)*heavyGun;
                addPuff(i%2?'wash':'earth',{salt:30+i,birth:event.time+.015,life:1.8+rand()*1.2,
                    x:x+cx*.8,z:z+cz*.8,y:board.terrainHeight(x,z)+.14,dx:Math.cos(a)*reach,dz:Math.sin(a)*reach,
                    rise:.55+rand()*.55,radius:(1.8+rand()*1.5)*heavyGun,strength:.50,hot:false,ground:true,spin:rand()-.5});
            }
            // 5. Lingering barrel-bore after-smoke wisps
            for(let i=0;i<7;i++){
                const a=angle+(rand()-.5)*.8,reach=.45+rand()*.95;
                addPuff(i%3===0?'soot':'smoke',{salt:40+i,birth:event.time+.18+i*.24,life:2.2+rand()*1.3,
                    x,z,y:y+.04,dx:Math.cos(a)*reach,dz:Math.sin(a)*reach,
                    rise:1.9+rand()*1.3,radius:(.85+rand()*1.05)*heavyGun,strength:.56,hot:false,ground:false,spin:rand()-.5});
            }
            flashLamp.position.set(x,y,z);flashLamp.userData.time=event.time;
            return;
        }
        const heavy=kind==='wreck'||kind==='base'||kind==='detonate';
        const blocked=kind==='nonpen';
        const armor=kind==='hit'||blocked;
        const count=heavy?15:blocked?3:armor?4:7;
        for(let i=0;i<count;i++){
            if(particles.length>=MAX_PARTICLES)break;
            const hot=(armor||heavy)&&i<2;
            const type=hot?'flash':heavy||armor?'soot':kind==='brick'?'brick':'earth';
            const a=rand()*Math.PI*2;
            const reach=(.65+rand()*1.8)*(heavy?1.4:blocked?.72:1);
            spawnParticle(type,id+i,{birth:event.time+i*.005,life:hot?.083:.63+rand()*(heavy?1.4:blocked?.55:.91),
                x,z,y,dx:Math.cos(a)*reach,dz:Math.sin(a)*reach,
                rise:hot?.02:.64+rand()*(heavy?2.8:blocked?.95:1.52),radius:(hot?.92:.80)+rand()*(heavy?2.75:blocked?1.15:1.84),
                strength:hot?.98:blocked?.56:.72,hot,ground:false,spin:rand()-.5});
        }
        if(kind==='respawn'){
            // The replacement vehicle rolls out of the treeline with a puff of dust.
            for(let i=0;i<14;i++){
                if(particles.length>=MAX_PARTICLES)break;
                const a=rand()*Math.PI*2,reach=.8+rand()*2.6;
                spawnParticle(i<4?'wash':'earth',id+i,{birth:event.time+i*.02,life:.8+rand()*.6,
                    x:x+Math.cos(a)*reach,z:z+Math.sin(a)*reach,y:board.terrainHeight(x,z)+.15,
                    dx:Math.cos(a)*.4,dz:Math.sin(a)*.4,rise:.5+rand()*.9,radius:1.1+rand()*1.2,
                    strength:.5,hot:false,ground:true,spin:rand()-.5});
            }
            return;
        }
    }
    function removeRig(r){
        scene.remove(r.group);r.contact.material.dispose();r.charred?.forEach(mat=>mat.dispose());
        for(const resource of r.owned)resource.dispose();
    }
    function clear(){
        const scaled=resolution.scale!==1;
        resolution.reset();
        if(scaled)refreshBuffer();
        debrisView.clear();
        craters?.clear();
        townDamage.clear();
        ruinSmokeSlot.clear();
        syncPickups(null);
        shakeTimes.clear();trauma=0;
        lastImpact=null;impactRing.hidden=true;
        for(const r of units.values())removeRig(r);units.clear();impacts.clear();tankFire.clear();trackEffects.clear();
        for(const o of shells.values())scene.remove(o);shells.clear();
        particles.length=0;smokeBatch.flush();
        flashLamp.userData.time=-9;shadowCenter.x=shadowCenter.z=Infinity;lastFrameTime=null;
    }
    const sight=new T.Vector3(),eye=new T.Vector3(),anchor=new T.Vector3(),desired=new T.Vector3();
    const focus=new T.Vector3(),marker=new T.Vector3(),reticle=document.querySelector('.reticle');
    const aimRange=document.getElementById('aim-range');
    const allyWarning=document.getElementById('ally-warning');
    const impactRing=document.getElementById('scope-impact');
    const impactRingLifetime=1.6;
    let lastImpact=null;
    let sightRange=0;
    const dispersionRing=document.getElementById('dispersion-ring');
    const dropTicks=[...document.querySelectorAll('.drop-ticks b[data-range]')];
    function computeCameraPose(s,aimYaw,aimPitch,time=s.time,withRecoil=false,showcase=null,killCam=null){
        const cover=boardOf(s);
        const p=s.player,ground=board.terrainHeight(p.x,p.z),spec=vehicles[p.type];
        if(showcase?.active && s.mode==='ready' && p.hp>0){
            const r=Math.max(7.2,spec.halfLength*2.5+1.5);
            const pitch=T.MathUtils.clamp(showcase.pitch??.24,.08,.58);
            const orbitYaw=p.angle+(showcase.yaw??.62);
            anchor.set(p.x,ground+spec.top*.56,p.z);
            desired.set(
                p.x+Math.cos(orbitYaw)*r*Math.cos(pitch),
                ground+spec.top*.52+r*Math.sin(pitch),
                p.z+Math.sin(orbitYaw)*r*Math.cos(pitch)
            );
            eye.copy(anchor);
            for(let i=1;i<=28;i++){
                const u=i/28,x=anchor.x+(desired.x-anchor.x)*u,z=anchor.z+(desired.z-anchor.z)*u,
                    y=anchor.y+(desired.y-anchor.y)*u;
                const brick=board.brickAt(s,x,z);
                const height=y-board.terrainHeight(x,z);
                if(height<.37 || (brick&&height<1.77) || cover.solidAtHeight(x,z,height,.37))break;
                eye.set(x,y,z);
            }
            const fx=anchor.x-eye.x,fz=anchor.z-eye.z;
            const rx=-fz,rz=fx,len=Math.hypot(rx,rz)||1;
            const panOffset=(showcase.panRight??0)*r*.42;
            focus.set(anchor.x+(rx/len)*panOffset,anchor.y,anchor.z+(rz/len)*panOffset);
            return {eye:{x:eye.x,y:eye.y,z:eye.z},aimDir:{x:0,y:0,z:0},minRange:4,showcase:true};
        }
        if(p.hp<=0){
            // The crew waits by the wreck, so the camera circles the burning hull.
            const orbit=time*.12,radius=9;
            const x=p.x+Math.cos(orbit)*radius,z=p.z+Math.sin(orbit)*radius;
            const y=board.terrainHeight(x,z)+5.4;
            eye.set(x,y,z);
            focus.set(p.x,ground+1.35,p.z);
            return {eye:{x,y,z},aimDir:{x:0,y:0,z:0},minRange:6,dead:true};
        }
        const cp=Math.cos(aimPitch),aimDir={x:Math.cos(aimYaw)*cp,y:Math.sin(aimPitch),z:Math.sin(aimYaw)*cp};
        const age=time-p.fired;
        const {punch,ring,jolt}=shotMotion(withRecoil?age:-1,spec,scopeMotion);
        let minRange=2.0;
        if(follow){
            anchor.set(p.x,ground+spec.top+.65,p.z);
            const boom=chaseBoom(spec,camera.aspect,aimPitch);
            desired.set(anchor.x-boom.reach*Math.cos(aimYaw),ground+boom.height,anchor.z-boom.reach*Math.sin(aimYaw));
            eye.copy(anchor);
            for(let i=1;i<=28;i++){
                const u=i/28,x=anchor.x+(desired.x-anchor.x)*u,z=anchor.z+(desired.z-anchor.z)*u,
                    y=anchor.y+(desired.y-anchor.y)*u;
                const brick=board.brickAt(s,x,z);
                const height=y-board.terrainHeight(x,z);
                if(height<.37 || (brick&&height<1.77) || cover.solidAtHeight(x,z,height,.37))break;
                eye.set(x,y,z);
            }
            if(punch || ring){
                const sx=-Math.sin(aimYaw),sz=Math.cos(aimYaw);
                eye.x+=-aimDir.x*.5*punch+sx*.07*ring;
                eye.y=Math.max(ground+.55,eye.y+.2*punch+.09*ring);
                eye.z+=-aimDir.z*.5*punch+sz*.07*ring;
            }
            minRange=Math.max(2.0,eye.distanceTo(anchor)+1.5);
        }else{
            // Keep the magnified sight ray steady between shots as the tracks roll.
            const driveBob=magnification>1?0:.012*Math.sin(p.travel*3.2);
            const pivot=turretPivot(p,board);
            eye.set(pivot.x+.35*Math.cos(aimYaw)-aimDir.x*.24*punch,ground+spec.top+.24+driveBob+jolt,pivot.z+.35*Math.sin(aimYaw)-aimDir.z*.24*punch);
        }
        focus.set(eye.x+aimDir.x*120,eye.y+aimDir.y*120+(follow?2.4:3.0)*punch,eye.z+aimDir.z*120);
        if(killCam){
            // A confirmed kill pulls the camera over to the wreck.
            const weight=killCam.weight??.62;
            focus.x+=(killCam.x-focus.x)*weight;
            focus.y+=(killCam.y-focus.y)*weight;
            focus.z+=(killCam.z-focus.z)*weight;
            eye.x+=(killCam.x-eye.x)*.10;
            eye.z+=(killCam.z-eye.z)*.10;
        }
        if(withRecoil&&trauma>0.002){
            const shake=shakeOffset(trauma,time);
            eye.x+=shake.x*scopeMotion;eye.y+=shake.y*scopeMotion;eye.z+=shake.z*scopeMotion;
        }
        return {eye:{x:eye.x,y:eye.y,z:eye.z},aimDir,minRange};
    }
    function solveAim(s,aimYaw,aimPitch){
        if(s.player.hp<=0)return {yaw:s.player.gun,pitch:0,target:{distance:0,target:'air',x:0,y:0,z:0}};
        const pose=computeCameraPose(s,aimYaw,aimPitch,s.time,false);
        const hit=traceAimRay(s,pose.eye,pose.aimDir,s.player,220,pose.minRange);
        sightRange=hit.distance;
        const minConv=pose.minRange+5.5;
        const target=hit.distance<minConv?{
            x:pose.eye.x+pose.aimDir.x*minConv,
            y:pose.eye.y+pose.aimDir.y*minConv,
            z:pose.eye.z+pose.aimDir.z*minConv
        }:hit;
        const solved=solveGunAngles(s,s.player,target);
        return {...solved,target:hit};
    }
    const chaseFov=49;
    function updateCamera(s,aimYaw,aimPitch,time=s.time,showcase=null,killCam=null){
        const preview=lastAim?.preview;
        let flyby=preview?.flyby;
        if(preview&&!flyby){
            if(!approach){
                const pose=computeCameraPose(s,aimYaw,aimPitch);
                approach=tankApproach(s.player,boardOf(s),vehicles[s.player.type].top,pose,chaseFov);
            }
            flyby=approach(preview.arrival);
        }else approach=null;
        if(flyby){
            const {eye,target,fov}=flyby;
            camera.position.set(...eye);camera.lookAt(...target);camera.fov=fov;
            camera.updateProjectionMatrix();camera.updateMatrixWorld();
            sky.position.copy(camera.position);reticle.hidden=true;return;
        }
        const command=lastAim?.command;
        if(inkSky.value)updateHorizon(magnification,Boolean(command));
        if(command){
            const {x,z,height}=command,y=board.terrainHeight(x,z);
            camera.position.set(x,y+height,z+height*.57);camera.lookAt(x,y,z);
            if(camera.fov!==48){camera.fov=48;camera.updateProjectionMatrix();}
            camera.updateMatrixWorld();sky.position.copy(camera.position);
            reticle.hidden=true;
            return;
        }
        const pose=computeCameraPose(s,aimYaw,aimPitch,time,true,showcase,killCam);
        camera.position.copy(eye);camera.lookAt(focus);
        if(trauma>0.002)camera.rotateZ(trauma*trauma*.02*Math.sin(time*37.3)*scopeMotion);
        camera.updateMatrixWorld();
        if(pose.showcase){
            if(camera.fov!==44){camera.fov=44;camera.updateProjectionMatrix();}
            reticle.hidden=true;
            if(dispersionRing)dispersionRing.hidden=true;
            if(aimRange)aimRange.textContent='';
            sky.position.copy(camera.position);
            return;
        }
        const lens=follow?chaseFov:scopeFov(magnification);
        if(camera.fov!==lens){camera.fov=lens;camera.updateProjectionMatrix();}
        if(s.rules.freeDrive){
            reticle.hidden=true;
            sky.position.copy(camera.position);
            return;
        }
        const dead=s.player.hp<=0;
        const impact=dead?{x:eye.x,y:eye.y,z:eye.z,distance:0,target:'air'}:aimPoint(s,s.player,220);
        sight.set(impact.x,impact.y,impact.z);
        marker.copy(sight).project(camera);
        const scoped=magnification>1;
        const blocked=impact.target==='cover' && (impact.distance<8 ||
            (scoped && sight.distanceTo(camera.position)+1<sightRange));
        const offscreen=Math.abs(marker.x)>1 || Math.abs(marker.y)>1;
        reticle.hidden=dead||marker.z>1||marker.z< -1||
            (scoped && offscreen && !blocked);
        if(!reticle.hidden){
            const x=50+50*marker.x,y=50-50*marker.y;
            const pinToEdge=!scoped || (blocked && offscreen);
            reticle.style.left=(pinToEdge?T.MathUtils.clamp(x,4,96):x)+'%';
            reticle.style.top=(pinToEdge?T.MathUtils.clamp(y,4,96):y)+'%';
        }
        reticle.dataset.lock=blocked?'blocked':'';
        if(allyWarning)allyWarning.hidden=!s.rules.friendlyFire||impact.target!=='ally';
        // A target the crew has not spotted gives away no armour reading.
        const seen=impact.target!=='enemy'||impact.hitUnit?.spotted!==false;
        reticle.dataset.pen=(impact.target==='enemy'&&seen&&impact.penRating)?impact.penRating:'';
        const tanHalfFov=Math.tan(camera.fov*Math.PI/360),halfH=viewportHeight*.5;
        if(dispersionRing){
            const bloom=s.player.bloom??aimBloomSpec.base;
            const diam=Math.round(T.MathUtils.clamp((Math.tan(bloom)/tanHalfFov)*halfH*2,14,180));
            dispersionRing.style.width=diam+'px';
            dispersionRing.style.height=diam+'px';
            dispersionRing.hidden=dead;
        }
        if(dropTicks.length){
            const g=ballisticSpec.friendlyGravity,v=ballisticSpec.friendlySpeed;
            for(const tick of dropTicks){
                const r=Number(tick.dataset.range);
                if(!r)continue;
                const py=(((0.5*g*r)/(v*v))/tanHalfFov)*halfH;
                tick.style.top=py.toFixed(1)+'px';
            }
        }
        if(aimRange){
            const range=(impact.target!=='air'&&seen)?Math.round(impact.distance)+' m':'';
            if(aimRange.textContent!==range)aimRange.textContent=range;
        }
        sky.position.copy(camera.position);
    }
    function syncShadows(s,time){
        // Quantise along the shadow camera's right/up axes. Rounding on world X/Z
        // translates slanted shadows by fractions of a texel on every movement.
        const [lightX,lightY,lightZ]=daylight?.direction??[-61,68,board.id==='quayside'?-47:board.urban?40:-30];
        const horizontal=Math.hypot(lightX,lightZ),bx=lightX/horizontal,bz=lightZ/horizontal;
        const cam=sun.shadow.camera,size=sun.shadow.mapSize;
        const across=(cam.right-cam.left)/size.x;
        const along=(cam.top-cam.bottom)/size.y*Math.hypot(horizontal,lightY)/lightY;
        const center=lastAim?.preview?.center??lastAim?.command??s.player;
        const i=Math.round((center.x*bz-center.z*bx)/across);
        const j=Math.round((center.x*bx+center.z*bz)/along);
        const moved=i!==shadowCenter.x || j!==shadowCenter.z;
        // Keep the shadow projection and its depth texture together between
        // refreshes. Large camera jumps, damage and backwards seeks bypass this.
        const age=time-shadowTime;
        // Moving hulls used to refresh the shadow atlas every 1/30 s (and a
        // fast vehicle could even trigger it every frame). A 12 Hz cadence
        // keeps the light glued to the camera while cutting shadow submissions;
        // real jumps (respawn, camera cuts) still refresh immediately.
        if(s.mode==='playing'&&preset!==qualityPresets.high&&!renderer.shadowMap.needsUpdate&&age>=0){
            const interval=trimDistance()?1/8:1/12;
            const jump=Math.max(Math.abs(i-shadowCenter.x)*across,Math.abs(j-shadowCenter.z)*along);
            if(age+1e-6<interval&&jump<5)return;
        }
        if(moved){
            shadowCenter.x=i;shadowCenter.z=j;
            const sx=bz*i*across+bx*j*along,sz=-bx*i*across+bz*j*along;
            sun.target.position.set(sx,0,sz);
            sun.position.set(sx+lightX,lightY,sz+lightZ);
            sun.target.updateMatrixWorld();
        }
        if(moved || age>.17 || age<0 || renderer.shadowMap.needsUpdate){
            renderer.shadowMap.needsUpdate=true;shadowTime=time;
        }
    }
    function draw(s,time=s.time,aim=null,displayDelta=0,visualEvents=s.events){
        if(lastDraw && lastDraw.mode!==s.mode)lastFrameTime=null;
        const frameDt=lastFrameTime===null?1/60:Math.min(.08,Math.max(0,time-lastFrameTime));
        lastFrameTime=time;
        lastDraw=s;lastAim=aim;
        // Let the wind, sky and ambient animation roll up to game time zero.
        // Weapon effects and vehicle state never receive a negative clock.
        const sceneryTime=time-(aim?.preview?.duration??0);
        sceneTime.value=sceneryTime;waterTime.value=sceneryTime;
        cloudOffset.value.set(WIND.x*CLOUD_SPEED*sceneryTime,WIND.z*CLOUD_SPEED*sceneryTime);
        trauma*=Math.exp(-frameDt*2.6);
        vehicleLight();
        updateCover(s);
        updateCamera(s,aim?.yaw??s.player.gun,aim?.pitch??s.player.pitch,time,aim?.showcase??null,aim?.killCam??null);
        syncShadows(s,time);
        land.scene.userData.updateDetail?.(camera,preset===qualityPresets.performance);
        land.scene.userData.animateLand?.(sceneryTime);
        if(s.mode==='playing'&&!document.hidden){
            const old=resolution.scale;
            if(resolution.sample(preset,displayDelta)!==old)refreshBuffer();
        }
        craters.update(s,time,preset.craterCapacity);
        debrisView.update(s,time,preset.debrisBudget,p=>{
            if(!preset.secondaryDust||particles.length>=MAX_PARTICLES)return;
            spawnParticle(dustKind(p.kind),Math.floor(time*13+p.x*3),{
                birth:time,life:.68,x:p.x,z:p.z,y:board.terrainHeight(p.x,p.z)+.12,
                dx:p.vx*.22,dz:p.vz*.22,rise:.42,radius:.82,strength:.26,hot:false,ground:true,spin:.3
            });
        });
        if(townDamage.update(s,time))renderer.shadowMap.needsUpdate=true;
        if(preset.secondaryDust&&s.mode==='playing'){
            const objs=sceneryOf(s)?.destruction?.objects;
            if(objs)for(const stamp of Object.values(objs)){
                const age=time-stamp.at;
                if(!stamp.down||age<1.2||age>8.5)continue;
                const slot=Math.floor(time*1.6+stamp.id);
                if(ruinSmokeSlot.get(stamp.id)===slot||particles.length>=MAX_PARTICLES)continue;
                ruinSmokeSlot.set(stamp.id,slot);
                const hole=sceneryOf(s).destruction.holes.find(h=>h.id===stamp.id);
                if(!hole||!hole.building)continue;
                spawnParticle('soot',slot+stamp.id,{
                    birth:time,life:2.2,x:hole.x+Math.sin(slot)*.9,z:hole.z+Math.cos(slot)*.9,
                    y:board.terrainHeight(hole.x,hole.z)+.35,dx:.16,dz:.08,rise:1.4,radius:1.4,
                    strength:.24,hot:false,ground:false,spin:.08
                });
            }
        }
        const liveBoard=boardOf(s);
        boardMap.syncCover(liveBoard);
        const allies=(s.allies??(s.ally?[s.ally]:[])).filter(v=>v.hp>0);
        tankFire.begin(camera,time,preset===qualityPresets.performance);
        const shown=[...(s.player.hp>0?[s.player]:[]),...allies,...s.enemies,
            ...s.wrecks.filter(v=>time-v.destroyed<wreckLife||(v.holdUntil??0)>time)];
        for(const [id,r] of units)if(!shown.some(v=>v.id===id)){removeRig(r);units.delete(id);}
        const hidden=new Set(aim?.preview?s.enemies.map(v=>v.id):
            aim?.command&&s.recon?.enabled?shown.filter(v=>!v.friendly&&!v.spotted).map(v=>v.id):[]);
        const low=trimDistance();
        const focalPixels=.5*canvas.height*camera.projectionMatrix.elements[5];
        for(const v of shown){
            const rig=units.get(v.id)||model(v,s);
            if(!rig)continue;
            rig.group.visible=!hidden.has(v.id);
            if(rig.group.visible){
                const hullMotionScale=v===s.player && !aim?.command && !aim?.showcase?scopeMotion:1;
                syncVehiclePaint(rig,v,s.roster);
                syncVehicle(rig,v,time,s.mode==='playing',frameDt||1/60,hullMotionScale,liveBoard);
                const full=v===s.player||preset===qualityPresets.high||magnification>1;
                // When sustained load has already reduced the framebuffer,
                // batch distant running gear earlier. Keep nearby vehicles,
                // the player's tank and magnified sights at full fidelity.
                const range=rig.group.position.distanceTo(camera.position);
                const detail=low&&range>24?.72:1;
                updateVehicleDetail(rig,full?Infinity:focalPixels*detail/range);
            }
        }
        for(const [id,m] of shells)if(!s.shells.some(b=>b.id===id)){scene.remove(m);shells.delete(id);}
        for(const b of s.shells){
            let m=shells.get(b.id);
            if(!m){
                m=new T.Group();m.add(prop.scene.clone(true));
                const trail=new T.Mesh(tracer,bulletMats[b.friendly?0:1]);trail.position.y=-1.0;
                m.add(trail);shells.set(b.id,m);scene.add(m);
            }
            m.visible=b.visible&&!hidden.has(b.shooterId);
            if(['won','lost','draw'].includes(s.mode))m.visible=false;
            if(b.bouncedOff!==undefined){
                const trail=m.children[1];trail.material=skipTrail;trail.scale.set(1.25,1.85,1.25);trail.position.y=-1.21;
            }
            m.position.set(b.x,b.y,b.z);m.quaternion.setFromUnitVectors(flightUp,flightDir.set(b.dx,b.dy,b.dz));
        }
        for(const e of visualEvents){
            if(e.kind==='collision'&&(hidden.has(e.aId)||hidden.has(e.bId)))continue;
            if(!hidden.has(e.shooterId)&&!hidden.has(e.targetId??e.armorContact?.targetId))burst(e,s);
        }
        updateImpactRing(s,time);
        tankFire.end(hidden);
        impacts.update(time);trackEffects.update(time);
        const particleCount=particles.length;
        let liveParticles=particleCount;
        for(let i=particleCount-1;i>=0;i--){
            const p=particles[i],u=(time-p.birth)/p.life;
            if(u>=1)continue;
            liveParticles--;
            particles[liveParticles]=p;
            const smokeOpacity=p.smokeOwner===s.player.id
                ?ownSmokeOpacity(magnification,p.firedAt===undefined?undefined:time-p.firedAt):1;
            if(u<0||smokeOpacity<=0||hidden.has(p.smokeOwner))continue;
            const thrust=1-Math.exp(-4*u),size=p.radius*(p.hot?1-u:.27+Math.sqrt(u));
            smokeBatch.add(p.type,p.seed,p.x+p.dx*thrust+.22*u*u,p.y+p.rise*u,p.z+p.dz*thrust-.10*u*u,
                size*1.35,size*(p.aspect??(p.ground?.41:1)),p.spin*(1+u),
                smokeOpacity*p.strength*(p.hot?1-u:smokeFade(u)),p.tint);
        }
        if(liveParticles>0)particles.copyWithin(0,liveParticles);
        particles.length=particleCount-liveParticles;
        flashLamp.intensity=Math.max(0,1-(time-(flashLamp.userData.time??-2))*14 )*46;
        syncSmokes(s,time);
        smokeBatch.flush();
        syncPickups(s.pickups?.items,board,camera,time);
        renderer.render(scene,camera);
    }
    function projectPoint(x,y,z){
        marker.set(x,y,z).project(camera);
        return {x:50+50*marker.x,y:50-50*marker.y,visible:marker.z>=-1 && marker.z<=1 && Math.abs(marker.x)<=1.02 && Math.abs(marker.y)<=1.02};
    }
    function pickGround(u,v,planeY){
        const ray=new T.Vector3(u*2-1,1-v*2,.5).unproject(camera).sub(camera.position).normalize();
        if(ray.y>=0)return null;
        // Panning, facing and the minimap outline use a continuous plane even across the map edge.
        if(Number.isFinite(planeY)){
            const distance=(planeY-camera.position.y)/ray.y;
            return {x:camera.position.x+ray.x*distance,z:camera.position.z+ray.z*distance};
        }
        let y=0,x,z;
        for(let i=0;i<5;i++){
            const distance=(y-camera.position.y)/ray.y;
            x=camera.position.x+ray.x*distance;z=camera.position.z+ray.z*distance;
            if(!board.inField(x,z))return null;
            y=board.terrainHeight(x,z);
        }
        return {x,z};
    }
    function canSeeImpact(s,event){
        return projectPoint(event.x,event.y,event.z).visible && visibleScopeImpact(s,camera.position,event);
    }
    function updateImpactRing(s,time){
        if(magnification===1 || s.player.hp<=0 || (s.mode!=='playing' && s.mode!=='paused')){
            lastImpact=null;impactRing.hidden=true;
            return;
        }
        let candidate=null;
        for(const event of s.events){
            if(event.kind==='fire' || !event.playerShot || event.shotId===undefined || event.shooterId!==s.player.id)continue;
            if(event.shotId>=(candidate?.shotId??lastImpact?.shotId??-1))candidate=event;
        }
        if(candidate)lastImpact=candidate;
        if(lastImpact && (time-lastImpact.time>=impactRingLifetime || lastImpact.shooterId!==s.player.id))lastImpact=null;
        if(!lastImpact || !canSeeImpact(s,lastImpact)){
            if(candidate)lastImpact=null;
            impactRing.hidden=true;
            return;
        }
        const point=projectPoint(lastImpact.x,lastImpact.y,lastImpact.z);
        impactRing.style.left=point.x+'%';
        impactRing.style.top=point.y+'%';
        impactRing.style.opacity=String(Math.min(1,(impactRingLifetime-(time-lastImpact.time))*2));
        impactRing.hidden=false;
    }
    function disposeObject(root){
        const geometries=new Set(),materials=new Set(),textures=new Set();
        root.traverse(o=>{
            if(o.isInstancedMesh)o.dispose();
            if(o.geometry)geometries.add(o.geometry);
            for(const m of [].concat(o.material??[]))materials.add(m);
        });
        for(const geometry of geometries)geometry.dispose();
        for(const material of materials){
            for(const value of Object.values(material))if(value?.isTexture)textures.add(value);
            material.dispose();
        }
        for(const texture of textures)texture.dispose();
    }
    // Swap the battlefield: the next landscape loads first, so a failed load keeps the old map.
    async function setMap(next,types){
        const landscape=loader.loadAsync(assets[next.glb]??'runtime/bocage/'+next.glb);
        let nextLand;
        try{
            [nextLand]=await Promise.all([landscape,loadBoard(next),ensureTanks(types)]);
        }catch(error){
            landscape.then(gltf=>disposeObject(gltf.scene),()=>{});
            throw error;
        }
        const nextScenery=new T.Group();
        let nextProps,nextMap;
        try{
            nextProps=styleLand(nextLand.scene,next.board);
            addScenery(nextScenery,next.board);
            nextMap=makeBoardMap(next.board);
        }catch(error){
            nextProps?.damage.dispose();
            disposeObject(nextLand.scene);
            disposeObject(nextScenery);
            throw error;
        }
        townDamage.dispose();
        scene.remove(land.scene,scenery);
        disposeObject(land.scene);
        disposeObject(scenery);
        for(const stack of stacks){
            scene.remove(stack);
            stack.dispose();
        }
        stacks.length=0;
        land=nextLand;board=next.board;scenery=nextScenery;
        ({props:breakableProps,damage:townDamage}=nextProps);
        scene.add(land.scene,scenery);
        setDaylight();
        updateHorizon(magnification);
        impacts.setLand(land.scene);
        trackEffects.setBoard(board);
        boardMap.tex.dispose();
        Object.assign(boardMap,nextMap);
        uBoardMap.value=nextMap.tex;
        uBoardHalf.value=nextMap.half;
        if(board.plaza)uPlaza.value.set(board.plaza[0],board.plaza[1],board.plaza[2],board.plaza[3]);
        else uPlaza.value.set(0,0,0,0);
        uHasPlaza.value=board.plaza?1:0;
        shadowCenter.x=shadowCenter.z=Infinity;
        shadowTime=-9;
        clear();
        await compileBattle();
    }
    // The battle can only start once the opening tank models are in place.
    async function loadTanks(){
        const gltfs=await initialTanks;
        await Promise.all(initialList.map(async (t,i)=>{
            const pending=installTank(gltfs[i],t);
            tankPromises.set(t,pending);
            await pending;
        }));
        warmCollected();
    }
    // Rig-only materials: generated turret rings, antenna, headlights, contact
    // footprint and armour tags. They are not part of the prototype GLBs.
    function addBattleWarmSamples(sample){
        const standard=(color,roughness,metalness,extra={})=>
            new T.MeshStandardMaterial({color,roughness,metalness,...extra});
        for(const material of [
            standard(0x151210,.96,.15),standard(0x362f29,.88,.42),
            standard(0x2a2c27,.65,.55),standard(0x1e201d,.46,.72),
            standard(0x3b402c,.72,.35),standard(0x2d2f2b,.45,.68),
            standard(0xf7eacc,.14,.22,{emissive:0x5c4b28,emissiveIntensity:.42})
        ]){
            sample.add(new T.Mesh(warmGeometry,material));
            sample.add(new T.Mesh(warmGeometry,charredPreviewMaterial(material)));
        }
        sample.add(new T.Mesh(warmGeometry,new T.MeshBasicMaterial({
            map:contactMap,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2
        })));
        sample.add(new T.Sprite(new T.SpriteMaterial({
            map:contactMap,transparent:true,depthWrite:false,sizeAttenuation:false,toneMapped:false,fog:false
        })));
    }
    async function compileBattle(){
        // These short-lived materials normally appear together on the first
        // hit. Compile with the real lights before entering the match, and
        // wait for the parallel link so the first draw does not stall.
        const sample=new T.Group();
        impacts.prepare(renderer,sample);
        sample.add(new T.Mesh(tracer,bulletMats[0]),prop.scene.clone(true));
        addBattleWarmSamples(sample);
        craters.warm(sample);
        debrisView.warm(sample);
        smokeBatch.warm(sample);
        tankFire.warm(sample);
        await renderer.compileAsync(sample,camera,scene);
        warmRender(sample);
        await renderer.compileAsync(scene,camera);
    }
    debrisView.prepare();
    craters.prepare(renderer);
    smokeBatch.prepare();
    await compileBattle();
    return {camera,prepareTankTextures,draw,clear,pickGround,sampleTracks,solveAim,projectPoint,canSeeImpact,setMap,setQuality,loadTanks,ensureTanks,hasTank,setCamera(chase,power){
        follow=chase;magnification=power;
        scopeMotion=scopeMotionScale(power);
        updateHorizon(power);
        if(power===1){lastImpact=null;impactRing.hidden=true;}
    }};
}
