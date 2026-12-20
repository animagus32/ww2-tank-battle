import {makeBoard} from './orchard-board-factory.mjs';

export const maps={
    town:{
        id:'town',
        roster:{friendlyFaction:'axis',mixed:false,playerIndex:0,
            friendly:['panzer4', 'tiger2', 'm1542', 'tiger1', 'sdkfz222'],
            enemy:['sherman', 'm4a2', 'kv1', 'chaffee', 'churchill7']},
        name:'诺曼底小镇',
        note:'诺曼底小镇（200 × 140 米）',
        heading:'诺曼底小镇（200 × 140 米）· 先配置双方阵营与坦克编组，再点击「开始对战」',
        glb:'drive-orchard.glb',
        load:async()=>(await import('./orchard-board.mjs')).townBoard
    },
    station:{
        id:'station',
        roster:{friendlyFaction:'allies',mixed:false,playerIndex:0,
            friendly:['t34', 'kv1', 'kv2', 'chaffee', 'panhard178'],
            enemy:['panzer4', 'tiger1', 'tiger2', 'm1542', 'sdkfz222']},
        name:'铁路道口站场',
        note:'铁路道口站场（200 × 140 米）',
        heading:'铁路道口站场（200 × 140 米）· 先配置双方阵营与坦克编组，再点击「开始对战」',
        glb:'drive-station.glb',
        load:async()=>(await import('./orchard-station-board.mjs')).stationBoard
    },
    quayside:{
        id:'quayside',
        roster:{friendlyFaction:'allies',mixed:false,playerIndex:0,
            friendly:['sherman', 't34', 'pershing', 'm4a2', 'staghound', 'greyhound'],
            enemy:['panzer4', 'tiger2', 'tiger1', 'm1542', 'sdkfz222', 'sdkfz222']},
        name:'河埠集市',
        note:'河埠集市（360 × 240 米）',
        heading:'河埠集市（360 × 240 米）· 先配置双方阵营与坦克编组，再点击「开始对战」',
        glb:'drive-quayside.glb',
        load:async()=>(await import('./orchard-quayside-board.mjs')).quaysideBoard
    },
    windmill:{
        id:'windmill',
        roster:{friendlyFaction:'allies',mixed:false,playerIndex:0,
            friendly:['panhard178', 'humber4', 'pershing', 'chaffee'],
            enemy:['panzer4', 'm1542', 'sdkfz222', 'tiger1']},
        name:'风车丘陵',
        note:'风车丘陵（200 × 140 米）',
        heading:'风车丘陵（200 × 140 米）· 先配置双方阵营与坦克编组，再点击「开始对战」',
        glb:'drive-windmill.glb',
        load:async()=>(await import('./orchard-windmill-board.mjs')).windmillBoard
    },
    airfield:{
        id:'airfield',
        roster:{friendlyFaction:'allies',mixed:false,playerIndex:0,
            friendly:['sherman', 'churchill7', 'pershing', 'chaffee', 'greyhound', 'panhard178'],
            enemy:['panzer4', 'tiger2', 'tiger1', 'm1542', 'sdkfz222', 'sdkfz222']},
        name:'草地野战机场',
        note:'草地野战机场（400 × 240 米）',
        heading:'草地野战机场（400 × 240 米）· 先配置双方阵营与坦克编组，再点击「开始对战」',
        glb:'drive-airfield.glb',
        load:async()=>makeBoard((await import('../runtime/bocage/airfield-ground.mjs')).surface,{id:'airfield'})
    },
    yanxi:{
        id:'yanxi',
        roster:{friendlyFaction:'allies',mixed:false,playerIndex:0,
            friendly:['sherman', 'm4a2', 'chaffee', 'staghound'],
            enemy:['panzer4', 'tiger1', 'm1542', 'sdkfz222']},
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

const damagedBoards=new WeakMap();
export const sceneryOf=state=>state?.scenery;

export function boardOf(state){
    const board=getMap(state?.map).board;
    const d=sceneryOf(state)?.destruction;
    if(!d?.holes)return board;
    const {holes,blockRevision=0}=d;
    if(!holes.length&&!blockRevision)return board;
    let cached=damagedBoards.get(holes);
    if(!cached||cached.source!==board||cached.count>holes.length){
        cached={source:board,count:-1,board:board.withClearings(holes)};
        damagedBoards.set(holes,cached);
    }
    if(cached.count!==holes.length||cached.revision!==blockRevision){
        if(cached.count>=0)cached.board.applyClearings();
        cached.board.setObstacles((d.blockages??[]).filter(t=>t.active));
        cached.count=holes.length;
        cached.revision=blockRevision;
    }
    return cached.board;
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
