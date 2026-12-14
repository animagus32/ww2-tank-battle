import {parts,light} from './orchard-scenery-parts.mjs';

// Dimensions and window centres follow town.py. Keep each plot in its original
// local frame, including the slight rotations and buried plinths in the GLB.
const ink=0x29272a,oak=0x52382b,walnut=0x372921,brass=0xc29955,linen=0xefe0b9,
    chalk=0xd4c1a1,flint=0x897968,slate=0x44444b,lead=0x575b59,iron=0x303337;
const pair=[-1,1];
const trades=new Map([
    [3,'EPICERIE'],[4,'CAFE'],[5,'AUBERGE'],[6,'VINS'],[7,'FLEURS'],[8,'POSTE'],
    [9,'BOULANGERIE'],[10,'CAFE'],[11,'HOTEL'],[13,'LAITERIE'],[16,'PRESSOIR'],[21,'HOTEL']
]);
const paints=[0x3e6563,0x5e6851,0x405773,0x884335,0x436352];
const seed=i=>.5+.5*Math.sin(i*154.33+28.45);

// Axis-aligned in the joiner's frame. x is right as seen from the street,
// y is above the sill line of the building and z projects out of the wall.
function wall(p,x,z,a=0){
    const c=Math.cos(a),s=Math.sin(a);
    const at=([u,y,v])=>[x+u*c-v*s,y,z+u*s+v*c];
    const box=(u,y,v,w,h,d,tint,yaw=0,roll=0)=>p.box(...at([u,y,v]),w,h,d,tint,yaw+a,roll);
    const face=(q,tint)=>p.face(q.map(at),tint);
    const rod=(from,to,r,tint,n,end)=>p.rod(at(from),at(to),r,tint,n,end);
    function panel(u,y,v,w,h,tint){
        face([[u-w/2,y-h/2,v],[u+w/2,y-h/2,v],[u+w/2,y+h/2,v],[u-w/2,y+h/2,v]],tint);
    }
    function line(u,y,r,t,v,thick,tint){
        const angle=Math.atan2(t-y,r-u);
        const i=thick*.5*Math.sin(angle),j=thick*.5*Math.cos(angle);
        face([[u+i,y-j,v],[r+i,t-j,v],[r-i,t+j,v],[u-i,y+j,v]],tint);
    }
    return {box,face,rod,panel,line};
}

// Hand-painted capitals built of small polygons so signs shear and split with
// their supporting boards. Each digit pair is a point on a 4 x 6 lettering grid.
const letters={
    A:'002640 1232',B:'00063645443303 3342413000',C:'4536160501103041',D:'00062645413000',
    E:'46060040 0333',F:'000646 0333',G:'45361605011030414323',H:'0006 4046 0343',I:'0646 002040 2026',
    L:'060040',M:'0006234640',N:'00064046',O:'103041453616050110',P:'00063645443303',
    R:'00063645443303 2340',S:'453616050413334241301001',T:'0646 2620',U:'060110304146',V:'062046'
};
function title(f,text,y,v,h,tint=linen){
    const unit=h/6;
    for(let j=0;j<text.length;j++){
        const x=((j-(text.length-1)*.5)*7.3-2)*unit;
        for(const stroke of letters[text[j]].split(' ')){
            for(let i=2;i<stroke.length;i+=2){
                f.line(x+stroke[i-2]*unit,y+(stroke[i-1]-3)*unit,
                    x+stroke[i]*unit,y+(stroke[i+1]-3)*unit,v,unit*1.03,tint);
            }
        }
    }
}

