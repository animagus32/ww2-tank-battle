import {boardOf} from './orchard-maps.mjs';
import vehicles from './orchard-vehicles.json' with {type:'json'};

// A mission can revisit the same road in different weather.
export function trackSurface(board){
    return board.id==='berlin'||board.id==='quayside'?'stone':'soil';
}

// Sample the distance travelled by this belt, including its share of a hull turn.
export function sampleTrackDust(track,v,dt,time,board=boardOf(),surface=trackSurface(board)){
    if(surface==='deck'||v.lift>0)return;
    const speed=v.speed-v.turnSpeed*track.offset;
    if(!speed)return;
    track.distance+=Math.abs(speed)*dt;
    if(track.distance<.48)return;
    track.distance-=.48;

    const seed=++track.sequence*31+v.id*103+(track.offset>0?11:0);
    let bits=seed;
    const random=()=>((bits=(Math.imul(bits,1664525)+1013904223)>>>0)/4294967296);
    const c=Math.cos(v.angle),s=Math.sin(v.angle),direction=Math.sign(speed);
    const side=Math.sign(track.offset),offset=track.offset+(random()-.5)*.30;
    const along=-direction*(vehicles[v.type].halfLength-.17+random()*.35);
    const x=v.x+along*c-offset*s,z=v.z+along*s+offset*c;
    const road=board.roadCover(x,z),pace=Math.min(1,Math.abs(speed)/5.2);
    const turn=Math.min(1,Math.abs(v.turnSpeed)/1.15);
    const throwBack=-direction*(.44+.56*pace+.22*turn),outward=side*(.26+random()*.46+.24*turn);
    const puff={seed,birth:time,x,z,y:board.terrainHeight(x,z)+.20,ground:true,
        dx:c*throwBack-s*outward,dz:s*throwBack+c*outward,
        life:1.12+road*.62+turn*.18+random()*.44,rise:.40+pace*.44+turn*.16+random()*.28,
        radius:1.30+road*.76+pace*.74+turn*.28+random()*.58,aspect:.54+random()*.25,
        strength:(.33+road*.58+turn*.10)*(.66+.34*pace),spin:(random()-.5)*.58};
    if(surface==='rain'){
        puff.life*=.29;puff.rise*=.56;puff.radius*=.62;puff.strength*=.53;
    }else if(surface==='stone'){
        puff.life*=.55;puff.radius*=.73;puff.strength*=.58;
    }
    return puff;
}
