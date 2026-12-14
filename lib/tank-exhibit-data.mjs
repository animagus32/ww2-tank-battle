import {blastScale} from './orchard-equipment.mjs';
import vehicles from './orchard-vehicles.json' with {type: 'json'};

// The gallery and battle share the same vehicle roster.
export const tankOrder = Object.freeze([
    'sherman', 'chaffee', 'pershing',
    'panzer4', 'tiger1', 'tiger2',
    't34', 'kv1', 'kv2',
    'm1542', 'greyhound', 'sdkfz222', 'humber4', 'panhard178',
    'churchill7', 'm4a2', 'staghound',
]);

export const FACTION_TEXT = Object.freeze({us: '美军', de: '德军', su: '苏军', it: '意军', gb: '英军', fr: '法军'});

export const TURRET_LIMITS = Object.freeze({yawMin: -180, yawMax: 180, pitchMin: -10, pitchMax: 18});

// The KV-2 carried a turret of more than twelve tonnes. Crew manuals warned against traversing it
// off level ground because the hull could tip over, so its exhibit rig keeps a deliberately tiny
// traverse, and the M-10T howitzer only depresses to -3° and elevates to +18°.
const TURRET_LIMIT_OVERRIDES = Object.freeze({
    kv2: Object.freeze({yawMin: -4, yawMax: 4, pitchMin: -3, pitchMax: 18}),
});

export function turretLimitsFor(id) {
    return TURRET_LIMIT_OVERRIDES[id] ?? TURRET_LIMITS;
}

// Playback rate of the shared foley bank per tank: deeper guns sit lower, the 47 mm Italian gun
// sits highest.
export const gunRates = Object.freeze({
    chaffee: 1.04,
    sherman: 1.0,
    pershing: 0.92,
    panzer4: 0.96,
    tiger1: 0.95,
    tiger2: 0.89,
    t34: 0.98,
    kv1: 0.94,
    kv2: 0.84,
    m1542: 1.12,
    churchill7: .97, m4a2: 1.0, staghound: 1.15,
    greyhound: 1.17, sdkfz222: 1.23, humber4: 1.15, panhard178: 1.21,
});

// Blast and recoil scale of the fired round, derived from the caliber in the vehicle table.
export function gunBlastScale(id) {
    return blastScale(vehicles[id]?.caliber??75);
}

// Heavy chassis: the hull rocks and the gun recoils further than on light and medium tanks.
export function isHeavyTank(id) {
    return vehicles[id]?.role === '重型';
}

export const tankLenses = Object.freeze({
    threeQuarter: '全车斜视',
    front: '正面装甲',
    side: '正侧',
    rear: '车尾与动力舱',
    top: '俯视',
    turret: '炮塔与主炮',
    tracks: '履带与悬挂',
    underbody: '底盘仰视',
});

