import {beginGame} from './orchard-game.mjs';
import {mapList} from './orchard-maps.mjs';
import {displayText} from './i18n/translate.mjs';
import vehicles from './orchard-vehicles.json' with {type:'json'};
import {loadPeer,openLink,validCode} from './orchard-net-peer.mjs';
import {applyGuestFrame,createDuo,driverInput,duoRoster,guestFrame,guestView,isTank,smoothGuest,stepDuo,validSetup} from './orchard-net-battle.mjs';

const t=(zh,en)=>document.documentElement.lang==='en'?en:zh;
const finished=s=>['won','lost','draw'].includes(s?.mode);
const errors={
    webrtc:['此浏览器不支持 WebRTC，请换用新版桌面浏览器。','WebRTC is unavailable. Try a recent desktop browser.'],
    cloud:['无法连接 PeerJS 公共服务，请检查网络后重试。','Could not reach PeerJS Cloud. Check your connection and retry.'],
    direct:['两端无法直连。请尝试更换网络，本房间没有中继。','Direct connection failed. Try another network. This room has no relay.'],
    timeout:['重连超时，房间已关闭。','Reconnect timed out. The room has closed.'],
    busy:['房间已有两位玩家。','This room is full.'],
    missing:['找不到房间，请核对房间号，确认房主仍在线。','Room not found. Check the code and that the host is online.'],
    version:['双方游戏版本不同，请刷新后重试。','Versions differ. Refresh both pages and retry.'],
    protocol:['联机数据异常，请刷新后重新建房。','Unexpected match data. Refresh and create another room.'],
    load:['有一方未能载入战场，请刷新后重试。','A player could not load the battlefield. Refresh and retry.'],
    left:['对方已退出，房间已关闭。','The other player left. The room has closed.']
};

