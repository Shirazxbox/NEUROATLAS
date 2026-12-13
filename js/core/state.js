/* ==========================================================================
   NEUROATLAS — Core Shared State, Versioned Storage, Toast & Event Bus
   ========================================================================== */

(function () {
  "use strict";

  const DATA = window.NEUROATLAS_DATA || {};
  const TRANS = window.NEUROATLAS_I18N_DATA || {};
  const I18N = window.NEURO_I18N || { en: {} };
  const THEMES = window.NEURO_THEMES || [];
  const THEME_GROUPS = window.NEURO_THEME_GROUPS || {};
  const SPECIMENS = window.NEURO_SPECIMENS || [];

  const STORAGE_KEYS = {
    lang: "na_lang",
    theme: "na_theme",
    themeMigration: "na_theme_v2",
    notes: "neuroatlas_notes",
    legacyReadChapters: "na_read_chapters",
    weakTopics: "na_weak_topics",
    learningStateV2: "na_learning_state_v2",
    learningStateV3: "na_learning_state_v3"
  };

  function safeGet(key, fallback = null) {
    try {
      const val = localStorage.getItem(key);
      return val !== null ? val : fallback;
    } catch {
      return fallback;
    }
  }

  function safeSet(key, value) {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  }

  function safeRemove(key) {
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore storage errors
    }
  }

  function getValidChapterIds() {
    return new Set((DATA.CHAPTERS || []).map((c) => String(c.id)));
  }

  function isValidChapterId(id) {
    return getValidChapterIds().has(String(id || "").trim().padStart(2, "0"));
  }

  function normalizeQuizRecord(k, v) {
    if (!v || typeof v !== "object") return null;
    if (!Number.isFinite(v.score) || !Number.isFinite(v.total)) return null;
    const total = Math.max(1, Math.floor(Number(v.total)));
    const score = Math.max(0, Math.min(total, Math.floor(Number(v.score))));
    const answered = Number.isFinite(v.answered) ? Math.max(0, Math.min(total, Math.floor(Number(v.answered)))) : total;
    if (answered < total) return null;
    const ratio = score / total;
    return {
      score,
      total,
      answered,
      passed: typeof v.passed === "boolean" ? v.passed : ratio >= 0.6,
      mastered: typeof v.mastered === "boolean" ? v.mastered : ratio >= 0.8,
      date: String(v.date || new Date().toISOString())
    };
  }

  function defaultLearningState() {
    return {
      version: 3,
      visitedChapters: [],
      studiedChapters: [],
      legacyMigratedChapters: [],
      quizAttempts: {},
      completedQuizzes: {},
      lastChapterId: null,
      recommendedChapterId: null,
      diagnosticDone: false
    };
  }

  function loadLearningState() {
    const validIds = getValidChapterIds();
    const base = defaultLearningState();

    // 1. Try loading native v3 state
    try {
      const rawV3 = safeGet(STORAGE_KEYS.learningStateV3);
      if (rawV3) {
        const parsed = JSON.parse(rawV3);
        if (parsed && typeof parsed === "object" && parsed.version === 3) {
          if (Array.isArray(parsed.visitedChapters)) {
            base.visitedChapters = [...new Set(parsed.visitedChapters.map(String).filter((id) => validIds.has(id)))];
          }
          if (Array.isArray(parsed.studiedChapters)) {
            base.studiedChapters = [...new Set(parsed.studiedChapters.map(String).filter((id) => validIds.has(id)))];
          }
          if (Array.isArray(parsed.legacyMigratedChapters)) {
            base.legacyMigratedChapters = [...new Set(parsed.legacyMigratedChapters.map(String).filter((id) => validIds.has(id)))];
          }
          if (parsed.quizAttempts && typeof parsed.quizAttempts === "object") {
            Object.entries(parsed.quizAttempts).forEach(([k, v]) => {
              if (v && typeof v === "object" && Number.isFinite(v.total)) {
                const total = Math.max(1, Math.floor(Number(v.total)));
                base.quizAttempts[k] = {
                  score: Math.max(0, Math.floor(Number(v.score) || 0)),
                  answered: Math.max(0, Math.min(total, Math.floor(Number(v.answered) || 0))),
                  total,
                  date: String(v.date || new Date().toISOString())
                };
              }
            });
          }
          if (parsed.completedQuizzes && typeof parsed.completedQuizzes === "object") {
            Object.entries(parsed.completedQuizzes).forEach(([k, v]) => {
              const norm = normalizeQuizRecord(k, v);
              if (norm) base.completedQuizzes[k] = norm;
            });
          }
          if (parsed.lastChapterId && validIds.has(String(parsed.lastChapterId))) {
            base.lastChapterId = String(parsed.lastChapterId);
          }
          if (parsed.recommendedChapterId && validIds.has(String(parsed.recommendedChapterId))) {
            base.recommendedChapterId = String(parsed.recommendedChapterId);
          }
          base.diagnosticDone = Boolean(parsed.diagnosticDone);
          return base;
        }
      }
    } catch {
      // Fallback to v2 migration
    }

    // 2. Migrate v2 state safely: old auto-read chapters become visited + legacyMigrated (NOT verified studied)
    try {
      const rawV2 = safeGet(STORAGE_KEYS.learningStateV2);
      if (rawV2) {
        const parsed = JSON.parse(rawV2);
        if (parsed && typeof parsed === "object" && parsed.version === 2) {
          if (Array.isArray(parsed.readChapters)) {
            const oldIds = [...new Set(parsed.readChapters.map(String).filter((id) => validIds.has(id)))];
            base.visitedChapters = oldIds;
            base.legacyMigratedChapters = [...oldIds];
          }
          if (parsed.completedQuizzes && typeof parsed.completedQuizzes === "object") {
            Object.entries(parsed.completedQuizzes).forEach(([k, v]) => {
              const norm = normalizeQuizRecord(k, v);
              if (norm) base.completedQuizzes[k] = norm;
            });
          }
          if (parsed.lastChapterId && validIds.has(String(parsed.lastChapterId))) {
            base.lastChapterId = String(parsed.lastChapterId);
          }
          if (parsed.recommendedChapterId && validIds.has(String(parsed.recommendedChapterId))) {
            base.recommendedChapterId = String(parsed.recommendedChapterId);
          }
          base.diagnosticDone = Boolean(parsed.diagnosticDone);
          safeSet(STORAGE_KEYS.learningStateV3, JSON.stringify(base));
          return base;
        }
      }
    } catch {
      // Fallback to legacy array
    }

    // 3. Migrate earliest legacy read array as visited + legacyMigrated
    try {
      const legacyRaw = safeGet(STORAGE_KEYS.legacyReadChapters);
      if (legacyRaw) {
        const legacyArr = JSON.parse(legacyRaw);
        if (Array.isArray(legacyArr)) {
          const oldIds = [...new Set(legacyArr.map(String).filter((id) => validIds.has(id)))];
          base.visitedChapters = oldIds;
          base.legacyMigratedChapters = [...oldIds];
          if (oldIds.length) {
            base.lastChapterId = oldIds[oldIds.length - 1];
          }
        }
      }
    } catch {
      // Ignore legacy parse error
    }

    safeSet(STORAGE_KEYS.learningStateV3, JSON.stringify(base));
    return base;
  }

  let learningState = loadLearningState();
  let demoActive = false;

  function saveLearningState() {
    if (demoActive) return;
    safeSet(STORAGE_KEYS.learningStateV3, JSON.stringify(learningState));
  }

  function detectInitialLang() {
    try {
      const qLang = new URLSearchParams(window.location.search).get("lang");
      if (qLang && I18N[qLang]) {
        safeSet(STORAGE_KEYS.lang, qLang);
        return qLang;
      }
    } catch {
      // Ignore URL search error
    }
    const saved = safeGet(STORAGE_KEYS.lang, "en");
    return I18N[saved] ? saved : "en";
  }

  let currentLang = detectInitialLang();

  const defaultThemeId = THEMES.some((th) => th.id === "neuroglass")
    ? "neuroglass"
    : THEMES.length
    ? THEMES[0].id
    : "neuroglass";

  if (safeGet(STORAGE_KEYS.themeMigration) !== "neuroglass") {
    const prevTheme = safeGet(STORAGE_KEYS.theme);
    if (!prevTheme || prevTheme === "botanical") {
      safeSet(STORAGE_KEYS.theme, defaultThemeId);
    }
    safeSet(STORAGE_KEYS.themeMigration, "neuroglass");
  }

  const savedTheme = safeGet(STORAGE_KEYS.theme, defaultThemeId);
  let currentTheme = THEMES.some((th) => th.id === savedTheme) ? savedTheme : defaultThemeId;

  let currentView = "home";
  const modules = {};

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[ch]));
  }

  function t(key) {
    const dict = I18N[currentLang] || I18N.en || {};
    return dict[key] !== undefined ? dict[key] : (I18N.en && I18N.en[key]) || key;
  }

  function getChapterMeta(chapter, targetLang = currentLang) {
    const tr = TRANS[targetLang] || null;
    const ch = tr && tr.chapters && tr.chapters[chapter.id];
    return {
      category: (tr && tr.categories && tr.categories[chapter.category]) || chapter.category,
      title: ch ? ch[0] : chapter.title,
      subtitle: ch ? ch[1] : chapter.subtitle
    };
  }

  function sourceNamesHtml(ids) {
    const sources = DATA.SOURCES || [];
    return (ids || [])
      .map((id) => {
        const src = sources.find((x) => x.id === id);
        return src
          ? `<a class="ext" href="${escapeHtml(src.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(
              src.id
            )} · ${escapeHtml(src.name)}</a>`
          : escapeHtml(id);
      })
      .join(" · ");
  }

  function removeToastsById(region, toastId) {
    if (!region || !toastId) return;
    region.querySelectorAll(".toast").forEach((existing) => {
      if (existing.dataset && existing.dataset.toastId === toastId) {
        if (existing._toastTimer) {
          clearTimeout(existing._toastTimer);
          existing._toastTimer = null;
        }
        existing.remove();
      }
    });
  }

  function showToast(message, type = "info", options = null) {
    let resolvedType = "info";
    let toastId = "";
    let duration = 3200;

    if (type && typeof type === "object") {
      resolvedType = type.type === "error" ? "error" : "info";
      if (type.id) toastId = String(type.id).trim();
      if (Number.isFinite(type.duration) && type.duration > 0) duration = type.duration;
    } else {
      resolvedType = type === "error" ? "error" : "info";
      if (options && typeof options === "object") {
        if (options.id) toastId = String(options.id).trim();
        if (Number.isFinite(options.duration) && options.duration > 0) duration = options.duration;
      }
    }

    let region = document.getElementById("toastRegion");
    if (!region) {
      region = document.createElement("div");
      region.id = "toastRegion";
      region.className = "toast-region";
      region.setAttribute("aria-live", "polite");
      document.body.appendChild(region);
    }

    if (toastId) {
      removeToastsById(region, toastId);
    }

    const toast = document.createElement("div");
    toast.className = `toast ${resolvedType === "error" ? "toast--error" : ""}`;
    if (toastId) toast.dataset.toastId = toastId;
    toast.textContent = message;
    region.appendChild(toast);
    toast._toastTimer = setTimeout(() => {
      toast._toastTimer = null;
      toast.remove();
    }, duration);
  }

  function dismissToast(toastId) {
    const cleanId = String(toastId || "").trim();
    if (!cleanId) return;
    const region = document.getElementById("toastRegion");
    if (!region) return;
    removeToastsById(region, cleanId);
  }

  function getNotes() {
    try {
      const parsed = JSON.parse(safeGet(STORAGE_KEYS.notes, "[]"));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveNotes(list) {
    safeSet(STORAGE_KEYS.notes, JSON.stringify(list));
  }

  function addNote(title, body) {
    const notes = getNotes();
    notes.unshift({ title, body, date: new Date().toISOString() });
    saveNotes(notes);
    if (modules.learn && typeof modules.learn.renderNotes === "function") {
      modules.learn.renderNotes();
    }
  }

  function deleteNoteAt(index) {
    const notes = getNotes();
    notes.splice(index, 1);
    saveNotes(notes);
    if (modules.learn && typeof modules.learn.renderNotes === "function") {
      modules.learn.renderNotes();
    }
  }

  function notifyProgressChange() {
    Object.values(modules).forEach((mod) => {
      if (typeof mod.onProgressChange === "function") mod.onProgressChange();
    });
  }

  function getVisitedChapterIds() {
    return [...learningState.visitedChapters];
  }

  function getStudiedChapterIds() {
    return [...learningState.studiedChapters];
  }

  function getLegacyMigratedChapterIds() {
    return [...learningState.legacyMigratedChapters];
  }

  function getReadChapterIds() {
    return [...learningState.studiedChapters];
  }

  function markChapterVisited(chapterId) {
    const cleanId = String(chapterId || "").trim().padStart(2, "0");
    if (demoActive || !getValidChapterIds().has(cleanId)) {
      return [...learningState.visitedChapters];
    }
    if (!learningState.visitedChapters.includes(cleanId)) {
      learningState.visitedChapters.push(cleanId);
    }
    learningState.lastChapterId = cleanId;
    saveLearningState();
    notifyProgressChange();
    return [...learningState.visitedChapters];
  }

  function markChapterStudied(chapterId) {
    const cleanId = String(chapterId || "").trim().padStart(2, "0");
    if (demoActive || !getValidChapterIds().has(cleanId)) {
      return [...learningState.studiedChapters];
    }
    if (!learningState.visitedChapters.includes(cleanId)) {
      learningState.visitedChapters.push(cleanId);
    }
    if (!learningState.studiedChapters.includes(cleanId)) {
      learningState.studiedChapters.push(cleanId);
    }
    learningState.legacyMigratedChapters = learningState.legacyMigratedChapters.filter((id) => id !== cleanId);
    learningState.lastChapterId = cleanId;
    saveLearningState();
    notifyProgressChange();
    return [...learningState.studiedChapters];
  }

  function unmarkChapterStudied(chapterId) {
    const cleanId = String(chapterId || "").trim().padStart(2, "0");
    if (demoActive) return [...learningState.studiedChapters];
    learningState.studiedChapters = learningState.studiedChapters.filter((id) => id !== cleanId);
    saveLearningState();
    notifyProgressChange();
    return [...learningState.studiedChapters];
  }

  // Kept only for explicit compatibility; routes to confirmed study (not chapter open)
  function markChapterRead(chapterId) {
    return markChapterStudied(chapterId);
  }

  function markQuizAttempt(key, score, answered, total) {
    if (demoActive) return;
    const cleanTotal = Math.max(1, Math.floor(Number(total) || 1));
    const cleanAnswered = Math.max(0, Math.min(cleanTotal, Math.floor(Number(answered) || 0)));
    const cleanScore = Math.max(0, Math.min(cleanTotal, Math.floor(Number(score) || 0)));
    learningState.quizAttempts[String(key)] = {
      score: cleanScore,
      answered: cleanAnswered,
      total: cleanTotal,
      date: new Date().toISOString()
    };
    saveLearningState();
    notifyProgressChange();
  }

  function markQuizCompleted(key, score, total, answered = total) {
    if (demoActive) return false;
    const cleanTotal = Math.max(1, Math.floor(Number(total) || 1));
    const cleanAnswered = Math.max(0, Math.min(cleanTotal, Math.floor(Number(answered) || 0)));
    const cleanScore = Math.max(0, Math.min(cleanTotal, Math.floor(Number(score) || 0)));
    if (cleanAnswered < cleanTotal) {
      markQuizAttempt(key, cleanScore, cleanAnswered, cleanTotal);
      return false;
    }
    const ratio = cleanScore / cleanTotal;
    learningState.completedQuizzes[String(key)] = {
      score: cleanScore,
      total: cleanTotal,
      answered: cleanTotal,
      passed: ratio >= 0.6,
      mastered: ratio >= 0.8,
      date: new Date().toISOString()
    };
    saveLearningState();
    notifyProgressChange();
    return true;
  }

  function setRecommendedChapter(chapterId) {
    if (demoActive) return;
    const cleanId = String(chapterId || "").trim().padStart(2, "0");
    if (!getValidChapterIds().has(cleanId)) return;
    learningState.recommendedChapterId = cleanId;
    learningState.diagnosticDone = true;
    saveLearningState();
    notifyProgressChange();
  }

  function hasRealProgress() {
    return (
      learningState.studiedChapters.length > 0 ||
      Object.keys(learningState.completedQuizzes).length > 0 ||
      Boolean(learningState.recommendedChapterId)
    );
  }

  function getLearningState() {
    return {
      version: learningState.version,
      visitedChapters: [...learningState.visitedChapters],
      studiedChapters: [...learningState.studiedChapters],
      readChapters: [...learningState.studiedChapters],
      legacyMigratedChapters: [...learningState.legacyMigratedChapters],
      quizAttempts: { ...learningState.quizAttempts },
      completedQuizzes: { ...learningState.completedQuizzes },
      lastChapterId: learningState.lastChapterId,
      recommendedChapterId: learningState.recommendedChapterId,
      diagnosticDone: learningState.diagnosticDone
    };
  }

  function resetLearningProgress() {
    learningState = defaultLearningState();
    safeRemove(STORAGE_KEYS.learningStateV3);
    safeRemove(STORAGE_KEYS.learningStateV2);
    safeRemove(STORAGE_KEYS.legacyReadChapters);
    safeRemove(STORAGE_KEYS.weakTopics);
    saveLearningState();
    notifyProgressChange();
  }

  function registerModule(name, api) {
    modules[name] = api || {};
  }

  function notifyLanguageChange() {
    Object.values(modules).forEach((mod) => {
      if (typeof mod.onLanguageChange === "function") mod.onLanguageChange();
    });
  }

  function notifyViewChange(viewName) {
    Object.values(modules).forEach((mod) => {
      if (typeof mod.onViewChange === "function") mod.onViewChange(viewName);
    });
  }

  window.NEURO = {
    DATA,
    TRANS,
    I18N,
    THEMES,
    THEME_GROUPS,
    SPECIMENS,
    safeGet,
    safeSet,
    safeRemove,
    escapeHtml,
    t,
    getChapterMeta,
    sourceNamesHtml,
    showToast,
    dismissToast,
    getNotes,
    addNote,
    deleteNoteAt,
    getValidChapterIds,
    isValidChapterId,
    getVisitedChapterIds,
    getStudiedChapterIds,
    getLegacyMigratedChapterIds,
    getReadChapterIds,
    markChapterVisited,
    markChapterStudied,
    unmarkChapterStudied,
    markChapterRead,
    markQuizAttempt,
    markQuizCompleted,
    setRecommendedChapter,
    hasRealProgress,
    getLearningState,
    resetLearningProgress,
    setDemoActive: (active) => {
      demoActive = Boolean(active);
    },
    isDemoActive: () => demoActive,
    notifyProgressChange,
    registerModule,
    notifyLanguageChange,
    notifyViewChange,
    getModule: (name) => modules[name] || {},
    getLang: () => currentLang,
    setLang: (lang) => {
      currentLang = I18N[lang] ? lang : "en";
      safeSet(STORAGE_KEYS.lang, currentLang);
      return currentLang;
    },
    getTheme: () => currentTheme,
    setTheme: (themeId) => {
      currentTheme = THEMES.some((th) => th.id === themeId) ? themeId : defaultThemeId;
      safeSet(STORAGE_KEYS.theme, currentTheme);
      return currentTheme;
    },
    getActiveView: () => currentView,
    setActiveView: (name) => {
      currentView = name;
    }
  };
})();