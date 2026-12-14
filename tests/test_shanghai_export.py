"""The campaign must also work outside the source tree."""
import base64
import io
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory
import unittest
import wave

import serve
from tools.export_shanghai import ROOT, export


class ShanghaiExportTest(unittest.TestCase):
    def test_game_is_reachable_on_the_web_and_in_the_mac_app(self):
        self.assertIn('shanghai.html', serve.PAGES)
        self.assertIn('href="shanghai.html"', (ROOT / 'index.html').read_text())
        menu = json.loads((ROOT / 'tools/macos/game/scenes.json').read_text())
        self.assertEqual(set(menu['shanghai.html']), {'zh', 'en'})

    def test_creek_keeps_detachable_gates_baked_shading_and_embedded_relief(self):
        data = (ROOT / 'runtime/shanghai/map.glb').read_bytes()
        doc = json.loads(data[20:20+int.from_bytes(data[12:16], 'little')])
        groups = {node.get('name') for node in doc['nodes']}
        self.assertLessEqual({
            'GEO-Arch0', 'GEO-Arch1', 'GEO-Arch2', 'GEO-Warehouse', 'GEO-Plane trees',
            'GEO-Timber shops and shutters', 'GEO-Freight jetties', 'GEO-South shore mills',
            'GEO-Shell0', 'GEO-Shell1', 'GEO-Mill0', 'GEO-Mill1', 'GEO-Power0', 'GEO-Power1',
            'GEO-Steamer0', 'GEO-Steamer1', 'GEO-Steamer2', 'GEO-Convoy', 'GEO-Ferry',
            'GEO-Quay cranes', 'GEO-Stall', 'GEO-Bridge uprights', 'GEO-Cantilever walks and lamps'
        }, groups)
        relief = {m['name'] for m in doc['materials'] if 'normalTexture' in m}
        self.assertLessEqual({'Road', 'Paving', 'Brick', 'Tile'}, relief)
        self.assertTrue(all('bufferView' in image for image in doc['images']))
        self.assertTrue(any('COLOR_0' in p['attributes']
                            for mesh in doc['meshes'] for p in mesh['primitives']))

    def test_enemy_vehicle_rigs_keep_a_separate_turret_and_artist_credit(self):
        page = (ROOT / 'shanghai.html').read_text()
        for key, author in [('light', 'Jesper Landin'), ('scout', 'buh')]:
            with self.subTest(key=key):
                data = (ROOT / 'runtime/shanghai' / (key + '.glb')).read_bytes()
                length = int.from_bytes(data[12:16], 'little')
                doc = json.loads(data[20:20+length])
                nodes = doc['nodes']
                root = next(n for n in nodes if 'source' in n.get('extras', {}))
                credit = root['extras']
                self.assertIn(author, credit['author'])
                self.assertIn('CC-BY-4.0', credit['license'])
                self.assertIn(credit['source'], page)
                crown = next(n for n in nodes if n.get('name') == 'Crown')
                self.assertIn(nodes.index(crown), root['children'])
                self.assertGreater(len(root['children']), 1)
                self.assertTrue(crown.get('children'))
                self.assertTrue(all('bufferView' in image for image in doc['images']))

    def test_standalone_game_contains_the_models_and_no_local_source_links(self):
        with TemporaryDirectory() as directory:
            output = Path(directory) / 'shanghai.html'
            export(output)
            html = output.read_text()
        self.assertIsNone(re.search(r'(?:src|href)="(?:lib/|runtime/|index\.html)', html))
        self.assertEqual(html.count('type="importmap"'), 1)
        assets = json.loads(re.search(r'id="shanghai-assets">([^<]+)', html)[1])
        models = {f'runtime/shanghai/{key}.glb' for key in ('map', 'light', 'scout')}
        models.update(f'runtime/bocage/tanks/{key}.glb' for key in ('panzer4', 'sherman', 't34'))
        for name in models:
            with self.subTest(name=name):
                data = base64.b64decode(assets[name].split(',', 1)[1], validate=True)
                self.assertEqual(data[:4], b'glTF')
                self.assertEqual(data, (ROOT / name).read_bytes())
        for cue in ('start', 'wave', 'wave2', 'wave3', 'final', 'reinforce', 'repair', 'breach', 'win', 'lost',
                    'bridge', 'bridge2', 'bridge3', 'mill', 'port', 'sailing', 'sailing2'):
            name = f'runtime/shanghai/radio/{cue}.wav'
            with self.subTest(name=name):
                data = base64.b64decode(assets[name].split(',', 1)[1], validate=True)
                self.assertEqual(data, (ROOT / name).read_bytes())
                with wave.open(io.BytesIO(data)) as audio:
                    self.assertEqual(audio.getnchannels(), 1)
                    self.assertEqual(audio.getsampwidth(), 2)
                    self.assertEqual(audio.getframerate(), 16000)
                    self.assertTrue(0.5 < audio.getnframes()/16000 < 3)
