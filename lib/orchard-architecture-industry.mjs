import {parts,light,iron,coal,cream,brass,pine} from './orchard-scenery-parts.mjs';

const flint=0xb6a389,soot=0x333134,oak=0x5b3928,jade=0x32554e,zinc=0x536269;
const lamp=light(0xffbb62),ink=0x1e3338;

// A local wall plane with outward normal along +Z. Bars stand proud of
// the shadow reveal. Brighter upper panes take the colour of the sky.
function windowBay(p,x,y,z,w,h,bars,rows,frame,glass,side=1){
    const {box,face}=p;
    box(x,y,z,w+.18,h+.18,.12,ink);
    const u=w/bars,v=h/rows;
    for(let i=0;i<bars;i++)for(let j=0;j<rows;j++){
        const left=x-w*.5+i*u,b=y-h*.5+j*v,q=z+side*.068;
        const tint=glass[(i+3*j)%glass.length];
        face([[left,b,q],[left+u,b,q],[left+u,b+v,q],[left,b+v,q]],tint);
        if(j===rows-1)face([[left,b+v*.49,q+.005*side],[left+u,b+v*.79,q+.005*side],
            [left+u,b+v,q+.005*side],[left,b+v,q+.005*side]],0x83919a);
    }
    for(let i=0;i<=bars;i++)box(x-w*.5+i*u,y,z+side*.103,i===0||i===bars?.084:.043,h+.08,.081,frame);
    for(let j=0;j<=rows;j++)box(x,y-h*.5+j*v,z+side*.107,w+.074,j===0||j===rows?.084:.045,.09,frame);
}

function drain(p,x,z,top,side=1){
    const t=z+.17*side;
    p.post(x,.28,t,.073,top-.42,zinc,7);
    p.rod([x,top-.15,t],[x,top,z+.36*side],.074,zinc,7);
    p.rod([x,.29,t],[x,.14,t+.19*side],.078,zinc,7);
    for(const y of [.4,1.85,top-.38]){
        p.box(x,y,z+.05*side,.08,.09,.21,coal);
        p.post(x,y-.039,t,.088,.078,iron,7);
    }
}

function lantern(p,x,y,z){
    p.post(x,y-.41,z,.13,.32,lamp,8,.16);
    p.post(x,y-.11,z,.24,.15,jade,8,.072);
    p.post(x,y-.46,z,.072,.058,iron,8,.15);
    for(const a of [-1,1])p.box(x+a*.092,y-.256,z+.1,.023,.318,.022,iron);
}

function stationClock(p,x,y,z){
    const {rod,box}=p;
    for(const k of [-1,1]){
        box(x+k*.33,y-.52,z-.29,.11,.52,.42,jade);
        box(x+k*.33,y-.72,z-.29,.23,.082,.46,brass);
    }
    rod([x,y,z-.36],[x,y,z],.743,jade,32);
    rod([x,y,z],[x,y,z+.057],.708,brass,32);
    rod([x,y,z+.057],[x,y,z+.081],.621,light(0xa8966a),32);
    for(let j=0;j<12;j++){
        const a=j*Math.PI/6;
        box(x+.52*Math.sin(a),y+.52*Math.cos(a),z+.1,j%3?.032:.061,.117,.022,soot,0,-a);
    }
    // The clock stopped at 18:42.
    for(const [a,r] of [[.7*Math.PI*2,.46],[6.7*Math.PI/6,.32]])
        rod([x,y,z+.13],[x+r*Math.sin(a),y+r*Math.cos(a),z+.13],.036,ink,6,.022);
    rod([x,y,z+.123],[x,y,z+.19],.067,brass,8);
    p.post(x,y+.71,z-.14,.087,.16,brass,8,.053);
}

