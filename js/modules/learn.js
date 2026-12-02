/* ==========================================================================
   NEUROATLAS — Learning Lab (Diagnostic Path, AI Chapter Quiz, Flashcards,
   Concept Map, Glossary, Local Notes & Browser-Only PDF Certificate)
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
    showToast
  } = NEURO;

  const CHAPTERS = DATA.CHAPTERS || [];
  const MAP = DATA.MAP || [];
  const GLOSSARY = DATA.GLOSSARY || [];
  const FLASH = DATA.FLASH || [];
  const QUIZ = DATA.QUIZ || [];

  const WEAK_KEY = "na_weak_topics";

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

  // 5-question multilingual diagnostic mapping to starter chapters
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
  let activeQuizQuestions = null; // null => local bank fallback; array => AI generated
  let activeQuizChapterId = "general";
  let diagOpen = false;

  function labelShowOnBrain() {
    const lang = NEURO.getLang();
    const custom = t("showOnBrainBtn");
    if (custom && custom !== "showOnBrainBtn") return custom;
    if (lang === "fa") return "نشانم بده در مغز";
    if (lang === "tr") return "3B Beyinde Göster";
    return "Show me on the brain";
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

  /* ========================================================================
     1. 5-Question Diagnostic Path Recommender
     ======================================================================== */

  function renderDiagnostic() {
    if (!diagBodyEl) return;
    diagBodyEl.hidden = !diagOpen;
    if (!diagOpen) {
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
          (item, i) => `<div class="quiz-q">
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
      `<button type="button" id="diagSubmitBtnInner" class="btn-primary">${escapeHtml(
        t("diagSubmitBtn")
      )}</button>`;

    const innerBtn = document.getElementById("diagSubmitBtnInner");
    if (innerBtn) {
      innerBtn.addEventListener("click", evaluateDiagnostic);
    }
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
      <div style="margin-top:8px"><button type="button" class="btn-ghost" data-diag-open="${escapeHtml(
        chObj.id
      )}">${escapeHtml(t("diagOpenRecBtn"))}</button></div>`;
  }

  function evaluateDiagnostic() {
    const lang = NEURO.getLang();
    const list = DIAGNOSTIC_BANK[lang] || DIAGNOSTIC_BANK.en;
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
      NEURO.switchView("atlas");
      const atlasMod = NEURO.getModule("atlas");
      if (atlasMod.openChapterById) atlasMod.openChapterById(btn.dataset.diagOpen);
    });
  }

  /* ========================================================================
     2. Concept Map & Glossary
     ======================================================================== */

  function renderMap() {
    if (!mapGridEl || !mapDetailEl) return;
    const lang = NEURO.getLang();
    const tr = TRANS[lang] || null;
    const mapList = (tr && tr.map) || MAP;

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

        mapDetailEl.innerHTML = `<strong>${escapeHtml(m[0])}:</strong> ${escapeHtml(
          m[2]
        )}<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">${(orig[3] || [])
          .map((id) => {
            const ci = CHAPTERS.findIndex((c) => c.id === id);
            return ci >= 0
              ? `<button type="button" class="map-chapter-btn" data-open-ch="${ci}">${escapeHtml(
                  id
                )} · ${escapeHtml(getChapterMeta(CHAPTERS[ci], lang).title)}</button>`
              : "";
          })
          .join("")}</div>`;
      });
    });
  }

  if (mapDetailEl) {
    mapDetailEl.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-open-ch]");
      if (!btn) return;
      const idx = +btn.dataset.openCh;
      NEURO.switchView("atlas");
      const atlasMod = NEURO.getModule("atlas");
      if (atlasMod.openChapter) atlasMod.openChapter(idx);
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
    if (glossaryFilterEl) glossaryFilterEl.value = term;
    renderGlossary();
    setTimeout(() => {
      if (glossaryListEl) glossaryListEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, 90);
  }

  /* ========================================================================
     3. Flashcards & Study Progress Snapshot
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
    const readCount = (st.readChapters || []).length;
    const quizCount = Object.keys(st.completedQuizzes || {}).length;
    const pct = CHAPTERS.length ? Math.round((readCount / CHAPTERS.length) * 100) : 0;

    const lblProgress = lang === "fa" ? "پیشرفت مطالعه" : lang === "tr" ? "Çalışma İlerlemesi" : "Study Progress";
    const lblCard = lang === "fa" ? "کارت" : lang === "tr" ? "Kart" : "Card";
    const lblNext = lang === "fa" ? "کارت بعدی:" : lang === "tr" ? "Sonraki kart:" : "Up next:";
    const lblStats =
      lang === "fa"
        ? `${readCount} از ${CHAPTERS.length} فصل (${pct}٪) · ${quizCount} آزمون تکمیل‌شده`
        : lang === "tr"
        ? `${readCount} / ${CHAPTERS.length} bölüm (%${pct}) · ${quizCount} test tamamlandı`
        : `${readCount} / ${CHAPTERS.length} chapters (${pct}%) · ${quizCount} quizzes completed`;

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
     4. Chapter AI Quiz Generator + Built-In Fallback Quiz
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
    const quizList = getActiveQuizItems();

    if (quizStatusNoteEl) {
      quizStatusNoteEl.textContent = activeQuizQuestions ? "" : t("quizFallbackNote");
      quizStatusNoteEl.hidden = Boolean(activeQuizQuestions);
    }

    quizAreaEl.innerHTML = quizList
      .map(
        (q, i) =>
          `<div class="quiz-q"><strong>${i + 1}. ${escapeHtml(q.q)}</strong>${q.a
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
      showToast(t("quizFallbackNote"), "error");
    } finally {
      generateQuizBtn.disabled = false;
    }
  }

  if (generateQuizBtn) {
    generateQuizBtn.addEventListener("click", () => generateChapterQuiz());
  }

  if (gradeQuizBtn) {
    gradeQuizBtn.addEventListener("click", () => {
      if (!quizScoreEl) return;
      const quizList = getActiveQuizItems();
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

      NEURO.markQuizCompleted(activeQuizChapterId, score, quizList.length);
      renderFlashSideProgress();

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
      }</strong><div class="quiz-feedback-list">${feedbackRows.join("")}</div>${adaptiveHtml}`;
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
     5. Local Workspace Notes & Browser-Only Printable PDF Certificate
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

  if (saveNoteBtn) {
    saveNoteBtn.addEventListener("click", () => {
      if (!noteTitleEl || !noteBodyEl) return;
      const title = noteTitleEl.value.trim();
      const body = noteBodyEl.value.trim();
      if (!title || !body) {
        showToast(t("needNoteToast"), "error");
        return;
      }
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
    const learnerName = (certNameInput && certNameInput.value.trim()) || "Neuroscience Learner";
    const st = NEURO.getLearningState();
    const readCount = st.readChapters.length;
    const quizEntries = Object.entries(st.completedQuizzes || {});
    const dateStr = new Date().toLocaleDateString();

    const htmlDoc = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>NEUROATLAS Educational Certificate</title>
<style>
  body { font-family: Georgia, serif; background: #f8f5ee; color: #1b2a24; padding: 36px; }
  .cert { max-width: 780px; margin: 0 auto; background: #fffdf8; border: 6px double #1d6f5f; padding: 44px; text-align: center; }
  .tag { font-family: monospace; font-size: 12px; letter-spacing: 2px; color: #1d6f5f; text-transform: uppercase; }
  h1 { font-size: 30px; margin: 12px 0; }
  .name { font-size: 26px; font-weight: bold; color: #9c5b2b; margin: 18px 0; border-bottom: 1px solid #cbd5e1; display: inline-block; padding: 4px 26px; }
  .stats { display: flex; justify-content: center; gap: 28px; margin: 22px 0; font-family: sans-serif; font-size: 14px; }
  .stat { border: 1px solid #d7d2c6; padding: 10px 18px; border-radius: 8px; }
  .disc { margin-top: 28px; font-family: sans-serif; font-size: 12px; color: #52605b; border-top: 1px dashed #cbd5e1; padding-top: 12px; }
  @media print { body { background: #fff; padding: 0; } .no-print { display: none; } }
</style>
</head>
<body>
  <div class="cert">
    <div class="tag">NEUROATLAS · EDUCATIONAL LEARNING RECORD</div>
    <h1>Study Completion Summary</h1>
    <p>This browser-generated summary recognizes the self-directed study progress of</p>
    <div class="name">${escapeHtml(learnerName)}</div>
    <div class="stats">
      <div class="stat"><strong>${readCount} / ${CHAPTERS.length}</strong><br>Chapters Studied</div>
      <div class="stat"><strong>${quizEntries.length}</strong><br>Quizzes Completed</div>
      <div class="stat"><strong>${escapeHtml(dateStr)}</strong><br>Issued Locally</div>
    </div>
    <p class="disc">${escapeHtml(t("certDisclaimer"))}</p>
    <p class="no-print" style="margin-top:18px"><button onclick="window.print()">Print / Save as PDF</button></p>
  </div>
</body>
</html>`;

    const win = window.open("", "_blank", "width=860,height=640");
    if (win) {
      win.document.open();
      win.document.write(htmlDoc);
      win.document.close();
    } else {
      const blob = new Blob([htmlDoc], { type: "text/html;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "neuroatlas-study-certificate.html";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }

  if (certGenerateBtn) {
    certGenerateBtn.addEventListener("click", generateStudyCertificate);
  }

  function startChapterQuiz(chapterId) {
    generateChapterQuiz(chapterId);
  }

  function refreshAll() {
    populateChapterSelect();
    renderDiagnostic();
    renderMap();
    renderGlossary();
    drawFlashcard();
    renderQuiz();
    renderNotes();
  }

  NEURO.registerModule("learn", {
    renderNotes,
    focusGlossary,
    startChapterQuiz,
    onProgressChange: () => {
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
    }
  });

  refreshAll();
})();