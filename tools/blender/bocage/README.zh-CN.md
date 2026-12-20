# 果园路口 · Le Verger

[English](README.md) | **中文**

1944 年夏的诺曼底果园沙盘。四辆谢尔曼和四辆四号坦克从两端进入平行乡道，酒坊、南侧晒草场和北侧果树排标出车队的移动距离。沙盘约 83 × 36 米。村落、呼号、车队位置与交锋顺序均为艺术设定。

## 工程与放映

- 可编辑的 Blender 5.3 工程（`Le-Verger.blend`） 按每秒 24 帧编排，时间轴为 0–1296 帧。初始建模视口从先导谢尔曼的后上方观察，成片的十一枚相机标记负责剪辑。回到第 0 帧播放，可从车队驶入一直看到四号坦克倒行、镜头拉远。
- [54 秒成片](../../../runtime/bocage/le-verger-film.mp4) 为带立体声音轨的 1080p H.264 视频。画面从网页三维展览按 Blender 帧号导出。
- [互动展览](../../../bocage.html) 支持导演镜头、两辆先导车的跟拍和沙盘全景。可拖动时间轴，使用半速、正常或双倍速度。音效在「声音开」时播放。交互与离线版按绝对时间采样同一组 GLB 曲线。
- 八辆车各自有独立车身、炮塔、身管回缩和两条履带。左右同轴车轮成对转动，履带每移动一节循环一次。同型车辆共享静态网格与贴图，每辆车有各自的呼号、履带相位与动画曲线。车辆和地表的颜色贴图、车漆与帆布的法线贴图及声音已打包到 Blender 工程。
- [果园防线 · 坦克大战](../../../tank-battle.html) 保留短片的酒坊、乡道和果树，由 [town.py](town.py) 向周边扩建为 200 × 140 米的诺曼底石砌小城镇，包含北侧教堂钟楼、南侧鹅卵石中心广场（喷泉纪念碑与市政厅）、3 横 5 纵主街巷道、约 20 栋建筑与废墟以及 12 处可击碎砖墙路障。默认从坦克后上方跟车，V 循环切换跟车、炮塔第一人称和炮手瞄准镜，滚轮或倍率按钮切换 2× / 4×，M 放大或还原小地图。十七款车均可在战前编组面板自由搭配我方与敌方阵营（每方 1 至 6 辆，支持互换阵营、同型复选、不对等人数、自由混编开关与快捷预设），交战中也可退回调整编组。盟军和轴心国可从六个国家的 17 款车辆中编组，每方的资源上限为 100 点。太阳阴影随玩家座车按纹素步长动态平移。玩家座车先被击毁时会按序接手幸存友车，直至全军覆没或歼灭敌方。各车按自己的街机射速装填。Sd.Kfz. 222 使用九发弹匣、三发短连射，R 可提前换匣。暂停会冻结计时。所有车辆各自按左右履带的行程扬尘，土路与广场上的尘尾比草地更浓。开局后发动机按车速和转向变声，音效与原创配乐《破晓前线》可分别开关。装甲命中、砖墙、硬掩体与泥地分别生成火星、碎屑或尘土，对战按车体、炮塔各自的朝向计算伤害与跳弹。敌军难度分简单、普通、困难与老兵四档，档位越高敌车转炮越快、射得越准，会预判我方移动、优先打残血目标、绕到侧后包抄，并在同一目标上分火；老兵档还会把被打残的坦克拉回掩体后重整。老兵档以外的玩法还包括视野迷雾（敌车只有进入我方视野才出现在小地图与威胁提示上）、指挥官技能（1 烟幕、3 修复故障）、双方均可拾取的血包（每 20 秒尝试投放一个，持续 40 秒，恢复 2 格装甲）、复活模式的中心广场争夺与敌方增援波次，结算时给出命中率、穿透率、伤害与命中部位的战报。[旧版 2 对 2 实机交锋](../../../runtime/bocage/orchard-gameplay.mp4) · [配乐试听](../../../runtime/bocage/orchard-watch.mp3)
- [早期程序模型对照图](vehicle-views.webp) 包含后上方近景，以及正、侧、后、俯四个正交视图。

## 重建

在项目根目录运行，声音合成需要 PATH 中的 ffmpeg。Blender 已加入 PATH 时可直接使用以下命令，macOS 应用包中的可执行文件通常是 `/Applications/Blender.app/Contents/MacOS/Blender`。

```sh
rtk blender -b -noaudio --python-exit-code 1 -P tools/blender/bocage/build.py -- --build --export --render
rtk blender -b -noaudio --python-exit-code 1 -P tools/blender/bocage/export_arcade.py
rtk blender -b -noaudio --python-exit-code 1 -P tools/blender/bocage/export_arcade.py -- --landscape-only --map station --out runtime/bocage
rtk blender -b --factory-startup tools/blender/bocage/Orchard-motor-pool.blend -P tools/blender/bocage/garage_portraits.py
rtk make bocage-exhibit
```

