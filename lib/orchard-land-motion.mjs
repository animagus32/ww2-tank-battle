import {gust} from './orchard-ambient.mjs';

// Each colour of the two striped sleeves is a separate primitive. Animate
// the same rings on both meshes, keeping the mouth fixed to the mast.
// Coordinates and ring spacing come from airfield.py / field_furniture.
function sleeve(geometry){
    const pos=geometry.attributes.position;
    const rest=[];
    for(let i=0;i<pos.count;i++){
        const x=pos.getX(i),z=pos.getZ(i),field=Math.sign(x);
        const ring=Math.round((-24*field-z)/1.12);
        rest.push({x,y:pos.getY(i),z,field,u:ring/5});
    }
    return time=>{
        const lift=gust(time)-.55;
        for(let i=0;i<rest.length;i++){
            const {x,y,z,field,u}=rest[i];
            if(!u)continue;
            const phase=time*4.2+field-5.5*u;
            const side=u*(.75*Math.sin(time*.73+field)+.19*Math.sin(phase));
            pos.setXYZ(i,x+side,y+u*(lift*1.68*u+.17*Math.sin(phase*1.43)),z+.28*side);
        }
        pos.needsUpdate=true;
    };
}

export const millAngle=time=>-.32*time-.14*Math.sin(time*.61);

export function landMotion(root,board){
    if(board.id==='windmill'){
        let axle;
        root.traverse(node=>{if(node.userData.millSails)axle=node;});
        return axle?(time,damage)=>{
            const stamp=damage?.objects[axle.userData.siteId];
            axle.rotation.z=millAngle(stamp?.at??time);
        }:null;
    }
    if(board.id!=='airfield')return null;
    const sections=[];
    root.traverse(node=>{
        if(node.isMesh&&/^GEO-Striped[ _]windsock[ _]sleeves/.test(node.parent.name))
            sections.push(sleeve(node.geometry));
    });
    let previous;
    return time=>{
        if(previous===time)return;
        previous=time;
        for(const update of sections)update(time);
    };
}
