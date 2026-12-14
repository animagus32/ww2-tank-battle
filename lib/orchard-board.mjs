// Per-map board factory plus the town board the presentation helpers still read.
import {surface as townSurface} from '../runtime/bocage/orchard-ground.mjs';
import {BASE,roadAngle,roadZ,townSpawnCandidates} from './orchard-town-layout.mjs';

import {makeBoard} from './orchard-board-factory.mjs';
export {makeBoard};

const townLayout={
    id:'town',
    base:BASE,
    roadZ,
    roadAngle,
    houses:[{x:BASE.x,z:BASE.z,halfX:2.61,halfZ:1.70,yaw:.087}],
    brickSites:townSurface.bricks??[[-10,roadZ(-10,false)+3.6],[10,roadZ(10,false)+3.65],[6,roadZ(6,true)-3],[20,-1.85]],
    landmarks:townSurface.landmarks??[['酒坊',BASE.x,BASE.z]],
    patrol:townSurface.patrol??[[8,5],[-40,-8],[46,-8],[46,6],[-46,6]],
    spawnCandidates:west=>townSpawnCandidates(west)
};

export const townBoard=makeBoard(townSurface,townLayout);

// Single-map exports kept for the scenery helpers and the presentation tests.
export const terrainHeight=townBoard.terrainHeight;
export const coverHeight=townBoard.coverHeight;
export const shellCoverHeight=townBoard.shellCoverHeight;
export const roadCover=townBoard.roadCover;
export const fieldBounds=townBoard.fieldBounds;
export const inField=townBoard.inField;
export const inHouse=townBoard.inHouse;
export const brickSites=townBoard.brickSites;
export const brickAt=townBoard.brickAt;
export const townLandmarks=townBoard.landmarks;
export const townPatrol=townBoard.patrol;
export const townPlaza=townBoard.plaza;
export const orchardTrees=townBoard.trees;
export const orchardBuildings=townBoard.buildings;
export {BASE,roadZ,roadAngle};
