import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {GLTFLoader} from '../runtime/vendor/fleet-three.mjs';
import {MeshoptDecoder} from '../runtime/vendor/meshopt-decoder.mjs';
import {beginGame,createGame,pauseGame,stepGame} from '../lib/orchard-game.mjs';
import {mapList,boardOf,getMap} from '../lib/orchard-maps.mjs';
import {battleModeList} from '../lib/orchard-modes.mjs';
import {townSites} from '../lib/orchard-skirmish-sites.mjs';
import {stepDestruction,triggerSite} from '../lib/orchard-destruction.mjs';
import {bindTownDestruction} from '../lib/orchard-land.mjs';
import {batchStaticLand} from '../lib/orchard-land-batches.mjs';
import {dressSkirmish} from '../lib/orchard-skirmish-detail.mjs';
import {landMotion} from '../lib/orchard-land-motion.mjs';
import {debrisLimit} from '../lib/orchard-debris.mjs';
import {findRoute} from '../lib/orchard-path.mjs';
import vehicles from '../lib/orchard-vehicles.json' with {type:'json'};

const counts={town:30,station:34,quayside:218,windmill:11,airfield:24,yanxi:35};
const buildings=board=>townSites(board).all.filter(t=>t.building);
const game=(map,mode='respawn')=>createGame(17,undefined,'normal',map,mode);
function hit(s,point){
    const first=s.events.length;
    if(point)s.events.push({kind:'stone',x:point.x,z:point.z,y:1.5,angle:0});
    stepDestruction(s,1/60,first);
}

test('all four skirmish modes share staged destruction on all six maps, with isolated boards',()=>{
    for(const {board,id} of mapList){
        const site=buildings(board).find(t=>t.kind==='house'&&board.solidAtHeight(t.x,t.z,1.5))??buildings(board)[0];
        const {x,z}=site;
        for(const mode of battleModeList){
            const s=game(id,mode.id);
            const d=s.scenery.destruction;
            assert.equal(boardOf(s),board);
            const seed=s.seed,next=s.id;
            hit(s,site);
            assert.equal(d.objects[site.id].down,false);
            assert.ok(boardOf(s).solidAtHeight(x,z,1.5));
            hit(s,site);
            assert.equal(d.objects[site.id].down,true);
            assert.equal(d.holes.length,1);
            assert.ok(!boardOf(s).solidAtHeight(x,z,1.5));
            assert.ok(board.solidAtHeight(x,z,1.5));
            assert.ok(s.scenery.debris.some(p=>p.kind===(id==='airfield'?'metal':'roof')));
            assert.deepEqual([s.score,s.enemyScore,s.seed,s.id],[0,0,seed,next]);
            assert.equal(boardOf(s).slots,board.slots);
            assert.equal(boardOf(s).changes.some(t=>t.facility),false);
            assert.equal(boardOf(game(id,mode.id)),board);
        }
    }
    const drive=game('yanxi','drive');
    assert.equal(drive.scenery,undefined);
    assert.equal(triggerSite(drive,0),false);
    assert.equal(boardOf(drive),getMap('yanxi').board);
});

test('a moving crew on either side can breach a house without losing armor',()=>{
    for(const role of ['player','ally','enemy']){
        const s=game('town'),house=buildings(boardOf(s)).find(t=>t.kind==='house'&&t.x===-56);
        const v=role==='player'?s.player:role==='ally'?s.allies[0]:s.enemies[0];
        const spec=vehicles[v.type],hp=v.hp;
        beginGame(s);
        let x=house.x-12;
        while(x<house.x&&!boardOf(s).hullContact(x+.01,house.z,0,spec,[]))x+=.01;
        assert.ok(x<house.x);
        const approach=speed=>{
            Object.assign(v,{x,z:house.z,angle:0,speed,driveVelocity:speed});
            stepGame(s,{drive:1});
        };
        const d=s.scenery.destruction;
        approach(2);
        assert.equal(d.objects[house.id],undefined);
        approach(8);
        assert.equal(d.objects[house.id].down,false);
        approach(8);
        assert.equal(d.objects[house.id].down,false);
        s.time+=1.5;
        approach(8);
        assert.equal(d.objects[house.id].down,true);
        assert.equal(v.damage,undefined);
        assert.equal(v.hp,hp);
        assert.equal(boardOf(s).hullContact(house.x,house.z,0,spec,[]),null);
        assert.ok(findRoute(s,v,house).some(p=>Math.hypot(p.x-house.x,p.z-house.z)<1.5));
    }
});

