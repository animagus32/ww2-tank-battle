import {boardOf,sceneryOf} from './orchard-maps.mjs';
import {sweepHull} from './orchard-hulls.mjs';
import {townSites,distanceToSite} from './orchard-skirmish-sites.mjs';
import {blastDebris,spawnDebris,stepDebris} from './orchard-debris.mjs';
import {blastScale} from './orchard-equipment.mjs';
import vehicles from './orchard-vehicles.json' with {type:'json'};

const materials={wagon:'metal',platform:'stone'};
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const ground=(s,x,z)=>boardOf(s).terrainHeight(x,z);

export function newDestruction(){
    return {objects:{},holes:[],craters:[],serial:0,blockages:[],blockRevision:0};
}

export function triggerSite(s,id){
    const site=townSites(boardOf(s)).all[id];
    const d=sceneryOf(s)?.destruction;
    if(!site||!d||!site.building||d.objects[id]?.down)return false;
    const angle=Math.atan2(site.z-s.player.z,site.x-s.player.x);
    damageSite(s,site,angle,2);
    return true;
}

// Debris, impacts and collapsing structures never spend combat IDs or change the
// combat random stream. The history is part of the match so a retry also restores the scenery.
function sound(s,x,y,z,material,major=false,kind='fracture',details){
    const d=sceneryOf(s).destruction;
    s.events.push({kind,id:-0x40000000-(++d.serial),x,y,z,time:s.time,material,major,
        volume:1/(1+Math.hypot(s.player.x-x,s.player.z-z)/23),...details});
}
function inPlaza(x,z,plaza){
    return plaza&&plaza.length>=4&&x>=plaza[0]&&x<=plaza[2]&&z>=plaza[1]&&z<=plaza[3];
}
function crater(s,x,z,radius,angle,{burst}={}){
    const d=sceneryOf(s).destruction;
    const board=boardOf(s);
    if(radius<.3)return;
    if(d.craters.length>=48)d.craters.shift();
    const surface=inPlaza(x,z,board.plaza)?'cobble'
        :board.roadCover(x,z)>.6?'road':'soil';
    d.craters.push({x,z,at:s.time,radius,angle,surface});
    const kind=surface==='road'||surface==='cobble'?'stone':'earth';
    spawnDebris(s,{x,z,y:ground(s,x,z)+.1,angle,kind,power:Math.min(1,radius*.52),major:radius>2,burst});
    if(!burst)blastDebris(s,x,z,radius*3.2,Math.min(1.2,radius*.65));
}

function occupied(s,site){
    return [s.player,...s.allies,...s.enemies].some(v=>
        sweepHull(site,v.x,v.z,v.angle,vehicles[v.type],0,0,-.32)!==null);
}

// Select the nearest facade in the building's local frame. The same hole drives
// the broken floor outline, the burst of contents and the delayed falling beams.
function breach(site,angle,hit){
    const {x,z,c,s,halfX,halfZ}=site;
    const dx=(hit?.x??x)-x,dz=(hit?.z??z)-z;
    const u=dx*c+dz*s,v=dz*c-dx*s;
    const a=Math.abs(u)+Math.abs(v)<.01?-Math.cos(angle-site.angle):u;
    const b=Math.abs(u)+Math.abs(v)<.01?-Math.sin(angle-site.angle):v;
    const end=Math.abs(a)/halfX>Math.abs(b)/halfZ,sign=Math.sign(end?a:b)||1;
    const nx=(end?c:-s)*sign,nz=(end?s:c)*sign;
    const side=end?halfZ:halfX,reach=end?halfX:halfZ;
    const half=Math.min(side*.65,3.3);
    const offset=clamp(-dx*nz+dz*nx,half-side,side-half);
    return {x:x+nx*reach-nz*offset,z:z+nz*reach+nx*offset,nx,nz,half,depth:Math.min(3.5,reach*1.2)};
}

function fallenBeams(s,site,face,material){
    const d=sceneryOf(s).destruction,items=d.blockages??=[];
    if(items.length>=6||site.halfX*site.halfZ<20||site.height<3)return;
    const {nx,nz}=face;
    const x=face.x+nx*1.65,z=face.z+nz*1.65;
    const board=boardOf(s);
    if(!board.inField(x,z)||board.coverHeight(x,z)>.4||board.inHouse(x,z))return;
    if(s.map==='station'&&Math.abs(z+14)<5)return;
    if(items.some(item=>Math.hypot(item.x-x,item.z-z)<6))return;
    // Keep the deployment lanes usable throughout waves and respawns.
    for(const west of [true,false]){
        if(board.spawnCandidates(west).some(p=>Math.hypot(p.x-x,p.z-z)<11))return;
    }
    items.push({id:-site.id-1,source:site.id,x,z,halfX:Math.min(3.2,face.half),halfZ:1.25,
        angle:Math.atan2(nx,-nz),c:-nz,s:nx,height:1.85,material,at:s.time+.95,until:s.time+10.5,active:false});
}

