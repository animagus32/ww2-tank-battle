export function treadWidth(spec){
    return spec.wheels?.30:spec.halfWidth>1.5?.72:spec.halfWidth>1.3?.56:.48;
}

// All footprints use the vehicle's longitudinal X and lateral Z axes, in game metres.
export function hullBox(pose,spec){
    return {x:pose.x,z:pose.z,angle:pose.angle,c:Math.cos(pose.angle),s:Math.sin(pose.angle),
        halfX:spec.halfLength,halfZ:spec.halfWidth};
}

// Signed minimum overlap on the two axes of each rectangle. Positive means penetration.
function penetration(box,x,z,angle,spec){
    const px=x-box.x,pz=z-box.z,ox=px*box.c+pz*box.s,oz=pz*box.c-px*box.s;
    const c=Math.cos(angle-box.angle),s=Math.sin(angle-box.angle),ac=Math.abs(c),as=Math.abs(s);
    const l=spec.halfLength,w=spec.halfWidth;
    return Math.min(box.halfX+l*ac+w*as-Math.abs(ox),box.halfZ+l*as+w*ac-Math.abs(oz),
        l+box.halfX*ac+box.halfZ*as-Math.abs(ox*c+oz*s),
        w+box.halfX*as+box.halfZ*ac-Math.abs(oz*c-ox*s));
}

// Clip a straight sweep to the time interval shared by all four separating axes.
// Insetting each projection permits tangential motion when two hulls touch.
export function sweepHull(box,x,z,angle,spec,dx,dz,inset=0,contact=null){
    const px=x-box.x,pz=z-box.z,l=spec.halfLength,w=spec.halfWidth;
    const reach=box.halfX+box.halfZ+l+w+Math.max(0,-inset);
    if(Math.abs(px)>reach+Math.abs(dx)||Math.abs(pz)>reach+Math.abs(dz))return null;
    const gc=box.c??Math.cos(box.angle??0),gs=box.s??Math.sin(box.angle??0);
    const ox=px*gc+pz*gs,oz=pz*gc-px*gs;
    const along=dx*gc+dz*gs;
    dz=dz*gc-dx*gs;
    dx=along;
    const yaw=angle-(box.angle??0),c=Math.cos(yaw),s=Math.sin(yaw),ac=Math.abs(c),as=Math.abs(s);
    const rx=box.halfX+l*ac+w*as,rz=box.halfZ+l*as+w*ac;
    if(Math.abs(ox)>rx-inset+Math.abs(dx)||Math.abs(oz)>rz-inset+Math.abs(dz))return null;
    let enter=0,leave=1;
    function clip(offset,delta,reach,axis){
        reach-=inset;
        if(reach<0)return false;
        if(Math.abs(delta)<1e-12)return Math.abs(offset)<=reach;
        const a=(-reach-offset)/delta,b=(reach-offset)/delta;
        const near=Math.min(a,b);
        if(contact&&near>=enter){
            // The last separating axis to close is the impact normal, from the mover into the obstacle.
            contact.angle=(axis<2?box.angle:angle)+(axis%2)*Math.PI/2+(delta<0?Math.PI:0);
        }
        enter=Math.max(enter,near);
        leave=Math.min(leave,Math.max(a,b));
        return enter<=leave;
    }
    return clip(ox,dx,rx,0) && clip(oz,dz,rz,1)
        && clip(ox*c+oz*s,dx*c+dz*s,l+box.halfX*ac+box.halfZ*as,2)
        && clip(oz*c-ox*s,dz*c-dx*s,w+box.halfX*as+box.halfZ*ac,3) ? enter : null;
}

const tolerance=1e-7;

// Project the touching corner (or a whole edge for parallel hulls) onto the contact plane.
function contactEdge(box,nx,nz,side){
    const u=nx*box.c+nz*box.s,w=nz*box.c-nx*box.s;
    let mid=nx*box.z-nz*box.x,span=0;
    if(Math.abs(u)<tolerance)span=box.halfX;
    else mid-=side*w*Math.sign(u)*box.halfX;
    if(Math.abs(w)<tolerance)span=box.halfZ;
    else mid+=side*u*Math.sign(w)*box.halfZ;
    return {min:mid-span,max:mid+span,depth:nx*box.x+nz*box.z+side*(Math.abs(u)*box.halfX+Math.abs(w)*box.halfZ)};
}

export function hullImpact(from,spec,box,dx,dz){
    const hit={};
    const at=sweepHull(box,from.x,from.z,from.angle,spec,dx,dz,tolerance,hit);
    if(at===null||hit.angle===undefined)return null; // Already interlocked at the start.
    const mover=hullBox(from,spec),nx=Math.cos(hit.angle),nz=Math.sin(hit.angle);
    mover.x+=at*dx;mover.z+=at*dz;
    const a=contactEdge(mover,nx,nz,1),b=contactEdge(box,nx,nz,-1);
    const across=(Math.max(a.min,b.min)+Math.min(a.max,b.max))/2;
    return {x:nx*b.depth-nz*across,z:nz*b.depth+nx*across,nx,nz,angle:hit.angle};
}

export function clearHullMotion(box,from,x,z,angle,spec){
    const dx=x-from.x,dz=z-from.z,yaw=angle-from.angle;
    const old=penetration(box,from.x,from.z,from.angle,spec);
    const limit=Math.max(0,old)+tolerance;
    const end=penetration(box,x,z,angle,spec);
    if(end>limit)return false;
    // A legacy snapshot may start interlocked. Allow retreat out of it, including
    // sliding along a face at constant depth, but never increase the penetration.
    if(old>tolerance && end>=old-tolerance &&
        Math.hypot(x-box.x,z-box.z)<=Math.hypot(from.x-box.x,from.z-box.z))return false;
    if(!yaw)return sweepHull(box,from.x,from.z,angle,spec,dx,dz,limit)===null;

    const radius=Math.hypot(spec.halfLength,spec.halfWidth);
    function clearTurn(start,finish){
        const span=finish-start,mid=(start+finish)/2,heading=from.angle+yaw*mid;
        // During this interval each corner stays within this distance of its
        // mid-heading position, even if both endpoint rectangles clear the corner.
        const arc=radius*Math.abs(yaw)*span/2;
        if(sweepHull(box,from.x+dx*start,from.z+dz*start,heading,spec,dx*span,dz*span,limit-arc)===null)return true;
        if(penetration(box,from.x+dx*mid,from.z+dz*mid,heading,spec)>limit)return false;
        if(arc<tolerance)return true;
        return clearTurn(start,mid) && clearTurn(mid,finish);
    }
    return clearTurn(0,1);
}
