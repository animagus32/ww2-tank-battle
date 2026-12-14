import {addTrauma,shakeOffset} from './orchard-ambient.mjs';
import {shotMotion,chaseBoom,scopeFov,scopeMotionScale} from './orchard-lens.mjs';
import vehicles from './orchard-vehicles.json' with {type:'json'};
import {terrainFor} from './shanghai-field.mjs';

const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const horizon=[
    {x1:-122,x2:-94,z1:-80,z2:43},
    {x1:94,x2:122,z1:-80,z2:43},
    {x1:-92,x2:92,z1:-100,z2:-73}
];
const skylines=new WeakMap();
function skylineFor(walls){
    const {blocks}=terrainFor(walls);
    if(!skylines.has(blocks))skylines.set(blocks,blocks.concat(horizon));
    return skylines.get(blocks);
}

// In close quarters another vehicle can pass between our camera and the
// selected tank. Clip only that foreground vehicle, never one ahead of us.
export function inForeground(eye,unit,other){
    const dx=eye.x-unit.x,dz=eye.z-unit.z;
    const distance=Math.hypot(dx,dz);
    if(distance<3||eye.y>8)return false;
    const x=other.x-unit.x,z=other.z-unit.z;
    const along=(dx*x+dz*z)/distance;
    return along>2&&along<distance+2&&Math.abs(x*dz-z*dx)<2.7*distance;
}

// Shorten the arm gradually as the eye approaches a facade or rounds a corner.
function clearance(unit,dx,dz,reach,walls){
    const skyline=skylineFor(walls);
    for(let d=0;d<reach+.8;d+=.5){
        const x=unit.x-dx*d,z=unit.z-dz*d;
        for(const b of skyline){
            const gap=Math.hypot(Math.max(0,b.x1-x,x-b.x2),Math.max(0,b.z1-z,z-b.z2));
            reach=Math.min(reach,d-.8+Math.max(0,gap-.95)*4);
        }
    }
    return Math.max(.2,reach);
}

// Keep the driver's look separate from the assisted aim. Automatic changes
// of target must never swing the view around or feed back into the next aim.
export function driverCamera(){
    let lens='chase',power=1,back=10,yaw=0,tilt=0,base=null;
    const bearing=unit=>(base??unit.heading)+yaw;
    function relative(unit){
        const delta=bearing(unit)-unit.heading;
        return Math.atan2(Math.sin(delta),Math.cos(delta));
    }
    function center(heading=null){base=heading;yaw=tilt=0;back=10;}
    return {
        get lens(){return lens;},
        get power(){return power;},
        get offset(){return yaw;},
        get centered(){return yaw===0&&tilt===0&&back===10;},
        center,bearing,relative,
        followRecording(angle){base=angle;},
        reset(){center();lens='chase';power=1;},
        cycle(){
            lens={chase:'turret',turret:'scope',scope:'chase'}[lens];
            power=lens==='scope'?2:1;
        },
        zoom(delta){
            if(lens==='chase')back=clamp(back*Math.exp(delta*.001),8.5,21);
            if(lens==='scope'&&delta)power=delta<0?4:2;
        },
        look(horizontal,vertical=0){
            const angle=yaw+horizontal/power;
            yaw=Math.atan2(Math.sin(angle),Math.cos(angle));
            tilt=clamp(tilt+vertical/power,-.24,.24);
        },
        pose(unit,aspect,short=false,wide=false,lookDelta=0,walls){
            const heading=bearing(unit)+lookDelta/power,dx=Math.sin(heading),dz=-Math.cos(heading);
            const spec=vehicles[unit.type],full=wide&&!!spec;
            if(lens!=='chase'){
                const fov=scopeFov(power);
                return {x:unit.x,y:full?spec.top+.24:2.7,z:unit.z,heading,pitch:(full?0:-.065)-tilt,
                    fov,near:.16};
            }
            // Orchard's low rear view. Pulling back also raises the eye for
            // a wider street view. Leave room for the bottom controls.
            const scale=clamp(1.05/aspect,1,1.55);
            // On desktop the HUD sits to the side, leaving room for Orchard's
            // level horizon. Small screens have a raised view over the controls.
            const boom=full?chaseBoom(spec,aspect,-tilt):null;
            const reach=boom?boom.reach*back/10:back*scale;
            const arm=clearance(unit,dx,dz,reach,walls);
            // Pass under the tram wires without a crossbeam sweeping through
            // the driver's sightline. Ease down on the approach from either end.
            const span=clamp((12-Math.abs(unit.x))/7,0,1)*clamp((36-Math.abs(unit.z-60))/10,0,1);
            const lift=boom?boom.height-1.5+.64*(back-10):(2.92+.64*(back-10))*scale;
            const underpass=span*clamp((12-back)/2,0,1);
            // Retract toward the driver's eye, not up over the roof. Otherwise
            // one tight corner can rotate the camera by nearly a right angle.
            const openRise=lift-(lift-1.87)*underpass;
            const anchor=(spec?.top??2.4)+.65-1.5;
            const rise=boom?anchor+(openRise-anchor)*arm/reach:
                openRise+Math.min(1.1,(reach-arm)*.35);
            const distance=Math.hypot(rise,arm);
            const angle=Math.atan2(openRise,reach);
            const zoom=clamp((back-10)/5,0,1);
            const pitch=boom?tilt+(angle-.077)*zoom:
                clamp(angle-.077+tilt+(short ? .062 : 0),-.08,Math.PI/2);
            return {
                x:unit.x-dx*arm,y:1.5+rise,z:unit.z-dz*arm,heading,pitch:-pitch,
                fov:49+Math.max(0,1-aspect)*30,near:Math.max(.23,distance-6.3)
            };
        }
    };
}

