import {messages} from './en.mjs';

// Some existing renderers assemble labels from live state (ship names, clocks and counts).
// Match the whole message so English can move its arguments without changing the simulation.
const formats = {
    '从{ship}起飞，离舰后飞往布阵时指定的位置。': 'Launching from {ship}, then flying to the assigned position.',
    '已对正{ship}的航向，正在从舰尾下降，准备接地。': 'Lined up with {ship} and descending astern for touchdown.',
    '正在返回{ship}补充弹药。': 'Returning to {ship} to rearm.',
    '补弹还需 {n} 秒。': 'Rearming in {n} s.',
    '{entry}。拖动飞机可改变它的集合点。': '{entry}. Drag the aircraft to change its rendezvous point.',
    '后方有敌机咬尾，正在俯冲转弯脱离。': 'An enemy aircraft is on our tail. Breaking away in a diving turn.',
    '后方有敌机咬尾，正在侧倾急转脱离。': 'An enemy aircraft is on our tail. Breaking away in a sharp bank.',
    '{ships} 点甲板上的飞机即可放飞并跟拍。': '{ships} Select an aircraft on deck to launch and follow it.',
    '{description} 点击炮位可开炮。': '{description} Select a gun mount to see it fire.',
    '{description} 点击螺旋桨可暂停。': '{description} Select the propeller to pause it.',
    '{description} 点击螺旋桨可继续转动。': '{description} Select the propeller to spin it again.',
    '时间到。{scores}': 'Time expired. {scores}',
    '旗舰决胜。{scores}': 'Flagship result. {scores}',
    '近看{ship}模型 ↗': 'Inspect {ship} ↗',
    '切换回放速度，当前 {n} 倍': 'Change replay speed, currently {n}×',
    '{description}，点击主炮塔或炮管可发射': '{description}. Select a main turret or barrel to fire.',
    '我方胜利 · 敌方 {n} 辆战车已全歼': 'Victory · All {n} enemy tanks destroyed',
    '我方战败 · 我方 {n} 辆战车已全损': 'Defeat · All {n} allied tanks lost',
    '敌方 {n} 辆战车已全歼': 'All {n} enemy tanks destroyed',
    '我方 {n} 辆战车已全损': 'All {n} allied tanks lost',
    '积分 {a} 比 {b}': 'Points {a} : {b}',
    '正在下载{part}…': 'Downloading {part}…',
    '正在解析{part}…': 'Parsing {part}…',
    '已下载 {a} / {b} MB': 'Downloaded {a} / {b} MB',
    '已解码 {n}/{m} 张贴图': 'Decoded {n}/{m} textures',
    '待 {n}': 'pending {n}',
    '无法行驶 {n}s': 'cannot move, {n}s',
};

