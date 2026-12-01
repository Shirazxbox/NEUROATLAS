from http.server import BaseHTTPRequestHandler
import json
import os
from urllib.parse import urlparse

DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"
DEFAULT_GROQ_MODEL = "qwen/qwen3.8-27b"
DEFAULT_ALLOWED_ORIGIN = "https://neuroatlas-alpha.vercel.app"


def _is_origin_allowed(origin: str) -> bool:
    if not origin:
        return False
    raw = os.environ.get("ALLOWED_ORIGINS", "").strip()
    allowed = [o.strip().rstrip("/") for o in raw.split(",") if o.strip()] if raw else [DEFAULT_ALLOWED_ORIGIN]
    normalized = origin.strip().rstrip("/")
    if normalized in allowed:
        return True
    try:
        parsed = urlparse(normalized)
        if parsed.scheme in ("http", "https") and parsed.hostname in ("127.0.0.1", "localhost"):
            return True
    except Exception:
        return False
    return False


def get_status_payload() -> dict:
    has_gemini = bool(os.environ.get("GEMINI_API_KEY", "").strip())
    has_groq = bool(os.environ.get("GROQ_API_KEY", "").strip())
    has_upstash = bool(
        os.environ.get("UPSTASH_REDIS_REST_URL", "").strip()
        and os.environ.get("UPSTASH_REDIS_REST_TOKEN", "").strip()
    )

    if has_gemini and has_groq:
        overall = "online"
        reason = None
    elif has_gemini:
        overall = "degraded"
        reason = "missing_fallback_provider"
    elif has_groq:
        overall = "degraded"
        reason = "missing_primary_provider"
    else:
        overall = "offline"
        reason = "no_ai_keys_configured"

    gemini_model = os.environ.get("GEMINI_MODEL", "").strip() or DEFAULT_GEMINI_MODEL
    groq_model = os.environ.get("GROQ_MODEL", "").strip() or DEFAULT_GROQ_MODEL

    return {
        "status": overall,
        "reason": reason,
        "project": "NEUROATLAS",
        "owner": "Narges Bayat",
        "educational_only": True,
        "ai_ready": has_gemini or has_groq,
        "providers": {
            "gemini": has_gemini,
            "groq": has_groq,
        },
        "models": {
            "gemini": gemini_model,
            "groq": groq_model,
        },
        "features": {
            "pubmed_evidence": True,
            "quiz_mode": True,
            "rate_limit_backend": "upstash" if has_upstash else "memory",
        },
        "security": {
            "cors_restricted": True,
        },
    }


class handler(BaseHTTPRequestHandler):
    def _send_json(self, status_code: int, data: dict):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        origin = self.headers.get("Origin", "")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Vary", "Origin")
        if _is_origin_allowed(origin):
            self.send_header("Access-Control-Allow-Origin", origin.strip().rstrip("/"))
            self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()
        if status_code != 204:
            self.wfile.write(body)

    def do_OPTIONS(self):
        self._send_json(204, {})

    def do_GET(self):
        self._send_json(200, get_status_payload())

    def do_POST(self):
        self._send_json(405, {"error": "Method not allowed. Use GET."})

    def log_message(self, format, *args):
        return