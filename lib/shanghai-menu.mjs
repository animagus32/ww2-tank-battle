// Menu text and local records stay outside the fixed-step simulation.
import {stageCenter} from './shanghai-field.mjs';
import {mission} from './shanghai-missions.mjs';
import {DEFAULT_DIFFICULTY,DIFFICULTIES,UNITS} from './shanghai-sim.mjs';

const chapters={
    conquest:{
        name:['苏州河争夺战','Suzhou Creek Conquest'],hour:'8–10 min',
        brief:['率领三车小队，跨越三座桥，争夺两岸四处据点。每处每秒得 1 分，击退一辆得 5 分。先到 1100 分获胜。',
            'Lead three tanks across three bridges. Each of four sites earns 1 point per second. Each vehicle defeated earns 5. First to 1,100 wins.']
    },
    lanes:{
        name:['里弄晨雾','Lanes at Dawn'],short:['里弄','Lanes'],hour:'06:30',
        brief:['率领中国守军抵御五波日军，守住苏州河北岸。城防归零即失守。',
            'Lead the Chinese defenders through five waves on the north bank. Keep city health above zero.'],
        icon:'M2 25h44M5 25V12l9-7 9 7v13m0-13 9-7 10 7v13M10 25v-9h8v9m11-5v-5h7v5zM2 13l12-9 9 7 9-7 13 9'
    },
    bridge:{
        name:['苏州河铁桥','Suzhou Creek Bridge'],short:['铁桥','Bridge'],hour:'11:30',
        brief:['护送三批运输车由北向南过桥，每批两辆。至少四辆安全抵达南岸。',
            'Escort three pairs of trucks across the bridge. Get at least four of the six to the south bank.'],
        icon:'M2 19h44M7 19v6m34-6v6M3 18 12 7h24l9 11M12 7v11l12-11 12 11V7M2 25h10m5 0h14m5 0h10'
    },
    mill:{
        name:['纱厂余晖','Mill at Dusk'],short:['纱厂','Mill'],hour:'17:30',
        brief:['坚守南岸纱厂四分钟。两处供电设施中，至少保住一处。',
            'Hold the mill on the south bank for four minutes. Keep at least one of two power stations intact.'],
        icon:'M2 25h44M6 25V14l11-6v6l11-6v6l7-4m0 15 1-22h5l1 22M10 19h4m5 0h4m5 0h3'
    },
    port:{
        name:['码头灯火','Harbor Lights'],short:['码头','Harbor'],hour:'20:00',
        brief:['守护三处泊位。运输船在第 90、180、270 秒依次离港，至少两艘须安全撤离。',
            'Protect three berths. Ships depart at 90, 180 and 270 seconds. Get at least two away safely.'],
        icon:'M2 25h44M9 22l-4-7h39l-6 7zM13 15V9h16v6m-11-6V4h5v5m12 6V4l7 5h-7'
    },
    classic:{
        name:['苏州河防线','Suzhou Creek'],hour:'1937',
        brief:['原版五波守城。驾驶德、美、苏式坦克或俯视指挥，击退日军并保住城防。',
            'Original five-wave defense. Drive German, American or Soviet tanks, or command the company. Keep city health above zero.']
    }
};
const stages=['lanes','bridge','mill','port'];
const modes=['conquest','campaign','free','classic'];
const number=i=>String(i+1).padStart(2,'0');
const preference='ww2-fleet.shanghai.difficulty';
const legacy='ww2-fleet.shanghai.progress.v2';
const levels={
    original:['原版','Original'],standard:['标准','Standard'],hard:['困难','Hard']
};
function rememberedLevel(){
    try{
        const saved=localStorage.getItem(preference);
        if(Object.hasOwn(DIFFICULTIES,saved))return saved;
    }catch{}
    return DEFAULT_DIFFICULTY;
}
function records(key){
    try{return JSON.parse(localStorage.getItem(key))??{};}
    catch{return {};}
}

export function objective(s,tr){
    if(!s.goals.length)return tr('守住城防','Hold the line');
    const mill=s.stage==='mill';
    const count=s.goals.filter(g=>mill?g.status!=='lost':g.status==='saved').length;
    const action=mill?tr('供电 ','Power '):s.stage==='bridge'?tr('过桥 ','Across '):tr('离港 ','Departed ');
    return action+count+'/'+s.goals.length+tr(' · 至少 ',' · Min ')+mission(s.stage).minimum;
}

const targets={scout:['装甲车','Scout'],light:['轻型坦克','Light tank'],guard:['加强型','Guard']};
export function hitReport(s,selected,tr){
    // A teammate may have finished the same vehicle within this frame.
    // Read only recent events so replay seeks need no separate HUD timer.
    const events=s.events;
    for(let i=events.length-1;i>=0&&s.time-events[i].time<1.55;i--){
        let hit=events[i];
        if(hit.kind!=='hit'||hit.side!=='enemy'||hit.sourceId!==selected)continue;
        for(let j=i+1;j<events.length;j++){
            if(events[j].kind==='hit'&&events[j].id===hit.id)hit=events[j];
        }
        const who=hit.sourceId===selected?'':tr('友车 · ','Ally · ');
        const count=tr('累计 '+hit.hits+' 击',hit.hits+(hit.hits===1?' hit':' hits'));
        return who+tr(...targets[hit.type])+'　'+hit.before+' → '+hit.after+'　'+count;
    }
    return '';
}

