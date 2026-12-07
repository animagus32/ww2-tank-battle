// Town-specific map data: the cider house footprint, the orchard lanes and the staging slots.
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));

export const BASE={x:-1.15,z:-1.05};

export function roadZ(x,north){
    const inner=north?-7.7-1.85*Math.sin(.103*x+.65)+.036*x:5.35-2.25*Math.sin(.091*x)-.04*x;
    if(Math.abs(x)<=38)return inner;
    const t=clamp((Math.abs(x)-38)/14,0,1),blend=t*t*(3-2*t);
    const outer=north?-8:(x<0?6.5:5);
    return inner*(1-blend)+outer*blend;
}
export const roadAngle=(x,north)=>Math.atan2(roadZ(x+.2,north)-roadZ(x-.2,north),.4);

/** Staging slots on the town avenues, in the order the arena builder draws them. */
export function townSpawnCandidates(west){
    const sign=west?-1:1;
    const baseAngle=west?0:Math.PI;
    const candidates=[];
    // Central south & north lanes
    for(const north of [false,true])for(const xOff of [68,78,88])for(const side of [-1.4,1.4]){
        const x=sign*xOff,angle=roadAngle(x,north)+baseAngle;
        candidates.push({x:x-Math.sin(angle)*side,z:roadZ(x,north)+Math.cos(angle)*side,angle,band:'center'});
    }
    // North Ring Ave (z=-42) and South Market Ave (z=+40)
    for(const [zBase,band] of [[-42,'north'],[40,'south']])for(const xOff of [67,78,88])for(const side of [-1.4,1.4]){
        candidates.push({x:sign*xOff,z:zBase+side,angle:baseAngle,band});
    }
    // Staging boulevard flanks (x=+-78)
    for(const z of [-26,-16,18,28])for(const xOff of [74,82]){
        candidates.push({x:sign*xOff,z,angle:baseAngle,band:z<0?'north':'south'});
    }
    return candidates;
}
