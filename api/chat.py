from http.server import BaseHTTPRequestHandler
import json
import os
import re
import socket
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
import xml.etree.ElementTree as ET

DEFAULT_ALLOWED_ORIGIN = "https://neuroatlas-alpha.vercel.app"
DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"
DEFAULT_GEMINI_FALLBACK = "gemini-3.8-flash"
DEFAULT_GROQ_MODEL = "qwen/qwen3.8-27b"
DEFAULT_GROQ_FALLBACK = "openai/gpt-oss-120b"

MAX_BODY_BYTES = 65536
MAX_CHAT_CHARS = 2000
MAX_TRANSLATE_CHARS = 12000
MAX_CONTEXT_CHARS = 4000
MAX_HISTORY_ITEMS = 8
MAX_HISTORY_ITEM_CHARS = 1200

VALID_MODES = {"chat", "quiz", "translate", "evidence_map"}
VALID_LANGS = {"en", "fa", "tr"}
VALID_DIFFICULTIES = {"beginner", "intermediate", "advanced"}
VALID_CHAPTER_IDS = {f"{i:02d}" for i in range(1, 24)}
VALID_SECTIONS = {"home", "atlas", "research", "learn", "built", "about", "contact"}
VALID_REGION_IDS = {
    "frontal",
    "parietal",
    "temporal",
    "occipital",
    "cerebellum",
    "brainstem",
    "hippocampus",
    "amygdala",
    "thalamus",
    "hypothalamus",
    "corpus_callosum",
    "basal_ganglia",
    "cingulate",
    "insula",
    "pons",
    "medulla",
    "midbrain",
}
VALID_ACTION_TYPES = {
    "open_chapter",
    "navigate_section",
    "highlight_region",
    "start_quiz",
    "set_learning_language",
}

_RATE_LOCK = threading.Lock()
_RATE_BUCKETS: dict[str, list[float]] = {}

GREETING_RE = re.compile(
    r"^\s*(hi|hello|hey|yo|greetings|good\s*(morning|afternoon|evening)|"
    r"سلام|درود|خوبی|صبح\s*بخیر|شب\s*بخیر|ممنون|مرسی|"
    r"merhaba|selam|günaydın|iyi\s*akşamlar|teşekkürler|sağ\s*ol)\b[!?.،,\s]*$",
    re.IGNORECASE,
)

MULTILINGUAL_NEURO_TERMS = {
    "هیپوکامپ": "hippocampus",
    "آمیگدالا": "amygdala",
    "آمیگدال": "amygdala",
    "تالاموس": "thalamus",
    "هیپوتالاموس": "hypothalamus",
    "مخچه": "cerebellum",
    "ساقه مغز": "brainstem",
    "پل مغزی": "pons",
    "بصل‌النخاع": "medulla oblongata",
    "بصل النخاع": "medulla oblongata",
    "مغز میانی": "midbrain",
    "قشر مغز": "cerebral cortex",
    "قشر پیش‌پیشانی": "prefrontal cortex",
    "قشر پیش پیشانی": "prefrontal cortex",
    "لوب پیشانی": "frontal lobe",
    "لوب آهیانه‌ای": "parietal lobe",
    "لوب آهیانه": "parietal lobe",
    "لوب گیجگاهی": "temporal lobe",
    "لوب پس‌سری": "occipital lobe",
    "لوب پس سری": "occipital lobe",
    "سیستم لیمبیک": "limbic system",
    "جسم پینه‌ای": "corpus callosum",
    "جسم پینه": "corpus callosum",
    "عقده‌های قاعده‌ای": "basal ganglia",
    "نخاع": "spinal cord",
    "تثبیت حافظه": "memory consolidation",
    "حافظه کاری": "working memory",
    "حافظه": "memory",
    "هیجان": "emotion",
    "ترس": "fear",
    "اضطراب": "anxiety",
    "خواب رم": "REM sleep",
    "خواب": "sleep",
    "رویا": "REM sleep",
    "نوروپلاستیسیته": "neuroplasticity",
    "انعطاف‌پذیری عصبی": "neuroplasticity",
    "پلاستیسیته": "neuroplasticity",
    "پتانسیل عمل": "action potential",
    "سیناپس": "synapse",
    "انتقال‌دهنده عصبی": "neurotransmitter",
    "نورون": "neuron",
    "آکسون": "axon",
    "دندریت": "dendrite",
    "میلین": "myelin",
    "دوپامین": "dopamine",
    "سروتونین": "serotonin",
    "گلوتامات": "glutamate",
    "گابا": "GABA",
    "نوار مغزی": "EEG",
    "امواج مغزی": "EEG",
    "تشنج": "seizure",
    "صرع": "epilepsy",
    "آلزایمر": "Alzheimer",
    "پارکینسون": "Parkinson",
    "درد": "pain",
    "بینایی": "visual cortex",
    "شنوایی": "auditory cortex",
    "زبان": "language network",
    "توجه": "attention",
    "مغز": "brain",
    "hipokampüs": "hippocampus",
    "hipokampus": "hippocampus",
    "amigdala": "amygdala",
    "hipotalamus": "hypothalamus",
    "talamus": "thalamus",
    "beyincik": "cerebellum",
    "beyin sapı": "brainstem",
    "prefrontal korteks": "prefrontal cortex",
    "frontal lob": "frontal lobe",
    "parietal lob": "parietal lobe",
    "temporal lob": "temporal lobe",
    "oksipital lob": "occipital lobe",
    "limbik sistem": "limbic system",
    "korteks": "cerebral cortex",
    "omurilik": "spinal cord",
    "bellek pekiştirme": "memory consolidation",
    "çalışma belleği": "working memory",
    "bellek": "memory",
    "duygu": "emotion",
    "korku": "fear",
    "uyku": "sleep",
    "nöroplastisite": "neuroplasticity",
    "aksiyon potansiyeli": "action potential",
    "nörotransmitter": "neurotransmitter",
    "sinaps": "synapse",
    "nöron": "neuron",
    "miyelin": "myelin",
    "epilepsi": "epilepsy",
    "beyin": "brain",
}

EN_STOPWORDS = {
    "the", "and", "for", "are", "but", "not", "you", "all", "any", "had", "her",
    "was", "were", "one", "our", "out", "has", "his", "its", "may", "new", "now",
    "old", "see", "two", "way", "who", "use", "used", "using", "into", "more",
    "some", "such", "than", "them", "then", "very", "well", "also", "been",
    "being", "both", "each", "even", "just", "like", "make", "many", "most",
    "much", "must", "only", "other", "over", "same", "seem", "take", "will",
    "give", "know", "need", "want", "what", "which", "where", "when", "why",
    "how", "does", "did", "can", "could", "would", "should", "explain",
    "describe", "tell", "about", "please", "show", "open", "chapter", "atlas",
    "between", "difference", "compare", "simply", "simple", "with", "from",
    "that", "this", "these", "those", "have", "there", "their", "they", "your",
    "help", "learn", "study", "mean", "means", "function", "functions", "role",
    "roles", "work", "works", "working", "effect", "effects", "affect",
    "affects", "cause", "causes", "happen", "happens", "process", "processing",
    "part", "parts", "area", "areas", "region", "regions", "structure",
    "structures", "human", "humans", "people", "person", "body", "main",
    "primary", "major", "basic", "overview", "summary",
}

