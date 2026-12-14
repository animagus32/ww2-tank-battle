import {LENGTH, BRIDGE_CENTER, BRIDGE_HALF_PLANKS, PLANK_SPACING, LANDMARKS, PADS, TECHNICAL_TURNS, course, height, roadHalfWidth} from './tank-race-course.mjs';
import {chassisPose} from './tank-race-sim.mjs';

// Draw the map in course coordinates. Only the four vehicles need repainting each frame.
export function circuitMap(canvas) {
    const g=canvas.getContext('2d'),base=document.createElement('canvas');
    const w=base.width=canvas.width,h=base.height=canvas.height;
    const ink=base.getContext('2d'),left=[],right=[];
    for(let s=0;s<LENGTH;s+=1.5){
        const half=roadHalfWidth(s);
        left.push(course(s,-half));right.push(course(s,half));
    }
    const edges=left.concat(right,Object.values(LANDMARKS)),xs=edges.map(p=>p.x),zs=edges.map(p=>p.z);
    const x0=Math.min(...xs),x1=Math.max(...xs),z0=Math.min(...zs),z1=Math.max(...zs);
    const scale=Math.min((w-28)/(x1-x0),(h-25)/(z1-z0));
    const ox=(w-(x1+x0)*scale)/2,oz=(h-(z1+z0)*scale)/2;
    const road=new Path2D();
    for(const boundary of [left,right]){
        road.moveTo(boundary[0].x,boundary[0].z);
        for(const p of boundary)road.lineTo(p.x,p.z);
        road.closePath();
    }
    const contours=new Path2D();
    for(let z=Math.floor(-oz/scale)-8; z<(h-oz)/scale; z+=8){
        for(let x=Math.floor(-ox/scale)-8; x<(w-ox)/scale; x+=8){
            const cell=[[x,z],[x+8,z],[x+8,z+8],[x,z+8]];
            const elevation=cell.map(([a,b])=>height(a,b));
            for(let level=-2.4;level<=2.5;level+=.6){
                let first=true;
                for(let i=0;i<4;i++){
                    const j=(i+1)%4,a=elevation[i],b=elevation[j];
                    if((a<level)===(b<level))continue;
                    const t=(level-a)/(b-a);
                    const px=cell[i][0]+(cell[j][0]-cell[i][0])*t,pz=cell[i][1]+(cell[j][1]-cell[i][1])*t;
                    if(first)contours.moveTo(px,pz);else contours.lineTo(px,pz);
                    first=!first;
                }
            }
        }
    }
    function local(p,angle,draw){
        ink.save();ink.translate(p.x,p.z);ink.rotate(angle);draw();ink.restore();
    }
    let lastStyle='';
    function backdrop(language,labels){
        ink.setTransform(1,0,0,1,0,0);ink.clearRect(0,0,w,h);
        ink.setTransform(scale,0,0,scale,ox,oz);
        ink.strokeStyle='#39544a';ink.lineWidth=.65;ink.stroke(contours);
        // The mill leat crosses the track below the plank deck.
        local(LANDMARKS.bridge,Math.atan2(LANDMARKS.bridge.tz,LANDMARKS.bridge.tx),()=>{
            ink.strokeStyle='#60968b';ink.lineWidth=4;ink.beginPath();ink.moveTo(1,-37);
            ink.bezierCurveTo(6,-22,-3,11,1,36);ink.stroke();
        });
        ink.fillStyle='#817f66';ink.fill(road,'evenodd');
        ink.lineWidth=1.2;ink.strokeStyle='#c7c5a2';ink.stroke(road);
        ink.lineWidth=2.4;ink.strokeStyle='#e3a46e';
        for(const turn of TECHNICAL_TURNS){
            ink.beginPath();
            for(let s=turn.entry;s<=turn.exit;s+=.5){
                const p=course(s,-turn.direction*(roadHalfWidth(s)-.9));
                if(s===turn.entry)ink.moveTo(p.x,p.z);else ink.lineTo(p.x,p.z);
            }
            ink.stroke();
        }
        const bridge=course(BRIDGE_CENTER),deck=(2*BRIDGE_HALF_PLANKS+1)*PLANK_SPACING;
        local(bridge,Math.atan2(bridge.tz,bridge.tx),()=>{
            ink.fillStyle='#c8ad82';ink.fillRect(-deck/2,-8,deck,16);
            ink.fillStyle='#806f55';
            for(let t=-deck/2+1;t<deck/2;t+=2.2)ink.fillRect(t,-8,.65,16);
        });
        for(const pad of PADS){
            const p=course(pad.at*LENGTH+3,pad.lane);
            local(p,Math.atan2(p.tz,p.tx),()=>{
                ink.fillStyle='#7bf3da';ink.fillRect(-3,-2.3,6,4.6);
            });
        }
        const line=course(0);
        local(line,Math.atan2(line.tz,line.tx),()=>{
            for(let row=0;row<6;row++)for(let col=0;col<2;col++){
                ink.fillStyle=(row+col)%2?'#213a34':'#fff1ce';
                ink.fillRect((col-1)*2.4,(row-3)*2.6,2.4,2.6);
            }
        });
        for(const frac of [.07,.33,.55,.90]){
            const p=course(frac*LENGTH);
            local(p,Math.atan2(p.tz,p.tx),()=>{
                ink.strokeStyle='#ece4bd';ink.lineWidth=1.5;ink.beginPath();ink.moveTo(-2,-2.5);
                ink.lineTo(1.4,0);ink.lineTo(-2,2.5);ink.stroke();
            });
        }
        const {mill,orchard,farm}=LANDMARKS;
        local(mill,-.48,()=>{
            ink.fillStyle='#e8cd93';
            for(let i=0;i<4;i++){ink.fillRect(-.65,-7,1.5,7);ink.fillRect(.3,-7,2,4.5);ink.rotate(Math.PI/2);}
        });
        local(orchard,-.35,()=>{
            ink.fillStyle='#91a96e';
            for(const a of [-4,0,4])for(const b of [-3,2]){
                ink.beginPath();ink.arc(a,b,1.7,0,2*Math.PI);ink.fill();
            }
        });
        local(farm,.18,()=>{
            ink.fillStyle='#d4a77c';ink.fillRect(-5,-3.8,7,3.5);ink.fillRect(1,1,4,3.3);
        });
        if(labels){
            ink.setTransform(1,0,0,1,0,0);
            ink.font='600 21px system-ui, sans-serif';ink.textBaseline='middle';
            ink.lineWidth=3;ink.strokeStyle='#1c3932';ink.fillStyle='#e0ddbe';
            for(const [p,zh,en,align] of [[mill,'磨坊','Mill','right'],[farm,'农庄','Farm','left']]){
                ink.textAlign=align;
                const x=ox+scale*p.x+(align==='left'?12:3);
                const y=Math.min(h-12,oz+scale*p.z+(p===mill?33:0));
                const label=language==='en'?en:zh;
                ink.strokeText(label,x,y);ink.fillText(label,x,y);
            }
        }
    }
    return function draw(race,language){
        if(!canvas.clientWidth)return;
        const labels=canvas.clientWidth>=150,style=language+labels;
        if(lastStyle!==style){backdrop(language,labels);lastStyle=style;}
        g.clearRect(0,0,w,h);g.drawImage(base,0,0);
        const markerScale=Math.max(1,w/(canvas.clientWidth*2.4));
        for(let i=race.racers.length-1;i>=0;i--){
            const racer=race.racers[i],player=racer.id===0;
            const p=player?chassisPose(racer):course(racer.distance,racer.lane);
            g.save();g.translate(ox+p.x*scale,oz+p.z*scale);
            g.scale(markerScale,markerScale);
            g.fillStyle=race.field[racer.id].color;g.strokeStyle='#14342f';g.lineWidth=2.2;
            g.beginPath();
            if(player){
                g.rotate(p.yaw);g.moveTo(10,0);g.lineTo(-6.2,6.6);g.lineTo(-3.3,0);g.lineTo(-6.2,-6.6);g.closePath();
            }else g.arc(0,0,5.4,0,2*Math.PI);
            g.fill();g.stroke();g.restore();
        }
    };
}
