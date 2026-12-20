import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import '../lib/orchard-i18n.mjs';
import {english} from '../lib/i18n/translate.mjs';
import {LOAD_WEIGHTS,estimateBytes,imageCount,loadFocus,loadRatio,makeLoadTracker,taskRatio} from '../lib/orchard-loading.mjs';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');

// A minimal GLB header is enough to read the image count of a model.
function glbWithImages(count){
    const json={images:Array.from({length:count},()=>({bufferView:0,mimeType:'image/png'}))};
    const jsonBytes=new TextEncoder().encode(JSON.stringify(json));
    const pad=(4-(jsonBytes.length%4))%4;
    const jsonChunk=new Uint8Array(jsonBytes.length+pad);
    jsonChunk.set(jsonBytes);
    const bin=new Uint8Array(4);
    const total=20+8+jsonChunk.length+8+bin.length;
    const out=new Uint8Array(total);
    const view=new DataView(out.buffer);
    view.setUint32(0,0x46546c67,true);view.setUint32(4,2,true);view.setUint32(8,total,true);
    view.setUint32(12,jsonChunk.length,true);view.setUint32(16,0x4e4f534a,true);
    out.set(jsonChunk,20);
    const binHeader=20+8+jsonChunk.length;
    view.setUint32(binHeader,bin.length,true);view.setUint32(binHeader+4,0x004e4942,true);
    out.set(bin,binHeader+8);
    return out.buffer;
}

function fakeFetch(payload,chunkSize=7){
    return async()=>{
        let offset=0;
        return {
            ok:true,status:200,
            headers:{get:()=>String(payload.byteLength)},
            body:{getReader:()=>({read:async()=>{
                if(offset>=payload.byteLength)return {done:true};
                const end=Math.min(payload.byteLength,offset+chunkSize);
                const chunk=payload.slice(offset,end);
                offset=end;
                return {done:false,value:new Uint8Array(chunk)};
            }})}
        };
    };
}

function fakeLoader(textureCount){
    return manager=>{
        const loader={
            textureLoader:{
                isImageBitmapLoader:true,
                setCrossOrigin(){},setRequestHeader(){},setPath(){},
                load:(source,onLoad)=>{onLoad({isImageBitmap:true,source});}
            },
            parseAsync:async()=>{
                for(let i=0;i<textureCount;i++){
                    await Promise.resolve();
                    manager.itemStart('blob:'+i);
                    manager.itemEnd('blob:'+i);
                }
                return {scene:{}};
            }
        };
        return loader;
    };
}

test('the load tracker reports the bytes that arrive and then the textures that decode', async () => {
    const reports=[];
    const payload=new Uint8Array(64).buffer;
    const tracker=makeLoadTracker({},(info)=>reports.push({...info}),{
        fetchImpl:fakeFetch(payload),createLoader:fakeLoader(4)
    });
    const buffer=await tracker.download('map','map.glb');
    assert.equal(buffer.byteLength,64);
    const downloads=reports.filter(r=>r.phase==='download');
    assert.ok(downloads.length>1,'the download reports more than once');
    assert.equal(downloads[0].loaded,0);
    assert.equal(downloads.at(-1).loaded,64);
    assert.equal(downloads.at(-1).total,64);
    assert.ok(downloads.every(r=>r.file==='map'));

    const parsed=await tracker.parse('map',glbWithImages(4));
    assert.ok(parsed);
    const decodes=reports.filter(r=>r.phase==='parse');
    assert.equal(decodes[0].imageTotal,4);
    assert.equal(decodes[0].textures,0);
    assert.equal(decodes.at(-1).textures,4);
    assert.equal(tracker.tasks.map.phase,'done');
});

test('the reported ratio only grows and ends at a full load', async () => {
    const reports=[];
    const tracker=makeLoadTracker({},(info)=>reports.push(info.ratio),{
        fetchImpl:fakeFetch(new Uint8Array(32).buffer),createLoader:fakeLoader(6)
    });
    await tracker.parse('map',await tracker.download('map','map.glb'));
    await tracker.parse('prop',await tracker.download('prop','flight-prop.glb'));
    await tracker.parse('tanks',await tracker.download('tanks','tanks/sherman.glb'));
    assert.ok(reports.length>=3);
    for(let i=1;i<reports.length;i++)assert.ok(reports[i]>=reports[i-1],'the ratio never goes backwards');
    assert.equal(reports.at(-1),1);
    assert.ok(tracker.loader,'the tracker hands back the loader it created');
});

