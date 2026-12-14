"""Serve the 二战坦克大战 · 诺曼底果园与苏州河防线 pages."""
import argparse
from collections import OrderedDict
import gzip
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import io
import json
from pathlib import Path
import threading


ROOT = Path(__file__).resolve().parent
DEFAULT_PORT = 8023
MAX_REQUEST_BYTES = 32_768
PAGES = {'bocage.html', 'shanghai.html', 'tank-battle.html', 'tank-exhibit.html', 'tank-race.html'}
GZIP_EXTENSIONS = {".html", ".css", ".js", ".mjs", ".json", ".svg", ".txt"}
GZIP_MIN_BYTES = 1024
_GZIP_LOCK = threading.Lock()
_GZIP_CACHE = OrderedDict()
_GZIP_CACHE_MAX = 64


def compressed_bytes(target, st):
    """Return gzip-compressed static content with bounded caching."""
    key = (str(target), st.st_mtime_ns, st.st_size)
    with _GZIP_LOCK:
        cached = _GZIP_CACHE.get(key)
        if cached is not None:
            _GZIP_CACHE.move_to_end(key)
            return cached
    data = gzip.compress(target.read_bytes(), compresslevel=1 if target.suffix == ".glb" else 6)
    with _GZIP_LOCK:
        _GZIP_CACHE[key] = data
        _GZIP_CACHE.move_to_end(key)
        while len(_GZIP_CACHE) > _GZIP_CACHE_MAX:
            _GZIP_CACHE.popitem(last=False)
    return data


class FleetHandler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".mjs": "text/javascript",
        ".glb": "model/gltf-binary",
        ".gltf": "model/gltf+json",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def is_local_host(self):
        port = self.server.server_port
        return self.headers.get("Host") in {f"127.0.0.1:{port}", f"localhost:{port}"}

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def _allowed_target(self):
        path = Path(self.translate_path(self.path)).resolve()
        if not path.is_relative_to(ROOT):
            return None
        relative = path.relative_to(ROOT)
        if relative in {Path("."), Path("index.html")}:
            candidate = ROOT / "index.html"
            return candidate if candidate.is_file() else None
        if relative.as_posix() in PAGES and path.is_file():
            return path
        if (relative.parts[0] in {"lib", "runtime"} and path.is_file()
                and not any(part.startswith(".") for part in relative.parts)):
            return path
        return None

    def send_head(self):
        if not self.is_local_host():
            self.send_error(HTTPStatus.FORBIDDEN)
            return None
        target = self._allowed_target()
        if target is None:
            self.send_error(HTTPStatus.NOT_FOUND)
            return None

        st = target.stat()
        etag = f'W/"{st.st_mtime_ns:x}-{st.st_size:x}"'
        battle_landscape = target.parent == ROOT / "runtime/bocage" and target.match("drive-*.glb")
        compressible = st.st_size >= GZIP_MIN_BYTES and (target.suffix.lower() in GZIP_EXTENSIONS or battle_landscape)
        inm = self.headers.get("If-None-Match", "")
        if inm == "*" or etag in [tok.strip() for tok in inm.split(",") if tok.strip()]:
            self.send_response(HTTPStatus.NOT_MODIFIED)
            self.send_header("ETag", etag)
            if compressible:
                self.send_header("Vary", "Accept-Encoding")
            self.end_headers()
            return None

        accepts_gzip = "gzip" in self.headers.get("Accept-Encoding", "").lower()
        ctype = self.guess_type(str(target))
        if compressible and accepts_gzip:
            gz = compressed_bytes(target, st)
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Encoding", "gzip")
            if battle_landscape:
                self.send_header("X-Uncompressed-Content-Length", str(st.st_size))
            self.send_header("Content-Length", str(len(gz)))
            self.send_header("ETag", etag)
            self.send_header("Vary", "Accept-Encoding")
            self.send_header("Last-Modified", self.date_time_string(st.st_mtime))
            self.end_headers()
            return io.BytesIO(gz)

        handle = target.open("rb")
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(st.st_size))
        self.send_header("ETag", etag)
        if compressible:
            self.send_header("Vary", "Accept-Encoding")
        self.send_header("Last-Modified", self.date_time_string(st.st_mtime))
        self.end_headers()
        return handle

    def reply(self, status, **data):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        self.reply(HTTPStatus.NOT_FOUND, error="该仓库不提供模型决策接口。")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=DEFAULT_PORT)
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", args.port), FleetHandler) as server:
        print(f"二战坦克大战 · 诺曼底果园与苏州河防线: http://127.0.0.1:{server.server_port}/", flush=True)
        server.serve_forever()


if __name__ == "__main__":
    main()
