import * as T from '../runtime/vendor/fleet-three.mjs';
import {MeshoptDecoder} from '../runtime/vendor/meshopt-decoder.mjs';
import {smokeFade,smokeSprite} from './orchard-fx.mjs';

const $ = id => document.getElementById(id);
const stage = $('stage'), canvas = $('orbit'), plate = $('plate');
const views = [...document.querySelectorAll('button[data-view]')];
const switchButton = $('switch'), playButton = $('play'), slider = $('scrub'), mix = $('mix');
let active = views[0], viewer, pending, live = false, sound = false, generation = 0;
const stamp = t => '0'+Math.floor(t/60)+':'+String(Math.floor(t)%60).padStart(2,'0');

function notice(text) {
    $('message').textContent = text;
    $('message').hidden = !text;
}
function displayView(button) {
    active = button;
    const {view,title,note} = button.dataset;
    for (const control of views) control.setAttribute('aria-pressed',String(control === active));
    plate.src = button.querySelector('img').src;
    plate.alt = title+'。'+note;
    stage.dataset.view = view;
    $('plate-no').textContent = '0'+(views.indexOf(button)+1)+' / 04';
    $('view-name').textContent = title;
    $('view-note').textContent = note;
    if (live) viewer?.frame();
}
function showMode(on) {
    canvas.hidden = !on;
    plate.hidden = on;
    $('transport').hidden = $('reset').hidden = !on;
    $('stage-mode').textContent = on ? '三维沙盘' : 'Blender 定格';
    $('switch-label').textContent = on ? '返回定格' : '自由环绕';
    switchButton.setAttribute('aria-pressed',String(on));
}
function playbackLabel(playing,label) {
    playButton.textContent = label;
    playButton.setAttribute('aria-pressed',String(playing));
}
function leaveViewer() {
    generation++;
    live = false;
    viewer?.freeze();
    playbackLabel(false,'▶ 播放交锋');
    showMode(false);
    notice('');
}

function addMist(anchor) {
    const kind=anchor.userData.cue;
    if (kind==='clods') return;
    if (Number.isFinite(anchor.userData.birth)) {
        const sprite=smokeSprite(kind,anchor.userData.seed);
        sprite.scale.setScalar(2.8);
        anchor.add(sprite);
        return sprite;
    }
    const count=kind==='wake' ? 4 : 2;
    for(let i=0;i<count;i++){
        const t=i/(count-1),sprite=smokeSprite(kind,i+2);
        if(kind==='wake'){
            sprite.position.set(-.5-2.2*t,.25+.36*t,-.12*t);
            sprite.scale.set(1.4+.8*t,.65+.54*t,1);
            sprite.material.opacity=.23;
        }else{
            sprite.position.set(.18+.38*t,0,0);
            sprite.scale.setScalar(.76-.21*t);
            sprite.material.opacity=.84;
        }
        anchor.add(sprite);
    }
}

