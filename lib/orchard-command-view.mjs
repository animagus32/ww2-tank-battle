import {displayText} from './i18n/translate.mjs';
import {boardOf} from './orchard-maps.mjs';
import vehicles from './orchard-vehicles.json' with {type:'json'};

const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const orderNames={move:'移动',hold:'驻守',attack:'攻击'};
const living=s=>[s.player,...s.allies].filter(v=>v.hp>0).sort((a,b)=>a.id-b.id);

export function makeCommandView(canvas,game,renderer,onSwitch,{enabled=()=>true}={}){
    const $=id=>document.getElementById(id),overlay=$('command-overlay'),pen=overlay.getContext('2d');
    const cards=$('command-cards'),button=$('command-toggle');
    let camera=null,selected=new Set(),orders=[],takeControl,gesture=null,cardKey='';
    const valid=()=>camera&&game().mode==='playing';
    function focus(v){camera.x=v.x;camera.z=v.z;}
    function setCamera(next,driver){
        camera=next;
        gesture=null;
        document.body.classList.toggle('commanding',Boolean(camera));
        button.setAttribute('aria-pressed',String(Boolean(camera)));
        $('command-panel').hidden=!camera;
        overlay.hidden=!camera||Boolean(game().rules.freeDrive);
        onSwitch(driver);
    }
    function enterCommand(point){
        const s=game();
        if(!enabled()||s.mode!=='playing')return;
        const lead=s.player.hp>0?s.player:living(s)[0];
        const center=point??lead;
        if(!center)return;
        selected=new Set(lead?[lead.id]:[]);cardKey='';
        if(document.pointerLockElement===canvas)document.exitPointerLock();
        if(s.rules.freeDrive && !point)setCamera({x:0,z:14,height:135});
        else setCamera({x:center.x,z:center.z,height:62});
    }
    function focusAt(point){
        if(game().mode!=='playing')return;
        if(camera)focus(point);
        else enterCommand(point);
    }
    function returnToDriver(v){
        takeControl=v.id;
        setCamera(null,v);
    }
    function drive(){
        if(!valid())return;
        const v=living(game()).find(v=>selected.has(v.id));
        if(v)returnToDriver(v);
    }
    function toggle(){
        if(!camera)enterCommand();
        else if(selected.size===1)drive();
        else if(valid())returnToDriver(game().player);
    }
    button.addEventListener('click',toggle);
    $('command-drive').addEventListener('click',drive);
    $('command-all').addEventListener('click',()=>{selected=new Set(living(game()).map(v=>v.id));});
    $('command-hold').addEventListener('click',()=>order('hold'));
    function order(kind,details={}){
        if(valid()&&selected.size)orders.push({kind,ids:[...selected],...details});
    }
    function zoom(factor){if(camera)camera.height=clamp(camera.height*factor,28,155);}
    $('command-closer').addEventListener('click',()=>zoom(.8));
    $('command-wider').addEventListener('click',()=>zoom(1.25));
    function pan(dx,dz){
        const bounds=boardOf(game()).fieldBounds;
        camera.x=clamp(camera.x+dx,-bounds.x,bounds.x);
        camera.z=clamp(camera.z+dz,-bounds.z,bounds.z);
    }
    function point(x,z,height=0){
        const board=boardOf(game());
        const p=renderer().projectPoint(x,board.terrainHeight(x,z)+height,z);
        return {x:p.x*canvas.clientWidth/100,y:p.y*canvas.clientHeight/100,visible:p.visible};
    }
    function hitTest(x,y){
        const s=game();
        const units=living(s).concat(s.enemies.filter(v=>v.hp>0&&!v.captured&&(!s.recon?.enabled||v.spotted)));
        let closest=null,radius=20;
        for(const v of units){
            const p=point(v.x,v.z,1.15),d=Math.hypot(p.x-x,p.y-y);
            if(p.visible&&d<radius){closest=v;radius=d;}
        }
        return closest;
    }
    function local(e){
        const r=canvas.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};
    }
    function sendAt(p){
        const v=hitTest(p.x,p.y);
        if(v&&!v.friendly){order('attack',{targetId:v.id});return;}
        const ground=renderer().pickGround(p.x/canvas.clientWidth,p.y/canvas.clientHeight);
        if(ground)order('move',ground);
    }
    function capture(type,handler){
        canvas.addEventListener(type,e=>{
            if(!valid())return;
            e.stopImmediatePropagation();e.preventDefault();handler(e);
        },{capture:true,passive:false});
    }
    capture('wheel',e=>zoom(Math.exp(clamp(e.deltaY,-200,200)*.0017)));
    capture('pointerdown',e=>{
        if(gesture||!e.isPrimary)return;
        const p=local(e);
        if(e.button===2&&!game().rules.freeDrive){sendAt(p);return;}
        gesture={id:e.pointerId,start:p,end:p,touch:e.pointerType!=='mouse',pan:e.button===1||game().rules.freeDrive,moved:false};
        canvas.setPointerCapture(e.pointerId);
    });
    capture('pointermove',e=>{
        if(gesture?.id!==e.pointerId)return;
        const p=local(e),g=gesture;
        g.moved||=Math.hypot(p.x-g.start.x,p.y-g.start.y)>6;
        if(g.moved&&(g.touch||g.pan)){
            const scale=camera.height/canvas.clientHeight;
            pan((g.end.x-p.x)*scale,(g.end.y-p.y)*scale*1.15);
        }
        g.end=p;
    });
    capture('pointerup',e=>{
        if(gesture?.id!==e.pointerId)return;
        const g=gesture,p=local(e);gesture=null;
        if(g.pan)return;
        if(g.moved){
            if(g.touch)return;
            const x0=Math.min(g.start.x,p.x),x1=Math.max(g.start.x,p.x);
            const y0=Math.min(g.start.y,p.y),y1=Math.max(g.start.y,p.y);
            selected=new Set(living(game()).filter(v=>{
                const q=point(v.x,v.z,1.15);
                return q.visible&&q.x>=x0&&q.x<=x1&&q.y>=y0&&q.y<=y1;
            }).map(v=>v.id));
        }else{
            const v=hitTest(p.x,p.y);
            if(v?.friendly){
                if(!e.shiftKey)selected.clear();
                if(e.shiftKey&&selected.has(v.id))selected.delete(v.id);else selected.add(v.id);
            }else if(g.touch)sendAt(p);
            else selected.clear();
        }
    });
    for(const type of ['pointercancel','lostpointercapture'])capture(type,e=>{if(gesture?.id===e.pointerId)gesture=null;});
    function render(){
        if(!camera||game().rules.freeDrive)return;
        const s=game(),crew=living(s);
        for(const id of selected)if(!crew.some(v=>v.id===id))selected.delete(id);
        const key=JSON.stringify([document.documentElement.lang,...crew.map(v=>[v.id,v.hp,v.order?.kind,selected.has(v.id)])]);
        if(cardKey!==key){
            cardKey=key;
            cards.replaceChildren(...crew.map(v=>{
                const card=document.createElement('button');card.type='button';
                card.dataset.unit=String(v.id);card.setAttribute('aria-pressed',String(selected.has(v.id)));
                const title=document.createElement('strong'),status=document.createElement('small');
                title.textContent=vehicles[v.type].tag;
                status.textContent=v.hp+'/'+v.maxHp+' · '+displayText(orderNames[v.order?.kind]??'自主');
                card.append(title,status);
                card.onclick=()=>{selected=new Set([v.id]);focus(v);};
                return card;
            }));
            $('command-drive').disabled=selected.size!==1;
            $('command-hold').disabled=!selected.size;
        }
        const w=canvas.clientWidth,h=canvas.clientHeight;
        if(overlay.width!==w||overlay.height!==h){overlay.width=w;overlay.height=h;}
        pen.clearRect(0,0,w,h);
        const circle=(p,r,color)=>{
            pen.strokeStyle=color;pen.lineWidth=2;pen.beginPath();pen.ellipse(p.x,p.y,r,r*.68,0,0,Math.PI*2);pen.stroke();
        };
        if(s.rules.defend||s.rules.objective){
            const [x,z,X,Z]=s.objective.zone;
            const corners=[[x,z],[X,z],[X,Z],[x,Z]].map(([a,b])=>point(a,b));
            pen.beginPath();corners.forEach((p,i)=>i?pen.lineTo(p.x,p.y):pen.moveTo(p.x,p.y));
            pen.closePath();pen.fillStyle='#f6ce7322';pen.fill();pen.strokeStyle='#efd18d';pen.stroke();
        }
        for(const v of crew){
            if(!selected.has(v.id))continue;
            const p=point(v.x,v.z,.1);
            const o=v.order;
            if(o&&o.kind!=='hold'){
                const q=point(o.x,o.z,.1);
                pen.strokeStyle=o.kind==='attack'?'#ff9583':'#a9efc6';pen.setLineDash([5,4]);
                pen.beginPath();pen.moveTo(p.x,p.y);pen.lineTo(q.x,q.y);pen.stroke();pen.setLineDash([]);
                circle(q,6,pen.strokeStyle);
            }
            circle(p,clamp(1050/camera.height,9,32),'#9ff5cb');
        }
        if(gesture?.moved&&!gesture.touch&&!gesture.pan){
            const {start,end}=gesture;pen.strokeStyle='#a5f9da';pen.fillStyle='#89ffb322';
            pen.fillRect(start.x,start.y,end.x-start.x,end.y-start.y);
            pen.strokeRect(start.x,start.y,end.x-start.x,end.y-start.y);
        }
    }
    return {get camera(){return camera;},toggle,drive,render,focusAt,
        reset(){orders=[];takeControl=undefined;setCamera(null);},
        panKeys(dx,dz,dt){if(camera)pan(dx*camera.height*dt,dz*camera.height*dt);},
        input(){
            const input={commander:Boolean(camera),orders,takeControl};
            orders=[];takeControl=undefined;
            return input;
        }};
}
