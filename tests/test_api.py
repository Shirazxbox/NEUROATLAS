import json
import os
from http.server import ThreadingHTTPServer
from pathlib import Path
import sys
import threading
import unittest
from unittest.mock import patch
import urllib.error
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from api import chat as chat_api
from api import status as status_api


class TestNeuroAtlasStatus(unittest.TestCase):
    def test_status_online_when_both_keys_present(self):
        with patch.dict(os.environ, {"GEMINI_API_KEY": "test-g", "GROQ_API_KEY": "test-q"}, clear=True):
            payload = status_api.get_status_payload()
            self.assertEqual(payload["status"], "online")
            self.assertTrue(payload["ai_ready"])
            self.assertIsNone(payload["reason"])
            self.assertTrue(payload["educational_only"])

    def test_status_degraded_when_only_one_key_present(self):
        with patch.dict(os.environ, {"GEMINI_API_KEY": "test-g"}, clear=True):
            payload = status_api.get_status_payload()
            self.assertEqual(payload["status"], "degraded")
            self.assertTrue(payload["ai_ready"])
            self.assertEqual(payload["reason"], "missing_fallback_provider")

        with patch.dict(os.environ, {"GROQ_API_KEY": "test-q"}, clear=True):
            payload = status_api.get_status_payload()
            self.assertEqual(payload["status"], "degraded")
            self.assertTrue(payload["ai_ready"])
            self.assertEqual(payload["reason"], "missing_primary_provider")

    def test_status_offline_when_no_keys_present(self):
        with patch.dict(os.environ, {}, clear=True):
            payload = status_api.get_status_payload()
            self.assertEqual(payload["status"], "offline")
            self.assertFalse(payload["ai_ready"])
            self.assertEqual(payload["reason"], "no_ai_keys_configured")


