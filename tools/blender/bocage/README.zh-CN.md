# 果园路口 · Le Verger

[English](README.md) | **中文**

1944 年夏的诺曼底果园沙盘。四辆谢尔曼和四辆四号坦克从两端进入平行乡道，酒坊、南侧晒草场和北侧果树排标出车队的移动距离。沙盘约 83 × 36 米。村落、车号、车队位置与交锋顺序均为艺术设定。

## 工程与放映

- 可编辑的 Blender 5.3 工程（`Le-Verger.blend`） 按每秒 24 帧编排，时间轴为 0–1296 帧。初始建模视口从先导谢尔曼的后上方观察，成片的十一枚相机标记负责剪辑。回到第 0 帧播放，可从车队驶入一直看到四号坦克倒行、镜头拉远。
- [54 秒成片](../../../runtime/bocage/le-verger-film.mp4) 为带立体声音轨的 1080p H.264 视频。画面从网页三维展览按 Blender 帧号导出。
- [互动展览](../../../bocage.html) 支持导演镜头、两辆先导车的跟拍和沙盘全景。可拖动时间轴，使用半速、正常或双倍速度。音效在「声音开」时播放。交互与离线版按绝对时间采样同一组 GLB 曲线。
- 八辆车各自有独立车身、炮塔、身管回缩和两条履带。左右同轴车轮成对转动，履带每移动一节循环一次。静态网格按车型共享，车号分别保留。车辆和地表的颜色贴图、车漆与帆布的法线贴图及声音已打包到 Blender 工程。
- [果园防线 · 坦克大战](../../../tank-battle.html) 保留短片的酒坊、乡道和果树，由 [town.py](town.py) 向周边扩建为 200 × 140 米的诺曼底石砌小城镇，包含北侧教堂钟楼、南侧鹅卵石中心广场（喷泉纪念碑与市政厅）、3 横 5 纵主街巷道、约 20 栋建筑与废墟以及 12 处可击碎砖墙路障。默认从坦克后上方跟车，V 切换炮塔第一人称，Z 远望，M 放大或还原小地图。十款车均可在战前编组面板自由搭配我方与敌方阵营（每方 1 至 6 辆，支持互换阵营、同型复选、不对等人数、自由混编开关与快捷预设），交战中也可退回调整编组。阵营在美军与德军之外还有苏军与意军：苏军以 T-34-85、KV-1E 与 KV-2 出战，意军以 M15/42 出战，三方都从西侧进入。太阳阴影随玩家座车按纹素步长动态平移。玩家座车先被击毁时会按序接手幸存友车，直至全军覆没或歼灭敌方。待发架容纳 4 发，每次射击冷却 1.2 秒，打空自动补满需 3 秒，也可按 R 或点「补弹」提前补满。暂停会冻结计时。所有车辆各自按左右履带的行程扬尘，土路与广场上的尘尾比草地更浓。开局后发动机按车速和转向变声，音效与原创配乐《果园守夜》可分别开关。装甲命中、砖墙、硬掩体与泥地分别生成火星、碎屑或尘土，对战按车体、炮塔各自的朝向计算伤害与跳弹。[旧版 2 对 2 实机交锋](../../../runtime/bocage/orchard-gameplay.mp4) · [配乐试听](../../../runtime/bocage/orchard-watch.mp3)
- [两车模型对照图](vehicle-views.webp) 包含后上方近景，以及正、侧、后、俯四个正交视图。

## 重建

在项目根目录运行，声音合成需要 PATH 中的 ffmpeg。Blender 已加入 PATH 时可直接使用以下命令，macOS 应用包中的可执行文件通常是 `/Applications/Blender.app/Contents/MacOS/Blender`。

