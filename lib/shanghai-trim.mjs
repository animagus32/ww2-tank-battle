// Small fittings tied to the named Blender landmarks. Each repeated family is
// baked into one static instance buffer; there are no per-lamp light sources.
import * as T from '../runtime/vendor/fleet-three.mjs';
import {MILLS,PIERS} from './shanghai-field.mjs';

function fittings(parent,geo,material,items){
    const mesh=new T.InstancedMesh(geo,material,items.length);
    const obj=new T.Object3D(),color=new T.Color();
    items.forEach(([ink,x,y,z,w,h,d,roll=0],i)=>{
        obj.position.set(x,y,z);obj.scale.set(w,h,d);obj.rotation.z=roll;
        obj.updateMatrix();mesh.setMatrixAt(i,obj.matrix);mesh.setColorAt(i,color.setHex(ink));
    });
    mesh.receiveShadow=true;
    parent.add(mesh);
    return mesh;
}

function bridgeTrim(parent,beam,iron){
    const edges=[],rivets=[];
    for(let j=0;j<9;j++){
        const z=42+4.5*j,h=4.4+2.8*Math.sin(Math.PI*j/8);
        for(const s of [-1,1]){
            const x=5.9*s;
            for(const face of [-1,1]){
                const front=z+.445*face;
                edges.push([0x577672,x,h-.37,front,.59,1.24,.035],
                    [0x45665e,x,(h-.91)/2,z+.165*face,.44,h-.91,.07]);
                for(const dx of [-.182,.182]){
                    for(let k=0;k<4;k++)rivets.push([0xa8a084,x+dx,h+.12-k*.31,front+face*.024,.064,.064,.049]);
                }
                for(let y=1.66;y<h-1.1;y+=.42)rivets.push([0x829182,x,y,z+face*.21,.055,.055,.038]);
            }
        }
        for(const dy of [-.179,.18]){
            if(j===0)for(const s of [-1,1])edges.push([0x58756e,s*4.25,h+dy,z,3.12,.057,.45]);
            else edges.push([0x58756e,0,h+dy,z,11.62,.057,.45]);
        }
        if(j===0||j===8){
            for(const side of [-1,1]){
                const face=z+.257*side;
                for(const dy of [-.473,.473])edges.push([0xc6a16a,0,4.47+dy,face,5.15,.035,.028]);
                for(const sign of [-1,1]){
                    edges.push([0xc6a16a,sign*2.554,4.47,face,.035,.96,.028]);
                    for(const dy of [-.34,.34])rivets.push([0xd3ae6d,sign*2.42,4.47+dy,face,.071,.071,.032]);
                }
            }
        }
    }
    fittings(parent,beam,iron,edges);
    fittings(parent,new T.SphereGeometry(1,6,4),iron,rivets);
}

function lamps(parent,beam,iron){
    // Bamboo ribs, painted silk, darkened brass collars and tassels outside
    // the counters. The rails sit above the shop awnings, clear of the street.
    const paper=document.createElement('canvas');
    paper.width=128;paper.height=256;
    const c=paper.getContext('2d');
    const g=c.createLinearGradient(0,0,0,256);
    for(const [p,ink] of [[0,'#601911'],[.22,'#cd3222'],[.52,'#f85229'],[.83,'#c72a1a'],[1,'#591911']])g.addColorStop(p,ink);
    c.fillStyle=g;c.fillRect(0,0,128,256);
    for(let i=0;i<256;i+=12){
        c.fillStyle='#290b0a66';c.fillRect(0,i,128,2);
        c.fillStyle='#ffd69544';c.fillRect(0,i+2,128,2);
    }
    for(const y of [49,54,201,206]){
        c.fillStyle='#ffc65a';c.fillRect(0,y,128,2);
    }
    const tex=new T.CanvasTexture(paper);
    tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;
    const silk=new T.MeshStandardMaterial({map:tex,emissiveMap:tex,emissive:0xffbd82,roughness:.86});
    const rails=[],shades=[],caps=[];
    for(const [s,anchor,z] of [[1,-7.51,11],[-1,7.51,12.2],[1,-7.51,-10],[-1,7.51,-17],
        [1,-7.51,-41],[-1,7.51,-45],[-1,-18.5,11.6],[-1,-18.5,-8],[1,18.5,13]]){
        const x=anchor+s*1.54;
        rails.push([0x583b2b,anchor+s*.81,5.22,z,1.99,.13,.14],
            [0x463326,anchor+s*.55,4.91,z,1.39,.095,.104,s*.53],
            [0x252725,x,4.91,z,.039,.6,.039]);
        shades.push([0xffffff,x,4.21,z,.417,.574,.417]);
        for(const dy of [-.53,.53])caps.push([0xc18a39,x,4.21+dy,z,.209,.113,.209]);
        caps.push([0xb53219,x,3.45,z,.063,.373,.063],[0xe8b44b,x,3.57,z,.082,.073,.082]);
    }
    fittings(parent,beam,iron,rails);
    fittings(parent,new T.SphereGeometry(1,16,12),silk,shades);
    fittings(parent,new T.CylinderGeometry(1,1,1,10),iron,caps);
    return silk;
}