test('opening tanks decode individually as downloads finish, with aggregate progress', async () => {
    const reports=[],decoded=[];
    const fast=glbWithImages(2),slow=glbWithImages(4);
    let finish;
    const waiting=new Promise(resolve=>{finish=resolve;});
    const fetchImpl=async url=>{
        if(url.endsWith('slow.glb'))await waiting;
        return fakeFetch(url.endsWith('slow.glb')?slow:fast,16)();
    };
    let firstDecoded;
    const started=new Promise(resolve=>{firstDecoded=resolve;});
    const tracker=makeLoadTracker({},info=>reports.push(info),{
        fetchImpl,createLoader:manager=>({parseAsync:async buffer=>{
            const count=imageCount(buffer);
            decoded.push(count);
            for(let i=0;i<count;i++)manager.itemEnd();
            if(count===2)firstDecoded();
            return count;
        }})
    });
    const loaded=tracker.loadGroup('tanks',['slow.glb','fast.glb']);
    await started;
    assert.deepEqual(decoded,[2]);
    finish();
    assert.deepEqual(await loaded,[4,2]);
    const {total,loaded:bytes,textures,imageTotal,phase}=tracker.tasks.tanks;
    assert.equal(bytes,fast.byteLength+slow.byteLength);
    assert.equal(total,bytes);
    assert.deepEqual([textures,imageTotal,phase],[6,6,'done']);
    assert.ok(reports.every((r,i)=>!i||r.ratio>=reports[i-1].ratio));
});

test('the page talks about the file that is being worked on right now', () => {
    const tasks={
        map:{id:'map',weight:LOAD_WEIGHTS.map,phase:'done',loaded:7,total:7,textures:3,imageTotal:3},
        prop:{id:'prop',weight:LOAD_WEIGHTS.prop,phase:'done',loaded:1,total:1,textures:0,imageTotal:0},
        tanks:{id:'tanks',weight:LOAD_WEIGHTS.tanks,phase:'parse',loaded:46,total:46,textures:5,imageTotal:107}
    };
    assert.equal(loadFocus(tasks).id,'tanks');
    assert.equal(loadFocus({...tasks,tanks:{...tasks.tanks,phase:'download'}}).id,'tanks');
    assert.ok(loadRatio(tasks)>0.8&&loadRatio(tasks)<1);
    assert.equal(taskRatio({phase:'done'}),1);
    assert.equal(taskRatio({phase:'queued'}),0);
});

test('an offline data URL still reports a believable size', () => {
    assert.equal(estimateBytes('runtime/bocage/drive-orchard.glb'),0);
    assert.equal(estimateBytes('data:model/gltf-binary;base64,AAAA'),3);
});

test('the battle page keeps the garage usable while the models load', () => {
    const html=fs.readFileSync(path.join(ROOT,'tank-battle.html'),'utf8');
    assert.ok(html.includes('id="load-overlay"'),'the page carries a loading overlay');
    assert.ok(html.includes('id="load-fill"')&&html.includes('id="load-percent"'),'the overlay shows a ratio');
    assert.ok(html.includes('id="load-stage"')&&html.includes('id="load-detail"'),'the overlay names the current step');
    const play=fs.readFileSync(path.join(ROOT,'lib/orchard-play.mjs'),'utf8');
    assert.ok(play.includes('showLoadProgress'),'the page listens to the loader');
    assert.ok(play.includes('await view.loadTanks()'),'the battle waits for the tank models');
    const setup=play.slice(play.indexOf('mapSelect.value=currentMap.id;'),play.indexOf("$('heading-note')"));
    assert.ok(!setup.includes('disabled'),'the battlefield stays selectable while loading');
    assert.ok(!play.includes('factionSelect.disabled=!ready'),'the garage is usable before the models land');
    assert.ok(!play.includes('mixedInput.disabled=!ready'),'the garage is usable before the models land');
});