function stationHouse(p,east){
    const {box,rod,post}=p;
    const k=east?1:-1;
    // Full columns join the floating brace ends of the original canopy.
    for(const c of [2.24,6.4]){
        const x=c*k;
        post(x,0,2.75,.105,4.28,jade,8,.074);
        post(x,.02,2.75,.181,.66,ink,8,.132);
        for(const y of [.18,.66,3.18,4.19])post(x,y,2.75,.135,.062,brass,8);
        for(const a of [-1,1]){
            rod([x,3.16,2.75],[x+a*1.04,4.27,2.75],.048,jade,6);
            rod([x+a*.42,3.62,2.75],[x+a*.42,4.31,2.75],.034,jade,6);
            rod([x,3.39,2.75],[x,4.28,2.75+a*1.14],.064,iron,6);
        }
        box(x,4.27,2.86,.14,.14,2.35,jade);
    }
    box(k*4.16,4.26,2.75,8.32,.159,.13,jade);
    box(k*4.16,4.23,4.039,8.32,.28,.14,jade);
    box(k*4.16,4.35,4.136,8.32,.047,.082,brass);
    for(let i=0;i<19;i++)box(k*(i+.5)*.436,4.2,4.117,.107,.098,.03,cream,0,Math.PI/4);
    // Enamel fascia underneath the original stencil, split at the bay seam.
    box(k*1.34,3.52,4.006,2.68,.814,.12,ink);
    for(const a of [-1,1])box(k*1.34,3.52+a*.355,4.078,2.68,.042,.03,brass);
    box(k*2.63,3.52,4.078,.042,.7,.03,brass);
    enamel(p,east?'VERGER':'GARE DU',east?1.312:-1.342,3.52,4.114,.332,light(0xa0906a));
    post(k*5.58,3.87,3.53,.026,.46,iron);
    lantern(p,k*5.58,3.88,3.53);
    if(!east)stationClock(p,-4.26,5.13,3.91);
    for(const a of [-1,1]){
        box(k*4.15,5.88,2.15*a,8.3,.122,.14,zinc);
        drain(p,k*7.64,1.7*a,5.89,a);
        box(k*4,4.71,1.76*a,8,.11,.19,flint);
        for(let i=0;i<12;i++)box((i+.48)*.66*k,5.77,1.824*a,.19,.21,.21,flint);
    }
    for(const c of [1.92,5.76]){
        const x=k*c;
        if(east){
            windowBay(p,x,2.25,1.872,1.06,2.18,2,4,jade,[0x364753,0x574e4b,0x68554a]);
            box(x,1.05,1.91,1.56,.15,.39,flint);
            box(x,3.47,1.85,1.51,.21,.32,cream);
        }
        windowBay(p,k*(c===1.92?0.91:4.8),2.2,-1.85,1.22,2.05,2,4,jade,[0x384756,0x62544c],-1);
        windowBay(p,x,5.25,1.8,1.59,.66,4,1,jade,[0x475359,0x61504a,0x886341]);
    }
    if(!east){
        // Oak dado, ticket notices and ceiling slats in the open waiting room.
        box(-4,.59,.35,6.41,.78,.12,oak);
        for(let i=0;i<16;i++)box(-7.04+i*.409,.62,.42,.041,.71,.04,pine);
        box(-4,1,.42,6.41,.078,.09,pine);
        for(const x of [-5.1,-2.9]){
            box(x,1.95,.378,.83,1.36,.12,jade);
            box(x,1.95,.452,.69,1.21,.038,cream);
            box(x,2.38,.477,.51,.086,.018,0x994736);
            for(let j=0;j<6;j++)box(x-.013,2.19-j*.13,.478,j%3?.52:.42,.039,.017,oak);
        }
        for(let j=0;j<9;j++)box(-4,3.085,.37+j*.18,6.47,.087,.164,j%2?pine:oak);
    }
}

function shed(p,x,w,d,engine,west){
    const {box,rod}=p;
    const h=engine?8:6.4;
    const trim=engine?0x586868:jade;
    const eaves=h-(engine?.18:.24);
    box(x,eaves,d+.49,w,.17,.15,zinc);
    drain(p,x+(west?-1:1)*(w/2-.49),d,eaves);
    box(x,h-1.03,d+.138,w,.18,.31,flint);
    for(const a of [-1,1]){
        const col=x+a*(w*.5-.63);
        box(col,h/2,d+.092,.48,h-.15,.31,0x92533e);
        for(const y of [.54,h-.91])box(col,y,d+.144,.63,.21,.41,flint);
        windowBay(p,x+a*w*.215,h-1.92,d+.163,w*.364,1.19,5,2,trim,[0x53616b,0x313d41,0x686257,0x39474a]);
    }
    if(engine&&west)return; // The stores interior opens onto this bay.
    const y=1.72;
    box(x,y,d+.14,5.89,3.46,.24,ink);
    for(const a of [-1,1]){
        for(let j=0;j<10;j++)box(x+a*(j+.5)*.283,y,d+.289,.267,3.32,.093,j%4?trim:0x486961);
        for(const v of [.24,3.18])box(x+1.43*a,v,d+.376,2.78,.126,.11,pine);
        rod([x+a*.17,.31,d+.38],[x+a*2.75,3.15,d+.38],.123,oak,4);
        box(x+.24*a,1.39,d+.429,.067,.42,.1,brass);
        for(const j of [.47,2.32]){
            p.rod([x+a*j,3.61,d+.24],[x+a*j,3.61,d+.51],.14,iron,8);
            box(x+a*j,3.46,d+.535,.107,.41,.066,coal);
        }
    }
    box(x,3.55,d+.36,7.88,.117,.14,iron);
    box(x,3.85,d+.59,7.8,.13,1.36,zinc);
    for(const k of [-1,1]){
        rod([x+k*3.41,3.03,d],[x+k*3.41,3.79,d+1.18],.079,iron,5);
        lantern(p,x+k*3.42,3.66,d+.389);
    }
}

