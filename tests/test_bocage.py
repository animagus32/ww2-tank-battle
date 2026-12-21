"""Catch a scenery-only re-export that silently loses the moving vehicle rigs or shot cuts."""
import base64
import json
from pathlib import Path
import shutil
import struct
import subprocess
import unittest


class BattleTransportTest(unittest.TestCase):
    def test_landscape_gzip_retains_original_model_size_and_content(self):
        import gzip
        from http.server import ThreadingHTTPServer
        import threading
        from urllib.request import Request, urlopen
        import serve

        with ThreadingHTTPServer(("127.0.0.1", 0), serve.FleetHandler) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                path = "runtime/bocage/drive-orchard.glb"
                request = Request(f"http://127.0.0.1:{server.server_port}/{path}", headers={"Accept-Encoding": "gzip"})
                with urlopen(request, timeout=5) as response:
                    raw = (serve.ROOT / path).read_bytes()
                    self.assertEqual(response.headers["Content-Encoding"], "gzip")
                    self.assertEqual(int(response.headers["X-Uncompressed-Content-Length"]), len(raw))
                    self.assertLess(int(response.headers["Content-Length"]), len(raw))
                    self.assertEqual(gzip.decompress(response.read()), raw)
            finally:
                server.shutdown()
                thread.join()


