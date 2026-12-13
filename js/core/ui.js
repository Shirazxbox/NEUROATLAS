/* ==========================================================================
   NEUROATLAS — Core UI Shell, PushState Routing & Deep Links, Real API Status,
   Guided Demo Guard, Accessible Naming & PWA Registration
   ========================================================================== */

(function () {
  "use strict";

  const NEURO = window.NEURO;
  const {
    DATA,
    TRANS,
    THEMES,
    THEME_GROUPS,
    SPECIMENS,
    escapeHtml,
    t,
    getChapterMeta,
    showToast
  } = NEURO;

  const VALID_VIEWS = new Set(["home", "atlas", "research", "learn", "built", "about", "contact"]);
  const VALID_SUBS = {
    research: new Set(["pubmed", "eeg", "discover", "methods", "sources"]),
    learn: new Set(["flashquiz", "map", "glossary", "workspace"])
  };

  let lastStatusState = "checking";
  let statusCheckPromise = null;
  let lastFocusedBeforeDrawer = null;
  let demoRunning = false;
  let demoAbortCtrl = null;
  let chatPanelInViewport = false;
  let currentSubByView = { research: "pubmed", learn: "flashquiz" };

  NEURO.pendingAtlasRoute = null;

  /* ========================================================================
     1. Mobile Slide-Out Drawer with Keyboard Focus Trap
     ======================================================================== */

  const drawer = document.getElementById("mobileDrawer");
  const drawerBackdrop = document.getElementById("drawerBackdrop");
  const hamburgerBtn = document.getElementById("hamburgerBtn");
  const drawerCloseBtn = document.getElementById("drawerCloseBtn");

  function openDrawer() {
    if (!drawer || !drawerBackdrop) return;
    lastFocusedBeforeDrawer = document.activeElement;
    drawer.classList.add("open");
    drawerBackdrop.classList.add("open");
    drawer.setAttribute("aria-hidden", "false");
    if (hamburgerBtn) hamburgerBtn.setAttribute("aria-expanded", "true");
    document.body.classList.add("drawer-open");
    if (drawerCloseBtn) {
      setTimeout(() => drawerCloseBtn.focus(), 40);
    }
  }

  function closeDrawer() {
    if (!drawer || !drawerBackdrop || !drawer.classList.contains("open")) return;
    drawer.classList.remove("open");
    drawerBackdrop.classList.remove("open");
    drawer.setAttribute("aria-hidden", "true");
    if (hamburgerBtn) hamburgerBtn.setAttribute("aria-expanded", "false");
    document.body.classList.remove("drawer-open");
    if (lastFocusedBeforeDrawer && typeof lastFocusedBeforeDrawer.focus === "function") {
      lastFocusedBeforeDrawer.focus();
      lastFocusedBeforeDrawer = null;
    }
  }

  if (hamburgerBtn) hamburgerBtn.addEventListener("click", openDrawer);
  if (drawerCloseBtn) drawerCloseBtn.addEventListener("click", closeDrawer);
  if (drawerBackdrop) drawerBackdrop.addEventListener("click", closeDrawer);

  if (drawer) {
    drawer.addEventListener("keydown", (e) => {
      if (e.key !== "Tab" || !drawer.classList.contains("open")) return;
      const focusable = drawer.querySelectorAll(
        'button:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
      );
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    });
  }

  /* ========================================================================
     2. View, PushState History, Title Sync & Deep-Link Hash Routing
     ======================================================================== */

  const fabEl = document.getElementById("fabChat");
  const chatInputEl = document.getElementById("chatInput");
  const chatPanelEl = document.getElementById("chatPanel");

  function isVirtualKeyboardOpen() {
    if (window.visualViewport && window.innerHeight > 0) {
      return window.visualViewport.height < window.innerHeight * 0.78;
    }
    return false;
  }

  function syncFabVisibility() {
    if (!fabEl) return;
    const view = NEURO.getActiveView();
    const isHome = view === "home";
    const hideForChat = isHome && chatPanelInViewport;
    const activeEl = document.activeElement;
    const isFormFocused = Boolean(
      activeEl &&
        (activeEl.tagName === "INPUT" ||
          activeEl.tagName === "TEXTAREA" ||
          activeEl.tagName === "SELECT" ||
          activeEl.isContentEditable)
    );
    const hideForLearnOrForm = view === "learn" || view === "contact";
    const diagBody = document.getElementById("diagBody");
    const hideForDiag = Boolean(diagBody && !diagBody.hidden && view === "learn");

    const shouldHide =
      hideForChat ||
      hideForLearnOrForm ||
      hideForDiag ||
      isFormFocused ||
      isVirtualKeyboardOpen();

    fabEl.classList.toggle("is-typing-hide", shouldHide);
    fabEl.setAttribute("aria-hidden", shouldHide ? "true" : "false");
    fabEl.tabIndex = shouldHide ? -1 : 0;
  }

  function syncDocumentTitle(chapterTitle = "") {
    const baseTitle = "NEUROATLAS · Explore the Brain & Learn with Evidence";
    const view = NEURO.getActiveView();
    if (view === "atlas" && chapterTitle) {
      document.title = `${chapterTitle} · NEUROATLAS`;
      return;
    }
    const viewKeyMap = {
      atlas: "tabAtlas",
      research: "tabResearch",
      learn: "tabLearn",
      built: "tabBuilt",
      about: "tabAbout",
      contact: "tabContact"
    };
    const key = viewKeyMap[view];
    document.title = key ? `${t(key)} · NEUROATLAS` : baseTitle;
  }

  function parseRouteHash(rawHash) {
    const clean = String(rawHash || "").replace(/^#/, "").trim().toLowerCase();
    if (!clean) {
      return { view: "home", sub: null, chapterId: null, invalidChapter: false, rawChapter: "" };
    }

    const parts = clean.split("/").filter(Boolean);
    if (parts[0] === "chapter") {
      const rawCh = parts[1] || "";
      const isDigits = /^\d+$/.test(rawCh);
      const chId = isDigits ? rawCh.padStart(2, "0") : "";
      const valid = Boolean(chId && NEURO.isValidChapterId && NEURO.isValidChapterId(chId));
      return {
        view: "atlas",
        sub: null,
        chapterId: valid ? chId : null,
        invalidChapter: !valid,
        rawChapter: rawCh
      };
    }

    const view = VALID_VIEWS.has(parts[0]) ? parts[0] : "home";
    if (view === "atlas" && parts[1]) {
      const rawCh = parts[1] === "chapter" ? (parts[2] || "") : parts[1];
      const isDigits = /^\d+$/.test(rawCh);
      const chId = isDigits ? rawCh.padStart(2, "0") : "";
      const valid = Boolean(chId && NEURO.isValidChapterId && NEURO.isValidChapterId(chId));
      return {
        view: "atlas",
        sub: null,
        chapterId: valid ? chId : null,
        invalidChapter: !valid,
        rawChapter: rawCh
      };
    }

    if (VALID_SUBS[view] && parts[1] && VALID_SUBS[view].has(parts[1])) {
      return { view, sub: parts[1], chapterId: null, invalidChapter: false, rawChapter: "" };
    }

    return { view, sub: null, chapterId: null, invalidChapter: false, rawChapter: "" };
  }

  function formatRouteHash(viewName, extra = {}) {
    if (viewName === "home") return "";
    if (viewName === "atlas") {
      const atlasMod = NEURO.getModule("atlas");
      const chId = extra.chapterId || (atlasMod.getActiveChapterId ? atlasMod.getActiveChapterId() : null);
      if (chId && NEURO.isValidChapterId && NEURO.isValidChapterId(chId)) {
        return `#atlas/chapter/${chId}`;
      }
      return "#atlas";
    }
    if (VALID_SUBS[viewName]) {
      const sub = extra.sub || currentSubByView[viewName];
      if (sub && VALID_SUBS[viewName].has(sub)) {
        return `#${viewName}/${sub}`;
      }
    }
    return `#${viewName}`;
  }

  function pushUrlHash(targetHash) {
    if (demoRunning) return;
    try {
      const base = window.location.pathname + window.location.search;
      const nextUrl = targetHash ? base + targetHash : base;
      const curHash = window.location.hash || "";
      if (curHash !== targetHash) {
        history.pushState(null, "", nextUrl);
      }
    } catch {
      // Ignore restricted history errors
    }
  }

  function switchSubTab(viewName, subName, updateHash = false) {
    const viewEl = document.getElementById("view-" + viewName);
    if (!viewEl) return;
    if (VALID_SUBS[viewName] && VALID_SUBS[viewName].has(subName)) {
      currentSubByView[viewName] = subName;
    }
    viewEl.querySelectorAll(".sub-tab").forEach((b) => b.classList.toggle("active", b.dataset.sub === subName));
    viewEl.querySelectorAll(".sub-panel").forEach((p) => p.classList.toggle("active", p.id === "sub-" + subName));
    if (updateHash && NEURO.getActiveView() === viewName) {
      pushUrlHash(formatRouteHash(viewName, { sub: subName }));
    }
  }

  function switchView(name, updateHash = true, routeOpts = {}) {
    const clean = String(name || "").trim().toLowerCase();
    if (!VALID_VIEWS.has(clean)) return;
    const target = document.getElementById("view-" + clean);
    if (!target) return;

    NEURO.setActiveView(clean);
    document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + clean));
    document.querySelectorAll(".nav-tab").forEach((el) => el.classList.toggle("active", el.dataset.view === clean));
    document.querySelectorAll(".drawer-link").forEach((el) => el.classList.toggle("active", el.dataset.view === clean));
    closeDrawer();

    if (routeOpts.sub && VALID_SUBS[clean] && VALID_SUBS[clean].has(routeOpts.sub)) {
      switchSubTab(clean, routeOpts.sub, false);
    }

    if (clean === "atlas") {
      const atlasMod = NEURO.getModule("atlas");
      const atlasReady = Boolean(atlasMod && typeof atlasMod.openChapterById === "function");
      if (atlasReady) {
        NEURO.pendingAtlasRoute = null;
        if (routeOpts.invalidChapter && typeof atlasMod.showInvalidChapterNotice === "function") {
          atlasMod.showInvalidChapterNotice(routeOpts.rawChapter || "");
        } else if (routeOpts.chapterId) {
          atlasMod.openChapterById(routeOpts.chapterId, false);
        }
      } else if (routeOpts.chapterId || routeOpts.invalidChapter) {
        NEURO.pendingAtlasRoute = {
          chapterId: routeOpts.chapterId || null,
          invalidChapter: Boolean(routeOpts.invalidChapter),
          rawChapter: routeOpts.rawChapter || ""
        };
      }
    }

    if (updateHash) {
      pushUrlHash(formatRouteHash(clean, routeOpts));
    }

    if (clean === "home") setTimeout(initConnectome, 30);
    syncFabVisibility();
    syncDocumentTitle();
    NEURO.notifyViewChange(clean);
    window.scrollTo({ top: 0, behavior: prefersReducedMotion ? "auto" : "smooth" });
  }

  function applyRouteFromLocation() {
    const route = parseRouteHash(window.location.hash);
    switchView(route.view, false, route);
  }

  function jumpToChat() {
    switchView("home");
    setTimeout(() => {
      if (chatPanelEl) {
        chatPanelEl.scrollIntoView({
          behavior: prefersReducedMotion ? "auto" : "smooth",
          block: window.innerWidth <= 1024 ? "start" : "nearest"
        });
      }
      if (chatInputEl) chatInputEl.focus({ preventScroll: true });
    }, 60);
  }

  window.addEventListener("hashchange", applyRouteFromLocation);
  window.addEventListener("popstate", applyRouteFromLocation);

  document.querySelectorAll(".nav-tab, .drawer-link").forEach((btn) => {
    if (!btn.dataset.view) return;
    btn.addEventListener("click", () => switchView(btn.dataset.view, true));
  });

  document.querySelectorAll(".sub-tabs").forEach((group) => {
    const pv = group.closest(".view");
    const viewName = pv ? pv.id.replace(/^view-/, "") : "";
    group.querySelectorAll(".sub-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        switchSubTab(viewName, btn.dataset.sub, true);
      });
    });
  });

  const mobileSearchBtn = document.getElementById("mobileSearchBtn");
  if (mobileSearchBtn) {
    mobileSearchBtn.addEventListener("click", () => {
      closeDrawer();
      const input = document.getElementById("globalSearchInput");
      if (input) {
        input.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "center" });
        setTimeout(() => input.focus(), 180);
      }
    });
  }

  if (fabEl) {
    document.addEventListener("focusin", syncFabVisibility);
    document.addEventListener("focusout", () => setTimeout(syncFabVisibility, 60));
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", syncFabVisibility);
    }
  }

  if (chatPanelEl && "IntersectionObserver" in window) {
    const obs = new IntersectionObserver(
      (entries) => {
        chatPanelInViewport = Boolean(entries[0] && entries[0].isIntersecting);
        syncFabVisibility();
      },
      { threshold: 0.25 }
    );
    obs.observe(chatPanelEl);
  }

  NEURO.onChapterHashSync = (chapterId) => {
    if (NEURO.getActiveView() !== "atlas" || demoRunning) return;
    pushUrlHash(formatRouteHash("atlas", { chapterId }));
  };

  /* ========================================================================
     3. Interactive Neural Connectome Canvas
     ======================================================================== */

  const neuralCanvas = document.getElementById("neuralCanvas");
  const nCtx = neuralCanvas ? neuralCanvas.getContext("2d") : null;
  let nNodes = [];
  const nColors = { a: "#00f5d4", b: "#38bdf8" };
  const nPointer = { x: -999, y: -999 };
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function refreshCanvasColors() {
    const st = getComputedStyle(document.documentElement);
    nColors.a = st.getPropertyValue("--accent").trim() || "#00f5d4";
    nColors.b = st.getPropertyValue("--accent-2").trim() || "#38bdf8";
    if (prefersReducedMotion) drawConnectomeFrame();
  }

  function initConnectome() {
    if (!neuralCanvas || !nCtx) return;
    const rect = neuralCanvas.parentElement.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    neuralCanvas.width = rect.width * dpr;
    neuralCanvas.height = rect.height * dpr;
    nCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    nNodes = Array.from({ length: 22 }, (_, idx) => ({
      x: Math.random() * rect.width,
      y: Math.random() * rect.height,
      vx: (Math.random() - 0.5) * 0.42,
      vy: (Math.random() - 0.5) * 0.42,
      r: 2 + (idx % 3)
    }));
    if (prefersReducedMotion) drawConnectomeFrame();
  }

  function drawConnectomeFrame() {
    if (!neuralCanvas || !nCtx) return;
    const w = neuralCanvas.parentElement.clientWidth || 400;
    const h = neuralCanvas.parentElement.clientHeight || 110;
    nCtx.clearRect(0, 0, w, h);
    for (let i = 0; i < nNodes.length; i++) {
      const a = nNodes[i];
      if (!prefersReducedMotion) {
        a.x += a.vx;
        a.y += a.vy;
        if (a.x < 6 || a.x > w - 6) a.vx *= -1;
        if (a.y < 6 || a.y > h - 6) a.vy *= -1;
      }
      for (let j = i + 1; j < nNodes.length; j++) {
        const b = nNodes[j];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (dist < 95) {
          nCtx.strokeStyle = nColors.a;
          nCtx.globalAlpha = (1 - dist / 95) * 0.36;
          nCtx.lineWidth = 1;
          nCtx.beginPath();
          nCtx.moveTo(a.x, a.y);
          nCtx.lineTo(b.x, b.y);
          nCtx.stroke();
        }
      }
      const mDist = Math.hypot(a.x - nPointer.x, a.y - nPointer.y);
      if (mDist < 110) {
        nCtx.strokeStyle = nColors.b;
        nCtx.globalAlpha = (1 - mDist / 110) * 0.75;
        nCtx.beginPath();
        nCtx.moveTo(a.x, a.y);
        nCtx.lineTo(nPointer.x, nPointer.y);
        nCtx.stroke();
      }
      nCtx.globalAlpha = 0.85;
      nCtx.fillStyle = i % 2 ? nColors.b : nColors.a;
      nCtx.beginPath();
      nCtx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
      nCtx.fill();
    }
    nCtx.globalAlpha = 1;
  }

  function stepConnectome() {
    drawConnectomeFrame();
    if (!prefersReducedMotion) requestAnimationFrame(stepConnectome);
  }

  if (neuralCanvas && neuralCanvas.parentElement) {
    neuralCanvas.parentElement.addEventListener("mousemove", (e) => {
      const r = neuralCanvas.getBoundingClientRect();
      nPointer.x = e.clientX - r.left;
      nPointer.y = e.clientY - r.top;
    });
    neuralCanvas.parentElement.addEventListener("mouseleave", () => {
      nPointer.x = -999;
      nPointer.y = -999;
    });
  }

  window.addEventListener("resize", () => {
    initConnectome();
    syncFabVisibility();
    if (window.innerWidth > 1220) closeDrawer();
  });

  /* ========================================================================
     4. Pluggable Theme Selector & Dynamic CSS Loader
     ======================================================================== */

  const themeSelects = [
    document.getElementById("themeSelect"),
    document.getElementById("drawerThemeSelect")
  ].filter(Boolean);

  function renderThemeOptions() {
    const lang = NEURO.getLang();
    const activeTheme = NEURO.getTheme();
    const grouped = new Map();

    THEMES.forEach((th) => {
      const g = th.group || "classic";
      if (!grouped.has(g)) grouped.set(g, []);
      grouped.get(g).push(th);
    });

    const html = [...grouped.entries()]
      .map(([groupKey, list]) => {
        const groupObj = THEME_GROUPS[groupKey];
        const label = (groupObj && (groupObj[lang] || groupObj.en)) || groupKey;
        const opts = list
          .map((th) => {
            const name = (th.names && (th.names[lang] || th.names.en)) || th.id;
            return `<option value="${escapeHtml(th.id)}">${escapeHtml(name)}</option>`;
          })
          .join("");
        return `<optgroup label="${escapeHtml(label)}">${opts}</optgroup>`;
      })
      .join("");

    themeSelects.forEach((sel) => {
      sel.innerHTML = html;
      sel.value = activeTheme;
    });

    const statThemes = document.getElementById("statThemes");
    if (statThemes && THEMES.length) {
      statThemes.textContent = String(THEMES.length);
    }
  }

  function applyTheme(themeId) {
    const validId = NEURO.setTheme(themeId);
    const themeObj = THEMES.find((x) => x.id === validId);
    document.documentElement.setAttribute("data-theme", validId);

    themeSelects.forEach((sel) => {
      sel.value = validId;
    });

    const linkEl = document.getElementById("themeStylesheet");
    if (linkEl && themeObj && linkEl.getAttribute("href") !== themeObj.css) {
      linkEl.addEventListener("load", refreshCanvasColors, { once: true });
      linkEl.setAttribute("href", themeObj.css);
    } else {
      setTimeout(refreshCanvasColors, 30);
    }
  }

  themeSelects.forEach((sel) => {
    sel.addEventListener("change", (e) => applyTheme(e.target.value));
  });

  /* ========================================================================
     5. Specimens, Real API Status, Persian Font & Language Switching
     ======================================================================== */

  function ensurePersianFontLoaded() {
    if (document.getElementById("faFontLink")) return;
    const link = document.createElement("link");
    link.id = "faFontLink";
    link.rel = "stylesheet";
    link.href = "https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;500;600;700;800&display=swap";
    document.head.appendChild(link);
  }

  function renderSpecimens() {
    const gal = document.getElementById("specimenGallery");
    if (!gal) return;
    const lang = NEURO.getLang();
    gal.innerHTML = SPECIMENS.map((s) => {
      const pair = s[lang] || s.en;
      return `<article class="card gallery-card">
        <div class="gallery-media">
          <img src="${escapeHtml(s.img)}" alt="${escapeHtml(pair[0])}" width="400" height="240" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="if(this.dataset.fallbackSrc && this.src!==this.dataset.fallbackSrc){this.src=this.dataset.fallbackSrc;}else{this.parentElement.classList.add('is-fallback');}" ${
            s.fallbackImg ? `data-fallback-src="${escapeHtml(s.fallbackImg)}"` : ""
          } />
          <div class="gallery-fallback" aria-hidden="true">
            <svg width="72" height="72" viewBox="0 0 80 80" fill="none">
              <circle cx="40" cy="40" r="24" stroke="currentColor" stroke-width="1.6" stroke-dasharray="4 3"/>
              <circle cx="28" cy="34" r="4" fill="currentColor"/><circle cx="52" cy="34" r="4" fill="currentColor"/><circle cx="40" cy="52" r="4.5" fill="currentColor"/>
              <path d="M28 34L52 34L40 52Z" stroke="currentColor" stroke-width="1.5"/>
            </svg>
          </div>
          <span class="gallery-pill">${escapeHtml(s.badge)}</span>
        </div>
        <div class="gallery-body">
          <h3>${escapeHtml(pair[0])}</h3>
          <p>${escapeHtml(pair[1])}</p>
          <div class="gallery-credit">${escapeHtml(s.credit)}</div>
        </div>
      </article>`;
    }).join("");
  }

  function updateStatusText() {
    const dot = document.getElementById("statusDot");
    const text = document.getElementById("statusText");
    if (!dot || !text) return;

    dot.classList.remove("online", "degraded", "offline");
    if (!navigator.onLine) {
      dot.classList.add("offline");
      text.textContent = t("statusNetworkOffline");
      return;
    }

    if (lastStatusState === "online") {
      dot.classList.add("online");
      text.textContent = t("statusReady");
    } else if (lastStatusState === "degraded") {
      dot.classList.add("degraded");
      text.textContent = t("statusDegraded");
    } else if (lastStatusState === "offline") {
      dot.classList.add("offline");
      text.textContent = t("statusOffline");
    } else {
      text.textContent = t("statusChecking");
    }
  }

  function applyLanguage(lang) {
    const activeLang = NEURO.setLang(lang);
    closeDrawer();
    ensurePersianFontLoaded();
    document.documentElement.lang = activeLang;
    document.documentElement.dir = t("dir");

    // FIX: Persist the chosen language in the URL so ?lang= stays in sync
    // with what the user actually selected. Without this, clicking "EN" while
    // the URL says ?lang=fa leaves the URL pointing to Persian, and the next
    // reload / shared link / Lighthouse audit re-detects fa (URL wins over
    // localStorage in the inline bootstrap script and in detectInitialLang).
    try {
      const currentUrl = new URL(window.location.href);
      if (currentUrl.searchParams.get("lang") !== activeLang) {
        currentUrl.searchParams.set("lang", activeLang);
        history.replaceState(null, "", currentUrl.pathname + currentUrl.search + currentUrl.hash);
      }
    } catch {
      // Ignore URL manipulation errors (e.g. file:// protocol)
    }

    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const k = el.getAttribute("data-i18n");
      const val = t(k);
      if (val && val !== k) el.textContent = val;
    });

    document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
      const k = el.getAttribute("data-i18n-placeholder");
      const val = t(k);
      if (val && val !== k) el.setAttribute("placeholder", val);
    });

    document.querySelectorAll("[data-i18n-aria]").forEach((el) => {
      const k = el.getAttribute("data-i18n-aria");
      const val = t(k);
      if (val && val !== k) el.setAttribute("aria-label", val);
    });

    document.querySelectorAll(".lang-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.lang === activeLang);
    });

    renderThemeOptions();
    updateStatusText();
    renderSpecimens();
    renderResumeBar();
    syncDocumentTitle();
    NEURO.notifyLanguageChange();
  }

  document.querySelectorAll(".lang-btn").forEach((b) => {
    b.addEventListener("click", () => applyLanguage(b.dataset.lang));
  });

  /* ========================================================================
     6. Resume Learning Card & Progress Reset
     ======================================================================== */

  const resumeCardEl = document.getElementById("homeResumeCard");
  const resumeTextEl = document.getElementById("homeResumeText");
  const resumeOpenBtn = document.getElementById("homeResumeOpenBtn");
  const heroResumeBtn = document.getElementById("heroResumeBtn");
  const resetProgressBtn = document.getElementById("resetProgressBtn");

  function getResumeTargetChapterId() {
    const st = NEURO.getLearningState();
    const studied = st.studiedChapters || st.readChapters || [];
    return st.lastChapterId || st.recommendedChapterId || (studied[0] || null);
  }

  function renderResumeBar() {
    const hasProg = NEURO.hasRealProgress();
    if (heroResumeBtn) {
      heroResumeBtn.hidden = !hasProg;
      heroResumeBtn.disabled = !hasProg;
    }
    if (!resumeCardEl) return;
    resumeCardEl.hidden = !hasProg;
    if (!hasProg) return;

    const st = NEURO.getLearningState();
    const studied = st.studiedChapters || st.readChapters || [];
    const targetId = getResumeTargetChapterId() || "01";
    const chapters = DATA.CHAPTERS || [];
    const chObj = chapters.find((c) => c.id === targetId);
    const meta = chObj ? getChapterMeta(chObj, NEURO.getLang()) : null;
    const quizCount = Object.keys(st.completedQuizzes || {}).length;
    if (resumeTextEl) {
      const chLabel = meta ? `${targetId} · ${meta.title}` : `Chapter ${targetId}`;
      resumeTextEl.textContent = `${chLabel} · ${studied.length}/${chapters.length} ${t("chaptersReadUnit")} · ${quizCount} quiz`;
    }
  }

  function openResumeTarget() {
    const targetId = getResumeTargetChapterId();
    if (!targetId) return;
    switchView("atlas", true, { chapterId: targetId });
  }

  if (resumeOpenBtn) resumeOpenBtn.addEventListener("click", openResumeTarget);
  if (heroResumeBtn) heroResumeBtn.addEventListener("click", openResumeTarget);
  if (resetProgressBtn) {
    resetProgressBtn.addEventListener("click", () => {
      if (!window.confirm(t("resetProgressConfirm"))) return;
      NEURO.resetLearningProgress();
      showToast(t("resetProgressDone"));
    });
  }

  /* ========================================================================
     7. Guided Judge Demo (Demo-Guarded + Controlled Async Await/Timeout)
     ======================================================================== */

  const heroDemoBtn = document.getElementById("heroDemoBtn");
  const demoBannerEl = document.getElementById("demoBanner");
  const demoBannerTextEl = document.getElementById("demoBannerText");
  const demoStopBtn = document.getElementById("demoStopBtn");

  function delayWithAbort(ms, signal) {
    return new Promise((resolve) => {
      if (signal && signal.aborted) return resolve(false);
      const id = setTimeout(() => resolve(true), ms);
      if (signal) {
        signal.addEventListener("abort", () => {
          clearTimeout(id);
          resolve(false);
        }, { once: true });
      }
    });
  }

  async function awaitBounded(maybePromise, maxMs, signal) {
    if (!maybePromise || typeof maybePromise.then !== "function") {
      return delayWithAbort(Math.min(maxMs, 3500), signal);
    }
    await Promise.race([
      Promise.resolve(maybePromise).catch(() => null),
      delayWithAbort(maxMs, signal)
    ]);
    return !(signal && signal.aborted);
  }

  function stopDemo(silent = false) {
    if (demoAbortCtrl) {
      demoAbortCtrl.abort();
      demoAbortCtrl = null;
    }
    demoRunning = false;
    if (NEURO.setDemoActive) NEURO.setDemoActive(false);
    const chatMod = NEURO.getModule("chat");
    if (chatMod.cancelActiveRequest) chatMod.cancelActiveRequest();
    if (demoBannerEl) demoBannerEl.hidden = true;
    if (heroDemoBtn) heroDemoBtn.textContent = t("heroDemoBtn");
    if (!silent) showToast(t("demoCompleted"));
  }

  async function startDemo() {
    if (demoRunning) {
      stopDemo(true);
      return;
    }
    demoRunning = true;
    if (NEURO.setDemoActive) NEURO.setDemoActive(true);
    demoAbortCtrl = new AbortController();
    const { signal } = demoAbortCtrl;

    if (heroDemoBtn) heroDemoBtn.textContent = t("heroDemoStopBtn");
    if (demoBannerEl) demoBannerEl.hidden = false;
    if (demoBannerTextEl) demoBannerTextEl.textContent = t("demoStep1");

    switchView("atlas", false, { chapterId: "10" });
    if (!(await delayWithAbort(5000, signal))) return;

    if (demoBannerTextEl) demoBannerTextEl.textContent = t("demoStep2");
    const brainMod = NEURO.getModule("brain3d");
    if (brainMod.highlightRegion) brainMod.highlightRegion("hippocampus");
    if (!(await delayWithAbort(6500, signal))) return;

    if (demoBannerTextEl) demoBannerTextEl.textContent = t("demoStep3");
    switchView("research", false, { sub: "pubmed" });
    const resMod = NEURO.getModule("research");
    if (resMod.runPreset) {
      await awaitBounded(resMod.runPreset("hippocampus memory"), 9000, signal);
    }
    if (signal.aborted || !(await delayWithAbort(3500, signal))) return;

    if (demoBannerTextEl) demoBannerTextEl.textContent = t("demoStep4");
    if (lastStatusState === "checking" && statusCheckPromise) {
      await awaitBounded(statusCheckPromise, 2500, signal);
      if (signal.aborted) return;
    }
    jumpToChat();
    const chatMod = NEURO.getModule("chat");
    const apiAlive = lastStatusState === "online" || lastStatusState === "degraded";
    if (chatMod.runDemoSample) {
      await awaitBounded(chatMod.runDemoSample(apiAlive, { signal }), 12000, signal);
    }
    if (signal.aborted || !(await delayWithAbort(3500, signal))) return;

    if (demoBannerTextEl) demoBannerTextEl.textContent = t("demoStep5");
    switchView("learn", false, { sub: "flashquiz" });
    const learnMod = NEURO.getModule("learn");
    if (learnMod.startChapterQuiz && apiAlive) {
      await awaitBounded(learnMod.startChapterQuiz("10"), 10000, signal);
    }
    if (signal.aborted || !(await delayWithAbort(4500, signal))) return;

    stopDemo(false);
  }

  if (heroDemoBtn) heroDemoBtn.addEventListener("click", startDemo);
  if (demoStopBtn) demoStopBtn.addEventListener("click", () => stopDemo(true));

  /* ========================================================================
     8. Global Search (Ctrl+K)
     ======================================================================== */

  function initGlobalSearch() {
    const input = document.getElementById("globalSearchInput");
    const box = document.getElementById("globalSearchResults");
    const wrap = document.getElementById("globalSearchWrap");
    if (!input || !box || !wrap) return;

    const CHAPTERS = DATA.CHAPTERS || [];
    const SOURCES = DATA.SOURCES || [];
    const GLOSSARY = DATA.GLOSSARY || [];
    const METHODS = DATA.METHODS || [];

    input.addEventListener("input", () => {
      const q = input.value.trim().toLowerCase();
      if (!q) {
        box.hidden = true;
        return;
      }

      const lang = NEURO.getLang();
      const tr = TRANS[lang] || null;
      const idx = [];

      CHAPTERS.forEach((c, i) => {
        const m = getChapterMeta(c, lang);
        idx.push({
          type: t("tabAtlas"),
          title: m.title,
          desc: m.subtitle + " · " + c.intro,
          raw: c.title + " " + c.intro + " " + (c.key || []).join(" "),
          view: "atlas",
          ch: i,
          chapterId: c.id
        });
      });

      ((tr && tr.glossary) || GLOSSARY).forEach((g, i) => {
        idx.push({
          type: t("subGlossary"),
          title: g[0],
          desc: g[1],
          raw: (GLOSSARY[i] || []).join(" "),
          view: "learn",
          sub: "glossary",
          term: g[0]
        });
      });

      SOURCES.forEach((s) => {
        idx.push({
          type: t("subSources"),
          title: s.name,
          desc: s.use,
          raw: s.id,
          view: "research",
          sub: "sources",
          sourceId: s.id
        });
      });

      ((tr && tr.methods) || METHODS).forEach((m, i) => {
        idx.push({
          type: t("subMethods"),
          title: m[0],
          desc: m[1],
          raw: (METHODS[i] || []).join(" "),
          view: "research",
          sub: "methods",
          methodIdx: i
        });
      });

      const hits = idx
        .filter((x) => (x.title + " " + x.desc + " " + x.raw).toLowerCase().includes(q))
        .slice(0, 10);

      box.innerHTML = hits.length
        ? hits
            .map(
              (h, k) =>
                `<button type="button" class="search-item" data-hit="${k}"><small>${escapeHtml(
                  h.type
                )}</small><strong>${escapeHtml(h.title)}</strong><span>${escapeHtml(
                  h.desc.slice(0, 130)
                )}…</span></button>`
            )
            .join("")
        : `<div style="padding:12px" class="muted">${escapeHtml(t("noSearchHit"))}</div>`;

      box.hidden = false;

      box.querySelectorAll("[data-hit]").forEach((btn, k) => {
        btn.addEventListener("click", () => {
          const item = hits[k];
          box.hidden = true;
          switchView(item.view, true, { sub: item.sub, chapterId: item.chapterId });

          if (item.sub === "glossary" && item.term) {
            const learnMod = NEURO.getModule("learn");
            if (learnMod.focusGlossary) learnMod.focusGlossary(item.term);
          } else if (item.sub === "methods" && Number.isInteger(item.methodIdx)) {
            const resMod = NEURO.getModule("research");
            if (resMod.focusMethod) resMod.focusMethod(item.methodIdx);
          } else if (item.sub === "sources" && item.sourceId) {
            const resMod = NEURO.getModule("research");
            if (resMod.focusSource) resMod.focusSource(item.sourceId);
          }
        });
      });
    });

    document.addEventListener("click", (e) => {
      if (!wrap.contains(e.target)) box.hidden = true;
    });

    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        input.focus();
      }
      if (e.key === "Escape") {
        box.hidden = true;
        closeDrawer();
        if (demoRunning) stopDemo(true);
      }
    });
  }

  /* ========================================================================
     9. Real API Status & PWA Registration
     ======================================================================== */

  async function checkApiStatus() {
    if (!navigator.onLine) {
      lastStatusState = "offline";
      updateStatusText();
      return lastStatusState;
    }
    try {
      const r = await fetch("/api/status", { cache: "no-store" });
      if (!r.ok) throw new Error("Status error");
      const d = await r.json();
      if (d.status === "online" || d.status === "degraded" || d.status === "offline") {
        lastStatusState = d.status;
      } else {
        lastStatusState = d.ai_ready ? "online" : "offline";
      }
    } catch {
      lastStatusState = "offline";
    }
    updateStatusText();
    return lastStatusState;
  }

  window.addEventListener("online", () => {
    statusCheckPromise = checkApiStatus();
  });
  window.addEventListener("offline", () => {
    updateStatusText();
  });

  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "127.0.0.1" || location.hostname === "localhost")) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    });
  }

  NEURO.registerModule("ui", {
    onProgressChange: renderResumeBar
  });

  NEURO.switchView = switchView;
  NEURO.switchSubTab = switchSubTab;
  NEURO.jumpToChat = jumpToChat;
  NEURO.applyLanguage = applyLanguage;
  NEURO.syncFabVisibility = syncFabVisibility;
  NEURO.syncDocumentTitle = syncDocumentTitle;
  NEURO.getApiStatusState = () => lastStatusState;

  window.switchView = switchView;
  window.switchSubTab = switchSubTab;
  window.jumpToChat = jumpToChat;

  initConnectome();
  if (!prefersReducedMotion) requestAnimationFrame(stepConnectome);
  applyTheme(NEURO.getTheme());
  applyLanguage(NEURO.getLang());
  initGlobalSearch();
  statusCheckPromise = checkApiStatus();

  applyRouteFromLocation();

  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get("demo") === "1") {
      params.delete("demo");
      const qs = params.toString();
      const cleanUrl = window.location.pathname + (qs ? `?${qs}` : "") + (window.location.hash || "");
      history.replaceState(null, "", cleanUrl);
      const launchDemo = () => setTimeout(() => startDemo(), 80);
      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", launchDemo, { once: true });
      } else {
        launchDemo();
      }
    }
  } catch {
    // Ignore URL param errors
  }
})();