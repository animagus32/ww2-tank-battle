import './i18n/bind.js';
import {makeView} from './tank-race-view.mjs';
import {LAPS, STEP, newRace, order, raceDifficulty, stepRace} from './tank-race-sim.mjs';
import {VEHICLES,raceVehicle} from './tank-race-field.mjs';
import {LENGTH,TECHNICAL_TURNS,wrap} from './tank-race-course.mjs';
import {circuitMap} from './tank-race-map.mjs';
import {raceAudio} from './tank-race-audio.mjs';
import {keyBindings, raceControls} from './tank-race-controls.mjs';

const $=id=>document.getElementById(id);
const intro=[$('description').textContent,$('description').dataset.en];
window.installFleetLanguage();
const tr=(zh,en)=>document.documentElement.lang==='en'?en:zh;
const put=(node,value)=>{if(node.textContent!==value) node.textContent=value;};
const els=Object.fromEntries(['stage','world','card','heading','description','specs','action','result','start','restart',
    'pause','telemetry','touch','signal','rank','lap','clock','speed','reserve','fill','weapon','map','reticle','sound'].map(id=>[id,$(id)]));
for(const id of ['heading','description','action','result','signal','weapon','sound'])els[id].setAttribute('translate','no');
const drawMap=circuitMap(els.map);
for(const el of document.querySelectorAll('[data-course-length]'))el.textContent=String(Math.round(LENGTH));
const driftIndicator=$('drift-indicator'),slipAngle=$('slip-angle'),slipLabel=$('slip-label');
const audio=raceAudio($('race-foley').src),controls=raceControls();
let drawnWidth=0,drawnHeight=0;
let view,failed=false,wasPhase='running',muted=false,notice=null,acc=0,last=0,entered=0,best=null;
const difficultySelect=$('difficulty'),vehicleSelect=$('vehicle'),autoDrift=$('auto-drift'),cornerNote=$('corner-note');
const preferenceKey='ww2-fleet.moulin-rally.difficulty';
const vehicleKey='ww2-fleet.moulin-rally.vehicle';
const autoDriftKey='ww2-fleet.moulin-rally.auto-drift';
for(const v of VEHICLES)vehicleSelect.add(new Option(v.zh,v.type));
try {
    difficultySelect.value=raceDifficulty(localStorage.getItem(preferenceKey));
    vehicleSelect.value=raceVehicle(localStorage.getItem(vehicleKey)).type;
    autoDrift.checked=localStorage.getItem(autoDriftKey)==='on';
} catch {}
let race=newRace(difficultySelect.value,vehicleSelect.value);
function bestKey(race) {
    return 'ww2-fleet.moulin-rally.best-v3.'+race.difficulty+'.'+race.field[0].type;
}
difficultySelect.addEventListener('change',()=>{
    try { localStorage.setItem(preferenceKey,difficultySelect.value); } catch {}
});
autoDrift.addEventListener('change',()=>{
    try { localStorage.setItem(autoDriftKey,autoDrift.checked?'on':'off'); } catch {}
});
vehicleSelect.addEventListener('change',()=>{
    try { localStorage.setItem(vehicleKey,vehicleSelect.value); } catch {}
    if(race.phase==='grid')race=newRace(difficultySelect.value,vehicleSelect.value);
    phaseUI();
});
function clock(time) {
    const tenths=Math.floor(time*10);
    return Math.floor(tenths/600)+':'+String(Math.floor(tenths/10)%60).padStart(2,'0')+'.'+tenths%10;
}
function resultLine(label,value) {
    const row=document.createElement('div'),name=document.createElement('span'),stat=document.createElement('strong');
    name.textContent=label;stat.textContent=value;row.append(name,stat);els.result.append(row);
}
function phaseUI() {
    const phase=race.phase, grid=phase==='grid', paused=phase==='paused', finished=phase==='finished';
    const overlay=grid || paused || finished;
    els.stage.dataset.mode=phase;
    els.card.hidden=!overlay;els.telemetry.hidden=overlay;els.pause.hidden=overlay;els.touch.hidden=overlay;
    els.restart.hidden=!paused;els.specs.hidden=!grid;els.result.hidden=!finished;
    els.description.hidden=finished;
    const selection=raceVehicle(vehicleSelect.value);
    put($('vehicle-label'),grid?tr('参赛车辆','Race tank'):paused?tr('重赛车辆','Restart tank'):tr('下场车辆','Next tank'));
    for(const [i,v] of VEHICLES.entries())put(vehicleSelect.options[i],tr(v.zh,v.en));
    put($('cruise'),String(Math.round(selection.handling.cruise*3.6)));
    put($('nitro-top'),String(Math.round(selection.handling.boostTop*3.6)));
    put($('vehicle-tip'),tr(selection.tipZh,selection.tipEn));
    put($('difficulty-label'),grid?tr('对手难度','Rival difficulty'):paused?tr('重新起跑难度','Restart difficulty'):tr('下场难度','Next race difficulty'));
    if(grid){
        put(els.heading,tr('磨坊拉力赛','Moulin Rally'));
        put(els.description,failed?tr('赛道未能载入。请启用 WebGL 2 后重试。','The circuit could not load. Enable WebGL 2 and retry.'):
            tr(...intro));
        put(els.action,failed?tr('重新载入','Reload'):view?tr('驶入发车区','Start race'):tr('正在装载赛道…','Loading circuit…'));
    }
    if(paused){
        put(els.heading,tr('比赛暂停','Race paused'));
        put(els.description,tr('车辆已停表。继续比赛即可回到刚才的位置。','The clock is stopped. Resume to pick up where you left off.'));
        put(els.action,tr('继续比赛','Resume race'));
    }
    if(finished){
        const r=race.racers[0],place=order(race).indexOf(r)+1;
        put(els.heading,tr('完赛 · 第 '+place+' 名','Finished · P'+place));
        put(els.action,tr('再跑一场','Race again'));
        els.result.replaceChildren();
        resultLine(tr('总用时','Race time'),clock(r.finish));
        resultLine(tr('最快单圈','Fastest lap'),clock(Math.min(...r.lapTimes)));
        resultLine(tr('炮击命中','Cannon hits'),String(r.hits));
        const level=difficultySelect.querySelector(`option[value="${race.difficulty}"]`).textContent;
        resultLine(tr('个人纪录 · ','Best · ')+race.field[0].tag+' · '+level,clock(best??r.finish));
    }
    put(els.sound,muted?tr('声音关','Sound off'):tr('声音开','Sound on'));
    els.sound.setAttribute('aria-pressed',String(!muted));
    if(overlay){els.reticle.hidden=true;cornerNote.hidden=true;put(els.signal,'');}

}
function clearControls() {
    controls.clear();
    document.querySelectorAll('#touch .held').forEach(b=>b.classList.remove('held'));
}
function start() {
    view.resetEffects();
    race=newRace(difficultySelect.value,vehicleSelect.value);best=null;
    try { best=Number(localStorage.getItem(bestKey(race)))||null; } catch {}
    race.phase='countdown';entered=performance.now();acc=0;last=0;notice=null;
    clearControls();audio.unlock();audio.update(race);audio.cue('count');phaseUI();hud(null);els.pause.focus({preventScroll:true});
}
function pause() {
    if(!['running','countdown'].includes(race.phase))return;
    wasPhase=race.phase;race.phase='paused';clearControls();acc=0;
    audio.update(race);phaseUI();els.start.focus({preventScroll:true});
}
function resume() {
    race.phase=wasPhase;last=0;acc=0;audio.unlock();phaseUI();els.pause.focus({preventScroll:true});
}
els.start.addEventListener('click',()=>{
    if(failed){location.reload();return;}
    if(race.phase==='paused')resume();else if(view)start();
});
els.restart.addEventListener('click',start);
els.pause.addEventListener('click',pause);
els.sound.addEventListener('click',()=>{muted=!audio.toggle();phaseUI();});
document.addEventListener('fleetlanguagechange',()=>{phaseUI();drawMap(race,document.documentElement.lang);});
window.addEventListener('blur',pause);
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
window.addEventListener('keydown',event=>{
    const live=['running','countdown'].includes(race.phase);
    if(event.code==='Escape' || event.code==='KeyP'){
        if(event.repeat)return;
        if(live)pause();else if(race.phase==='paused')resume();
        return;
    }
    if(live && keyBindings[event.code] && !(event.ctrlKey||event.metaKey||event.altKey)){
        event.preventDefault();
        if(!event.repeat)controls.press(event.code,keyBindings[event.code],event.timeStamp);
    }
});
window.addEventListener('keyup',event=>controls.release(event.code));
for(const button of document.querySelectorAll('[data-control]')){
    button.addEventListener('pointerdown',event=>{
        event.preventDefault();button.setPointerCapture(event.pointerId);
        controls.press(event.pointerId,button.dataset.control,event.timeStamp);
        button.classList.add('held');
    });
    const release=event=>{
        controls.release(event.pointerId,event.type!=='pointerup');
        if(!controls.touchHeld(button.dataset.control))button.classList.remove('held');
    };
    for(const type of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(type,release);
}
function onTick(input) {
    const prev=race.phase,number=Math.ceil(race.countdown-1e-8);
    stepRace(race,input);
    if(prev==='countdown' && race.phase==='running'){
        controls.clearGesture();
        audio.cue('go');notice={zh:'出发！',en:'Go!',until:1.3};
    } else if(race.phase==='countdown' && number!==Math.ceil(race.countdown-1e-8))audio.cue('count');
    for(const e of race.events) {
        view.effect(e,race.time);
        if(e.kind==='shot' || e.kind==='impact')audio.report(e,race);
        else if(e.id===0)audio.cue(e.kind);
        if(e.kind==='hit' && e.id===0)notice={zh:'中弹减速',en:'Hit · slowed',until:race.time+1.3};
        if(e.kind==='hit' && e.owner===0){
            const rival=race.field[e.id].tag;
            const gain=Math.round(e.nitroGain);
            const amount=gain?'+'+gain+'%':'<1%';
            notice={zh:'命中 '+rival+' · '+(e.nitroGain>0?'氮气 '+amount:'氮气已满'),
                en:'Hit '+rival+' · '+(e.nitroGain>0?'Nitro '+amount:'Nitro full'),until:race.time+1.5};
        }
        if(e.kind==='pad' && e.id===0)notice={zh:'氮气补给',en:'Nitro refill',until:race.time+1.25};
        if(e.kind==='lap' && e.id===0)notice={zh:'圈时 '+clock(race.racers[0].lapTimes.at(-1)),en:'Lap '+clock(race.racers[0].lapTimes.at(-1)),until:race.time+1.8};
    }
    if(prev!==race.phase){
        if(race.phase==='finished'){
            const total=race.racers[0].finish;
            if(best===null || total<best){best=total;try{localStorage.setItem(bestKey(race),String(total));}catch{}}
            clearControls();
        }
        phaseUI();
        if(race.phase==='finished')els.start.focus({preventScroll:true});
    }
}
function showNextTurn(r) {
    const at=wrap(r.distance);
    for(const turn of TECHNICAL_TURNS){
        const ahead=wrap(turn.entry-at),within=at>=turn.entry && at<=turn.apex;
        if(!within && ahead>Math.max(30,r.speed*2.4))continue;
        const label=turn.direction<0?tr('↰ 左急弯','↰ Tight left'):tr('↱ 右急弯','↱ Tight right');
        put(cornerNote,within?label:label+' · '+Math.ceil(ahead/5)*5+' m');
        cornerNote.hidden=false;return;
    }
    cornerNote.hidden=true;
}
function hud(target){
    const r=race.racers[0];
    if(race.phase==='running' || race.phase==='countdown'){
        const position=(order(race).indexOf(r)+1)+' ';
        if(els.rank.firstChild.nodeValue!==position)els.rank.firstChild.nodeValue=position;
        const lap=Math.max(1,Math.min(LAPS,Math.floor(r.distance/LENGTH)+1))+' ';
        if(els.lap.firstChild.nodeValue!==lap)els.lap.firstChild.nodeValue=lap;
        put(els.clock,clock(race.time));put(els.speed,String(Math.round(r.speed*3.6)));
        if(race.phase==='running')showNextTurn(r);
        const degrees=Math.round(Math.abs(r.driftAngle)*180/Math.PI);
        const sliding=r.drifting || degrees>=6,understeer=!sliding && r.cornerScrub>.4;
        driftIndicator.hidden=!sliding && !understeer;
        if(!driftIndicator.hidden){
            const slideLabel=r.autoDrifting?tr('自动漂移','Auto drift'):tr('侧滑角','Slip angle');
            put(slipLabel,understeer?tr('转向不足','Understeer'):slideLabel);
            slipAngle.hidden=understeer;
            if(sliding)put(slipAngle,degrees+'°');
        }
        put(els.reserve,Math.round(r.nitro)+'%');els.fill.style.transform='scaleX('+r.nitro/100+')';
        put(els.weapon,r.cooldown>0?tr('装填 ','Reload ')+r.cooldown.toFixed(1)+' s':tr('● 主炮就绪','● Cannon ready'));
        put(els.signal,race.phase==='countdown'?String(Math.max(1,Math.ceil(race.countdown-1e-8))):
            notice && race.time<notice.until ? tr(notice.zh,notice.en) : '');
    }
    els.reticle.hidden=!target;
    if(target){
        els.reticle.style.left=target.x+'%';els.reticle.style.top=target.y+'%';
        put(els.reticle.lastElementChild,target.tag);
    }
    drawMap(race,document.documentElement.lang);
}
function frame(now) {
    const dt=last?Math.max(0,Math.min(.15,(now-last)/1000)):0;last=now;
    if(race.phase==='running' || race.phase==='countdown'){
        acc+=dt;
        while(acc>=STEP){
            const input=controls.read();
            input.autoDrift=autoDrift.checked;
            onTick(input);
            acc-=STEP;
        }
    }
    if(race.phase!=='paused' || drawnWidth!==els.world.clientWidth || drawnHeight!==els.world.clientHeight){
        drawnWidth=els.world.clientWidth;drawnHeight=els.world.clientHeight;
        hud(view.draw(race,(now-entered)/1000,dt));
    }
    audio.update(race,view.forward);requestAnimationFrame(frame);
}
drawMap(race,document.documentElement.lang);phaseUI();
try {
    view=await makeView(els.world);
    els.start.disabled=false;entered=performance.now();phaseUI();requestAnimationFrame(frame);
} catch(error) {
    console.error(error);failed=true;els.start.disabled=false;phaseUI();
}