function signalBox(p){
    const {box,rod}=p;
    // Enclose the operating floor and seat it on brackets, clear of the ladder.
    box(0,7.07,0,6,.81,4.5,oak);
    box(0,8.92,0,6.62,.62,5.14,oak);
    for(const a of [-1,1]){
        windowBay(p,0,8.28,a*2.66,6.39,1.03,9,1,jade,[0x48595e,0x655c4e,light(0x765334)],a);
        for(let i=-3;i<=3;i++)box(a*3.41,8.25,i*.71,.19,1.08,.64,i%3?0x53686b:0x80604e);
        for(const x of [-1.55,.03,2.44])rod([x,6.28,a*2.25],[x,7.43,a*2.83],.138,oak,4);
        for(const z of [-1.74,0,1.74])rod([a*3,6.28,z],[a*3.56,7.43,z],.138,oak,4);
        drain(p,2.53,a*2.25,6.82,a);
        windowBay(p,0,4.17,a*2.409,1.17,1.59,2,3,jade,[0x454e56,0x695044],a);
        box(0,3.29,a*2.44,1.69,.16,.43,flint);
    }
    box(0,5.32,2.482,1.866,.531,.067,jade);
    enamel(p,'POSTE',0,5.32,2.535,.264);
    box(0,1.37,2.38,1.76,2.63,.29,flint);
    box(0,1.34,2.55,1.4,2.56,.15,jade);
    windowBay(p,0,1.91,2.68,1.01,.91,3,2,oak,[0x454a46,0x524c46]);
    box(0,.11,2.67,1.91,.21,.79,flint);
    box(.49,1.15,2.67,.13,.07,.132,brass);
    box(0,2.85,2.68,2.1,.13,.99,zinc);
    lantern(p,1.13,2.68,2.49);
}

function gateHouse(p){
    const {box}=p;
    windowBay(p,1.26,1.45,1.919,.861,1.103,2,3,jade,[0x4c5056,light(0x725435)]);
    windowBay(p,0,1.57,-1.879,2.16,1.28,5,3,jade,[0x4c5056,0x524848],-1);
    for(const a of [-1,1]){
        box(0,2.852,a*2.168,5.12,.109,.13,zinc);
        drain(p,-1.89,a*1.74,2.852,a);
        box(a*2.317,1.58,0,.15,1.31,1.59,flint);
        box(a*2.422,1.58,0,.092,1.188,1.411,0x425560);
        box(a*2.508,1.58,0,.081,1.212,.065,jade);
        box(a*2.508,1.58,0,.081,.062,1.42,jade);
        box(a*2.384,.879,0,.338,.122,1.741,flint);
    }
    box(0,1.054,1.871,1.032,1.591,.07,jade);
    for(const x of [-.224,.224])box(x,.731,1.922,.363,.712,.066,oak);
    windowBay(p,0,1.472,1.937,.822,.576,3,2,cream,[0x4c5056,0x524848]);
    box(.395,1.078,1.966,.089,.074,.139,brass);
    box(-1.216,1.583,1.898,.632,1.069,.188,iron);
    box(-1.216,1.583,2.011,.526,.934,.081,zinc);
    for(let i=0;i<4;i++)box(-1.219,1.36+i*.138,2.066,.42,.062,.048,ink);
}

function pumpTower(p){
    const {post,rod,box}=p;
    // The baked water tank only has a handrail. Seat it on a ring deck.
    post(0,8.49,0,3.581,.107,zinc,18);
    for(let i=0;i<12;i++){
        const a=i*Math.PI/6,x=Math.cos(a),z=Math.sin(a);
        rod([3.5*x,8.53,3.5*z],[2.47*x,7.831,2.47*z],.066,iron,5);
        rod([2.47*x,7.831,2.47*z],[2.47*x,8.53,2.47*z],.092,iron,5);
        rod([3.21*x,8.623,3.21*z],[3.21*x,12.513,3.21*z],.04,zinc,5);
    }
    post(.31,.037,0,.196,8.418,zinc,7);
    for(let i=0;i<8;i++)post(.31,i+1,0,.266,.094,iron,7);
    for(const a of [-1,1]){
        post(.413*a,0,1.931,.048,8.662,iron,6);
        rod([.413*a,8.559,1.931],[.413*a,8.559,3.478],.049,iron,6);
    }
    for(let i=1;i<=23;i++)box(0,i*.36,1.931,.844,.052,.066,iron);
    for(const y of [6.09,7.61,9.91,11.95]){
        box(0,y,3.309,1.027,.1,.116,iron);
        if(y<8){
            for(const a of [-1,1])rod([.477*a,y,3.285],[.477*a,8.51,2.725],.064,iron,5);
        }
    }
    for(const a of [-1,1])post(a*.462,6.09,3.31,.056,6.617,iron,5);
    for(let j=1;j<18;j++)box(0,6.09+j*.36,3.363,.934,.044,.048,iron);
}

