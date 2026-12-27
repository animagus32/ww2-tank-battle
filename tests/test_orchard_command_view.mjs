import test from 'node:test';
import assert from 'node:assert/strict';
import {makeCommandView} from '../lib/orchard-command-view.mjs';
import {unitMarks,hitUnit} from '../lib/orchard-command-overlay.mjs';
import {commandHelp} from '../lib/orchard-keys.mjs';
import '../lib/orchard-i18n.mjs';
import {english} from '../lib/i18n/translate.mjs';

// Orthographic stand-in for the renderer. Exercise the actual canvas handlers and
// inspect only the commands that would be consumed on the next simulation tick.
function controls(t,enabled=()=>true){
    const buttons=new Map();
    const element=id=>{
        if(!buttons.has(id))buttons.set(id,Object.assign(new EventTarget(),{
            setAttribute(){},getContext(){},dataset:{}
        }));
        return buttons.get(id);
    };
    globalThis.document={getElementById:element,body:{classList:{toggle(){}}}};
    t.after(()=>{delete globalThis.document;});
    const canvas=Object.assign(element('field'),{
        clientWidth:1000,clientHeight:500,focus(){},setPointerCapture(){},hasPointerCapture(){return false;},
        getBoundingClientRect(){return {left:0,top:0};}
    });
    const unit=(id,x,friendly=true)=>({id,x,z:0,type:'sherman',hp:6,friendly,spotted:true});
    const s={map:'town',mode:'playing',rules:{},recon:{enabled:true},
        player:unit(0,0),allies:[unit(1,10),unit(2,20),unit(3,90)],enemies:[unit(4,-20,false)]};
    s.allies[1].type='tiger1';
    const view={
        projectPoint:(x,y,z)=>({x:50+x,y:50+z*2,visible:Math.abs(x)<50}),
        pickGround:(u,v)=>({x:100*u-50,z:50*v-25})
    };
    const command=makeCommandView(canvas,()=>s,()=>view,()=>{},{tactical:true,enabled});
    const send=(event,x,y=250,button=0,shiftKey=false)=>canvas.dispatchEvent(Object.assign(new Event(event),{
        pointerId:1,isPrimary:true,pointerType:'mouse',clientX:x,clientY:y,button,shiftKey
    }));
    function click(x,y,button,shift){
        send('pointerdown',x,y,button,shift);send('pointerup',x,y,button,shift);
    }
    const key=(code,options={})=>command.keydown({code,timeStamp:100,...options});
    const selection=()=>[...command.mapView().selected].sort();
    command.toggle();
    return {s,command,send,click,key,selection};
}

test('shift adds to a box, double-click selects the visible type and groups omit wrecks and reset between matches',t=>{
    const {s,command,send,click,key,selection}=controls(t);
    send('pointerdown',750,280,0,true);send('pointerup',570,210,0,true);
    assert.deepEqual(selection(),[0,1,2]);
    click(600,250,0,true);
    assert.deepEqual(selection(),[0,2]);
    click(500,250);click(500,250);
    assert.deepEqual(selection(),[0,1]);
    key('Digit1',{ctrlKey:true});
    click(700,250);
    key('Digit1',{shiftKey:true});
    assert.deepEqual(selection(),[0,1,2]);
    s.allies[0].hp=0;
    command.focusAt({x:46,z:25});
    key('Digit1');key('Digit1',{timeStamp:270});
    assert.deepEqual(selection(),[0]);
    assert.equal(command.camera.x,0);
    command.reset();command.toggle();click(700,250);key('Digit1');
    assert.deepEqual(selection(),[2]);
});

test('right drag commits on release at the original ground point, cancel and stop abandon the preview',t=>{
    const {command,send,key}=controls(t);
    send('pointerdown',650,200,2,true);send('pointermove',650,120,2,true);
    assert.deepEqual(command.input().orders,[]);
    send('pointerup',650,120,2,true);
    const [o]=command.input().orders;
    assert.deepEqual(o,{ids:[0],kind:'move',x:15,z:-5,facing:-Math.PI/2,append:true});
    send('pointerdown',650,200,2);send('pointercancel',650);send('pointerup',600,100,2);
    assert.deepEqual(command.input().orders,[]);
    send('pointerdown',650,200,2);key('KeyX');send('pointerup',600,100,2);
    assert.deepEqual(command.input().orders,[{ids:[0],kind:'hold'}]);
});

test('the two names over adjacent hulls stay separate and click through to their own crews',()=>{
    const units=[0,1].map(id=>({id,x:10+id*5,z:0,type:'sherman'}));
    const marks=unitMarks(units,x=>({x:10*x,y:160,visible:true}));
    assert.ok(Math.abs(marks[0].top-marks[1].top)>22);
    for(const mark of marks)assert.equal(hitUnit(marks,{x:mark.x,y:mark.top+11}),mark.unit);
});

test('nameplates, minimap and field only target visible enemies, and one-shot modes do not override driving',t=>{
    const {s,command,click,key}=controls(t);
    click(300,205,2);
    command.mapOrder({x:-19,z:0},true,2);
    assert.deepEqual(command.input().orders.map(o=>[o.kind,o.targetId,o.append]),[['attack',4,false],['attack',4,true]]);
    s.enemies[0].spotted=false;
    click(300,250,2);
    command.mapOrder({x:-19,z:0},false,2);
    key('KeyQ');click(400,250);
    key('KeyR');click(600,250,2);
    click(650,250,2);
    assert.deepEqual(command.input().orders.map(o=>o.kind),['move','move','advance','reverse','move']);
    command.toggle();
    for(const code of ['Space','KeyQ','KeyR','Digit1','Escape'])assert.equal(key(code),false);
});

test('edge pan ends when leaving the battlefield and never moves a selection drag',t=>{
    const {command,send}=controls(t);
    send('pointermove',999);
    command.panKeys(0,0,.1);
    const x=command.camera.x;
    assert.ok(x>0);
    send('pointerleave',999);command.panKeys(0,0,.1);
    assert.equal(command.camera.x,x);
    send('pointerdown',420);send('pointermove',999);command.panKeys(0,0,.1);
    assert.equal(command.camera.x,x);
    command.cancelGesture();command.panKeys(0,0,.1);
    assert.equal(command.camera.x,x);
});

test('all tactical key names and help text switch to English',()=>{
    for(const {keys,label} of commandHelp.items){
        assert.doesNotMatch(english(keys)+' '+english(label),/\p{Script=Han}/u);
    }
});

test('online matches block tactical input from keyboard, mouse and minimap',t=>{
    const {command,click,key}=controls(t,()=>false);
    command.focusAt({x:0,z:0});
    assert.equal(command.camera,null);
    assert.equal(key('KeyQ'),false);
    assert.equal(key('Digit1',{ctrlKey:true}),false);
    command.mapOrder({x:2,z:0},false,2);
    click(300,205,2);
    assert.deepEqual(command.input().orders,[]);
});
