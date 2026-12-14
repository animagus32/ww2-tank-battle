// Fixed steps own decisions and events. Only the render pose is blended. Key
// by object, not slot number: a replacement must never glide in from a wreck.
export function motionFrames(){
    const poses=new WeakMap();
    let source,from;
    function remember(u){
        let p=poses.get(u);
        if(!p){p={display:{}};poses.set(u,p);}
        p.tick=from;
        p.x=u.x;p.z=u.z;p.heading=u.heading;p.aim=u.aim;p.travel=u.travel;
        p.type=u.type;p.status=u.status;
    }
    function capture(state){
        source=state;from=state.tick;
        state.slots.forEach(remember);
        state.enemies.forEach(remember);
        state.goals.forEach(remember);
    }
    function sample(state,fraction){
        if(source!==state||from!==state.tick-1)return state;
        const f=Math.max(0,Math.min(1,fraction));
        const angle=(a,b)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*f;
        function pose(u){
            const p=poses.get(u);
            if(!p||p.tick!==from||u.type!==p.type||u.status!==p.status)return u;
            const out=Object.assign(p.display,u);
            out.x=p.x+(u.x-p.x)*f;out.z=p.z+(u.z-p.z)*f;
            if(Number.isFinite(u.heading))out.heading=angle(p.heading,u.heading);
            if(Number.isFinite(u.aim))out.aim=angle(p.aim,u.aim);
            if(Number.isFinite(u.travel))out.travel=p.travel+(u.travel-p.travel)*f;
            return out;
        }
        return {...state,slots:state.slots.map(pose),enemies:state.enemies.map(pose),goals:state.goals.map(pose)};
    }
    return {capture,sample,reset(){source=null;}};
}
