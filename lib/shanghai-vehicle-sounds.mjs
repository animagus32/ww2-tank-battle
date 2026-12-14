// One small mono bank per audio context. Times are seconds, decays are e-fold
// times, and the mix is independent of the render and simulation clocks.
export function vehicleSounds(ctx){
    const rate=ctx.sampleRate,tau=2*Math.PI;
    let seed=1937;
    function random(){
        seed=(Math.imul(seed,1664525)+1013904223)|0;
        return (seed>>>0)/4294967296;
    }

    function sound(seconds,loop,compose){
        const length=Math.round(seconds*rate);
        const buffer=ctx.createBuffer(1,length,rate);
        const data=buffer.getChannelData(0);
        // Overlap-add the end of every mechanical stroke into the next cycle.
        // No hard splice or flutter from a fade on the loop boundary.
        const room=(start,decay)=>Math.min(Math.ceil(5.5*decay*rate),loop?length:length-start);

        // A damped mode. A second-order recurrence keeps the many short
        // metallic ticks cheap without advancing a sine oscillator per sample.
        function ring(at,level,hz,decay){
            if(hz>=rate*.46)return;
            let i=Math.round(at*rate);
            const count=room(i,decay),r=Math.exp(-1/(rate*decay));
            const a=2*r*Math.cos(tau*hz/rate),b=r*r;
            let x=0,last=-Math.sin(tau*hz/rate)*level/r;
            for(let j=0;j<count;j++){
                if(i===length)i=0;
                data[i++]+=x;
                const next=a*x-b*last;
                last=x;x=next;
            }
        }

        // Band-limited stochastic impacts. Compensate for the bandwidth of
        // the first pole to keep the mix similar at different device rates.
        function grain(at,level,low,high,decay,attack=.0005){
            let i=Math.round(at*rate);
            const count=room(i,decay);
            const a=1-Math.exp(-tau*high/rate),b=1-Math.exp(-tau*low/rate);
            const down=Math.exp(-1/(rate*decay)),up=Math.exp(-1/(rate*attack));
            let env=level*Math.sqrt(3*(2-a)/a),rise=1,body=0,bass=0,noise=seed;
            for(let j=0;j<count;j++){
                if(i===length)i=0;
                noise=(Math.imul(noise,1664525)+1013904223)|0;
                body+=a*(noise/2147483648-body);
                bass+=b*(body-bass);
                data[i++]+=(body-bass)*env*(1-rise);
                env*=down;rise*=up;
            }
            seed=noise;
        }

        compose(ring,grain);
        // Remove DC and tame unusually coincident peaks before normalising.
        let mean=0,offset=0,lo=0,hi=0;
        const dc=1-Math.exp(-tau*20/rate);
        for(let i=0;i<length;i++){
            if(!loop)mean+=dc*(data[i]-mean);
            const edge=loop?1:Math.min(1,i/(.0004*rate),(length-1-i)/(.035*rate));
            const value=(data[i]-mean)*edge;
            data[i]=value/(1+.38*Math.abs(value));
            if(loop)offset+=data[i];
            lo=Math.min(lo,data[i]);hi=Math.max(hi,data[i]);
        }
        offset/=length;
        const gain=.89/Math.max(hi-offset,offset-lo);
        for(let i=0;i<length;i++)data[i]=(data[i]-offset)*gain;
        return buffer;
    }

    const engine=sound(2,true,(ring,grain)=>{
        // Uneven four-beat grouping, with a slow governor wobble. Each
        // exhaust pulse carries a lower body note and a brief valve clack.
        for(let j=0;j<76;j++){
            const at=j/38+.0025*Math.sin(tau*j/76)+.0018*random();
            const v=[1,.69,.86,.76][j%4]*(.88+.22*random());
            ring(at,.75*v,49,.021);
            ring(at,.45*v,77,.026);
            ring(at+.002,.28*v,113,.015);
            ring(at,.15*v,202,.009);
            grain(at,.28*v,45,230,.019,.002);
            grain(at+.004,.115*v,240,1190,.011);
            grain(at+.011,.12*v,1300,5100,.0023);
            ring(at+.011,.086*v,706+155*random(),.004);
        }
    });

    const tracks=sound(2,true,(ring,grain)=>{
        for(let j=0;j<32;j++){
            const at=j/16+.004*random();
            const v=(j%4===0?1:.74)*(.75+.43*random());
            const tuning=.8+.42*random();
            grain(at,.25*v,83,420,.049,.005);
            grain(at,.29*v,740,5100,.011);
            ring(at,.43*v,164*tuning,.024);
            ring(at,.33*v,589*tuning,.018);
            ring(at,.19*v,1563*tuning,.012);
            // A slightly off-beat second set of links and loose gravel.
            const second=at+.019+.015*random();
            grain(second,.17*v,370,2600,.018);
            ring(second,.25*v,408+190*random(),.012);
            ring(second,.16*v,957+460*random(),.009);
        }
    });

    const shot=sound(1.08,false,(ring,grain)=>{
        grain(0,.62,480,8700,.009);
        grain(.001,.6,86,1320,.042);
        grain(.004,.86,31,192,.093,.004);
        ring(.002,1.12,61,.083);
        ring(.006,.62,101,.043);
        // Lower, progressively more diffuse street echoes.
        for(const [at,v] of [[.054,.38],[.103,.29],[.179,.19],[.296,.11]]){
            grain(at,v,81,760,.046,.002);
            grain(at,v*1.2,37,174,.114,.011);
        }
        grain(.18,.18,44,335,.22,.047);
    });

    const hit=sound(.46,false,(ring,grain)=>{
        grain(0,.82,960,10300,.008);
        grain(0,.45,190,1540,.027);
        ring(0,.72,238,.028);
        ring(.001,.45,612,.046);
        ring(0,.39,1093,.052);
        ring(.002,.26,1121,.054);
        ring(.002,.21,1717,.035);
        ring(0,.19,2840,.029);
        grain(.023,.22,1400,6500,.034);
        ring(.061,.11,806,.018);
        grain(.078,.12,340,3200,.02);
    });

    const crash=sound(1.86,false,(ring,grain)=>{
        grain(0,.77,320,6900,.028);
        grain(.002,.78,73,735,.146);
        grain(.015,1.04,25,140,.28,.025);
        ring(.004,1.19,52,.137);
        ring(.012,.48,92,.104);
        grain(.134,.64,123,2300,.074);
        grain(.318,.47,63,510,.13,.012);
        grain(.27,.27,47,275,.34,.07);
        for(let j=0;j<21;j++){
            const at=.09+random()**2*1.25,v=.36*(1-at/1.6);
            grain(at,v,650,5300,.018);
            ring(at,v*.61,313+random()*812,.021);
            grain(at+.018,v*.7,350,2810,.019);
        }
    });

    const collapse=sound(1.94,false,(ring,grain)=>{
        // Cracking mortar, a falling mass, then a shower of skittering stones.
        grain(0,.32,320,3200,.056);
        grain(.025,.43,63,780,.23,.038);
        grain(.16,.69,26,173,.37,.096);
        grain(.27,.33,200,1780,.39,.09);
        for(let j=0;j<56;j++){
            const at=.102+1.51*random()**1.24;
            const v=(.27+.49*random())*(1-at/1.92);
            const f=82+153*random();
            ring(at,v*.57,f,.024);
            grain(at,v*.68,130,1280,.019);
            grain(at+.025,v*.47,820,5800,.009);
            const bounce=at+.052+.091*random();
            grain(bounce,v*.4,380,3600,.008);
            ring(bounce,v*.32,f*1.73,.014);
        }
        grain(1.52,.13,290,4200,.022);
        grain(1.67,.081,460,3400,.017);
    });

    const service=sound(1.3,false,(ring,grain)=>{
        for(const start of [0,.47]){
            grain(start,.21,310,2100,.091,.016);
            for(let j=0;j<8;j++){
                const at=start+.018+j*.019+j*j*.00084;
                grain(at,.32,1400,6900,.003);
                ring(at,.27,1412+90*random(),.005);
            }
        }
        for(const [at,v] of [[.257,1],[.738,1],[1.009,.66],[1.092,.52]]){
            const tune=.89+.24*random();
            grain(at,.49*v,730,5400,.011);
            grain(at+.024,.27*v,410,3600,.008);
            ring(at,.47*v,384*tune,.021);
            ring(at,.39*v,919*tune,.018);
            ring(at,.22*v,2188*tune,.022);
            ring(at,.17*v,3556*tune,.017);
        }
    });
    return {engine,tracks,shot,hit,crash,collapse,service};
}