class OrchardSequenceTest(unittest.TestCase):
    def read_glb(self, name):
        path = Path(__file__).resolve().parents[1] / 'runtime/bocage' / name
        with path.open('rb') as stream:
            magic, version, _, length, kind = struct.unpack('<4sIII4s', stream.read(20))
            self.assertEqual((magic, version, kind), (b'glTF', 2, b'JSON'))
            return json.loads(stream.read(length))

    def test_yanxi_keeps_the_ink_layers_and_original_sign_strokes(self):
        data = self.read_glb('drive-yanxi.glb')
        materials = {m['name']: m for m in data['materials']}
        for layer in ('paint', 'earth', 'road', 'water', 'mist', 'foliage'):
            self.assertIn('Yanxi ' + layer, materials)
        for layer in ('Yanxi mist', 'Yanxi road'):
            self.assertEqual(materials[layer]['alphaMode'], 'BLEND')
        for mesh in data['meshes']:
            for part in mesh['primitives']:
                self.assertIn('COLOR_0', part['attributes'])
        # Small planar characters used to collapse when simplified at city scale.
        for name in ('西门 • 砚溪渡', '望潮阁 · gilded tower board', '茶 · tea house tablet'):
            node = next(n for n in data['nodes'] if n.get('name') == 'Yanxi inscription — ' + name)
            part = data['meshes'][node['mesh']]['primitives'][0]
            self.assertEqual(data['accessors'][part['attributes']['POSITION']]['componentType'], 5126)
            self.assertGreater(data['accessors'][part['indices']]['count'], 2500)

    def test_game_tracks_keep_their_morphs_and_steering_offsets(self):
        root = Path(__file__).resolve().parents[1]
        vehicles = json.loads((root / 'lib/orchard-vehicles.json').read_text())
        seen_units = set()
        for key in vehicles:
            glb = self.read_glb(f'tanks/{key}.glb')
            nodes = glb['nodes']

            def subtree(node):
                yield node
                for child in node.get('children', []):
                    yield from subtree(nodes[child])

            tanks = [n for n in nodes if 'unitId' in n.get('extras', {})]
            self.assertEqual(len(tanks), 1, f'tanks/{key}.glb should contain one tank root')
            self.assertTrue(all('bufferView' in image for image in glb.get('images', [])))
            tank = tanks[0]
            seen_units.add(tank['extras']['unitId'])
            parts = list(subtree(tank))
            expected_license = 'CC-BY-SA-4.0' if key == 'greyhound' else 'CC-BY-4.0'
            self.assertIn(expected_license, tank['extras']['license'])
            artist_sources = {
                'sherman': ('barking_dogo', '8766b7d04637437e884c511f89126a98'),
                'pershing': ('Artemis03', '7a90f9f5250a4ab28c744684e7055558'),
                'churchill7': ('LowPolyCount', 'bd140fe8aa32438ab712ce47762d968c'),
                'm4a2': ('barking_dogo', 'b1fe6a97c7fb454f9ba3e4570568f892'),
                'humber4': ('Dominik Biały', '0d68b9291c704de5b340f9d39659a1f7'),
                'panhard178': ('dailidgleb', 'bc5f11235f484d67993a9b0f864a69fa'),
                'greyhound': ('Ivon852', 'ccf2cc04e0734e02b3bff05e5208dee9'),
                'sdkfz222': ('Ravrt', '7aefaad84f8d4b6488117a66b97cbfe8'),
            }
            if key in artist_sources:
                author, uid = artist_sources[key]
                self.assertIn(author, tank['extras']['author'])
                self.assertTrue(tank['extras']['source'].endswith(uid))
                self.assertTrue(glb.get('textures'))
                if key == 'panhard178':
                    self.assertGreater(len(glb['materials']), 5)
                    paint = next(m for m in glb['materials'] if m['name'] == 'main')
                    self.assertIn('baseColorTexture', paint['pbrMetallicRoughness'])
                    # The fixed spare shares the casing, but never inherits axle rotation.
                    hull, = (n for n in parts if 'suspensionId' in n.get('extras', {}))
                    axles = [n for n in parts if 'rollingRadius' in n.get('extras', {})]
                    wheel_mesh, = {nodes[i]['mesh'] for n in axles for i in n['children']}
                    self.assertEqual(sum(nodes[i].get('mesh') == wheel_mesh for i in hull['children']), 1)
                    for axle in axles:
                        self.assertAlmostEqual(axle['translation'][1], axle['extras']['rollingRadius'], places=5)
            self.assertTrue(tank['extras']['source'].startswith(('https://sketchfab.com/3d-models/', 'https://tankmuseum.org/', 'https://americangimuseum.org/', 'https://www.americanheritagemuseum.org/', 'https://www.oorlogsmuseum.nl/')))
            for prop in ('slide', 'turretId', 'suspensionId'):
                self.assertEqual(sum(prop in n.get('extras', {}) for n in parts), 1)
            turret = next(n for n in parts if 'turretId' in n.get('extras', {}))
            slide = next(n for n in subtree(turret) if n.get('extras', {}).get('slide'))
            self.assertTrue(any('mesh' in n for n in subtree(slide)))
            if key == 'panhard178':
                self.assertAlmostEqual(turret['translation'][0], vehicles[key]['mount'], places=3)
                muzzle = max(glb['accessors'][p['attributes']['POSITION']]['max'][0]
                             for n in subtree(slide) if 'mesh' in n
                             for p in glb['meshes'][n['mesh']]['primitives'])
                self.assertAlmostEqual(muzzle, vehicles[key]['tipX'], places=3)
            self.assertTrue(any('rollingRadius' in n.get('extras', {}) for n in parts))
            belts = [n for n in subtree(tank) if 'shoePitch' in n.get('extras', {})]
            if vehicles[key].get('wheels'):
                self.assertFalse(belts)
                self.assertEqual(sum('rollingRadius' in n.get('extras', {}) for n in parts), vehicles[key]['wheels'])
                continue
            self.assertEqual(len(belts), 2)
            offsets = sorted(n['extras']['trackOffset'] for n in belts)
            self.assertGreater(offsets[1], 0)
            self.assertAlmostEqual(offsets[0], -offsets[1])
            for belt in belts:
                self.assertGreater(belt['extras']['shoePitch'], 0)
                meshes = [glb['meshes'][n['mesh']] for n in subtree(belt) if 'mesh' in n]
                self.assertTrue(meshes)
                for mesh in meshes:
                    for primitive in mesh['primitives']:
                        morph, = primitive['targets']
                        self.assertIn('POSITION', morph)
        self.assertEqual(seen_units,
                         {'218', '413', 'M24', 'M26', 'TigerI', 'TigerII', 'T34', 'KV1', 'M1542', 'KV2', 'M8', 'Sd222', 'HumberIV', 'AMD178', 'ChurchillVII', 'M4A2', 'StaghoundI'})

    def test_whole_sequence_survives_gltf_export(self):
        glb = self.read_glb('le-verger.glb')
        nodes = glb['nodes']
        clip, = glb['animations']
        targets = {(c['target']['node'], c['target']['path']) for c in clip['channels']}
        parents = {child:i for i, n in enumerate(nodes) for child in n.get('children', [])}
        units = {i:n['extras']['unitId'] for i,n in enumerate(nodes) if 'unitId' in n.get('extras', {})}
        turrets = {i:n['extras']['turretId'] for i,n in enumerate(nodes) if 'turretId' in n.get('extras', {})}
        self.assertEqual(len(set(units.values())), 8)
        self.assertEqual(set(units.values()), set(turrets.values()))
        self.assertEqual(sum(nodes[i]['name'].startswith('Sherman_') for i in units), 4)
        for i in units:
            self.assertIn((i, 'translation'), targets)
            credit = nodes[i]['extras']
            uid = ('8766b7d04637437e884c511f89126a98' if nodes[i]['name'].startswith('Sherman_')
                   else '098195c920b645e3af7ae7a744caeda2')
            self.assertTrue(credit['source'].endswith(uid))
            self.assertIn('CC-BY-4.0', credit['license'])
        for i,number in turrets.items():
            self.assertIn((i, 'rotation'), targets)
            body = parents[i]
            self.assertEqual(nodes[body]['extras']['suspensionId'], number)
            self.assertIn((body, 'rotation'), targets)
            self.assertEqual(units[parents[body]], number)
        firing = set()
        for i,n in enumerate(nodes):
            if n.get('extras', {}).get('cue') == 'flash':
                self.assertIn((i, 'scale'), targets)
                while i in parents and i not in turrets:
                    i = parents[i]
                firing.add(turrets[i])
        self.assertEqual(firing, set(units.values()))
        plumes = [n['extras'] for n in nodes if n.get('extras', {}).get('cue') == 'smoke']
        self.assertEqual(len(plumes), 14*6)
        self.assertTrue(all(p['life'] > 2 and p['gain'] > 0 for p in plumes))
        self.assertEqual(sum(key=='weights' for _,key in targets), 2*len(units))
        duration = max(glb['accessors'][s['input']]['max'][0] for s in clip['samplers'])
        self.assertAlmostEqual(duration, 54, places=3)
        cuts = sorted(n['extras']['cutTime'] for n in nodes if 'cutTime' in n.get('extras', {}))
        self.assertEqual(len(set(cuts)), 11)
        self.assertEqual(cuts[0], 0)
        self.assertLess(cuts[-1], duration)

    def test_foley_bank_contains_all_twelve_two_second_slots(self):
        path = Path(__file__).resolve().parents[1] / 'runtime/bocage/orchard-foley.flac'
        header = path.read_bytes()[:42]
        self.assertEqual(header[:4], b'fLaC')
        block_header = header[4]
        self.assertEqual(block_header & 0x7F, 0)
        block_size = int.from_bytes(header[5:8], 'big')
        self.assertEqual(block_size, 34)
        packed = struct.unpack('>Q', header[18:26])[0]
        sample_rate = (packed >> 44) & 0xFFFFF
        channels = ((packed >> 41) & 0x7) + 1
        bits_per_sample = ((packed >> 36) & 0x1F) + 1
        total_samples = packed & 0xFFFFFFFFF
        self.assertEqual(sample_rate, 32000)
        self.assertEqual(channels, 1)
        self.assertEqual(bits_per_sample, 16)
        self.assertEqual(total_samples, 12 * 2 * 32000)


    @unittest.skipUnless(shutil.which('ffmpeg'), 'decoding the score requires FFmpeg')
    def test_skirmish_score_loops_on_the_downbeat_without_silent_padding(self):
        path = Path(__file__).resolve().parents[1] / 'runtime/bocage/orchard-watch.mp3'
        pcm = subprocess.check_output([
            'ffmpeg', '-nostdin', '-v', 'error', '-i', str(path), '-f', 's16le', '-',
        ])
        # Count decoded stereo frames, excluding the MP3 encoder delay.
        rate = 32000
        self.assertEqual(len(pcm), 32 * 4 * round(.64 * rate) * 4)
        for edge in (pcm[:1280], pcm[-1280:]):
            for channel in zip(*struct.iter_unpack('<hh', edge)):
                self.assertGreater(max(map(abs, channel)), 100)
        for first, last in zip(struct.unpack('<hh', pcm[:4]), struct.unpack('<hh', pcm[-4:])):
            self.assertLess(abs(first - last), 2048)


