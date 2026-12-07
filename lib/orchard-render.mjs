import * as T from '../runtime/vendor/fleet-three.mjs';
import {MeshoptDecoder} from '../runtime/vendor/meshopt-decoder.mjs';
import {smokeSprite,smokeFade} from './orchard-fx.mjs';
import {CLOUD_SPEED,WIND,addTrauma,shakeOffset} from './orchard-ambient.mjs';
import {aimBloomSpec,aimPoint,ballisticSpec,gunVector,solveGunAngles,traceAimRay,turretPivot,wreckLife} from './orchard-game.mjs';
import {makeImpacts} from './orchard-impacts.mjs';
import {sampleTrackDust} from './orchard-track-dust.mjs';
import {buildGrassGeometry,buildTreelineGeometry,lcg,scatterGrass,treelinePlan} from './orchard-scenery.mjs';
import {enhanceTankRig,makeTrackEffects,updateTankMotion} from './orchard-treads.mjs';
import {makeLoadTracker} from './orchard-loading.mjs';
import vehicles from './orchard-vehicles.json' with {type:'json'};

export async function makeGameView(canvas,map,onProgress,initialTypes=Object.keys(vehicles)){
    let board=map.board;
    const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
    renderer.setPixelRatio(Math.min(1.5,devicePixelRatio));
    renderer.shadowMap.enabled=true; renderer.shadowMap.type=T.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate=false;
    renderer.toneMapping=T.ACESFilmicToneMapping; renderer.toneMappingExposure=1.12;
    const scene=new T.Scene(),camera=new T.PerspectiveCamera(48,1,.12,720);
    scene.fog=new T.FogExp2(0xbfc4ab,.0042);
    // Presentation clocks. Every new effect reads the same in-match time as the simulation,
    // so a pause freezes the scene and a fresh match restarts it from a known state.
    const sceneTime={value:0},waterTime={value:0};
    const cloudOffset={value:new T.Vector2(0,0)};
    const windDir=new T.Vector2(WIND.x,WIND.z).normalize();
    const sky=new T.Mesh(new T.SphereGeometry(560,36,20),new T.ShaderMaterial({
        side:T.BackSide,depthWrite:false,uniforms:{uSceneTime:sceneTime},
        vertexShader:`varying vec3 dir;
          void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader:`varying vec3 dir;
          uniform float uSceneTime;
          float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
          float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
            return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
          float fbm(vec2 p){return .51*noise(p)+.26*noise(p*2.03+7.)+.14*noise(p*4.1)+.07*noise(p*8.13)+.035*noise(p*16.3);}
          void main(){vec3 d=normalize(dir);float y=max(d.y,0.);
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
            color=mix(color,vec3(.749,.769,.671),smoothstep(.16,-.03,d.y));
            color+=vec3(.14,.087,.025)*pow(max(dot(d,normalize(vec3(-.65,.29,-.69))),0.),9.);
            gl_FragColor=vec4(color,1.);}`
    }));sky.renderOrder=-4;sky.frustumCulled=false;scene.add(sky);
    const sun=new T.DirectionalLight(0xffddb0,2.85);
    sun.position.set(-61,68,-30);sun.castShadow=true;
    Object.assign(sun.shadow.camera,{left:-68,right:68,top:68,bottom:-68,near:1,far:210});
    sun.shadow.camera.updateProjectionMatrix();sun.shadow.mapSize.set(2048,2048);
    sun.shadow.normalBias=.025;sun.shadow.bias=-.00018;
    const fill=new T.DirectionalLight(0xd6e3ec,.80);fill.position.set(3,8,10);
    scene.add(sun,sun.target,fill,new T.HemisphereLight(0xffeed2,0x979375,1.52));
    let follow=true,zoom=false,lastDraw=null,lastAim=null,shadowTime=-9;
    let trauma=0;
    const reducedMotion=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
    const shadowTexel=136/2048,shadowCenter={x:Infinity,z:Infinity};
    function resize(){
        const w=canvas.clientWidth,h=canvas.clientHeight;
        if(!w||!h)return;
        camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);
        if(lastDraw){
            updateCamera(lastDraw,lastAim?.yaw??lastDraw.player.gun,lastAim?.pitch??lastDraw.player.pitch,lastDraw.time,lastAim?.showcase??null);
            for(const rig of units.values())if(rig.armorTag)sizeTag(rig.armorTag);
            renderer.render(scene,camera);
        }
    }
    new ResizeObserver(resize).observe(canvas);resize();
    const packed=document.getElementById('tank-assets');
    const assets=packed?JSON.parse(packed.textContent):{};
    const tracker=makeLoadTracker(assets,onProgress,{
        createLoader:manager=>new T.GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder)
    });
    const loader=tracker.loader;
    const tankFile=type=>'tanks/'+type+'.glb';
    const initialList=[...new Set(initialTypes)].filter(t=>vehicles[t]);
    // Only the opening lineup is requested at once. The landscape is decoded first so the
    // orchard is on screen while only the needed tank models are being read.
    const initialTankBuffers=tracker.downloadGroup('tanks',initialList.map(tankFile));
    initialTankBuffers.catch(()=>{});
    const landScene=await tracker.parse('map',await tracker.download('map',map.glb));
    const prop=await tracker.parse('prop',await tracker.download('prop','flight-prop.glb'));
    let land=landScene;
    let styledMaterials=new Set();
    function makeBoardMap(){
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
        ctx.putImageData(img,0,0);
        const tex=new T.CanvasTexture(mapCanvas);
        tex.flipY=false;tex.colorSpace=T.NoColorSpace;tex.needsUpdate=true;
        return {tex,half:new T.Vector2(halfX,halfZ)};
    }
    const boardMap=makeBoardMap();
    const uBoardMap={value:boardMap.tex},uBoardHalf={value:boardMap.half};
    const uPlaza={value:board.plaza?new T.Vector4(...board.plaza):new T.Vector4(0,0,0,0)};
    const uHasPlaza={value:board.plaza?1:0};
    const WORLD_FRAG_HEAD=`
        varying vec3 vOrchardPos;
        varying vec3 vOrchardNorm;
        uniform vec2 uCloudOffset;
        float ocHash(vec2 p){return fract(sin(dot(p,vec2(41.13,19.71)))*17538.43);}
        float ocNoise(vec2 p){
            vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
            return mix(mix(ocHash(i),ocHash(i+vec2(1.0,0.0)),f.x),mix(ocHash(i+vec2(0.0,1.0)),ocHash(i+vec2(1.0,1.0)),f.x),f.y);
        }
        float ocTri(vec3 p,vec3 w,float s){return ocNoise(p.yz*s)*w.x+ocNoise(p.xz*s)*w.y+ocNoise(p.xy*s)*w.z;}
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
    function pigment(m){
        if(styledMaterials.has(m))return;
        styledMaterials.add(m);
        m.customProgramCacheKey=()=>'orchard-ground';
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
                        float nearDetail=1.0-smoothstep(26.0,84.0,viewDist);
                        float microDetail=1.0-smoothstep(14.0,52.0,viewDist);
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
                        float roadVal=0.98+0.20*(roadGrain-0.5)+(0.14*(gravel-0.5)+0.08*(pebbles-0.5))*nearDetail;
                        vec3 roadMul=mix(vec3(1.02,1.00,0.96),vec3(0.87,0.84,0.79),rutBand*0.52)*roadVal;
                        float chalkPebble=smoothstep(0.75,0.93,pebbles)*microDetail;
                        roadMul=mix(roadMul,vec3(1.18,1.15,1.08),chalkPebble*0.28);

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
                        vec3 mortarTint=vec3(0.50,0.48,0.43);
                        vec3 cobbleNear=mix(mortarTint,stoneTint,stoneMask);
                        float borderBand=smoothstep(-0.78,-0.46,pDist)*(1.0-smoothstep(-0.08,0.25,pDist));
                        cobbleNear=mix(cobbleNear,vec3(1.06,1.03,0.97)*stoneGrit,borderBand*0.45);
                        float plazaMacro=0.99+0.16*(ocNoise(p*0.22+vec2(4.0,9.0))-0.5);
                        vec3 cobbleFar=vec3(0.93,0.92,0.89)*plazaMacro;
                        vec3 plazaMul=mix(cobbleFar,cobbleNear*plazaMacro,nearDetail);

                        diffuseColor.rgb*=fieldMul*fieldMask+roadMul*roadOnly+plazaMul*plazaMask;
                        // Trodden bare ground beside masonry, yard walls and tree trunks.
                        vec2 cts=vec2(1.0/256.0);
                        float c0=texture2D(uBoardMap,bUv).b*inBoard;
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
            injectCloudShade(shader);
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
        if(/^(Old brick|Brick)/i.test(name))return 'brick';
        if(/^Terracotta/i.test(name))return 'terracotta';
        if(/^Slate (dark|blue|grey)/i.test(name))return 'slate';
        if(/^(Timber|Pale timber|Creosote)/i.test(name))return 'timber';
        if(/^Sandbag/i.test(name))return 'burlap';
        if(/^Awning/i.test(name))return 'awning';
        if(/^Rust steel/i.test(name))return 'rust';
        if(/^(Cast iron|Greased steel|Graphite|Insulated wire)/i.test(name))return 'iron';
        if(/^Shutter green/i.test(name))return 'paintedWood';
        if(/^Signboard/i.test(name))return 'signboard';
        if(/^Aged brass/i.test(name))return 'brass';
        if(/^Periscope glass/i.test(name))return 'glass';
        return null;
    }
    function archFinish(m,kind){
        if(styledMaterials.has(m))return;
        styledMaterials.add(m);
        m.customProgramCacheKey=()=>'orchard-arch-'+kind;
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
                        float detailFade=1.0-smoothstep(24.0,86.0,viewDist);
                        vec2 bEdge=abs(p.xz)-uBoardHalf;
                        float inBoard=1.0-smoothstep(-2.0,0.5,max(bEdge.x,bEdge.y));
                        vec2 bUv=clamp((p.xz+uBoardHalf)/(2.0*uBoardHalf),0.002,0.998);
                        float groundY=texture2D(uBoardMap,bUv).g*2.55-0.4;
                        float hAbove=max(0.0,p.y-groundY);
                        float wallSlope=1.0-smoothstep(0.55,0.92,nAbs.y);
                        float contact=inBoard*(1.0-smoothstep(0.0,0.95,hAbove));
                        float groundAO=1.0-contact*mix(0.05,0.27,wallSlope);
                        vec3 dampTint=mix(vec3(1.0),vec3(0.93,0.95,0.87),contact*wallSlope*0.45);
                        ${ARCH_BODIES[kind]}
                    }`)
                .replace('#include <roughnessmap_fragment>',
                    '#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor+ocRoughShift,0.12,0.99);');
            injectCloudShade(shader);
        };
    }
    function waterFinish(m){
        if(styledMaterials.has(m))return;
        styledMaterials.add(m);
        m.roughness=.12;m.metalness=.15;
        m.customProgramCacheKey=()=>'orchard-water';
        m.onBeforeCompile=shader=>{
            shader.uniforms.uTime=waterTime;
            shader.uniforms.uCloudOffset=cloudOffset;
            shader.vertexShader=injectWorldVert(shader.vertexShader);
            shader.fragmentShader=shader.fragmentShader
                .replace('#include <common>',`#include <common>\nuniform float uTime;\n${WORLD_FRAG_HEAD}`)
                .replace('#include <color_fragment>',`#include <color_fragment>
                    float ocRoughShift=0.0;
                    {
                        vec2 wp=vOrchardPos.xz;
                        float r1=ocNoise(wp*3.2+vec2(uTime*0.35,-uTime*0.28));
                        float r2=ocNoise(wp*6.8+vec2(-uTime*0.42,uTime*0.31));
                        float ripple=0.55*r1+0.45*r2;
                        float glint=smoothstep(0.66,0.92,ripple);
                        diffuseColor.rgb*=mix(vec3(0.88,0.96,1.02),vec3(1.12,1.16,1.18),ripple);
                        diffuseColor.rgb+=vec3(0.07,0.09,0.10)*glint;
                        ocRoughShift=0.07*(0.5-ripple);
                    }`)
                .replace('#include <roughnessmap_fragment>',
                    '#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor+ocRoughShift,0.06,0.35);');
            injectCloudShade(shader);
        };
    }
    // Foliage sway. Leaves share one glTF material across trees, hedges, shrubs and grass,
    // so each kind gets its own styled clone.
    const FOLIAGE={
        canopy:{pattern:/^(Leaf|Twig)/,amp:.12,ref:4.6,freq:1.1},
        shrub:{pattern:/^(Leaf|Twig)/,amp:.04,ref:1.1,freq:1.4},
        hedge:{pattern:/^(Leaf|Twig)/,amp:.03,ref:.9,freq:1.6},
        grass:{pattern:/^(Leaf olive|Straw|Grass|Dry seed)$/,amp:.05,ref:.45,freq:2.6}
    };
    // glTF node names arrive sanitized (spaces become underscores), so every test accepts both forms.
    const FOLIAGE_NODES=[
        {test:/^(?:Field|Windbreak)[ _]apple/i,kind:'canopy'},
        {test:/^Inner[ _]canopy/i,kind:'canopy'},
        {test:/^Hawthorn[ _]Shrub/i,kind:'shrub'},
        {test:/^GEO-Hawthorn[ _]hedges/i,kind:'hedge'},
        {test:/^Verge[ _]grasses/i,kind:'grass'}
    ];
    const foliageCache=new Map();
    function foliageFinish(source,kind){
        const cfg=FOLIAGE[kind];
        const mat=source.clone();
        mat.customProgramCacheKey=()=>'orchard-foliage-'+kind;
        mat.onBeforeCompile=shader=>{
            shader.uniforms.uSceneTime=sceneTime;
            shader.uniforms.uSwayAmp={value:cfg.amp*(source.name==='Twig'?.5:1)};
            shader.uniforms.uSwayRef={value:cfg.ref};
            shader.uniforms.uSwayFreq={value:cfg.freq};
            shader.vertexShader='uniform float uSceneTime;uniform float uSwayAmp;uniform float uSwayRef;uniform float uSwayFreq;\n'+
                shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
                {
                    vec3 ocM0=modelMatrix[0].xyz,ocM1=modelMatrix[1].xyz,ocM2=modelMatrix[2].xyz;
                    float ocScale=max(dot(ocM0,ocM0),1e-4);
                    vec3 ocWp=(modelMatrix*vec4(transformed,1.0)).xyz;
                    float ocPhase=ocWp.x*0.37+ocWp.z*0.23;
                    float ocH=clamp(transformed.y/max(uSwayRef,0.05),0.0,1.0);
                    float ocGust=0.55+0.45*sin(uSceneTime*0.33+ocPhase*0.11)*sin(uSceneTime*0.19+ocPhase*0.07+1.3);
                    float ocSway=sin(uSceneTime*uSwayFreq+ocPhase+transformed.y*0.55)*0.62+sin(uSceneTime*uSwayFreq*1.71+ocPhase*1.6)*0.38;
                    vec3 ocWorld=vec3(${WIND.x.toFixed(3)},0.0,${WIND.z.toFixed(3)})*(uSwayAmp*ocH*ocH*ocGust*(0.35+ocSway));
                    transformed+=(ocWorld*mat3(ocM0,ocM1,ocM2))/ocScale;
                }`);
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
    function styleLand(root){
        styledMaterials=new Set();
        root.traverse(o=>{
            if(!o.isMesh)return;
            o.castShadow=!o.userData.fineDetail && !/gravel|grasses|folded|impressed|poppies|pastures|windbreaks|water/i.test(o.name);
            o.receiveShadow=true;
            const kind=foliageKindOf(o);
            const list=[].concat(o.material);
            let replaced=false;
            for(let i=0;i<list.length;i++){
                const m=list[i];
                if(m.map)m.map.anisotropy=4;
                if(/Far meadow|^Meadow$/.test(m.name))pigment(m);
                else if(/water/i.test(m.name))waterFinish(m);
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
        scene.add(root);
    }
    styleLand(land.scene);
    // Procedural scenery: a verge of grass tufts and a treeline that closes the horizon.
    // Both are generated here, so the page still loads without a single extra request.
    function swayMaterial(mat,key,cfg){
        mat.customProgramCacheKey=()=>key;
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
                diffuseColor.rgb*=mix(${cfg.shadeLow.toFixed(3)},${cfg.shadeHigh.toFixed(3)},vSway);`);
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
            const baseX=6+rnd()*(size-12);
            const tipX=baseX+(rnd()-.5)*24;
            const tipY=3+rnd()*24;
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
    let grass=null,treeline=null;
    function buildScenery(){
        if(grass){
            scene.remove(grass);grass.geometry.dispose();grass.material.map?.dispose();grass.material.dispose();grass=null;
        }
        if(treeline){
            scene.remove(treeline);treeline.geometry.dispose();treeline.material.dispose();treeline=null;
        }
        const tufts=scatterGrass(1337,1400,board);
        const grassMaterial=swayMaterial(new T.MeshStandardMaterial({
            map:grassTexture(),vertexColors:true,alphaTest:.45,side:T.DoubleSide,roughness:.95,metalness:0}),
            'orchard-grass-v1',{amp:.20,ref:.55,freq:2.4,shadeLow:.72,shadeHigh:1.04});
        grass=new T.Mesh(buildGrassGeometry(T,tufts),grassMaterial);
        grass.castShadow=false;grass.receiveShadow=true;
        scene.add(grass);
        const trees=treelinePlan(20240504,190,board);
        const treeMaterial=swayMaterial(new T.MeshStandardMaterial({
            vertexColors:true,roughness:.94,metalness:0,flatShading:true}),
            'orchard-treeline-v1',{amp:.26,ref:6.0,freq:.85,shadeLow:.74,shadeHigh:1.04});
        treeline=new T.Mesh(buildTreelineGeometry(T,trees),treeMaterial);
        treeline.castShadow=false;treeline.receiveShadow=false;
        scene.add(treeline);
    }
    buildScenery();
    const prototypes={},labelHeights={},tankPromises=new Map();
    // The tank models land after the landscape, so the rigs are installed later and the
    // scene runs without vehicles until they arrive.
    function installTank(gltf,expectedRig){
        gltf.scene.traverse(o=>{
            if(!o.userData.unitId)return;
            prototypes[o.userData.unitId]=o;
            labelHeights[o.userData.unitId]=new T.Box3().setFromObject(o).max.y+.28;
        });
        if(expectedRig && !prototypes[expectedRig])throw Error('Missing vehicle '+expectedRig);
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
                .then(gltf=>installTank(gltf,vehicles[t].rig))
                .catch(err=>{tankPromises.delete(t);throw err;});
            tankPromises.set(t,p);
        }
        await Promise.all(missing.map(t=>tankPromises.get(t)));
    }
    const units=new Map(),shells=new Map(),particles=[];
    // Smoke puffs are one draw call each, so a busy firefight needs a hard ceiling.
    const MAX_PARTICLES=480;
    function spawnParticle(type,seed,opts){
        if(particles.length>=MAX_PARTICLES)return null;
        const sprite=smokeSprite(type,seed);scene.add(sprite);
        const particle={sprite,...opts};particles.push(particle);return particle;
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
        const scale=2*Math.tan(camera.fov*Math.PI/360)/Math.max(1,canvas.clientHeight);
        tag.scale.set(70*scale,20*scale,1);
    }
    const tracer=new T.CylinderGeometry(.056,.009,1.48,10);
    const bulletMats=[0xffdc85,0xffa15b].map(color=>new T.MeshBasicMaterial({
        color,transparent:true,opacity:.80,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false}));
    const skipTrail=new T.MeshBasicMaterial({color:0xfff4c9,transparent:true,opacity:.94,
        blending:T.AdditiveBlending,depthWrite:false,toneMapped:false});
    const impacts=makeImpacts(scene,land.scene),trackEffects=makeTrackEffects(scene,T,board),flightUp=new T.Vector3(0,1,0),flightDir=new T.Vector3();
    let lastFrameTime=null;
    const flashLamp=new T.PointLight(0xffbc79,0,14,2);scene.add(flashLamp);
    const brickGeo=new T.CylinderGeometry(1,1,1,4);
    const stacks=[],brickMaterial=new T.MeshStandardMaterial({roughness:.94});
    const block=new T.Object3D(),missing=new T.Matrix4().makeScale(0,0,0);
    function updateCover(s){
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
                stack.position.set(b.x,board.terrainHeight(b.x,b.z),b.z);
                stack.castShadow=stack.receiveShadow=true;stacks.push(stack);scene.add(stack);
            }
            const stack=stacks[i];
            if(stack.userData.hp===b.hp)continue;
            stack.visible=b.hp>0;stack.userData.hp=b.hp;
            stack.userData.rows.forEach((matrix,n)=>stack.setMatrixAt(n,b.hp===1 && n>=30?missing:matrix));
            stack.instanceMatrix.needsUpdate=true;renderer.shadowMap.needsUpdate=true;
        }
    }
    // One hook for every vehicle surface: the same cloud shadow as the world plus Normandy dust
    // on the lower hull and on upward facing plates.
    const vehicleCache=new WeakMap();
    function vehicleMaterial(source){
        if(vehicleCache.has(source))return vehicleCache.get(source);
        const mat=source.clone();
        mat.customProgramCacheKey=()=>'orchard-vehicle-v1';
        mat.onBeforeCompile=shader=>{
            shader.uniforms.uCloudOffset=cloudOffset;
            shader.uniforms.uBoardMap={value:boardMap.tex};
            shader.uniforms.uBoardHalf={value:boardMap.half};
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
                        vec2 bEdge=abs(p.xz)-uBoardHalf;
                        float inBoard=1.0-smoothstep(-2.0,0.5,max(bEdge.x,bEdge.y));
                        vec2 bUv=clamp((p.xz+uBoardHalf)/(2.0*uBoardHalf),0.002,0.998);
                        float groundY=texture2D(uBoardMap,bUv).g*2.55-0.4;
                        float hAbove=max(0.0,p.y-groundY);
                        // Dry Normandy dust climbs the lower hull and settles on the upward plates.
                        float dirt=(1.0-smoothstep(0.22,1.85,hAbove))*(0.58+0.42*ocNoise(p.xz*3.1+p.y*2.0))*inBoard;
                        float upFace=smoothstep(0.42,0.96,ocN.y)*(0.24+0.30*ocNoise(p.xz*1.7+p.y))*inBoard;
                        float dust=clamp(dirt*0.78+upFace*0.42,0.0,0.80);
                        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.44,0.38,0.27),dust);
                        ocRoughShift=dust*0.26;
                    }`)
                .replace('#include <roughnessmap_fragment>',
                    '#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor+ocRoughShift,0.12,0.99);');
            injectCloudShade(shader);
        };
        mat.needsUpdate=true;
        vehicleCache.set(source,mat);
        return mat;
    }
    function model(v){
        const spec=vehicles[v.type],prototype=prototypes[spec.rig];
        if(!prototype)return null;
        const group=new T.Group(),vehicle=prototype.clone(true);
        vehicle.position.set(0,-.018,0);vehicle.rotation.set(0,0,0);vehicle.scale.setScalar(1);
        const rig={group,vehicle,wheels:[],belts:[],dustTracks:[],paintMeshes:[],startAngle:v.angle};
        const beltMeshes=new Set();
        vehicle.traverse(o=>{
            if(o.userData.turretId)rig.turret=o;
            if(o.userData.slide)rig.slide=o;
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
            if(o.isMesh){o.castShadow=true;o.receiveShadow=true;rig.paintMeshes.push(o);}
        });
        for(const mesh of rig.paintMeshes){
            if(beltMeshes.has(mesh))continue;
            const list=[].concat(mesh.material);
            let replaced=false;
            for(let i=0;i<list.length;i++){
                const styled=vehicleMaterial(list[i]);
                if(styled!==list[i]){list[i]=styled;replaced=true;}
            }
            if(replaced)mesh.material=Array.isArray(mesh.material)?list:list[0];
        }
        const pivot=new T.Group();
        pivot.position.set(spec.pivotX,spec.pivotZ,0);
        rig.slide.parent.add(pivot);pivot.add(rig.slide);
        rig.slide.position.sub(pivot.position);rig.pivot=pivot;
        group.add(vehicle);
        enhanceTankRig(rig,v,spec,T);
        rig.armorTag=new T.Sprite(armorLabel(v));
        rig.armorTag.position.y=Math.max(spec.top+.64,labelHeights[spec.rig]);
        rig.armorTag.visible=!v.player;
        group.add(rig.armorTag);
        scene.add(group);units.set(v.id,rig);return rig;
    }
    function sampleTracks(s,dt){
        const allies=s.allies??(s.ally?[s.ally]:[]);
        for(const v of [s.player,...allies,...s.enemies]){
            if(v.hp<=0)continue;
            const rig=units.get(v.id)||model(v);
            if(!rig)continue;
            trackEffects.stamp(v,rig,dt,s.time,board.terrainHeight,board.roadCover);
            for(const track of rig.dustTracks){
                const puff=sampleTrackDust(track,v,dt,s.time);
                if(!puff)continue;
                puff.sprite=smokeSprite('wake',puff.seed);
                scene.add(puff.sprite);particles.push(puff);
            }
        }
    }
    function syncVehicle(v,time,running,dt=1/60){
        const rig=units.get(v.id)||model(v);
        if(!rig)return;
        rig.group.position.set(v.x,board.terrainHeight(v.x,v.z),v.z);
        rig.group.rotation.y=-v.angle;
        if(rig.armorTag){
            rig.armorTag.visible=v.hp>0 && !v.player;
            if(rig.armorTag.visible){rig.armorTag.material=armorLabel(v);sizeTag(rig.armorTag);}
        }
        rig.turret.rotation.y=v.angle-v.gun;
        const age=time-v.fired;
        const kick=age<0?0:Math.min(1,age/.028)*Math.exp(-Math.max(0,age-.05)*4.6);
        rig.pivot.rotation.z=v.pitch;
        rig.slide.position.x=-rig.pivot.position.x-(.6+.0028*(vehicles[v.type].caliber??75))*kick;
        const brokenSide=(v.trackTimer>0)?(rig.brokenSide??0):0;
        for(const wheel of rig.wheels){
            if(brokenSide&&Math.sign(wheel.userData.wheelSide)===brokenSide)continue;
            const offset=wheel.userData.wheelSide*(rig.dustTracks[0]?Math.abs(rig.dustTracks[0].offset):0);
            wheel.rotation.z=-(v.travel-offset*(v.angle-rig.startAngle))/wheel.userData.rollingRadius;
        }
        for(const belt of rig.belts){
            if(brokenSide&&Math.sign(belt.offset)===brokenSide)continue;
            const travel=v.travel-belt.offset*(v.angle-rig.startAngle);
            const phase=travel/belt.pitch;
            belt.part.morphTargetInfluences[0]=phase-Math.floor(phase);
        }
        updateTankMotion(rig,v,dt,time,board.terrainHeight,running);
        if(running && v.hp>0){
            const pulse=Math.floor(time*4+v.id*.37);
            const moving=Math.abs(v.speed)>.2 || Math.abs(v.turnSpeed)>.2;
            const engineDamaged=(v.engineTimer??0)>0;
            if(pulse!==rig.exhaustPulse && (moving || engineDamaged || pulse%3===0)){
                const c=Math.cos(v.angle),a=Math.sin(v.angle),side=v.friendly?(pulse%2?.42:-.42):.58;
                const rear=vehicles[v.type].halfLength+.24;
                const x=v.x-rear*c-side*a,z=v.z-rear*a+side*c;
                spawnParticle('soot',pulse+v.id,{birth:time,life:engineDamaged?1.45:moving?1.04:.82,x,z,y:board.terrainHeight(v.x,v.z)+1.12,
                    dx:-c*.52+.17,dz:-a*.52+.08,rise:engineDamaged?1.35:moving?.57:.72,radius:engineDamaged?1.25:moving?.79:.51,
                    strength:engineDamaged?.48:moving?.23:.16,hot:false,ground:false,spin:.18*Math.sin(pulse)});
                if(engineDamaged&&pulse%4===0){
                    spawnParticle('fire',pulse+v.id+7,{birth:time,life:.55,x,z,y:board.terrainHeight(v.x,v.z)+1.05,
                        dx:-c*.2,dz:-a*.2,rise:1.9,radius:.55,strength:.7,hot:true,ground:false,spin:.2});
                }
            }
            rig.exhaustPulse=pulse;
            // A nearly finished tank trails smoke so the crew can read the state at a glance.
            if(v.hp<=1 && time-(rig.smokeAt??-9)>.35){
                rig.smokeAt=time;
                const c=Math.cos(v.angle),a=Math.sin(v.angle);
                const rear=vehicles[v.type].halfLength+.12;
                spawnParticle('soot',Math.floor(time*3)+v.id,{birth:time,life:1.7,x:v.x-rear*c,z:v.z-rear*a,
                    y:board.terrainHeight(v.x,v.z)+1.28,dx:-c*.28,dz:-a*.28,rise:1.75,radius:.95,strength:.34,hot:false,ground:false,spin:.1});
            }
        }
        if(v.destroyed!==undefined){
            if(!rig.charred){
                const copies=new Map(),char=new T.Color(0x3b3430);
                const burn=mat=>{
                    if(!copies.has(mat)){
                        const m=mat.clone();m.color.lerp(char,.76);m.metalness=.12;m.roughness=.91;
                        m.alphaHash=true;copies.set(mat,m);
                    }
                    return copies.get(mat);
                };
                rig.vehicle.traverse(o=>{if(o.isMesh && !o.userData.scar)o.material=Array.isArray(o.material)?o.material.map(burn):burn(o.material);});
                rig.charred=[...copies.values()];
            }
            const age=time-v.destroyed;
            for(const mat of rig.charred)mat.opacity=T.MathUtils.clamp((wreckLife-age)/.65,0,1);
            // A burnt out hull slumps and keeps burning for the rest of its short life.
            if(!rig.wreckPose){
                const seed=(v.id*37)%11;
                rig.wreckPose={yaw:(seed/11-.5)*.44,droop:-.10-(v.id%5)*.015};
            }
            rig.turret.rotation.y+=rig.wreckPose.yaw;
            rig.pivot.rotation.z=rig.wreckPose.droop;
            if(age<wreckLife-.7 && time-(rig.wreckSmokeAt??-9)>.22){
                rig.wreckSmokeAt=time;
                const c=Math.cos(v.angle),a=Math.sin(v.angle);
                const rear=vehicles[v.type].halfLength*.6;
                spawnParticle('soot',Math.floor(time*4)+v.id,{birth:time,life:1.55+((v.id*7)%5)*.16,
                    x:v.x-rear*c+((v.id*13)%7-3)*.22,z:v.z-rear*a+((v.id*11)%7-3)*.22,
                    y:board.terrainHeight(v.x,v.z)+1.72,dx:.26,dz:.14,rise:2.45,radius:1.45,strength:.46,hot:false,ground:false,spin:.12});
                if(v.id%2===0&&time-(rig.wreckFireAt??-9)>.5){
                    rig.wreckFireAt=time;
                    spawnParticle('fire',Math.floor(time*7)+v.id,{birth:time,life:.62,
                        x:v.x-rear*c,z:v.z-rear*a,y:board.terrainHeight(v.x,v.z)+1.55,dx:.18,dz:.1,rise:2.1,radius:.62,strength:.72,hot:true,ground:false,spin:.18});
                }
            }
        }
    }
    function burst(event,s){
        const {kind,x,y,z,angle,id}=event;
        if(kind==='handover'||kind==='loaded')return;
        if(!reducedMotion&&s.player){
            const d=Math.hypot(x-s.player.x,z-s.player.z);
            trauma=addTrauma(trauma,kind,d,{targetPlayer:event.targetPlayer,playerShot:event.playerShot});
        }
        if(kind==='hit'&&event.moduleHit==='tracks'){
            const rig=units.get(event.targetId);
            if(rig)rig.brokenSide=event.face==='left'?-1:event.face==='right'?1:(event.id%2?1:-1);
        }
        impacts.burst(event,units.get(event.targetId),board.terrainHeight(x,z));
        if(kind==='ricochet')return;
        let seed=id+1;
        const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
        const addPuff=(type,opts)=>{
            if(particles.length>=MAX_PARTICLES)return;
            const sprite=smokeSprite(type,id+particles.length+(opts.salt??0));scene.add(sprite);
            particles.push({sprite,...opts});
        };
        if(kind==='fire'){
            const heavyGun=vehicles[event.vehicleType]?.role==='重型'?1.24:1.0;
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
        const armor=kind==='hit'||kind==='glance'||blocked;
        const count=heavy?15:blocked?3:armor?4:7;
        for(let i=0;i<count;i++){
            if(particles.length>=MAX_PARTICLES)break;
            const hot=(armor||heavy)&&i<2;
            const type=hot?'flash':heavy||armor?'soot':kind==='brick'?'brick':'earth';
            const sprite=smokeSprite(type,id+i);scene.add(sprite);
            const a=rand()*Math.PI*2;
            const reach=(.65+rand()*1.8)*(heavy?1.4:blocked?.72:1);
            particles.push({sprite,birth:event.time+i*.005,life:hot?.083:.63+rand()*(heavy?1.4:blocked?.55:.91),
                x,z,y,dx:Math.cos(a)*reach,dz:Math.sin(a)*reach,
                rise:hot?.02:.64+rand()*(heavy?2.8:blocked?.95:1.52),radius:(hot?.92:.80)+rand()*(heavy?2.75:blocked?1.15:1.84),
                strength:hot?.98:blocked?.56:.72,hot,ground:false,spin:rand()-.5});
        }
        if(kind==='detonate'){
            // Cooked-off ammunition: a wide fireball over the whole hull.
            const wreck=s.wrecks.find(v=>v.id===event.targetId);
            const wx=wreck?wreck.x:x,wz=wreck?wreck.z:z;
            for(let i=0;i<26;i++){
                if(particles.length>=MAX_PARTICLES)break;
                const sprite=smokeSprite(i<10?'fire':i<16?'flash':'soot',id+i);scene.add(sprite);
                const a=rand()*Math.PI*2,reach=.4+rand()*3.4;
                particles.push({sprite,birth:event.time+i*.012,life:i<10?.62:1.7+rand()*.9,
                    x:wx+(rand()-.5)*1.6,z:wz+(rand()-.5)*1.4,y:board.terrainHeight(wx,wz)+.9+rand()*1.5,
                    dx:Math.cos(a)*reach,dz:Math.sin(a)*reach,rise:2.6+rand()*2.6,
                    radius:1.7+rand()*1.9,strength:.82,hot:i<10,ground:false,spin:rand()-.5});
            }
            flashLamp.position.set(wx,board.terrainHeight(wx,wz)+1.4,wz);flashLamp.userData.time=event.time;
            return;
        }
        if(kind==='respawn'){
            // The replacement vehicle rolls out of the treeline with a puff of dust.
            for(let i=0;i<14;i++){
                if(particles.length>=MAX_PARTICLES)break;
                const sprite=smokeSprite(i<4?'wash':'earth',id+i);scene.add(sprite);
                const a=rand()*Math.PI*2,reach=.8+rand()*2.6;
                particles.push({sprite,birth:event.time+i*.02,life:.8+rand()*.6,
                    x:x+Math.cos(a)*reach,z:z+Math.sin(a)*reach,y:board.terrainHeight(x,z)+.15,
                    dx:Math.cos(a)*.4,dz:Math.sin(a)*.4,rise:.5+rand()*.9,radius:1.1+rand()*1.2,
                    strength:.5,hot:false,ground:true,spin:rand()-.5});
            }
            return;
        }
        if(kind==='wreck'){
            const wreck=s.wrecks.find(v=>v.id===event.targetId);
            if(wreck)for(let i=0;i<16;i++){
                if(particles.length>=MAX_PARTICLES)break;
                const sprite=smokeSprite(i<4?'fire':'soot',id+i);scene.add(sprite);
                const life=i<4?.46:1.55+rand()*.68;
                particles.push({sprite,birth:event.time+.18*i,life,x:wreck.x+(rand()-.5)*1.25,
                    z:wreck.z+(rand()-.5)*.85,y:board.terrainHeight(wreck.x,wreck.z)+1.82,
                    dx:.46+rand()*.63,dz:.32+rand()*.45,rise:2.35+rand()*1.75,
                    radius:1.4+rand()*1.3,strength:.67,hot:false,ground:false,spin:rand()-.5});
            }
        }
    }
    function removeRig(r){
        scene.remove(r.group);r.charred?.forEach(mat=>mat.dispose());
    }
    function clear(){
        for(const r of units.values())removeRig(r);units.clear();impacts.clear();trackEffects.clear();
        for(const o of shells.values())scene.remove(o);shells.clear();
        for(const p of particles){scene.remove(p.sprite);p.sprite.material.dispose();}particles.length=0;
        flashLamp.userData.time=-9;shadowCenter.x=shadowCenter.z=Infinity;lastFrameTime=null;
    }
    const sight=new T.Vector3(),eye=new T.Vector3(),anchor=new T.Vector3(),desired=new T.Vector3();
    const focus=new T.Vector3(),marker=new T.Vector3(),reticle=document.querySelector('.reticle');
    const aimRange=document.getElementById('aim-range');
    const dispersionRing=document.getElementById('dispersion-ring');
    const dropTicks=[...document.querySelectorAll('.drop-ticks b[data-range]')];
    function computeCameraPose(s,aimYaw,aimPitch,time=s.time,withRecoil=false,showcase=null){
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
                if(board.terrainHeight(x,z)+Math.max(board.shellCoverHeight(x,z),brick?1.4:0)+.37>y)break;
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
        const heavy=Math.min(1.35,Math.max(.8,Math.sqrt((spec.caliber??75)/75)));
        const punch=withRecoil && age>=0 && age<.78?Math.min(1,age/.035)*Math.exp(-Math.max(0,age-.035)*6.2)*heavy:0;
        const ring=withRecoil && age>=0 && age<.78?Math.sin(age*34)*Math.exp(-age*7.2)*heavy:0;
        let minRange=2.0;
        if(follow){
            anchor.set(p.x,ground+spec.top+.65,p.z);
            const arm=Math.max(1,1.09/camera.aspect);
            const back=zoom?(4.4+spec.halfLength):(6.4+1.25*spec.halfLength);
            const lift=zoom?1.55:2.25*arm;
            desired.set(anchor.x-arm*back*aimDir.x,Math.max(ground+.8,anchor.y+lift-aimDir.y*back*.65),anchor.z-arm*back*aimDir.z);
            eye.copy(anchor);
            for(let i=1;i<=28;i++){
                const u=i/28,x=anchor.x+(desired.x-anchor.x)*u,z=anchor.z+(desired.z-anchor.z)*u,
                    y=anchor.y+(desired.y-anchor.y)*u;
                const brick=board.brickAt(s,x,z);
                if(board.terrainHeight(x,z)+Math.max(board.shellCoverHeight(x,z),brick?1.4:0)+.37>y)break;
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
            const jolt=withRecoil && age>=0 && age<.75?(.16*punch+.12*Math.sin(age*32)*Math.exp(-age*6.5)*heavy):0;
            const driveBob=.012*Math.sin(p.travel*3.2);
            const pivot=turretPivot(p,board);
            eye.set(pivot.x+.35*Math.cos(aimYaw)-aimDir.x*.24*punch,ground+spec.top+.24+driveBob+jolt,pivot.z+.35*Math.sin(aimYaw)-aimDir.z*.24*punch);
        }
        focus.set(eye.x+aimDir.x*120,eye.y+aimDir.y*120+(follow?2.4:3.0)*punch,eye.z+aimDir.z*120);
        if(withRecoil&&trauma>0.002){
            const shake=shakeOffset(trauma,time);
            eye.x+=shake.x;eye.y+=shake.y;eye.z+=shake.z;
        }
        return {eye:{x:eye.x,y:eye.y,z:eye.z},aimDir,minRange};
    }
    function solveAim(s,aimYaw,aimPitch){
        if(s.player.hp<=0)return {yaw:s.player.gun,pitch:0,target:{distance:0,target:'air',x:0,y:0,z:0}};
        const pose=computeCameraPose(s,aimYaw,aimPitch,s.time,false);
        const hit=traceAimRay(s,pose.eye,pose.aimDir,s.player,220,pose.minRange);
        const minConv=pose.minRange+5.5;
        const target=hit.distance<minConv?{
            x:pose.eye.x+pose.aimDir.x*minConv,
            y:pose.eye.y+pose.aimDir.y*minConv,
            z:pose.eye.z+pose.aimDir.z*minConv
        }:hit;
        const solved=solveGunAngles(s,s.player,target);
        return {...solved,target:hit};
    }
    function updateCamera(s,aimYaw,aimPitch,time=s.time,showcase=null){
        const pose=computeCameraPose(s,aimYaw,aimPitch,time,true,showcase);
        camera.position.copy(eye);camera.lookAt(focus);
        if(trauma>0.002)camera.rotateZ(trauma*trauma*.02*Math.sin(time*37.3));
        camera.updateMatrixWorld();
        if(pose.showcase){
            if(camera.fov!==44){camera.fov=44;camera.updateProjectionMatrix();}
            reticle.hidden=true;
            if(dispersionRing)dispersionRing.hidden=true;
            if(aimRange)aimRange.textContent='';
            sky.position.copy(camera.position);
            return;
        }
        const lens=zoom?(follow?28:24):(follow?49:46);
        if(camera.fov!==lens){camera.fov=lens;camera.updateProjectionMatrix();}
        const dead=s.player.hp<=0;
        const impact=dead?{x:eye.x,y:eye.y,z:eye.z,distance:0,target:'air'}:aimPoint(s,s.player,220);
        sight.set(impact.x,impact.y,impact.z);
        marker.copy(sight).project(camera);
        reticle.hidden=dead||marker.z>1;
        if(!reticle.hidden){
            reticle.style.left=Math.max(4,Math.min(96,50+50*marker.x))+'%';
            reticle.style.top=Math.max(4,Math.min(96,50-50*marker.y))+'%';
        }
        reticle.dataset.lock=impact.distance<8&&impact.target==='cover'?'blocked':'';
        reticle.dataset.pen=(impact.target==='enemy' && impact.penRating)?impact.penRating:'';
        const tanHalfFov=Math.tan(camera.fov*Math.PI/360),halfH=Math.max(1,canvas.clientHeight)*.5;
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
        if(aimRange)aimRange.textContent=impact.target!=='air'?Math.round(impact.distance)+' m':'';
        sky.position.copy(camera.position);
    }
    function syncShadows(s,time){
        const sx=Math.round(s.player.x/shadowTexel)*shadowTexel;
        const sz=Math.round(s.player.z/shadowTexel)*shadowTexel;
        const moved=Math.hypot(sx-shadowCenter.x,sz-shadowCenter.z)>=shadowTexel*.5;
        if(moved){
            shadowCenter.x=sx;shadowCenter.z=sz;
            sun.target.position.set(sx,0,sz);
            sun.position.set(sx-61,68,sz-30);
            sun.target.updateMatrixWorld();
        }
        if(moved || Math.abs(time-shadowTime)>.17 || time===0){
            renderer.shadowMap.needsUpdate=true;shadowTime=time;
        }
    }
    function draw(s,time=s.time,aim=null){
        if(lastDraw && lastDraw.mode!==s.mode)lastFrameTime=null;
        const frameDt=lastFrameTime===null?1/60:Math.min(.08,Math.max(0,time-lastFrameTime));
        lastFrameTime=time;
        lastDraw=s;lastAim=aim;
        sceneTime.value=time;waterTime.value=time;
        cloudOffset.value.set(WIND.x*CLOUD_SPEED*time,WIND.z*CLOUD_SPEED*time);
        trauma*=Math.exp(-frameDt*2.6);
        updateCover(s);
        updateCamera(s,aim?.yaw??s.player.gun,aim?.pitch??s.player.pitch,time,aim?.showcase??null);
        syncShadows(s,time);
        const allies=(s.allies??(s.ally?[s.ally]:[])).filter(v=>v.hp>0);
        const shown=[...(s.player.hp>0?[s.player]:[]),...allies,...s.enemies,
            ...s.wrecks.filter(v=>time-v.destroyed<wreckLife||(v.holdUntil??0)>time)];
        for(const [id,r] of units)if(!shown.some(v=>v.id===id)){removeRig(r);units.delete(id);}
        for(const v of shown)syncVehicle(v,time,s.mode==='playing',frameDt||1/60);
        for(const [id,m] of shells)if(!s.shells.some(b=>b.id===id)){scene.remove(m);shells.delete(id);}
        for(const b of s.shells){
            let m=shells.get(b.id);
            if(!m){
                m=new T.Group();m.add(prop.scene.clone(true));
                const trail=new T.Mesh(tracer,bulletMats[b.friendly?0:1]);trail.position.y=-1.0;
                m.add(trail);shells.set(b.id,m);scene.add(m);
            }
            m.visible=b.visible;
            if(['won','lost','draw'].includes(s.mode))m.visible=false;
            if(b.bouncedOff!==undefined){
                const trail=m.children[1];trail.material=skipTrail;trail.scale.set(1.25,1.85,1.25);trail.position.y=-1.21;
            }
            m.position.set(b.x,b.y,b.z);m.quaternion.setFromUnitVectors(flightUp,flightDir.set(b.dx,b.dy,b.dz));
        }
        for(const e of s.events)burst(e,s);
        impacts.update(time);trackEffects.update(time);
        for(let i=particles.length-1;i>=0;i--){
            const p=particles[i],u=(time-p.birth)/p.life;
            if(u>=1){scene.remove(p.sprite);p.sprite.material.dispose();particles.splice(i,1);continue;}
            p.sprite.visible=u>=0;if(u<0)continue;
            const thrust=1-Math.exp(-4*u),size=p.radius*(p.hot?1-u:.27+Math.sqrt(u));
            p.sprite.position.set(p.x+p.dx*thrust+.22*u*u,p.y+p.rise*u,p.z+p.dz*thrust-.10*u*u);
            p.sprite.scale.set(size*1.35,size*(p.aspect??(p.ground?.41:1)),1);
            p.sprite.material.opacity=p.strength*(p.hot?1-u:smokeFade(u));
            p.sprite.material.rotation=p.spin*(1+u);
        }
        flashLamp.intensity=Math.max(0,1-(time-(flashLamp.userData.time??-2))*14 )*46;
        renderer.render(scene,camera);
    }
    function projectPoint(x,y,z){
        marker.set(x,y,z).project(camera);
        return {x:50+50*marker.x,y:50-50*marker.y,visible:marker.z>=-1 && marker.z<=1 && Math.abs(marker.x)<=1.02 && Math.abs(marker.y)<=1.02};
    }
    function disposeObject(root){
        root.traverse(o=>{
            if(o.geometry)o.geometry.dispose();
            for(const m of [].concat(o.material??[])){
                for(const key of ['map','normalMap','roughnessMap','metalnessMap','emissiveMap','aoMap','alphaMap'])m[key]?.dispose?.();
                m.dispose();
            }
        });
    }
    // Swap the battlefield: the next landscape loads first, so a failed load keeps the old map.
    async function setMap(next){
        const nextLand=await loader.loadAsync(assets[next.glb]??'runtime/bocage/'+next.glb);
        const previous=land;
        land=nextLand;
        board=next.board;
        styleLand(land.scene);
        buildScenery();
        if(previous){
            scene.remove(previous.scene);
            disposeObject(previous.scene);
        }
        impacts.setLand(land.scene);
        trackEffects.setBoard(board);
        const nextMap=makeBoardMap();
        boardMap.tex.dispose();
        boardMap.tex=nextMap.tex;
        boardMap.half=nextMap.half;
        uBoardMap.value=nextMap.tex;
        uBoardHalf.value=nextMap.half;
        if(board.plaza)uPlaza.value.set(board.plaza[0],board.plaza[1],board.plaza[2],board.plaza[3]);
        else uPlaza.value.set(0,0,0,0);
        uHasPlaza.value=board.plaza?1:0;
        shadowCenter.x=shadowCenter.z=Infinity;
        shadowTime=-9;
        clear();
    }
    // The battle can only start once the opening tank models are in place.
    async function loadTanks(){
        const buffers=await initialTankBuffers;
        const gltfs=await tracker.parseGroup('tanks',buffers);
        initialList.forEach((t,i)=>{
            installTank(gltfs[i],vehicles[t].rig);
            tankPromises.set(t,Promise.resolve());
        });
    }
    return {draw,clear,sampleTracks,solveAim,projectPoint,setMap,loadTanks,ensureTanks,hasTank,setCamera(chase,magnify){follow=chase;zoom=magnify;}};
}
