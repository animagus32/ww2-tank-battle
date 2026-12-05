import {displayText} from './i18n/translate.mjs';
import {compassBearing,compassLabel} from './orchard-ambient.mjs';
import {
    beginGame,canRefill,createGame,defaultRoster,enemyFactionOf,maxTeamSize,normalizeRoster,
    pauseGame,readyRack,rosterPresets,setDifficulty,stepGame
} from './orchard-game.mjs';
import {battleModeList,defaultBattleMode,getBattleMode,normalizeScoreTarget} from './orchard-modes.mjs';
import {driveKeys,shortcutFor,shortcutHelp} from './orchard-keys.mjs';
import {makeGameView} from './orchard-render.mjs';
import {makeMinimap} from './orchard-minimap.mjs';
import {makeBattleAudio} from './orchard-audio.mjs';
import {defaultMap,getMap,mapList,maps} from './orchard-maps.mjs';
import vehicles from './orchard-vehicles.json' with {type:'json'};

const $=id=>document.getElementById(id),canvas=$('field'),action=$('action');
// 页面模块成功启动的标记：file:// 直接打开时模块会被浏览器拦截，页面据此提示正确打开方式。
window.__fleetPageBooted = true;
const portraits=Object.fromEntries([...document.querySelectorAll('[data-portrait]')].map(img=>[img.dataset.portrait,img.src]));
const factionNames={us:'美军',de:'德军',su:'苏军',it:'意军'};

// 装载浮层：三维资源还在解码时，页面先给出可读的进度，车库面板同时可用。
const loadOverlay=$('load-overlay'),loadStage=$('load-stage'),loadFill=$('load-fill');
const loadPercent=$('load-percent'),loadDetail=$('load-detail');
const loadParts={tanks:'坦克模型',map:'战场地形',prop:'炮弹模型'};
function showLoadProgress(info){
    if(!loadOverlay)return;
    loadOverlay.hidden=false;
    const percent=Math.round(info.ratio*100);
    loadFill.style.width=percent+'%';
    loadPercent.textContent=percent+'%';
    const part=loadParts[info.file]??'';
    // The last report closes the file that was just decoded, so the wording stays put.
    if(info.phase!=='done')loadStage.textContent=displayText((info.phase==='parse'?'正在解析':'正在下载')+part+'…');
    if(info.imageTotal&&(info.phase==='parse'||info.phase==='done')){
        loadDetail.textContent=displayText('已解码 {n}/{m} 张贴图'.replace('{n}',info.textures).replace('{m}',info.imageTotal));
    }else if(info.phase==='download'&&info.total){
        loadDetail.textContent=displayText('已下载 {a} / {b} MB'
            .replace('{a}',(info.loaded/1048576).toFixed(1)).replace('{b}',(info.total/1048576).toFixed(1)));
    }else{
        loadDetail.textContent=displayText('编组面板可先行配置');
    }
}
function hideLoadProgress(){
    if(loadOverlay)loadOverlay.hidden=true;
}

const difficulty=$('difficulty'),difficultyKey='orchard.difficulty',rosterKey='orchard.roster',mapKey='orchard.map';
const modeKey='orchard.mode';
const scoreTargetKey='orchard.scoreTarget';
const scoreTargetInput=$('score-target');
const compass=$('compass'),compassCtx=compass?.getContext('2d');
const threatArrows=$('threat-arrows'),hitDirection=$('hit-direction');
const speedValue=$('speed-value'),gearValue=$('gear-value'),pitchValue=$('pitch-value');
let lastCompass=-999,arrowPool=[],hitDirectionUntil=0;
let savedDifficulty,savedRoster,savedMap,savedMode,savedScoreTarget;
try { savedDifficulty=localStorage.getItem(difficultyKey); } catch { /* Storage may be unavailable offline. */ }
try {
    const raw=localStorage.getItem(rosterKey);
    if(raw)savedRoster=JSON.parse(raw);
} catch { /* Storage may be unavailable offline. */ }
try { savedMap=localStorage.getItem(mapKey); } catch { /* Storage may be unavailable offline. */ }
try { savedMode=localStorage.getItem(modeKey); } catch { /* Storage may be unavailable offline. */ }
try { savedScoreTarget=localStorage.getItem(scoreTargetKey); } catch { /* Storage may be unavailable offline. */ }
// The points a match is won on. The mode preset is the default, the player may pick another.
let scoreTarget=normalizeScoreTarget(savedScoreTarget);
if(scoreTargetInput)scoreTargetInput.value=String(scoreTarget);
scoreTargetInput?.addEventListener('change',()=>{
    scoreTarget=normalizeScoreTarget(scoreTargetInput.value);
    scoreTargetInput.value=String(scoreTarget);
    try { localStorage.setItem(scoreTargetKey,String(scoreTarget)); } catch { /* Keep the session choice. */ }
    // The goal line follows the number, also in a match that is already running.
    if(state.rules?.scoreTarget>0)state.rules.scoreTarget=scoreTarget;
    dirty=true;hud();
});

const modeSelect=$('mode-choice');
for(const mode of battleModeList){
    const option=document.createElement('option');
    option.value=mode.id;option.textContent=displayText(mode.label);
    modeSelect.append(option);
}
let playMode=getBattleMode(savedMode).id;
modeSelect.value=playMode;
modeSelect.disabled=true;
modeSelect.addEventListener('change',()=>{
    if(state.mode!=='ready'){modeSelect.value=playMode;return;}
    playMode=getBattleMode(modeSelect.value).id;
    try { localStorage.setItem(modeKey,playMode); } catch { /* Keep the session choice. */ }
    if(view)reset(false);
    modeSelect.value=playMode;
});

