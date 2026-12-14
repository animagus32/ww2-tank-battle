# 淞沪会战 · 苏州河防线

[English](README.md) | **中文**

在[战役页面](../../../shanghai.html)率中国守军保卫苏州河。开局有三辆坦克，可任选一辆驾驶，也可切到俯视指挥，调度最多六辆车。所有模式共用一张地图，均可沿铁桥往返两岸。

## 连续战役与自由选关

选择「连续战役」，从清晨打到夜晚，每关胜利后点「下一关」继续。选择「自由选关」打开全图，点击任意地标或关卡卡片即可单独挑战。「经典五波」保留原版不限时守城。

| 关卡 | 时刻与时长 | 胜利条件 |
| --- | --- | --- |
| 里弄晨雾（`lanes`） | 06:30 · 225 秒 | 抵御北岸五波来袭，城防始终大于零。 |
| 苏州河铁桥（`bridge`） | 11:30 · 最长 230 秒 | 护送三批运输车，每批两辆，至少四辆抵达南岸。 |
| 纱厂余晖（`mill`） | 17:30 · 240 秒 | 两处供电设施至少保住一处。 |
| 码头灯火（`port`） | 20:00 · 最长 270 秒 | 三艘船在第 90、180、270 秒依次离港，至少两艘安全撤离。 |
| 苏州河防线（`classic`） | 不限时 | 击退全部五波来袭，城防仍大于零。 |

铁桥和码头任务会等到所有车辆或船只都有结果再结算。若损失过多、已无法达标，则立即判负。码头胜利后播放可跳过的离港镜头。

「重试本关」和「下一关」都会重置车辆、城防和可破坏的场景物件。每关初始补给为 150 点，只有已通关的击退数计入后续关卡的战役总成绩。[选关菜单](../../../lib/shanghai-menu.mjs)会在本机记住难度选择，并按难度分别保存各关通关状态和胜局最高击退数。已有战绩保留在「原版」下。局内位置与回放记录只在当前战局保留。

## 难度

各模式都可以在开局前选择难度，默认「标准」。标准和困难下，满耐久敌车至少需要两次命中，码头最后一批敌车也会更早抵达。波次数、补给价格和任务时限保持不变。

| 难度 | 装甲车耐久 | 轻型坦克耐久 | 加强型耐久 | 从满耐久到击退所需命中次数 |
| --- | ---: | ---: | ---: | ---: |
| 原版 | 44 | 82 | 142 | 1–5 |
| 标准 | 70 | 92 | 154 | 2–6 |
| 困难 | 96 | 128 | 208 | 2–8 |

命中后，画面会显示敌车本次受击前后的耐久和累计命中次数。友车的命中也计入总数，所以你第一次打中已经受损的敌车时就可能将它击退。

## 驾驶与指挥

开局选择「直接驾驶」或「俯视指挥」，随时按 **C** 切换。点击头像、按 **1–6** 或用 **Tab** 轮换车辆，其余友车会继续行动。

- **驾驶**时使用 WASD、方向键或触屏摇杆。按住鼠标左键朝指针方向射击，或按住空格辅助开火。默认从车尾低机位跟拍，进入窄巷时镜头会收近，过桥时会降到钢梁下方。
- **视角**按 **V** 或点镜头按钮，在跟车、炮塔、瞄准镜之间轮换。滚轮可调跟车距离，在瞄准镜下切换 2× 和 4×。拖动画面或按 **Q / E** 环视，按 **X** 回正。桌面端按 **L** 开关鼠标环视，按 **Esc** 释放鼠标。
- **指挥**时先选友车，再点街道或小地图下达移动命令。点敌车追击，按 **F** 停车，双击友车标记接管驾驶。点金色任务标记可前往目标附近的街道。地面虚线显示行驶路线。
- **俯视操控**时，用 WASD 或方向键直接移动所选车辆。即使旋转地图，车辆也会按画面方向移动。松开按键恢复自动防守，按住空格辅助开火。
- **维修**时驶入绿色圆圈。全图共六处，北岸三处、南岸纱厂两处、码头一处。按 **R** 可切回指挥视角，让所选车辆按最短可行路线前往维修区。连续 1 秒未受损后，车辆在圈内每秒恢复 30 点耐久。

首波在开局 6 秒后抵达，后续各波提前 8 秒预告。四关各按固定时间表推进，经典模式在清完一波后才开始倒计时。五波分别有 9、14、18、25、32 辆车。每击退一辆获得 5 点补给，波次之间另补给 50 点。点「增援 +」可调入德、美、苏式坦克。

## 声音与电台

