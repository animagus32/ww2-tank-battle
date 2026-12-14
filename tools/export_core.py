"""Shared export machinery for the standalone offline exhibits.

Every exhibit is packed into one HTML file: ES modules become data URLs behind an
import map, and every asset referenced by the page is inlined as a data URL.

The helpers take the project root as an argument so callers can point them at a
different tree; the defaults are this repository.
"""
import base64
import json
import mimetypes
import os
from pathlib import Path
import re
from tempfile import NamedTemporaryFile


ROOT = Path(__file__).resolve().parents[1]
STATIC = ROOT / "runtime/fleet"
STATIC_IMPORT = re.compile(r"""(^import\s+(?:[^;'"]*?\sfrom\s*)?)(['"])(\.{1,2}/[^'"]+)\2""", re.MULTILINE)
STATIC_REEXPORT = re.compile(
    r"""(^[ \t]*export\s*(?:\{[^{};]*\}|\*(?:\s+as\s+[\w$]+)?)\s*from\s*)(['"])(\.{1,2}/[^'"]+)\2""",
    re.MULTILINE,
)
DYNAMIC_IMPORT = re.compile(r"""(\bimport\s*\(\s*)(['"])(\.{1,2}/[^'"]+)\2(?=\s*[,)])""")


def data_url(data, mime):
    return f"data:{mime};base64," + base64.b64encode(data).decode("ascii")


def embed_file(name, root=None, static=None):
    root = root or ROOT
    static = static or STATIC
    path = (root / name).resolve()
    if not path.is_relative_to(static):
        raise ValueError(f"Invalid exhibit asset: {name}")
    mime = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
    return data_url(path.read_bytes(), mime)


def embed(path):
    mime = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
    return data_url(path.read_bytes(), mime)


def embed_manifest(value, root=None, static=None):
    if isinstance(value, dict):
        return {key: embed_manifest(item, root, static) for key, item in value.items()}
    if isinstance(value, list):
        return [embed_manifest(item, root, static) for item in value]
    if isinstance(value, str) and value.startswith("runtime/fleet/"):
        return embed_file(value, root, static)
    return value


def script_json(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).replace("<", r"<\u003c")


def module_map(entry, root=None):
    root = root or ROOT
    imports = {}

    def visit(path):
        key = "fleet/" + path.relative_to(root).as_posix()
        if key not in imports:
            imports[key] = None

            def resolve(match):
                child = (path.parent / match[3]).resolve()
                return match[1] + match[2] + visit(child) + match[2]

            source = STATIC_IMPORT.sub(resolve, path.read_text())
            source = STATIC_REEXPORT.sub(resolve, source)
            source = DYNAMIC_IMPORT.sub(resolve, source)
            mime = "application/json" if path.suffix == ".json" else "text/javascript"
            imports[key] = data_url(source.encode(), mime)
        return key

    return visit(entry), {"imports": imports}


def inline_page_modules(page, data_scripts, root=None, *, entry_error=None):
    root = root or ROOT
    pattern = re.compile(r'<script type="module" src="([^"]+)"></script>')
    modules = list(pattern.finditer(page))
    imports = {}
    blocks = {}
    for tag in modules:
        name, mapping = module_map((root / tag[1]).resolve(), root)
        imports.update(mapping["imports"])
        statement = f'import {script_json(name)};'
        if tag == modules[-1]:
            if entry_error:
                statement = f'import({script_json(name)}).catch({entry_error});'
            blocks[tag[1]] = [*data_scripts]
        else:
            blocks[tag[1]] = []
        blocks[tag[1]].append(f'<script type="module">{statement}</script>')
    blocks[modules[0][1]].insert(0, '<script type="importmap">' + script_json({"imports": imports}) + '</script>')
    return pattern.sub(lambda tag: "\n".join(blocks[tag[1]]), page)


def write_exhibit(page, output, asset_id, assets, fleet_assets=None, *, include_ocean=True, extra_licenses=(),
                  root=None):
    root = root or ROOT
    if include_ocean:
        catalog = json.loads((root / "runtime/fleet/catalog.json").read_text())
        ocean = embed_manifest({key: catalog[key] for key in ("maps", "shipWash", "breakerRibbons")} | (fleet_assets or {}),
                               root)
    page = re.sub(r'src="(runtime/[^"]+)"', lambda m: 'src="' + embed(root / m[1]) + '"', page)
    page = re.sub(r'<link rel="stylesheet" href="([^"]+)">',
                  lambda m: "<style>\n" + (root / m[1]).read_text() + "</style>", page)
    licenses = {n: (root / "runtime/vendor" / n).read_text()
                for n in ("three.LICENSE", "meshoptimizer.LICENSE", *extra_licenses)}
    scripts = [
        '<script type="application/json" id="' + asset_id + '">' + script_json(assets) + '</script>',
        '<script type="application/json" id="third-party-licenses">' + script_json(licenses) + '</script>',
    ]
    if include_ocean:
        scripts.insert(1, '<script type="application/json" id="fleet-catalog">' + script_json(ocean) + '</script>')
    page = inline_page_modules(page, scripts, root)
    output.parent.mkdir(exist_ok=True, parents=True)
    with NamedTemporaryFile("w", encoding="utf-8", dir=output.parent, delete=False) as handle:
        pending = Path(handle.name)
        try:
            handle.write(page)
            handle.flush()
            pending.chmod(0o644)
            os.replace(pending, output)
        finally:
            pending.unlink(missing_ok=True)
    print(f"{output.name} ({output.stat().st_size / 1048576:.1f} MiB)")
