# NEUROATLAS

**Explore the brain. Learn with evidence.**

An interactive, multilingual educational neuroscience platform built with **Python Serverless Functions** and modular **HTML/CSS/JavaScript** (zero build tools, zero runtime database) for **GenHacks 2026**.

- **Live Demo:** https://neuroatlas-alpha.vercel.app/
- **Repository:** https://github.com/Shirazxbox/NEUROATLAS
- **Creator:** Narges Bayat
- **Scope:** Strictly educational — **not** for medical diagnosis, clinical interpretation, or treatment.
- **Language / زبان:** English | [نسخه فارسی در پایین ↓](#persian)

---

## Key Features

- **Two-Page Experience (`index.html` + `app.html`):**
  - `index.html`: Translucent glass gateway over a full-viewport interactive 3D neural network with wave-surge triggers, 3 scientific color palettes, 3 curiosity clues, and an inline NeuroAI guide.
  - `app.html`: Full neuroscience workspace with zero-flash pre-paint route/RTL/theme initialization, a `← Gateway` return link, 3D Brain Explorer, 23 chapters, PubMed search, EEG Spectral Lab, and learning tools.
- **Interactive 3D Brain Explorer:** Real BodyParts3D anatomical mesh (Three.js + GLTFLoader/DRACO) with 3 render modes (*Anatomical*, *X-Ray + Connectome Tracts*, *Cajal Ink*), 6 camera views, deep subcortical structures (hippocampus, amygdala, thalamus, hypothalamus, basal ganglia, brainstem nuclei), and automatic SVG fallback if WebGL/CDN is unavailable.
- **23 Structured Chapters (EN / FA / TR):** Evidence-led chapters with native translations, side-by-side English comparison, explicit study-confirmation tracking (separate from mere chapter visits), and review Q&As.
- **NeuroAI Evidence Assistant (`/api/chat`):** Multilingual Python serverless assistant grounded in **live NCBI PubMed E-utilities** (`sort=relevance`, prioritizing `review[pt]` with boundary-safe multilingual term matching and non-human noise filtering). Displays verified PMIDs, publication year, article type, selection rationale, and server-side citation sanitization, plus whitelisted UI actions (open chapter, highlight 3D region, navigate section, start quiz).
- **PubMed Search & EEG Spectral Sandbox:**
  - Direct relevance-sorted NCBI PubMed search with presets and multilingual title translation.
  - Client-side Hann-windowed DFT (`0.5–30 Hz`) computing Delta, Theta, Alpha, and Beta band power from educational PhysioNet-style reference simulations or user-uploaded CSV/TXT voltage traces (`<= 512 KB`) with strict column/timestamp validation and Nyquist guarding (`Fs >= 64 Hz`).
- **Personalized Learning Lab:** 5-question diagnostic path recommender, AI-generated chapter quizzes (`mode: "quiz"`), built-in offline quiz fallback, unanswered-question guards, **two-way Quiz → 3D Atlas linking** (*"Show me on the brain"*), flashcards, concept map, glossary, local notes, and an A4-printable multilingual study summary (`EN / FA / TR` with RTL support).
- **Guided 60-Second Judge Demo:** Automated hands-free walkthrough across the 3D Atlas, live PubMed evidence, NeuroAI Q&A, and Chapter Quiz without altering real user study progress.
- **9 Studio Themes & Offline PWA:** Default **NeuroGlass Prism** theme (matching the gateway with a calm, low-glare chapter reading surface) plus 8 additional studio themes, right-to-left Persian (`Vazirmatn`), Turkish, English, Service Worker caching (`sw.js`), and Web3Forms contact + anti-scraper email obfuscation.

---

## Architecture

```text
┌───────────────────────────┐      POST /api/chat       ┌───────────────────────────────┐
│   Browser Client (PWA)    │ ────────────────────────► │  Vercel Python Serverless     │
│ • index.html + app.html   │                           │  • CORS + 2,000-char checks   │
│ • 23 Chapters + 3D Brain  │ ◄──────────────────────── │  • Rate Limit (Upstash/Degr.) │
│ • Client EEG Hann DFT     │   Answer + Citations +    │  • Citation & Action Guards   │
│ • localStorage (v3 state) │   Controlled UI Action    └──────────────┬────────────────┘
└───────────────────────────┘                                          │
                                      ┌────────────────────────────────┴──────────────────┐
                                      ▼                                                   ▼
                        ┌──────────────────────────┐                      ┌─────────────────────────────┐
                        │   NCBI PubMed E-Utils    │                      │  AI Provider Cascade        │
                        │ • sort=relevance         │                      │  1. Gemini (Primary/FB)     │
                        │ • review[pt] priority    │                      │  2. Groq (Fallback)         │
                        └──────────────────────────┘                      └─────────────────────────────┘
```

### Question Processing Pipeline
`Student Question` → `Python API (/api/chat)` → `PubMed (Relevance + Review Priority)` → `Gemini / Groq Fallback` → `Validated Citations + 3D Action`

---

## Integrity Checks & Verification

Run the automated integrity suite and backend unit tests locally via:

```bash
python check_project.py
```

`check_project.py` checks:
- Required backend & frontend files (`index.html`, `app.html`, `sw.js`, themes, modules)
- Python AST syntax & Node.js syntax checks across all JS files and `sw.js`
- 3-language (`en`, `fa`, `tr`) key parity in `js/data/ui-i18n.js` for both `index.html` and `app.html`
- Theme registry integrity (`js/data/themes-registry.js` ↔ `/css/themes/*.css`)
- Local asset path verification and secret-pattern scanning
- 30 backend `unittest` cases (`tests/test_api.py`: CORS `403`, method/payload validation, `429` & Upstash degraded rate-limit mode, multilingual PubMed term boundaries, orphan citation & fake-PMID sanitization, quiz JSON validation, whitelisted actions, provider fallback, and zero upstream secret leakage)

---

## Local Setup & Commands

**Prerequisites:** Python 3.10+ (standard library only — zero external `pip` dependencies required to run the app; optional `pillow` only if regenerating local WebP thumbnails) and Node.js (optional, for JS syntax verification in `check_project.py`).

1. **Clone & configure environment variables:**
   ```bash
   git clone https://github.com/Shirazxbox/NEUROATLAS.git
   cd NEUROATLAS
   cp .env.example .env
   ```
   Fill in `GEMINI_API_KEY` and/or `GROQ_API_KEY` inside `.env`.

2. **Run local server (or launcher):**
   ```bash
   python NEUROATLAS.py
   ```
   Or directly:
   ```bash
   python server.py
   ```
   Open `http://127.0.0.1:8000`.

3. **Run full integrity checks & unit tests:**
   ```bash
   python check_project.py
   ```

---

## Deployment & Environment Variables (Vercel)

NEUROATLAS deploys directly on Vercel with zero build step and zero `requirements.txt`. Security headers (`Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`) are configured in `vercel.json`.

| Variable | Required | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | Yes (or Groq) | Primary LLM provider key |
| `GEMINI_MODEL` | No | Default: `gemini-3.5-flash-lite` |
| `GEMINI_FALLBACK_MODEL` | No | Default: `gemini-3.8-flash` |
| `GROQ_API_KEY` | Recommended | Backup LLM provider key |
| `GROQ_MODEL` | No | Default: `qwen/qwen3.8-27b` |
| `GROQ_FALLBACK_MODEL` | No | Default: `openai/gpt-oss-120b` |
| `ALLOWED_ORIGINS` | Recommended | Comma-separated origins (default: `https://neuroatlas-alpha.vercel.app`) |
| `RATE_LIMIT_RPM` | No | Per-IP requests per minute (default: `20`) |
| `AI_TIMEOUT_SECONDS` | No | Upstream AI timeout in seconds (default: `10`) |
| `UPSTASH_REDIS_REST_URL` | Optional | Distributed rate limiting across serverless instances |
| `UPSTASH_REDIS_REST_TOKEN` | Optional | Token for Upstash Redis REST API |

---

## Privacy, Limits & AI Transparency

- **Privacy:** No user accounts, no tracking cookies, and no server-side database. Reading progress (`na_learning_state_v3`) and study notes stay solely in browser `localStorage`. Contact submissions go over HTTPS to Web3Forms without storing messages in the browser.
- **Fail-Closed Grounding:** If NCBI PubMed returns no results or is unreachable, `/api/chat` withholds external citations (`evidenceStatus: "none"` or `"unavailable"`) and strips unverified bracket citations or PMIDs from responses. If both AI providers fail, the 23-chapter Atlas, 3D explorer, EEG lab, flashcards, and built-in quizzes remain usable.
- **AI Transparency:** Built iteratively by Narges Bayat using Python, Web APIs, and AI-assisted coding and code review.

---

## Open-Science Attributions

- **Educational Reference Sources:** 24 curated resources from NIH, NINDS, NIAAA, NCBI Bookshelf, and PubMed (`PMID 29110772`).
- **3D Anatomical Brain Mesh:** BodyParts3D / DBCLS via `organui/brain-3d` (CC BY 4.0).
- **Microscopy & Historical Archive:** Public-domain NIH/NINDS/NIAAA specimens and Santiago Ramón y Cajal (1899) cortical drawings.
- **EEG Spectral Reference Distributions:** Educational simulations modeled on PhysioNet physiological EEG band distributions.

---

<a id="persian"></a>

## خلاصه فارسی (Persian Overview)

**NEUROATLAS** یک پلتفرم آموزشی و چندزبانه برای علوم اعصاب است که توسط **نرگس بیات** با **Python Serverless** و **HTML/CSS/JavaScript ماژولار** (بدون ابزار Build و بدون پایگاه‌داده) برای مسابقه **GenHacks 2026** ساخته شده است.

- **محدوده کاربرد:** صرفاً آموزشی و پژوهشی — هرگز جایگزین تشخیص یا درمان پزشکی نیست.
- **معماری دوصفحه‌ای:**
  - `index.html`: صفحه دروازه شیشه‌ای شفاف روی شبکه عصبی سه‌بعدی تمام‌صفحه همراه با شلیک موج عصبی، ۳ پالت علمی و راهنمای NeuroAI.
  - `app.html`: محیط کامل شامل کاوشگر سه‌بعدی مغز (BodyParts3D)، ۲۳ فصل ساختارمند (انگلیسی / فارسی راست‌چین / ترکی)، جست‌وجوی زنده PubMed، آزمایشگاه تحلیل طیف EEG، آزمون‌های هوشمند فصلی، فلش‌کارت، نقشه مفهومی، واژه‌نامه، یادداشت‌های محلی و گواهی A4 قابل چاپ.
- **دستیار مستند (`/api/chat`):** متصل به NCBI PubMed (`sort=relevance` با اولویت مقالات مروری و فیلتر ارجاع‌های بدون منبع یا PMID ساختگی)، همراه با اکشن‌های مجاز روی مدل سه‌بعدی و فصل‌ها.
- **۹ تم و قابلیت آفلاین (PWA):** تم پیش‌فرض **NeuroGlass Prism** با سطح مطالعه آرام و کم‌تنش برای فصل‌ها، ۸ تم استودیویی دیگر و کش آفلاین با `sw.js`.
- **اجرای محلی و بررسی سلامت:** پس از تنظیم `.env`، با دستور `python NEUROATLAS.py` (یا `python server.py`) سایت را روی `http://127.0.0.1:8000` اجرا و با `python check_project.py` تمام چک‌های یکپارچگی و ۳۰ تست واحد بک‌اند را بررسی کنید.

---

## License

Released under the [MIT License](LICENSE).