class TestNeuroAtlasChatAndSecurity(unittest.TestCase):
    def setUp(self):
        with chat_api._RATE_LOCK:
            chat_api._RATE_BUCKETS.clear()

    def test_rejects_empty_input(self):
        with patch.dict(os.environ, {"GEMINI_API_KEY": "g-key"}, clear=True):
            code, body, _ = chat_api.process_chat_request({"message": "   "})
            self.assertEqual(code, 400)
            self.assertIn("error", body)
            self.assertIn("requestId", body)

    def test_rejects_message_over_2000_chars(self):
        with patch.dict(os.environ, {"GEMINI_API_KEY": "g-key"}, clear=True):
            code, body, _ = chat_api.process_chat_request({"message": "a" * 2001, "mode": "chat"})
            self.assertEqual(code, 400)
            self.assertIn("2000", body["error"])

    def test_rejects_non_dict_payload(self):
        code, body, _ = chat_api.process_chat_request(["not", "a", "dict"])  # type: ignore[arg-type]
        self.assertEqual(code, 400)
        self.assertIn("error", body)

    def test_rejects_invalid_mode(self):
        with patch.dict(os.environ, {"GEMINI_API_KEY": "g-key"}, clear=True):
            code, body, _ = chat_api.process_chat_request({"message": "hello", "mode": "admin_exec"})
            self.assertEqual(code, 400)
            self.assertIn("Invalid mode", body["error"])

    def test_rejects_invalid_chapter_id_in_quiz(self):
        with patch.dict(os.environ, {"GEMINI_API_KEY": "g-key"}, clear=True):
            code, body, _ = chat_api.process_chat_request({"mode": "quiz", "chapterId": "99", "count": 5})
            self.assertEqual(code, 400)
            self.assertIn("chapterId", body["error"])

    def test_rejects_quiz_count_over_10(self):
        with patch.dict(os.environ, {"GEMINI_API_KEY": "g-key"}, clear=True):
            code, body, _ = chat_api.process_chat_request({"mode": "quiz", "chapterId": "01", "count": 11})
            self.assertEqual(code, 400)
            self.assertIn("between 1 and 10", body["error"])

    def test_accepts_valid_quiz_output(self):
        valid_quiz_json = json.dumps({
            "questions": [
                {
                    "id": "q1",
                    "question": "Which structures belong to the CNS?",
                    "options": ["Brain and spinal cord", "Cranial nerves", "Muscles", "Glands"],
                    "correctIndex": 0,
                    "explanation": "The CNS consists of the brain and spinal cord.",
                    "sourceChapter": "01",
                }
            ]
        })
        with patch.dict(os.environ, {"GEMINI_API_KEY": "g-key"}, clear=True):
            with patch.object(chat_api, "_call_gemini", return_value=(valid_quiz_json, "Gemini (mock)")):
                code, body, _ = chat_api.process_chat_request({"mode": "quiz", "chapterId": "01", "count": 1})
                self.assertEqual(code, 200)
                self.assertEqual(len(body["questions"]), 1)
                self.assertEqual(body["questions"][0]["correctIndex"], 0)
                self.assertEqual(body["questions"][0]["sourceChapter"], "01")

    def test_rejects_out_of_range_correct_index_in_quiz(self):
        bad_quiz_json = json.dumps({
            "questions": [
                {
                    "id": "q1",
                    "question": "Sample question?",
                    "options": ["A", "B", "C", "D"],
                    "correctIndex": 5,
                    "explanation": "Explanation",
                    "sourceChapter": "01",
                }
            ]
        })
        with patch.dict(os.environ, {"GEMINI_API_KEY": "g-key"}, clear=True):
            with patch.object(chat_api, "_call_gemini", return_value=(bad_quiz_json, "Gemini (mock)")):
                code, body, _ = chat_api.process_chat_request({"mode": "quiz", "chapterId": "01", "count": 1})
                self.assertEqual(code, 502)
                self.assertIn("valid quiz", body["error"])

    def test_rejects_fake_or_invalid_pmid_citations(self):
        cleaned = chat_api._validate_citations([
            {"pmid": "12345678", "title": "Real Study", "year": "2024", "journal": "Nature"},
            {"pmid": "FAKE-999", "title": "Invented Study", "year": "2025", "journal": "Fake"},
            {"pmid": "", "title": "Missing PMID"},
            {"pmid": "12345678", "title": "Duplicate PMID"},
        ])
        self.assertEqual(len(cleaned), 1)
        self.assertEqual(cleaned[0]["pmid"], "12345678")
        self.assertEqual(cleaned[0]["url"], "https://pubmed.ncbi.nlm.nih.gov/12345678/")

    def test_rejects_non_whitelisted_actions(self):
        self.assertIsNone(chat_api._sanitize_action({"type": "execute_js", "code": "alert(1)"}))
        self.assertIsNone(chat_api._sanitize_action({"type": "open_chapter", "chapterId": "99"}))
        self.assertIsNone(chat_api._sanitize_action({"type": "highlight_region", "regionId": "liver"}))
        self.assertEqual(
            chat_api._sanitize_action({"type": "highlight_region", "regionId": "hippocampus"}),
            {"type": "highlight_region", "regionId": "hippocampus"},
        )
        self.assertEqual(
            chat_api._sanitize_action({"type": "open_chapter", "chapterId": "6"}),
            {"type": "open_chapter", "chapterId": "06"},
        )

    def test_gemini_failure_falls_back_to_groq(self):
        groq_reply = json.dumps({
            "answer": "The hippocampus organizes declarative memory.",
            "action": {"type": "highlight_region", "regionId": "hippocampus"},
        })
        with patch.dict(os.environ, {"GEMINI_API_KEY": "g-key", "GROQ_API_KEY": "q-key"}, clear=True):
            with patch.object(chat_api, "fetch_pubmed_evidence", return_value=("available", [
                {
                    "pmid": "39123456",
                    "title": "Hippocampal memory circuits",
                    "year": "2024",
                    "journal": "Neuron",
                    "url": "https://pubmed.ncbi.nlm.nih.gov/39123456/",
                    "abstract": "Memory consolidation study.",
                }
            ])):
                with patch.object(chat_api, "_call_gemini", side_effect=RuntimeError("SECRET_GEMINI_FAILURE")):
                    with patch.object(chat_api, "_call_groq", return_value=(groq_reply, "Groq (mock)")):
                        code, body, _ = chat_api.process_chat_request({"message": "Explain hippocampus memory"})
                        self.assertEqual(code, 200)
                        self.assertIn("Groq", body["provider"])
                        self.assertEqual(body["evidenceStatus"], "available")
                        self.assertEqual(len(body["citations"]), 1)
                        self.assertEqual(body["action"], {"type": "highlight_region", "regionId": "hippocampus"})

    def test_both_providers_fail_returns_controlled_502_without_leaking_upstream_text(self):
        secret_msg = "UPSTREAM_SECRET_KEY_sk_live_9999_RAW_ERROR"
        with patch.dict(os.environ, {"GEMINI_API_KEY": "g-key", "GROQ_API_KEY": "q-key"}, clear=True):
            with patch.object(chat_api, "fetch_pubmed_evidence", return_value=("not_needed", [])):
                with patch.object(chat_api, "_call_gemini", side_effect=RuntimeError(secret_msg)):
                    with patch.object(chat_api, "_call_groq", side_effect=RuntimeError(secret_msg)):
                        code, body, _ = chat_api.process_chat_request({"message": "Hi"})
                        self.assertEqual(code, 502)
                        serialized = json.dumps(body)
                        self.assertNotIn("UPSTREAM_SECRET_KEY", serialized)
                        self.assertNotIn("sk_live_9999", serialized)
                        self.assertIn("requestId", body)

    def test_pubmed_failure_clears_citations_and_marks_unavailable(self):
        with patch.dict(os.environ, {"GEMINI_API_KEY": "g-key"}, clear=True):
            with patch.object(chat_api, "_http_request", side_effect=RuntimeError("PubMed timeout")):
                status, articles = chat_api.fetch_pubmed_evidence("Explain hippocampal memory consolidation")
                self.assertEqual(status, "unavailable")
                self.assertEqual(articles, [])

            ai_json = json.dumps({"answer": "Educational explanation without citations.", "action": None})
            with patch.object(chat_api, "fetch_pubmed_evidence", return_value=("unavailable", [])):
                with patch.object(chat_api, "_call_gemini", return_value=(ai_json, "Gemini (mock)")):
                    code, body, _ = chat_api.process_chat_request({"message": "Explain hippocampal memory"})
                    self.assertEqual(code, 200)
                    self.assertEqual(body["citations"], [])
                    self.assertEqual(body["evidenceStatus"], "unavailable")

    def test_rate_limit_returns_429(self):
        with patch.dict(os.environ, {"GEMINI_API_KEY": "g-key", "RATE_LIMIT_RPM": "3"}, clear=True):
            with patch.object(chat_api, "fetch_pubmed_evidence", return_value=("not_needed", [])):
                with patch.object(chat_api, "_call_gemini", return_value=('{"answer":"Hi!","action":null}', "Gemini")):
                    for _ in range(3):
                        code, _, _ = chat_api.process_chat_request({"message": "Hi"}, client_ip="203.0.113.5")
                        self.assertEqual(code, 200)
                    code, body, headers = chat_api.process_chat_request({"message": "Hi"}, client_ip="203.0.113.5")
                    self.assertEqual(code, 429)
                    self.assertIn("Retry-After", headers)
                    self.assertIn("Too many requests", body["error"])


