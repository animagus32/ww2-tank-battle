const cache=new WeakMap();
const cell=(x,z)=>Math.floor(x/8)+128*Math.floor(z/8);
const empty=[];
export function townSites(board){
    if(board.undamaged)return townSites(board.undamaged);
    if(cache.has(board.buildings))return cache.get(board.buildings);
    const all=[],cells=new Map();
    function add(kind,x,z,halfX,halfZ,height,angle=0,building=false){
        const site={id:all.length,x,z,halfX,halfZ,height,kind,building,angle,c:Math.cos(angle),s:Math.sin(angle)};
        all.push(site);
        const reach=Math.hypot(halfX,halfZ)+7;
        for(let i=Math.floor((x-reach)/8);i<=Math.floor((x+reach)/8);i++){
            for(let j=Math.floor((z-reach)/8);j<=Math.floor((z+reach)/8);j++){
                const key=i+j*128;
                if(!cells.has(key))cells.set(key,[]);
                cells.get(key).push(site);
            }
        }
        return site;
    }
    // Existing scenery stores a single plot per hall. Break long roofs into bays
    // independently. New scenes already author each breakable node with its siteId.
    const legacy=['station','quayside','airfield'].includes(board.id);
    for(const [plot,[x,z,w,d,a,,kind,h]] of board.buildings.entries()){
        const long=w>d,extent=Math.max(w,d);
        const sections=legacy&&extent>=16&&!(board.id==='quayside'&&kind==='hall')
            ?Math.min(4,Math.ceil(extent/14)):1;
        const height=h??Math.max(kind==='monument'?4:kind==='platform'?1:5,board.coverHeight(x,z));
        for(let i=0;i<sections;i++){
            const offset=extent*((i+.5)/sections-.5);
            const sx=x+offset*(long?Math.cos(a):-Math.sin(a)),sz=z+offset*(long?Math.sin(a):Math.cos(a));
            const site=add(kind,sx,sz,w/(long?sections:1)/2,d/(long?1:sections)/2,height,a,true);
            site.plot=plot;
            if(sections>1){
                site.splitAxis=long?'x':'z';
                site.sectionIndex=i;
                site.sectionCount=sections;
            }
        }
    }
    for(const [x,z,w,d,a,kind,h] of board.props){
        // The station repeats its station concourse and both towers as props.
        if(kind!=='wagon')continue;
        add(kind,x,z,w/2,d/2,h??board.coverHeight(x,z),a,true).pad=.35;
    }
    for(const h of board.houses)add('ruin',h.x,h.z,h.halfX,h.halfZ,3.65,h.yaw,true);
    const catalog={all,near:(x,z)=>cells.get(cell(x,z))??empty};
    cache.set(board.buildings,catalog);
    return catalog;
}

export function buildingSites(board){
    return townSites(board).all;
}

export function distanceToSite(site,x,z){
    const dx=x-site.x,dz=z-site.z;
    const a=Math.abs(dx*site.c+dz*site.s)-site.halfX,b=Math.abs(dz*site.c-dx*site.s)-site.halfZ;
    return a<0?Math.max(0,b):b<0?a:Math.hypot(a,b);
}
