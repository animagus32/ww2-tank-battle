# Shanghai 1937 · Suzhou Creek Defense

**English** | [中文](README.zh-CN.md)

[Play Shanghai 1937](../../../shanghai.html) as the Chinese defenders of Suzhou Creek. Drive one of three starting tanks or command up to six. The same map lets you cross the iron bridge in either direction and explore both banks in every mode.

## Campaign and stage selection

Choose **Campaign** to play from dawn to night. After a victory, choose **Next** to advance. **Select stage** opens the city map. Click any pin or stage card to play that mission on its own. **Classic waves** starts the original untimed defense.

| Stage | Time | Objective |
| --- | --- | --- |
| Lanes at Dawn (`lanes`) | 06:30 · 225 s | Keep city health above zero through five waves on the north bank. |
| Suzhou Creek Bridge (`bridge`) | 11:30 · up to 230 s | Escort three pairs of trucks. At least four must reach the south bank. |
| Mill at Dusk (`mill`) | 17:30 · 240 s | Keep at least one of two power stations intact. |
| Harbor Lights (`port`) | 20:00 · up to 270 s | At least two ships must escape. Departures are scheduled at 90, 180 and 270 seconds. |
| Suzhou Creek (`classic`) | Untimed | Repel all five waves and keep city health above zero. |

The bridge and harbor missions finish once all trucks or ships are accounted for. Losing too many ends the mission immediately. A harbor victory opens a skippable departure scene.

**Retry** and **Next** restore all vehicles, city health and breakable scenery. Each stage starts with 150 supply. Only the tally of enemies stopped in completed stages carries forward. [The menu](../../../lib/shanghai-menu.mjs) stores the selected difficulty locally and saves stage victories and best scores separately for each difficulty. Existing records stay under Original. Mid-stage positions and replay logs last only for the current battle.

## Difficulty

Choose a difficulty before starting any mode. **Standard** is the default. A full-health enemy takes at least two hits on both Standard and Hard. The last group at the harbor also arrives sooner. The wave count, supply prices and time limits stay the same.

| Difficulty | Scout HP | Light HP | Guard HP | Hits from full health |
| --- | ---: | ---: | ---: | ---: |
| Original | 44 | 82 | 142 | 1–5 |
| Standard | 70 | 92 | 154 | 2–6 |
| Hard | 96 | 128 | 208 | 2–8 |

After a hit, the display shows the target's health before and after the hit and the total number of hits from your team. A vehicle already damaged by a teammate may go down on your first hit.

## Driving and command

Choose **Drive now** or **Command**. Press **C** to switch at any time. Click a portrait, press **1–6** or cycle with **Tab** to select another vehicle. The rest of the team continues to act.

- **Drive** with WASD, the arrow keys or the touch joystick. Hold the left mouse button to fire toward the pointer, or use **Space** for assisted fire. The low rear camera draws closer near buildings and dips under the bridge truss.
- **Camera** controls follow Orchard Defense. Press **V** or tap the lens button to cycle through Chase, Turret and Scope. Scroll to adjust chase distance or switch between 2× and 4× in Scope. Drag or use **Q / E** to look around. Press **X** to recenter. On desktop, **L** toggles mouse look and **Esc** releases the pointer.
- **Command** by selecting a friendly vehicle, then clicking a street or the minimap to move. Click an enemy to pursue it, press **F** to stop or double-click a friendly marker to take over. Click a gold objective marker to route to a nearby street. The dotted line shows the planned route.
- **Move directly from above** with WASD or the arrow keys. The selected tank moves relative to the screen, even after you rotate the map. Release the keys to resume automatic defense. Hold **Space** for assisted fire.
- **Service** a damaged tank inside one of six green circles. Three serve the north bank, two serve the mills and one serves the harbor. Press **R** to return to command and send the selected tank along the shortest available route to a circle. After one second without damage it recovers 30 health per second while inside.

The first wave arrives after 6 seconds. Later waves have an 8-second warning. The four missions follow fixed schedules. Classic waits for each wave to clear before the countdown. The five waves bring 9, 14, 18, 25 and 32 vehicles. Each one stopped earns 5 supply, with 50 more between waves. Use **Reserve +** to call German, American or Soviet tanks.

## Sound and radio

