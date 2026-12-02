# NEUROATLAS

**Explore the brain. Learn with evidence.**

An interactive, multilingual educational neuroscience platform built with **Python Serverless Functions** and modular **HTML/CSS/JavaScript** (zero build tools, zero runtime database) for **GenHacks 2026**.

- **Live Demo:** https://neuroatlas-alpha.vercel.app/
- **Repository:** https://github.com/Shirazxbox/NEUROATLAS
- **Creator:** Narges Bayat
- **Scope:** Strictly educational — **not** for medical diagnosis, clinical interpretation, or treatment.

---

## Key Features

- **Interactive 3D Brain Explorer:** Real BodyParts3D anatomical mesh (Three.js + GLTFLoader/DRACO) with 3 render modes (*Anatomical*, *X-Ray + Connectome Tracts*, *Cajal Ink*), 6 camera views, deep subcortical structures (hippocampus, amygdala, thalamus, hypothalamus, basal ganglia, brainstem nuclei), and mobile SVG fallback.
- **23 Structured Chapters (EN / FA / TR):** Evidence-led chapters with native translations, side-by-side English comparison, reading progress tracking, and review Q&As.
- **NeuroAI Evidence Assistant (`/api/chat`):** Multilingual Python serverless assistant grounded in **live NCBI PubMed E-utilities** (`sort=relevance`, prioritizing `review[pt]` with non-human noise filtering). Displays verified PMIDs, publication year, article type (*Review*, *Systematic Review*, *Research Article*), and a one-line **selection rationale** per reference, plus whitelisted UI actions (open chapter, highlight 3D region, navigate section, start quiz).
- **PubMed Search & EEG Spectral Sandbox:**
  - Direct relevance-sorted NCBI PubMed search with presets and multilingual title translation.
  - Client-side Hann-windowed DFT (`0.5–30 Hz`) computing Delta, Theta, Alpha, and Beta band power from educational PhysioNet-style reference simulations or user-uploaded single-channel CSV/TXT traces (`<= 512 KB`).
- **Personalized Learning Lab:** 5-question diagnostic path recommender, AI-generated chapter quizzes (`mode: "quiz"`), built-in offline quiz fallback, **two-way Quiz → 3D Atlas linking** (*"Show me on the brain"* on missed region questions), flashcards, concept map, glossary, local notes, and browser-printable PDF study summary.
- **Guided 60-Second Judge Demo:** Automated hands-free walkthrough across the 3D Atlas, live PubMed evidence, NeuroAI Q&A, and Chapter Quiz.
- **8 Studio Themes & Offline PWA:** Right-to-left Persian (`Vazirmatn`), Turkish, English, Service Worker caching (`sw.js`), and spam-protected Web3Forms contact + anti-scraper email shield.

---

## Architecture

```text
┌───────────────────────────┐      POST /api/chat       ┌───────────────────────────────┐
│   Browser Client (PWA)    │ ────────────────────────► │  Vercel Python Serverless     │
│ • 23 Chapters + 3D Brain  │                           │  • CORS + 2,000-char checks   │
│ • Client EEG Hann DFT     │ ◄──────────────────────── │  • Rate Limit (Upstash/Mem)   │
│ • localStorage (v2 state) │   Answer + Citations +    │  • Whitelisted UI Actions     │
└───────────────────────────┘   Controlled UI Action    └──────────────┬────────────────┘
                                                                       │
                              ┌────────────────────────────────────────┴──────────────────┐
                              ▼                                                           ▼
                ┌──────────────────────────┐                              ┌─────────────────────────────┐
                │   NCBI PubMed E-Utils    │                              │  AI Provider Cascade        │
                │ • sort=relevance         │                              │  1. Gemini (Primary/FB)     │
                │ • review[pt] priority    │                              │  2. Groq (Fallback)         │
                └──────────────────────────┘                              └─────────────────────────────┘
```

### Question Processing Pipeline
`Student Question` → `Python API (/api/chat)` → `PubMed (Relevance + Review Priority)` → `Gemini / Groq Fallback` → `Cited Answer + 3D Action`

---

## Verified Quality & Benchmarks

- **Automated Integrity & Backend Tests (`python check_project.py`):**
  - `21 / 21` `unittest` cases passing (`tests/test_api.py` covering CORS `403`, method/payload validation, `429` rate limits, fake-PMID filtering, quiz JSON validation, whitelisted actions, provider fallback, and zero raw error leakage)
  - Python & Node.js syntax checks, 3-language `ui-i18n.js` 100% key parity check, and secret scan passing
- **Lighthouse Audit (Live Site — `https://neuroatlas-alpha.vercel.app/`):**
  - **Performance:** `100`
  - **Accessibility:** `98`
  - **Best Practices:** `100`
  - **SEO:** `100`

---

## Local Setup & Commands

**Prerequisites:** Python 3.10+ (standard library only — zero external `pip` dependencies required to run the app; optional `pillow` only if regenerating local WebP archive thumbnails) and Node.js (optional, for JS syntax verification in `check_project.py`).

1. **Clone & configure environment variables:**
   ```bash
   git clone https://github.com/Shirazxbox/NEUROATLAS.git
   cd NEUROATLAS
   cp .env.example .env
   ```
   Fill in your `GEMINI_API_KEY` and/or `GROQ_API_KEY` inside `.env`.

2. **Generate PWA icons, Open Graph cover, and local WebP specimens (optional—already committed):**
   ```bash
   python scripts/generate_assets.py
   ```

3. **Run local server:**
   ```bash
   python server.py
   ```
   Open `http://127.0.0.1:8000`.

4. **Run full integrity checks & unit tests:**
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

- **Privacy:** No user accounts, no tracking cookies, and no server-side database. Reading progress and study notes stay solely in browser `localStorage` (`na_learning_state_v2`). Contact submissions go over HTTPS to Web3Forms without storing messages in the browser.
- **Fail-Closed Grounding:** If NCBI PubMed is unreachable, `/api/chat` marks `evidenceStatus: "unavailable"` and instructs the model not to fabricate external citations. If both AI providers fail, the 23-chapter Atlas, 3D explorer, EEG lab, flashcards, and built-in quizzes remain fully usable.
- **AI Transparency:** Built iteratively by Narges Bayat using Python, Web APIs, and AI-assisted coding and code review.

---

## Open-Science Attributions

- **Educational Reference Sources:** 24 curated resources from NIH, NINDS, NIAAA, and NCBI Bookshelf.
- **3D Anatomical Brain Mesh:** BodyParts3D / DBCLS via `organui/brain-3d` (CC BY 4.0).
- **Microscopy & Historical Archive:** Public-domain NIH/NINDS/NIAAA specimens and Santiago Ramón y Cajal (1899) cortical drawings.
- **EEG Spectral Reference Distributions:** Educational simulations modeled on PhysioNet physiological EEG band distributions.

---

## Suggested GitHub Metadata

- **Description:** `Interactive 3D neuroscience atlas, 23 multilingual chapters (EN/FA/TR), relevance-ranked NCBI PubMed AI assistant, and EEG spectral lab built with Python Serverless + vanilla JS for GenHacks 2026.`
- **Topics:** `neuroscience`, `education`, `python`, `serverless`, `pubmed`, `threejs`, `eeg`, `pwa`, `multilingual`, `genhacks`
- **License:** MIT