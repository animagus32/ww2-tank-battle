// The railway crossing yard board: baked surface plus the station staging layout.
import {surface as stationSurface} from '../runtime/bocage/station-ground.mjs';
import {makeBoard} from './orchard-board.mjs';
import {stationSpawnCandidates} from './orchard-station-layout.mjs';

const stationLayout={
    id:'station',
    // The station has no keep-out house footprint: every building is cover.
    houses:[],
    spawnCandidates:west=>stationSpawnCandidates(west)
};

export const stationBoard=makeBoard(stationSurface,stationLayout);
