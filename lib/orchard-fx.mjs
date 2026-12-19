import * as T from '../runtime/vendor/fleet-three.mjs';

// A separate shield follows elevation while only the slide recoils.
export function bindGunPivot(slide, spec) {
    const turret = slide.parent;
    const pivot = new T.Group();
    pivot.position.set(spec.pivotX, spec.pivotZ, 0);
    for (const part of [...turret.children]) {
        if (part !== slide && !part.userData.elevates) continue;
        pivot.add(part);
        part.position.sub(pivot.position);
    }
    turret.add(pivot);
    return pivot;
}

const maps=new Map();
function noise(x,y,seed) {
    const ix=Math.floor(x), iy=Math.floor(y);
    const fraction=v=>v*v*(3-2*v);
    const hash=(a,b)=>{
        let n=Math.imul(a+seed,374761393)+Math.imul(b,668265263);
        n=Math.imul(n^(n>>>13),1274126177);
        return ((n^(n>>>16))>>>0)/4294967296;
    };
    const u=fraction(x-ix),v=fraction(y-iy);
    return T.MathUtils.lerp(T.MathUtils.lerp(hash(ix,iy),hash(ix+1,iy),u),
        T.MathUtils.lerp(hash(ix,iy+1),hash(ix+1,iy+1),u),v);
}
function cloudMap(seed) {
    seed=seed%5;
    if(maps.has(seed))return maps.get(seed);
    const size=128, canvas=document.createElement('canvas'); canvas.width=canvas.height=size;
    const ctx=canvas.getContext('2d'), pixels=ctx.createImageData(size,size);
    const field=(x,y)=>.53*noise(x*3,y*3,51+seed)+.28*noise(x*7,y*7,89+seed)+
        .13*noise(x*16,y*16,17+seed)+.06*noise(x*37,y*37,63+seed);
    for(let j=0;j<size;j++)for(let i=0;i<size;i++){
        const x=i/(size-1),y=j/(size-1),n=field(x,y);
        const radius=Math.hypot(x-.5,y-.5)*2;
        const d=T.MathUtils.clamp((.72-radius+(n-.45)*.85)*3.1,0,1);
        const light=T.MathUtils.clamp(.76+.27*(.6-y)+.43*(n-.5)+1.3*(n-field(x-.015,y-.018)),.5,1);
        const k=4*(j*size+i);
        pixels.data[k]=pixels.data[k+1]=pixels.data[k+2]=light*255;
        pixels.data[k+3]=255*d*d*(3-2*d)*(.38+.60*n);
    }
    ctx.putImageData(pixels,0,0);
    const map=new T.CanvasTexture(canvas); map.colorSpace=T.SRGBColorSpace; maps.set(seed,map);
    return map;
}

export const smokeTones={smoke:0xe0dcd0,plume:0xd5d3cb,wash:0xd3b58e,earth:0xb69b75,brick:0xbd8969,soot:0x68635b,fire:0xff903d,wake:0xc9b28c,flash:0xffbc72};
export function smokeAtlas(){
    if(typeof document==='undefined')return null;
    const canvas=document.createElement('canvas');
    canvas.width=640;canvas.height=128;
    const ctx=canvas.getContext('2d');
    for(let i=0;i<5;i++)ctx.drawImage(cloudMap(i).image,i*128,0);
    const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
    return map;
}

export function smokeSprite(kind,seed) {
    const tones=smokeTones;
    const material=new T.SpriteMaterial({map:cloudMap(seed),color:tones[kind],transparent:true,
        depthWrite:false,rotation:(seed%15-7)*.08,...(kind==='flash'?{blending:T.AdditiveBlending}:{})});
    return new T.Sprite(material);
}

export function smokeFade(age) {
    if(age<=0 || age>=1)return 0;
    const knots=[[0,0],[.1,1],[.3,.94],[.6,.53],[.82,.18],[1,0]];
    for(let i=1;i<knots.length;i++){
        if(age>knots[i][0])continue;
        const [x,a]=knots[i-1],[y,b]=knots[i];
        return T.MathUtils.lerp(a,b,T.MathUtils.smoothstep(age,x,y));
    }
}

// A chipped masonry crater: pale broken stone around a dark hole.
export function chipMap(){
    const size=128,canvas=document.createElement('canvas');
    canvas.width=canvas.height=size;
    const ctx=canvas.getContext('2d'),pixels=ctx.createImageData(size,size);
    let seed=9137;
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        const noise=seed/4294967296;
        const u=(x-63.5)/64,v=(y-63.5)/64;
        const radius=Math.hypot(u,v),angle=Math.atan2(v,u);
        const edge=.44+.055*Math.sin(5*angle+.8)+.035*Math.cos(9*angle-.4)+.035*noise;
        const inside=Math.max(0,Math.min(1,(edge-radius)/.05));
        const rim=Math.max(0,Math.min(1,1-Math.abs(radius-edge+.09)/.09));
        const core=Math.max(0,Math.min(1,1-radius*2.6));
        const i=(y*size+x)*4;
        const tone=150+rim*70+noise*22-core*120;
        pixels.data[i]=Math.max(0,Math.min(255,tone+8));
        pixels.data[i+1]=Math.max(0,Math.min(255,tone+2));
        pixels.data[i+2]=Math.max(0,Math.min(255,tone-10));
        pixels.data[i+3]=Math.round(255*inside*(.45+.55*rim));
    }
    ctx.putImageData(pixels,0,0);
    const texture=new T.CanvasTexture(canvas);
    texture.colorSpace=T.SRGBColorSpace;
    return texture;
}

// A soft soot bloom for masonry that has already been scorched.
export function scorchMap(){
    const size=96,canvas=document.createElement('canvas');
    canvas.width=canvas.height=size;
    const ctx=canvas.getContext('2d'),pixels=ctx.createImageData(size,size);
    let seed=4477;
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        const noise=seed/4294967296;
        const u=(x-47.5)/48,v=(y-47.5)/48;
        const radius=Math.hypot(u,v)*(1+.12*Math.sin(4*Math.atan2(v,u)));
        const alpha=Math.max(0,1-radius/.92);
        const i=(y*size+x)*4;
        pixels.data[i]=42+noise*18;
        pixels.data[i+1]=36+noise*15;
        pixels.data[i+2]=31+noise*13;
        pixels.data[i+3]=Math.round(200*alpha*alpha*(.55+.45*noise));
    }
    ctx.putImageData(pixels,0,0);
    const texture=new T.CanvasTexture(canvas);
    texture.colorSpace=T.SRGBColorSpace;
    return texture;
}
