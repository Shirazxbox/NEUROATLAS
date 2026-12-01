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
    notes: "neuroatlas_notes",
    legacyReadChapters: "na_read_chapters",
    weakTopics: "na_weak_topics",
    learningState: "na_learning_state_v2"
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

  function defaultLearningState() {
    return {
      version: 2,
      readChapters: [],
      completedQuizzes: {},
      lastChapterId: null,
      recommendedChapterId: null,
      diagnosticDone: false
    };
  }

  function loadLearningState() {
    const validIds = getValidChapterIds();
    const base = defaultLearningState();

    try {
      const raw = safeGet(STORAGE_KEYS.learningState);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && parsed.version === 2) {
          if (Array.isArray(parsed.readChapters)) {
            base.readChapters = [...new Set(parsed.readChapters.map(String).filter((id) => validIds.has(id)))];
          }
          if (parsed.completedQuizzes && typeof parsed.completedQuizzes === "object") {
            Object.entries(parsed.completedQuizzes).forEach(([k, v]) => {
              if (v && typeof v === "object" && Number.isFinite(v.score) && Number.isFinite(v.total)) {
                base.completedQuizzes[k] = {
                  score: Math.max(0, Number(v.score)),
                  total: Math.max(1, Number(v.total)),
                  date: String(v.date || new Date().toISOString())
                };
              }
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
      // Reset safely if corrupted
    }

    // Migrate legacy read chapters if present
    try {
      const legacyRaw = safeGet(STORAGE_KEYS.legacyReadChapters);
      if (legacyRaw) {
        const legacyArr = JSON.parse(legacyRaw);
        if (Array.isArray(legacyArr)) {
          base.readChapters = [...new Set(legacyArr.map(String).filter((id) => validIds.has(id)))];
          if (base.readChapters.length) {
            base.lastChapterId = base.readChapters[base.readChapters.length - 1];
          }
        }
      }
    } catch {
      // Ignore legacy parse error
    }

    safeSet(STORAGE_KEYS.learningState, JSON.stringify(base));
    return base;
  }

  let learningState = loadLearningState();

  function saveLearningState() {
    safeSet(STORAGE_KEYS.learningState, JSON.stringify(learningState));
  }

  const savedLang = safeGet(STORAGE_KEYS.lang, "en");
  let currentLang = I18N[savedLang] ? savedLang : "en";

  const defaultThemeId = THEMES.some((th) => th.id === "botanical")
    ? "botanical"
    : THEMES.length
    ? THEMES[0].id
    : "botanical";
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

  function showToast(message, type = "info") {
    let region = document.getElementById("toastRegion");
    if (!region) {
      region = document.createElement("div");
      region.id = "toastRegion";
      region.className = "toast-region";
      region.setAttribute("aria-live", "polite");
      document.body.appendChild(region);
    }
    const toast = document.createElement("div");
    toast.className = `toast ${type === "error" ? "toast--error" : ""}`;
    toast.textContent = message;
    region.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 3200);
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

  function getReadChapterIds() {
    return [...learningState.readChapters];
  }

  function markChapterRead(chapterId) {
    const cleanId = String(chapterId || "").trim().padStart(2, "0");
    if (!getValidChapterIds().has(cleanId)) return [...learningState.readChapters];
    if (!learningState.readChapters.includes(cleanId)) {
      learningState.readChapters.push(cleanId);
    }
    learningState.lastChapterId = cleanId;
    saveLearningState();
    safeSet(STORAGE_KEYS.legacyReadChapters, JSON.stringify(learningState.readChapters));
    notifyProgressChange();
    return [...learningState.readChapters];
  }

  function markQuizCompleted(key, score, total) {
    learningState.completedQuizzes[String(key)] = {
      score: Math.max(0, Number(score) || 0),
      total: Math.max(1, Number(total) || 1),
      date: new Date().toISOString()
    };
    saveLearningState();
    notifyProgressChange();
  }

  function setRecommendedChapter(chapterId) {
    const cleanId = String(chapterId || "").trim().padStart(2, "0");
    if (!getValidChapterIds().has(cleanId)) return;
    learningState.recommendedChapterId = cleanId;
    learningState.diagnosticDone = true;
    saveLearningState();
    notifyProgressChange();
  }

  function hasRealProgress() {
    return (
      learningState.readChapters.length > 0 ||
      Object.keys(learningState.completedQuizzes).length > 0 ||
      Boolean(learningState.recommendedChapterId)
    );
  }

  function getLearningState() {
    return {
      version: learningState.version,
      readChapters: [...learningState.readChapters],
      completedQuizzes: { ...learningState.completedQuizzes },
      lastChapterId: learningState.lastChapterId,
      recommendedChapterId: learningState.recommendedChapterId,
      diagnosticDone: learningState.diagnosticDone
    };
  }

  function resetLearningProgress() {
    learningState = defaultLearningState();
    safeRemove(STORAGE_KEYS.learningState);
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
    getNotes,
    addNote,
    deleteNoteAt,
    getValidChapterIds,
    isValidChapterId,
    getReadChapterIds,
    markChapterRead,
    markQuizCompleted,
    setRecommendedChapter,
    hasRealProgress,
    getLearningState,
    resetLearningProgress,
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