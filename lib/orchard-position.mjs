import {GoalEvaluator,Think} from '../runtime/vendor/yuka-0.7.8.mjs';
import {insideCaptureZone} from './orchard-objective.mjs';
import {findScoredRoute} from './orchard-path.mjs';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const berthOf=mate=>mate.ai?.parking??mate;

// Cache the selected route on the vehicle. Only coordinates and simulation time
// survive a snapshot, the Yuka arbitrator below needs no persistent goal stack.
export function reserveBerth(game,unit,id,choice){
    unit.ai.parking={id,x:choice.x,z:choice.z};
    unit.route=choice.route;
    unit.targetId=id;
    unit.nextRoute=game.time+2;
}

export function objectiveBerth({game,unit,mates,visible},support){
    const zone=game.objective.zone,[x0,z0,x1,z1]=zone;
    const center={x:(x0+x1)/2,z:(z0+z1)/2};
    const claimed=mates.map(berthOf);
    // Include the runner's destination even before its first movement step.
    if(support)claimed.push(center);
    const candidates=[];
    const margin=support?-4:Math.min(4,(x1-x0)/4,(z1-z0)/4);
    for(const fx of [0,.25,.5,.75,1])for(const fz of [0,.5,1]){
        if(support&&fx>0&&fx<1&&fz===.5)continue;
        candidates.push({x:x0+margin+fx*(x1-x0-2*margin),z:z0+margin+fz*(z1-z0-2*margin)});
    }
    if(insideCaptureZone(unit,zone)&&!support)candidates.push(unit);
    return findScoredRoute(game,unit,candidates,p=>{
        if(insideCaptureZone(p,zone)===support)return -Infinity;
        const gap=Math.min(18,...claimed.map(m=>distance(p,m)));
        if(gap<8)return -Infinity;
        if(!support)return gap*1.8-distance(p,center)*2;
        // Scenery may obscure the middle of a square. A view into its near
        // half also helps a teammate, even when the exact centre is hidden.
        const observer={...unit,x:p.x,z:p.z};
        const nearSide={x:(p.x+center.x)/2,z:(p.z+center.z)/2};
        const sight=visible(game,observer,center)?2:Number(visible(game,observer,nearSide));
        return gap*1.8+sight*12-distance(p,center)*.75;
    });
}

class HoldPosition extends GoalEvaluator {
    calculateDesirability(frame){return frame.holdScore;}
    setGoal(frame){frame.move=false;}
}
class ChangePosition extends GoalEvaluator {
    calculateDesirability(frame){return frame.moveScore;}
    setGoal(frame){frame.move=true;}
}
const positioning=new Think().addEvaluator(new ChangePosition()).addEvaluator(new HoldPosition());

export function considerNewBerth(frame){
    const {game,unit,seen,mates,visible}=frame;
    const partners=mates.filter(m=>m.ai?.lockId===seen.id);
    // A stable ID breaks ties between teammates looking at the same target.
    if(!partners.some(m=>m.id<unit.id))return;
    const anchors=partners.map(berthOf);
    const claims=mates.map(berthOf);
    const value=p=>{
        const dx=p.x-seen.x,dz=p.z-seen.z,range=Math.hypot(dx,dz);
        if(range<1||range>50)return -Infinity;
        const gap=Math.min(20,...claims.map(m=>distance(m,p)));
        if(gap<9.5)return -Infinity;
        let alignment=-1;
        for(const m of anchors){
            const mx=m.x-seen.x,mz=m.z-seen.z;
            alignment=Math.max(alignment,(mx*dx+mz*dz)/(range*Math.max(1,Math.hypot(mx,mz))));
        }
        return 50*(1-alignment)+gap;
    };
    const candidates=[];
    for(const radius of [9,16])for(let i=0;i<8;i++){
        const angle=i*Math.PI/4;
        candidates.push({x:unit.x+radius*Math.cos(angle),z:unit.z+radius*Math.sin(angle)});
    }
    const choice=findScoredRoute(game,unit,candidates,p=>{
        const score=value(p);
        return Number.isFinite(score)&&visible(game,{...unit,...p},seen)?score:-Infinity;
    },30);
    if(!choice)return;
    // A new route must pay for its detour and improve on holding by a margin.
    // The maximum position value is 120 (100 from angle and 20 from spacing).
    const decision={holdScore:(Math.max(0,value(unit))+6)/126,moveScore:Math.max(0,choice.value)/126,move:false};
    positioning.owner=decision;
    positioning.arbitrate();
    if(decision.move)reserveBerth(game,unit,'parking',choice);
}
