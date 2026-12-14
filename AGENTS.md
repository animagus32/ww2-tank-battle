# AGENTS.md

本仓库是「二战舰队」项目的 **二战坦克大战 · 诺曼底果园与苏州河防线** 子仓库。代码真相源在项目工作区，本仓库由发布脚本物化生成；改动请在工作区完成后再重新发布，不要单独手改这里生成的文件。

## 目录职责

- 页面：bocage.html、tank-battle.html、shanghai.html、tank-exhibit.html、tank-race.html。
- `lib/`：场景逻辑与内核快照。内核文件由 [ww2-fleet-core](https://github.com/animagus32/ww2-fleet-core) 提供，相对路径与内核仓库一致。
- `runtime/`：网页读取的 GLB 模型、贴图、音频；`runtime/fleet/catalog.json` 是本仓库的无（不使用舰队清单）。
- `tools/`：离线导出脚本与可重建的 Blender 源码、建模说明。
- `tests/`：Python 与 Node 测试。

## 常用命令

```sh
make setup                       # 创建项目自己的 .venv
make run                         # http://127.0.0.1:8023/
make check                       # Python、Node 测试和 Git diff 空白符检查
make bocage-exhibit           # 导出诺曼底坦克沙盘与对战
make shanghai-exhibit         # 导出淞沪会战 · 苏州河防线
```

## 文档语言

- 面向读者的文档**默认英文、中文另存一份**：`README.md` 是英文版，`README.zh-CN.md` 是中文版；建模说明同样遵循「英文为原路径，中文为 `<同名>.zh-CN.md`」，两份顶部互相给出语言链接。
- 新增或修改读者文档时同步给出两个版本。翻译保留舰名、机型、文件名、命令、编号、日期与数值原样，术语与 `README.md` 已确立的译法一致。
- 本文件与 `skills/` 面向协作者与工具链，保持中文，不做双语拆分。

## 修改与验证

- 保持本机监听、Host / Origin 校验、静态白名单和 JSON 请求大小限制。
- 前端没有构建步骤：新增模块时用仓库内相对路径引用，内核文件必须保持与内核仓库相同的相对路径。
- 离线展品必须自包含：导出后用浏览器直接打开 `dist/` 下的 HTML 验证，并确认其中的模型与音频可加载。
- 本仓库没有大模型决策接口，不要在页面里加入远端密钥。
- 精修飞机或舰艇时先核对亚型和档案照片，把可重建改动写入 Blender 源码，在建模说明中记录参考和推定。检查正视、侧视、俯视与近景，再导出 GLB。
- 保留史料来源和第三方许可证。

## 内核同步

- 内核快照版本：54110c75ebb0125f30b1cbba3ed37cf72306985a；逐文件哈希见 `vendor/core-manifest.json`。
- 升级内核：先在项目工作区改内核 → 重新物化本仓库 → 跑 `make check` → 发布。
- 本仓库的页面若引用其他场景的页面，使用 `https://animagus32.github.io/<仓库名>/` 形式的绝对地址。
