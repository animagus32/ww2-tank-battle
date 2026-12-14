// Short two- and three-note motifs leave room for street sounds and engines.
// Ownership changes use opposite contours; crew answers use muted wood.
const motifs={
    raised:[[0,392],[.118,523.25],[.246,659.25]],
    taken:[[0,392],[.126,329.63],[.263,261.63]],
    lowered:[[0,293.66]],
    crew:[[0,587.33],[.088,784]],
    returning:[[0,261.63],[.11,392]],
    caution:[[0,196],[.25,196]],
    arriving:[[0,110],[.095,130.81],[.23,98]]
};

export function squadCue(event){
    switch(event.kind){
        case 'capture':return event.owner==='ally'?['raised',.34]:
            event.owner==='enemy'?['taken',.35]:['lowered',.18];
        case 'orders':return ['crew',.26,event.action==='regroup'?.88:1];
        case 'deploy':return ['returning',.30];
        case 'warning':return ['caution',.32];
        case 'reinforcements':if(event.count>0)return ['arriving',.31];
    }
}

export function squadSounds(ctx){
    const bank={},rate=ctx.sampleRate;
    let seed=1937;
    for(const [key,notes] of Object.entries(motifs)){
        const wood=key==='crew',drum=key==='arriving',gong=key==='caution';
        const decay=wood?29:drum?12:gong?6:8;
        const length=Math.ceil(rate*(notes.at(-1)[0]+5.8/decay));
        const clip=ctx.createBuffer(1,length,rate),data=clip.getChannelData(0);
        for(const [delay,hz] of notes){
            let head=0;
            for(let i=Math.round(delay*rate),j=0;i<length;i++,j++){
                const t=j/rate,tail=Math.exp(-decay*t);
                const attack=Math.min(1,t*320);
                const phi=2*Math.PI*hz*t*(1+(drum?.16:.009)*Math.exp(-24*t));
                seed=(Math.imul(seed,1664525)+1013904223)>>>0;
                head+=(seed/2147483648-1-head)*(drum?.12:.36);
                const strike=head*(drum?1.75:.69)*Math.exp(-(drum?9:76)*t);
                const ring=.55*Math.sin(phi)+tail*(.23*Math.sin(phi*(gong?1.48:wood?2.77:2.015))
                    +.13*Math.sin(phi*3.88));
                data[i]+=attack*tail*(ring+strike);
            }
        }
        let peak=0;
        for(let i=0;i<length;i++){
            data[i]*=Math.min(1,(length-i-1)/(rate*.04));
            peak=Math.max(peak,Math.abs(data[i]));
        }
        for(let i=0;i<length;i++)data[i]*=.82/peak;
        bank[key]=clip;
    }
    return bank;
}
