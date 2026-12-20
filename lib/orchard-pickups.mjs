import {boardOf} from './orchard-maps.mjs';
import {findRoute} from './orchard-path.mjs';
import {sweepHull} from './orchard-hulls.mjs';
import vehicles from './orchard-vehicles.json' with {type:'json'};

export const pickupSpec=Object.freeze({interval:20,lifetime:40,limit:2,heal:2,halfSize:.7});

export function createPickups(seed){
    return {seed:Math.imul(seed^0x8f14a29b,0x9e3779b1)>>>0,nextAt:pickupSpec.interval,items:[]};
}

const distance2=(a,b)=>(a.x-b.x)**2+(a.z-b.z)**2;

function chooseSite(s,units,hull,random){
    const board=boardOf(s),{items}=s.pickups;
    const slots=board.slots.west.concat(board.slots.east);
    const live=units.filter(v=>v.hp>0);
    const occupied=live.concat(s.wrecks);
    const candidates=board.patrol.filter(p=>
        !board.waterAt?.(p.x,p.z)&&!board.hullContact(p.x,p.z,0,hull,s.bricks)
        &&!slots.some(v=>distance2(p,v)<100)
        &&!occupied.some(v=>distance2(p,v)<36)
        &&!items.some(other=>distance2(p,other)<100));
    // Only search paths for the sampled sites. A route can end short of a blocked goal.
    const teams=[live.filter(v=>v.friendly),live.filter(v=>!v.friendly)];
    while(candidates.length){
        const [p]=candidates.splice(Math.floor(random(s.pickups)*candidates.length),1);
        if(teams.every(team=>{
            if(!team.length)return true;
            const unit=team.reduce((a,b)=>distance2(a,p)<=distance2(b,p)?a:b);
            const end=findRoute(s,unit,p).at(-1);
            return end&&distance2(end,p)<=1.5**2;
        }))return p;
    }
}

function recipient(pack,units){
    const box={x:pack.x,z:pack.z,halfX:pickupSpec.halfSize,halfZ:pickupSpec.halfSize};
    let closest=null,best=Infinity;
    for(const v of units){
        if(v.hp<=0||v.hp>=v.maxHp)continue;
        const d=distance2(v,pack);
        if(closest&&(d>best||d===best&&v.id>closest.id))continue;
        if(sweepHull(box,v.x,v.z,v.angle,vehicles[v.type],0,0)===null)continue;
        closest=v;best=d;
    }
    return closest;
}

// Negative event ids keep pickups from changing the next vehicle id and its AI timing.
function announce(s,pack,kind,details={}){
    s.events.push({kind,id:kind==='pack-spawn'?-2*pack.id:1-2*pack.id,packId:pack.id,
        time:s.time,x:pack.x,z:pack.z,y:boardOf(s).terrainHeight(pack.x,pack.z),...details});
}

export function updatePickups(s,units,hull,random){
    const drops=s.pickups,now=s.time+1e-9;
    const {items}=drops;
    for(let i=items.length-1;i>=0;i--){
        const pack=items[i];
        if(now>=pack.until){items.splice(i,1);continue;}
        const v=recipient(pack,units);
        if(!v)continue;
        const heal=Math.min(pickupSpec.heal,v.maxHp-v.hp);
        v.hp+=heal;
        items.splice(i,1);
        announce(s,pack,'pack-taken',{unitId:v.id,player:v.player,team:v.friendly,heal,hp:v.hp,maxHp:v.maxHp});
    }
    if(now<drops.nextAt)return;
    const at=drops.nextAt;
    drops.nextAt+=pickupSpec.interval;
    if(items.length>=pickupSpec.limit)return;
    const site=chooseSite(s,units,hull,random);
    if(!site)return;
    const pack={id:at/pickupSpec.interval,x:site.x,z:site.z,until:at+pickupSpec.lifetime};
    items.push(pack);
    announce(s,pack,'pack-spawn');
}