let currentMap=getMap(maps[savedMap]?savedMap:defaultMap);
const mapSelect=$('map-choice');
for(const entry of mapList){
    const option=document.createElement('option');
    option.value=entry.id;option.textContent=displayText(entry.name);
    mapSelect.append(option);
}
mapSelect.value=currentMap.id;
$('heading-note').textContent=currentMap.heading;
$('feedback').textContent=displayText('正在装载'+currentMap.name+'…');
mapSelect.addEventListener('change',()=>switchMap(mapSelect.value));
let roster=normalizeRoster(savedRoster??defaultRoster);
let state=createGame(undefined,roster,savedDifficulty,currentMap.id,playMode,scoreTarget),view,held=new Set(),pointerFire=false;
let aimYaw=state.player.gun,aimPitch=0,follow=true,zoom=false,drag=null,tapFire=false;
let last=0,carry=0,dirty=true,notice='',noticeUntil=0,previousHud='',ready=false,switching=false;
let reloadRequested=false,rosterDirty=false,pendingMap='',loadingRoster=0;
const rosterTypes=r=>[...new Set([...r.friendly,...r.enemy])];
difficulty.value=state.difficulty;

const factionSelect=$('friendly-faction'),mixedInput=$('mixed-factions'),presetBar=$('preset-bar');
const presetButtons=Object.entries(rosterPresets).map(([key,preset])=>{
    const btn=document.createElement('button');
    btn.type='button';btn.textContent=preset.label;btn.disabled=true;btn.dataset.preset=key;
    btn.addEventListener('click',()=>{
        applyRoster({...preset});
    });
    presetBar.append(btn);
    return [key,preset,btn];
});

function saveRoster(){
    try { localStorage.setItem(rosterKey,JSON.stringify(roster)); } catch { /* Keep session roster. */ }
}

function sameList(a,b){return a.length===b.length && a.every((v,i)=>v===b[i]);}
function rosterMatchesPreset(p){
    return roster.friendlyFaction===p.friendlyFaction && roster.mixed===p.mixed &&
        roster.playerIndex===p.playerIndex && sameList(roster.friendly,p.friendly) && sameList(roster.enemy,p.enemy);
}

function renderRoster(){
    const enemyFaction=enemyFactionOf(roster.friendlyFaction);
    $('faction-matchup').textContent=roster.mixed?'自由混编':(factionNames[roster.friendlyFaction]+' vs '+factionNames[enemyFaction]);
    $('friendly-faction-name').textContent=roster.mixed?'自由混编':factionNames[roster.friendlyFaction];
    $('enemy-faction-name').textContent=roster.mixed?'自由混编':factionNames[enemyFaction];
    $('friendly-count').textContent=roster.friendly.length+' / '+maxTeamSize;
    $('enemy-count').textContent=roster.enemy.length+' / '+maxTeamSize;
    mixedInput.checked=roster.mixed;
    factionSelect.value=roster.friendlyFaction;
    for(const [,preset,btn] of presetButtons){
        btn.disabled=false;
        btn.setAttribute('aria-pressed',String(rosterMatchesPreset(preset)));
    }
    const renderSide=(side,list,faction)=>{
        const slotsEl=$(side+'-slots'),pickerEl=$(side+'-picker');
        slotsEl.replaceChildren();
        list.forEach((type,index)=>{
            const spec=vehicles[type];
            const chip=document.createElement('div');
            chip.className='slot-chip'+(side==='friendly'&&index===roster.playerIndex?' is-player':'');
            chip.setAttribute('role','listitem');
            const img=document.createElement('img');img.src=portraits[type]??'';img.alt='';
            const info=document.createElement('div');info.className='slot-info';
            const title=document.createElement('strong');title.textContent=spec.name;
            const meta=document.createElement('small');meta.textContent=spec.role+' · 装甲 '+spec.armor;
            info.append(title,meta);
            chip.append(img,info);
            if(side==='friendly'){
                const driverBtn=document.createElement('button');
                driverBtn.type='button';driverBtn.className='driver-btn';
                const isLead=index===roster.playerIndex;
                driverBtn.textContent=isLead?'★ 座车':'设为座车';
                driverBtn.setAttribute('aria-pressed',String(isLead));
                driverBtn.addEventListener('click',()=>{
                    if(roster.playerIndex===index)return;
                    applyRoster({...roster,playerIndex:index});
                });
                chip.append(driverBtn);
            }
            const removeBtn=document.createElement('button');
            removeBtn.type='button';removeBtn.className='remove-btn';
            removeBtn.textContent='×';removeBtn.title='移出编组';
            removeBtn.disabled=list.length<=1;
            removeBtn.addEventListener('click',()=>{
                if(list.length<=1)return;
                const next=list.slice();next.splice(index,1);
                let playerIndex=roster.playerIndex;
                if(side==='friendly'){
                    if(index===playerIndex)playerIndex=0;
                    else if(index<playerIndex)playerIndex--;
                }
                applyRoster({...roster,[side]:next,playerIndex});
            });
            chip.append(removeBtn);
            slotsEl.append(chip);
        });

        pickerEl.replaceChildren();
        const available=Object.entries(vehicles).filter(([,spec])=>roster.mixed||spec.faction===faction);
        const full=list.length>=maxTeamSize;
        for(const [type,spec] of available){
            const btn=document.createElement('button');
            btn.type='button';btn.className='pick-card';
            btn.disabled=full;
            const img=document.createElement('img');img.src=portraits[type]??'';img.alt='';
            const name=document.createElement('span');name.textContent='+ '+spec.name;
            const detail=document.createElement('small');
            detail.textContent=factionNames[spec.faction]+' · '+spec.role+' · 装甲 '+spec.armor;
            btn.append(img,name,detail);
            btn.addEventListener('click',()=>{
                if(list.length>=maxTeamSize)return;
                applyRoster({...roster,[side]:[...list,type]});
            });
            pickerEl.append(btn);
        }
    };
    renderSide('friendly',roster.friendly,roster.friendlyFaction);
    renderSide('enemy',roster.enemy,enemyFaction);
}

function showLineup(game){
    const friends=[game.player,...game.allies];
    $('friendly-line').textContent='我方 '+friends.length+' 辆　'+friends.map((v,i)=>(i===0?'★ ':'')+vehicles[v.type].tag).join(' / ');
    $('enemy-line').textContent='敌方 '+game.enemies.length+' 辆　'+game.enemies.map(v=>vehicles[v.type].tag).join(' / ');
}

