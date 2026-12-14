import {HZ} from './shanghai-sim.mjs';
import {terrainFor,LIMITS} from './shanghai-field.mjs';

// North stays up while the chase camera turns. Use the exact simulation bounds.
export function radar(canvas){
    const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
    const span=LIMITS.z2-LIMITS.z1;
    const scale=Math.min((h-12)/span,(w-12)/(LIMITS.x2-LIMITS.x1));
    const ox=w/2,oz=(h-span*scale)/2-LIMITS.z1*scale;
    const world=(clientX,clientY)=>{
        const b=canvas.getBoundingClientRect();
        return {x:((clientX-b.left)*w/b.width-ox)/scale,z:((clientY-b.top)*h/b.height-oz)/scale};
    };
    function dot(x,z,r,color){
        ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,z,r,0,Math.PI*2);ctx.fill();
    }
    function draw(state,selected,group){
        const {blocks,creek,repairs}=terrainFor(state.walls);
        const team=state.stage==='conquest';
        ctx.setTransform(1,0,0,1,0,0);
        ctx.clearRect(0,0,w,h);
        ctx.setTransform(scale,0,0,scale,ox,oz);
        ctx.fillStyle='#505c55';
        ctx.fillRect(LIMITS.x1,LIMITS.z1,LIMITS.x2-LIMITS.x1,span);
        ctx.fillStyle='#152527';
        for(const b of blocks)ctx.fillRect(b.x1,b.z1,b.x2-b.x1,b.z2-b.z1);
        ctx.fillStyle='#326481';
        for(const b of creek)ctx.fillRect(b.x1,b.z1,b.x2-b.x1,b.z2-b.z1);
        if(!team&&!state.goals.length){
            ctx.fillStyle='#8bacba';ctx.fillRect(-32,36,64,1.2);
        }
        ctx.fillStyle='#f9d694';
        for(const wall of state.walls)if(wall.hp&&wall.solid!==false){
            const w=wall.w??5,d=wall.d??1;
            ctx.fillRect(wall.x-w/2,wall.z-d/2,w,d);
        }
        for(const g of state.goals)if(g.status==='active'){
            ctx.save();ctx.translate(g.x,g.z);ctx.rotate(Math.PI/4);
            ctx.fillStyle=g.hp<g.maxHp*.3?'#ff6b50':'#ffdb79';
            ctx.fillRect(-3,-3,6,6);ctx.restore();
        }
        for(const zone of repairs){
            const {x,z,r}=zone;
            dot(x,z,r,'#206343');ctx.fillStyle='#91ffb4';
            ctx.fillRect(x-.65,z-2.5,1.3,5);ctx.fillRect(x-2.5,z-.65,5,1.3);
        }
        const current=state.slots[selected];
        for(const u of team?state.slots:[current]){
            if(!u?.type||!u.path.length)continue;
            ctx.strokeStyle=u===current?'#faedba':'#a2dfd7';ctx.lineWidth=u===current?.96:.62;
            ctx.setLineDash([2,1.25]);
            ctx.beginPath();ctx.moveTo(u.x,u.z);
            for(const p of u.path)ctx.lineTo(p.x,p.z);
            ctx.stroke();ctx.setLineDash([]);
        }
        if(team){
            for(const s of state.sectors){
                const ink=s.contested?'#ffcf74':s.owner==='enemy'?'#ff8370':s.owner==='ally'?'#88efda':'#f9ecd5';
                dot(s.x,s.z,7.5,ink);
                dot(s.x,s.z,6.5,'#132027');
                ctx.fillStyle=ink;ctx.textAlign='center';ctx.textBaseline='middle';
                ctx.font='bold 10px sans-serif';
                ctx.fillText(s.id,s.x,s.z+.8);
            }
            const delta=state.nextWave-state.tick;
            if(delta>0&&delta<=5*HZ){
                const {x,z}=state.entry;
                ctx.strokeStyle='#ff865b';ctx.lineWidth=1.15;
                ctx.beginPath();ctx.arc(x,z,4+(state.tick%HZ)/HZ*8,0,Math.PI*2);ctx.stroke();
                dot(x,z,3,'#ff7857');
            }
        }
        for(const e of state.enemies)dot(e.x,e.z,e.type==='guard'?2:1.55,'#ff8067');
        for(const u of state.slots){
            if(!u.type)continue;
            ctx.save();ctx.translate(u.x,u.z);ctx.rotate(u.heading);
            if(group?.has(u.id)&&team)dot(0,0,4.7,'#ffda91');
            if(u===current||team)dot(0,0,3.6,'#182421');
            ctx.fillStyle=u===current?'#ffd185':'#a3e5f4';
            ctx.beginPath();ctx.moveTo(0,-3.4);ctx.lineTo(2.4,2.3);
            ctx.lineTo(0,1.4);ctx.lineTo(-2.4,2.3);ctx.fill();ctx.restore();
        }
    }
    return {draw,world};
}
