import {bindTurretPointer,cameraViews,limitLook,steering,turretJog,wheelPower} from './orchard-driver.mjs';
import {displayText} from './i18n/translate.mjs';
import {compassBearing,compassLabel} from './orchard-ambient.mjs';
import {
    beginGame,campOf,canRefill,canReviveUnit,createGame,defaultRosterForMap,defaultReviveUnit,enemyFactionOf,
    lostMissionUnits,maxTeamSize,missionLineups,normalizeRoster,pauseGame,rosterCost,rosterPresets,setDifficulty,setFriendlyFire,stepGame,swapRosterCamp,teamBudget
} from './orchard-game.mjs';
import {equipmentStats} from './orchard-equipment.mjs';
import {battleModeList,getBattleMode,normalizeScoreTarget} from './orchard-modes.mjs';
import {summarize} from './orchard-report.mjs';
import {skillCooldownLeft,skillReady,skillSpec} from './orchard-skills.mjs';
import {commandHelp,driveKeys,shortcutFor,shortcutHelp} from './orchard-keys.mjs';
import {makeCommandView} from './orchard-command-view.mjs';
import {makeGameView} from './orchard-render.mjs';
import {installDuo} from './orchard-net-room.mjs';
import {mapPreview,previewStepLimit} from './orchard-map-preview.mjs';
import {prepareNavigation} from './orchard-path.mjs';
import {garageRows} from './orchard-livery.mjs';
import {qualityKey,qualityPresets} from './orchard-quality.mjs';
import {makeMinimap} from './orchard-minimap.mjs';
import {makeBattleAudio} from './orchard-audio.mjs';
import {forgetRoster,mapKey,openingMap,rememberRoster,rosterTypes,savedRoster} from './orchard-garage.mjs';
import {battleTypes,groupLineup,lineupSize,lineupTags,resolveMapLineup} from './orchard-lineup.mjs';
import {getMap,loadBoard,mapList} from './orchard-maps.mjs';
import vehicles from './orchard-vehicles.json' with {type:'json'};

const $=id=>document.getElementById(id),canvas=$('field'),action=$('action');
// 页面模块成功启动的标记：file:// 直接打开时模块会被浏览器拦截，页面据此提示正确打开方式。
window.__fleetPageBooted = true;
$('file-hint').hidden=true;
const portraits=Object.fromEntries([...document.querySelectorAll('[data-portrait]')].map(img=>[img.dataset.portrait,img.src]));
const portraitTypes=Object.keys(vehicles);
function teamPortrait(type,faction){
    if(vehicles[type].faction===faction||campOf(vehicles[type].faction)===faction){
        const img=document.createElement('img');
        img.src=portraits[type];img.alt='';
        return img;
    }
    // The picker works before the 3D models load, including in offline games.
    const chart=$('mixed-portraits'),tile=document.createElement('canvas');
    tile.setAttribute('aria-hidden','true');
    const rowFaction=faction==='axis'?'de':faction==='allies'?'us':faction;
    const draw=()=>{
        tile.width=chart.naturalWidth/portraitTypes.length;
        tile.height=chart.naturalHeight/garageRows.length;
        const x=portraitTypes.indexOf(type)*tile.width,y=garageRows.indexOf(rowFaction)*tile.height;
        tile.getContext('2d').drawImage(chart,x,y,tile.width,tile.height,0,0,tile.width,tile.height);
    };
    if(chart.naturalWidth)draw();
    else chart.addEventListener('load',draw,{once:true});
    return tile;
}
const nationNames={us:'美军',de:'德军',su:'苏军',it:'意军',gb:'英军',fr:'法军'};
const factionNames={allies:'盟军',axis:'轴心',...nationNames};
const factionCatalog=[
    {id:'allies',portrait:'sherman',sub:'美 / 苏 / 英 / 法 · 12 型战车'},
    {id:'axis',portrait:'tiger1',sub:'德 / 意 · 5 型战车'}
];
const modeNotes={
    respawn:'约 12 秒复活 · 积分先达目标获胜',
    elimination:'五波敌军 · 波间恢复 25% 装甲',
    defense:'六波来袭 · 守住地图标记区域',
    classic:'单命制 · 全歼敌方坦克获胜'
};
const mapNotes={
    town:'石砌街巷与中心广场 · 掩体密集',
    station:'沿线树篱 · 可从货车间横穿',
    quayside:'临河集市、残钟楼与贯通的仓库 · 战损城区',
    airfield:'草地跑道、控制塔与树篱停机位',
    yanxi:'水墨古城 · 洗砚桥、瓮城与望潮阁'
};
const difficultyLabels={easy:'简单',normal:'普通',hard:'困难',veteran:'老兵'};

// 装载浮层：三维资源还在解码时，页面先给出可读的进度，战备面板同时可用。
const loadOverlay=$('load-overlay'),loadStage=$('load-stage'),loadFill=$('load-fill');
const loadPercent=$('load-percent'),loadDetail=$('load-detail');
const loadParts={tanks:'坦克模型',map:'战场地形',prop:'炮弹模型'};
let loadFailed=false;
function showLoadProgress(info){
    if(!loadOverlay || loadFailed)return;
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
        loadDetail.textContent=displayText('战备配置可先行调整');
    }
}
function hideLoadProgress(){
    if(loadOverlay)loadOverlay.hidden=true;
}

const difficulty=$('difficulty'),difficultyKey='orchard.difficulty';
const modeKey='orchard.mode';
const scoreTargetKey='orchard.scoreTarget';
const scoreTargetInput=$('score-target');
const compass=$('compass'),compassCtx=compass?.getContext('2d');
const threatArrows=$('threat-arrows'),hitDirection=$('hit-direction');
const speedValue=$('speed-value'),gearValue=$('gear-value'),pitchValue=$('pitch-value');
let lastCompass=-999,arrowPool=[],hitDirectionUntil=0;
let savedDifficulty,savedMode,savedScoreTarget;
try { savedDifficulty=localStorage.getItem(difficultyKey); } catch { /* Storage may be unavailable offline. */ }
try { savedMode=localStorage.getItem(modeKey); } catch { /* Storage may be unavailable offline. */ }
try { savedScoreTarget=localStorage.getItem(scoreTargetKey); } catch { /* Storage may be unavailable offline. */ }
// The fog of war is a match rule the crew can switch off before the battle.
const reconKey='orchard.recon';
let reconOn=true;
try { const raw=localStorage.getItem(reconKey); if(raw!==null)reconOn=raw==='1'; } catch { /* Storage may be unavailable offline. */ }
const friendlyFireKey='orchard.elimination.friendlyFire';
const friendlyFireInput=$('friendly-fire');
let friendlyFireOn=getBattleMode('elimination').friendlyFire;
try { const raw=localStorage.getItem(friendlyFireKey); if(raw!==null)friendlyFireOn=raw==='1'; } catch { /* Use the mode default. */ }
friendlyFireInput.checked=friendlyFireOn;

// Immersive screen & showcase state.
let screen='title';
let lobbyTab='setup';
let preview=null,lockOnDrive=false;
const previewOverlay=$('map-preview'),previewFill=$('preview-fill'),previewBlend=$('preview-blend');
const titleOverlay=$('title-overlay'),lobbyOverlay=$('lobby-overlay');
const pauseOverlay=$('pause-overlay'),resultOverlay=$('result-overlay');
const quickStartBtn=$('quick-start'),enterLobbyBtn=$('enter-lobby'),backToTitleBtn=$('back-to-title');
const driveButtons=document.querySelectorAll('[data-free-drive]');
const tabSetupBtn=$('tab-setup'),tabRosterBtn=$('tab-roster'),panelSetup=$('panel-setup'),panelRoster=$('panel-roster');
const fieldManual=$('field-manual');
const reducedMotion=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
const showcaseInterval=1000/(reducedMotion?15:30);
let lastShowcaseFrame=0;
let showcaseTime=0,showcaseYaw=.62,showcasePitch=.24,showcasePan=-.18,showcaseHoldUntil=0,showcaseDrag=null;

function setScreen(next){
    screen=next;
    document.body.dataset.screen=next;
    previewOverlay.hidden=next!=='preview';
    if(titleOverlay)titleOverlay.hidden=next!=='title';
    if(lobbyOverlay)lobbyOverlay.hidden=next!=='lobby';
    if(pauseOverlay)pauseOverlay.hidden=next!=='paused';
    if(resultOverlay)resultOverlay.hidden=next!=='result';
    const focusTarget={
        title:enterLobbyBtn,lobby:lobbyTab==='setup'?tabSetupBtn:tabRosterBtn,
        preview:$('skip-preview'),battle:canvas,paused:$('resume-btn'),result:$('result-rematch')
    }[next];
    focusTarget?.focus({preventScroll:true});
    paintMinimap(performance.now(),true);
    dirty=true;
}
function setLobbyTab(next){
    lobbyTab=next;
    const isSetup=next==='setup';
    if(tabSetupBtn)tabSetupBtn.setAttribute('aria-selected',String(isSetup));
    if(tabRosterBtn)tabRosterBtn.setAttribute('aria-selected',String(!isSetup));
    if(panelSetup)panelSetup.hidden=!isSetup;
    if(panelRoster)panelRoster.hidden=isSetup;
    (isSetup?tabSetupBtn:tabRosterBtn)?.focus({preventScroll:true});
}

function mapRoster(id){
    return resolveMapLineup(id,savedRoster(id)).roster;
}
let currentMap=openingMap,roster=mapRoster(currentMap.id);
const driveLink=openingMap.id==='yanxi'&&new URLSearchParams(location.search).get('drive')==='1';
function frameYanxi(){
    const ink=currentMap.id==='yanxi';
    const title=$('skirmish-title');
    title.classList.toggle('ink-title',ink);
    title.querySelector('small').textContent=ink?'YANXI FERRY · SPRING MARKET':'LE VERGER · NORMANDIE 1944';
    title.querySelector('small').lang=ink?'en':'fr';
    title.querySelector('h1').textContent=displayText(ink?'砚溪渡':'钢铁对决');
    if(ink){
        showcaseYaw=Math.PI-.33;
        showcasePitch=.14;
        showcaseHoldUntil=performance.now()+4500;
    }else{
        showcaseYaw=.62;showcasePitch=.24;
        showcaseHoldUntil=0;
    }
}
frameYanxi();
const qualityStorageKey='orchard.graphicsQuality';
let graphicsQuality='balanced';
try { graphicsQuality=qualityKey(localStorage.getItem(qualityStorageKey)); } catch { /* Use the default. */ }
let playMode=getBattleMode(savedMode).id;
const openingView=makeGameView(canvas,currentMap,showLoadProgress,battleTypes(roster,playMode,currentMap.id),graphicsQuality);
openingView.catch(()=>{}); // The view is awaited after the garage handlers are installed.
try{
    await loadBoard(currentMap);
}catch(error){
    showLoadFailure(error);
    throw error;
}