function applyRoster(nextSpec){
    roster=normalizeRoster(nextSpec);
    saveRoster();
    renderRoster();
    if(!view || !ready){
        // The battlefield is still loading, so the new lineup is applied once it is ready.
        rosterDirty=true;
        return;
    }
    const missing=rosterTypes(roster).filter(t=>!view.hasTank(t));
    if(!missing.length){
        loadingRoster++;
        action.disabled=false;
        notice='';noticeUntil=0;
        if(state.mode==='ready')reset(false,state.startSeed);
        else reset(false);
        return;
    }
    const token=++loadingRoster;
    action.disabled=true;
    notice='正在装载新增车型…';noticeUntil=state.time+8;hud();
    view.ensureTanks(missing).then(()=>{
        if(token!==loadingRoster)return;
        action.disabled=false;
        notice='';noticeUntil=0;
        if(state.mode==='ready')reset(false,state.startSeed);
        else reset(false);
    }).catch(err=>{
        if(token!==loadingRoster)return;
        console.error(err);
        action.disabled=false;
        notice='车型载入失败，请重试';noticeUntil=state.time+3;
        dirty=true;hud();
    });
}

factionSelect.addEventListener('change',()=>{
    const next=factionSelect.value;
    if(next===roster.friendlyFaction)return;
    if(roster.mixed){
        // 自由混编时双方名单不再按阵营推导，切换阵营只改标签与出发侧。
        applyRoster({...roster,friendlyFaction:next});
    }else if(roster.friendlyFaction!=='su' && next===enemyFactionOf(roster.friendlyFaction)){
        // 美军与德军之间沿用原「互换阵营」的行为：双方名单对调。
        applyRoster({
            friendlyFaction:next,
            mixed:false,
            friendly:roster.enemy.slice(),
            enemy:roster.friendly.slice(),
            playerIndex:0
        });
    }else{
        // 换到第三阵营（或从苏军换走）：回到该阵营的默认编组。
        applyRoster({friendlyFaction:next,mixed:false});
    }
});
mixedInput.addEventListener('change',()=>{
    applyRoster({...roster,mixed:mixedInput.checked});
});

difficulty.addEventListener('change',()=>{
    setDifficulty(state,difficulty.value);
    try { localStorage.setItem(difficultyKey,state.difficulty); } catch { /* Keep the session setting. */ }
    if(state.mode==='playing')canvas.focus({preventScroll:true});
});
showLineup(state);
renderRoster();

const fixed=1/60;
let drawMap=makeMinimap($('minimap'),currentMap.board);
document.addEventListener('fleetlanguagechange',()=>drawMap(state));

// Switching battlefields loads the next landscape first, so a failed load keeps the old map.
async function switchMap(id){
    const next=getMap(id);
    if(switching||next.id===currentMap.id)return;
    if(!view){
        // The battlefield is still loading: keep the choice and apply it as soon as it is.
        pendingMap=next.id;
        $('heading-note').textContent=next.heading;
        try { localStorage.setItem(mapKey,next.id); } catch { /* Keep the session choice. */ }
        return;
    }
    switching=true;
    mapSelect.disabled=true;
    action.disabled=true;
    notice='正在装载战场…';noticeUntil=state.time+2;hud();
    try{
        await view.setMap(next);
        currentMap=next;
        pendingMap='';
        drawMap=makeMinimap($('minimap'),next.board);
        $('heading-note').textContent=next.heading;
        try { localStorage.setItem(mapKey,next.id); } catch { /* Keep the session choice. */ }
        reset(false);
    }catch(error){
        console.error(error);
        mapSelect.value=currentMap.id;
        notice='战场载入失败 · '+displayText(currentMap.name);
        noticeUntil=state.time+2;
    }finally{
        switching=false;
        mapSelect.disabled=false;
        action.disabled=!ready;
        hud();
    }
}
const keys=new Map(Object.entries(driveKeys));