export function makeMenu($,tr,onSelect){
    let mode='conquest',stage='conquest',atlas=false;
    let difficulty=rememberedLevel();
    // Old victories belong to Original. Cache each tier separately if storage is blocked.
    const recordKey=()=>difficulty==='original'?legacy:legacy+'.'+difficulty;
    const scores=new Map();
    function best(){
        if(!scores.has(difficulty))scores.set(difficulty,{...records(recordKey())});
        return scores.get(difficulty);
    }
    const choices=$('difficulty').querySelectorAll('[data-level]');
    for(const button of choices)button.onclick=()=>{
        difficulty=button.dataset.level;
        try{localStorage.setItem(preference,difficulty);}catch{}
        translate();onSelect();
    };
    const name=id=>tr(...chapters[id].name);
    function button(id,i,parent){
        const el=document.createElement('button');
        el.dataset.stage=id;
        el.innerHTML='<svg viewBox="0 0 48 28" aria-hidden="true"><path d="'+chapters[id].icon+'"/></svg>'+
            '<span>'+number(i)+'</span><strong></strong>';
        el.onclick=()=>select('free',id);
        $(parent).append(el);
        return el;
    }
    const items=stages.map((id,i)=>{
        const card=button(id,i,'chapters'),pin=button(id,i,'districts');
        const row=document.createElement('li');
        $('objectives').append(row);
        return {id,card,pin,row};
    });
    function record(id){
        const r=best()[id];
        if(!r?.won||!Number.isInteger(r.kills))return '';
        if(id==='conquest')return tr('争夺战胜绩　·　最高击退 '+r.kills+' 辆','Conquest won　·　Best '+r.kills+' stopped');
        return tr('已通关　·　最高击退 '+r.kills+' 辆','Cleared　·　Best '+r.kills+' stopped');
    }
    function translate(){
        for(const m of modes)$(m).setAttribute('aria-pressed',String(m===mode));
        for(const button of choices)button.setAttribute('aria-pressed',String(button.dataset.level===difficulty));
        const level=DIFFICULTIES[difficulty];
        const values=Object.values(UNITS).map(unit=>unit.damage);
        const range=Math.ceil(level.scout/Math.max(...values))+'–'+Math.ceil(level.guard/Math.min(...values));
        $('difficultyHint').textContent=tr('满耐久需 '+range+' 击',range+' hits at full HP');
        $('difficultyHint').title=tr('装甲车 / 轻型坦克 / 加强型','Scout / Light / Guard')+
            ' · '+level.scout+' / '+level.light+' / '+level.guard;
        const current=chapters[stage];
        const team=stage==='conquest';
        document.body.classList.toggle('team',team);
        $('landmarks').hidden=!team||document.body.dataset.mode!=='title';
        $('lineup').hidden=!team;
        $('districts').hidden=!atlas;
        $('chapters').hidden=team||mode==='classic';
        $('title').classList.toggle('atlas',atlas);
        $('chapter').textContent=team?'★':mode==='classic'?'V':number(stages.indexOf(stage));
        $('district').textContent=name(stage);
        $('hour').textContent=team?tr('8–10 分钟','8–10 min'):current.hour;
        $('brief').textContent=tr(...current.brief);
        $('record').textContent=record(stage)||(team?
            tr('一车随行，一车争点　·　损失车辆 12 秒后归队','One escort, one capturer　·　12 s respawn'):
            mode==='campaign'?
            tr('四关连续作战　·　每关重新整备','Four stages　·　Fresh forces each stage'):
            atlas?tr('点击地标或下方卡片选关','Choose a map pin or a stage below'):
            mode==='free'?tr('单关作战　·　再点自由选关返回全图','Single stage　·　Select stage reopens the map'):
            tr('五波连续来袭　·　不计时','Five waves　·　No time limit'));
        for(const {id,card,pin,row} of items){
            const chapter=chapters[id];
            card.lastChild.textContent=tr(...chapter.short);
            pin.lastChild.textContent=name(id);
            row.textContent=name(id)+'　'+tr(...chapter.brief);
            for(const el of [card,pin]){
                el.title=[name(id),chapter.hour,record(id)].filter(Boolean).join(' · ');
                el.setAttribute('aria-label',el.title);
                el.setAttribute('aria-pressed',String(id===stage));
                el.classList.toggle('cleared',!!record(id));
            }
        }
    }
    function select(next,id,map=false){
        mode=next;stage=id;atlas=map;
        translate();onSelect();
    }
    $('conquest').onclick=()=>select('conquest','conquest');
    $('campaign').onclick=()=>select('campaign','lanes');
    $('classic').onclick=()=>select('classic','classic');
    $('free').onclick=()=>select('free',stages.includes(stage)?stage:'lanes',true);
    function project(view){
        if(!atlas)return;
        for(const {id,pin} of items){
            const {x,z}=stageCenter(id);
            const p=view.project(x,5,z);
            pin.hidden=!p.visible;
            pin.style.left=p.x+'px';pin.style.top=p.y+'px';
        }
    }
    return {
        get stage(){return stage;},
        get difficulty(){return difficulty;},
        level:id=>tr(...levels[id]),
        get campaign(){return mode==='campaign';},
        get camera(){return atlas?'atlas':'title';},
        get next(){return mode==='campaign'?stages[stages.indexOf(stage)+1]:null;},
        advance(){stage=this.next;},
        name,record,translate,project,
        save(kills){
            const score=best(),key=recordKey();
            const previous=score[stage]?.kills;
            if(Number.isInteger(previous)&&previous>=kills)return;
            score[stage]={won:true,kills};
            try{
                const saved=records(key);
                if(!(saved[stage]?.kills>=kills))localStorage.setItem(key,JSON.stringify({...saved,[stage]:score[stage]}));
            }catch{}
        }
    };
}
