// Magnification scales the image at the same turret eye position.
export function scopeFov(power){
    return 2*Math.atan(Math.tan(46*Math.PI/360)/power)*180/Math.PI;
}

// Zoom magnifies motion once. Attenuate again to steady the higher-power sight.
export function scopeMotionScale(power){
    return 1/(power*power);
}

// Apply at draw time so switching lenses also affects smoke already in the air.
export function ownSmokeOpacity(power,shotAge){
    if(power===1)return 1;
    const density=power===4?.15:.24;
    return shotAge===undefined?density:density*Math.max(0,1-shotAge/.75);
}

// The battle and the Suzhou Creek campaign sample the same impulse from the
// simulation clock. Lens changes and replay seeks require no animation timer.
export function shotMotion(age,spec,motion=1){
    const heavy=Math.min(1.35,Math.max(.8,Math.sqrt((spec.caliber??75)/75)));
    if(!(age>=0&&age<.78))return {punch:0,ring:0,jolt:0};
    const punch=Math.min(1,age/.035)*Math.exp(-Math.max(0,age-.035)*6.2)*heavy*motion;
    const ring=Math.sin(age*34)*Math.exp(-age*7.2)*heavy;
    const jolt=age<.75?.16*punch+.12*Math.sin(age*32)*Math.exp(-age*6.5)*heavy*motion:0;
    return {punch,ring,jolt};
}

export function slideMotion(age,spec){
    const kick=age<0?0:Math.min(1,age/.028)*Math.exp(-Math.max(0,age-.05)*4.6);
    return (.6+.0028*(spec.caliber??75))*kick;
}

// Offset from the player's vehicle origin on level ground.
export function chaseBoom(spec,aspect,aimPitch){
    const arm=Math.max(1,1.09/aspect);
    const back=6.4+1.25*spec.halfLength;
    return {reach:arm*back*Math.cos(aimPitch),
        height:Math.max(.8,spec.top+.65+2.25*arm-Math.sin(aimPitch)*back*.65)};
}