// Clusters are small folded leaves, not crossed billboard sprites.
function foliage(f,x,y,z,size,id,flowers=false){
    for(let i=0;i<13;i++){
        const a=i*2.4+id,r=size*Math.sqrt((i+1)/13);
        const u=x+r*Math.cos(a),v=z+.53*r*Math.sin(a);
        const h=y+size*(.19+.75*seed(id+i));
        const w=size*(.23+.24*seed(id+i*6));
        const tone=[0x3c5638,0x58703b,0x6e7a39,0x829144][i%4];
        f.face([[u-w,h,v],[u,h-w*.64,v+w],[u+w,h+w*.2,v],[u,h+w*.47,v-w*.28]],tone);
        f.face([[u-w,h,v],[u+w,h+w*.2,v],[u-.2*w,h+w,v-.6*w]],0x495f32);
        if(flowers&&i%3===1){
            const g=.63*w;
            f.face([[u-g,h+g,v],[u,h,v+g],[u+g,h+g,v],[u,h+g*2,v]],i%2?0xb9322e:0xe88551);
        }
    }
}
function windowBay(f,x,y,tint,id,flowers){
    const {box,panel,face,line}=f;
    // Deep, dark reveals and two slightly different reflections behind the rails.
    box(x,y,.106,1.06,1.26,.086,walnut);
    for(const k of pair){
        const u=x+.217*k;
        panel(u,y,.155,.406,1.105,id%6?0x354654:0xb48852);
        face([[u-.203,y+.523,.157],[u+.203,y+.523,.157],[u+.203,y+.13-.09*k,.157],[u-.203,y-.105-.09*k,.157]],id%6?0x617581:0xd7ad78);
        if(id%4!==1){
            const i=x+k*.416;
            face([[i,y+.48,.16],[i-.24*k,y+.48,.16],[i-.068*k,y-.08,.16],[i-.153*k,y-.534,.16],[i,y-.534,.16]],id%2?0xb4a488:0x8a714f);
        }
        box(x+k*.49,y,.17,.09,1.21,.102,tint);
        box(x,y+k*.553,.17,.95,.072,.076,tint);
        panel(x,y+k*.185,.175,.846,.037,chalk);
        // A hinge, two rails, plank seams and a skew iron strap on each shutter.
        const u0=x+k*.753;
        box(u0,y,.094,.396,1.177,.095,tint);
        for(const n of pair){
            panel(u0+n*.067,y,.146,.014,1.145,0x33352f);
            box(u0,y+n*.392,.153,.386,.071,.038,walnut);
            panel(u0-k*.118,y+n*.393,.175,.11,.032,brass);
        }
        line(u0-k*.144,y-.36,u0+k*.144,y+.35,.15,.059,walnut);
    }
    box(x,y,.187,.053,1.09,.059,linen);
    box(x,y+.663,.104,1.23,.127,.242,chalk);
    box(x,y-.637,.108,1.27,.103,.358,flint);
    if(!flowers)return;
    box(x,y-.55,.33,.965,.184,.295,oak);
    box(x,y-.474,.34,1.02,.055,.32,0xa56846);
    for(const k of pair)box(x+k*.351,y-.56,.34,.052,.178,.301,iron);
    for(let i=-1;i<=1;i++)foliage(f,x+.314*i,y-.47,.36,.205,id+7*i,true);
}

function door(f,z,tone){
    const {box,panel,rod}=f;
    box(0,1.078,z,1.071,1.67,.11,tone);
    for(const k of pair){
        for(const j of [0,1]){
            panel(k*.237,.657+j*.81,z+.058,.397,.677,walnut);
            box(k*.237,.655+j*.81,z+.071,.324,.589,.047,tone);
        }
        box(.523*k,1.234,z+.024,.087,1.976,.1,oak);
        panel(.26*k,2.078,z+.013,.465,.26,0x4d6271);
    }
    box(0,1.924,z+.04,1.12,.06,.07,brass);
    box(.395,1.13,z+.079,.085,.229,.042,iron);
    rod([.395,1.14,z+.089],[.395,1.14,z+.175],.048,brass,8);
    box(0,1.498,z+.067,.3,.051,.081,brass);
}

function lamp(f,x,y,z){
    f.box(x,y+.39,z+.183,.068,.069,.434,iron);
    f.rod([x,y+.13,z],[x,y+.36,z+.31],.026,iron,4);
    f.rod([x,y-.23,z+.35],[x,y+.116,z+.35],.116,light(0xfec36e),6,.173);
    f.rod([x,y+.1,z+.35],[x,y+.345,z+.35],.219,iron,6,.037);
    f.rod([x,y-.29,z+.35],[x,y-.23,z+.35],.051,brass,6,.156);
    for(const sign of pair)f.rod([x+sign*.086,y-.23,z+.426],[x+sign*.136,y+.113,z+.456],.016,iron,4);
}