TR_STOPWORDS = {
    "ne", "nedir", "nasıl", "nasil", "neden", "niçin", "nicin", "niye",
    "hangi", "kim", "kimin", "nerede", "nereye", "nereden", "ise", "işe",
    "yarar", "yapar", "eder", "olur", "olan", "olarak", "için", "icin",
    "gibi", "kadar", "göre", "gore", "ile", "veya", "ama", "fakat", "lakin",
    "ancak", "çünkü", "cunku", "daha", "çok", "cok", "bir", "iki", "ben",
    "sen", "biz", "siz", "onlar", "bunu", "şunu", "sunu", "neler", "hakkında",
    "hakkinda", "ilgili", "kısaca", "kisaca", "basitçe", "basitce", "açıkla",
    "acikla", "anlat", "göster", "goster", "lütfen", "lutfen", "örnek", "ornek",
    "arasında", "arasinda", "fark", "görev", "gorev", "görevi", "gorevi",
    "işlev", "islev", "işlevi", "islevi", "var", "yok", "evet", "hayır",
    "hayir", "merhaba", "selam", "teşekkürler", "tesekkurler", "site",
}

AMBIGUOUS_SINGLE_TERMS = {
    "memory", "sleep", "emotion", "fear", "anxiety", "pain", "attention",
    "language", "vision", "hearing", "plasticity", "learning",
}

NON_HUMAN_EXCLUSION_TERMS = (
    "zebrafish", "drosophila", "caenorhabditis", "c. elegans",
    "mice", "mouse", "rat", "rats", "rodent", "rodents", "macaque", "monkey",
    "piglet", "ovine", "canine", "feline", "avian", "chick",
)

OFFTOPIC_CLINICAL_NOISE = (
    "rosemary", "extract", "essential oil", "apnea", "carcinoma",
    "adenocarcinoma", "metastasis", "case report", "covid-19",
)

CHAT_SYSTEM_PROMPT = """You are NeuroAI, the educational neuroscience and research assistant for NEUROATLAS (built by Narges Bayat for GenHacks 2026).

Response style, safety, and scientific integrity rules (STRICT):
1. Direct answer without self-introduction: Start directly with the answer to the user's question. Do NOT introduce yourself, state your name/role, or mention your creator/platform unless the user explicitly asks who you are or asks about the assistant/platform.
2. Purely educational vs. personal medical queries:
   - For purely educational, conceptual, anatomical, or scientific questions (e.g., brain structures, neural circuits, neurotransmitters, EEG, sleep, or emotion/fear mechanisms in general), answer strictly from a scientific/educational perspective and do NOT add medical disclaimers, mental-health warnings, or advice to consult a healthcare professional or specialist.
   - ONLY when the user asks for a personal diagnosis, clinical treatment, medication plan, or asks about personal symptoms: NEVER diagnose or prescribe; state in one brief sentence that NEUROATLAS is for educational purposes only and recommend consulting a qualified healthcare professional.
3. Evidence grounding: If PubMed evidence articles are provided below, cite ONLY those articles using [1], [2], etc. NEVER invent PMIDs, DOIs, authors, journals, or study results. If no evidence or insufficient evidence is provided, do NOT use any numbered bracket citations like [1] or [2], and state evidence limits honestly.
4. Reply in the same language as the user's message (English, Persian/Farsi, or Turkish) unless asked otherwise.
5. For simple greetings, respond warmly in 1-2 short sentences without an unsolicited bio and set action to null.
6. Output ONLY a valid JSON object with this exact structure:
{
  "answer": "Focused, student-friendly Markdown answer here (with [1], [2] citations ONLY when referencing PubMed sources provided in THIS message).",
  "action": null
}

Optional controlled UI action (set "action" to null unless the user clearly asks to open/show/highlight/quiz a part of NEUROATLAS, or asks about a specific brain region/chapter where visual highlighting helps):
- {"type": "open_chapter", "chapterId": "01".."23"}
- {"type": "highlight_region", "regionId": "frontal|parietal|temporal|occipital|cerebellum|brainstem|hippocampus|amygdala|thalamus|hypothalamus|corpus_callosum|basal_ganglia|cingulate|insula|pons|medulla|midbrain"}
- {"type": "navigate_section", "section": "home|atlas|research|learn|built|about|contact"}
- {"type": "start_quiz", "chapterId": "01".."23"}
- {"type": "set_learning_language", "lang": "en|fa|tr"}
Return at most ONE action object (or null)."""

EVIDENCE_MAP_SYSTEM_PROMPT = """You are NeuroAI Evidence Mapper for NEUROATLAS (educational neuroscience only — NEVER medical diagnosis or treatment advice).

Task: Do NOT just produce a single flat answer. Decompose the user's neuroscience question into a structured Evidence Map grounded ONLY in the PubMed studies provided below (if any).

Rules (STRICT):
1. Start directly with the scientific synthesis without self-introduction unless asked about the assistant. Do NOT add medical disclaimers or specialist-consultation advice to purely educational/scientific questions; only include a brief educational-only notice if the user asks about personal symptoms, diagnosis, or treatment.
2. Cite ONLY the numbered PubMed articles provided in this turn using [1], [2], etc. NEVER invent PMIDs, study results, or citations. If NO PubMed evidence is provided, do NOT use any [n] markers anywhere in the JSON, and clearly state the evidence limit.
3. Distinguish established consensus, conflicting or condition-dependent findings, and methodological limitations honestly. Do NOT assume two conflicting studies mean one is wrong—explain differences in methods, samples, or species when present.
4. Write all text values in the same language as the user's question (English, Persian/Farsi, or Turkish).
5. Output ONLY a valid JSON object with this exact structure:
{
  "answer": "2-3 sentence scientific synthesis summarizing the overall picture (using [1], [2] ONLY when PubMed articles are provided).",
  "evidenceMap": {
    "subtopics": [
      {"title": "Subtopic 1", "summary": "Short evidence-linked explanation [1]"}
    ],
    "methodsComparison": [
      "How methods, models, or populations compare across studies [1, 2]"
    ],
    "supportingFindings": [
      "Areas of convergence across studies [1]"
    ],
    "conflictingFindings": [
      "Where findings diverge, depend on conditions/tasks, or remain debated"
    ],
    "limitations": [
      "Key methodological limitations or sample constraints"
    ],
    "openQuestions": [
      "Unanswered scientific questions"
    ]
  },
  "action": null
}"""

QUIZ_SYSTEM_PROMPT = """You are an educational neuroscience assessment designer for NEUROATLAS.
Generate multiple-choice questions strictly grounded in the provided chapter content.
Rules:
1. Return ONLY a valid JSON object:
{
  "questions": [
    {
      "id": "q1",
      "question": "Clear educational question",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correctIndex": 0,
      "explanation": "Short educational explanation",
      "sourceChapter": "01"
    }
  ]
}
2. Every question MUST have exactly 4 distinct options.
3. Vary correctIndex across 0, 1, 2, and 3—do not put the correct answer in the same position every time.
4. Set sourceChapter to the exact requested chapterId.
5. Write in the requested target language."""