class TestHttpHandlerSecurity(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), chat_api.handler)
        cls.port = cls.server.server_address[1]
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def test_get_returns_405(self):
        req = urllib.request.Request(f"http://127.0.0.1:{self.port}/api/chat", method="GET")
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            urllib.request.urlopen(req)
        self.assertEqual(ctx.exception.code, 405)

    def test_disallowed_origin_returns_403(self):
        req = urllib.request.Request(
            f"http://127.0.0.1:{self.port}/api/chat",
            data=b'{"message":"Hi"}',
            headers={"Content-Type": "application/json", "Origin": "https://evil-site.example"},
            method="POST",
        )
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            urllib.request.urlopen(req)
        self.assertEqual(ctx.exception.code, 403)

    def test_invalid_json_returns_400(self):
        req = urllib.request.Request(
            f"http://127.0.0.1:{self.port}/api/chat",
            data=b"{bad-json",
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            urllib.request.urlopen(req)
        self.assertEqual(ctx.exception.code, 400)

    def test_oversized_body_returns_413(self):
        req = urllib.request.Request(
            f"http://127.0.0.1:{self.port}/api/chat",
            data=b"x" * (chat_api.MAX_BODY_BYTES + 10),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            urllib.request.urlopen(req)
        self.assertEqual(ctx.exception.code, 413)


if __name__ == "__main__":
    unittest.main()