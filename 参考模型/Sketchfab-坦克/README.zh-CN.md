# 果园战场的 Sketchfab 坦克参考模型

[English](README.md) | **中文**

下表记录九款对战车型的外观参考。请从各作品页下载官方 GLB，按表中名称保存到本地 `参考模型/Sketchfab-坦克/`。在 Blender 中选择「文件 → 导入 → glTF 2.0」即可查看。

| 车型与本地文件 | 原作品与作者 | Sketchfab 标注的三角面数 | 下载版本 |
| --- | --- | ---: | --- |
| 虎 II（虎王）（`tiger-ii.glb`） | [Tank Tiger 2](https://sketchfab.com/3d-models/tank-tiger-2-f23650309a294143a7811737ca314219) · panzer（maximus0075550） | 462,437 | 2K 贴图 |
| M4 谢尔曼（`m4-sherman.glb`） | [Low Poly M4 Early](https://sketchfab.com/3d-models/low-poly-m4-early-19f4f2295b6044c88a716ca371f3e502) · Dezryelle | 30,043 | 小舱盖焊接车体，无贴图，适合对照外形与悬挂 |
| M24 霞飞（`m24-chaffee.glb`） | [M24 Chaffee](https://sketchfab.com/3d-models/m24-chaffee-4f5e64590a514da2a6736fcac5c954e9) · buffinbag | 79,129 | 4K 贴图 |
| 四号坦克（`panzer-iv.glb`） | [Panzer IV](https://sketchfab.com/3d-models/panzer-iv-098195c920b645e3af7ae7a744caeda2) · Greg McKechnie | 244,077 | 4K 贴图，作者按车型命名 |
| 虎 I（`tiger-i.glb`） | [German Armoured Division WWII Tiger Tank](https://sketchfab.com/3d-models/german-armoured-division-wwii-tiger-tank-a982b6e03db143a8aa299f59e30b0d1a) · drcrazrie | 139,453 | 4K 贴图 |
| T-34-85（`t-34-85.glb`） | [T-34-85 Soviet Tank](https://sketchfab.com/3d-models/t-34-85-soviet-tank-58d1ec1a786f4065a504da5ccf6fc7b5) · Federico Oviedo | 610,094 | 作者自述 Blender + Substance Painter 自制作品，4K 贴图 |
| KV-1E（`kv-1-e.glb`） | [KV1-E WW2 Tank](https://sketchfab.com/3d-models/kv1-e-ww2-tank-a23d2ed121da474cb01dda6512c2fa9f) · Artieee | 173,719 | 3K 贴图 |
| M15/42（`m15-42.glb`） | [Italian M15/42 WW2 Tank](https://sketchfab.com/3d-models/italian-m1542-ww2-tank-fd4196a368d949e58abfc44251f39654) · jpo1703 | 305,245 | glTF + 外置贴图，已转为嵌入贴图的 GLB |
| KV-2（`kv-2.glb`） | [KV-2 Heavy Tank 1940](https://sketchfab.com/3d-models/kv-2-heavy-tank-1940-ba8b84d78c0a42038cf2eaa4210ef296) · Comrade1280 | 583,381 | glTF + 外置贴图，已转为嵌入贴图的 GLB |

九个 GLB 均已逐个导入 Blender。虎 II 内嵌 13 张贴图，霞飞 12 张，四号坦克 15 张，虎 I 8 张，T-34-85 与 KV-1E 各带完整贴图，均可离线读取。M15/42 与 KV-2 由 Sketchfab 的 glTF + 外置贴图下载件经 `tools/blender/bocage/gltf_to_glb.py` 转为嵌入贴图的 GLB（KV-2 另删去随模型附带的地面平板 `Plane001`），转换保留 `asset.extras` 中的作者、许可与来源链接。这九个原件提供静态模型。对战车库（`../../tools/blender/bocage/Orchard-motor-pool.blend`）已完成炮塔、后座和履带绑定，可在[果园防线](../../tank-battle.html)中选车驾驶。

九件作品均采用 CC BY 4.0，允许改编和商业使用。对外使用时请保留对应作者署名、作品来源及许可链接，并注明所做的改动。[CC BY 4.0 许可](https://creativecommons.org/licenses/by/4.0/deed.zh-hans)

2026 年 12 月 1 日核对时，虎王作者 panzer 的 13 件公开作品中，仅《Tank Tiger 2》在 Sketchfab 开放下载。[作者作品页](https://sketchfab.com/maximus0075550/models)

M15/42 与 KV-2 的权利审查排除了 WoT / War Thunder / Tanks Blitz / Call of Duty / Steel divided 等游戏导出模型、带「do not reupload」条款的版本、摄影测量版本与 AK Interactive 商业贴图版本，只采用上表两件作者自述为原创的 CC BY 4.0 作品。两车的尺寸口径、绑定方式与史实推定见[车库说明](../../tools/blender/bocage/README.zh-CN.md#对战车库)。
