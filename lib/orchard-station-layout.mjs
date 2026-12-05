// Station map data: the level crossing road, the goods spurs and the staging slots.
// Blender coordinates are X east / Y north; the game reads z = -Y.
export const STATION_CROSSING_X=12;      // the station road crosses the line here
export const STATION_STAGING_Z=48;       // southern staging road (Blender northing -48)
export const STATION_WEST_LANE_X=-62;    // west farm lane
export const STATION_EAST_SPUR_X=58;     // goods yard spur
export const STATION_EAST_LINK_X=70;     // eastern connector road

/** Staging slots on the station map, in the order the arena builder draws them. */
export function stationSpawnCandidates(west){
    const sign=west?-1:1;
    const angle=west?0:Math.PI;
    const candidates=[];
    // Southern staging road: three columns either side of the map centre line.
    for(const xOff of [68,78,88])for(const side of [-1.6,1.6]){
        candidates.push({x:sign*xOff,z:STATION_STAGING_Z+side,angle,band:'center'});
    }
    if(west){
        // Farm lane behind the western houses.
        for(const zOff of [20,27,34,41])for(const side of [-1.5,1.5]){
            candidates.push({x:STATION_WEST_LANE_X,z:zOff+side,angle:0,band:'south'});
        }
    }else{
        // Goods spur behind the shed, then the eastern connector road.
        for(const zOff of [4,11])for(const side of [-1.5,1.5]){
            candidates.push({x:STATION_EAST_SPUR_X,z:zOff+side,angle:Math.PI,band:'north'});
        }
        for(const zOff of [18,25,32,39])for(const side of [-1.5,1.5]){
            candidates.push({x:STATION_EAST_LINK_X,z:zOff+side,angle:Math.PI,band:'north'});
        }
    }
    return candidates;
}
