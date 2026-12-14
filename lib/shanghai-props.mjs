// The same fragments are sampled on a rewind, even after multiple streets
// are opened. Fixtures and debris share the existing bounded instance pools.
import {MILLS} from './shanghai-field.mjs';

const paints={timber:0x977351,brick:0x9c614a,glass:0xbceaf4,crate:0xca9260,
    lamp:0x4c5350,rail:0x4b5c57,stall:0xb7703d};

export function makeProps(blocks,hot,puff,fragment){
    function debris(prop,t){
        const {kind,x,z,w,d,id}=prop;
        if(kind==='lamp'){
            const a=Math.min(1.545,t*t*2.8),h=Math.cos(a),s=Math.sin(a);
            blocks.add(0x333434,x+2*s,.14+2*h,z,.148,4.1,.148,0,0,-a);
            blocks.add(0x675436,x+4*s,.28+4*h,z,.52,.65,.52,0,0,-a);
        }
        const count=kind==='brick'?32:kind==='lamp'?4:14;
        for(let j=0;j<count;j++){
            const u=j*127+id*23,ink=kind==='stall'&&j%3===0?0xc24c38:paints[kind];
            fragment(u,Math.min(1.9,t),x+Math.sin(u)*w*.47,.57+(j%4)*.49,z+Math.cos(u)*d*.47,
                kind==='glass'?.106:kind==='brick'?.48:.31,ink,3.4);
        }
    }
    function fixture(p,night){
        const {x,z,kind,w,d}=p;
        const ink=paints[kind];
        if(kind==='glass'){
            for(const i of [-1,0,1])blocks.add(0x463b33,x+w*i/2,2.14,z,.071,2.93,.14);
            for(const h of [.68,2.16,3.6])blocks.add(0x463b33,x,h,z,w,.085,.15);
            if(p.hp)blocks.add(0x6c8f91,x,2.15,z,w,2.89,.061);
        }
        if(!p.hp)return;
        if(kind==='lamp'){
            blocks.add(ink,x,2.02,z,.147,4,.147);
            blocks.add(ink,x,.64,z,.32,1.28,.32);
            blocks.add(ink,x,4.45,z,.68,.13,.68,0,.785);
            hot.add(night?0xffe597:0xeac9a2,x,4.13,z,.39,.58,.39);
            if(night)puff(x,4.2,z,4.7,0xff922d,.69*night,0,true);
        }else if(kind==='timber'||kind==='rail'){
            for(const i of [-1,1]){
                blocks.add(ink,x+w*i*.42,.82,z+d*i*.44,.14,1.64,.14);
                blocks.add(ink,x,i*.44+.86,z,w,.18,d);
            }
        }else if(kind==='brick'){
            const cols=Math.ceil(w/.85);
            for(let i=0;i<cols;i++)for(let j=0;j<5;j++){
                blocks.add((i+j)%3?ink:0xb37b61,x-w*.5+(i+.5)*w/cols+(j%2-.5)*.29,
                    .19+j*.385,z,w/cols-.029,.36,d);
            }
        }else if(kind==='crate'){
            blocks.add(ink,x,.91,z,1.87,1.81,1.87);
            for(const i of [-1,1]){
                for(const j of [-1,1]){
                    blocks.add(0x5e4327,x+i*.91,.91,z+.91*j,.15,1.92,.15);
                    blocks.add(0x704d29,x,.91+i*.82,z+j*.94,1.86,.14,.13);
                }
                blocks.add(0xba8349,x,.91,z+i*.99,.18,2.31,.09,0,0,.8*i);
            }
        }
    }
    function vapour(x,y,z,t,soot){
        for(let j=0;j<6;j++){
            const f=(j/6+t*.31)%1;
            puff(x+f*f*3,y+f*6,z+Math.sin(j)*.44,1.34+f*4,
                soot?0x454349:0xe7dfcf,(soot?.59:.39)*(1-f),j+f);
        }
    }
    return (s,t,collapse,{night},fleet)=>{
        for(const p of s.walls){
            if(!p.kind)continue;
            fixture(p,night);
            if(!p.hp)debris(p,t-collapse[p.lane]);
        }
        for(const [i,x] of MILLS.entries()){
            const damaged=s.stage==='mill'&&s.goals[i].hp<=0;
            if(s.stage!=='conquest')vapour(x+8.31,damaged?.85:4.48,112,t,damaged);
            if(damaged){
                blocks.add(0x353431,x+8,.59,112,2.7,1.2,3,.1,.2,.12);
                puff(x+8,1.47,112,4,0xf79642,.81,0,true);
            }
            if(s.stage==='mill'||s.stage==='conquest')for(let j=0;j<60;j++){
                const f=(j*.329+t*.112)%1;
                hot.add(0xffce83,x+Math.sin(1.65*j+f)*5.92,f*6,114+Math.sin(j*.4)*19,.028,.036,.024);
            }
        }
        vapour(-86.17,17.25,117.404,t,true);
        vapour(-80.83,26.25,124.596,t,true);
        for(const [i,ship] of fleet.ships.entries()){
            const {x,z}=ship.position,angle=ship.rotation.y,c=Math.cos(angle),u=Math.sin(angle);
            if(!ship.visible)continue;
            vapour(x-4.98*c,4.39,z+4.98*u,t,true);
            if(s.stage==='port'&&s.goals[i]?.status==='lost')puff(x,2,z,5.8,0xf86611,.92,0,true);
            if(!night)continue;
            for(const k of [-1,1]){
                const px=x+c*k*6,pz=z-u*k*6;
                hot.add(k>0?0xfff7c3:0xfd552e,px,1.32,pz,.22*night,.28*night,.23*night);
                puff(px,1.32,pz,3,k>0?0xffbf64:0xff6028,.94*night,0,true);
            }
        }
        if(night)for(const x of [-89,-74,-46,-11,11,34,60,86]){
            puff(x,4.36,77.1,5.1,0xffb94f,.69*night,0,true);
        }
    };
}
