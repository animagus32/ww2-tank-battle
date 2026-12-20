import * as T from '../runtime/vendor/fleet-three.mjs';

// One vertex-colour draw per exposed room, road section or obstruction.
function assembly(material,build){
    const points=[],colors=[],color=new T.Color();
    function box(x,y,z,w,h,d,tone,yaw=0,tilt=0){
        const corners=[],c=Math.cos(yaw),s=Math.sin(yaw),b=Math.sin(tilt),a=Math.cos(tilt);
        for(const k of [-d/2,d/2])for(const j of [-h/2,h/2])for(const i of [-w/2,w/2]){
            const u=i*a-j*b;
            corners.push([x+u*c-k*s,y+i*b+j*a,z+u*s+k*c]);
        }
        color.setHex(tone);
        for(const [i,j,k,l] of [[0,2,3,1],[4,5,7,6],[0,4,6,2],[1,3,7,5],[0,1,5,4],[2,6,7,3]]){
            for(const index of [i,j,k,i,k,l]){
                points.push(...corners[index]);
                colors.push(color.r,color.g,color.b);
            }
        }
    }
    build(box);
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
    geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    geometry.computeVertexNormals();
    const mesh=new T.Mesh(geometry,material);
    mesh.castShadow=mesh.receiveShadow=true;
    return mesh;
}

const shadeHex=(hex,factor)=>{
    const r=Math.round(Math.min(255,((hex>>16)&255)*factor));
    const g=Math.round(Math.min(255,((hex>>8)&255)*factor));
    const b=Math.round(Math.min(255,(hex&255)*factor));
    return (r<<16)|(g<<8)|b;
};

