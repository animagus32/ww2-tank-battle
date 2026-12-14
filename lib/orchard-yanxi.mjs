// Carry the Blender print into the live view. The glTF stores linear pigment in
// COLOR_0, with feathered alpha at the foot of the mountains and ragged paths.
const wash=`
    varying vec3 vPaperPoint;
    float inkHash(vec2 p){
        vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
    }
    float inkWash(vec2 p){
        vec2 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(inkHash(i),inkHash(i+vec2(1,0)),f.x),
                   mix(inkHash(i+vec2(0,1)),inkHash(i+1.),f.x),f.y);
    }
`;
// Two crossing bundles of pulled pulp, following print_surface.py. Keep the
// grain fixed to the sheet, independent of the mesh size and camera zoom.
const fibre=(hash,noise)=>`
    vec2 paperUV=gl_FragCoord.xy;
    float tooth=${hash}(paperUV);
    vec2 strand=mat2(.94,-.32,.32,.94)*paperUV;
    float pulp=${noise}(strand*vec2(.095,.67));
    float weft=${noise}(strand.yx*vec2(.16,.58));
    float grain=.033*(tooth-.5)-.044*(max(pulp-.62,0.)+.65*max(weft-.62,0.)-.085);
    gl_FragColor.rgb+=grain*vec3(.95,1.,1.08);
`;

export const yanxiSky=`
    float cloud=fbm(d.xz*vec2(3.6,3.)+d.y*vec2(1.2,14.));
    vec3 blank=mix(vec3(.979,.960,.904),vec3(.776,.841,.831),smoothstep(.04,.78,y));
    gl_FragColor=vec4(blank+vec3((cloud-.55)*.059),1.);
    ${fibre('hash','noise')}
    return;
`;

const tones={
    mist:`
        // Preserve the authored valley alpha, sharpening only the nearest
        // granite spurs. Fog in the gaps breaks at different elevations.
        float ridge=smoothstep(68.,310.,length(vViewPosition));
        float foot=1.-smoothstep(4.,20.+ridge*13.,vPaperPoint.y+stain*7.);
        vec2 slope=vec2(vPaperPoint.x+.75*vPaperPoint.z,vPaperPoint.y);
        float drag=inkWash(slope*vec2(.48,.087)+.24*stain);
        float pooled=smoothstep(.24,.74,drag)*(.42+.58*diffuseColor.a);
        outgoingLight=dye*mix(vec3(.63,.76,.78),vec3(1.),ridge*.53+.47*(1.-pooled));
        outgoingLight=mix(outgoingLight,vec3(.935,.91,.81),foot*.56+ridge*.19);
    `,
    water:`
        // Broken sky strokes in two scales. The underlying bank wash is
        // already painted into the river mesh by landscape._stream_wash.
        vec2 stream=vPaperPoint.xz;
        float drift=inkWash(stream*vec2(.18,.56)+vec2(-.09,.13)*inkTime);
        vec2 crests=vec2(stream.x+.24*stream.y,stream.y-.24*stream.x)*
            vec2(1.36,6.2)+vec2(.19,-.41)*inkTime+drift*2.2;
        float glimmer=inkWash(crests);
        float glint=smoothstep(.74,.91,glimmer)*(1.-smoothstep(.32,1.4,length(fwidth(crests))));
        float pool=smoothstep(.37,.78,drift+.21*stain);
        outgoingLight=mix(dye,outgoingLight,.52)*vec3(.54,.88,.95);
        outgoingLight*=1.-.28*pool;
        outgoingLight=mix(outgoingLight,vec3(.87,.91,.78),.31*glint+.073*(1.-pool));
    `,
    road:`
        float shoulder=1.-smoothstep(.46,.84,diffuseColor.a);
        outgoingLight*=vec3(.84,.82,.76)*(1.-.21*shoulder);
    `,
    earth:`
        float bank=1.-smoothstep(-1.43,-.29,vPaperPoint.y+.27*stain);
        outgoingLight*=mix(vec3(1.,1.03,1.06),vec3(.56,.65,.64),bank);
    `,
    paint:`
        // A broken indigo edge on the eaves. The gate and arch stay distinct
        // from the pale bridge even under the warm afternoon sun.
        float nib=1.-saturate(dot(normal,normalize(vViewPosition)));
        float base=1.-smoothstep(.16,1.41,vPaperPoint.y+.19*stain);
        outgoingLight*=vec3(.82,.88,.92)*(1.-.26*nib*nib-.27*base);
        // Follow the 22 staggered stone courses of crossings.stone_bridge.
        // Loose apricot petals collect along the upstream rail as in spring.py.
        vec2 deck=vPaperPoint.xz+vec2(60.,-5.);
        vec2 pixel=max(fwidth(deck),vec2(.001));
        if(deck.x>0. && deck.x<24. && abs(deck.y)<5.4 &&
            abs(vPaperPoint.y-.338-2.05*pow(max(0.,sin(deck.x*.1308997)),1.5))<.10){
            float course=deck.x*(22./24.);
            float joint=abs(fract(course+.5)-.5);
            float z=deck.y+.48*mod(floor(course),2.);
            float crossJoint=min(abs(z-.1),min(abs(abs(z)-2.1),abs(abs(z)-3.9)));
            vec2 gap=vec2(joint,crossJoint);
            vec2 seam=1.-smoothstep(vec2(.008),.013+pixel*.72,gap);
            float closeUp=1.-smoothstep(.12,.48,max(pixel.x,pixel.y));
            outgoingLight*=1.-.42*max(seam.x,seam.y)*closeUp;
            vec2 p=deck*2.67;
            float seed=inkHash(floor(p));
            vec2 petal=fract(p)-.27-.46*vec2(seed,inkHash(floor(p)+7.));
            petal.y+=petal.x*(seed-.5)*1.6;
            float cluster=1.-smoothstep(.26,2.48,abs(deck.y+4.52-.13*deck.x));
            float bloom=1.-smoothstep(.103,.18+.79*pixel.x,length(petal*vec2(.84,1.48)));
            vec3 blossom=mix(vec3(.21,.035,.046),vec3(.98,.48,.34),seed);
            outgoingLight=mix(outgoingLight,blossom,bloom*cluster*closeUp);
        }
    `
};

