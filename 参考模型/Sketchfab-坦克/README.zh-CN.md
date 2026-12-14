# 果园战场的 Sketchfab 坦克参考模型

[English](README.md) | **中文**

下表记录十六款对战车型的外观参考。请从各作品页下载官方 GLB，按表中名称保存到本地 `参考模型/Sketchfab-坦克/`。在 Blender 中选择「文件 → 导入 → glTF 2.0」即可查看。

| 车型与本地文件 | 原作品与作者 | Sketchfab 标注的三角面数 | 下载版本 |
| --- | --- | ---: | --- |
| 虎 II（虎王）（`tiger-ii.glb`） | [Tank Tiger 2](https://sketchfab.com/3d-models/tank-tiger-2-f23650309a294143a7811737ca314219) · panzer（maximus0075550） | 462,437 | 2K 贴图 |
| 美军 M4 谢尔曼（`m4-sherman-us.glb`） | [M4 Sherman](https://sketchfab.com/3d-models/m4-sherman-8766b7d04637437e884c511f89126a98) · barking_dogo | 279,188 | 内嵌贴图的 GLB，CC BY 4.0 |
| M24 霞飞（`m24-chaffee.glb`） | [M24 Chaffee](https://sketchfab.com/3d-models/m24-chaffee-4f5e64590a514da2a6736fcac5c954e9) · buffinbag | 79,129 | 4K 贴图 |
| M26 潘兴（`m26-pershing.glb`） | [M26 Pershing "Eagle 7" tank model V2](https://sketchfab.com/3d-models/m26-pershing-eagle-7-tank-model-v2-7a90f9f5250a4ab28c744684e7055558) · Artemis03 | 71,774 | 内嵌贴图的 GLB，CC BY 4.0 |
| 四号坦克（`panzer-iv.glb`） | [Panzer IV](https://sketchfab.com/3d-models/panzer-iv-098195c920b645e3af7ae7a744caeda2) · Greg McKechnie | 244,077 | 4K 贴图，作者按车型命名 |
| 虎 I（`tiger-i.glb`） | [German Armoured Division WWII Tiger Tank](https://sketchfab.com/3d-models/german-armoured-division-wwii-tiger-tank-a982b6e03db143a8aa299f59e30b0d1a) · drcrazrie | 139,453 | 4K 贴图 |
| T-34-85（`t-34-85.glb`） | [T-34-85 Soviet Tank](https://sketchfab.com/3d-models/t-34-85-soviet-tank-58d1ec1a786f4065a504da5ccf6fc7b5) · Federico Oviedo | 610,094 | 作者自述 Blender + Substance Painter 自制作品，4K 贴图 |
| KV-1E（`kv-1-e.glb`） | [KV1-E WW2 Tank](https://sketchfab.com/3d-models/kv1-e-ww2-tank-a23d2ed121da474cb01dda6512c2fa9f) · Artieee | 173,719 | 3K 贴图 |
| M15/42（`m15-42.glb`） | [Italian M15/42 WW2 Tank](https://sketchfab.com/3d-models/italian-m1542-ww2-tank-fd4196a368d949e58abfc44251f39654) · jpo1703 | 305,245 | glTF + 外置贴图，已转为嵌入贴图的 GLB |
| KV-2（`kv-2.glb`） | [KV-2 Heavy Tank 1940](https://sketchfab.com/3d-models/kv-2-heavy-tank-1940-ba8b84d78c0a42038cf2eaa4210ef296) · Comrade1280 | 583,381 | glTF + 外置贴图，已转为嵌入贴图的 GLB |
| M8 Greyhound (`m8-greyhound.glb`) | [M8 “Greyhound” for Minecraft Bedrock](https://sketchfab.com/3d-models/m8-greyhound-for-minecraft-bedrock-ccf2cc04e0734e02b3bff05e5208dee9) · Ivon852 | 27,384 | CC BY-SA 4.0 |
| Sd.Kfz. 222 (`sdkfz-222.glb`) | [[FREE] Sd.Kfz.222](https://sketchfab.com/3d-models/free-sdkfz222-7aefaad84f8d4b6488117a66b97cbfe8) · Ravrt | 13,407 | CC BY 4.0 |
| 亨伯 Mk IV (`humber-iv.glb`) | [Humber Armoured Car game-ready asset](https://sketchfab.com/3d-models/humber-armoured-car-game-ready-asset-0d68b9291c704de5b340f9d39659a1f7) · Dominik Biały | 28,452 | CC BY 4.0 |
| 潘哈德 178 (`panhard-178.glb`) | [Panhard AMD 178 Low Poly Armored Car](https://sketchfab.com/3d-models/panhard-amd-178-low-poly-armored-car-bc5f11235f484d67993a9b0f864a69fa) · dailidgleb | 5,452 | CC BY 4.0 |
| 丘吉尔 Mk VII (`churchill-vii.glb`) | [Low Poly Churchill VII Tank WW2](https://sketchfab.com/3d-models/low-poly-churchill-vii-tank-ww2-bd140fe8aa32438ab712ce47762d968c) · LowPolyCount | 10,352 | CC BY 4.0 |
| 法军 M4A2 (`m4a2.glb`) | [M4A2 Sherman](https://sketchfab.com/3d-models/m4a2-sherman-b1fe6a97c7fb454f9ba3e4570568f892) · barking_dogo | 256,111 | CC BY 4.0 |

虎 II 内嵌 13 张贴图，霞飞 12 张，四号坦克 15 张，虎 I 8 张，T-34-85 与 KV-1E 各带完整贴图，均可离线读取。M15/42 与 KV-2 由 Sketchfab 的 glTF + 外置贴图下载件经 `tools/blender/bocage/gltf_to_glb.py` 转为嵌入贴图的 GLB（KV-2 另删去随模型附带的地面平板 `Plane001`），转换保留 `asset.extras` 中的作者、许可与来源链接。对战车库（`../../tools/blender/bocage/Orchard-motor-pool.blend`）已完成炮塔、后座和履带绑定，可在[果园防线](../../tank-battle.html)中选车驾驶。

M8 灰狗的改编版沿用 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)，其余十五款沿用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。项目调整了四辆侦察车的比例、材质和活动件绑定，原作者与作品链接见上表。

2026 年 12 月 1 日核对时，虎王作者 panzer 的 13 件公开作品中，仅《Tank Tiger 2》在 Sketchfab 开放下载。[作者作品页](https://sketchfab.com/maximus0075550/models)

M15/42 与 KV-2 的权利审查排除了 WoT / War Thunder / Tanks Blitz / Call of Duty / Steel divided 等游戏导出模型、带「do not reupload」条款的版本、摄影测量版本与 AK Interactive 商业贴图版本，只采用上表两件作者自述为原创的 CC BY 4.0 作品。两车的尺寸口径、绑定方式与史实推定见[车库说明](../../tools/blender/bocage/README.zh-CN.md#对战车库)。
