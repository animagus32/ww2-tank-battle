import * as T from '../runtime/vendor/fleet-three.mjs';

export const coal=0x25252b, iron=0x444952, brass=0xbf9550, cream=0xe5d4b0, pine=0x906440;
export const light=color=>color+0x1000000;
const tau=Math.PI*2;

// Merge each prop into a single vertex-painted mesh. One extra attribute stores
// light emission. This leaves the base paint usable by the fracture renderer.
export function parts(){
    const pos=[],colors=[],tri=[],glow=[],color=new T.Color();
    function face(points,hex){
        color.setHex(hex&0xffffff);
        const p=pos.length/3;
        for(const v of points){pos.push(...v);colors.push(color.r,color.g,color.b);glow.push(hex>0xffffff?1:0);}
        for(let j=2;j<points.length;j++)tri.push(p,p+j-1,p+j);
    }
    function box(x,y,z,w,h,d,hex,yaw=0,roll=0){
        const c=Math.cos(yaw),s=Math.sin(yaw),u=Math.cos(roll),v=Math.sin(roll);
        const corners=Array.from({length:8},(_,i)=>{
            const a=(i&1?w:-w)/2,b=(i&2?h:-h)/2,j=(i&4?d:-d)/2,k=a*u-b*v;
            return [x+k*c-j*s,y+a*v+b*u,z+k*s+j*c];
        });
        for(const f of [[0,2,3,1],[4,5,7,6],[0,4,6,2],[1,3,7,5],[0,1,5,4],[2,6,7,3]])
            face(f.map(i=>corners[i]),hex);
    }
    function rod(a,b,r,hex,n=6,end=r){
        const start=new T.Vector3(...a),dir=new T.Vector3(...b).sub(start).normalize();
        const u=new T.Vector3(...(Math.abs(dir.x)<.8?[1,0,0]:[0,1,0])).cross(dir).normalize();
        const v=u.clone().cross(dir);
        const rim=(p,d)=>Array.from({length:n},(_,i)=>{
            const o=new T.Vector3(...p);
            return o.addScaledVector(u,d*Math.cos(i*tau/n)).addScaledVector(v,d*Math.sin(i*tau/n)).toArray();
        });
        const low=rim(a,r),high=rim(b,end);
        face(low,hex);face(high.slice().reverse(),hex);
        for(let i=0;i<n;i++){
            const j=(i+1)%n;
            face([low[i],high[i],high[j],low[j]],hex);
        }
    }
    function post(x,y,z,r,h,tint,n,end){rod([x,y,z],[x,y+h,z],r,tint,n,end);}
    function wheel(x,y,z,r,hex){
        const pole=(d)=>[x,y,z+d*r];
        rod(pole(-.32),pole(.32),r,hex,12);
        rod(pole(-.35),pole(.35),r*.61,0x716d61,9);
        rod(pole(-.37),pole(.37),r*.26,iron,6);
    }
    function bake(name='Campaign prop'){
        const g=new T.BufferGeometry();
        g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
        g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
        g.setIndex(tri);g.computeVertexNormals();
        const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.78,side:T.DoubleSide});
        if(glow.includes(1)){
            g.setAttribute('illuminated',new T.Float32BufferAttribute(glow,1));
            mat.onBeforeCompile=shader=>{
                shader.vertexShader='attribute float illuminated; varying float shine;\n'+shader.vertexShader
                    .replace('#include <begin_vertex>', '#include <begin_vertex>\n shine=illuminated;');
                shader.fragmentShader='varying float shine;\n'+shader.fragmentShader
                    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance+=diffuseColor.rgb*shine*2.2;');
            };
        }
        const o=new T.Mesh(g,mat);
        o.name=name;o.castShadow=o.receiveShadow=true;
        return o;
    }
    return {box,face,rod,post,wheel,bake};
}