function room(site,face,material,base,metal,mapId=''){
    const w=face.half,d=face.depth,h=Math.min(6.3,site.height*.81);
    const timber=metal?0x56697a:mapId==='yanxi'?0x48362a:0x79543a;
    const edge=metal?0xa4bfcb:mapId==='yanxi'?0x8b867d:0xc89c6b;
    const masonry=metal?0x3a404a:mapId==='yanxi'?0x5d6469:0x8a513e;
    const ao=z=>.44+.56*Math.max(0,Math.min(1,1+z/Math.max(.5,d)));
    const mesh=assembly(material,rawBox=>{
        const box=(x,y,z,bw,bh,bd,tone,yaw=0,tilt=0)=>rawBox(x,y,z,bw,bh,bd,shadeHex(tone,ao(z)),yaw,tilt);
        box(0,h/2,-d,w*2.3,h,.16,metal?0x252335:0x33251d);
        for(const side of [-1,1]){
            box(side*w,h/2,-d/2,.14,h,d,0x473b35);
            // Broken jambs and thick ragged wall blocks along the torn vertical edges.
            for(let j=0;j<h/.32;j++){
                const dl=.14+.26*Math.abs(Math.sin(j*3.14+side*j*1.9));
                const tone=j%3===0?edge:j%2===0?masonry:timber;
                rawBox(side*(w-.04),.7+j*.29,-.06,dl,.28,.44,tone,side*j*.045);
            }
            // Exterior scorch rim on the torn vertical lip.
            rawBox(side*(w+.06),h*.5,.03,.12,h*.88,.06,0x211b18);
        }
        // Top lintel ragged masonry overhang & rebar/timber splinters.
        const lintelCount=Math.max(4,Math.round(w*3.2));
        for(let i=0;i<=lintelCount;i++){
            const u=(i/lintelCount*2-1)*(w-.15);
            const drop=.14+.24*Math.abs(Math.sin(i*2.37+site.id));
            rawBox(u,h-.12-drop*.45,-.05,w*2/lintelCount+.06,drop,.38,i%2?masonry:edge,0,(i%3-1)*.08);
            if((metal||mapId==='station')&&i%3===1){
                rawBox(u,h-.25-drop,-.04,.04,.38,.04,0x4b4a46,.2,.35*(i%2?1:-1));
            }
        }
        rawBox(0,h-.03,.03,w*2.04,.16,.07,0x221c18);
        // Bottom ragged sill masonry blocks & spilled threshold rubble.
        const sillCount=Math.max(4,Math.round(w*2.8));
        for(let i=0;i<=sillCount;i++){
            const u=(i/sillCount*2-1)*(w-.14);
            const rise=.16+.22*Math.abs(Math.cos(i*1.91+site.id));
            rawBox(u,.58+rise*.35,-.06,w*2/sillCount+.08,rise,.42,i%2?masonry:0x63554b,0,(i%2-.5)*.12);
        }
        rawBox(0,.56,.03,w*2.02,.13,.07,0x241e1a);
        for(const y of [.65,h*.55]){
            box(0,y,-d*.5,2*w,.16,d,timber);
            for(let i=-3;i<=3;i++){
                const reach=.15+.44*Math.sin(i*2.74+y);
                box(i*w*.28,y-.15,-d/2+reach*.5,.15,.18,d+reach,edge);
            }
        }
        if(!metal&&site.kind==='house'&&w>1.48&&d>1.36){
            // Line the exposed wall in courses. Furniture is part of this
            // cutaway, so it breaks into the same bins as the next impact.
            const deck=h*.55+.084,ceil=h-deck;
            const plaster=[0x938168,0x776b54,0x69766a][site.id%3];
            box(0,deck+ceil*.5,-d+.096,w*2-.16,ceil,.059,plaster);
            for(let j=-6;j<=6;j++)box(j*w*.149,deck+ceil*.5,-d+.134,.028,ceil,.022,0x524a3f);
            box(0,deck+.146,-d+.159,w*2-.16,.286,.071,timber);
            for(const k of [-1,1]){
                box(k*(w-.103),h*.5,-d*.52,.084,h-.03,d*.89,0x655243);
                for(let j=0;j<10;j++){
                    const v=.06+.21*j;
                    if(v>d-.24)break;
                    box(k*(w-.227),deck+.068,-v,.389,.161,.187,j%2?0x844531:0x9c5d3f);
                }
            }
            if(ceil>1.54){
                // Picture frame, an armchair, a side table and a reading lamp.
                const cx=-w*.365,back=-d*.52;
                box(cx,deck+1.27,-d+.178,.942,.702,.083,0x53382a);
                box(cx,deck+1.27,-d+.226,.829,.598,.025,0xc8a279);
                box(cx,deck+1.27,-d+.242,.724,.488,.012,0x607077);
                box(cx,deck+1.16,-d+.255,.712,.192,.016,0x474d36);
                box(cx,deck+.43,back,.89,.22,.788,0x865340);
                box(cx,deck+.73,back-.318,.89,.811,.186,0x784432);
                for(const k of [-1,1]){
                    box(cx+k*.426,deck+.501,back,.148,.377,.788,0x653728);
                    for(const j of [-1,1])box(cx+k*.348,deck+.186,back+j*.309,.086,.38,.086,timber);
                }
                box(.297,deck+.586,back,.68,.104,.61,edge);
                box(.297,deck+.302,back,.48,.603,.423,timber);
                box(.297,deck+.794,back,.06,.355,.061,0xb7814d);
                box(.297,deck+1.101,back,.389,.306,.326,0xd2a66c);
                box(.297,deck+.958,back,.449,.039,.397,0x71422a);
            }
            if(deck>2.32){
                for(let j=0;j<2;j++){
                    const y=1.26+j*.566;
                    box(0,y,-d+.31,w*.977,.077,.43,edge);
                    for(let i=-3;i<=3;i++){
                        const x=i*w*.124;
                        box(x,y+.175,-d+.36,.111,.263,.135,i%2?0x5f724d:0xad7850);
                        box(x,y+.349,-d+.36,.061,.119,.073,0x796648);
                        box(x,y+.183,-d+.288,.096,.101,.014,0xd9be90);
                    }
                }
            }
        }
        // Industrial/station/hangar trusses & cargo pallets; Yanxi dark timber lattice.
        if((metal||site.kind==='station'||site.kind==='hall')&&w>1.5&&d>1.4){
            for(const k of [-1,1]){
                box(k*(w-.22),h*.48,-d*.45,.16,h*.9,.16,0x4a5562);
                box(k*(w-.45),h*.76,-d*.45,.12,h*.36,.12,0x64707d,0,k*.55);
            }
            box(0,h*.82,-d*.48,w*1.8,.14,.14,0x4a5562);
            box(-w*.35,.88,-d*.58,.9,.34,.75,0x856642,.12);
            box(-w*.35,1.22,-d*.58,.78,.32,.66,0x667456,-.08);
        }else if(mapId==='yanxi'&&w>1.2){
            for(const k of [-1,1]){
                box(k*(w-.24),h*.5,-d*.38,.18,h,.18,0x3c2b21);
                box(k*(w-.24),h*.5,-d*.78,.16,h,.16,0x3c2b21);
            }
            box(0,h*.74,-d*.55,w*1.75,.16,.18,0x3c2b21);
            for(let i=-2;i<=2;i++)box(i*w*.32,h*.62,-d*.91,.06,h*.52,.05,0x5a4434);
        }
        // Splintered rafters over a surviving cupboard and a stack of crates.
        box(-.48*w,h-.3,-.4,w*1.13,.17,.22,timber,0,-.29);
        box(.41*w,h-.35,-.25,w*1.2,.16,.18,edge,0,.18);
        box(-w*.62,1.45,-d+.46,.61,1.51,.59,timber);
        for(let i=0;i<3;i++)box(-w*.62,1+i*.47,-d+.78,.63,.05,.04,edge);
        for(let i=0;i<3;i++){
            const x=.35*w+.39*(i%2),y=(i===2?h*.55:.65)+.34;
            box(x,y,-d*.49-i*.24,.62,.53,.52,timber,.18*i);
            box(x,y+.23,-d*.49-i*.24,.65,.072,.56,edge,.18*i);
        }
    });
    mesh.position.set(face.x,base,face.z);
    mesh.rotation.y=Math.atan2(face.nx,face.nz);
    mesh.updateMatrix();
    return mesh;
}