function updateBlockages(s,hit){
    const d=sceneryOf(s).destruction,items=d.blockages;
    if(!items?.length)return;
    for(let i=items.length-1;i>=0;i--){
        const b=items[i];
        if(hit&&(!b.active||distanceToSite(b,hit.x,hit.z)>hit.radius))continue;
        if(!hit&&s.time<b.at)continue;
        if(!hit&&s.time<b.until){
            if(b.active)continue;
            // A driver may pass underneath during the fall. Never pin a crew.
            if(occupied(s,b)||boardOf(s).voidAt(b.x,b.z)){items.splice(i,1);continue;}
            b.active=true;
        }else{
            items.splice(i,1);
            sound(s,b.x,ground(s,b.x,b.z)+.7,b.z,b.material,false,'rubbleClear');
        }
        d.blockRevision=(d.blockRevision??0)+1;
        s.gateRoutesChanged=true;
        spawnDebris(s,{x:b.x,z:b.z,y:ground(s,b.x,b.z)+.7,angle:b.angle,kind:b.material,power:.65});
    }
}

function damageSite(s,site,angle,strength,hit){
    const d=sceneryOf(s).destruction,old=d.objects[site.id];
    if(old?.down)return;
    const tough=site.kind!=='ruin'&&site.kind!=='monument';
    const down=!tough||!!old||strength>=2;
    const {x,z,kind,height}=site,y=ground(s,x,z);
    d.objects[site.id]={id:site.id,at:s.time,angle,down};
    const face=site.building&&height>=3&&!['wagon','monument','ruin'].includes(kind)
        ?old?.face??breach(site,angle,hit):null;
    if(!down&&face)d.objects[site.id].face=face;
    if(down&&old)d.objects[site.id].prior={angle:old.angle,age:Math.min(1,s.time-old.at),face};
    if(down&&old&&s.map==='windmill')d.objects[site.id].prior.at=old.at;
    if(down){
        d.holes.push(site);
        s.gateRoutesChanged=true;
    }
    const metal=s.map==='airfield'&&kind==='hall';
    const material=materials[kind]??(metal?'metal':'stone');
    sound(s,x,y+height*.35,z,material,true);
    spawnDebris(s,{x,y:y+height*.48,z,angle,kind:material,power:.95,major:true});
    if(face){
        const {nx,nz}=face,into=Math.atan2(nz,nx);
        const px=face.x+nx*.65,pz=face.z+nz*.65;
        spawnDebris(s,{x:px,z:pz,y:y+2.2,angle:into,kind:metal?'metal':'wood',power:.86});
        spawnDebris(s,{x:px,z:pz,y:y+2.6,angle:into,kind:metal?'panel':'brick',power:.79});
        spawnDebris(s,{x:px,z:pz,y:y+1.7,angle:into,kind:'case',power:.77});
        sound(s,px,y+2.2,pz,down?material:'glass');
        if(down)fallenBeams(s,site,face,material);
    }
    if(site.building){
        for(const side of [-1,1]){
            const dx=site.halfX*.63*side;
            spawnDebris(s,{x:x+site.c*dx,y:y+height*.72,z:z+site.s*dx,angle:angle+side,
                kind:down?(material==='metal'?'metal':'roof'):'glass',power:.9,major:down});
        }
    }
}

export function collideTown(s,v,speed,dx,dz){
    if(Math.abs(speed)<.7)return false;
    const board=boardOf(s),d=sceneryOf(s).destruction,spec=vehicles[v.type];
    let smashedBlockage=false;
    const items=d.blockages;
    if(items?.length){
        for(let i=items.length-1;i>=0;i--){
            const b=items[i];
            if(!b.active||sweepHull(b,v.x,v.z,v.angle,spec,dx,dz,-.28)===null)continue;
            items.splice(i,1);
            smashedBlockage=true;
            sound(s,b.x,ground(s,b.x,b.z)+.7,b.z,b.material,false,'rubbleClear');
            spawnDebris(s,{x:b.x,z:b.z,y:ground(s,b.x,b.z)+.7,angle:b.angle,kind:b.material,power:.75});
        }
        if(smashedBlockage){
            d.blockRevision=(d.blockRevision??0)+1;
            s.gateRoutesChanged=true;
        }
    }
    if(Math.abs(speed)<=4||s.time-(v.lastCrash??-10)<1.4)return smashedBlockage;
    for(const site of townSites(board).near(v.x,v.z)){
        if(d.objects[site.id]?.down||(site.x-v.x)*dx+(site.z-v.z)*dz<0)continue;
        if(sweepHull(site,v.x,v.z,v.angle,spec,dx,dz,-.48)===null)continue;
        // Open hangars have empty interiors. Count only the component of
        // hull velocity directed into actual solid cover, never a side scrape.
        const contact=board.hullContact(v.x+dx,v.z+dz,v.angle,spec,[]);
        if(!contact||-(contact.nx*dx+contact.nz*dz)*Math.abs(speed)<=4*Math.hypot(dx,dz))continue;
        v.lastCrash=s.time;
        damageSite(s,site,Math.atan2(dz,dx),1,v);
        break;
    }
    return smashedBlockage;
}