test('a fallen beam blocks only its lifetime, respects occupancy and survives pause and cloning',()=>{
    const s=game('town');
    beginGame(s);
    const d=s.scenery.destruction;
    for(const t of buildings(boardOf(s))){
        if(triggerSite(s,t.id)&&d.blockages.length)break;
    }
    const pile=d.blockages[0];
    assert.ok(pile);
    const occupied=structuredClone(s);
    Object.assign(occupied.player,{x:pile.x,z:pile.z});
    occupied.time=pile.at;
    hit(occupied);
    assert.equal(occupied.scenery.destruction.blockages.length,0);
    s.time=pile.at;
    hit(s);
    assert.ok(pile.active&&boardOf(s).solidAtHeight(pile.x,pile.z,1));
    pauseGame(s);
    const paused=structuredClone(s);
    stepGame(s,{drive:1});
    assert.deepEqual(s,paused);
    const copy=structuredClone(s);
    for(const run of [s,copy]){
        pauseGame(run);
        for(let i=0;i<30;i++)stepGame(run);
    }
    assert.deepEqual(s,copy);
    hit(copy,pile);
    assert.ok(!boardOf(copy).solidAtHeight(pile.x,pile.z,1));
    assert.ok(boardOf(s).solidAtHeight(pile.x,pile.z,1));
    s.time=pile.until;
    hit(s);
    assert.ok(!boardOf(s).solidAtHeight(pile.x,pile.z,1));
    assert.equal(d.blockages.length,0);
});

test('clearing all plots keeps permanent bridges, city gates, slopes and water',()=>{
    for(const map of ['windmill','yanxi']){
        const s=game(map),base=boardOf(s);
        for(const site of buildings(base))assert.ok(triggerSite(s,site.id));
        const current=boardOf(s);
        assert.ok(s.scenery.debris.length<=debrisLimit);
        const checks=map==='windmill'?
            base.props.filter(row=>row[5]==='tower'):
            [[-34,5],[-12,-3],[3,-65],[23,36],[-48,20],[-48,5],[-50,-55]];
        for(const [x,z] of checks){
            for(const key of ['terrainHeight','coverHeight','roadCover','shellCoverHeight','waterAt']){
                assert.equal(current[key]?.(x,z),base[key]?.(x,z));
            }
            for(const h of [1.5,5.5,10])assert.equal(current.solidAtHeight(x,z,h),base.solidAtHeight(x,z,h));
        }
        for(const site of buildings(base)){
            assert.equal(current.solidAtHeight(site.x,site.z,1.5),false);
        }
    }
});

