# Sketchfab tank reference models for the orchard battlefield

**English** | [中文](README.zh-CN.md)

The table below lists the appearance references of sixteen vehicles in the game. Download the official GLB from each work page and save it under `参考模型/Sketchfab-坦克/` using the name in the table. In Blender choose "File → Import → glTF 2.0" to open it.

| Vehicle and local file | Original work and author | Triangle count stated by Sketchfab | Download version |
| --- | --- | ---: | --- |
| Tiger II (Tiger King) (`tiger-ii.glb`) | [Tank Tiger 2](https://sketchfab.com/3d-models/tank-tiger-2-f23650309a294143a7811737ca314219) · panzer (maximus0075550) | 462,437 | 2K textures |
| US M4 Sherman (`m4-sherman-us.glb`) | [M4 Sherman](https://sketchfab.com/3d-models/m4-sherman-8766b7d04637437e884c511f89126a98) · barking_dogo | 279,188 | GLB with embedded textures, CC BY 4.0 |
| M24 Chaffee (`m24-chaffee.glb`) | [M24 Chaffee](https://sketchfab.com/3d-models/m24-chaffee-4f5e64590a514da2a6736fcac5c954e9) · buffinbag | 79,129 | 4K textures |
| M26 Pershing (`m26-pershing.glb`) | [M26 Pershing "Eagle 7" tank model V2](https://sketchfab.com/3d-models/m26-pershing-eagle-7-tank-model-v2-7a90f9f5250a4ab28c744684e7055558) · Artemis03 | 71,774 | GLB with embedded textures, CC BY 4.0 |
| Panzer IV (`panzer-iv.glb`) | [Panzer IV](https://sketchfab.com/3d-models/panzer-iv-098195c920b645e3af7ae7a744caeda2) · Greg McKechnie | 244,077 | 4K textures, named after the vehicle by the author |
| Tiger I (`tiger-i.glb`) | [German Armoured Division WWII Tiger Tank](https://sketchfab.com/3d-models/german-armoured-division-wwii-tiger-tank-a982b6e03db143a8aa299f59e30b0d1a) · drcrazrie | 139,453 | 4K textures |
| T-34-85 (`t-34-85.glb`) | [T-34-85 Soviet Tank](https://sketchfab.com/3d-models/t-34-85-soviet-tank-58d1ec1a786f4065a504da5ccf6fc7b5) · Federico Oviedo | 610,094 | The author states it is their own work made in Blender with Substance Painter, 4K textures |
| KV-1E (`kv-1-e.glb`) | [KV1-E WW2 Tank](https://sketchfab.com/3d-models/kv1-e-ww2-tank-a23d2ed121da474cb01dda6512c2fa9f) · Artieee | 173,719 | 3K textures |
| M15/42 (`m15-42.glb`) | [Italian M15/42 WW2 Tank](https://sketchfab.com/3d-models/italian-m1542-ww2-tank-fd4196a368d949e58abfc44251f39654) · jpo1703 | 305,245 | glTF with external textures, converted to a GLB with embedded textures |
| KV-2 (`kv-2.glb`) | [KV-2 Heavy Tank 1940](https://sketchfab.com/3d-models/kv-2-heavy-tank-1940-ba8b84d78c0a42038cf2eaa4210ef296) · Comrade1280 | 583,381 | glTF with external textures, converted to a GLB with embedded textures |
| M8 Greyhound (`m8-greyhound.glb`) | [M8 “Greyhound” for Minecraft Bedrock](https://sketchfab.com/3d-models/m8-greyhound-for-minecraft-bedrock-ccf2cc04e0734e02b3bff05e5208dee9) · Ivon852 | 27,384 | CC BY-SA 4.0 |
| Sd.Kfz. 222 (`sdkfz-222.glb`) | [[FREE] Sd.Kfz.222](https://sketchfab.com/3d-models/free-sdkfz222-7aefaad84f8d4b6488117a66b97cbfe8) · Ravrt | 13,407 | CC BY 4.0 |
| Humber Mk IV (`humber-iv.glb`) | [Humber Armoured Car game-ready asset](https://sketchfab.com/3d-models/humber-armoured-car-game-ready-asset-0d68b9291c704de5b340f9d39659a1f7) · Dominik Biały | 28,452 | CC BY 4.0 |
| Panhard 178 (`panhard-178.glb`) | [Panhard AMD 178 Low Poly Armored Car](https://sketchfab.com/3d-models/panhard-amd-178-low-poly-armored-car-bc5f11235f484d67993a9b0f864a69fa) · dailidgleb | 5,452 | CC BY 4.0 |
| Churchill Mk VII (`churchill-vii.glb`) | [Low Poly Churchill VII Tank WW2](https://sketchfab.com/3d-models/low-poly-churchill-vii-tank-ww2-bd140fe8aa32438ab712ce47762d968c) · LowPolyCount | 10,352 | CC BY 4.0 |
| French M4A2 (`m4a2.glb`) | [M4A2 Sherman](https://sketchfab.com/3d-models/m4a2-sherman-b1fe6a97c7fb454f9ba3e4570568f892) · barking_dogo | 256,111 | CC BY 4.0 |

The Tiger II carries 13 embedded textures, the Chaffee 12, the Panzer IV 15 and the Tiger I 8; the T-34-85 and the KV-1E come with their complete texture sets, all readable offline. The M15/42 and the KV-2 were converted from the Sketchfab glTF downloads with external textures by `tools/blender/bocage/gltf_to_glb.py` into GLB files with embedded textures (the KV-2 additionally has the ground plane `Plane001` that shipped with the model removed); the conversion preserves the author, the licence and the source link stored in `asset.extras`. The battle garage (`../../tools/blender/bocage/Orchard-motor-pool.blend`) has the turrets, the seats and the tracks rigged and can be driven by picking a vehicle in [Orchard Defense](../../tank-battle.html).

The adapted M8 Greyhound retains [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The other fifteen works use [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The project adapted the four scout cars’ scale, materials and moving parts. The table credits the artists and links their works.

Checked on 1 December 2026: of the 13 public works by the Tiger King author panzer, only "Tank Tiger 2" offers a download on Sketchfab. [Author's work page](https://sketchfab.com/maximus0075550/models)

The rights review for the M15/42 and the KV-2 excluded game-export models from WoT / War Thunder / Tanks Blitz / Call of Duty / Steel divided, versions carrying a "do not reupload" clause, photogrammetry versions and the commercial-texture versions of AK Interactive; only the two works in the table, whose authors state they are original, are used. The dimensions, the rigging and the historical inference for the two vehicles are described in the [garage notes](../../tools/blender/bocage/README.md#battle-garage).
