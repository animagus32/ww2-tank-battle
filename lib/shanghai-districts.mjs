// Animated scenery has no local timers. All poses are functions of the replay
// clock, including the ferries, the transport convoy and the closing shot.
import * as T from '../runtime/vendor/fleet-three.mjs';
import {MILLS,PIERS,PROPS,LIMITS} from './shanghai-field.mjs';
import {inForeground} from './shanghai-camera.mjs';
import {crossings} from './shanghai-crossings.mjs';
import {cityTrim} from './shanghai-trim.mjs';

const clamp=f=>Math.max(0,Math.min(1,f));
const smooth=f=>clamp(f)**2*(3-2*clamp(f));
const lerp=(a,b,t)=>a+(b-a)*t;

export function sailing(goal,now){
    if(goal?.status!=='saved')return {dx:0,dz:0,angle:0};
    const age=Math.max(0,now-goal.doneAt);
    // Pull away from the quay into the clear channel before passing the
    // neighbouring berths. Leave the river well outside the visible district.
    const f=smooth(age/6);
    return {dx:Math.min(164,6*f+Math.max(0,age-4)*3.8),dz:-12*f,
        angle:.83*Math.sin(Math.PI*f)};
}

// Use a pivot in world space because gltfpack keeps quantized mesh transforms.
function pivot(map,node,x,z){
    const group=new T.Group();
    group.position.set(x,0,z);map.add(group);
    node.position.x-=x;node.position.z-=z;
    group.add(node);
    return group;
}

function cutaway(group,bridge=false){
    const materials=new Map();
    group.traverse(o=>{
        if(!o.isMesh)return;
        const m=o.material;
        if(!materials.has(m)){
            const clone=m.clone();
            clone.onBeforeCompile=m.onBeforeCompile;
            clone.customProgramCacheKey=m.customProgramCacheKey;
            materials.set(m,clone);
        }
        o.material=materials.get(m);
    });
    return value=>{
        const fade=value<1;
        for(const m of materials.values()){
            if(m.transparent!==fade){
                m.transparent=fade;m.depthWrite=!fade;m.needsUpdate=true;
            }
            m.opacity=value;
        }
        if(!bridge)group.visible=value>.005;
    };
}

function surveyBoard(scene){
    const paper=document.createElement('canvas');
    paper.width=paper.height=1024;
    const c=paper.getContext('2d');
    c.fillStyle='#203530';c.fillRect(0,0,1024,1024);
    for(let i=0;i<1024;i+=32){
        c.fillStyle=i%128?'#324540':'#455a4e';
        c.fillRect(i,0,1,1024);c.fillRect(0,i,1024,1);
    }
    for(let i=0;i<=1024;i+=128)for(let j=0;j<=1024;j+=128){
        c.fillStyle='#92946c';c.fillRect(i-4,j,9,1);c.fillRect(i,j-4,1,9);
    }
    const tex=new T.CanvasTexture(paper);
    tex.colorSpace=T.SRGBColorSpace;
    const ground=new T.Mesh(new T.PlaneGeometry(1024,1024),new T.MeshBasicMaterial({
        map:tex,toneMapped:false,fog:false}));
    ground.rotation.x=-Math.PI/2;ground.position.y=-2.82;scene.add(ground);
    // At command height, fade distant facades into the same survey paper
    // as the district selector. Project this border onto the ground so that
    // it follows the map under rotation, panning and zooming.
    const {x1,x2,z1,z2}=LIMITS;
    const edge=new T.Mesh(new T.PlaneGeometry(2048,2048),new T.ShaderMaterial({
        transparent:true,depthTest:false,depthWrite:false,
        uniforms:{paper:{value:tex},weight:{value:0},extent:{value:new T.Vector2((x2-x1)/2,(z2-z1)/2)}},
        vertexShader:`varying vec2 point;
            void main(){
                point=position.xy;
                gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
            }`,
        fragmentShader:`varying vec2 point;
            uniform sampler2D paper;
            uniform vec2 extent;
            uniform float weight;
            void main(){
                vec2 gap=abs(point)-extent;
                float fade=smoothstep(-1.,23.,max(gap.x,gap.y));
                if(fade<=0.)discard;
                vec3 grid=texture2D(paper,fract(.5+point/384.)).rgb;
                gl_FragColor=vec4(grid*.58,fade*weight);
                #include <colorspace_fragment>
            }`
    }));
    edge.rotation.x=-Math.PI/2;
    edge.position.set((x1+x2)/2,0,(z1+z2)/2);
    edge.renderOrder=200;
    scene.add(edge);
    return (atlas,command,elevation)=>{
        ground.visible=atlas;
        edge.visible=command&&elevation>42;
        if(edge.visible)edge.material.uniforms.weight.value=smooth((elevation-42)/62);
    };
}

