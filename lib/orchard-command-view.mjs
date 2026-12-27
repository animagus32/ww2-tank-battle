import {displayText} from './i18n/translate.mjs';
import {boardOf} from './orchard-maps.mjs';
import {contacts,drawTactics,hitUnit,unitMarks} from './orchard-command-overlay.mjs';
import vehicles from './orchard-vehicles.json' with {type:'json'};

const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const orderNames={move:'移动',hold:'驻守',attack:'攻击',advance:'接敌前进',reverse:'倒车'};
const living=s=>[s.player,...s.allies].filter(v=>v.hp>0).sort((a,b)=>a.id-b.id);

export function makeCommandView(canvas,game,renderer,onSwitch,{units:available=living,enabled=()=>true,tactical=false,portrait}={}){
    // Only the crews available to this player can be ordered or taken over.
    const $=id=>document.getElementById(id),overlay=$('command-overlay'),pen=overlay.getContext('2d');
    const cards=$('command-cards'),button=$('command-toggle');
    let camera=null,selected=new Set(),orders=[],takeControl,gesture=null,cardKey='';
    const groups=new Map();
    let cursor=null,mode=null,lastGroup=null,lastPick=null,shownMode;
    const valid=()=>camera&&enabled()&&game().mode==='playing';
    function focus(v){camera.x=v.x;camera.z=v.z;cursor=null;}
    function cancelGesture(){
        const id=gesture?.id;
        gesture=cursor=mode=lastGroup=lastPick=null;
        if(id!==undefined&&canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
        delete canvas.dataset.intent;
    }
    function setCamera(next,driver){
        cancelGesture();
        camera=next;
        document.body.classList.toggle('commanding',Boolean(camera));
        button.setAttribute('aria-pressed',String(Boolean(camera)));
        $('command-panel').hidden=!camera;
        overlay.hidden=!camera||Boolean(game().rules.freeDrive);
        onSwitch(driver);
    }
    function enterCommand(point){
        const s=game();
        if(!enabled()||s.mode!=='playing')return;
        const lead=s.player.hp>0?s.player:available(s)[0];
        const center=point??lead;
        if(!center)return;
        selected=new Set(lead?[lead.id]:[]);cardKey='';
        if(document.pointerLockElement===canvas)document.exitPointerLock();
        if(tactical&&!s.rules.freeDrive){
            const next={x:center.x,z:center.z,height:70,tactical:true};
            // Keep the opening view over the battlefield when spawning against a boundary.
            if(!point){
                const bounds=boardOf(s).fieldBounds;
                const x=Math.max(0,bounds.x-20*canvas.clientWidth/canvas.clientHeight),z=Math.max(0,bounds.z-22);
                next.x=clamp(center.x,-x,x);next.z=clamp(center.z,-z,z);
            }
            setCamera(next);
        }else if(s.rules.freeDrive && !point)setCamera({x:0,z:14,height:135});
        else setCamera({x:center.x,z:center.z,height:62});
    }
    function focusAt(point){
        if(!enabled()||game().mode!=='playing')return;
        if(camera)focus(point);
        else enterCommand(point);
    }
    function returnToDriver(v){
        takeControl=v.id;
        setCamera(null,v);
    }
    function drive(){
        if(!valid())return;
        const v=available(game()).find(v=>selected.has(v.id));
        if(v)returnToDriver(v);
    }
    function toggle(){
        if(!enabled())return;
        if(!camera)enterCommand();
        else if(selected.size===1)drive();
        else if(valid())returnToDriver(game().player);
    }
    button.addEventListener('click',toggle);
    $('command-drive').addEventListener('click',drive);
    $('command-all').addEventListener('click',()=>select(available(game())));
    $('command-hold').addEventListener('click',()=>order('hold'));
    function order(kind,details={}){
        if(!valid()||!selected.size||game().rules.freeDrive)return;
        orders.push({kind,ids:[...selected],...details});
        mode=null;
    }
    function select(units,add=false,toggle=false){
        mode=null;
        if(!add)selected.clear();
        for(const v of units){
            if(toggle&&selected.has(v.id))selected.delete(v.id);
            else selected.add(v.id);
        }
    }
    function centerSelection(){
        const units=available(game()).filter(v=>selected.has(v.id));
        if(!units.length)return;
        const xs=units.map(v=>v.x),zs=units.map(v=>v.z);
        const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...zs),bottom=Math.max(...zs);
        focus({x:(left+right)/2,z:(top+bottom)/2});
        // Fit the group above the bottom command panel without zooming in on a single tank.
        const extent=Math.max((right-left)*canvas.clientHeight/canvas.clientWidth,bottom-top);
        camera.height=Math.min(155,Math.max(camera.height,extent*1.7+12));
    }
    function arm(kind){
        if(valid()&&selected.size)mode=mode===kind?null:kind;
    }
    function showMode(){
        if(shownMode===mode)return;
        shownMode=mode;
        for(const kind of ['advance','reverse'])$('command-'+kind).setAttribute('aria-pressed',String(mode===kind));
        const target=$('command-target');
        $('command-hint').hidden=Boolean(mode);
        target.hidden=!mode;
        if(mode)target.textContent=displayText(mode==='advance'?'点击目的地，途中停车迎敌。再按 Q 取消。':'点击目的地，车辆将倒车前往。再按 R 取消。');
    }
    if(tactical){
        for(const kind of ['advance','reverse'])$('command-'+kind).onclick=()=>arm(kind);
        $('command-center').onclick=centerSelection;
    }
    function keydown(e){
        if(!valid()||!camera.tactical||e.altKey||e.metaKey)return false;
        const digit=/^Digit[1-9]$/.test(e.code)?e.code.at(-1):null;
        if(digit){
            if(e.repeat)return true;
            if(e.ctrlKey){
                if(selected.size)groups.set(digit,new Set(selected));
                else groups.delete(digit);
                lastGroup=null;cardKey='';
            }else{
                const members=available(game()).filter(v=>groups.get(digit)?.has(v.id));
                if(members.length){
                    select(members,e.shiftKey);
                    if(lastGroup?.digit===digit&&e.timeStamp-lastGroup.time<400)centerSelection();
                    lastGroup={digit,time:e.timeStamp};
                }
            }
            return true;
        }
        if(e.ctrlKey)return false;
        switch(e.code){
            case 'Space': if(!e.repeat)centerSelection();break;
            case 'KeyQ': if(!e.repeat)arm('advance');break;
            case 'KeyR': if(!e.repeat)arm('reverse');break;
            case 'KeyX': if(!e.repeat){cancelGesture();order('hold');}break;
            default:return false;
        }
        return true;
    }
    function ground(p,y){
        return renderer().pickGround(p.x/canvas.clientWidth,p.y/canvas.clientHeight,y);
    }
    function plane(p){
        return ground(p,boardOf(game()).terrainHeight(camera.x,camera.z));
    }
    function zoom(factor,p){
        if(!valid()||gesture)return;
        const height=clamp(camera.height*factor,28,155);
        if(camera.tactical&&p){
            const anchor=plane(p),shift=1-height/camera.height;
            if(anchor)pan((anchor.x-camera.x)*shift,(anchor.z-camera.z)*shift);
        }
        camera.height=height;
    }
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
        const units=available(s).concat(contacts(s));
        if(camera.tactical)return hitUnit(unitMarks(units,point),{x,y});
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
    function sendAt(position,enemy,append=false,facing){
        if(enemy&&!mode&&facing===undefined)order('attack',{targetId:enemy.id,append});
        else if(position)order(mode??'move',{...position,append,facing});
    }
    function mapOrder(p,append,radius){
        if(!valid()||!camera.tactical)return;
        let enemy;
        for(const v of contacts(game())){
            const d=Math.hypot(v.x-p.x,v.z-p.z);
            if(d<radius){enemy=v;radius=d;}
        }
        sendAt(p,enemy,append);
    }
    function facingOf(g){
        if(!g.moved||!g.destination)return;
        const end=ground(g.end,boardOf(game()).terrainHeight(g.destination.x,g.destination.z));
        if(end)return Math.atan2(end.z-g.destination.z,end.x-g.destination.x);
    }
    function insideBox({x,y}){
        const {start,end}=gesture;
        return (x-start.x)*(x-end.x)<=0&&(y-start.y)*(y-end.y)<=0;
    }
    function capture(type,handler){
        canvas.addEventListener(type,e=>{
            if(!valid())return;
            e.stopImmediatePropagation();e.preventDefault();handler(e);
        },{capture:true,passive:false});
    }
    capture('wheel',e=>zoom(Math.exp(clamp(e.deltaY*(e.deltaMode===1?16:1),-200,200)*.0017),local(e)));
    capture('pointerdown',e=>{
        if(gesture||!e.isPrimary||![0,1,2].includes(e.button))return;
        const p=local(e),touch=e.pointerType!=='mouse';
        const pan=e.button===1||game().rules.freeDrive;
        const issuing=!pan&&(e.button===2||Boolean(mode));
        const unit=issuing&&hitTest(p.x,p.y);
        const destination=issuing?ground(p):null,enemy=unit&&!unit.friendly?unit:null;
        if(issuing&&!camera.tactical){sendAt(destination,enemy);return;}
        canvas.focus({preventScroll:true});
        gesture={id:e.pointerId,start:p,end:p,touch,pan,issuing,destination,enemy,shift:e.shiftKey,moved:false};
        canvas.setPointerCapture(e.pointerId);
    });
    capture('pointermove',e=>{
        const p=local(e);
        if(e.pointerType==='mouse'&&camera.tactical)cursor=p;
        if(gesture?.id!==e.pointerId)return;
        const g=gesture;
        g.moved||=Math.hypot(p.x-g.start.x,p.y-g.start.y)>6;
        if(g.moved&&!g.issuing&&(g.touch||g.pan)){
            const a=camera.tactical&&plane(g.end),b=camera.tactical&&plane(p);
            if(a&&b)pan(a.x-b.x,a.z-b.z);
            else{
                const scale=camera.height/canvas.clientHeight;
                pan((g.end.x-p.x)*scale,(g.end.y-p.y)*scale*1.15);
            }
        }
        g.end=p;g.shift=e.shiftKey;
    });
    capture('pointerup',e=>{
        if(gesture?.id!==e.pointerId)return;
        const g=gesture,p=local(e);
        g.end=p;g.moved=Math.hypot(p.x-g.start.x,p.y-g.start.y)>6;
        if(g.issuing){
            sendAt(g.destination,g.enemy,e.shiftKey,facingOf(g));
        }else if(!g.pan&&g.moved&&!g.touch){
            select(available(game()).filter(v=>{
                const q=point(v.x,v.z,1.15);
                return q.visible&&insideBox(q);
            }),e.shiftKey);
        }else if(!g.pan&&!g.moved){
            const v=hitTest(p.x,p.y);
            if(v?.friendly){
                if(camera.tactical&&lastPick?.id===v.id&&e.timeStamp-lastPick.time<350&&!e.shiftKey){
                    select(available(game()).filter(u=>u.type===v.type&&point(u.x,u.z,1.15).visible));
                }else select([v],e.shiftKey,e.shiftKey);
                lastPick={id:v.id,time:e.timeStamp};
            }else if(g.touch)sendAt(ground(p),v);
            else if(!e.shiftKey)select([]);
        }
        gesture=null;
    });
    canvas.addEventListener('pointerleave',()=>{cursor=null;});
    for(const type of ['pointercancel','lostpointercapture'])canvas.addEventListener(type,e=>{
        if(gesture?.id===e.pointerId)cancelGesture();
    });
    function panKeys(dx,dz,dt){
        if(!valid()||gesture)return;
        if(cursor&&!dx&&!dz){
            const edge=(n,size)=>clamp((n-size+18)/18,0,1)-clamp((18-n)/18,0,1);
            dx=edge(cursor.x,canvas.clientWidth);dz=edge(cursor.y,canvas.clientHeight);
        }
        const scale=camera.height*dt/Math.max(1,Math.hypot(dx,dz));
        if(dx||dz)pan(dx*scale,dz*scale);
    }
    function mapView(){
        if(!camera?.tactical)return;
        const w=canvas.clientWidth,h=canvas.clientHeight;
        return {selected,corners:[plane({x:0,y:0}),plane({x:w,y:0}),plane({x:w,y:h}),plane({x:0,y:h})]};
    }
    function render(){
        if(!camera||!enabled()||game().rules.freeDrive)return;
        const s=game(),crew=available(s);
        for(const id of selected)if(!crew.some(v=>v.id===id))selected.delete(id);
        if(!selected.size)mode=null;
        const key=JSON.stringify([document.documentElement.lang,...crew.map(v=>[v.id,v.hp,v.order?.kind,v.order?.queue?.length,selected.has(v.id)])]);
        if(cardKey!==key){
            cardKey=key;
            cards.replaceChildren(...crew.map(v=>{
                const card=document.createElement('button');card.type='button';
                card.dataset.unit=String(v.id);card.setAttribute('aria-pressed',String(selected.has(v.id)));
                const title=document.createElement('strong'),status=document.createElement('small');
                title.textContent=vehicles[v.type].tag;
                const queued=v.order?.queue?.length;
                const hp=Number(v.hp.toFixed(2))+'/'+v.maxHp;
                status.textContent=hp+' · '+displayText(orderNames[v.order?.kind]??'自主')+(queued?' +'+queued:'');
                if(camera.tactical){
                    card.title=title.textContent+' · '+status.textContent;
                    const health=document.createElement('i');
                    health.style.setProperty('--health',100*v.hp/v.maxHp+'%');
                    const art=portrait(v);
                    card.append(art,health);
                    const numbers=[...groups].filter(([,ids])=>ids.has(v.id)).map(([n])=>n).sort();
                    if(numbers.length){
                        const n=document.createElement('kbd');n.textContent=numbers.join(' ');card.append(n);
                    }
                }
                card.append(title,status);
                card.onclick=e=>{
                    if(!valid())return;
                    select([v],e.shiftKey,e.shiftKey);
                    if(!e.shiftKey)focus(v);
                };
                return card;
            }));
            $('command-drive').disabled=selected.size!==1;
            $('command-hold').disabled=!selected.size;
            if(camera.tactical){
                $('command-count').textContent=selected.size+' / '+crew.length;
                for(const kind of ['advance','reverse','center'])$('command-'+kind).disabled=!selected.size;
            }
        }
        const w=canvas.clientWidth,h=canvas.clientHeight;
        const scale=camera.tactical?Math.min(2,globalThis.devicePixelRatio||1):1;
        const width=Math.round(w*scale),height=Math.round(h*scale);
        if(overlay.width!==width||overlay.height!==height){
            overlay.width=width;overlay.height=height;
            pen.setTransform(scale,0,0,scale,0,0);
        }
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
        const box=gesture?.moved&&!gesture.touch&&!gesture.pan&&!gesture.issuing;
        if(camera.tactical){
            const marks=unitMarks(crew.concat(contacts(s)),point);
            const hover=cursor&&!gesture&&!mode?hitUnit(marks,cursor):null;
            const facing=gesture?.issuing?facingOf(gesture):undefined;
            const preview=facing===undefined?null:{...gesture.destination,kind:mode??'move',facing,end:gesture.end,append:gesture.shift};
            const intent=gesture?.pan?'pan':mode||gesture?.issuing?'order':hover?.friendly?'select':hover?'attack':'';
            if(canvas.dataset.intent!==intent)canvas.dataset.intent=intent;
            showMode();
            drawTactics(pen,point,marks,selected,hover,box&&insideBox,preview);
        }else for(const v of crew){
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
        if(box){
            const {start,end}=gesture;pen.strokeStyle='#a5f9da';pen.fillStyle='#89ffb322';
            pen.fillRect(start.x,start.y,end.x-start.x,end.y-start.y);
            pen.strokeRect(start.x,start.y,end.x-start.x,end.y-start.y);
        }
    }
    return {get camera(){return camera;},toggle,drive,render,focusAt,keydown,panKeys,mapView,mapOrder,cancelGesture,
        reset(){orders=[];takeControl=undefined;groups.clear();setCamera(null);},
        input(){
            const input={commander:Boolean(camera),orders,takeControl};
            orders=[];takeControl=undefined;
            return input;
        }};
}