const channels={fx:{button:$('audio'),label:'音效',on:true},music:{button:$('music'),label:'配乐',on:true}};
let endTail=0,impactUntil=0,priorityImpactUntil=0,hitUntil=0,flashUntil=0,previousModules='';
const reticle=document.querySelector('.reticle'),hitPopups=$('hit-popups'),stageFlash=$('stage-flash'),moduleStatus=$('module-status');
const ammoPips=Array.from({length:readyRack.capacity},()=>$('ammo-pips').appendChild(document.createElement('i')));
const sound=makeBattleAudio($('foley-bank').src,$('score-audio').src,(key,error)=>{
    console.warn('Orchard audio',key,error.message);
    for(const [id,c] of Object.entries(channels)){
        if(key!=='context' && key!==id)continue;
        c.on=false;c.button.textContent='重试'+c.label;c.button.setAttribute('aria-pressed','false');
        sound.setChannel(id,false);
    }
});
for(const [id,c] of Object.entries(channels)){
    c.button.addEventListener('click',()=>{
        c.on=!c.on;c.button.textContent=c.label+(c.on?'开':'关');
        c.button.setAttribute('aria-pressed',String(c.on));sound.setChannel(id,c.on);
    });
}
function startAudio(){
    if(channels.fx.on||channels.music.on)sound.unlock();
    sound.sync(state);
}
const faceNames={front:'正面',left:'左侧',right:'右侧',rear:'后部',top:'顶部',bottom:'底部',inside:''};
const zoneNames={
    upperGlacis:'车体首上',lowerGlacis:'车体首下',tracks:'履带悬挂',hullSide:'车体侧面',
    engine:'动力舱',mantlet:'炮塔正面',turretSide:'炮塔侧面',turretRear:'炮塔后部',
    cupola:'炮塔顶盖',hullRoof:'车体顶部',belly:'车体底盘',inside:''
};
const moduleNames={tracks:'履带受损',engine:'动力受损',transmission:'传动受震',turret:'炮塔受震'};
function showImpact(e){
    let text='',kind='',popupText='',popupKind='';
    const location=zoneNames[e.zone]??(e.part?(e.part==='turret'?'炮塔':'车体')+faceNames[e.face]:'');
    const modLabel=e.moduleHit?moduleNames[e.moduleHit]:'';
    if(e.kind==='hit'||e.kind==='wreck'||e.kind==='detonate'){
        const wreck=e.kind!=='hit',boom=e.kind==='detonate';
        if(e.team){
            text=boom?(e.playerShot?'殉爆 · 敌车弹药被引爆':'友车殉爆击毁敌车'):
                wreck?(e.playerShot?'敌车击毁 +150':'友车击毁敌车'):(e.playerShot?'命中敌车':'友车命中');
            kind=e.playerShot?'confirmed':'cover';
            if(e.playerShot){
                popupText=boom?'殉爆 · 击毁 +150':wreck?'击毁 +150':(modLabel?modLabel+' · −'+e.damage+' 格':'穿透 −'+e.damage);
                popupKind=wreck?'wreck':modLabel?'module':'hit';
            }
        }else{
            text=(e.targetPlayer?'我车':'友车')+(boom?'殉爆':wreck?'被击毁':'受击');
            kind=e.targetPlayer?'damage':'cover';
        }
        text+=' · '+location+' −'+e.damage+' 格';
        if(!wreck && modLabel)text+=' · '+modLabel;
        if(!wreck)text+=' · '+e.hp+'/'+e.maxHp;
    }else if(e.kind==='ricochet'){
        const angleText=Number.isFinite(e.angleDeg)?' '+e.angleDeg+'°':'';
        text=e.playerShot?'跳弹 · 炮弹被敌车装甲弹开':e.team?'友车射击 · 跳弹':
            e.targetPlayer?'跳弹 · 我车装甲弹开来弹':'跳弹 · 友车装甲弹开来弹';
        text+=' · '+location+angleText+' · 0 伤害';
        kind='ricochet';
        if(e.playerShot){popupText='跳弹'+angleText;popupKind='ricochet';}
    }else if(e.kind==='nonpen'){
        text=e.playerShot?'未击穿 · 敌车装甲挡下炮弹':e.team?'友车射击 · 未击穿':
            e.targetPlayer?'未击穿 · 我车装甲挡下来弹':'未击穿 · 友车装甲挡下来弹';
        text+=' · '+location+' · 0 伤害';
        kind='nonpen';
        if(e.playerShot){popupText='未击穿 · '+location;popupKind='nonpen';}
    }else if(e.kind==='brick' && e.playerShot){
        text=e.hp===0?'砖墙击碎　+10':'砖墙受损';kind='cover';
        popupText=e.hp===0?'砖墙 +10':'砖墙受损';popupKind='cover';
    }
    if(!text)return;
    const label=$('impact-note');
    const playerRelated=Boolean(e.playerShot||e.targetPlayer);
    if(playerRelated || e.time>=priorityImpactUntil){
        label.textContent=text;label.dataset.kind=kind;label.hidden=false;
        impactUntil=e.time+(playerRelated?1.65:1.15);
        if(playerRelated)priorityImpactUntil=e.time+1.1;
    }
    if(e.playerShot && ['hit','wreck','detonate','ricochet','nonpen'].includes(e.kind)){
        reticle.dataset.hit=(e.kind==='wreck'||e.kind==='detonate')?'wreck':e.kind==='hit'?(e.moduleHit?'module':'hit'):e.kind;
        reticle.classList.toggle('confirmed',e.kind==='hit'||e.kind==='wreck'||e.kind==='detonate');
        hitUntil=e.time+((e.kind==='wreck'||e.kind==='detonate')?.48:.34);
    }
    if(popupText && hitPopups && view?.projectPoint){
        const proj=view.projectPoint(e.x,e.y+.85,e.z);
        if(proj.visible){
            const el=document.createElement('span');
            el.className='hit-popup';el.dataset.kind=popupKind;el.textContent=popupText;
            el.style.left=Math.max(8,Math.min(92,proj.x)).toFixed(1)+'%';
            el.style.top=Math.max(12,Math.min(86,proj.y)).toFixed(1)+'%';
            el.addEventListener('animationend',()=>el.remove(),{once:true});
            hitPopups.append(el);
            while(hitPopups.children.length>6)hitPopups.firstElementChild.remove();
        }
    }
    if(e.targetPlayer && stageFlash && ['hit','wreck','detonate','ricochet','nonpen'].includes(e.kind)){
        stageFlash.dataset.kind=(e.kind==='hit'||e.kind==='wreck'||e.kind==='detonate')?'damage':'deflect';
        flashUntil=e.time+.24;
    }
    if(e.targetPlayer && hitDirection && ['hit','wreck','detonate','ricochet','nonpen'].includes(e.kind)){
        const raw=e.angle-aimYaw;
        const d=Math.atan2(Math.sin(raw),Math.cos(raw));
        const marker=hitDirection.querySelector('span');
        if(marker){
            placeMarker(marker,d,hitDirection.clientWidth,hitDirection.clientHeight);
            hitDirectionUntil=e.time+.9;
        }
    }
}
function clearControls(){held.clear();pointerFire=false;tapFire=false;reloadRequested=false;drag=null;}
function toggle(lockMouse=true){
    if(!view)return;
    if(['lost','won','draw'].includes(state.mode))return reset(true,undefined,lockMouse);
    if(state.mode==='ready')beginGame(state);else pauseGame(state);
    clearControls();carry=0;dirty=true;hud();canvas.focus({preventScroll:true});
    if(state.mode==='playing'){startAudio();if(lockMouse)void enterMouseLook(true);}else sound.sync(state);
}
function reset(start,seed,lockMouse=start){
    clearControls();aimPitch=0;view.clear();sound.reset();endTail=impactUntil=priorityImpactUntil=hitUntil=flashUntil=0;
    $('impact-note').hidden=true;reticle.classList.remove('confirmed');reticle.dataset.hit='';
    if(stageFlash)stageFlash.dataset.kind='';
    hitPopups?.replaceChildren();
    previousModules='';if(moduleStatus){moduleStatus.hidden=true;moduleStatus.replaceChildren();}
    state=createGame(seed,roster,difficulty.value,currentMap.id,playMode,scoreTarget);
    showLineup(state);aimYaw=state.player.gun;playerAlive=true;
    if(start){beginGame(state);startAudio();}
    carry=0;last=performance.now();dirty=true;notice='';noticeUntil=0;previousHud='';hud();
    if(start){canvas.focus({preventScroll:true});if(lockMouse)void enterMouseLook(true);}
}
action.addEventListener('click',()=>toggle(true));
$('restart').addEventListener('click',()=>reset(true));
$('edit-roster').addEventListener('click',()=>{
    if(!view)return;
    reset(false);
    $('roster-panel').scrollIntoView({behavior:'smooth',block:'nearest'});
});

