import './orchard-i18n.mjs';
import {defaultMap,getMap,loadBoard,maps} from './orchard-maps.mjs';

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

// Restoring a map's own lineup removes the saved override, so later updates to
// the map default are picked up without a stale copy in storage.
export function forgetRoster(id){
    sessionRosters.delete(id);
    try { localStorage.removeItem(rosterKey+id); } catch { /* Storage may be unavailable offline. */ }
}

const query=new URLSearchParams(location.search);
const linkedMap=query.get('map');
export const openingMap=getMap(Object.hasOwn(maps,linkedMap)?linkedMap:(savedMap??defaultMap));
export const rosterTypes=roster=>[...new Set([...roster.friendly,...roster.enemy])];

// Start the selected resources while the WebGL module graph is still arriving.
loadBoard(openingMap).catch(()=>{}); // The page handles failures when it opens the board.
if(!document.getElementById('tank-assets')){
    const preload=(file,priority)=>{
        const link=document.createElement('link');
        link.rel='preload';link.as='fetch';link.crossOrigin='anonymous';
        link.fetchPriority=priority;
        link.href='runtime/bocage/'+file;
        document.head.append(link);
    };
    preload(openingMap.glb,'high');
    preload('flight-prop.glb','high');
    const custom=savedRoster(openingMap.id);
    const roster=custom?(await import('./orchard-game.mjs')).normalizeRoster(custom):openingMap.roster;
    const lead=roster.friendly[roster.playerIndex??0];
    for(const type of rosterTypes(roster))preload('tanks/'+type+'.glb',type===lead?'high':'low');
}
