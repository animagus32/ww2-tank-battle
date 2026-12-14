import {surface} from '../runtime/bocage/windmill-ground.mjs';
import {makeBoard} from './orchard-board-factory.mjs';

export const windmillBoard=makeBoard(surface,{
    id:'windmill',
    spawnCandidates(west){
        const slots=[];
        for(const distance of [76,86,94]){
            for(const z of [-9,0,9]){
                slots.push({x:west?-distance:distance,z,angle:west?0:Math.PI,
                    band:z===0?'center':z<0?'north':'south'});
            }
        }
        return slots;
    }
});
