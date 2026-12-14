import {surface} from '../runtime/bocage/quayside-ground.mjs';
import {makeBoard} from './orchard-board-factory.mjs';

export const quaysideBoard=makeBoard(surface,{
    id:'quayside',
    urban:true
});
