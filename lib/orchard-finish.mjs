// Enamel, edge reflections and grime used by both battle scenes.
// Each map supplies the floor height and its own sky and horizon colours.
export const paintNoise=`
        float ocHash(vec2 p){return fract(sin(dot(p,vec2(41.13,19.71)))*17538.43);}
        float ocNoise(vec2 p){
            vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
            return mix(mix(ocHash(i),ocHash(i+vec2(1.0,0.0)),f.x),mix(ocHash(i+vec2(0.0,1.0)),ocHash(i+vec2(1.0,1.0)),f.x),f.y);
        }
`;

export function vehicleFinish(shader,ground){
    shader.fragmentShader=shader.fragmentShader
        .replace('#include <color_fragment>',`#include <color_fragment>
            float ocRoughShift=0.0;
            float ocHullAmbient=1.0;
            {
                vec3 p=vOrchardPos;
                vec3 ocN=dot(vOrchardNorm,vOrchardNorm)>1e-6?normalize(vOrchardNorm):vec3(0.0,1.0,0.0);
                ${ground}
                float hAbove=max(0.0,p.y-groundY);
                // Dust adheres to the moving surface. Keep the albedo contrast of
                // steel, tyre rubber, stencils and the original painted markings.
                float grain=ocNoise(vDustUv*42.0);
                float lowHull=(1.0-smoothstep(0.20,1.60,hAbove))*inBoard;
                float topDust=smoothstep(0.45,0.98,ocN.y)*0.12*inBoard;
                float dust=(lowHull*.48+topDust)*(.50+.50*grain)*uDustLoad;
                float albedo=dot(diffuseColor.rgb,vec3(0.2126,0.7152,0.0722));
                diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.26,0.20,0.13)*(0.32+sqrt(albedo)),dust);
                ocRoughShift=dust*.22-uWetPaint*(.19+.15*grain);
                ocHullAmbient=1.0-lowHull*(1.0-smoothstep(-0.4,0.75,ocN.y))*0.42;
            }`)
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
            reflectedLight.indirectDiffuse*=ocHullAmbient;
            {
                vec3 viewDir=normalize(vViewPosition);
                vec3 ray=inverseTransformDirection(reflect(-viewDir,normal),viewMatrix);
                float rim=1.-saturate(dot(normal,viewDir));
                float sky=smoothstep(-.34,.5,ray.y);
                float horizon=1.-smoothstep(.0,.47,abs(ray.y-.14));
                vec3 light=uSkyTint*sky*.46+uHorizonTint*horizon;
                float gloss=(1.-roughnessFactor*.78)*(.036+.21*rim*rim);
                reflectedLight.indirectSpecular+=light*gloss*ocHullAmbient;
            }`)
        .replace('#include <roughnessmap_fragment>',
            '#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor+ocRoughShift,0.12,0.99);');
}
