# 二战舰队 · 诺曼底果园

1944 年夏诺曼底：果园路口的 54 秒坦克遭遇沙盘、六款参战坦克装甲展览，以及可切换战场的坦克对战。

[English](README.md) | **中文**

仓库：<https://github.com/animagus32/ww2-fleet-orchard> ·
在线站点：<https://animagus32.github.io/ww2-fleet-orchard/>

二战舰队 · 诺曼底果园 是「二战舰队」项目的独立子仓库，与其他场景共用同一套浏览器内核（见 [ww2-fleet-core](https://github.com/animagus32/ww2-fleet-core)）。

## 页面

| 页面 | 内容 |
| --- | --- |
| [果园路口 · 坦克遭遇战](bocage.html) | 八辆坦克沿双路推进 · 54 秒交锋 |
| [果园防线 · 坦克对战](tank-battle.html) | 编组阵营与坦克，2 对 2 对战 |
| [果园装甲 · 坦克展览](tank-exhibit.html) | 参战坦克、炮塔、履带与主炮试射 |

## 本地运行

需要 Python 3.13、`make` 和支持 WebGL 2 与 JSON 模块导入的现代浏览器。前端使用原生 HTML、CSS 和 JavaScript 模块，无需前端构建。

```sh
make setup
make run
```

浏览器打开 <http://127.0.0.1:8023/>。服务仅监听本机；如需更换端口，运行 `make run PORT=8024`。

本仓库不提供大模型决策接口；页面只依赖本机静态服务。

## 离线展品

离线展品把页面、模型、贴图与音频打包进单个 HTML，用浏览器直接打开即可查看。本仓库的离线展品：`bocage.html`、`tank-battle.html`、`tank-exhibit.html`。

```sh
bocage-exhibit: ## 导出诺曼底坦克沙盘与对战
	$(PYTHON) tools/export_bocage.py
```

每个展品同时作为 GitHub Release 附件分发。Blender 工程不随 Release 分发；重建命令见 [tools/blender/](tools/blender/) 下各展品的建模说明。

## 开发与建模

```sh
make check
```

该命令运行 Python 和 Node.js 测试，并检查 Git 差异中的空白符问题。

- 页面逻辑、展览与回放、WebGL 场景和中英文界面。[lib/](lib/)
- 网页读取的 GLB 模型、贴图、音频和第三方运行库。[runtime/](runtime/)
- 离线导出脚本、Blender 重建源码和建模说明。[tools/](tools/)
- Node 对战、场景与回放测试，Python 服务与导出校验。[tests/](tests/)

建模说明记录史料依据、复原取舍和重建命令。原生 Blender 工程（`.blend`）体积较大，不随仓库发布；按各目录的建模说明可从源码重建。运行网页和导出离线展品使用 `runtime/` 内的资产。

## 建模说明

| 文档 | English | 中文 |
| --- | --- | --- |
| 诺曼底果园 · 坦克与场景建模说明 | [English](tools/blender/bocage/README.md) | [中文](tools/blender/bocage/README.zh-CN.md) |
| Sketchfab 坦克参考模型与许可 | [English](参考模型/Sketchfab-坦克/README.md) | [中文](参考模型/Sketchfab-坦克/README.zh-CN.md) |


## 内核快照

本仓库携带 [ww2-fleet-core](https://github.com/animagus32/ww2-fleet-core) 的内核快照：5353439bc005fa07d412c99ae475a2f31cc926d4。内核文件按**相同相对路径**存放，因此模块引用与资源清单无需改写。

- 快照清单：[vendor/core-manifest.json](vendor/core-manifest.json)（逐文件 sha256）
- 共享海面贴图：`runtime/fleet/`；第三方运行库与其许可证：`runtime/vendor/`

修改内核请在项目工作区完成，再由发布脚本重新物化本仓库；不要单独改动快照文件。

## 史料、署名与许可

展览页面与对应的 Blender 建模文档列出照片、模型和参考资料的来源。复用第三方资产时，请遵循对应作品的许可与署名要求。本仓库的原创代码采用 MIT 许可，见 [LICENSE](LICENSE)；第三方素材按其原许可提供。

- 浏览器运行库的许可随库文件提供。[Three.js](runtime/vendor/three.LICENSE) · [meshoptimizer](runtime/vendor/meshoptimizer.LICENSE) · [Yuka](runtime/vendor/yuka.LICENSE)
- 参考模型署名与下载来源：[参考模型/](参考模型/)。
