// Navigation lattice on the same Blender ground and obstacle samples as the game.
import {boardOf} from './orchard-maps.mjs';
import {gateRecoveryDistance} from './orchard-gates.mjs';
import {hullBox,sweepHull} from './orchard-hulls.mjs';
import vehicles from './orchard-vehicles.json' with {type:'json'};

const step=1.5;
const grids=new WeakMap();
const radiusOf=spec=>Math.ceil(Math.hypot(spec.halfLength,spec.halfWidth)*10)/10;
const maxRadius=Math.max(...Object.values(vehicles).map(radiusOf));
const directions=[];
for(const dx of [-1,0,1])for(const dz of [-1,0,1]){
    if(dx||dz)directions.push({dx,dz,length:step*Math.hypot(dx,dz),heading:Math.atan2(dz,dx)});
}

// Every hull uses the same half-metre obstacle samples. Record the distance to the
// closest blocked sample once, then apply each hull's original circular footprint.
function boardGrid(board){
    const {fieldBounds}=board;
    const cols=Math.floor((2*fieldBounds.x-4)/step)+1,rows=Math.floor((2*fieldBounds.z-4)/step)+1;
    const x0=-(cols-1)*step/2,z0=-(rows-1)*step/2;
    const stride=step*2,pad=Math.ceil(maxRadius*2);
    const width=(cols-1)*stride+2*pad+1,height=(rows-1)*stride+2*pad+1;
    const blocked=new Uint8Array(width*height);
    for(let j=0;j<height;j++)for(let i=0;i<width;i++){
        const x=x0+(i-pad)/2,z=z0+(j-pad)/2;
        blocked[j*width+i]=board.inHouse(x,z)||board.coverHeight(x,z)>.40;
    }
    const offsets=[];
    for(let j=-pad;j<=pad;j++)for(let i=-pad;i<=pad;i++){
        const squared=(i*i+j*j)/4;
        if(squared<=maxRadius**2)offsets.push({delta:j*width+i,squared,dx:i/2,dz:j/2});
    }
    offsets.sort((a,b)=>a.squared-b.squared);
    const clearance=new Float32Array(cols*rows).fill(Infinity);
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
        const center=(j*stride+pad)*width+i*stride+pad;
        for(const {delta,squared} of offsets){
            if(blocked[center+delta]){clearance[j*cols+i]=squared;break;}
        }
    }
    return {cols,rows,x0,z0,clearance,offsets,applied:board.changes.length,sizes:new Map()};
}

// Populate only the same cached clearances that the first route will need.
// No AI decisions, destinations or simulation state are advanced here.
export function* prepareNavigation(s){
    const board=boardOf(s);
    const radii=new Set();
    for(const unit of [...s.enemies,...s.allies]){
        const radius=radiusOf(vehicles[unit.type]);
        if(radii.has(radius))continue;
        radii.add(radius);
        navigationGrid(board,radius);
        yield;
    }
}

// Each match keeps its own edge masks. Intact nodes can be shared until a collapse
// touches their clearance circle. Rebuild the extra ring for diagonal corner tests.
function refreshGrid(board,base,site){
    const {x0,z0,cols,rows,offsets,clearance}=base;
    const rx=Math.abs(site.c)*site.halfX+Math.abs(site.s)*site.halfZ+maxRadius+2.5;
    const rz=Math.abs(site.s)*site.halfX+Math.abs(site.c)*site.halfZ+maxRadius+2.5;
    const left=Math.max(0,Math.ceil((site.x-x0-rx)/step)),right=Math.min(cols-1,Math.floor((site.x-x0+rx)/step));
    const top=Math.max(0,Math.ceil((site.z-z0-rz)/step)),bottom=Math.min(rows-1,Math.floor((site.z-z0+rz)/step));
    for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
        const id=j*cols+i,x=x0+i*step,z=z0+j*step;
        let distance=Infinity;
        for(const {dx,dz,squared} of offsets){
            if(board.inHouse(x+dx,z+dz)||board.coverHeight(x+dx,z+dz)>.4){distance=squared;break;}
        }
        if(distance===clearance[id])continue;
        clearance[id]=distance;
        for(const [radius,grid] of base.sizes){
            const pass=distance>radius**2;
            if(grid.nodes[id].open===pass)continue;
            grid.open[id]=pass;
            grid.nodes[id]={...grid.nodes[id],open:pass,cost:1+.85*(1-board.roadCover(x,z))};
        }
    }
    for(const grid of base.sizes.values())refreshEdges(grid,Math.max(0,left-1),Math.min(cols-1,right+1),
        Math.max(0,top-1),Math.min(rows-1,bottom+1));
}