// Anchor each batch in plot space, but give it the destruction id of a single
// bay. The glass, shuttering and metalwork then follow the same cut as its wall.
export function dressIndustry(root,board,sites){
    const {id,buildings}=board;
    const anchors=root.children.filter(o=>o.userData.plot);
    for(const site of sites){
        if(site.plot===undefined)continue;
        const [cx,cz,w,d]=buildings[site.plot];
        const u=(site.x-cx)*site.c+(site.z-cz)*site.s;
        const z=(site.z-cz)*site.c-(site.x-cx)*site.s;
        const {kind}=site;
        if(id==='quayside'&&(kind!=='warehouse'||cx>=0))continue;
        const p=parts();
        let near=false;
        if(id==='station'){
            if(kind==='station')stationHouse(p,u>0);
            else if(kind==='shed')shed(p,u,2*site.halfX,d/2,w>20,u<0);
            else if(kind==='tower'&&w===6)signalBox(p);
            else if(kind==='tower'){pumpTower(p);near=true;}
            else if(kind==='house'&&w<6){gateHouse(p);near=true;}
            else if(kind==='house'){cottage(p,site.plot-7,w,d);near=true;}
            else continue;
        }else if(id==='airfield'){
            if(kind==='hall'&&z+site.halfZ>d/2-.05)hangar(p,d/2,w>35);
            else if(kind==='tower')watchOffice(p);
            else if(kind==='shed'&&w>10){workshop(p,u,site.halfX,d/2,site);near=true;}
            else continue;
        }else if(id==='quayside'){
            warehouse(p,site.plot-2,w,d,u);near=true;
        }else continue;
        const y=anchors.find(o=>Math.hypot(o.position.x-cx,o.position.z-cz)<.025)?.position.y??board.terrainHeight(cx,cz);
        const mesh=p.bake((near?'Close · ':'')+'Joinery · '+kind);
        mesh.position.set(cx,y,cz);
        mesh.rotation.y=-site.angle;
        mesh.userData.siteId=site.id;
        mesh.userData.fineDetail=near;
        mesh.castShadow=!near;
        root.add(mesh);
    }
}

