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


class TestPubMedExtractionAndCitationIntegrity(unittest.TestCase):
    def setUp(self):
        with chat_api._RATE_LOCK:
            chat_api._RATE_BUCKETS.clear()

    def test_trilingual_amygdala_extraction(self):
        self.assertEqual(chat_api._extract_pubmed_terms("What does the amygdala do?"), ["amygdala"])
        self.assertEqual(chat_api._extract_pubmed_terms("آمیگدالا چه کاری انجام می‌دهد؟"), ["amygdala"])
        self.assertEqual(chat_api._extract_pubmed_terms("Amigdala ne işe yarar?"), ["amygdala"])

    def test_term_boundaries_prevent_nested_substring_leaks(self):
        self.assertEqual(chat_api._extract_pubmed_terms("Hipotalamus ne yapar?"), ["hypothalamus"])
        self.assertEqual(chat_api._extract_pubmed_terms("Beyincik nedir?"), ["cerebellum"])

    def test_empty_citations_rejects_numbered_brackets_and_fake_pmids(self):
        sanitized, repaired = chat_api.validate_and_sanitize_citations(
            "The amygdala processes threat [2] and fear [3] (PMID: 99999999).",
            [],
            lang="tr",
        )
        self.assertTrue(repaired)
        self.assertNotIn("[2]", sanitized)
        self.assertNotIn("[3]", sanitized)
        self.assertNotIn("99999999", sanitized)
        self.assertIn("PubMed", sanitized)

    def test_citation_contract_with_three_sources(self):
        cites = [
            {"pmid": "11111111", "title": "Study One"},
            {"pmid": "22222222", "title": "Study Two"},
            {"pmid": "33333333", "title": "Study Three"},
        ]
        txt = "Single [1], pair [1, 2], range [1-3], clipped [2-5], and invalid [4]."
        sanitized, repaired = chat_api.validate_and_sanitize_citations(txt, cites, lang="en")
        self.assertTrue(repaired)
        self.assertEqual(
            sanitized,
            "Single [1], pair [1, 2], range [1, 2, 3], clipped [2, 3], and invalid.",
        )

    def test_citation_contract_with_empty_sources_preserves_sentences(self):
        txt = "Single [1], pair [1, 2], range [1-3], and invalid [4]."
        sanitized, repaired = chat_api.validate_and_sanitize_citations(
            txt, [], lang="en", append_notice=False
        )
        self.assertTrue(repaired)
        self.assertEqual(sanitized, "Single, pair, range, and invalid.")

    def test_process_chat_strips_history_carried_citations_when_none(self):
        ai_json = json.dumps({"answer": "Amigdala korku tepkisinde rol oynar [2] [3].", "action": None})
        with patch.dict(os.environ, {"GEMINI_API_KEY": "g-key"}, clear=True):
            with patch.object(chat_api, "fetch_pubmed_evidence", return_value=("none", [])):
                with patch.object(chat_api, "_call_gemini", return_value=(ai_json, "Gemini (mock)")):
                    code, body, _ = chat_api.process_chat_request({
                        "message": "Amigdala ne işe yarar?",
                        "lang": "tr",
                        "history": [{"role": "assistant", "content": "Önceki yanıt [2] ve [3]."}],
                    })
                    self.assertEqual(code, 200)
                    self.assertEqual(body["citations"], [])
                    self.assertNotIn("[2]", body["answer"])
                    self.assertNotIn("[3]", body["answer"])

    def test_out_of_range_citation_removed_while_valid_kept(self):
        cites = [
            {"pmid": "11111111", "title": "Study One"},
            {"pmid": "22222222", "title": "Study Two"},
        ]
        sanitized, repaired = chat_api.validate_and_sanitize_citations(
            "Memory consolidation involves hippocampal replay [1, 4] and cortical transfer [5].",
            cites,
            lang="en",
        )
        self.assertTrue(repaired)
        self.assertIn("[1]", sanitized)
        self.assertNotIn("4", sanitized)
        self.assertNotIn("[5]", sanitized)

    def test_pubmed_timeout_429_malformed_xml_and_empty(self):
        with patch.object(chat_api, "_http_request", side_effect=TimeoutError("timed out")):
            status, articles = chat_api.fetch_pubmed_evidence("What does the amygdala do?")
            self.assertEqual((status, articles), ("unavailable", []))

        with patch.object(chat_api, "_http_request", side_effect=RuntimeError("HTTP 429")):
            status, articles = chat_api.fetch_pubmed_evidence("What does the amygdala do?")
            self.assertEqual((status, articles), ("unavailable", []))

        with patch.object(
            chat_api,
            "_http_request",
            side_effect=[
                json.dumps({"esearchresult": {"idlist": ["12345678"]}}).encode("utf-8"),
                b"<PubmedArticleSet><broken",
            ],
        ):
            status, articles = chat_api.fetch_pubmed_evidence("What does the amygdala do?")
            self.assertEqual((status, articles), ("unavailable", []))

        with patch.object(
            chat_api,
            "_http_request",
            return_value=json.dumps({"esearchresult": {"idlist": []}}).encode("utf-8"),
        ):
            status, articles = chat_api.fetch_pubmed_evidence("What does the amygdala do?")
            self.assertEqual((status, articles), ("none", []))