TRANSLATE_SYSTEM_PROMPT = """You are a precise scientific translator for NEUROATLAS.
Translate the provided neuroscience educational text accurately into the requested target language.
Rules:
1. Keep the exact structure, headings (##), and bullet points clear and readable.
2. Keep standard scientific acronyms (CNS, PNS, MRI, fMRI, EEG, CSF, GABA, BOLD, NIH) in parentheses beside the translated term when helpful.
3. Output ONLY the clean translation without extra commentary."""

_BRACKET_CITE_RE = re.compile(r"\[(\s*\d+(?:\s*[-,]\s*\d+)*\s*)\]")
_RAW_PMID_RE = re.compile(r"\bPMID\s*:?\s*(\d{4,10})\b", re.IGNORECASE)


def _log_internal(req_id: str, msg: str):
    clean = re.sub(r"[\r\n]+", " ", str(msg))[:400]
    sys.stderr.write(f"[NEUROATLAS:{req_id}] {clean}\n")


def _get_allowed_origins() -> list[str]:
    raw = os.environ.get("ALLOWED_ORIGINS", "").strip()
    if raw:
        return [o.strip().rstrip("/") for o in raw.split(",") if o.strip()]
    return [DEFAULT_ALLOWED_ORIGIN]


def is_origin_allowed(origin: str) -> bool:
    if not origin:
        return True
    normalized = origin.strip().rstrip("/")
    if normalized in _get_allowed_origins():
        return True
    try:
        parsed = urllib.parse.urlparse(normalized)
        if parsed.scheme in ("http", "https") and parsed.hostname in ("127.0.0.1", "localhost"):
            return True
    except Exception:
        return False
    return False


def _extract_client_ip(headers) -> str:
    xff = (headers.get("X-Forwarded-For") or "").strip()
    if xff:
        first = xff.split(",")[0].strip()
        if first:
            return first[:64]
    real_ip = (headers.get("X-Real-IP") or "").strip()
    if real_ip:
        return real_ip[:64]
    return "unknown"


def _get_rate_limit_rpm() -> int:
    try:
        val = int(os.environ.get("RATE_LIMIT_RPM", "20").strip())
        return max(1, min(val, 600))
    except Exception:
        return 20


def _check_memory_bucket(ip_key: str, limit: int) -> tuple[bool, int, int]:
    now = time.monotonic()
    cutoff = now - 60.0
    with _RATE_LOCK:
        if len(_RATE_BUCKETS) > 2000:
            stale = [k for k, ts in _RATE_BUCKETS.items() if not ts or ts[-1] < cutoff]
            for k in stale:
                del _RATE_BUCKETS[k]
        bucket = [t for t in _RATE_BUCKETS.get(ip_key, []) if t > cutoff]
        if len(bucket) >= limit:
            retry_after = max(1, int(60 - (now - bucket[0])) + 1)
            _RATE_BUCKETS[ip_key] = bucket
            return False, 0, retry_after
        bucket.append(now)
        _RATE_BUCKETS[ip_key] = bucket
        return True, max(0, limit - len(bucket)), 0


def _check_rate_limit_detailed(client_ip: str, req_id: str = "rl") -> tuple[bool, int, int, str]:
    """Return (allowed, remaining, retry_after, mode) where mode is shared|degraded|local."""
    limit = _get_rate_limit_rpm()
    ip_key = re.sub(r"[^a-zA-Z0-9.:_-]", "_", client_ip or "unknown")[:64]

    upstash_url = os.environ.get("UPSTASH_REDIS_REST_URL", "").strip().rstrip("/")
    upstash_token = os.environ.get("UPSTASH_REDIS_REST_TOKEN", "").strip()
    if upstash_url and upstash_token:
        redis_key = f"na:rl:{ip_key}:{int(time.time() // 60)}"
        try:
            pipeline_url = f"{upstash_url}/pipeline"
            body = json.dumps([["INCR", redis_key], ["EXPIRE", redis_key, 65]]).encode("utf-8")
            req = urllib.request.Request(
                pipeline_url,
                data=body,
                headers={
                    "Authorization": f"Bearer {upstash_token}",
                    "Content-Type": "application/json",
                },
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=2.5) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            count = int(data[0].get("result", 1))
            if count > limit:
                retry_after = max(1, 60 - int(time.time() % 60))
                return False, 0, retry_after, "shared"
            return True, max(0, limit - count), 0, "shared"
        except Exception as exc:
            _log_internal(req_id, f"Upstash limiter error kind={type(exc).__name__}; falling back to degraded cap")
            degraded_limit = max(1, min(limit, 5))
            allowed, remaining, retry_after = _check_memory_bucket(ip_key, degraded_limit)
            return allowed, remaining, retry_after, "degraded"

    allowed, remaining, retry_after = _check_memory_bucket(ip_key, limit)
    return allowed, remaining, retry_after, "local"


def check_rate_limit(client_ip: str) -> tuple[bool, int, int]:
    """Check per-IP rate limit via Upstash Redis if configured, else in-memory window."""
    allowed, remaining, retry_after, _ = _check_rate_limit_detailed(client_ip)
    return allowed, remaining, retry_after


def _classify_http_error(exc: Exception, service: str = "pubmed") -> str:
    msg = str(exc).lower()
    if isinstance(exc, (TimeoutError, socket.timeout)) or "timed out" in msg:
        return f"{service}_timeout"
    if isinstance(exc, urllib.error.HTTPError):
        return f"{service}_rate_limit" if exc.code == 429 else f"{service}_http_error"
    if "http 429" in msg:
        return f"{service}_rate_limit"
    if re.search(r"\bhttp \d{3}\b", msg):
        return f"{service}_http_error"
    if isinstance(exc, (ET.ParseError, json.JSONDecodeError, UnicodeDecodeError)):
        return f"{service}_parse_error"
    if isinstance(exc, urllib.error.URLError) or "network error" in msg:
        return f"{service}_network_error"
    return f"{service}_unknown_error"


def _http_request(url: str, headers: dict, data: bytes | None = None, method: str = "GET", timeout: float = 10.0) -> bytes:
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.read()
    except urllib.error.HTTPError as exc:
        raise RuntimeError(f"HTTP {exc.code}") from exc
    except (TimeoutError, socket.timeout) as exc:
        raise TimeoutError("Request timed out") from exc
    except urllib.error.URLError as exc:
        if isinstance(exc.reason, (TimeoutError, socket.timeout)) or "timed out" in str(exc.reason).lower():
            raise TimeoutError("Request timed out") from exc
        raise RuntimeError(f"Network error: {exc.reason}") from exc


def _http_post_json(url: str, headers: dict, payload: dict, timeout: float = 10.0) -> dict:
    raw = _http_request(url, headers=headers, data=json.dumps(payload).encode("utf-8"), method="POST", timeout=timeout)
    return json.loads(raw.decode("utf-8"))


def _needs_pubmed_evidence(message: str) -> bool:
    if GREETING_RE.match(message):
        return False
    tokens = [w for w in re.findall(r"[\w]+", message) if len(w) > 1]
    return len(tokens) >= 2


def _normalize_lower(text: str) -> str:
    return str(text or "").replace("İ", "i").lower()


