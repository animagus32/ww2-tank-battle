import vehicles from './orchard-vehicles.json' with {type:'json'};

const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));

// Each tank has its own engine voice, based on the real power plant. Firing frequency of a
// four-stroke = rpm/60 * cylinders/2. Diesel engines add injector clatter. Twin engines beat slightly.
export const engineProfiles=Object.freeze({
    churchill7:{engine:'Bedford Twin-Six',cylinders:12,idleRpm:520,maxRpm:2200,diesel:false,twin:0,harmonics:[1,.62,.37,.21,.14],lope:.09,drive:2.4,cutoff:[390,1750],q:2.4,level:1.08,traverse:'electric'},
    m4a2:{engine:'GM 6046 twin diesel',twoStroke:true,cylinders:6,idleRpm:550,maxRpm:2100,diesel:true,twin:1.012,harmonics:[1,.69,.51,.28,.16],lope:.14,drive:2.5,cutoff:[510,2100],q:2.1,level:1.02,traverse:'hydraulic'},
    staghound:{engine:'Twin GMC 270',cylinders:6,idleRpm:610,maxRpm:3000,diesel:false,twin:1.015,harmonics:[1,.58,.36,.19,.11],lope:.12,drive:1.8,cutoff:[600,2650],q:1.9,level:.92,traverse:'hydraulic'},
    humber4:{engine:'Humber Mk IV',cylinders:6,idleRpm:620,maxRpm:3000,diesel:false,twin:0,harmonics:[1,.58,.34,.20,.10],lope:.13,drive:1.6,cutoff:[640,2800],q:1.8,level:.85,traverse:'manual'},
    panhard178:{engine:'Panhard 178',cylinders:4,idleRpm:680,maxRpm:2500,diesel:false,twin:0,harmonics:[1,.66,.38,.17,.09],lope:.16,drive:1.5,cutoff:[690,3000],q:1.9,level:.82,traverse:'manual'},
    greyhound:{engine:'M8 scout',cylinders:6,idleRpm:700,maxRpm:3000,diesel:false,twin:0,harmonics:[1,.63,.32,.16,.08],lope:.12,drive:1.4,cutoff:[650,2900],q:1.8,level:.83,traverse:'electric'},
    sdkfz222:{engine:'222 scout',cylinders:8,idleRpm:850,maxRpm:3400,diesel:false,twin:0,harmonics:[1,.50,.29,.19,.09],lope:.09,drive:1.6,cutoff:[690,3200],q:1.9,level:.80,traverse:'electric'},
    sherman: {engine:'Continental R975 星型九缸汽油机',cylinders:9, idleRpm:800,maxRpm:2400,diesel:false,twin:0,    harmonics:[1,.62,.45,.30,.18,.10,.06],lope:.10,drive:2.2,cutoff:[480,2100],q:2.4,level:1.00,traverse:'hydraulic'},
    chaffee: {engine:'双凯迪拉克 44T24 V8 汽油机',cylinders:8, idleRpm:850,maxRpm:3400,diesel:false,twin:1.013,harmonics:[1,.48,.40,.22,.16,.08],     lope:.16,drive:1.8,cutoff:[620,2800],q:2.0,level:.92, traverse:'hydraulic'},
    pershing:{engine:'福特 GAF V8 汽油机',        cylinders:8, idleRpm:700,maxRpm:2600,diesel:false,twin:0,    harmonics:[1,.70,.38,.26,.12,.08],     lope:.22,drive:2.4,cutoff:[420,1900],q:2.6,level:1.08,traverse:'hydraulic'},
    panzer4: {engine:'迈巴赫 HL120 TRM V12 汽油机',cylinders:12,idleRpm:800,maxRpm:3000,diesel:false,twin:0,    harmonics:[1,.40,.52,.20,.24,.10,.08],lope:.05,drive:1.7,cutoff:[560,2600],q:2.2,level:.95, traverse:'electric'},
    tiger1:  {engine:'迈巴赫 HL230 P45 V12 汽油机',cylinders:12,idleRpm:600,maxRpm:2500,diesel:false,twin:0,    harmonics:[1,.55,.48,.30,.20,.12],     lope:.06,drive:2.6,cutoff:[380,1800],q:2.8,level:1.15,traverse:'engine'},
    tiger2:  {engine:'迈巴赫 HL230 P30 V12 汽油机',cylinders:12,idleRpm:600,maxRpm:2500,diesel:false,twin:0,    harmonics:[1,.60,.50,.34,.22,.14],     lope:.07,drive:2.8,cutoff:[340,1650],q:3.0,level:1.22,traverse:'engine'},
    t34:     {engine:'V-2-34 V12 柴油机',          cylinders:12,idleRpm:600,maxRpm:1800,diesel:true, twin:0,    harmonics:[1,.66,.42,.36,.20,.16],     lope:.08,drive:3.0,cutoff:[520,2300],q:2.0,level:1.05,traverse:'electric'},
    kv1:     {engine:'V-2K V12 柴油机',            cylinders:12,idleRpm:600,maxRpm:2000,diesel:true, twin:0,    harmonics:[1,.70,.46,.38,.24,.16],     lope:.09,drive:3.2,cutoff:[440,2000],q:2.2,level:1.12,traverse:'electric'},
    m1542:   {engine:'菲亚特-SPA 15TBM V8 汽油机', cylinders:8, idleRpm:800,maxRpm:2400,diesel:false,twin:0,    harmonics:[1,.44,.34,.18,.10],         lope:.18,drive:1.5,cutoff:[700,3000],q:1.8,level:.85, traverse:'hydraulic'},
    kv2:     {engine:'V-2K V12 柴油机',            cylinders:12,idleRpm:550,maxRpm:1900,diesel:true, twin:0,    harmonics:[1,.78,.52,.42,.28,.18],     lope:.11,drive:3.4,cutoff:[360,1700],q:2.4,level:1.20,traverse:'electric'}
});

