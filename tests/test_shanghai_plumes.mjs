import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PLUME_TIME,samplePlume} from '../lib/shanghai-plumes.mjs';

const origin=Object.freeze({x:3,y:1.6,z:-10,angle:0,scale:1,seed:5});
function frame(age,lens='chase',power=1){
    const sprites=[];
    samplePlume(origin,age,lens,power,(hot,color,x,y,z,w,h,angle,opacity)=>{
        sprites.push({hot,color:color.getHex(),x,y,z,w,h,angle,opacity});
    });
    return sprites;
}

test('flash, drifting smoke and ground dust can be reconstructed directly after a seek',()=>{
    assert.deepEqual(frame(-.01),[]);
    const flash=frame(1/30);
    assert.ok(flash.some(p=>p.hot&&p.z<origin.z));
    const cloud=frame(.45);
    assert.ok(cloud.every(p=>!p.hot));
    assert.ok(cloud.some(p=>p.y<1&&p.w>p.h));
    assert.ok(cloud.some(p=>p.y>origin.y&&p.z<origin.z));
    assert.ok(frame(2.5).length>0);
    assert.deepEqual(frame(PLUME_TIME),[]);
    assert.deepEqual(frame(1/30),flash);
    assert.deepEqual(frame(.45),cloud);
});

test('switching lens thins the existing cloud and limits off-vehicle particles',()=>{
    const opacity=(lens,power)=>frame(.22,lens,power).reduce((sum,p)=>sum+p.opacity,0);
    assert.ok(opacity('chase')>opacity('turret'));
    assert.ok(opacity('turret')>opacity('scope',2));
    assert.ok(opacity('scope',2)>opacity('scope',4));
    assert.ok(opacity('scope',4)>0);
    assert.deepEqual(frame(.75,'scope',4),[]);
    assert.ok(frame(.75).length>0);
    assert.ok(frame(.22,null).length<frame(.22).length);
    assert.deepEqual(frame(2.2,null),[]);
});