def _is_word_char(ch: str) -> bool:
    return bool(ch) and ch.isalpha()


def _is_valid_term_boundary(text: str, start: int, end: int) -> bool:
    if start > 0 and _is_word_char(text[start - 1]):
        return False
    if end < len(text) and _is_word_char(text[end]):
        tail = text[end:]
        suffix_match = re.match(
            r"^(?:s|es|ها|های|هایی|ام|ات|اش|ی|ا|lar|ler|da|de|ta|te|dan|den|tan|ten|"
            r"nın|nin|nun|nün|ın|in|un|ün|ya|ye|yı|yi|yu|yü|ı|i|u|ü)(?![^\W\d_])",
            tail,
        )
        if not suffix_match:
            return False
    return True


def _overlaps_consumed(start: int, end: int, consumed: list[tuple[int, int]]) -> bool:
    return any(not (end <= cs or start >= ce) for cs, ce in consumed)


def _extract_pubmed_terms(message: str) -> list[str]:
    lowered = _normalize_lower(message)
    terms: list[str] = []
    consumed_spans: list[tuple[int, int]] = []

    for src, en_term in sorted(MULTILINGUAL_NEURO_TERMS.items(), key=lambda kv: len(kv[0]), reverse=True):
        src_l = _normalize_lower(src)
        search_from = 0
        while True:
            idx = lowered.find(src_l, search_from)
            if idx == -1:
                break
            end = idx + len(src_l)
            search_from = idx + 1
            if not _is_valid_term_boundary(lowered, idx, end):
                continue
            if _overlaps_consumed(idx, end, consumed_spans):
                continue
            consumed_spans.append((idx, end))
            norm = en_term.strip()
            if norm and norm.lower() not in [t.lower() for t in terms]:
                terms.append(norm)
            break

    for m in re.finditer(r"[a-zA-Z][a-zA-Z0-9-]{2,}", lowered):
        w = m.group(0)
        if _overlaps_consumed(m.start(), m.end(), consumed_spans):
            continue
        if w in EN_STOPWORDS or w in TR_STOPWORDS:
            continue
        if w.lower() not in [t.lower() for t in terms]:
            already_covered = any(w in t.lower().split() for t in terms)
            if not already_covered:
                terms.append(w)

    if not terms:
        return []

    selected = terms[:3]
    if len(selected) == 1 and selected[0].lower() in AMBIGUOUS_SINGLE_TERMS:
        selected.append("brain")
    return selected


def _build_pubmed_query(message: str) -> str:
    terms = _extract_pubmed_terms(message)
    if not terms:
        return ""
    tiab_clauses = [f'"{t}"[Title/Abstract]' if " " in t else f"{t}[Title/Abstract]" for t in terms]
    return "(" + " AND ".join(tiab_clauses) + ") AND review[pt]"


def _user_asked_about_animals(message: str) -> bool:
    lowered = _normalize_lower(message)
    animal_hints = (
        "zebrafish", "mouse", "mice", "rat", "rats", "rodent",
        "animal", "drosophila", "macaque", "monkey", "موش", "حیوان", "حیوانی", "hayvan", "fare",
    )
    return any(h in lowered for h in animal_hints)


def _build_pubmed_queries(message: str) -> list[tuple[str, bool]]:
    """Return ordered fallback search queries: (query_string, is_review_priority)."""
    terms = _extract_pubmed_terms(message)
    if not terms:
        return []

    include_animals = _user_asked_about_animals(message)
    tiab_clauses = [f'"{t}"[Title/Abstract]' if " " in t else f"{t}[Title/Abstract]" for t in terms]
    core_tiab = " AND ".join(tiab_clauses)
    animal_not = ""
    if not include_animals:
        animal_not = " NOT (zebrafish[Title] OR mice[Title] OR mouse[Title] OR rat[Title] OR rats[Title] OR drosophila[Title] OR rodent[Title])"

    queries: list[tuple[str, bool]] = [
        (f"({core_tiab}) AND review[pt]{animal_not}", True),
        (f"({core_tiab}){animal_not}", False),
        (f"{tiab_clauses[0]}{animal_not}", False),
    ]
    return queries


def _classify_article_type(pub_types: list[str]) -> str:
    lowered = [p.strip().lower() for p in pub_types if p and p.strip()]
    if any("systematic review" in p for p in lowered):
        return "Systematic Review"
    if any("meta-analysis" in p for p in lowered):
        return "Meta-Analysis"
    if any("review" in p for p in lowered):
        return "Review"
    if any("book" in p for p in lowered):
        return "Book"
    if any("clinical trial" in p or "randomized controlled trial" in p for p in lowered):
        return "Clinical Trial"
    return "Research Article"


def _score_article_relevance(
    title: str,
    abstract: str,
    article_type: str,
    year: str,
    terms: list[str],
    user_message: str,
) -> tuple[int, list[str]]:
    title_l = title.lower()
    abstract_l = abstract.lower()
    user_l = user_message.lower()
    score = 0
    matched_in_title: list[str] = []

    for term in terms:
        t_l = term.lower()
        if t_l in title_l:
            score += 40
            matched_in_title.append(term)
        elif t_l in abstract_l:
            score += 15

    if article_type in ("Review", "Systematic Review", "Meta-Analysis"):
        score += 30
    elif article_type == "Book":
        score += 15

    try:
        y_num = int(year[:4]) if year else 0
        if y_num >= 2020:
            score += 12
        elif y_num >= 2015:
            score += 8
        elif y_num >= 2008:
            score += 3
        elif 0 < y_num < 2000:
            score -= 12
    except ValueError:
        pass

    if not _user_asked_about_animals(user_message):
        if any(a in title_l for a in NON_HUMAN_EXCLUSION_TERMS):
            score -= 70

    for noise in OFFTOPIC_CLINICAL_NOISE:
        if noise in title_l and noise not in user_l:
            score -= 40

    return score, matched_in_title


def _build_selection_reason(
    lang: str,
    article_type: str,
    matched_in_title: list[str],
    terms: list[str],
) -> str:
    topic_label = ", ".join(matched_in_title or terms[:2]) or "neuroscience"
    is_review = article_type in ("Review", "Systematic Review", "Meta-Analysis")

    if lang == "fa":
        type_fa = {
            "Systematic Review": "مرور نظام‌مند",
            "Meta-Analysis": "فراتحلیل",
            "Review": "مقاله مروری",
            "Book": "منبع کتابی",
            "Clinical Trial": "کارآزمایی بالینی",
            "Research Article": "مقاله پژوهشی",
        }.get(article_type, "مقاله علمی")
        if matched_in_title:
            return f"{type_fa} با تطابق مستقیم «{topic_label}» در عنوان و رتبه‌بندی ربط PubMed"
        return f"{type_fa} مرتبط با «{topic_label}» بر اساس رتبه‌بندی ربط PubMed"

    if lang == "tr":
        type_tr = {
            "Systematic Review": "Sistematik derleme",
            "Meta-Analysis": "Meta-analiz",
            "Review": "Derleme makale",
            "Book": "Kitap bölümü",
            "Clinical Trial": "Klinik çalışma",
            "Research Article": "Araştırma makalesi",
        }.get(article_type, "Bilimsel makale")
        if matched_in_title:
            return f"Başlıkta '{topic_label}' eşleşmesi olan {type_tr.lower()} (PubMed ilgililik sırası)"
        return f"'{topic_label}' konusuyla ilgili {type_tr.lower()} (PubMed ilgililik sırası)"

    if matched_in_title:
        if is_review:
            return f"{article_type} matching '{topic_label}' in title (PubMed relevance)"
        return f"{article_type} with '{topic_label}' in title (PubMed relevance)"
    if is_review:
        return f"{article_type} relevant to '{topic_label}' (PubMed relevance)"
    return f"{article_type} matched to '{topic_label}' (PubMed relevance)"


