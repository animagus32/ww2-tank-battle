// Three landmark shots, followed by the player's own spawn. World metres.
// Each cut has a stable focus for shadows, independent of the player's side.
const shots={
    town:[
        {from:[-30,16,65],to:[-9,11,57],target:[3,4,12],fov:51},
        {from:[31,11,-38],to:[15,7,-28],target:[5,6,-54],fov:48},
        {from:[-31,5,38],to:[-14,3.6,41],target:[10,3,37],fov:53}
    ],
    station:[
        {from:[36,13,10],to:[14,10,3],target:[-9,3,-22],fov:53},
        {from:[-77,9,-46],to:[-56,6,-44],target:[-32,4,-20],fov:50},
        {from:[74,7,-11],to:[48,4,-13],target:[7,3,-16],fov:47}
    ],
    quayside:[
        {from:[-66,21,-116],to:[-34,16,-119],target:[8,5,-100],fov:52},
        {from:[-163,18,7],to:[-142,14,4],target:[-129,11,41],fov:53},
        {from:[53,22,24],to:[77,17,19],target:[119,6,-20],fov:48}
    ],
    windmill:[
        {from:[-38,15,47],to:[-19,13,28],target:[-3,9,4],fov:50},
        {from:[-42,8,-62],to:[-58,5,-53],target:[-84,5,-24],fov:49},
        {from:[29,5,66],to:[13,3,61],target:[0,6,39],fov:51}
    ],
    airfield:[
        {from:[-66,14,15],to:[-33,9,8],target:[10,4,-43],fov:47},
        {from:[-19,7,-12],to:[-35,4,-15],target:[-52,4,-43],fov:51},
        {from:[-43,3.3,-20],to:[-30,2.1,-19],target:[-35,1.7,-32],fov:44}
    ],
    yanxi:[
        {from:[-77,14,41],to:[-59,10,34],target:[-38,5,2],fov:50},
        {from:[38,15,-2],to:[52,10,6],target:[65,12,-29],fov:50},
        {from:[47,7,64],to:[29,4,62],target:[3,4,34],fov:50}
    ]
};

// Front at Dawn is in 4/4 at 640 ms per beat. Each view gets two bars.
const beat=.64,shotLength=8*beat,dissolve=1.5*beat;
export const previewStepLimit=.12;
const clamp=t=>Math.max(0,Math.min(1,t));
const smooth=t=>t*t*(3-2*t);

export function mapPreview(id,reducedMotion){
    if(!Object.hasOwn(shots,id))return null;
    const sequence=shots[id],cut=sequence.length*shotLength;
    const duration=reducedMotion?2:cut+shotLength;
    const flyby={eye:[],target:null,fov:0},center={x:0,z:0};
    const shot={duration,flyby,center,arrival:0,index:0,capture:false,blend:0,seek};
    function seek(seconds){
        const progress=clamp(seconds/duration);
        const time=reducedMotion?shotLength/2:Math.max(0,seconds);
        const index=Math.min(sequence.length,Math.floor(time/shotLength));
        const age=time-index*shotLength;
        shot.index=index;
        // Copy the outgoing view once, while its WebGL buffer is still valid.
        shot.capture=index<sequence.length&&age>=shotLength-previewStepLimit;
        shot.blend=index===0?0:1-smooth(clamp(age/dissolve));
        if(index===sequence.length){
            shot.flyby=shot.center=null;
            shot.arrival=clamp(age/shotLength);
            return progress;
        }
        const u=age/shotLength;
        const {from,to,target,fov}=sequence[index];
        const t=smooth(u);
        for(let i=0;i<3;i++)flyby.eye[i]=from[i]+(to[i]-from[i])*t;
        flyby.target=target;flyby.fov=fov;
        center.x=target[0];center.z=target[2];
        shot.flyby=flyby;shot.center=center;shot.arrival=0;
        return progress;
    }
    seek(0);
    return shot;
}

// Plan once per spawn. A rear-quarter arc turns to face the gun and eases
// into the *resolved* chase camera, including any shortening near a wall.
export function tankApproach(player,board,top,pose,fov){
    const {eye:end,aimDir}=pose;
    const reach=Math.hypot(end.x-player.x,end.z-player.z);
    const yaw=Math.atan2(aimDir.z,aimDir.x),pitch=Math.asin(aimDir.y);
    const turretY=board.terrainHeight(player.x,player.z)+top*.68;
    const eye=[0,0,0],target=[0,0,0],frame={eye,target,fov};
    let turn=0,extra=0,lift=0;
    function position(w){
        const a=yaw+w*turn,r=reach+w*extra;
        eye[0]=player.x-r*Math.cos(a);
        eye[1]=end.y+w*lift;
        eye[2]=player.z-r*Math.sin(a);
    }
    // Check the whole arc and its sightline before choosing a side. Avoid
    // per-frame collision corrections that would pop the camera in and out.
    function clear(){
        for(let i=1;i<=32;i++){
            position(i/32);
            for(let j=0;j<20;j++){
                const f=j/20,x=eye[0]+(player.x-eye[0])*f,z=eye[2]+(player.z-eye[2])*f;
                const h=eye[1]+(turretY-eye[1])*f-board.terrainHeight(x,z);
                if(h<.4||board.solidAtHeight(x,z,h,.37))return false;
            }
        }
        return true;
    }
    for(const angle of [.92,-.92,.47,-.47,0]){
        turn=angle;
        extra=reach*.43*Math.abs(turn);
        lift=2.6*Math.abs(turn);
        if(!turn||clear())break;
    }
    return t=>{
        const w=1-smooth(clamp(t));
        position(w);
        const a=yaw+w*turn,r=reach+w*extra;
        // A wall can shorten the boom to the turret. Keep the horizon in view.
        const look=Math.max(-.48,Math.atan2(turretY-eye[1],r));
        const b=pitch+(look-pitch)*smooth(clamp((1-t)*1.35));
        target[0]=eye[0]+120*Math.cos(b)*Math.cos(a);
        target[1]=eye[1]+120*Math.sin(b);
        target[2]=eye[2]+120*Math.cos(b)*Math.sin(a);
        frame.fov=fov-5*w;
        return frame;
    };
}