class TestNeuroAtlasChatAndSecurity(unittest.TestCase):
    def setUp(self):
        with chat_api._RATE_LOCK:
            chat_api._RATE_BUCKETS.clear()

    def test_error_classifier_uses_accurate_service_prefix(self):
        self.assertEqual(chat_api._classify_http_error(TimeoutError("timed out"), service="gemini"), "gemini_timeout")
        self.assertEqual(chat_api._classify_http_error(RuntimeError("HTTP 429"), service="groq"), "groq_rate_limit")
        self.assertEqual(chat_api._classify_http_error(RuntimeError("HTTP 503"), service="pubmed"), "pubmed_http_error")

    def test_evidence_map_returns_structured_sections_and_sanitizes_citations(self):
        mock_articles = [
            {
                "pmid": "11111111",
                "title": "Slow-wave sleep and declarative memory consolidation",
                "year": "2023",
                "journal": "Nat Neurosci",
                "articleType": "Review",
                "selectionReason": "Review matching sleep",
                "url": "https://pubmed.ncbi.nlm.nih.gov/11111111/",
                "abstract": "EEG slow oscillations and spindles coordinate hippocampal replay.",
            },
            {
                "pmid": "22222222",
                "title": "REM sleep effects on procedural vs declarative tasks",
                "year": "2022",
                "journal": "Sleep",
                "articleType": "Research Article",
                "selectionReason": "Matched sleep memory",
                "url": "https://pubmed.ncbi.nlm.nih.gov/22222222/",
                "abstract": "Behavioral findings differ across task types.",
            },
        ]
        ai_json = json.dumps({
            "answer": "Sleep supports memory via stage-specific replay [1, 9].",
            "evidenceMap": {
                "subtopics": [{"title": "Slow-wave replay", "summary": "Hippocampal-cortical coupling [1] (PMID: 99999999)."}],
                "methodsComparison": ["EEG sleep staging vs behavioral recall tasks [1, 2]."],
                "supportingFindings": ["NREM slow oscillations aid declarative recall [1]."],
                "conflictingFindings": ["REM benefits depend on emotional/procedural task type [2, 8]."],
                "limitations": ["Small lab cohorts and overnight polysomnography constraints [2]."],
                "openQuestions": ["Optimal timing of replay windows across age groups?"],
            },
            "action": None,
        })
        with patch.dict(os.environ, {"GEMINI_API_KEY": "g-key"}, clear=True):
            with patch.object(chat_api, "fetch_pubmed_evidence", return_value=("available", mock_articles)):
                with patch.object(chat_api, "_call_gemini", return_value=(ai_json, "Gemini (mock)")):
                    code, body, _ = chat_api.process_chat_request({
                        "message": "How does sleep affect memory consolidation?",
                        "mode": "evidence_map",
                        "lang": "en",
                    })
                    self.assertEqual(code, 200)
                    self.assertIn("[1]", body["answer"])
                    self.assertNotIn("9", body["answer"])
                    emap = body.get("evidenceMap")
                    self.assertIsInstance(emap, dict)
                    self.assertEqual(len(emap["subtopics"]), 1)
                    self.assertIn("[1]", emap["subtopics"][0]["summary"])
                    self.assertNotIn("99999999", emap["subtopics"][0]["summary"])
                    self.assertEqual(emap["methodsComparison"], ["EEG sleep staging vs behavioral recall tasks [1, 2]."])
                    self.assertNotIn("8", emap["conflictingFindings"][0])

    def test_evidence_map_strips_all_citations_when_pubmed_none(self):
        ai_json = json.dumps({
            "answer": "General overview [1].",
            "evidenceMap": {
                "subtopics": [{"title": "Topic", "summary": "Claim [2]."}],
                "methodsComparison": ["Method note [3]."],
                "supportingFindings": [],
                "conflictingFindings": [],
                "limitations": ["Limited evidence available."],
                "openQuestions": [],
            },
            "action": None,
        })
        with patch.dict(os.environ, {"GEMINI_API_KEY": "g-key"}, clear=True):
            with patch.object(chat_api, "fetch_pubmed_evidence", return_value=("none", [])):
                with patch.object(chat_api, "_call_gemini", return_value=(ai_json, "Gemini (mock)")):
                    code, body, _ = chat_api.process_chat_request({
                        "message": "How does sleep affect memory consolidation?",
                        "mode": "evidence_map",
                        "lang": "en",
                    })
                    self.assertEqual(code, 200)
                    emap = body.get("evidenceMap")
                    self.assertIsInstance(emap, dict)
                    serialized = json.dumps(emap)
                    self.assertNotIn("[2]", serialized)
                    self.assertNotIn("[3]", serialized)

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
            "answer": "The hippocampus organizes declarative memory [1].",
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

    def test_groq_reasoning_format_only_for_compatible_models(self):
        seen_payloads = []

        def fake_post(url, headers, payload, timeout=10.0):
            seen_payloads.append(payload)
            return {"choices": [{"message": {"content": '{"answer":"ok","action":null}'}}]}

        with patch.dict(
            os.environ,
            {"GROQ_MODEL": "openai/gpt-oss-120b", "GROQ_FALLBACK_MODEL": "qwen/qwen3.8-27b"},
            clear=True,
        ):
            with patch.object(chat_api, "_http_post_json", side_effect=fake_post):
                chat_api._call_groq("Hi", [], "en", "q-key", "sys", json_mode=True)
                self.assertEqual(len(seen_payloads), 1)
                self.assertNotIn("reasoning_format", seen_payloads[0])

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

    def test_upstash_failure_uses_degraded_cap_and_header(self):
        with patch.dict(
            os.environ,
            {
                "GEMINI_API_KEY": "g-key",
                "UPSTASH_REDIS_REST_URL": "https://fake.upstash.io",
                "UPSTASH_REDIS_REST_TOKEN": "tok",
                "RATE_LIMIT_RPM": "20",
            },
            clear=True,
        ):
            with patch("urllib.request.urlopen", side_effect=OSError("Upstash unreachable")):
                with patch.object(chat_api, "fetch_pubmed_evidence", return_value=("not_needed", [])):
                    with patch.object(chat_api, "_call_gemini", return_value=('{"answer":"Hi","action":null}', "Gemini")):
                        for _ in range(5):
                            code, body, hdrs = chat_api.process_chat_request({"message": "Hi"}, client_ip="198.51.100.2")
                            self.assertEqual(code, 200)
                            self.assertEqual(body["rateLimitMode"], "degraded")
                            self.assertEqual(hdrs.get("X-RateLimit-Mode"), "degraded")
                        code, _, hdrs = chat_api.process_chat_request({"message": "Hi"}, client_ip="198.51.100.2")
                        self.assertEqual(code, 429)
                        self.assertEqual(hdrs.get("X-RateLimit-Mode"), "degraded")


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