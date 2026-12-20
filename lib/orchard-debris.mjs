import {boardOf,sceneryOf} from './orchard-maps.mjs';
import {hullBox} from './orchard-hulls.mjs';
import {lcg} from './orchard-woodland.mjs';
import vehicles from './orchard-vehicles.json' with {type:'json'};

export const debrisLimit=320;
const materials={
    wood: {size:[1.15,.09,.22],speed:7.5,bounce:.28,friction:4},
    stone:{size:[.55,.36,.46],speed:5.2,bounce:.24,friction:5},
    brick:{size:[.38,.16,.21],speed:6.0,bounce:.32,friction:4},
    roof: {size:[.43,.07,.34],speed:7.0,bounce:.21,friction:3},
    glass:{size:[.31,.025,.20],speed:9,bounce:.18,friction:2},
    earth:{size:[.26,.17,.22],speed:6.5,bounce:.12,friction:7},
    metal:{size:[.92,.13,.58],speed:4.5,bounce:.38,friction:3},
    panel:{size:[1.38,.085,.5],speed:4.2,bounce:.28,friction:4},
    case:{size:[.76,.54,.49],speed:5.6,bounce:.23,friction:4.3},
    trackLink:{size:[.48,.075,.34],speed:5.4,bounce:.22,friction:6.5},
    hatch:{size:[.62,.08,.56],speed:6.8,bounce:.34,friction:3.8},
    wheel:{size:[.54,.16,.54],speed:5.8,bounce:.36,friction:4.2}
};

function evictPieces(pieces,excess,free){
    const ranked=pieces.map((p,idx)=>{
        const lowValue=p.kind==='earth'||p.kind==='glass'||p.kind==='wood';
        const score=(p.asleep?0:100)+(lowValue?0:20)+p.life;
        return {idx,score};
    }).sort((a,b)=>a.score-b.score);
    const drop=new Set();
    for(let i=0;i<excess;i++){
        const idx=ranked[i].idx;
        drop.add(idx);
        free.push(pieces[idx]);
    }
    let write=0;
    for(let i=0;i<pieces.length;i++){
        if(!drop.has(i))pieces[write++]=pieces[i];
    }
    pieces.length=write;
}

// Reuse retired pieces within a match without persisting idle storage in a
// checkpoint. Every field is overwritten before a pooled object becomes live.
const recycled=new WeakMap();
function pool(pieces){
    if(!recycled.has(pieces))recycled.set(pieces,[]);
    return recycled.get(pieces);
}

export function spawnDebris(s,{kind,x,y,z,angle=0,power=1,major=false,burst}){
    const material=materials[kind],m=sceneryOf(s);
    if(!m||!material)return;
    const pieces=m.debris??=[];
    // One independent stream per impact. More chips never change enemy decisions,
    // shot spread or the event IDs stored in a checkpoint.
    m.debrisSeed=((m.debrisSeed??s.startSeed??s.seed??1)+0x9e3779b9)>>>0;
    const random=lcg(m.debrisSeed);
    const panel=kind==='panel',wheel=burst&&kind==='wheel',free=pool(pieces);
    const count=burst?.count??(panel?1:kind==='case'?3:Math.round(major?12+18*power:3+6*power));
    const excess=pieces.length+count-debrisLimit;
    if(excess>0){
        if(excess>=pieces.length){
            for(let i=0;i<pieces.length;i++)free.push(pieces[i]);
            pieces.length=0;
        }else evictPieces(pieces,excess,free);
    }
    const ground=boardOf(s).terrainHeight,strength=Math.sqrt(power);
    const impulse=(burst?.speed??material.speed)*strength;
    for(let i=0;i<count;i++){
        // Space a small burst across its arc, with jitter within each sector.
        const yaw=burst?angle+((i+.5+(random()-.5)*.8)/count-.5)*burst.arc
            :panel?angle:angle+(random()-.5)*(major?Math.PI*2:3.9);
        const c=Math.cos(yaw),a=Math.sin(yaw);
        const spread=burst?.offset??(panel?0:random()*(major?1.9:.28));
        const px=x+c*spread,pz=z+a*spread;
        const scale=burst?burst.min+(burst.max-burst.min)*random()**1.6
            :(.45+.85*random())*(major?1.25:.55+.38*power);
        const [l,h,w]=material.size;
        const length=panel?l:l*scale*(burst?1:.8+.4*random());
        const height=panel?h:h*scale*(.8+.4*random());
        const width=wheel?length:panel?w:w*scale*(.8+.4*random());
        const velocity=impulse*(burst ? .62+.38*random() : .32+.78*random());
        const spin=impulse/(scale+.3);
        const p=free.pop()??{};
        p.kind=kind;p.length=length;p.height=height;p.width=width;
        p.tint=random();p.life=(major?28:12)+random()*8;
        p.x=px;p.y=Math.max(y,ground(px,pz)+height*.5);p.z=pz;
        p.vx=c*velocity;p.vz=a*velocity;
        p.vy=burst?burst.lift*strength*(.55+.45*random()):impulse*(.34+.76*random());
        p.yaw=panel||wheel?angle-Math.PI/2:yaw;p.pitch=panel||wheel?Math.PI/2:0;p.roll=0;
        p.spinX=spin*(random()-.5)*2;p.spinY=spin*(random()-.5);p.spinZ=spin*(random()-.5)*2;
        p.asleep=false;p.kickDelay=panel?.55:0;
        p.bounceCount=0;p.bouncedAt=-1;
        pieces.push(p);
    }
}

