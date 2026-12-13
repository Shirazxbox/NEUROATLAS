/* ==========================================================================
   NEUROATLAS — Research Module (PubMed Relevance Search, Question Builder, Methods & Sources)
   ========================================================================== */

(function () {
  "use strict";

  const NEURO = window.NEURO;
  const {
    DATA,
    TRANS,
    escapeHtml,
    t,
    sourceNamesHtml,
    showToast,
    dismissToast
  } = NEURO;

  const METHODS = DATA.METHODS || [];
  const SOURCES = DATA.SOURCES || [];
  const RESEARCH_BUILDER_TOAST_ID = "research-builder-error";

  function clearBuilderToast() {
    if (typeof dismissToast === "function") {
      dismissToast(RESEARCH_BUILDER_TOAST_ID);
    }
  }

  const PUBMED_PRESETS = [
    "hippocampus memory",
    "sleep EEG",
    "neuroplasticity learning",
    "default mode network"
  ];

  const MULTILINGUAL_TERMS = {
    "هیپوکامپ": "hippocampus",
    "آمیگدالا": "amygdala",
    "آمیگدال": "amygdala",
    "تالاموس": "thalamus",
    "هیپوتالاموس": "hypothalamus",
    "مخچه": "cerebellum",
    "ساقه مغز": "brainstem",
    "قشر پیش‌پیشانی": "prefrontal cortex",
    "قشر مغز": "cerebral cortex",
    "حافظه": "memory",
    "خواب": "sleep",
    "نوروپلاستیسیته": "neuroplasticity",
    "پلاستیسیته": "neuroplasticity",
    "سیناپس": "synapse",
    "نورون": "neuron",
    "نوار مغزی": "EEG",
    "امواج مغزی": "EEG",
    "صرع": "epilepsy",
    "دوپامین": "dopamine",
    "سروتونین": "serotonin",
    "هیجان": "emotion",
    "ترس": "fear",
    "hipokampus": "hippocampus",
    "amigdala": "amygdala",
    "talamus": "thalamus",
    "hipotalamus": "hypothalamus",
    "beyincik": "cerebellum",
    "uyku": "sleep",
    "bellek": "memory",
    "nöroplastisite": "neuroplasticity"
  };

  const STOPWORDS = new Set([
    "what", "which", "where", "when", "why", "how", "does", "did", "can", "could",
    "would", "should", "explain", "describe", "tell", "about", "the", "and", "for",
    "with", "from", "into", "in", "on", "of", "to", "is", "are", "was", "were",
    "function", "role", "work", "works", "effect", "effects", "human", "humans"
  ]);

  const NON_HUMAN_NOISE = [
    "zebrafish", "drosophila", "caenorhabditis", "c. elegans",
    "mice", "mouse", "rat", "rats", "rodent", "rodents", "macaque", "monkey"
  ];

  const OFFTOPIC_NOISE = [
    "rosemary", "essential oil", "extract", "apnea", "carcinoma",
    "adenocarcinoma", "metastasis", "case report", "covid-19"
  ];

  const pubmedQueryEl = document.getElementById("pubmedQuery");
  const pubmedBtn = document.getElementById("pubmedBtn");
  const pubmedPresetsEl = document.getElementById("pubmedPresets");
  const pubmedStatusEl = document.getElementById("pubmedStatus");
  const pubmedResultsEl = document.getElementById("pubmedResults");

  const rdTopicEl = document.getElementById("rdTopic");
  const rdPopEl = document.getElementById("rdPopulation");
  const rdExpEl = document.getElementById("rdExposure");
  const rdOutEl = document.getElementById("rdOutcome");
  const rdMethodEl = document.getElementById("rdMethod");
  const buildQuestionBtn = document.getElementById("buildQuestion");
  const saveQuestionBtn = document.getElementById("saveQuestion");
  const outlineEl = document.getElementById("researchOutline");

  const methodsContentEl = document.getElementById("methodsContent");
  const sourceFilterEl = document.getElementById("sourceFilter");
  const sourceCountEl = document.getElementById("sourceCountLabel");
  const sourceListEl = document.getElementById("sourceList");

  let pubmedItems = [];
  let pubmedState = "idle"; // "idle" | "loading" | "ready" | "empty" | "error"
  let searchToken = 0;
  const translatingLangs = new Set();
  const pubmedTrCache = {};
  let lastOutline = "";
  // PERF: Tracks whether refreshAll() has rendered presets/methods/sources at
  // least once. Used to avoid redundant work on the critical path when the
  // user starts on the home view, and to guarantee content is present if the
  // user navigates to Research before the deferred initial render fires.
  let initialRenderDone = false;

  /* ========================================================================
     1. PubMed Query Builder, Relevance Ranking & Live NCBI Search
     ======================================================================== */

  function extractQueryTerms(rawQuery) {
    const lowered = String(rawQuery || "").toLowerCase();
    const terms = [];

    Object.keys(MULTILINGUAL_TERMS)
      .sort((a, b) => b.length - a.length)
      .forEach((src) => {
        if (lowered.includes(src)) {
          const en = MULTILINGUAL_TERMS[src];
          if (!terms.some((x) => x.toLowerCase() === en.toLowerCase())) {
            terms.push(en);
          }
        }
      });

    const asciiWords = lowered.match(/[a-z][a-z0-9-]{1,}/g) || [];
    asciiWords.forEach((w) => {
      if (!STOPWORDS.has(w) && !terms.some((x) => x.toLowerCase().split(/\s+/).includes(w))) {
        terms.push(w);
      }
    });

    return terms.slice(0, 4);
  }

  function userAskedAnimals(rawQuery) {
    const q = String(rawQuery || "").toLowerCase();
    return /\b(zebrafish|mouse|mice|rat|rats|rodent|animal|drosophila|monkey|macaque)\b|موش|حیوان|hayvan|fare/.test(q);
  }

  function buildPubMedQueryTiers(rawQuery) {
    const terms = extractQueryTerms(rawQuery);
    const fallback = String(rawQuery || "").trim();
    if (!terms.length) return fallback ? [fallback] : [];

    const tiab = terms
      .map((term) => (term.includes(" ") ? `"${term}"[Title/Abstract]` : `${term}[Title/Abstract]`))
      .join(" AND ");
    const animalFilter = userAskedAnimals(rawQuery)
      ? ""
      : " NOT (zebrafish[Title] OR mice[Title] OR mouse[Title] OR rat[Title] OR rats[Title] OR drosophila[Title] OR rodent[Title])";

    return [
      `(${tiab}) AND review[pt]${animalFilter}`,
      `(${tiab})${animalFilter}`,
      `${terms.join(" ")}${animalFilter}`,
      fallback
    ];
  }

  function classifyArticleType(pubtypes) {
    const list = Array.isArray(pubtypes) ? pubtypes.map((p) => String(p).toLowerCase()) : [];
    if (list.some((p) => p.includes("systematic review"))) return "Systematic Review";
    if (list.some((p) => p.includes("meta-analysis"))) return "Meta-Analysis";
    if (list.some((p) => p.includes("review"))) return "Review";
    if (list.some((p) => p.includes("book"))) return "Book";
    if (list.some((p) => p.includes("clinical trial") || p.includes("randomized controlled trial"))) {
      return "Clinical Trial";
    }
    return "Research Article";
  }

  function localizeArticleType(articleType, lang) {
    if (lang === "fa") {
      return (
        {
          "Systematic Review": "مرور نظام‌مند",
          "Meta-Analysis": "فراتحلیل",
          Review: "مروری",
          Book: "کتاب",
          "Clinical Trial": "کارآزمایی",
          "Research Article": "پژوهشی"
        }[articleType] || "پژوهشی"
      );
    }
    if (lang === "tr") {
      return (
        {
          "Systematic Review": "Sistematik Derleme",
          "Meta-Analysis": "Meta-Analiz",
          Review: "Derleme",
          Book: "Kitap",
          "Clinical Trial": "Klinik Çalışma",
          "Research Article": "Araştırma"
        }[articleType] || "Araştırma"
      );
    }
    return articleType || "Research Article";
  }

  function formatSelectionReason(item, lang) {
    const topic = (item.matchedInTitle && item.matchedInTitle.length
      ? item.matchedInTitle
      : item.queryTerms || []
    )
      .slice(0, 2)
      .join(" + ");
    const typeLabel = localizeArticleType(item.articleType, lang);
    const hasTitleMatch = item.matchedInTitle && item.matchedInTitle.length > 0;

    if (lang === "fa") {
      return hasTitleMatch
        ? `دلیل انتخاب: مقاله ${typeLabel} با تطابق مستقیم «${topic}» در عنوان (ترتیب ربط PubMed)`
        : `دلیل انتخاب: مقاله ${typeLabel} مرتبط با «${topic || "موضوع"}» در PubMed`;
    }
    if (lang === "tr") {
      return hasTitleMatch
        ? `Seçim nedeni: Başlıkta "${topic}" eşleşmesi bulunan ${typeLabel.toLowerCase()} (PubMed ilgililik)`
        : `Seçim nedeni: "${topic || "konu"}" ile ilgili ${typeLabel.toLowerCase()} (PubMed ilgililik)`;
    }
    return hasTitleMatch
      ? `Why selected: ${typeLabel} matching "${topic}" in title (PubMed relevance)`
      : `Why selected: ${typeLabel} relevant to "${topic || "query"}" (PubMed relevance)`;
  }

  function scorePubMedEntry(entry, terms, rawQuery) {
    const titleL = String(entry.titleEn || "").toLowerCase();
    const rawL = String(rawQuery || "").toLowerCase();
    let score = 0;
    const matchedInTitle = [];

    terms.forEach((term) => {
      const tL = term.toLowerCase();
      if (titleL.includes(tL)) {
        score += 40;
        matchedInTitle.push(term);
      }
    });

    if (["Review", "Systematic Review", "Meta-Analysis"].includes(entry.articleType)) {
      score += 30;
    } else if (entry.articleType === "Book") {
      score += 15;
    }

    const yNum = parseInt(String(entry.year || "").slice(0, 4), 10);
    if (!Number.isNaN(yNum)) {
      if (yNum >= 2020) score += 12;
      else if (yNum >= 2015) score += 8;
      else if (yNum >= 2008) score += 3;
      else if (yNum < 2000) score -= 12;
    }

    if (!userAskedAnimals(rawQuery) && NON_HUMAN_NOISE.some((a) => titleL.includes(a))) {
      score -= 70;
    }

    OFFTOPIC_NOISE.forEach((noise) => {
      if (titleL.includes(noise) && !rawL.includes(noise)) {
        score -= 40;
      }
    });

    return { score, matchedInTitle };
  }

  function renderPubMedPresets() {
    if (!pubmedPresetsEl) return;
    pubmedPresetsEl.innerHTML =
      `<span class="article-lang-label">${escapeHtml(t("pubmedPresetsLbl"))}</span>` +
      PUBMED_PRESETS.map(
        (q) =>
          `<button type="button" class="chip pubmed-preset-chip" data-pm-preset="${escapeHtml(q)}">${escapeHtml(
            q
          )}</button>`
      ).join("");
  }

  if (pubmedPresetsEl) {
    pubmedPresetsEl.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-pm-preset]");
      if (!btn) return;
      runPreset(btn.dataset.pmPreset);
    });
  }

  async function translateSingleText(text, targetLang) {
    if (targetLang === "en") return text;
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: text, lang: targetLang, mode: "translate" })
    });
    const data = await res.json();
    const translated = data.answer || data.reply;
    if (!res.ok || !translated) throw new Error(data.error || "Translation failed");
    return String(translated).trim();
  }

  function renderPubMedResults() {
    if (!pubmedResultsEl) return;

    if (pubmedState === "idle") {
      pubmedResultsEl.innerHTML = `<div class="callout muted">${escapeHtml(t("pubmedEmptyHint"))}</div>`;
      return;
    }

    if (pubmedState === "loading") {
      pubmedResultsEl.innerHTML = `<div class="callout muted">${escapeHtml(t("pubmedSearching"))}</div>`;
      return;
    }

    if (pubmedState === "empty") {
      pubmedResultsEl.innerHTML = `<div class="callout muted">${escapeHtml(t("pubmedNone"))}</div>`;
      return;
    }

    if (pubmedState === "error") {
      pubmedResultsEl.innerHTML = `<div class="callout">
        <p class="muted">${escapeHtml(t("pubmedErr"))}</p>
        <button type="button" class="btn-ghost" data-pm-retry="1" style="margin-top:8px">${escapeHtml(
          t("pubmedRetryBtn")
        )}</button>
      </div>`;
      return;
    }

    if (!pubmedItems.length) {
      pubmedResultsEl.innerHTML = "";
      return;
    }

    const lang = NEURO.getLang();
    pubmedResultsEl.innerHTML = pubmedItems
      .map((item, idx) => {
        const activeTitle = (lang !== "en" && item.translations[lang]) || item.titleEn;
        const activeDir = lang !== "en" && item.translations[lang] && lang === "fa" ? "rtl" : "ltr";
        const typeLabel = localizeArticleType(item.articleType, lang);
        const reasonText = formatSelectionReason(item, lang);

        let compareBox = "";
        if (item.compareLang) {
          const cl = item.compareLang;
          const clDir = cl === "fa" ? "rtl" : "ltr";
          const tagLabel =
            cl === "en"
              ? t("compareOriginalTag")
              : cl === "fa"
              ? t("compareFaTag")
              : t("compareTrTag");
          const clText =
            item.loadingLang === cl
              ? "..."
              : item.translations[cl] || (cl === "en" ? item.titleEn : t("autoTrErr"));
          compareBox = `<div class="article-compare-box" dir="${clDir}"><div class="tag">${escapeHtml(
            tagLabel
          )}</div><div>${escapeHtml(clText)}</div></div>`;
        }

        const safeUrl = `https://pubmed.ncbi.nlm.nih.gov/${encodeURIComponent(item.id)}/`;

        return `<article class="callout pubmed-card">
          <div class="tag">PMID <span dir="ltr">${escapeHtml(item.id)}</span>${
            item.year ? ` · <span dir="ltr">${escapeHtml(item.year)}</span>` : ""
          } · <span class="source-type-badge">${escapeHtml(typeLabel)}</span></div>
          <strong dir="${activeDir}" style="display:block">${escapeHtml(activeTitle)}</strong>
          <p class="muted" style="margin-top:4px">${escapeHtml(item.journal || "PubMed")}${
            item.year ? " · " + escapeHtml(item.year) : ""
          }</p>
          <p class="citation-reason muted" style="margin-top:4px;font-size:.82rem">${escapeHtml(reasonText)}</p>
          <div class="pubmed-actions">
            <a class="ext" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(
              t("openPubmed")
            )}</a>
            <div class="article-lang-pills">
              <span class="article-lang-label">${escapeHtml(t("compareLabel"))}</span>
              <button type="button" class="article-lang-btn ${
                item.compareLang === "en" ? "active" : ""
              }" data-pm-idx="${idx}" data-pm-lang="en">EN</button>
              <button type="button" lang="fa" class="article-lang-btn ${
                item.compareLang === "fa" ? "active" : ""
              }" data-pm-idx="${idx}" data-pm-lang="fa">فا</button>
              <button type="button" class="article-lang-btn ${
                item.compareLang === "tr" ? "active" : ""
              }" data-pm-idx="${idx}" data-pm-lang="tr">TR</button>
            </div>
          </div>
          ${compareBox}
        </article>`;
      })
      .join("");
  }

  async function autoTranslatePubMedList(targetLang, tokenSnapshot) {
    if (!pubmedItems.length || targetLang === "en") return;
    const lockKey = `${tokenSnapshot}_${targetLang}`;
    if (translatingLangs.has(lockKey)) return;

    const missing = pubmedItems.filter((item) => !item.translations[targetLang]);
    if (!missing.length) {
      renderPubMedResults();
      return;
    }

    translatingLangs.add(lockKey);
    if (pubmedStatusEl) pubmedStatusEl.textContent = t("translatingPubmedMsg");

    const numberedPrompt =
      "Translate each numbered neuroscience paper title accurately. Keep exact [1], [2], ... numbering on separate lines:\n\n" +
      missing.map((item, k) => `[${k + 1}] ${item.titleEn}`).join("\n");

    try {
      const batchReply = await translateSingleText(numberedPrompt, targetLang);
      if (tokenSnapshot !== searchToken) return;
      batchReply.split(/\r?\n/).forEach((line) => {
        const m = line.trim().match(/^\[?(\d+)\]?[\.\)\:\-\s]+(.+)$/);
        if (m) {
          const idx = +m[1] - 1;
          if (missing[idx]) {
            const cleaned = m[2].trim();
            missing[idx].translations[targetLang] = cleaned;
            pubmedTrCache[`${targetLang}_${missing[idx].id}`] = cleaned;
          }
        }
      });
    } catch {
      // Fallback gracefully if AI unavailable
    }

    translatingLangs.delete(lockKey);
    if (tokenSnapshot === searchToken) {
      if (pubmedStatusEl) pubmedStatusEl.textContent = `${pubmedItems.length} ${t("pubmedDone")}`;
      renderPubMedResults();
    }
  }

  if (pubmedResultsEl) {
    pubmedResultsEl.addEventListener("click", async (e) => {
      const retryBtn = e.target.closest("[data-pm-retry]");
      if (retryBtn) {
        runPubMedSearch();
        return;
      }

      const btn = e.target.closest("[data-pm-idx]");
      if (!btn) return;
      const idx = +btn.dataset.pmIdx;
      const targetLang = btn.dataset.pmLang;
      const item = pubmedItems[idx];
      if (!item) return;

      if (item.compareLang === targetLang) {
        item.compareLang = null;
        renderPubMedResults();
        return;
      }

      item.compareLang = targetLang;
      if (targetLang === "en" || item.translations[targetLang]) {
        renderPubMedResults();
        return;
      }

      const cacheKey = `${targetLang}_${item.id}`;
      if (pubmedTrCache[cacheKey]) {
        item.translations[targetLang] = pubmedTrCache[cacheKey];
        renderPubMedResults();
        return;
      }

      item.loadingLang = targetLang;
      renderPubMedResults();
      try {
        const translated = await translateSingleText(item.titleEn, targetLang);
        item.translations[targetLang] = translated;
        pubmedTrCache[cacheKey] = translated;
      } catch {
        // Handled cleanly in renderPubMedResults
      } finally {
        item.loadingLang = null;
        renderPubMedResults();
      }
    });
  }

  async function runPubMedSearch() {
    if (!pubmedQueryEl || !pubmedStatusEl || !pubmedResultsEl) return;
    const q = pubmedQueryEl.value.trim();
    if (!q) return;

    const token = ++searchToken;
    pubmedState = "loading";
    pubmedItems = [];
    pubmedStatusEl.textContent = t("pubmedSearching");
    renderPubMedResults();

    const terms = extractQueryTerms(q);
    const queryTiers = buildPubMedQueryTiers(q);

    try {
      let ids = [];
      for (const tierQuery of queryTiers) {
        const r1Resp = await fetch(
          "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmode=json&sort=relevance&retmax=12&term=" +
            encodeURIComponent(tierQuery)
        );
        if (!r1Resp.ok) throw new Error("esearch failed");
        const r1 = await r1Resp.json();
        if (token !== searchToken) return;

        const found = ((r1.esearchresult && r1.esearchresult.idlist) || []).filter((id) =>
          /^\d+$/.test(String(id))
        );
        if (found.length) {
          ids = found;
          break;
        }
      }

      if (!ids.length) {
        pubmedState = "empty";
        pubmedStatusEl.textContent = t("pubmedNone");
        renderPubMedResults();
        return;
      }

      const r2Resp = await fetch(
        "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&retmode=json&id=" +
          ids.join(",")
      );
      if (!r2Resp.ok) throw new Error("esummary failed");
      const r2Json = await r2Resp.json();
      const r2 = r2Json.result || {};
      if (token !== searchToken) return;

      const scored = ids.map((id) => {
        const x = r2[id] || {};
        const titleEn = x.title || "Untitled";
        const yearMatch = String(x.pubdate || "").match(/\b(19|20)\d{2}\b/);
        const year = yearMatch ? yearMatch[0] : String(x.pubdate || "").slice(0, 4);
        const articleType = classifyArticleType(x.pubtype);
        const translations = { en: titleEn };
        if (pubmedTrCache[`fa_${id}`]) translations.fa = pubmedTrCache[`fa_${id}`];
        if (pubmedTrCache[`tr_${id}`]) translations.tr = pubmedTrCache[`tr_${id}`];

        const entry = {
          id: String(id),
          titleEn,
          journal: x.fulljournalname || x.source || "PubMed",
          year,
          articleType,
          queryTerms: terms,
          matchedInTitle: [],
          translations,
          compareLang: null,
          loadingLang: null
        };
        const scoredRes = scorePubMedEntry(entry, terms, q);
        entry.matchedInTitle = scoredRes.matchedInTitle;
        return { score: scoredRes.score, entry };
      });

      scored.sort((a, b) => b.score - a.score);
      pubmedItems = scored.slice(0, 8).map((s) => s.entry);

      pubmedState = "ready";
      pubmedStatusEl.textContent = `${pubmedItems.length} ${t("pubmedDone")}`;
      renderPubMedResults();
      if (NEURO.getLang() !== "en") {
        autoTranslatePubMedList(NEURO.getLang(), token);
      }
    } catch {
      if (token === searchToken) {
        pubmedState = "error";
        pubmedStatusEl.textContent = t("pubmedErr");
        renderPubMedResults();
      }
    }
  }

  function runPreset(queryText) {
    if (!pubmedQueryEl) return;
    pubmedQueryEl.value = String(queryText || "");
    runPubMedSearch();
  }

  if (pubmedBtn) pubmedBtn.addEventListener("click", runPubMedSearch);
  if (pubmedQueryEl) {
    pubmedQueryEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        runPubMedSearch();
      }
    });
  }

  /* ========================================================================
     2. Research Question Builder
     ======================================================================== */

  if (rdTopicEl) {
    rdTopicEl.addEventListener("input", clearBuilderToast);
  }

  function buildOutlineText() {
    if (!rdTopicEl || !outlineEl) return "";
    const topic = rdTopicEl.value.trim();
    if (!topic) {
      showToast(t("needTopicToast"), "error", { id: RESEARCH_BUILDER_TOAST_ID });
      rdTopicEl.focus();
      return "";
    }
    clearBuilderToast();
    const pop = (rdPopEl && rdPopEl.value.trim()) || "[population]";
    const exp = (rdExpEl && rdExpEl.value.trim()) || "[factor]";
    const out = (rdOutEl && rdOutEl.value.trim()) || "[outcome]";
    const method =
      rdMethodEl && rdMethodEl.selectedIndex >= 0
        ? rdMethodEl.options[rdMethodEl.selectedIndex].text
        : "";
    const lang = NEURO.getLang();

    lastOutline =
      lang === "fa"
        ? `موضوع: ${topic}\nروش پیشنهادی: ${method}\nسوال پژوهش: در ${pop}، چگونه ${exp} با ${out} در زمینه «${topic}» ارتباط دارد؟`
        : lang === "tr"
        ? `Konu: ${topic}\nYöntem: ${method}\nAraştırma Sorusu: ${pop} grubunda, ${topic} bağlamında ${exp} ile ${out} arasındaki ilişki nasıldır?`
        : `Topic: ${topic}\nMethod: ${method}\nDraft Question: In ${pop}, how is ${exp} related to ${out} in the context of ${topic}?`;

    outlineEl.textContent = lastOutline;
    return lastOutline;
  }

  if (buildQuestionBtn) {
    buildQuestionBtn.addEventListener("click", buildOutlineText);
  }

  if (saveQuestionBtn) {
    saveQuestionBtn.addEventListener("click", () => {
      const outline = buildOutlineText();
      if (!outline) return;
      NEURO.addNote(t("outlineTag"), outline);
      showToast(t("savedAlert"));
    });
  }

  /* ========================================================================
     3. Research Methods & 24 Curated Sources
     ======================================================================== */

  function renderMethods() {
    if (!methodsContentEl) return;
    const lang = NEURO.getLang();
    const tr = TRANS[lang] || null;
    const methodsList = (tr && tr.methods) || METHODS;

    methodsContentEl.innerHTML = METHODS.map((orig, i) => {
      const m = methodsList[i] || orig;
      return `<div id="methodCard-${i}" class="callout"><div class="tag">${escapeHtml(
        t("methodWord")
      )} ${String(i + 1).padStart(2, "0")}</div><h3>${escapeHtml(m[0])}</h3><p>${escapeHtml(
        m[1]
      )}</p><p class="muted" style="margin-top:6px"><strong>${escapeHtml(
        t("limitLbl")
      )}</strong> ${escapeHtml(m[2])}</p><div style="margin-top:6px">${sourceNamesHtml([
        orig[3]
      ])}</div></div>`;
    }).join("");
  }

  function renderSources() {
    if (!sourceListEl) return;
    const lang = NEURO.getLang();
    const tr = TRANS[lang] || null;
    const q = ((sourceFilterEl && sourceFilterEl.value) || "").trim().toLowerCase();
    const list = SOURCES.filter((s) => (s.id + " " + s.name + " " + s.use).toLowerCase().includes(q));

    if (sourceCountEl) sourceCountEl.textContent = `${list.length} / ${SOURCES.length}`;
    sourceListEl.innerHTML = list
      .map(
        (s) =>
          `<div id="sourceCard-${escapeHtml(s.id)}" class="callout"><div class="tag">${escapeHtml(
            s.id
          )} · ${escapeHtml(
            (tr && tr.sourceTypes && tr.sourceTypes[s.type]) || s.type
          )}</div><strong>${escapeHtml(s.name)}</strong><p class="muted">${escapeHtml(
            s.use
          )}</p><a class="ext" href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(
            t("openSource")
          )}</a></div>`
      )
      .join("");
  }

  if (sourceFilterEl) {
    sourceFilterEl.addEventListener("input", renderSources);
  }

  function highlightElement(el) {
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("is-highlighted");
    setTimeout(() => el.classList.remove("is-highlighted"), 2200);
  }

  function focusMethod(idx) {
    setTimeout(() => highlightElement(document.getElementById(`methodCard-${idx}`)), 90);
  }

  function focusSource(sourceId) {
    if (sourceFilterEl) sourceFilterEl.value = "";
    renderSources();
    setTimeout(() => highlightElement(document.getElementById(`sourceCard-${sourceId}`)), 90);
  }

  function refreshAll() {
    initialRenderDone = true;
    renderPubMedPresets();
    renderPubMedResults();
    renderMethods();
    renderSources();
    if (pubmedItems.length && NEURO.getLang() !== "en" && NEURO.getActiveView() === "research") {
      autoTranslatePubMedList(NEURO.getLang(), searchToken);
    }
  }

  NEURO.registerModule("research", {
    focusMethod,
    focusSource,
    runPreset,
    onLanguageChange: refreshAll,
    onViewChange: (viewName) => {
      if (viewName === "research") {
        if (!initialRenderDone) refreshAll();
        if (pubmedItems.length && NEURO.getLang() !== "en") {
          autoTranslatePubMedList(NEURO.getLang(), searchToken);
        }
      }
    }
  });

  // PERF: Defer the initial heavy render (methods cards × 9, sources cards
  // × 24, presets chips) until after the browser has painted. On the home
  // view, this avoids building hidden sub-panels synchronously on the
  // critical path. If the user lands directly on #research (deep link), we
  // render eagerly to avoid CLS. If they navigate to research before the
  // deferred render fires, onViewChange guarantees the render happens.
  //
  // Non-browser environments (Node --check) fall through to running
  // synchronously; methodsContentEl/sourceListEl are null there, so
  // nothing happens.
  (function scheduleInitialRender() {
    if (NEURO.getActiveView() === "research") {
      refreshAll();
      return;
    }
    const run = () => {
      if (initialRenderDone) return;
      refreshAll();
    };
    if (typeof requestAnimationFrame === "function" && typeof setTimeout === "function") {
      requestAnimationFrame(() => setTimeout(run, 0));
      return;
    }
    if (typeof setTimeout === "function") {
      setTimeout(run, 0);
      return;
    }
    run();
  })();
})();