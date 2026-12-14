import {makeBoard} from './orchard-board-factory.mjs';

export const maps={
    town:{
        id:'town',
        roster:{friendlyFaction:'de',mixed:false,playerIndex:0,
            friendly:['panzer4', 'tiger1', 'sdkfz222'],
            enemy:['sherman', 'chaffee', 'chaffee']},
        name:'诺曼底小镇',
        note:'诺曼底小镇（200 × 140 米）',
        heading:'诺曼底小镇（200 × 140 米）· 先配置双方阵营与坦克编组，再点击「开始对战」',
        glb:'drive-orchard.glb',
        load:async()=>(await import('./orchard-board.mjs')).townBoard
    },
    station:{
        id:'station',
        roster:{friendlyFaction:'su',mixed:false,playerIndex:0,
            friendly:['t34', 't34', 'kv1'],
            enemy:['panzer4', 'panzer4', 'tiger1']},
        name:'铁路道口站场',
        note:'铁路道口站场（200 × 140 米）',
        heading:'铁路道口站场（200 × 140 米）· 先配置双方阵营与坦克编组，再点击「开始对战」',
        glb:'drive-station.glb',
        load:async()=>(await import('./orchard-station-board.mjs')).stationBoard
    },
    quayside:{
        id:'quayside',
        roster:{friendlyFaction:'us',mixed:false,playerIndex:0,
            friendly:['sherman', 'sherman', 'chaffee', 'pershing'],
            enemy:['panzer4', 'panzer4', 'sdkfz222', 'tiger2']},
        name:'河埠集市',
        note:'河埠集市（360 × 240 米）',
        heading:'河埠集市（360 × 240 米）· 先配置双方阵营与坦克编组，再点击「开始对战」',
        glb:'drive-quayside.glb',
        load:async()=>(await import('./orchard-quayside-board.mjs')).quaysideBoard
    },
    windmill:{
        id:'windmill',
        roster:{friendlyFaction:'fr',mixed:false,playerIndex:0,
            friendly:['panhard178', 'panhard178'],
            enemy:['sdkfz222', 'sdkfz222']},
        name:'风车丘陵',
        note:'风车丘陵（200 × 140 米）',
        heading:'风车丘陵（200 × 140 米）· 先配置双方阵营与坦克编组，再点击「开始对战」',
        glb:'drive-windmill.glb',
        load:async()=>(await import('./orchard-windmill-board.mjs')).windmillBoard
    },
    airfield:{
        id:'airfield',
        roster:{friendlyFaction:'us',mixed:false,playerIndex:0,
            friendly:['sherman','sherman','chaffee','greyhound'],
            enemy:['panzer4','panzer4','tiger1','sdkfz222']},
        name:'草地野战机场',
        note:'草地野战机场（400 × 240 米）',
        heading:'草地野战机场（400 × 240 米）· 先配置双方阵营与坦克编组，再点击「开始对战」',
        glb:'drive-airfield.glb',
        load:async()=>makeBoard((await import('../runtime/bocage/airfield-ground.mjs')).surface,{id:'airfield'})
    },
    yanxi:{
        id:'yanxi',
        roster:{friendlyFaction:'us',mixed:false,playerIndex:0,
            friendly:['sherman','chaffee','chaffee'],
            enemy:['panzer4','panzer4','sdkfz222']},
        name:'砚溪渡',
        note:'砚溪渡（212 × 172 米）',
        heading:'砚溪渡（212 × 172 米）· 先配置双方阵营与坦克编组，再点击「开始对战」',
        glb:'drive-yanxi.glb',
        load:async()=>{
            const {surface}=await import('../runtime/bocage/yanxi-ground.mjs');
            return makeBoard(surface,{id:'yanxi',urban:true,driveRoute:surface.driveRoute});
        }
    }
};
export const mapList=Object.values(maps);
export const defaultMap='town';
export function getMap(id){
    return Object.hasOwn(maps,id)?maps[id]:maps[defaultMap];
}

export function boardOf(state){
    return getMap(state?.map).board;
}

// Concurrent requests share the same board. The simulation reads it synchronously once ready.
const loading=new Map();
export function loadBoard(map){
    if(map.board)return Promise.resolve(map.board);
    if(!loading.has(map)){
        const pending=map.load().then(board=>map.board=board).finally(()=>loading.delete(map));
        loading.set(map,pending);
    }
    return loading.get(map);
}

// Headless simulation callers can create a match on any map immediately after importing it.
if(typeof document==='undefined')await Promise.all(mapList.map(loadBoard));