function storefront(f,name,half,tint){
    const {box,panel,rod,face}=f;
    const bar=half-.31,awning=bar-.088;
    const canopy=name==='BOULANGERIE'||name==='AUBERGE'||name==='HOTEL'&&half<4.2?0x304968:
        half<4?0x345845:0x8c3328;
    // Projecting fascia covers the old coplanar sign and glazing.
    box(0,2.813,.217,bar*2,.521,.113,tint);
    for(const a of pair){
        box(0,2.816+a*.244,.286,bar*2+.09,.048,.084,brass);
        const len=bar-.67-name.length*.158;
        panel(a*(bar-.43-len*.5),2.805,.286,len,.024,brass);
        rod([a*(bar-.246),2.81,.282],[a*(bar-.246),2.81,.315],.09,brass,8);
        box(a*(bar-.081),1.38,.17,.172,2.49,.224,tint);
        box(a*(bar-.081),.356,.182,.236,.452,.26,walnut);
        // Real display shelves with backboard, wares and glazed transoms.
        const x=half*.54*a,w=half*.56;
        box(x,1.35,.197,w+.23,1.64,.064,tint);
        panel(x,1.407,.234,w-.024,1.399,0x25262a);
        panel(x,1.91,.239,w-.085,.292,0x48545a);
        for(const y of [.758,1.202]){
            box(x,y,.285,w,.059,.217,oak);
            for(let i=-2;i<=2;i++){
                const u=x+w*.187*i,h=y+.031;
                if(['VINS','AUBERGE','HOTEL','CAFE'].includes(name)){
                    const shade=i%2?0x506636:0x874632;
                    rod([u,h,.298],[u,h+.197,.298],.075,shade,6,.065);
                    rod([u,h+.197,.298],[u,h+.282,.298],.065,shade,6,.028);
                    panel(u,h+.1,.38,.091,.077,linen);
                }else if(name==='BOULANGERIE'){
                    rod([u-.108,h+.05,.29],[u+.108,h+.118,.29],.079,0xc4823f,7,.064);
                    for(const v of [-1,0,1])f.line(u+v*.06-.02,h+.11+v*.02,u+v*.06+.016,h+.079+v*.02,.377,.02,linen);
                }else{
                    box(u,h+.117,.283,.18,.234,.136,i%2?0xbc8050:0x65736a);
                    panel(u,h+.118,.356,.128,.084,linen);
                }
            }
        }
        for(const k of [-.5,-.3,-.1,.1,.3,.5])box(x+k*w,1.421,.414,.041,1.455,.046,chalk);
        for(const y of [.663,1.738,2.12])box(x,y,.391,w+.09,.076,.1,chalk);
        for(let i=0;i<3;i++)panel(x+w*.319*(i-1),.348,.192,w*.28,.268,tint);
        rod([a*(awning-.216),1.84,.168],[a*(awning-.216),2.128,1.092],.029,iron,6);
        // Scalloped canvas along the valance with sewn edge.
        if(a===1)for(let j=0;j<7;j++){
            const u=-awning+2*awning*(j+.5)/7,r=awning/7;
            face([[u-r,2.086,1.113],[u-r*.73,1.972,1.119],[u,1.929,1.122],[u+r*.73,1.972,1.119],
                [u+r,2.086,1.113],[u+r,2.218,1.113],[u-r,2.218,1.113]],j%2?linen:canopy);
        }
    }
    title(f,name,2.804,.29,.259);
    door(f,.175,tint);
    lamp(f,-.851,1.66,.225);
}