function cottage(p,index,w,d){
    const {box,rod,post,face}=p;
    // Match hamlet.py's half-timber and limewashed cottages.
    const framed=index%3===0,h=framed?3.45:3.92;
    const hue=[0x335657,0x3c5c51,0x834039,0x405364][index%4];
    for(const a of [-1,1]){
        const t=d*.5;
        const z=offset=>(t+offset)*a;
        const frame=index%2?flint:cream;
        box(0,h-.19,z(.28),w+.59,.123,.136,zinc);
        drain(p,w*.5-.471,z(0),h-.19,a);
        for(const x of [-w*.34,w*.33]){
            windowBay(p,x,1.82,z(.137),.804,1.05,2,3,frame,[0x4d5258,0x604338,0x453d37],a);
            for(const k of [-1,1]){
                const l=x+.677*k;
                box(l,1.82,z(.19),.375,1.19,.085,hue);
                for(let i=0;i<5;i++)box(l,1.46+i*.186,z(.249),.324,.049,.046,0x363b37);
                for(const y of [1.33,2.32])box(l,y,z(.235),.372,.067,.061,oak);
            }
            box(x,1.21,z(.27),1.28,.11,.32,flint);
            if(framed)box(x,2.51,z(.146),1.862,.16,.23,pine);
            else{
                // Shallow segmental arch made from seven projecting voussoirs.
                for(let j=-3;j<=3;j++){
                    const b=j*.153;
                    box(x+1.434*Math.sin(b),1.232+1.434*Math.cos(b),z(.117),
                        .211,j===0?.307:.219,.22,j===0?cream:j%2?flint:0xc3b196,0,-b);
                }
            }
            if((x<0)===(index%2===0))continue;
            box(x,1.31,z(.396),1.05,.215,.252,0x994733);
            box(x,1.39,z(.396),1.124,.053,.295,0xaf6146);
            for(let i=0;i<10;i++){
                const xx=x-.47+.103*i,b=1.57+.053*Math.sin(8*i);
                face([[xx-.105,1.398,z(.386)],[xx-.04,b+.042,z(.449)],
                    [xx+.123,1.421,z(.498)]],i%2?0x637538:0x425e3a);
                post(xx,b-.063,z(.434),.061,.087,i%3?0xd75348:0xf9ce9e,5,.092);
            }
        }
        // Board-and-batten door under a little gabled porch with side brackets.
        box(0,1.17,z(.17),1.22,2.06,.07,oak);
        for(let i=-3;i<=3;i++)box(i*.154,1.17,z(.228),.145,2.01,.064,i%2?hue:hue+0x080808);
        windowBay(p,0,1.736,z(.282),.804,.624,3,2,oak,[0x433d40,0x604540],a);
        for(const y of [.45,1.19])box(0,y,z(.265),1.14,.1,.066,pine);
        box(.406,1.012,z(.327),.11,.172,.089,brass);
        for(const k of [-1,1]){
            box(.65*k,1.22,z(.14),.153,2.14,.31,pine);
            const x=.884*k;
            rod([x,1.64,z(.024)],[x,2.332,z(.863)],.074,oak,4);
            box(x,2.322,z(.509),.125,.139,1.07,oak);
            for(let j=0;j<4;j++){
                const b=(j+.5)*.277;
                box(k*b,2.84-.463*b,z(.56),.333,.092,1.205,j%2?0x4b5765:0x546474,0,-k*.439);
            }
            box(k*.535,2.546,z(1.11),1.239,.114,.094,pine,0,-k*.439);
        }
        face([[-.983,2.36,z(.998)],[.983,2.36,z(.998)],[0,2.8,z(.998)]],hue);
        box(0,2.34,z(1.092),2.07,.116,.134,pine);
        // Firewood and a letterbox alternate along the row.
        if((index+a)%3===0){
            for(let i=0;i<3;i++)for(let j=0;j<4-i;j++){
                const x=w*.317+(j-1.5+i*.5)*.212;
                const t=.47+.12*Math.sin(index+4*i+j);
                rod([x,.132+i*.179,z(.041)],[x,.132+i*.179,z(t)],.106,oak,7);
                rod([x,.132+i*.179,z(t)],[x,.132+i*.179,z(t+.014)],.092,pine,7);
            }
        }else{
            box(1.274,1.312,z(.138),.329,.482,.253,0x842f2b);
            box(1.274,1.572,z(.153),.404,.078,.311,iron);
            box(1.274,1.451,z(.277),.232,.047,.018,coal);
            box(1.274,1.289,z(.277),.178,.071,.018,cream);
        }
        box(-1.273,2.28,z(.206),.084,.068,.475,iron);
        lantern(p,-1.273,2.264,z(.398));
        if(index%4===0)continue;
        const x=(index%2===0?.199:.045)*w,y=h+.39;
        // Pitched dormer cheeks intersect the existing tile slope.
        box(x,y+.422,z(-.96),1.33,1.18,1.42,cream);
        windowBay(p,x,y+.392,z(-.213),.747,.743,2,2,hue,[0x465362,0x443f42],a);
        box(x,y-.079,z(-.161),1.17,.092,.32,flint);
        const crown=y+.962;
        face([[x-.658,crown,z(-.218)],[x+.658,crown,z(-.218)],[x,crown+.48,z(-.218)]],hue);
        for(const k of [-1,1]){
            box(x+k*.42,crown+.199,z(-1),1.064,.12,1.97,framed?0x4d5260:0x883928,0,-k*.636);
            box(x+k*.424,crown+.142,z(-.03),1.064,.119,.086,oak,0,-k*.636);
        }
        box(x,crown+.531,z(-1),.132,.114,2.02,zinc);
    }
}

const beacon=light(0xee542e),nightGlass=[0x374e5c,0x516877,light(0x637777),0x445461];
const yellow=0xf0b643;