// Subtract a bevelled window from the original wall. Keep the outside of
// each clipping plane, then pass the inside to the next one. This handles
// both single-quad sheds and thousands of small quayside masonry triangles.
export function cutWall(mesh,world,face,base,height){
    const {attributes,index}=mesh.geometry,pos=attributes.position;
    const masks=new Uint8Array(pos.count),extra=[],indices=[];
    const p=new T.Vector3(),top=Math.min(6.3,height*.81),{x,z,nx,nz,half,depth}=face;
    // Keep one byte per original vertex. Only triangles straddling the
    // opening need full clipping coordinates or new interpolated vertices.
    let common=255;
    for(let i=0;i<pos.count;i++){
        p.fromBufferAttribute(pos,i).applyMatrix4(world);
        const u=(p.x-x)*nz-(p.z-z)*nx,d=(p.x-x)*nx+(p.z-z)*nz,y=p.y-base;
        const mask=(d< -depth?1:0)|(d>2.2?2:0)|(y<.63?4:0)|(y>top?8:0)
            |(u>half?16:0)|(u< -half?32:0)|(u+y>half+top-.66?64:0)|(y-u>half+top-.42?128:0);
        masks[i]=mask;common&=mask;
    }
    if(common)return mesh.geometry;
    function planes(i){
        p.fromBufferAttribute(pos,i).applyMatrix4(world);
        const u=(p.x-x)*nz-(p.z-z)*nx,d=(p.x-x)*nx+(p.z-z)*nz,y=p.y-base;
        return [d+depth,2.2-d,y-.63,top-y,half-u,half+u,half+top-.66-u-y,half+top-.42+u-y];
    }
    function emit(polygon){
        for(let i=2;i<polygon.length;i++)indices.push(polygon[0],polygon[i-1],polygon[i]);
    }
    let cut=false;
    for(let i=0;i<(index?.count??pos.count);i+=3){
        const a=index?index.getX(i):i,b=index?index.getX(i+1):i+1,c=index?index.getX(i+2):i+2;
        if(masks[a]&masks[b]&masks[c]){indices.push(a,b,c);continue;}
        cut=true;
        if(!(masks[a]|masks[b]|masks[c]))continue;
        let polygon=[a,b,c],sides=polygon.map(planes);
        for(let j=0;j<8&&polygon.length>=3;j++){
            const outside=[],inside=[],next=[];
            for(let k=0;k<polygon.length;k++){
                const end=(k+1)%polygon.length,from=polygon[k],to=polygon[end],u=sides[k][j],v=sides[end][j];
                if(u<=0)outside.push(from);
                if(u>=0){inside.push(from);next.push(sides[k]);}
                if(u*v<0){
                    const t=u/(u-v),id=pos.count+extra.length;
                    next.push(sides[k].map((d,i)=>d*(1-t)+sides[end][i]*t));
                    extra.push({from,to,t});
                    outside.push(id);inside.push(id);
                }
            }
            emit(outside);polygon=inside;sides=next;
        }
    }
    if(!cut)return mesh.geometry;
    if(!indices.length)return null;
    const geometry=new T.BufferGeometry();
    geometry.setIndex(indices);
    for(const [key,value] of Object.entries(expandAttributes(attributes,extra)))geometry.setAttribute(key,value);
    return geometry;
}