function cider(f){
    // West end of the orchard lane. A dormer over the press and a blade sign
    // with a carved apple can also be seen when driving back from the church.
    const {box,rod,panel,face}=f;
    box(0,2.98,.271,5.43,.674,.13,0x264e43);
    for(const k of pair){
        box(0,2.98+k*.313,.346,5.51,.066,.064,brass);
        box(k*2.658,1.348,.297,.125,2.68,.136,0x4d3c2a);
        rod([k*2.47,1.85,.29],[k*2.47,2.332,1.31],.032,iron,5);
        panel(k*1.948,2.981,.342,.516,.034,brass);
        rod([k*2.395,2.96,.338],[k*2.395,2.96,.381],.138,0xc2472c,9);
        face([[k*2.395,3.074,.371],[k*2.306,3.189,.371],[k*2.248,3.151,.371]],0x98a957);
    }
    title(f,'CIDRERIE',2.965,.35,.299);
    const u=3.033;
    box(u,2.935,.808,.1,.088,1.67,iron);
    rod([u,2.41,0],[u,2.932,.696],.044,iron,5);
    for(const j of [.76,1.4])box(u,2.732,j,.047,.4,.053,iron);
    rod([u-.087,2.196,1.087],[u+.087,2.196,1.087],.508,brass,12);
    for(const k of pair){
        rod([u+k*.09,2.196,1.087],[u+k*.111,2.196,1.087],.444,0x234038,12);
        for(const j of pair)rod([u+k*.114,2.13,1.087+j*.095],[u+k*.134,2.13,1.087+j*.095],.17,0xb73923,9);
        rod([u+k*.12,2.28,1.087],[u+k*.12,2.442,1.028],.025,oak,5);
        face([[u+k*.135,2.325,1.089],[u+k*.135,2.502,1.296],[u+k*.135,2.36,1.287]],0x91ad56);
    }
    lamp(f,2.683,1.97,.461);
    for(const k of pair){
        const x=2.042*k;
        box(x,1.666,.165,.99,1.164,.098,walnut);
        for(const j of pair){
            panel(x+.202*j,1.624,.217,.36,.949,0x495652);
            panel(x+.202*j,1.881,.221,.361,.414,0x8c7356);
            box(x+.202*j,1.599,.237,.365,.053,.062,chalk);
        }
        box(x,1.628,.229,.051,1.031,.055,chalk);
        box(x,1.083,.267,1.092,.089,.312,oak);
    }
    door(f,.122,0x344944);
}

export function dressTown(root,board,sites){
    const plots=root.children.filter(o=>o.userData.plot);
    const materials=new Map();
    function mount(p,site,base,name,near=false){
        const mesh=p.bake((near?'Close · ':'')+name);
        const key=!!mesh.geometry.attributes.illuminated;
        if(materials.has(key))mesh.material=materials.get(key);
        else materials.set(key,mesh.material);
        mesh.position.set(site.x,base,site.z);
        mesh.rotation.y=-site.angle;
        mesh.userData.siteId=site.id;
        if(near){mesh.castShadow=false;mesh.userData.fineDetail=true;}
        root.add(mesh);
    }
    for(const site of sites){
        if(!['house','hall','church'].includes(site.kind))continue;
        const {x,z,halfX:r,halfZ:d,plot}=site;
        const base=plots.find(o=>Math.hypot(o.position.x-x,o.position.z-z)<.02)?.position.y??board.terrainHeight(x,z)-.07;
        const building=parts(),detail=parts();
        if(site.kind==='church'){
            parish(building,detail);
        }else{
            const hall=site.kind==='hall',height=hall?6.2:r>4.2?5.6:r>4?5.5:r>3.5?3.8:3.6;
            const shop=trades.get(plot),tint=hall?0x405766:paints[(plot*3+1)%paints.length];
            for(const k of pair){
                const front=k===1,store=front&&shop,press=!front&&x===-56;
                const f=wall(detail,0,d*k,front?0:Math.PI);
                if(store)storefront(f,shop,r,tint);
                else if(press)cider(f);
                else if(!hall)door(f,.122,tint);
                const y=hall?1.88:height>5?1.68:1.76;
                for(const sign of pair){
                    if(!store&&!press)windowBay(f,r*.62*sign,y,tint,plot+sign+6,!hall&&sign===k);
                }
                if(height>5)for(let i=-1;i<=1;i++)
                    windowBay(f,r*.62*i,hall?4.48:4.22,tint,plot+i+2,!hall&&front&&(plot+i)%2===0);
                const end=wall(detail,k*r,0,-k*Math.PI/2);
                windowBay(end,0,y,tint,plot+7,!hall&&k===1);
                if(height>5)windowBay(end,0,hall?4.48:4.22,tint,plot+4,false);
            }
            framing(building,detail,site,height,tint);
        }
        mount(building,site,base,'Normandy · '+site.kind);
        mount(detail,site,base,'Joinery',true);
    }
}