class StationMapTest(unittest.TestCase):
    """The station battlefield ships both a landscape GLB and a baked surface module."""

    def read_glb(self, name):
        path = Path(__file__).resolve().parents[1] / 'runtime/bocage' / name
        with path.open('rb') as stream:
            magic, version, _, length, kind = struct.unpack('<4sIII4s', stream.read(20))
            self.assertEqual((magic, version, kind), (b'glTF', 2, b'JSON'))
            return json.loads(stream.read(length))

    def test_station_landscape_carries_the_whole_yard(self):
        glb = self.read_glb('drive-station.glb')
        names = {node.get('name', '') for node in glb['nodes']}
        for expected in ('GEO-Station ground, lanes and square', 'GEO-Station platform',
                         'GEO-Station house', 'GEO-Goods shed', 'GEO-Engine shed',
                         'GEO-Signal box', 'GEO-Water tower', 'GEO-Gate keeper hut',
                         'GEO-Level crossing decks and barriers', 'GEO-Station rails',
                         'GEO-Station sleepers', 'GEO-Station hedgerows'):
            self.assertIn(expected, names)
        # Platform, yard and lineside fittings carry the station detail.
        for expected in ('GEO-Platform coping stones', 'GEO-Platform lamps and canopy',
                         'GEO-Station platform furniture', 'GEO-Station forecourt furniture',
                         'GEO-Station lineside furniture', 'GEO-Station poplars',
                         'GEO-Station crates and drums', 'GEO-Station buffers, sandbags and kit',
                         'GEO-Station telegraph poles', 'GEO-Loading dock'):
            self.assertIn(expected, names)
        wagons = [n for n in names if n.startswith('GEO-Freight wagon')]
        self.assertEqual(len(wagons), 15)
        self.assertEqual(len([n for n in names if n.startswith('GEO-Village house')]), 8)
        # Painted signage on the buildings and the direction post.
        stencils = {name[:-4] if name.endswith('.001') else name
                    for name in names if name.startswith('GEO-Stencil ')}
        self.assertEqual(len(stencils), 7)
        for expected in ('GEO-Stencil GARE DU VERGER', 'GEO-Stencil MARCHANDISES',
                         'GEO-Stencil DEPOT', 'GEO-Stencil POSTE',
                         'GEO-Stencil LE VERGER',
                         'GEO-Stencil VERGER 2 km', 'GEO-Stencil HALTE DU MARCHE'):
            self.assertIn(expected, stencils)

    def test_loose_wood_in_each_landscape_matches_the_driving_surface(self):
        art = Path(__file__).resolve().parents[1] / 'runtime/bocage'
        for name in ('orchard', 'quayside', 'airfield'):
            with self.subTest(name=name):
                source = (art / f'{name}-ground.mjs').read_text()
                data = json.loads(source.split('=', 1)[1].rstrip().rstrip(';'))
                props = [n for n in self.read_glb(f'drive-{name}.glb')['nodes'] if 'gateId' in n.get('extras', {})]
                self.assertCountEqual((p['extras']['gateId'] for p in props), (g['id'] for g in data['gates']))
                indexed = {g['id']: g for g in data['gates']}
                self.assertEqual(len(indexed), len(props))
                self.assertEqual({g['kind'] for g in indexed.values()}, {'fence', 'crate'})
                for p in props:
                    gate = indexed[p['extras']['gateId']]
                    self.assertEqual(p['extras']['woodKind'], gate['kind'])
                    pos = p['matrix'][12:15] if 'matrix' in p else p['translation']
                    self.assertAlmostEqual(pos[0], gate['x'], places=4)
                    self.assertAlmostEqual(pos[2], gate['z'], places=4)

    def test_station_surface_module_matches_the_landscape(self):
        path = Path(__file__).resolve().parents[1] / 'runtime/bocage/station-ground.mjs'
        source = path.read_text()
        self.assertTrue(source.startswith('// Baked from the Blender'))
        data = json.loads(source[source.index('=') + 1:].rstrip().rstrip(';'))
        self.assertEqual((data['halfWidth'], data['halfDepth']), (100, 70))
        self.assertEqual(data['nx'], 409)
        self.assertEqual(data['nz'], 289)
        self.assertEqual([name for name, _, _ in data['landmarks']],
                         ['车站', '道口', '货场', '机务段', '货棚'])
        self.assertEqual(len(data['bricks']), 12)
        self.assertEqual(len([p for p in data['props'] if p[5] == 'wagon']), 15)
        gate, = data['gates']
        nodes = self.read_glb('drive-station.glb')['nodes']
        arm, = [n for n in nodes if n.get('extras', {}).get('gateId') == gate['id']]
        pivot_x, _, pivot_z = arm['translation']
        self.assertAlmostEqual(pivot_x + arm['extras']['armLength']/2, gate['x'])
        self.assertAlmostEqual(pivot_z, gate['z'])
        self.assertTrue(any(n.get('name') == 'GEO-Station west platform ramp' for n in nodes))
        # The cover grid must be a full-size buffer for the 0.5 m sample step.
        for key in ('ground', 'cover', 'shellCover', 'roads'):
            self.assertEqual(len(base64.b64decode(data[key])), data['nx'] * data['nz'], key)

