import test from 'node:test';
import assert from 'node:assert/strict';
import {TECHNICAL_TURNS} from '../lib/tank-race-course.mjs';
import {FIELD,newRace,stepRace} from '../lib/tank-race-sim.mjs';

function staged(distance,speed,vehicle,lane=0) {
    const race=newRace('hard',vehicle);
    race.phase='running';
    Object.assign(race.racers[0],{distance,speed,lane});
    for(const rival of race.racers.slice(1))rival.finish=0;
    return race;
}

test('a single held turn starts one assisted slide before each hairpin and releases on exit',()=>{
    for(const {type,handling} of FIELD)for(const turn of TECHNICAL_TURNS){
        const race=staged(turn.entry-7,handling.cruise,type,-3*turn.direction);
        const manual=structuredClone(race);
        const player=race.racers[0],input={steer:turn.direction,gas:true};
        let starts=0,peak=0;
        while(player.distance<turn.exit+3 && race.time<6){
            const wasSliding=player.autoDrifting,at=player.distance;
            stepRace(race,{...input,autoDrift:true});
            if(!wasSliding && player.autoDrifting){starts++;assert.ok(at<turn.entry);}
            peak=Math.max(peak,player.driftAngle*turn.direction);
        }
        while(manual.racers[0].distance<turn.exit+3 && manual.time<6)stepRace(manual,input);
        assert.equal(starts,1);
        assert.ok(peak>.6 && player.distance>=turn.exit+3 && !player.autoDrifting);
        assert.ok(player.speed>manual.racers[0].speed+1,type+' at '+turn.id);
    }
});

test('assist follows inward steering and grip demand; brakes, a hit or lifting the steering end it',()=>{
    const turn=TECHNICAL_TURNS[0],steer=turn.direction;
    const input={steer,gas:true,autoDrift:true};
    for(const [distance,speed,changes] of [
        [20,32,{}], [turn.apex,10,{}], [turn.apex,25,{steer:-steer}],
        [turn.apex,25,{steer:steer*.1}], [turn.apex,25,{autoDrift:false}],
    ]){
        const race=staged(distance,speed);
        stepRace(race,{...input,...changes});
        assert.equal(race.racers[0].drifting,false);
    }
    const race=staged(turn.apex,24);
    stepRace(race,input);
    assert.ok(race.racers[0].autoDrifting);
    for(const change of [{steer:0},{steer:-steer},{brake:true},{autoDrift:false}]){
        const copy=structuredClone(race);
        stepRace(copy,{...input,...change});
        assert.equal(copy.racers[0].drifting,false);
        assert.equal(copy.racers[0].autoDrifting,false);
    }
    stepRace(race,{...input,drift:true});
    assert.ok(race.racers[0].drifting && !race.racers[0].autoDrifting);
    race.racers[0].hitTime=race.time;
    stepRace(race,input);
    assert.equal(race.racers[0].drifting,false);
});

test('enabling player assist leaves a distant rival on its own difficulty controls',()=>{
    const [mill,,meadow]=TECHNICAL_TURNS;
    const race=staged(mill.apex,25);
    Object.assign(race.racers[1],{finish:null,lane:0,distance:meadow.entry,speed:25});
    const manual=structuredClone(race);
    const input={gas:true,steer:mill.direction};
    let rivalSlid=false;
    for(let i=0;i<30;i++){
        stepRace(race,{...input,autoDrift:true});
        stepRace(manual,input);
        rivalSlid ||= race.racers[1].drifting;
        assert.equal(race.racers[1].autoDrifting,false);
        assert.deepEqual(race.racers[1],manual.racers[1]);
    }
    assert.ok(rivalSlid && race.racers[0].autoDrifting);
    assert.equal(manual.racers[0].drifting,false);
});