// Rainwater goods and the edges of the roof are geometric, so their outline
// stays legible at street level even under the overhang.
function framing(p,q,site,h,tint){
    const {halfX:r,halfZ:d,plot:id,kind}=site;
    const hall=kind==='hall',pitch=hall?.68:.72,peak=h+pitch*d;
    const clay=r===3.4||[5,9,11].includes(id),roof=clay?0x854535:slate;
    const timber=[4,6,7,10,13,16,21].includes(id);
    const pipes=hall?0x56756d:lead;
    // Interlocking ridge and darker joints, capped pots and flashing.
    p.rod([-r-.41,peak+.167,0],[r+.41,peak+.167,0],.158,roof,8);
    const count=Math.ceil(r*3.9);
    for(let i=0;i<=count;i++){
        const x=(r+.372)*(2*i/count-1);
        q.rod([x-.029,peak+.167,0],[x+.029,peak+.167,0],.174,clay?0xad6a4c:0x565961,7);
    }
    if(!hall){
        const top=h+.64*d+1.35,cx=-r*.56;
        q.box(cx,top-.043,-.42,.803,.077,.803,0x573731);
        for(const k of pair){
            q.post(cx+k*.163,top+.59,-.42,.129,.073,0x984932,8);
            q.post(cx+k*.163,top+.664,-.42,.094,.009,ink,8);
            q.box(cx+k*.423,peak+.13-.42*pitch,-.42,.105,.078,1.08,lead,Math.PI*.5,.624);
        }
    }
    for(const k of pair){
        const f=wall(p,0,d*k,k>0?0:Math.PI),g=wall(q,0,d*k,k>0?0:Math.PI);
        const he=h-.44*pitch;
        f.rod([-r-.368,he,.476],[r+.368,he,.476],.094,pipes,7);
        f.box(0,he+.049,.542,2*r+.72,.04,.042,0x848888);
        const u=r-.336;
        g.rod([u,he,.49],[u,he-.338,.142],.067,pipes);
        f.rod([u,.47,.142],[u,he-.31,.142],.068,pipes,7);
        f.rod([u,.49,.144],[u,.249,.324],.074,pipes);
        for(let y=.62;y<he-.33;y+=1.33)g.rod([u,y,.141],[u,y+.065,.141],.093,iron);
        for(let i=0;i<8;i++)g.box((i/7-.5)*(2*r+.45),he-.02,.48,.036,.152,.218,iron);
        // Slightly irregular slate laps. Strips intersect the real roof plane,
        // with returns under their lower edges to catch light at grazing angles.
        const back=k<0,hasDormers=!back||h>5;
        const rows=13;
        for(let j=0;j<rows;j++){
            const z=.45-(d+.35)*j/rows,y=h-z*pitch+.15;
            const th=clay?0x663325:0x30323a;
            g.face([[-r-.376,y-.03,z],[r+.376,y-.03,z],[r+.376,y,z],[-r-.376,y,z]],th);
            g.face([[-r-.376,y,z],[r+.376,y,z],[r+.376,y+.032,z-.065],[-r-.376,y+.032,z-.065]],clay?0xab5c42:0x5a5961);
        }
        // The west press has its own roof light facing the spawn lane.
        if(back&&id===16){
            f.box(0,h+.69,-.889,1.42,1.158,1.303,chalk);
            f.face([[-.71,h+1.25,-.228],[.71,h+1.25,-.228],[0,h+1.85,-.228]],chalk);
            for(const sign of pair)f.box(sign*.399,h+1.566,-.764,1.06,.132,1.4,slate,0,-sign*.648);
        }
        if(hasDormers||back&&id===16){
            const wide=hall||!back&&h>5&&!timber;
            const panes=wide?[-1,1]:[0];
            for(const i of panes){
                const x=i*r*(back?.60:.52),y=h+.76;
                g.box(x,y,-.103,.818,.864,.104,walnut);
                g.panel(x,y,-.038,.696,.756,0x46545c);
                g.panel(x,y+.226,-.033,.696,.267,0x78888e);
                g.box(x,y,-.013,.057,.781,.059,linen);
                g.box(x,y+.072,-.013,.736,.048,.061,linen);
                g.box(x,h+.282,-.09,1.062,.136,.309,flint);
                for(const sign of pair){
                    g.box(x+sign*.38,y,-.066,.08,.888,.116,tint);
                    g.box(x+sign*.321,h+1.627,-.031,.842,.098,.127,oak,0,-sign*.56);
                }
            }
        }
        const side=wall(p,r*k,0,-k*Math.PI/2),end=wall(q,r*k,0,-k*Math.PI/2);
        // Exposed beams on the gable, louvred attic vents with stone surrounds.
        const bar=timber?walnut:oak;
        side.box(0,h-.183,.058,d*2,.152,.135,bar);
        for(const sign of pair){
            const slope=Math.atan(pitch);
            side.box(sign*d*.5,h+d*pitch*.5-.18,.085,d*Math.hypot(1,pitch),.149,.184,bar,0,-sign*slope);
            side.box(sign*.566,h+(pitch*(d-.62)-.19)*.5,.05,.133,pitch*(d-.62),.145,bar);
            if(timber){
                side.box(sign*d*.488,h+.063+d*.075,.067,d*.571,.126,.138,bar,0,sign*.49);
                side.box(sign*(d-.33),h*.5,.077,.139,h-.56,.164,bar);
                if(h>5)side.box(0,3.021,.093,d*2,.215,.185,bar);
            }
            if((timber||id%3===0)&&!hall){
                for(const z of h>5?[1.717,4.15]:[1.73]){
                    side.box(sign*1.123,z,.068,.12,2.28,.121,bar);
                    side.box(sign*(d+1)*.5,z,.063,.124,Math.hypot(2.18,d-1.43),.128,bar,0,-sign*Math.atan((d-1.43)/2.18));
                }
            }
        }
        side.box(0,h+.455,.056,.812,.881,.143,oak);
        end.panel(0,h+.457,.135,.676,.762,ink);
        for(let j=0;j<6;j++)end.box(0,h+.161+j*.121,.179,.144,.078,.692,tint,Math.PI/2,.28);
        end.box(0,h+.042,.151,.979,.096,.26,flint);
        if(!hall&&((k<0)!==(id%2===0)||id===16)){
            for(let j=0;j<10;j++){
                const a=j*.7+id,v=.31+.284*j,x=-d+.47+.15*Math.sin(a);
                end.rod([x,v-.34,.158],[x+.13*Math.sin(a+1.4),v+.21,.145],.037,0x494628,4);
                foliage(end,x,v,.222,.39-.018*j,j+id);
            }
        }
        // Raised quoins and mossy lime joints, not uniform white corner posts.
        for(let i=0;i<Math.floor((h-1.007)/.34);i++){
            const y=.777+.337*i;
            const w=i%2?.325:.475;
            for(const j of pair){
                end.box(j*(d-w*.5+.119),y,.068,w,.299,.153,[0xa89c86,0xbdab91,0xb7ab95][(i+id)%3]);
                g.box(j*(r-w*.5+.119),y,.069,w,.295,.156,[0xb3a58d,0xc3af96,0xbcaa94][(i+id)%3]);
            }
        }
        if(!hall&&!trades.has(id)&&k===1)lamp(g,-1.013,2.136,.105);
    }
    if(hall)mairie(p,q,d);
}