export const tankRecords = Object.freeze({
    churchill7: {
        ...vehicles.churchill7, id: 'churchill7', english: 'BRITAIN · INFANTRY TANK · CHURCHILL MK VII', gun: '75 mm',
        dimensions: '车体长约 6.2 m', note: '长履带绕过车体两端，炮塔低矮。丘吉尔 Mk VII 在游戏中装甲厚重，加速缓慢。',
        credit: {author: 'LowPolyCount', title: 'Low Poly Churchill VII Tank WW2', url: 'https://sketchfab.com/3d-models/low-poly-churchill-vii-tank-ww2-bd140fe8aa32438ab712ce47762d968c',
            license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/'},
        museumUrl: 'https://tankmuseum.org/tank-nuts/tank-collection/churchill-iv',
    },
    m4a2: {
        ...vehicles.m4a2, id: 'm4a2', english: 'FRANCE · MEDIUM TANK · M4A2 SHERMAN', gun: '75 mm M3',
        dimensions: '车体长约 5.6 m', note: '法军第 2 装甲师在诺曼底使用过 M4A2。双柴油机和每侧三组双轮悬挂是这辆中型坦克的特征。',
        credit: {author: 'barking_dogo', title: 'M4A2 Sherman', url: 'https://sketchfab.com/3d-models/m4a2-sherman-b1fe6a97c7fb454f9ba3e4570568f892',
            license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/'},
        museumUrl: 'https://www.parismuseescollections.paris.fr/fr/musee-jean-moulin/oeuvres/photo-krementchousky-ndeg-1261-char-sherman-m4a2-massaoua-ndeg-16-31501',
    },
    staghound: {
        ...vehicles.staghound, id: 'staghound', english: 'COMMONWEALTH · ARMOURED CAR · STAGHOUND MK I', gun: '37 mm',
        dimensions: '车体长约 5.2 m', note: '四个大轮胎、封闭炮塔和两侧的圆筒形副油箱是猎鹿犬的特征。游戏中它比亨伯更耐打，起步稍慢。',
        credit: {author: 'WW2 Fleet', title: 'T17E1 Staghound Mk I', url: 'https://www.oorlogsmuseum.nl/en/the-museum/exhibitions/military-vehicle-collection-overloon/staghound/',
            license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/'},
        museumUrl: 'https://www.oorlogsmuseum.nl/en/the-museum/exhibitions/military-vehicle-collection-overloon/staghound/',
    },
    humber4: {
        ...vehicles.humber4, id: 'humber4', english: 'BRITISH · ARMOURED CAR · HUMBER MK IV', gun: '37 mm',
        dimensions: '模型尺寸约 4.6 × 2.3 × 2.5 m', note: "一座棱角分明的炮塔位于四轮车体上方。展出的是装备 37 毫米炮的 Mk IV 型。",
        credit: {author: "Dominik Biały", title: "Humber Armoured Car game-ready asset", url: "https://sketchfab.com/3d-models/humber-armoured-car-game-ready-asset-0d68b9291c704de5b340f9d39659a1f7",
            license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/'},
        museumLabel: '历史照片 ↗', museumUrl: "https://commons.wikimedia.org/wiki/File:Humber_Mk_4_Armoured_Car.jpg",
    },
    panhard178: {
        ...vehicles.panhard178, id: 'panhard178', english: 'FRENCH · ARMOURED CAR · PANHARD 178', gun: '25 mm',
        dimensions: '模型尺寸约 5.2 × 2.1 × 2.3 m', note: "炮塔侧面绘有法国三色圆徽，备胎挂在车侧。这款四轮侦察车也称 AMD 35，曾参加 1940 年法国战役。",
        credit: {author: "dailidgleb", title: "Panhard AMD 178 Low Poly Armored Car", url: "https://sketchfab.com/3d-models/panhard-amd-178-low-poly-armored-car-bc5f11235f484d67993a9b0f864a69fa",
            license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/'},
        museumLabel: '历史照片 ↗', museumUrl: "https://commons.wikimedia.org/wiki/File:Panhard_AMD_178_%E2%80%98M_99834%E2%80%99_at_Mus%C3%A9e_des_Blind%C3%A9s,_Saumur,_France_(53316756186).jpg",
    },
    greyhound: {
        ...vehicles.greyhound,id:'greyhound',english:'US · ARMORED CAR · M8 GREYHOUND',gun:'37 mm',dimensions:'模型尺寸约 5.0 × 2.8 × 2.4 m',
        note:'三轴六轮，后两轴间距较短，敞顶炮塔位于车体前半部。',
        credit:{author:'Ivon852',title:'M8 "Greyhound" for Minecraft Bedrock',url:'https://sketchfab.com/3d-models/m8-greyhound-for-minecraft-bedrock-ccf2cc04e0734e02b3bff05e5208dee9',
            license:'CC BY-SA 4.0',licenseUrl:'https://creativecommons.org/licenses/by-sa/4.0/'},
        museumUrl:'https://americangimuseum.org/collections/restored-vehicles/m8-greyhound-1943-1945/'
    },
    sdkfz222: {
        ...vehicles.sdkfz222,id:'sdkfz222',english:'GERMANY · ARMORED CAR · SD.KFZ. 222',gun:'20 mm',dimensions:'模型尺寸约 4.4 × 2.0 × 3.0 m',
        note:'四轮底盘配棱角分明的车体，敞顶炮塔上方有折线形防护网罩。',
        credit:{author:'Ravrt',title:'[FREE] Sd.Kfz.222',url:'https://sketchfab.com/3d-models/free-sdkfz222-7aefaad84f8d4b6488117a66b97cbfe8',
            license:'CC BY 4.0',licenseUrl:'https://creativecommons.org/licenses/by/4.0/'},
        museumUrl:'https://www.americanheritagemuseum.org/wp-content/uploads/2023/01/NorthAfrica.USII_.T3.pdf#page=2'
    },
    sherman: {
        id: 'sherman',
        name: vehicles.sherman.name,
        english: 'US · MEDIUM TANK · M4 SHERMAN',
        faction: vehicles.sherman.faction,
        role: vehicles.sherman.role,
        armor: vehicles.sherman.armor,
        mobility: vehicles.sherman.mobility,
        engineTone: vehicles.sherman.engineTone,
        gun: '75 mm M3',
        dimensions: '模型车体长 5.4 m · 宽 2.4 m · 炮塔顶高 2.3 m',
        note: '炮塔和车体两侧绘有美军白星。侧裙下方可见三组双轮悬挂。',
        credit: {
            author: 'barking_dogo',
            title: 'M4 Sherman',
            url: 'https://sketchfab.com/3d-models/m4-sherman-8766b7d04637437e884c511f89126a98',
            license: 'CC BY 4.0',
            licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
        },
        museumUrl: 'https://tankmuseum.org/tank-nuts/tank-collection/m4-sherman',
        archive: {
            file: 'nara-191371.webp',
            caption: '圣洛附近 · 1944 年 7 月 9 日。谢尔曼驶过路旁两辆受损的四号坦克。美军通信兵摄，美国国家档案馆 111-SC-191371，美国公有领域。',
            url: 'https://catalog.archives.gov/id/219776905',
        },
    },
    chaffee: {
        id: 'chaffee',
        name: vehicles.chaffee.name,
        english: 'US · LIGHT TANK · M24 CHAFFEE',
        faction: vehicles.chaffee.faction,
        role: vehicles.chaffee.role,
        armor: vehicles.chaffee.armor,
        mobility: vehicles.chaffee.mobility,
        engineTone: vehicles.chaffee.engineTone,
        gun: '75 mm M6',
        dimensions: '长 5.2 m · 宽 2.7 m · 高 2.3 m',
        note: '低矮紧凑的轻型车体与五对大直径扭杆负重轮，全场最高机动性，适合侧翼穿插。',
        credit: {
            author: 'buffinbag',
            title: 'M24 Chaffee',
            url: 'https://sketchfab.com/3d-models/m24-chaffee-4f5e64590a514da2a6736fcac5c954e9',
            license: 'CC BY 4.0',
            licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
        },
        museumUrl: 'https://tankmuseum.org/tank-nuts/tank-collection/m24-chaffee',
    },
    pershing: {
        id: 'pershing',
        name: vehicles.pershing.name,
        english: 'US · HEAVY TANK · M26 PERSHING',
        faction: vehicles.pershing.faction,
        role: vehicles.pershing.role,
        armor: vehicles.pershing.armor,
        mobility: vehicles.pershing.mobility,
        engineTone: vehicles.pershing.engineTone,
        gun: '90 mm M3 L/53',
        dimensions: '模型车体长 5.90 m · 宽 3.12 m · 炮塔顶高 2.47 m',
        note: '炮管上写有白色的「Eagle 7」，炮塔侧面绘有美军白星。每侧六个负重轮支撑履带。',
        credit: {
            author: 'Artemis03',
            title: 'M26 Pershing "Eagle 7" tank model V2',
            url: 'https://sketchfab.com/3d-models/m26-pershing-eagle-7-tank-model-v2-7a90f9f5250a4ab28c744684e7055558',
            license: 'CC BY 4.0',
            licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
        },
        museumUrl: 'https://tankmuseum.org/tank-nuts/tank-collection/m26-pershing',
    },
    panzer4: {
        id: 'panzer4',
        name: vehicles.panzer4.name,
        english: 'GERMANY · MEDIUM TANK · PANZER IV',
        faction: vehicles.panzer4.faction,
        role: vehicles.panzer4.role,
        armor: vehicles.panzer4.armor,
        mobility: vehicles.panzer4.mobility,
        engineTone: vehicles.panzer4.engineTone,
        gun: '75 mm KwK 40 L/48',
        dimensions: '长 6.2 m · 宽 2.7 m · 高 2.4 m',
        note: '长身管主炮带制退器，炮塔与车体挂有附加裙板，每侧八只小型负重轮。',
        credit: {
            author: 'Greg McKechnie',
            title: 'Panzer IV',
            url: 'https://sketchfab.com/3d-models/panzer-iv-098195c920b645e3af7ae7a744caeda2',
            license: 'CC BY 4.0',
            licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
        },
        museumUrl: 'https://tankmuseum.org/tank-nuts/tank-collection/panzer-iv/',
        archive: {
            file: 'iwm-b6344.webp',
            caption: '诺曼底 · 1944 年 7 月 3 日。英军第 27 装甲旅维修场内的四号坦克。J. Mapham 摄，帝国战争博物馆 B 6344，英国政府公版照片。',
            url: 'https://www.iwm.org.uk/collections/item/object/205126441',
        },
    },
    tiger1: {
        id: 'tiger1',
        name: vehicles.tiger1.name,
        english: 'GERMANY · HEAVY TANK · TIGER I',
        faction: vehicles.tiger1.faction,
        role: vehicles.tiger1.role,
        armor: vehicles.tiger1.armor,
        mobility: vehicles.tiger1.mobility,
        engineTone: vehicles.tiger1.engineTone,
        gun: '88 mm KwK 36 L/56',
        dimensions: '长 7.9 m · 宽 3.4 m · 高 2.8 m',
        note: '垂直方正的厚重车体、交错排列的负重轮组与 88 毫米主炮，正面装甲耐受多轮命中。',
        credit: {
            author: 'drcrazzie',
            title: 'German Armoured Division WWII Tiger Tank',
            url: 'https://sketchfab.com/3d-models/german-armoured-division-wwii-tiger-tank-a982b6e03db143a8aa299f59e30b0d1a',
            license: 'CC BY 4.0',
            licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
        },
        museumUrl: 'https://tankmuseum.org/tank-nuts/tank-collection/tiger-i',
    },
    tiger2: {
        id: 'tiger2',
        name: vehicles.tiger2.name,
        english: 'GERMANY · HEAVY TANK · TIGER II',
        faction: vehicles.tiger2.faction,
        role: vehicles.tiger2.role,
        armor: vehicles.tiger2.armor,
        mobility: vehicles.tiger2.mobility,
        engineTone: vehicles.tiger2.engineTone,
        gun: '88 mm KwK 43 L/71',
        dimensions: '长 8.6 m · 宽 3.3 m · 高 2.7 m',
        note: '大倾角首上装甲与超长 71 倍径 88 毫米主炮，拥有全车库最高的五格装甲防护。',
        credit: {
            author: 'panzer（maximus0075550）',
            title: 'Tank Tiger 2',
            url: 'https://sketchfab.com/3d-models/tank-tiger-2-f23650309a294143a7811737ca314219',
            license: 'CC BY 4.0',
            licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
        },
        museumUrl: 'https://tankmuseum.org/tank-nuts/tank-collection/tiger-ii',
    },
    t34: {
        id: 't34',
        name: vehicles.t34.name,
        english: 'SOVIET UNION · MEDIUM TANK · T-34-85',
        faction: vehicles.t34.faction,
        role: vehicles.t34.role,
        armor: vehicles.t34.armor,
        mobility: vehicles.t34.mobility,
        engineTone: vehicles.t34.engineTone,
        gun: '85 mm ZiS-S-53',
        dimensions: '长 6.10 m · 宽 2.88 m · 高 2.45 m',
        note: '倾斜首上装甲配五对大直径扭杆负重轮，三座炮塔装下 85 毫米长身管，是苏军战时产量最大的坦克。',
        credit: {
            author: 'Federico Oviedo',
            title: 'T-34-85 Soviet Tank',
            url: 'https://sketchfab.com/3d-models/t-34-85-soviet-tank-58d1ec1a786f4065a504da5ccf6fc7b5',
            license: 'CC BY 4.0',
            licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
        },
        museumUrl: 'https://tankmuseum.org/tank-nuts/tank-collection/t-34-85',
    },
    kv1: {
        id: 'kv1',
        name: vehicles.kv1.name,
        english: 'SOVIET UNION · HEAVY TANK · KV-1E',
        faction: vehicles.kv1.faction,
        role: vehicles.kv1.role,
        armor: vehicles.kv1.armor,
        mobility: vehicles.kv1.mobility,
        engineTone: vehicles.kv1.engineTone,
        gun: '76.2 mm F-32',
        dimensions: '长 6.75 m · 宽 3.32 m · 高 2.71 m',
        note: '厚重的铸造车体换装焊接式炮塔，76 毫米短管炮配大倾角首上装甲，冲锋时正面几乎无法被击穿。',
        credit: {
            author: 'Artieee',
            title: 'KV1-E WW2 Tank',
            url: 'https://sketchfab.com/3d-models/kv1-e-ww2-tank-a23d2ed121da474cb01dda6512c2fa9f',
            license: 'CC BY 4.0',
            licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
        },
        museumUrl: 'https://www.panssarimuseo.fi/',
        museumLabel: '帕罗拉装甲博物馆 ↗',
    },
    kv2: {
        id: 'kv2',
        name: vehicles.kv2.name,
        english: 'SOVIET UNION · HEAVY TANK · KV-2',
        faction: vehicles.kv2.faction,
        role: vehicles.kv2.role,
        armor: vehicles.kv2.armor,
        mobility: vehicles.kv2.mobility,
        engineTone: vehicles.kv2.engineTone,
        gun: '152 mm M-10T 榴弹炮',
        dimensions: '长 6.67 m · 宽 3.35 m · 高 3.25 m',
        note: '箱形巨炮塔里架着 152 毫米榴弹炮，炮塔重逾十二吨，只能在平地回转，颠簸路面几近无用武之地。',
        credit: {
            author: 'Comrade1280',
            title: 'KV-2 Heavy Tank 1940',
            url: 'https://sketchfab.com/3d-models/kv-2-heavy-tank-1940-ba8b84d78c0a42038cf2eaa4210ef296',
            license: 'CC BY 4.0',
            licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
        },
        museumUrl: 'http://cmaf.ru/',
        museumLabel: '中央武装力量博物馆 ↗',
    },
    m1542: {
        id: 'm1542',
        name: vehicles.m1542.name,
        english: 'ITALY · MEDIUM TANK · M15/42',
        faction: vehicles.m1542.faction,
        role: vehicles.m1542.role,
        armor: vehicles.m1542.armor,
        mobility: vehicles.m1542.mobility,
        engineTone: vehicles.m1542.engineTone,
        gun: '47/40 BQF',
        dimensions: '长 4.92 m · 宽 2.20 m · 高 2.40 m',
        note: '小炮塔、高车身配宽履带的意大利中型车，47 毫米短管炮与 50 毫米装甲，是意军在北非和东线常见的座车。',
        credit: {
            author: 'jpo1703',
            title: 'Italian M15/42 WW2 Tank',
            url: 'https://sketchfab.com/3d-models/italian-m1542-ww2-tank-fd4196a368d949e58abfc44251f39654',
            license: 'CC BY 4.0',
            licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
        },
        museumUrl: 'https://www.museostorico.com/en/halls/vehicle-park/',
        museumLabel: '意大利陆军博物馆 ↗',
    },
});

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function clampAim(yawDeg, pitchDeg, limits = TURRET_LIMITS) {
    return {
        yawDeg: clamp(Number(yawDeg) || 0, limits.yawMin, limits.yawMax),
        pitchDeg: clamp(Number(pitchDeg) || 0, limits.pitchMin, limits.pitchMax),
    };
}

export function computeTankView(id, lensKey = 'threeQuarter', aspect = 16 / 9) {
    const spec = vehicles[id];
    if (!spec) throw new RangeError('Unknown tank: ' + id);
    const frontTip = spec.mount + spec.tipX;
    const rearTip = -spec.halfLength;
    const midX = (frontTip + rearTip) * 0.5;
    const overallLength = frontTip - rearTip;
    const midY = spec.top * 0.48;
    const fit = Math.max(1.0, 1.48 / Math.max(0.5, aspect));

    let target;
    let delta;
    switch (lensKey) {
        case 'front':
            target = [spec.halfLength * 0.15, spec.upperHull * 0.72, 0];
            delta = [Math.max(frontTip + 3.6, overallLength * 1.05), spec.top * 0.36, 0];
            break;
        case 'side':
            target = [midX, midY, 0];
            delta = [0, spec.top * 0.14, overallLength * 1.18];
            break;
        case 'rear':
            target = [-spec.halfLength * 0.25, spec.upperHull * 0.78, 0];
            delta = [-overallLength * 0.82, spec.top * 0.88, -overallLength * 0.72];
            break;
        case 'top':
            target = [midX, spec.upperHull * 0.5, 0];
            delta = [0.001, overallLength * 1.32, 0.001];
            break;
        case 'turret':
            target = [spec.mount + spec.pivotX * 0.85, spec.pivotZ, 0];
            delta = [spec.halfLength * 1.15, spec.top * 0.58, spec.halfWidth * 2.35];
            break;
        case 'tracks':
            target = [0.15, 0.58, spec.halfWidth * 0.78];
            delta = [spec.halfLength * 0.92, 0.52, spec.halfWidth * 2.25];
            break;
        case 'underbody':
            target = [0, 0.55, 0];
            delta = [overallLength * 0.62, -spec.top * 0.82, overallLength * 0.76];
            break;
        case 'threeQuarter':
        default:
            target = [midX * 0.72, midY, 0];
            delta = [overallLength * 0.86, spec.top * 0.92, overallLength * 0.92];
            break;
    }

    const eye = target.map((v, i) => v + delta[i] * fit);
    return {
        target,
        eye,
        minDistance: 2.2,
        maxDistance: Math.max(22, overallLength * 3.2),
        showGround: lensKey !== 'underbody',
        lowerFill: lensKey === 'underbody',
    };
}

export function computeMuzzleWorld(id, yawRad = 0, pitchRad = 0) {
    const spec = vehicles[id];
    if (!spec) throw new RangeError('Unknown tank: ' + id);
    const c = Math.cos(pitchRad);
    const s = Math.sin(pitchRad);
    const reach = spec.tipX - spec.pivotX;
    const rise = spec.tipZ - spec.pivotZ;
    const radius = spec.pivotX + reach * c - rise * s;
    return {
        origin: [
            spec.mount + Math.cos(yawRad) * radius - Math.sin(yawRad) * (spec.tipSide ?? 0),
            spec.pivotZ + reach * s + rise * c,
            Math.sin(yawRad) * radius + Math.cos(yawRad) * (spec.tipSide ?? 0),
        ],
        dir: [
            Math.cos(yawRad) * c,
            s,
            Math.sin(yawRad) * c,
        ],
    };
}

export function recoilKick(age) {
    if (age < 0) return 0;
    return Math.min(1, age / 0.042) * Math.exp(-Math.max(0, age - 0.06) * 3.8);
}

export function hullRock(age, yawRad = 0, heavy = false) {
    if (age < 0 || age >= 1.65) return {z: 0, x: 0, squat: 0, impulse: 0};
    const scale = heavy ? 1.25 : 1.0;
    const impulse = (1 - Math.exp(-age * 46)) * Math.exp(-age * 3.1) * (0.42 + 0.72 * Math.cos(age * 11.2 - 0.55));
    return {
        z: 0.088 * scale * impulse * Math.cos(yawRad),
        x: -0.074 * scale * impulse * Math.sin(yawRad),
        squat: -0.052 * scale * Math.max(0, impulse),
        impulse,
    };
}

export function hullRecoilShift(age, yawRad = 0, heavy = false) {
    if (age < 0 || age >= 1.35) return {x: 0, z: 0, trackShift: 0};
    const scale = heavy ? 1.28 : 1.0;
    const env = (1 - Math.exp(-age * 38)) * Math.exp(-age * 3.3);
    const x = -0.24 * scale * env * Math.cos(yawRad);
    const z = -0.085 * scale * env * Math.sin(yawRad);
    return {x, z, trackShift: x};
}