const labels = {
    '资源 {used}/{max}': 'Budget {used}/{max}',
    '车辆 {used}/{max}': 'Vehicles {used}/{max}',
    '可用 {n}': '{n} available',
    '{n} 资源点': '{n} roster points',
    '正/侧/后装甲 {plates}': 'Front/side/rear armor {plates}',
    '前进/倒车 {speed} km/h': 'Forward/reverse {speed} km/h',
    '提至九成极速 {n} s': 'Time to 90% speed {n} s',
    '装填 {n} s': 'Reload {n} s',
    '换匣 {n} s': 'Magazine reload {n} s',
    '装填 {n} 秒': 'Reloading {n} s',
    '换匣 {n} 秒': 'Changing magazine {n} s',
    '侧面击穿伤害 {n}': 'Side-hit damage {n}',
    '敌车击毁 +{n}': 'Enemy destroyed +{n}',
    '车轮受损 {n}s': 'Wheel damage {n}s',
    '剩余波次 {n}': 'Waves remaining {n}',

    '护航 {n}': 'Escort {n}',
    '{n} 号机': 'Aircraft {n}',
    '{plane} {n} 号机': '{plane} {n}',
    '第 {n} 架离舰': 'Launch number {n}',
    '甲板上 {n} 架': 'Aircraft on deck: {n}',
    '机枪 {amount} 次扫射': 'Gun bursts: {amount}',
    '{weapon} {amount} 枚': '{weapon}: {amount}',
    '耐久 {n}%': 'Integrity {n}%',
    '{n} 座炮位齐射': '{n} mounts firing together',
    '{unit}（{mount}）': '{unit} ({mount})',
    '机动 {n}%': 'Mobility {n}%',
    '{ship} {n}%': '{ship} {n}%',
    '{ship}避开鱼雷': '{ship} evaded a torpedo',
    '{ship}首架飞机离舰': 'First aircraft away from {ship}',
    '{unit}完成补弹': '{unit} finished rearming',
    '{unit}首次受损': '{unit} took its first damage',
    '{ship}被舰炮击中': '{ship} hit by shellfire',
    '{ship}遭到航空轰炸': '{ship} hit by an aerial bomb',
    '{ship}被航空鱼雷击中': '{ship} hit by an aerial torpedo',
    '{ship}遭到飞机扫射': '{ship} strafed by aircraft',
    '{unit}开始坠落': '{unit} starts falling',
    '{ship}开始下沉': '{ship} begins to sink',
    '{ship}耐久降至一半': '{ship} fell to half integrity',
    '{ship}反超': '{ship} takes the lead',
    '{ship}告急': '{ship} at critical integrity',
    '损失 {n} 艘舰船': 'Ships lost: {n}',
    '{n} 架飞机': 'Aircraft: {n}',
    '领先易手 {n} 次': 'Lead changes: {n}',
    '{unit}退场': '{unit} is out of play',
    '{fleet}获胜': '{fleet} wins',
    '{unit}已开炮': '{unit} fired',
    '{unit}已启动': '{unit} started',
    '上次 {angle}°': 'Previous {angle}°',
    '本次 {angle}°': 'Current {angle}°',
    '中心落距 {n} 个舰长': 'Mean splash distance: {n} ship lengths',
    '{n} 格装甲': '{n} armor points',
    '装甲 {n}': 'Armor {n}',
    '长 {n} m': '{n} m L',
    '宽 {n} m': '{n} m W',
    '高 {n} m': '{n} m H',
    '原模型来源 ({license}) ↗': 'Model source ({license}) ↗',
    '补弹 {n} 秒': 'Reloading {n} s',
    '冷却 {n} 秒': 'Cooldown {n} s',
    '{n} 秒': '{n} s',
    '第 {n} 波': 'Wave {n}',
    '{location} −{n} 格': '{location} −{n} HP',
    '跳弹 {n}°': 'Ricochet {n}°',
    '履带受损 {n}s': 'Tracks {n}s',
    '动力受损 {n}s': 'Engine {n}s',
    '炮塔受震 {n}s': 'Turret {n}s',
    '击毁 +{n}': 'Destroyed +{n}',
    '砖墙 +{n}': 'Brick +{n}',
    '穿透 −{n}': 'Pen −{n}',
    '+ {tank}': '+ {tank}',
    '我方 {n} 辆': 'Allies ({n})',
    '敌方 {n} 辆': 'Enemies ({n})',
    '{n} 分': '{n} pts',
};

function compile(formats) {
    return Object.entries(formats).map(([source, output]) => {
        const pattern = source.split(/(\{\w+\})/).map(part => {
            if (part === '{n}') return '(?<n>\\d+(?:\\.\\d+)?)';
            if (part.startsWith('{')) return '(?<' + part.slice(1, -1) + '>.+?)';
            return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        }).join('');
        return [new RegExp('^' + pattern + '$'), output];
    });
}
const sentences = compile(formats);
const fields = compile(labels);
const cache = new Map();

function matchFormat(source, rules) {
    for (const [pattern, output] of rules) {
        const match = pattern.exec(source);
        if (match) return output.replace(/\{(\w+)\}/g, (_, key) => english(match.groups[key]));
    }
}

function lookup(source) {
    if (Object.hasOwn(messages, source)) return messages[source];
    const sentence = matchFormat(source, sentences);
    if (sentence !== undefined) return sentence;
    // A photo caption or model hint can join two catalog entries without a space.
    const stop = source.indexOf('。');
    if (stop > 0 && stop < source.length - 1) {
        const heading = source.slice(0, stop);
        const first = messages[heading + '。'] ?? (messages[heading] && messages[heading] + '.');
        if (first) return first + ' ' + english(source.slice(stop + 1));
    }
    for (const [delimiter, joiner] of [['　', ' · '], ['，', ', '], [' / ', ' / '], [' · ', ' · ']]) {
        if (source.includes(delimiter)) return source.split(delimiter).map(english).join(joiner);
    }
    const label = matchFormat(source, fields);
    if (label !== undefined) return label;
    return source;
}

export function english(value) {
    if (!/\p{Script=Han}/u.test(value)) return value;
    if (!cache.has(value)) {
        if (cache.size >= 2048) cache.clear();
        cache.set(value, value.replace(/^(\s*)([\s\S]*?)(\s*)$/, (_, before, source, after) =>
            before + lookup(source) + after));
    }
    return cache.get(value);
}

export function displayText(source) {
    return document.documentElement.lang === 'en' ? english(source) : source;
}
