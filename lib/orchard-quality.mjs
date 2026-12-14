// Limit framebuffer area as well as pixel density on large external displays.
export const qualityPresets = {
    performance: {label:'流畅', minRatio:0, maxRatio:1, pixels:1920*1080, shadowSize:1024},
    balanced: {label:'均衡', minRatio:0, maxRatio:1.5, pixels:3840*2160, shadowSize:2048},
    high: {label:'精细', minRatio:1.25, maxRatio:2, pixels:3840*2160, shadowSize:3072}
};

export function qualityKey(value){
    return Object.hasOwn(qualityPresets,value)?value:'balanced';
}

export function renderRatio(preset,width,height,deviceRatio){
    const density=Math.max(preset.minRatio,deviceRatio);
    return Math.min(density,preset.maxRatio,Math.sqrt(preset.pixels/(width*height)));
}

// Measure actual presentation intervals. The fixed simulation clock can repeat
// on fast displays and can slow down independently of the renderer.
