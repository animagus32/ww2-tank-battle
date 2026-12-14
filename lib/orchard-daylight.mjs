// Painted skies and the corresponding terrestrial light. The direction is
// shared with the stabilised shadow camera, including when changing maps.
const daylight={
    town:{
        direction:[-88,28,-41],sun:0xffcf91,sky:0xcddfff,ground:0xa99267,
        horizon:0xf7cf9c,zenith:0x567eb3,shade:0xaa8590,cloud:0xffefcd,
        density:.0045,scale:1.28,stretch:1.14,cover:.475
    },
    station:{
        direction:[92,18,-33],sun:0xffb780,sky:0xc2d6ff,ground:0x9b8c79,
        horizon:0xeeb392,zenith:0x436093,shade:0x656987,cloud:0xffdfb6,
        density:.0054,scale:1.08,stretch:2.5,cover:.49
    },
    quayside:{
        direction:[-61,65,-47],sun:0xffebc8,sky:0xd6eaff,ground:0xb39c86,
        horizon:0xc6dfeb,zenith:0x27639b,shade:0x809bbc,cloud:0xfff9ee,
        density:.00335,scale:1.52,stretch:1.32,cover:.47
    },
    windmill:{
        direction:[-42,61,56],sun:0xffedb9,sky:0xd4edff,ground:0xaa9968,
        horizon:0xbde8f3,zenith:0x1766bb,shade:0x8db4d6,cloud:0xfffadc,
        density:.0025,scale:1.12,stretch:1,cover:.56
    },
    airfield:{
        direction:[-45,52,64],sun:0xffe4bc,sky:0xc0dbff,ground:0xa39a72,
        horizon:0xc3d6d9,zenith:0x335f88,shade:0x697f96,cloud:0xfff5e5,
        density:.00225,scale:1.61,stretch:1.88,cover:.48
    }
};
export function daylightFor(id){
    return daylight[id]??daylight.town;
}

// This skydome writes display colours directly. Draw the cloud bank once,
// varying its aspect ratio and colour instead of stacking six sky shaders.
export const daylightSky=`
    uniform vec3 uHorizon, uZenith, uShadowCloud, uCloudTop, uSunDir, uBank;
    uniform vec2 uDrift;
    vec3 daytime(vec3 d,float y){
        float low=1.-smoothstep(.16,.42,uSunDir.y);
        float radius=length(d-uSunDir);
        float halo=exp(-radius*4.);
        float light=exp(-radius*13.);
        vec3 sky=mix(uHorizon,uZenith,smoothstep(-.055,.49,y));
        vec2 uv=d.xz/(y+.22)*uBank.x-uDrift*.0012;
        uv.y*=uBank.y;
        float bank=fbm(uv);
        float neighbour=fbm(uv+uSunDir.xz*.145);
        float cover=smoothstep(uBank.z-.06,uBank.z+.07,bank)*smoothstep(.01,.12,y);
        float sheen=smoothstep(-.11,.13,bank-neighbour+.17*(bank-.52));
        float rim=smoothstep(.46,.56,bank)*(1.-smoothstep(.56,.73,bank));
        vec3 cloud=mix(uShadowCloud,uCloudTop,.14+.76*sheen);
        cloud+=rim*(.065+light*.24)*vec3(1.,.93,.73);
        vec2 strands=d.xz/(y+.25)*vec2(1.7,5.8)-uDrift*.00078;
        float cirrus=smoothstep(.48,.77,noise(strands)*.6+noise(strands*2.1)*.4);
        sky=mix(sky,uCloudTop,.21*cirrus*smoothstep(.07,.33,y));
        sky=mix(sky,cloud,cover*.91);
        sky+=vec3(1.,.63,.36)*halo*(.20+.23*low)+vec3(.48,.28,.12)*light;
        sky=min(sky,vec3(1.)-vec3(0.,.075,.235)*low*smoothstep(.41,.91,halo));
        float width=max(.001,fwidth(radius));
        float disk=1.-smoothstep(.029-width,.029+width,radius);
        return mix(sky,vec3(1.,1.,.967),disk*(1.-cover*.41));
    }
`;
