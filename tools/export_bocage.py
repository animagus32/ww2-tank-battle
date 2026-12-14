"""Pack the tank film and the playable arcade into linked, standalone pages."""
import json
import re
try:
    from export_core import ROOT, embed, write_exhibit
except ImportError:  # imported as tools.export_bocage
    from tools.export_core import ROOT, embed, write_exhibit


def export():
    vehicles = json.loads((ROOT / 'lib/orchard-vehicles.json').read_text())
    tank_files = tuple(f'tanks/{key}.glb' for key in vehicles)
    page = (ROOT/'bocage.html').read_text()
    page = re.sub(r'<a\b[^>]*\bdata-online\b[^>]*>.*?</a>', '', page)
    assets = {'le-verger.glb': embed(ROOT/'runtime/bocage/le-verger.glb')}
    write_exhibit(page, ROOT/'dist/bocage.html', 'bocage-assets', assets, include_ocean=False)
    game = (ROOT/'tank-battle.html').read_text()
    game = re.sub(r'<a\b[^>]*\bdata-online\b[^>]*>.*?</a>', '', game)
    write_exhibit(game, ROOT/'dist/tank-battle.html', 'tank-assets',
                  {name: embed(ROOT/'runtime/bocage'/name) for name in
                   (*tank_files, 'drive-orchard.glb', 'drive-station.glb', 'drive-quayside.glb',
                    'drive-windmill.glb', 'drive-airfield.glb', 'drive-yanxi.glb', 'flight-prop.glb')},
                  include_ocean=False, extra_licenses=('yuka.LICENSE',))
    race = (ROOT/'tank-race.html').read_text()
    race_models = ('chaffee', 'sherman', 'pershing', 'churchill7')
    write_exhibit(race, ROOT/'dist/tank-race.html', 'race-assets',
                  {f'tanks/{key}.glb': embed(ROOT/'runtime/bocage/tanks'/f'{key}.glb') for key in race_models},
                  include_ocean=False)
    exhibit = (ROOT/'tank-exhibit.html').read_text()
    exhibit = re.sub(r'<a\b[^>]*\bdata-online\b[^>]*>.*?</a>', '', exhibit)
    write_exhibit(exhibit, ROOT/'dist/tank-exhibit.html', 'tank-exhibit-assets',
                  {name: embed(ROOT/'runtime/bocage'/name) for name in (*tank_files, 'flight-prop.glb', 'nara-191371.webp', 'iwm-b6344.webp')},
                  include_ocean=False)


if __name__ == '__main__':
    export()