function hangar(p,d,arched){
    const {box,rod,post}=p;
    // The two original hangars have different roof lines. The portal and
    // travelling hoist belong to the southernmost cross section only.
    const z=d+.61,edge=arched?6.9:5.96;
    const top=x=>arched?9.64-.019*x*x:8.13-.204*Math.abs(x);
    box(0,5.26,z,23.81,.29,.39,zinc);
    for(const a of [-1,1]){
        const x=10.32*a;
        for(const y of [.32,2.51,4.92])box(x,y,z,2.91,.133,.16,iron);
        for(const y of [1.43,3.74])box(x,y,z,3.38,.135,.11,iron,0,a*(y>2?.694:-.694));
        box(9.08*a,2.67,z+.08,.218,5.12,.17,yellow);
        for(let j=0;j<10;j++)box(9.08*a,.37+j*.502,z+.18,.217,.241,.067,coal);
        box(x,2.21,z+.19,1.671,1.017,.1,ink);
        enamel(p,arched?'01':'02',x,2.21,z+.259,.68,light(0xb39357));
        box(x,5.39,z+.19,.94,.12,.31,coal);
        box(x,5.31,z+.21,.79,.071,.293,light(0xffde9b));
        post(x,5.429,z+.19,.126,.277,beacon,8);
        // X-braced steelwork follows the J arch or the T2 gable above.
        for(let i=0;i<6;i++){
            const x0=a*i*1.62,x1=x0+a*1.62;
            const y=top(x0),h=top(x1);
            rod([x0,y,d+.249],[x1,h,d+.249],.109,zinc,5);
            rod([x0,y,d+.249],[x1,edge,d+.249],.056,zinc,5);
            box(x1,(edge+h)*.5,d+.238,.107,h-edge,.203,zinc);
        }
        if(arched)windowBay(p,a*5.21,5.925,z,9.57,.807,12,1,iron,nightGlass);
        box(a*4.872,edge,d+.247,9.83,.14,.17,zinc);
        for(let j=0;j<3;j++){
            const x=a*(1.47+j*3.053);
            box(x,3.934,d-3.65,3.06,.051,.063,iron);
            for(const b of [-1,1])box(x+b*.79,3.934,d-3.65,.046,1.183,.092,iron);
            box(x,4.77,d-1.721,.098,.168,4.07,iron);
        }
    }
    // Hooded ridge vent behind a wheel of cast-iron stays.
    const y=arched?8.07:6.94,r=arched?.91:.738;
    rod([0,y,d],[0,y,d+.338],r,zinc,20);
    rod([0,y,d+.331],[0,y,d+.367],r*.845,ink,20);
    for(let j=-2;j<=2;j++)box(0,y+j*.255*r,d+.406,(1.45-.084*j*j)*r,.097,.084,0x7a8b8f);
    rod([0,y,d+.41],[0,y,d+.483],.125,beacon,10);
    // Suspended trolley, pulley block, chain and empty hook.
    const cx=arched?1.62:-1.14,t=d-1.04;
    box(0,4.623,t,18.77,.208,.29,iron);
    for(const h of [4.493,4.754])box(0,h,t,18.77,.069,.482,yellow);
    for(const k of [-1,1]){
        rod([cx+k*.38,4.446,t-.26],[cx+k*.38,4.446,t+.26],.174,coal,9);
        post(cx+k*.173,2.39,t,.026,1.88,zinc);
        rod([cx+k*.173,2.37,t-.11],[cx+k*.173,2.37,t+.11],.174,yellow,8);
    }
    box(cx,4.216,t,1.28,.386,.54,yellow);
    box(cx,2.265,t,.424,.307,.28,iron);
    post(cx,1.86,t,.053,.388,iron);
    rod([cx,1.86,t],[cx+.218,1.808,t],.047,iron);
    rod([cx+.218,1.808,t],[cx+.284,1.999,t],.045,iron,6,.016);
    // Tyres on a two-level rack and a striped inspection threshold.
    const left=arched?4.68:-4.68;
    for(const k of [-1,1])post(left+1.08*k,0,d-1.6,.052,2.579,iron,5);
    for(let j=0;j<2;j++){
        const y=.328+j*1.057;
        box(left,y,d-1.6,2.29,.13,.771,zinc);
        for(const k of [-1,1]){
            const x=left+k*.499;
            rod([x,y+.538,d-1.87],[x,y+.538,d-1.352],.476,coal,12);
            rod([x,y+.538,d-1.357],[x,y+.538,d-1.321],.279,zinc,10);
            rod([x,y+.538,d-1.326],[x,y+.538,d-1.303],.176,ink,8);
        }
    }
    for(let i=-8;i<=8;i++)box(i, .067,z+.111,.58,.027,.22,yellow,-.48);
}