function finish(material,kind,clock){
    const mist=kind==='mist';
    material.toneMapped=false;
    material.metalness=0;
    material.roughness=1;
    material.fog=!mist;
    material.customProgramCacheKey=()=> 'yanxi-wash-v2-'+kind;
    material.onBeforeCompile=shader=>{
        shader.uniforms.inkTime=clock;
        shader.vertexShader='varying vec3 vPaperPoint;\n'+shader.vertexShader.replace(
            '#include <begin_vertex>',`
            #include <begin_vertex>
            vec4 pagePos=vec4(transformed,1.);
            #ifdef USE_INSTANCING
                pagePos=instanceMatrix*pagePos;
            #endif
            vPaperPoint=(modelMatrix*pagePos).xyz;`);
        shader.fragmentShader=wash+'uniform float inkTime;\n'+shader.fragmentShader
            .replace('#include <opaque_fragment>',`
                vec2 uvInk=vPaperPoint.xz+vPaperPoint.y*vec2(.57,.83);
                float stain=inkWash(uvInk*.69)+.53*inkWash(uvInk*2.41)-.765;
                float streak=(inkWash(uvInk*vec2(6.,1.6))-.5)*
                    (1.-smoothstep(.07,.34,length(fwidth(uvInk))));
                // The distant sun is drawn on the paper behind the mist.
                bool sunDisk=vPaperPoint.y>55. && diffuseColor.r>diffuseColor.g*1.7;
                vec3 dye=diffuseColor.rgb;
                ${kind==='mist'||kind==='water'?'':'outgoingLight=mix(dye,outgoingLight,.68);'}
                ${tones[kind]??''}
                outgoingLight*=1.+.277*stain+.126*streak;
                ${kind==='paint'?`if(sunDisk){
                    vec3 disc=vPaperPoint-vec3(306.,85.,-131.);
                    float fleck=inkWash(disc.zy*.84)-.5;
                    outgoingLight=dye*(1.+.22*fleck-.38*smoothstep(17.15,17.8,length(disc)));
                }`:''}
                #include <opaque_fragment>`)
            .replace('#include <fog_fragment>',`
                if(!sunDisk){
                    #include <fog_fragment>
                }
                ${fibre('inkHash','inkWash')}`);
    };
}

export function finishYanxi(root,clock){
    const done=new Set();
    root.traverse(mesh=>{
        if(!mesh.isMesh)return;
        const material=mesh.material;
        const kind=material.name.slice('Yanxi '.length);
        mesh.castShadow=kind==='paint'||kind==='foliage';
        mesh.receiveShadow=kind!=='mist';
        if(!done.has(material)){
            finish(material,kind,clock);
            done.add(material);
        }
    });
}