export const engineProfile=type=>engineProfiles[type]??engineProfiles.sherman;

// load 0..1 (speed + steering). Reverse runs in a lower gear.
export function engineState(type,load,reverse=false){
    const p=engineProfile(type),l=clamp(load,0,1)*(reverse?.72:1);
    const rpm=p.idleRpm+(p.maxRpm-p.idleRpm)*(.08+.72*l);
    const camHz=rpm/(p.twoStroke?60:120);
    const firingHz=camHz*p.cylinders;
    return {
        rpm,
        firingHz,
        camHz,
        cutoff:p.cutoff[0]+(p.cutoff[1]-p.cutoff[0])*l,
        clatter:p.diesel?.18+.22*l:0,
        loudness:p.level*(.72+.48*l)
    };
}

// rate = turret speed relative to the hull in rad/s.
// electric = electric motor whine; hydraulic = pump hiss + softer whine; engine = hydraulic pump
// driven by the main engine (Tiger), so its pitch follows engine rpm.
export function traverseState(type,rate,rpm=0){
    const p=engineProfile(type),r=Math.abs(rate);
    if(!(r>.04))return {level:0,whineHz:0,tickHz:0,hiss:0};
    const n=clamp((r-.04)/2.2,0,1),level=Math.pow(clamp((r-.04)/.6,0,1),.7);
    if(p.traverse==='electric')return {level,whineHz:340+560*n,tickHz:16+38*n,hiss:.08};
    if(p.traverse==='engine')return {level,whineHz:(170+220*n)*(.75+.5*clamp((rpm-p.idleRpm)/(p.maxRpm-p.idleRpm),0,1)),tickHz:9+20*n,hiss:.42};
    return {level,whineHz:230+300*n,tickHz:11+24*n,hiss:.30};
}

// Bigger bores give a lower, longer, louder boom.
export function gunVoice(type){
    const c=vehicles[type]?.caliber??75;
    return {
        caliber:c,
        boomHz:clamp(68*Math.sqrt(75/c),34,96),
        boomGain:clamp(.62+(c-47)/105*.78,.55,1.45),
        boomDecay:clamp(.32+c/360,.4,.8),
        crack:clamp(1.1-(c-47)/260,.65,1.1)
    };
}
