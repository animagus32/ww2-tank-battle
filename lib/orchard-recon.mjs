import vehicles from './orchard-vehicles.json' with {type:'json'};
// Vision rules for the orchard battle.
// An enemy tank is only reported to the crew while a friendly vehicle can actually see it, so
// the map stops handing out the whole enemy order for free.
export const reconSpec=Object.freeze({
    playerRange:120,
    playerZoomRange:160,
    allyRange:90,
    firedRange:180,
    firedReveal:4,
    memorySeconds:12,
    tick:.2
});
export function createRecon(enabled=true){
    return {enabled:Boolean(enabled),nextTick:0,playerRange:null};
}
export const isSpotted=v=>Boolean(v?.spotted);
/** The stale mark of a tank that dropped out of sight, kept for a while on the map. */
export function lastSeenMark(v,time){
    if(!v?.lastSeen)return null;
    const age=time-(v.lastSeen.time??-99);
    if(age>reconSpec.memorySeconds)return null;
    return {x:v.lastSeen.x,z:v.lastSeen.z,age,fade:1-age/reconSpec.memorySeconds};
}

/**
 * Refresh the spotted state of every enemy tank.
 * The scan runs at a fixed rate and caches the result, so the line-of-sight rays stay cheap.
 */
export function updateRecon(s,dt,visible,emit){
    const enemies=(s.enemies??[]).filter(v=>v.hp>0);
    const friends=[s.player,...(s.allies??[])].filter(v=>v&&v.hp>0);
    if(!s.recon?.enabled){
        // Without the fog of war every hostile stays on the map, exactly like the old build.
        for(const v of enemies){
            v.spotted=true;
            v.lastSeen={x:v.x,z:v.z,time:s.time};
        }
        return;
    }
    if(s.time<(s.recon?.nextTick??0))return;
    s.recon.nextTick=s.time+reconSpec.tick;
    const playerRange=s.recon?.playerRange??reconSpec.playerRange;
    for(const v of enemies){
        const flashed=s.time-(v.fired??-10)<reconSpec.firedReveal;
        let spotted=false;
        for(const friend of friends){
            const range=flashed?reconSpec.firedRange:Math.max(friend.player?playerRange:reconSpec.allyRange,vehicles[friend.type]?.scoutRange??0);
            if(Math.hypot(friend.x-v.x,friend.z-v.z)>range)continue;
            if(visible(s,friend,v)){spotted=true;break;}
        }
        if(spotted){
            v.lastSeen={x:v.x,z:v.z,time:s.time};
            if(!v.spotted){
                v.spotted=true;
                v.spottedSince=s.time;
                emit?.('spotted',v,true);
            }
        }else{
            const was=v.spotted;
            v.spotted=false;
            if(was)emit?.('lost-sight',v,false);
        }
    }
}
