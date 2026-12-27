function decode(text){
    const raw=atob(text),out=new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++)out[i]=raw.charCodeAt(i);
    return out;
}
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));

export const climbLimit=spec=>spec?.wheels?.60:.85;

export function makeBoard(surface,layout={},cleared=[],source=null,fixtures=[]){
    let ground,cover,shellCover,roads,profileGrid,baseCells,water;
    let applied=0;
    const voids=new Set();
    const changes=fixtures.slice();
    let overlay,obstacles=fixtures;
    const touched=[];
    // A sparse list of only the cells occupied by temporary wreckage or street
    // fixtures. Removing a barrier reveals the authored ground underneath it,
    // including any permanent breach or fallen bridge added while it was there.
    function setObstacles(next){
        ensureGrid();
        if(overlay&&next.length===obstacles.length&&next.every((site,i)=>site===obstacles[i]))return;
        if(!overlay)overlay=new Uint8Array(nx*nz);
        for(const k of touched)overlay[k]=0;
        touched.length=0;
        for(const old of obstacles)if(!next.includes(old))changes.push(old);
        for(const site of next){
            if(!obstacles.includes(site))changes.push(site);
            const {x,z,halfX,halfZ,c,s,height}=site;
            const rx=Math.abs(c)*halfX+Math.abs(s)*halfZ,rz=Math.abs(s)*halfX+Math.abs(c)*halfZ;
            for(let j=Math.max(0,Math.floor((z-rz-oz)/step));j<nz&&oz+j*step<=z+rz;j++){
                for(let i=Math.max(0,Math.floor((x-rx-ox)/step));i<nx&&ox+i*step<=x+rx;i++){
                    const dx=ox+i*step-x,dz=oz+j*step-z;
                    if(Math.abs(dx*c+dz*s)>halfX||Math.abs(dz*c-dx*s)>halfZ)continue;
                    const k=j*nx+i;
                    if(!overlay[k])touched.push(k);
                    overlay[k]=Math.max(overlay[k],Math.round(height*20));
                }
            }
        }
        obstacles=next;
    }
    // Sparse triples from the bake retain water, slopes and every overlapping
    // solid that does not belong to the collapsed plot.
    const clearedPlots=new Set();
    const clearedSections=new Map();
    const buildingFootprints=(surface.buildings??[]).map(([x,z,w,d,a],plot)=>({
        plot,x,z,halfX:w/2,halfZ:d/2,c:Math.cos(a),s:Math.sin(a)
    }));
    function restoreCell(k,height,profile){
        const bands=surface.coverProfiles[profile];
        cover[k]=height;
        shellCover[k]=Math.min(255,2*(bands.at(-1)??0));
        profileGrid[2*k]=profile&255;
        profileGrid[2*k+1]=profile>>8;
    }
    function restoreCells(cells){
        for(let i=0;i<cells.length;i+=3)restoreCell(cells[i],cells[i+1],cells[i+2]);
    }
    function applyClearings(){
        // A collapse changes only the half-metre samples under that section. Checkpoint
        // copies start at zero and reapply the same ordered changes to fresh cover.
        for(;applied<cleared.length;applied++){
            const site=cleared[applied],{x,z,halfX,halfZ,c,s,building,kind}=site;
            if(site.facility)continue;
            changes.push(site);
            for(const list of [houses,bases]){
                const i=list.findIndex(h=>Math.abs(h.x-x)<.01&&Math.abs(h.z-z)<.01);
                if(i>=0)list.splice(i,1);
            }
            if(building&&site.plot!==undefined){
                const count=site.sectionCount??1;
                if(count<=1)clearedPlots.add(site.plot);
                else{
                    let set=clearedSections.get(site.plot);
                    if(!set){set=new Set();clearedSections.set(site.plot,set);}
                    set.add(site.sectionIndex??0);
                    if(set.size>=count)clearedPlots.add(site.plot);
                }
            }
            const cells=surface.buildingClearings?.[site.plot];
            if(cells){
                clearedPlots.add(site.plot);
                restoreCells(cells);
                for(const [plots,shared] of surface.sharedClearings??[]){
                    if(plots.includes(site.plot)&&plots.every(p=>clearedPlots.has(p)))restoreCells(shared);
                }
                continue;
            }
            const gap=kind==='bridge'||kind==='roadplate';
            const innerPad=.24;
            let padXNeg,padXPos,padZNeg,padZPos;
            if(gap){
                padXNeg=padXPos=padZNeg=padZPos=-.01;
            }else if(!building){
                padXNeg=padXPos=padZNeg=padZPos=site.pad??.55;
            }else{
                const extPad=site.pad??1.65;
                if((site.sectionCount??1)>1){
                    if(site.splitAxis==='x'){
                        padXNeg=site.sectionIndex>0?innerPad:extPad;
                        padXPos=site.sectionIndex<site.sectionCount-1?innerPad:extPad;
                        padZNeg=padZPos=extPad;
                    }else{
                        padXNeg=padXPos=extPad;
                        padZNeg=site.sectionIndex>0?innerPad:extPad;
                        padZPos=site.sectionIndex<site.sectionCount-1?innerPad:extPad;
                    }
                }else{
                    padXNeg=padXPos=padZNeg=padZPos=extPad;
                }
            }
            const maxPadX=Math.max(padXNeg,padXPos),maxPadZ=Math.max(padZNeg,padZPos);
            const width=Math.abs(c)*(halfX+maxPadX)+Math.abs(s)*(halfZ+maxPadZ);
            const depth=Math.abs(s)*(halfX+maxPadX)+Math.abs(c)*(halfZ+maxPadZ);
            for(let j=Math.max(0,Math.floor((z-depth-oz)/step));j<nz&&oz+j*step<=z+depth;j++){
                for(let i=Math.max(0,Math.floor((x-width-ox)/step));i<nx&&ox+i*step<=x+width;i++){
                    const px=ox+i*step,pz=oz+j*step,dx=px-x,dz=pz-z;
                    const u=dx*c+dz*s,v=dz*c-dx*s;
                    if(u<-(halfX+padXNeg)||u>halfX+padXPos||v<-(halfZ+padZNeg)||v>halfZ+padZPos)continue;
                    const k=j*nx+i;
                    if(building&&!gap&&(u<-(halfX+innerPad)||u>halfX+innerPad||v<-(halfZ+innerPad)||v>halfZ+innerPad)){
                        if(water?.[k])continue;
                        let keep=false;
                        for(const other of buildingFootprints){
                            if(other.plot===site.plot||clearedPlots.has(other.plot))continue;
                            const odx=px-other.x,odz=pz-other.z;
                            const du=odx*other.c+odz*other.s,dv=odz*other.c-odx*other.s;
                            if(Math.abs(du)<=other.halfX+.20&&Math.abs(dv)<=other.halfZ+.20){keep=true;break;}
                        }
                        if(keep||houses.some(h=>Math.abs(px-h.x)<=h.halfX+.20&&Math.abs(pz-h.z)<=h.halfZ+.20))continue;
                    }
                    // A missing deck blocks wheels, but leaves an unobstructed view across the gap.
                    if(gap)voids.add(k);
                    cover[k]=voids.has(k)?20:0;
                    shellCover[k]=0;
                    if(profileGrid)profileGrid[k*2]=profileGrid[k*2+1]=0;
                }
            }
        }
    }
    function samples(){
        ensureGrid();
        return {ground,roads,water,baseCells,cover:cover.slice(),shellCover:shellCover.slice(),
            profileGrid:profileGrid?.slice()};
    }
    function ensureGrid(){
        if(ground)return;
        if(source){
            ({ground,cover,shellCover,roads,profileGrid,baseCells,water}=source());
            applyClearings();
            return;
        }
        ground=decode(surface.ground);
        if(surface.groundBytes===2){
            const bytes=ground;
            ground=Uint16Array.from({length:bytes.length/2},(_,i)=>bytes[i*2]+256*bytes[i*2+1]);
        }
        if(surface.rideRise){
            const rise=decode(surface.rideRise);
            ground=Uint16Array.from(ground,(h,i)=>h+rise[i]);
        }
        cover=decode(surface.cover);
        shellCover=surface.shellCover?decode(surface.shellCover):cleared.length?cover.slice():cover;
        roads=decode(surface.roads);
        if(surface.water)water=decode(surface.water);
        if(surface.profileGrid)profileGrid=decode(surface.profileGrid);
        if(bases.length){
            baseCells=new Uint8Array(nx*nz);
            for(const {x,z,w,d,c,s} of bases){
                const radius=Math.hypot(w,d);
                for(let j=Math.max(0,Math.floor((z-radius-oz)/step));j<nz&&oz+j*step<=z+radius;j++){
                    for(let i=Math.max(0,Math.floor((x-radius-ox)/step));i<nx&&ox+i*step<=x+radius;i++){
                        const dx=ox+i*step-x,dz=oz+j*step-z;
                        if(Math.abs(dx*c+dz*s)<=w && Math.abs(dz*c-dx*s)<=d)baseCells[j*nx+i]=1;
                    }
                }
            }
        }
    }
    const step=surface.step,nx=surface.nx,nz=surface.nz,ox=surface.x,oz=surface.z;
    function index(x,z){
        return clamp(Math.round((z-oz)/step),0,nz-1)*nx+clamp(Math.round((x-ox)/step),0,nx-1);
    }
    function terrainHeight(x,z){
        ensureGrid();
        const fx=clamp((x-ox)/step,0,nx-1.001);
        const fz=clamp((z-oz)/step,0,nz-1.001);
        const i=Math.floor(fx),j=Math.floor(fz),a=fx-i,b=fz-j,k=j*nx+i;
        return ((1-b)*((1-a)*ground[k]+a*ground[k+1])+b*((1-a)*ground[k+nx]+a*ground[k+nx+1])-(surface.groundBias??40))/100;
    }
    function rideHeight(x,z,spec){
        ensureGrid();
        const fx=clamp((x-ox)/step,0,nx-1.001);
        const fz=clamp((z-oz)/step,0,nz-1.001);
        const i=Math.floor(fx),j=Math.floor(fz),a=fx-i,b=fz-j,k=j*nx+i;
        const maxCover=Math.round(climbLimit(spec)*20);
        const bump=m=>(!water?.[m]&&!voids.has(m)&&!overlay?.[m]&&!baseCells?.[m]&&cover[m]>0&&cover[m]<=maxCover)?cover[m]/20:0;
        const rise=(1-b)*((1-a)*bump(k)+a*bump(k+1))+b*((1-a)*bump(k+nx)+a*bump(k+nx+1));
        return ((1-b)*((1-a)*ground[k]+a*ground[k+1])+b*((1-a)*ground[k+nx]+a*ground[k+nx+1])-(surface.groundBias??40))/100+rise;
    }
    const fieldBounds={x:surface.halfWidth,z:surface.halfDepth};
    function solidAtHeight(x,z,height,padding=0){
        ensureGrid();
        const k=index(x,z);
        if(overlay?.[k]&&height-padding<overlay[k]/20)return true;
        if(!profileGrid)return shellCover[k]>4 && height-padding<shellCover[k]/20;
        const bands=surface.coverProfiles[profileGrid[k*2]+256*profileGrid[k*2+1]];
        for(let i=0;i<bands.length;i+=2){
            if(height+padding<(bands[i]-.5)/10)return false;
            if(height-padding<=(bands[i+1]+.5)/10)return true;
        }
        return false;
    }
    const houses=(layout.houses??surface.houses??[]).slice();
    const bases=(surface.solidBases??[]).map(([x,z,width,depth,a])=>({x,z,w:width/2,d:depth/2,c:Math.cos(a),s:Math.sin(a)}));
    // The bake stores square cells centred on each half-metre sample. Intersect
    // the whole rotated hull with them, including narrow walls between its corners.
    function hullContact(x,z,angle,spec,bricks){
        ensureGrid();
        const c=Math.cos(angle),s=Math.sin(angle),ac=Math.abs(c),as=Math.abs(s);
        const l=spec.halfLength,w=spec.halfWidth,rx=l*ac+w*as,rz=l*as+w*ac;
        let depth=0,normalX=0,normalZ=0,overlap=0;
        function record(d,dx,dz){
            if(d>0)overlap+=d;
            if(d>depth){depth=d;normalX=dx;normalZ=dz;}
        }
        function box(bx,bz,hx,hz){
            const dx=x-bx,dz=z-bz;
            const px=rx+hx-Math.abs(dx),pz=rz+hz-Math.abs(dz);
            if(px<=0||pz<=0)return;
            const f=dx*c+dz*s,r=-dx*s+dz*c;
            const pf=l+hx*ac+hz*as-Math.abs(f),pr=w+hx*as+hz*ac-Math.abs(r);
            const d=Math.min(px,pz,pf,pr);
            if(d<=0)return;
            if(d===px)record(d,dx>=0?1:-1,0);
            else if(d===pz)record(d,0,dz>=0?1:-1);
            else if(d===pf)record(d,f>=0?c:-c,f>=0?s:-s);
            else record(d,r>=0?-s:s,r>=0?c:-c);
        }
        record(Math.abs(x)+rx-fieldBounds.x,x>=0?-1:1,0);
        record(Math.abs(z)+rz-fieldBounds.z,0,z>=0?-1:1);
        for(const h of houses)box(h.x,h.z,h.halfX,h.halfZ);
        // A long oblique plinth has a continuous edge between raster samples.
        for(const base of bases){
            const dx=x-base.x,dz=z-base.z;
            if(Math.abs(dx)>rx+Math.abs(base.c)*base.w+Math.abs(base.s)*base.d ||
               Math.abs(dz)>rz+Math.abs(base.s)*base.w+Math.abs(base.c)*base.d)continue;
            let least=Infinity,nx=0,nz=0;
            for(const [ax,az] of [[c,s],[-s,c],[base.c,base.s],[-base.s,base.c]]){
                const offset=dx*ax+dz*az;
                const reach=l*Math.abs(c*ax+s*az)+w*Math.abs(c*az-s*ax)
                    +base.w*Math.abs(base.c*ax+base.s*az)+base.d*Math.abs(base.c*az-base.s*ax);
                const overlap=reach-Math.abs(offset);
                if(overlap<least){least=overlap;nx=ax*Math.sign(offset||1);nz=az*Math.sign(offset||1);}
                if(least<=0)break;
            }
            record(least,nx,nz);
        }
        for(const b of bricks)if(b.hp>0)box(b.x,b.z,1.18,.54);
        const half=step*.5;
        const left=Math.max(0,Math.ceil((x-rx-half-ox)/step));
        const right=Math.min(nx-1,Math.floor((x+rx+half-ox)/step));
        const top=Math.max(0,Math.ceil((z-rz-half-oz)/step));
        const bottom=Math.min(nz-1,Math.floor((z+rz+half-oz)/step));
        const maxCover=Math.round(climbLimit(spec)*20);
        for(let j=top;j<=bottom;j++){
            const row=j*nx;
            for(let i=left;i<=right;i++){
                const k=row+i;
                if(overlay?.[k]||voids.has(k)||(water?.[k]&&cover[k]>8)||(cover[k]>maxCover&&!baseCells?.[k]))box(ox+i*step,oz+j*step,half,half);
            }
        }
        return depth>0?{depth,nx:normalX,nz:normalZ,overlap}:null;
    }
    const brickSites=layout.brickSites??surface.bricks??[];
    // Line-of-sight rays test houses and brick stacks at every step. Both
    // tests live on a coarse grid so each sample only visits the few shapes in
    // its cell; results stay identical to the previous linear scans.
    const houseCell=8,houseCells=new Map();
    for(const h of houses){
        const x0=Math.floor((h.x-h.halfX)/houseCell),x1=Math.floor((h.x+h.halfX)/houseCell);
        const z0=Math.floor((h.z-h.halfZ)/houseCell),z1=Math.floor((h.z+h.halfZ)/houseCell);
        for(let gx=x0;gx<=x1;gx++)for(let gz=z0;gz<=z1;gz++){
            const k=gx*4096+gz;
            let list=houseCells.get(k);
            if(!list)houseCells.set(k,list=[h]);
            else if(list[list.length-1]!==h)list.push(h);
        }
    }
    function inHouse(x,z){
        if(!houses.length)return false;
        const list=houseCells.get(Math.floor(x/houseCell)*4096+Math.floor(z/houseCell));
        if(!list)return false;
        for(let i=0;i<list.length;i++){
            const h=list[i];
            if(Math.abs(x-h.x)<h.halfX&&Math.abs(z-h.z)<h.halfZ)return true;
        }
        return false;
    }
    const brickCell=2.4,brickGrids=new WeakMap();
    function brickGrid(bricks){
        let grid=brickGrids.get(bricks);
        if(grid&&grid.length===bricks.length)return grid;
        const cells=new Map();
        for(let i=0;i<bricks.length;i++){
            const b=bricks[i];
            const x0=Math.floor((b.x-1.18)/brickCell),x1=Math.floor((b.x+1.18)/brickCell);
            const z0=Math.floor((b.z-.54)/brickCell),z1=Math.floor((b.z+.54)/brickCell);
            for(let gx=x0;gx<=x1;gx++)for(let gz=z0;gz<=z1;gz++){
                const k=gx*4096+gz;
                let list=cells.get(k);
                if(!list)cells.set(k,list=[i]);
                else list.push(i);
            }
        }
        grid={length:bricks.length,cells};
        brickGrids.set(bricks,grid);
        return grid;
    }
    function brickAt(s,x,z){
        const bricks=s.bricks;
        if(!bricks.length)return undefined;
        const list=brickGrid(bricks).cells.get(Math.floor(x/brickCell)*4096+Math.floor(z/brickCell));
        if(!list)return undefined;
        for(let i=0;i<list.length;i++){
            const b=bricks[list[i]];
            if(b.hp>0&&Math.abs(x-b.x)<1.18&&Math.abs(z-b.z)<.54)return b;
        }
        return undefined;
    }
    const landmarks=(layout.landmarks??surface.landmarks??[]).map(([name,x,z])=>({name,x,z}));
    const patrol=(layout.patrol??surface.patrol??[]).map(([x,z],i)=>({id:'patrol-'+i,x,z}));
    const board={
        id:layout.id??'map',
        withClearings(sites){
            const next=makeBoard(surface,layout,sites,source??samples,obstacles);
            next.undamaged=board;
            // Deployment lanes are authored once, even when the cover grid changes.
            if(board.slots)next.slots=board.slots;
            return next;
        },
        clearings:cleared,applyClearings,changes,setObstacles,
        voidAt:(x,z)=>voids.size>0&&voids.has(index(x,z)),
        terrainHeight,rideHeight,hullContact,solidAtHeight,
        coverHeight:(x,z)=>{ensureGrid();const k=index(x,z);return Math.max(cover[k],overlay?.[k]??0)/20;},
        shellCoverHeight:(x,z)=>{ensureGrid();const k=index(x,z);return Math.max(shellCover[k],overlay?.[k]??0)/20;},
        roadCover:(x,z)=>{ensureGrid();const k=index(x,z);return voids.has(k)?0:roads[k]/255;},
        fieldBounds,
        inField:(x,z)=>Math.abs(x)<fieldBounds.x&&Math.abs(z)<fieldBounds.z,
        trees:surface.trees??[],
        buildings:surface.buildings??[],
        props:surface.props??[],
        gates:(surface.gates??[]).map(gate=>({...gate,c:Math.cos(gate.angle??0),s:Math.sin(gate.angle??0)})),
        houses,
        inHouse,
        brickSites,
        brickSiteAt:(x,z)=>brickSites.some(([bx,bz])=>Math.abs(x-bx)<1.18&&Math.abs(z-bz)<.54),
        brickAt,
        landmarks,
        patrol,
        plaza:layout.plaza??surface.plaza??null,
        spawnCandidates:layout.spawnCandidates??(west=>{
            const rows=surface.spawns?.[west?'west':'east']??[];
            return rows.map(([x,z,angle,band])=>({x,z,angle,band}));
        })
    };
    if(surface.water)board.waterAt=(x,z)=>{ensureGrid();return Boolean(water[index(x,z)]);};
    if(cleared.length){ensureGrid();applyClearings();}
    for(const [key,value] of Object.entries(layout))if(board[key]===undefined)board[key]=value;
    return board;
}