第一条命令生成本目录的原生工程，以及 `runtime/bocage/` 下的 GLB 和四张 WebP。若要重现发布版的网格压缩，在 `--export` 后加 `--gltfpack /path/to/gltfpack`，使用 gltfpack 1.3。省略该参数会生成可直接浏览的未压缩模型。单独传 `--render sherman` 可以重渲谢尔曼近景，增加 `--preview` 会将小样写入临时目录。第二条命令从十份 Sketchfab 原件重建对战车库，并导出对战果园。[drive_landscape.py](drive_landscape.py) 与 [town.py](town.py) 延展远景农田、生成 200 × 140 米诺曼底小城镇与果树林带，并从场景地面与建筑烘焙行驶障碍高度（`cover`）和炮弹硬掩体高度（`shellCover`），使树木、电线杆、木栅栏、路牌、草垛及轻型木棚等可穿透物不挡住炮弹与视线。运行结果为 `arcade-tanks.glb`、`drive-orchard.glb` 与 `orchard-ground.mjs`，在脚本参数末尾加 `-- /path/to/gltfpack` 可压缩模型，只更新十车模型与车库时传 `-- --vehicles-only`，只更新对战地形时传 `-- --landscape-only`。第三条命令单独重建铁路道口站场，产物为 `drive-station.glb` 与 `station-ground.mjs`；`--map all` 会一次烘焙两张图，`--out` 指定输出目录。最后一条命令生成可互相跳转的 `dist/bocage.html` 与 `dist/tank-battle.html`。

[landscape.py](landscape.py) 生成果园。[sequence.py](sequence.py) 在 Blender 5.3 中导入 `runtime/bocage/tanks/sherman.glb` 和 `panzer4.glb`，每种车型链接四个实例，用原有活动件驱动动画。炮口闪光使用各车型已校准的炮口位置。[story.py](story.py) 保存八辆车的位移、转塔姿态、十四次开火排期和分镜表。[sequence.py](sequence.py) 编排车轮、履带与导演镜头。[battle_effects.py](battle_effects.py) 制作逐帧炮口闪光、身管后坐与复进、车体悬挂回摆、碎土和烟团。烟团自炮口生成后在场景中随风膨开，以密度渐隐，烟柱逐团升起。[soundtrack.py](soundtrack.py) 按镜头位置混合短促炮响、低频轰声、机械回响及落土声。[build.py](build.py) 打包声音、组织相机并生成 GLB 与定格。

可编辑弹丸道具（`Orchard-flight-prop.blend`） 由 [arcade_projectile.py](arcade_projectile.py) 同时导出为游戏 GLB。造型和短曳光按跟车距离做了视觉放大。[arcade_audio.py](arcade_audio.py) 用 NumPy 与 FFmpeg 生成发动机循环、两种炮响和材质命中声。