// Interpolate normalized UVs, normals and vertex paint in the same local frame
// as the original Meshopt geometry. All bays may share the expanded buffers.
export function expandAttributes(attributes,extra){
    if(!extra.length)return attributes;
    const expanded={};
    for(const [key,attr] of Object.entries(attributes)){
        const size=attr.itemSize,out=new Float32Array((attr.count+extra.length)*size);
        const packed=attr.array instanceof Float32Array&&!attr.isInterleavedBufferAttribute;
        if(packed)out.set(attr.array);
        for(let j=0;j<size;j++){
            const read=['getX','getY','getZ','getW'][j];
            if(!packed)for(let i=0;i<attr.count;i++)out[i*size+j]=attr[read](i);
            let i=attr.count;
            for(const {from,to,t} of extra)out[(i++)*size+j]=out[from*size+j]*(1-t)+out[to*size+j]*t;
        }
        expanded[key]=new T.BufferAttribute(out,size);
    }
    return expanded;
}

export function openFacade(root,parts,site,face,board,material){
    const base=board.terrainHeight(site.x,site.z),inverse=root.matrixWorld.clone().invert();
    const inside=room(site,face,material,base,board.id==='airfield',board.id);
    const visible=[{mesh:inside,world:inside.matrix.clone(),inverse}];
    const disposable=[inside.geometry];
    root.add(inside);
    for(const {mesh,world} of parts){
        const geometry=cutWall(mesh,world,face,base,site.height);
        if(!geometry)continue;
        if(geometry!==mesh.geometry)disposable.push(geometry);
        const copy=mesh.clone(false);
        copy.geometry=geometry;
        // A breach can happen out of sight. The copy no longer belongs to
        // the intact street's cull list, so don't freeze its old distance mask.
        if(copy.userData.fineDetail)copy.layers.enable(0);
        copy.visible=true;
        root.add(copy);
        visible.push({mesh:copy,world,inverse});
    }
    return {parts:visible,dispose(){
        for(const {mesh} of visible)mesh.removeFromParent();
        for(const geometry of disposable)geometry.dispose();
    }};
}

