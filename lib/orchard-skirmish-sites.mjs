export function buildingSites(board){
    const all=[];
    function add(kind,x,z,halfX,halfZ,height,angle){
        const site={id:all.length,x,z,halfX,halfZ,height,kind,building:true,angle,c:Math.cos(angle),s:Math.sin(angle)};
        all.push(site);
        return site;
    }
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
            if(board.id!=='town')site.pad=sections>1?.24:.55;
        }
    }
    return all;
}
