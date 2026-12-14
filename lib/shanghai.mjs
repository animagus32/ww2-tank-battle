import './i18n/bind.js';
import {createGame,HZ,order,step,replay,UNITS,WAVES,BASE_HP,aimTarget} from './shanghai-sim.mjs';
import {REPAIRS,route,canDrive} from './shanghai-field.mjs';
import {makeAudio} from './shanghai-audio.mjs';
import {makeView} from './shanghai-view.mjs';
import {motionFrames} from './shanghai-motion.mjs';
import {teamHUD,sectorName,unitsInBox} from './shanghai-team.mjs';
import {radar} from './shanghai-radar.mjs';
import {makeMenu,objective,hitReport} from './shanghai-menu.mjs';

window.installFleetLanguage();
const $=id=>document.getElementById(id);
const tr=(cn,en)=>document.documentElement.lang==='en'?en:cn;
const put=(el,t)=>{if(el.textContent!==String(t))el.textContent=t;};
const label=(id,cn,en)=>put($(id),tr(cn,en));
const assets=JSON.parse($('shanghai-assets')?.textContent??'{}');
const names={panzer4:['四号','Panzer IV'],sherman:['谢尔曼','Sherman'],t34:['T-34','T-34']};
const roles={panzer4:['德式 · 重击','DE · Power'],sherman:['美式 · 机动','US · Agile'],t34:['苏式 · 坚固','SU · Tough']};
const portraits={
    panzer4:'runtime/bocage/garage/shanghai-panzer4.webp',
    sherman:'runtime/bocage/garage/shanghai-sherman.webp',
    t34:'runtime/bocage/garage/shanghai-t34.webp'
};
const portrait=type=>assets[portraits[type]]??portraits[type];
const clock=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
const finished=()=>state.phase!=='battle';
const audio=makeAudio(assets),map=radar($('radar'));
const soundKey='ww2-fleet.shanghai.audio';
function audioSettings(){
    try{return JSON.parse(localStorage.getItem(soundKey))??{};}
    catch{return {};}
}
const settings=audioSettings();
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const motion=motionFrames();
const touch=matchMedia('(any-pointer:coarse)');
const manual=$('manual'),report=$('report'),city=$('city');
const menu=makeMenu($,tr,preview);
const newBattle=()=>createGame(menu.stage,menu.difficulty);
let state=newBattle(),view,selected=1,speed=1,paused=false,film=null,sound=settings.sound!==false;
let mode='title',camera='overview',last=0,acc=0,failed=false,dirty=true,lastTitle=-1;
let notice='',noticeUntil=0,initialCamera='drive';
let departure=0,priorKills=0;
const playing=()=>(mode==='game'||mode==='replay')&&!paused&&!manual.open&&!report.open&&!finished();
const live=()=>playing()&&!film;
const driving=()=>camera==='drive';
const current=()=>state.slots[selected];
const conquest=()=>state.stage==='conquest';
const group=new Set([selected]);
const hud=teamHUD({$,put,tr,names,portrait,send:sendSite});
let expanded=false;
const keys=new Set();
let press=null,mouseFire=false,touchFire=false,stickId=null,stick={turn:0,throttle:0};
let drag=null;
const locked=()=>document.pointerLockElement===city;
// A tap can start and end between two 30 Hz steps, especially at half speed.
let tap=null;
const markers=[],roster=[],enemies=[],walls=[],zones=[],goals=[];
function button(parent,className,action){
    const el=document.createElement('button');
    el.className=className;el.addEventListener('click',action);parent.append(el);
    return el;
}
function bar(parent,kind){
    const el=document.createElement('i');
    el.className='bar '+kind;
    el.append(document.createElement('em'));parent.append(el);
    return el;
}
function progress(el,n){
    el.style.width=Math.max(0,Math.min(100,100*n))+'%';
}
function notify(message){
    notice=message;noticeUntil=state.time+2.3;
}
function clearInput(keepLock=false){
    if(!keepLock&&locked())document.exitPointerLock();
    $('selectionBox').hidden=true;
    press=stickId=tap=drag=null;keys.clear();mouseFire=touchFire=false;
    stick={turn:0,throttle:0};$('stick').firstChild.style.transform='';
}
function issue(cmd){
    if(!live()||!order(state,cmd))return false;
    dirty=true;
    return true;
}
function showCamera(name){
    if(name==='drive'&&!current()?.type)return;
    if(expanded)showMap(false);
    if(name==='drive')selectGroup([selected]);
    clearInput(name==='drive');
    camera=name;
    if(name==='drive')view.driver.center(film?null:current().aim);
    view.setView(name,state.stage);
    document.body.dataset.camera=name;
    for(const id of ['overview','drive','bridge'])$(id).classList.toggle('active',name===id);
    $('touch').hidden=film||!driving()||!touch.matches;
    $('reserve').hidden=true;
    dirty=true;
}
function updateLens(){
    $('lenses').hidden=!driving();
    const {lens,power,centered}=view.driver;
    $('glass').hidden=!driving()||lens!=='scope';
    if(!driving())return;
    const labels={chase:['跟车','Chase'],turret:['炮塔','Turret'],scope:['瞄准镜','Scope']};
    put($('lens'),tr(...labels[lens]));
    $('lens').title=tr('切换视角 V','Cycle camera V');
    $('power').hidden=lens!=='scope';
    put($('power'),power+'×');
    $('center').hidden=centered&&Math.abs(view.driver.relative(current()))<.001;
    label('center','回正','Center');
    $('center').title=tr('镜头回正 X','Center view X');
}
function adjustLens(action){
    if(!driving()||(!film&&!live()))return;
    const driver=view.driver;
    if(action==='lens')driver.cycle();
    else if(action==='power')driver.zoom(driver.power===2?-1:1);
    else driver.center(film?null:current().heading);
    drag=tap=null;mouseFire=false;
    dirty=true;
}
for(const id of ['lens','power','center'])$(id).onclick=()=>adjustLens(id);
function switchCamera(name){
    if(!film){
        if(!live())return;
        if(name==='drive'&&!current()?.type)return;
        issue({action:'control',id:name==='drive'?selected:null});
    }
    showCamera(name);
    if(name==='drive'&&!film&&!locked()&&!touch.matches&&navigator.userActivation?.isActive)void mouseLook(true);
}
for(const id of ['overview','drive','bridge'])$(id).onclick=()=>switchCamera(id);
function toggle(){switchCamera(driving()?'overview':'drive');}
function releaseMapKeys(){
    if(driving()||!live())return;
    if(state.controlled!==null)issue({action:'control',id:null});
    keys.clear();tap=null;
}
function selectGroup(ids){
    if(!ids.length)return;
    group.clear();
    for(const id of ids)group.add(id);
    selected=ids[0];
    dirty=true;
}
function choose(id,take=false,extend=false){
    if(!state.slots[id]?.type||!film&&!live())return;
    releaseMapKeys();
    if(conquest()&&extend&&!driving()&&!take){
        const ids=new Set(group);
        if(!ids.delete(id))ids.add(id);
        selectGroup([...ids]);
    }else selectGroup([id]);
    if(driving()||take)switchCamera('drive');
    dirty=true;
}
function checkSelection(){
    for(const id of group)if(!state.slots[id]?.type)group.delete(id);
    if(current()?.type){
        if(!group.size)selectGroup([selected]);
        return;
    }
    const next=state.slots[group.values().next().value]??state.slots[state.controlled]??state.slots.find(u=>u.type);
    if(!next){
        if(driving())showCamera('overview');
        return;
    }
    if(group.size)selected=next.id;
    else selectGroup([next.id]);
    if(driving()){
        if(conquest()&&state.controlled===selected)showCamera('drive');
        else showCamera('overview');
    }
    if(!film)notify(tr('车辆损失，已切换到友车','Vehicle lost · Switched to ally'));
}
function squad(kind,params={},ids=[...group]){
    if(!live()||!conquest()||!ids.length)return false;
    releaseMapKeys();
    const ok=issue({action:'squad',kind,ids,...params});
    if(!ok)notify(tr('无法执行，请重新选择车辆或地点','Select a vehicle and a reachable destination'));
    return ok;
}
function sendSite(sector){
    if(!conquest()||!live())return;
    // A click while driving reassigns the independent wingman. The player
    // keeps the wheel and the escort stays with the player.
    const available=state.slots.filter(u=>u.type&&u.id!==state.controlled);
    const wing=available.find(u=>u.task!=='follow')??available[0];
    const ids=driving()?(wing?[wing.id]:[]):[...group];
    if(!ids.length)return notify(tr('等待友车归队','Waiting for a teammate'));
    if(squad('capture',{sector},ids))notify(tr('前往 ','Taking ')+sector+' · '+sectorName(sector,tr));
}
function teamOrder(action){
    if(!conquest()||!live())return;
    if(issue({action}))notify(action==='regroup'?tr('全队集合','Regrouping'):tr('恢复跟随与争点','Escort and capture orders restored'));
}
function halt(){
    if(!live()||driving())return;
    if(conquest()){
        if(squad('hold'))notify(tr('原地驻守','Holding position'));
        return;
    }
    releaseMapKeys();issue({action:'stop',id:selected});
}
function showMap(open){
    if(!conquest()&&open)return;
    expanded=open;
    if(open)clearInput();
    $('mapBox').classList.toggle('expanded',open);
    $('mapToggle').setAttribute('aria-expanded',String(open));
    dirty=true;
}
function locate(point){
    if(!point||!view)return;
    showMap(false);
    if(camera!=='overview')switchCamera('overview');
    view.panTo(point.x,point.z);
    dirty=true;
}
function moveTo(point){
    if(!point||!current()?.type||film)return;
    if(driving())switchCamera('overview');
    releaseMapKeys();
    if(conquest()){
        if(squad('move',{x:point.x,z:point.z}))notify(tr('已标记目的地','Destination set'));
        return;
    }
    const ok=issue({action:'move',id:selected,x:point.x,z:point.z});
    notify(ok?tr('正在前往标记位置','Moving to marker'):tr('此处无法通行，请点选道路','Blocked · Choose open ground'));
}
function sendRepair(){
    const u=current();
    if(!u?.type||!live())return;
    if(conquest()){
        if(driving())switchCamera('overview');
        if(squad('repair'))notify(tr('已派往维修区','En route to service'));
        return;
    }
    // Route lengths avoid choosing a nearby pad on the far side of a building.
    const measure=zone=>{
        const points=route(u,zone,state.walls);
        if(!points.length)return Infinity;
        let last=u,total=0;
        for(const p of points){total+=Math.hypot(last.x-p.x,last.z-p.z);last=p;}
        return total;
    };
    const nearest=REPAIRS.map(zone=>({zone,d:measure(zone)})).sort((a,b)=>a.d-b.d)[0];
    if(!Number.isFinite(nearest.d))return notify(tr('暂无可达的维修区','No reachable service zone'));
    moveTo(nearest.zone);
    notify(tr('已派往维修区','En route to service'));
}
function target(id){
    releaseMapKeys();
    if(!driving()&&(conquest()?squad('focus',{target:id}):issue({action:'focus',id:selected,target:id})))notify(tr('已指定追击目标','Pursuing target'));
}
for(let i=0;i<6;i++){
    const marker=button($('markers'),'mark friendly',e=>choose(i,e.detail===2,e.shiftKey||touch.matches));
    marker.append(document.createElement('span'));bar(marker,'');markers.push(marker);
    const el=button($('roster'),'',e=>choose(i,e.detail===2,e.shiftKey||touch.matches));
    const key=document.createElement('b'),img=document.createElement('img');
    img.alt='';key.textContent=i+1;
    el.append(key,img,document.createElement('small'));bar(el,'');
    roster.push(el);
}
const cards=Object.keys(UNITS).map(type=>{
    const card=button($('cards'),'',()=>{
        const free=state.slots.find(u=>!u.type);
        if(issue({action:'reinforce',type})){
            $('reserve').hidden=true;
            if(!driving())choose(free.id);
            notify(tr('援军已抵达','Reinforcements arrived'));
        }else notify(tr('入口拥挤，请稍后再试','Entry blocked · Try again'));
    });
    const img=document.createElement('img');
    img.src=portrait(type);img.alt='';
    card.append(img,document.createElement('strong'),document.createElement('small'));
    return {type,card};
});
for(const zone of REPAIRS)zones.push(button($('markers'),'mark service',()=>moveTo(zone)));
for(let i=0;i<3;i++)walls.push(bar($('markers'),'mark wall'));
function protect(i){
    const goal=state.goals[i],u=current();
    if(!live()||driving()||!u?.type||goal?.status!=='active')return;
    // Select an open street beside the objective, even for a berth over water.
    for(const r of [4,7,10,14]){
        const choices=[[-r,0],[r,0],[0,-r],[0,r]].map(([dx,dz])=>({x:goal.x+dx,z:goal.z+dz}));
        choices.sort((a,b)=>Math.hypot(a.x-u.x,a.z-u.z)-Math.hypot(b.x-u.x,b.z-u.z));
        const target=choices.find(p=>canDrive(p.x,p.z,state.walls)&&route(u,p,state.walls).length);
        if(target){moveTo(target);return;}
    }
    notify(tr('附近没有可达的道路','No reachable street nearby'));
}
function paintGoals(poses){
    for(let i=0;i<Math.max(goals.length,state.goals.length);i++){
        const goal=poses.goals[i];
        if(goal?.status!=='active'){
            if(goals[i])goals[i].hidden=true;
            continue;
        }
        if(!goals[i]){
            const el=button($('markers'),'mark goal',()=>protect(i));
            el.append(document.createElement('span'));bar(el,'');goals[i]=el;
        }
        const el=goals[i],truck=goal.type==='truck',ship=goal.type==='berth';
        const point=place(el,goal.x,truck?4.1:7,goal.z);
        // Put tags beside the convoy and turbines so they don't cover friendly IDs.
        const anchor=ship?'center':point.x<90?'right':
            point.x>innerWidth-90||truck&&i%2===0?'left':'right';
        if(el.dataset.anchor!==anchor)el.dataset.anchor=anchor;
        el.disabled=!!film||driving();
        el.title=tr('派所选车辆前往附近','Send selected vehicle nearby');
        el.classList.toggle('damaged',goal.hp/goal.maxHp<.4);
        const label=truck?tr('车','Truck '):ship?tr('泊位','Berth '):tr('电站','Power ');
        put(el.firstChild,label+(i+1)+(ship?' · '+clock(Math.ceil(goal.at-state.time)):''));
        progress(el.lastChild.firstChild,goal.hp/goal.maxHp);
    }
}
function place(el,x,y,z){
    const p=view.project(x,y,z);
    el.hidden=!p.visible;
    if(p.visible){el.style.left=p.x+'px';el.style.top=p.y+'px';}
    return p;
}
function paintMarkers(poses){
    for(const marker of markers.slice(poses.slots.length))marker.hidden=true;
    for(const u of poses.slots){
        const el=markers[u.id];
        if(!u.type||driving()&&u.id===selected){el.hidden=true;continue;}
        place(el,u.x,4.45,u.z);
        el.classList.toggle('active',group.has(u.id));
        el.classList.toggle('fixing',u.repairing);
        put(el.firstChild,(u.repairing?'+ ':'')+(u.id+1));
        progress(el.lastChild.firstChild,u.hp/u.maxHp);
    }
    for(const [i,el] of walls.entries()){
        const w=state.walls[i];
        if(conquest()||!w?.hp||driving()){el.hidden=true;continue;}
        place(el,w.x,2.4,w.z);progress(el.firstChild,w.hp/w.maxHp);
    }
    for(let i=0;i<state.enemies.length;i++){
        const e=poses.enemies[i],el=enemies[i]??=bar($('markers'),'mark enemy');
        place(el,e.x,3.5,e.z);
        el.classList.toggle('guard',e.type==='guard');
        el.classList.toggle('focus',current()?.focus===e.id);
        progress(el.firstChild,e.hp/e.maxHp);
    }
    for(let i=state.enemies.length;i<enemies.length;i++)enemies[i].hidden=true;
    zones.forEach((el,i)=>{
        if(driving()||film){el.hidden=true;return;}
        const zone=REPAIRS[i],p=place(el,zone.x,.28,zone.z);
        if(p.y<58||p.y>innerHeight-74)el.hidden=true;
        el.classList.toggle('occupied',state.slots.some(u=>u.type&&Math.hypot(zone.x-u.x,zone.z-u.z)<=zone.r));
    });
    if(conquest())hud.paint(poses,view,driving(),film);
    paintGoals(poses);
    paintSight(poses);
}
function paintSight(poses){
    const u=poses.slots[selected],cross=$('cross'),reticle=$('reticle');
    cross.hidden=!driving()||!!film||!u?.type;
    if(cross.hidden)return;
    // Centre dot follows the eye. The second marker follows the actual
    // simulated angle, which can lag the eye when the player turns quickly.
    const target=aimTarget(poses,u,u.aim);
    const x=target?.x??u.x+Math.sin(u.aim)*35,z=target?.z??u.z-Math.cos(u.aim)*35;
    const point=view.project(x,1.45,z);
    reticle.hidden=!point.visible;
    reticle.style.left=point.x+'px';
    reticle.style.top=point.y+'px';
    reticle.classList.toggle('acquired',!!target);
    const cooldown=$('cycle'),ticks=u.cooldown;
    cooldown.hidden=!ticks;
    if(ticks){
        const rate=poses.supportLeft?2:1;
        const left=(Math.ceil(ticks*10/(rate*HZ))/10).toFixed(1);
        put($('cycleText'),tr('装填 '+left+' 秒','Reload '+left+' s'));
        progress($('cycleFill'),1-ticks/Math.round(UNITS[u.type].interval*HZ*.74));
    }
}
function countDown(ticks){return Math.ceil(ticks/HZ)+'s';}
function showStatus(message){
    const hit=message?'':hitReport(state,selected,tr);
    $('notice').classList.toggle('impact',!!hit);
    put($('notice'),message||hit);
}
function renderPanel(){
    const u=current(),classic=state.stage==='classic';
    updateLens();
    $('scoreboard').hidden=!conquest();
    $('stats').hidden=conquest();
    $('mapToggle').hidden=!conquest();
    $('mission').hidden=classic||conquest();
    if(conquest()){
        hud.score(state,clock);
        put($('mapToggle'),expanded?tr('收起 M','Close M'):tr('地图 M','Map M'));
        put($('mapKey'),expanded?tr('点选地图定位镜头','Click to center the camera'):tr('+ 维修　● 敌车','+ Service　● Enemy'));
        $('radar').title=tr('点击地图定位镜头','Click to center the camera');
    }
    const wave=state.wave+'/'+WAVES.length;
    put($('round'),menu.level(state.difficulty)+' · '+tr(wave+' 波','Wave '+wave));
    put($('hp'),state.baseHp);put($('kills'),state.kills);put($('bank'),state.points);
    progress($('hpFill'),state.baseHp/BASE_HP);

    $('hp').parentElement.hidden=state.goals.length>0;
    if(!classic&&!conquest()){
        put($('sector'),menu.name(state.stage));
        put($('objective'),objective(state,tr));
        put($('remaining'),clock(Math.max(0,Math.ceil(state.duration-state.time))));
    }
    put($('speed'),speed+'×');
    put($('pause'),film&&paused?tr('播放','Play'):tr('暂停','Pause'));
    $('drive').disabled=!u?.type;
    for(const el of roster.slice(state.slots.length))el.hidden=true;
    for(const tank of state.slots){
        const el=roster[tank.id];
        el.hidden=!tank.type&&!conquest();
        el.classList.toggle('active',group.has(tank.id));
        if(conquest()){
            hud.vehicle(state,tank,el);markers[tank.id].title=el.title;
            continue;
        }
        el.disabled=false;
        if(!tank.type)continue;
        const name=tr(...names[tank.type]);
        if(el.dataset.type!==tank.type){
            el.dataset.type=tank.type;el.children[1].src=portrait(tank.type);
        }
        el.classList.toggle('damaged',tank.hp/tank.maxHp<.35);
        put(el.children[2],tank.repairing?tr('维修中','Repair'):name);
        el.title=name+'  '+tank.hp+'/'+tank.maxHp;
        markers[tank.id].title=el.title;
        progress(el.lastChild.firstChild,tank.hp/tank.maxHp);
    }
    if(film){
        $('seek').value=state.tick;
        put($('clock'),clock(state.time)+' / '+clock(film.time));
        showStatus(state.tick===film.tick?tr('回放结束','End of replay'):'');
        return;
    }
    $('regroup').hidden=$('spread').hidden=!conquest();
    $('follow').hidden=!conquest()||driving();
    $('follow').disabled=![...group].some(id=>id!==state.leader);
    $('add').hidden=$('support').hidden=conquest();
    const vacant=!conquest()&&state.slots.some(t=>!t.type);
    for(const {type,card} of cards)card.disabled=!vacant||state.points<UNITS[type].cost;
    $('add').disabled=!vacant;
    if(!vacant)$('reserve').hidden=true;
    $('repair').disabled=$('switch').disabled=!u?.type;
    $('regroup').disabled=$('spread').disabled=!u?.type;
    $('stop').hidden=driving();$('stop').disabled=!u?.type;
    put($('switch'),driving()?tr('俯视指挥 C','Command C'):tr('接管驾驶 C','Drive C'));
    let status='';
    if(!conquest()&&state.tick<state.waveStart){
        const time=countDown(state.waveStart-state.tick);
        status=state.wave===1?tr('首波来袭  ','First wave in ')+time:tr('补给 +50　下一波 ','+50 supply · Next wave in ')+time;
    }
    if(state.supportLeft)status=tr('全线支援  ','Rally ')+Math.ceil(state.supportLeft)+'s';
    if(conquest())status=hud.status(state);
    if(state.time<noticeUntil)status=notice;
    if(!conquest()&&!u?.type)status=tr('守军已损失，请呼叫增援','No tanks · Call reserves');
    if(conquest()&&!u?.type){
        const ticks=Math.max(0,Math.min(...state.respawns.filter(t=>t))-state.tick);
        status=tr('等待车辆归队　','Respawn in ')+countDown(ticks);
    }
    showStatus(status);
    $('support').disabled=!!(state.supportCooldown||state.tick<state.waveStart||state.clearTick);
    put($('support'),tr('支援','Rally')+(state.supportCooldown?' '+Math.ceil(state.supportCooldown)+'s':''));
    put($('unitName'),u?.type?(u.id+1)+' · '+tr(...names[u.type]):tr('等待援军','Reserves'));
    const hp=u?.type?u.hp+' / '+u.maxHp:'';
    $('velocity').hidden=!driving()||!u?.type;
    if(driving()&&u?.type)put($('velocity'),Math.round(u.speed*3.6)+' km/h');
    put($('condition'),u?.repairing?tr('维修中 ','Repair ')+hp:hp);
    $('selection').classList.toggle('fixing',!!u?.repairing);
    progress($('vital'),u?.type?u.hp/u.maxHp:0);
    if(conquest()){
        if(group.size>1){
            put($('unitName'),tr('已选 '+group.size+' 辆',group.size+' selected'));
            put($('condition'),[...group].map(id=>id+1).join(' · '));
            const units=state.slots.filter(t=>group.has(t.id));
            progress($('vital'),units.reduce((n,t)=>n+t.hp,0)/units.reduce((n,t)=>n+t.maxHp,0));
        }
        put($('hint'),touch.matches?
            driving()?tr('摇杆驾驶 · 拖动环视 · 点据点派出友车','Drag to look · Tap a site to send an ally'):
                tr('点头像多选 · 点道路移动 · 点据点驻守','Tap portraits to group · Tap road or site'):
            driving()?tr('WASD 驾驶　左键 / 空格开火　1–3 换车　','WASD drive · Click / Space fire · 1–3 switch · ')+
                (locked()?tr('Esc 释放鼠标','Esc unlock'):tr('L 鼠标环视','L mouse look')):
                tr('左键框选　右键下令　右拖旋转　中键平移　双击接管','Drag to select · Right-click orders · Right-drag orbit · Middle pan'));
        return;
    }
    const lookHint=locked()?tr('鼠标环视　Esc 释放','Mouse look · Esc release'):tr('拖动环视　L 锁鼠标','Drag to look · L lock');
    const hint=driving()?
        (touch.matches?tr('摇杆驾驶 · 拖动环视 · 按住开火','Steer · Drag to look · Hold Fire'):
            tr('WASD 驾驶　','WASD drive · ')+lookHint+tr('　V 视角　左键 / 空格开火　Shift + 空格辅助',' · V view · Click / Space fire · Shift + Space assist')):
        (touch.matches?tr('点友车选中　点道路移动　点敌车追击','Tap ally · Tap road to move or enemy to pursue'):
            tr('点道路移动　点敌车追击　方向键直控　双击接管','Click road to move or enemy to pursue · Arrows to steer · Double-click to drive'));
    const left=classic?WAVES[state.wave-1].length-state.spawned+state.enemies.length:0;
    put($('hint'),(classic?tr('本波剩余 '+left+' 辆　·　',left+' left   /   '):'')+hint);
}
function reportText(){
    const over=finished(),won=state.phase==='won',next=won&&menu.next;
    const result=state.goals.length?objective(state,tr):tr('城防 ','City ')+state.baseHp;
    const title=won?(menu.campaign&&!next?tr('战役胜利','Campaign complete'):tr('任务完成','Mission complete')):
        tr('任务失败','Mission failed');
    put($('reportLabel'),menu.name(state.stage)+' · '+menu.level(state.difficulty)+'　/　'+clock(state.time));
    put($('outcome'),over?title:tr('战役暂停','Paused'));
    const total=menu.campaign?tr('　全程击退 ','　Campaign total ')+(priorKills+state.kills):'';
    put($('summary'),tr('第 '+state.wave+' 波　击退 '+state.kills+' 辆　',
        'Wave '+state.wave+'　Stopped '+state.kills+'　')+result+total);
    put($('recordLine'),menu.record(state.stage));
    put($('continue'),next?tr('下一关 · ','Next · ')+menu.name(next):over?tr('重试本关','Retry stage'):tr('继续战役','Resume'));
    if(conquest()){
        put($('outcome'),!over?tr('争夺战暂停','Paused'):state.phase==='draw'?tr('双方战平','Draw'):
            won?tr('争夺战胜利','Victory'):tr('争夺战失利','Defeat'));
        put($('summary'),tr('我方 ','Allies ')+state.score+'　/　'+tr('敌方 ','Enemy ')+state.enemyScore+
            '　·　'+tr('击退 '+state.kills+' 辆',state.kills+' stopped'));
        put($('continue'),over?tr('再战一局','Play again'):tr('继续对局','Resume'));
    }
    $('restart').hidden=over&&!next;
    $('review').disabled=!state.tick;
}
function refresh(){
    dirty=true;
    if(mode==='title')return;
    renderPanel();
    if(report.open)reportText();
}
function translate(){
    menu.translate();hud.translate();
    label('sound',sound?'声音开':'声音关',sound?'Audio on':'Audio off');
    $('sound').setAttribute('aria-pressed',String(sound));
    label('hpLabel','城防','City');label('killLabel','击退','Stopped');label('bankLabel','补给','Supply');
    label('overview','俯视','Map');label('drive','驾驶','Drive');label('bridge','河桥','Bridge');
    label('film','回放','Replay');label('return','返回战局','Back');
    label('restart','重试本关','Retry');label('review','战斗回放','Replay');label('leave','返回选关','Stages');
    label('stop','停车 F','Stop F');label('trigger','开火','Fire');
    label('repair','派往维修 R','Service R');label('add','增援 +','Reserve +');
    label('mapKey','+ 维修区　● 敌车','+ Service　● Enemy');
    for(const el of zones)put(el,tr('+ 维修','+ Service'));
    $('radar').title=tr('点击小地图下达移动命令','Click the map to issue a move order');
    $('seek').setAttribute('aria-label',tr('回放进度','Replay position'));
    $('speed').title=tr('切换倍速','Change speed');
    put($('load'),failed?tr('重新载入','Reload'):view?tr('直接驾驶','Drive now'):tr('正在装载街区…','Loading city…'));
    for(const {type,card} of cards){
        put(card.children[1],tr(...names[type])+' · '+UNITS[type].cost);
        put(card.lastChild,tr(...roles[type]));
    }
    if(failed)put(document.querySelector('#title p'),tr('无法显示三维街区。请检查 WebGL 2 和模型文件后重试。',
        'The city could not load. Check WebGL 2 and the model files and retry.'));
    noticeUntil=0;refresh();
}
function changeMode(next){
    mode=document.body.dataset.mode=next;
    $('title').hidden=next!=='title';
    $('landmarks').hidden=next!=='title'||!conquest();
    if(expanded)showMap(false);
    $('districts').hidden=next!=='title'||menu.camera!=='atlas';
    $('departure').hidden=next!=='ending';
    $('stats').hidden=$('controls').hidden=next==='title'||next==='ending';
    $('playback').hidden=next!=='replay';
    $('command').hidden=next!=='game';
    $('touch').hidden=film||!driving()||!touch.matches;
    $('reserve').hidden=true;
    acc=0;last=0;
    refresh();
}
function preview(){
    state=newBattle();
    if(!conquest()){
        label('mapKey','+ 维修区　● 敌车','+ Service　● Enemy');
        $('radar').title=tr('点击小地图下达移动命令','Click the map to issue a move order');
    }
    view?.setView(menu.camera,state.stage);
    dirty=true;
}
function reset(){
    report.close();
    state=newBattle();film=null;paused=false;selectGroup([1]);speed=1;noticeUntil=0;
    view.driver.reset();
    audio.reset();
    if(sound)startSound();
    changeMode('game');switchCamera(initialCamera);refresh();
}
function syncSound(){
    audio.sync(state,playing(),speed,{camera,selected,heading:view.screenHeading(),offset:view.driver.relative(current())});
}
function pause(){
    if(mode==='title'||mode==='ending'||manual.open)return;
    if(expanded)showMap(false);
    clearInput();
    if(film){
        if(paused&&state.tick===film.tick)seek(0);
        paused=!paused;
    }else if(report.open){
        if(finished())return;
        report.close();paused=false;
    }else{
        paused=true;reportText();report.showModal();
    }
    acc=0;refresh();syncSound();
}
function seek(tick){
    state=replay(film.log,tick,film.stage,film.rules,film.difficulty,view.stepRide);
    checkSelection();audio.reset();acc=0;refresh();
}
$('guide').onclick=()=>{
    if(expanded)showMap(false);
    clearInput();manual.showModal();
    if(view)syncSound();
};
function startSound(){
    try{sound=audio.enable(true);}
    catch(error){console.warn('Shanghai audio',error);sound=false;}
    translate();
}
function saveSound(){
    const prefs={sound,radio:$('radio').checked,volume:Number($('volume').value)};
    try{localStorage.setItem(soundKey,JSON.stringify(prefs));}catch{}
}
$('volume').value=settings.volume??80;
$('radio').checked=settings.radio!==false;
audio.setVolume(Number($('volume').value)/100);
audio.setRadio($('radio').checked);
$('volume').oninput=()=>{
    audio.setVolume(Number($('volume').value)/100);
    saveSound();
};
$('radio').onchange=()=>{audio.setRadio($('radio').checked);saveSound();};
$('sound').onclick=()=>{
    if(sound){sound=audio.enable(false);translate();}
    else startSound();
    saveSound();
};
$('enter').onclick=()=>{if(failed)return location.reload();initialCamera='drive';reset();};
$('commandEntry').onclick=()=>{initialCamera='overview';reset();};
$('switch').onclick=toggle;
$('stop').onclick=halt;
$('regroup').onclick=()=>teamOrder('regroup');
$('spread').onclick=()=>teamOrder('spread');
$('follow').onclick=()=>squad('follow',{},[...group].filter(id=>id!==state.leader));
$('mapToggle').onclick=()=>showMap(!expanded);
$('repair').onclick=sendRepair;
$('support').onclick=()=>issue({action:'support'});
$('add').onclick=()=>{$('reserve').hidden=!$('reserve').hidden;};
$('pause').onclick=pause;
$('speed').onclick=()=>{speed=speed===1?2:speed===2 ? .5 : 1;refresh();};
$('continue').onclick=()=>{
    if(!finished())return pause();
    if(state.phase==='won'&&menu.next){
        priorKills+=state.kills;
        menu.advance();
    }
    reset();
};
$('leave').onclick=()=>{
    report.close();clearInput();audio.reset();
    priorKills=0;paused=false;film=null;
    delete document.body.dataset.camera;
    changeMode('title');
    $(conquest()?'conquest':'free').click();
};
$('restart').onclick=reset;
function showReport(){
    paused=true;
    if(mode==='ending')showCamera(camera);
    changeMode('game');
    reportText();report.showModal();
}
$('skip').onclick=showReport;
report.oncancel=e=>{e.preventDefault();if(!finished())pause();};
let beforeReview;
$('review').onclick=()=>{
    beforeReview={camera,selected,speed,ids:[...group]};
    film=state;report.close();paused=false;
    $('seek').max=film.tick;
    seek(0);changeMode('replay');showCamera('overview');
};
$('seek').oninput=()=>{paused=true;seek(Number($('seek').value));};
$('return').onclick=()=>{
    state=film;film=null;paused=true;
    selected=beforeReview.selected;selectGroup(beforeReview.ids);speed=beforeReview.speed;
    audio.reset();changeMode('game');showCamera(beforeReview.camera);reportText();report.showModal();
};