Sound starts when you enter battle. Use **Audio** to mute it, or open **Field guide** to adjust volume and toggle the Chinese radio separately. The game remembers these settings locally. The engine and tracks follow the selected vehicle. Stereo positioning follows the camera, including when looking around while driving. A river horn, tram bell and siren mark the streets and the approaching waves.

Bridge echoes, looms and dock sounds follow the listener. A horn and low strings join the final harbor wave. Web Audio synthesizes the effects locally. The commander, lookout, crew and transport dispatcher share 17 Mandarin lines. Distinct calls mark successive waves, convoys and departures. Repeated breach alerts have a longer cooldown. The voices use [Kokoro v1.1 zh](https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh) (Apache-2.0), with `zm_056`, `zm_030`, `zm_020` and `zf_024` from the [sherpa-onnx speaker mapping](https://k2-fsa.github.io/sherpa/onnx/tts/all/Chinese-English/kokoro-multi-lang-v1_1.html). The game and offline export include only the resulting WAV files. To regenerate them from the project root, run `rtk uv run --no-project tools/blender/shanghai/radio.py`. The script downloads and verifies the model on first use.

## Setting and models

The north-bank warehouse and the nearby bridge draw on the [Shanghai Sihang Warehouse Memorial](https://www.meet-in-shanghai.net/cn/jingan-district/shanghai-sixing-warehouse-antijapanese-war-memorial-hall-325416/). The pitched tile roofs, brick walls and stone doorways take cues from the city's [description of shikumen architecture](https://www.shanghai.gov.cn/hpfy/index.html). We condensed the river, three roads, mills, tram and shops into a miniature. The street plan, wave sequence, reinforcements from different years and opposing formations are fictional.

[The street layout](../../../lib/shanghai-field.mjs) defines the playable bounds, obstacles, service zones, district centers and breakable objects for movement, pathfinding and the [minimap](../../../lib/shanghai-radar.mjs). The north-bank streets connect at the tram junction, central crossing and quay. The bridge leads to two drive-through mill aisles in the west and three cargo berths in the east. [Mission settings](../../../lib/shanghai-missions.mjs) define starting positions, reserve arrivals, wave times, routes and objectives. Keep the field coordinates in sync with the Blender layout when moving buildings.

The project built the street scene in Blender. The light and elite pieces use Jesper Landin’s [Type 95 Ha-Go](https://sketchfab.com/3d-models/type-95-ha-go-9ebd80d2ea12441dae8e41ad695d939d). The six-wheel scout uses buh’s [Type 92 Chiyoda (outdated)](https://sketchfab.com/3d-models/type-92-chiyoda-outdated-023a2a67ae394f489be4c7800866dfcb), an interpretation based on surviving photographs. Both artists licensed their models under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The adaptations fit the street scale, separate the moving turrets, reduce mesh detail and pack the textures for offline play. The elite piece is an enlarged Ha-Go.

The defenders reuse the [Orchard vehicle library and credits](../../../参考模型/Sketchfab-坦克/README.md), including the project's existing rigging and materials. The credited works are [Panzer IV by Greg McKechnie](https://sketchfab.com/3d-models/panzer-iv-098195c920b645e3af7ae7a744caeda2), [M4 Sherman by barking_dogo](https://sketchfab.com/3d-models/m4-sherman-8766b7d04637437e884c511f89126a98) and [T-34-85 Soviet Tank by Federico Oviedo](https://sketchfab.com/3d-models/t-34-85-soviet-tank-58d1ec1a786f4065a504da5ccf6fc7b5) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Credits travel with the offline field guide.

[map.py](map.py) builds both banks in a single scene. [landmarks.py](landmarks.py) models Sihang Warehouse and the tram. [shopfronts.py](shopfronts.py) adds the shop bays and awnings. [bazaar.py](bazaar.py) builds the market stall, kiosk and rickshaws. [riverfront.py](riverfront.py) and [streetscape.py](streetscape.py) dress the bridge, quays, avenues and fictional skyline.

[south.py](south.py) lays out warehouses, cranes, loading tracks and a boiler house. [south_mills.py](south_mills.py) separates the factory shells from machinery and power units. [south_transport.py](south_transport.py) builds a reusable truck and three steamers. [The view](../../../lib/shanghai-view.mjs) sets each stage's camera, sunlight and fog. [The district renderer](../../../lib/shanghai-districts.mjs) controls lamps, fades roofs and bridge girders for visibility, and animates trucks, the ferry and departing ships.

[patina.py](patina.py) generates masonry and paving normal maps and bakes local occlusion into the `Courtyard light` vertex colors of static geometry. It skips gates, the ferry, trucks, steamers and power units to prevent lingering shadows. Preserve the active vertex colors on GLB export. [The web shader](../../../lib/shanghai-street.mjs) animates ripples on the simulation clock and approximates reflections from the bridge, banks and boat footprints.

## Rebuild

From the repository root, use Blender 5.3, Node.js, npm, ffmpeg and cwebp. Download both source GLBs from Sketchfab to the local reference directory using the commands below. The build uses the macOS STHeiti Medium font to generate sign geometry. For other systems, set `SHANGHAI_FONT` to a CJK font file. Run both scripts in their own background processes. They rely on [the shared mesh helper](../bocage/geometry.py).

For a map-only rebuild, run the `map.py` and `gltfpack` commands below. Set `SHANGHAI_PROJECT` for a different Blender project path or `SHANGHAI_OUT` for a different directory for `raw.glb`. If you change that directory, update the `gltfpack` input path too.

```sh
rtk python3 tools/blender/pearl-harbor/fetch_sketchfab.py --uid 9ebd80d2ea12441dae8e41ad695d939d --dir 参考模型/Sketchfab-上海 --out type-95-ha-go.glb
rtk python3 tools/blender/pearl-harbor/fetch_sketchfab.py --uid 023a2a67ae394f489be4c7800866dfcb --dir 参考模型/Sketchfab-上海 --out type-92-chiyoda.glb
rtk /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python-exit-code 1 --python tools/blender/shanghai/map.py
rtk /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python-exit-code 1 --python tools/blender/shanghai/miniatures.py
rtk npx -y gltfpack@1.3.0 -i dist/shanghai-review/raw.glb -o runtime/shanghai/map.glb -cc -kn -km -vp 16 -vt 16
rtk make shanghai-exhibit
```

`Suzhou-Creek.blend`, `scout.blend` and `light.blend` stay local. The game reads [map.glb](../../../runtime/shanghai/map.glb), [scout.glb](../../../runtime/shanghai/scout.glb) and [light.glb](../../../runtime/shanghai/light.glb). Keep named nodes separate, including `GEO-Arch0` through `GEO-Arch2`, `GEO-Shell0` and `GEO-Shell1`, `GEO-Power0` and `GEO-Power1`, `GEO-Stall`, `GEO-Ferry`, `GEO-Convoy` and `GEO-Steamer0` through `GEO-Steamer2`. Preserve each tank’s `Crown` pivot. Blender +Y points north and maps to −Z on the web. [The cover](../../../runtime/shanghai/cover.webp) is a capture of the title camera without the interface.

After rebuilding, reopen the packed project and check the bridge and mill aisles from above and at street level. Test the roof cutaways, evening lamps and ship departures in the browser and offline export.

## Destruction and playback

[The simulation](../../../lib/shanghai-sim.mjs) advances 30 ticks per second. Three barricades and their gates can collapse. Direct hits and nearby explosions can break 28 other objects, including stalls, timber barriers, brick walls, lamps, railing sections, windows and crates. Destroyed barricades, stalls, timber barriers and brick walls open up routes for the rest of the stage. Buildings and the bridge span stay intact.

[Street props](../../../lib/shanghai-props.mjs) and [effects](../../../lib/shanghai-fx.mjs) use the event time to reconstruct falling lamps, bouncing fragments, dust and scorch marks.

The simulation records movement after resolving vehicle collisions. A shared ring buffer holds the last 640 pairs of track marks, each visible for up to 14 seconds. Replay and seeking rebuild the marks tick by tick, preserving intermediate steps even at double speed.

Choose **Map** or **Bridge** to orbit and zoom. Press **P** and choose **Replay**, or open it from the results screen. Drag the timeline to pause at a specific tick. The stage ID, difficulty, rules version (`3`) and input log reconstruct this stage, including repairs, bridge crossings, departures and damage. Version `2` logs use Original. Cycle through 1×, 2× and 0.5×. **Back** restores the original battle or results. Review before retrying, advancing or returning to stage selection.

`make shanghai-exhibit` writes a self-contained `dist/shanghai.html`. On macOS, `make tank-mac` includes it under **Scenes → Shanghai · Suzhou Creek Defense**. Both use the same WebGL 2 renderer. The desktop app adds local launch and navigation, with the same destruction model.
