// Progressive loading for the orchard battlefield.
//
// The tank models are by far the largest asset on the page, so the loader reports both the
// bytes that arrive and the textures that decode into bitmaps. The page keeps working while
// the files are still coming in: the garage is ready before the models arrive.

export const LOAD_WEIGHTS={map:.13,prop:.01,tanks:.86};

export function estimateBytes(url){
    if(typeof url!=='string'||!url.startsWith('data:'))return 0;
    const comma=url.indexOf(',');
    return comma>0?Math.floor((url.length-comma-1)*3/4):0;
}

// The image count comes from the GLB header, so the decode phase can report a real ratio.
export function imageCount(buffer){
    try{
        const view=new DataView(buffer);
        if(view.getUint32(16,true)!==0x4e4f534a)return 0;
        const length=view.getUint32(12,true);
        const json=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,length)));
        return (json.images??[]).length;
    }catch{return 0;}
}

export function taskRatio(task){
    if(task.phase==='done')return 1;
    if(task.phase==='parse')return .85+.15*(task.imageTotal?Math.min(1,task.textures/task.imageTotal):0);
    if(task.phase==='download')return .85*(task.total?Math.min(1,task.loaded/task.total):0);
    return 0;
}

// The file the page talks about is the one being worked on right now.
export function loadFocus(tasks){
    const list=Object.values(tasks);
    return list.find(t=>t.phase==='parse')??list.find(t=>t.phase==='download')??list.find(t=>t.phase!=='done')??list[0];
}

export function loadRatio(tasks){
    let ratio=0;
    for(const task of Object.values(tasks))ratio+=task.weight*taskRatio(task);
    return Math.min(1,ratio);
}

const clockMs=()=>typeof performance!=='undefined'?performance.now():Date.now();

export function makeLoadTracker(assets,onProgress,{fetchImpl=globalThis.fetch,createLoader}={}){
    const tasks={};
    for(const [id,weight] of Object.entries(LOAD_WEIGHTS)){
        tasks[id]={id,weight,loaded:0,total:0,phase:'queued',textures:0,imageTotal:0};
    }
    let parsing=null;
    // The loader reports every texture it decodes, so the decode phase shows a real ratio.
    const manager={
        resolveURL:url=>url,
        getHandler:()=>null,
        setURLModifier:()=>{},
        itemStart:()=>{},
        itemEnd:()=>{if(!parsing)return;parsing.textures++;report(parsing);},
        itemError:()=>{}
    };
    const loader=createLoader(manager);
    let previousRatio=0;
    const report=task=>{
        if(!onProgress)return;
        // A running decode is the blocking step, so it wins over a background download.
        const activeParse=Object.values(tasks).find(t=>t.phase==='parse');
        const focus=activeParse??task??loadFocus(tasks);
        previousRatio=Math.max(previousRatio,loadRatio(tasks));
        onProgress({ratio:previousRatio,file:focus.id,phase:focus.phase,loaded:focus.loaded,total:focus.total,
            textures:focus.textures,imageTotal:focus.imageTotal});
    };
    const url=file=>assets[file]??'runtime/bocage/'+file;

    async function downloadFile(file,onChunk){
        const source=url(file);
        const response=await fetchImpl(source);
        if(!response.ok)throw Error('Failed to load '+file+' ('+response.status+')');
        // Fetch exposes decoded bytes even when Content-Length describes the gzip stream.
        const lengthHeader=response.headers.get('content-encoding')?'x-uncompressed-content-length':'content-length';
        const total=Number(response.headers.get(lengthHeader))||estimateBytes(source);
        let loaded=0;
        onChunk(0,total,true);
        if(!response.body){
            const buffer=await response.arrayBuffer();
            loaded=buffer.byteLength;
            onChunk(loaded,total||loaded,true);
            return buffer;
        }
        const reader=response.body.getReader();
        let out=total>0?new Uint8Array(total):null;
        const chunks=out?null:[];
        let lastReport=clockMs();
        for(;;){
            const {done,value}=await reader.read();
            if(done)break;
            if(out){
                if(loaded+value.length<=out.length){
                    out.set(value,loaded);
                }else{
                    const grown=new Uint8Array(Math.max(out.length*2,loaded+value.length));
                    grown.set(out.subarray(0,loaded));
                    grown.set(value,loaded);
                    out=grown;
                }
            }else{
                chunks.push(value);
            }
            loaded+=value.length;
            const now=clockMs();
            if(now-lastReport>=40){
                lastReport=now;
                onChunk(loaded,total,false);
            }
        }
        onChunk(loaded,total||loaded,true);
        if(out)return loaded===out.length?out.buffer:out.slice(0,loaded).buffer;
        const combined=new Uint8Array(loaded);
        let offset=0;
        for(const chunk of chunks){combined.set(chunk,offset);offset+=chunk.length;}
        return combined.buffer;
    }

    async function download(id,file){
        const task=tasks[id];
        task.phase='download';
        return downloadFile(file,(loaded,total)=>{
            task.loaded=loaded;
            task.total=total;
            report(task);
        });
    }

    // Each model starts decoding as soon as its own bytes arrive. A separate manager
    // counts its textures even while the landscape parser is using the foreground loader.
    async function loadGroup(id,files){
        const task=tasks[id];
        task.phase='download';
        const groupLoader=createLoader({...manager,itemEnd:()=>{task.textures++;report(task);}});
        const entries=files.map(()=>({loaded:0,total:0}));
        let downloaded=0;
        const results=await Promise.all(files.map(async(file,i)=>{
            const buffer=await downloadFile(file,(loaded,total)=>{
                task.loaded+=loaded-entries[i].loaded;
                task.total+=total-entries[i].total;
                entries[i]={loaded,total};
                report(task);
            });
            task.imageTotal+=imageCount(buffer);
            if(++downloaded===files.length)task.phase='parse';
            report(task);
            return groupLoader.parseAsync(buffer,'runtime/bocage/');
        }));
        task.phase='done';
        report(task);
        return results;
    }

    async function parse(id,buffer){
        const task=tasks[id];
        task.phase='parse';
        task.textures=0;
        task.imageTotal=imageCount(buffer);
        parsing=task;
        report(task);
        try{
            const gltf=await loader.parseAsync(buffer,'runtime/bocage/');
            task.phase='done';parsing=null;report(task);
            return gltf;
        }catch(error){
            task.phase='done';parsing=null;report(task);
            throw error;
        }
    }

    return {download,loadGroup,parse,loader,tasks};
}