// Sample only recent, local events. Camera shake has no integrated render-time
// state and is never included in the heading sent back to the simulation.
export function cameraResponse(eye,driver,u,time,events){
    const power=driver.power,scale=scopeMotionScale(power);
    let trauma=0,fired=-Infinity;
    for(let i=events.length-1;i>=0;i--){
        const e=events[i],age=time-e.time;
        if(age>2)break;
        if(age<0)continue;
        const self=e.id===u.id;
        if(self&&e.kind==='deploy')break;
        if(self&&e.kind==='shot'&&e.type===u.type)fired=Math.max(fired,e.time);
        const kind=e.kind==='shot'?'fire':e.kind==='kill'?'wreck':e.kind;
        if(kind!=='fire'&&kind!=='hit'&&kind!=='wreck')continue;
        const distance=self?0:Math.hypot(e.x-u.x,e.z-u.z);
        trauma+=addTrauma(0,kind,distance,{playerShot:self,targetPlayer:self})*Math.exp(-age*2.6);
    }
    const {punch,ring,jolt}=shotMotion(time-fired,vehicles[u.type],scale);
    const chase=driver.lens==='chase',sin=Math.sin(eye.heading),cos=Math.cos(eye.heading);
    const room=chase?clamp((Math.hypot(eye.x-u.x,eye.z-u.z)-1)/6,0,1):1;
    const back=(chase ? .5 : .24)*punch*room*Math.cos(eye.pitch),side=chase ? .07*ring*room : 0;
    const bob=power>1?0:.012*Math.sin((u.travel??0)*3.2);
    trauma=Math.min(1,trauma);
    const shake=shakeOffset(trauma,time);
    return {...eye,
        x:eye.x-sin*back+cos*side+shake.x*scale,
        y:eye.y+(chase ? .20*punch+.09*ring : bob+jolt)+shake.y*scale,
        z:eye.z+cos*back+sin*side+shake.z*scale,
        pitch:eye.pitch+(chase ? .02 : .025)*punch,
        roll:trauma*trauma*.02*Math.sin(time*37.3)*scale
    };
}
