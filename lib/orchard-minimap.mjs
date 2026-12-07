import {displayText} from './i18n/translate.mjs';
import {townBoard} from './orchard-board.mjs';

const propStyles={
    wagon:{fill:'#4a4038',stroke:'#8d8272'},
    platform:{fill:'#8e8a7e',stroke:'#cfc7b2'},
    tower:{fill:'#6f6355',stroke:'#b9ae98'},
    stop:{fill:'#5d4a3a',stroke:'#9a8a74'}
};

export function makeMinimap(canvas,board=townBoard){
    const {x:halfW,z:halfH}=board.fieldBounds,pad=6;
    const scale=Math.min(248/(2*halfW),178/(2*halfH));
    const w=Math.round(2*halfW*scale+2*pad),h=Math.round(2*halfH*scale+2*pad);
    const px=x=>pad+(x+halfW)*scale,py=z=>pad+(z+halfH)*scale;
    const base=document.createElement('canvas');base.width=w;base.height=h;
    const pen=base.getContext('2d'),pixels=pen.createImageData(w,h);
    for(let row=0;row<h;row++)for(let col=0;col<w;col++){
        const x=(col-pad)/scale-halfW,z=(row-pad)/scale-halfH;
        const road=board.roadCover(x,z),tint=4*Math.sin(x*.14+z*.09)+board.terrainHeight(x,z)*15;
        const shade=board.coverHeight(x,z)>.6?-20:0;
        const plaza=board.plaza;
        const inSquare=plaza && x>=plaza[0] && x<=plaza[2] && z>=plaza[1] && z<=plaza[3];
        const i=(row*w+col)*4;
        if(inSquare){
            pixels.data[i]=144+tint+shade*.6;pixels.data[i+1]=141+tint+shade*.6;pixels.data[i+2]=128+tint+shade*.6;
        }else{
            pixels.data[i]=81+tint+road*93+shade;pixels.data[i+1]=93+tint+road*66+shade;pixels.data[i+2]=65+tint+road*53+shade;
        }
        pixels.data[i+3]=255;
    }
    pen.putImageData(pixels,0,0);
    pen.fillStyle='#374c3b';pen.strokeStyle='#889376';pen.lineWidth=.75;
    for(const [x,z] of board.trees){
        pen.beginPath();pen.arc(px(x),py(z),2.1,0,Math.PI*2);pen.fill();pen.stroke();
    }
    for(const house of board.houses){
        pen.save();pen.translate(px(house.x),py(house.z));pen.rotate(house.yaw??0);
        const houseW=Math.max(8,house.halfX*2*scale),houseH=Math.max(5.5,house.halfZ*2*scale);
        pen.fillStyle='#3d3b30';pen.fillRect(-houseW/2,-houseH/2,houseW,houseH);
        pen.strokeStyle='#cfbf8d';pen.lineWidth=1.3;pen.strokeRect(-houseW/2,-houseH/2,houseW,houseH);pen.restore();
    }
    for(const [x,z,width,depth,yaw,ruined=false,kind='house'] of board.buildings){
        const bw=width*scale,bh=depth*scale;
        pen.save();pen.translate(px(x),py(z));pen.rotate(yaw);
        if(kind==='monument'){
            pen.fillStyle='#968e76';pen.strokeStyle='#e3d7ae';pen.lineWidth=1.2;
            pen.fillRect(-bw/2,-bh/2,bw,bh);pen.strokeRect(-bw/2,-bh/2,bw,bh);
        }else{
            pen.fillStyle=ruined?'#846e53':kind==='church'?'#4a535e':kind==='hall'?'#4f483b':kind==='station'?'#5d5142':kind==='tower'?'#6f6355':'#5b5140';
            pen.strokeStyle=kind==='church'?'#dce2e8':kind==='station'?'#d8c9a4':kind==='tower'?'#c2b493':'#cbb790';pen.lineWidth=1.15;
            pen.fillRect(-bw/2,-bh/2,bw,bh);
            if(ruined)pen.setLineDash([3,2]);
            pen.strokeRect(-bw/2,-bh/2,bw,bh);
            if(kind==='church'){
                pen.beginPath();pen.moveTo(-bw*.36,0);pen.lineTo(bw*.36,0);
                pen.moveTo(-bw*.2, -bh*.34);pen.lineTo(-bw*.2, bh*.34);pen.stroke();
            }else if(!ruined){
                pen.beginPath();pen.moveTo(-bw*.38,0);pen.lineTo(bw*.38,0);pen.stroke();
            }
        }
        pen.restore();
    }
    for(const [x,z,width,depth,yaw,kind] of board.props){
        const style=propStyles[kind]??propStyles.wagon;
        const bw=Math.max(3,width*scale),bh=Math.max(2,depth*scale);
        pen.save();pen.translate(px(x),py(z));pen.rotate(yaw);
        pen.fillStyle=style.fill;pen.strokeStyle=style.stroke;pen.lineWidth=.9;
        pen.fillRect(-bw/2,-bh/2,bw,bh);pen.strokeRect(-bw/2,-bh/2,bw,bh);
        pen.restore();
    }
    pen.strokeStyle='#e1d8a634';pen.lineWidth=1;
    for(let x=-80;x<=80;x+=40){pen.beginPath();pen.moveTo(px(x),pad);pen.lineTo(px(x),h-pad);pen.stroke();}
    for(let z=-40;z<=40;z+=40){pen.beginPath();pen.moveTo(pad,py(z));pen.lineTo(w-pad,py(z));pen.stroke();}
    pen.strokeStyle='#d7cf9f80';pen.strokeRect(pad+.5,pad+.5,w-2*pad-1,h-2*pad-1);
    canvas.width=w*2;canvas.height=h*2;
    const ctx=canvas.getContext('2d');ctx.scale(2,2);
    function marker(v){
        const x=px(v.x),y=py(v.z);
        const color=v.player?'#fff1b3':v.friendly?'#99f3d0':'#ff9583';
        ctx.save();ctx.translate(x,y);ctx.rotate(v.angle);
        ctx.lineWidth=2;ctx.strokeStyle='#172a24';ctx.fillStyle=color;
        ctx.beginPath();
        if(v.player){ctx.moveTo(7.2,0);ctx.lineTo(-5.2,5.0);ctx.lineTo(-3.4,0);ctx.lineTo(-5.2,-5.0);ctx.closePath();}
        else if(v.friendly){ctx.moveTo(5.6,0);ctx.lineTo(0,4.8);ctx.lineTo(-5.6,0);ctx.lineTo(0,-4.8);ctx.closePath();}
        else ctx.arc(0,0,4.4,0,Math.PI*2);
        ctx.fill();ctx.stroke();ctx.rotate(v.gun-v.angle);
        ctx.strokeStyle=color;ctx.lineWidth=1.9;ctx.beginPath();ctx.moveTo(4.4,0);ctx.lineTo(9.8,0);ctx.stroke();
        ctx.restore();
    }
    return function drawMap(s){
        ctx.drawImage(base,0,0);
        ctx.font='bold 11px sans-serif';ctx.textAlign='center';ctx.lineWidth=2.5;
        for(const lm of board.landmarks){
            const label=displayText(lm.name),lx=px(lm.x),ly=py(lm.z)-8;
            ctx.strokeStyle='#233128d8';ctx.strokeText(label,lx,ly);
            ctx.fillStyle='#ebe4c8';ctx.fillText(label,lx,ly);
        }
        for(const b of s.bricks)if(b.hp>0){ctx.fillStyle='#ae8969';ctx.fillRect(px(b.x)-2.5,py(b.z)-1.8,5,3.6);}
        for(const v of s.wrecks){
            const x=px(v.x),y=py(v.z);ctx.strokeStyle='#d3c9b9';ctx.lineWidth=1.6;
            ctx.beginPath();ctx.moveTo(x-3,y-3);ctx.lineTo(x+3,y+3);ctx.moveTo(x+3,y-3);ctx.lineTo(x-3,y+3);ctx.stroke();
        }
        const p=s.player;
        if(p.hp>0){
            ctx.fillStyle='#ffe6a238';ctx.beginPath();ctx.moveTo(px(p.x),py(p.z));
            ctx.arc(px(p.x),py(p.z),26,p.gun-.38,p.gun+.38);ctx.closePath();ctx.fill();
        }
        const allies=s.allies??(s.ally?[s.ally]:[]);
        for(const r of s.respawns??[]){
            // A vehicle waiting to come back shows as a dashed ring with its countdown.
            const x=px(r.x),y=py(r.z),left=Math.max(0,Math.ceil((r.at??0)-(s.time??0)));
            const color=r.friendly?'#99f3d0':'#ff9583';
            ctx.save();
            ctx.strokeStyle=color;ctx.setLineDash([3,3]);ctx.lineWidth=1.4;
            ctx.beginPath();ctx.arc(x,y,6.4,0,Math.PI*2);ctx.stroke();
            ctx.setLineDash([]);
            ctx.font='bold 9px sans-serif';ctx.textAlign='center';
            ctx.strokeStyle='#172a24';ctx.lineWidth=2.6;ctx.strokeText(String(left),x,y-9);
            ctx.fillStyle=color;ctx.fillText(String(left),x,y-9);
            ctx.restore();
        }
        for(const v of [...s.enemies,...allies,p])if(v.hp>0)marker(v);
    };
}