// The points a match is won on. The mode preset is the default, the player may pick another.
let scoreTarget=normalizeScoreTarget(savedScoreTarget);
if(scoreTargetInput)scoreTargetInput.value=String(scoreTarget);
scoreTargetInput?.addEventListener('change',()=>{
    scoreTarget=normalizeScoreTarget(scoreTargetInput.value);
    scoreTargetInput.value=String(scoreTarget);
    try { localStorage.setItem(scoreTargetKey,String(scoreTarget)); } catch { /* Keep the session choice. */ }
    // The goal line follows the number, also in a match that is already running.
    if(state.rules?.scoreTarget>0)state.rules.scoreTarget=scoreTarget;
    renderSetupSummary();
    dirty=true;hud();
});

const modeSelect=$('mode-choice');
for(const mode of battleModeList){
    const option=document.createElement('option');
    option.value=mode.id;option.textContent=displayText(mode.label);
    modeSelect.append(option);
}
modeSelect.value=playMode;
modeSelect.addEventListener('change',()=>{
    if(switching||state.mode!=='ready'){modeSelect.value=playMode;return;}
    playMode=getBattleMode(modeSelect.value).id;
    try { localStorage.setItem(modeKey,playMode); } catch { /* Keep the session choice. */ }
    if(ready){
        applyRoster(roster,{remember:awaitingRoster});
    }else{
        state=createGame(state.startSeed,roster,difficulty.value,currentMap.id,playMode,scoreTarget);
        applyBattleRules();
        showLineup(state);
        renderRoster();
        hud();
    }
    modeSelect.value=playMode;
});

const mapSelect=$('map-choice');
for(const entry of mapList){
    const option=document.createElement('option');
    option.value=entry.id;option.textContent=displayText(entry.name);
    mapSelect.append(option);
}
mapSelect.value=currentMap.id;
$('heading-note').textContent=displayText(currentMap.note);
$('feedback').textContent=displayText('正在装载'+currentMap.name+'…');
mapSelect.addEventListener('change',()=>switchMap(mapSelect.value));
let state=createGame(undefined,roster,savedDifficulty,currentMap.id,playMode,scoreTarget),view,duo,held=new Set();
// The fog of war switch follows the match rules of the running battle.
const reconInput=$('fog-of-war');
if(reconInput)reconInput.checked=reconOn;
function applyBattleRules(){
    if(state?.recon)state.recon.enabled=!state.rules.freeDrive && reconOn;
    setFriendlyFire(state,friendlyFireOn);
}
applyBattleRules();
friendlyFireInput.addEventListener('change',()=>{
    friendlyFireOn=friendlyFireInput.checked;
    setFriendlyFire(state,friendlyFireOn);
    try { localStorage.setItem(friendlyFireKey,friendlyFireOn?'1':'0'); } catch { /* Keep the session choice. */ }
});
reconInput?.addEventListener('change',()=>{
    reconOn=reconInput.checked;
    applyBattleRules();
    try { localStorage.setItem(reconKey,reconOn?'1':'0'); } catch { /* Keep the session choice. */ }
    dirty=true;
});
const openingPitch=()=>currentMap.id==='yanxi'?-.09:0;
const openingLens='chase';
let aimYaw=state.player.gun,aimPitch=openingPitch(),cameraView=openingLens,magnification=1,tapFire=false;
let killCam=null;
let last=0,carry=0,dirty=true,notice='',noticeUntil=0,previousHud='',ready=false,switching=false;
let reloadRequested=false,rosterDirty=false,pendingMap='',loadingRoster=0,awaitingRoster=false;
difficulty.value=state.difficulty;
const qualityControls=document.querySelectorAll('[data-graphics-quality]');
for(const control of qualityControls){
    for(const [id,preset] of Object.entries(qualityPresets))control.add(new Option(preset.label,id));
    control.value=graphicsQuality;
    control.addEventListener('change',()=>{
        graphicsQuality=qualityKey(control.value);
        for(const other of qualityControls)other.value=graphicsQuality;
        try { localStorage.setItem(qualityStorageKey,graphicsQuality); } catch { /* Keep the session choice. */ }
        view?.setQuality(graphicsQuality);
        dirty=true;
    });
}

const factionSelect=$('friendly-faction'),mixedInput=$('mixed-factions'),presetBar=$('preset-bar');
const factionCardsEl=$('faction-cards'),modeCardsEl=$('mode-cards'),mapCardsEl=$('map-cards');
const difficultyPillsEl=$('difficulty-pills'),pauseDifficultyPillsEl=$('pause-difficulty-pills');
const setupSquadPreview=$('setup-squad-preview'),titleSummary=$('title-summary');

const presetButtons=Object.entries(rosterPresets).map(([key,preset])=>{
    const btn=document.createElement('button');
    btn.type='button';btn.textContent=preset.label;btn.disabled=true;btn.dataset.preset=key;
    btn.addEventListener('click',()=>{
        applyRoster({...preset});
    });
    presetBar.append(btn);
    return [key,preset,btn];
});

function changeDifficulty(next){
    if(!difficultyLabels[next])return;
    difficulty.value=next;
    setDifficulty(state,next);
    try { localStorage.setItem(difficultyKey,state.difficulty); } catch { /* Keep the session setting. */ }
    renderSetupControls();
    if(state.mode==='playing')canvas.focus({preventScroll:true});
}

function selectFaction(next){
    if(!factionNames[next] || next===roster.friendlyFaction)return;
    applyRoster(swapRosterCamp(roster,next));
}

function selectMode(next){
    if(state.mode!=='ready')return;
    const mode=getBattleMode(next);
    if(mode.id===playMode)return;
    modeSelect.value=mode.id;
    modeSelect.dispatchEvent(new Event('change'));
}

function renderSetupSummary(){
    const enemyFaction=enemyFactionOf(roster.friendlyFaction);
    const matchupText=roster.mixed?'自由混编':(factionNames[roster.friendlyFaction]+' vs '+factionNames[enemyFaction]);
    const activeMap=pendingMap?getMap(pendingMap):currentMap;
    const activeMode=getBattleMode(playMode);
    if(titleSummary){
        const origin=resolveMapLineup(currentMap.id,roster).origin;
        const chips=[
            matchupText,
            roster.friendly.length+'v'+roster.enemy.length,
            activeMode.label+(activeMode.respawn?' · '+scoreTarget+' 分':''),
            displayText(activeMap.name),
            origin==='map'?'地图默认':'自定义阵容',
            '难度 '+difficultyLabels[state.difficulty]
        ];
        titleSummary.replaceChildren(...chips.map(text=>{
            const span=document.createElement('span');
            span.className='summary-chip';
            span.textContent=text;
            return span;
        }));
    }
    const leadType=roster.friendly[roster.playerIndex]??roster.friendly[0];
    const spec=vehicles[leadType];
    if(spec){
        if($('showcase-tank-name'))$('showcase-tank-name').textContent=spec.name;
        if($('showcase-tank-meta'))$('showcase-tank-meta').textContent=
            factionNames[spec.faction]+' · '+spec.role+' · 装甲 '+spec.armor+' · '+spec.caliber+' mm · '+equipmentStats(spec).join(' · ');
    }
}

function resourceLabel(list){
    return '资源 '+rosterCost(list)+'/'+teamBudget;
}

function lineupSide(side,list,faction,interactive){
    const isFriendly=side==='friendly';
    const sideEl=document.createElement('div');
    sideEl.className='lineup-side '+side;
    const head=document.createElement('div');
    head.className='lineup-side-head';
    const title=document.createElement('strong');
    title.textContent=displayText(isFriendly?'我方阵容':getBattleMode(playMode).waveTotal?'末波敌军':'敌方阵容');
    const meta=document.createElement('span');
    const factionLabel=roster.mixed?displayText('自由混编'):displayText(factionNames[faction]);
    const countLabel=displayText('{n} 辆').replace('{n}',String(list.length));
    const budgetLabel=displayText('资源 {used}/{max}')
        .replace('{used}',String(rosterCost(list))).replace('{max}',String(teamBudget));
    meta.textContent=[factionLabel,countLabel,budgetLabel].join(' · ');
    head.append(title,meta);
    const grid=document.createElement('div');
    grid.className='lineup-grid';
    grid.setAttribute('role',isFriendly?'group':'list');
    grid.setAttribute('aria-label',displayText(isFriendly?'我方阵容':'敌方阵容'));
    for(const group of groupLineup(list)){
        const spec=vehicles[group.type];
        if(!spec)continue;
        const isLead=isFriendly && group.indexes.includes(roster.playerIndex);
        const card=document.createElement(isFriendly?'button':'div');
        if(isFriendly){
            card.type='button';
            card.disabled=!interactive;
            card.setAttribute('aria-pressed',String(isLead));
            const action=displayText(isLead?'当前座车':'设为座车');
            card.title=action;
            card.setAttribute('aria-label',displayText(spec.name)+(group.count>1?' ×'+group.count:'')+' · '+action);
            card.addEventListener('click',()=>{
                if(card.disabled || isLead)return;
                applyRoster({...roster,playerIndex:group.indexes[0]});
            });
        }else{
            card.setAttribute('role','listitem');
        }
        card.className='lineup-card'+(isLead?' is-lead':'');
        const art=document.createElement('span');
        art.className='lineup-card-art';
        art.append(teamPortrait(group.type,faction));
        if(group.count>1){
            const count=document.createElement('span');
            count.className='lineup-count';
            count.textContent='×'+group.count;
            art.append(count);
        }
        const info=document.createElement('span');
        info.className='lineup-card-info';
        const name=document.createElement('strong');
        name.textContent=displayText(spec.name);
        const detail=document.createElement('small');
        detail.textContent=displayText(factionNames[spec.faction])+' · '+displayText(spec.role);
        info.append(name,detail);
        card.append(art,info);
        if(isLead){
            const lead=document.createElement('span');
            lead.className='lineup-lead';
            lead.textContent=displayText('★ 座车');
            card.append(lead);
        }
        grid.append(card);
    }
    sideEl.append(head,grid);
    return sideEl;
}

function renderLineupPreview(origin,mapLoading,interactive,enemies){
    const originEl=$('lineup-origin'),mapDefaultsBtn=$('map-defaults'),rosterDefaultsBtn=$('roster-defaults'),openCustomRosterBtn=$('open-custom-roster');
    setupSquadPreview.setAttribute('aria-busy',String(mapLoading||awaitingRoster));
    setupSquadPreview.classList.toggle('is-busy',!interactive);
    if(originEl){
        originEl.hidden=mapLoading;
        originEl.dataset.origin=mapLoading?'loading':origin;
        if(!mapLoading)originEl.textContent=displayText(origin==='map'?'地图默认':'已自定义 · 已保存');
    }
    const defaultsDisabled=mapLoading||awaitingRoster||origin==='map';
    if(mapDefaultsBtn)mapDefaultsBtn.disabled=defaultsDisabled;
    if(rosterDefaultsBtn)rosterDefaultsBtn.disabled=defaultsDisabled;
    if(openCustomRosterBtn)openCustomRosterBtn.disabled=mapLoading||awaitingRoster;
    if(mapLoading){
        const loading=document.createElement('div');
        loading.className='lineup-loading';
        loading.textContent=displayText('正在装载战场…');
        setupSquadPreview.replaceChildren(loading);
        return;
    }
    setupSquadPreview.replaceChildren(
        lineupSide('friendly',roster.friendly,roster.friendlyFaction,interactive),
        lineupSide('enemy',enemies,enemyFactionOf(roster.friendlyFaction),false)
    );
}

