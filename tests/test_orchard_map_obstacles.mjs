import assert from 'node:assert/strict';
import test from 'node:test';
import {beginGame,createGame,stepGame} from '../lib/orchard-game.mjs';
import {gateContact} from '../lib/orchard-gates.mjs';
import {maps} from '../lib/orchard-maps.mjs';
import {syncTankRig} from '../lib/orchard-rig.mjs';
import vehicles from '../lib/orchard-vehicles.json' with {type:'json'};

// A panel, a loose case, and a straight approach across a real bank on each map.
const sites={
    town:['fence-3-0','case-1',-72,52],
    quayside:['fence-0','case-0',-78,25],
    windmill:['fence-2-0','case-1',-30,37.5],
    airfield:['fence-0','case-0',0,28]
};
const roster={mixed:true,friendly:['panzer4','t34'],enemy:['sherman']};

for(const [id,[panel,crate,x,z]] of Object.entries(sites)){
    const {board}=maps[id];
    for(const name of [panel,crate]){
        test(`${id} AI follows the lead vehicle through ${name}`,()=>{
            const gate=board.gates.find(g=>g.id===id+'-'+name);
            const angle=gate.angle+Math.PI/2;
            const position=m=>({x:gate.x-gate.s*m,z:gate.z+gate.c*m});
            const progress=v=>(v.z-gate.z)*gate.c-(v.x-gate.x)*gate.s;
            const s=createGame(77,roster,'normal',id,'classic');
            const p=s.player,ai=s.allies[0];
            Object.assign(p,position(-5.5),{angle});
            Object.assign(ai,position(-13),{angle,order:{kind:'hold'}});
            Object.assign(s.enemies[0],{trackTimer:900,nextShotAt:1000});
            beginGame(s);
            for(let i=0;i<560 && progress(p)<16;i++)stepGame(s,{drive:1});
            assert.ok(progress(p)>12 && s.brokenGates[gate.id]);
            const impact=structuredClone(s.brokenGates[gate.id]);
            stepGame(s,{orders:[{kind:'move',ids:[ai.id],...position(7)}]});
            let inOpening=false;
            for(let i=0;i<1050 && progress(ai)<5.4;i++){
                stepGame(s);
                if(gateContact(gate,ai.x,ai.z,ai.angle,vehicles[ai.type],0,0)!==null)inOpening=true;
            }
            assert.ok(inOpening && progress(ai)>=5.4);
            assert.deepEqual(s.brokenGates[gate.id],impact);
            assert.deepEqual(s.events.filter(e=>e.kind==='gateBreak' && e.gateId===gate.id).map(e=>e.unitId),[p.id]);
        });
    }

    test(`${id} tank crests a low bank and descends its far side`,()=>{
        const s=createGame(90,roster,'normal',id,'classic'),p=s.player;
        Object.assign(p,{x,z:z-7,angle:Math.PI/2});
        beginGame(s);
        const base=board.terrainHeight(p.x,p.z);
        let peak=base;
        for(let i=0;i<480 && p.z<z+6;i++){
            stepGame(s,{drive:1});
            peak=Math.max(peak,board.terrainHeight(p.x,p.z));
        }
        assert.ok(p.z>=z+6);
        assert.ok(peak>base+.45 && peak>board.terrainHeight(p.x,p.z)+.45);
    });
}

test('straddling a seam opens both touched panels and leaves the rest standing',()=>{
    const s=createGame(77,roster,'normal','windmill','classic');
    const panels=maps.windmill.board.gates.slice(0,3);
    const [a,b]=panels;
    Object.assign(s.player,{x:(a.x+b.x)/2+a.s*4,z:(a.z+b.z)/2-a.c*4,angle:a.angle+Math.PI/2});
    beginGame(s);
    for(let i=0;i<240;i++)stepGame(s,{drive:1});
    assert.deepEqual(Object.keys(s.brokenGates).sort(),[a.id,b.id]);
    assert.equal(s.brokenGates[a.id].time,s.brokenGates[b.id].time);
});

