"""Pack the Suzhou Creek defense game and its vehicle models for offline play."""
import re

try:
    from export_core import ROOT, embed, write_exhibit
except ImportError:
    from tools.export_core import ROOT, embed, write_exhibit


def export(output=ROOT / 'dist/shanghai.html'):
    page = (ROOT / 'shanghai.html').read_text(encoding='utf-8')
    page = re.sub(r'<a\b[^>]*\bdata-online\b[^>]*>.*?</a>', '', page, flags=re.DOTALL)
    files = ['runtime/shanghai/map.glb', 'runtime/shanghai/light.glb', 'runtime/shanghai/scout.glb',
             'runtime/bocage/orchard-foley.flac']
    files.extend(path.relative_to(ROOT).as_posix()
                 for path in sorted((ROOT / 'runtime/shanghai/radio').glob('*.wav')))
    for tank in ('panzer4', 'sherman', 't34'):
        files.extend((f'runtime/bocage/tanks/{tank}.glb', f'runtime/bocage/garage/shanghai-{tank}.webp'))
    assets = {name: embed(ROOT / name) for name in files}
    write_exhibit(page, output, 'shanghai-assets', assets, include_ocean=False)


if __name__ == '__main__':
    export()
