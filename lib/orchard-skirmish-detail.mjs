import {dressIndustry} from './orchard-architecture-industry.mjs';
import {dressTown} from './orchard-architecture-town.mjs';
import * as T from '../runtime/vendor/fleet-three.mjs';
import {buildingSites} from './orchard-skirmish-sites.mjs';
import {parts} from './orchard-scenery-parts.mjs';

export function dressSkirmish(root,board){
    if(board.id==='town'||board.id==='station')batchCrowns(root);
    if(board.id==='town')dressTown(root,board,buildingSites(board));
    if(['station','quayside','airfield'].includes(board.id))
        dressIndustry(root,board,buildingSites(board));
}

export function detailCulling(root){
    const near=[];
    for(const obj of root.children){
        if(!obj.name.startsWith('Close · '))continue;
        if(obj.isInstancedMesh)obj.computeBoundingSphere();
        else if(!obj.geometry.boundingSphere)obj.geometry.computeBoundingSphere();
        const bounds=(obj.isInstancedMesh?obj:obj.geometry).boundingSphere;
        const centre=obj.localToWorld(bounds.center.clone());
        near.push({obj,centre,r:bounds.radius});
    }
    return (camera,low)=>{
        const max=low?32:54;
        for(const {obj,centre,r} of near){
            if(camera.position.distanceToSquared(centre)<(max+r)**2)obj.layers.enable(0);
            else obj.layers.disable(0);
        }
    };
}

function batchCrowns(root){
    const variants=new Map(),inverse=new T.Matrix4(),local=new T.Matrix4();
    const v=new T.Vector3();
    let distant,foliage;
    root.updateWorldMatrix(true,true);
    for(const tree of root.children){
        const border=/^Windbreak[ _]apple/i.test(tree.name);
        if(!border&&!/^(Field[ _]apple|Inner[ _]canopy)/i.test(tree.name))continue;
        const leaves=[];
        tree.traverse(o=>{if(o.isMesh&&/^Leaf /.test(o.material.name))leaves.push(o);});
        if(!leaves.length)continue;
        const key=Number(border)+'/'+leaves.map(o=>o.geometry.id).join('/');
        if(!variants.has(key)){
            const p=parts();
            inverse.copy(tree.matrixWorld).invert();
            for(const leaf of leaves){
                const {attributes,index}=leaf.geometry,pos=attributes.position;
                const tint=leaf.material.color.getHex();
                local.multiplyMatrices(inverse,leaf.matrixWorld);
                const at=i=>v.fromBufferAttribute(pos,index?index.getX(i):i).applyMatrix4(local).toArray();
                for(let i=0;i<(index?.count??pos.count);i+=3)p.face([at(i),at(i+1),at(i+2)],tint);
            }
            if(border){
                p.rod([0,-.26,0],[.09,2.26,0],.226,0x57412c,6,.114);
                for(let i=0;i<4;i++){
                    const a=i*1.571;
                    p.rod([.067,1.39+.09*i,0],[1.12*Math.cos(a),2.83,1.12*Math.sin(a)],.119,0x503d2b,4,.047);
                }
            }
            const crown=p.bake('Orchard crown');
            if(border){
                distant??=crown.material;
                crown.material=distant;
                crown.castShadow=false;
            }else{
                if(!foliage){
                    const original=leaves[0].material;
                    foliage=crown.material;
                    foliage.onBeforeCompile=original.onBeforeCompile;
                    foliage.customProgramCacheKey=original.customProgramCacheKey;
                }
                crown.material=foliage;
            }
            variants.set(key,crown);
        }
        if(border)tree.clear();
        else for(const leaf of leaves)leaf.removeFromParent();
        tree.add(variants.get(key).clone());
    }
}