function shock(s,x,z,radius){
    const board=boardOf(s),d=sceneryOf(s).destruction;
    updateBlockages(s,{x,z,radius});
    blastDebris(s,x,z,Math.max(3.2,radius*2.1),.85);
    // At shared edges hit a single bay, leaving adjacent sections intact.
    let nearest,limit=radius;
    for(const site of townSites(board).near(x,z)){
        if(d.objects[site.id]?.down)continue;
        const distance=distanceToSite(site,x,z);
        if(distance<=limit){nearest=site;limit=distance;}
    }
    if(nearest)damageSite(s,nearest,Math.atan2(nearest.z-z,nearest.x-x),1,{x,z});
    return nearest;
}

// Hit chips follow the incoming face. A magazine explosion ejects heavy parts
// from the roof and both running-gear mounts, with lighter fragments all round.
function tankImpact(s,e,power){
    const {kind,x,y,z,angle}=e;
    const spec=vehicles[e.targetType];
    if(kind==='hit'||kind==='wreck'){
        const wreck=kind==='wreck';
        if(wreck)blastDebris(s,x,z,5.5,.85);
        spawnDebris(s,{kind:'metal',x,y,z,angle,power,burst:wreck
            ?{count:6,min:.13,max:.38,speed:5.2,lift:3.7,arc:4.3}
            :{count:2,min:.07,max:.16,speed:4.5,lift:2.3,arc:2.5}});
        if(!spec?.wheels&&(wreck||e.moduleHit==='tracks')){
            spawnDebris(s,{kind:'trackLink',x,y:ground(s,x,z)+.4,z,angle,power,
                burst:{count:wreck?3:2,min:.63,max:.92,speed:3.4,lift:wreck?2.7:1.8,arc:2.9}});
        }
        return;
    }
    // Kick loose pieces once, before releasing parts with their own impulse.
    blastDebris(s,x,z,8.5,1.25);
    crater(s,x,z,1.28*power,angle,{burst:{count:3,min:.28,max:.57,speed:4.3,lift:2.8,arc:Math.PI*2}});
    const hull=s.wrecks?.findLast(v=>v.id===e.targetId)??e;
    const base=ground(s,hull.x,hull.z);
    spawnDebris(s,{kind:'metal',x:hull.x,y:base+(spec?.upperHull??1.6),z:hull.z,angle,power,major:true,
        burst:{count:12,min:.1,max:.5,speed:7,lift:5.9,arc:Math.PI*2,offset:.6}});
    spawnDebris(s,{kind:'hatch',x:hull.x,y:base+(spec?.top??2.4),z:hull.z,angle:hull.angle,power,
        burst:{count:2,min:.73,max:.94,speed:3.6,lift:6.6,arc:Math.PI*2,offset:.4}});
    for(const side of [-1,1]){
        const a=hull.angle+side*Math.PI/2,offset=spec?.halfWidth??1.25;
        const mount={x:hull.x+offset*Math.cos(a),y:base+.48,z:hull.z+offset*Math.sin(a),angle:a,power};
        spawnDebris(s,{...mount,kind:'wheel',burst:{count:1,min:.82,max:1.04,speed:4.1,lift:2.9,arc:1.2}});
        if(!spec?.wheels)spawnDebris(s,{...mount,kind:'trackLink',
            burst:{count:2,min:.62,max:.92,speed:4.6,lift:3.6,arc:2.8,offset:.35}});
    }
}

function impact(s,e){
    const {x,z,y,kind,angle}=e;
    const scale=blastScale(vehicles[e.shooterType]?.caliber??75);
    if(kind==='hit'||kind==='wreck'||kind==='detonate')return tankImpact(s,e,scale);
    switch(kind){
        case 'earth':{
            crater(s,x,z,1.02*scale,angle);
            const site=shock(s,x,z,1.5*scale);
            if(site)e.siteId=site.id;
            break;
        }
        case 'stone':{
            const site=shock(s,x,z,.85);
            if(site){
                e.siteId=site.id;
            }else spawnDebris(s,{kind:'stone',x,y,z,angle,power:.55*scale});
            break;
        }
        case 'brick':
            spawnDebris(s,{kind:'brick',x,y,z,angle,power:.82*scale,major:e.hp===0});
            break;
        case 'gateBreak':
            spawnDebris(s,{kind:'wood',x,y,z,angle,power:.82,major:true});
            break;
    }
}

export function stepDestruction(s,dt,firstEvent){
    updateBlockages(s);
    const end=s.events.length;
    for(let i=firstEvent;i<end;i++)impact(s,s.events[i]);
    stepDebris(s,dt);
}
