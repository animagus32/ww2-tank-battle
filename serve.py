"""Serve the 二战舰队 · 诺曼底果园 pages."""
import argparse
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path


ROOT = Path(__file__).resolve().parent
DEFAULT_PORT = 8023
MAX_REQUEST_BYTES = 32_768
PAGES = {'tank-battle.html', 'tank-exhibit.html', 'bocage.html'}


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

    def send_head(self):
        if not self.is_local_host():
            self.send_error(HTTPStatus.FORBIDDEN)
            return None
        path = Path(self.translate_path(self.path)).resolve()
        if path.is_relative_to(ROOT):
            relative = path.relative_to(ROOT)
            if relative == Path(".") or relative.as_posix() in PAGES:
                return super().send_head()
            if (relative.parts[0] in {"lib", "runtime"} and path.is_file()
                    and not any(part.startswith(".") for part in relative.parts)):
                return super().send_head()
        self.send_error(HTTPStatus.NOT_FOUND)
        return None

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
        print(f"二战舰队 · 诺曼底果园: http://127.0.0.1:{server.server_port}/", flush=True)
        server.serve_forever()


if __name__ == "__main__":
    main()