export function blastDebris(s,x,z,radius,power=1){
    const m=sceneryOf(s);
    const pieces=m?.debris;
    if(!pieces?.length||radius<=0||power<=0)return;
    m.debrisSeed=((m.debrisSeed??s.startSeed??s.seed??1)+0x9e3779b9)>>>0;
    const random=lcg(m.debrisSeed),tau=Math.PI*2;
    for(const p of pieces){
        const dx=p.x-x,dz=p.z-z,dist=Math.hypot(dx,dz);
        if(dist>=radius)continue;
        const falloff=(1-dist/radius)*power;
        const angle=dist>.05?Math.atan2(dz,dx):random()*tau;
        const nx=Math.cos(angle),nz=Math.sin(angle);
        const speed=(3.2+5.2*random())*falloff;
        p.vx+=nx*speed;
        p.vz+=nz*speed;
        p.vy=Math.max(p.vy,(2.2+4.4*random())*falloff);
        p.spinX+=(random()-.5)*14*falloff;
        p.spinZ+=(random()-.5)*14*falloff;
        p.asleep=false;
    }
}

function movingHulls(s,ground){
    const hulls=[];
    for(const v of [s.player,...(s.allies??[]),...(s.enemies??[])]){
        if(!v||v.hp<=0||Math.abs(v.speed??0)<.6)continue;
        const spec=vehicles[v.type];
        const box=hullBox(v,spec);
        box.top=ground(v.x,v.z)+spec.upperHull;
        box.speed=v.speed;
        hulls.push(box);
    }
    return hulls;
}

// A moving vehicle can scatter even a resting piece. This impulse is one-way:
// decorative debris has no effect on steering, collisions or the crew.
function scatter(piece,hulls){
    for(const h of hulls){
        const dx=piece.x-h.x,dz=piece.z-h.z;
        if(Math.abs(dx)>5||Math.abs(dz)>5||piece.y>h.top)continue;
        const side=dz*h.c-dx*h.s;
        if(Math.abs(side)>h.halfZ+.1||Math.abs(dx*h.c+dz*h.s)>h.halfX+.1)continue;
        const impulse=(side<0?-1:1)*(2+Math.abs(h.speed)*.4);
        piece.vx=h.c*h.speed*.45-h.s*impulse;
        piece.vz=h.s*h.speed*.45+h.c*impulse;
        piece.vy=1+Math.abs(h.speed)*.18;
        piece.spinZ=impulse*1.6;
        piece.kickDelay=.65;
        piece.asleep=false;
        return;
    }
}

function slopeAngles(p,ground){
    const c=Math.cos(p.yaw),a=Math.sin(p.yaw);
    const dx=p.length*.5,dz=p.width*.5;
    const along=ground(p.x+dx*c,p.z+dx*a)-ground(p.x-dx*c,p.z-dx*a);
    const across=ground(p.x-dz*a,p.z+dz*c)-ground(p.x+dz*a,p.z-dz*c);
    return [Math.atan2(along,p.length),-Math.atan2(across,p.width)];
}

function settle(p,ground){
    const [roll,pitch]=slopeAngles(p,ground);
    p.roll=roll;
    p.pitch=pitch;
    p.y=ground(p.x,p.z)+p.height*.5;
    p.vx=p.vy=p.vz=p.spinX=p.spinY=p.spinZ=0;
    p.asleep=true;
}