// Textures are irrelevant to geometry. Supply the two browser image APIs
// while parsing the actual compressed scenery and its authored node metadata.
test('each of the 352 registered skirmish sections produces moving geometry and resets',async t=>{
    const previous={Image:globalThis.Image,self:globalThis.self,createImageBitmap:globalThis.createImageBitmap};
    t.after(()=>Object.assign(globalThis,previous));
    globalThis.Image=class {width=1;height=1;set src(value){queueMicrotask(()=>this.onload());}};
    globalThis.self=globalThis;
    globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}});
    for(const {id,board,glb} of mapList){
        const bytes=await readFile(new URL('../runtime/bocage/'+glb,import.meta.url));
        const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
        const {scene}=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
        dressSkirmish(scene,board);
        const view=bindTownDestruction(scene,board,false);
        batchStaticLand(scene,view.bindInstance);
        const animate=landMotion(scene,board),axle=scene.children.find(n=>n.userData.millSails);
        const count=scene.children.length,sites=buildings(board);
        assert.equal(sites.length,counts[id]);
        for(const site of sites){
            const s=game(id),d=s.scenery.destruction;
            s.time=1;
            const mill=axle&&site.plot===0;
            if(mill)animate(1,d);
            hit(s,site);
            assert.equal(s.events[0].siteId,site.id);
            if(!d.objects[site.id].down){
                assert.ok(view.update(s,1.4));
                if(mill){
                    const angle=axle.rotation.z;
                    animate(2,d);
                    assert.equal(angle,axle.rotation.z);
                }
                s.time=2;
                hit(s,site);
            }
            assert.ok(d.objects[site.id].down);
            assert.equal(boardOf(s).solidAtHeight(site.x,site.z,1.5),false);
            d.blockages.length=0;
            assert.ok(view.update(s,s.time+.5),id+' plot '+site.id);
            const fragment=scene.children[count];
            assert.ok(fragment.visible);
            const pos=fragment.geometry.attributes.position;
            assert.ok(pos.count>0&&pos.array.every(Number.isFinite));
            const version=pos.version;
            view.update(s,s.time+3);
            assert.ok(pos.version>version);
            view.clear();
            assert.equal(scene.children.length,count);
            if(mill)assert.ok(axle.children.every(m=>m.visible));
        }
        view.dispose();
    }
});

test('destroyed buildings on station, quayside, airfield and town clear exterior eaves, break fallen beams and stay separate from intact neighbors',()=>{
    const cases=[
        ['station',0],['station',9],['station',18],
        ['quayside',3],['quayside',15],['quayside',19],['quayside',20],['quayside',22],
        ['airfield',0],['airfield',10],
        ['town',1]
    ];
    for(const [map,siteId] of cases){
        const s=game(map,'classic');
        beginGame(s);
        s.allies=[];
        s.enemies=[s.enemies[0]];
        Object.assign(s.enemies[0],{disabledUntil:999,x:-999,z:-999});
        const site=townSites(boardOf(s)).all[siteId];
        let dirAngle=site.angle,placed=false;
        for(const offset of [0,Math.PI,Math.PI/2,-Math.PI/2]){
            const ang=site.angle+offset,ca=Math.cos(ang),sa=Math.sin(ang);
            const extent=Math.abs(ca*site.c+sa*site.s)*site.halfX+Math.abs(sa*site.c-ca*site.s)*site.halfZ;
            const px=site.x-(extent+6.5)*ca,pz=site.z-(extent+6.5)*sa;
            if(boardOf(s).inField(px,pz)&&!boardOf(s).hullContact(px,pz,ang,vehicles[s.player.type],s.bricks)){
                Object.assign(s.player,{x:px,z:pz,angle:ang,gun:ang,pitch:0});
                dirAngle=ang;placed=true;break;
            }
        }
        assert.ok(placed,`clear approach for ${map} site ${siteId}`);
        assert.ok(triggerSite(s,site.id));
        for(let i=0;i<90;i++)stepGame(s,{});
        const hadBeam=s.scenery.destruction.blockages.length>0;
        const ca=Math.cos(dirAngle),sa=Math.sin(dirAngle);
        for(let i=0;i<360;i++)stepGame(s,{drive:1});
        const passed=(s.player.x-site.x)*ca+(s.player.z-site.z)*sa;
        assert.ok(passed>1,`${map} site ${siteId} (${site.kind}) blocked at ${passed.toFixed(1)}m`);
        if(hadBeam)assert.equal(s.scenery.destruction.blockages.length,0,`${map} beam should shatter on tank contact`);
    }
    // Multi-section bay clearing must leave adjacent intact bay solid until destroyed.
    const air=game('airfield','classic');
    const [bay0,bay1]=townSites(boardOf(air)).all.filter(t=>t.plot===0);
    assert.ok(triggerSite(air,bay0.id));
    assert.equal(boardOf(air).hullContact(bay0.x,bay0.z,bay0.angle,vehicles.sherman,[]),null);
    assert.ok(boardOf(air).hullContact(bay1.x,bay1.z,bay1.angle,vehicles.sherman,[]));
});
