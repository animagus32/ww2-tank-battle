import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Group,Vector3} from '../runtime/vendor/fleet-three.mjs';
import {getMap} from '../lib/orchard-maps.mjs';
import {buildingSites} from '../lib/orchard-skirmish-sites.mjs';
import {batchStaticLand} from '../lib/orchard-land-batches.mjs';
import {detailCulling} from '../lib/orchard-skirmish-detail.mjs';
import {dressTown} from '../lib/orchard-architecture-town.mjs';
import {dressIndustry} from '../lib/orchard-architecture-industry.mjs';

// Isolate the additions so a surviving GLB wall cannot mask a detached facade.
const districts=[
    ['town',dressTown,'church','house','hall'],
    ['station',dressIndustry,'station','house','tower','shed'],
    ['quayside',dressIndustry,'warehouse'],
    ['airfield',dressIndustry,'hall','tower','shed'],
];

function checkDetail(root){
    const cull=detailCulling(root),camera={position:new Vector3(1000,0,0)};
    const near=root.children.filter(o=>o.userData.fineDetail);
    assert.ok(near.length);
    cull(camera,false);
    for(const mesh of near){
        assert.ok(!mesh.layers.isEnabled(0));
        assert.ok(!mesh.castShadow);
    }
    const mesh=near[0],sphere=mesh.isInstancedMesh?mesh.boundingSphere:mesh.geometry.boundingSphere;
    camera.position.copy(mesh.localToWorld(sphere.center.clone()));
    cull(camera,true);
    assert.ok(mesh.layers.isEnabled(0));
    camera.position.y+=sphere.radius+42; // Between the mobile and desktop detail ranges.
    cull(camera,true);
    assert.ok(!mesh.layers.isEnabled(0));
    cull(camera,false);
    assert.ok(mesh.layers.isEnabled(0));
}

for(const [map,dress,...kinds] of districts){
    test(map+' architectural details follow their own bay through culling',()=>{
        const {board}=getMap(map),sites=buildingSites(board),root=new Group();
        dress(root,board,sites);
        const originals=[...root.children],examples=new Map();
        for(const mesh of originals){
            const site=sites[mesh.userData.siteId];
            assert.ok(site?.building,mesh.name);
            if(!examples.has(site.kind))examples.set(site.kind,site);
            const g=mesh.geometry;
            assert.equal(g.attributes.color.count,g.attributes.position.count);
            if(!g.boundingSphere)g.computeBoundingSphere();
            const {center,radius}=g.boundingSphere;
            assert.ok(Number.isFinite(radius)&&radius>0);
            const {x,z}=mesh.localToWorld(center.clone());
            assert.ok(Math.hypot(x-site.x,z-site.z)<Math.hypot(site.halfX,site.halfZ)+5,mesh.name+' detached from bay '+site.id);
        }
        for(const kind of kinds)assert.ok(examples.has(kind),kind);

        batchStaticLand(root);
        checkDetail(root);
    });
}
