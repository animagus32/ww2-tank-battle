// Original mono cues for the north bank. All oscillators and filters run once
// when audio is enabled. The scene can reuse each buffer at any position.
const tau=2*Math.PI;
const sine=cycles=>Math.sin(tau*cycles);

function ramp(x){
    x=Math.max(0,Math.min(1,x));
    return x*x*(3-2*x);
}

function band(rate,lo,hi){
    const a=1-Math.exp(-tau*lo/rate),b=1-Math.exp(-tau*hi/rate);
    let bass=0,mid=0,soft=0;
    return noise=>{
        bass+=a*(noise-bass);
        mid+=b*(noise-mid);
        soft+=b*(mid-bass-soft);
        return soft;
    };
}

// A reflection loses brightness with each trip between the brick facades.
function reflection(data,rate,delay,gain,feedback,cutoff){
    const ring=new Float32Array(Math.max(1,Math.round(delay*rate)));
    const k=1-Math.exp(-tau*cutoff/rate);
    let tail=0,j=0;
    for(let i=0;i<data.length;i++){
        tail+=k*(ring[j]-tail);
        ring[j]=data[i]+tail*feedback;
        data[i]+=tail*gain;
        if(++j===ring.length)j=0;
    }
}

function finish(data,rate,loop){
    let mean=0,peak=0;
    for(let i=0;i<data.length;i++)mean+=data[i];
    mean/=data.length;
    for(let i=0;i<data.length;i++){
        const edge=loop?1:ramp(i/(rate*.002))*ramp((data.length-1-i)/(rate*.055));
        data[i]=(data[i]-mean)*edge;
        peak=Math.max(peak,Math.abs(data[i]));
    }
    const gain=.84/Math.max(peak,1e-6);
    for(let i=0;i<data.length;i++)data[i]*=gain;
}

