# Orchard Crossroads · Le Verger

**English** | [中文](README.zh-CN.md)

A Normandy orchard sandbox in the summer of 1944. Four Shermans and four Panzer IVs enter parallel country roads from either end; the winery, the hay meadow on the south side and the fruit tree rows on the north side mark out the distance covered by the column. The sandbox is about 83 × 36 metres. The village, the callsigns, the positions of the column and the order of contact are artistic settings.

## Project and screening

- The editable Blender 5.3 project (`Le-Verger.blend`) is arranged at 24 frames per second over a timeline of frames 0–1296. The initial modelling viewport looks from behind and above the leading Sherman, and the eleven camera markers of the film handle the editing. Playing again from frame 0 shows the column driving in, the Panzer IVs reversing and the camera pulling back.
- The [54-second film](../../../runtime/bocage/le-verger-film.mp4) is a 1080p H.264 video with a stereo audio track. The picture is exported from the web three-dimensional exhibit by Blender frame number.
- The [interactive exhibit](../../../bocage.html) supports the director camera, the chase cameras on the two leading vehicles and an overview of the sandbox. The timeline can be dragged, at half speed, at normal speed or at double speed. The sound effects play when "Sound on" is set. The interactive version and the offline version sample the same set of GLB curves by absolute time.
- The eight vehicles each have their own hull, turret, recoiling gun tube and two tracks. The wheels on the left and right of the same axle turn in pairs, and the track loops once for every link of travel. Each type shares its static meshes and textures. Each vehicle has its own callsign, track phase and animation curves. The colour textures of the vehicles and the ground, the normal maps for the paint and the canvas, and the audio are packed into the Blender project.
- [Orchard Defense · Tank Battle](../../../tank-battle.html) keeps the winery, the country road and the fruit trees of the short film and expands them around [town.py](town.py) into a 200 × 140 metre Norman stone-built small town, with a church bell tower on the north side, a cobbled central square on the south side (a fountain monument and the town hall), a main street of 3 by 5 blocks, about 20 buildings and ruins, and 12 breakable brick road blocks. By default the camera follows the tank from behind and above, V cycles through the chase, first-person turret and gunner sight views (use the wheel or the on-screen button for 2× / 4×), and M enlarges or restores the minimap. All seventeen vehicles can be mixed freely between our side and the enemy side in the pre-battle roster panel (1 to 6 per side, with side swapping, multiple selection of the same type, unequal numbers, a free-mix switch and quick presets), and the roster can still be adjusted after the battle has started. The Allies and Axis use 17 vehicles from six countries. Each team has a 100-point budget. The sun shadow shifts dynamically with the player's vehicle in steps of one texel. When the player's vehicle is destroyed first, the surviving friendly vehicles are taken over in turn, until the side is wiped out or the enemy is annihilated. Each gun uses its own arcade firing cycle. The Sd.Kfz. 222 fires three-round bursts and R changes its nine-round magazine early. Pausing freezes the timers. All vehicles raise dust according to the travel of their left and right tracks, and the dust trail is denser on the dirt roads and the square than on the grass. After the start the engine note changes with the speed and the steering, and the sound effects and the original soundtrack "Front at Dawn" can be switched separately. Armour hits, brick walls, hard cover and mud generate sparks, debris or dust respectively, and the battle computes the damage and the ricochets from the orientation of the hull and of the turret separately. Enemy difficulty runs from Easy through Normal and Hard to Veteran: the higher the tier, the faster the enemy turrets turn and the better they shoot, leading our moving tanks, finishing off damaged hulls, working around to the flanks and sharing fire on one target, while a badly mauled tank falls back behind cover and regroups. Beside the Veteran tier the match offers fog of war (enemy tanks only show on the map and the threat cues once our crew sights them), two commander skills (1 smoke screen, 3 field repair for component faults only), health packs for both sides (one can spawn every 20 seconds, lasts 40 seconds and restores two armor points), a fight for the town square and enemy reinforcement waves in the respawn mode, and an after-action report with the hit rate, the penetration rate, the damage and the distribution of the hit zones. [Old 2 versus 2 live gameplay](../../../runtime/bocage/orchard-gameplay.mp4) · [Soundtrack preview](../../../runtime/bocage/orchard-watch.mp3)
- The [earlier procedural model comparison](vehicle-views.webp) holds a close-up from behind and above, and the four orthographic front, side, rear and top views.

## Rebuilding

Run from the project root; the sound synthesis needs ffmpeg on PATH. If Blender is already on PATH, the following commands can be used as they are; the executable inside a macOS application bundle is usually `/Applications/Blender.app/Contents/MacOS/Blender`.

```sh
rtk blender -b -noaudio --python-exit-code 1 -P tools/blender/bocage/build.py -- --build --export --render
rtk blender -b -noaudio --python-exit-code 1 -P tools/blender/bocage/export_arcade.py
rtk blender -b -noaudio --python-exit-code 1 -P tools/blender/bocage/export_arcade.py -- --landscape-only --map station --out runtime/bocage
rtk blender -b --factory-startup tools/blender/bocage/Orchard-motor-pool.blend -P tools/blender/bocage/garage_portraits.py
rtk make bocage-exhibit
```