function nearestUnit(point,list){
    let nearest=null,limit=Infinity;
    for(const u of list){
        if(!u.type)continue;
        const body=view.project(u.x,1.45,u.z),top=view.project(u.x,3.5,u.z);
        if(!body.visible)continue;
        const radius=Math.max(16,Math.hypot(body.x-top.x,body.y-top.y)*1.6);
        const d=Math.hypot(point.x-body.x,point.y-body.y);
        if(d<limit&&d<radius){limit=d;nearest=u;}
    }
    return nearest;
}
function pointOrder(point){
    const ally=nearestUnit(point,state.slots);
    const enemy=nearestUnit(point,state.enemies);
    const location=view.ground(point.x,point.y);
    const site=location&&state.sectors?.find(o=>Math.hypot(o.x-location.x,o.z-location.z)<=o.r);
    if(ally&&point.button!==2)choose(ally.id,false,point.extend);
    else if(enemy)target(enemy.id);
    else if(site)sendSite(site.id);
    else moveTo(location);
}
$('radar').onclick=e=>{
    if(!live()&&!film)return;
    const point=map.world(e.clientX,e.clientY);
    if(conquest())return locate(point);
    if(film)return;
    const ally=state.slots.find(u=>u.type&&Math.hypot(u.x-point.x,u.z-point.z)<3.8);
    if(ally)choose(ally.id);
    else moveTo(point);
};
$('radar').oncontextmenu=e=>{
    e.preventDefault();
    if(!conquest()||!live())return;
    const point=map.world(e.clientX,e.clientY);
    const site=state.sectors.find(o=>Math.hypot(o.x-point.x,o.z-point.z)<=o.r);
    showMap(false);
    if(site)sendSite(site.id);
    else moveTo(point);
};
city.addEventListener('contextmenu',e=>e.preventDefault());
async function mouseLook(silent=false){
    if(locked()){document.exitPointerLock();return;}
    if(!driving()||!live()||expanded)return;
    try{await city.requestPointerLock();}
    catch{if(!silent)notify(tr('鼠标环视不可用，可拖动画面环视','Mouse look unavailable · Drag to look around'));}
}
document.addEventListener('pointerlockchange',()=>{
    if(locked()&&(!live()||!driving()||expanded))document.exitPointerLock();
    drag=null;mouseFire=false;dirty=true;
});
city.addEventListener('pointerdown',e=>{
    if(expanded){showMap(false);return;}
    if(!live()&&!(film&&driving()))return;
    $('reserve').hidden=true;
    const point={x:e.clientX,y:e.clientY};
    if(driving()){
        if(locked()){
            if(e.button===0){mouseFire=true;tap={};}
            return;
        }
        if(drag||![0,2].includes(e.button))return;
        // Decide between a tap, a sustained press and a look gesture before
        // sending a fire command. A swipe must not consume the first shot.
        drag={...point,id:e.pointerId,travel:0,fire:!film&&e.button===0&&e.pointerType==='mouse',at:performance.now()};
        city.setPointerCapture(e.pointerId);
    }else{
        press=e.isPrimary&&e.button!==1?{...point,id:e.pointerId,button:e.button,
            extend:e.shiftKey,selectable:conquest()&&e.pointerType==='mouse'&&e.button===0}:null;
        if(press?.selectable)city.setPointerCapture(e.pointerId);
    }
});
city.addEventListener('pointermove',e=>{
    if(expanded||!live()&&!(film&&driving()))return;
    if(locked()){
        view.driver.look(e.movementX*.0024,e.movementY*.0024*.82);
        return;
    }
    if(drag){
        if(drag.id!==e.pointerId)return;
        const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
        drag.x=e.clientX;drag.y=e.clientY;
        drag.travel+=Math.hypot(dx,dy);
        if(drag.travel>4)mouseFire=false;
        const gain=.0036*(e.pointerType==='touch'?1.32:1);
        view.driver.look(dx*gain,dy*gain*.82);
        return;
    }
    if(press?.id===e.pointerId&&(press.box||Math.hypot(e.clientX-press.x,e.clientY-press.y)>5)){
        if(!press.selectable){press=null;return;}
        press.box=true;
        const box=$('selectionBox');box.hidden=false;
        Object.assign(box.style,{left:Math.min(press.x,e.clientX)+'px',top:Math.min(press.y,e.clientY)+'px',
            width:Math.abs(press.x-e.clientX)+'px',height:Math.abs(press.y-e.clientY)+'px'});
    }
});
window.addEventListener('pointerup',e=>{
    if(drag?.id===e.pointerId){
        if(drag.fire&&drag.travel<=4&&!mouseFire&&live())tap={};
        drag=null;
    }
    if(e.pointerId===stickId){
        stickId=null;stick={turn:0,throttle:0};$('stick').firstChild.style.transform='';
    }
    if(e.target===$('trigger'))touchFire=false;
    if(press?.id===e.pointerId&&live()&&!driving()){
        if(press.box){
            const ids=unitsInBox(state.slots,view.project,press,{x:e.clientX,y:e.clientY});
            selectGroup(press.extend?[...group,...ids]:ids);
        }else pointOrder(press);
    }
    $('selectionBox').hidden=true;
    press=null;
    if(e.target===city||e.pointerType==='mouse')mouseFire=false;
});
window.addEventListener('pointercancel',()=>clearInput());
window.addEventListener('blur',()=>clearInput());
$('trigger').onpointerdown=e=>{
    e.preventDefault();$('trigger').setPointerCapture(e.pointerId);
    touchFire=true;tap={assist:true};
};
function steer(e){
    if(e.pointerId!==stickId)return;
    const rect=$('stick').getBoundingClientRect(),range=rect.width*.37;
    const x=e.clientX-rect.left-rect.width/2,y=e.clientY-rect.top-rect.height/2;
    const length=Math.max(range,Math.hypot(x,y));
    const axis=v=>Math.abs(v/length)<.15?0:v/length;
    stick={turn:axis(x),throttle:axis(-y)};
    $('stick').firstChild.style.transform='translate('+x/length*range+'px,'+y/length*range+'px)';
}
$('stick').onpointerdown=e=>{
    e.preventDefault();stickId=e.pointerId;$('stick').setPointerCapture(e.pointerId);steer(e);
};
$('stick').onpointermove=steer;

