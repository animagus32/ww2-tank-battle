# WWII Fleets · Normandy Orchard

Normandy, summer 1944: a 54-second orchard tank encounter, an armour exhibit of the campaign vehicles, and a tank battle across two switchable battlefields.

**English** | [中文](README.zh-CN.md)

Repository: <https://github.com/animagus32/ww2-fleet-orchard> ·
Live site: <https://animagus32.github.io/ww2-fleet-orchard/>

WWII Fleets · Normandy Orchard is a standalone repository of the WWII Fleets project. It shares one browser kernel with the other scenes — see [ww2-fleet-core](https://github.com/animagus32/ww2-fleet-core).

## Pages

| Page | Contents |
| --- | --- |
| [Orchard Crossroads · Tank Encounter](bocage.html) | Eight tanks on two lanes in a 54-second film |
| [Orchard Defense · Tank Battle](tank-battle.html) | Configure squads and battle in a Normandy town |
| [Orchard Armor · Tank Exhibit](tank-exhibit.html) | Inspect the tanks, turrets, tracks and firing demos |

## Running locally

Requires Python 3.13, `make` and a modern browser with WebGL 2 and JSON module imports. The front end uses plain HTML, CSS and JavaScript modules, so there is no build step.

```sh
make setup
make run
```

Open <http://127.0.0.1:8023/>. The server only listens on the loopback interface; run `make run PORT=8024` to use another port.

This repository does not provide a large-model decision endpoint; the pages only need the local static server.

## Offline exhibits

The offline exhibits pack the page, the models, the textures and the audio into a single HTML file that opens straight from the browser. This repository ships the following offline exhibits: `bocage.html`, `tank-battle.html`, `tank-exhibit.html`.

```sh
bocage-exhibit: ## 导出诺曼底坦克沙盘与对战
	$(PYTHON) tools/export_bocage.py
```

Every exhibit is also distributed as a GitHub Release attachment. The Blender projects are not part of the release; the rebuild commands live in the modelling notes under [tools/blender/](tools/blender/).

## Development and modelling

```sh
make check
```

This runs the Python and Node.js tests and checks the working diff for whitespace problems.

- Page logic, exhibits and replays, the WebGL scenes and the bilingual interface. [lib/](lib/)
- The GLB models, textures, audio and third-party runtime libraries the pages read. [runtime/](runtime/)
- The offline export scripts, the Blender sources and the modelling notes. [tools/](tools/)
- The Node tests for battles, scenes and replays, and the Python service and export checks. [tests/](tests/)

The modelling notes record the archival basis, the reconstruction choices and the rebuild commands. The native Blender projects (`.blend`) are large and are not published with the repository; they can be rebuilt from the sources. Running the pages and exporting the offline exhibits uses the assets under `runtime/`.

## Modelling notes

| Document | English | 中文 |
| --- | --- | --- |
| Normandy orchard · tank and scene modelling notes | [English](tools/blender/bocage/README.md) | [中文](tools/blender/bocage/README.zh-CN.md) |
| Sketchfab tank reference models and licences | [English](参考模型/Sketchfab-坦克/README.md) | [中文](参考模型/Sketchfab-坦克/README.zh-CN.md) |


## Kernel snapshot

This repository carries a snapshot of [ww2-fleet-core](https://github.com/animagus32/ww2-fleet-core): 5353439bc005fa07d412c99ae475a2f31cc926d4. The kernel files sit at **the same relative paths**, so module references and asset manifests need no rewriting.

- Snapshot manifest: [vendor/core-manifest.json](vendor/core-manifest.json) (per-file sha256)
- Shared sea textures: `runtime/fleet/`; the third-party runtime and its licences: `runtime/vendor/`

Change the kernel in the project workspace and re-materialise this repository; do not edit the snapshot files here.

## Sources, credits and licence

The exhibit pages and the matching Blender notes list the photographs, models and reference material they rely on. When reusing third-party assets, follow the licence and attribution of the original work. The original code in this repository is MIT licensed — see [LICENSE](LICENSE); third-party assets keep their own terms.

- The browser runtime licences ship with the library files. [Three.js](runtime/vendor/three.LICENSE) · [meshoptimizer](runtime/vendor/meshoptimizer.LICENSE) · [Yuka](runtime/vendor/yuka.LICENSE)
- Reference model credits and download sources: [参考模型/](参考模型/) (the folder name is kept from the source project).