function navigationGrid(board,radius){
    let base=grids.get(board);
    if(!base){
        const original=grids.get(board.undamaged);
        if(original){
            base={...original,clearance:original.clearance.slice(),sizes:new Map()};
            for(const [key,g] of original.sizes){
                base.sizes.set(key,{...g,nodes:g.nodes.slice(),open:g.open.slice(),edges:g.edges.slice()});
            }
        }else base=boardGrid(board);
        grids.set(board,base);
    }
    while(base.applied<board.changes.length)refreshGrid(board,base,board.changes[base.applied++]);
    if(base.sizes.has(radius))return base.sizes.get(radius);
    const {cols,rows,x0,z0,clearance}=base;
    const open=Uint8Array.from(clearance,d=>d>radius**2);
    const nodes=Array.from(open,(pass,i)=>{
        const x=x0+(i%cols)*step,z=z0+Math.floor(i/cols)*step;
        return {x,z,open:Boolean(pass),cost:1+.85*(1-board.roadCover(x,z))};
    });
    for(const gate of board.gates){
        const extent=Math.hypot(gate.halfX,gate.halfZ)+radius;
        const left=Math.max(0,Math.ceil((gate.x-extent-x0)/step)),right=Math.min(cols-1,Math.floor((gate.x+extent-x0)/step));
        const top=Math.max(0,Math.ceil((gate.z-extent-z0)/step)),bottom=Math.min(rows-1,Math.floor((gate.z+extent-z0)/step));
        for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
            const node=nodes[j*cols+i],px=node.x-gate.x,pz=node.z-gate.z;
            const dx=Math.max(0,Math.abs(px*gate.c+pz*gate.s)-gate.halfX);
            const dz=Math.max(0,Math.abs(pz*gate.c-px*gate.s)-gate.halfZ);
            if(dx*dx+dz*dz<=radius*radius)(node.gates??=[]).push(gate.id);
        }
    }
    // One bit per direction preserves the original traversal and diagonal corner rules.
    const grid={nodes,open,edges:new Uint8Array(nodes.length),cols,rows,x0,z0};
    refreshEdges(grid,0,cols-1,0,rows-1);
    base.sizes.set(radius,grid);
    return grid;
}

function refreshEdges({cols,rows,edges,open},left,right,top,bottom){
    for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
        const id=j*cols+i;
        edges[id]=0;
        if(!open[id])continue;
        for(let k=0;k<directions.length;k++){
            const {dx,dz}=directions[k],col=i+dx,row=j+dz;
            if(col<0||row<0||col>=cols||row>=rows||!open[row*cols+col])continue;
            if(dx && dz && (!open[id+dx]||!open[id+dz*cols]))continue;
            edges[id]|=1<<k;
        }
    }
}

export function findRoute(s,unit,target,acceptDestination=null){
    return searchRoute(s,unit,target,acceptDestination,null)?.route??[];
}

// Score a small set of berths in one search. A berth can win only once reached,
// so the penalty reflects the actual walk around walls, traffic and wrecks.
export function findScoredRoute(s,unit,candidates,value,maxCost=Infinity){
    return searchRoute(s,unit,unit,null,{candidates,value,maxCost});
}