The first command generates the native project in this directory, as well as the GLB and the four WebP files under `runtime/bocage/`. To reproduce the mesh compression of the published build, add `--gltfpack /path/to/gltfpack` after `--export`, using gltfpack 1.3. Omitting that argument produces an uncompressed model that can be browsed directly. Passing `--render sherman` on its own re-renders the Sherman close-up, and adding `--preview` writes a small sample to a temporary directory. The second command rebuilds the battle garage from ten Sketchfab originals and exports the battle orchard. [drive_landscape.py](drive_landscape.py) and [town.py](town.py) extend the distant farmland, generate the 200 × 140 metre Norman small town and the orchard tree belts, and bake the driving obstacle height (`cover`) and the shell hard cover height (`shellCover`) from the scene ground and the buildings, so that passable objects such as trees, telegraph poles, wooden fences, road signs, haystacks and light wooden sheds do not block shells or the sight lines. The results are `arcade-tanks.glb`, `drive-orchard.glb` and `orchard-ground.mjs`; adding `-- /path/to/gltfpack` at the end of the script arguments compresses the models, `-- --vehicles-only` updates only the ten vehicle models and the garage, and `-- --landscape-only` updates only the battle terrain. The third command rebuilds the railway crossing station yard on its own, with the products `drive-station.glb` and `station-ground.mjs`; `--map all` bakes both maps in one go, and `--out` sets the output directory. The last command produces `dist/bocage.html` and `dist/tank-battle.html`, which can link to each other.

[landscape.py](landscape.py) builds the orchard. [sequence.py](sequence.py) imports `runtime/bocage/tanks/sherman.glb` and `panzer4.glb` into Blender 5.3, links four instances of each, and animates the rig from each GLB. The muzzle flash originates at the rig’s calibrated barrel tip. [story.py](story.py) stores the displacement of the eight vehicles, the turret poses, the schedule of the fourteen shots and the storyboard. [sequence.py](sequence.py) choreographs the wheels, the tracks and the director camera. [battle_effects.py](battle_effects.py) makes the frame-by-frame muzzle flash, the recoil and return of the gun tube, the roll-back of the hull suspension, the flying soil and the smoke puffs. The smoke puffs are generated at the muzzle and then spread in the scene with the wind, fading out by density, so that the smoke column rises puff by puff. [soundtrack.py](soundtrack.py) mixes the short cannon reports, the low-frequency blasts, the mechanical echoes and the soil impacts by camera position. [build.py](build.py) packs the audio, arranges the cameras and produces the GLB and the stills.

The editable projectile prop (`Orchard-flight-prop.blend`) is exported as the game GLB at the same time by [arcade_projectile.py](arcade_projectile.py). The shape and the short tracer are visually enlarged according to the chase distance. [arcade_audio.py](arcade_audio.py) uses NumPy and FFmpeg to generate the engine loop, two cannon reports and the material impact sounds.

