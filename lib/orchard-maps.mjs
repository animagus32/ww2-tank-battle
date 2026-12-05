// Map registry. Each battle map ships a baked surface module and a landscape GLB.
import {townBoard} from './orchard-board.mjs';
import {stationBoard} from './orchard-station-board.mjs';

export const maps={
    town:{
        id:'town',
        name:'诺曼底小镇',
        note:'诺曼底小镇（200 × 140 米）',
        heading:'诺曼底小镇（200 × 140 米）· 先配置双方阵营与坦克编组，再点击「开始对战」',
        glb:'drive-orchard.glb',
        board:townBoard
    },
    station:{
        id:'station',
        name:'铁路道口站场',
        note:'铁路道口站场（200 × 140 米）',
        heading:'铁路道口站场（200 × 140 米）· 先配置双方阵营与坦克编组，再点击「开始对战」',
        glb:'drive-station.glb',
        board:stationBoard
    }
};
export const mapList=Object.values(maps);
export const defaultMap='town';
export function getMap(id){return maps[id]??maps[defaultMap];}
export function boardOf(state){return getMap(state?.map).board;}
