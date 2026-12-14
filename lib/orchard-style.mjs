// 战场外观开关。
// 默认是手绘背景美术风格；网址加 ?look=real 回到写实外观，作为不显示在界面上的备份。
// 只影响 tank-battle.html 的环境着色：坦克材质不经过这里。

// 纯函数：给一段查询串，返回外观名。测试直接调用它，不需要浏览器环境。
export function lookFromSearch(search){
    const value=new URLSearchParams(search??'').get('look');
    return value==='real'?'real':'paint';
}

export const LOOK=typeof location==='object'&&location?lookFromSearch(location.search):'paint';
export const PAINT=LOOK==='paint';
