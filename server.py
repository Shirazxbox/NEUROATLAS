#!/usr/bin/env python3
"""Local development server for NEUROATLAS."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from api.chat import MAX_BODY_BYTES, is_origin_allowed, process_chat_request
from api.status import get_status_payload

STATIC_MIME_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".webmanifest": "application/manifest+json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".ico": "image/x-icon",
    ".csv": "text/csv; charset=utf-8",
    ".txt": "text/plain; charset=utf-8",
    ".xml": "application/xml; charset=utf-8",
}

ROOT_STATIC_FILES = {
    "/index.html",
    "/app.html",
    "/offline.html",
    "/manifest.webmanifest",
    "/sw.js",
    "/robots.txt",
    "/sitemap.xml",
    "/favicon.ico",
}


def load_local_env():
    env_file = ROOT / ".env"
    if not env_file.is_file():
        return
    for raw in env_file.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def resolve_safe_static(url_path: str):
    rel = url_path.lstrip("/")
    if not rel or any(part.startswith(".") for part in Path(rel).parts):
        return None
    target = (ROOT / rel).resolve()
    try:
        if os.path.commonpath([str(ROOT), str(target)]) != str(ROOT):
            return None
    except ValueError:
        return None
    if target.suffix.lower() not in STATIC_MIME_TYPES or not target.is_file():
        return None
    return target


class LocalHandler(BaseHTTPRequestHandler):
    def _send_json(self, status_code: int, data: dict, extra_headers: dict | None = None):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        origin = self.headers.get("Origin", "")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Vary", "Origin")
        if origin and is_origin_allowed(origin):
            self.send_header("Access-Control-Allow-Origin", origin.strip().rstrip("/"))
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
        if extra_headers:
            for k, v in extra_headers.items():
                self.send_header(k, v)
        self.end_headers()
        if status_code != 204:
            self.wfile.write(body)

    def _send_file(self, file_path: Path, content_type: str):
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(file_path.read_bytes())

    def do_OPTIONS(self):
        origin = self.headers.get("Origin", "")
        if origin and not is_origin_allowed(origin):
            self._send_json(403, {"error": "Origin not allowed."})
            return
        self._send_json(204, {})

    def do_GET(self):
        path = self.path.split("?", 1)[0]

        if path == "/":
            path = "/index.html"

        if path in ROOT_STATIC_FILES or path.startswith(("/css/", "/js/", "/assets/", "/data/")):
            target_file = resolve_safe_static(path)
            if not target_file:
                self._send_json(404, {"error": "Static asset not found."})
                return
            self._send_file(target_file, STATIC_MIME_TYPES[target_file.suffix.lower()])
            return

        if path == "/api/status":
            self._send_json(200, get_status_payload())
            return

        if path == "/api/chat":
            self._send_json(405, {"error": "Method not allowed. Use POST."})
            return

        self._send_json(404, {"error": "Not Found"})

    def do_POST(self):
        path = self.path.split("?", 1)[0]
        if path != "/api/chat":
            self._send_json(404, {"error": "Not Found"})
            return

        origin = self.headers.get("Origin", "")
        if origin and not is_origin_allowed(origin):
            self._send_json(403, {"error": "Origin not allowed."})
            return

        ctype = (self.headers.get("Content-Type") or "").lower()
        if ctype and "application/json" not in ctype:
            self._send_json(400, {"error": "Content-Type must be application/json."})
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._send_json(400, {"error": "Invalid Content-Length header."})
            return

        if length < 0:
            self._send_json(400, {"error": "Invalid Content-Length header."})
            return
        if length > MAX_BODY_BYTES:
            self._send_json(413, {"error": "Request body too large."})
            return

        try:
            raw = self.rfile.read(length) if length > 0 else b"{}"
            payload = json.loads(raw.decode("utf-8"))
        except Exception:
            self._send_json(400, {"error": "Invalid JSON body."})
            return

        if not isinstance(payload, dict):
            self._send_json(400, {"error": "JSON body must be an object."})
            return

        xff = (self.headers.get("X-Forwarded-For") or "").strip()
        client_ip = xff.split(",")[0].strip() if xff else str(self.client_address[0])
        status_code, result, extra_headers = process_chat_request(payload, client_ip=client_ip)
        self._send_json(status_code, result, extra_headers=extra_headers)

    def log_message(self, format, *args):
        return


if __name__ == "__main__":
    load_local_env()
    port = int(os.environ.get("PORT", os.environ.get("NEUROATLAS_PORT", "8000")))
    server = ThreadingHTTPServer(("127.0.0.1", port), LocalHandler)
    print(f"NEUROATLAS local server listening on http://127.0.0.1:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()