```sh
rtk blender -b -noaudio --python-exit-code 1 -P tools/blender/bocage/build.py -- --build --export --render
rtk blender -b -noaudio --python-exit-code 1 -P tools/blender/bocage/export_arcade.py
rtk blender -b -noaudio --python-exit-code 1 -P tools/blender/bocage/export_arcade.py -- --landscape-only --map station --out runtime/bocage
rtk blender -b --factory-startup tools/blender/bocage/Orchard-motor-pool.blend -P tools/blender/bocage/garage_portraits.py
rtk make bocage-exhibit
```

第一条命令生成本目录的原生工程，以及 `runtime/bocage/` 下的 GLB 和四张 WebP。若要重现发布版的网格压缩，在 `--export` 后加 `--gltfpack /path/to/gltfpack`，使用 gltfpack 1.3。省略该参数会生成可直接浏览的未压缩模型。单独传 `--render sherman` 可以重渲谢尔曼近景，增加 `--preview` 会将小样写入临时目录。第二条命令从九份 Sketchfab 原件（另加一车原生潘兴）重建对战车库，并导出对战果园。[drive_landscape.py](drive_landscape.py) 与 [town.py](town.py) 延展远景农田、生成 200 × 140 米诺曼底小城镇与果树林带，并从场景地面与建筑烘焙行驶障碍高度（`cover`）和炮弹硬掩体高度（`shellCover`），使树木、电线杆、木栅栏、路牌、草垛及轻型木棚等可穿透物不挡住炮弹与视线。运行结果为 `arcade-tanks.glb`、`drive-orchard.glb` 与 `orchard-ground.mjs`，在脚本参数末尾加 `-- /path/to/gltfpack` 可压缩模型，只更新十车模型与车库时传 `-- --vehicles-only`，只更新对战地形时传 `-- --landscape-only`。第三条命令单独重建铁路道口站场，产物为 `drive-station.glb` 与 `station-ground.mjs`；`--map all` 会一次烘焙两张图，`--out` 指定输出目录。最后一条命令生成可互相跳转的 `dist/bocage.html` 与 `dist/tank-battle.html`。

[geometry.py](geometry.py)、[vehicles.py](vehicles.py) 和 [landscape.py](landscape.py) 生成网格、车辆和果园。[vehicle_finish.py](vehicle_finish.py) 构建车尾机盖边框、舱盖铰链、帆布包与外部挂件。[story.py](story.py) 保存八辆车的位移、转塔姿态、十四次开火排期和分镜表。[sequence.py](sequence.py) 编排车轮、履带与导演镜头。[battle_effects.py](battle_effects.py) 制作逐帧炮口闪光、身管后坐与复进、车体悬挂回摆、碎土和烟团。烟团自炮口生成后在场景中随风膨开，以密度渐隐，烟柱逐团升起。[soundtrack.py](soundtrack.py) 按镜头位置混合短促炮响、低频轰声、机械回响及落土声。[build.py](build.py) 打包声音、组织相机并生成 GLB 与定格。

可编辑弹丸道具（`Orchard-flight-prop.blend`） 由 [arcade_projectile.py](arcade_projectile.py) 同时导出为游戏 GLB。造型和短曳光按跟车距离做了视觉放大。[arcade_audio.py](arcade_audio.py) 用 NumPy 与 ffmpeg 生成发动机循环、两种炮响、材质命中声及 16 小节的原创立体声配乐。

```sh
rtk blender -b -noaudio --python-exit-code 1 -P tools/blender/bocage/arcade_projectile.py
rtk python3 tools/blender/bocage/arcade_audio.py
rtk make bocage-exhibit
```

重建 MP4 时先启动本机服务，再用能加载 Playwright 的 Node 环境运行下列命令。导出使用 Chrome 和 ffmpeg，逐帧采样，无需按实时速度录屏。

```sh
rtk node tools/blender/bocage/export_film.cjs http://127.0.0.1:8023/bocage.html
```

## 造型与取舍