function pools(scene,fixtures){
    // One draw for all the warm pools of light along the quays.
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=96;
    const c=canvas.getContext('2d'),grad=c.createRadialGradient(48,48,0,48,48,48);
    for(const [stop,ink] of [[0,'#fffbe3'],[.24,'#ffe197bb'],[.64,'#ffcc7e49'],[1,'#e8bc8000']])grad.addColorStop(stop,ink);
    c.fillStyle=grad;c.fillRect(0,0,96,96);
    const tex=new T.CanvasTexture(canvas);
    const material=new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,
        toneMapped:false,blending:T.AdditiveBlending});
    const ground=new T.InstancedMesh(new T.PlaneGeometry(),material,fixtures.length);
    ground.frustumCulled=false;
    const obj=new T.Object3D();
    obj.rotation.x=-Math.PI/2;
    fixtures.forEach(([x,z,,r],i)=>{
        obj.position.set(x,.067,z);obj.scale.set(r,r,1);obj.updateMatrix();
        ground.setMatrixAt(i,obj.matrix);
    });
    scene.add(ground);
    return ground;
}

export function districts(scene,map){
    const find=name=>map.getObjectByName('GEO-'+name.replaceAll(' ','_'))??map.getObjectByName('GEO-'+name);
    const trim=cityTrim(map),switchLayout=crossings(map);
    const workshops=MILLS.map((_,i)=>find('Mill'+i));
    const passages=MILLS.map((_,i)=>{
        const shell=find('ConquestShell'+i);
        return shell&&cutaway(shell);
    });
    const board=surveyBoard(scene);
    const skyline=find('River distances');
    const poolLight=new T.PointLight(0xffd993,0,16,1.5);
    scene.add(poolLight);
    const shells=MILLS.map((_,i)=>cutaway(find('Shell'+i)));
    const power=MILLS.map((_,i)=>find('Power'+i));
    const bridge=['Bridge uprights','Cantilever walks and lamps'].map(key=>cutaway(find(key),true));
    const ferry=pivot(map,find('Ferry'),-55,66);
    const ships=PIERS.map((x,i)=>pivot(map,find('Steamer'+i),x,70));
    const truck=find('Convoy');
    const trucks=[truck,truck.clone()];map.add(trucks[1]);
    const stall=find('Stall');
    const stands=PROPS.filter(p=>p.kind==='stall').map((p,i)=>{
        const item=i?stall.clone():stall;
        if(i)map.add(item);
        item.position.x+=p.x-51;item.position.z+=p.z-15;
        return {id:p.id,item};
    });
    const lamps=[...[-89,-74,-46,-11,11,34,60,86].map(x=>[x,77.1,4.36,12]),
        ...[-74,-46,-11].flatMap(x=>[93.36,134.64].map(z=>[x,z,4.36,14])),
        ...[-7.75,7.75].flatMap(x=>[51,60,69].map(z=>[x,z,2.5,8])),
        ...PIERS.flatMap(x=>[[x,101,5,15],[x,131,5,13]]),
        ...MILLS.flatMap(x=>[95,103,111,119,127].map(z=>[x,z,6.5,8]))];
    const lights=pools(scene,lamps);
    const lit=[];
    map.traverse(node=>{
        if(node.isMesh&&['Glass','Light','Paper'].includes(node.material.name))lit.push(node.material);
    });
    const lanterns=[...new Set(lit)];
    const detail=['Timber shops and shutters','Gutters, castings and rail joints','Press and rickshaws',
        'Signs balconies water towers and carts','Tram street dormers and skylights'].map(find).filter(Boolean);
    const fleet={ships,ferry};
    return function update(s,t,mode,unit,camera,closing,day){
        const {night,dusk}=day;
        const conquest=s.stage==='conquest',title=mode==='title',atlas=mode==='atlas';
        board(atlas,conquest&&mode==='overview',camera.position.y);
        if(skyline)skyline.visible=!atlas;
        poolLight.intensity=unit?.type&&mode!=='ending'?15*night:0;
        if(unit)poolLight.position.set(unit.x+Math.sin(unit.heading)*3,4.7,unit.z-Math.cos(unit.heading)*3);
        const drive=mode==='drive',eye=camera.position;
        trim(day,mode,eye);
        for(const m of lanterns){
            const glass=m.name==='Glass',lamp=m.name==='Light';
            m.emissive.setHex(glass?0x251607:lamp?0xff9b3e:0xd89549);
            m.emissiveIntensity=(glass?.51:1.36)*night+dusk*.19+(lamp?.31:0)*(1-night-dusk);
        }
        lights.visible=night+dusk>0;
        lights.material.opacity=.46*night+.14*dusk;
        for(const o of detail)o.visible=!atlas&&eye.z<156&&eye.y<190;
        const overhead=mode==='overview'||mode==='bridge';
        const onSpan=drive&&unit&&Math.abs(unit.x)<12&&unit.z>31&&unit.z<89;
        // The rear camera fits under the truss. Only cut the bridge away
        // when looking through its roof or through one of the side rails.
        const obstruction=onSpan?smooth(Math.max(eye.y-4.4,Math.abs(eye.x)-3.8)):0;
        for(const fade of bridge)fade(overhead&&eye.y>56 ? .36 : 1-.88*obstruction);
        MILLS.forEach((x,i)=>{
            const d=unit?Math.max(Math.abs(unit.x-x)-6,Math.abs(unit.z-114)-20):90;
            // Keep the lintel, windows and trusses when the view fits through
            // the central aisle. Only cut away a roof the camera is above, or
            // a side wall between the camera and the selected vehicle.
            const inside=smooth((6.4-eye.y)/1.1)*smooth((6.2-Math.abs(eye.x-x))/1.2);
            const exposeFloor=overhead&&eye.y>13||conquest&&title&&i===0;
            const opacity=drive?Math.max(inside,smooth((d-1)/9)):exposeFloor?0:1;
            const replaced=conquest&&!!passages[i];
            workshops[i].visible=!replaced;
            shells[i](replaced?0:opacity);
            passages[i]?.(replaced?opacity:0);
            power[i].visible=!replaced&&(s.stage!=='mill'||s.goals[i].status!=='lost');
        });
        for(const {id,item} of stands)item.visible=s.walls.find(w=>w.id===id)?.hp>0;
        for(const o of trucks)o.visible=false;
        if(s.stage==='bridge'){
            const rolling=title?[{x:-2,z:53,heading:Math.PI},{x:2,z:61,heading:Math.PI}]
                :s.goals.filter(g=>g.status==='active');
            for(const [i,g] of rolling.entries()){
                if(drive&&unit?.type&&inForeground(eye,unit,g))continue;
                const o=trucks[i];o.visible=true;o.position.set(g.x,.055,g.z);o.rotation.y=-g.heading;
            }
        }
        ferry.position.x=-60+21*Math.sin(t*.091);
        ferry.rotation.y=Math.cos(t*.091)<0?Math.PI:0;
        ferry.position.y=.096*Math.sin(t*1.77);ferry.rotation.z=.01*Math.sin(t);
        let lead=null;
        // If the last berth was lost, the winning vessel may already be
        // off-screen. Reprise the actual last successful departure.
        const lastSaved=mode==='ending'?s.goals.findLast(g=>g.status==='saved'):null;
        ships.forEach((o,i)=>{
            const goal=s.stage==='port'?s.goals[i]:null;
            const {dx,dz,angle}=sailing(goal,goal&&goal===lastSaved?goal.doneAt+closing:t);
            o.position.set(PIERS[i]+dx,Math.sin(2*t+i)*.048,70+dz);
            o.rotation.y=angle;
            o.rotation.x=goal?.status==='lost'?.13:Math.sin(t+i)*.012;
            if(goal?.status==='lost')o.position.y-=.68;
            o.visible=o.position.x<146;
            if(goal?.status==='saved')lead=o.position;
        });
        switchLayout(conquest,t,ferry,ships,overhead,eye,unit);
        if(mode==='ending'&&lead){
            const k=smooth(closing/6);
            camera.position.set(lead.x+lerp(20,9,k),lerp(9,19,k),lead.z-lerp(17,34,k));
            camera.lookAt(lead.x-2,1.9,lead.z);
        }
        return fleet;
    };
}