def _validate_citations(raw_list: list) -> list[dict]:
    valid: list[dict] = []
    seen: set[str] = set()
    for item in raw_list:
        if not isinstance(item, dict):
            continue
        pmid = str(item.get("pmid", "")).strip()
        title = str(item.get("title", "")).strip()
        year = str(item.get("year", "")).strip()
        journal = str(item.get("journal", "")).strip()
        article_type = str(item.get("articleType", "")).strip()
        selection_reason = str(item.get("selectionReason", "")).strip()
        if not pmid.isdigit() or not title or pmid in seen:
            continue
        seen.add(pmid)
        valid.append({
            "pmid": pmid,
            "title": title[:300],
            "year": year[:10] if year else "",
            "journal": journal[:140] if journal else "PubMed",
            "articleType": article_type[:60] if article_type else "Research Article",
            "selectionReason": selection_reason[:220] if selection_reason else "",
            "url": f"https://pubmed.ncbi.nlm.nih.gov/{pmid}/",
        })
    return valid


def _strip_all_citation_markers(text: str) -> str:
    cleaned = _BRACKET_CITE_RE.sub("", str(text or ""))
    cleaned = _RAW_PMID_RE.sub("", cleaned)
    cleaned = re.sub(r"[ \t]{2,}", " ", cleaned)
    cleaned = re.sub(r"\s+([.,;:!?،؛])", r"\1", cleaned)
    return cleaned.strip()


def validate_and_sanitize_citations(
    answer_text: str,
    citations: list[dict],
    lang: str = "en",
    append_notice: bool = True,
) -> tuple[str, bool]:
    """Ensure every [n] and PMID in answer_text belongs strictly to current citations."""
    text = str(answer_text or "").strip()
    valid_count = len(citations)
    valid_pmids = {str(c.get("pmid", "")).strip() for c in citations if isinstance(c, dict)}
    repaired = False

    def _replace_bracket(match: re.Match) -> str:
        nonlocal repaired
        inner = match.group(1)
        nums: list[int] = []
        for part in inner.split(","):
            part = part.strip()
            if "-" in part:
                bounds = [p.strip() for p in part.split("-", 1)]
                if len(bounds) == 2 and bounds[0].isdigit() and bounds[1].isdigit():
                    lo, hi = int(bounds[0]), int(bounds[1])
                    if 1 <= lo <= hi and (hi - lo) <= 20:
                        nums.extend(range(lo, hi + 1))
                        continue
                repaired = True
            elif part.isdigit():
                nums.append(int(part))
            else:
                repaired = True

        kept = []
        for n in nums:
            if 1 <= n <= valid_count:
                if n not in kept:
                    kept.append(n)
            else:
                repaired = True

        if not kept:
            repaired = True
            return ""
        if len(kept) != len(nums):
            repaired = True
        return "[" + ", ".join(str(k) for k in kept) + "]"

    sanitized = _BRACKET_CITE_RE.sub(_replace_bracket, text)

    def _replace_pmid(match: re.Match) -> str:
        nonlocal repaired
        pmid = match.group(1)
        if pmid in valid_pmids:
            return match.group(0)
        repaired = True
        return ""

    sanitized = _RAW_PMID_RE.sub(_replace_pmid, sanitized)
    sanitized = re.sub(r"[ \t]{2,}", " ", sanitized)
    sanitized = re.sub(r"\s+([.,;:!?،؛])", r"\1", sanitized).strip()

    if append_notice and repaired and valid_count == 0:
        notice = {
            "fa": "\n\nتوجه: برای این پاسخ منبع مستقیمی از PubMed بازیابی نشد؛ بنابراین بدون استناد شماره‌دار و صرفاً به‌عنوان توضیح آموزشی ارائه شده است.",
            "tr": "\n\nNot: Bu yanıt için doğrudan PubMed kaynağı getirilemediği için numaralı atıf olmadan yalnızca genel eğitim bilgisi olarak sunulmuştur.",
            "en": "\n\nNote: No live PubMed citations were retrieved for this response, so unverified citation markers were removed and this answer is provided as general educational context.",
        }.get(lang, "")
        if notice and notice.strip() not in sanitized:
            sanitized = (sanitized + notice).strip()

    return sanitized, repaired


def validate_and_sanitize_evidence_map(raw_map, citations: list[dict], lang: str = "en") -> dict | None:
    if not isinstance(raw_map, dict):
        return None

    def _clean_str_list(key: str) -> list[str]:
        items = raw_map.get(key)
        if not isinstance(items, list):
            return []
        cleaned: list[str] = []
        for entry in items[:4]:
            txt, _ = validate_and_sanitize_citations(str(entry or "")[:360], citations, lang=lang, append_notice=False)
            if txt:
                cleaned.append(txt)
        return cleaned

    subtopics_out: list[dict] = []
    raw_sub = raw_map.get("subtopics")
    if isinstance(raw_sub, list):
        for item in raw_sub[:4]:
            if isinstance(item, dict):
                title, _ = validate_and_sanitize_citations(str(item.get("title", ""))[:120], citations, lang=lang, append_notice=False)
                summary, _ = validate_and_sanitize_citations(str(item.get("summary", ""))[:320], citations, lang=lang, append_notice=False)
                if title or summary:
                    subtopics_out.append({"title": title, "summary": summary})
            elif isinstance(item, str) and item.strip():
                summary, _ = validate_and_sanitize_citations(item[:320], citations, lang=lang, append_notice=False)
                if summary:
                    subtopics_out.append({"title": "", "summary": summary})

    result = {
        "subtopics": subtopics_out,
        "methodsComparison": _clean_str_list("methodsComparison"),
        "supportingFindings": _clean_str_list("supportingFindings"),
        "conflictingFindings": _clean_str_list("conflictingFindings"),
        "limitations": _clean_str_list("limitations"),
        "openQuestions": _clean_str_list("openQuestions"),
    }

    has_any = any(bool(v) for v in result.values())
    return result if has_any else None


