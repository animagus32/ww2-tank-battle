export function enhanceBeltMaterial(sourceMat, beltInfo) {
    const mat = sourceMat.clone();
    const {
        uTrackTravel,
        uBeltToBody,
        uBeltPitch,
        uBeltBounds,
        uBeltZ,
        uBeltStyle
    } = beltInfo;

    mat.customProgramCacheKey = () => 'orchard-track-belt-v1';
    mat.onBeforeCompile = shader => {
        shader.uniforms.uTrackTravel = uTrackTravel;
        shader.uniforms.uBeltToBody = uBeltToBody;
        shader.uniforms.uBeltPitch = uBeltPitch;
        shader.uniforms.uBeltBounds = uBeltBounds;
        shader.uniforms.uBeltZ = uBeltZ;
        shader.uniforms.uBeltStyle = uBeltStyle;

        shader.vertexShader =
            'uniform mat4 uBeltToBody;\nvarying vec3 vBeltPos;\n' +
            shader.vertexShader.replace(
                '#include <morphtarget_vertex>',
                '#include <morphtarget_vertex>\n\tvBeltPos = (uBeltToBody * vec4(transformed, 1.0)).xyz;'
            );

        shader.fragmentShader =
            `uniform float uTrackTravel;
uniform float uBeltPitch;
uniform vec4 uBeltBounds;
uniform vec2 uBeltZ;
uniform float uBeltStyle;
varying vec3 vBeltPos;
` +
            shader.fragmentShader
                .replace(
                    '#include <color_fragment>',
                    `#include <color_fragment>
float bXMin = uBeltBounds.x;
float bXMax = uBeltBounds.y;
float bYMin = uBeltBounds.z;
float bYMax = uBeltBounds.w;
float bCy = 0.5 * (bYMin + bYMax);
float bR = max(0.18, 0.5 * (bYMax - bYMin));
float bXR = bXMin + bR;
float bXF = max(bXR + 0.05, bXMax - bR);
float bLen = bXF - bXR;
float bPerim = 2.0 * bLen + 6.2831853 * bR;

float bS = 0.0;
if (vBeltPos.x > bXF) {
    float aF = atan(max(0.0, vBeltPos.x - bXF), vBeltPos.y - bCy);
    bS = bLen + bR * aF;
} else if (vBeltPos.x < bXR) {
    float aR = atan(max(0.0, bXR - vBeltPos.x), bCy - vBeltPos.y);
    bS = 2.0 * bLen + 3.14159265 * bR + bR * aR;
} else if (vBeltPos.y >= bCy) {
    bS = vBeltPos.x - bXR;
} else {
    bS = bLen + 3.14159265 * bR + (bXF - vBeltPos.x);
}

float bPitch = max(0.06, uBeltPitch);
float bLinks = max(16.0, floor(bPerim / bPitch + 0.5));
float bLoopScale = (bLinks * bPitch) / max(0.5, bPerim);
float bLinkCoord = (bS * bLoopScale - uTrackTravel) / bPitch;
float bW = clamp((vBeltPos.z - uBeltZ.x) / max(0.08, uBeltZ.y), -1.0, 1.0);
float bAbsW = abs(bW);

// US chevron offset vs German straight twin-rib grouser
float bChev = (1.0 - uBeltStyle) * 0.13 * bAbsW;
float bPhase = fract(bLinkCoord + bChev);
float bRawPhase = fract(bLinkCoord);

// Transverse hinge gap between links
float beltGap = smoothstep(0.11, 0.025, min(bRawPhase, 1.0 - bRawPhase));

// Raised steel grouser ribs
float bBarUS = smoothstep(0.24, 0.42, bPhase) * (1.0 - smoothstep(0.58, 0.76, bPhase));
float bBarDE1 = smoothstep(0.18, 0.30, bRawPhase) * (1.0 - smoothstep(0.36, 0.48, bRawPhase));
float bBarDE2 = smoothstep(0.56, 0.68, bRawPhase) * (1.0 - smoothstep(0.74, 0.86, bRawPhase));
float bBarDE = max(bBarDE1, bBarDE2);
float bCenterSlot = 1.0 - smoothstep(0.06, 0.20, bAbsW);
float bSideEdge = smoothstep(0.68, 0.86, bAbsW);
float beltCleat = mix(bBarUS, bBarDE, uBeltStyle) * (1.0 - bCenterSlot * 0.62) * (1.0 - bSideEdge * 0.45);

// Outer track end-connectors / pin heads (highly legible from side/3-4 chase view)
float bPinPulse = smoothstep(0.26, 0.46, bRawPhase) * (1.0 - smoothstep(0.56, 0.76, bRawPhase));
float beltPin = bSideEdge * bPinPulse;

// Directional bevel lighting across each grouser shoe
float bBevel = smoothstep(0.22, 0.44, bPhase) - smoothstep(0.56, 0.78, bPhase);

// Seamless multi-link Normandy mud/wear variation circling the entire loop
float bLoopAng = (bLinkCoord / bLinks) * 6.2831853;
float bWear = 0.5
    + 0.24 * sin(bLoopAng * 5.0 + 0.7)
    + 0.16 * sin(bLoopAng * 11.0 - 1.3)
    + 0.10 * sin(bLoopAng * 19.0 + 2.4);
float bLowerMud = smoothstep(bCy + bR * 0.35, bYMin, vBeltPos.y);
float beltDust = clamp((0.30 + 0.55 * bWear + 0.25 * bLowerMud) * (1.0 - beltCleat * 0.74) * (1.0 - beltGap * 0.45), 0.0, 1.0);
float beltWorn = clamp(beltCleat * 0.70 + beltPin * 0.76, 0.0, 0.88);

vec3 bBase = max(diffuseColor.rgb, vec3(0.048, 0.044, 0.038));
bBase = mix(bBase, vec3(0.19, 0.155, 0.112), beltDust * 0.58);
bBase *= (1.0 - beltGap * 0.72) * (1.0 - bCenterSlot * 0.24);
vec3 bSteel = vec3(0.31, 0.30, 0.28) * (0.82 + 0.36 * (1.0 - bWear));
bBase = mix(bBase, bSteel, beltWorn);
bBase *= (1.0 + bBevel * 0.24);
diffuseColor.rgb = bBase;`
                )
                .replace(
                    '#include <roughnessmap_fragment>',
                    `#include <roughnessmap_fragment>
roughnessFactor = clamp(roughnessFactor + beltGap * 0.24 + beltDust * 0.22 - beltWorn * 0.46, 0.22, 0.98);`
                )
                .replace(
                    '#include <metalnessmap_fragment>',
                    `#include <metalnessmap_fragment>
metalnessFactor = clamp(metalnessFactor + beltWorn * 0.44 - beltDust * 0.48 - beltGap * 0.45, 0.0, 0.90);`
                );
    };
    mat.needsUpdate = true;
    return mat;
}