进入战斗后开始播放声音。点击右上角的声音按钮可静音，打开「战役说明」可以调节音量或单独关闭中文电台。偏好保存在本机。发动机和履带声跟随所选车辆变化，左右声道随镜头朝向变化，驾驶时也可以转头辨别声音方向。江轮汽笛、电车铃和防空警报分别提示河岸、街区和即将到来的攻势。

钢桥的回响、纱厂的织机声和码头的装卸声按位置混合。最后一波可听到低音弦乐与号声。环境与战斗音效由 Web Audio 在本机合成。17 条中文电台对白按角色分配给指挥员、观察员、后勤和运输联络员。过桥、来袭和离港时会根据进度换词，连续告急时会留出间隔。对白采用 [Kokoro v1.1 zh](https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh)（Apache-2.0）与 [sherpa-onnx 音色表](https://k2-fsa.github.io/sherpa/onnx/tts/all/Chinese-English/kokoro-multi-lang-v1_1.html)中的 `zm_056`、`zm_030`、`zm_020`、`zf_024` 合成。游戏和离线包只需生成的 WAV 文件。若需重新生成，在项目根目录运行 `rtk uv run --no-project tools/blender/shanghai/radio.py`，首次运行会下载并校验模型。

## 场景与模型

北岸仓库与临河桥梁的位置参考[上海四行仓库抗战纪念馆](https://www.meet-in-shanghai.net/cn/jingan-district/shanghai-sixing-warehouse-antijapanese-war-memorial-hall-325416/)。砖墙、石门框与坡瓦顶参考上海市政府对[石库门营造技艺](https://www.shanghai.gov.cn/hpfy/index.html)的介绍。地图把河道、三条街、工厂、电车和商铺压缩到一座微缩街区。路网、进攻波次、跨年代混编援军与来袭车队编成均为架空设定。

[街区布局](../../../lib/shanghai-field.mjs)为驾驶、寻路和[小地图](../../../lib/shanghai-radar.mjs)统一定义地图边界、障碍、维修圈、片区中心及可破坏物。北岸三条主街可从电车路口、中央横街和码头互通。过桥后，西侧两座纱厂可沿中央通道穿行，东侧设有三处货运泊位。[任务配置](../../../lib/shanghai-missions.mjs)定义初始位置、增援入口、波次时间、路线和任务目标。若在 Blender 中移动建筑，请同步调整街区坐标。

街区由本项目用 Blender 建模。日军轻型坦克采用 Jesper Landin 的[九五式轻战车](https://sketchfab.com/3d-models/type-95-ha-go-9ebd80d2ea12441dae8e41ad695d939d)，加强型沿用放大的同款模型。六轮侦察车采用 buh 根据留存照片绘制的[九二式千代田装甲车](https://sketchfab.com/3d-models/type-92-chiyoda-outdated-023a2a67ae394f489be4c7800866dfcb)。两位作者均以 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 授权。项目按街区比例调整尺寸，分离可回转炮塔，简化网格，并打包离线贴图。

守方沿用[果园车库与模型署名](../../../参考模型/Sketchfab-坦克/README.zh-CN.md)，保留项目已有的绑定和材质。署名作品为 Greg McKechnie 的 [Panzer IV](https://sketchfab.com/3d-models/panzer-iv-098195c920b645e3af7ae7a744caeda2)、barking_dogo 的 [M4 Sherman](https://sketchfab.com/3d-models/m4-sherman-8766b7d04637437e884c511f89126a98) 和 Federico Oviedo 的 [T-34-85 Soviet Tank](https://sketchfab.com/3d-models/t-34-85-soviet-tank-58d1ec1a786f4065a504da5ccf6fc7b5)，许可为 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。离线战役说明保留署名。

[map.py](map.py) 在同一场景中构建两岸。[landmarks.py](landmarks.py) 制作四行仓库和电车，[shopfronts.py](shopfronts.py) 补齐铺面和卷篷，[bazaar.py](bazaar.py) 制作北岸摊位、报亭和黄包车。[riverfront.py](riverfront.py) 与 [streetscape.py](streetscape.py) 布置河桥、码头、行道树和虚构的天际线。

[south.py](south.py) 布置南岸仓库、吊机、装卸轨道和锅炉房。[south_mills.py](south_mills.py) 将厂房外壳、内部机具与供电设施分别建模。[south_transport.py](south_transport.py) 制作可复用的运输车和三艘轮船。[视图模块](../../../lib/shanghai-view.mjs) 设置各关机位、日光和雾色。[片区渲染模块](../../../lib/shanghai-districts.mjs) 控制灯光，淡化遮挡视线的厂房屋顶和桥梁桁架，并驱动运输车、渡船与轮船离港动画。

[patina.py](patina.py) 生成砖石和路面的法线贴图，并将静态几何的局部遮蔽烘焙到 `Courtyard light` 顶点色。门楼、渡船、运输车、轮船和供电设施不参与烘焙，以免留下固定阴影。导出 GLB 时保留活动顶点色。[网页着色器](../../../lib/shanghai-street.mjs) 根据局内时间生成河面波纹，按桥梁、岸线和船体的位置近似倒影。

## 重建

从仓库根目录运行，需要 Blender 5.3、Node.js、npm、ffmpeg 和 cwebp。前两条命令从 Sketchfab 下载原始 GLB 至本地参考目录。招牌几何由 macOS 的 STHeiti Medium 字体生成。其他平台可把 `SHANGHAI_FONT` 指向支持中文的字体文件。两个脚本各自使用独立后台进程，复用[共用网格工具](../bocage/geometry.py)。

只需重建街区时，运行下方的 `map.py` 和 `gltfpack` 两条命令即可。用 `SHANGHAI_PROJECT` 指定另一份 Blender 工程路径，用 `SHANGHAI_OUT` 指定 `raw.glb` 的输出目录。更改目录时同步调整 `gltfpack` 的输入路径。

```sh
rtk python3 tools/blender/pearl-harbor/fetch_sketchfab.py --uid 9ebd80d2ea12441dae8e41ad695d939d --dir 参考模型/Sketchfab-上海 --out type-95-ha-go.glb
rtk python3 tools/blender/pearl-harbor/fetch_sketchfab.py --uid 023a2a67ae394f489be4c7800866dfcb --dir 参考模型/Sketchfab-上海 --out type-92-chiyoda.glb
rtk /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python-exit-code 1 --python tools/blender/shanghai/map.py
rtk /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python-exit-code 1 --python tools/blender/shanghai/miniatures.py
rtk npx -y gltfpack@1.3.0 -i dist/shanghai-review/raw.glb -o runtime/shanghai/map.glb -cc -kn -km -vp 16 -vt 16
rtk make shanghai-exhibit
```

`Suzhou-Creek.blend`、`scout.blend`、`light.blend` 仅留在本机。游戏加载 [map.glb](../../../runtime/shanghai/map.glb)、[scout.glb](../../../runtime/shanghai/scout.glb) 和 [light.glb](../../../runtime/shanghai/light.glb)。请保留独立命名节点，包括 `GEO-Arch0` 至 `GEO-Arch2`、`GEO-Shell0` 和 `GEO-Shell1`、`GEO-Power0` 和 `GEO-Power1`、`GEO-Stall`、`GEO-Ferry`、`GEO-Convoy`、`GEO-Steamer0` 至 `GEO-Steamer2`，以及车辆的 `Crown` 转轴。Blender 的 +Y 朝北，导出网页后对应 −Z。[首页封面](../../../runtime/shanghai/cover.webp)取自隐藏界面的开场机位。

重建后重新打开打包工程，从俯视和街面视角检查桥面及纱厂通道，再在线上页面和离线包中核对屋顶淡出、暮色灯光和轮船离港效果。

## 破坏与回放

[模拟规则](../../../lib/shanghai-sim.mjs)每秒推进 30 步。三处街垒和对应门楼可以倒塌。此外，直接命中或附近爆炸可破坏 28 个物件，包括摊位、木栏、砖墙、路灯、桥栏、玻璃窗和木箱。街垒、摊位、木栏和砖墙损毁后，原先占用的位置在本关内持续开放。主体建筑和桥面保持完整。

[街道物件](../../../lib/shanghai-props.mjs)与[破坏效果](../../../lib/shanghai-fx.mjs)按事件时间重现路灯倾倒、碎块弹落、扬尘与焦痕。

模拟在车辆碰撞结算后记录移动轨迹，全场循环保存最近 640 对履带痕，每对最多显示 14 秒。回放和拖动时间轴时按模拟步重建痕迹，倍速播放也会保留中间轨迹。

选择「俯视」或「河桥」可环视、缩放。按 **P** 暂停后选择「战斗回放」，也可从结算页进入。拖动时间轴会暂停在对应模拟步。游戏根据关卡编号、难度、规则版本（`3`）和操作记录重现本关的车辆移动、维修、过桥、离港与场景破坏。版本 `2` 的回放使用原版数值。倍速按钮可切换 1×、2× 和 0.5×。点「返回战局」回到原战局或结算页。请在重试、进入下一关或返回选关前查看回放。

`make shanghai-exhibit` 生成可断网运行的 `dist/shanghai.html`。macOS 使用 `make tank-mac` 打包，打开后选择 **场景 → 淞沪会战 · 苏州河防线**。两版使用同一套 WebGL 2 渲染和破坏效果，桌面版另有本机启动入口和场景菜单。