[Front at Dawn](../../../runtime/bocage/orchard-watch.mp3) is the original stereo score for tank skirmishes. The 32 bars run for 81.92 seconds. The horn introduces the theme over the first eight bars, two per camera move. Low strings take over as play begins. Violins and brass answer the opening phrase before piano, oboe and harp lead back to the start. [orchard_score.py](orchard_score.py) uses recorded instruments from [VSCO 2 Community Edition](https://versilian-studios.com/vsco-community/) (CC0) and wraps the reverb tail over the downbeat for a continuous loop. The game loads only the mixed MP3.

Rebuilding the audio requires uv, FFmpeg and curl. The audio command below renders both the effects and the music. Use `--music-only` for the score or `--foley-only` for the effects. The first music render downloads individual recordings from the [pinned sample library](https://github.com/sgossner/VSCO-2-CE/tree/440300901dfe9275fd84e0b7763af1f8443ae62e) into `~/.cache/ww2-fleet/vsco-2-ce/<revision>/`. To reuse an existing library, pass its root with `--samples <directory>`.

```sh
rtk blender -b -noaudio --python-exit-code 1 -P tools/blender/bocage/arcade_projectile.py
rtk uv run --with numpy --with scipy --with soundfile python tools/blender/bocage/arcade_audio.py
rtk make bocage-exhibit
```

To rebuild the MP4, start the local server first and then run the following command in a Node environment that can load Playwright. The export uses Chrome and ffmpeg and samples frame by frame, so there is no need to screen-record in real time.

```sh
rtk node tools/blender/bocage/export_film.cjs http://127.0.0.1:8023/bocage.html
```

## Shape and trade-offs

The film uses the same two textured models as the battle garage. Four M4s carry barking_dogo’s US markings, and four Panzer IVs use Greg McKechnie’s paintwork. The project adapted their scale and rigging. [M4 Sherman](https://sketchfab.com/3d-models/m4-sherman-8766b7d04637437e884c511f89126a98) · [Panzer IV](https://sketchfab.com/3d-models/panzer-iv-098195c920b645e3af7ae7a744caeda2) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

The pairing reflects the types seen around Saint-Lô in July 1944. The callsigns, routes and encounter are fictional. [Sherman collection record](https://tankmuseum.org/tank-nuts/tank-collection/m4-sherman) · [Panzer IV collection record](https://tankmuseum.org/tank-nuts/tank-collection/panzer-iv/) · [Normandy type comparison](https://tankmuseum.org/article/june-on-youtube-2024)

### Battle garage

The ten-vehicle Blender project (`Orchard-motor-pool.blend`) · [Model originals, authors and CC BY 4.0 licence](../../../参考模型/Sketchfab-坦克/README.md) · [Rigging and export source](sketchfab_garage.py)

The turrets, gun tubes, wheel groups and the left and right tracks of the ten vehicles are rigged separately, and the battle places the gun mouth and the driving camera in the same model coordinates. The track advance deformation (`Next shoe`) fits a closed, smooth centre line to the real outer contour of each track and moves the vertices by an arc length advance and a normal offset, so that the track does not bulge forward and backward where it runs over the front drive sprocket and the rear idler; the final drive reduction gear housing fixed to the hull of the Panzer IV (`driveSprocket_002`) and the tensioning arm of the rear idler (`rearIdler_hub`) stay on the body and do not turn with the wheel axle, so that the rotating wheel does not clip through the front armour; the `alphaMode` of the hull material of the M24 Chaffee original is changed from `BLEND` to `MASK` (`alphaCutoff: 0.5`), which keeps the cutouts of the rear cooling grille while enabling depth writes and prevents the track and the suspension from showing through the body while rotating; the semi-transparent material of the KV-1E is likewise changed to `MASK` with `alphaCutoff: 0.05`, keeping the cutout detail and avoiding clipping. The textures of the battle models are scaled down to a longest edge of 1024 pixels, and the published package is slimmed with gltfpack. The vehicle dimensions are adapted to the orchard roads; the armour grid count and the mobility are game settings. The third command renders the vehicle selection cards from the ten-vehicle project.

The US M4 in Orchard Defense, the tank exhibit, Moulin Rally and the model library uses barking_dogo’s *M4 Sherman* under CC BY 4.0. The game model retains the artist’s textured hull and turret, including their US stars, and adds moving wheels, tracks and a gun mount. [US M4 on Sketchfab](https://sketchfab.com/3d-models/m4-sherman-8766b7d04637437e884c511f89126a98)

The M26 uses Artemis03’s textured depiction of Eagle 7, licensed under CC BY 4.0. The battle, exhibit, rally and model library share the adapted model. Its hull, turret and gun carry the artist’s markings. The game rig animates the turret, gun, road wheels and tracks. The hull fits the existing game footprint at 5.90 × 3.12 m. The turret roof is 2.47 m high and the tank measures 8.49 m with its gun facing forward. A pair of pads from the left track fills a gap in the right track, giving each side 48 shoes. [M26 Pershing "Eagle 7" tank model V2](https://sketchfab.com/3d-models/m26-pershing-eagle-7-tank-model-v2-7a90f9f5250a4ab28c744684e7055558)

Save the official GLBs under `参考模型/Sketchfab-坦克/` as `m4-sherman-us.glb` for the US M4 and `m26-pershing.glb` for the M26. Each command rebuilds one tank from the repository root.

```sh
rtk blender -b --python-exit-code 1 -P tools/blender/bocage/build_allied_armour.py -- sherman
rtk blender -b --python-exit-code 1 -P tools/blender/bocage/build_allied_armour.py -- pershing
```

#### Rigging and inference of the two Soviet vehicles

The originals of the T-34-85 and the KV-1E are both self-built models whose mesh naming differs completely from the first five, so the pipeline opens a separate branch per vehicle type:

- `MODELS['t34']` and `MODELS['kv1']` record the orientation, the scale, the hull centre, the turret ring, the elevation hinge, the hull roof and the turret roof; `REORIENT` turns originals whose length lies along X onto the Y axis agreed by the pipeline, and `WHEEL_MIN` gives the smallest legal road wheel diameter of each vehicle, so that parts below that value stay on the hull.
- The T-34-85 original splits the hull, the turret details and the modules into the three material groups `T_Detalles`, `T_T34` and `T_Modulos`; the seven pieces of `T_Detalles` are merged by material and then assigned to the hull, `T_T34` covers the turret shell, the mantlet, the gun tube, the commander's cupola and the antenna, and `T_Modulos` covers the turret details. The wheel group must exclude two 408-face parts near the centre of the drive sprocket, so the wheel assignment additionally requires `|x| > 0.40`.
- The KV-1E original uses `Head` / `Defence_head` / `Peripheral_head` for the turret; the 481-face part of `Head` is the gun mantlet, which elevates and recoils together with the gun tube and is therefore assigned to the tube (slide) rather than to the turret; the rear machine gun goes to the turret and the hull machine gun to the hull. On this vehicle the final drive housing and the swing arms look like wheels, so the wheel assignment uses the containment test "all vertices fall inside the wheel disc" instead of a radius comparison.
- Both vehicles enter the battle at 0.91 of their real size: the T-34-85 is 5.56 m long and 2.88 m wide, the KV-1E is 6.12 m long and 2.96 m wide; both fall inside the existing spawn envelope, and the spawn coordinates and the match results of the existing six vehicles stay byte for byte unchanged.
- Historical reading: the T-34-85 is understood as the 1944 type with a ZiS-S-53 85 mm turret (the original uses that turret and five pairs of road wheels), and the KV-1E as the transitional type of 1941 with a T-34 turret and an F-32 76 mm gun. The armour grid count, the mobility factor and the main gun penetration are arcade settings of "Orchard Defense" and do not take historical values; Soviet tanks appearing on the Normandy battlefield of 1944 belong to the same arcade setting, and the tank exhibit page includes both of them and notes in the model credits that they belong to the arcade setting.

#### Rigging and inference of the Italian M15/42 and the Soviet KV-2

These two also come from Sketchfab models built by their author, their mesh grouping differs from the first seven, the pipeline opens a separate branch, and it adds the notion of a "ground datum":

- `MODELS['m1542']` and `MODELS['kv2']` record the orientation, the scale, the hull centre, the turret ring, the elevation hinge, the hull roof and the turret roof. The ground of the two originals does not fall on z=0 in the source coordinates (the track bottom of the M15/42 is at z=-917, that of the KV-2 at z=-0.291), so `GROUND` records the ground height of each and the pipeline subtracts that value consistently when it places the meshes, the track outlines and the hinge heights, so that the ground of every vehicle type falls on z=0. The `GROUND` of the existing six vehicles is 0, so the baked results do not change.
- The M15/42 original is grouped by parent node into `main_body`, `turret`, `gun`, `track`, `wheels_and_bogies`, `rubber`, `rubber_2`, `exhaust` and `black_grill`: the `turret` group turns with the turret as a whole, the `gun` group is the separate 47/32 gun tube and is assigned on its own to the tube (slide) so that it elevates and recoils, the `track` group is the left and right tracks, and `wheels_and_bogies`, `rubber`, `rubber_2` are the running gear.
- The KV-2 original is split into the four groups `hull`, `tracks`, `turret`, `wheels`: in the turret group the 2048-face part is the M-10 gun tube and the 2044-face part is the gun shield; the shield and the hoop ring around the tube stay on the turret, and only the slender tube is assigned to the slide; the `tracks` group holds 340 track links, and the `wheels` group holds the drive sprocket, the idler, six pairs of road wheels and three pairs of return rollers.
- The wheel groups of both originals consist of several welded pieces, so a radius comparison would misjudge the lifting lugs and the brackets as wheels; the wheel assignment therefore uniformly uses the containment test "all vertices fall inside the wheel disc" (no more than 1.08 times the wheel radius, the tips of the drive sprocket teeth included), and only the real rims and hubs turn with the wheel axle.
- Size reading: the M15/42 enters the battle at 0.89 of its real size, 6.11 m long and 2.84 m wide; the KV-2 enters at 0.90 of its real size, 6.07 m long and 2.94 m wide. Both fall inside the existing spawn envelope (half length ≤ 3.08 m, half width ≤ 1.65 m), and the spawn coordinates and the match results of the existing six vehicles and the six presets stay byte for byte unchanged.
- Historical inference: the height-to-length ratio of the M15/42 original is 0.47, against about 0.37 in reality, that is, the hull of the model is clearly too tall; this project scales the original proportionally and does not stretch it. The height-to-length ratio of the KV-2 original is 0.46, against about 0.40 in reality, close to the real vehicle. The M15/42 original has rubber tyres on the road wheels on one side only, the other side having only the rims; this project keeps it as it is and does not build the missing parts for the author. The armour grid count, the mobility factor and the main gun penetration are arcade settings of "Orchard Defense": the M15/42, read as a 47/32 gun and 50 mm class armour, is understood as a medium vehicle with a weak gun and thin armour, and the KV-2, read as an M-10 152 mm gun and heavy armour, as the heaviest and least mobile vehicle in the game. When the Italian M15/42 is fielded alone the same faction fills the empty slot; the tank exhibit page now lists all seventeen vehicle types, and on that page the turret of the KV-2 is limited, as the record has it, to a small traverse on level ground (±4°, elevation −3°…+18°).



The art records of the self-built vehicle types from earlier are kept in the [photograph comparison page](motor-pool-review.html) and the [earlier stills](motor-pool.webp).

### Browser-side presentation layer

The atmosphere, the traces of combat and the instrument readouts of Orchard Defense are all generated in the browser; no Blender asset was changed, so the rebuild commands and the published package stay the same.

- The sky uses procedural cumulus, cirrus and cloud self-shadowing, and the cumulus drift slowly with time; the same cloud shadow falls on the ground, the buildings and the hulls, darkening only the direct sunlight while the skylight fill stays the same.
- The fruit trees, the bushes, the hedges and the verge grass share one wind field (`lib/orchard-ambient.mjs`), with the same gust envelope, the same sway frequency and the same wind direction; the grass and the horizon tree line have their geometry generated at run time by `lib/orchard-scenery.mjs` with a fixed random seed, so they use no assets from `runtime/` and add no network requests. The grass avoids the roads and the buildings, the tree line hugs the edge of the terrain block to close off the horizon, and like the existing apple trees it belongs to the passable decorations.
- The ground, the walls and the hulls get wall-base grime, cloud shadows and Norman dust added in the shader: the higher on the hull the cleaner it is, the closer to the ground the dustier it gets, and the upward-facing armour plates carry the thickest dust.
- Sandbags, tarpaulins, cast iron, rusty iron, shutters, signboards, brass and window glass are classified by material name and shaded separately; a shell that hits a wall leaves an impact decal, and the wreckage leans over, keeps giving off black smoke and disappears after 5 seconds.
- The instrument layer adds a compass, threat arrows, the direction of the hits and the speed / gear / gun elevation, all readable in Chinese and English (see `lib/i18n/en.mjs`). The presentation clock takes the match time; pausing freezes it and restarting reproduces it.

### Normandy Town orchard walls

Four planted banks curve away from the stone walls into the orchards. The northwest and southeast banks have the tallest stretches of hawthorn. The other two have lower saddles that reveal the masonry from the road. Branches taper before the gateposts, and the diagonal orchard track stays open. The layout draws on the enclosed farmyards and open fields of Angoville in *Company of Heroes*. [Angoville map](https://coh1stats.com/wiki/maps/angoville-2p)

Each wall, bank and hedge shares a layout in metres. The town export samples the earth and the dense centre of each hedge for its half-metre obstacle grid. [Orchard bank source](town_orchard_banks.py) · [Matching views before and after](review/town-orchard-banks.webp)

### Railway crossing station yard

[station.py](station.py) is the complete source of the second battle map, the "Railway crossing station yard". It reuses the same 200 × 140 metre battlefield extent and the same pipeline for baking the ground heights, the obstacles and the hard cover, and its products are `runtime/bocage/drive-station.glb` and `runtime/bocage/station-ground.mjs`.

The scene is a fictional single-track French station: the main line T1 (Y = 14) runs right across the map, and the passing loop T2 (Y = 32), the east goods line T3 (Y = 5), the west goods yard T4 / T5 (Y = 43 / 53), the east goods yard T6 (Y = 43) and the depot siding T7 (Y = 21) run parallel to it. The island platform lies between X −30 and 2 and Y 14.9 and 24.4, 0.95 metres high; the station building (centre −14, 21.4) stands on its north side, and a passenger walk 4.8 metres wide is left on the south side of the building; the goods shed, the loading dock, the depot, the water tower, the signal box and the crossing keeper's hut are arranged along one side of the goods yard. Fifteen boxcars, open wagons, flatcars and tank cars stand on T3 to T6, with gaps of more than ten metres between the cars of the same group so that tanks can pass through them. The station road (X = 12) runs from south to north across the whole map, with a level crossing on the main line and another on the passing loop; the crossings are planked and have crossing posts and semaphore signals.

The shapes follow the masonry vocabulary of [town.py](town.py): the brick station building has stone quoins, patches of render, four tall windows with stone sills and green shutters, and the ticket office has a lintel, a fanlight and double doors; the platform canopy on cast iron columns carries a serrated wooden valance and the "GARE DU VERGER" nameboard, with a clock face and a terracotta pipe chimney at the gable end. The goods shed has a sliding door track, rollers, a loading ramp, a tall gable window, a ridge ventilator and a downpipe; the depot has a west door opening, five chimneys along the ridge, an inspection pit and a stack of spare sleepers; the water tower is a riveted tank with hoop bands, a lattice tower body, an inspection walkway and a water arm reaching over the tracks; the signal box is a brick tower on a stone base with a glazed operating floor, a hipped roof with a weather vane and an outside timber stair with handrails on both sides. The platform is paved with 20 × 6 slabs with joints left between them, and the walk carries cast iron benches, platform gas lamps, the nameboard, a luggage trolley, mailbags, wooden buckets, a timetable frame, a ticket rail and a drinking column; the station forecourt has a stone trough and a cast iron pump, a double-pitch waiting shelter, a glass telephone box, a notice board, a fingerpost, market stalls with striped canvas and handcarts. Each of the fifteen freight cars has a side sliding door, an end ladder, a brake wheel, a pile of stone, a boiler parts crate and a coil of rope.

Vehicles ride over exposed track and the smoother timber crossings. An 8 m ramp at the west end leads up to the 0.95 m island platform. Its vertical sides, the station buildings, freight cars and stacks of crates block vehicles. The 0.5 m grid records the driving surface and the height of obstacles above it. Hedges, poplars and tree trunks provide soft cover. Buildings, the loading dock, freight cars, buffers, sandbags and crate stacks provide hard cover.

The red and white barrier south of the main-line crossing folds aside when a vehicle first strikes it. The vehicle retains 85% of its speed. The gap stays open for both teams until the match ends. AI drivers include the time lost recovering speed when choosing between the crossing and a detour.

The yard is a fictional setting: the station name, the track numbers, the size of the goods yard and the consist of the freight cars are art and gameplay settings of this project and do not correspond to any real station or unit establishment. The chosen points keep the clear width of the AI lanes at no less than ten metres: an eighteen-metre goods strip is left between the main line and the passing loop, a north-south lane 16 metres wide is left at each end of the goods yard, and the space behind the spawn points requires a clear area 14 metres long and 3.3 metres wide, with fourteen to eighteen candidate positions on each side. The validation scripts are `tests/test_orchard_maps.mjs` and `tests/test_bocage.py`.

Eight planted banks follow the main line, the crossing approach and the two freight yards. Their track-facing shoulders show patches of cinders. Taller hawthorn screens the wagons from the road, and low saddles frame the station and the water tower. The banks end before the timber crossings and the passages between freight cars. The open and screened views along the railway in *Company of Heroes 2* informed the spacing. [Lienne Forest map study](https://www.coh2.org/guides/33351/8-lienne-forest-perspective)

`RAIL_BANKS` in `station.py` defines the crest of each bank and the heights of the earth and foliage. The same meshes supply the drivable shoulders and the dense hedge centres for the half-metre simulation grid. [Bank builder](planted_banks.py) · [Four matching in-game views before and after](review/station-rail-banks.webp)

Both the town and station yard exports use a fixed `mathutils.noise` seed to reproduce the terrain.

The reference images of the finished yard are kept in [review/](review/): [yard panorama](review/station-yard.png) (the main line, the passing loop, the station building, the signal box and the goods yard), [platform and signal box](review/station-platform.png), [goods yard and freight cars](review/station-goods.png), [station building close-up](review/station-house.png), [level crossing](review/station-crossing.png), [station forecourt](review/station-forecourt.png), [depot](review/station-depot.png), [water tower](review/station-watertower.png). The eight images are rendered directly from `drive-station.glb` with Blender, to check the track spacing, the platform level, the rails under the freight cars and the massing of the buildings.

### Forma battlefield props and foliage

The battlefield trees, orchard crowns, Lombardy poplars, hawthorn shrubs, horizon treeline prototypes, and Normandy street props (cast-iron streetlamps, granite bollards, staggered pillowed sandbag arcs, L-angle riveted Czech hedgehogs, oak cider barrels, and framed supply crates with 200L fuel drums) are authored as parametric watertight solids under [forma/](forma/) and built with Forma (`forma-3d`).

```sh
rtk python3 tools/blender/bocage/build_forma_props.py --preview
rtk blender -b -noaudio --python-exit-code 1 -P tools/blender/bocage/export_arcade.py -- --landscape-only --map all
node -e "import('./tools/blender/bocage/optimize_assets.mjs').then(m=>{for(const f of ['drive-orchard.glb','drive-station.glb'])console.log(m.optimizeLandscape('runtime/bocage/'+f))})"
```

- [build_forma_props.py](build_forma_props.py) evaluates each `.forma` source file with `--strict --scene` into `tools/blender/bocage/forma/build/*.glb` (and optional 4-view studio PNGs when `--preview` is passed) and extracts the normalized broadleaf and sculpted conifer geometry into `lib/orchard-forma-trees.mjs` for the horizon treeline in `lib/orchard-scenery.mjs`.
- [forma_assets.py](forma_assets.py) imports those GLB assemblies into Blender during map export and maps their material slots directly onto the existing scene `MATERIALS`, keeping wind sway (`Leaf *` / `Twig`) and ground/shell obstacle classification intact.

## Archival photographs and licence



- `nara-191371.webp` comes from the US Army Signal Corps photograph 111-SC-191371, US National Archives number 219776905. It was taken on 9 July 1944 and records a Sherman and two damaged Panzer IVs on the country road towards Saint-Lô. Commons lists it as a work of the US Army and in the US public domain. This project downscaled it and converted it to WebP. [Archives record](https://catalog.archives.gov/id/219776905) · [Scan and licence](https://commons.wikimedia.org/wiki/File:Two_damaged_German_Panzer_IV_and_an_American_M4_Sherman_near_Saint-L%C3%B4,_France._9_July_1944_%28111-SC-191371%29.jpg)
- `iwm-b6344.webp` comes from B 6344, photographed by J. Mapham of the British Army No. 5 Army Film and Photographic Unit, in the Imperial War Museum. It was taken on 3 July 1944 and records captured vehicles in the workshops of the 27th Armoured Brigade. Commons marks it as PD-scan / PD-UKGov. This project downscaled it and converted it to WebP. [Collection record](https://www.iwm.org.uk/collections/item/object/205126441) · [Scan and licence](https://commons.wikimedia.org/wiki/File:A_captured_German_PzKpfw_IV_tank_at_27th_Armoured_Brigade_workshops,_Normandy,_3_July_1944._B6344.jpg)
- `cannon-ref.flac` is cut from the single opening cannon report of the recording [01 Salute Cannon Reveille.ogg](https://commons.wikimedia.org/wiki/File:01_Salute_Cannon_Reveille.ogg) by the United States Military Academy Band (USMA The Hellcats) (US public domain), and is used by [arcade_audio.py](arcade_audio.py) to layer a close shock wave and a breech lock sound over it and synthesise the two main gun sound effects of 75 mm and 88 mm.
- The rally engine bed uses nicStage’s Sherman E8 recordings of the [engine running](https://freesound.org/people/nicStage/sounds/368670/) and [driving](https://freesound.org/people/nicStage/sounds/368671/), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Rebuild the edited loops and cannon bank with `python3 tools/blender/bocage/rally_audio.py IDLE_RECORDING DRIVE_RECORDING`. The racing mixer adds model-specific engine harmonics and tread sounds for gravel, grass and the timber bridge.
- The viewer uses the Three.js and meshoptimizer decoders built into the project. The two licences are kept in `runtime/vendor/` and embedded in the offline pages.

## Quayside Market

The fictional 360 × 240 m district uses one half-metre grid for collision, roads and the minimap. The streets in `quayside_layout.py` follow the curved quay, link the parish church and central square to the riverside market. The same street lines shape the terraces and starting lanes. The canal blocks vehicles along its actual bank. The covered market, quayside shops, bell tower, arched warehouses, sawtooth dye works and barge are original Blender geometry. Across the square, docks and dye works, aligned breaches open views into neighbouring streets. Vertical solid intervals distinguish open arches from surviving beams. The default harbour match uses Veteran difficulty and four vehicles per side. Damaged terraces share modules with exposed floors, wallpaper, shutters and slate and brick rubble. The supplied Carentan city scene and three-building set by SilkevdSmissen informed the choice of building types. Both are credited below. The runtime uses project-authored geometry and colours. Run these commands from the project root to rebuild the editable Blender project, landscape and surface grid, then pack the GLB.

[WW2 Cityscene](https://sketchfab.com/3d-models/639dc3d330a940a2b9d7f40542eabdf3) ([CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/)) · [3 Buildings](https://sketchfab.com/3d-models/16e10e64101d4b2590add754094b04ca) ([CC BY-ND 4.0](https://creativecommons.org/licenses/by-nd/4.0/))

```sh
rtk blender -b --python-exit-code 1 -P tools/blender/bocage/export_arcade.py -- --landscape-only --map quayside --blend-out tools/blender/bocage/Quayside-Market.blend
rtk node --input-type=module -e "import {optimizeLandscape} from './tools/blender/bocage/optimize_assets.mjs'; console.log(optimizeLandscape('runtime/bocage/drive-quayside.glb'))"
```

[District overview](review/quayside-overview.webp) · [Church bend](review/quayside-church.webp) · [Market street](review/quayside-market.webp) · [Warehouse frontage](review/quayside-warehouse.webp) · [Matching WebGL views, previous layout on the left and new layout on the right](review/quayside-comparison.webp)

## Windmill Hill

A fictional summer map in the style of a painted animation background. The closed Forma solids in `windmill/village.forma` supply the mill, four lattice sails, farm buildings, aqueduct, trees and sunflowers. The builder places those parts in metres and samples the same geometry for vehicle contact and arch clearance. It also paints the driving surface from the road splines.

Thirteen grass banks follow alternating shoulders of the two outer farm lanes. Taller hawthorn hides the next field at vehicle height, while lower stretches frame the mill and aqueduct. The northern sunflower field and two smaller plots south of the bridge each have grass tracks through the crop, with two crossings on each lane. Angoville’s contrast between open farmland and hedged boundaries informed the layout. [Angoville map](https://coh1stats.com/wiki/maps/angoville-2p)

The [field-edge builder](windmill/field_edges.py) bakes the banks and dense hedge cores into the half-metre obstacle grid. Flower placement, fence openings, minimap paths and ground paint share the same crossing mask. [Before and after in the game](review/windmill-field-edges.webp)

```sh
uv run tools/blender/bocage/windmill/build.py
```

## Wheeled scout cars

The M8 adapts Ivon852’s Minecraft-style model under CC BY-SA 4.0. The Sd.Kfz. 222 adapts Ravrt’s low-poly model under CC BY 4.0. Save the official GLBs as `参考模型/Sketchfab-坦克/m8-greyhound.glb` and `sdkfz-222.glb` in the same directory. The script rescales the models, embeds textures, batches static geometry and rigs each turret, recoiling gun and wheel. [Original M8](https://sketchfab.com/3d-models/m8-greyhound-for-minecraft-bedrock-ccf2cc04e0734e02b3bff05e5208dee9) · [Original Sd.Kfz. 222](https://sketchfab.com/3d-models/free-sdkfz222-7aefaad84f8d4b6488117a66b97cbfe8)

The British Humber Mk IV uses Dominik Biały’s textured model. The French Panhard 178 uses dailidgleb’s low-poly model with flat-colour materials. Both retain CC BY 4.0. Save the originals in the same source directory as `humber-iv.glb` and `panhard-178.glb`. Each faction has a two-car scout patrol in the game. [Humber Mk IV](https://sketchfab.com/3d-models/humber-armoured-car-game-ready-asset-0d68b9291c704de5b340f9d39659a1f7) · [Panhard 178](https://sketchfab.com/3d-models/panhard-amd-178-low-poly-armored-car-bc5f11235f484d67993a9b0f864a69fa)

Rebuild the GLBs and garage portraits from the repository root.

```sh
blender --background --factory-startup --python tools/blender/bocage/build_scout_cars.py
```

## British and French reinforcements

The Churchill Mk VII adapts LowPolyCount’s model with an olive finish. The French M4A2 adapts barking_dogo’s model with a tricolour on each side of the turret. The two tanks are scaled to the arcade roads, with moving track shoes fitted to the original silhouettes. Both adaptations retain CC BY 4.0. [Churchill Mk VII](https://sketchfab.com/3d-models/low-poly-churchill-vii-tank-ww2-bd140fe8aa32438ab712ce47762d968c) · [M4A2 Sherman](https://sketchfab.com/3d-models/m4a2-sherman-b1fe6a97c7fb454f9ba3e4570568f892)

WW2 Fleet modelled the T17E1 Staghound Mk I under CC BY 4.0. Its four-wheel chassis, enclosed turret and external tanks follow the Overloon museum vehicle. The suspension and small fittings are simplified. [Overloon](https://www.oorlogsmuseum.nl/en/the-museum/exhibitions/military-vehicle-collection-overloon/staghound/) · [The Tank Museum](https://tankmuseum.org/tank-nuts/tank-collection/churchill-iv) · [Paris Musées](https://www.parismuseescollections.paris.fr/fr/musee-jean-moulin/oeuvres/photo-krementchousky-ndeg-1261-char-sherman-m4a2-massaoua-ndeg-16-31501)

Save the official GLBs as `churchill-vii.glb` and `m4a2.glb` in `参考模型/Sketchfab-坦克/`. From the project root, rebuild these two models and the Staghound, including their garage portraits and rig coordinates, with ffmpeg, Node.js, gltfpack and cwebp available.

```sh
rtk blender -b --python-exit-code 1 -P tools/blender/bocage/build_allied_armour.py -- churchill7 m4a2 staghound
```

## Grass Airfield

The fictional European airfield has a 400 × 240 m driving area and a 300 × 36 m mown runway. White timber boards mark the runway edges. Windsocks stand outside the thresholds. The gravel apron beside the two northern hangars contains the capture area. The southern service road returns to both ends of the strip. The Blender builder uses the same layout for the painted terrain, half-metre driving grid, map landmarks and spawn positions.

The two teams start on offset gravel yards. The north side groups the J-Type and T2 hangars, a glazed watch office and corrugated workshops around the apron. On the north edge of the strip, two grassy banks interrupt the gravel lip of the apron, leaving its central entrance open. Along the southern service road, taller bends alternate with low rises and gaps. Two crossings through the field boundaries connect the road to the middle of the runway. The three dispersal bays open onto the same road. The field layout takes its airfield landmarks from Carpiquet in *Company of Heroes: Opposing Fronts* and its contrast between fields and clustered buildings from Angoville. [Carpiquet mission](https://www.gry-online.pl/poradniki/kompania-braci-na-linii-frontu/misja-4-carpiquet-lotnisko-2/z666df) · [Angoville map](https://coh1stats.com/wiki/maps/angoville-2p)

The Piper L-4H Grasshopper on the J-Type apron adapts a [model by mgg8](https://sketchfab.com/3d-models/piper-l-4h-grasshopper-cub-f2f4f4c6cf384737af46bff37f5fa0d7), released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The game uses a lighter mesh and places timber chocks at the main wheels. The watch office has an exterior staircase and a roof gallery overlooking the apron. The corrugated workshops and timber crates use packed, metre-scaled textures. Along four banks of the southern service road, forked hawthorn branches overlap at different heights. The builder paints their leaf texture and packs it into the GLB.

Both hangars are by ElectricLeo under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Download the original GLBs from [J-Type Hangar](https://sketchfab.com/3d-models/j-type-hanger-d86713d61b4941378a6ad21569e0cbac) and [T2 Hangar](https://sketchfab.com/3d-models/t2-hangar-a059de1574c84b0a8a2a00930782006f) and save them in `参考模型/Sketchfab-珍珠港/` as `j_type_hanger.glb` and `t2_hangar.glb`. The builder scales and places both models and packs their textures into the landscape. Credits are also available in the in-game manual offline.

From the repository root, rebuild the editable scene and the two runtime assets with Blender, then compress the GLB with the project packer.

```sh
rtk python3 tools/blender/pearl-harbor/fetch_sketchfab.py --uid f2f4f4c6cf384737af46bff37f5fa0d7 --dir 参考模型/Sketchfab-坦克 --out piper-l4h.glb
rtk blender -b --python-exit-code 1 -P tools/blender/bocage/export_arcade.py -- --landscape-only --map airfield --blend-out tools/blender/bocage/Grass-Airfield.blend
rtk node --input-type=module -e "import {optimizeLandscape} from './tools/blender/bocage/optimize_assets.mjs'; console.log(optimizeLandscape('runtime/bocage/drive-airfield.glb'))"
```

WebGL views from the finished map · [Overview](review/airfield-overview.webp) · [West staging yard](review/airfield-spawn.webp) · [Runway](review/airfield-runway.webp) · [Apron](review/airfield-apron.webp) · [Southern service road](review/airfield-service.webp) · [West bend hedge](review/airfield-hedge.webp) · [Watch office](review/airfield-watch-office.webp) · [Parked liaison aircraft](review/airfield-liaison.webp)

## Airfield elements and their use on the other maps

| Element | Grass Airfield | Use elsewhere |
| --- | --- | --- |
| Ground and routes | Mown runway, gravel apron, two windsocks, white edge boards and a curved service road | Windmill Hill has two worn wheel paths and a broken grassy crown along the bends of its two outer farm lanes. |
| Banks and vegetation | Sixteen sculpted banks, four stretches of layered hawthorn, verge grasses, daisies and distant trees | In Normandy Town the same branch atlas grows along four orchard walls. The foliage tapers before the gateposts. |
| Buildings | ElectricLeo’s J and T2 hangars, a glazed watch office with outside stairs, seven arched workshops and two timber service huts | The town, station, market and hill retain their own architectural landmarks. |
| Aircraft and yard furniture | A chocked liaison aircraft, three dispersal bays with stores trailers, braced cases and hooped drums | The railway platform and freight yards have slatted cases with dispatch labels. The canal warehouses mix larger, numbered consignments with timber and barrels. |

The two freight districts share the [packing-case geometry](freight.py). The orchard edge uses the [hawthorn branches](airfield_hedges.py), and the [farm-lane painter](windmill/landscape.py) follows the same splines as the road mask. [Four-map comparison](review/map-detail-comparison.webp)
