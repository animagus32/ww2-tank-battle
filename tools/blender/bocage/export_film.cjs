// Capture the actual exhibition cameras at exact Blender frames, with the authored stereo mix.
const {chromium}=require('playwright');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const {mkdir,rename,rm}=require('node:fs/promises');
const path=require('node:path');

async function main() {
    const url=process.argv[2] || 'http://127.0.0.1:8023/bocage.html';
    const assets=path.resolve(__dirname,'../../../runtime/bocage');
    const output=path.resolve(process.argv[3] || path.join(assets,'le-verger-film.mp4'));
    const pending=output+'.'+process.pid+'.mp4';
    const width=1920, height=1080;
    await mkdir(path.dirname(output),{recursive:true});
    const browser=await chromium.launch({channel:'chrome',args:process.platform==='darwin' ? ['--use-angle=metal'] : []});
    let encoder;
    try {
        const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
        await page.goto(url);
        await page.locator('#switch').click();
        await page.waitForFunction(()=>!document.querySelector('#orbit').hidden,null,{timeout:90000});
        await page.addStyleTag({content:'#stage{position:fixed;inset:0;width:100vw;height:100vh;max-height:none;aspect-ratio:auto;z-index:5}'});
        await page.waitForFunction(([w,h])=>{
            const canvas=document.querySelector('#orbit');
            return canvas.width===w && canvas.height===h;
        },[width,height]);
        const {fps,frames}=await page.locator('#scrub').evaluate(e=>({fps:Number(e.dataset.fps),frames:Number(e.max)}));
        encoder=spawn('ffmpeg',['-v','error','-y','-f','image2pipe','-framerate',String(fps),'-vcodec','mjpeg',
            '-i','pipe:0','-i',path.join(assets,'orchard-mix.mp3'),'-map','0:v:0','-map','1:a:0',
            '-vf','scale=in_color_matrix=bt601:out_color_matrix=bt709:in_range=full:out_range=limited',
            '-c:v','libx264','-preset','medium','-crf','20','-maxrate','9M','-bufsize','15M','-pix_fmt','yuv420p',
            '-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
            '-c:a','aac','-b:a','160k','-t',String(frames/fps),
            '-metadata','title=Le Verger · Orchard Crossroads',
            '-metadata','comment=Tank models adapted and animated by WW2 Fleet. M4 Sherman by barking_dogo (https://sketchfab.com/3d-models/8766b7d04637437e884c511f89126a98) and Panzer IV by Greg McKechnie (https://sketchfab.com/3d-models/098195c920b645e3af7ae7a744caeda2). Both licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).',
            '-movflags','+faststart',pending],
            {stdio:['pipe','ignore','inherit']});
        const completion=once(encoder,'close');
        let pipeError;
        encoder.stdin.on('error',e=>{pipeError=e;});
        for(let f=0;f<frames;f++) {
            if(pipeError) throw pipeError;
            const jpg=await page.evaluate(frame=>{
                const scrub=document.querySelector('#scrub');
                scrub.value=frame;scrub.dispatchEvent(new Event('input'));
                return document.querySelector('#orbit').toDataURL('image/jpeg',.95).split(',')[1];
            },f);
            if(!encoder.stdin.write(Buffer.from(jpg,'base64'))) await once(encoder.stdin,'drain');
            if(f%(fps*6)===0) console.log('Rendered '+f+' / '+frames);
        }
        encoder.stdin.end();
        const [code]=await completion;
        if(code!==0) throw Error('ffmpeg exited with status '+code);
        await rename(pending,output);
        console.log(output);
    } finally {
        if(encoder && encoder.exitCode===null) encoder.kill();
        await browser.close();
        await rm(pending,{force:true});
    }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