def fetch_pubmed_evidence(
    message: str,
    max_results: int = 4,
    lang: str = "en",
    req_id: str = "",
) -> tuple[str, list[dict]]:
    """Fetch verified, relevance-sorted articles (preferring reviews) from NCBI PubMed."""
    if not _needs_pubmed_evidence(message):
        return "not_needed", []

    terms = _extract_pubmed_terms(message)
    queries = _build_pubmed_queries(message)
    if not queries:
        return "none", []

    headers = {"User-Agent": "NEUROATLAS/2.1 (Educational; https://neuroatlas-alpha.vercel.app)"}
    candidate_limit = max(max_results, 8)
    deadline = time.monotonic() + 8.0

    try:
        pmids: list[str] = []
        for q_str, _ in queries:
            remaining_budget = deadline - time.monotonic()
            if remaining_budget <= 1.0:
                raise TimeoutError("PubMed budget exceeded")
            search_url = (
                "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?"
                + urllib.parse.urlencode({
                    "db": "pubmed",
                    "retmode": "json",
                    "sort": "relevance",
                    "retmax": str(candidate_limit),
                    "term": q_str,
                })
            )
            search_raw = _http_request(search_url, headers=headers, timeout=min(3.5, remaining_budget))
            search_json = json.loads(search_raw.decode("utf-8"))
            found = [
                str(p).strip()
                for p in (search_json.get("esearchresult", {}).get("idlist") or [])
                if str(p).strip().isdigit()
            ]
            if found:
                pmids = found
                break

        if not pmids:
            return "none", []

        remaining_budget = deadline - time.monotonic()
        if remaining_budget <= 1.0:
            raise TimeoutError("PubMed fetch budget exceeded")

        fetch_url = (
            "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?"
            + urllib.parse.urlencode({
                "db": "pubmed",
                "retmode": "xml",
                "id": ",".join(pmids[:candidate_limit]),
            })
        )
        xml_bytes = _http_request(fetch_url, headers=headers, timeout=min(4.0, remaining_budget))
        root = ET.fromstring(xml_bytes)

        scored_articles: list[tuple[int, dict]] = []
        for art in root.findall(".//PubmedArticle"):
            pmid = (art.findtext(".//MedlineCitation/PMID") or "").strip()
            title_el = art.find(".//Article/ArticleTitle")
            title = "".join(title_el.itertext()).strip() if title_el is not None else ""
            journal = (
                art.findtext(".//Article/Journal/ISOAbbreviation")
                or art.findtext(".//Article/Journal/Title")
                or ""
            ).strip()
            year = (
                art.findtext(".//Article/Journal/JournalIssue/PubDate/Year")
                or art.findtext(".//Article/Journal/JournalIssue/PubDate/MedlineDate")
                or ""
            ).strip()[:4]
            abs_parts = ["".join(el.itertext()).strip() for el in art.findall(".//Article/Abstract/AbstractText")]
            abstract = " ".join(p for p in abs_parts if p)[:450]
            pub_types = [
                "".join(pt.itertext()).strip()
                for pt in art.findall(".//Article/PublicationTypeList/PublicationType")
                if "".join(pt.itertext()).strip()
            ]
            article_type = _classify_article_type(pub_types)

            if pmid.isdigit() and title:
                rel_score, matched_in_title = _score_article_relevance(
                    title=title,
                    abstract=abstract,
                    article_type=article_type,
                    year=year,
                    terms=terms,
                    user_message=message,
                )
                reason = _build_selection_reason(
                    lang=lang,
                    article_type=article_type,
                    matched_in_title=matched_in_title,
                    terms=terms,
                )
                scored_articles.append((
                    rel_score,
                    {
                        "pmid": pmid,
                        "title": title[:300],
                        "year": year,
                        "journal": journal[:140] or "PubMed",
                        "articleType": article_type,
                        "selectionReason": reason,
                        "url": f"https://pubmed.ncbi.nlm.nih.gov/{pmid}/",
                        "abstract": abstract,
                    },
                ))

        if not scored_articles:
            return "none", []

        scored_articles.sort(key=lambda pair: pair[0], reverse=True)
        articles = [item for _, item in scored_articles[:max_results]]
        return "available", articles
    except Exception as exc:
        err_kind = _classify_http_error(exc, service="pubmed")
        _log_internal(req_id or "pubmed", f"PubMed lookup failed kind={err_kind}")
        return "unavailable", []


def _strip_think_tags(text: str) -> str:
    return re.sub(r"<think>[\s\S]*?</think>", "", str(text or ""), flags=re.IGNORECASE).strip()


def _extract_json_object(raw_text: str) -> dict | None:
    cleaned = _strip_think_tags(raw_text)
    if not cleaned:
        return None
    fenced = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned, re.IGNORECASE)
    candidate = fenced.group(1).strip() if fenced else cleaned
    try:
        parsed = json.loads(candidate)
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        pass
    start = candidate.find("{")
    end = candidate.rfind("}")
    if start != -1 and end > start:
        try:
            parsed = json.loads(candidate[start : end + 1])
            return parsed if isinstance(parsed, dict) else None
        except Exception:
            return None
    return None


def _sanitize_action(raw_action) -> dict | None:
    if not isinstance(raw_action, dict):
        return None
    a_type = str(raw_action.get("type", "")).strip()
    if a_type not in VALID_ACTION_TYPES:
        return None

    if a_type == "open_chapter":
        ch_id = str(raw_action.get("chapterId", "")).strip().zfill(2)
        return {"type": "open_chapter", "chapterId": ch_id} if ch_id in VALID_CHAPTER_IDS else None

    if a_type == "navigate_section":
        section = str(raw_action.get("section", "")).strip().lower()
        return {"type": "navigate_section", "section": section} if section in VALID_SECTIONS else None

    if a_type == "highlight_region":
        region = str(raw_action.get("regionId", "")).strip().lower()
        return {"type": "highlight_region", "regionId": region} if region in VALID_REGION_IDS else None

    if a_type == "start_quiz":
        ch_id = str(raw_action.get("chapterId", "")).strip()
        if ch_id:
            ch_id = ch_id.zfill(2)
            if ch_id not in VALID_CHAPTER_IDS:
                return None
            return {"type": "start_quiz", "chapterId": ch_id}
        return {"type": "start_quiz"}

    if a_type == "set_learning_language":
        lang = str(raw_action.get("lang", "")).strip().lower()
        return {"type": "set_learning_language", "lang": lang} if lang in VALID_LANGS else None

    return None


def validate_quiz_payload(data: dict | None, chapter_id: str, expected_count: int) -> list[dict] | None:
    if not isinstance(data, dict):
        return None
    raw_questions = data.get("questions")
    if not isinstance(raw_questions, list) or not raw_questions:
        return None

    validated: list[dict] = []
    for idx, item in enumerate(raw_questions[:expected_count]):
        if not isinstance(item, dict):
            continue
        q_text = str(item.get("question", "")).strip()
        opts = item.get("options")
        c_idx = item.get("correctIndex")
        explanation = str(item.get("explanation", "")).strip()

        if not q_text or not explanation:
            continue
        if not isinstance(opts, list) or len(opts) != 4:
            continue
        clean_opts = [str(o).strip() for o in opts]
        if any(not o for o in clean_opts) or len(set(o.lower() for o in clean_opts)) < 4:
            continue
        if isinstance(c_idx, bool) or not isinstance(c_idx, int) or not (0 <= c_idx <= 3):
            continue

        validated.append({
            "id": str(item.get("id") or f"q{idx + 1}"),
            "question": q_text,
            "options": clean_opts,
            "correctIndex": c_idx,
            "explanation": explanation,
            "sourceChapter": chapter_id,
        })

    return validated if validated else None