const movement=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowDown','ArrowRight','Space'];
document.addEventListener('keydown',e=>{
    if(mode==='title'||manual.open||e.metaKey||e.altKey||e.ctrlKey)return;
    const code=e.code;
    if(mode==='ending'){
        if(code==='Escape'||code==='Space'){e.preventDefault();showReport();}
        return;
    }
    if(code==='KeyP'&&!e.repeat){e.preventDefault();pause();return;}
    if(report.open||e.target===$('seek')&&code!=='KeyM')return;
    if(conquest()&&!e.repeat){
        if(code==='KeyM'||expanded&&code==='Escape'){
            e.preventDefault();showMap(!expanded);return;
        }
        if(code==='KeyG'){teamOrder('regroup');return;}
        if(code==='KeyT'){teamOrder('spread');return;}
    }
    if(expanded)return;
    if(movement.includes(code)&&live()&&current()?.type){
        if(code==='Space'&&!e.repeat)tap={assist:e.shiftKey};
        e.preventDefault();keys.add(code);return;
    }
    if(code==='ShiftLeft'||code==='ShiftRight'){keys.add(code);return;}
    if(e.repeat)return;
    if(code==='KeyC')toggle();
    else if(code==='KeyV')adjustLens('lens');
    else if(code==='KeyX')adjustLens('center');
    else if(code==='KeyL')void mouseLook();
    else if(driving()&&(code==='KeyQ'||code==='KeyE'))keys.add(code);
    else if(code==='KeyR')sendRepair();
    else if(code==='KeyF'&&!driving())$('stop').click();
    else if(/^Digit[1-6]$/.test(code))choose(+code.at(-1)-1,false,e.shiftKey);
    else if(code==='Tab'){
        e.preventDefault();
        const count=state.slots.length;
        for(let j=1;j<=count;j++){
            const id=(selected+(e.shiftKey?-j:j)+count)%count;
            if(state.slots[id].type){choose(id);break;}
        }
    }else if(code==='Space'&&film){e.preventDefault();pause();}
});
document.addEventListener('keyup',e=>keys.delete(e.code));
document.addEventListener('visibilitychange',()=>{
    last=0;clearInput();
    if(document.hidden&&playing())pause();
});
document.addEventListener('fleetlanguagechange',translate);
for(const name of ['pointermove','pointerdown','wheel','touchmove','resize'])
    window.addEventListener(name,()=>{dirty=true;},{passive:true});