function renderWavePlan(waves){
    $('wave-rules').hidden=!waves;
    if(!waves)return;
    $('wave-plan').replaceChildren(...waves.map((types,index)=>{
        const row=document.createElement('li');
        const label=document.createElement('strong'),units=document.createElement('span'),points=document.createElement('span');
        label.textContent=displayText('第 '+(index+1)+' 波');
        units.textContent=lineupTags(types);
        points.textContent=displayText(rosterCost(types)+' 资源点');
        row.append(label,units,points);
        return row;
    }));
}

function renderSetupControls(){
    if(factionCardsEl){
        factionCardsEl.replaceChildren(...factionCatalog.map(item=>{
            const btn=document.createElement('button');
            btn.type='button';btn.className='choice-card';
            btn.setAttribute('role','radio');
            const selected=roster.friendlyFaction===item.id;
            btn.setAttribute('aria-checked',String(selected));
            const img=document.createElement('img');img.src=portraits[item.portrait]??'';img.alt='';
            const box=document.createElement('div');box.className='choice-card-text';
            const title=document.createElement('strong');title.textContent=factionNames[item.id];
            const sub=document.createElement('small');sub.textContent=item.sub;
            box.append(title,sub);
            btn.append(img,box);
            btn.addEventListener('click',()=>selectFaction(item.id));
            return btn;
        }));
    }
    if(modeCardsEl){
        modeCardsEl.replaceChildren(...battleModeList.map(mode=>{
            const btn=document.createElement('button');
            btn.type='button';btn.className='choice-card';
            btn.setAttribute('role','radio');
            btn.setAttribute('aria-checked',String(playMode===mode.id));
            btn.disabled=switching||state.mode!=='ready';
            const box=document.createElement('div');box.className='choice-card-text';
            const title=document.createElement('strong');title.textContent=mode.label;
            const sub=document.createElement('small');sub.textContent=modeNotes[mode.id]??'';
            box.append(title,sub);
            btn.append(box);
            btn.addEventListener('click',()=>selectMode(mode.id));
            return btn;
        }));
    }
    const targetWrap=$('score-target-wrap');
    if(targetWrap)targetWrap.hidden=!getBattleMode(playMode).respawn;
    const waves=missionLineups(roster,playMode,currentMap.id);
    renderWavePlan(waves);
    $('elimination-rules').hidden=playMode!=='elimination';

    if(mapCardsEl){
        const activeMapId=pendingMap||currentMap.id;
        mapCardsEl.replaceChildren(...mapList.map(entry=>{
            const btn=document.createElement('button');
            btn.type='button';btn.className='choice-card';
            btn.setAttribute('role','radio');
            btn.setAttribute('aria-checked',String(activeMapId===entry.id));
            btn.disabled=switching;
            const box=document.createElement('div');box.className='choice-card-text';
            const title=document.createElement('strong');title.textContent=displayText(entry.name);
            const sub=document.createElement('small');const rec=entry.roster;
            const enemy=missionLineups(rec,playMode,entry.id)?.at(-1)??rec.enemy;
            const defaultLineup=displayText('默认 {size}').replace('{size}',lineupSize(rec.friendly,enemy))+
                ' · '+lineupTags(rec.friendly)+' vs '+lineupTags(enemy);
            sub.textContent=[displayText(mapNotes[entry.id]??entry.note),defaultLineup].join(' · ');
            box.append(title,sub);
            btn.append(box);
            btn.addEventListener('click',()=>{
                mapSelect.value=entry.id;
                void switchMap(entry.id);
            });
            return btn;
        }));
    }

    const buildDifficultyGroup=container=>{
        if(!container)return;
        container.replaceChildren(...Object.entries(difficultyLabels).map(([id,label])=>{
            const btn=document.createElement('button');
            btn.type='button';btn.setAttribute('role','radio');
            btn.setAttribute('aria-checked',String(state.difficulty===id));
            btn.textContent=label;
            btn.addEventListener('click',()=>changeDifficulty(id));
            return btn;
        }));
    };
    buildDifficultyGroup(difficultyPillsEl);
    buildDifficultyGroup(pauseDifficultyPillsEl);

    if(setupSquadPreview){
        const origin=resolveMapLineup(currentMap.id,roster).origin;
        const mapLoading=switching||Boolean(pendingMap)||!ready;
        renderLineupPreview(origin,mapLoading,!mapLoading&&!awaitingRoster,waves?.at(-1)??roster.enemy);
    }
    renderSetupSummary();
}

