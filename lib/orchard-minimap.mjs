import {displayText} from './i18n/translate.mjs';
import {boardOf,sceneryOf} from './orchard-maps.mjs';
import {lastSeenMark} from './orchard-recon.mjs';

const propStyles={
    wagon:{fill:'#4a4038',stroke:'#8d8272'},
    platform:{fill:'#8e8a7e',stroke:'#cfc7b2'},
    tower:{fill:'#6f6355',stroke:'#b9ae98'},
    stop:{fill:'#5d4a3a',stroke:'#9a8a74'}
};

const inkColors={
    bank:[181,183,162],road:[239,228,203],square:[220,193,154],
    water:[111,147,144],roof:[103,108,95],outline:[64,73,65]
};
export function makeMinimap(canvas,board=boardOf(),onPick,onOrder){
    const {x:halfW,z:halfH}=board.fieldBounds,pad=6;
    const inkMap=board.id==='yanxi';
    const scale=Math.min(248/(2*halfW),178/(2*halfH));
    const w=Math.round(2*halfW*scale+2*pad),h=Math.round(2*halfH*scale+2*pad);
    const px=x=>pad+(x+halfW)*scale,py=z=>pad+(z+halfH)*scale;
    const worldX=col=>(col-pad)/scale-halfW,worldZ=row=>(row-pad)/scale-halfH;
    function pick(event,handler){
        const rect=canvas.getBoundingClientRect();
        if(!rect.width||!rect.height)return;
        const x=worldX((event.clientX-rect.left)*w/rect.width);
        const z=worldZ((event.clientY-rect.top)*h/rect.height);
        const margin=handler===onOrder?1:0;
        handler({x:Math.max(-halfW+margin,Math.min(x,halfW-margin)),z:Math.max(-halfH+margin,Math.min(z,halfH-margin))},
            event.shiftKey,6*w/(rect.width*scale));
    }
    canvas.onclick=onPick?event=>pick(event,onPick):null;
    canvas.oncontextmenu=onOrder?event=>{
        event.preventDefault();
        pick(event,onOrder);
    }:null;
    const base=document.createElement('canvas');base.width=w;base.height=h;
    const pen=base.getContext('2d'),pixels=pen.createImageData(w,h);
    for(let row=0;row<h;row++)for(let col=0;col<w;col++){
        const x=worldX(col),z=worldZ(row);
        const height=board.terrainHeight(x,z);
        const road=board.roadCover(x,z),tint=4*Math.sin(x*.14+z*.09)+height*15;
        const cover=board.coverHeight(x,z),shade=cover>.6?-20:0;
        const plaza=board.plaza;
        const inSquare=plaza && x>=plaza[0] && x<=plaza[2] && z>=plaza[1] && z<=plaza[3];
        const i=(row*w+col)*4;
        if(inkMap){
            // Bridges, the ford and the open gates share the baked driving surface.
            // Sample the actual obstacles so a roof never blocks a usable gate on the map.
            let pigment=inkColors.bank;
            let wash=2*Math.sin(x*.23+z*.11)+1.5*Math.cos(z*.19-x*.08);
            if(inSquare&&cover<=.6)pigment=inkColors.square;
            else if(road>.35&&cover<=.6)pigment=inkColors.road;
            else if(board.waterAt(x,z))pigment=inkColors.water;
            else if(cover>.6){
                const edge=board.coverHeight(x-1/scale,z)<=.6||board.coverHeight(x,z-1/scale)<=.6;
                pigment=edge?inkColors.outline:inkColors.roof;
            }else wash-=Math.min(23,Math.max(0,height)*2.6);
            pixels.data[i]=pigment[0]+wash;
            pixels.data[i+1]=pigment[1]+wash;
            pixels.data[i+2]=pigment[2]+wash;
        }else if(inSquare){
            pixels.data[i]=144+tint+shade*.6;pixels.data[i+1]=141+tint+shade*.6;pixels.data[i+2]=128+tint+shade*.6;
        }else if(board.urban){
            const water=height<-.24;
            pixels.data[i]=water?55:102+tint+road*66+shade;
            pixels.data[i+1]=water?99:96+tint+road*62+shade;
            pixels.data[i+2]=water?107:87+tint+road*56+shade;
        }else{
            pixels.data[i]=81+tint+road*93+shade;pixels.data[i+1]=93+tint+road*66+shade;pixels.data[i+2]=65+tint+road*53+shade;
        }
        pixels.data[i+3]=255;
    }
    pen.putImageData(pixels,0,0);
    pen.fillStyle=inkMap?'#657860':'#374c3b';pen.strokeStyle=inkMap?'#83917a':'#889376';pen.lineWidth=.75;
    for(const [x,z] of board.trees){
        pen.beginPath();pen.arc(px(x),py(z),inkMap?1.4:2.1,0,Math.PI*2);pen.fill();pen.stroke();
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
        if(inkMap){
            // The raster already shows each courtyard and wall. Mark just the tiled ridges.
            pen.fillStyle='#b4b6a3';pen.fillRect(-bw*.34,-.42,bw*.68,.84);
        }else if(kind==='monument'){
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
    pen.strokeStyle=inkMap?'#64644e26':'#e1d8a634';pen.lineWidth=1;
    for(let x=-80;x<=80;x+=40){pen.beginPath();pen.moveTo(px(x),pad);pen.lineTo(px(x),h-pad);pen.stroke();}
    for(let z=-40;z<=40;z+=40){pen.beginPath();pen.moveTo(pad,py(z));pen.lineTo(w-pad,py(z));pen.stroke();}
    // The ground both sides can hold is outlined on the map.
    const capture=board.capture??board.plaza;
    if(capture){
        pen.save();
        pen.setLineDash([4,3]);pen.strokeStyle=inkMap?'#993f32':'#f0d78c';pen.lineWidth=1.3;
        pen.strokeRect(px(capture[0]),py(capture[1]),
            (capture[2]-capture[0])*scale,(capture[3]-capture[1])*scale);
        pen.restore();
    }
    pen.strokeStyle=inkMap?'#636952':'#d7cf9f80';pen.strokeRect(pad+.5,pad+.5,w-2*pad-1,h-2*pad-1);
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
    function damageMarkers(destruction){
        ctx.save();
        for(const site of destruction.holes){
            const gap=site.kind==='bridge'||site.kind==='roadplate';
            if(!site.building&&site.kind!=='tree'&&!gap)continue;
            ctx.save();
            ctx.translate(px(site.x),py(site.z));
            ctx.rotate(site.angle);
            const a=site.halfX*scale+1.7,b=site.halfZ*scale+1.7;
            ctx.fillStyle=gap?'#211d2d':'#837553';
            ctx.fillRect(-a,-b,a*2,b*2);
            ctx.fillStyle='#574e3e';
            ctx.fillRect(-a*.8,-b*.65,1.8,1.6);
            ctx.fillRect(a*.4,b*.36,1.3,1.6);
            ctx.restore();
        }
        for(const pile of destruction.blockages??[]){
            if(!pile.active)continue;
            const x=px(pile.x),y=py(pile.z);
            ctx.lineWidth=2.2;ctx.strokeStyle='#ff8551';ctx.beginPath();
            ctx.moveTo(x-3,y-3);ctx.lineTo(x+3,y+3);
            ctx.moveTo(x+3,y-3);ctx.lineTo(x-3,y+3);ctx.stroke();
        }
        ctx.restore();
    }
    return function drawMap(s,command){
        ctx.drawImage(base,0,0);
        const damage=sceneryOf(s)?.destruction;
        if(damage)damageMarkers(damage);
        if(s.rules?.freeDrive && board.driveRoute){
            ctx.save();
            ctx.beginPath();
            for(const [i,[x,z]] of board.driveRoute.entries()){
                if(i===0)ctx.moveTo(px(x),py(z));
                else ctx.lineTo(px(x),py(z));
            }
            ctx.lineJoin='round';ctx.lineCap='round';
            ctx.strokeStyle='#fff1cc';ctx.lineWidth=3.8;ctx.stroke();
            ctx.strokeStyle='#ad3e29';ctx.lineWidth=1.9;ctx.setLineDash([4,2]);ctx.stroke();
            ctx.restore();
        }
        ctx.font='bold 11px sans-serif';ctx.textAlign='center';ctx.lineWidth=2.5;
        for(const lm of board.landmarks){
            const label=displayText(lm.name);
            const x=px(lm.x),y=py(lm.z)-8;
            ctx.strokeStyle='#233128d8';ctx.strokeText(label,x,y);
            ctx.fillStyle='#ebe4c8';ctx.fillText(label,x,y);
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
        for(const pack of s.pickups?.items??[]){
            const x=px(pack.x),y=py(pack.z);
            ctx.fillStyle='#103e2b';ctx.strokeStyle='#dcffcf';ctx.lineWidth=1;
            ctx.beginPath();ctx.arc(x,y,7,0,Math.PI*2);ctx.fill();ctx.stroke();
            ctx.fillStyle='#7dff9e';
            ctx.fillRect(x-4.5,y-1.5,9,3);ctx.fillRect(x-1.5,y-4.5,3,9);
        }
        const allies=s.allies??(s.ally?[s.ally]:[]);
        const recon=Boolean(s.recon?.enabled);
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
        for(const v of s.enemies){
            if(v.hp<=0||v.captured)continue;
            if(recon&&!v.spotted){
                // A tank that slipped out of sight leaves a fading mark of where it was.
                const mark=lastSeenMark(v,s.time??0);
                if(!mark)continue;
                ctx.save();
                ctx.globalAlpha=.25+.5*mark.fade;
                ctx.strokeStyle='#ff9583';ctx.lineWidth=1.4;ctx.setLineDash([2,2]);
                ctx.beginPath();ctx.arc(px(mark.x),py(mark.z),4.4,0,Math.PI*2);ctx.stroke();
                ctx.restore();
                continue;
            }
            marker(v);
        }
        if(command){
            ctx.save();
            ctx.beginPath();ctx.rect(pad,pad,w-2*pad,h-2*pad);ctx.clip();
            ctx.beginPath();
            for(const corner of command.corners)ctx.lineTo(px(corner.x),py(corner.z));
            ctx.closePath();ctx.fillStyle='#fff7d91c';ctx.fill();
            ctx.strokeStyle='#12261fbb';ctx.lineWidth=2.8;ctx.stroke();
            ctx.strokeStyle='#fff8d6';ctx.lineWidth=1.2;ctx.stroke();
            for(const v of [...allies,p]){
                if(!command.selected.has(v.id)||v.hp<=0)continue;
                let x=px(v.x),y=py(v.z);
                ctx.strokeStyle='#b2ffdb';ctx.lineWidth=1.4;
                ctx.beginPath();ctx.arc(x,y,7,0,Math.PI*2);ctx.stroke();
                if(!v.order)continue;
                for(const o of [v.order,...(v.order.queue??[])]){
                    if(o.kind==='hold')continue;
                    ctx.strokeStyle=o.kind==='attack'?'#ff9174':'#b2ffdb';
                    ctx.beginPath();ctx.moveTo(x,y);x=px(o.x);y=py(o.z);ctx.lineTo(x,y);ctx.stroke();
                    ctx.strokeRect(x-2,y-2,4,4);
                }
            }
            ctx.restore();
        }
        for(const v of [...allies,p])if(v.hp>0)marker(v);
    };
}
