// Keyboard bindings for the orchard battle page. Escape is deliberately absent: the browser
// keeps it for releasing the pointer lock, and the page never binds it to a game action.
export const driveKeys=Object.freeze({
    KeyW:'up',ArrowUp:'up',KeyA:'left',ArrowLeft:'left',
    KeyS:'down',ArrowDown:'down',KeyD:'right',ArrowRight:'right',Space:'fire'
});
export const shortcuts=Object.freeze({
    KeyC:'command',KeyV:'camera',KeyM:'minimap',KeyR:'reload',KeyG:'revive',
    KeyQ:'turret-left',KeyE:'turret-right',
    Digit1:'skill-smoke',Digit3:'skill-repair',
    KeyP:'pause',KeyF:'fullscreen',KeyL:'mouse-look',KeyH:'help'
});
export const shortcutFor=code=>Object.hasOwn(shortcuts,code)?shortcuts[code]:null;
export const driveFor=code=>Object.hasOwn(driveKeys,code)?driveKeys[code]:null;

export const shortcutHelp=Object.freeze([
    {group:'驾驶',items:[
        {keys:'W / S',label:'前进 / 倒车'},
        {keys:'A / D',label:'转向车体'},
        {keys:'Q / E',label:'转动炮塔'},
        {keys:'拖动画面',label:'转动炮塔'},
        {keys:'左键 / 空格',label:'开火'},
        {keys:'R',label:'机炮提前换匣'}
    ]},
    {group:'视角与界面',items:[
        {keys:'C',label:'切换战术指挥与驾驶'},
        {keys:'V',label:'跟车 → 炮塔 → 瞄准镜 → 跟车'},
        {keys:'滚轮',label:'切换瞄准镜倍率'},
        {keys:'M',label:'放大 / 还原小地图'},
        {keys:'L',label:'开关鼠标环视'},
        {keys:'F',label:'切换全屏'},
        {keys:'H',label:'显示 / 隐藏本表'}
    ]},
    {group:'指挥官技能',items:[
        {keys:'1',label:'投放烟幕'},
        {keys:'3',label:'紧急抢修'}
    ]},
    {group:'对局',items:[
        {keys:'G',label:'分波模式默认复活车辆'},
        {keys:'P',label:'暂停 / 继续'},
        {keys:'Esc',label:'只释放鼠标，不绑定其他功能'}
    ]}
]);