async function createViewer() {
    const packed=$('bocage-assets');
    const url=packed ? JSON.parse(packed.textContent)['le-verger.glb'] : 'runtime/bocage/le-verger.glb';
    const {scene:model,animations}=await new T.GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
    const gallery=new Map(), shots=[], effects=[], hulls=[];
    model.traverse(node => {
        const {viewId,cutTime,caption,cue}=node.userData;
        if (viewId || Number.isFinite(cutTime)) {
            const camera=node.isCamera ? node : node.children.find(n=>n.isCamera);
            if (viewId) gallery.set(viewId,{camera,distance:node.userData.focusDistance,poster:node.userData.posterTime});
            if (Number.isFinite(cutTime)) shots.push({camera,start:cutTime,caption});
        }
        if (cue) effects.push(node);
        if (node.userData.unitId) hulls.push(node);
        if (node.isMesh) {
            node.castShadow=!/Lane_gravel|Grasses|Individual_folded|Impressed_track|Paired_wheels|poppies/i.test(node.name);
            node.receiveShadow=true;
            for (const m of [].concat(node.material)) if (m.map) m.map.anisotropy=4;
        }
    });
    shots.sort((a,b)=>a.start-b.start);
    const smoke=new Map();
    for (const anchor of effects) {
        anchor.traverse(node=>{if(node.isMesh) node.castShadow=false;});
        const sprite=addMist(anchor);
        if (sprite) smoke.set(anchor,sprite);
    }
    // Soft contact under the shoes survives the larger field's shadow-map texel size.
    const pad=document.createElement('canvas'); pad.width=128;pad.height=64;
    const brush=pad.getContext('2d');
    brush.scale(2,1);
    const falloff=brush.createRadialGradient(32,32,7,32,32,32);
    falloff.addColorStop(0,'rgba(33,25,13,.46)');
    falloff.addColorStop(.64,'rgba(33,25,13,.35)');
    falloff.addColorStop(1,'rgba(33,25,13,0)');
    brush.fillStyle=falloff; brush.fillRect(0,0,64,64);
    const padMaterial=new T.MeshBasicMaterial({map:new T.CanvasTexture(pad),transparent:true,depthWrite:false,
        polygonOffset:true,polygonOffsetFactor:-1});
    for(const hull of hulls){
        const contact=new T.Mesh(new T.PlaneGeometry(6.7,3.65),padMaterial);
        contact.rotation.x=-Math.PI/2;contact.position.y=.052;hull.add(contact);
    }
    if (gallery.size!==views.length || !shots.length || !animations.length) throw Error('Incomplete orchard sequence');

    const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
    renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.5));
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.type=T.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate=false;
    renderer.toneMapping=T.ACESFilmicToneMapping;
    const scene=new T.Scene();
    scene.background=new T.Color(0x303d3e);
    scene.add(model);
    const muzzleLight=new T.PointLight(0xffbd81,0,8,2);
    scene.add(muzzleLight);
    const sun=new T.DirectionalLight(0xffdfb2,2.9);
    sun.position.set(-43,49,-20);
    sun.castShadow=true;
    Object.assign(sun.shadow.camera,{left:-47,right:47,top:42,bottom:-42,near:1,far:135});
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.mapSize.set(2048,2048);
    sun.shadow.normalBias=.025; sun.shadow.bias=-.00018;
    const bounce=new T.DirectionalLight(0xdce7f4,1.16);
    bounce.position.set(4,8,11);
    scene.add(sun,sun.target,bounce,new T.HemisphereLight(0xfff0da,0x958d72,1.37));
    const floor=new T.Mesh(new T.PlaneGeometry(550,550),new T.MeshStandardMaterial({color:0x35403c,roughness:1}));
    floor.rotation.x=-Math.PI/2; floor.position.y=-.994; floor.receiveShadow=true;
    scene.add(floor);
    scene.fog=new T.FogExp2(0x344043,.006);
    const camera=new T.PerspectiveCamera(38,1,.10,650);
    const orbit=new T.OrbitControls(camera,canvas);
    orbit.minDistance=2.0; orbit.maxDistance=126; orbit.maxPolarAngle=Math.PI*.496; orbit.enablePan=false;

    const clip=animations[0], duration=Math.round(clip.duration*24)/24;
    const poster=gallery.get('encounter').poster, tracks=clip.tracks.map(track=>{
        const split=track.name.lastIndexOf('.');
        const property=model.getObjectByName(track.name.slice(0,split))?.[track.name.slice(split+1)];
        if (property?.fromArray) return {apply:v=>property.fromArray(v),sample:track.createInterpolant()};
        if (Array.isArray(property) || ArrayBuffer.isView(property)) {
            return {apply:v=>{for(let i=0;i<v.length;i++) property[i]=v[i];},sample:track.createInterpolant()};
        }
        throw Error('Missing animated node '+track.name);
    });
    const fps=24;
    slider.max=Math.round(duration*fps);
    slider.step=1;
    slider.dataset.fps=fps;
    let time=poster, running=false, preview=true, follow=true, updating=false, request=0;
    let origin=0, startTime=0, speed=Number($('rate').value), lastShadow=-10;
    let currentCamera;
    const direction=new T.Vector3();
    function shotAt(t) {
        return shots.findLast(shot=>shot.start<=t) ?? shots[0];
    }
    function paint() {
        if (live && !updating) renderer.render(scene,camera);
    }
    function fitLens() {
        if (!currentCamera) return;
        const fit=Math.max(1,(16/9)/camera.aspect);
        camera.fov=T.MathUtils.radToDeg(2*Math.atan(Math.tan(T.MathUtils.degToRad(currentCamera.fov)/2)*fit));
        camera.updateProjectionMatrix();
    }
    function applyCamera() {
        const preset=gallery.get(active.dataset.view);
        const director=active.dataset.view==='encounter' && !preview;
        const source=director ? shotAt(time).camera : preset.camera;
        if (currentCamera!==source) { currentCamera=source; fitLens(); }
        source.getWorldPosition(camera.position);
        source.getWorldDirection(direction);
        orbit.target.copy(camera.position).addScaledVector(direction,director ? 16 : preset.distance);
        updating=true;
        orbit.update();
        updating=false;
    }
    function size() {
        const w=stage.clientWidth,h=stage.clientHeight;
        camera.aspect=w/h;
        renderer.setSize(w,h,false);
        fitLens();
        paint();
    }
    function draw(t,forceShadow=false) {
        time=Math.min(duration,Math.max(0,t));
        for (const track of tracks) track.apply(track.sample.evaluate(time));
        muzzleLight.intensity=0;
        for (const e of effects) {
            const sprite=smoke.get(e);
            if (sprite) {
                const {birth,life,gain,seed}=e.userData, age=(time-birth)/life;
                e.visible=age>0 && age<1;
                if(e.visible){
                    sprite.material.opacity=gain*smokeFade(age);
                    sprite.material.rotation=(seed%15-7)*.08+age*((seed%2 ? -.29 : .36));
                }
            } else {
                e.visible=e.scale.x>.006;
                if(e.visible && e.userData.cue==='flash'){
                    e.getWorldPosition(muzzleLight.position);
                    muzzleLight.intensity=24*e.scale.x**2;
                }
            }
        }
        if (follow) applyCamera();
        if (forceShadow || Math.abs(time-lastShadow)>.13) {
            renderer.shadowMap.needsUpdate=true; lastShadow=time;
        }
        slider.value=Math.round(time*fps);
        $('clock').value=stamp(time)+' / '+stamp(duration);
        $('chapter').textContent=preview ? '交锋定格' : shotAt(time).caption;
        paint();
    }
    function frame() {
        follow=true;
        draw(time,true);
    }
    function syncAudio(seek=false) {
        if (!sound || !running || !soundReady) {mix.pause();return;}
        mix.playbackRate=speed;
        if (seek || Math.abs(mix.currentTime-time)>.22) mix.currentTime=time;
        if (mix.paused && !mix.ended) mix.play().catch(()=>{});
    }
    function tick(now) {
        if (!running) return;
        draw(startTime+(now-origin)*speed/1000);
        if (time>=duration) {
            pause();
            playbackLabel(false,'重播交锋');
        } else {
            syncAudio();
            request=requestAnimationFrame(tick);
        }
    }
    function pause() {
        running=false;
        cancelAnimationFrame(request);
        mix.pause();
        playbackLabel(false,'继续播放');
    }
    function seek(t) {
        preview=false;
        startTime=Math.max(0,Math.min(duration,t)); origin=performance.now();
        draw(startTime,true); syncAudio(true);
        playbackLabel(running,running ? '暂停交锋' : time>=duration ? '重播交锋' : '继续播放');
    }
    function freeze() {
        pause(); preview=true; follow=true;
        draw(poster,true);
    }
    function togglePlay() {
        if (running) {pause();return;}
        startTime=preview || time>=duration ? 0 : time;
        preview=false; running=true; origin=performance.now();
        playbackLabel(true,'暂停交锋');
        draw(startTime,true);syncAudio(true);
        request=requestAnimationFrame(tick);
    }
    orbit.addEventListener('start',()=>{follow=false;});
    orbit.addEventListener('change',paint);
    canvas.addEventListener('keydown',event=>{
        if (!live) return;
        if (event.key==='Home') {event.preventDefault();frame();return;}
        const offset=camera.position.clone().sub(orbit.target);
        const polar=new T.Spherical().setFromVector3(offset);
        switch(event.key){
            case 'ArrowLeft': polar.theta-=.10;break;
            case 'ArrowRight': polar.theta+=.10;break;
            case 'ArrowUp': polar.phi-=.075;break;
            case 'ArrowDown': polar.phi+=.075;break;
            case '+': case '=': polar.radius/=1.12;break;
            case '-': polar.radius*=1.12;break;
            default:return;
        }
        event.preventDefault(); follow=false;
        polar.phi=T.MathUtils.clamp(polar.phi,.03,orbit.maxPolarAngle);
        polar.radius=T.MathUtils.clamp(polar.radius,orbit.minDistance,orbit.maxDistance);
        camera.position.copy(orbit.target).add(offset.setFromSpherical(polar));orbit.update();
    });
    new ResizeObserver(size).observe(stage);
    document.addEventListener('visibilitychange',()=>{if(document.hidden && running) pause();});
    size();freeze();
    return {frame,freeze,seek,togglePlay,syncAudio,setRate(value){
        startTime=time; origin=performance.now(); speed=value; syncAudio(true);
    }};
}