export function citySounds(ctx){
    // The distant cues have no bright transients above 5 kHz. Render the
    // filters at a fixed rate and interpolate once into the device buffers.
    const rate=12000;
    let seed=0x19371026;
    function noise(){
        seed^=seed<<13;
        seed^=seed>>>17;
        seed^=seed<<5;
        return seed/2147483648;
    }
    function clip(seconds,draw,echoes=[],loop=false){
        const buffer=ctx.createBuffer(1,Math.round(seconds*ctx.sampleRate),ctx.sampleRate);
        const data=new Float32Array(Math.round(seconds*rate));
        for(let i=0;i<data.length;i++)data[i]=draw(i/rate);
        if(loop){
            // Continue the same filter state past the seam, then crossfade
            // its continuation into the head at constant noise power.
            const n=Math.round(.58*rate);
            for(let i=0;i<n;i++){
                const theta=ramp(i/(n-1))*Math.PI/2;
                data[i]=draw((data.length+i)/rate)*Math.cos(theta)+data[i]*Math.sin(theta);
            }
        }
        for(const args of echoes)reflection(data,rate,...args);
        finish(data,rate,loop);
        const out=buffer.getChannelData(0);
        const stride=(data.length-(loop?0:1))/(out.length-1);
        for(let i=0;i<out.length-1;i++){
            const pos=i*stride,j=Math.floor(pos),f=pos-j;
            out[i]=data[j]*(1-f)+(data[j+1]??data[0])*f;
        }
        out[out.length-1]=loop?out[0]:0;
        return buffer;
    }

    // Under the gusts, the low city wash and the quicker water against
    // the quay have independent envelopes. No pitched motor drone.
    const city=band(rate,39,195),wind=band(rate,130,980),water=band(rate,460,4500);
    const ripple=band(rate,5,27);
    const street=clip(5.5,t=>{
        const gust=.55+.21*sine(.31*t)+.13*sine(.86*t+.28);
        const crest=.5+.26*sine(.78*t+.1*sine(.43*t))+.22*sine(1.39*t+.24);
        const spray=.05+crest*crest*(.23+1.6*Math.abs(ripple(noise())));
        return 1.5*city(noise())+gust*wind(noise())+spray*water(noise());
    },[],true);

    // Two slightly unsteady voices wind up together and coast back down.
    const air=band(rate,300,1600);
    let phase=0;
    const siren=clip(3.8,t=>{
        const lift=ramp(t/1.72)*ramp((3.61-t)/1.67);
        phase+=(176+249*lift+1.3*sine(3.25*t)+.45*sine(7.8*t))/rate;
        const tone=sine(phase)+.29*sine(2*phase+.08)+.12*sine(3*phase)
            +.42*sine(phase*1.205+.07*sine(.45*t));
        return lift*(.9+.08*sine(2.4*t))*tone+.25*lift*air(noise());
    },[[.117,.24,.22,1270],[.212,.15,.16,770]]);

    // A steamer across the water, with breath at the onset and release.
    const steam=band(rate,110,980);
    let note=0;
    const horn=clip(1.8,t=>{
        const pressure=ramp(t/.21)*ramp((1.38-t)/.34);
        note+=(98+12*pressure+.37*sine(2.8*t)+.14*sine(6.1*t))/rate;
        const voice=sine(note)+.46*sine(2*note+.09)+.28*sine(3*note)
            +.38*sine(1.501*note+.23*t)+.13*sine(4.03*note);
        return pressure*voice+1.3*steam(noise())*ramp(t/.08)*ramp((1.45-t)/.35);
    },[[.163,.31,.24,830],[.294,.17,.18,570]]);

    // The two close lower modes beat while the brighter overtones die first.
    const metal=band(rate,1250,5200);
    function ding(t){
        if(t<0)return 0;
        const decay=Math.exp(-4.9*t);
        return ramp(t/.0015)*decay*(sine(781*t)+.35*sine(784.5*t)
            +decay*(.61*sine(1332*t)+.36*sine(2027*t)+.18*sine(3284*t))
            +1.6*metal(noise())*Math.exp(-130*t));
    }
    const tram=clip(1,t=>.88*ding(t-.012)+ding((t-.305)*1.002),[[.071,.14,.12,1800]]);

    const rumble=band(rate,30,165),thud=band(rate,85,630);
    const distant=clip(1.8,t=>{
        const swell=ramp(t/.023);
        return swell*(2.8*rumble(noise())*Math.exp(-3.3*t)
            +thud(noise())*Math.exp(-12*t)+.12*sine(49*t+.75*ramp(t/.21))*Math.exp(-6*t));
    },[[.127,.56,.38,550],[.224,.43,.36,320],[.327,.33,.28,230]]);

    const clatter=band(rate,240,1840),body=band(rate,115,540);
    const taps=[[.011,.8],[.098,.57],[.185,.67],[.465,1],[.584,.65],[.697,.42]];
    const rattle=clip(1,t=>{
        let envelope=0;
        for(const [at,level] of taps){
            const age=t-at;
            if(age>0&&age<.22)envelope+=level*ramp(age/.004)*Math.exp(-29*age);
        }
        return envelope*(clatter(noise())+1.7*body(noise()));
    },[[.082,.32,.26,920],[.173,.27,.18,710]]);

    const staticBand=band(rate,560,3300),switchBand=band(rate,180,990);
    const radio=clip(.35,t=>{
        const contact=Math.exp(-Math.abs(t-.009)*280)+.66*Math.exp(-Math.abs(t-.26)*360);
        const hiss=(.76+.17*sine(t*17))*ramp(t/.011)*ramp((.26-t)/.046);
        return (hiss+contact)*staticBand(noise())+3*contact*switchBand(noise());
    });
    // A short original brass phrase. Let the attack settle slightly sharp,
    // with breath and a small pitch flutter on the final held note.
    const breath=band(rate,460,3100);
    const notes=[[0,.23,307],[.26,.18,411],[.47,.70,515]];
    let brassPhase=0;
    const bugle=clip(1.74,t=>{
        const [start,length,hz]=notes[t<.26?0:t<.47?1:2];
        const age=t-start;
        const air=ramp(age/.028)*ramp((length-age)/.095);
        brassPhase+=hz*(1+.017*Math.exp(-age*35)+.004*ramp(age/.3)*sine(5*age))/rate;
        const bright=air*(.72+.28*Math.exp(-age*6));
        return air*(sine(brassPhase)+bright*(.59*sine(2*brassPhase)+.35*sine(3*brassPhase)
            +.14*sine(4*brassPhase)+.08*sine(5*brassPhase))+.08*breath(noise()));
    },[[.09,.33,.25,1280],[.19,.15,.13,850]]);
    const iron=band(rate,220,3200),pulse=band(rate,47,137);
    const deck=clip(3,t=>{
        const age=(t+.046)%.375;
        return Math.exp(-age*17)*(.6*sine(118*age)+.23*sine(284*age)+iron(noise()))+
            .49*pulse(noise());
    },[[.082,.38,.22,1200],[.194,.26,.48,490]],true);
    const looms=clip(4,t=>{
        const phase=(t+.036)%.25;
        return (.38+.25*sine(2*t))*pulse(noise())+.054*sine(103*t)+
            Math.exp(-phase*33)*(.74*iron(noise())+.16*sine(615*phase))+
            Math.exp(-Math.abs(phase-.19)*98)*.31*iron(noise());
    },[],true);
    const dock=clip(6,t=>{
        const age=(t+.04)%3,clank=age%(.1875);
        return .54*city(noise())+.17*sine(109*t)*Math.sin(age*1.05)+
            Math.exp(-age*4)*(.32*sine(82*t)+.5*iron(noise()))+
            Math.exp(-clank*80)*Math.exp(-age)*(.61*sine(1357*t)+.5*iron(noise()));
    },[],true);
    // Two bars of a low string pulse and horn call. An 8-second phrase
    // repeats only for the final departure.
    const finale=clip(8,t=>{
        const n=Math.floor(t)%8,age=t%1,h=t%.5;
        const hz=[146.83,164.81,174.61,220,196,174.61,164.81,146.83][n];
        const horn=.24*sine(hz*age)+.093*sine(hz*age*2)+.038*sine(hz*age*3);
        return horn*ramp(age*8)*ramp((1-age)*4)+.15*sine(73.5*t)+
            Math.exp(-h*9)*(.36*sine(64*h+.84*(1-Math.exp(-h*39)))+.3*iron(noise()));
    },[],true);
    return {street,siren,horn,tram,distant,rattle,radio,bugle,deck,looms,dock,finale};
}
