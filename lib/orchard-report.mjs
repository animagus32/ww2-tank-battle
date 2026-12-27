// After action report for the orchard battle.
// Every number is counted inside the fixed step simulation, so the sheet at the end of a match
// is a record of what really happened rather than a guess from the page.
export function createReport(){
    return {
        player:{
            shots:0,hits:0,pens:0,ricochets:0,nonpens:0,misses:0,
            damageDealt:0,damageTaken:0,collisionDamage:0,kills:0,deaths:0,assists:0,moduleHits:0,longestKill:0
        },
        zones:{front:0,side:0,rear:0,top:0,bottom:0},
        team:{friendlyKills:0,enemyKills:0,friendlyFireDamage:0,friendlyFireKills:0,waveRecovery:0},
        recent:{}
    };
}
export function recordShot(report){
    report.player.shots++;
}
// Ramming contributes to armour loss, never to gun accuracy, penetrations or assists.
export function recordCollision(report,e,driverId){
    if(e.sameTeam&&e.team)report.team.friendlyFireDamage+=e.aDamage+e.bDamage;
    if(driverId!==e.aId&&driverId!==e.bId)return;
    const p=report.player;
    p.damageTaken+=driverId===e.aId?e.aDamage:e.bDamage;
    if(!e.sameTeam){
        const dealt=driverId===e.aId?e.bDamage:e.aDamage;
        p.damageDealt+=dealt;
        p.collisionDamage=(p.collisionDamage??0)+dealt;
    }
}
function zoneOf(face){
    if(face==='front')return 'front';
    if(face==='left'||face==='right')return 'side';
    if(face==='rear')return 'rear';
    if(face==='top')return 'top';
    if(face==='bottom')return 'bottom';
    return null;
}
/** Count one impact. Player shots feed the hit list, hits on the player feed the damage taken. */
export function recordImpact(report,event){
    const p=report.player;
    if(event.friendlyFire){
        if(event.team){
            report.team.friendlyFireDamage+=event.damage??0;
            if(event.kind==='wreck'||event.kind==='detonate')report.team.friendlyFireKills++;
        }
        // A round stopped by a friendly vehicle missed its intended opponent.
        if(event.playerShot&&!event.afterRicochet&&event.kind!=='ricochet')p.misses++;
    }else if(event.playerShot){
        if(event.kind==='hit'||event.kind==='wreck'||event.kind==='detonate'){
            p.hits++;
            if((event.damage??0)>0)p.pens++;
            p.damageDealt+=event.damage??0;
            if(event.moduleHit)p.moduleHits++;
            const zone=zoneOf(event.face);
            if(zone)report.zones[zone]++;
        }else if(event.kind==='ricochet')p.ricochets++;
        else if(event.kind==='nonpen')p.nonpens++;
        else p.misses++;
    }
    if(event.targetPlayer){
        p.damageTaken+=event.damage??0;
        if(event.kind==='wreck'||event.kind==='detonate')p.deaths++;
    }
}
/** Remember a damaging hit so an ally can share the credit for the kill that follows. */
export function noteHit(report,targetId,{player,friendly,time}){
    if(targetId===undefined||targetId===null)return;
    const list=report.recent[targetId]??(report.recent[targetId]=[]);
    list.push({player,friendly,time});
    if(list.length>4)list.shift();
}
/** Count a destroyed tank: the player credit, the ally credit and the assist bonus. */
export function recordKill(report,{player,friendly,targetId,distance,time,window=6}){
    if(player){
        report.player.kills++;
        report.player.longestKill=Math.max(report.player.longestKill,distance??0);
    }else if(friendly)report.team.friendlyKills++;
    else report.team.enemyKills++;
    const list=report.recent[targetId];
    if(!list)return;
    if(!player){
        if(friendly&&list.some(hit=>hit.player&&(time??0)-hit.time<=Math.max(window,8)))report.player.assists++;
        return;
    }
    const helpers=new Set();
    for(const hit of list){
        if(hit.player)continue;
        if(!hit.friendly)continue;
        if((time??0)-hit.time>window)continue;
        helpers.add(hit.friendly);
    }
    if(helpers.size)report.player.assists+=helpers.size;
}
export function summarize(report){
    const p=report.player;
    const resolved=p.pens+p.nonpens+p.ricochets;
    return {
        shots:p.shots,
        hits:p.hits,
        accuracy:p.shots?p.hits/p.shots:0,
        penetration:resolved?p.pens/resolved:0,
        damagePerShot:p.shots?(p.damageDealt-(p.collisionDamage??0))/p.shots:0,
        damageDealt:p.damageDealt,
        damageTaken:p.damageTaken,
        kills:p.kills,
        deaths:p.deaths,
        assists:p.assists,
        longestKill:p.longestKill,
        moduleHits:p.moduleHits,
        zones:{...report.zones},
        waveRecovery:report.team.waveRecovery,
        friendlyFireDamage:report.team.friendlyFireDamage,
        friendlyFireKills:report.team.friendlyFireKills,
        friendlyKills:report.team.friendlyKills,
        enemyKills:report.team.enemyKills
    };
}
