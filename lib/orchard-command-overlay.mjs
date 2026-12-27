import {formationSlots} from './orchard-orders.mjs';
import vehicles from './orchard-vehicles.json' with {type:'json'};

const mint='#9ff5cb',red='#ff927d',gold='#ffdc8c';
const labelWidth=88;
const colors={move:mint,advance:gold,reverse:'#a4dcff',attack:red};
export const contacts=s=>s.enemies.filter(v=>v.hp>0&&!v.captured&&(!s.recon?.enabled||v.spotted));

// Use the same projected hull and nameplate for both picking and painting.
export function unitMarks(units,point){
    const marks=[];
    for(const unit of units){
        const {x,z,type}=unit,p=point(x,z,1.15);
        const r=Math.max(12,point(x+vehicles[type].halfLength+.45,z,1.15).x-p.x);
        const anchor=p.y-r*.86-4;
        let top=anchor-22;
        if(p.visible){
            // Keep closely parked crews separately clickable, including at the widest zoom.
            while(top>=24&&marks.some(m=>m.visible&&Math.abs(m.x-p.x)<labelWidth+2&&Math.abs(m.top-top)<24))top-=24;
        }
        marks.push({...p,r,top,anchor,unit});
    }
    return marks;
}

export function hitUnit(marks,p){
    let hit=null,best=Infinity;
    for(const mark of marks){
        if(!mark.visible)continue;
        const dx=Math.abs(p.x-mark.x),dy=p.y-mark.y;
        const label=dx<=labelWidth/2&&p.y>=mark.top&&p.y<=mark.top+22;
        if(label)return mark.unit;
        const distance=Math.hypot(dx,dy*1.08)/Math.max(18,mark.r);
        if(distance<=1&&distance<best){hit=mark.unit;best=distance;}
    }
    return hit;
}

function stroke(pen,color,width=2){
    pen.strokeStyle='#0d211bc9';pen.lineWidth=width+2;pen.stroke();
    pen.strokeStyle=color;pen.lineWidth=width;pen.stroke();
}
function ellipse(pen,p,r,color){
    pen.beginPath();pen.ellipse(p.x,p.y,r,r*.84,0,0,Math.PI*2);stroke(pen,color);
}
function arrow(pen,p,q,color){
    const a=Math.atan2(q.y-p.y,q.x-p.x),x=Math.cos(a),y=Math.sin(a);
    pen.beginPath();pen.moveTo(p.x,p.y);pen.lineTo(q.x,q.y);
    pen.moveTo(q.x-8*x-5*y,q.y-8*y+5*x);pen.lineTo(q.x,q.y);pen.lineTo(q.x-8*x+5*y,q.y-8*y-5*x);
    stroke(pen,color,2.5);
}
function destination(pen,point,order){
    const p=point(order.x,order.z,.2),color=colors[order.kind];
    ellipse(pen,p,order.kind==='attack'?13:6,color);
    if(Number.isFinite(order.facing)){
        const q=point(order.x+4*Math.cos(order.facing),order.z+4*Math.sin(order.facing),.2);
        arrow(pen,p,q,color);
    }
}
function drawRoute(pen,point,v){
    const active=v.order;
    if(!active)return;
    let p=point(v.x,v.z,.2);
    const draw=order=>{
        if(order.kind==='hold')return;
        const q=point(order.x,order.z,.2),current=order===active;
        pen.beginPath();pen.moveTo(p.x,p.y);
        if(current&&order.kind!=='attack'){
            for(const node of v.route){
                const via=point(node.x,node.z,.2);
                pen.lineTo(via.x,via.y);
            }
        }
        pen.lineTo(q.x,q.y);
        pen.setLineDash(current?[7,4]:[3,5]);stroke(pen,colors[order.kind],current?2:1.5);
        pen.setLineDash([]);destination(pen,point,order);p=q;
    };
    draw(active);
    if(active.queue)for(const next of active.queue)draw(next);
}

function drawUnit(pen,mark,selected,hover){
    const {x,y,top,r,unit:v}=mark;
    const color=v.friendly?(v.player?gold:mint):red;
    if(selected||hover){
        ellipse(pen,mark,r,hover?(v.friendly?'#fff4c9':red):mint);
        const angle=v.angle,c=Math.cos(angle),s=Math.sin(angle);
        const tip={x:x+c*(r+7),y:y+s*(r+7)*.84};
        arrow(pen,{x:x+c*r,y:y+s*r*.84},tip,selected?mint:color);
    }
    const left=Math.round(x)-labelWidth/2,t=Math.round(top);
    if(mark.anchor-top>23){
        pen.beginPath();pen.moveTo(x,t+22);pen.lineTo(x,mark.anchor);
        stroke(pen,color,1);
    }
    pen.fillStyle=selected?'#14392ff5':'#101b19e8';pen.fillRect(left,t,labelWidth,22);
    if(hover||selected){
        pen.strokeStyle=hover?'#fff5d8':mint;pen.lineWidth=1;pen.strokeRect(left+.5,t+.5,labelWidth-1,21);
    }
    const hp=Math.max(.01,Number(v.hp.toFixed(2)))+'/'+v.maxHp;
    pen.font='bold 10px system-ui';pen.textAlign='left';pen.fillStyle='#fff6dd';
    pen.fillText(vehicles[v.type].tag,left+5,t+13,labelWidth-14-Math.min(34,pen.measureText(hp).width));
    pen.textAlign='right';pen.fillStyle=color;pen.fillText(hp,left+labelWidth-5,t+13,34);
    pen.fillStyle='#60453c';pen.fillRect(left+4,t+16,labelWidth-8,3);
    pen.fillStyle=color;pen.fillRect(left+4,t+16,(labelWidth-8)*v.hp/v.maxHp,3);
}

export function drawTactics(pen,point,marks,selected,hover,box,preview){
    pen.save();pen.lineJoin=pen.lineCap='round';
    const crews=[];
    for(const {unit:v} of marks)if(selected.has(v.id)){
        crews.push(v);
        drawRoute(pen,point,v);
    }
    for(const mark of marks)if(mark.visible){
        const v=mark.unit;
        drawUnit(pen,mark,selected.has(v.id),hover===v||(box&&v.friendly&&box(mark)));
    }
    if(preview){
        const {x,z,facing,kind}=preview;
        const color=colors[kind],c=Math.cos(facing),s=Math.sin(facing);
        for(const slot of formationSlots(crews,preview)){
            const {halfLength:l,halfWidth:w}=vehicles[slot.unit.type];
            pen.beginPath();
            for(const [a,b] of [[-l,-w],[l,-w],[l,w],[-l,w]]){
                const p=point(slot.x+c*a-s*b,slot.z+s*a+c*b,.2);
                pen.lineTo(p.x,p.y);
            }
            pen.closePath();pen.fillStyle=color+'66';pen.fill();stroke(pen,color);
            arrow(pen,point(slot.x,slot.z,.2),point(slot.x+c*(l+1.5),slot.z+s*(l+1.5),.2),color);
        }
        const p=point(x,z,.2);
        if(crews.length>1&&Math.hypot(p.x-preview.end.x,p.y-preview.end.y)>12)arrow(pen,p,preview.end,color);
    }
    pen.restore();
}