const minimapBox=document.querySelector('.minimap'),minimapSizeBtn=$('minimap-size');
function toggleMinimapSize(e){
    e?.preventDefault();e?.stopPropagation();
    const expanded=minimapBox.classList.toggle('expanded');
    minimapBox.open=true;
    minimapSizeBtn.textContent=expanded?'还原':'放大';
}
minimapSizeBtn.addEventListener('click',toggleMinimapSize);

function requestReload(){
    if(state.mode==='playing' && canRefill(state.player))reloadRequested=true;
}
$('reload').addEventListener('click',()=>{requestReload();canvas.focus({preventScroll:true});});
function setLens(chase,magnify){
    follow=chase;zoom=magnify;view?.setCamera(follow,zoom);dirty=true;
    $('camera').textContent=follow?'切换至炮塔视角':'切换至后上方跟车';
    $('lens-label').textContent=(follow?'后上方跟车':'炮塔第一人称')+(zoom?' · 远望':'');
    $('zoom').setAttribute('aria-pressed',String(zoom));
}
$('camera').addEventListener('click',()=>setLens(!follow,zoom));
$('zoom').addEventListener('click',()=>setLens(follow,!zoom));
const mouseLook=$('mouse-look');
const supportsMouseLook=Boolean(canvas.requestPointerLock && !matchMedia('(pointer:coarse)').matches);
if(!supportsMouseLook)mouseLook.hidden=true;
let silentLock=false;
// Releasing the mouse through the page keeps Chromium from arming its re-lock cooldown.
async function enterMouseLook(silent=false){
    if(!view || !supportsMouseLook || document.pointerLockElement===canvas || state.mode!=='playing')return;
    silentLock=silent;
    try{await canvas.requestPointerLock();}
    catch{
        if(silent){setTimeout(()=>{silentLock=false;},50);return;}
        silentLock=false;
        notice='浏览器刚释放过鼠标，请稍后再按 L';noticeUntil=state.time+2.4;dirty=true;
    }
}
async function toggleMouseLook(){
    if(!view)return;
    if(document.pointerLockElement===canvas){document.exitPointerLock();return;}
    if(state.mode!=='playing')toggle(false);
    await enterMouseLook(false);
}
mouseLook.addEventListener('click',toggleMouseLook);
document.addEventListener('pointerlockerror',()=>{
    const silent=silentLock;
    silentLock=false;
    if(silent)return;
    notice='浏览器刚释放过鼠标，请稍后再按 L';noticeUntil=state.time+2.4;dirty=true;
});
document.addEventListener('pointerlockchange',()=>{
    silentLock=false;
    const locked=document.pointerLockElement===canvas;
    mouseLook.textContent=locked?'L / Esc 释放鼠标':'鼠标环视 (L)';
    if(!locked){pointerFire=false;drag=null;}
});
let fullscreenPending=false;
async function toggleFullscreen(){
    fullscreenPending=true;
    try{if(document.fullscreenElement)await document.exitFullscreen();else await $('station').requestFullscreen();}
    catch{$('fullscreen').hidden=true;fullscreenPending=false;}
}
if(!document.fullscreenEnabled)$('fullscreen').hidden=true;
$('fullscreen').addEventListener('click',toggleFullscreen);
document.addEventListener('fullscreenchange',()=>{
    const on=Boolean(document.fullscreenElement);
    $('fullscreen').textContent=on?'退出全屏':'全屏 ⛶';
    if(fullscreenPending){fullscreenPending=false;return;}
    // The browser exits fullscreen on Escape; that gesture cannot be intercepted.
    if(!on){notice='已退出全屏 · 按 F 恢复';noticeUntil=state.time+2.6;dirty=true;}
});
const hotkeyPanel=$('hotkeys');
function renderHotkeys(){
    const body=$('hotkeys-body');
    if(!body)return;
    body.replaceChildren(...shortcutHelp.map(section=>{
        const block=document.createElement('section');
        const title=document.createElement('h3');title.textContent=displayText(section.group);
        const list=document.createElement('dl');
        for(const item of section.items){
            const dt=document.createElement('dt');dt.textContent=item.keys;
            const dd=document.createElement('dd');dd.textContent=displayText(item.label);
            list.append(dt,dd);
        }
        block.append(title,list);
        return block;
    }));
}
function toggleHotkeys(force){
    if(!hotkeyPanel)return;
    const open=force??hotkeyPanel.hidden;
    hotkeyPanel.hidden=!open;
    if(open)renderHotkeys();
}
$('hotkeys-toggle')?.addEventListener('click',()=>toggleHotkeys());
$('hotkeys-close')?.addEventListener('click',()=>toggleHotkeys(false));
renderHotkeys();
window.addEventListener('keydown',e=>{
    if(['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;
    if(e.altKey||e.metaKey||e.ctrlKey||!view)return;
    // The turret keys rotate the gun while they are held.
    if(state.mode==='playing' && (e.code==='KeyQ'||e.code==='KeyE')){e.preventDefault();held.add(e.code);return;}
    const action=shortcutFor(e.code);
    if(action){
        e.preventDefault();
        if(!e.repeat)runShortcut(action);
        return;
    }
    if(state.mode!=='playing' || !keys.has(e.code))return;
    if(e.code==='Space' && ['BUTTON','SUMMARY'].includes(e.target.tagName))return;
    if(e.code==='Space' && !e.repeat)tapFire=true;
    e.preventDefault();held.add(e.code);
});
function runShortcut(action){
    if(action==='camera')setLens(!follow,zoom);
    else if(action==='zoom')setLens(follow,!zoom);
    else if(action==='minimap')toggleMinimapSize();
    else if(action==='reload'){if(state.mode==='playing')requestReload();}
    else if(action==='pause'){if(['playing','paused'].includes(state.mode))toggle();}
    else if(action==='fullscreen')void toggleFullscreen();
    else if(action==='mouse-look')void toggleMouseLook();
    else if(action==='help')toggleHotkeys();
}
window.addEventListener('keyup',e=>held.delete(e.code));
function pressed(name){return held.has(name)||[...keys].some(([code,action])=>action===name && held.has(code));}
function stopOnBlur(){
    if(state.mode==='playing'){pauseGame(state);sound.sync(state);dirty=true;hud();}
    clearControls();carry=0;
}
window.addEventListener('blur',stopOnBlur);
window.addEventListener('pagehide',stopOnBlur);
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopOnBlur();});
canvas.addEventListener('contextmenu',e=>e.preventDefault());
canvas.addEventListener('pointerdown',e=>{
    if(state.mode!=='playing'||drag||![0,2].includes(e.button))return;
    if(document.pointerLockElement===canvas){if(e.button===0){tapFire=true;pointerFire=true;}return;}
    e.preventDefault();canvas.focus({preventScroll:true});canvas.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,travel:0,started:performance.now(),mouse:e.pointerType==='mouse'&&e.button===0};
});
canvas.addEventListener('pointermove',e=>{
    if(document.pointerLockElement===canvas && state.mode==='playing'){
        const gain=zoom?(follow?.0014:.00095):.0024;
        aimYaw+=e.movementX*gain;aimPitch=Math.max(-.24,Math.min(.24,aimPitch-e.movementY*gain*.82));
        return;
    }
    if(!drag||drag.id!==e.pointerId)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.x=e.clientX;drag.y=e.clientY;
    drag.travel+=Math.hypot(dx,dy);
    const gain=(zoom?(follow?.0020:.00135):.0036)*(e.pointerType==='touch'?1.32:1);
    aimYaw+=dx*gain;aimPitch=Math.max(-.24,Math.min(.24,aimPitch-dy*gain*.82));
    if(drag.travel>4)pointerFire=false;
});
function release(e){
    if(document.pointerLockElement===canvas){pointerFire=false;return;}
    if(!drag||drag.id!==e.pointerId)return;
    if(e.type==='pointerup' && drag.mouse && drag.travel<=4 && performance.now()-drag.started<180)tapFire=true;
    drag=null;pointerFire=false;
}
for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,release);
for(const button of document.querySelectorAll('[data-key]')){
    const key=button.dataset.key;
    button.addEventListener('pointerdown',e=>{
        e.preventDefault();if(state.mode!=='playing')return;
        button.setPointerCapture(e.pointerId);held.add(key);
        if(key==='fire')tapFire=true;
    });
    for(const type of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(type,()=>held.delete(key));
}
function updateModules(s){
    if(!moduleStatus)return;
    const p=s.player;
    const active=(s.mode==='playing'||s.mode==='paused') && p.hp>0;
    const broken=s.rules?.immobilize?'履带断裂 · 无法行驶':'履带受损';
    const items=active?[
        ['tracks',p.trackTimer??0,broken],
        ['engine',p.engineTimer??0,'动力受损'],
        ['turret',p.turretTimer??0,'炮塔受震'],
    ].filter(([,rem])=>rem>0):[];
    const key=items.map(([k,r])=>k+':'+Math.ceil(r*10)/10).join('|');
    if(key===previousModules)return;
    previousModules=key;
    moduleStatus.hidden=!items.length;
    moduleStatus.replaceChildren(...items.map(([mod,rem,label])=>{
        const pill=document.createElement('span');
        pill.className='module-pill';pill.dataset.mod=mod;
        pill.textContent=label+' '+(Math.ceil(rem*10-1e-9)/10).toFixed(1)+'s';
        return pill;
    }));
}
function updateCycle(s){
    updateModules(s);
    const p=s.player,readout=$('cycle-readout');
    readout.hidden=p.cooldown<=0 || (s.mode!=='playing' && s.mode!=='paused');
    if(readout.hidden)return;
    const duration=p.refilling?readyRack.refillTime:readyRack.shotDelay;
    const tenths=Math.ceil(p.cooldown*10-1e-9)/10;
    const label=(p.refilling?'补弹 ':'冷却 ')+tenths.toFixed(1)+' 秒';
    if($('cycle-text').textContent!==displayText(label))$('cycle-text').textContent=label;
    $('cycle-fill').style.transform='scaleX('+(1-p.cooldown/duration)+')';
}
function drawCompass(deg){
    if(!compassCtx)return;
    const w=compass.width,h=compass.height,span=120,pxPerDeg=w/span,center=w/2;
    compassCtx.clearRect(0,0,w,h);
    compassCtx.lineWidth=2;
    for(let d=-span/2;d<=span/2;d+=5){
        const x=center+d*pxPerDeg;
        if(x<0||x>w)continue;
        const major=(((Math.round(deg)+d)%45)+45)%45===0;
        compassCtx.strokeStyle=major?'rgba(240,232,198,.9)':'rgba(214,220,198,.42)';
        compassCtx.beginPath();compassCtx.moveTo(x,h-2);compassCtx.lineTo(x,h-(major?15:8));compassCtx.stroke();
    }
    compassCtx.fillStyle='rgba(245,236,204,.95)';
    compassCtx.font='600 21px ui-monospace, monospace';
    compassCtx.textAlign='center';
    for(let d=-span/2;d<=span/2;d+=45){
        const x=center+d*pxPerDeg;
        if(x<20||x>w-20)continue;
        compassCtx.fillText(displayText(compassLabel(deg+d)),x,h-22);
    }
    compassCtx.fillStyle='#f5d99b';
    compassCtx.beginPath();compassCtx.moveTo(center,h-2);compassCtx.lineTo(center-8,h-17);compassCtx.lineTo(center+8,h-17);compassCtx.closePath();compassCtx.fill();
}
function placeMarker(el,angle,w,h){
    el.style.left=(w*.5+Math.sin(angle)*w*.40).toFixed(1)+'px';
    el.style.top=(h*.5-Math.cos(angle)*h*.38).toFixed(1)+'px';
    el.style.transform=`translate(-50%,-50%) rotate(${angle.toFixed(3)}rad)`;
}
function updateMarkers(s,time){
    const p=s.player;
    const deg=compassBearing(aimYaw);
    if(Math.abs(deg-lastCompass)>.2){lastCompass=deg;drawCompass(deg);}
    if(threatArrows){
        const w=threatArrows.clientWidth,h=threatArrows.clientHeight;
        const allies=s.allies??(s.ally?[s.ally]:[]);
        const tracked=[...s.enemies,...allies];
        let used=0;
        for(const v of tracked){
            if(v.hp<=0||used>=6)continue;
            const raw=Math.atan2(v.z-p.z,v.x-p.x)-aimYaw;
            const d=Math.atan2(Math.sin(raw),Math.cos(raw));
            if(Math.abs(d)<.66)continue;
            let el=arrowPool[used];
            if(!el){
                el=document.createElement('span');
                el.className='threat-arrow';
                arrowPool.push(el);threatArrows.append(el);
            }
            el.dataset.side=v.friendly?'ally':'enemy';
            el.hidden=false;
            placeMarker(el,d,w,h);
            used++;
        }
        for(let i=used;i<arrowPool.length;i++)arrowPool[i].hidden=true;
    }
    if(hitDirection)hitDirection.dataset.on=time<hitDirectionUntil?'1':'0';
}
// The redeploy cut between the wreck and the fresh vehicle is masked by a short fade.
let playerAlive=true;
function flashRespawn(){
    const fade=$('redeploy-fade');
    if(!fade)return;
    fade.classList.remove('on');
    void fade.offsetWidth;
    fade.classList.add('on');
}
function hud(){
    const s=state,friends=Number(s.player.hp>0)+s.allies.filter(v=>v.hp>0).length;
    updateCycle(s);
    const p=s.player;
    const speed=Math.round(Math.abs(p.speed)*3.6);
    const gear=p.speed>.2?'前进':p.speed<-.2?'倒车':'空挡';
    const pitch=Math.round(p.pitch*180/Math.PI*2)/2;
    const waiting=Boolean(s.rules?.respawn)&&s.mode==='playing'&&p.hp<=0;
    const pending=s.respawns??[];
    const key=[s.mode,s.score,s.enemyScore,friends,s.initialFriends,s.enemies.length,s.initialEnemies,
        pending.length,p.type,p.hp,p.ammo,p.refilling,notice,s.time<noticeUntil,speed,gear,pitch,waiting,ready,
        s.rules?.scoreTarget].join(',');
    if(key===previousHud)return;previousHud=key;
    const ended=['lost','won','draw'].includes(s.mode);
    document.body.classList.toggle('in-garage',s.mode==='ready'||ended);
    $('phase').textContent={ready:'准备入场',playing:'交战中',paused:'已暂停',won:'我方胜利',lost:'我方战败',draw:'平局'}[s.mode];
    action.textContent=ready?{ready:'开始对战',playing:'暂停对战',paused:'继续对战',won:'再战一局',lost:'重新出战',draw:'再战一局'}[s.mode]:'正在装载…';
    $('restart').disabled=s.mode==='ready'||ended;
    $('edit-roster').disabled=!ready||s.mode==='ready';
    modeSelect.disabled=s.mode!=='ready';
    modeSelect.value=s.playMode;
    // Only the points match has a goal to move.
    if(scoreTargetInput){
        scoreTargetInput.disabled=!s.rules?.respawn;
        if(document.activeElement!==scoreTargetInput)scoreTargetInput.value=String(s.rules?.scoreTarget||scoreTarget);
    }
    if(s.mode!=='playing' && document.pointerLockElement===canvas)document.exitPointerLock();
    $('score').textContent=String(s.score).padStart(5,'0');
    const pendingFriendly=pending.filter(r=>r.friendly).length;
    const pendingEnemy=pending.length-pendingFriendly;
    $('friends').textContent=friends+' / '+s.initialFriends+(s.rules?.respawn&&pendingFriendly?' · 待 '+pendingFriendly:'');
    $('hostiles').textContent=s.enemies.length+' / '+s.initialEnemies+(s.rules?.respawn&&pendingEnemy?' · 待 '+pendingEnemy:'');
    const track=$('score-track');
    if(track){
        track.hidden=!s.rules?.respawn;
        if(!track.hidden){
            $('score-goal').textContent=s.rules.scoreTarget;
            $('score-split').textContent=s.score+' : '+s.enemyScore;
            $('score-fill-friendly').style.width=(Math.min(1,s.score/s.rules.scoreTarget)*100).toFixed(1)+'%';
            $('score-fill-enemy').style.width=(Math.min(1,s.enemyScore/s.rules.scoreTarget)*100).toFixed(1)+'%';
        }
    }
    const overlay=$('redeploy');
    if(overlay){
        overlay.hidden=!waiting;
        if(waiting){
            const left=Math.max(0,(s.playerRespawnAt??0)-s.time);
            $('redeploy-count').textContent=left.toFixed(1)+' 秒';
            $('redeploy-fill').style.transform='scaleX('+(1-Math.min(1,left/Math.max(.1,s.rules.respawnDelay)))+')';
        }
    }
    const vehicleHud=document.querySelector('.vehicle-hud');
    if(vehicleHud)vehicleHud.hidden=waiting;
    $('armor').max=p.maxHp;$('armor').value=p.hp;
    $('vehicle-name').textContent=vehicles[p.type].name+' · 装甲';
    $('armor-value').textContent=p.hp+' / '+p.maxHp;
    $('ammo-value').textContent=p.ammo+' / '+readyRack.capacity;
    ammoPips.forEach((pip,i)=>pip.classList.toggle('loaded',i<p.ammo));
    if(speedValue)speedValue.textContent=speed+' km/h';
    if(gearValue)gearValue.textContent=displayText(gear);
    if(pitchValue)pitchValue.textContent=pitch.toFixed(1)+'°';
    $('reload').disabled=s.mode!=='playing'||!canRefill(p);
    const message=s.mode==='paused'?'已暂停':
        s.mode==='won'?(s.rules?.respawn?'我方胜利 · 积分 '+s.score+' 比 '+s.enemyScore:'我方胜利 · 敌方 '+s.initialEnemies+' 辆战车已全歼'):
        s.mode==='lost'?(s.rules?.respawn?'我方战败 · 积分 '+s.score+' 比 '+s.enemyScore:'我方战败 · 我方 '+s.initialFriends+' 辆战车已全损'):
        s.mode==='draw'?'平局 · 双方战车全部损毁':
        notice && s.time<noticeUntil?notice:'';
    $('feedback').textContent=message;$('feedback').hidden=!message;
    canvas.dataset.mode=s.mode;
}
function frame(now){
    const delta=last?Math.min(.12,(now-last)/1000):0;last=now;
    if(state.mode==='playing'){
        carry+=delta;
        if(drag?.mouse && drag.travel<=4 && now-drag.started>=160)pointerFire=true;
        while(carry>=fixed && state.mode==='playing'){
            aimYaw+=(Number(held.has('KeyE'))-Number(held.has('KeyQ')))*1.65*fixed;
            const driver=state.player;
            const solved=view.solveAim(state,aimYaw,aimPitch);
            stepGame(state,{drive:Number(pressed('up'))-Number(pressed('down')),steer:Number(pressed('right'))-Number(pressed('left')),
                yaw:solved.yaw,pitch:solved.pitch,fire:pointerFire||tapFire||pressed('fire'),reload:reloadRequested},fixed);
            if(driver===state.player && state.player.fired===state.time){
                aimPitch=Math.max(-.24,Math.min(.24,aimPitch+.018+Math.random()*.006));
                aimYaw+=(Math.random()-.5)*.010;
            }
            view.sampleTracks(state,fixed);
            if(driver!==state.player){
                clearControls();aimYaw=state.player.gun;aimPitch=state.player.pitch;
                notice='已接手友车 · '+vehicles[state.player.type].name;noticeUntil=state.time+2.2;
            }
            tapFire=false;reloadRequested=false;carry-=fixed;
        }
        dirty=true;
    }else if(['lost','won','draw'].includes(state.mode) && endTail<5.5){
        endTail=Math.min(5.5,endTail+delta);dirty=true;
    }
    const alive=state.player.hp>0;
    if(alive!==playerAlive){
        playerAlive=alive;
        if(alive)flashRespawn();
        dirty=true;
    }
    if(dirty){
        const time=state.time+endTail;
        sound.sync(state);
        view.draw(state,time,{yaw:aimYaw,pitch:aimPitch});
        for(const e of state.events){
            sound.event(e);showImpact(e);
            if(e.kind==='respawn'){
                notice=e.respawnPlayer?'已重新部署 · '+vehicles[state.player.type].name:'补充兵力已入场';
                noticeUntil=state.time+2.2;dirty=true;
            }
        }
        updateMarkers(state,time);
        if(time>=impactUntil)$('impact-note').hidden=true;
        if(time>=hitUntil){reticle.classList.remove('confirmed');reticle.dataset.hit='';}
        if(time>=flashUntil && stageFlash)stageFlash.dataset.kind='';
        drawMap(state);state.events.length=0;hud();dirty=false;
        const p=state.player,nearest=state.enemies.reduce((best,v)=>!best||Math.hypot(v.x-p.x,v.z-p.z)<Math.hypot(best.x-p.x,best.z-p.z)?v:best,null);
        let bearing='';
        if(nearest && state.mode==='playing'){
            const a=Math.atan2(nearest.z-p.z,nearest.x-p.x)-p.gun;
            const d=Math.atan2(Math.sin(a),Math.cos(a));
            if(Math.abs(d)>.56)bearing=Math.abs(d)>2.4?'敌车在后方':d>0?'敌车在右侧 ›':'‹ 敌车在左侧';
        }
        $('contact').textContent=bearing;
    }
    requestAnimationFrame(frame);
}
function preloadRemainingTanks(){
    const remaining=Object.keys(vehicles).filter(t=>!view.hasTank(t));
    if(!remaining.length)return;
    const idle=typeof requestIdleCallback==='function'
        ?fn=>requestIdleCallback(fn,{timeout:2000})
        :fn=>setTimeout(fn,400);
    let idx=0;
    const step=()=>{
        if(idx>=remaining.length)return;
        if(state.mode!=='ready'){setTimeout(step,1000);return;}
        const t=remaining[idx++];
        if(view.hasTank(t)){idle(step);return;}
        view.ensureTanks([t]).catch(()=>{}).finally(()=>idle(step));
    };
    idle(step);
}
try{
    // The landscape comes up first; only the opening tank models decode in the background while
    // the garage is already usable.
    view=await makeGameView(canvas,currentMap,showLoadProgress,rosterTypes(roster));
    view.draw(state,0,{yaw:aimYaw,pitch:aimPitch});drawMap(state);$('drive-poster').hidden=true;hud();
    requestAnimationFrame(frame);
    await view.loadTanks();
    if(rosterDirty)await view.ensureTanks(rosterTypes(roster));
    ready=true;renderRoster();
    action.disabled=mouseLook.disabled=$('camera').disabled=$('zoom').disabled=false;
    hideLoadProgress();
    if(pendingMap){const id=pendingMap;pendingMap='';await switchMap(id);}
    else if(rosterDirty){rosterDirty=false;reset(false);}
    dirty=true;hud();
    preloadRemainingTanks();
}catch(error){
    console.error(error);hideLoadProgress();$('feedback').hidden=false;$('feedback').textContent='三维战场载入失败，请刷新页面重试。';action.textContent='重新载入';action.disabled=false;
    action.addEventListener('click',()=>location.reload(),{once:true});
}