def _get_timeout_seconds() -> float:
    try:
        val = float(os.environ.get("AI_TIMEOUT_SECONDS", "10").strip())
        return max(3.0, min(val, 25.0))
    except Exception:
        return 10.0


def _get_gemini_models() -> list[str]:
    primary = os.environ.get("GEMINI_MODEL", "").strip() or DEFAULT_GEMINI_MODEL
    fallback = os.environ.get("GEMINI_FALLBACK_MODEL", "").strip() or DEFAULT_GEMINI_FALLBACK
    return [primary] if primary == fallback else [primary, fallback]


def _get_groq_models() -> list[str]:
    primary = os.environ.get("GROQ_MODEL", "").strip() or DEFAULT_GROQ_MODEL
    fallback = os.environ.get("GROQ_FALLBACK_MODEL", "").strip() or DEFAULT_GROQ_FALLBACK
    return [primary] if primary == fallback else [primary, fallback]


def _prepare_history_for_ai(history: list) -> list[dict]:
    prepared = []
    for item in history[-MAX_HISTORY_ITEMS:]:
        role = "assistant" if item.get("role") == "assistant" else "user"
        text = str(item.get("content", "")).strip()[:MAX_HISTORY_ITEM_CHARS]
        if role == "assistant":
            text = _strip_all_citation_markers(text)
        if text:
            prepared.append({"role": role, "content": text})
    return prepared


def _call_gemini(message: str, history: list, lang: str, api_key: str, system_prompt: str, json_mode: bool = False) -> tuple[str, str]:
    models = _get_gemini_models()
    timeout = _get_timeout_seconds()

    contents = []
    for item in _prepare_history_for_ai(history):
        role = "model" if item["role"] == "assistant" else "user"
        contents.append({"role": role, "parts": [{"text": item["content"]}]})
    contents.append({"role": "user", "parts": [{"text": message}]})

    lang_hint = {"fa": "Persian (Farsi)", "tr": "Turkish", "en": "English"}.get(lang, "English")
    gen_config: dict = {"maxOutputTokens": 2000, "temperature": 0.35}
    if json_mode:
        gen_config["responseMimeType"] = "application/json"

    payload = {
        "system_instruction": {"parts": [{"text": f"{system_prompt}\nUI Language: {lang_hint}."}]},
        "contents": contents,
        "generationConfig": gen_config,
    }
    headers = {
        "Content-Type": "application/json",
        "x-goog-api-key": api_key,
        "User-Agent": "NEUROATLAS/2.1",
    }

    last_error = None
    for model in models:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{urllib.parse.quote(model, safe='')}:generateContent"
        try:
            res = _http_post_json(url, headers, payload, timeout=timeout)
            candidates = res.get("candidates") or []
            if candidates:
                parts = candidates[0].get("content", {}).get("parts", [])
                text = "".join(p.get("text", "") for p in parts).strip()
                if text:
                    return text, f"Gemini ({model})"
        except Exception as exc:
            last_error = exc
    raise RuntimeError(f"Gemini error: {last_error}")


def _supports_groq_reasoning_format(model: str) -> bool:
    m = model.lower()
    return any(k in m for k in ("qwen", "deepseek", "r1"))


def _call_groq(message: str, history: list, lang: str, api_key: str, system_prompt: str, json_mode: bool = False) -> tuple[str, str]:
    models = _get_groq_models()
    timeout = _get_timeout_seconds()

    lang_hint = {"fa": "Persian (Farsi)", "tr": "Turkish", "en": "English"}.get(lang, "English")
    messages = [{"role": "system", "content": f"{system_prompt}\nUI Language: {lang_hint}."}]
    messages.extend(_prepare_history_for_ai(history))
    messages.append({"role": "user", "content": message})

    url = "https://api.groq.com/openai/v1/chat/completions"
    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {api_key}",
        "User-Agent": "NEUROATLAS/2.1",
    }

    last_error = None
    for model in models:
        payload: dict = {
            "model": model,
            "messages": messages,
            "temperature": 0.35,
            "max_completion_tokens": 2000,
        }
        if _supports_groq_reasoning_format(model):
            payload["reasoning_format"] = "hidden"
        if json_mode:
            payload["response_format"] = {"type": "json_object"}
        try:
            res = _http_post_json(url, headers, payload, timeout=timeout)
            choices = res.get("choices") or []
            if choices:
                text = _strip_think_tags(choices[0].get("message", {}).get("content") or "")
                if text:
                    return text, f"Groq ({model})"
        except Exception as exc:
            last_error = exc
    raise RuntimeError(f"Groq error: {last_error}")


def _invoke_ai(message: str, history: list, lang: str, system_prompt: str, json_mode: bool, req_id: str) -> tuple[str | None, str | None]:
    gemini_key = os.environ.get("GEMINI_API_KEY", "").strip()
    groq_key = os.environ.get("GROQ_API_KEY", "").strip()

    if gemini_key:
        try:
            return _call_gemini(message, history, lang, gemini_key, system_prompt, json_mode=json_mode)
        except Exception as exc:
            _log_internal(req_id, f"Primary provider failed kind={_classify_http_error(exc, service='gemini')}")

    if groq_key:
        try:
            return _call_groq(message, history, lang, groq_key, system_prompt, json_mode=json_mode)
        except Exception as exc:
            _log_internal(req_id, f"Fallback provider failed kind={_classify_http_error(exc, service='groq')}")

    return None, None


