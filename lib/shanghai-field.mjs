import layout from './shanghai-layout.json' with {type:'json'};

// Ground coordinates match tools/blender/shanghai/map.py (game Z = -Blender Y).
export const LIMITS={x1:-90,x2:90,z1:-60,z2:160};
export const MILLS=layout.mills.xs,PIERS=[23,49,75];
export const SECTORS=layout.sectors;
export const BRIDGES=layout.bridges;
const centers={conquest:[0,50],classic:[0,-6],lanes:[0,-7],bridge:[0,54],mill:[-42,115],port:[49,94]};
export function stageCenter(stage){
    const [x,z]=centers[stage]??centers.classic;
    return {x,z};
}
export const REPAIRS=[
    {x:-26,z:30,r:4},
    {x:13,z:.5,r:4},
    {x:26,z:30,r:4},
    ...MILLS.map(x=>({x,z:144,r:4})),
    {x:49,z:137,r:4}
];
export const BLOCKS=[-13,13].flatMap(x=>[
    {x1:x-5.55,x2:x+5.55,z1:-60,z2:-36}, // inland shops and ruins
    {x1:x-5.55,x2:x+5.55,z1:-22.5,z2:-7.5},
    {x1:x-5.55,x2:x+5.55,z1:9,z2:29}
]).concat({x1:6.2,x2:17.8,z1:-32.55,z2:-29.45}); // stationary tram

// The north frontage has two open alleys. The mill machines occupy the
// side bays only. The open central aisles continue straight through both doors.
const rect=(x1,x2,z1,z2)=>({x1,x2,z1,z2});
BLOCKS.push(rect(-60,-34,-27,8),rect(-47,-35,19,31),
    rect(35,47,19,31),rect(35,47,-28,-15),rect(35,47,-60,-32),
    rect(-47,-35,-60,-32),rect(-89,-78,98,130));
for(const x of layout.arcades.xs){
    BLOCKS.push(rect(x-6,x+6,-60,-47),rect(x-6,x+6,-27,0),rect(x-6,x+6,19,31));
}
for(const x of MILLS)BLOCKS.push(rect(x-14,x-6,94,134),rect(x+6,x+14,94,134));
for(const x of PIERS)BLOCKS.push(rect(x-8,x+8,103,129),rect(x-8,x+8,142,154));

// Water and steel parapets bar movement, but do not occlude the opposite bank.
function waterExcept(spans){
    const banks=[];
    let start=-100;
    for(const {x,width} of spans){
        banks.push(rect(start,x-width/2,...layout.water));
        start=x+width/2;
    }
    banks.push(rect(start,100,...layout.water));
    return banks;
}
export const CREEK=waterExcept(BRIDGES.filter(b=>b.id==='central'));

// The same cuts drive the Blender openings and the navigation graph. Cut
// masonry only where a cross street intersects it, preserving the old map.
const crossStreets=[
    ...MILLS.map(x=>({...layout.mills,x,extent:14})),
    {...layout.freight,extent:8}
];
const openBlocks=BLOCKS.flatMap(b=>{
    const {market,arcades}=layout;
    if(b.x1===market.x-6&&b.z1===market.z-6){
        return [{...b,x1:b.x1+market.shift,x2:b.x2+market.shift}];
    }
    const i=arcades.xs.indexOf(b.x1+6);
    if(i>=0&&b.z1===-27){
        // The upper house stays. A recessed gate leaves a turn by the warehouse.
        const {z,width}=arcades,x=arcades.xs[i]+arcades.offsets[i];
        return [rect(b.x1,b.x2,b.z1,-15),
            rect(x-6,x+6,z-6,z-width/2),rect(x-6,x+6,z+width/2,z+6)];
    }
    const cut=crossStreets.find(({x,z,extent})=>
        b.x1>=x-extent&&b.x2<=x+extent&&b.z1<z&&z<b.z2);
    if(!cut)return [b];
    return [{...b,z2:cut.z-cut.width/2},{...b,z1:cut.z+cut.width/2}];
});
function terrain(blocks,creek){
    return {blocks,creek,repairs:REPAIRS,solid:blocks.concat(creek)};
}
const original=terrain(BLOCKS,CREEK),conquest=terrain(openBlocks,waterExcept(BRIDGES));