function clock(f,x,y,z,r){
    const disc=(d,radius,tint)=>f.rod([x,y,z+d-.044],[x,y,z+d],radius,tint,24);
    disc(.031,r+.047,iron);disc(.056,r,brass);disc(.074,r*.876,linen);
    for(let i=0;i<12;i++){
        const a=Math.PI*i/6,c=Math.sin(a),s=Math.cos(a);
        f.line(x+.78*r*c,y+.78*r*s,x+.62*r*c,y+.62*r*s,z+.079,i%3?.026:.051,ink);
    }
    f.line(x,y,x-.51*r,y+.3*r,z+.089,.059,ink);
    f.line(x,y,x+.16*r,y+.675*r,z+.091,.042,ink);
    disc(.119,.067,brass);
}

function mairie(p,q,d){
    const f=wall(p,0,-d,Math.PI),g=wall(q,0,-d,Math.PI);
    f.box(0,3.174,.903,4.13,.376,.173,0x374b51);
    title(g,'MAIRIE',3.169,1,.234);
    for(const u of [-1.65,-.78,.78,1.65]){
        for(const y of [.68,2.803]){
            g.box(u,y,.689,.39,.12,.384,flint);
            g.box(u,y+.076,.689,.431,.045,.413,chalk);
        }
        for(const a of [-1,0,1])g.panel(u+a*.077,1.77,.835,.021,1.89,flint);
    }
    clock(g,0,7.12,.451,.625);
    for(const a of pair){
        lamp(g,a*2.33,2.35,.12);
        g.box(a*2.35,1.421,.098,.9,.907,.135,oak);
        for(const i of pair){
            g.panel(a*2.35+i*.19,1.412,.17,.346,.663,linen);
            for(let j=0;j<6;j++)g.panel(a*2.35+i*.19,1.62-j*.062,.172,.234,.017,oak);
        }
    }
    f.face([[-2,3.353,.86],[2,3.353,.86],[0,3.996,.86]],0xb5a58d);
    f.face([[-1.41,8.052,.32],[1.41,8.052,.32],[0,8.675,.32]],0xb5a58d);
    for(const k of pair)for(let i=0;i<4;i++)g.box(k*(1.55+i*.619),5.914,.144,.19,.286,.223,flint);
}

