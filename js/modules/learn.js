/* ==========================================================================
   NEUROATLAS — Learning Lab (Diagnostic Multi-Step Path & Prerequisites,
   AI Chapter Quiz, Flashcards, Concept Map, Glossary, Local Notes & PDF Cert)
   ========================================================================== */

(function () {
  "use strict";

  const NEURO = window.NEURO;
  const {
    DATA,
    TRANS,
    escapeHtml,
    t,
    getChapterMeta,
    showToast,
    dismissToast
  } = NEURO;

  const CHAPTERS = DATA.CHAPTERS || [];
  const MAP = DATA.MAP || [];
  const GLOSSARY = DATA.GLOSSARY || [];
  const FLASH = DATA.FLASH || [];
  const QUIZ = DATA.QUIZ || [];

  const WEAK_KEY = "na_weak_topics";
  const DIAG_TOAST_ID = "diagnostic-error";
  const QUIZ_TOAST_ID = "quiz-error";
  const QUIZ_GEN_TOAST_ID = "quiz-gen-error";
  const NOTES_TOAST_ID = "notes-error";

  function clearFormToast(id) {
    if (typeof dismissToast === "function") {
      dismissToast(id);
    }
  }

  const REGION_KEYWORD_MAP = [
    { id: "hippocampus", re: /hippocamp|هیپوکامپ|hipokampus/i },
    { id: "amygdala", re: /amygdal|آمیگدال|amigdala/i },
    { id: "occipital", re: /occipital|visual\s*cortex|بینایی|پس‌سری|پس سری|oksipital|görme/i },
    { id: "cerebellum", re: /cerebell|purkinje|مخچه|beyincik|serebellum/i },
    { id: "brainstem", re: /brainstem|ساقه مغز|beyin sapı/i },
    { id: "medulla", re: /medulla|بصل‌النخاع|بصل النخاع/i },
    { id: "pons", re: /\bpons\b|پل مغزی/i },
    { id: "midbrain", re: /midbrain|مغز میانی|orta beyin/i },
    { id: "thalamus", re: /\bthalam|تالاموس|talamus/i },
    { id: "hypothalamus", re: /hypothalam|suprachiasmatic|هیپوتالاموس|hipotalamus/i },
    { id: "frontal", re: /\bfrontal|prefrontal|motor\s*cortex|پیشانی|پیش‌پیشانی/i },
    { id: "parietal", re: /parietal|somatosensory|آهیانه/i },
    { id: "temporal", re: /temporal|auditory|گیجگاهی/i },
    { id: "corpus_callosum", re: /callosum|جسم پینه‌ای|korpus kallozum/i },
    { id: "basal_ganglia", re: /basal\s*ganglia|striatum|caudate|putamen|عقده‌های قاعده‌ای|bazal gangliyon/i },
    { id: "cingulate", re: /cingulate|سینگولیت|singulat/i },
    { id: "insula", re: /insula|اینسولا/i }
  ];

  const CHAPTER_REGION_MAP = {
    "06": "frontal",
    "07": "parietal",
    "08": "thalamus",
    "09": "basal_ganglia",
    "10": "hippocampus",
    "11": "cerebellum",
    "12": "brainstem",
    "16": "occipital",
    "17": "frontal",
    "18": "frontal",
    "19": "hypothalamus"
  };

  const DIAGNOSTIC_BANK = {
    en: [
      { q: "Which two organs form the central nervous system (CNS)?", opts: ["Brain and spinal cord", "Heart and lungs", "Cranial nerves only", "Skeletal muscles"], ans: 0, ch: "01" },
      { q: "Which ion influx typically drives rapid depolarization during an action potential?", opts: ["Sodium (Na+)", "Chloride (Cl-)", "Iron (Fe2+)", "Bicarbonate"], ans: 0, ch: "03" },
      { q: "Which medial temporal structure helps organize new declarative memories?", opts: ["Hippocampus", "Medulla", "Pons", "Optic chiasm"], ans: 0, ch: "10" },
      { q: "Which lobe contains primary visual cortex?", opts: ["Occipital lobe", "Frontal lobe", "Temporal lobe", "Insula"], ans: 0, ch: "16" },
      { q: "What does fMRI BOLD signal measure indirectly?", opts: ["Blood oxygenation changes", "Single-neuron spikes directly", "Skull thickness", "CSF pressure"], ans: 0, ch: "21" }
    ],
    fa: [
      { q: "کدام دو بخش دستگاه عصبی مرکزی (CNS) را می‌سازند؟", opts: ["مغز و نخاع", "قلب و ریه", "فقط اعصاب محیطی", "عضلات اسکلتی"], ans: 0, ch: "01" },
      { q: "ورود کدام یون معمولاً دپولاریزاسیون سریع پتانسیل عمل را ایجاد می‌کند؟", opts: ["سدیم (+Na)", "کلر (-Cl)", "آهن", "منیزیم"], ans: 0, ch: "03" },
      { q: "کدام ساختار در لوب گیجگاهی میانی برای سازماندهی حافظه‌های جدید حیاتی است؟", opts: ["هیپوکامپ", "بصل‌النخاع", "پل مغزی", "کیاسمای بینایی"], ans: 0, ch: "10" },
      { q: "قشر بینایی اولیه در کدام لوب مغز قرار دارد؟", opts: ["لوب پس‌سری (Occipital)", "لوب پیشانی", "لوب گیجگاهی", "اینسولا"], ans: 0, ch: "16" },
      { q: "سیگنال BOLD در fMRI به‌طور غیرمستقیم چه چیزی را می‌سنجد؟", opts: ["تغییرات اکسیژن خون", "شلیک مستقیم تک‌نورون", "ضخامت جمجمه", "فشار مایع نخاعی"], ans: 0, ch: "21" }
    ],
    tr: [
      { q: "Merkezi sinir sistemini (MSS) hangi iki yapı oluşturur?", opts: ["Beyin ve omurilik", "Kalp ve akciğer", "Sadece periferik sinirler", "İskelet kasları"], ans: 0, ch: "01" },
      { q: "Aksiyon potansiyelinde hızlı depolarizasyonu genellikle hangi iyon girişi başlatır?", opts: ["Sodyum (Na+)", "Klorür (Cl-)", "Demir", "Magnezyum"], ans: 0, ch: "03" },
      { q: "Yeni bildirimsel bellekleri düzenlemede hangi mediyal temporal yapı kritiktir?", opts: ["Hipokampus", "Medulla", "Pons", "Optik kiazma"], ans: 0, ch: "10" },
      { q: "Birincil görme korteksi hangi beyin lobundadır?", opts: ["Oksipital lob", "Frontal lob", "Temporal lob", "İnsula"], ans: 0, ch: "16" },
      { q: "fMRI'daki BOLD sinyali dolaylı olarak neyi ölçer?", opts: ["Kan oksijenlenme değişimlerini", "Tek nöron ateşlemesini doğrudan", "Kafatası kalınlığını", "BOS basıncını"], ans: 0, ch: "21" }
    ]
  };

  const diagStartBtn = document.getElementById("diagStartBtn");
  const diagBodyEl = document.getElementById("diagBody");
  const diagSubmitBtn = document.getElementById("diagSubmitBtn");
  const diagResultEl = document.getElementById("diagResult");

  const mapGridEl = document.getElementById("mapGrid");
  const mapDetailEl = document.getElementById("mapDetail");
  const glossaryFilterEl = document.getElementById("glossaryFilter");
  const glossaryCountEl = document.getElementById("glossaryCount");
  const glossaryListEl = document.getElementById("glossaryList");

  const flashQEl = document.getElementById("flashQ");
  const flashAEl = document.getElementById("flashA");
  const flipCardBtn = document.getElementById("flipCard");
  const nextCardBtn = document.getElementById("nextCard");
  const explainCardBtn = document.getElementById("explainCardBtn");

  const quizChapterSel = document.getElementById("quizChapterSelect");
  const quizDiffSel = document.getElementById("quizDifficultySelect");
  const quizCountSel = document.getElementById("quizCountSelect");
  const generateQuizBtn = document.getElementById("generateQuizBtn");
  const quizStatusNoteEl = document.getElementById("quizStatusNote");
  const quizAreaEl = document.getElementById("quizArea");
  const gradeQuizBtn = document.getElementById("gradeQuiz");
  const quizScoreEl = document.getElementById("quizScore");

  const noteTitleEl = document.getElementById("noteTitle");
  const noteBodyEl = document.getElementById("noteBody");
  const saveNoteBtn = document.getElementById("saveNote");
  const exportNotesBtn = document.getElementById("exportNotes");
  const notesListEl = document.getElementById("notesList");

  const certNameInput = document.getElementById("certNameInput");
  const certGenerateBtn = document.getElementById("certGenerateBtn");

  let flashIdx = 0;
  let flashShown = false;
  let lastWeakItems = [];
  let activeQuizQuestions = null;
  let activeQuizChapterId = "general";
  let diagOpen = false;
  // PERF: Tracks whether the initial heavy render (populate select, map,
  // glossary, flashcards, quiz fallback, notes) has run. Used so the module
  // can be deferred off the critical path and only build its (hidden) UI
  // after first paint, while still being guaranteed to be ready before any
  // user-facing function executes.
  let initialRenderDone = false;

  function labelShowOnBrain() {
    const lang = NEURO.getLang();
    const custom = t("showOnBrainBtn");
    if (custom && custom !== "showOnBrainBtn") return custom;
    if (lang === "fa") return "نشانم بده در مغز";
    if (lang === "tr") return "3B Beyinde Göster";
    return "Show me on the brain";
  }

  function diagPromptItemText(lang) {
    if (lang === "fa") return "لطفاً به این سؤال پاسخ دهید.";
    if (lang === "tr") return "Lütfen bu soruyu yanıtlayın.";
    return "Please answer this question before submitting.";
  }

  function diagIncompleteText(lang, count) {
    if (lang === "fa") {
      return `ارزیابی ناقص است: ${count} سؤال هنوز بی‌پاسخ مانده است. لطفاً به همه ۵ سؤال پاسخ دهید.`;
    }
    if (lang === "tr") {
      return `Değerlendirme eksik: ${count} soru henüz yanıtlanmadı. Lütfen 5 sorunun tümünü yanıtlayın.`;
    }
    return `Incomplete check: ${count} of 5 question(s) still unanswered. Please answer all 5 questions.`;
  }

  function quizIncompleteText(lang, count) {
    if (lang === "fa") {
      return `تلاش ناقص: ${count} سؤال هنوز بی‌پاسخ است. برای ثبت تکمیل آزمون، لطفاً به همه سؤال‌ها پاسخ دهید.`;
    }
    if (lang === "tr") {
      return `Eksik deneme: ${count} soru henüz yanıtlanmadı. Testin tamamlanması için tüm soruları yanıtlayın.`;
    }
    return `Incomplete attempt: ${count} question(s) still unanswered. Answer all questions to complete the quiz.`;
  }

  function detectQuestionRegion(questionText, explanationText, chapterId) {
    const combined = `${questionText || ""} ${explanationText || ""}`;
    for (const rule of REGION_KEYWORD_MAP) {
      if (rule.re.test(combined)) return rule.id;
    }
    if (chapterId && CHAPTER_REGION_MAP[chapterId]) {
      return CHAPTER_REGION_MAP[chapterId];
    }
    return null;
  }

  function getRequestedQuizCount() {
    const raw = quizCountSel ? Number(quizCountSel.value) : 5;
    if (!Number.isFinite(raw) || raw < 1) return 5;
    return Math.min(10, Math.floor(raw));
  }

  function buildLearningSequenceHtml(centerChId) {
    const graph = NEURO.CHAPTER_GRAPH || {};
    const edge = graph[centerChId] || { prereqs: [], next: [] };
    const lang = NEURO.getLang();
    const arrow = lang === "fa" ? "←" : "→";

    const chipFor = (id, isCurrent = false) => {
      const ch = CHAPTERS.find((c) => c.id === id);
      if (!ch) return "";
      const meta = getChapterMeta(ch, lang);
      return `<button type="button" class="path-chip ${
        isCurrent ? "is-current" : ""
      }" data-diag-open="${escapeHtml(ch.id)}">${escapeHtml(ch.id)} · ${escapeHtml(
        meta.title
      )}</button>`;
    };

    const parts = [];
    if (edge.prereqs && edge.prereqs.length) {
      parts.push(edge.prereqs.map((id) => chipFor(id, false)).filter(Boolean).join(" "));
      parts.push(`<span class="path-arrow" aria-hidden="true">${arrow}</span>`);
    }
    parts.push(chipFor(centerChId, true));
    if (edge.next && edge.next.length) {
      parts.push(`<span class="path-arrow" aria-hidden="true">${arrow}</span>`);
      parts.push(edge.next.map((id) => chipFor(id, false)).filter(Boolean).join(" "));
    }

    return `<div class="prereq-strip" style="margin:10px 0 6px">
      <div class="tag" style="margin-bottom:0">${escapeHtml(t("diagPathTitle"))}</div>
      <div class="path-chain">${parts.join("")}</div>
    </div>`;
  }

  /* ========================================================================
     1. 5-Question Diagnostic Path Recommender (Strict Completeness Guard)
     ======================================================================== */

  function renderDiagnostic() {
    if (!diagBodyEl) return;
    diagBodyEl.hidden = !diagOpen;
    if (typeof NEURO.syncFabVisibility === "function") {
      NEURO.syncFabVisibility();
    }
    if (!diagOpen) {
      clearFormToast(DIAG_TOAST_ID);
      const st = NEURO.getLearningState();
      if (st.recommendedChapterId && diagResultEl) {
        showRecommendedBanner(st.recommendedChapterId);
      }
      return;
    }

    const lang = NEURO.getLang();
    const list = DIAGNOSTIC_BANK[lang] || DIAGNOSTIC_BANK.en;
    diagBodyEl.innerHTML =
      list
        .map(
          (item, i) => `<div class="quiz-q" data-diag-index="${i}">
            <strong>${i + 1}. ${escapeHtml(item.q)}</strong>
            ${item.opts
              .map(
                (opt, j) =>
                  `<label class="quiz-option"><input type="radio" name="diag${i}" value="${j}"> <span>${escapeHtml(
                    opt
                  )}</span></label>`
              )
              .join("")}
          </div>`
        )
        .join("") +
      `<div id="diagError" class="callout hidden" role="alert" aria-live="assertive" style="border-inline-start-color:#e05a5a;margin-bottom:10px"></div>` +
      `<button type="button" id="diagSubmitBtnInner" class="btn-primary">${escapeHtml(
        t("diagSubmitBtn")
      )}</button>`;

    const innerBtn = document.getElementById("diagSubmitBtnInner");
    if (innerBtn) {
      innerBtn.addEventListener("click", evaluateDiagnostic);
    }
  }

  if (diagBodyEl) {
    diagBodyEl.addEventListener("change", (e) => {
      const input = e.target;
      if (!input || input.type !== "radio") return;
      clearFormToast(DIAG_TOAST_ID);
      const box = input.closest(".quiz-q");
      if (box) {
        box.classList.remove("is-unanswered");
        box.style.borderColor = "";
        const hint = box.querySelector(".diag-unanswered-note");
        if (hint) hint.remove();
      }
      const remaining = diagBodyEl.querySelectorAll(".quiz-q.is-unanswered").length;
      const errBox = document.getElementById("diagError");
      if (errBox) {
        if (remaining === 0) {
          errBox.classList.add("hidden");
          errBox.textContent = "";
        } else if (!errBox.classList.contains("hidden")) {
          errBox.innerHTML = `<strong style="color:#e05a5a">${escapeHtml(
            diagIncompleteText(NEURO.getLang(), remaining)
          )}</strong>`;
        }
      }
    });
  }

  function showRecommendedBanner(chId) {
    if (!diagResultEl) return;
    const chObj = CHAPTERS.find((c) => c.id === chId) || CHAPTERS[0];
    if (!chObj) return;
    const meta = getChapterMeta(chObj, NEURO.getLang());
    diagResultEl.hidden = false;
    diagResultEl.innerHTML = `<strong>${escapeHtml(t("diagRecPrefix"))}</strong> ${escapeHtml(
      chObj.id
    )} · ${escapeHtml(meta.title)}
      ${buildLearningSequenceHtml(chObj.id)}
      <div style="margin-top:8px"><button type="button" class="btn-primary" data-diag-open="${escapeHtml(
        chObj.id
      )}">${escapeHtml(t("diagOpenRecBtn"))}</button></div>`;
  }

  function evaluateDiagnostic() {
    const lang = NEURO.getLang();
    const list = DIAGNOSTIC_BANK[lang] || DIAGNOSTIC_BANK.en;
    const unansweredIndices = [];

    list.forEach((_, i) => {
      const box = diagBodyEl ? diagBodyEl.querySelector(`.quiz-q[data-diag-index="${i}"]`) : null;
      const chosen = document.querySelector(`input[name="diag${i}"]:checked`);
      if (!chosen) {
        unansweredIndices.push(i);
        if (box) {
          box.classList.add("is-unanswered");
          box.style.borderColor = "#e05a5a";
          if (!box.querySelector(".diag-unanswered-note")) {
            const note = document.createElement("div");
            note.className = "diag-unanswered-note";
            note.style.cssText = "color:#e05a5a;font-size:0.8rem;margin-top:6px;font-weight:600";
            note.textContent = diagPromptItemText(lang);
            box.appendChild(note);
          }
        }
      } else if (box) {
        box.classList.remove("is-unanswered");
        box.style.borderColor = "";
        const oldNote = box.querySelector(".diag-unanswered-note");
        if (oldNote) oldNote.remove();
      }
    });

    if (unansweredIndices.length > 0) {
      const msg = diagIncompleteText(lang, unansweredIndices.length);
      const errBox = document.getElementById("diagError");
      if (errBox) {
        errBox.classList.remove("hidden");
        errBox.innerHTML = `<strong style="color:#e05a5a">${escapeHtml(msg)}</strong>`;
      }
      showToast(msg, "error", { id: DIAG_TOAST_ID });

      const firstBox = diagBodyEl
        ? diagBodyEl.querySelector(`.quiz-q[data-diag-index="${unansweredIndices[0]}"]`)
        : null;
      if (firstBox) {
        firstBox.scrollIntoView({ behavior: "smooth", block: "center" });
        const firstRadio = firstBox.querySelector("input[type='radio']");
        if (firstRadio) firstRadio.focus({ preventScroll: true });
      }
      return;
    }

    clearFormToast(DIAG_TOAST_ID);
    const errBox = document.getElementById("diagError");
    if (errBox) {
      errBox.classList.add("hidden");
      errBox.textContent = "";
    }

    let firstMissedChapter = null;
    let correct = 0;

    list.forEach((item, i) => {
      const chosen = document.querySelector(`input[name="diag${i}"]:checked`);
      const ok = chosen && +chosen.value === item.ans;
      if (ok) correct++;
      else if (!firstMissedChapter) firstMissedChapter = item.ch;
    });

    const recId = firstMissedChapter || (correct === list.length ? "18" : "01");
    NEURO.setRecommendedChapter(recId);
    diagOpen = false;
    renderDiagnostic();
    showRecommendedBanner(recId);
  }

  if (diagStartBtn) {
    diagStartBtn.addEventListener("click", () => {
      diagOpen = !diagOpen;
      renderDiagnostic();
    });
  }

  if (diagSubmitBtn) {
    diagSubmitBtn.addEventListener("click", evaluateDiagnostic);
  }

  if (diagResultEl) {
    diagResultEl.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-diag-open]");
      if (!btn) return;
      NEURO.switchView("atlas", true, { chapterId: btn.dataset.diagOpen });
    });
  }

  /* ========================================================================
     2. Concept Map (with Prerequisites & Topic Links) & Glossary
     ======================================================================== */

  function renderMap() {
    if (!mapGridEl || !mapDetailEl) return;
    const lang = NEURO.getLang();
    const tr = TRANS[lang] || null;
    const mapList = (tr && tr.map) || MAP;
    const graph = NEURO.CHAPTER_GRAPH || {};

    mapGridEl.innerHTML = MAP.map((orig, i) => {
      const m = mapList[i] || orig;
      return `<button type="button" class="map-node" data-map="${i}"><div class="tag">${escapeHtml(
        m[1]
      )}</div><strong>${escapeHtml(m[0])}</strong><div class="muted">${escapeHtml(
        m[2]
      )}</div></button>`;
    }).join("");

    mapDetailEl.textContent = t("mapHint");
    const nodes = mapGridEl.querySelectorAll(".map-node");
    nodes.forEach((btn) => {
      btn.addEventListener("click", () => {
        nodes.forEach((n) => n.classList.toggle("active", n === btn));
        const idx = +btn.dataset.map;
        const orig = MAP[idx];
        const m = mapList[idx] || orig;
        const relatedIds = orig[3] || [];

        const prereqIds = [...new Set(relatedIds.flatMap((id) => (graph[id] && graph[id].prereqs) || []))].filter(
          (id) => !relatedIds.includes(id)
        );
        const nextIds = [...new Set(relatedIds.flatMap((id) => (graph[id] && graph[id].next) || []))].filter(
          (id) => !relatedIds.includes(id)
        );

        const renderChapterBtns = (ids) =>
          ids
            .map((id) => {
              const ci = CHAPTERS.findIndex((c) => c.id === id);
              return ci >= 0
                ? `<button type="button" class="map-chapter-btn" data-open-ch="${ci}">${escapeHtml(
                    id
                  )} · ${escapeHtml(getChapterMeta(CHAPTERS[ci], lang).title)}</button>`
                : "";
            })
            .filter(Boolean)
            .join("");

        const prereqLabel =
          lang === "fa" ? "پیش‌نیازهای پیشنهادی:" : lang === "tr" ? "Önerilen Ön Koşullar:" : "Recommended Prerequisites:";
        const nextLabel =
          lang === "fa" ? "مسیرهای ادامه:" : lang === "tr" ? "Bağlantılı Sonraki Bölümler:" : "Connected Follow-Up Chapters:";

        mapDetailEl.innerHTML = `<strong>${escapeHtml(m[0])}:</strong> ${escapeHtml(
          m[2]
        )}<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">${renderChapterBtns(relatedIds)}</div>
        ${
          prereqIds.length
            ? `<div style="margin-top:12px"><div class="tag">${escapeHtml(
                prereqLabel
              )}</div><div style="display:flex;gap:8px;flex-wrap:wrap">${renderChapterBtns(prereqIds)}</div></div>`
            : ""
        }
        ${
          nextIds.length
            ? `<div style="margin-top:10px"><div class="tag">${escapeHtml(
                nextLabel
              )}</div><div style="display:flex;gap:8px;flex-wrap:wrap">${renderChapterBtns(nextIds)}</div></div>`
            : ""
        }`;
      });
    });
  }

  if (mapDetailEl) {
    mapDetailEl.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-open-ch]");
      if (!btn) return;
      const idx = +btn.dataset.openCh;
      const ch = CHAPTERS[idx];
      if (!ch) return;
      NEURO.switchView("atlas", true, { chapterId: ch.id });
    });
  }

  function renderGlossary() {
    if (!glossaryListEl) return;
    const tr = TRANS[NEURO.getLang()] || null;
    const glossList = (tr && tr.glossary) || GLOSSARY;
    const q = ((glossaryFilterEl && glossaryFilterEl.value) || "").trim().toLowerCase();

    const filtered = glossList.filter((g, i) =>
      (g[0] + " " + g[1] + " " + (GLOSSARY[i] ? GLOSSARY[i][0] : "")).toLowerCase().includes(q)
    );

    if (glossaryCountEl) glossaryCountEl.textContent = `${filtered.length} / ${glossList.length}`;
    glossaryListEl.innerHTML = filtered
      .map(
        (g) =>
          `<div class="callout"><strong>${escapeHtml(g[0])}</strong><p class="muted">${escapeHtml(
            g[1]
          )}</p></div>`
      )
      .join("");
  }

  if (glossaryFilterEl) {
    glossaryFilterEl.addEventListener("input", renderGlossary);
  }

  function focusGlossary(term) {
    ensureInitialRender();
    if (glossaryFilterEl) glossaryFilterEl.value = term;
    renderGlossary();
    setTimeout(() => {
      if (glossaryListEl) glossaryListEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, 90);
  }

  /* ========================================================================
     3. Flashcards & Verified Study Progress Snapshot
     ======================================================================== */

  function getActiveFlashList() {
    const tr = TRANS[NEURO.getLang()] || null;
    return (tr && tr.flash) || FLASH;
  }

  function renderFlashSideProgress() {
    if (!flashQEl) return;
    const cardWrap = flashQEl.closest(".card") || flashQEl.parentElement;
    if (!cardWrap) return;

    let sideBox = cardWrap.querySelector("#flashStudyProgressBox");
    if (!sideBox) {
      sideBox = document.createElement("div");
      sideBox.id = "flashStudyProgressBox";
      sideBox.className = "callout flash-progress-box";
      cardWrap.appendChild(sideBox);
    }

    const lang = NEURO.getLang();
    const st = NEURO.getLearningState();
    const flashList = getActiveFlashList();
    const nextIdx = flashList.length ? (flashIdx + 1) % flashList.length : 0;
    const nextPreview = flashList[nextIdx] ? flashList[nextIdx][0] : "";
    const studiedCount = (st.studiedChapters || []).length;
    const visitedCount = (st.visitedChapters || []).length;
    const completedVals = Object.values(st.completedQuizzes || {});
    const quizCount = completedVals.length;
    const passedCount = completedVals.filter((q) => q && q.passed).length;
    const pct = CHAPTERS.length ? Math.round((studiedCount / CHAPTERS.length) * 100) : 0;

    const lblProgress = lang === "fa" ? "پیشرفت مطالعه تأییدشده" : lang === "tr" ? "Onaylı Çalışma İlerlemesi" : "Verified Study Progress";
    const lblCard = lang === "fa" ? "کارت" : lang === "tr" ? "Kart" : "Card";
    const lblNext = lang === "fa" ? "کارت بعدی:" : lang === "tr" ? "Sonraki kart:" : "Up next:";
    const lblStats =
      lang === "fa"
        ? `${studiedCount} از ${CHAPTERS.length} فصل مطالعه‌شده (${pct}٪) · ${visitedCount} بازدید · ${quizCount} آزمون تکمیل‌شده (${passedCount} قبول)`
        : lang === "tr"
        ? `${studiedCount} / ${CHAPTERS.length} onaylı bölüm (%${pct}) · ${visitedCount} ziyaret · ${quizCount} tamamlanan test (${passedCount} başarılı)`
        : `${studiedCount} / ${CHAPTERS.length} studied (${pct}%) · ${visitedCount} visited · ${quizCount} quizzes (${passedCount} passed)`;

    sideBox.innerHTML = `<div class="tag" style="margin-bottom:6px">${escapeHtml(lblProgress)} · ${escapeHtml(
      lblCard
    )} ${flashIdx + 1}/${flashList.length || 1}</div>
      <div class="progress-track" style="margin-bottom:8px"><div class="progress-fill" style="width:${pct}%"></div></div>
      <p class="muted" style="font-size:0.84rem;margin-bottom:6px">${escapeHtml(lblStats)}</p>
      ${
        nextPreview
          ? `<p class="muted" style="font-size:0.82rem;margin:0"><strong>${escapeHtml(
              lblNext
            )}</strong> ${escapeHtml(nextPreview)}</p>`
          : ""
      }`;
  }

  function drawFlashcard() {
    const flashList = getActiveFlashList();
    if (!flashList.length || !flashQEl || !flashAEl || !flipCardBtn) return;

    flashQEl.textContent = flashList[flashIdx][0];
    flashAEl.textContent = flashList[flashIdx][1];
    flashAEl.classList.toggle("hidden", !flashShown);
    flipCardBtn.textContent = flashShown ? t("hideAnsBtn") : t("revealAnsBtn");
    renderFlashSideProgress();
  }

  if (flipCardBtn) {
    flipCardBtn.addEventListener("click", () => {
      flashShown = !flashShown;
      drawFlashcard();
    });
  }

  if (nextCardBtn) {
    nextCardBtn.addEventListener("click", () => {
      const flashList = getActiveFlashList();
      if (!flashList.length) return;
      flashIdx = (flashIdx + 1) % flashList.length;
      flashShown = false;
      drawFlashcard();
    });
  }

  if (explainCardBtn) {
    explainCardBtn.addEventListener("click", () => {
      const flashList = getActiveFlashList();
      const card = flashList[flashIdx];
      if (!card) return;
      const chatMod = NEURO.getModule("chat");
      if (chatMod.askWithContext) {
        chatMod.askWithContext({
          displayText: `🃏 ${card[0]}`,
          prompt: `${t("explainCardPromptPrefix")}\nQuestion: ${card[0]}\nAnswer: ${card[1]}`,
          context: `Flashcard Q: ${card[0]}\nAnswer: ${card[1]}`
        });
      }
    });
  }

  /* ========================================================================
     4. Chapter AI Quiz Generator + Strict Completeness & Mastery Grading
     ======================================================================== */

  function populateChapterSelect() {
    if (!quizChapterSel) return;
    const currentVal = quizChapterSel.value || "01";
    const lang = NEURO.getLang();
    quizChapterSel.innerHTML = CHAPTERS.map((c) => {
      const meta = getChapterMeta(c, lang);
      return `<option value="${escapeHtml(c.id)}">${escapeHtml(c.id)} · ${escapeHtml(meta.title)}</option>`;
    }).join("");
    if (CHAPTERS.some((c) => c.id === currentVal)) {
      quizChapterSel.value = currentVal;
    }
  }

  function getActiveQuizItems() {
    const requestedCount = getRequestedQuizCount();
    if (Array.isArray(activeQuizQuestions) && activeQuizQuestions.length) {
      return activeQuizQuestions.slice(0, requestedCount).map((item) => ({
        q: item.question,
        a: item.options,
        c: item.correctIndex,
        why: item.explanation,
        chapterId: item.sourceChapter || activeQuizChapterId
      }));
    }
    const tr = TRANS[NEURO.getLang()] || null;
    const localized = (tr && tr.quiz) || QUIZ;
    return QUIZ.slice(0, requestedCount).map((orig, i) => {
      const loc = localized[i] || orig;
      return {
        q: loc.q,
        a: loc.a,
        c: orig.c,
        why: loc.why,
        chapterId: null
      };
    });
  }

  function renderQuiz() {
    if (!quizAreaEl || !quizScoreEl) return;
    clearFormToast(QUIZ_TOAST_ID);
    const quizList = getActiveQuizItems();

    if (quizStatusNoteEl) {
      quizStatusNoteEl.textContent = activeQuizQuestions ? "" : t("quizFallbackNote");
      quizStatusNoteEl.hidden = Boolean(activeQuizQuestions);
    }

    quizAreaEl.innerHTML = quizList
      .map(
        (q, i) =>
          `<div class="quiz-q" data-q-index="${i}"><strong>${i + 1}. ${escapeHtml(q.q)}</strong>${q.a
            .map(
              (opt, j) =>
                `<label class="quiz-option"><input type="radio" name="qz${i}" value="${j}"> <span>${escapeHtml(
                  opt
                )}</span></label>`
            )
            .join("")}</div>`
      )
      .join("");
    quizScoreEl.classList.add("hidden");
    delete quizScoreEl.dataset.incomplete;
    quizScoreEl.removeAttribute("role");
  }

  if (quizAreaEl) {
    quizAreaEl.addEventListener("change", (e) => {
      const input = e.target;
      if (!input || input.type !== "radio") return;
      clearFormToast(QUIZ_TOAST_ID);
      const box = input.closest(".quiz-q");
      if (box) {
        box.classList.remove("is-unanswered");
        box.style.borderColor = "";
        const hint = box.querySelector(".quiz-unanswered-note");
        if (hint) hint.remove();
      }
      if (quizScoreEl && quizScoreEl.dataset.incomplete === "1") {
        const remaining = quizAreaEl.querySelectorAll(".quiz-q.is-unanswered").length;
        if (remaining === 0) {
          quizScoreEl.classList.add("hidden");
          quizScoreEl.innerHTML = "";
          delete quizScoreEl.dataset.incomplete;
          quizScoreEl.removeAttribute("role");
        } else {
          quizScoreEl.innerHTML = `<strong style="color:#e05a5a">${escapeHtml(
            quizIncompleteText(NEURO.getLang(), remaining)
          )}</strong>`;
        }
      }
    });
  }

  if (quizCountSel) {
    quizCountSel.addEventListener("change", () => {
      if (!activeQuizQuestions) {
        renderQuiz();
      }
    });
  }

  async function generateChapterQuiz(forcedChapterId = null) {
    if (!generateQuizBtn) return;
    clearFormToast(QUIZ_TOAST_ID);
    clearFormToast(QUIZ_GEN_TOAST_ID);
    const chapterId = forcedChapterId || (quizChapterSel ? quizChapterSel.value : "01");
    if (quizChapterSel && forcedChapterId) quizChapterSel.value = forcedChapterId;

    const chObj = CHAPTERS.find((c) => c.id === chapterId);
    if (!chObj) return;

    const difficulty = quizDiffSel ? quizDiffSel.value : "intermediate";
    const count = getRequestedQuizCount();
    const chapterContext = [
      `Chapter ${chObj.id}: ${chObj.title} — ${chObj.subtitle}`,
      chObj.intro,
      ...(chObj.sections || []).map((s) => `${s[0]}: ${s[1]}`),
      `Key concept: ${chObj.takeaway}`
    ].join("\n");

    generateQuizBtn.disabled = true;
    if (quizStatusNoteEl) {
      quizStatusNoteEl.hidden = false;
      quizStatusNoteEl.textContent = t("quizGenerating");
    }

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "quiz",
          chapterId,
          language: NEURO.getLang(),
          difficulty,
          count,
          context: chapterContext
        })
      });
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.questions) || !data.questions.length) {
        throw new Error(data.error || "Quiz generation failed");
      }

      const valid = data.questions
        .filter(
          (item) =>
            item &&
            typeof item.question === "string" &&
            Array.isArray(item.options) &&
            item.options.length === 4 &&
            Number.isInteger(item.correctIndex) &&
            item.correctIndex >= 0 &&
            item.correctIndex <= 3 &&
            typeof item.explanation === "string"
        )
        .slice(0, count);
      if (!valid.length) throw new Error("Invalid quiz payload");

      activeQuizQuestions = valid;
      activeQuizChapterId = chapterId;
      generateQuizBtn.textContent = t("quizRegenerateBtn");
      renderQuiz();
    } catch {
      activeQuizQuestions = null;
      activeQuizChapterId = "general";
      generateQuizBtn.textContent = t("quizGenerateBtn");
      renderQuiz();
      showToast(t("quizFallbackNote"), "error", { id: QUIZ_GEN_TOAST_ID });
    } finally {
      generateQuizBtn.disabled = false;
    }
  }

  if (generateQuizBtn) {
    generateQuizBtn.addEventListener("click", () => generateChapterQuiz());
  }

  if (gradeQuizBtn) {
    gradeQuizBtn.addEventListener("click", () => {
      if (!quizScoreEl || !quizAreaEl) return;
      const lang = NEURO.getLang();
      const quizList = getActiveQuizItems();
      const unansweredIndices = [];
      let partialScore = 0;

      quizList.forEach((q, i) => {
        const box = quizAreaEl.querySelector(`.quiz-q[data-q-index="${i}"]`);
        const chosen = document.querySelector(`input[name="qz${i}"]:checked`);
        if (!chosen) {
          unansweredIndices.push(i);
          if (box) {
            box.classList.add("is-unanswered");
            box.style.borderColor = "#e05a5a";
            if (!box.querySelector(".quiz-unanswered-note")) {
              const note = document.createElement("div");
              note.className = "quiz-unanswered-note";
              note.style.cssText = "color:#e05a5a;font-size:0.8rem;margin-top:6px;font-weight:600";
              note.textContent = diagPromptItemText(lang);
              box.appendChild(note);
            }
          }
        } else {
          if (box) {
            box.classList.remove("is-unanswered");
            box.style.borderColor = "";
            const oldNote = box.querySelector(".quiz-unanswered-note");
            if (oldNote) oldNote.remove();
          }
          if (+chosen.value === q.c) partialScore++;
        }
      });

      if (unansweredIndices.length > 0) {
        const answeredCount = quizList.length - unansweredIndices.length;
        NEURO.markQuizAttempt(activeQuizChapterId, partialScore, answeredCount, quizList.length);
        renderFlashSideProgress();

        const msg = quizIncompleteText(lang, unansweredIndices.length);
        quizScoreEl.dataset.incomplete = "1";
        quizScoreEl.setAttribute("role", "alert");
        quizScoreEl.classList.remove("hidden");
        quizScoreEl.innerHTML = `<strong style="color:#e05a5a">${escapeHtml(msg)}</strong>`;
        showToast(msg, "error", { id: QUIZ_TOAST_ID });

        const firstBox = quizAreaEl.querySelector(`.quiz-q[data-q-index="${unansweredIndices[0]}"]`);
        if (firstBox) {
          firstBox.scrollIntoView({ behavior: "smooth", block: "center" });
          const firstRadio = firstBox.querySelector("input[type='radio']");
          if (firstRadio) firstRadio.focus({ preventScroll: true });
        }
        return;
      }

      clearFormToast(QUIZ_TOAST_ID);
      delete quizScoreEl.dataset.incomplete;
      quizScoreEl.removeAttribute("role");

      let score = 0;
      const weakIndices = [];

      const feedbackRows = quizList.map((q, i) => {
        const chosen = document.querySelector(`input[name="qz${i}"]:checked`);
        const ok = chosen && +chosen.value === q.c;
        if (ok) score++;
        else weakIndices.push(i);

        const regionId = !ok ? detectQuestionRegion(q.q, q.why, q.chapterId) : null;
        const brainBtn = regionId
          ? `<button type="button" class="btn-ghost quiz-brain-link" data-quiz-region="${escapeHtml(
              regionId
            )}" data-quiz-ch="${escapeHtml(q.chapterId || "")}">🧠 ${escapeHtml(
              labelShowOnBrain()
            )}</button>`
          : "";

        return `<div class="quiz-feedback-row ${ok ? "is-correct" : "is-wrong"}">
          <span>${i + 1}. ${ok ? "✓" : "✗"} ${escapeHtml(q.why)}</span>
          ${brainBtn}
        </div>`;
      });

      NEURO.markQuizCompleted(activeQuizChapterId, score, quizList.length, quizList.length);
      renderFlashSideProgress();

      const ratio = quizList.length ? score / quizList.length : 0;
      const statusBadge =
        ratio >= 0.8
          ? lang === "fa"
            ? "تکمیل‌شده · تسلط عالی (≥۸۰٪)"
            : lang === "tr"
            ? "Tamamlandı · Üst Düzey Hakimiyet (≥%80)"
            : "Completed · Mastery (≥80%)"
          : ratio >= 0.6
          ? lang === "fa"
            ? "تکمیل‌شده · قبول (≥۶۰٪)"
            : lang === "tr"
            ? "Tamamlandı · Başarılı (≥%60)"
            : "Completed · Passed (≥60%)"
          : lang === "fa"
          ? "تکمیل‌شده · نیازمند مرور مجدد (<۶۰٪)"
          : lang === "tr"
          ? "Tamamlandı · Tekrar Önerilir (<%60)"
          : "Completed · Needs Review (<60%)";

      lastWeakItems = weakIndices.map((idx) => ({
        idx,
        q: quizList[idx].q,
        why: quizList[idx].why
      }));
      NEURO.safeSet(WEAK_KEY, JSON.stringify(weakIndices));

      const adaptiveHtml = lastWeakItems.length
        ? `<div class="adaptive-box">
            <span class="tag" style="margin-bottom:0">${escapeHtml(t("adaptiveWeakLbl"))}</span>
            <div class="weak-pills">${lastWeakItems
              .map((w) => `<span class="weak-pill">#${w.idx + 1} · ${escapeHtml(w.q.slice(0, 46))}…</span>`)
              .join("")}</div>
            <button type="button" class="btn-primary" data-adaptive-mode="weak">${escapeHtml(
              t("adaptiveBtn")
            )}</button>
          </div>`
        : `<div class="adaptive-box">
            <button type="button" class="btn-primary" data-adaptive-mode="challenge">${escapeHtml(
              t("adaptivePerfectBtn")
            )}</button>
          </div>`;

      quizScoreEl.classList.remove("hidden");
      quizScoreEl.innerHTML = `<strong>${escapeHtml(t("scoreLbl"))} ${score}/${
        quizList.length
      }</strong> <span class="tag" style="margin-inline-start:8px">${escapeHtml(
        statusBadge
      )}</span><div class="quiz-feedback-list">${feedbackRows.join("")}</div>${adaptiveHtml}`;
    });
  }

  if (quizScoreEl) {
    quizScoreEl.addEventListener("click", (e) => {
      const regionBtn = e.target.closest("[data-quiz-region]");
      if (regionBtn) {
        const regionId = regionBtn.dataset.quizRegion;
        const chId = regionBtn.dataset.quizCh;
        NEURO.switchView("atlas");
        const atlasMod = NEURO.getModule("atlas");
        if (chId && chId !== "general" && atlasMod.openChapterById) {
          atlasMod.openChapterById(chId);
        }
        const brainMod = NEURO.getModule("brain3d");
        if (brainMod.highlightRegion) {
          setTimeout(() => brainMod.highlightRegion(regionId), 90);
        }
        return;
      }

      const btn = e.target.closest("[data-adaptive-mode]");
      if (!btn) return;
      const mode = btn.dataset.adaptiveMode;
      const chatMod = NEURO.getModule("chat");
      if (!chatMod.askWithContext) return;

      if (mode === "weak" && lastWeakItems.length) {
        const summary = lastWeakItems
          .map((w, k) => `${k + 1}) ${w.q} -> Core concept: ${w.why}`)
          .join("\n");
        chatMod.askWithContext({
          displayText: `🎯 ${t("adaptiveBtn")}`,
          prompt: `${t("adaptivePromptPrefix")}\n\n${summary}`,
          context: summary
        });
      } else {
        chatMod.askWithContext({
          displayText: `🏆 ${t("adaptivePerfectBtn")}`,
          prompt: `${t("adaptivePerfectBtn")} (neuroanatomy, myelin, CSF, EEG, synapses, visual cortex — give 2 intermediate conceptual questions!)`,
          context: "Student scored 100% on the NEUROATLAS quiz and wants intermediate neuroscience questions."
        });
      }
    });
  }

  /* ========================================================================
     5. Local Workspace Notes & Multilingual A4 Browser Study Summary
     ======================================================================== */

  function renderNotes() {
    if (!notesListEl) return;
    const notes = NEURO.getNotes();
    notesListEl.innerHTML = notes.length
      ? notes
          .map(
            (n, i) =>
              `<div class="callout"><div class="tag">${new Date(
                n.date
              ).toLocaleDateString()}</div><strong>${escapeHtml(
                n.title
              )}</strong><p class="muted" style="white-space:pre-wrap;margin:6px 0">${escapeHtml(
                n.body
              )}</p><button type="button" class="btn-ghost" data-del-note="${i}">${escapeHtml(
                t("deleteBtn")
              )}</button></div>`
          )
          .join("")
      : `<p class="muted">${escapeHtml(t("noNotes"))}</p>`;
  }

  if (notesListEl) {
    notesListEl.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-del-note]");
      if (!btn) return;
      NEURO.deleteNoteAt(+btn.dataset.delNote);
    });
  }

  [noteTitleEl, noteBodyEl].forEach((el) => {
    if (!el) return;
    el.addEventListener("input", () => clearFormToast(NOTES_TOAST_ID));
  });

  if (saveNoteBtn) {
    saveNoteBtn.addEventListener("click", () => {
      if (!noteTitleEl || !noteBodyEl) return;
      const title = noteTitleEl.value.trim();
      const body = noteBodyEl.value.trim();
      if (!title || !body) {
        showToast(t("needNoteToast"), "error", { id: NOTES_TOAST_ID });
        return;
      }
      clearFormToast(NOTES_TOAST_ID);
      NEURO.addNote(title, body);
      noteTitleEl.value = "";
      noteBodyEl.value = "";
      showToast(t("savedAlert"));
    });
  }

  if (exportNotesBtn) {
    exportNotesBtn.addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(NEURO.getNotes(), null, 2)], {
        type: "application/json"
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "neuroatlas-notes.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }

  function generateStudyCertificate() {
    const lang = NEURO.getLang();
    const isFa = lang === "fa";
    const isTr = lang === "tr";
    const defaultLearner = isFa ? "فراگیر علوم اعصاب" : isTr ? "Sinirbilim Öğrencisi" : "Neuroscience Learner";
    const learnerName = (certNameInput && certNameInput.value.trim()) || defaultLearner;

    const st = NEURO.getLearningState();
    const studiedCount = (st.studiedChapters || []).length;
    const visitedCount = (st.visitedChapters || []).length;
    const quizEntries = Object.values(st.completedQuizzes || {});
    const completedQuizzes = quizEntries.length;
    const passedQuizzes = quizEntries.filter((q) => q && q.passed).length;

    const locale = isFa ? "fa-IR" : isTr ? "tr-TR" : "en-US";
    const dateStr = new Date().toLocaleDateString(locale);

    const copy = isFa
      ? {
          title: "گزارش مطالعه آموزشی NEUROATLAS",
          tag: "NEUROATLAS · گزارش خودارزیابی مطالعه آموزشی",
          heading: "گزارش تکمیل مطالعه آموزشی",
          sub: "این گزارش محلی در مرورگر، پیشرفت مطالعه داوطلبانه این کاربر را ثبت می‌کند:",
          studiedLbl: "فصل مطالعه‌شده (تأییدشده)",
          visitedLbl: "فصل بازدیدشده",
          quizzesLbl: "آزمون تکمیل‌شده",
          passedLbl: "آزمون قبول‌شده (≥۶۰٪)",
          dateLbl: "تاریخ صدور محلی",
          disc: "گزارش غیررسمی خودارزیابی از پلتفرم آموزشی NEUROATLAS — این برگه مدرک دانشگاهی، حرفه‌ای یا گواهی پزشکی/بالینی نیست.",
          printBtn: "چاپ / ذخیره PDF"
        }
      : isTr
      ? {
          title: "NEUROATLAS Eğitim Çalışma Özeti",
          tag: "NEUROATLAS · EĞİTİM ÇALIŞMA KAYDI",
          heading: "Eğitim Çalışma Tamamlama Özeti",
          sub: "Bu tarayıcı tabanlı özet, aşağıdaki öğrencinin bireysel çalışma ilerlemesini gösterir:",
          studiedLbl: "Onaylı Çalışılan Bölüm",
          visitedLbl: "Ziyaret Edilen Bölüm",
          quizzesLbl: "Tamamlanan Test",
          passedLbl: "Başarılı Test (≥%60)",
          dateLbl: "Yerel Tarih",
          disc: "NEUROATLAS platformundan resmî olmayan eğitim çalışma özeti — akredite diploma veya klinik/tıbbi belge değildir.",
          printBtn: "Yazdır / PDF Kaydet"
        }
      : {
          title: "NEUROATLAS Educational Study Summary",
          tag: "NEUROATLAS · EDUCATIONAL STUDY RECORD",
          heading: "Educational Study Summary",
          sub: "This browser-generated record summarizes the self-directed educational progress of:",
          studiedLbl: "Verified Studied Chapters",
          visitedLbl: "Visited Chapters",
          quizzesLbl: "Completed Quizzes",
          passedLbl: "Passed Quizzes (≥60%)",
          dateLbl: "Issued Locally",
          disc: t("certDisclaimer"),
          printBtn: "Print / Save as PDF"
        };

    const htmlDoc = `<!DOCTYPE html>
<html lang="${escapeHtml(lang)}" dir="${isFa ? "rtl" : "ltr"}">
<head>
<meta charset="UTF-8">
<title>${escapeHtml(copy.title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;600;700;800&display=swap" rel="stylesheet">
<style>
  @page { size: A4 portrait; margin: 14mm; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: ${isFa ? "'Vazirmatn', Tahoma, sans-serif" : "'Segoe UI', Georgia, serif"};
    background: #f6f4ee;
    color: #16241f;
    padding: 24px;
    line-height: 1.7;
  }
  .cert {
    max-width: 740px;
    margin: 0 auto;
    background: #fffdf8;
    border: 5px double #1d6f5f;
    padding: 36px 30px;
    text-align: center;
    overflow-wrap: anywhere;
  }
  .tag {
    font-size: 12px;
    font-weight: 700;
    letter-spacing: ${isFa ? "0" : "1.8px"};
    color: #1d6f5f;
    text-transform: uppercase;
  }
  h1 { font-size: 26px; margin: 10px 0 8px; }
  .name {
    font-size: 22px;
    font-weight: 800;
    color: #8f4e22;
    margin: 14px auto 18px;
    border-bottom: 2px solid #cbd5e1;
    display: inline-block;
    max-width: 100%;
    padding: 4px 20px;
    word-break: break-word;
    overflow-wrap: anywhere;
  }
  .stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(135px, 1fr));
    gap: 12px;
    margin: 20px 0;
    font-size: 13px;
  }
  .stat {
    border: 1px solid #d7d2c6;
    padding: 10px 12px;
    border-radius: 10px;
    background: #faf7ef;
  }
  .stat strong { font-size: 17px; display: block; margin-bottom: 2px; }
  .disc {
    margin-top: 22px;
    font-size: 12px;
    color: #4f5e58;
    border-top: 1px dashed #cbd5e1;
    padding-top: 12px;
  }
  .print-btn {
    padding: 9px 20px;
    border-radius: 8px;
    border: 0;
    background: #1d6f5f;
    color: #fff;
    font-family: inherit;
    font-weight: 700;
    cursor: pointer;
  }
  @media print {
    body { background: #fff; padding: 0; }
    .cert { border-width: 4px; max-width: 100%; }
    .no-print { display: none; }
  }
</style>
</head>
<body>
  <div class="cert">
    <div class="tag">${escapeHtml(copy.tag)}</div>
    <h1>${escapeHtml(copy.heading)}</h1>
    <p>${escapeHtml(copy.sub)}</p>
    <div class="name">${escapeHtml(learnerName)}</div>
    <div class="stats">
      <div class="stat"><strong>${studiedCount} / ${CHAPTERS.length}</strong>${escapeHtml(copy.studiedLbl)}</div>
      <div class="stat"><strong>${visitedCount} / ${CHAPTERS.length}</strong>${escapeHtml(copy.visitedLbl)}</div>
      <div class="stat"><strong>${completedQuizzes} (${passedQuizzes})</strong>${escapeHtml(copy.quizzesLbl)} / ${escapeHtml(copy.passedLbl)}</div>
      <div class="stat"><strong>${escapeHtml(dateStr)}</strong>${escapeHtml(copy.dateLbl)}</div>
    </div>
    <p class="disc">${escapeHtml(copy.disc)}</p>
    <p class="no-print" style="margin-top:18px"><button type="button" id="printCertBtn" class="print-btn">${escapeHtml(copy.printBtn)}</button></p>
  </div>
  <script>document.getElementById("printCertBtn")?.addEventListener("click",function(){window.print();});</script>
</body>
</html>`;

    const win = window.open("", "_blank", "width=860,height=680");
    if (win) {
      win.document.open();
      win.document.write(htmlDoc);
      win.document.close();
    } else {
      const blob = new Blob([htmlDoc], { type: "text/html;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "neuroatlas-study-summary.html";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }

  if (certGenerateBtn) {
    certGenerateBtn.addEventListener("click", generateStudyCertificate);
  }

  function startChapterQuiz(chapterId) {
    ensureInitialRender();
    generateChapterQuiz(chapterId);
  }

  function refreshAll() {
    initialRenderDone = true;
    populateChapterSelect();
    renderDiagnostic();
    renderMap();
    renderGlossary();
    drawFlashcard();
    renderQuiz();
    renderNotes();
  }

  // PERF: Guarantees the heavy initial render (chapter select, map, glossary,
  // flashcards, fallback quiz, notes) is done before any user-facing function
  // that depends on that DOM actually runs. Safe to call multiple times.
  function ensureInitialRender() {
    if (initialRenderDone) return;
    refreshAll();
  }

  NEURO.registerModule("learn", {
    renderNotes: () => {
      ensureInitialRender();
      renderNotes();
    },
    focusGlossary: (term) => {
      focusGlossary(term);
    },
    startChapterQuiz: (chapterId) => {
      startChapterQuiz(chapterId);
    },
    onProgressChange: () => {
      // Guard: if user has not yet rendered this view, renderFlashSideProgress
      // still works (creates the box inside .card). Safe to call early.
      const st = NEURO.getLearningState();
      if (st.recommendedChapterId) {
        showRecommendedBanner(st.recommendedChapterId);
      } else if (diagResultEl) {
        diagResultEl.hidden = true;
      }
      renderFlashSideProgress();
    },
    onLanguageChange: () => {
      activeQuizQuestions = null;
      if (generateQuizBtn) generateQuizBtn.textContent = t("quizGenerateBtn");
      refreshAll();
    },
    onViewChange: (viewName) => {
      // If user navigates to learn view before the deferred initial render
      // has fired, ensure it runs now so they don't see empty panels.
      if (viewName === "learn") {
        ensureInitialRender();
      }
    }
  });

  // PERF: Defer the initial heavy render (populate select × 23, map × 14,
  // glossary × 16, flashcard, quiz fallback × 5, notes) until after the
  // browser has painted. On the home view, this avoids building ~60 hidden
  // DOM nodes synchronously on the critical path.
  //
  // Guarantees:
  //   • If the user lands directly on #learn (deep link), we render eagerly.
  //   • If the user navigates to learn before rAF fires, onViewChange above
  //     calls ensureInitialRender().
  //   • If any function (renderNotes, focusGlossary, startChapterQuiz) is
  //     invoked before the deferred render, it also calls ensureInitialRender().
  //   • Non-browser environments (Node --check) fall through to running
  //     synchronously; the DOM elements are null there, so nothing happens.
  (function scheduleInitialRender() {
    if (NEURO.getActiveView() === "learn") {
      ensureInitialRender();
      return;
    }
    const run = () => {
      ensureInitialRender();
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