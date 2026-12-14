import {PIERS} from './shanghai-field.mjs';

// Independent GLB branches replace the barriers and buildings at the new
// road openings. Keep the authored single-bridge layout for all older modes.
export function crossings(map){
    const variants=[],legacy=[];
    map.traverse(node=>{
        if(node.name.startsWith('GEO-ConquestShell'))return;
        if(node.name.startsWith('GEO-Conquest'))variants.push(node);
        if(node.name.startsWith('GEO-Legacy'))legacy.push(node);
    });
    let current;
    return (active,t,ferry,ships)=>{
        if(active!==current){
            current=active;
            for(const node of variants)node.visible=active;
            for(const node of legacy)node.visible=!active;
        }
        if(active){
            ferry.position.x=-34+12*Math.sin(t*.091);
            ships[1].position.x=PIERS[1]-4;
            ships[2].position.x=PIERS[2]+4;
        }
    };
}
