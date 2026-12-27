// Limit framebuffer area as well as pixel density on large external displays.
export const qualityPresets = {
    performance: {label:'流畅', minRatio:0, maxRatio:1, pixels:1920*1080, shadowSize:1024,
        debrisBudget:80, craterCapacity:16, secondaryDust:false},
    balanced: {label:'均衡', minRatio:0, maxRatio:1.5, pixels:3840*2160, shadowSize:2048,
        debrisBudget:240, craterCapacity:32, secondaryDust:true},
    high: {label:'精细', minRatio:1.25, maxRatio:2, pixels:3840*2160, shadowSize:3072,
        debrisBudget:320, craterCapacity:48, secondaryDust:true}
};

export function qualityKey(value){
    return Object.hasOwn(qualityPresets,value)?value:'balanced';
}

export function renderRatio(preset,width,height,deviceRatio){
    const density=Math.max(preset.minRatio,deviceRatio);
    return Math.min(density,preset.maxRatio,Math.sqrt(preset.pixels/(width*height)));
}

// Keep the HUD at display resolution. Only step down the 3D buffer when
// several frames miss their budget. A single asset upload shouldn't blur it.
export function battleResolution(){
    let level=0,frames=0,slow=0,elapsed=0,stable=0,warmup=.5;
    const scales=[1,.89,.79,.7];
    function reset(){
        level=frames=slow=elapsed=stable=0;warmup=.5;
    }
    function sample(preset,seconds){
        if(preset===qualityPresets.high||!(seconds>0&&seconds<=.16))return scales[level];
        if(warmup>0){warmup-=seconds;return scales[level];}
        frames++;
        // A single shader compile or framebuffer resize does not predict
        // the cost of the next frames. Bound its weight in the sample.
        elapsed+=Math.min(seconds,.05);
        if(seconds>1/45)slow++;
        if(elapsed<.85)return scales[level];
        // A 60 Hz display can alternate 16.7 and 33.3 ms intervals
        // even at 48 fps. Preserve detail while the window meets budget.
        if(slow>=3&&elapsed/frames>1/45){
            level=Math.min(level+1,scales.length-1);
            // Skip the frames right after a buffer reallocation. Stepping down
            // again before the new size has settled would stack two canvas
            // commits and hitches in quick succession.
            warmup=Math.max(warmup,1.1);
            stable=0;
        }else if(level>0&&elapsed/frames<.0173&&slow<=1){
            // Buffer reallocations are expensive. Require several good windows
            // before trying a higher resolution again.
            stable+=elapsed;
            if(stable>=5){level--;stable=0;warmup=Math.max(warmup,.6);}
        }else stable=0;
        elapsed=frames=slow=0;
        return scales[level];
    }
    return {get scale(){return scales[level];},reset,sample};
}