function integrate(p,dt,board,time){
    const ground=board.terrainHeight,oldX=p.x,oldZ=p.z;
    const gravity=9.81;
    p.x+=p.vx*dt;
    p.z+=p.vz*dt;
    p.y+=p.vy*dt-.5*gravity*dt*dt;
    p.vy-=gravity*dt;
    p.pitch+=p.spinX*dt;
    p.yaw+=p.spinY*dt;
    p.roll+=p.spinZ*dt;
    const floor=ground(p.x,p.z);
    // Fragments born inside a collapsing wall may escape. Only a new crossing
    // from free space can reflect them back off a standing facade.
    if(p.vx*p.vx+p.vz*p.vz>1&&board.solidAtHeight(p.x,p.z,p.y-floor)
        &&!board.solidAtHeight(oldX,oldZ,p.y-ground(oldX,oldZ))){
        const hitX=board.solidAtHeight(p.x,oldZ,p.y-ground(p.x,oldZ));
        if(hitX){p.vx*=-.44;p.x=oldX;}
        else{p.vz*=-.44;p.z=oldZ;}
        p.spinX*=-.65;
    }
    if(board.voidAt(p.x,p.z)){
        if(p.y<floor-3)p.life=0;
        return;
    }
    // Half the vertical projection of the tumbling local box (YXZ rotation).
    const reach=.5*(Math.abs(Math.cos(p.pitch))*(p.length*Math.abs(Math.sin(p.roll))+
        p.height*Math.abs(Math.cos(p.roll)))+p.width*Math.abs(Math.sin(p.pitch)));
    if(p.y>floor+reach)return;
    const material=materials[p.kind];
    if(p.vy<-1.4){
        if(p.vy<-2.6&&!p.bounceCount&&(p.length>=.45||p.kind==='metal'||p.kind==='stone'||p.kind==='brick'||p.kind==='hatch')){
            p.bounceCount=1;
            p.bouncedAt=time;
        }
        p.y=floor+reach;
        p.vy=-p.vy*material.bounce;
        p.vx*=.72;p.vz*=.72;
        p.spinX*=-.58;p.spinZ*=-.58;p.spinY*=.74;
    }else if(p.vy<=0){
        const drag=Math.exp(-material.friction*dt);
        const align=Math.exp(-10*dt),spinDamp=Math.exp(-12*dt);
        const [targetRoll,targetPitch]=slopeAngles(p,ground);
        p.pitch=targetPitch+(p.pitch-targetPitch)*align;
        p.roll=targetRoll+(p.roll-targetRoll)*align;
        p.spinX*=spinDamp;p.spinZ*=spinDamp;
        const nextReach=.5*(Math.abs(Math.cos(p.pitch))*(p.length*Math.abs(Math.sin(p.roll))+
            p.height*Math.abs(Math.cos(p.roll)))+p.width*Math.abs(Math.sin(p.pitch)));
        p.y=floor+Math.max(p.height*.5,nextReach);
        p.vy=0;p.vx*=drag;p.vz*=drag;
        p.spinY*=drag;
        if(p.vx*p.vx+p.vz*p.vz<.0064&&Math.abs(p.pitch-targetPitch)<.05&&Math.abs(p.roll-targetRoll)<.05){
            settle(p,ground);
        }
    }
}

// A sparse one-metre spatial hash bounds broad-phase work, even during the
// simultaneous collapse of many buildings. Tiny shards only hit the scenery.
const next=new Int16Array(debrisLimit),cells=new Map();
function collidePieces(pieces){
    cells.clear();
    for(let i=0;i<pieces.length;i++){
        const p=pieces[i];
        if(p.length<.33||p.height<.045)continue;
        const key=Math.floor(p.x)+2048*Math.floor(p.z);
        for(let z=-1;z<=1;z++)for(let x=-1;x<=1;x++){
            let j=cells.get(key+z*2048+x);
            for(let attempts=0;j>=0&&attempts<5;j=next[j],attempts++){
                const q=pieces[j];
                if(p.asleep&&q.asleep)continue;
                const dx=q.x-p.x,dy=q.y-p.y,dz=q.z-p.z;
                const r=Math.min(.46,(p.length+p.width)*.23)+Math.min(.46,(q.length+q.width)*.23);
                const d2=dx*dx+dy*dy+dz*dz;
                if(d2>=r*r||d2<.0001)continue;
                const approach=dx*(p.vx-q.vx)+dy*(p.vy-q.vy)+dz*(p.vz-q.vz);
                if(approach<=0||approach*approach<d2*1.44)continue;
                const pm=p.length*p.height*p.width,qm=q.length*q.height*q.width;
                const impulse=1.23*approach/(d2*(pm+qm)),a=impulse*qm,b=impulse*pm;
                p.vx-=dx*a;p.vy-=dy*a;p.vz-=dz*a;
                q.vx+=dx*b;q.vy+=dy*b;q.vz+=dz*b;
                p.spinX*=-.68;q.spinZ*=-.68;
                p.asleep=q.asleep=false;
            }
        }
        next[i]=cells.get(key)??-1;
        cells.set(key,i);
    }
}

export function stepDebris(s,dt){
    const pieces=sceneryOf(s)?.debris;
    if(!pieces?.length||(s.mode&&s.mode!=='playing')||dt<=0)return;
    const board=boardOf(s),hulls=movingHulls(s,board.terrainHeight),free=pool(pieces);
    let count=0,awake=false;
    for(const p of pieces){
        p.life-=dt;
        if(p.life<=0){free.push(p);continue;}
        p.kickDelay=Math.max(0,p.kickDelay-dt);
        if(hulls.length&&!p.kickDelay)scatter(p,hulls);
        if(p.asleep&&board.voidAt(p.x,p.z))p.asleep=false;
        if(!p.asleep){
            integrate(p,dt,board,s.time);
            if(p.life<=0){free.push(p);continue;}
            awake=true;
        }
        pieces[count++]=p;
    }
    pieces.length=count;
    if(awake&&count>1)collidePieces(pieces);
}
