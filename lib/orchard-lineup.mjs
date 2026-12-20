import vehicles from './orchard-vehicles.json' with {type:'json'};
import {defaultRosterForMap, missionLineups, normalizeRoster} from './orchard-game.mjs';

export function battleTypes(roster,mode,mapId){
    const enemies=missionLineups(roster,mode,mapId)?.flat()??roster.enemy;
    return [...new Set([...roster.friendly,...enemies])];
}

// Group repeated tank types in first-seen order so lineups can be read at a
// glance while keeping the original seat indexes for the player's lead vehicle.
export function groupLineup(types=[]){
    const groups=[],byType=new Map();
    for(const [index,type] of types.entries()){
        let group=byType.get(type);
        if(!group){
            group={type,count:0,indexes:[]};
            byType.set(type,group);
            groups.push(group);
        }
        group.count++;
        group.indexes.push(index);
    }
    return groups;
}

const sameList=(a,b)=>a.length===b.length&&a.every((value,index)=>value===b[index]);

export function sameLineup(a,b){
    if(!a||!b)return false;
    const left=normalizeRoster(a),right=normalizeRoster(b);
    return left.friendlyFaction===right.friendlyFaction && left.mixed===right.mixed &&
        left.playerIndex===right.playerIndex && sameList(left.friendly,right.friendly) &&
        sameList(left.enemy,right.enemy);
}

// A map always has a default lineup. A saved lineup equal to that default is
// still the map default, so restoring a default does not look like a custom setup.
export function resolveMapLineup(mapId,saved=null){
    const fallback=normalizeRoster(defaultRosterForMap(mapId));
    if(!saved)return {roster:fallback,origin:'map'};
    const roster=normalizeRoster(saved);
    return {roster,origin:sameLineup(roster,fallback)?'map':'saved'};
}

export function lineupSize(friendly=[],enemy=[]){
    return friendly.length+'v'+enemy.length;
}

export function lineupTags(types=[]){
    return groupLineup(types).map(({type,count})=>{
        const tag=vehicles[type]?.tag??type;
        return count>1?tag+' ×'+count:tag;
    }).join(' / ');
}
