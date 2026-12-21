import {Color} from '../runtime/vendor/fleet-three.mjs';
import vehicles from './orchard-vehicles.json' with {type: 'json'};

// Game colours in sRGB. Mixed platoons use the colours of the side they join.
export const liveries = Object.freeze({
    allies: 0x505738, axis: 0x4b555e,
    us: 0x505738, de: 0x4b555e, su: 0x3d573e, it: 0x9e804e,
    gb: 0x6b6245, fr: 0x465d68,
});
// Row order for the small mixed-platoon portraits. Columns use the vehicle catalog order.
export const garageRows = ['us','de','su','it','gb','fr'];

// Midtone sampled from each artist's base paint, before lighting. Select the
// enamel by material, not by scene node: several models pack an entire vehicle
// into one atlas, whereas others have separate glass, markings and fittings.
const surfaces = {
    sherman:    [61, /^M4_Base_(Body|Tower|Suspension|Skirts)/],
    chaffee:    [89, /^(Body|Turret|material)$/],
    pershing:   [85, /^lambert1_1001$/],
    greyhound:  [157, /^material_0$/],
    panzer4:    [86, /^(hull_00[12]|turret|drivetrain)$/],
    tiger1:     [98, /^ZenUV_Generic_Material/],
    tiger2:     [78, /^TT_checker_64x64_COLOR_GRID/],
    sdkfz222:   [46, /^(hull|turret)-222$/],
    t34:        [73, /^T_(Modulos|T34)$/],
    kv1:        [89, /^(Body|Head|Xodovaya)\.002$/],
    kv2:        [31, /^(hull|turret\.002|wheels\.001)$/],
    m1542:      [118, /^(main_body|turret\.001|wheels|material\.001)$/, .38],
    humber4:    [98, /^(Assets|Hull)$/],
    churchill7: [86, /^Olive enamel$/],
    staghound:  [94, /^(Olive enamel|Sun-faded olive)$/],
    panhard178: [92, /^main$/, .10],
    m4a2:       [57, /^M4A2_Base_(Body|Tower|Suspension|Skirts)/],






};

// Work on the linear base colour before scene dust, scratches and lighting.
// Retain baked shading and camo value changes. Mask black rubber, pale stencils
// and saturated badges in the atlases. Solid enamel has no printed markings.
const paint = `
    #include <color_fragment>
    {
        vec3 base = diffuseColor.rgb;
        float grey = dot(base, vec3(.2126,.7152,.0722));
        float ratio = grey / uPaintLevel;
        float relief = mix(ratio, sqrt(ratio), .55);
        float mask = 1.;
        #ifdef USE_MAP
            float peak = max(base.r,max(base.g,base.b));
            float chroma = peak-min(base.r,min(base.g,base.b));
            float ink = smoothstep(.11,.49,ratio);
            float stencil = smoothstep(max(.12,1.18*uPaintLevel),max(.32,1.55*uPaintLevel),grey);
            float badge = smoothstep(.61,.87,chroma/max(.001,peak))*smoothstep(.03,.12,peak);
            badge = max(badge,smoothstep(1.9,3.6,base.r/max(.001,max(base.g,base.b))));
            mask = ink*(1.-max(stencil,badge));
        #endif
        diffuseColor.rgb = mix(base, uPaintColor*relief, mask*uPaintMix);
    }
`;

const variants = new WeakMap();
export function paintedMaterial(source, type, faction) {
    if (Array.isArray(source)) return source.map(m => paintedMaterial(m,type,faction));
    const profile = surfaces[type];
    if (!profile || !profile[1].test(source.name) || !Object.hasOwn(liveries,faction)) return source;
    if (!variants.has(source)) variants.set(source,new Map());
    const cache = variants.get(source), key = type + '/' + faction;
    if (cache.has(key)) return cache.get(key);
    const material = source.clone();
    const color = new Color(liveries[faction]);
    const level = new Color(profile[0]*0x010101).r;
    const mixAmount = (profile[2] != null && vehicles[type]?.faction === faction) ? profile[2] : .96;
    material.customProgramCacheKey = () => source.customProgramCacheKey()+'-enamel';
    material.onBeforeCompile = (shader,renderer) => {
        source.onBeforeCompile(shader,renderer);
        shader.uniforms.uPaintColor = {value:color};
        shader.uniforms.uPaintLevel = {value:level};
        shader.uniforms.uPaintMix = {value:mixAmount};
        shader.fragmentShader = 'uniform vec3 uPaintColor;\nuniform float uPaintLevel;\nuniform float uPaintMix;\n' +
            shader.fragmentShader.replace('#include <color_fragment>',paint);
    };
    cache.set(key,material);
    return material;
}

export function paintVehicle(root, type, faction) {
    root.traverse(part => {
        if (!part.isMesh || part.morphTargetInfluences?.length) return;
        part.material = paintedMaterial(part.material,type,faction);
    });
}
