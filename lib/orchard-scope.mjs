import {traceAimRay} from './orchard-game.mjs';

export {scopeFov,scopeMotionScale,ownSmokeOpacity} from './orchard-lens.mjs';

export function visibleScopeImpact(state,eye,event){
    if(!event.playerShot || event.shotId===undefined || event.kind==='fire' ||
        state.player.hp<=0 || event.shooterId!==state.player.id)return false;
    if(state.recon?.enabled && !event.friendlyFire && event.targetId!==undefined){
        const target=state.enemies.find(v=>v.id===event.targetId)??state.wrecks.find(v=>v.id===event.targetId);
        if(!target || (!target.friendly && !target.spotted))return false;
    }
    // Sample just above the contact so a ground hit can be seen at a shallow angle.
    const dir={x:event.x-eye.x,y:event.y+.10-eye.y,z:event.z-eye.z};
    const distance=Math.hypot(dir.x,dir.y,dir.z);
    const hit=traceAimRay(state,eye,dir,state.player,distance,0);
    // A collision step can end slightly inside the struck surface.
    return hit.target!=='smoke' && hit.distance>=distance-.34;
}