// A voussoir is a wedge of the arch, with visible inner and front surfaces.
function arcade(f,x,y,rise,r,z,thick,n,fill){
    const point=(i,offset,v)=>[x+(r+offset)*Math.cos(i*Math.PI/n),y+(rise+offset)*Math.sin(i*Math.PI/n),v];
    for(let i=0;i<n;i++){
        const a=i+.024,b=i+.976,tone=[0xaa957a,0xc9b99e,0xbaa589][i%3];
        const t=i===(n-1)/2?thick*1.29:thick;
        f.face([point(a,0,z),point(a,t,z),point(b,t,z),point(b,0,z)],tone);
        f.face([point(a,0,z),point(b,0,z),point(b,0,z-.34),point(a,0,z-.34)],flint);
        if(fill){
            const l=point(i,0,z-.093),u=point(i+1,0,z-.093);
            f.face([l,[l[0],fill,l[2]],[u[0],fill,u[2]],u],0x9c8a73);
        }
    }
}
function parish(p,q){
    const nave=wall(p,0,3.5),front=wall(q,0,3.5);
    // Bring the cutaway back into the nave footprint. Arcade columns line
    // up with the aisles, preserving a view of the four glass lancets.
    nave.box(0,4.69,.318,8.65,.464,.666,flint);
    nave.box(0,4.979,.308,8.85,.123,.803,chalk);
    nave.box(0,4.405,.343,8.473,.092,.646,chalk);
    for(let j=-8;j<=8;j++)front.box(j*.5,4.683,.658,.449,.292,.046,j%2?0xb8a284:0xbda785);
    for(const x of [-4.034,-1.392,1.392,4.034]){
        const z=.377;
        nave.rod([x,.259,z],[x,3.418,z],.164,0xbca886,9,.138);
        for(const y of [.441,3.347]){
            nave.box(x,y,z,.475,.218,.627,flint);
            front.box(x,y+.123,z,.518,.074,.653,chalk);
        }
        for(const k of pair)front.rod([x+k*.16,.546,z+.079],[x+k*.16,3.264,z+.079],.054,chalk);
        for(let i=0;i<5;i++)front.rod([x,.91+i*.51,z],[x,.953+i*.51,z],.174,flint,9);
    }
    for(const j of [-1,0,1])arcade(front,j*2.715,3.454,.911,j?1.173:1.226,.637,.196,13,4.473);
    for(let i=-8;i<=8;i++)for(let j=0;j<3;j++)
        front.box(.487*i,.231-j*.092,.409+j*.291,.48,.185,.337,(i+j)%2?0x908575:0x9f927c);
    for(const k of pair){
        lamp(front,k*3.968,2.79,.479);
        for(const x of [1.054,3.152]){
            front.box(k*x,1.792,-1.126,1.341,.107,.492,flint);
            front.box(k*x,1.874,-1.117,1.432,.058,.469,chalk);
            for(const y of [.622,.952])front.box(k*x,y,-.296,1.585,.069,.098,oak);
            for(const t of pair){
                front.box(k*x+t*.744,.74,-.342,.1,.816,.519,0x644435);
                front.rod([k*x+t*.744,1.12,-.463],[k*x+t*.744,1.217,-.463],.079,brass,6,.019);
            }
        }
    }
    // Warm brass and an embroidered altar cloth.
    front.box(0,.827,.197,.78,.761,.04,0x7d2e29);
    front.panel(0,.821,.22,.078,.48,brass);
    front.panel(0,.904,.22,.361,.079,brass);
    for(const k of pair){
        front.panel(k*.334,.84,.22,.025,.723,brass);
        front.box(k*.528,.769,.183,.084,.69,.087,oak);
    }
    for(let n=0;n<4;n++){
        const a=n*Math.PI/2,x=-4.2-2.1*Math.sin(a),z=2.1*Math.cos(a);
        const f=wall(p,x,z,a),g=wall(q,x,z,a);
        for(const k of pair){
            const u=k*.461;
            f.box(u,8.701,.093,.647,1.965,.128,ink);
            for(let i=0;i<9;i++){
                const y=7.948+i*.199;
                g.box(u,y,.19,.167,.091,.599,i%2?0x595349:0x504637,Math.PI/2,-.38);
            }
            for(const j of pair)f.box(u+j*.366,8.715,.166,.123,1.969,.153,flint);
            arcade(g,u,9.683,.4,.31,.247,.141,7,0);
            for(let i=0;i<16;i++){
                const w=i%2?.45:.295;
                g.box(k*(2.192-w/2),.976+.599*i,.048,w,.553,.19,i%3?0xae9980:0xc6b18e);
            }
        }
        for(const y of [4.28,7.282,10.419]){
            f.box(0,y,.127,4.57,.092,.29,chalk);
            g.box(0,y-.108,.091,4.49,.074,.249,flint);
        }
        f.rod([-2.318,10.605,.226],[-.122,14.489,-1.976],.059,lead,5);
        if(n===0||n===1){
            // The nave roof laps the old dial. Project the clock bay out
            // over the flashing and tie the canopy into the tower.
            if(n===0){
                f.box(-.32,6.39,.421,1.911,1.52,1.015,0xb79d82);
                f.box(-.32,7.125,.481,2.12,.157,1.155,flint);
                f.box(-.32,5.672,.489,1.973,.131,1.083,chalk);
                for(const a of pair)g.box(-.32+a*.791,6.374,.913,.117,1.302,.121,chalk);
                clock(g,-.32,6.35,.984,.567);
            }else clock(g,0,6.35,.208,.567);
            if(n===0){
                g.box(-.369,5.222,.311,1.581,.83,.37,0x98866e);
                for(let i=0;i<3;i++)g.box(-.699+i*.35,5.231,.525,.27,.398,.083,0xbba48a);
                continue;
            }
            g.rod([0,5.238,.165],[0,5.238,.228],.595,flint,16);
            g.rod([0,5.238,.226],[0,5.238,.249],.476,0x293843,16);
            for(let i=0;i<8;i++){
                const a=i*Math.PI/4,u=.278*Math.cos(a),v=5.238+.278*Math.sin(a);
                g.rod([u,v,.242],[u,v,.261],.107,light(i%2?0x8a343c:0x386378),6);
                g.line(0,5.238,.47*Math.cos(a+.4),5.238+.47*Math.sin(a+.4),.274,.038,brass);
            }
            g.rod([0,5.238,.266],[0,5.238,.294],.115,brass,8);
        }
    }
    p.post(-4.2,14.492,0,.236,.341,brass,8,.094);
    const west=wall(q,-6.31,0,Math.PI/2);
    west.box(0,1.565,.127,1.742,2.65,.192,walnut);
    for(const k of pair){
        for(let j=0;j<4;j++)west.box(k*(.112+j*.195),1.638,.213,.172,2.37,.062,oak);
        west.box(k*.939,1.464,.21,.237,2.79,.328,chalk);
        for(const y of [.721,2.329])west.box(k*.504,y,.267,.742,.083,.09,iron);
        west.rod([k*.167,1.426,.252],[k*.167,1.426,.34],.07,brass,8);
        lamp(west,k*1.451,2.671,.113);
    }
    west.face([[-.836,2.808,.16],[.836,2.808,.16],[0,3.861,.16]],walnut);
    arcade(west,0,2.821,.916,.811,.371,.232,11,0);
    for(let i=0;i<3;i++)west.box(0,.098+i*.124,.551-i*.118,2.731-i*.227,.197,1.19-i*.213,flint);
}
