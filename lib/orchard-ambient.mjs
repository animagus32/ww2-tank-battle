// Pure presentation helpers for the Orchard Defense battle scene.
// No DOM and no Three.js here, so the battle rules stay untouched and this module can be unit tested in Node.

const clamp=(v,lo,hi)=>v<lo?lo:v>hi?hi:v;

// The sky, the cloud shadows and the foliage share one wind direction so they never disagree.
export const WIND=Object.freeze({x:.86,z:.50});
export const CLOUD_SPEED=5;

// A slow gust envelope in 0..1. The foliage shader mirrors this shape, the ambience uses it for the wind bed.
export function gust(time){
    const a=Math.sin(time*.31)*Math.sin(time*.17+1.3);
    return clamp(.55+.45*a,0,1);
}

// North is -z, matching the "north up" minimap orientation.
export function compassBearing(yaw){
    const east=Math.cos(yaw),north=-Math.sin(yaw);
    return (Math.atan2(east,north)*180/Math.PI+360)%360;
}

const COMPASS=['北','东北','东','东南','南','西南','西','西北'];
export function compassLabel(deg){
    const index=Math.round((((deg%360)+360)%360)/45)%8;
    return COMPASS[index];
}

// How hard an event shakes the camera. Handovers and reloads never move the view.
export function impactWeight(kind,flags={}){
    if(kind==='fire')return flags.playerShot?.26:.10;
    if(kind==='detonate')return .72;
    if(kind==='wreck')return .55;
    if(kind==='hit')return flags.targetPlayer?.30:.10;
    if(kind==='ricochet'||kind==='nonpen')return flags.targetPlayer?.16:.05;
    if(kind==='earth'||kind==='stone'||kind==='brick')return .10;
    return 0;
}

export function addTrauma(current,kind,distance,flags={}){
    const weight=impactWeight(kind,flags);
    if(!weight)return current;
    const reach=kind==='fire'?70:(kind==='wreck'||kind==='detonate')?58:32;
    const falloff=1-clamp(distance/reach,0,1);
    return Math.min(1,current+weight*falloff);
}

// Bounded shake offset in metres; a calm camera returns exactly zero.
export function shakeOffset(trauma,time){
    if(!(trauma>0))return {x:0,y:0,z:0};
    const s=trauma*trauma;
    return {x:s*.17*Math.sin(time*57.3+1.7),y:s*.11*Math.sin(time*43.1+.4),z:s*.17*Math.sin(time*49.7+2.9)};
}

// A fixed size buffer that keeps the newest entries, used for decals and screen markers.
export function createRing(capacity){
    const items=[];
    return {
        push(item){
            items.push(item);
            if(items.length>capacity)items.shift();
            return item;
        },
        get size(){return items.length;},
        values(){return items;},
        clear(){items.length=0;}
    };
}