function watchOffice(p){
    const {box,rod,post}=p;
    for(const a of [-1,1]){
        for(const x of [-2.6,0,2.6]){
            windowBay(p,x,4.57,3.954*a,1.45,1.55,3,2,0x84908e,nightGlass,a);
            box(x,3.673,3.925*a,1.874,.132,.432,zinc);
            box(x,5.477,3.936*a,1.738,.104,.489,zinc);
        }
        for(let i=-3;i<=3;i++){
            const x=i*1.29;
            box(x,6.411,3.86*a,.137,.97,.113,iron);
            rod([x,6.18,3.78*a],[x,7,a>0?4.72:-4.18],.082,iron,4);
        }
        // Central transom behind the gallery rail, silhouettes at lit desks.
        box(0,8.911,3.338*a,7.91,.095,.134,cream);
        for(const x of [-2.9,-1,1,2.9]){
            box(x,8.5,3.245*a,1.754,.72,.047,x===1?light(0x92623d):0x3b4d52);
            box(x,8.357,3.29*a,.68,.46,.041,ink);
            box(x,8.912,3.331*a,.077,1.971,.097,cream);
        }
        drain(p,4.18,3.75*a,6.84,a);
        box(0,3.2,3.852*a,9.12,.134,.23,iron);
    }
    box(-2.65,2.794,4.27,2.046,.142,1.16,zinc);
    windowBay(p,-2.65,1.777,3.981,1.109,.77,3,2,iron,nightGlass);
    box(-2.096,1.089,4.012,.076,.382,.074,brass);
    for(const x of [-3.479,-1.821])box(x,1.438,3.91,.118,2.626,.261,zinc);
    for(const y of [1.73,2.583])box(.32,y,3.982,3.77,.048,.037,brass);
    // Exterior switch cabinet, numbered dials and conduit runs.
    box(3.023,1.765,3.934,1.12,1.688,.418,iron);
    box(3.023,1.765,4.159,.955,1.52,.073,zinc);
    for(const k of [-1,1]){
        const x=3.027+k*.233;
        rod([x,2.114,4.152],[x,2.114,4.221],.141,cream,9);
        rod([x,2.114,4.223],[x+.072,2.188,4.223],.02,ink,4);
        post(x,.465,3.889,.054,.507,zinc,7);
        post(x,2.549,3.883,.056,1.166,iron,6);
        for(let j=0;j<4;j++)box(x,1.266+j*.11,4.21,.32,.047,.05,ink);
    }
    post(-2.67,10.227,1.89,.163,.48,iron);
    post(-2.67,10.693,1.89,.134,.313,beacon,10);
    post(-2.67,10.993,1.89,.17,.063,iron);
    for(const k of [-1,1]){
        rod([3,13.238,-1.8],[3+1.12*k,10.236,-1.8],.024,zinc,4);
        box(3,12.5+.49*k,-1.8,1.377,.046,.047,iron);
    }
}

function workshop(p,u,r,d,site){
    // Set each window upright, with wedge-shaped side cheeks filling the
    // gap between the vertical mullions and the curved Nissen hut roof.
    const side=site.z<0?1:-1;
    const z=t=>side*(d+t);
    const count=Math.max(1,Math.floor(r/3));
    for(let j=0;j<count;j++){
        const x=u+2*r*((j+.5)/count-.5);
        windowBay(p,x,1.851,z(.073),2.152,1.257,4,2,zinc,
            (j+site.plot)%2===0?nightGlass:[0x3f505d,light(0x96704a),light(0x745436)],side);
        p.box(x,2.555,z(-.358),2.55,.14,1.452,zinc);
        p.box(x,1.132,z(.037),2.456,.133,.508,zinc);
        for(const a of [-1,1])p.box(x+a*1.167,1.819,z(-.452),.133,1.46,1.251,iron);
    }
    const x=u+(u>0?1:-1)*(r-.544);
    p.post(x,d-.063,0,.18,1.416,zinc,7);
    p.post(x,d+1.33,0,.318,.138,zinc,7,.211);
    p.post(x,d+1.463,0,.114,.165,iron);
    p.post(x,d+1.62,0,.361,.154,zinc,7,.087);
    p.box(x,1.021,z(.189),.728,1.336,.352,iron);
    for(let i=0;i<6;i++)p.box(x,.754+i*.117,z(.384),.568,.055,.061,zinc);
}


// Tiny baked lettering in the original GLB lost strokes to position
// quantisation. Keep these letters in local metre coordinates up to upload.
const strokes={
    A:['003660','1353'],D:['00064665614000'],E:['66060060','0353'],
    G:['65561605011050616333'],O:['165665615010010516'],P:['00065665645303'],
    R:['00065665645303','3360'],S:['660603636000'],T:['0666','3630'],
    U:['060110506166'],V:['063066'],0:['165665615010010516'],
    1:['143630','1050'],2:['0516566563030060']
};
function enamel(p,text,x,y,z,h,tint=cream){
    for(const [i,letter] of Array.from(text).entries())for(const s of strokes[letter]??[]){
        const xx=x+(i-text.length*.5+.5)*h;
        const point=n=>[xx+(Number(s[n])-3)*.119*h,y+(Number(s[n+1])-3)*h/6,z];
        for(let k=2;k<s.length;k+=2){
            const [a,b]=point(k-2),[c,d]=point(k);
            p.box((a+c)*.5,(b+d)*.5,z,Math.hypot(c-a,d-b)+h*.102,h*.126,.019,tint,0,Math.atan2(d-b,c-a));
        }
    }
}