test('tracked tanks climb over low street obstacles with suspension pitch and lift, while tall barriers and wheeled limits still hold',()=>{
    const makeRig=spec=>({
        turret:{rotation:{y:0}},pivot:{position:{x:0},rotation:{z:0}},slide:{position:{x:0}},
        wheels:[],belts:[],body:{rotation:{x:0,z:0},position:{y:0}},
        group:{rotation:{order:'XYZ',x:0,z:0}},spec
    });
    // Tracked tank climbs 0.65m town boundary fence (-33.5, 1.1) and 0.70m farm cart (8.45, 0.5).
    for(const [bx,bz] of [[-33.5,1.1],[8.45,.5]]){
        const s=createGame(77,{mixed:true,friendly:['sherman'],enemy:['panzer4']},'normal','town','classic');
        const p=s.player,board=maps.town.board,spec=vehicles[p.type],rig=makeRig(spec);
        Object.assign(s.enemies[0],{x:90,z:50,trackTimer:900,nextShotAt:1000});
        Object.assign(p,{x:bx,z:bz-5,angle:Math.PI/2});
        beginGame(s);
        let maxRideDelta=0,maxPitch=0;
        const heightAt=(x,z)=>board.rideHeight(x,z,spec);
        for(let i=0;i<360&&p.z<bz+5;i++){
            stepGame(s,{drive:1});
            syncTankRig(rig,p,1/60,s.time,heightAt,true);
            maxRideDelta=Math.max(maxRideDelta,rig.susp.rideY-board.terrainHeight(p.x,p.z));
            maxPitch=Math.max(maxPitch,Math.abs(rig.group.rotation.z));
        }
        assert.ok(p.z>=bz+5,`tracked tank should climb over (${bx}, ${bz}), stopped at z=${p.z.toFixed(2)}`);
        assert.ok(maxRideDelta>.25,`expected hull lift over obstacle, got ${maxRideDelta.toFixed(3)}`);
        assert.ok(maxPitch>.03,`expected pitch tilt climbing obstacle, got ${maxPitch.toFixed(3)}`);
    }
    // Wheeled recon climbs <= 0.60m curb at quayside (-20, -42) but stops at 0.70m town cart (8.45, 0.5).
    {
        const q=createGame(77,{mixed:true,friendly:['sdkfz222'],enemy:['sherman']},'normal','quayside','classic');
        Object.assign(q.enemies[0],{x:90,z:50,trackTimer:900,nextShotAt:1000});
        Object.assign(q.player,{x:-20,z:-46,angle:Math.PI/2});
        beginGame(q);
        for(let i=0;i<240&&q.player.z<-38;i++)stepGame(q,{drive:1});
        assert.ok(q.player.z>=-38,'sdkfz222 should climb over 0.60m quayside curb');

        const t=createGame(77,{mixed:true,friendly:['sdkfz222'],enemy:['sherman']},'normal','town','classic');
        Object.assign(t.enemies[0],{x:90,z:50,trackTimer:900,nextShotAt:1000});
        Object.assign(t.player,{x:8.45,z:-4.5,angle:Math.PI/2});
        beginGame(t);
        for(let i=0;i<240;i++)stepGame(t,{drive:1});
        assert.ok(t.player.z<.5,'sdkfz222 should still be stopped by 0.70m farm cart');
    }
    // Tall walls (>= 1.2m), station vertical 1.0m platform wall and deep water remain blocking.
    {
        const wall=createGame(77,{mixed:true,friendly:['tiger2'],enemy:['sherman']},'normal','town','classic');
        Object.assign(wall.enemies[0],{x:90,z:50,trackTimer:900,nextShotAt:1000});
        Object.assign(wall.player,{x:-54,z:-27,angle:Math.PI/2});
        beginGame(wall);
        for(let i=0;i<240;i++)stepGame(wall,{drive:1});
        assert.ok(wall.player.z<-22,'tiger2 must stop at 1.25m courtyard masonry wall');

        const deep=createGame(77,{mixed:true,friendly:['sherman'],enemy:['panzer4']},'normal','yanxi','classic');
        Object.assign(deep.enemies[0],{x:90,z:50,trackTimer:900,nextShotAt:1000});
        Object.assign(deep.player,{x:-48,z:12,angle:Math.PI/2});
        beginGame(deep);
        for(let i=0;i<240;i++)stepGame(deep,{drive:1});
        assert.ok(deep.player.z<20,'tank must still be blocked by deep water');
    }
});
