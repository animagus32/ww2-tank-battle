// The team strip and map pins read the same simulation snapshot as the 3D flags.
import {HZ,UNITS} from './shanghai-sim.mjs';
import {SECTORS} from './shanghai-field.mjs';

const titles={
    A:['菜市场','Market'],B:['铁桥广场','Bridge'],C:['纺织厂','Mill'],D:['码头','Docks']
};
const assignments={
    lead:['领队','Lead'],follow:['跟随','Escort'],capture:['争点','Take'],
    move:['移动','Moving'],focus:['追击','Pursuit'],hold:['驻守','Hold'],repair:['维修','Service']
};
const types=Object.keys(UNITS);
export const sectorName=(id,tr)=>tr(...titles[id]);

export function unitsInBox(slots,project,start,end){
    const left=Math.min(start.x,end.x),right=Math.max(start.x,end.x);
    const top=Math.min(start.y,end.y),bottom=Math.max(start.y,end.y);
    return slots.filter(u=>{
        if(!u.type)return false;
        const p=project(u.x,1.45,u.z);
        return p.visible&&p.x>=left&&p.x<=right&&p.y>=top&&p.y<=bottom;
    }).map(u=>u.id);
}

export function teamHUD({$,put,tr,portrait,names,send}){
    const siteTags=SECTORS.map(({id})=>{
        function tag(parent,kind){
            const el=document.createElement(kind==='titlePin'?'span':'button');
            el.className=kind;
            el.innerHTML='<b>'+id+'</b><span></span><i></i>';
            if(kind!=='titlePin'){
                el.onclick=()=>send(id);
                el.oncontextmenu=e=>{e.preventDefault();if(!el.disabled)send(id);};
            }
            $(parent).append(el);
            return el;
        }
        return {id,pin:tag('landmarks','titlePin'),badge:tag('sites','badge'),point:tag('markers','sitePoint')};
    });
    const lineup=types.map((type,index)=>{
        const box=document.createElement('div');
        const img=document.createElement('img');
        img.alt='';img.src=portrait(type);
        box.append(img,document.createElement('span'));
        $('lineup').append(box);
        return {type,index,box};
    });
    function translate(){
        for(const {type,index,box} of lineup){
            const role=tr(...assignments[['follow','lead','capture'][index]]);
            put(box.lastChild,tr(...names[type])+' · '+role);
        }
        for(const {id,pin,badge,point} of siteTags){
            for(const el of [pin,badge,point]){
                put(el.children[1],sectorName(id,tr));
                el.title=sectorName(id,tr);
            }
        }
        for(const [id,zh,en] of [
            ['ours','我方','Allies'],['theirs','敌方','Rivals'],['regroup','集合 G','Rally G'],
            ['spread','分工 T','Split T'],['follow','跟随','Follow']
        ])put($(id),tr(zh,en));
    }
    function preview(view){
        for(const [i,{pin}] of siteTags.entries()){
            const {x,z}=SECTORS[i];
            const p=view.project(x,4,z);
            pin.hidden=!p.visible||p.y<120||p.x<Math.max(innerWidth*.408,innerWidth*.06+358)+54||p.x>innerWidth-54;
            pin.style.left=p.x+'px';pin.style.top=p.y+'px';
        }
    }
    function paint(state,view,drive,film){
        for(const [i,{badge,point}] of siteTags.entries()){
            const sector=state.sectors[i];
            const {x,z,owner,contested,progress}=sector;
            const p=view.project(x,6.8,z);
            const label=contested?'contested':owner??'neutral';
            const where=sectorName(sector.id,tr);
            const text=contested?tr('争夺中','Contested'):owner==='ally'?tr('我方','Allies'):
                owner==='enemy'?tr('敌方','Enemy'):tr('中立','Neutral');
            const description=where+' · '+text;
            if(badge.title!==description){
                badge.title=point.title=description;
                badge.setAttribute('aria-label',sector.id+' · '+description);
                point.setAttribute('aria-label',sector.id+' · '+description);
            }
            point.hidden=drive||!p.visible||p.y<(innerWidth<=740?160:120)||p.y>innerHeight-85;
            if(!point.hidden){
                point.style.left=p.x+'px';point.style.top=p.y+'px';
            }
            for(const el of [point,badge]){
                el.disabled=!!film;
                if(el.dataset.owner!==label)el.dataset.owner=label;
                const side=progress>0?'ally':progress<0?'enemy':'neutral';
                if(el.dataset.side!==side)el.dataset.side=side;
                el.lastChild.style.transform='scaleX('+Math.abs(progress)+')';
            }
        }
    }
    function score(state,clock){
        for(const [id,n] of [['ourScore',state.score],['theirScore',state.enemyScore]]){
            put($(id),n);
            $(id).nextElementSibling.firstChild.style.transform='scaleX('+Math.min(1,n/state.scoreTarget)+')';
        }
        const left=Math.ceil(state.duration+(state.overtime?60:0)-state.time);
        put($('timer'),clock(Math.max(0,left)));
        put($('limit'),state.overtime?tr('加时','Overtime'):tr('目标 ','Goal ')+state.scoreTarget);
    }
    function vehicle(state,u,el){
        const task=u.repairing?'repair':u.task;
        const label=u.id===state.controlled?tr('驾驶','Driving'):tr(...(assignments[task]??assignments.lead));
        const type=u.model??types[u.id],name=tr(...names[type]);
        if(el.dataset.type!==type){el.dataset.type=type;el.children[1].src=portrait(type);}
        const status=u.type?label+(u.sector&&task==='capture'?' '+u.sector:''):
            tr('归队 ','Back ')+Math.max(0,Math.ceil((state.respawns[u.id]-state.tick)/HZ))+'s';
        put(el.children[2],status);
        el.title=name+' · '+status+(u.type?' · '+u.hp+'/'+u.maxHp:'');
        el.disabled=!u.type;
        el.classList.toggle('damaged',!!u.type&&u.hp/u.maxHp<.35);
        el.lastChild.firstChild.style.width=(u.type?u.hp/u.maxHp*100:0)+'%';
    }
    function status(state){
        const delta=state.nextWave-state.tick;
        if(delta>0&&delta<=5*HZ){
            const side=state.entry.x<-20?tr('西侧','West'):state.entry.x>20?tr('东侧','East'):tr('中路','Center');
            return tr('敌方增援　','Reinforcements　')+side+' · '+Math.ceil(delta/HZ)+'s';
        }
        const update=state.events.findLast(e=>e.kind==='capture'||e.kind==='deploy');
        if(!update||state.time-update.time>2.4)return '';
        if(update.kind==='deploy')return tr((update.id+1)+' 号车已归队','Vehicle '+(update.id+1)+' back in action');
        const id=update.id;
        if(!titles[id])return '';
        const who=update.owner==='ally'?tr('我方占领 ','Allies took '):
            update.owner==='enemy'?tr('敌方占领 ','Enemy took '):tr('据点中立 ','Neutral ');
        return who+id+' · '+sectorName(id,tr);
    }
    return {translate,preview,paint,score,vehicle,status};
}