// Match the masonry openings and broken parapet profiles of depot() in
// quayside_architecture.py. Leave the top course and the bombed-out bay open.
function warehouse(p,index,w,d,u){
    const {box,rod,face}=p;
    const h=[12,14.2,12.9,9.8][index],z=d/2;
    const n=Math.round(w/2.7),bay=w/n;
    const profile=index%2?[1,1,.71,.66]:[.93,.78,.52,.31];
    for(let i=0;i<n;i++){
        const x=(i+.5)*bay-w*.5;
        if((x<0)!==(u<0)||index===2&&x>-.28*w&&x<.03*w)continue;
        const t=(i+.5)/n*3,j=Math.floor(t);
        const height=(profile[j]+(profile[j+1]-profile[j])*(t-j))*h-.34;
        const r=bay*.229;
        for(let y=.86,l=0;y+1.76<height;y+=3.15,l++){
            const age=(i*13+index*31+l*7)%11;
            if(age===0||age===10)continue;
            for(const k of [-1,1])box(x+k*r,y+.76,-z-.187,.081,1.56,.117,oak);
            box(x,y+.84,-z-.171,2*r,.049,.09,iron,0,age===3?.162:0);
            if(age===3)continue;
            box(x,y+.76,-z-.211,.046,1.56,.08,iron);
            for(const k of [-1,1]){
                const left=x+(k===1?0:-r),right=left+r,b=-z-.145;
                if(age<5){
                    face([[left,y+1.57,b],[right,y+1.57,b],[left+.13*age,y+.947,b]],0x829095);
                    if(k===1)continue;
                }else{
                    face([[left,y+1.56,b],[right,y+1.56,b],[right,y+.84,b],[left,y+.84,b]],
                        age%2?0x606d76:0x485560);
                    face([[right,y+1.55,b-.01],[left,y+1.55,b-.01],[left,y+.98,b-.01]],0x86949a);
                }
                if(age!==7)face([[left,y,b],[right,y,b],[right,y+.818,b],[left,y+.818,b]],0x39424a);
            }
            if(age===7||age===2)for(const k of [-1,1]){
                box(x,y+.72+k*.288,-z-.356,r*2.65,.157,.109,k===1?pine:oak,0,k*.31);
            }
        }
        if(i===0||i===n-1)drain(p,x+(i===0?-.39:.39)*bay,-z-.246,height,-1);
    }
    // Hinged loading gantries over the street-facing arches.
    const step=w/4;
    for(let i=u<0?0:2;i<(u<0?2:4);i++){
        const x=-w/2+i*step;
        if(i===3&&index!==1)continue;
        for(let j=0;j<3;j++)box(x,1.91+j*.719,z+.419,1.067,.111,.159,flint);
        box(x,3.782,z+.281,1.239,.243,.719,cream);
        if(i>1&&index!==1)continue;
        const mid=x+step*.5,y=3.75+step*.5+.639;
        box(mid,y,z+.69,step*.664,.202,1.354,zinc);
        for(const k of [-1,1]){
            const a=mid+step*.267*k;
            rod([a,y-.49,z+.281],[a,y-.09,z+1.196],.087,iron,4);
            box(a,y+.548,z+1.206,.081,1.04,.084,iron);
            box(a,y+.548,z+.643,.081,1.04,.084,iron);
            rod([a,y+1.035,z+.546],[a,y+1.035,z+1.247],.047,iron);
        }
        for(const v of [.61,1.036])box(mid,y+v,z+1.213,step*.556,.071,.071,iron);
        if(i%2===0){
            const a=mid-.257;
            box(a,y+1.725,z+.96,.189,.204,2.41,oak);
            box(a,y+1.195,z+.29,.179,2.469,.183,oak);
            box(a,y+2.348,z+.317,step*.475,.127,.127,iron);
            rod([a,y+2.374,z+.23],[a,y+1.79,z+1.95],.046,zinc,5);
            rod([a-.117,y+1.577,z+1.997],[a+.117,y+1.577,z+1.997],.168,iron,9);
            p.post(a,y-.55,z+1.966,.029,2.117,oak,5);
            lantern(p,a,y-.489,z+1.966);
        }else{
            const r=step*.243;
            box(mid,y+.16,z+.424,r*2,.16,.24,flint);
            for(const k of [-1,1]){
                box(mid+r*k,y+.96,z+.491,.102,1.53,.082,oak);
                box(mid+r*k*.51,y+.993,z+.491,r,.107,.082,oak);
            }
        }
    }
}
