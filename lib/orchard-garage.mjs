import {defaultMap,getMap,loadBoard,maps} from './orchard-maps.mjs';

import {messages} from './i18n/en.mjs';

// Page-specific copy supplements the shared translation table.
Object.assign(messages,{
    "战场预览": "Battlefield preview",
    "跳过预览": "Skip preview",
    "空格": "Space",
    "开启鼠标环视": "Enable mouse look",
    "开启鼠标环视 (L)": "Enable mouse look (L)",
    "环视中 · L / Esc 释放": "Mouse look on · L / Esc release",
    "点击准星提示或按 L 开启鼠标环视，移动鼠标转动炮塔": "Click the prompt at the reticle or press L to enable mouse look, then move the mouse to traverse the turret",
    "移动鼠标转动炮塔，L 或 Esc 释放鼠标": "Move the mouse to traverse the turret. Press L or Esc to release the pointer"
});

export const mapKey='orchard.map';
const rosterKey='orchard.roster.v3.';
let savedMap;
try { savedMap=localStorage.getItem(mapKey); } catch { /* Storage may be unavailable offline. */ }
const sessionRosters=new Map();
export function savedRoster(id){
    if(sessionRosters.has(id))return sessionRosters.get(id);
    try{
        const raw=JSON.parse(localStorage.getItem(rosterKey+id));
        if(raw && Array.isArray(raw.friendly) && Array.isArray(raw.enemy))return raw;
    }catch{ /* Use the map recommendation if storage is unavailable. */ }
    return null;
}
try{
    const legacy=JSON.parse(localStorage.getItem('orchard.roster.v2'));
    const id=getMap(savedMap??defaultMap).id;
    if(legacy && Array.isArray(legacy.friendly) && Array.isArray(legacy.enemy)){
        if(!localStorage.getItem(rosterKey+id))localStorage.setItem(rosterKey+id,JSON.stringify(legacy));
        localStorage.removeItem('orchard.roster.v2');
    }
}catch{ /* Keep a legacy roster if migration cannot finish. */ }

export function rememberRoster(id,roster){
    sessionRosters.set(id,roster);
    try { localStorage.setItem(rosterKey+id,JSON.stringify(roster)); } catch { /* Keep session roster. */ }
}

const query=new URLSearchParams(location.search);
const linkedMap=query.get('map');
export const openingMap=getMap(Object.hasOwn(maps,linkedMap)?linkedMap:(savedMap??defaultMap));
export const rosterTypes=roster=>[...new Set([...roster.friendly,...roster.enemy])];

// Start the selected resources while the WebGL module graph is still arriving.
loadBoard(openingMap).catch(()=>{}); // The page handles failures when it opens the board.
if(!document.getElementById('tank-assets')){
    const preload=file=>{
        const link=document.createElement('link');
        link.rel='preload';link.as='fetch';link.crossOrigin='anonymous';
        link.href='runtime/bocage/'+file;
        document.head.append(link);
    };
    preload(openingMap.glb);
    preload('flight-prop.glb');
    const custom=savedRoster(openingMap.id);
    const roster=custom?(await import('./orchard-game.mjs')).normalizeRoster(custom):openingMap.roster;
    for(const type of rosterTypes(roster))preload('tanks/'+type+'.glb');
}