谢尔曼采用焊接车体、铸造炮塔和每侧三组双轮悬挂。四号坦克采用长身管、分片式炮塔围板和钢板侧裙，一处侧裙缺损露出负重轮。谢尔曼车尾甲板绑有卷篷布和木箱，炮塔尾部悬挂帆布包与钢盔。四号坦克后部可见备轮、排气筒箍和炮塔储物箱。两车的车号和装载为美术设定。博物馆的谢尔曼藏品包含多个亚型，四号坦克藏车则经历过改装，项目采用车型层级命名。[谢尔曼馆藏](https://tankmuseum.org/tank-nuts/tank-collection/m4-sherman) · [四号坦克馆藏](https://tankmuseum.org/tank-nuts/tank-collection/panzer-iv/) · [诺曼底车型对照](https://tankmuseum.org/article/june-on-youtube-2024)

检索过 MetaWorldOS 的 CC0 二战坦克包，以及 Sketchfab 的 M4 与四号坦克模型。此次车辆、环境、涂装和定格均由本项目的 Blender 源码生成。首轮实图中，栅栏遮住了谢尔曼的负重轮，路牌与四号坦克的侧裙重叠。调整了位置，并补画弧面白星、车轮冲压结构、裙板边缘磨损及车尾检修件。[CC0 模型包](https://metaworldos.itch.io/wwii-tank-pack-glb-models) · [M4 候选](https://sketchfab.com/3d-models/low-poly-m4-early-19f4f2295b6044c88a716ca371f3e502) · [四号坦克候选](https://sketchfab.com/3d-models/panzer-iv-098195c920b645e3af7ae7a744caeda2)

### 对战车库

十车 Blender 工程（`Orchard-motor-pool.blend`） · [模型原件、作者及 CC BY 4.0 许可](../../../参考模型/Sketchfab-坦克/README.zh-CN.md) · [绑定与导出源码](sketchfab_garage.py)

十辆车的炮塔、炮管、轮组和左右履带各自绑定，对战按同一套模型坐标放置炮口和驾驶镜头。履带推进形变（`Next shoe`）按各车实际履带外轮廓拟合闭合平滑中心线，并以弧长推进与法向偏移搬运顶点，使履带绕过前主动轮与后诱导轮时不向前后凸出；四号坦克固定在车体上的终传动减速器壳（`driveSprocket_002`）与后诱导轮张紧臂（`rearIdler_hub`）保留在车身不随轮轴旋转，以免转轮穿模前部装甲；M24 霞飞原件车体材质的 `alphaMode` 由 `BLEND` 转为 `MASK`（`alphaCutoff: 0.5`），在保留车尾散热格栅镂空的同时开启深度写入，避免旋转时履带与悬挂透穿车身；KV-1E 的半透明材质同样按 `alphaCutoff: 0.05` 转 `MASK`，保留镂空细节并避免穿模。车库保留原作涂装，M4 另加橄榄色车漆、车侧白星和行走部分材质。对战模型的贴图最长边缩至 1024 像素，发布包经 gltfpack 精简网格。车辆尺寸按果园道路适配，装甲格数和机动性为游戏设定。第三条命令从十车工程渲染选车卡片。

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
- 史实推定：M15/42 原件的高长比为 0.47，史实约 0.37，即模型的车体明显偏高，本项目按原件比例等比缩放，不做拉伸；KV-2 原件高长比 0.46，史实约 0.40，接近实车。M15/42 原件只在一侧建了橡胶负重轮胎，另一侧仅有轮辋，本项目保留原样，不替作者补建。装甲格数、机动系数与主炮穿深是「果园防线」街机设定：M15/42 按 47/32 炮与 50 毫米级装甲理解为弱炮薄甲的中型车，KV-2 按 M-10 152 毫米炮与厚甲理解为全游戏最重、机动最差的车。意军是新增的第四阵营，M15/42 单车编组时由同阵营车型补位；坦克展览页现收录全部十款车型，KV-2 的炮塔在该页按史实限制为平地微幅回转（±4°，仰角 −3°…+18°）。



此前自建车型的美术记录保存在[实照对照页](motor-pool-review.html)和[旧版定格](motor-pool.webp)。

### 浏览器端演出层

果园防线的氛围、战斗痕迹与仪表提示全部在浏览器里生成，没有改动任何 Blender 资产，因此重建命令与发布包保持不变。

- 天空使用程序化积云、卷云与云体自阴影，积云按时间缓慢漂移；同一片云影投到地面、建筑和车体上，只压暗直射阳光，天光补光不变。
- 果树、灌木、树篱和路肩草丛共用一套风场（`lib/orchard-ambient.mjs`），阵风包络、摆动频率和风向一致；草丛与地平线树线由 `lib/orchard-scenery.mjs` 按固定随机种子在运行时生成几何，不占用 `runtime/` 里的资产，也不新增网络请求。草丛避开路面与建筑，树线贴在地块边缘封住地平线，与原有苹果树一样属于可穿透装饰。
- 地面、墙面和车体在着色器里追加墙根污带、云影和诺曼底尘土：车体越高越干净，越靠近地面越蒙尘，朝上的装甲板积尘最厚。
- 沙袋、篷布、铸铁、锈铁、百叶、招牌、黄铜和窗玻璃按材质名归类后各自着色；炮弹命中墙面会贴上弹痕贴花，残骸歪斜着持续冒黑烟并在 5 秒后消失。
- 仪表层新增罗盘、威胁箭头、受击方向和车速 / 挡位 / 炮管仰角，中英文都可读（见 `lib/i18n/en.mjs`）。演出时钟取对局时间，暂停冻结、重开可复现。

### 铁路道口站场

[station.py](station.py) 是第二张对战地图「铁路道口站场」的完整来源。它沿用同一个 200 × 140 米战场范围和同一套地面高程、障碍与硬掩体烘焙管线，产物为 `runtime/bocage/drive-station.glb` 与 `runtime/bocage/station-ground.mjs`。

场景是一座虚构的法国单线车站：主线 T1（Y = 14）横贯全图，会让线 T2（Y = 32）、东货物线 T3（Y = 5）、西货场 T4 / T5（Y = 43 / 53）、东货场 T6（Y = 43）和机务段支线 T7（Y = 21）平行展开。岛式站台在 X −30 至 2、Y 14.9 至 24.4 之间，高 0.95 米，站房（中心 −14, 21.4）坐落其北侧，站房南面留出 4.8 米宽的候车走道；货棚、装卸台、机务段、水塔、信号楼和看守小屋沿货场一侧布置。十五节棚车、敞车、平车与罐车停在 T3 至 T6 上，同一车组之间留出十米以上缺口，坦克可从缺口穿过。站前路（X = 12）从南向北贯穿全图，在主线与会让线上各有一处平交道口，道口铺木板、设栏木柱与臂板信号机。

造型沿用 [town.py](town.py) 的砌体词汇：砖砌站房带石砌角隅石、灰泥补丁、四个高窗带石窗台与绿百叶，售票口有门楣、扇形窗与对开门扇；铸铁柱撑起的站台雨棚下挂锯齿木饰边与「GARE DU VERGER」站名牌，山墙端有钟面与陶管烟囱。货棚有滑门挂轨、滚轮、装卸坡道、山墙高窗、屋脊通风器与落水管；机务段有西门洞、屋脊五座烟囱、检修坑与备枕木堆；水塔为铆接水箱加箍带、格构塔身、检修走台与伸向股道的出水臂；信号楼是砖塔加石基、玻璃操作层、四坡顶风向标与带双侧扶手的外部木梯。站台铺 20 × 6 块石板并留缝，走道上有铸铁长椅、站台煤气灯、站名牌、行李车、邮袋、木水桶、时刻表框、售票栏杆与饮水柱；站前广场有石水槽与铸铁水泵、双坡顶候车棚、玻璃电话亭、报栏、指路牌、带条纹棚布的市场摊和手推车。十五节货车各有侧滑门、端梯、制动轮、石料堆、锅炉零件箱与绳圈。

道路与掩体按以下约定分类：站房、站台、货棚、装卸台、机务段、水塔、信号楼、车厢、车挡、沙袋与货箱堆为硬掩体，同时阻挡炮弹；树篱、白杨与树干只提供掩护，炮弹可以从上方飞过；电线杆、信号柱、道口栏木与路牌不入障碍集合。障碍高度在 0.5 米网格上烘焙，超过 0.40 米即判定不可通行。

站场为虚构设定，站名、股道编号、货场规模与车厢编组均为本项目的美术与玩法设定，不对应具体车站或部队编制。选点时保证 AI 通道净宽不低于十米：主线与会让线之间留出十八米货场带，货场两端各留一条十六米宽的南北通道，出生位后方要求十四米长、三点三米宽的净空，两侧各备十四至十八个候选位。校验脚本见 `tests/test_orchard_maps.mjs` 与 `tests/test_bocage.py`。

导出脚本现在固定 `mathutils.noise` 的随机种子，因此同一份源码重烘焙得到逐字节一致的地面与模型。仓库里已发布的小镇资产早于该次改动，仍按原样保留；站场资产由带种子的脚本生成，可与源码逐字节比对。

站场建成的参考图留在 [review/](review/)：[站场全景](review/station-yard.png)（主线、会让线、站房、信号楼与货场）、[站台与信号楼](review/station-platform.png)、[货场与车厢](review/station-goods.png)、[站房近景](review/station-house.png)、[平交道口](review/station-crossing.png)、[站前广场](review/station-forecourt.png)、[机务段](review/station-depot.png)、[水塔](review/station-watertower.png)。八张图用 Blender 从 `drive-station.glb` 直接渲染，用于核对股道间距、站台标高、车厢落轨与建筑体量。

## 档案照片与许可



- `nara-191371.webp` 来自美国陆军通信兵照片 111-SC-191371，美国国家档案馆编号 219776905。摄于 1944 年 7 月 9 日，记录圣洛方向乡道上的谢尔曼和两辆受损的四号坦克。Commons 将其列为美国陆军公务作品、美国公有领域。本项目缩小并转为 WebP。[档案馆记录](https://catalog.archives.gov/id/219776905) · [扫描件与许可](https://commons.wikimedia.org/wiki/File:Two_damaged_German_Panzer_IV_and_an_American_M4_Sherman_near_Saint-L%C3%B4,_France._9_July_1944_%28111-SC-191371%29.jpg)
- `iwm-b6344.webp` 来自英军第 5 摄影队 J. Mapham 拍摄的 B 6344，帝国战争博物馆藏。摄于 1944 年 7 月 3 日，记录第 27 装甲旅维修场中的缴获车辆。Commons 标注为 PD-scan / PD-UKGov。本项目缩小并转为 WebP。[馆藏记录](https://www.iwm.org.uk/collections/item/object/205126441) · [扫描件与许可](https://commons.wikimedia.org/wiki/File:A_captured_German_PzKpfw_IV_tank_at_27th_Armoured_Brigade_workshops,_Normandy,_3_July_1944._B6344.jpg)
- `cannon-ref.flac` 截取自美国西点军校军乐团（USMA The Hellcats）实录 [01 Salute Cannon Reveille.ogg](https://commons.wikimedia.org/wiki/File:01_Salute_Cannon_Reveille.ogg) 的前段单发炮响（美国公有领域），供 [arcade_audio.py](arcade_audio.py) 叠加近距冲击波与闭锁声合成 75 mm / 88 mm 两种主炮音效。
- 查看器沿用项目内置 Three.js 和 meshoptimizer 解码器。两份许可证保存在 `runtime/vendor/` 并嵌入离线页。