export function makeRoadDamage(root,board,sites,material){
    const scars=[],cracks=[],piles=[];
    function place(mesh,site){
        const geometry=mesh.geometry,pos=geometry.attributes.position;
        const base=board.terrainHeight(site.x,site.z);
        for(let i=0;i<pos.count;i++){
            const floor=board.terrainHeight(site.x+pos.getX(i),site.z+pos.getZ(i));
            pos.setY(i,pos.getY(i)+floor-base);
        }
        geometry.computeVertexNormals();
        mesh.position.set(site.x,base,site.z);
        root.add(mesh);
    }
    for(const site of sites){
        if(site.kind!=='roadplate'&&site.kind!=='bridge')continue;
        const crack=assembly(material,box=>{
            const step=site.halfX*.25;
            let z=0;
            for(let i=0;i<8;i++){
                const next=.43*Math.sin((i+1)*2.76+site.id*.43);
                const width=Math.hypot(step,next-z);
                box((i-3.5)*step,.046,(z+next)*.5,width+.08,.09,.16,0x25201b,Math.atan2(next-z,step));
                box((i-4)*step,.093,z+.11,.23,.1,.21,i%2?0x917660:0x806b52,i,.27*Math.cos(i));
                z=next;
            }
        });
        place(crack,site);crack.visible=false;
        cracks.push({crack,site});
        if(site.kind==='bridge')continue;
        const slab=assembly(material,box=>{
            const color=site.material==='metal'?0x516778:board.urban?0x847c70:0x817664;
            for(let i=-2;i<=2;i++)box(0,-.025,i,3.97,.125,.985,color);
            for(const a of [-1,1]){
                box(a*1.82,.045,0,.12,.025,4.9,0x4b443a);
                for(const b of [-1,1])box(a*1.82,.064,b*2.25,.16,.04,.16,0xc6a76f);
            }
        });
        slab.userData.siteId=site.id;
        place(slab,site);
        const scar=assembly(material,box=>{
            box(0,.013,0,4,.04,5,0x161419);
            for(const side of [-1,1])for(let i=0;i<6;i++){
                const x=(i-2.5)*.63;
                box(x,.18,side*2.22,.68,.45,.71,i%2?0x493c37:0x685b4e,.25*Math.sin(i),.37*Math.cos(i));
                box(side*1.82,.15,x*1.2,.52,.34,.9,0x4b443d,.22*Math.cos(i),.4*side);
            }
            for(let i=-2;i<=2;i++)box(i*.7,.13,.4,.09,.1,3.3,0x4d4139,.68*Math.cos(i*1.4));
        });
        place(scar,site);scar.visible=false;
        scars.push({scar,site});
    }
    function clear(){
        for(const {scar} of scars)scar.visible=false;
        for(const {crack} of cracks)crack.visible=false;
        for(const pile of piles){pile.visible=false;pile.removeFromParent();}
    }
    function update(d,time){
        let changed=false;
        for(const {scar,site} of scars){
            const visible=!!d.objects[site.id]?.down;
            if(visible!==scar.visible){scar.visible=visible;changed=true;}
        }
        for(const {crack,site} of cracks){
            const visible=d.objects[site.id]?.down===false;
            if(visible!==crack.visible){crack.visible=visible;changed=true;}
        }
        const items=d.blockages??[];
        for(let i=0;i<items.length;i++){
            const b=items[i];
            if(!piles[i]){
                const pile=assembly(material,box=>{
                    for(let j=0;j<12;j++){
                        const layer=Math.floor(j/4);
                        box((j%4-1.5)*.45,.28+layer*.45,.44*Math.sin(j),.55,.57,1.34,
                            j%2?0x8b7462:0x604f47,.29*Math.cos(j),.18*Math.sin(j));
                    }
                    box(0,1.49,.21,1.89,.19,.37,0x494747,.22,.24);
                    box(.01,1.19,-.55,1.93,.23,.46,0x8f7049,-.14,-.27);
                });
                piles.push(pile);
            }
            const pile=piles[i],fall=Math.max(0,b.at-time);
            if(!pile.parent)root.add(pile);
            const y=board.terrainHeight(b.x,b.z)+4.905*fall*fall;
            if(!pile.visible||pile.position.y!==y||pile.position.x!==b.x||pile.position.z!==b.z)changed=true;
            pile.visible=true;pile.scale.x=b.halfX;
            pile.position.set(b.x,y,b.z);pile.rotation.set(fall*.4,-b.angle,fall*.55);
        }
        for(let i=items.length;i<piles.length;i++){
            if(piles[i].visible){piles[i].visible=false;changed=true;}
        }
        return changed;
    }
    function dispose(){
        clear();
        for(const mesh of piles)mesh.geometry.dispose();
    }
    return {clear,update,dispose};
}