function quay(parent,beam,iron,lights){
    // Suspended work lights above the dock, following the sag of the cable.
    const cables=[],bulbs=[];
    for(const x of PIERS.slice(0,-1)){
        const point=t=>7.99-2.39*Math.sin(Math.PI*t);
        for(let i=0;i<20;i++){
            const a=point(i/20),b=point((i+1)/20);
            cables.push([0x302820,x+1.3*(i+.5),(a+b)/2,79.05,Math.hypot(1.3,b-a)+.02,.041,.041,Math.atan2(b-a,1.3)]);
            if(i%4!==2)continue;
            const u=x+i*1.3;
            cables.push([0x442e20,u,a-.124,79.05,.04,.28,.04],[0x553d24,u,a-.27,79.05,.53,.087,.42]);
            bulbs.push([0xffd095,u,a-.368,79.05,.137,.169,.137]);
            lights.push([u,a-.37,79.05,3.7]);
        }
    }
    fittings(parent,beam,iron,cables);
    const glass=new T.MeshStandardMaterial({roughness:.31,emissive:0xffba64});
    fittings(parent,new T.SphereGeometry(1,8,6),glass,bulbs);
    return glass;
}

// One depth-tested light card per fixture. The centre is offset slightly
// towards the camera to clear the lampshade, but still disappears behind walls.
function lamplight(parent,positions){
    const mat=new T.ShaderMaterial({
        uniforms:{strength:{value:0}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
        vertexShader:`
            varying vec2 offset;
            varying float fade;
            void main(){
                vec4 p=modelViewMatrix*instanceMatrix[3];
                offset=uv*2.-1.;
                fade=smoothstep(.6,3.,-p.z)*(1.-smoothstep(58.,142.,-p.z));
                p.xy+=position.xy*instanceMatrix[0].x;
                p.z+=.33;
                gl_Position=projectionMatrix*p;
            }`,
        fragmentShader:`
            varying vec2 offset;
            varying float fade;
            uniform float strength;
            void main(){
                float r=length(offset);
                float glow=exp(-r*5.)*.69+exp(-r*r*152.)*.84;
                gl_FragColor=vec4(1.,.62,.25,glow*fade*strength);
            }`
    });
    const mesh=new T.InstancedMesh(new T.PlaneGeometry(),mat,positions.length);
    const dummy=new T.Object3D();
    positions.forEach(([x,y,z,r],i)=>{
        dummy.position.set(x,y,z);dummy.scale.setScalar(r);dummy.updateMatrix();
        mesh.setMatrixAt(i,dummy.matrix);
    });
    parent.add(mesh);
    return strength=>{
        mesh.visible=strength>0;
        mat.uniforms.strength.value=strength;
    };
}

export function cityTrim(map){
    const beam=new T.CylinderGeometry(Math.SQRT1_2,Math.SQRT1_2,1,4,1,false,Math.PI/4);
    const iron=new T.MeshStandardMaterial({roughness:.74,metalness:.11,flatShading:true});
    bridgeTrim(map.getObjectByName('GEO-Bridge_uprights'),beam,iron);
    const north=new T.Group(),south=new T.Group();
    map.add(north,south);
    const lights=[];
    const silk=lamps(north,beam,iron),glass=quay(south,beam,iron,lights);
    for(const x of PIERS)for(const z of [101.7,130.3])lights.push([x,5.15,z,5]);
    const dock=lamplight(south,lights);
    const mills=lamplight(map,MILLS.flatMap(x=>[94.72,102.72,110.72,118.72,126.72].flatMap(z=>
        [x-7.1,x,x+7.1].map(u=>[u,6.4,z,6.8]))));
    return ({night,dusk},mode,eye)=>{
        north.visible=mode!=='atlas'&&eye.y<95&&eye.z<106;
        south.visible=mode!=='atlas'&&eye.z>-17;
        silk.emissiveIntensity=.24+1.48*night+.43*dusk;
        glass.emissiveIntensity=3.2*night+.84*dusk;
        dock(.91*night+.48*dusk);
        mills(eye.y>8?0:.18+.68*night+.65*dusk);
    };
}
