// The page owns input focus and pointer lock. Simulation time controls the turret.
export const cameraViews=Object.freeze({
    chase:{label:'跟车',next:'turret'},
    turret:{label:'炮塔',next:'scope'},
    scope:{label:'瞄准镜',next:'chase'}
});

export function wheelPower(zoom,event){
    if(zoom===1||event.ctrlKey||!event.deltaY)return zoom;
    return event.deltaY<0?4:2;
}
export function limitLook(pitch,wide=false){
    return wide?Math.max(-.58,Math.min(.72,pitch)):Math.max(-.24,Math.min(.24,pitch));
}
export function turretJog(held,step,zoom){
    return (Number(held.has('KeyE'))-Number(held.has('KeyQ')))*1.65*step/zoom;
}
export function steering(pressed){
    return {drive:Number(pressed('up'))-Number(pressed('down')),
        steer:Number(pressed('right'))-Number(pressed('left'))};
}

// A short click gives exactly one pulse. Holding the left button gives
// sustained fire. Either button may be dragged to aim without firing.
export function bindTurretPointer(canvas,{active,power,aim,tap}){
    const document=canvas.ownerDocument;
    let drag=null,held=false;
    const locked=()=>document.pointerLockElement===canvas;
    const reset=()=>{drag=null;held=false;};
    document.addEventListener('pointerlockchange',reset);
    canvas.addEventListener('contextmenu',e=>e.preventDefault());
    canvas.addEventListener('pointerdown',e=>{
        if(!active()||drag||![0,2].includes(e.button))return;
        if(locked()){
            if(e.button===0){tap();held=true;}
            return;
        }
        e.preventDefault();
        canvas.focus({preventScroll:true});
        canvas.setPointerCapture(e.pointerId);
        drag={id:e.pointerId,x:e.clientX,y:e.clientY,travel:0,started:performance.now(),
            mouse:e.pointerType==='mouse'&&e.button===0};
    });
    canvas.addEventListener('pointermove',e=>{
        if(!active())return;
        if(locked()){
            const gain=.0024/power();
            aim(e.movementX*gain,-e.movementY*gain*.82);
            return;
        }
        if(!drag||drag.id!==e.pointerId)return;
        const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
        drag.x=e.clientX;drag.y=e.clientY;
        drag.travel+=Math.hypot(dx,dy);
        const gain=.0036/power()*(e.pointerType==='touch'?1.32:1);
        aim(dx*gain,-dy*gain*.82);
    });
    function release(e){
        if(locked()){held=false;return;}
        if(!drag||drag.id!==e.pointerId)return;
        if(active()&&e.type==='pointerup'&&drag.mouse&&drag.travel<=4&&performance.now()-drag.started<180)tap();
        reset();
    }
    for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,release);
    return {reset,firing(now){
        return held||Boolean(drag?.mouse&&drag.travel<=4&&now-drag.started>=160);
    }};
}