export function makeConquestWalls(walls){
    return Object.assign(walls.map(w=>({...w})),{conquest:true});
}
export function terrainFor(walls){
    return walls?.conquest?conquest:original;
}

export const PROPS=[
    ['stall',51,15,4,2,true],['stall',58,15,4,2,true],['stall',-53,26,4,2,true],
    ['timber',31,-11,3,.7,true],['timber',-31,-21,3,.7,true],
    ['brick',55,-8,9,1,true],['brick',-42.5,129,4,1,true],
    ['lamp',-6,25],['lamp',6,-18],['lamp',-30,36],['lamp',30,36],
    ['rail',-5.3,53,.3,4],['rail',5.3,64,.3,4],
    ['glass',-12,93,2,.15],['glass',-47,93,2,.15],
    ['glass',18,102,3,.15],['glass',45,102,3,.15],['glass',70,102,3,.15],
    ['crate',-48,92,2,2],['crate',-22,137,2,2],['crate',22,97,2,2],
    ['crate',56,97,2,2],['crate',72,100,2,2],
    ['lamp',-63,88],['lamp',-28,88],['lamp',30,101],['lamp',56,101],['lamp',81,101]
].map(([kind,x,z,w=.5,d=.5,solid=false],i)=>({id:-1-i,kind,x,z,w,d,solid,hp:kind==='brick'?55:24}));
const RADIUS=1.75;
const cache=new WeakMap();

function inside({x,z}){
    return Number.isFinite(x)&&Number.isFinite(z)
        &&x>=LIMITS.x1&&x<=LIMITS.x2&&z>=LIMITS.z1&&z<=LIMITS.z2;
}

function obstacles(walls){
    const {solid:staticObstacles}=terrainFor(walls);
    if(!walls?.length)return staticObstacles;
    const saved=cache.get(walls);
    let mask=0;
    for(let i=0;i<walls.length;i++){
        if(walls[i].solid!==false)mask=mask*2+Number(walls[i].hp>0);
    }
    if(saved?.mask===mask)return saved.blocks;
    const blocks=staticObstacles.slice();
    for(const {hp,x,z,w=5,d=1,solid=true} of walls){
        if(hp>0&&solid)blocks.push(rect(x-w/2,x+w/2,z-d/2,z+d/2));
    }
    cache.set(walls,{mask,blocks});
    return blocks;
}

// Clip the segment against the x and z intervals of the rectangle.
function crosses(a,b,x1,x2,z1,z2){
    const dx=b.x-a.x,dz=b.z-a.z;
    let near=0,far=1;
    if(dx===0){
        if(a.x<x1||a.x>x2)return false;
    }else{
        near=Math.max(near,((dx>0?x1:x2)-a.x)/dx);
        far=Math.min(far,((dx>0?x2:x1)-a.x)/dx);
    }
    if(dz===0){
        if(a.z<z1||a.z>z2)return false;
    }else{
        near=Math.max(near,((dz>0?z1:z2)-a.z)/dz);
        far=Math.min(far,((dz>0?z2:z1)-a.z)/dz);
    }
    return near<=far;
}

export function clearLine(a,b,walls){
    return !terrainFor(walls).blocks.some(({x1,x2,z1,z2})=>crosses(a,b,x1,x2,z1,z2));
}

// Sweep a disk along an entire leg, including the rounded corners. Driving
// and routing use this same test so a shortcut cannot tunnel through a wall.
function traversable(a,b,blocks){
    const dx=b.x-a.x,dz=b.z-a.z,length2=dx*dx+dz*dz,r=RADIUS;
    for(const {x1,x2,z1,z2} of blocks){
        if(Math.min(a.x,b.x)>x2+r||Math.max(a.x,b.x)<x1-r
            ||Math.min(a.z,b.z)>z2+r||Math.max(a.z,b.z)<z1-r)continue;
        if(crosses(a,b,x1-r,x2+r,z1,z2)||crosses(a,b,x1,x2,z1-r,z2+r))return false;
        for(const x of [x1,x2])for(const z of [z1,z2]){
            const t=length2?Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/length2)):0;
            if((a.x+t*dx-x)**2+(a.z+t*dz-z)**2<=r*r)return false;
        }
    }
    return true;
}

