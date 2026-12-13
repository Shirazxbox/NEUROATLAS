/* ==========================================================================
   NEUROATLAS — Atlas Module (23 Chapters, Prerequisite Graph, LEARN→SOLVE
   Bridge, Verified Study Toggle, Direct Q&A & Deep Link Hook)
   ========================================================================== */

(function () {
  "use strict";

  const NEURO = window.NEURO;
  const {
    DATA,
    TRANS,
    I18N,
    escapeHtml,
    t,
    getChapterMeta,
    sourceNamesHtml,
    showToast
  } = NEURO;

  const CHAPTERS = DATA.CHAPTERS || [];
  const chapterNav = document.getElementById("chapterNav");
  const chapterContent = document.getElementById("chapterContent");
  const chapterFilter = document.getElementById("chapterFilter");
  const chapterFilterCount = document.getElementById("chapterFilterCount");
  const toggleChaptersBtn = document.getElementById("toggleChaptersBtn");
  const progressTextEl = document.getElementById("atlasProgressText");
  const progressFillEl = document.getElementById("atlasProgressFill");

  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const CHAPTER_GRAPH = {
    "01": { prereqs: [], next: ["02", "05"] },
    "02": { prereqs: ["01"], next: ["03", "04"] },
    "03": { prereqs: ["02"], next: ["04", "13"] },
    "04": { prereqs: ["02", "03"], next: ["09", "10", "20"] },
    "05": { prereqs: ["01"], next: ["06", "12"] },
    "06": { prereqs: ["01", "05"], next: ["07", "18"] },
    "07": { prereqs: ["06"], next: ["16", "17", "18"] },
    "08": { prereqs: ["06"], next: ["15", "19"] },
    "09": { prereqs: ["04", "08"], next: ["17", "18"] },
    "10": { prereqs: ["04", "06"], next: ["18", "19", "20"] },
    "11": { prereqs: ["06", "12"], next: ["17"] },
    "12": { prereqs: ["05", "08"], next: ["11", "13", "14", "19"] },
    "13": { prereqs: ["03", "12"], next: ["14", "16", "17"] },
    "14": { prereqs: ["12", "13"], next: ["15", "16"] },
    "15": { prereqs: ["08", "14"], next: ["19"] },
    "16": { prereqs: ["03", "07", "08"], next: ["17", "18"] },
    "17": { prereqs: ["07", "09", "11", "13"], next: ["20"] },
    "18": { prereqs: ["06", "07", "10"], next: ["19", "21"] },
    "19": { prereqs: ["08", "10", "12"], next: ["20", "21"] },
    "20": { prereqs: ["04", "10"], next: ["21", "23"] },
    "21": { prereqs: ["03", "18", "19"], next: ["22"] },
    "22": { prereqs: ["21"], next: ["23"] },
    "23": { prereqs: ["01", "17", "22"], next: [] }
  };

  NEURO.CHAPTER_GRAPH = CHAPTER_GRAPH;

  let activeChapterIdx = 0;
  let invalidRouteActive = false;
  let chapterDisplayLang = NEURO.getLang();
  let chapterCompareOriginal = false;
  let chapterAutoError = "";
  let chaptersOpenMobile = false;
  // PERF: Tracks whether any renderChapter() has run. Used by initAtlas to
  // preserve the active chapter if a deep link (openChapterById) already
  // rendered one before the initial atlas render fires.
  let initialChapterRendered = false;
  const translatingChapters = new Set();

  const chCacheKey = (id, lang) => `na_ch_tr_${lang}_${id}`;

  function getStaticChapterBody(chapterId, lang) {
    const tr = TRANS[lang];
    return (tr && tr.chapterBodies && tr.chapterBodies[chapterId]) || null;
  }

  function studyUiText(key) {
    const lang = NEURO.getLang();
    const dict = {
      en: {
        markStudied: "✓ Confirm Chapter Studied",
        studiedDone: "✓ Studied (Verified)",
        visitedOnly: "Visited only — confirm study when finished",
        legacyHint: "Imported from earlier browsing history. Click Confirm Studied if you have completed this chapter.",
        studiedUnit: "studied",
        visitedUnit: "visited"
      },
      fa: {
        markStudied: "✓ تأیید مطالعه این فصل",
        studiedDone: "✓ مطالعه‌شده (تأییدشده)",
        visitedOnly: "فقط بازدیدشده — پس از خواندن، مطالعه را تأیید کنید",
        legacyHint: "از تاریخچه بازدید قبلی منتقل شده است؛ در صورت مطالعه کامل، تأیید مطالعه را بزنید.",
        studiedUnit: "مطالعه‌شده",
        visitedUnit: "بازدید"
      },
      tr: {
        markStudied: "✓ Bölüm Çalışıldı Olarak Onayla",
        studiedDone: "✓ Çalışıldı (Onaylı)",
        visitedOnly: "Yalnızca ziyaret edildi — bitince çalışmayı onaylayın",
        legacyHint: "Önceki ziyaret geçmişinden aktarıldı; tamamladıysanız çalışıldı olarak onaylayın.",
        studiedUnit: "çalışıldı",
        visitedUnit: "ziyaret"
      }
    };
    return (dict[lang] || dict.en)[key] || dict.en[key];
  }

  function buildPrereqStripHtml(chapter, viewLang) {
    const edge = CHAPTER_GRAPH[chapter.id];
    if (!edge) return "";
    const prereqs = edge.prereqs || [];
    const nexts = edge.next || [];
    if (!prereqs.length && !nexts.length) return "";

    const renderChip = (id) => {
      const ch = CHAPTERS.find((item) => item.id === id);
      if (!ch) return "";
      const meta = getChapterMeta(ch, viewLang);
      return `<button type="button" class="path-chip" data-action="jump-id" data-ch-id="${escapeHtml(
        ch.id
      )}">${escapeHtml(ch.id)} · ${escapeHtml(meta.title)}</button>`;
    };

    const curMeta = getChapterMeta(chapter, viewLang);
    const arrow = viewLang === "fa" ? "←" : "→";
    const parts = [];
    if (prereqs.length) {
      parts.push(prereqs.map(renderChip).filter(Boolean).join(" "));
      parts.push(`<span class="path-arrow" aria-hidden="true">${arrow}</span>`);
    }
    parts.push(
      `<span class="path-chip is-current">${escapeHtml(chapter.id)} · ${escapeHtml(curMeta.title)}</span>`
    );
    if (nexts.length) {
      parts.push(`<span class="path-arrow" aria-hidden="true">${arrow}</span>`);
      parts.push(nexts.map(renderChip).filter(Boolean).join(" "));
    }

    return `<div class="prereq-strip">
      <div class="tag" style="margin-bottom:0">${escapeHtml(t("prereqsLbl"))}</div>
      <div class="path-chain">${parts.join("")}</div>
    </div>`;
  }

  function updateProgressUI() {
    if (!CHAPTERS.length) return;
    const studiedIds = NEURO.getStudiedChapterIds ? NEURO.getStudiedChapterIds() : NEURO.getReadChapterIds();
    const visitedIds = NEURO.getVisitedChapterIds ? NEURO.getVisitedChapterIds() : [];
    const studiedCount = CHAPTERS.filter((c) => studiedIds.includes(c.id)).length;
    const visitedCount = CHAPTERS.filter((c) => visitedIds.includes(c.id)).length;
    const pct = Math.round((studiedCount / CHAPTERS.length) * 100);

    if (progressTextEl) {
      progressTextEl.textContent = `${t("progressLabel")} ${studiedCount}/${CHAPTERS.length} ${studyUiText("studiedUnit")} · ${visitedCount} ${studyUiText("visitedUnit")}`;
    }
    if (progressFillEl) {
      progressFillEl.style.width = `${pct}%`;
    }
    if (chapterNav) {
      chapterNav.querySelectorAll(".chapter-btn").forEach((btn) => {
        const ch = CHAPTERS[+btn.dataset.i];
        if (!ch) return;
        btn.classList.toggle("is-read", studiedIds.includes(ch.id));
        btn.classList.toggle("is-visited", !studiedIds.includes(ch.id) && visitedIds.includes(ch.id));
      });
    }
  }

  function updateChapterToggleBtn() {
    if (!toggleChaptersBtn || !chapterNav) return;
    chapterNav.classList.toggle("collapsed-mobile", !chaptersOpenMobile);
    toggleChaptersBtn.textContent = chaptersOpenMobile
      ? t("chaptersToggleHide")
      : t("chaptersToggleShow");
    toggleChaptersBtn.setAttribute("aria-expanded", chaptersOpenMobile ? "true" : "false");
  }

  if (toggleChaptersBtn) {
    toggleChaptersBtn.addEventListener("click", () => {
      chaptersOpenMobile = !chaptersOpenMobile;
      updateChapterToggleBtn();
    });
  }

  function answerForQuestion(chapter, question, qIndex = -1) {
    if (Array.isArray(chapter.qa) && qIndex >= 0 && chapter.qa[qIndex] && chapter.qa[qIndex][1]) {
      return String(chapter.qa[qIndex][1]);
    }
    const stop = new Set([
      "what", "which", "when", "where", "why", "how", "does", "are", "is", "do",
      "the", "and", "for", "from", "with", "into", "about", "name", "give", "one",
      "two", "three", "between", "main", "primary", "role", "define", "explain"
    ]);
    const kws = (String(question || "").toLowerCase().match(/[a-z0-9-]+/g) || []).filter(
      (w) => w.length > 2 && !stop.has(w)
    );

    const candidates = [];
    const pushSentences = (text, heading = "", baseBonus = 0) => {
      const parts = String(text || "").split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
      parts.forEach((sent) => {
        const hay = `${heading} ${sent}`.toLowerCase();
        let score = baseBonus;
        kws.forEach((w) => {
          if (sent.toLowerCase().includes(w)) score += 3;
          else if (hay.includes(w)) score += 1;
        });
        candidates.push({ sent, score });
      });
    };

    (chapter.sections || []).forEach((s) => pushSentences(s[1], s[0], 0));
    pushSentences(chapter.takeaway, "key", 1);
    pushSentences(chapter.intro, "intro", 0);

    candidates.sort((a, b) => b.score - a.score);
    if (!candidates.length || candidates[0].score <= 1) {
      return String(chapter.takeaway || chapter.intro || "");
    }
    const best = [candidates[0].sent];
    if (candidates[1] && candidates[1].score >= 3 && best[0].length < 180) {
      best.push(candidates[1].sent);
    }
    return best.join(" ");
  }

  function formatTranslatedChapter(raw) {
    return escapeHtml(raw)
      .split(/\n{2,}/)
      .map((block) => {
        const trimmed = block.trim();
        if (!trimmed) return "";
        if (/^#{2,3}\s+/.test(trimmed)) {
          return `<h3>${trimmed
            .replace(/^#{2,3}\s+/, "")
            .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")}</h3>`;
        }
        return `<p>${trimmed
          .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
          .replace(/\n/g, "<br>")}</p>`;
      })
      .join("");
  }

  function renderEnglishChapterBody(c, labels) {
    return `<p style="margin:14px 0">${escapeHtml(c.intro)}</p>${(c.sections || [])
      .map((s) => `<h3>${escapeHtml(s[0])}</h3><p>${escapeHtml(s[1])}</p>`)
      .join("")}<div class="callout"><strong>${escapeHtml(
      labels.keyConceptLbl
    )}</strong> ${escapeHtml(c.takeaway)}</div><div class="callout"><strong>${escapeHtml(
      labels.distinctionLbl
    )}</strong> ${escapeHtml(c.misconception)}</div><h3>${escapeHtml(
      labels.reviewLbl
    )}</h3>${(c.questions || [])
      .map(
        (q, j) =>
          `<details class="qa"><summary>${String(j + 1).padStart(2, "0")} · ${escapeHtml(
            q
          )}</summary><p>${escapeHtml(answerForQuestion(c, q, j))}</p></details>`
      )
      .join("")}`;
  }

  function renderStaticLocalizedChapterBody(loc, labels) {
    return `<p style="margin:14px 0">${escapeHtml(loc.intro)}</p>${(loc.sections || [])
      .map((s) => `<h3>${escapeHtml(s[0])}</h3><p>${escapeHtml(s[1])}</p>`)
      .join("")}<div class="callout"><strong>${escapeHtml(
      labels.keyConceptLbl
    )}</strong> ${escapeHtml(loc.takeaway)}</div><div class="callout"><strong>${escapeHtml(
      labels.distinctionLbl
    )}</strong> ${escapeHtml(loc.misconception)}</div><h3>${escapeHtml(
      labels.reviewLbl
    )}</h3>${(loc.qa || [])
      .map(
        (pair, j) =>
          `<details class="qa"><summary>${String(j + 1).padStart(2, "0")} · ${escapeHtml(
            pair[0]
          )}</summary><p>${escapeHtml(pair[1])}</p></details>`
      )
      .join("")}`;
  }

  async function ensureChapterTranslation(i, targetLang) {
    const c = CHAPTERS[i];
    if (!c || targetLang === "en" || getStaticChapterBody(c.id, targetLang)) return;
    const cacheKey = chCacheKey(c.id, targetLang);
    if (NEURO.safeGet(cacheKey) || translatingChapters.has(cacheKey)) return;

    translatingChapters.add(cacheKey);
    chapterAutoError = "";
    if (!invalidRouteActive && activeChapterIdx === i && chapterDisplayLang === targetLang) {
      renderChapter(i, false);
    }

    const sourceText = [
      `Title: ${c.title}`,
      `Subtitle: ${c.subtitle}`,
      `Intro: ${c.intro}`,
      ...(c.sections || []).map((s) => `## ${s[0]}\n${s[1]}`),
      `Key Concept: ${c.takeaway}`,
      `Important Distinction: ${c.misconception}`,
      `Review Questions:\n` +
        (c.questions || []).map((q, j) => `${j + 1}. ${q} -> ${answerForQuestion(c, q, j)}`).join("\n")
    ].join("\n\n");

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: sourceText, lang: targetLang, mode: "translate" })
      });
      const data = await res.json();
      if (!res.ok || !(data.answer || data.reply)) throw new Error(data.error || "Translation failed");
      NEURO.safeSet(cacheKey, data.answer || data.reply);
      chapterAutoError = "";
    } catch {
      chapterAutoError = t("autoTrErr");
    } finally {
      translatingChapters.delete(cacheKey);
      if (!invalidRouteActive && activeChapterIdx === i && chapterDisplayLang === targetLang) {
        renderChapter(i, false);
      }
    }
  }

  function showInvalidChapterNotice(rawChapter = "") {
    if (!chapterContent) return;
    invalidRouteActive = true;
    const safeParam = rawChapter ? ` (${escapeHtml(rawChapter)})` : "";
    if (chapterNav) {
      chapterNav.querySelectorAll(".chapter-btn").forEach((b) => b.classList.remove("active"));
    }
    chapterContent.innerHTML = `<div class="callout" role="alert">
      <div class="tag">${escapeHtml(t("chapterWord"))} · 01–23</div>
      <h2>${escapeHtml(t("invalidChapterTitle"))}</h2>
      <p class="muted" style="margin:8px 0 14px">${escapeHtml(t("invalidChapterDesc"))}${safeParam}</p>
      <button type="button" class="btn-primary" data-action="jump-id" data-ch-id="01">${escapeHtml(
        t("invalidChapterBtn")
      )}</button>
    </div>`;
    if (typeof NEURO.syncDocumentTitle === "function") {
      NEURO.syncDocumentTitle(t("invalidChapterTitle"));
    }
  }

  function renderChapter(i, triggerAuto = true, userInitiated = false) {
    const c = CHAPTERS[i];
    if (!c || !chapterContent) return;

    // PERF: Mark that a chapter has been rendered at least once. This is
    // consulted by initAtlas() to avoid resetting to chapter 0 if a deep
    // link (openChapterById) already rendered a specific chapter.
    initialChapterRendered = true;

    invalidRouteActive = false;
    activeChapterIdx = i;
    if (NEURO.getActiveView() === "atlas") {
      if (NEURO.markChapterVisited) NEURO.markChapterVisited(c.id);
      updateProgressUI();
      if (userInitiated && typeof NEURO.onChapterHashSync === "function") {
        NEURO.onChapterHashSync(c.id);
      }
    }

    const studiedIds = NEURO.getStudiedChapterIds ? NEURO.getStudiedChapterIds() : [];
    const legacyIds = NEURO.getLegacyMigratedChapterIds ? NEURO.getLegacyMigratedChapterIds() : [];
    const isStudied = studiedIds.includes(c.id);
    const isLegacy = !isStudied && legacyIds.includes(c.id);

    const viewLang = chapterDisplayLang;
    const viewDict = I18N[viewLang] || I18N.en;
    const meta = getChapterMeta(c, viewLang);

    if (NEURO.getActiveView() === "atlas" && typeof NEURO.syncDocumentTitle === "function") {
      NEURO.syncDocumentTitle(`${c.id} · ${meta.title}`);
    }

    const staticBody = viewLang !== "en" ? getStaticChapterBody(c.id, viewLang) : null;
    const cacheKey = chCacheKey(c.id, viewLang);
    const cached = viewLang !== "en" && !staticBody ? NEURO.safeGet(cacheKey) : null;
    const isTranslating = viewLang !== "en" && !staticBody && translatingChapters.has(cacheKey);

    if (
      triggerAuto &&
      viewLang !== "en" &&
      !staticBody &&
      !cached &&
      !isTranslating &&
      NEURO.getActiveView() === "atlas"
    ) {
      ensureChapterTranslation(i, viewLang);
    }

    const langDir = viewLang === "fa" ? "rtl" : "ltr";
    const langBar = `<div class="article-lang-bar">
      <span class="article-lang-label">${escapeHtml(t("articleLangLabel"))}</span>
      <div class="article-lang-pills">
        <button type="button" class="article-lang-btn ${viewLang === "en" ? "active" : ""}" data-action="set-lang" data-lang="en">EN</button>
        <button type="button" lang="fa" class="article-lang-btn ${viewLang === "fa" ? "active" : ""}" data-action="set-lang" data-lang="fa">فا</button>
        <button type="button" class="article-lang-btn ${viewLang === "tr" ? "active" : ""}" data-action="set-lang" data-lang="tr">TR</button>
        ${
          viewLang !== "en"
            ? `<button type="button" class="article-lang-btn ${
                chapterCompareOriginal ? "active" : ""
              }" data-action="toggle-compare">${escapeHtml(
                chapterCompareOriginal ? t("hideCompareBtn") : t("sideCompareBtn")
              )}</button>`
            : ""
        }
        ${
          viewLang !== "en" && !staticBody && !isTranslating
            ? `<button type="button" class="article-lang-btn" data-action="retranslate">${escapeHtml(
                t("retranslateBtn")
              )}</button>`
            : ""
        }
      </div>
    </div>`;

    const prereqStrip = buildPrereqStripHtml(c, viewLang);

    const studyBanner = `<div class="callout" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin:10px 0">
      <span class="muted" style="font-size:0.84rem">${escapeHtml(
        isStudied ? studyUiText("studiedDone") : isLegacy ? studyUiText("legacyHint") : studyUiText("visitedOnly")
      )}</span>
      <button type="button" class="${isStudied ? "btn-ghost" : "btn-primary"}" data-action="toggle-studied" aria-pressed="${
        isStudied ? "true" : "false"
      }">${escapeHtml(isStudied ? studyUiText("studiedDone") : studyUiText("markStudied"))}</button>
    </div>`;

    let statusBanner = "";
    if (isTranslating) {
      const waitMsg = viewDict.translatingMsg || t("translatingMsg");
      statusBanner = `<div class="callout">${escapeHtml(waitMsg)}</div>`;
    } else if (viewLang !== "en" && !staticBody && !cached && chapterAutoError) {
      statusBanner = `<div class="callout muted">${escapeHtml(chapterAutoError)}</div>`;
    }

    let bodyHtml = "";
    if (staticBody) {
      bodyHtml = `<div class="translated-chapter-body" dir="${langDir}">${renderStaticLocalizedChapterBody(
        staticBody,
        viewDict
      )}</div>`;
      if (chapterCompareOriginal) {
        bodyHtml += `<div class="article-compare-box" dir="ltr"><div class="tag">${escapeHtml(
          t("compareOriginalTag")
        )}</div><h3 style="margin-top:4px">${escapeHtml(c.title)}</h3>${renderEnglishChapterBody(
          c,
          I18N.en
        )}</div>`;
      }
    } else if (viewLang !== "en" && cached) {
      bodyHtml = `<div class="translated-chapter-body" dir="${langDir}">${formatTranslatedChapter(
        cached
      )}</div>`;
      if (chapterCompareOriginal) {
        bodyHtml += `<div class="article-compare-box" dir="ltr"><div class="tag">${escapeHtml(
          t("compareOriginalTag")
        )}</div><h3 style="margin-top:4px">${escapeHtml(c.title)}</h3>${renderEnglishChapterBody(
          c,
          I18N.en
        )}</div>`;
      }
    } else {
      bodyHtml = `<div dir="ltr">${renderEnglishChapterBody(
        c,
        viewLang === "en" ? I18N.en : viewDict
      )}</div>`;
    }

    chapterContent.innerHTML = `<div class="tag">${escapeHtml(meta.category)} · ${escapeHtml(
      t("chapterWord")
    )} ${escapeHtml(c.id)}</div><h2 dir="${langDir}">${escapeHtml(
      meta.title
    )}</h2><p class="muted" dir="${langDir}">${escapeHtml(
      meta.subtitle
    )}</p>${langBar}${prereqStrip}${studyBanner}${statusBanner}${bodyHtml}<p class="muted" style="margin-top:16px">${escapeHtml(
      t("refsLbl")
    )} ${sourceNamesHtml(c.sources)}</p><div class="chapter-actions-row">
      <button type="button" class="${isStudied ? "btn-ghost" : "btn-primary"}" data-action="toggle-studied" aria-pressed="${
        isStudied ? "true" : "false"
      }">${escapeHtml(isStudied ? studyUiText("studiedDone") : studyUiText("markStudied"))}</button>
      <button type="button" class="btn-primary" data-action="ask-ai">${escapeHtml(
        t("askAboutChapterBtn")
      )}</button>
      <button type="button" class="btn-ghost" data-action="solve-research">${escapeHtml(
        t("solveInvestigateBtn")
      )}</button>
      <button type="button" class="btn-ghost" data-action="chapter-quiz">${escapeHtml(
        t("quizGenerateBtn")
      )}</button>
      <button type="button" class="btn-ghost" data-action="save-note">${escapeHtml(
        t("saveWorkBtn")
      )}</button>
      ${
        i > 0
          ? `<button type="button" class="btn-ghost" data-action="goto-chapter" data-idx="${
              i - 1
            }">${escapeHtml(t("prevBtn"))}</button>`
          : ""
      }
      ${
        i < CHAPTERS.length - 1
          ? `<button type="button" class="btn-ghost" data-action="goto-chapter" data-idx="${
              i + 1
            }">${escapeHtml(t("nextBtn"))}</button>`
          : ""
      }
    </div>`;

    if (chapterNav) {
      chapterNav
        .querySelectorAll(".chapter-btn")
        .forEach((b, j) => b.classList.toggle("active", j === i));
    }
  }

  if (chapterContent) {
    chapterContent.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const action = btn.dataset.action;

      if (action === "jump-id") {
        const targetId = btn.dataset.chId;
        if (targetId) {
          openChapterById(targetId, true);
          chapterContent.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "start" });
        }
        return;
      }

      const c = CHAPTERS[activeChapterIdx];
      if (!c) return;

      if (action === "solve-research") {
        const meta = getChapterMeta(c, NEURO.getLang());
        const rdTopic = document.getElementById("rdTopic");
        const pmQuery = document.getElementById("pubmedQuery");
        if (rdTopic) rdTopic.value = `${meta.title} (${(c.key || []).slice(0, 3).join(", ")})`;
        if (pmQuery) pmQuery.value = `${c.title} ${(c.key || [])[0] || ""}`.trim();
        NEURO.switchView("research", true, { sub: "discover" });
      } else if (action === "toggle-studied") {
        const studied = (NEURO.getStudiedChapterIds ? NEURO.getStudiedChapterIds() : []).includes(c.id);
        if (studied && NEURO.unmarkChapterStudied) {
          NEURO.unmarkChapterStudied(c.id);
        } else if (NEURO.markChapterStudied) {
          NEURO.markChapterStudied(c.id);
        }
        updateProgressUI();
        renderChapter(activeChapterIdx, false, false);
      } else if (action === "set-lang") {
        const targetLang = btn.dataset.lang;
        chapterDisplayLang = targetLang;
        chapterCompareOriginal = false;
        chapterAutoError = "";
        renderChapter(activeChapterIdx, true, false);
        if (targetLang !== "en") ensureChapterTranslation(activeChapterIdx, targetLang);
      } else if (action === "toggle-compare") {
        chapterCompareOriginal = !chapterCompareOriginal;
        renderChapter(activeChapterIdx, false, false);
      } else if (action === "retranslate") {
        if (chapterDisplayLang !== "en") {
          NEURO.safeRemove(chCacheKey(c.id, chapterDisplayLang));
          ensureChapterTranslation(activeChapterIdx, chapterDisplayLang);
        }
      } else if (action === "save-note") {
        const meta = getChapterMeta(c, chapterDisplayLang);
        const staticBody = chapterDisplayLang !== "en" ? getStaticChapterBody(c.id, chapterDisplayLang) : null;
        const cached = chapterDisplayLang !== "en" ? NEURO.safeGet(chCacheKey(c.id, chapterDisplayLang)) : null;
        const body = staticBody
          ? `${staticBody.intro}\n\n${t("keyConceptLbl")} ${staticBody.takeaway}`
          : cached
          ? cached.slice(0, 1200)
          : `${c.intro}\n\n${t("keyConceptLbl")} ${c.takeaway}`;
        NEURO.addNote(meta.title, body);
        showToast(t("savedAlert"));
      } else if (action === "ask-ai") {
        const meta = getChapterMeta(c, chapterDisplayLang);
        const summary = [
          `Chapter ${c.id}: ${c.title} (${meta.title})`,
          `Intro: ${c.intro}`,
          `Key Concept: ${c.takeaway}`,
          `Important Distinction: ${c.misconception}`
        ].join("\n");
        const chatMod = NEURO.getModule("chat");
        if (chatMod.askAboutChapter) {
          chatMod.askAboutChapter({ title: meta.title, summary });
        }
      } else if (action === "chapter-quiz") {
        NEURO.switchView("learn");
        NEURO.switchSubTab("learn", "flashquiz");
        const learnMod = NEURO.getModule("learn");
        if (learnMod.startChapterQuiz) {
          learnMod.startChapterQuiz(c.id);
        }
      } else if (action === "goto-chapter") {
        const nextIdx = +btn.dataset.idx;
        chapterCompareOriginal = false;
        chapterAutoError = "";
        renderChapter(nextIdx, true, true);
        chapterContent.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "start" });
      }
    });
  }

  function initAtlas(keepActive = false) {
    if (!chapterNav) return;
    if (!CHAPTERS.length) {
      chapterNav.innerHTML = "<p class='muted'>Atlas data missing.</p>";
      return;
    }

    const lang = NEURO.getLang();
    const tr = TRANS[lang] || null;
    const cats = [...new Set(CHAPTERS.map((c) => c.category))];

    chapterNav.innerHTML = cats
      .map(
        (cat) =>
          `<div class="chapter-group"><div class="tag" style="margin-top:10px">${escapeHtml(
            (tr && tr.categories && tr.categories[cat]) || cat
          )}</div>${CHAPTERS.map((c, i) =>
            c.category === cat
              ? `<button type="button" class="chapter-btn" data-i="${i}"><span>${escapeHtml(
                  c.id
                )} · ${escapeHtml(getChapterMeta(c, lang).title)}</span></button>`
              : ""
          ).join("")}</div>`
      )
      .join("");

    chapterNav.querySelectorAll(".chapter-btn").forEach((b) => {
      b.addEventListener("click", () => {
        chapterDisplayLang = NEURO.getLang();
        chapterCompareOriginal = false;
        chapterAutoError = "";
        renderChapter(+b.dataset.i, true, true);
        if (window.innerWidth <= 1024) {
          chaptersOpenMobile = false;
          updateChapterToggleBtn();
        }
      });
    });

    if (chapterFilterCount) chapterFilterCount.textContent = String(CHAPTERS.length);
    if (chapterFilter) {
      chapterFilter.oninput = () => {
        const q = chapterFilter.value.trim().toLowerCase();
        let shown = 0;
        chapterNav.querySelectorAll(".chapter-group").forEach((g) => {
          let any = false;
          g.querySelectorAll(".chapter-btn").forEach((b) => {
            const c = CHAPTERS[+b.dataset.i];
            const m = getChapterMeta(c, NEURO.getLang());
            const ok =
              !q ||
              [c.title, m.title, c.category, m.category, c.intro, ...(c.key || [])]
                .join(" ")
                .toLowerCase()
                .includes(q);
            b.classList.toggle("chapter-hidden", !ok);
            if (ok) {
              any = true;
              shown++;
            }
          });
          g.classList.toggle("chapter-hidden", !any);
        });
        if (chapterFilterCount) chapterFilterCount.textContent = `${shown} / ${CHAPTERS.length}`;
      };
    }

    updateChapterToggleBtn();
    updateProgressUI();

    if (!keepActive) {
      const pending = NEURO.pendingAtlasRoute;
      NEURO.pendingAtlasRoute = null;
      if (pending && pending.invalidChapter) {
        showInvalidChapterNotice(pending.rawChapter || "");
        return;
      }
      if (pending && pending.chapterId) {
        const targetIdx = CHAPTERS.findIndex((c) => c.id === pending.chapterId);
        if (targetIdx >= 0) {
          activeChapterIdx = targetIdx;
          renderChapter(targetIdx, true, false);
          return;
        }
      }
    }

    if (invalidRouteActive) {
      showInvalidChapterNotice();
      return;
    }

    // PERF: Only auto-render a chapter body when it's actually going to be
    // seen. Three cases skip the initial render:
    //   • keepActive=true (e.g. onLanguageChange): re-render current chapter.
    //   • initialChapterRendered=true: a deep link already rendered one.
    //   • active view is "atlas": user landed on #atlas, render now.
    // Otherwise (user is on home view), onViewChange will render the first
    // chapter when they navigate to the atlas. This saves ~15ms of main
    // thread work on the critical path of the home page.
    if (keepActive || initialChapterRendered || NEURO.getActiveView() === "atlas") {
      renderChapter(keepActive ? activeChapterIdx : activeChapterIdx, true, false);
    }
  }

  function openChapter(idx, userInitiated = false) {
    if (!Number.isInteger(idx) || idx < 0 || idx >= CHAPTERS.length) return;
    chapterDisplayLang = NEURO.getLang();
    chapterCompareOriginal = false;
    chapterAutoError = "";
    renderChapter(idx, true, userInitiated);
  }

  function openChapterById(chapterId, userInitiated = false) {
    const cleanId = String(chapterId || "").trim().padStart(2, "0");
    const idx = CHAPTERS.findIndex((c) => c.id === cleanId);
    if (idx >= 0) openChapter(idx, userInitiated);
  }

  NEURO.registerModule("atlas", {
    openChapter,
    openChapterById,
    showInvalidChapterNotice,
    getActiveChapterId: () =>
      invalidRouteActive ? null : CHAPTERS[activeChapterIdx] ? CHAPTERS[activeChapterIdx].id : "01",
    onProgressChange: updateProgressUI,
    onLanguageChange: () => {
      chapterDisplayLang = NEURO.getLang();
      chapterCompareOriginal = false;
      chapterAutoError = "";
      initAtlas(true);
    },
    onViewChange: (viewName) => {
      if (viewName === "atlas") {
        if (invalidRouteActive) {
          showInvalidChapterNotice();
          return;
        }
        if (chapterDisplayLang !== NEURO.getLang()) {
          chapterDisplayLang = NEURO.getLang();
          chapterCompareOriginal = false;
        }
        renderChapter(activeChapterIdx, true, false);
      }
    }
  });

  // PERF: Defer the initial atlas sidebar + chapter render until after the
  // browser has had a chance to paint. On the home view, this avoids
  // building ~23 chapter buttons and a full chapter body (sections, Q&A,
  // references) synchronously before first paint. Any earlier call to
  // openChapterById (from the URL hash or a deep link handled by ui.js)
  // sets initialChapterRendered=true so the deferred initAtlas preserves
  // the user's target chapter instead of resetting to chapter 0.
  //
  // Non-browser environments (e.g. Node `--check` syntax pass) fall through
  // to running synchronously; chapterNav is null there, so nothing happens.
  (function deferInitialAtlasRender() {
    let ran = false;
    const run = () => {
      if (ran) return;
      ran = true;
      if (!chapterNav) return;
      initAtlas(false);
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