async function enterViewer(play=false) {
    const ticket=++generation;
    switchButton.disabled=playButton.disabled=true;
    notice('正在打开果园战场…');
    try{
        pending??=createViewer();
        viewer=await pending;
        if(generation!==ticket)return;
        live=true;showMode(true);viewer.frame();notice('');
        if(play)viewer.togglePlay();
    }catch(error){
        console.error(error);pending=null;leaveViewer();
        notice('三维战场暂时无法显示，可切换下方四张定格或重试。');
    }finally{
        switchButton.disabled=playButton.disabled=false;
    }
}

for(const button of views)button.addEventListener('click',()=>displayView(button));
switchButton.addEventListener('click',()=>live ? leaveViewer() : enterViewer());
playButton.addEventListener('click',()=>live ? viewer.togglePlay() : enterViewer(true));
$('reset').addEventListener('click',()=>viewer.frame());
slider.addEventListener('input',()=>viewer?.seek(Number(slider.value)/Number(slider.dataset.fps)));
$('rate').addEventListener('change',()=>viewer?.setRate(Number($('rate').value)));
// A Blob URL supports accurate seeking even on static hosts without HTTP byte ranges.
let soundReady=mix.src.startsWith('data:'), soundLoad;
$('sound').addEventListener('click',async()=>{
    sound=!sound;
    $('sound').textContent=sound ? '声音开' : '声音关';
    $('sound').setAttribute('aria-pressed',String(sound));
    if (sound && !soundReady) {
        try {
            soundLoad??=fetch(mix.src).then(response=>{
                if (!response.ok) throw Error('Soundtrack unavailable');
                return response.blob();
            }).then(blob=>{mix.src=URL.createObjectURL(blob); soundReady=true;});
            await soundLoad;
        } catch {
            soundLoad=null; sound=false;
            $('sound').textContent='声音关';
            $('sound').setAttribute('aria-pressed','false');
            notice('音轨暂时无法载入，点击声音按钮可重试。');
        }
    }
    viewer?.syncAudio(true);
});
canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault();leaveViewer();switchButton.disabled=playButton.disabled=true;
    notice('图形设备已中断，已切回 Blender 定格。');
});
canvas.addEventListener('webglcontextrestored',()=>{switchButton.disabled=playButton.disabled=false;notice('');});
displayView(active);
