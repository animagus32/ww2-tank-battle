// The survey fixes each tangent intersection and its turning radius, in metres.
// Long straights lead into a left at the mill, a right-hand switchback and the meadow hairpin.
const survey=[
    [-38,40,30],[18,43,36],[70,43,35],[118,41,14.5,'mill'],[106,-2,28],[95,-17,20],
    [65,-12,14.5,'orchard'],[56,-55,24],[31,-65,25],[9,-57,28],[-16,-37,24],[-39,-35,27],
    [-66,-52,22],[-82,-35,23],[-138,-13,14.2,'meadow'],[-76,17,23],[-60,37,26],
];
const turns=survey.map(([x,z,radius,id],i)=>{
    const [ax,az]=survey[(i+survey.length-1)%survey.length],[bx,bz]=survey[(i+1)%survey.length];
    const incoming=Math.atan2(z-az,x-ax),outgoing=Math.atan2(bz-z,bx-x);
    const angle=Math.atan2(Math.sin(outgoing-incoming),Math.cos(outgoing-incoming));
    return {x,z,id,incoming,outgoing,angle,trim:radius*Math.tan(Math.abs(angle)/2)};
});
for(const [i,a] of turns.entries()){
    const b=turns[(i+1)%turns.length],available=Math.hypot(a.x-b.x,a.z-b.z)-1;
    const factor=Math.min(1,available/(a.trim+b.trim));
    a.trim*=factor;b.trim*=factor;
}
const samples=[];
function sample(x,z,heading){
    const last=samples.at(-1),distance=last?last.distance+Math.hypot(x-last.x,z-last.z):0;
    samples.push({x,z,tx:Math.cos(heading),tz:Math.sin(heading),distance});
    return distance;
}
const first=turns[0];
sample(first.x+Math.cos(first.outgoing)*first.trim,first.z+Math.sin(first.outgoing)*first.trim,first.outgoing);
export const TECHNICAL_TURNS=[];
for(let i=1;i<=turns.length;i++){
    const {x,z,id,incoming,angle,trim}=turns[i%turns.length];
    const direction=Math.sign(angle),radius=trim/Math.tan(Math.abs(angle)/2);
    const startX=x-trim*Math.cos(incoming),startZ=z-trim*Math.sin(incoming);
    const entry=sample(startX,startZ,incoming);
    const cx=startX-direction*radius*Math.sin(incoming),cz=startZ+direction*radius*Math.cos(incoming);
    const steps=Math.ceil(radius*Math.abs(angle)/.52);
    for(let k=1;k<=steps;k++){
        const heading=incoming+angle*k/steps;
        sample(cx+direction*radius*Math.sin(heading),cz-direction*radius*Math.cos(heading),heading);
    }
    const exit=samples.at(-1).distance;
    if(id)TECHNICAL_TURNS.push({id,entry,apex:(entry+exit)*.5,exit,direction,radius});
}
export const LENGTH=samples.at(-1).distance;
export const HALF_WIDTH = 8;
export const BRIDGE_CENTER = .64*LENGTH;
export const PLANK_SPACING = .52;
export const BRIDGE_HALF_PLANKS = 12;
export const PADS = [{at:.12,lane:-3.8},{at:(TECHNICAL_TURNS[1].exit+4)/LENGTH,lane:3.8},
    {at:(TECHNICAL_TURNS[2].exit+10)/LENGTH,lane:0}];
export const wrap = distance => ((distance % LENGTH) + LENGTH) % LENGTH;
export function height(x, z) {
    return 1.45*Math.sin(x*.023) + 1.05*Math.cos(z*.037+x*.008);
}
export function course(distance, lane = 0) {
    const s = wrap(distance);
    let lo = 0, hi = samples.length-1;
    while (hi-lo > 1) {
        const mid = (lo+hi) >> 1;
        if (samples[mid].distance <= s) lo = mid;
        else hi = mid;
    }
    const a = samples[lo], b = samples[hi], span = b.distance-a.distance;
    const t=(s-a.distance)/span;
    const dx=a.tx+(b.tx-a.tx)*t,dz=a.tz+(b.tz-a.tz)*t,n=Math.hypot(dx,dz);
    const tx=dx/n,tz=dz/n;
    const x = a.x+(b.x-a.x)*t-lane*tz;
    const z = a.z+(b.z-a.z)*t+lane*tx;
    return {x, z, y:height(x,z), tx, tz};
}
export function bend(distance) {
    const a = course(distance-3), b = course(distance+3);
    return (a.tx*b.tz-a.tz*b.tx)/6;
}

// Distance is measured along the course, including through the opening and closing turns.
export const SWEEPERS=TECHNICAL_TURNS.map((turn,i)=>({
    apex:turn.apex/LENGTH,span:[42,31,38][i],extra:[2.4,1.9,2.6][i],
}));
export function roadHalfWidth(distance) {
    const s=wrap(distance);
    let width=HALF_WIDTH;
    for(const {apex,span,extra} of SWEEPERS){
        const t=Math.abs(s-apex*LENGTH)/span;
        if(t<1)width+=extra*(1+Math.cos(Math.PI*t))*.5;
    }
    return width;
}

const site=(fraction,lane)=>course(fraction*LENGTH,lane);
export const LANDMARKS={
    mill:course(TECHNICAL_TURNS[0].apex,19),
    orchard:site(.417,-24),
    bridge:course(BRIDGE_CENTER),
    farm:site(.748,-24),
};

// Leave room for a hull alongside the timber rail and the start gantry.
export function laneLimit(distance) {
    const s=wrap(distance);
    const nearGate=Math.min(s,LENGTH-s);
    const nearBridge=Math.abs(s-BRIDGE_CENTER);
    return Math.min(roadHalfWidth(distance)+.9,7.6+nearGate*.14,
        6.65+Math.max(0,nearBridge-(BRIDGE_HALF_PLANKS+.5)*PLANK_SPACING)*.16);
}
