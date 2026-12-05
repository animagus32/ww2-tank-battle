// Per-map board factory plus the town board the presentation helpers still read.
import {surface as townSurface} from '../runtime/bocage/orchard-ground.mjs';
import {BASE,roadAngle,roadZ,townSpawnCandidates} from './orchard-town-layout.mjs';

function decode(text){
    const raw=atob(text),out=new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++)out[i]=raw.charCodeAt(i);
    return out;
}
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));

export function makeBoard(surface,layout={}){
    let ground,cover,shellCover,roads;
    function ensureGrid(){
        if(ground)return;
        ground=decode(surface.ground);
        cover=decode(surface.cover);
        shellCover=surface.shellCover?decode(surface.shellCover):cover;
        roads=decode(surface.roads);
    }
    const step=surface.step,nx=surface.nx,nz=surface.nz,ox=surface.x,oz=surface.z;
    function index(x,z){
        return clamp(Math.round((z-oz)/step),0,nz-1)*nx+clamp(Math.round((x-ox)/step),0,nx-1);
    }
    function terrainHeight(x,z){
        ensureGrid();
        const fx=clamp((x-ox)/step,0,nx-1.001);
        const fz=clamp((z-oz)/step,0,nz-1.001);
        const i=Math.floor(fx),j=Math.floor(fz),a=fx-i,b=fz-j,k=j*nx+i;
        return ((1-b)*((1-a)*ground[k]+a*ground[k+1])+b*((1-a)*ground[k+nx]+a*ground[k+nx+1])-40)/100;
    }
    const fieldBounds={x:surface.halfWidth,z:surface.halfDepth};
    const houses=layout.houses??surface.houses??[];
    const brickSites=layout.brickSites??surface.bricks??[];
    const landmarks=(layout.landmarks??surface.landmarks??[]).map(([name,x,z])=>({name,x,z}));
    const patrol=(layout.patrol??surface.patrol??[]).map(([x,z],i)=>({id:'patrol-'+i,x,z}));
    const board={
        id:layout.id??'map',
        terrainHeight,
        coverHeight:(x,z)=>{ensureGrid();return cover[index(x,z)]/20;},
        shellCoverHeight:(x,z)=>{ensureGrid();return shellCover[index(x,z)]/20;},
        roadCover:(x,z)=>{ensureGrid();return roads[index(x,z)]/255;},
        fieldBounds,
        inField:(x,z)=>Math.abs(x)<fieldBounds.x&&Math.abs(z)<fieldBounds.z,
        trees:surface.trees??[],
        buildings:surface.buildings??[],
        props:surface.props??[],
        houses,
        inHouse:(x,z)=>houses.some(h=>Math.abs(x-h.x)<h.halfX&&Math.abs(z-h.z)<h.halfZ),
        brickSites,
        brickSiteAt:(x,z)=>brickSites.some(([bx,bz])=>Math.abs(x-bx)<1.18&&Math.abs(z-bz)<.54),
        brickAt:(s,x,z)=>s.bricks.find(b=>b.hp>0&&Math.abs(x-b.x)<1.18&&Math.abs(z-b.z)<.54),
        landmarks,
        patrol,
        plaza:layout.plaza??surface.plaza??null,
        spawnCandidates:layout.spawnCandidates??(()=>[])
    };
    for(const [key,value] of Object.entries(layout))if(board[key]===undefined)board[key]=value;
    return board;
}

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