function saveRoster(){
    rememberRoster(currentMap.id,roster);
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
    mixedInput.checked=roster.mixed;
    factionSelect.value=roster.friendlyFaction;
    for(const [,preset,btn] of presetButtons){
        btn.disabled=false;
        btn.setAttribute('aria-pressed',String(rosterMatchesPreset(preset)));
    }
    const renderSide=(side,list,faction)=>{
        const slotsEl=$(side+'-slots'),pickerEl=$(side+'-picker');
        const remaining=teamBudget-rosterCost(list);
        $(side+'-count').textContent='车辆 '+list.length+'/'+maxTeamSize+' · '+resourceLabel(list)+' · 可用 '+remaining;
        slotsEl.replaceChildren();
        list.forEach((type,index)=>{
            const spec=vehicles[type];
            const chip=document.createElement('div');
            chip.className='slot-chip'+(side==='friendly'&&index===roster.playerIndex?' is-player':'');
            chip.setAttribute('role','listitem');
            const img=teamPortrait(type,faction);
            const info=document.createElement('div');info.className='slot-info';
            const title=document.createElement('strong');title.textContent=spec.name;
            const meta=document.createElement('small');meta.textContent=spec.role+' · 装甲 '+spec.armor+' · '+spec.cost+' 资源点';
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
        const available=Object.entries(vehicles).filter(([,spec])=>roster.mixed||campOf(spec.faction)===faction);
        const full=list.length>=maxTeamSize;
        for(const [type,spec] of available){
            const btn=document.createElement('button');
            btn.type='button';btn.className='pick-card';
            btn.disabled=full||spec.cost>remaining;
            if(btn.disabled)btn.title=full?'编组已满':'剩余资源不足';
            const img=teamPortrait(type,faction);
            const name=document.createElement('span');name.textContent='+ '+spec.name;
            const detail=document.createElement('small');
            detail.textContent=[spec.cost+' 资源点',factionNames[spec.faction],spec.role,...equipmentStats(spec)].join(' · ');
            btn.append(img,name,detail);
            btn.addEventListener('click',()=>{
                if(btn.disabled)return;
                applyRoster({...roster,[side]:[...list,type]});
            });
            pickerEl.append(btn);
        }
    };
    renderSide('friendly',roster.friendly,roster.friendlyFaction);
    renderSide('enemy',missionLineups(roster,playMode,currentMap.id)?.at(-1)??roster.enemy,enemyFaction);
    renderSetupControls();
}

function showLineup(game){
    const friends=[game.player,...game.allies];
    $('friendly-line').textContent='我方 '+friends.length+' 辆　'+friends.map((v,i)=>(i===0?'★ ':'')+vehicles[v.type].tag).join(' / ');
    $('enemy-line').textContent='敌方 '+game.enemies.length+' 辆　'+game.enemies.map(v=>vehicles[v.type].tag).join(' / ');
}

function applyRoster(nextSpec,{remember=true}={}){
    if(switching)return;
    $('lineup-error').hidden=true;
    roster=normalizeRoster(nextSpec);
    renderRoster();
    if(!view || !ready){
        // The battlefield is still loading, so the new lineup is applied once it is ready.
        rosterDirty=true;
        return;
    }
    const missing=battleTypes(roster,playMode,currentMap.id).filter(t=>!view.hasTank(t));
    awaitingRoster=missing.length>0;
    if(!missing.length){
        if(remember)saveRoster();
        loadingRoster++;
        action.disabled=false;
        if(quickStartBtn)quickStartBtn.disabled=false;
        notice='';noticeUntil=0;
        if(state.mode==='ready')reset(false,state.startSeed);
        else reset(false);
        return;
    }
    const token=++loadingRoster;
    action.disabled=true;
    if(quickStartBtn)quickStartBtn.disabled=true;
    notice='正在装载新增车型…';noticeUntil=state.time+8;
    renderSetupControls();hud();
    view.ensureTanks(missing).then(()=>{
        if(token!==loadingRoster)return;
        awaitingRoster=false;
        if(remember)saveRoster();
        action.disabled=false;
        if(quickStartBtn)quickStartBtn.disabled=false;
        notice='';noticeUntil=0;
        if(state.mode==='ready')reset(false,state.startSeed);
        else reset(false);
    }).catch(err=>{
        if(token!==loadingRoster)return;
        awaitingRoster=false;
        console.error(err);
        // Keep the last playable setup if a newly requested wave model fails.
        playMode=state.playMode;
        try { localStorage.setItem(modeKey,playMode); } catch { /* Keep the session choice. */ }
        roster=state.roster;renderRoster();
        action.disabled=false;
        if(quickStartBtn)quickStartBtn.disabled=false;
        $('lineup-error').hidden=false;
        notice='';noticeUntil=0;
        dirty=true;hud();
    });
}

function restoreMapDefaults(){
    if(switching || awaitingRoster || !ready || pendingMap)return;
    const id=currentMap.id;
    forgetRoster(id);
    applyRoster(defaultRosterForMap(id),{remember:false});
}
$('map-defaults')?.addEventListener('click',restoreMapDefaults);
$('roster-defaults')?.addEventListener('click',restoreMapDefaults);
factionSelect.addEventListener('change',()=>selectFaction(factionSelect.value));
mixedInput.addEventListener('change',()=>{
    applyRoster({...roster,mixed:mixedInput.checked});
});

difficulty.addEventListener('change',()=>changeDifficulty(difficulty.value));
showLineup(state);
renderRoster();

const fixed=1/60;
let drawnBoard,drawMap,lastMapFrame=-Infinity;
function paintMinimap(now,force=false){
    if(screen==='title'||screen==='lobby'||screen==='preview'||!minimapBox.open)return;
    if(!force && now-lastMapFrame<1000/15)return;
    if(drawnBoard!==currentMap.board){
        drawMap=makeMinimap($('minimap'),currentMap.board,p=>command.focusAt(p),command.mapOrder);
        drawnBoard=currentMap.board;
    }
    drawMap(state,command.mapView());
    lastMapFrame=now;
}
document.addEventListener('fleetlanguagechange',()=>{
    dirty=true;
    paintMinimap(performance.now(),true);
    drawCompass(compassBearing(aimYaw));
    renderRoster();
    renderHotkeys();
    previousHud='';
    hud();
});

// Switching battlefields loads the next landscape first, so a failed load keeps the old map.
async function switchMap(id){
    const next=getMap(id);
    if(switching)return;
    $('lineup-error').hidden=true;
    if(next.id===currentMap.id){pendingMap='';renderSetupControls();return;}
    if(!ready){
        // The battlefield is still loading: keep the choice and apply it as soon as it is.
        pendingMap=next.id;
        $('heading-note').textContent=displayText(next.note);
        renderSetupControls();
        return;
    }
    switching=true;
    loadingRoster++;awaitingRoster=false;
    roster=mapRoster(currentMap.id);renderRoster();
    mapSelect.disabled=true;
    action.disabled=true;
    if(quickStartBtn)quickStartBtn.disabled=true;
    renderSetupControls();
    notice='正在装载战场…';noticeUntil=state.time+2;hud();
    try{
        const nextRoster=mapRoster(next.id);
        await view.setMap(next,battleTypes(nextRoster,playMode,next.id));
        roster=nextRoster;
        currentMap=next;
        frameYanxi();
        renderRoster();
        pendingMap='';
        $('heading-note').textContent=displayText(next.note);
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
        if(quickStartBtn)quickStartBtn.disabled=!ready;
        renderSetupControls();
        hud();
    }
}
const command=makeCommandView(canvas,()=>state,()=>view,driver=>{
    clearControls();killCam=null;pendingSkill=null;setLens('chase');
    const unit=driver??state.player;
    if(state.rules.freeDrive){
        aimYaw=unit.gun;aimPitch=unit.pitch;
        return;
    }
    aimYaw=unit.gun;aimPitch=unit.pitch;
    if(driver && driver.hp>0)void enterMouseLook(true);
},{tactical:true,enabled:()=>!duo?.match,portrait:v=>teamPortrait(v.type,state.roster.friendlyFaction)});
const keys=new Map(Object.entries(driveKeys));
const launchKeys=new Set();

const channels={fx:{button:$('audio'),label:'音效',on:true},music:{button:$('music'),label:'配乐',on:true}};
let endTail=0,impactUntil=0,priorityImpactUntil=0,hitUntil=0,flashUntil=0,previousModules='';
const reticle=document.querySelector('.reticle'),hitPopups=$('hit-popups'),stageFlash=$('stage-flash'),moduleStatus=$('module-status');
const ammoPips=$('ammo-pips');
const sound=makeBattleAudio($('foley-bank').src,$('score-audio').src,(key,error)=>{
    console.warn('Orchard audio',key,error.message);
    for(const [id,c] of Object.entries(channels)){
        if(key!=='context' && key!==id)continue;
        c.on=false;c.button.textContent='重试'+c.label;c.button.setAttribute('aria-pressed','false');
        sound.setChannel(id,false);
    }
});
for(const [id,c] of Object.entries(channels)){
    c.button.addEventListener('click',e=>{
        c.on=!c.on;c.button.textContent=c.label+(c.on?'开':'关');
        c.button.setAttribute('aria-pressed',String(c.on));sound.setChannel(id,c.on);
        if(preview&&e.detail)$('skip-preview').focus({preventScroll:true});
    });
}
function startAudio(){
    if(channels.fx.on||channels.music.on)sound.unlock(state);
    sound.sync(state,preview?.elapsed);
}
const faceNames={front:'正面',left:'左侧',right:'右侧',rear:'后部',top:'顶部',bottom:'底部',inside:''};
const zoneNames={
    upperGlacis:'车体首上',lowerGlacis:'车体首下',tracks:'履带悬挂',hullSide:'车体侧面',
    engine:'动力舱',mantlet:'炮塔正面',turretSide:'炮塔侧面',turretRear:'炮塔后部',
    cupola:'炮塔顶盖',hullRoof:'车体顶部',belly:'车体底盘',inside:''
};
const moduleNames={tracks:'履带受损',engine:'动力受损',transmission:'传动受震',turret:'炮塔受震'};
function showImpact(e){
    if(e.friendlyFire&&!e.team)return;
    if(magnification>1 && e.playerShot && e.shotId!==undefined && e.kind!=='fire' && !view.canSeeImpact(state,e))return;
    let text='',kind='',popupText='',popupKind='';
    const wheels=vehicles[e.targetType]?.wheels;
    const location=(wheels&&e.zone==='tracks'?'车轮悬挂':zoneNames[e.zone])??(e.part?(e.part==='turret'?'炮塔':'车体')+faceNames[e.face]:'');
    const modLabel=e.moduleHit==='tracks'&&wheels?'车轮受损':moduleNames[e.moduleHit]??'';
    if(e.kind==='collision'){
        if(!e.player||!e.aDamage&&!e.bDamage)return;
        const first=state.player.id===e.aId;
        const own=first?e.aDamage:e.bDamage,other=first?e.bDamage:e.aDamage;
        const label=e.sameTeam?duoText('友车','Ally'):duoText('敌车','Enemy');
        text=duoText('撞击','Collision');
        if(own)text+=duoText(' · 我车 −',' · You −')+own;
        if(other)text+=' · '+label+' −'+other;
        kind=e.sameTeam?'friendly-fire':own?'damage':'confirmed';
    }else if(e.friendlyFire){
        if(!e.damage&&!e.playerShot)return;
        kind='friendly-fire';
        const label=e.targetPlayer?'遭友车误伤':e.kind==='wreck'?'误毁友车':'误伤友车';
        text=e.damage?label+' −'+e.damage+' 格':'友车未受损';
    }else if(e.kind==='hit'||e.kind==='wreck'||e.kind==='detonate'){
        const wreck=e.kind!=='hit',boom=e.kind==='detonate';
        if(e.team){
            text=boom?(e.playerShot?'殉爆 · 敌车弹药被引爆':'友车殉爆击毁敌车'):
                wreck?(e.playerShot?'敌车击毁 +'+e.points:e.assistPoints>0?displayText('友车击毁 · 助攻 +{n}').replace('{n}',e.assistPoints):'友车击毁敌车'):(e.playerShot?'命中敌车':'友车命中');
            kind=(e.playerShot||e.assistPoints>0)?'confirmed':'cover';
            if(e.playerShot){
                popupText=boom?'殉爆 · 击毁 +'+e.points:wreck?'击毁 +'+e.points:(modLabel?modLabel+' · −'+e.damage+' 格':'穿透 −'+e.damage);
                popupKind=wreck?'wreck':modLabel?'module':'hit';
            }else if(wreck&&e.assistPoints>0){
                popupText=displayText('助攻 +{n}').replace('{n}',e.assistPoints);
                popupKind='wreck';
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
        const armour=Number.isFinite(e.effectiveArmor)?' · '+e.effectiveArmor+' mm':'';
        text+=' · '+location+armour+' · 0 伤害';
        kind='nonpen';
        if(e.playerShot){popupText='未击穿 · '+location+armour;popupKind='nonpen';}
    }else if(e.kind==='glance' && e.playerShot){
        text=e.wreck?'命中残骸':'重返保护';kind='cover';
    }else if(e.kind==='brick' && e.playerShot){
        text=e.hp===0?'砖墙击碎　+10':'砖墙受损';kind='cover';
        popupText=e.hp===0?'砖墙 +10':'砖墙受损';popupKind='cover';
    }
    if(!text)return;
    const label=$('impact-note');
    const playerRelated=Boolean(e.kind==='collision'||e.friendlyFire||e.playerShot||e.targetPlayer||e.assistPoints>0);
    if(playerRelated || e.time>=priorityImpactUntil){
        label.textContent=text;label.dataset.kind=kind;label.hidden=false;
        impactUntil=e.time+(playerRelated?1.65:1.15);
        if(playerRelated)priorityImpactUntil=e.time+1.1;
    }
    if(e.playerShot&&e.friendlyFire){
        reticle.dataset.hit='';
        reticle.classList.remove('confirmed');
    }else if(e.playerShot && ['hit','wreck','detonate','ricochet','nonpen'].includes(e.kind)){
        reticle.dataset.hit=(e.kind==='wreck'||e.kind==='detonate')?'wreck':e.kind==='hit'?(e.moduleHit?'module':'hit'):e.kind;
        reticle.classList.toggle('confirmed',e.kind==='hit'||e.kind==='wreck'||e.kind==='detonate');
        hitUntil=e.time+((e.kind==='wreck'||e.kind==='detonate')?.48:.34);
    }
    if(popupText && magnification===1 && hitPopups && view?.projectPoint){
        const proj=view.projectPoint(e.x,e.y+.85,e.z);
        if(proj.visible){
            const last=hitPopups.lastElementChild;
            const key=e.targetId+':'+popupKind;
            if(e.targetId!=null && last?.dataset.key===key && e.time-Number(last.dataset.time)<.26){
                last.textContent=popupText; last.dataset.time=e.time;return;
            }
            const el=document.createElement('span');
            el.dataset.key=key;el.dataset.time=e.time;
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
function clearControls(){held.clear();pointer.reset();command.cancelGesture();lockOnDrive=false;tapFire=false;reloadRequested=false;showcaseDrag=null;pendingSkill=null;pendingRevive=null;}
function beginBattle(){
    if(!state.rules.freeDrive)setLens(openingLens);
    beginGame(state);
    for(const code of launchKeys)held.add(code);
    launchKeys.clear();
}
function* prepareBattle(){
    yield* view.prepareTankTextures();
    yield* prepareNavigation(state);
}
// Keep the match ready during the preview. Only the presentation
// clock moves, so a skip and a full preview enter the same first tick.
function startPreview(lockMouse){
    if(state.rules.freeDrive||state.mode!=='ready')return false;
    const shot=mapPreview(currentMap.id,reducedMotion);
    if(!shot)return false;
    setLens(openingLens);
    preview={shot,lockMouse,elapsed:0,captured:-1,aim:{yaw:aimYaw,pitch:aimPitch,preview:shot},
        preparation:reducedMotion?null:prepareBattle()};
    previewOverlay.style.opacity='1';
    $('preview-name').textContent=currentMap.name;
    $('preview-mode').textContent=state.rules.label;
    previewFill.style.transform='scaleX(0)';
    carry=0;last=performance.now();
    setScreen('preview');
    startAudio();
    return true;
}
// Dissolve a single held frame over the new view instead of rendering the
// entire battlefield twice during each transition.
function blendPreview(){
    const {shot}=preview;
    if(shot.capture&&preview.captured!==shot.index){
        const scale=Math.min(1,1600/canvas.width,1000/canvas.height);
        previewBlend.width=Math.round(canvas.width*scale);
        previewBlend.height=Math.round(canvas.height*scale);
        previewBlend.getContext('2d',{alpha:false}).drawImage(canvas,0,0,previewBlend.width,previewBlend.height);
        preview.captured=shot.index;
    }
    if(shot.blend>0&&preview.captured===shot.index-1){
        previewBlend.hidden=false;
        previewBlend.style.opacity=String(shot.blend);
    }else if(!previewBlend.hidden)previewBlend.hidden=true;
}
function clearPreview(){
    preview=null;
    previewBlend.hidden=true;
    previewBlend.width=previewBlend.height=0;
}
function finishPreview(){
    if(!preview)return;
    const {lockMouse}=preview;
    clearPreview();
    clearControls();beginBattle();
    carry=0;last=performance.now();dirty=true;
    hud();startAudio();
    // A full tour can outlast the browser's activation from the start click.
    // Leave the pointer free for Skip, then use the first driving gesture.
    if(lockMouse&&navigator.userActivation?.isActive===false)lockOnDrive=true;
    else if(lockMouse)void enterMouseLook(true);
}
previewOverlay.addEventListener('click',finishPreview);
function toggle(lockMouse=true){
    if(preview||!ready || switching || awaitingRoster)return;
    if(duo?.match)return duo.togglePause();
    if(['lost','won','draw'].includes(state.mode))return reset(true,undefined,lockMouse);
    clearControls();
    if(startPreview(lockMouse))return;
    if(state.mode==='ready')beginBattle();
    else pauseGame(state);
    carry=0;last=performance.now();dirty=true;hud();
    if(state.rules.freeDrive)lockMouse=false;
    if(state.mode==='playing'){startAudio();if(lockMouse)void enterMouseLook(true);}else sound.sync(state);
}
function reset(start,seed,lockMouse=start,mode=playMode,networkGame=null){
    clearPreview();
    command.reset();clearControls();aimPitch=0;view.clear();sound.reset();endTail=impactUntil=priorityImpactUntil=hitUntil=flashUntil=0;
    killCam=null;pendingSkill=null;pendingRevive=null;reviveKey='';
    $('impact-note').hidden=true;reticle.classList.remove('confirmed');reticle.dataset.hit='';
    if(stageFlash)stageFlash.dataset.kind='';
    hitPopups?.replaceChildren();
    previousModules='';if(moduleStatus){moduleStatus.hidden=true;moduleStatus.replaceChildren();}
    state=networkGame??createGame(seed,roster,difficulty.value,currentMap.id,mode,scoreTarget);
    aimPitch=openingPitch();
    if(!networkGame)applyBattleRules();
    setLens(openingLens);
    showLineup(state);aimYaw=state.player.gun;playerAlive=true;
    if(start&&!startPreview(lockMouse)){
        beginBattle();
        if(!state.rules.freeDrive||navigator.userActivation?.isActive)startAudio();
    }
    carry=0;last=performance.now();dirty=true;notice='';noticeUntil=0;previousHud='';renderSetupControls();hud();
    if(start&&!preview){canvas.focus({preventScroll:true});if(lockMouse)void enterMouseLook(true);}
}
action.addEventListener('click',()=>toggle(true));
quickStartBtn?.addEventListener('click',()=>toggle(true));
function startDrive(){
    if(!ready||switching||awaitingRoster||currentMap.id!=='yanxi')return;
    reset(true,undefined,false,'drive');
}
for(const button of driveButtons)button.addEventListener('click',startDrive);
enterLobbyBtn?.addEventListener('click',()=>{
    startAudio();
    setScreen('lobby');
});
backToTitleBtn?.addEventListener('click',()=>{
    if(state.mode!=='ready')reset(false);
    setScreen('title');
});
tabSetupBtn?.addEventListener('click',()=>setLobbyTab('setup'));
tabRosterBtn?.addEventListener('click',()=>setLobbyTab('roster'));
$('open-custom-roster')?.addEventListener('click',()=>setLobbyTab('roster'));

$('pause-btn')?.addEventListener('click',()=>{if(state.mode==='playing')toggle(false);});
$('resume-btn')?.addEventListener('click',()=>{if(state.mode==='paused')toggle(true);});
$('restart').addEventListener('click',()=>state.rules.freeDrive?startDrive():reset(true));
$('edit-roster').addEventListener('click',()=>{
    if(!view)return;
    reset(false);
    setScreen('lobby');
});
$('result-rematch')?.addEventListener('click',()=>duo?.match?duo.rematch():reset(true));
$('result-lobby')?.addEventListener('click',()=>{
    if(!view)return;
    reset(false);
    setScreen('lobby');
});
$('result-title-btn')?.addEventListener('click',()=>{
    if(!view)return;
    reset(false);
    setScreen('title');
});

const openManual=()=>fieldManual?.showModal?.();
$('manual-open')?.addEventListener('click',openManual);
$('pause-manual')?.addEventListener('click',openManual);
$('manual-close')?.addEventListener('click',()=>fieldManual?.close?.());
fieldManual?.addEventListener('click',e=>{if(e.target===fieldManual)fieldManual.close();});

const minimapBox=document.querySelector('.minimap'),minimapSizeBtn=$('minimap-size');
function toggleMinimapSize(e){
    e?.preventDefault();e?.stopPropagation();
    const locked=document.pointerLockElement===canvas;
    if(locked)document.exitPointerLock();
    const expanded=minimapBox.classList.toggle('expanded',locked||!minimapBox.classList.contains('expanded'));
    minimapBox.open=true;
    minimapSizeBtn.textContent=expanded?'还原':'放大';
    paintMinimap(performance.now(),true);
}
minimapSizeBtn.addEventListener('click',toggleMinimapSize);
minimapBox.addEventListener('toggle',()=>paintMinimap(performance.now(),true));

function requestReload(){
    if(state.mode==='playing' && canRefill(state.player))reloadRequested=true;
}
$('reload').addEventListener('click',()=>{requestReload();canvas.focus({preventScroll:true});});
// Commander skills are queued here and consumed by the next fixed step of the match.
const skillButtons=[...document.querySelectorAll('[data-skill]')];
let pendingSkill=null;
for(const btn of skillButtons){
    btn.addEventListener('pointerdown',e=>{
        e.preventDefault();
        if(state.mode!=='playing')return;
        pendingSkill=btn.dataset.skill;
        canvas.focus({preventScroll:true});
    });
}
function queueSkill(id){
    if(state.mode!=='playing'||!skillSpec[id])return;
    pendingSkill=id;
}
function setLens(mode,power=2){
    cameraView=mode;
    const scoped=mode==='scope';
    magnification=scoped?power:1;
    view?.setCamera(mode==='chase',magnification);
    if(scoped)killCam=null;
    dirty=true;
    canvas.classList.toggle('scoped',scoped);
    const current=cameraViews[mode];
    $('lens-label').textContent=current.label;
    $('next-lens').textContent=cameraViews[current.next].label;
    $('scope-power').hidden=!scoped;
    $('scope-value').textContent=magnification+'×';
    if(state.mode==='playing')canvas.focus({preventScroll:true});
}
function switchCamera(){
    if(state.mode==='playing' && state.player.hp>0)setLens(cameraViews[cameraView].next);
}
$('camera').addEventListener('click',switchCamera);
$('scope-power').addEventListener('click',()=>{
    if(state.mode==='playing' && magnification>1)setLens('scope',magnification===2?4:2);
});
canvas.addEventListener('wheel',e=>{
    if(state.mode!=='playing'||magnification===1||e.ctrlKey||!e.deltaY)return;
    e.preventDefault();
    const power=wheelPower(magnification,e);
    if(power!==magnification)setLens('scope',power);
},{passive:false});
const mouseLook=$('mouse-look'),reticleLook=$('reticle-look');
const supportsMouseLook=Boolean(canvas.requestPointerLock && !matchMedia('(pointer:coarse)').matches);
if(!supportsMouseLook)mouseLook.hidden=true;
let silentLock=false;
// Keep the mouse-look state visible both on the crosshair and on the corner button.
function syncMouseLookUi(){
    const locked=document.pointerLockElement===canvas;
    mouseLook.textContent=locked?'环视中 · L / Esc 释放':'开启鼠标环视 (L)';
    mouseLook.setAttribute('aria-pressed',String(locked));
    mouseLook.title=locked?'移动鼠标转动炮塔，L 或 Esc 释放鼠标':'点击准星提示或按 L 开启鼠标环视，移动鼠标转动炮塔';
    document.body.classList.toggle('mouse-look-ready',supportsMouseLook);
    document.body.classList.toggle('mouse-look-on',locked);
    if(reticleLook)reticleLook.hidden=!supportsMouseLook||locked;
}
syncMouseLookUi();
// Releasing the mouse through the page keeps Chromium from arming its re-lock cooldown.
async function enterMouseLook(silent=false){
    lockOnDrive=false;
    if(command.camera || !view || !supportsMouseLook || document.pointerLockElement===canvas || state.mode!=='playing')return;
    silentLock=silent;
    try{await canvas.requestPointerLock();}
    catch{
        if(silent){setTimeout(()=>{silentLock=false;},50);return;}
        silentLock=false;
        notice='浏览器刚释放过鼠标，请稍后再按 L';noticeUntil=state.time+2.4;dirty=true;
    }
}
async function toggleMouseLook(){
    if(!view || state.mode==='ready')return;
    if(document.pointerLockElement===canvas){document.exitPointerLock();return;}
    if(state.mode!=='playing')toggle(false);
    await enterMouseLook(false);
}
mouseLook.addEventListener('click',toggleMouseLook);
reticleLook?.addEventListener('click',e=>{
    e.preventDefault();e.stopPropagation();
    void enterMouseLook(false);
});
document.addEventListener('pointerlockerror',()=>{
    const silent=silentLock;
    silentLock=false;
    syncMouseLookUi();
    if(silent)return;
    notice='浏览器刚释放过鼠标，请稍后再按 L';noticeUntil=state.time+2.4;dirty=true;
});
document.addEventListener('pointerlockchange',()=>{
    silentLock=false;
    syncMouseLookUi();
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
const duoText=(zh,en)=>document.documentElement.lang==='en'?en:zh;
const hotkeyPanel=$('hotkeys');
function renderHotkeys(){
    const body=$('hotkeys-body');
    if(!body)return;
    const touring=state.rules.freeDrive;
    const commanding=command.camera?.tactical;
    const sections=shortcutHelp.filter(section=>!(commanding&&section.group==='驾驶')&&
        !((touring||duo?.match||commanding)&&section.group==='指挥官技能'));
    if(!touring&&!duo?.match)sections.splice(commanding?0:1,0,commandHelp);
    body.replaceChildren(...sections.map(section=>{
        const block=document.createElement('section');
        const title=document.createElement('h3');title.textContent=displayText(section.group);
        const list=document.createElement('dl');
        const items=section.items.filter(item=>!(duo?.match&&item.keys==='C')&&
            !(commanding&&section.group==='视角与界面'&&['V','滚轮','L'].includes(item.keys))&&
            (!touring||!['左键 / 空格','R'].includes(item.keys)));
        for(const item of items){
            const dt=document.createElement('dt');dt.textContent=displayText(item.keys);
            const dd=document.createElement('dd');dd.textContent=displayText(touring&&item.keys==='C'?'切换鸟瞰与驾驶':item.label);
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
    if(open){
        if(command.camera)clearControls();
        renderHotkeys();
    }
}
$('hotkeys-toggle')?.addEventListener('click',()=>toggleHotkeys());
$('pause-hotkeys')?.addEventListener('click',()=>toggleHotkeys(true));
$('hotkeys-close')?.addEventListener('click',()=>toggleHotkeys(false));
renderHotkeys();
window.addEventListener('keydown',e=>{
    if(['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName)||document.querySelector('dialog[open]')||switching)return;
    if(command.camera&&!hotkeyPanel.hidden&&!['KeyH','KeyP','KeyF'].includes(e.code))return;
    if(command.keydown(e)){e.preventDefault();return;}
    if(e.altKey||e.metaKey||e.ctrlKey||!view)return;
    if(preview){
        if(e.code==='Space'||e.code==='Enter'){
            if(e.target===channels.music.button)return;
            e.preventDefault();
            if(!e.repeat)finishPreview();
        }else if(keys.has(e.code)&&keys.get(e.code)!=='fire')launchKeys.add(e.code);
        return;
    }
    // A held skip must not become automatic fire after the preview closes.
    if(e.code==='Space'&&e.repeat&&!held.has(e.code))return;
    // The turret keys rotate the gun while they are held.
    if(state.mode==='playing' && (e.code==='KeyQ'||e.code==='KeyE')){e.preventDefault();held.add(e.code);return;}
    const action=shortcutFor(e.code);
    if(action){
        e.preventDefault();
        if(!e.repeat)runShortcut(action);
        return;
    }
    if(!keys.has(e.code))return;
    if(state.mode!=='playing'){
        // A held direction should work on the first tick, even without keyboard repeat.
        if(keys.get(e.code)!=='fire')launchKeys.add(e.code);
        return;
    }
    if(e.code==='Space' && ['BUTTON','SUMMARY'].includes(e.target.tagName))return;
    if(lockOnDrive&&!e.repeat&&keys.get(e.code)!=='fire')void enterMouseLook(true);
    if(e.code==='Space' && !e.repeat)tapFire=true;
    e.preventDefault();held.add(e.code);
});
function runShortcut(action){
    if(action==='fullscreen'){void toggleFullscreen();return;}
    if(action==='help'){toggleHotkeys();return;}
    if(state.mode==='ready')return;
    if(action==='command' && state.mode==='playing'){command.toggle();return;}
    if(command.camera && !['minimap','pause','revive'].includes(action))return;
    if(action==='camera')switchCamera();
    else if(action==='minimap')toggleMinimapSize();
    else if(action==='reload'){if(state.mode==='playing')requestReload();}
    else if(action.startsWith('skill-')){if(!duo?.match&&state.mode==='playing')queueSkill(action.slice(6));}
    else if(action==='revive'){if(state.mode==='playing'&&canReviveUnit(state)){pendingRevive=true;dirty=true;}}
    else if(action==='pause'){if(['playing','paused'].includes(state.mode))toggle();}
    else if(action==='mouse-look')void toggleMouseLook();
}
window.addEventListener('keyup',e=>{held.delete(e.code);launchKeys.delete(e.code);});
function pressed(name){return held.has(name)||[...keys].some(([code,action])=>action===name && held.has(code));}
function stopOnBlur(){
    if(duo?.match){
        launchKeys.clear();clearControls();carry=0;duo.blur();return;
    }
    if(preview)sound.sync(state);
    if(state.mode==='playing'){pauseGame(state);sound.sync(state);dirty=true;hud();}
    launchKeys.clear();clearControls();carry=0;
}
window.addEventListener('blur',stopOnBlur);
window.addEventListener('pagehide',stopOnBlur);
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopOnBlur();});
canvas.addEventListener('pointerdown',e=>{
    if(state.mode==='ready'){
        if(e.button!==0 && e.pointerType==='mouse')return;
        e.preventDefault();
        canvas.setPointerCapture(e.pointerId);
        showcaseDrag={id:e.pointerId,x:e.clientX,y:e.clientY};
        showcaseHoldUntil=performance.now()+4000;
        return;
    }
});
const pointer=bindTurretPointer(canvas,{
    active:()=>state.mode==='playing'&&!command.camera,
    power:()=>magnification,
    aim:(dx,dy)=>{aimYaw+=dx;aimPitch=limitLook(aimPitch+dy);},
    tap:()=>{tapFire=true;}
});
canvas.addEventListener('pointermove',e=>{
    if(state.mode==='ready'){
        if(!showcaseDrag||showcaseDrag.id!==e.pointerId)return;
        const dx=e.clientX-showcaseDrag.x,dy=e.clientY-showcaseDrag.y;
        showcaseDrag.x=e.clientX;showcaseDrag.y=e.clientY;
        showcaseYaw+=dx*.0065;
        showcasePitch=Math.max(.08,Math.min(.58,showcasePitch+dy*.0045));
        showcaseHoldUntil=performance.now()+4000;
        dirty=true;
        return;
    }
});
for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,e=>{
    if(showcaseDrag?.id===e.pointerId)showcaseDrag=null;
});
for(const button of document.querySelectorAll('[data-key]')){
    const key=button.dataset.key;
    button.addEventListener('pointerdown',e=>{
        e.preventDefault();if(state.mode!=='playing')return;
        button.setPointerCapture(e.pointerId);held.add(key);
        if(key==='fire')tapFire=true;
    });
    for(const type of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(type,()=>held.delete(key));
}
function updateSkillHud(s){
    for(const btn of skillButtons){
        const id=btn.dataset.skill;
        const left=skillCooldownLeft(s,id);
        const available=skillReady(s,id);
        const ready=available&&s.mode==='playing'&&s.player.hp>0;
        btn.disabled=!ready;
        btn.dataset.ready=ready?'1':'0';
        const label=btn.querySelector('.skill-state');
        const text=displayText(left>0?Math.ceil(left)+'s':s.mode!=='playing'?'待命':available?'就绪':'无故障');
        if(label&&label.textContent!==text)label.textContent=text;
    }
}
function updateModules(s){
    if(!moduleStatus)return;
    const p=s.player;
    const active=(s.mode==='playing'||s.mode==='paused') && p.hp>0;
    const broken=vehicles[p.type].wheels?(s.rules?.immobilize?'车轮受损 · 无法行驶':'车轮受损'):(s.rules?.immobilize?'履带断裂 · 无法行驶':'履带受损');
    const items=active?[
        ['tracks',p.trackTimer??0,broken],
        ['engine',p.engineTimer??0,'动力受损'],
        ['turret',p.turretTimer??0,'炮塔受震'],
    ].filter(([,rem])=>rem>0):[];
    const key=p.type+'|'+items.map(([k,r])=>k+':'+Math.ceil(r*10)/10).join('|');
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
    const duration=p.cycleDuration;
    const tenths=Math.ceil(p.cooldown*10-1e-9)/10;
    const label=(p.refilling?(vehicles[p.type].weapon.magazine?'换匣 ':'装填 '):'冷却 ')+tenths.toFixed(1)+' 秒';
    if($('cycle-text').textContent!==displayText(label))$('cycle-text').textContent=label;
    $('cycle-fill').style.transform='scaleX('+(1-p.cooldown/duration)+')';
}
function drawCompass(deg){
    if(!compassCtx)return;
    const w=compass.width,h=compass.height,span=120,pxPerDeg=w/span,center=w/2;
    compassCtx.clearRect(0,0,w,h);
    compassCtx.font='600 22px ui-monospace, monospace';
    compassCtx.fillStyle='#fcf5df';
    compassCtx.textAlign='center';
    compassCtx.lineWidth=2;
    const first=Math.ceil((deg-span/2)/5)*5;
    for(let bearing=first;bearing<=deg+span/2;bearing+=5){
        const x=center+(bearing-deg)*pxPerDeg;
        const major=bearing%45===0;
        compassCtx.strokeStyle=major?'#f4e8bc':'#d8e0cf';
        compassCtx.beginPath();compassCtx.moveTo(x,h-3);compassCtx.lineTo(x,h-(major?17:9));compassCtx.stroke();
        if(major)compassCtx.fillText(displayText(compassLabel(bearing)),x,h-23);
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
            // An enemy the crew has not spotted gives no bearing.
            if(!v.friendly&&s.recon?.enabled&&!v.spotted)continue;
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
function renderResultCard(s,friends){
    const titleEl=$('result-title'),detailEl=$('result-detail'),statsEl=$('result-stats');
    if(!titleEl || !detailEl || !statsEl)return;
    // Holding the square scores over time, so the raw counters carry fractions.
    const ours=Math.round(s.score),theirs=Math.round(s.enemyScore);
    titleEl.textContent={won:'我方胜利',lost:'我方战败',draw:'平局'}[s.mode]??'战局结算';
    detailEl.textContent=
        s.mode==='won'?(s.rules?.respawn?'积分 '+ours+' 比 '+theirs:'敌方 '+s.initialEnemies+' 辆战车已全歼'):
        s.mode==='lost'?(s.rules?.respawn?'积分 '+ours+' 比 '+theirs:'我方 '+s.initialFriends+' 辆战车已全损'):
        '双方战车全部损毁';
    if(s.mission){
        const label=s.mode==='won'?'全部波次已清除':s.mode==='draw'?'双方战车全部损毁':s.mission.integrity<=0?'据点失守':'我方车辆全损';
        detailEl.textContent=displayText(label)+' · '+displayText('波次')+' '+s.mission.wave+' / '+s.mission.total;
    }
    const items=[
        {label:duo?.match?duoText('我方得分','Team score'):'个人得分',value:String(ours)},
        {label:s.rules?.respawn?'双方积分':'我方存活',value:s.rules?.respawn?(ours+' : '+theirs):(friends+' / '+s.initialFriends)},
        {label:'战局模式',value:getBattleMode(s.playMode).label}
    ];
    const summary=summarize(s.report);
    const percent=v=>Math.round(v*100)+'%';
    items.push(
        {label:'命中率',value:percent(summary.accuracy)},
        {label:'穿透率',value:percent(summary.penetration)},
        {label:'击毁 / 阵亡',value:summary.kills+' / '+summary.deaths},
        {label:'造成伤害',value:String(summary.damageDealt)},
        {label:'承受伤害',value:String(summary.damageTaken)},
        {label:'最远击杀',value:Math.round(summary.longestKill)+' m'}
    );
    if(s.rules.waveHeal)items.push({label:'波间恢复总量',value:String(summary.waveRecovery)});
    if(s.rules.friendlyFire)items.push(
        {label:'我方误伤总量',value:String(summary.friendlyFireDamage)},
        {label:'我方误毁车辆',value:String(summary.friendlyFireKills)}
    );
    statsEl.replaceChildren(...items.map(item=>{
        const box=document.createElement('div');box.className='result-stat';
        const l=document.createElement('span');l.textContent=displayText(item.label);
        const v=document.createElement('b');v.textContent=item.value;
        box.append(l,v);
        return box;
    }));
    const zonesEl=$('result-zones');
    if(zonesEl){
        const order=[['front','正面'],['side','侧面'],['rear','后部'],['top','顶部'],['bottom','底部']];
        const total=order.reduce((sum,[key])=>sum+(summary.zones[key]??0),0);
        zonesEl.hidden=!total;
        if(total){
            zonesEl.replaceChildren(...order.map(([key,label])=>{
                const row=document.createElement('div');row.className='zone-row';
                const name=document.createElement('span');name.textContent=displayText(label);
                const bar=document.createElement('i');bar.style.width=((summary.zones[key]/total)*100).toFixed(1)+'%';
                const count=document.createElement('b');count.textContent=String(summary.zones[key]);
                row.append(name,bar,count);
                return row;
            }));
        }
    }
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
    const overhead=document.body.classList.contains('commanding');
    const key=[s.mode,s.map,screen,switching,awaitingRoster,overhead,s.score,s.enemyScore,friends,s.initialFriends,s.enemies.length,s.initialEnemies,
        pending.length,p.type,p.hp,p.ammo,p.refilling,notice,s.time<noticeUntil,speed,gear,pitch,waiting,ready,
        s.rules?.scoreTarget,s.mission?.wave,s.mission?.revivesLeft,Math.ceil(((s.mission?.reviveAt??0)-s.time)*5)*(s.mission?.reviveAt!=null?1:0),s.mission?.contested,s.mission?.breached,Math.ceil(s.mission?.integrity??100),Math.ceil((s.mission?.nextAt??0)-s.time)*(s.mission?.nextAt?1:0),
        Math.ceil(skillCooldownLeft(s,'smoke')),Math.ceil(skillCooldownLeft(s,'repair')),skillReady(s,'repair'),
        Math.round((s.objective?.progress??0)*20),s.objective?.owner??''].join(',');
    if(key===previousHud)return;previousHud=key;
    const ended=['lost','won','draw'].includes(s.mode);
    const desiredScreen=preview?'preview':s.mode==='playing'?'battle':s.mode==='paused'?'paused':ended?'result':(screen==='lobby'?'lobby':'title');
    if(desiredScreen!==screen)setScreen(desiredScreen);
    document.body.classList.toggle('in-garage',s.mode==='ready'||ended);
    const touring=Boolean(s.rules.freeDrive);
    document.body.classList.toggle('free-drive',touring);
    $('command-toggle').querySelector('span').textContent=displayText(overhead?'回到驾驶':touring?'鸟瞰古城':'战术指挥');
    for(const button of driveButtons){
        button.hidden=currentMap.id!=='yanxi';
        button.disabled=!ready||switching||awaitingRoster;
    }
    if(s.mode==='paused'){
        pauseOverlay.querySelector('h2').textContent=displayText(touring?'驾驶已暂停':'对战已暂停');
        $('resume-btn').textContent=displayText(touring?'继续驾驶':'继续对战');
        $('edit-roster').textContent=displayText(touring?'返回战备':'调整阵营与编组');
    }
    $('phase').textContent={ready:'准备入场',playing:'交战中',paused:'已暂停',won:'我方胜利',lost:'我方战败',draw:'平局'}[s.mode];
    if(touring)$('phase').textContent=displayText('砚溪渡 · 春汛开市');
    action.textContent=ready?{ready:'开始对战',playing:'暂停对战',paused:'继续对战',won:'再战一局',lost:'重新出战',draw:'再战一局'}[s.mode]:'正在装载…';
    if(quickStartBtn){
        quickStartBtn.disabled=!ready || switching || awaitingRoster;
        quickStartBtn.textContent=ready?'直接出战':'正在装载…';
    }
    $('restart').disabled=s.mode==='ready';
    $('edit-roster').disabled=!ready||s.mode==='ready';
    modeSelect.disabled=switching||s.mode!=='ready';
    modeSelect.value=s.mode==='ready'?playMode:s.playMode;
    // Only the points match has a goal to move.
    if(scoreTargetInput){
        scoreTargetInput.disabled=!s.rules?.respawn;
        if(document.activeElement!==scoreTargetInput)scoreTargetInput.value=String(s.rules?.scoreTarget||scoreTarget);
    }
    if(s.mode!=='playing' && document.pointerLockElement===canvas)document.exitPointerLock();
    $('score').textContent=String(Math.round(s.score)).padStart(5,'0');
    const pendingFriendly=pending.filter(r=>r.friendly).length;
    const pendingEnemy=pending.length-pendingFriendly;
    $('friends').textContent=friends+' / '+s.initialFriends+((s.rules?.respawn||s.rules?.waveRevive)&&pendingFriendly?' · 待 '+pendingFriendly:'');
    const enemyTotal=s.mission?.lineups?.[s.mission.wave-1].length??s.initialEnemies;
    $('hostiles').textContent=s.enemies.length+' / '+enemyTotal+((s.rules.respawn||s.mission?.lineups)&&pendingEnemy?' · 待 '+pendingEnemy:'');
    const track=$('score-track');
    if(track){
        track.hidden=!s.rules?.respawn;
        if(!track.hidden){
            $('score-goal').textContent=s.rules.scoreTarget;
            $('score-split').textContent=Math.round(s.score)+' : '+Math.round(s.enemyScore);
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
    const capacity=vehicles[p.type].weapon.magazine??1;
    $('ammo-label').textContent=displayText(capacity===1?'炮膛':'弹匣');
    $('ammo-value').textContent=capacity===1?displayText(p.ammo?'已装填':'装填中'):p.ammo+' / '+capacity;
    if(ammoPips.childElementCount!==capacity)ammoPips.replaceChildren(...Array.from({length:capacity},()=>document.createElement('i')));
    Array.from(ammoPips.children).forEach((pip,i)=>pip.classList.toggle('loaded',i<p.ammo));
    if(speedValue)speedValue.textContent=speed+' km/h';
    if(gearValue)gearValue.textContent=displayText(gear);
    if(pitchValue)pitchValue.textContent=pitch.toFixed(1)+'°';
    $('reload').hidden=capacity===1;
    $('reload').disabled=s.mode!=='playing'||!canRefill(p);
    updateSkillHud(s);
    const captureTrack=$('capture-track');
    if(captureTrack){
        const objective=s.objective;
        const on=Boolean(objective?.zone&&s.rules?.objective);
        captureTrack.hidden=!on;
        if(on){
            const progress=objective.progress??0;
            const fill=$('capture-fill');
            fill.style.width=((progress+1)/2*100).toFixed(1)+'%';
            fill.dataset.owner=objective.owner??'';
            $('capture-label').textContent=displayText(objective.contested?'广场争夺中':
                objective.owner==='friendly'?'我方控制广场':objective.owner==='enemy'?'敌方控制广场':'广场无人控制');
        }
    }
    const mission=$('mission-status');mission.hidden=!s.mission;
    const wavePreview=$('wave-preview');
    const incoming=s.mission?.nextAt!=null?s.mission.lineups?.[s.mission.wave]:null;
    wavePreview.hidden=!incoming;
    if(incoming)wavePreview.textContent=groupLineup(incoming).map(({type,count})=>vehicles[type].tag+' ×'+count).join('  /  ');
    if(s.mission){
        const m=s.mission,parts=[displayText('波次')+' '+m.wave+' / '+m.total,displayText('剩余波次')+' '+(m.total-m.wave)];
        if(s.rules.defend){
            parts.push(displayText('守备值')+' '+Math.ceil(m.integrity)+'%');
            if(m.breached)parts.push(displayText(m.contested?'争夺中':'据点告急'));
            mission.dataset.threat=m.breached&&!m.contested?'true':'false';
        }else delete mission.dataset.threat;
        if(m.nextAt!==null)parts.push(displayText('下一波')+' '+Math.max(0,Math.ceil(m.nextAt-s.time))+'s');
        mission.textContent=parts.join(' · ');
    }
    if(ended)renderResultCard(s,friends);
    const message=notice && s.time<noticeUntil?notice:'';
    $('feedback').textContent=message;$('feedback').hidden=!message;
    renderMissionRevive(s);
    canvas.dataset.mode=s.mode;
}
let pendingRevive=null,reviveKey='';
function renderMissionRevive(s){
    const bar=$('mission-revive'),cardsEl=$('mission-revive-cards'),label=$('mission-revive-label'),
        timerEl=$('mission-revive-timer'),fillEl=$('mission-revive-fill'),defaultBtn=$('mission-revive-default'),
        noteEl=$('mission-revive-note');
    if(!bar||!cardsEl||!defaultBtn)return;
    const primary=defaultReviveUnit(s);
    if(!canReviveUnit(s)||!primary){bar.hidden=true;reviveKey='';return;}
    const lost=lostMissionUnits(s);
    const delay=s.rules.waveReviveDelay??20;
    const left=s.mission.reviveAt!=null?Math.max(0,s.mission.reviveAt-s.time):delay;
    bar.hidden=false;
    if(timerEl)timerEl.textContent=Math.ceil(left)+'s';
    if(fillEl)fillEl.style.transform='scaleX('+Math.min(1,left/Math.max(.1,delay))+')';
    const others=lost.filter(v=>v.id!==primary.id);
    const key=JSON.stringify([document.documentElement.lang,s.mission.revivesLeft,primary.id,primary.type,...others.map(v=>[v.id,v.type])]);
    if(key===reviveKey)return;
    reviveKey=key;
    if(label)label.textContent=displayText('本波可复活 1 辆');
    if(noteEl)noteEl.textContent=displayText('倒计时结束自动复活');
    const kbd=document.createElement('kbd');kbd.textContent='G';
    defaultBtn.replaceChildren(kbd,' ',displayText('默认复活')+' · '+vehicles[primary.type].tag);
    defaultBtn.onclick=()=>{pendingRevive=primary.id;dirty=true;};
    cardsEl.replaceChildren(...others.map(v=>{
        const btn=document.createElement('button');
        btn.type='button';
        btn.dataset.reviveId=String(v.id);
        btn.textContent=displayText('改选')+' '+vehicles[v.type].tag;
        btn.addEventListener('click',()=>{
            pendingRevive=v.id;
            dirty=true;
        });
        return btn;
    }));
}
function frame(now){
    // A load or restart can finish after the pending animation frame was timestamped.
    const delta=last?Math.max(0,Math.min(.12,(now-last)/1000)):0;last=now;
    if(preview){
        if(!document.hidden&&document.hasFocus()){
            preview.elapsed=Math.min(preview.shot.duration,preview.elapsed+Math.min(previewStepLimit,delta));
            sound.sync(state,preview.elapsed);
            const progress=preview.shot.seek(preview.elapsed);
            previewFill.style.transform='scaleX('+progress+')';
            if(preview.shot.arrival>.7)previewOverlay.style.opacity=String((1-preview.shot.arrival)/.3);
            if(!reducedMotion||dirty){
                view.draw(state,preview.elapsed,preview.aim);
                blendPreview();
                const {shot,preparation}=preview;
                if(preparation&&preview.elapsed>.35&&shot.flyby&&!shot.blend&&!shot.capture){
                    if(preparation.next().done)preview.preparation=null;
                }
                dirty=false;
            }
            if(progress>=1)finishPreview();
        }
        requestAnimationFrame(frame);
        return;
    }
    if(state.mode==='ready' && view && !document.hidden){
        showcaseTime+=delta;
        if(!reducedMotion && !showcaseDrag && now>showcaseHoldUntil){
            showcaseYaw+=delta*(currentMap.id==='yanxi'?.023:.09);
        }
        const targetPan=window.innerWidth>=960?(screen==='lobby'?.34:-.18):0;
        showcasePan+=(targetPan-showcasePan)*Math.min(1,delta*7);
        // Advance the sky and orbit every tick. Only idle redraws are capped,
        // preserving the fractional interval on high-refresh displays.
        if(dirty || showcaseDrag || Math.abs(targetPan-showcasePan)>.001){
            lastShowcaseFrame=now;
            dirty=true;
        }else{
            const intervals=Math.floor((now-lastShowcaseFrame+.5)/showcaseInterval);
            if(intervals>0){
                lastShowcaseFrame+=intervals*showcaseInterval;
                dirty=true;
            }
        }
    }else if(state.mode==='playing'){
        // A confirmed kill slows the battle down for a moment and pulls the camera to the wreck.
        if(command.camera)command.panKeys(Number(pressed('right'))-Number(pressed('left')),Number(pressed('down'))-Number(pressed('up')),delta);
        const killActive=Boolean(!command.camera&&killCam&&killCam.until>now);
        carry+=delta*(killActive?.4:1);
        const pointerFire=pointer.firing(now);
        while(carry>=fixed && state.mode==='playing'){
            aimYaw+=turretJog(held,fixed,magnification);
            const driver=state.player;
            const heading=driver.angle;
            const commandInput=command.input();
            const solved=commandInput.commander||state.rules.freeDrive?{yaw:aimYaw,pitch:aimPitch}:view.solveAim(state,aimYaw,aimPitch);
            const input={...commandInput,...steering(pressed),
                yaw:solved.yaw,pitch:solved.pitch,fire:pointerFire||tapFire||pressed('fire'),reload:reloadRequested,
                skill:pendingSkill,revive:pendingRevive??undefined,scoped:magnification>1};
            if(duo?.match)duo.step(input);
            else stepGame(state,input,fixed);
            if(state.rules.freeDrive)aimYaw+=driver.angle-heading;
            pendingSkill=null;pendingRevive=null;
            if(state.netTick===undefined&&driver===state.player && state.player.fired===state.time){
                // The shot has left the barrel. Leave a small, repeatable lift for the next shot.
                aimPitch=limitLook(aimPitch+.004*driver.recoilVel);
            }
            view.sampleTracks(state,fixed);
            if(driver!==state.player){
                if(commandInput.takeControl!==state.player.id){
                    setLens('chase');
                    clearControls();aimYaw=state.player.gun;aimPitch=state.player.pitch;
                }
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
        if(!alive)setLens('chase');
        if(alive){setLens(openingLens);flashRespawn();}
        dirty=true;
    }
    if(dirty){
        const inShowcase=state.mode==='ready';
        const time=inShowcase?showcaseTime:(state.time+endTail);
        // In co-op the fallen driver follows the surviving partner without taking the controls.
        const watching=duo?.match&&state.player.hp<=0&&state.mode==='playing'&&state.allies.find(v=>v.hp>0);
        const scene=watching?{...state,player:watching,allies:[]}:state;
        document.body.classList.toggle('duo-watching',Boolean(watching));
        sound.sync(scene);
        view.draw(scene,time,watching?{yaw:watching.gun,pitch:watching.pitch}:inShowcase
            ?{yaw:aimYaw,pitch:aimPitch,showcase:{active:true,yaw:showcaseYaw,pitch:showcasePitch,panRight:showcasePan}}
            :{command:command.camera,yaw:aimYaw,pitch:aimPitch,killCam:killCam&&killCam.until>now?{x:killCam.x,y:killCam.y,z:killCam.z}:null},
            delta);
        command.render();
        for(const e of state.events){
            sound.event(e);showImpact(e);
            if(e.kind==='respawn'){
                notice=e.revived?'已复活 · '+vehicles[e.vehicleType].name:
                    e.respawnPlayer?'已重新部署 · '+vehicles[state.player.type].name:'补充兵力已入场';
                noticeUntil=state.time+2.2;dirty=true;
            }else if(e.kind==='spotted'){
                notice='发现敌车';noticeUntil=state.time+1.6;dirty=true;
            }else if(e.kind==='lost-sight'){
                notice='目标失去视线';noticeUntil=state.time+1.4;dirty=true;
            }else if(e.kind==='wave-recovery'){
                notice=e.heal?displayText('全队整备 · 装甲合计 +{n}').replace('{n}',e.heal):'全队装甲已满';noticeUntil=state.time+2.8;
            }else if(e.kind==='wave'){
                notice='敌方增援 · 第 '+e.index+' 波';noticeUntil=state.time+2.8;dirty=true;
            }else if(e.kind==='capture-flip'){
                notice=e.owner==='friendly'?'我方控制广场':e.owner==='enemy'?'敌方控制广场':'广场陷入争夺';
                noticeUntil=state.time+2.2;dirty=true;
            }else if(e.kind==='smoke'){
                notice='烟幕已投放';noticeUntil=state.time+1.6;dirty=true;
            }else if(e.kind==='repair-start'){
                notice='抢修中 · 移动受限';noticeUntil=state.time+1.6;dirty=true;
            }else if(e.kind==='repair-done'){
                notice='抢修完成 · 故障已排除';noticeUntil=state.time+1.8;dirty=true;
            }else if(e.kind==='pack-taken'&&e.player){
                notice=displayText('获得血包 · 装甲 +{n}').replace('{n}',e.heal);noticeUntil=state.time+1.8;dirty=true;
            }else if(!duo?.match&&(e.kind==='wreck'||e.kind==='detonate')&&e.playerShot&&!e.friendlyFire && !command.camera && magnification===1){
                killCam={until:performance.now()+1600,x:e.x,y:e.y,z:e.z};
            }
        }
        if(!inShowcase)updateMarkers(scene,time);
        if(time>=impactUntil)$('impact-note').hidden=true;
        if(time>=hitUntil){reticle.classList.remove('confirmed');reticle.dataset.hit='';}
        if(time>=flashUntil && stageFlash)stageFlash.dataset.kind='';
        paintMinimap(now);state.events.length=0;hud();dirty=false;
        const p=state.player,nearest=state.enemies.reduce((best,v)=>v.hp<=0||(state.recon?.enabled&&!v.spotted)?best:
            (!best||Math.hypot(v.x-p.x,v.z-p.z)<Math.hypot(best.x-p.x,best.z-p.z)?v:best),null);
        let bearing='';
        if(nearest && state.mode==='playing'){
            const a=Math.atan2(nearest.z-p.z,nearest.x-p.x)-p.gun;
            const d=Math.atan2(Math.sin(a),Math.cos(a));
            if(Math.abs(d)>.56)bearing=Math.abs(d)>2.4?'敌车在后方':d>0?'敌车在右侧 ›':'‹ 敌车在左侧';
        }
        $('contact').textContent=watching?duoText('座车已损毁 · 正在观战好友','Tank destroyed · Spectating your friend'):bearing;
    }
    requestAnimationFrame(frame);
}
async function prepareDuo(id,lineup){
    const next=getMap(id);
    switching=true;
    try{
        const types=rosterTypes(lineup);
        if(currentMap===next)await view.ensureTanks(types);
        else{
            const solo=mapRoster(id);
            await view.setMap(next,[...new Set([...types,...battleTypes(solo,playMode,id)])]);
            currentMap=next;roster=solo;mapSelect.value=id;
            frameYanxi();renderRoster();
            $('heading-note').textContent=displayText(next.note);
            reset(false);
        }
    }finally{switching=false;dirty=true;hud();}
}
function onlinePlay(){
    return installDuo({
        mapId:()=>currentMap.id,portraits,unlock:startAudio,prepare:prepareDuo,
        start(game){
            toggleHotkeys(false);
            reset(false,undefined,false,'classic',game);
            renderHotkeys();
            if(game.mode==='playing'){startAudio();lockOnDrive=true;}
        },
        finish(){
            if(document.pointerLockElement===canvas)document.exitPointerLock();
            toggleHotkeys(false);
            reset(false);renderHotkeys();setScreen('title');
        },
        refresh(modeChanged,seatChanged,fired){
            dirty=true;
            if(fired)aimPitch=limitLook(aimPitch+.004*state.player.recoilVel);
            if(!modeChanged&&!seatChanged)return;
            launchKeys.clear();clearControls();carry=0;last=performance.now();
            if(seatChanged){
                setLens('chase');aimYaw=state.player.gun;aimPitch=state.player.pitch;
                notice='已接手友车 · '+vehicles[state.player.type].name;noticeUntil=state.time+2.2;
            }
            if(state.mode==='playing'){startAudio();lockOnDrive=true;}
            else sound.sync(state);
            hud();
        }
    });
}
try{
    // The garage stays usable while models for the selected mode decode.
    view=await openingView;
    view.setQuality(graphicsQuality);
    view.draw(state,0,{yaw:aimYaw,pitch:aimPitch,showcase:{active:true,yaw:showcaseYaw,pitch:showcasePitch,panRight:showcasePan}});
    $('drive-poster').hidden=true;hud();
    requestAnimationFrame(frame);
    await view.loadTanks();
    while(true){
        const selected=roster,mode=playMode;
        try{await view.ensureTanks(battleTypes(selected,mode,currentMap.id));}
        catch(error){if(selected===roster&&mode===playMode)throw error;}
        if(selected!==roster||mode!==playMode)continue;
        if(rosterDirty)saveRoster();
        break;
    }
    ready=true;renderRoster();
    action.disabled=mouseLook.disabled=$('camera').disabled=false;
    if(quickStartBtn)quickStartBtn.disabled=false;
    hideLoadProgress();
    if(pendingMap){const id=pendingMap;pendingMap='';await switchMap(id);}
    else if(rosterDirty){rosterDirty=false;reset(false);}
    if(!driveLink&&!$('tank-assets')&&/^https?:$/.test(location.protocol))duo=onlinePlay();
    if(driveLink&&screen==='title'){
        startDrive();
        // A deep link can start before the browser permits audio playback.
        const activate=()=>{
            window.removeEventListener('keydown',activate);
            window.removeEventListener('pointerdown',activate);
            if(state.mode==='playing')startAudio();
        };
        window.addEventListener('keydown',activate);
        window.addEventListener('pointerdown',activate);
    }
    dirty=true;hud();
}catch(error){
    showLoadFailure(error);
}
function showLoadFailure(error){
    loadFailed=true;
    console.error(error);hideLoadProgress();$('feedback').hidden=false;$('feedback').textContent='三维战场载入失败，请刷新页面重试。';action.textContent='重新载入';action.disabled=false;
    const retry=()=>location.reload();
    action.addEventListener('click',retry,{once:true});
    if(quickStartBtn){
        quickStartBtn.textContent=displayText('重新载入');
        quickStartBtn.disabled=false;
        quickStartBtn.addEventListener('click',retry,{once:true});
    }
}
