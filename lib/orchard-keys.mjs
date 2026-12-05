// Keyboard bindings for the orchard battle page. Escape is deliberately absent: the browser
// keeps it for releasing the pointer lock, and the page never binds it to a game action.
export const driveKeys=Object.freeze({
    KeyW:'up',ArrowUp:'up',KeyA:'left',ArrowLeft:'left',
    KeyS:'down',ArrowDown:'down',KeyD:'right',ArrowRight:'right',Space:'fire'
});
export const shortcuts=Object.freeze({
    KeyV:'camera',KeyZ:'zoom',KeyM:'minimap',KeyR:'reload',
    KeyQ:'turret-left',KeyE:'turret-right',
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
        {keys:'R',label:'提前补弹'}
    ]},
    {group:'视角与界面',items:[
        {keys:'V',label:'切换跟车 / 炮塔视角'},
        {keys:'Z',label:'远望拉近'},
        {keys:'M',label:'放大 / 还原小地图'},
        {keys:'L',label:'开关鼠标环视'},
        {keys:'F',label:'切换全屏'},
        {keys:'H',label:'显示 / 隐藏本表'}
    ]},
    {group:'对局',items:[
        {keys:'P',label:'暂停 / 继续'},
        {keys:'Esc',label:'只释放鼠标，不绑定其他功能'}
    ]}
]);