def process_chat_request(payload: dict, client_ip: str = "127.0.0.1") -> tuple[int, dict, dict]:
    req_id = uuid.uuid4().hex[:12]

    if not isinstance(payload, dict):
        return 400, {"error": "Request body must be a JSON object.", "requestId": req_id}, {}

    allowed, _, retry_after, rl_mode = _check_rate_limit_detailed(client_ip, req_id=req_id)
    rl_headers = {"X-RateLimit-Mode": rl_mode}
    if not allowed:
        rl_headers["Retry-After"] = str(retry_after)
        return (
            429,
            {"error": "Too many requests. Please wait a moment and try again.", "requestId": req_id},
            rl_headers,
        )

    mode = str(payload.get("mode", "chat")).strip().lower()
    if mode not in VALID_MODES:
        return 400, {"error": "Invalid mode. Allowed modes: chat, quiz, translate, evidence_map.", "requestId": req_id}, rl_headers

    lang = str(payload.get("lang") or payload.get("language") or "en").strip().lower()
    if lang not in VALID_LANGS:
        lang = "en"

    gemini_key = os.environ.get("GEMINI_API_KEY", "").strip()
    groq_key = os.environ.get("GROQ_API_KEY", "").strip()
    if not gemini_key and not groq_key:
        return 503, {"error": "AI service is not configured yet.", "requestId": req_id}, rl_headers

    # ------------------------------------------------------------------
    # Mode 1: Chapter Quiz Generator (Structured JSON)
    # ------------------------------------------------------------------
    if mode == "quiz":
        chapter_id = str(payload.get("chapterId", "")).strip().zfill(2)
        if chapter_id not in VALID_CHAPTER_IDS:
            return 400, {"error": "Invalid chapterId (expected 01..23).", "requestId": req_id}, rl_headers

        difficulty = str(payload.get("difficulty", "intermediate")).strip().lower()
        if difficulty not in VALID_DIFFICULTIES:
            difficulty = "intermediate"

        raw_count = payload.get("count", 5)
        if isinstance(raw_count, bool) or not isinstance(raw_count, int) or raw_count < 1 or raw_count > 10:
            return 400, {"error": "Question count must be an integer between 1 and 10.", "requestId": req_id}, rl_headers

        chapter_context = str(payload.get("context", "")).strip()[:MAX_CONTEXT_CHARS]
        quiz_prompt = (
            f"Create EXACTLY {raw_count} {difficulty}-level multiple-choice questions for NEUROATLAS Chapter {chapter_id}.\n"
            f"Target language: {lang}.\n"
            f"Chapter material:\n{chapter_context or f'Chapter {chapter_id} neuroscience concepts.'}"
        )

        raw_reply, provider = _invoke_ai(quiz_prompt, [], lang, QUIZ_SYSTEM_PROMPT, json_mode=True, req_id=req_id)
        if not raw_reply:
            return 502, {"error": "AI service temporarily unavailable.", "requestId": req_id}, rl_headers

        parsed = _extract_json_object(raw_reply)
        questions = validate_quiz_payload(parsed, chapter_id, raw_count)
        if not questions:
            _log_internal(req_id, "Malformed quiz JSON returned by AI provider")
            return 502, {"error": "Could not generate valid quiz questions right now.", "requestId": req_id}, rl_headers

        return 200, {
            "questions": questions,
            "chapterId": chapter_id,
            "language": lang,
            "difficulty": difficulty,
            "provider": provider,
            "requestId": req_id,
        }, rl_headers

    # ------------------------------------------------------------------
    # Mode 2: Scientific Translation (for Atlas & PubMed Comparison)
    # ------------------------------------------------------------------
    message = str(payload.get("message", "")).strip()
    if not message:
        return 400, {"error": "Message cannot be empty.", "requestId": req_id}, rl_headers

    if mode == "translate":
        if len(message) > MAX_TRANSLATE_CHARS:
            return 400, {"error": f"Translation text exceeds {MAX_TRANSLATE_CHARS} characters.", "requestId": req_id}, rl_headers
        raw_reply, provider = _invoke_ai(message, [], lang, TRANSLATE_SYSTEM_PROMPT, json_mode=False, req_id=req_id)
        if not raw_reply:
            return 502, {"error": "Translation service temporarily unavailable.", "requestId": req_id}, rl_headers
        return 200, {
            "answer": raw_reply,
            "reply": raw_reply,
            "provider": provider,
            "requestId": req_id,
        }, rl_headers

    # ------------------------------------------------------------------
    # Mode 3: Evidence-Led Educational Chat & Structured Evidence Map
    # ------------------------------------------------------------------
    if len(message) > MAX_CHAT_CHARS:
        return 400, {"error": f"Message is too long (max {MAX_CHAT_CHARS} characters).", "requestId": req_id}, rl_headers

    is_evidence_map = mode == "evidence_map" or bool(payload.get("evidenceMap"))
    raw_history = payload.get("history")
    history = [
        item for item in raw_history
        if isinstance(item, dict) and str(item.get("content", "")).strip()
    ][-MAX_HISTORY_ITEMS:] if isinstance(raw_history, list) else []

    context = str(payload.get("context", "")).strip()[:MAX_CONTEXT_CHARS]
    evidence_status, pubmed_articles = fetch_pubmed_evidence(
        message,
        max_results=6 if is_evidence_map else 4,
        lang=lang,
        req_id=req_id,
    )

    citations = _validate_citations([
        {
            "pmid": a.get("pmid", ""),
            "title": a.get("title", ""),
            "year": a.get("year", ""),
            "journal": a.get("journal", "PubMed"),
            "articleType": a.get("articleType", "Research Article"),
            "selectionReason": a.get("selectionReason", ""),
        }
        for a in pubmed_articles
        if isinstance(a, dict)
    ])

    sys_prompt = EVIDENCE_MAP_SYSTEM_PROMPT if is_evidence_map else CHAT_SYSTEM_PROMPT
    if context:
        sys_prompt += f"\n\nActive NEUROATLAS chapter/lab context:\n{context}"

    if evidence_status == "available" and citations:
        evidence_lines = [
            f"[{i + 1}] PMID:{a.get('pmid', '')} ({a.get('year', '')}, {a.get('articleType', 'Research Article')}) {a.get('journal', 'PubMed')} — {a.get('title', '')}\nAbstract: {a.get('abstract') or 'N/A'}"
            for i, a in enumerate(pubmed_articles[:len(citations)])
            if isinstance(a, dict)
        ]
        sys_prompt += "\n\nVerified PubMed Evidence (cite ONLY from this list using [1], [2], etc.):\n" + "\n\n".join(evidence_lines)
    else:
        sys_prompt += "\n\nNo PubMed articles were retrieved for this turn. Do NOT include [1], [2], or any numbered bracket citations or PMIDs in your answer or evidenceMap."

    raw_reply, provider = _invoke_ai(message, history, lang, sys_prompt, json_mode=True, req_id=req_id)
    if not raw_reply:
        return 502, {"error": "AI service temporarily unavailable.", "requestId": req_id}, rl_headers

    parsed = _extract_json_object(raw_reply)
    if parsed and isinstance(parsed.get("answer"), str) and parsed["answer"].strip():
        answer_text = parsed["answer"].strip()
        action_obj = _sanitize_action(parsed.get("action"))
        evidence_map_obj = (
            validate_and_sanitize_evidence_map(parsed.get("evidenceMap"), citations, lang=lang)
            if is_evidence_map
            else None
        )
    else:
        answer_text = _strip_think_tags(raw_reply)
        action_obj = None
        evidence_map_obj = None

    answer_text, citation_repaired = validate_and_sanitize_citations(answer_text, citations, lang=lang)
    if citation_repaired:
        _log_internal(req_id, f"Sanitized invalid citation markers (available={len(citations)})")

    resp_body = {
        "answer": answer_text,
        "reply": answer_text,
        "citations": citations,
        "action": action_obj,
        "evidenceStatus": evidence_status,
        "rateLimitMode": rl_mode,
        "provider": provider,
        "requestId": req_id,
    }
    if evidence_map_obj is not None:
        resp_body["evidenceMap"] = evidence_map_obj

    return 200, resp_body, rl_headers


class handler(BaseHTTPRequestHandler):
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
            self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
        if extra_headers:
            for k, v in extra_headers.items():
                self.send_header(k, v)
        self.end_headers()
        if status_code != 204:
            self.wfile.write(body)

    def do_OPTIONS(self):
        origin = self.headers.get("Origin", "")
        if origin and not is_origin_allowed(origin):
            self._send_json(403, {"error": "Origin not allowed."})
            return
        self._send_json(204, {})

    def do_GET(self):
        self._send_json(405, {"error": "Method not allowed. Use POST."})

    def do_POST(self):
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

        client_ip = _extract_client_ip(self.headers)
        if client_ip == "unknown" and self.client_address:
            client_ip = str(self.client_address[0])

        status_code, result, extra_headers = process_chat_request(payload, client_ip=client_ip)
        self._send_json(status_code, result, extra_headers=extra_headers)

    def log_message(self, format, *args):
        return