export function installDuo({mapId,portraits,unlock,prepare,start,finish,refresh}){
    const el=id=>document.getElementById('duo-'+id);
    const dialog=el('room'),action=el('action'),ping=el('ping'),status=el('status');
    const leaveButtons=document.querySelectorAll('.duo-leave');
    const resume=document.getElementById('resume-btn');
    const reconnect=document.getElementById('duo-reconnect');
    const invite=new URL(location.href);
    invite.search='';invite.hash='';
    let host,setup,code,link,game,loading,failure;
    let generation=0,revision=0,round=0,seed=0,ready=false,joining=false,retrying=false;
    let localLoaded=false,otherLoaded=false,loadTimeout,ms;
    let remote=null,received=0,pending=[],inputTick=0,previous=null;

    function language(){
        el('open').textContent=t('双人联机','Play online');
        leaveButtons.forEach(b=>b.textContent=t('退出联机','Leave room'));
        for(const node of dialog.querySelectorAll('[data-en]')){
            node.dataset.zh??=node.textContent;
            node.textContent=t(node.dataset.zh,node.dataset.en);
        }
        el('map').replaceChildren(...mapList.map(m=>new Option(displayText(m.name),m.id)));
        for(const seat of ['host','guest']){
            el(seat).replaceChildren(...Object.entries(vehicles).map(([id,v])=>new Option(displayText(v.name),id)));
        }
        render();
    }
    function render(){
        const online=Boolean(link?.connected),locked=Boolean(loading||retrying);
        const waiting=t('连接中断，正在自动重连…','Disconnected. Reconnecting…');
        ping.hidden=!game;
        ping.textContent=t('双人','Online')+' · '+(ms==null?'…':ms+' ms');
        reconnect.hidden=!game||!retrying;
        reconnect.textContent=waiting;
        resume.disabled=Boolean(game&&retrying);
        el('menu').hidden=Boolean(code);
        el('setup').hidden=!code;
        for(const control of [el('create'),...el('join').elements])control.disabled=joining;
        status.toggleAttribute('data-error',Boolean(failure));
        status.textContent=failure?t(...errors[failure]):retrying?waiting:joining?t('正在连接…','Connecting…'):'';
        if(!code)return;
        el('number').textContent=code;
        el('copy').hidden=!host;
        invite.hash='room='+code;
        el('link').value=invite.href;
        for(const k of ['map','mode','host','guest']){
            el(k).value=setup[k];
            el(k).disabled=locked||(k==='guest'?host||ready:!host);
        }
        for(const k of ['host','guest'])el(k+'-img').src=portraits[setup[k]];
        const you=t(' · 你',' · You');
        el('host-label').textContent=t('房主','Host')+(host?you:'');
        el('guest-label').textContent=t('好友','Guest')+(host?'':you)+(ready?t(' · 已准备',' · Ready'):'');
        dialog.toggleAttribute('data-coop',setup.mode==='coop');
        const rule=setup.mode==='coop'?t('两人并肩作战，击毁全部敌车。','Fight together against four AI tanks.'):
            setup.mode==='teams'?t('双方各带五辆 AI 战车，被击毁后自动接手队友。','Five AI escorts per side. Take over a surviving escort if destroyed.'):
            t('两辆战车单挑，击毁对手获胜。','One tank each. Destroy your rival to win.');
        el('rules').textContent=rule+t(' 全图可见，不使用指挥技能。按 P 暂停双方对战。',' Full visibility, no commander skills. P pauses both players.');
        action.disabled=!online||locked||host&&!ready;
        action.textContent=host?t('开始对战','Start battle'):ready?t('取消准备','Cancel ready'):t('准备','Ready');
        if(!retrying)status.textContent=loading?t('正在等待双方载入战场…','Loading both battlefields…'):
            !online?t('把房间号或邀请链接发给好友','Share the room code or invite link'):
            host?(ready?t('好友已准备','Your friend is ready'):t('等待好友准备','Waiting for your friend')):
            ready?t('等待房主开始','Waiting for the host'):t('已连接，请选车并准备','Connected. Choose a tank and ready up.');
    }
    function show(){
        if(!dialog.open)dialog.showModal();
        render();
    }
    function clearInput(){
        remote=previous=null;pending=[];inputTick=0;
    }
    function cancelLoad(){
        clearTimeout(loadTimeout);
        loading=null;localLoaded=otherLoaded=false;
    }
    function endMatch(){
        cancelLoad();clearInput();
        const active=game;
        game=null;
        document.body.classList.remove('duo-match');
        if(active)finish();
    }
    function leave(reason){
        generation++;
        link?.close(!reason);link=null;
        joining=ready=retrying=false;code=ms=null;failure=reason;
        endMatch();el('link').hidden=true;
        render();
        if(reason)show();else dialog.close();
    }
    function publish(changed=false){
        if(changed){revision++;ready=false;}
        link.send({type:'setup',setup,code,revision,ready});
        render();
    }
    function activate(s){
        cancelLoad();clearInput();
        game=s;dialog.close();
        document.body.classList.add('duo-match');
        start(game);
        render();
    }
    function baseline(){
        link.send({type:'start',round,seed,frame:guestFrame(game,[],true)});
    }
    function startIfReady(){
        if(!host||!localLoaded||!otherLoaded||!link.connected)return;
        const s=createDuo(setup,seed);
        beginGame(s);
        activate(s);baseline();
    }
    async function load(){
        const marker=loading={};
        const failed=()=>{
            if(loading!==marker)return;
            link.send({type:'loadFailed'});leave('load');
        };
        render();
        loadTimeout=setTimeout(failed,90000);
        try{
            await prepare(setup.map,duoRoster(setup));
            if(loading!==marker)return;
            localLoaded=true;
            if(host)startIfReady();else link.send({type:'loaded',round});
        }catch(error){console.warn('Duel loading',error);failed();}
    }
    function pause(paused){
        if(!game||finished(game))return;
        const mode=paused?'paused':'playing';
        if(game.mode!==mode){
            game.mode=mode;
            if(host&&paused&&link.connected)sendFrame();
            clearInput();refresh(true,false);
        }
        if(host&&link.connected)link.send({type:'pause',round,paused});
    }
    function togglePause(){
        if(!link?.connected||!game||finished(game))return;
        const paused=game.mode==='playing';
        if(host)pause(paused);
        else link.send({type:'pause',round,paused});
    }
    function backToRoom(){
        if(!finished(game))return;
        ready=false;
        endMatch();show();
        if(host)publish(true);
    }
    function message(m){
        if(m.type==='loadFailed'){leave('load');return;}
        if(!game&&!loading){
            if(host){
                if(m.type==='tank'&&isTank(m.tank)&&!ready){
                    setup.guest=m.tank;publish(true);
                }else if(m.type==='ready'&&m.revision===revision&&m.tank===setup.guest){
                    ready=m.ready===true;publish();
                }
            }else if(m.type==='setup'){
                if(!validSetup(m.setup)||m.code!==el('code').value||!Number.isSafeInteger(m.revision))throw Error('Invalid setup');
                setup=m.setup;revision=m.revision;code=m.code;ready=m.ready===true;joining=false;
                render();
            }else if(m.type==='prepare'&&ready&&m.revision===revision&&Number.isSafeInteger(m.round)){
                round=m.round;void load();
            }
            return;
        }
        if(m.round!==round)return;
        if(!host&&m.type==='start'&&(localLoaded||game)){
            activate(guestView(setup,m.seed,m.frame));return;
        }
        if(!game){
            if(host&&m.type==='loaded'){otherLoaded=true;startIfReady();}
            return;
        }
        if(m.type==='pause'&&typeof m.paused==='boolean')pause(m.paused);
        else if(m.type==='lobby')backToRoom();
        else if(host&&m.type==='input'&&game.mode==='playing'){
            const input=driverInput(m.input);
            if(!input)return;
            // Two packets can arrive in the same physics tick. Retain short taps.
            input.fire||=Boolean(remote?.fire);
            input.reload||=Boolean(remote?.reload);
            remote=input;received=performance.now();
        }else if(!host&&m.type==='frame'){
            const old=game.player.id,mode=game.mode;
            if(applyGuestFrame(game,m.frame)){
                if(game.events.length>512)game.events.splice(0,game.events.length-512);
                refresh(mode!==game.mode,old!==game.player.id,m.frame.events.some(e=>e.kind==='fire'&&e.playerShot));
            }
        }
    }
    function connected(resumed){
        retrying=false;
        if(host){
            if(resumed&&game)baseline();
            else publish(true);
        }
        render();
    }
    async function connect(joinCode){
        if(joining||link)return;
        unlock();
        host=joinCode===null;joining=true;failure=null;
        setup={map:mapId(),mode:'duel',host:'sherman',guest:'panzer4'};
        const id=++generation;
        render();
        try{
            const Peer=await loadPeer();
            if(id!==generation)return;
            link=openLink(Peer,joinCode,{
                room(value){code=value;joining=false;render();},
                connected,message,failed:leave,
                retrying(){
                    retrying=true;ready=false;cancelLoad();
                    pause(true);render();
                },
                latency(value){ms=value;if(game)ping.textContent=t('双人','Online')+' · '+ms+' ms';}
            });
        }catch(e){if(id===generation)leave(e.message==='webrtc'?'webrtc':'cloud');}
    }
    function sendFrame(){
        link.send({type:'frame',round,frame:guestFrame(game,pending)});
        pending=[];
    }
    function step(input){
        if(!link?.connected||game.mode!=='playing')return;
        if(host){
            if(performance.now()-received>350)remote=null;
            pending.push(...stepDuo(game,input,remote));
            if(pending.length>512)pending.splice(0,pending.length-512);
            if(remote){remote.fire=false;remote.reload=false;}
            if(finished(game)||!link.congested&&(game.duo.tick%3===0||pending.length))sendFrame();
        }else{
            smoothGuest(game,1/60);
            const next=driverInput(input);
            if(!next)return;
            if(++inputTick%2===0||!previous||next.fire!==previous.fire||next.reload||next.drive!==previous.drive||next.steer!==previous.steer){
                link.send({type:'input',round,input:next});previous=next;
            }
        }
    }
    el('open').hidden=false;
    el('open').addEventListener('click',()=>{failure=null;show();});
    el('close').addEventListener('click',()=>leave());
    dialog.addEventListener('cancel',e=>{e.preventDefault();leave();});
    leaveButtons.forEach(b=>b.addEventListener('click',()=>leave()));
    el('create').addEventListener('click',()=>connect(null));
    el('join').addEventListener('submit',e=>{
        e.preventDefault();
        if(validCode(el('code').value))void connect(el('code').value);
    });
    el('copy').addEventListener('click',async()=>{
        try{
            await navigator.clipboard.writeText(invite.href);
            status.textContent=t('邀请链接已复制','Invite link copied');
        }catch{
            el('link').hidden=false;el('link').select();
        }
    });
    for(const k of ['map','mode','host','guest'])el(k).addEventListener('change',()=>{
        if(host){setup[k]=el(k).value;publish(true);}
        else{
            action.disabled=true;
            link.send({type:'tank',tank:el('guest').value});
        }
    });
    action.addEventListener('click',()=>{
        if(!link?.connected||loading)return;
        unlock();
        if(host&&ready){
            seed=crypto.getRandomValues(new Uint32Array(1))[0];
            link.send({type:'prepare',round:++round,revision});
            void load();
        }else if(!host){
            action.disabled=true;
            link.send({type:'ready',revision,tank:setup.guest,ready:!ready});
        }
    });
    document.addEventListener('fleetlanguagechange',language);
    window.addEventListener('pagehide',()=>{if(link||joining)leave();});
    language();
    const invited=new URLSearchParams(location.hash.slice(1)).get('room');
    if(validCode(invited)){el('code').value=invited;show();}
    return {
        get match(){return Boolean(game);},
        step,togglePause,
        blur(){
            if(game.mode==='playing'&&document.hidden)togglePause();
        },
        rematch(){
            if(!link?.connected||!finished(game))return;
            link.send({type:'lobby',round});backToRoom();
        }
    };
}