[《破晓前线》](../../../runtime/bocage/orchard-watch.mp3) 是坦克对战的原创立体声配乐。全曲 32 小节，共 81.92 秒。前 8 小节由圆号引出主题，每两小节对应一个预览镜头。接战时低音弦乐接过节奏，后半段由小提琴和铜管合奏，最后由钢琴、双簧管和竖琴带回开头。[orchard_score.py](orchard_score.py) 使用 [VSCO 2 Community Edition](https://versilian-studios.com/vsco-community/) 的实录乐器采样（CC0），将混响尾音叠回曲首，使整曲连续循环。游戏只加载混好的 MP3。

重建音频需要 uv、FFmpeg 和 curl。下方音频命令会同时生成音效和配乐。追加 `--music-only` 可只生成配乐，追加 `--foley-only` 可只生成音效。首次制作配乐时，脚本从[固定版本的采样库](https://github.com/sgossner/VSCO-2-CE/tree/440300901dfe9275fd84e0b7763af1f8443ae62e)按需下载录音，缓存在 `~/.cache/ww2-fleet/vsco-2-ce/<revision>/`。已有采样时可用 `--samples <目录>` 指向采样库根目录。

```sh
rtk blender -b -noaudio --python-exit-code 1 -P tools/blender/bocage/arcade_projectile.py
rtk uv run --with numpy --with scipy --with soundfile python tools/blender/bocage/arcade_audio.py
rtk make bocage-exhibit
```

重建 MP4 时先启动本机服务，再用能加载 Playwright 的 Node 环境运行下列命令。导出使用 Chrome 和 ffmpeg，逐帧采样，无需按实时速度录屏。

```sh
rtk node tools/blender/bocage/export_film.cjs http://127.0.0.1:8023/bocage.html
```

## 造型与取舍

短片与对战车库共用两款带贴图的模型。四辆 M4 保留 barking_dogo 绘制的美军标记，四辆四号坦克沿用 Greg McKechnie 的涂装。项目适配了比例和活动件。[M4 Sherman](https://sketchfab.com/3d-models/m4-sherman-8766b7d04637437e884c511f89126a98) · [Panzer IV](https://sketchfab.com/3d-models/panzer-iv-098195c920b645e3af7ae7a744caeda2) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

这两种车型见于 1944 年 7 月圣洛附近的档案照片。呼号、行车路线与交锋经过为短片编排。[谢尔曼馆藏](https://tankmuseum.org/tank-nuts/tank-collection/m4-sherman) · [四号坦克馆藏](https://tankmuseum.org/tank-nuts/tank-collection/panzer-iv/) · [诺曼底车型对照](https://tankmuseum.org/article/june-on-youtube-2024)

### 对战车库

十车 Blender 工程（`Orchard-motor-pool.blend`） · [模型原件、作者及 CC BY 4.0 许可](../../../参考模型/Sketchfab-坦克/README.zh-CN.md) · [绑定与导出源码](sketchfab_garage.py)

十辆车的炮塔、炮管、轮组和左右履带各自绑定，对战按同一套模型坐标放置炮口和驾驶镜头。履带推进形变（`Next shoe`）按各车实际履带外轮廓拟合闭合平滑中心线，并以弧长推进与法向偏移搬运顶点，使履带绕过前主动轮与后诱导轮时不向前后凸出；四号坦克固定在车体上的终传动减速器壳（`driveSprocket_002`）与后诱导轮张紧臂（`rearIdler_hub`）保留在车身不随轮轴旋转，以免转轮穿模前部装甲；M24 霞飞原件车体材质的 `alphaMode` 由 `BLEND` 转为 `MASK`（`alphaCutoff: 0.5`），在保留车尾散热格栅镂空的同时开启深度写入，避免旋转时履带与悬挂透穿车身；KV-1E 的半透明材质同样按 `alphaCutoff: 0.05` 转 `MASK`，保留镂空细节并避免穿模。对战模型的贴图最长边缩至 1024 像素，发布包经 gltfpack 精简网格。车辆尺寸按果园道路适配，装甲格数和机动性为游戏设定。第三条命令从十车工程渲染选车卡片。

果园防线、坦克展览、磨坊拉力赛与模型资源库共用 barking_dogo 的美军《M4 Sherman》，采用 CC BY 4.0。游戏版保留作者的车体与炮塔贴图，包括美军白星，并绑定车轮、履带和主炮。[美军 M4 原作](https://sketchfab.com/3d-models/m4-sherman-8766b7d04637437e884c511f89126a98)

M26 采用 Artemis03 制作的“Eagle 7”潘兴模型，许可为 CC BY 4.0。对战、展览、拉力赛和模型资源库共用适配后的模型。车体、炮塔和炮管保留作者绘制的标记，游戏驱动炮塔、主炮、负重轮和履带。车体适配原有的游戏尺寸，长 5.90 m、宽 3.12 m，炮塔顶高 2.47 m，炮管向前时全长 8.49 m。右履带缺少的一对履带板取自左侧，两侧各有 48 块。[M26 Pershing "Eagle 7" tank model V2](https://sketchfab.com/3d-models/m26-pershing-eagle-7-tank-model-v2-7a90f9f5250a4ab28c744684e7055558)

将官方 GLB 保存到 `参考模型/Sketchfab-坦克/`，美军 M4 文件命名为 `m4-sherman-us.glb`，M26 命名为 `m26-pershing.glb`。从项目根目录运行对应命令，即可单独重建其中一辆车。

```sh
rtk blender -b --python-exit-code 1 -P tools/blender/bocage/build_allied_armour.py -- sherman
rtk blender -b --python-exit-code 1 -P tools/blender/bocage/build_allied_armour.py -- pershing
```

#### 苏军两车的绑定与推定

T-34-85 与 KV-1E 的原件都是自建模型，网格命名与前五款完全不同，因此管线按车型另开分支：

- `MODELS['t34']` 与 `MODELS['kv1']` 记录朝向、缩放、车体中心、座圈、俯仰铰点、车体顶与炮塔顶；`REORIENT` 把长度沿 X 的原件转到管线约定的 Y 轴，`WHEEL_MIN` 给出各车最小的合法负重轮直径，低于此值的部件留在车体上。
- T-34-85 原件把车体、炮塔细节与模块分成 `T_Detalles`、`T_T34`、`T_Modulos` 三组材质，`T_Detalles` 的七块按材质合并后归入车体，`T_T34` 覆盖炮塔壳、防盾、身管、指挥塔与天线，`T_Modulos` 覆盖炮塔细节。轮组必须排除两个位于主动轮中心附近的 408 面零件，因此轮归属额外要求 `|x| > 0.40`。
- KV-1E 原件用 `Head` / `Defence_head` / `Peripheral_head` 表示炮塔，`Head` 的 481 面件是炮塔罩，随身管一同俯仰后坐，因此归入身管（slide）而非炮塔；后部机枪归炮塔、车首机枪归车体。该车的终传动壳体与摆臂外观近似车轮，轮归属改用「全部顶点落在轮盘内」的包含判定，而非半径比较。
- 两车都按 0.91 倍真实尺寸入局：T-34-85 车长 5.56 m、宽 2.88 m，KV-1E 车长 6.12 m、宽 2.96 m，均落在既有出生位包络内，既有六款车的出生坐标与对局结果逐字节不变。
- 史实口径：T-34-85 按 1944 年型 ZiS-S-53 85 毫米炮塔理解（原件使用该型炮塔与五对负重轮），KV-1E 按 1941 年型换装 T-34 炮塔与 F-32 76 毫米炮的过渡型理解。装甲格数、机动系数与主炮穿深是「果园防线」街机设定，不取史实数值；苏联坦克出现在 1944 年诺曼底战场属同一街机设定，坦克展览页把这两款一并收录，并在模型资料里注明其属街机设定。

#### 意军 M15/42 与苏军 KV-2 的绑定与推定

这两款同样来自作者自建的 Sketchfab 模型，网格分组与前七款不同，管线另开分支，并新增「地面基准」概念：

- `MODELS['m1542']` 与 `MODELS['kv2']` 记录朝向、缩放、车体中心、座圈、俯仰铰点、车体顶与炮塔顶。两件原件的地面不落在源坐标 z=0（M15/42 的履带底在 z=-917，KV-2 在 z=-0.291），因此 `GROUND` 记录各自的地面高度，管线在摆放网格、履带轮廓与铰点高度时统一减去该值，使所有车型的地面都落在 z=0。既有六款车的 `GROUND` 为 0，烘焙结果不变。
- M15/42 原件按父节点分成 `main_body`、`turret`、`gun`、`track`、`wheels_and_bogies`、`rubber`、`rubber_2`、`exhaust` 与 `black_grill`：`turret` 组整体随炮塔回转，`gun` 组是独立的 47/32 身管，单独归入身管（slide）以随俯仰与后坐，`track` 组是左右履带，`wheels_and_bogies`、`rubber`、`rubber_2` 是行走部分。
- KV-2 原件分成 `hull`、`tracks`、`turret`、`wheels` 四组：炮塔组里的 2048 面件是 M-10 身管、2044 面件是炮盾，炮盾与身管外的箍环留在炮塔上，只有细长的身管归入 slide；`tracks` 组是 340 块履带板，`wheels` 组是主动轮、诱导轮、六对负重轮与三对托带轮。
- 两件原件的轮组都由多块焊接件组成，半径比较会把吊耳、支架误判成车轮，因此轮归属统一改用「全部顶点落在轮盘内」的包含判定（不超过轮半径的 1.08 倍，主动轮齿尖也在其中），只有真正的轮缘与轮毂随轮轴转动。
- 尺寸口径：M15/42 按 0.89 倍真实尺寸入局，车长 6.11 m、宽 2.84 m；KV-2 按 0.90 倍真实尺寸入局，车长 6.07 m、宽 2.94 m。两车都落在既有出生位包络（半长 ≤ 3.08 m、半宽 ≤ 1.65 m）内，既有六款车与六个预设的出生坐标与对局结果逐字节不变。
- 史实推定：M15/42 原件的高长比为 0.47，史实约 0.37，即模型的车体明显偏高，本项目按原件比例等比缩放，不做拉伸；KV-2 原件高长比 0.46，史实约 0.40，接近实车。M15/42 原件只在一侧建了橡胶负重轮胎，另一侧仅有轮辋，本项目保留原样，不替作者补建。装甲格数、机动系数与主炮穿深是「果园防线」街机设定：M15/42 按 47/32 炮与 50 毫米级装甲理解为弱炮薄甲的中型车，KV-2 按 M-10 152 毫米炮与厚甲理解为全游戏最重、机动最差的车。意军 M15/42 单车编组时由同阵营车型补位；坦克展览页现收录全部十七款车型，KV-2 的炮塔在该页按史实限制为平地微幅回转（±4°，仰角 −3°…+18°）。



此前自建车型的美术记录保存在[实照对照页](motor-pool-review.html)和[旧版定格](motor-pool.webp)。

### 浏览器端演出层

果园防线的氛围、战斗痕迹与仪表提示全部在浏览器里生成，没有改动任何 Blender 资产，因此重建命令与发布包保持不变。

- 天空使用程序化积云、卷云与云体自阴影，积云按时间缓慢漂移；同一片云影投到地面、建筑和车体上，只压暗直射阳光，天光补光不变。
- 果树、灌木、树篱和路肩草丛共用一套风场（`lib/orchard-ambient.mjs`），阵风包络、摆动频率和风向一致；草丛与地平线树线由 `lib/orchard-scenery.mjs` 按固定随机种子在运行时生成几何，不占用 `runtime/` 里的资产，也不新增网络请求。草丛避开路面与建筑，树线贴在地块边缘封住地平线，与原有苹果树一样属于可穿透装饰。
- 地面、墙面和车体在着色器里追加墙根污带、云影和诺曼底尘土：车体越高越干净，越靠近地面越蒙尘，朝上的装甲板积尘最厚。
- 沙袋、篷布、铸铁、锈铁、百叶、招牌、黄铜和窗玻璃按材质名归类后各自着色；炮弹命中墙面会贴上弹痕贴花，残骸歪斜着持续冒黑烟并在 5 秒后消失。
- 仪表层新增罗盘、威胁箭头、受击方向和车速 / 挡位 / 炮管仰角，中英文都可读（见 `lib/i18n/en.mjs`）。演出时钟取对局时间，暂停冻结、重开可复现。

### 诺曼底小镇果园石墙

四段土坡沿石墙内侧弯入果园。西北和东南两段的山楂篱最高，另外两段在中途落低，沿路能看见一截石墙。枝叶在门柱前逐渐收低，横穿果园的斜向小路也留有通道。布局参考了《英雄连》昂戈维尔地图中围合的农家院落与开阔田地。[昂戈维尔地图](https://coh1stats.com/wiki/maps/angoville-2p)

每段石墙、土坡和树篱共用一份按米定位的布局。小镇导出时对土坡和树篱密实处采样，生成半米精度的障碍网格。[果园土坡源码](town_orchard_banks.py) · [游戏内同机位前后对照](review/town-orchard-banks.webp)

### 铁路道口站场

[station.py](station.py) 是第二张对战地图「铁路道口站场」的完整来源。它沿用同一个 200 × 140 米战场范围和同一套地面高程、障碍与硬掩体烘焙管线，产物为 `runtime/bocage/drive-station.glb` 与 `runtime/bocage/station-ground.mjs`。

场景是一座虚构的法国单线车站：主线 T1（Y = 14）横贯全图，会让线 T2（Y = 32）、东货物线 T3（Y = 5）、西货场 T4 / T5（Y = 43 / 53）、东货场 T6（Y = 43）和机务段支线 T7（Y = 21）平行展开。岛式站台在 X −30 至 2、Y 14.9 至 24.4 之间，高 0.95 米，站房（中心 −14, 21.4）坐落其北侧，站房南面留出 4.8 米宽的候车走道；货棚、装卸台、机务段、水塔、信号楼和看守小屋沿货场一侧布置。十五节棚车、敞车、平车与罐车停在 T3 至 T6 上，同一车组之间留出十米以上缺口，坦克可从缺口穿过。站前路（X = 12）从南向北贯穿全图，在主线与会让线上各有一处平交道口，道口铺木板、设栏木柱与臂板信号机。

造型沿用 [town.py](town.py) 的砌体词汇：砖砌站房带石砌角隅石、灰泥补丁、四个高窗带石窗台与绿百叶，售票口有门楣、扇形窗与对开门扇；铸铁柱撑起的站台雨棚下挂锯齿木饰边与「GARE DU VERGER」站名牌，山墙端有钟面与陶管烟囱。货棚有滑门挂轨、滚轮、装卸坡道、山墙高窗、屋脊通风器与落水管；机务段有西门洞、屋脊五座烟囱、检修坑与备枕木堆；水塔为铆接水箱加箍带、格构塔身、检修走台与伸向股道的出水臂；信号楼是砖塔加石基、玻璃操作层、四坡顶风向标与带双侧扶手的外部木梯。站台铺 20 × 6 块石板并留缝，走道上有铸铁长椅、站台煤气灯、站名牌、行李车、邮袋、木水桶、时刻表框、售票栏杆与饮水柱；站前广场有石水槽与铸铁水泵、双坡顶候车棚、玻璃电话亭、报栏、指路牌、带条纹棚布的市场摊和手推车。十五节货车各有侧滑门、端梯、制动轮、石料堆、锅炉零件箱与绳圈。

车辆可以翻过裸露铁轨，也可以从较平顺的木铺面过道口。岛式站台高 0.95 米，车辆可沿西端 8 米长的坡道上下。站台直边、站房、车厢和成堆货箱会挡车。0.5 米网格记录行驶面及障碍物高出行驶面的高度。树篱、白杨与树干提供软掩护。建筑、装卸台、车厢、车挡、沙袋和货箱堆提供硬掩体。

主线道口南侧的红白栏杆首次被车身撞到时会折向路旁，撞栏车辆保留当时车速的 85%。缺口在本局内对双方持续开放。AI 选路时会计入撞栏后恢复车速所损失的时间，决定走道口还是绕行。

站场为虚构设定，站名、股道编号、货场规模与车厢编组均为本项目的美术与玩法设定，不对应具体车站或部队编制。选点时保证 AI 通道净宽不低于十米：主线与会让线之间留出十八米货场带，货场两端各留一条十六米宽的南北通道，出生位后方要求十四米长、三点三米宽的净空，两侧各备十四至十八个候选位。校验脚本见 `tests/test_orchard_maps.mjs` 与 `tests/test_bocage.py`。

八段土坡沿正线、道口引道和东西货场分布，朝向铁路的坡面露出深色道砟。较高的山楂篱挡住路旁的车厢，低处能望见站房和水塔。坡脚在道口木板和货车之间的通路前收住。疏密安排参考了《英雄连 2》Lienne Forest 铁路沿线交替开合的视野。[Lienne Forest 地图解析](https://www.coh2.org/guides/33351/8-lienne-forest-perspective)

`station.py` 中的 `RAIL_BANKS` 记录每段坡脊的走向、土坡高度和树篱高度。半米精度的游戏网格从同一份几何采样，可驶上坡肩，密实的篱心提供遮挡。[土坡建模源码](planted_banks.py) · [游戏内四个机位的前后对照](review/station-rail-banks.webp)

小镇和站场的导出均固定 `mathutils.noise` 随机种子，以便重建相同的地形。

站场建成的参考图留在 [review/](review/)：[站场全景](review/station-yard.png)（主线、会让线、站房、信号楼与货场）、[站台与信号楼](review/station-platform.png)、[货场与车厢](review/station-goods.png)、[站房近景](review/station-house.png)、[平交道口](review/station-crossing.png)、[站前广场](review/station-forecourt.png)、[机务段](review/station-depot.png)、[水塔](review/station-watertower.png)。八张图用 Blender 从 `drive-station.glb` 直接渲染，用于核对股道间距、站台标高、车厢落轨与建筑体量。

### Forma 战场树木与环境道具

战场的果树/橡树/榆树、内景果园树冠、站场钻天白杨、山楂灌木、地平线边界林原型，以及诺曼底街头道具（铸铁煤气路灯、花岗岩广场石墩、倒角鼓包沙袋弧形掩体、角钢铆接捷克刺猬拒马、橡木苹果酒桶与带肋面板军需箱/200L 油桶）均在 [forma/](forma/) 中以参数化水密实体源码撰写，并通过 Forma（`forma-3d`）烘焙生成。

```sh
rtk python3 tools/blender/bocage/build_forma_props.py --preview
rtk blender -b -noaudio --python-exit-code 1 -P tools/blender/bocage/export_arcade.py -- --landscape-only --map all
node -e "import('./tools/blender/bocage/optimize_assets.mjs').then(m=>{for(const f of ['drive-orchard.glb','drive-station.glb'])console.log(m.optimizeLandscape('runtime/bocage/'+f))})"
```

- [build_forma_props.py](build_forma_props.py) 以 `--strict --scene` 校验并导出各 `.forma` 脚本到 `tools/blender/bocage/forma/build/*.glb`（附带 `--preview` 时渲染四视图 PNG），同时提取归一化阔叶树与分层雕塑针叶树网格写入 `lib/orchard-forma-trees.mjs`，供 `lib/orchard-scenery.mjs` 在浏览器中单次绘制地平线树林。
- [forma_assets.py](forma_assets.py) 在导出两张战场地图时将上述 GLB 装入 Blender，并将材质槽无损映射到既有 `MATERIALS`，完整保留风场摆动（`Leaf *` / `Twig`）与地面/炮弹遮挡判定。

## 档案照片与许可



- `nara-191371.webp` 来自美国陆军通信兵照片 111-SC-191371，美国国家档案馆编号 219776905。摄于 1944 年 7 月 9 日，记录圣洛方向乡道上的谢尔曼和两辆受损的四号坦克。Commons 将其列为美国陆军公务作品、美国公有领域。本项目缩小并转为 WebP。[档案馆记录](https://catalog.archives.gov/id/219776905) · [扫描件与许可](https://commons.wikimedia.org/wiki/File:Two_damaged_German_Panzer_IV_and_an_American_M4_Sherman_near_Saint-L%C3%B4,_France._9_July_1944_%28111-SC-191371%29.jpg)
- `iwm-b6344.webp` 来自英军第 5 摄影队 J. Mapham 拍摄的 B 6344，帝国战争博物馆藏。摄于 1944 年 7 月 3 日，记录第 27 装甲旅维修场中的缴获车辆。Commons 标注为 PD-scan / PD-UKGov。本项目缩小并转为 WebP。[馆藏记录](https://www.iwm.org.uk/collections/item/object/205126441) · [扫描件与许可](https://commons.wikimedia.org/wiki/File:A_captured_German_PzKpfw_IV_tank_at_27th_Armoured_Brigade_workshops,_Normandy,_3_July_1944._B6344.jpg)
- `cannon-ref.flac` 截取自美国西点军校军乐团（USMA The Hellcats）实录 [01 Salute Cannon Reveille.ogg](https://commons.wikimedia.org/wiki/File:01_Salute_Cannon_Reveille.ogg) 的前段单发炮响（美国公有领域），供 [arcade_audio.py](arcade_audio.py) 叠加近距冲击波与闭锁声合成 75 mm / 88 mm 两种主炮音效。
- 竞速模式采用 nicStage 录制的谢尔曼 E8 [发动机运转](https://freesound.org/people/nicStage/sounds/368670/)与[行驶](https://freesound.org/people/nicStage/sounds/368671/)片段，按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 授权使用。用 `python3 tools/blender/bocage/rally_audio.py IDLE_RECORDING DRIVE_RECORDING` 重建剪辑后的循环音轨和炮声音库。竞速混音还叠加了各车型的发动机谐波，以及碎石、草地、木桥上的履带声。
- 查看器沿用项目内置 Three.js 和 meshoptimizer 解码器。两份许可证保存在 `runtime/vendor/` 并嵌入离线页。

## 河埠集市

虚构城区的范围为 360 × 240 米。道路、碰撞与小地图共用半米采样网格，街线定义在 `quayside_layout.py`，连接教堂、中央广场与顺河岸弯曲的市场街。沿街住宅与两端出生点按同一组街线排布，车辆在实际河岸处受到阻挡。有顶市场、沿河商铺、残钟楼、拱门仓库、锯齿顶染坊和驳船由 Blender 原创建模。广场、装卸区和工坊的建筑缺口通向相邻街道。遮挡网格按高度记录实体区间，能区别敞开的拱门和保留下来的横梁。河埠集市默认老兵难度，双方各四辆车。战损住宅复用露出楼板、壁纸、百叶窗和砖瓦堆的建筑构件。SilkevdSmissen 的卡朗唐街景与三栋建筑组合作为建筑类型参考，出处见下。运行时采用项目自建几何与配色。以下命令从项目根目录重建原生工程、地形与采样网格，并压缩 GLB。

[WW2 Cityscene](https://sketchfab.com/3d-models/639dc3d330a940a2b9d7f40542eabdf3) ([CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/)) · [3 Buildings](https://sketchfab.com/3d-models/16e10e64101d4b2590add754094b04ca) ([CC BY-ND 4.0](https://creativecommons.org/licenses/by-nd/4.0/))

```sh
rtk blender -b --python-exit-code 1 -P tools/blender/bocage/export_arcade.py -- --landscape-only --map quayside --blend-out tools/blender/bocage/Quayside-Market.blend
rtk node --input-type=module -e "import {optimizeLandscape} from './tools/blender/bocage/optimize_assets.mjs'; console.log(optimizeLandscape('runtime/bocage/drive-quayside.glb'))"
```

[城区鸟瞰](review/quayside-overview.webp) · [教堂弯道](review/quayside-church.webp) · [集市街面](review/quayside-market.webp) · [仓库断面](review/quayside-warehouse.webp) · [同机位实机对照，左为旧版、右为重制版](review/quayside-comparison.webp)

## 风车丘陵

这是一张虚构的夏日地图，美术参考手绘动画背景。`windmill/village.forma` 中的封闭实体组成风车、四扇格栅风帆、农舍、石拱桥、树木和向日葵。构建脚本以米为单位布置模型，从同一份几何体采样车体碰撞与桥洞净空，并按道路曲线绘制地面。

两条外围田间路旁共有 13 段草坡，轮流靠向路的内外侧。高处的山楂篱在车身高度遮住相邻田块，低处能望见风车和石拱桥。北侧向日葵田和桥南两块小花田都留出了带浅车辙的草道，两条田间路各有两处横穿口。布局参考了昂戈维尔开阔农田与树篱边界之间的疏密变化。[昂戈维尔地图](https://coh1stats.com/wiki/maps/angoville-2p)

[田埂建模脚本](windmill/field_edges.py)把土坡和密篱主体采样到半米碰撞网格。花行、木栅缺口、小地图道路和地表车辙共用横穿口的位置。[游戏内同机位前后对照](review/windmill-field-edges.webp)

```sh
uv run tools/blender/bocage/windmill/build.py
```

## 轮式侦察车

M8 灰狗使用 Ivon852 的方块风格模型，适配版沿用 CC BY-SA 4.0。Sd.Kfz. 222 使用 Ravrt 的低多边形模型，采用 CC BY 4.0。将官方 GLB 分别保存为 `参考模型/Sketchfab-坦克/m8-greyhound.glb` 和同目录的 `sdkfz-222.glb`。脚本统一比例、嵌入贴图并合并静态网格，再绑定炮塔、主炮后座和各车轮。 [M8 原作](https://sketchfab.com/3d-models/m8-greyhound-for-minecraft-bedrock-ccf2cc04e0734e02b3bff05e5208dee9) · [Sd.Kfz. 222 原作](https://sketchfab.com/3d-models/free-sdkfz222-7aefaad84f8d4b6488117a66b97cbfe8)

英军亨伯 Mk IV 使用 Dominik Biały 的贴图模型，法军潘哈德 178 使用 dailidgleb 的分色低多边形模型，两者均采用 CC BY 4.0。将两份 GLB 放在同一原件目录，分别命名为 `humber-iv.glb` 和 `panhard-178.glb`。两个阵营可各自组成双车侦察队。 [亨伯 Mk IV](https://sketchfab.com/3d-models/humber-armoured-car-game-ready-asset-0d68b9291c704de5b340f9d39659a1f7) · [潘哈德 178](https://sketchfab.com/3d-models/panhard-amd-178-low-poly-armored-car-bc5f11235f484d67993a9b0f864a69fa)

在项目根目录重建 GLB 与车库缩略图。

```sh
blender --background --factory-startup --python tools/blender/bocage/build_scout_cars.py
```

## 英法装甲增援

丘吉尔 Mk VII 使用 LowPolyCount 的模型，涂装从蓝色改为橄榄色。法军 M4A2 使用 barking_dogo 的模型，炮塔两侧增绘三色识别标记。两车按街机道路比例缩放，履带按原件轮廓重建。两项改编均采用 CC BY 4.0。 [Churchill Mk VII](https://sketchfab.com/3d-models/low-poly-churchill-vii-tank-ww2-bd140fe8aa32438ab712ce47762d968c) · [M4A2 Sherman](https://sketchfab.com/3d-models/m4a2-sherman-b1fe6a97c7fb454f9ba3e4570568f892)

T17E1 猎鹿犬 Mk I 由本项目根据奥弗隆战争博物馆的藏车建模，采用 CC BY 4.0。四轮底盘、封闭炮塔和外置油箱取自外观资料，悬挂与小配件作了简化。 [Overloon](https://www.oorlogsmuseum.nl/en/the-museum/exhibitions/military-vehicle-collection-overloon/staghound/) · [The Tank Museum](https://tankmuseum.org/tank-nuts/tank-collection/churchill-iv) · [Paris Musées](https://www.parismuseescollections.paris.fr/fr/musee-jean-moulin/oeuvres/photo-krementchousky-ndeg-1261-char-sherman-m4a2-massaoua-ndeg-16-31501)

将官方 GLB 命名为 `churchill-vii.glb` 与 `m4a2.glb`，放入 `参考模型/Sketchfab-坦克/`。从项目根目录运行下列命令，生成三辆车的 GLB、车库缩略图与挂点。脚本使用 ffmpeg、Node.js、gltfpack 和 cwebp。

```sh
rtk blender -b --python-exit-code 1 -P tools/blender/bocage/build_allied_armour.py -- churchill7 m4a2 staghound
```

## 草地野战机场

这座虚构的欧洲机场有 400 × 240 米可驾驶区域，中央草跑道长 300 米、宽 36 米。白色木标沿跑道排列，两端各设一只风向袋。北侧两座机库前的碎石停机坪设有争夺区，南侧勤务路连通跑道两端。Blender 构建脚本用同一套布局生成地表纹理、半米行驶网格、小地图地标和出生点。

双方从错开的碎石整备场出发。北侧两座机库、带玻璃观察室的控制塔和波纹铁皮工棚围合停机坪。跑道北缘有两处草坡伸入碎石停机坪，中央留出入口。南侧勤务路经过高低错落的土坡和成簇的树篱，在两个缺口可以横穿到跑道中段。三个由土堤围住的分散停机位也与勤务路相通。场景分别借鉴了《英雄连：抵抗前线》卡尔皮凯关卡的机场地标，以及昂戈维尔地图中田野与成片建筑的疏密变化。[卡尔皮凯关卡](https://www.gry-online.pl/poradniki/kompania-braci-na-linii-frontu/misja-4-carpiquet-lotnisko-2/z666df) · [昂戈维尔地图](https://coh1stats.com/wiki/maps/angoville-2p)

J 型机库门前的派珀 L-4H「蚱蜢」联络机改编自 [mgg8 的 Sketchfab 模型](https://sketchfab.com/3d-models/piper-l-4h-grasshopper-cub-f2f4f4c6cf384737af46bff37f5fa0d7)，按 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) 发布。项目简化了网格，并在主轮前后加上木质轮挡。控制塔的室外楼梯通向俯瞰停机坪的屋顶外廊。工棚的波纹铁皮和木箱板条采用按米铺设的内嵌贴图。南侧勤务路旁四段土坡上的山楂枝条高低交叠，枝叶贴图由构建脚本绘制并嵌入 GLB。

两座机库由 ElectricLeo 制作，采用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 许可。从 [J 型机库](https://sketchfab.com/3d-models/j-type-hanger-d86713d61b4941378a6ad21569e0cbac) 和 [T2 型机库](https://sketchfab.com/3d-models/t2-hangar-a059de1574c84b0a8a2a00930782006f) 下载原始 GLB，分别以 `j_type_hanger.glb`、`t2_hangar.glb` 保存至 `参考模型/Sketchfab-珍珠港/`。构建脚本缩放、摆放机库，并将贴图打包进场景。离线页面中的战地手册也列出模型署名。

在仓库根目录用 Blender 重建可编辑工程和两份运行时资产，再用项目压缩工具处理 GLB。

```sh
rtk python3 tools/blender/pearl-harbor/fetch_sketchfab.py --uid f2f4f4c6cf384737af46bff37f5fa0d7 --dir 参考模型/Sketchfab-坦克 --out piper-l4h.glb
rtk blender -b --python-exit-code 1 -P tools/blender/bocage/export_arcade.py -- --landscape-only --map airfield --blend-out tools/blender/bocage/Grass-Airfield.blend
rtk node --input-type=module -e "import {optimizeLandscape} from './tools/blender/bocage/optimize_assets.mjs'; console.log(optimizeLandscape('runtime/bocage/drive-airfield.glb'))"
```

成图的 WebGL 实景 · [机场全景](review/airfield-overview.webp) · [西侧整备场](review/airfield-spawn.webp) · [跑道](review/airfield-runway.webp) · [停机坪](review/airfield-apron.webp) · [南侧勤务路](review/airfield-service.webp) · [西弯树篱](review/airfield-hedge.webp) · [控制塔](review/airfield-watch-office.webp) · [机库前的联络机](review/airfield-liaison.webp)

## 机场元素与四张地图的复用

| 元素 | 草地野战机场已有内容 | 其他地图中的用法 |
| --- | --- | --- |
| 地面与道路 | 有割草色差的跑道、碎石停机坪、两端的风向袋、白色木标、弧形勤务路 | 风车丘陵两条外围田间路顺着弯道压出双车辙，辙间露出宽窄不一、时断时续的草脊。 |
| 土坡与植被 | 16 段起伏土坡、4 段枝叶交叠的山楂篱、路肩草、雏菊和远处树线 | 诺曼底小镇的四段果园石墙共用机场的山楂枝叶贴图，树冠在门柱前逐渐压低、收住。 |
| 建筑 | ElectricLeo 的 J 型和 T2 型机库，带玻璃观察室和室外楼梯的控制塔，7 座拱顶工棚、2 座木板勤务房 | 另外四图各有自己的建筑地标，包括小镇教堂、铁路货棚、河岸仓库和山丘风车。 |
| 飞机与勤务道具 | 带轮挡的高翼联络机、3 个带物资拖车的分散停机位、斜撑木箱和箍带油桶 | 铁路装卸台和货场使用带托运标签的板条箱，河岸仓库把成批编号的大箱与木料、桶货混放。 |

站场和码头共用[货箱模型生成脚本](freight.py)。果园墙边使用[山楂枝叶生成脚本](airfield_hedges.py)，[田间路面绘制脚本](windmill/landscape.py)沿道路通行网格的同一条曲线绘制车辙。[四图调整前后对照](review/map-detail-comparison.webp)
