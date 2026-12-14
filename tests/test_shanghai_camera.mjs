import {test} from 'node:test';
import assert from 'node:assert/strict';
import {driverCamera,inForeground} from '../lib/shanghai-camera.mjs';
import {createGame} from '../lib/shanghai-sim.mjs';
import {BLOCKS} from '../lib/shanghai-field.mjs';

const aspect=1360/810;
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);

test('the low chase camera frames the vehicle above the HUD and ignores auto-aim',()=>{
    const driver=driverCamera();
    const unit=createGame('lanes').slots[1];
    const pose=driver.pose(unit,aspect);
    assert.equal(driver.lens,'chase');
    assert.equal(pose.fov,49);
    const back=pose.z-unit.z;
    const projectY=(dy,dz)=>.5+.5*Math.tan(Math.atan2(dy,dz)+pose.pitch)/Math.tan(pose.fov*Math.PI/360);
    // Sample the lower rear edge of the starting Sherman at its authored length.
    const horizon=projectY(0,back),rear=projectY(pose.y-.45,back-2.68);
    assert.ok(horizon>.2&&horizon<.4);
    assert.ok(rear>.7&&rear<.86);
    unit.aim=Math.PI;
    assert.deepEqual(driver.pose(unit,aspect),pose);
    driver.look(Math.PI/2);
    const side=driver.pose(unit,aspect);
    near(side.z,unit.z);
    assert.ok(side.x<unit.x&&side.y>pose.y);
    driver.center();
    assert.deepEqual(driver.pose(unit,aspect),pose);
});

test('the view ducks under the bridge and clears corners, including on portrait screens',()=>{
    const driver=driverCamera();
    const u={x:0,z:60,heading:Math.PI};
    for(const shape of [aspect,390/844]){
        const pose=driver.pose(u,shape);
        assert.ok(pose.z<u.z&&pose.y<3.7);
        for(const stage of ['lanes','bridge','mill','port'])for(const unit of createGame(stage).slots.slice(0,3)){
            for(let i=0;i<24;i++){
                driver.look(Math.PI/12);
                const {x,y,z,pitch,near}=driver.pose(unit,shape);
                assert.ok([x,y,z,pitch,near].every(Number.isFinite)&&near>0);
                assert.ok(!BLOCKS.some(b=>x>=b.x1&&x<=b.x2&&z>=b.z1&&z<=b.z2));
            }
        }
    }
});

test('changing lens preserves the look direction and zoom changes only the field of view',()=>{
    const driver=driverCamera(),u=createGame('port').slots[1];
    driver.look(.48,.07);
    driver.cycle();
    const turret=driver.pose(u,aspect);
    assert.equal(driver.lens,'turret');
    near(turret.heading,.48);
    driver.cycle();
    assert.equal(driver.lens,'scope');
    for(const power of [2,4,2]){
        driver.zoom(power===4?-1:1);
        assert.equal(driver.power,power);
        const {fov,...pose}=driver.pose(u,aspect);
        near(Math.tan(turret.fov*Math.PI/360)/Math.tan(fov*Math.PI/360),power);
        assert.deepEqual({...pose,fov:turret.fov},turret);
    }
    driver.cycle();
    assert.equal(driver.power,1);
    assert.equal(driver.lens,'chase');
    driver.center();
    const initial=driver.pose(u,aspect);
    driver.zoom(500);
    assert.ok(driver.pose(u,aspect).y>initial.y);
    driver.cycle();
    driver.cycle();
    driver.reset();
    assert.deepEqual(driver.pose(u,aspect),initial);
});

test('the mill queue cannot obscure the driver or hide vehicles ahead',()=>{
    const u={x:-25,z:111,heading:0};
    const eye=driverCamera().pose(u,aspect);
    assert.ok(inForeground(eye,u,{x:-25,z:117}));
    assert.ok(!inForeground(eye,u,{x:-25,z:105}));
    assert.ok(!inForeground(eye,u,{x:-20,z:117}));
});
