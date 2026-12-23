# WWII Tank Battle · Normandy Orchard

Choose from 17 armored vehicles and fight across five maps in Orchard Defense. Explore the 3D exhibit, race in the rally or watch a 54-second orchard encounter.

**English** | [中文](README.zh-CN.md)

[![Play Now](https://img.shields.io/badge/Play_Now-Live_Demo-2ea44f?style=for-the-badge)](https://animagus32.github.io/ww2-tank-battle/tank-battle.html) [![Offline HTML](https://img.shields.io/badge/Download-Offline_HTML-1f6feb?style=for-the-badge)](https://github.com/animagus32/ww2-tank-battle/releases/latest) [![License: MIT](https://img.shields.io/badge/License-MIT-blue?style=for-the-badge)](LICENSE)

[![WWII Tank Battle · Normandy Orchard](docs/media/tank-battle.gif)](https://animagus32.github.io/ww2-tank-battle/tank-battle.html)

WWII Tank Battle · Normandy Orchard is a standalone repository in the [WWII Fleets & Tank Battle](https://github.com/animagus32/ww2-fleet-core) series. It shares the core runtime, i18n, and loader modules while running independently.

## Highlights

- 17 playable WWII armored vehicles across 6 nations (M4 Sherman, M24 Chaffee, M26 Pershing, Panzer IV, Tiger I, Tiger II, T-34-85, KV-1E, KV-2, M15/42, M8, Sd.Kfz. 222, Humber Mk IV, Panhard 178, Churchill Mk VII, M4A2 Sherman, T17E1 Staghound) with 1v1–6v6 squad rosters and 5 switchable maps
- Each solo match opens with a 20.48-second tour set to *Front at Dawn*. Click the scene or press **Space** or **Enter** to skip straight to the chase camera. The match clock starts after the preview. Press **C** for tactical command.
- Choose from four difficulty levels, five waves of Elimination or six waves of Town Defense. The Respawn score target defaults to 3,000 and can range from 100 to 10,000.
- Buildings break apart in sections. Falling debris, changing cover and new routes follow the damage on the map.
- Both sides can collect a health pack for two armor points. A pack can spawn every 20 seconds and lasts 40 seconds. Field repair fixes damaged components.
- Per-tank real-engine Web Audio synthesis (radial, V8, Maybach V12, Soviet V-2 diesel clatter), electric/hydraulic turret traverse motors, and caliber-scaled gun blast & recoil
- Armor-angle penetration, slope ricochets, module hits (tracks/engine/turret), and ammo-rack detonation
- Fast on-demand loading (Meshopt + EXT_texture_webp) plus standalone single-file offline HTML releases
- The offline Mac app includes Orchard Defense, the rally, the exhibit and the short film. Build it on macOS with `make tank-mac`.
- Zero build step: vanilla HTML, CSS, ES Modules, WebGL 2, and procedural/Blender-rebuilt assets

## Play & explore online

| Page | Contents |
| --- | --- |
| [**Orchard Crossroads · Tank Encounter**](https://animagus32.github.io/ww2-tank-battle/bocage.html) | Eight tanks on two lanes in a 54-second film |
| [**Orchard Defense · Tank Battle**](https://animagus32.github.io/ww2-tank-battle/tank-battle.html) | 17 WWII armored vehicles across 6 nations, 1v1–6v6 battles on 5 maps |
| [**Orchard Armor · Tank Exhibit**](https://animagus32.github.io/ww2-tank-battle/tank-exhibit.html) | Inspect the 17 vehicles, turrets, tracks and firing demos |
| [**Moulin Rally · Tank Racing**](https://animagus32.github.io/ww2-tank-battle/tank-race.html) | Race four tanks over three laps with nitro strips and arcade cannons |

## Online play for two

To play with a friend, open [Iron Duel](tank-battle.html) on the hosted site and select **Play online → Create a room**. Share the invite link or six-digit code privately. Your friend selects **Join room**, picks a tank and clicks **Ready**. The host chooses the map and starts the battle. Choose a duel, 6v6 with five AI escorts each, or co-op against four AI tanks. Press **P** to pause or resume for both players.

The host's browser runs the match. Keep the page open. Both browsers use the public PeerJS Cloud service to set up a direct WebRTC connection. No account, API key or separate game server is needed. A peer can see your IP address, so invite only people you trust. The game tries to reconnect for 30 seconds after a dropout. Some networks block direct connections and the game has no TURN relay. The offline export keeps solo play available.

## Running locally

Requires Python 3.13, `make` and a modern browser with WebGL 2 and JSON module imports. The front end uses plain HTML, CSS and JavaScript modules, so there is no build step.

```sh
make setup
make run
```

Open <http://127.0.0.1:8023/>. The server only listens on the loopback interface; run `make run PORT=8024` to use another port.

This repository does not provide a large-model decision endpoint; the pages only need the local static server.

## Offline exhibits

The offline exhibits pack the page, 3D models, textures, and audio into a standalone HTML file that opens straight from disk: `bocage.html`, `tank-battle.html`, `tank-exhibit.html`, `tank-race.html`.

```sh
make bocage-exhibit
```

Pre-built offline files are available on the [GitHub Releases](https://github.com/animagus32/ww2-tank-battle/releases/latest) page. Blender source projects are excluded from releases; rebuild commands live in [tools/blender/](tools/blender/).

## Development and modelling

```sh
make check
```

This runs the Python and Node.js tests and checks the working diff for whitespace problems.

- Page logic, exhibits and replays, the WebGL scenes and the bilingual interface: [lib/](lib/)
- The GLB models, textures, audio and third-party runtime libraries the pages read: [runtime/](runtime/)
- The offline export scripts, the Blender sources and the modelling notes: [tools/](tools/)
- The Node tests for battles, scenes and replays, and the Python service and export checks: [tests/](tests/)

The modelling notes record the archival basis, the reconstruction choices and the rebuild commands. Native Blender projects (`.blend`) are large and are not published with the repository; they can be rebuilt from the sources. Running the pages and exporting the offline exhibits uses the assets under `runtime/`.

## Modelling notes

| Document | English | 中文 |
| --- | --- | --- |
| Normandy orchard · tank and scene modelling notes | [English](tools/blender/bocage/README.md) | [中文](tools/blender/bocage/README.zh-CN.md) |
| Sketchfab tank reference models and licences | [English](参考模型/Sketchfab-坦克/README.md) | [中文](参考模型/Sketchfab-坦克/README.zh-CN.md) |


## Kernel snapshot

This repository carries a snapshot of [ww2-fleet-core](https://github.com/animagus32/ww2-fleet-core): `7bacbd1b8c1ee16c29189767c5d4fdbff8687cbd`. The tank build filters `lib/i18n/en.mjs` to omit retired map text. The manifest records the resulting file. The kernel files sit at **the same relative paths**, so module references and asset manifests need no rewriting.

- Snapshot manifest: [vendor/core-manifest.json](vendor/core-manifest.json) (per-file sha256)
- Shared sea textures: `runtime/fleet/`; third-party runtime and licences: `runtime/vendor/`

Change the kernel in the source workspace and re-materialise this repository; do not edit snapshot files here.

## Explore the series

| Repository | Contents | Live site |
| --- | --- | --- |
| [ww2-fleet-core](https://github.com/animagus32/ww2-fleet-core) | The browser kernel shared by the WWII fleet and land exhibitions: i18n, the Three.js runtime, model and sea loading, audio and projection helpers, shared sea textures and the modelling method. | [Live Site](https://animagus32.github.io/ww2-fleet-core/) |
| [ww2-fleet-midway](https://github.com/animagus32/ww2-fleet-midway) | Midway, June 1942: a three-dimensional exhibit of Akagi and Yorktown, carrier aircraft and flight deck operations, plus a replayable single-player fleet duel. | [Live Site](https://animagus32.github.io/ww2-fleet-midway/) |
| [ww2-fleet-denmark](https://github.com/animagus32/ww2-fleet-denmark) | The Denmark Strait, 24 May 1941: a model exhibit of Hood, Prince of Wales, Prinz Eugen and Bismarck, plus a battle replay that follows the historical timeline. | [Live Site](https://animagus32.github.io/ww2-fleet-denmark/) |
| [ww2-fleet-yamato](https://github.com/animagus32/ww2-fleet-yamato) | Yamato as she was in April 1945: close views of the bridge, forward deck, stern and waterline, a side-by-side comparison with Haruna at the same scale, and a version merged from two source models. | [Live Site](https://animagus32.github.io/ww2-fleet-yamato/) |

## Sources, credits and licence

The exhibit pages and the matching Blender notes list the photographs, models and reference material they rely on. When reusing third-party assets, follow the licence and attribution of the original work. The original code in this repository is MIT licensed — see [LICENSE](LICENSE); third-party assets keep their own terms.

- The browser runtime licences ship with the library files: [Three.js](runtime/vendor/three.LICENSE) · [meshoptimizer](runtime/vendor/meshoptimizer.LICENSE) · [Yuka](runtime/vendor/yuka.LICENSE)
- Reference model credits and download sources: [参考模型/](参考模型/) (folder name kept from source project).
