// Navigation lattice on the same Blender ground and obstacle samples as the game.
import {boardOf} from './orchard-maps.mjs';
import vehicles from './orchard-vehicles.json' with {type:'json'};

const step=1.5;
const extent=radius=>Math.floor(radius*2)/2;
const grids=new WeakMap();

function navigationGrid(board,radius){
    let per=grids.get(board);
    if(!per){per=new Map();grids.set(board,per);}
    if(per.has(radius))return per.get(radius);
    const {fieldBounds}=board;
    const cols=Math.floor((2*fieldBounds.x-4)/step)+1;
    const rows=Math.floor((2*fieldBounds.z-4)/step)+1;
    const x0=-(cols-1)*step/2,z0=-(rows-1)*step/2;
    const nodes=Array.from({length:cols*rows},(_,i)=>{
        const x=x0+(i%cols)*step,z=z0+Math.floor(i/cols)*step;
        let open=true;
        for(let dx=-extent(radius);dx<=extent(radius) && open;dx+=.5)for(let dz=-extent(radius);dz<=extent(radius);dz+=.5){
            if(dx*dx+dz*dz>radius**2)continue;
            if(board.inHouse(x+dx,z+dz)||board.coverHeight(x+dx,z+dz)>.40)open=false;
        }
        return {x,z,open,cost:1+.85*(1-board.roadCover(x,z))};
    });
    const neighbors=nodes.map((_,i)=>{
        const result=[];
        for(const dx of [-1,0,1])for(const dz of [-1,0,1]){
            if(dx===0 && dz===0)continue;
            const col=i%cols+dx,row=Math.floor(i/cols)+dz,id=row*cols+col;
            if(col<0||row<0||col>=cols||row>=rows||!nodes[id].open)continue;
            if(dx && dz && (!nodes[i+dx].open||!nodes[i+dz*cols].open))continue;
            result.push([id,step*Math.hypot(dx,dz)]);
        }
        return result;
    });
    const grid={nodes,neighbors};per.set(radius,grid);return grid;
}

export function findRoute(s,unit,target,acceptDestination=null){
    const board=boardOf(s);
    const spec=vehicles[unit.type],radius=Math.ceil(Math.hypot(spec.halfLength,spec.halfWidth)*10)/10;
    const {nodes,neighbors}=navigationGrid(board,radius);
    const allies=s.allies??(s.ally?[s.ally]:[]);
    const traffic=[s.player,...allies,...s.enemies].filter(t=>t&&t.hp>0&&t!==unit&&t!==target).concat(s.wrecks);
    const allowed=nodes.map(n=>n.open && !traffic.some(t=>Math.hypot(t.x-n.x,t.z-n.z)<3.9) &&
        !s.bricks.some(b=>b.hp>0 && Math.hypot(Math.max(0,Math.abs(b.x-n.x)-1.18),
            Math.max(0,Math.abs(b.z-n.z)-.54))<radius));
    function nearest(p,accept=null){
        let best=-1,distance=Infinity;
        for(let i=0;i<nodes.length;i++)if(allowed[i]){
            const d=(p.x-nodes[i].x)**2+(p.z-nodes[i].z)**2;
            if(d<distance && (!accept || accept(nodes[i]))){best=i;distance=d;}
        }
        return best;
    }
    const start=nearest(unit),end=nearest(target,acceptDestination);
    if(start<0||end<0)return [];
    const score=new Float32Array(nodes.length).fill(Infinity),parent=new Int32Array(nodes.length).fill(-1);
    const estimate=i=>Math.hypot(nodes[i].x-nodes[end].x,nodes[i].z-nodes[end].z);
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
    let closest=-1;
    while(heap.length){
        const id=pop();
        if(visited[id])continue;
        visited[id]=1;
        if(id===end){closest=id;break;}
        if((closest<0 || estimate(id)<estimate(closest)) && (!acceptDestination || acceptDestination(nodes[id])))closest=id;
        for(const [next,length] of neighbors[id]){
            if(visited[next]||!allowed[next])continue;
            const total=score[id]+length*nodes[next].cost;
            if(total>=score[next])continue;
            score[next]=total;parent[next]=id;push(next,total+estimate(next));
        }
    }
    if(closest<0)return [];
    const route=[];
    for(let i=closest;i!==start;i=parent[i])route.push({x:nodes[i].x,z:nodes[i].z});
    if(Math.hypot(unit.x-nodes[start].x,unit.z-nodes[start].z)>1)route.push({x:nodes[start].x,z:nodes[start].z});
    return route.reverse();
}
