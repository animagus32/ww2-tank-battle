import * as T from '../runtime/vendor/fleet-three.mjs';
import {smokeFade,smokeSprite} from './orchard-fx.mjs';
import {height,roadHalfWidth} from './tank-race-course.mjs';

const axis=new T.Vector3(1,0,0);
const direction=new T.Vector3();
const unitOrb=new T.SphereGeometry(1,10,7);
const hot=new T.MeshBasicMaterial({color:0xffedb3,toneMapped:false});
const steel=new T.MeshStandardMaterial({color:0x524c44,metalness:.48,roughness:.48});
const dirt=new T.MeshStandardMaterial({color:0x796247,roughness:1});

// Each section joins the two tracks' previous contact patches to their current
// positions. That leaves a pair of continuous arcs when the tail slides sideways.
export function makeDriftTracks(scene) {
    const capacity=160,vertices=8;
    const dynamicDraw=0x88e8; // WebGL DYNAMIC_DRAW, omitted from the compact Three exports.
    const geometry=new T.BufferGeometry();
    const positions=new T.BufferAttribute(new Float32Array(capacity*vertices*3),3).setUsage(dynamicDraw);
    const uvs=new T.BufferAttribute(new Float32Array(capacity*vertices*2),2).setUsage(dynamicDraw);
    const inks=new T.BufferAttribute(new Float32Array(capacity*vertices*2),2).setUsage(dynamicDraw);
    const indices=[];
    for(let i=0;i<capacity*2;i++){
        const n=i*4;indices.push(n,n+1,n+2,n+2,n+1,n+3);
    }
    geometry.setIndex(indices);
    geometry.setAttribute('position',positions);geometry.setAttribute('uv',uvs);geometry.setAttribute('ink',inks);
    const material=new T.ShaderMaterial({
        transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
        uniforms:{clock:{value:0},soil:{value:new T.Color(0x4c3d30)}},
        vertexShader:`attribute vec2 ink; uniform float clock; varying vec2 trackUv; varying float opacity;
            void main(){trackUv=uv; opacity=ink.y*(1.-smoothstep(3.,5.,clock-ink.x));
                gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader:`uniform vec3 soil; varying vec2 trackUv; varying float opacity;
            void main(){float u=trackUv.x, v=trackUv.y;
                float edge=smoothstep(0.,.14,min(u,1.-u)+.045*sin(3.2*v+u*9.));
                float ridge=.5+.5*cos(6.283*(v+.36*abs(u-.5)));
                float tread=mix(.60,1.,smoothstep(.28,.64,ridge)*(1.-smoothstep(.14,.65,fwidth(v))));
                gl_FragColor=vec4(soil,opacity*edge*tread);
                #include <colorspace_fragment>
            }`
    });
    const mesh=new T.Mesh(geometry,material);
    mesh.name='Drift tread imprints';mesh.frustumCulled=false;scene.add(mesh);
    let next=0,count=0,connected=false,phase=0,lastStamp=-Infinity;
    const current=new Float32Array(12),previous=new Float32Array(12);
    function reset() {
        next=0;count=0;connected=false;phase=0;lastStamp=-Infinity;
        mesh.visible=false;geometry.setDrawRange(0,0);
    }
    function update(r,pose,time,slip,surface,{halfLength,halfWidth}) {
        material.uniforms.clock.value=time;
        mesh.visible=time-lastStamp<5;
        if(slip<.09 || surface==='timber' || r.finish!==null){connected=false;return;}
        const tx=Math.cos(pose.yaw),tz=Math.sin(pose.yaw);
        for(let i=0;i<4;i++){
            const side=(i<2?-1:1)*halfWidth*.81+(i%2?1:-1)*halfWidth*.19;
            const x=pose.x-tx*halfLength*.68-tz*side,z=pose.z-tz*halfLength*.68+tx*side;
            const lane=r.lane+(z-pose.z)*pose.tx-(x-pose.x)*pose.tz;
            const onRoad=Math.abs(lane)<roadHalfWidth(r.distance);
            current[i*3]=x;current[i*3+1]=height(x,z)+(onRoad?.137:.045);current[i*3+2]=z;
        }
        if(connected){
            const stride=Math.hypot(current[0]-previous[0],current[2]-previous[2]);
            if(stride<.48)return;
            if(stride<6){
                for(let track=0;track<2;track++){
                    for(let corner=0;corner<4;corner++){
                        const src=corner<2?previous:current,edge=corner%2;
                        const point=(track*2+edge)*3,index=next*vertices+track*4+corner;
                        positions.setXYZ(index,src[point],src[point+1],src[point+2]);
                        uvs.setXY(index,edge,phase+(corner<2?0:stride/.29));
                        inks.setXY(index,time,(surface==='grass'?.39:.64)*slip);
                    }
                }
                positions.needsUpdate=true;uvs.needsUpdate=true;inks.needsUpdate=true;
                count=Math.min(capacity,count+1);next=(next+1)%capacity;
                geometry.setDrawRange(0,count*12);mesh.visible=true;lastStamp=time;
                phase=(phase+stride/.29)%256;
            }
        }
        previous.set(current);connected=true;
    }
    reset();
    return {reset,update};
}

function makeRound() {
    const group=new T.Group();
    const body=new T.Mesh(unitOrb,steel);
    body.scale.set(.29,.088,.088);
    group.add(body);
    const tail=new T.Mesh(unitOrb,hot);
    tail.position.x=-.21;tail.scale.set(.073,.071,.071);
    group.add(tail);
    const geometry=new T.CylinderGeometry(.073,.009,1,8,1,true).rotateZ(-Math.PI/2).translate(-.5,0,0);
    const colors=[],pos=geometry.attributes.position;
    for(let i=0;i<pos.count;i++)colors.push(1,.56,.14,Math.max(0,pos.getX(i)+1)*.83);
    geometry.setAttribute('color',new T.Float32BufferAttribute(colors,4));
    const streak=new T.Mesh(geometry,new T.MeshBasicMaterial({
        vertexColors:true,transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false
    }));
    streak.position.x=-.22;
    group.add(streak);group.visible=false;group.name='Flying shell';
    return {group,streak};
}
function puffs(group,kind,count) {
    return Array.from({length:count},(_,i)=>{
        const puff=smokeSprite(kind,i);
        group.add(puff);return puff;
    });
}
function muzzleBurst(scene) {
    const group=new T.Group(), flame=new T.Group();
    const halo=smokeSprite('flash',2);
    flame.add(halo);
    const core=new T.Mesh(unitOrb,hot);
    core.position.x=.60;core.scale.set(.9,.30,.30);flame.add(core);
    group.add(flame);
    const gas=puffs(group,'plume',6), wake=puffs(group,'wash',4);
    group.name='Muzzle blast';group.visible=false;scene.add(group);
    return {group,flame,halo,gas,wake};
}
function impactBurst(scene) {
    const group=new T.Group(),flash=smokeSprite('flash',0);
    group.add(flash);
    const cloud=puffs(group,'earth',5);
    const fragments=Array.from({length:7},()=>{
        const chip=new T.Mesh(unitOrb,hot);
        group.add(chip);return chip;
    });
    group.name='Shell impact';group.visible=false;scene.add(group);
    return {group,flash,cloud,fragments};
}
function place(burst,e,time) {
    burst.born=time;
    burst.group.position.set(e.x,e.y,e.z);
    burst.group.rotation.y=-Math.atan2(e.dz,e.dx);
    burst.phase=(Math.floor(time*60)+e.owner*13)*2.40;
}
function drawMuzzle(b,time) {
    const age=time-b.born;
    b.group.visible=age>=0 && age<1.6;
    if(!b.group.visible)return;
    b.flame.visible=age<.085;
    if(b.flame.visible){
        const t=age/.085;
        b.flame.scale.setScalar(1.12-.86*t);
        b.halo.position.x=.78;
        b.halo.scale.setScalar(2.25-.7*t);
        b.halo.material.opacity=.92*(1-t);
    }
    for(const [i,p] of b.gas.entries()){
        const t=age/(1.15+.08*i), a=b.phase+i*2.4, spread=.16+age*.67;
        const forward=(.25+i*.16)+(1-Math.exp(-age*4))*(.9+i*.36);
        p.position.set(forward,forward*b.slope+age*(.62+i*.055)+Math.sin(a)*spread,
            Math.cos(a)*spread+age*.30);
        p.scale.setScalar((.64+i*.10)+age*(1.65+i*.09));
        p.material.rotation=a+.30*age;
        p.material.opacity=smokeFade(t)*(.52-.035*i);
    }
    for(const [i,p] of b.wake.entries()){
        const t=age/.82,side=i%2?1:-1;
        p.position.set(-.25+.49*i,b.floor+.13+.28*age,side*(.48+2.65*(1-Math.exp(-age*3))));
        p.scale.set(1.05+age*2,.42+age*.80,1);
        p.material.opacity=smokeFade(t)*.28;
    }
}
function drawImpact(b,time) {
    const age=time-b.born;
    b.group.visible=age>=0 && age<1.12;
    if(!b.group.visible)return;
    b.flash.visible=b.armor && age<.11;
    b.flash.scale.setScalar(1.65-age*4);
    for(const [i,p] of b.cloud.entries()){
        const a=b.phase+i*2.4,rad=.14+age*(.9+i*.15);
        p.position.set(Math.cos(a)*rad,age*(.9+i*.19)+.10,Math.sin(a)*rad);
        p.scale.setScalar((b.armor?.35:.55)+age*(1.25+i*.18));
        p.material.opacity=smokeFade(age/(.80+i*.08))*(b.armor?.32:.58);
    }
    for(const [i,f] of b.fragments.entries()){
        const t=age/(.22+i*.025);
        f.visible=t<1;
        if(!f.visible)continue;
        const a=b.phase+i*2.4,speed=2+i*.61;
        const vx=Math.cos(a)*speed-1.1,vz=Math.sin(a)*speed,vy=1.65+i*.39;
        f.position.set(vx*age,vy*age-5*age*age,vz*age);
        f.quaternion.setFromUnitVectors(axis,direction.set(vx,vy-10*age,vz).normalize());
        const k=1-t;
        f.scale.set((b.armor?.27:.095)*k,.036*k,.036*k);
    }
}

export function makeRaceEffects(scene,count) {
    function addRound(){
        const round=makeRound();scene.add(round.group);return round;
    }
    const rounds=Array.from({length:count},addRound);
    const muzzles=Array.from({length:count},()=>muzzleBurst(scene));
    const impacts=Array.from({length:count*2},()=>impactBurst(scene));
    let nextImpact=0;
    function reset(){
        for(const b of [...muzzles,...impacts]){b.born=-Infinity;b.group.visible=false;}
        for(const r of rounds)r.group.visible=false;
        nextImpact=0;
    }
    function event(e,time){
        if(e.kind==='shot'){
            const b=muzzles[e.owner];
            place(b,e,time);
            b.slope=e.dy;
            b.flame.rotation.z=Math.asin(e.dy);
            b.floor=height(e.x,e.z)+.13-e.y;
        }else if(e.kind==='impact'){
            const b=impacts[nextImpact++%impacts.length];
            place(b,e,time);b.armor=e.surface==='armor';
            for(const p of b.cloud)p.material.color.setHex(b.armor?0x96938b:0xaa8e67);
            for(const f of b.fragments)f.material=b.armor?hot:dirt;
        }
    }
    function draw(race){
        // A distant missed shot may still be visible after its owner reloads.
        while(rounds.length<race.shells.length)rounds.push(addRound());
        for(const [i,round] of rounds.entries()){
            const s=race.shells[i];round.group.visible=!!s;
            if(!s)continue;
            round.group.position.set(s.x,s.y,s.z);
            round.group.quaternion.setFromUnitVectors(axis,direction.set(s.dx,s.dy,s.dz).normalize());
            round.streak.scale.x=Math.min(s.travel,1.35);
        }
        for(const b of muzzles)drawMuzzle(b,race.time);
        for(const b of impacts)drawImpact(b,race.time);
    }
    reset();
    return {reset,event,draw};
}