function driveInput(){
    const held=(a,b)=>Number(keys.has(a)||keys.has(b));
    const throttle=held('KeyW','ArrowUp')-held('KeyS','ArrowDown')||stick.throttle;
    const turn=held('KeyD','ArrowRight')-held('KeyA','ArrowLeft')||stick.turn;
    const space=keys.has('Space');
    if(!driving()){
        const assist=space||tap;
        if(!throttle&&!turn&&!assist){
            if(state.controlled!==null)issue({action:'control',id:null});
            return;
        }
        if(state.controlled!==selected)issue({action:'control',id:selected});
        const moving=!!(turn||throttle);
        const bearing=moving?Math.atan2(turn,throttle)+view.screenHeading():null;
        issue({action:'drive',bearing,throttle:moving?1:0,fire:!!assist});
        tap=null;
        return;
    }
    if(drag?.fire&&drag.travel<=4&&performance.now()-drag.at>180)mouseFire=true;
    const assist=touchFire||tap?.assist||space&&held('ShiftLeft','ShiftRight');
    const aim=assist?null:view.driver.bearing(current());
    issue({action:'drive',driver:true,throttle,turn,fire:!!(mouseFire||space||touchFire||tap),aim});
    tap=null;
}
function frame(now){
    requestAnimationFrame(frame);
    const delta=last?Math.min((now-last)/1000,.25):0;
    last=now;
    if(mode==='title'){
        if(dirty||(!reduced&&now-lastTitle>40)){
            view.draw(state,reduced?0:now/1000);
            menu.project(view);
            if(conquest())hud.preview(view);
            dirty=false;lastTitle=now;
        }
        return;
    }
    if(mode==='ending'){
        departure=Math.min(6,departure+delta);
        view.draw(state,departure,selected);
        syncSound();
        if(departure>=6)showReport();
        return;
    }
    const before=state.tick;
    const lookRate=driving()&&!report.open&&!manual.open?
        (Number(keys.has('KeyE'))-Number(keys.has('KeyQ')))*1.65:0;
    if(film&&lookRate){view.driver.look(lookRate*delta);dirty=true;}
    if(playing()){
        acc+=delta*speed*HZ;
        while(acc>=1&&!finished()){
            if(!reduced&&acc<2)motion.capture(state);
            if(!film){
                if(lookRate)view.driver.look(lookRate/HZ);
                driveInput();
            }
            step(state);view.stepRide(state);acc--;
            if(!film&&conquest()&&!current()?.type)checkSelection();
            if(film){
                while(film.log[state.log.length]?.tick===state.tick)order(state,film.log[state.log.length]);
                if(state.tick>=film.tick){paused=true;break;}
            }
        }
        checkSelection();
        if(finished()||paused)acc=0;
        if(!film&&finished()){
            clearInput();
            if(state.phase==='won'){
                menu.save(state.kills);
                if(state.stage==='port'){
                    departure=0;
                    changeMode('ending');view.setView('ending',state.stage);
                    view.draw(state,0,selected);syncSound();
                    return;
                }
            }
            showReport();
        }
    }
    if(state.tick!==before)dirty=true;
    if(film&&driving())view.driver.followRecording(state.controlled===selected?state.input.aim:null);
    syncSound();
    const smooth=playing()&&!reduced;
    if(!smooth)motion.reset();
    if(dirty||smooth){
        if(dirty){renderPanel();map.draw(state,selected,group);}
        const poses=smooth?motion.sample(state,acc):state;
        view.draw(poses,0,selected,smooth?acc/HZ:0,film?0:lookRate);
        paintMarkers(poses);
        dirty=false;
    }
}
translate();
makeView(city,assets).then(result=>{
    view=result;view.setView(menu.camera,state.stage);translate();$('enter').disabled=$('commandEntry').disabled=false;
    requestAnimationFrame(frame);
}).catch(error=>{
    console.error(error);
    failed=true;$('enter').disabled=false;translate();
});