test('the battle page gives every element a unique id', () => {
    const html=fs.readFileSync(path.join(ROOT,'tank-battle.html'),'utf8');
    const ids=[...html.matchAll(/\sid="([^"]+)"/g)].map(match=>match[1]);
    const duplicates=[...new Set(ids.filter((id,index)=>ids.indexOf(id)!==index))];
    assert.deepEqual(duplicates,[],'duplicate ids make the first match win');
});

test('the garage controls are live while the battlefield is still loading', () => {    const html=fs.readFileSync(path.join(ROOT,'tank-battle.html'),'utf8');
    const tag=id=>{
        const match=html.match(new RegExp(`<[^>]*id="${id}"[^>]*>`));
        assert.ok(match,`the page carries #${id}`);
        return match[0];
    };
    // The roster works before the models arrive, so these may not start out disabled.
    for(const id of ['friendly-faction','mixed-factions','map-choice']){
        assert.ok(!tag(id).includes('disabled'),`#${id} must be usable while loading`);
    }
    // The start button waits for the tank models, the driving tools wait for the same.
    for(const id of ['action','mouse-look','camera']){
        assert.ok(tag(id).includes('disabled'),`#${id} waits for the models`);
    }
});

test('the loading copy reads in English as well', () => {
    assert.equal(english('正在下载坦克模型…'),'Downloading tank models…');
    assert.equal(english('正在解析战场地形…'),'Parsing battlefield terrain…');
    assert.equal(english('已下载 12.3 / 46.5 MB'),'Downloaded 12.3 / 46.5 MB');
    assert.equal(english('已解码 42/107 张贴图'),'Decoded 42/107 textures');
    assert.equal(english('正在装载…'),'Loading…');
});

test('the garage lets the points goal be adjusted', () => {
    const html=fs.readFileSync(path.join(ROOT,'tank-battle.html'),'utf8');
    assert.ok(html.includes('id="score-target"'),'the garage carries a points goal input');
    assert.ok(html.includes('id="score-goal">3000'),'the score panel starts at the default goal');
    const play=fs.readFileSync(path.join(ROOT,'lib/orchard-play.mjs'),'utf8');
    assert.ok(play.includes('normalizeScoreTarget'),'the page normalises the goal');
    assert.ok(play.includes('localStorage.setItem(scoreTargetKey'),'the choice is remembered');
    assert.ok(play.includes('state.rules.scoreTarget=scoreTarget'),'the goal follows during a match');
});

test('the battle page uses immersive overlays for title, lobby, pause, and result flows', () => {
    const html=fs.readFileSync(path.join(ROOT,'tank-battle.html'),'utf8');
    for(const id of [
        'title-overlay','lobby-overlay','pause-overlay','result-overlay','field-manual',
        'enter-lobby','quick-start','faction-cards','mode-cards','map-cards','difficulty-pills',
        'map-defaults','roster-defaults','mission-revive','mission-revive-default'
    ]){
        assert.ok(html.includes(`id="${id}"`),`the immersive battle page carries #${id}`);
    }
    const labels=[
        '进入战备 →','直接出战','战局设定','自定义编组','约 12 秒复活 · 积分先达目标获胜',
        '单命制 · 全歼敌方坦克获胜','石砌街巷与中心广场 · 掩体密集','沿线树篱 · 可从货车间横穿',
        '难度 困难','调整阵营与编组','继续对战','再战一局','操作说明与模型署名','积分 150 比 120',
        '恢复地图默认','钢铁对决 · 三维坦克对战','钢铁对决',
        '盟军 vs 轴心','轴心 vs 盟军','德 / 意 · 5 型战车','默认 {size}','{n} 辆',
        '获得血包 · 装甲 +{n}','全队整备 · 装甲合计 +{n}','助攻 +{n}','友车击毁 · 助攻 +{n}',
        '本波可复活 1 辆','复活','已复活','默认复活','改选','倒计时结束自动复活','分波模式默认复活车辆'
    ];
    for(const text of labels){
        const translated=english(text);
        assert.ok(!/\p{Script=Han}/u.test(translated),`Untranslated Han in "${text}" -> "${translated}"`);
    }
});
