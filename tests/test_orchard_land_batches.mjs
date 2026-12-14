import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../runtime/vendor/fleet-three.mjs';
import {batchStaticLand,landHitNormal} from '../lib/orchard-land-batches.mjs';

test('light props across the central crossing share one draw and keep independent transforms',()=>{
    const root=new T.Group(),material=new T.MeshStandardMaterial();
    const prop=new T.PlaneGeometry(),facade=new T.PlaneGeometry(2,2,36,36);
    const props=[],separate=[];
    for(const x of [-4,4])for(const z of [-4,4]){
        for(const [geometry,fine] of [[prop,false],[prop,true],[facade,false]]){
            const mesh=new T.Mesh(geometry,material);
            mesh.position.set(x,0,z);
            mesh.userData.fineDetail=fine;
            root.add(mesh);
            (fine||geometry===facade?separate:props).push(mesh);
        }
    }
    const bindings=new Map();
    batchStaticLand(root,(mesh,batch,i)=>bindings.set(mesh,{batch,i}));
    const {batch}=bindings.get(props[0]);
    assert.equal(batch.count,4);
    assert.equal(bindings.size,4);
    for(const mesh of separate)assert.equal(mesh.parent,root);
    const matrix=new T.Matrix4();
    for(const mesh of props){
        const binding=bindings.get(mesh);
        assert.equal(binding.batch,batch);
        batch.getMatrixAt(binding.i,matrix);
        assert.ok(matrix.equals(mesh.matrix));
    }
});

test('batch by visible geometry location, retaining gates, fine details and shadow flags',()=>{
    const root=new T.Group(),gate=new T.Group();
    root.position.set(3,0,2);
    gate.userData.gateId='gate';
    root.add(gate);
    const wall=new T.PlaneGeometry(2,2).translate(1000,0,0);
    const opaque=new T.MeshStandardMaterial(),glass=new T.MeshStandardMaterial({transparent:true});
    function panel(parent,x,angle=0,material=opaque){
        const mesh=new T.Mesh(wall,material);
        mesh.rotation.y=angle;
        mesh.position.set(x-1000*Math.cos(angle),0,20+1000*Math.sin(angle));
        parent.add(mesh);
        return mesh;
    }
    const first=panel(root,18),second=panel(root,24,.7);
    const gated=panel(gate,14),transparent=panel(root,16,0,glass),distant=panel(root,210);
    const detail=panel(root,12),shadow=panel(root,13);
    detail.userData.fineDetail=true;
    shadow.castShadow=true;
    root.updateMatrixWorld();
    const eye=new T.Vector3(1000,0,0).applyMatrix4(second.matrixWorld);
    const normal=new T.Vector3(0,0,1).applyNormalMatrix(new T.Matrix3().getNormalMatrix(second.matrixWorld));
    const ray=new T.Raycaster(eye.clone().addScaledVector(normal,3),normal.clone().negate());
    batchStaticLand(root);
    root.updateMatrixWorld();
    const batch=root.children.find(node=>node.isInstancedMesh);
    assert.equal(batch.count,2);
    assert.equal(first.parent,null);
    assert.equal(second.parent,null);
    assert.equal(gated.parent,gate);
    for(const node of [transparent,distant,detail,shadow])assert.equal(node.parent,root);
    const [hit]=ray.intersectObject(batch);
    assert.equal(hit.instanceId,1);
    assert.ok(hit.point.distanceTo(eye)<.001);
    assert.ok(landHitNormal(hit).distanceTo(normal)<1e-5);
});