function searchRoute(s,unit,target,acceptDestination,berths){
    const board=boardOf(s);
    const spec=vehicles[unit.type],radius=radiusOf(spec);
    const {nodes,open,edges,cols,rows,x0,z0}=navigationGrid(board,radius);
    const gateCost=gateRecoveryDistance(spec.drive);
    const allies=s.allies??(s.ally?[s.ally]:[]);
    const traffic=[s.player,...allies,...s.enemies].filter(t=>t&&t.hp>0&&t!==unit&&t!==target).concat(s.wrecks);
    const allowed=open.slice();
    for(const b of s.bricks){
        if(b.hp<=0)continue;
        const left=Math.max(0,Math.ceil((b.x-1.18-radius-x0)/step)),right=Math.min(cols-1,Math.floor((b.x+1.18+radius-x0)/step));
        const top=Math.max(0,Math.ceil((b.z-.54-radius-z0)/step)),bottom=Math.min(rows-1,Math.floor((b.z+.54+radius-z0)/step));
        for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
            const id=j*cols+i,n=nodes[id];
            if(Math.hypot(Math.max(0,Math.abs(b.x-n.x)-1.18),Math.max(0,Math.abs(b.z-n.z)-.54))<radius)allowed[id]=0;
        }
    }
    // Near traffic, check the whole incoming stride at its travel heading. A
    // narrow tank can use a side-by-side gap that would not admit a pivot.
    const nearby=new Map(),edgeReach=radius+step*Math.SQRT2;
    for(const t of traffic){
        const box=t.halfX?t:hullBox(t,vehicles[t.type]);
        const extent=Math.hypot(box.halfX,box.halfZ)+edgeReach;
        const left=Math.max(0,Math.ceil((t.x-extent-x0)/step)),right=Math.min(cols-1,Math.floor((t.x+extent-x0)/step));
        const top=Math.max(0,Math.ceil((t.z-extent-z0)/step)),bottom=Math.min(rows-1,Math.floor((t.z+extent-z0)/step));
        for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
            const id=j*cols+i,px=nodes[id].x-t.x,pz=nodes[id].z-t.z;
            const dx=Math.max(0,Math.abs(px*box.c+pz*box.s)-box.halfX);
            const dz=Math.max(0,Math.abs(pz*box.c-px*box.s)-box.halfZ);
            const gap2=dx*dx+dz*dz;
            if(gap2<spec.halfWidth**2)allowed[id]=false;
            else if(gap2<=edgeReach**2){
                if(!nearby.has(id))nearby.set(id,[]);
                nearby.get(id).push(box);
            }
        }
    }
    function nearest(p,accept=null){
        const col=Math.max(0,Math.min(cols-1,Math.round((p.x-x0)/step)));
        const row=Math.max(0,Math.min(rows-1,Math.round((p.z-z0)/step)));
        let best=-1,distance=Infinity;
        function visit(x,z){
            const id=z*cols+x;
            if(!allowed[id])return;
            const n=nodes[id],d=(p.x-n.x)**2+(p.z-n.z)**2;
            if((d<distance || (d===distance && id<best)) && (!accept || accept(n))){best=id;distance=d;}
        }
        // Stop once the next ring cannot beat the nearest eligible node. On a tie,
        // keep the first row-major index just as a full scan would.
        for(let ring=0;ring<Math.max(cols,rows);ring++){
            const left=col-ring,right=col+ring,top=row-ring,bottom=row+ring;
            for(let z=Math.max(0,top);z<=Math.min(rows-1,bottom);z++){
                if(z===top || z===bottom){
                    for(let x=Math.max(0,left);x<=Math.min(cols-1,right);x++)visit(x,z);
                }else{
                    if(left>=0)visit(left,z);
                    if(right<cols)visit(right,z);
                }
            }
            if(distance<((ring+.5)*step)**2)break;
        }
        return best;
    }
    const start=nearest(unit),end=berths?-1:nearest(target,acceptDestination);
    if(start<0||(!berths&&end<0))return null;
    const values=new Map();
    let maxValue=-Infinity;
    if(berths){
        for(const p of berths.candidates){
            const col=Math.round((p.x-x0)/step),row=Math.round((p.z-z0)/step);
            if(col<0||col>=cols||row<0||row>=rows)continue;
            const id=row*cols+col;
            if(!allowed[id]||values.has(id))continue;
            const value=berths.value(nodes[id]);
            if(!Number.isFinite(value))continue;
            values.set(id,value);
            maxValue=Math.max(maxValue,value);
        }
        if(!values.size)return null;
    }
    const score=new Float32Array(nodes.length).fill(Infinity),parent=new Int32Array(nodes.length).fill(-1);
    const estimate=i=>berths?0:Math.hypot(nodes[i].x-nodes[end].x,nodes[i].z-nodes[end].z);
    const heap=[[start,estimate(start)]];
    const push=(id,f)=>{
        let i=heap.length;heap.push([id,f]);
        while(i>0){
            const p=(i-1)>>1;
            if(heap[p][1]<=f)break;
            heap[i]=heap[p];i=p;
        }
        heap[i]=[id,f];
    };
    const pop=()=>{
        const top=heap[0][0],last=heap.pop();
        if(heap.length){
            heap[0]=last;
            let i=0;const n=heap.length;
            while(true){
                let best=i,l=2*i+1,r=l+1;
                if(l<n && heap[l][1]<heap[best][1])best=l;
                if(r<n && heap[r][1]<heap[best][1])best=r;
                if(best===i)break;
                const tmp=heap[i];heap[i]=heap[best];heap[best]=tmp;
                i=best;
            }
        }
        return top;
    };
    score[start]=0;
    const visited=new Uint8Array(nodes.length);
    let closest=-1,bestValue=-Infinity;
    while(heap.length){
        const id=pop();
        if(visited[id])continue;
        visited[id]=1;
        if(berths){
            const cost=score[id];
            if(cost>berths.maxCost || maxValue-cost<=bestValue)break;
            if(values.has(id)){
                const net=values.get(id)-cost;
                if(net>bestValue){closest=id;bestValue=net;}
                values.delete(id);
                if(!values.size)break;
            }
        }else{
            if(id===end){closest=id;break;}
            if((closest<0 || estimate(id)<estimate(closest)) && (!acceptDestination || acceptDestination(nodes[id])))closest=id;
        }
        for(let k=0;k<directions.length;k++){
            if(!(edges[id]&(1<<k)))continue;
            const {dx,dz,length,heading}=directions[k],next=id+dz*cols+dx;
            if(visited[next]||!allowed[next])continue;
            const node=nodes[next];
            const here=nodes[id],obstacles=nearby.get(next);
            if(obstacles?.some(box=>sweepHull(box,here.x,here.z,heading,spec,node.x-here.x,node.z-here.z,1e-7)!==null))continue;
            let total=score[id]+length*node.cost;
            if(node.gates)for(const gate of node.gates){
                if(!s.brokenGates?.[gate] && !nodes[id].gates?.includes(gate))total+=gateCost;
            }
            if(total>=score[next])continue;
            score[next]=total;parent[next]=id;push(next,total+estimate(next));
        }
    }
    if(closest<0)return null;
    const route=[];
    for(let i=closest;i!==start;i=parent[i])route.push({x:nodes[i].x,z:nodes[i].z});
    if(Math.hypot(unit.x-nodes[start].x,unit.z-nodes[start].z)>1)route.push({x:nodes[start].x,z:nodes[start].z});
    return {route:route.reverse(),x:nodes[closest].x,z:nodes[closest].z,value:bestValue};
}
