"""Catch a scenery-only re-export that silently loses the moving vehicle rigs or shot cuts."""
import base64
import json
from pathlib import Path
import struct
import unittest


class OrchardSequenceTest(unittest.TestCase):
    def read_glb(self, name):
        path = Path(__file__).resolve().parents[1] / 'runtime/bocage' / name
        with path.open('rb') as stream:
            magic, version, _, length, kind = struct.unpack('<4sIII4s', stream.read(20))
            self.assertEqual((magic, version, kind), (b'glTF', 2, b'JSON'))
            return json.loads(stream.read(length))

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
            self.assertIn('CC-BY-4.0', tank['extras']['license'])
            self.assertTrue(tank['extras']['source'].startswith(('https://sketchfab.com/3d-models/', 'https://tankmuseum.org/')))
            for prop in ('slide', 'turretId', 'suspensionId'):
                self.assertEqual(sum(prop in n.get('extras', {}) for n in parts), 1)
            turret = next(n for n in parts if 'turretId' in n.get('extras', {}))
            slide = next(n for n in subtree(turret) if n.get('extras', {}).get('slide'))
            self.assertTrue(any('mesh' in n for n in subtree(slide)))
            self.assertTrue(any('rollingRadius' in n.get('extras', {}) for n in parts))
            belts = [n for n in subtree(tank) if 'shoePitch' in n.get('extras', {})]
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
                         {'218', '413', 'M24', 'M26', 'TigerI', 'TigerII', 'T34', 'KV1', 'M1542', 'KV2'})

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
        # The cover grid must be a full-size buffer for the 0.5 m sample step.
        for key in ('ground', 'cover', 'shellCover', 'roads'):
            self.assertEqual(len(base64.b64decode(data[key])), data['nx'] * data['nz'], key)