export function canDrive(x,z,walls){
    const p={x,z};
    return inside(p)&&traversable(p,p,obstacles(walls));
}

const clampX=x=>Math.max(LIMITS.x1,Math.min(LIMITS.x2,x));
const clampZ=z=>Math.max(LIMITS.z1,Math.min(LIMITS.z2,z));

export function moveUnit(unit,dx,dz,walls){
    if(!Number.isFinite(dx)||!Number.isFinite(dz))return;
    const blocks=obstacles(walls);
    const goal={x:clampX(unit.x+dx),z:clampZ(unit.z+dz)};
    if(traversable(unit,goal,blocks)){
        Object.assign(unit,goal);
        return;
    }
    // Resolve a blocked move in short steps, sliding along the free axis.
    dx=goal.x-unit.x;
    dz=goal.z-unit.z;
    const steps=Math.ceil(Math.max(Math.abs(dx),Math.abs(dz))/.25);
    for(let i=0;i<steps;i++){
        const x=clampX(unit.x+dx/steps),z=clampZ(unit.z+dz/steps);
        if(traversable(unit,{x,z},blocks)){
            unit.x=x;
            unit.z=z;
        }else if(dx&&traversable(unit,{x,z:unit.z},blocks)){
            unit.x=x;
        }else if(dz&&traversable(unit,{x:unit.x,z},blocks)){
            unit.z=z;
        }else break;
    }
}

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

// Visibility links between fixed corners are shared by all orders until
// a solid barricade falls. A fresh set of costs keeps ties deterministic.
const graphs=new WeakMap();
function graph(blocks,valid){
    if(graphs.has(blocks))return graphs.get(blocks);
    const nodes=[],pad=RADIUS+.4;
    for(const {x1,x2,z1,z2} of blocks){
        for(const x of [x1-pad,x2+pad])for(const z of [z1-pad,z2+pad]){
            if(valid({x,z}))nodes.push({x,z});
        }
    }
    const links=nodes.map(()=>[]);
    for(let i=0;i<nodes.length;i++)for(let j=0;j<i;j++){
        if(!traversable(nodes[i],nodes[j],blocks))continue;
        links[i].push(j+2);links[j].push(i+2);
    }
    const result={nodes,links};
    graphs.set(blocks,result);
    return result;
}

export function route(from,{x,z},walls){
    const goal={x,z},blocks=obstacles(walls);
    const valid=p=>inside(p)&&traversable(p,p,blocks);
    if(!valid(from)||!valid(goal))return [];
    if(traversable(from,goal,blocks))return [goal];
    const {nodes,links}=graph(blocks,valid);
    const points=[from,goal,...nodes];
    const start=nodes.flatMap((p,i)=>traversable(p,from,blocks)?[i+2]:[]);
    const costs=points.map(()=>Infinity),estimates=points.map(p=>distance(p,goal));
    const previous=[],closed=[];
    costs[0]=0;
    while(true){
        let best=Infinity,current=-1;
        for(let i=0;i<points.length;i++){
            if(!closed[i]&&costs[i]+estimates[i]<best){
                current=i;
                best=costs[i]+estimates[i];
            }
        }
        if(current<0)return [];
        if(current===1){
            const result=[];
            for(let i=current;i!==0;i=previous[i])result.push(points[i]);
            return result.reverse();
        }
        closed[current]=true;
        for(const i of current===0?start:[1,...links[current-2]]){
            if(closed[i])continue;
            const cost=costs[current]+distance(points[current],points[i]);
            if(cost<costs[i]&&(i!==1||traversable(points[current],goal,blocks))){
                costs[i]=cost;
                previous[i]=current;
            }
        }
    }
}
