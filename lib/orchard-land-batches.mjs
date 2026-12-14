import {InstancedMesh,Matrix3,Matrix4,Vector3} from '../runtime/vendor/fleet-three.mjs';

// Group nearby copies so frustum and shadow culling can still reject distant scenery.
export function batchStaticLand(root,onInstance){
    root.updateWorldMatrix(true,true);
    const inverseRoot=root.matrixWorld.clone().invert();
    const local=new Matrix4(),center=new Vector3(),groups=new Map();
    function collect(node){
        if(!node.visible || node.userData.gateId || node.userData.millSails)return;
        for(const child of node.children)collect(child);
        if(!node.isMesh || node.isInstancedMesh || node.isSkinnedMesh || node.children.length ||
           node.morphTargetInfluences || Array.isArray(node.material) || node.material.transparent)return;
        local.multiplyMatrices(inverseRoot,node.matrixWorld);
        // Three.js instanced draws share their face winding.
        if(local.determinant()<=0)return;
        // Quantized GLBs can place the mesh origin hundreds of metres from its vertices.
        if(!node.geometry.boundingSphere)node.geometry.computeBoundingSphere();
        center.copy(node.geometry.boundingSphere.center).applyMatrix4(node.matrixWorld);
        // The quayside buildings have thousands of triangles per copy. Tight cells keep
        // a visible facade from pulling an entire street into the color and shadow passes.
        const vertices=node.geometry.index?.count??node.geometry.attributes.position.count;
        const heavy=vertices>3*2048,cellSize=heavy?32:160;
        // Centre the ordinary props' grid on the square. A boundary along each
        // axis split the same street furniture into four draws at the crossroads.
        // Keep the existing bounds for dense facades and distance-faded details.
        const cell=heavy||node.userData.fineDetail?Math.floor:Math.round;
        const cellX=cell(center.x/cellSize),cellZ=cell(center.z/cellSize);
        const key=[cellX,cellZ,node.geometry.id,node.material.id,node.castShadow,node.receiveShadow,
            node.renderOrder,node.layers.mask,node.frustumCulled,!!node.userData.fineDetail].join(',');
        let group=groups.get(key);
        if(!group){group=[];groups.set(key,group);}
        group.push(node);
    }
    collect(root);
    for(const nodes of groups.values()){
        if(nodes.length<2)continue;
        const first=nodes[0],batch=new InstancedMesh(first.geometry,first.material,nodes.length);
        batch.name=first.name;
        batch.castShadow=first.castShadow;
        batch.receiveShadow=first.receiveShadow;
        batch.renderOrder=first.renderOrder;
        batch.layers.mask=first.layers.mask;
        batch.frustumCulled=first.frustumCulled;
        batch.userData.fineDetail=first.userData.fineDetail;
        nodes.forEach((node,i)=>{
            batch.setMatrixAt(i,local.multiplyMatrices(inverseRoot,node.matrixWorld));
            onInstance?.(node,batch,i);
            node.removeFromParent();
        });
        batch.computeBoundingSphere();
        root.add(batch);
    }
}

const hitWorld=new Matrix4(),normalMatrix=new Matrix3();
export function landHitNormal(hit){
    if(hit.instanceId!==undefined){
        hit.object.getMatrixAt(hit.instanceId,hitWorld);
        hitWorld.premultiply(hit.object.matrixWorld);
    }else hitWorld.copy(hit.object.matrixWorld);
    return hit.face.normal.clone().applyNormalMatrix(normalMatrix.getNormalMatrix(hitWorld));
}
