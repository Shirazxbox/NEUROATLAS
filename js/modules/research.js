/* ==========================================================================
   NEUROATLAS — Research Module (PubMed Presets, Question Builder, Methods & Sources)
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
    showToast
  } = NEURO;

  const METHODS = DATA.METHODS || [];
  const SOURCES = DATA.SOURCES || [];

  const PUBMED_PRESETS = [
    "hippocampus memory",
    "sleep EEG",
    "neuroplasticity learning",
    "default mode network"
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

  /* ========================================================================
     1. PubMed Presets & Live NCBI Search
     ======================================================================== */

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
          }</div>
          <strong dir="${activeDir}" style="display:block">${escapeHtml(activeTitle)}</strong>
          <p class="muted" style="margin-top:4px">${escapeHtml(item.journal || "PubMed")}${
            item.year ? " · " + escapeHtml(item.year) : ""
          }</p>
          <div class="pubmed-actions">
            <a class="ext" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(
              t("openPubmed")
            )}</a>
            <div class="article-lang-pills">
              <span class="article-lang-label">${escapeHtml(t("compareLabel"))}</span>
              <button type="button" class="article-lang-btn ${
                item.compareLang === "en" ? "active" : ""
              }" data-pm-idx="${idx}" data-pm-lang="en">EN</button>
              <button type="button" class="article-lang-btn ${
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

    try {
      const r1Resp = await fetch(
        "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmode=json&retmax=8&term=" +
          encodeURIComponent(q)
      );
      if (!r1Resp.ok) throw new Error("esearch failed");
      const r1 = await r1Resp.json();
      if (token !== searchToken) return;

      const ids = ((r1.esearchresult && r1.esearchresult.idlist) || []).filter((id) => /^\d+$/.test(String(id)));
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

      pubmedItems = ids.map((id) => {
        const x = r2[id] || {};
        const titleEn = x.title || "Untitled";
        const yearMatch = String(x.pubdate || "").match(/\b(19|20)\d{2}\b/);
        const translations = { en: titleEn };
        if (pubmedTrCache[`fa_${id}`]) translations.fa = pubmedTrCache[`fa_${id}`];
        if (pubmedTrCache[`tr_${id}`]) translations.tr = pubmedTrCache[`tr_${id}`];
        return {
          id: String(id),
          titleEn,
          journal: x.fulljournalname || x.source || "PubMed",
          year: yearMatch ? yearMatch[0] : String(x.pubdate || "").slice(0, 4),
          translations,
          compareLang: null,
          loadingLang: null
        };
      });

      pubmedState = "ready";
      pubmedStatusEl.textContent = `${ids.length} ${t("pubmedDone")}`;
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

  function buildOutlineText() {
    if (!rdTopicEl || !outlineEl) return "";
    const topic = rdTopicEl.value.trim();
    if (!topic) {
      showToast(t("needTopicToast"), "error");
      rdTopicEl.focus();
      return "";
    }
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
      if (viewName === "research" && pubmedItems.length && NEURO.getLang() !== "en") {
        autoTranslatePubMedList(NEURO.getLang(), searchToken);
      }
    }
  });

  refreshAll();
})();