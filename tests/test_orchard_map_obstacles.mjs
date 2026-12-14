import assert from 'node:assert/strict';
import test from 'node:test';
import {beginGame,createGame,stepGame} from '../lib/orchard-game.mjs';
import {gateContact} from '../lib/orchard-gates.mjs';
import {maps} from '../lib/orchard-maps.mjs';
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
