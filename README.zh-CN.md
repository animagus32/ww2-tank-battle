# 二战坦克大战 · 诺曼底果园

1944 年夏诺曼底：浏览器即玩的 3D 坦克对战（美/德/苏/意 4 阵营 10 款坦克、2 张可切换战场、实车引擎 Web Audio 实时合成）、10 车三维装甲展览与 54 秒果园遭遇沙盘。

[English](README.md) | **中文**

[![在线体验](https://img.shields.io/badge/立即开玩-在线版-2ea44f?style=for-the-badge)](https://animagus32.github.io/ww2-tank-battle/tank-battle.html) [![离线单文件](https://img.shields.io/badge/下载-单文件离线版-1f6feb?style=for-the-badge)](https://github.com/animagus32/ww2-tank-battle/releases/latest) [![MIT 许可](https://img.shields.io/badge/License-MIT-blue?style=for-the-badge)](LICENSE)

[![二战坦克大战 · 诺曼底果园](docs/media/tank-battle.gif)](https://animagus32.github.io/ww2-tank-battle/tank-battle.html)

二战坦克大战 · 诺曼底果园 是 [二战舰队与陆战](https://github.com/animagus32/ww2-fleet-core) 系列的独立场景仓库，共用同一套浏览器内核与多语言运行时，可单独克隆、运行与导出。

## 核心亮点

- 美/德/苏/意 4 阵营 10 款实装坦克（谢尔曼、霞飞、潘兴、四号、虎 I、虎王、T-34-85、KV-1E、KV-2、M15/42），支持 1v1–6v6 自由编组与小镇/铁路站场双地图
- 10 款坦克独立 Web Audio 引擎合成（星型九缸、V8、迈巴赫 V12、V-2 柴油敲击）、电动/液压炮塔转向音与按口径缩放的炮声及后坐力
- 支持分部位装甲厚度与倾角跳弹判定、履带/动力/炮塔模块损伤与弹药架殉爆
- Meshopt + EXT_texture_webp 按需分包加载（首屏仅 ~5 MB），并提供单文件离线 HTML 发行版
- 零前端构建：原生 HTML、CSS、ES Module、WebGL 2 与可重建 Blender 资产

## 在线试玩与浏览

| 页面 | 内容 |
| --- | --- |
| [**果园路口 · 坦克遭遇战**](https://animagus32.github.io/ww2-tank-battle/bocage.html) | 八辆坦克沿双路推进 · 54 秒交锋 |
| [**果园防线 · 坦克对战**](https://animagus32.github.io/ww2-tank-battle/tank-battle.html) | 美/德/苏/意 10 款坦克 1v1–6v6 对战，2 张可切换战场 |
| [**果园装甲 · 坦克展览**](https://animagus32.github.io/ww2-tank-battle/tank-exhibit.html) | 十款参战坦克、炮塔、履带与主炮试射 |

## 本地运行

需要 Python 3.13、`make` 和支持 WebGL 2 与 JSON 模块导入的现代浏览器。前端使用原生 HTML、CSS 和 JavaScript 模块，无需前端构建。

```sh
make setup
make run
```

浏览器打开 <http://127.0.0.1:8023/>。服务仅监听本机；如需更换端口，运行 `make run PORT=8024`。

本仓库不提供大模型决策接口；页面只依赖本机静态服务。

## 离线展品

离线展品将页面、三维模型、贴图与音频打包进单个 HTML 文件，断网双击即可运行：`bocage.html`、`tank-battle.html`、`tank-exhibit.html`。

```sh
make bocage-exhibit
```

也可以直接在 [GitHub Releases](https://github.com/animagus32/ww2-tank-battle/releases/latest) 下载打包好的单文件。Blender 原生工程不随 Release 分发，重建命令见 [tools/blender/](tools/blender/) 下的建模说明。

## 开发与建模

```sh
make check
```

该命令运行 Python 和 Node.js 测试，并检查 Git 差异中的空白符问题。

- 页面逻辑、展览与回放、WebGL 场景和中英文界面：[lib/](lib/)
- 网页读取的 GLB 模型、贴图、音频和第三方运行库：[runtime/](runtime/)
- 离线导出脚本、Blender 重建源码和建模说明：[tools/](tools/)
- Node 对战、场景与回放测试，Python 服务与导出校验：[tests/](tests/)

建模说明记录史料依据、复原取舍和重建命令。原生 Blender 工程（`.blend`）体积较大，不随仓库发布；按各目录的建模说明可从源码重建。运行网页和导出离线展品使用 `runtime/` 内的资产。

## 建模说明

| 文档 | English | 中文 |
| --- | --- | --- |
| 诺曼底果园 · 坦克与场景建模说明 | [English](tools/blender/bocage/README.md) | [中文](tools/blender/bocage/README.zh-CN.md) |
| Sketchfab 坦克参考模型与许可 | [English](参考模型/Sketchfab-坦克/README.md) | [中文](参考模型/Sketchfab-坦克/README.zh-CN.md) |


## 内核快照

本仓库携带 [ww2-fleet-core](https://github.com/animagus32/ww2-fleet-core) 的内核快照：`793607cd2a311fd0e227450932b683f72175bae4`。内核文件按**相同相对路径**存放，因此模块引用与资源清单无需改写。

- 快照清单：[vendor/core-manifest.json](vendor/core-manifest.json)（逐文件 sha256）
- 共享海面贴图：`runtime/fleet/`；第三方运行库与其许可证：`runtime/vendor/`

修改内核请在单体工作区完成，再由发布脚本重新物化本仓库；不要单独改动快照文件。

## 系列其他场景

| 仓库 | 内容 | 在线站点 |
| --- | --- | --- |
| [ww2-fleet-core](https://github.com/animagus32/ww2-fleet-core) | 二战舰船与陆战展览共用的浏览器内核：i18n、Three.js 运行时、模型与海面加载、音效与放映工具、共享海面贴图与建模方法。 | [在线体验](https://animagus32.github.io/ww2-fleet-core/) |
| [ww2-fleet-midway](https://github.com/animagus32/ww2-fleet-midway) | 1942 年 6 月中途岛：赤城号与约克城号三维展览、舰载机与甲板作业展示，以及可回放的单人舰队对决。 | [在线体验](https://animagus32.github.io/ww2-fleet-midway/) |
| [ww2-fleet-denmark](https://github.com/animagus32/ww2-fleet-denmark) | 1941 年 5 月 24 日丹麦海峡：胡德、威尔士亲王、欧根亲王与俾斯麦的模型展览，以及按时间轴播放的交战回放。 | [在线体验](https://animagus32.github.io/ww2-fleet-denmark/) |
| [ww2-fleet-yamato](https://github.com/animagus32/ww2-fleet-yamato) | 1945 年 4 月最终型的大和号：舰桥、前甲板、舰艉与水线近景，与榛名号同尺度并航对照，以及两份来源模型合建的版本。 | [在线体验](https://animagus32.github.io/ww2-fleet-yamato/) |

## 史料、署名与许可

展览页面与对应的 Blender 建模文档列出照片、模型和参考资料的来源。复用第三方资产时，请遵循对应作品的许可与署名要求。本仓库的原创代码采用 MIT 许可，见 [LICENSE](LICENSE)；第三方素材按其原许可提供。

- 浏览器运行库的许可随库文件提供：[Three.js](runtime/vendor/three.LICENSE) · [meshoptimizer](runtime/vendor/meshoptimizer.LICENSE) · [Yuka](runtime/vendor/yuka.LICENSE)
- 参考模型署名与下载来源：[参考模型/](参考模型/)。
