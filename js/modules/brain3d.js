/* ==========================================================================
   NEUROATLAS — Interactive 3D Anatomical Brain Explorer
   Real BodyParts3D GLB Mesh + 3 Modes (Atlas / X-Ray Connectome / Cajal Ink)
   + 6 Camera Views + Auto-Spin + Agentic Highlight + Open by Default
   ========================================================================== */

(function () {
  "use strict";

  const NEURO = window.NEURO;
  const { DATA, escapeHtml, t, getChapterMeta } = NEURO;

  const THREE_BASE = "https://cdn.jsdelivr.net/npm/three@0.128.0";
  const SCRIPT_URLS = [
    `${THREE_BASE}/build/three.min.js`,
    `${THREE_BASE}/examples/js/controls/OrbitControls.js`,
    `${THREE_BASE}/examples/js/loaders/GLTFLoader.js`,
    `${THREE_BASE}/examples/js/loaders/DRACOLoader.js`
  ];
  const DRACO_DECODER_PATH = `${THREE_BASE}/examples/js/libs/draco/gltf/`;
  const BRAIN_GLB_URL =
    "https://cdn.jsdelivr.net/gh/organui/brain-3d@e2f8c172716d8f4e8db6080b7d23f38fabe3add8/public/models/brain.glb";

  const REGIONS = [
    {
      id: "frontal",
      chId: "06",
      color: 0xd98a78,
      camPos: [0.65, 0.45, 3.1],
      sci: "Frontal Lobe",
      en: ["Frontal Lobe", "Executive control, planning, reasoning, working memory, and voluntary movement initiation."],
      fa: ["لوب پیشانی", "مرکز کارکردهای اجرایی، برنامه‌ریزی، استدلال، حافظه کاری و آغاز حرکات ارادی."],
      tr: ["Frontal Lob", "Yürütücü işlevler, planlama, akıl yürütme, çalışma belleği ve istemli hareket başlatma."]
    },
    {
      id: "parietal",
      chId: "07",
      color: 0xd4a96a,
      camPos: [0.85, 2.75, -0.55],
      sci: "Parietal Lobe",
      en: ["Parietal Lobe", "Integrates touch, spatial awareness, body position, and multisensory attention."],
      fa: ["لوب آهیانه‌ای", "یکپارچه‌سازی حس پیکری، درک فضایی، موقعیت بدن و توجه چندحسی."],
      tr: ["Parietal Lob", "Dokunma, mekânsal farkındalık, vücut konumu ve çoklu duyusal dikkati bütünleştirir."]
    },
    {
      id: "temporal",
      chId: "06",
      color: 0x74a899,
      camPos: [3.15, 0.15, 0.45],
      sci: "Temporal Lobe",
      en: ["Temporal Lobe", "Auditory processing, language comprehension, object recognition, and medial-temporal memory links."],
      fa: ["لوب گیجگاهی", "پردازش شنوایی، درک زبان، بازشناسی اشیا و ارتباط با شبکه‌های حافظه در لوب گیجگاهی میانی."],
      tr: ["Temporal Lob", "İşitsel işleme, dil anlama, nesne tanıma ve mediyal temporal bellek bağlantıları."]
    },
    {
      id: "occipital",
      chId: "16",
      color: 0x7f93bd,
      camPos: [0.55, 0.35, -3.15],
      sci: "Occipital Lobe",
      en: ["Occipital Lobe", "Primary and associative visual cortex processing edges, motion, depth, and color."],
      fa: ["لوب پس‌سری", "قشر بینایی اولیه و ارتباطی برای پردازش خطوط، حرکت، عمق و رنگ."],
      tr: ["Oksipital Lob", "Kenar, hareket, derinlik ve rengi işleyen birincil ve asosiyasyon görme korteksi."]
    },
    {
      id: "cerebellum",
      chId: "11",
      color: 0xc27b8a,
      camPos: [1.55, -1.1, -2.65],
      sci: "Cerebellum",
      en: ["Cerebellum", "Motor coordination, timing, predictive error correction, and procedural learning."],
      fa: ["مخچه", "هماهنگی ظریف حرکات، زمان‌بندی، پیش‌بینی خطا، تعادل و یادگیری حرکتی."],
      tr: ["Beyincik", "Motor koordinasyon, zamanlama, öngörüsel hata düzeltme ve motor öğrenme."]
    },
    {
      id: "brainstem",
      chId: "12",
      color: 0xd9c2a3,
      camPos: [1.35, -1.65, 2.25],
      sci: "Brainstem",
      en: ["Brainstem", "Midbrain, pons, and medulla—relaying tracts and regulating breathing, heart rate, and arousal."],
      fa: ["ساقه مغز", "مغز میانی، پل مغزی و بصل‌النخاع؛ تنظیم تنفس، ضربان قلب، هوشیاری و اعصاب جمجمه‌ای."],
      tr: ["Beyin Sapı", "Orta beyin, pons ve medulla; solunum, kalp hızı, uyanıklık ve kraniyal sinir yolları."]
    }
  ];

  const SUBPART_RULES = [
    {
      key: "hippocampus",
      chId: "10",
      re: /hippocamp/,
      region: "temporal",
      isDeep: true,
      sci: "Hippocampus",
      fa: "هیپوکامپ",
      tr: "Hipokampus",
      descEn: "Medial temporal structure critical for forming and organizing declarative memories and spatial navigation.",
      descFa: "ساختاری در لوب گیجگاهی میانی که برای شکل‌گیری و سازماندهی حافظه‌های اخباری و ناوبری فضایی حیاتی است.",
      descTr: "Bildirimsel belleklerin oluşturulması, düzenlenmesi ve mekânsal yön bulma için kritik mediyal temporal yapı."
    },
    {
      key: "amygdala",
      chId: "10",
      re: /amygdal/,
      region: "temporal",
      isDeep: true,
      sci: "Amygdala",
      fa: "آمیگدال",
      tr: "Amigdala",
      descEn: "Almond-shaped limbic nuclei processing emotional salience, fear learning, threat detection, and emotional memory modulation.",
      descFa: "مجموعه‌ای از هسته‌های لیمبیک مسئول پردازش هیجان، پاسخ ترس، تشخیص تهدید و تعدیل حافظه هیجانی.",
      descTr: "Duygusal belirginlik, korku öğrenmesi, tehdit algılama ve duygusal bellek düzenlemesinde görevli limbik çekirdek grubu."
    },
    {
      key: "thalamus",
      chId: "08",
      re: /thalam/,
      region: "brainstem",
      isDeep: true,
      sci: "Thalamus",
      fa: "تالاموس",
      tr: "Talamus",
      descEn: "Central relay and coordination hub routing sensory and motor signals to the cerebral cortex and regulating arousal.",
      descFa: "ایستگاه مرکزی تقویت و هماهنگی که پیام‌های حسی و حرکتی را به قشر مغز هدایت کرده و در هوشیاری نقش دارد.",
      descTr: "Duyu ve motor sinyallerini serebral kortekse yönlendiren ve uyanıklığı düzenleyen merkezi aktarım istasyonu."
    },
    {
      key: "hypothalamus",
      chId: "08",
      re: /hypothalam/,
      region: "brainstem",
      isDeep: true,
      sci: "Hypothalamus",
      fa: "هیپوتالاموس",
      tr: "Hipotalamus",
      descEn: "Homeostatic control center coordinating body temperature, hunger, thirst, circadian rhythms, stress, and pituitary hormones.",
      descFa: "مرکز تنظیم هموستاز بدن شامل دمای بدن، گرسنگی، تشنگی، ریتم شبانه‌روزی، پاسخ استرس و هورمون‌های هیپوفیز.",
      descTr: "Vücut ısısı, açlık, susuzluk, sirkadiyen ritimler, stres ve hipofiz hormonlarını koordine eden homeostatik merkez."
    },
    {
      key: "corpus_callosum",
      chId: "06",
      re: /callos/,
      region: "frontal",
      isDeep: true,
      sci: "Corpus Callosum",
      fa: "جسم پینه‌ای",
      tr: "Korpus Kallozum",
      descEn: "Largest white-matter commissural tract connecting left and right cerebral hemispheres for interhemispheric integration.",
      descFa: "بزرگ‌ترین دسته الیاف ماده سفید که دو نیمکره چپ و راست مغز را برای تبادل و یکپارچه‌سازی اطلاعات متصل می‌کند.",
      descTr: "Sağ ve sol beyin yarımkürelerini birbirine bağlayarak bilgi paylaşımını sağlayan en büyük beyaz madde yolu."
    },
    {
      key: "fornix",
      chId: "10",
      re: /fornix/,
      region: "temporal",
      isDeep: true,
      sci: "Fornix",
      fa: "فورنیکس (طاق مغزی)",
      tr: "Forniks",
      descEn: "C-shaped white-matter bundle carrying hippocampal output signals toward the mammillary bodies and diencephalon.",
      descFa: "مسیر قوسی ماده سفید که خروجی‌های هیپوکامپ را به اجسام پستانی و دیانسفالون منتقل می‌کند.",
      descTr: "Hipokampus çıktılarını mamiller cisimlere ve diensefalona taşıyan C biçimli beyaz madde demeti."
    },
    {
      key: "ventricles",
      chId: "05",
      re: /ventric|aqueduct/,
      region: "temporal",
      isDeep: true,
      sci: "Ventricular System",
      fa: "بطن‌های مغزی",
      tr: "Ventriküler Sistem",
      descEn: "Interconnected cavities producing and circulating cerebrospinal fluid (CSF) to cushion and protect the CNS.",
      descFa: "حفره‌های به هم پیوسته که مایع مغزی-نخاعی (CSF) را تولید و به گردش درمی‌آورند تا از مغز محافظت کنند.",
      descTr: "Merkezi sinir sistemini korumak için beyin omurilik sıvısı (BOS) üreten ve dolaştıran bağlantılı boşluklar."
    },
    {
      key: "basal_ganglia",
      chId: "09",
      re: /caudate|putamen|pallid|striat/,
      region: "frontal",
      isDeep: true,
      sci: "Basal Ganglia",
      fa: "عقده‌های قاعده‌ای",
      tr: "Bazal Gangliyonlar",
      descEn: "Subcortical nuclei loops involved in action selection, movement scaling, habit learning, and motivation.",
      descFa: "حلقه‌های هسته‌ای زیرقشری درگیر در انتخاب حرکت، تنظیم دامنه حرکت، یادگیری عادت و انگیزش.",
      descTr: "Eylem seçimi, hareket ölçekleme, alışkanlık öğrenmesi ve motivasyonda rol oynayan subkortikal çekirdek döngüleri."
    },
    {
      key: "cingulate",
      chId: "10",
      re: /cingul/,
      region: "frontal",
      isDeep: true,
      sci: "Cingulate Cortex",
      fa: "قشر سینگولیت",
      tr: "Singulat Korteks",
      descEn: "Medial cortical band linking emotion, attention, conflict monitoring, pain processing, and motivation.",
      descFa: "ناحیه قشری میانی که هیجان، توجه، پایش تعارض، پردازش درد و انگیزش را به هم پیوند می‌دهد.",
      descTr: "Duygu, dikkat, çatışma izleme, ağrı işleme ve motivasyonu birbirine bağlayan mediyal kortikal bölge."
    },
    {
      key: "insula",
      chId: "06",
      re: /insula/,
      region: "temporal",
      isDeep: false,
      sci: "Insular Cortex",
      fa: "قشر اینسولا",
      tr: "İnsular Korteks",
      descEn: "Deep cortical region integrating interoception (internal bodily states), taste, pain, empathy, and salience.",
      descFa: "ناحیه قشری عمقی برای یکپارچه‌سازی حس درونی بدن، چشایی، درد، همدلی و برجستگی محرک‌ها.",
      descTr: "İçsel beden duyumu (interosepsiyon), tat, ağrı, empati ve belirginliği bütünleştiren derin kortikal alan."
    },
    {
      key: "pons",
      chId: "12",
      re: /pons/,
      region: "brainstem",
      isDeep: true,
      sci: "Pons",
      fa: "پل مغزی",
      tr: "Pons",
      descEn: "Brainstem bridge relaying cortex–cerebellum signals and housing cranial nerve and breathing-regulation nuclei.",
      descFa: "بخش میانی ساقه مغز که پیام‌های قشر مغز و مخچه را منتقل کرده و در تنظیم تنفس و اعصاب جمجمه‌ای نقش دارد.",
      descTr: "Korteks–beyincik sinyallerini aktaran, solunum ve kraniyal sinir çekirdeklerini barındıran beyin sapı bölümü."
    },
    {
      key: "medulla",
      chId: "12",
      re: /medulla/,
      region: "brainstem",
      isDeep: true,
      sci: "Medulla Oblongata",
      fa: "بصل‌النخاع",
      tr: "Medulla Oblongata",
      descEn: "Lower brainstem center regulating vital autonomic rhythms including breathing, heart rate, and blood pressure.",
      descFa: "بخش پایینی ساقه مغز که عملکردهای حیاتی خودکار مانند تنفس، ضربان قلب و فشار خون را تنظیم می‌کند.",
      descTr: "Solunum, kalp hızı ve kan basıncı gibi hayati otonom işlevleri düzenleyen alt beyin sapı merkezi."
    },
    {
      key: "midbrain",
      chId: "12",
      re: /midbrain|mesencephal/,
      region: "brainstem",
      isDeep: true,
      sci: "Midbrain",
      fa: "مغز میانی",
      tr: "Orta Beyin",
      descEn: "Upper brainstem region involved in eye movements, visual/auditory orienting, arousal, and dopamine pathways.",
      descFa: "بخش بالایی ساقه مغز درگیر در حرکات چشم، جهت‌یابی بینایی/شنوایی، هوشیاری و مسیرهای دوپامینی.",
      descTr: "Göz hareketleri, görsel/işitsel yönelim, uyanıklık ve dopamin yolaklarında görevli üst beyin sapı bölümü."
    }
  ];

  const CAMERA_VIEWS = {
    front: [0, 0.2, 3.25],
    top: [0, 3.25, 0.14],
    bottom: [0, -3.25, 0.14],
    side: [3.25, 0.18, 0],
    back: [0, 0.2, -3.25],
    reset: [2.35, 0.88, 2.35]
  };

  const panelEl = document.getElementById("brain3dPanel");
  const bodyEl = document.getElementById("brain3dBody");
  const toggleBtn = document.getElementById("brain3dToggleBtn");
  const spinBtn = document.getElementById("brain3dSpinBtn");
  const modesWrap = document.getElementById("brain3dModes");
  const viewsWrap = document.getElementById("brain3dViews");
  const stageEl = document.getElementById("brain3dStage");
  const canvasEl = document.getElementById("brain3dCanvas");
  const loadingEl = document.getElementById("brain3dLoading");
  const loadPctEl = document.getElementById("brain3dLoadPct");
  const stageBadgeEl = document.getElementById("brain3dStageBadge");
  const pillsEl = document.getElementById("brain3dPills");
  const cardEl = document.getElementById("brain3dCard");

  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // PERF: Defer loading Three.js (600KB+ from CDN) until the page is fully loaded
  // AND the 3D panel is actually visible in the viewport. This prevents the 3D
  // library from competing with layout.css, fonts, and main JS for bandwidth on
  // first paint, which is what was killing FCP/LCP on mobile.
  let pageLoaded = document.readyState === "complete";
  if (!pageLoaded) {
    window.addEventListener("load", () => {
      pageLoaded = true;
      maybeStartBrain(60);
    }, { once: true });
  }

  let isExpanded = true;
  let activeRegionId = "frontal";
  let focusedRegionId = null;
  let selectedSubpart = null;
  let currentMode = "atlas";
  let autoSpin = !prefersReducedMotion;

  let depsPromise = null;
  let isBooting = false;
  let sceneReady = false;
  let fallbackMode = false;
  let bootTimeoutId = null;

  let renderer = null;
  let scene = null;
  let camera = null;
  let controls = null;
  let brainRoot = null;
  let allMeshes = [];
  let wireOverlays = [];
  let connectome = null;
  let targetCamPos = null;
  let pendingCamCoords = null;
  let rafId = null;
  let lastFrameTime = performance.now();

  if (bodyEl && !isExpanded) {
    bodyEl.classList.add("hidden");
  }

  function clearBootTimeout() {
    if (bootTimeoutId) {
      clearTimeout(bootTimeoutId);
      bootTimeoutId = null;
    }
  }

  function getRegion(id) {
    return REGIONS.find((r) => r.id === id) || REGIONS[0];
  }

  function getSubpartRule(key) {
    return SUBPART_RULES.find((r) => r.key === key) || null;
  }

  function getRegionText(region) {
    const lang = NEURO.getLang();
    return region[lang] || region.en;
  }

  function getSubpartDescription(subpart, lang) {
    if (!subpart) return "";
    const rule = getSubpartRule(subpart.key);
    const src = rule || subpart;
    if (lang === "fa") return src.descFa || src.descEn || "";
    if (lang === "tr") return src.descTr || src.descEn || "";
    return src.descEn || "";
  }

  function formatDisplayTitle(region, subpart) {
    const lang = NEURO.getLang();
    if (subpart) {
      const loc = subpart[lang] || subpart.sci;
      if (lang === "en" || loc.toLowerCase() === subpart.sci.toLowerCase()) {
        return subpart.sci;
      }
      return `${loc} · ${subpart.sci}`;
    }
    const loc = getRegionText(region)[0];
    if (lang === "en" || loc.toLowerCase() === region.sci.toLowerCase()) {
      return region.sci;
    }
    return `${loc} · ${region.sci}`;
  }

  function isDarkThemeActive() {
    const themeId = NEURO.getTheme ? NEURO.getTheme() : document.documentElement.dataset.theme || "neuroglass";
    if (["neuroglass", "cyber", "obsidian", "ocean", "oscilloscope"].includes(themeId)) return true;
    if (["botanical", "paper", "light", "bauhaus"].includes(themeId)) return false;
    const bg = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
    const m = bg.match(/^#([0-9a-f]{6})$/i);
    if (!m) return false;
    const n = parseInt(m[1], 16);
    const lum = (((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114) / 255;
    return lum < 0.45;
  }

  function parseThemeHex(varName, fallbackHex) {
    const val = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
    if (/^#[0-9a-f]{6}$/i.test(val)) return parseInt(val.slice(1), 16);
    if (/^#[0-9a-f]{3}$/i.test(val)) {
      const e = val.slice(1).split("").map((c) => c + c).join("");
      return parseInt(e, 16);
    }
    return fallbackHex;
  }

  function findChapterIdx(chId) {
    return (DATA.CHAPTERS || []).findIndex((c) => c.id === chId);
  }

  function renderStageBadge() {
    if (!stageBadgeEl) return;
    if (!focusedRegionId && !selectedSubpart) {
      stageBadgeEl.textContent = "";
      if (canvasEl) canvasEl.setAttribute("aria-label", t("brain3dTitle"));
      return;
    }
    const region = getRegion(focusedRegionId || activeRegionId);
    const title = formatDisplayTitle(region, selectedSubpart);
    stageBadgeEl.textContent = title;
    if (canvasEl) canvasEl.setAttribute("aria-label", `${t("brain3dTitle")}: ${title}`);
  }

  function renderPillsAndCard() {
    const lang = NEURO.getLang();
    const region = getRegion(activeRegionId);
    const pair = getRegionText(region);
    const subRule = selectedSubpart ? getSubpartRule(selectedSubpart.key) : null;
    const activeChId = (subRule && subRule.chId) || region.chId;
    const descText = selectedSubpart ? getSubpartDescription(selectedSubpart, lang) || pair[1] : pair[1];
    const titleText = formatDisplayTitle(region, selectedSubpart);
    const chIdx = findChapterIdx(activeChId);
    const chObj = chIdx >= 0 ? DATA.CHAPTERS[chIdx] : null;
    const chTitle = chObj ? `${chObj.id} · ${getChapterMeta(chObj, lang).title}` : activeChId;

    if (pillsEl) {
      pillsEl.innerHTML = REGIONS.map((r) => {
        const label = getRegionText(r)[0];
        return `<button type="button" class="brain3d-pill ${
          r.id === region.id ? "active" : ""
        }" data-region="${escapeHtml(r.id)}">${escapeHtml(label)}</button>`;
      }).join("");
    }

    if (cardEl) {
      cardEl.innerHTML = `<div class="tag">${escapeHtml(t("chapterWord"))} ${escapeHtml(
        activeChId
      )}</div><strong style="font-size:1.02rem;display:block">${escapeHtml(
        titleText
      )}</strong><p class="muted" style="margin:6px 0 12px">${escapeHtml(
        descText
      )}</p><p class="muted" style="font-size:0.78rem;margin-bottom:10px">${escapeHtml(
        chTitle
      )}</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn-primary" data-b3d-open="${chIdx}">${escapeHtml(
        t("brain3dOpenChBtn")
      )}</button><button type="button" class="btn-ghost" data-b3d-ai="${escapeHtml(
        region.id
      )}">${escapeHtml(t("brain3dAskAiBtn"))}</button></div>`;
    }

    renderStageBadge();
    if (fallbackMode) renderFallbackSvg();
  }

  function updateSpinBtnUI() {
    if (!spinBtn) return;
    spinBtn.classList.toggle("active", autoSpin);
    spinBtn.setAttribute("aria-pressed", autoSpin ? "true" : "false");
  }

  function setModeUI(modeKey) {
    currentMode = modeKey;
    if (modesWrap) {
      modesWrap.querySelectorAll("[data-b3d-mode]").forEach((b) => {
        b.classList.toggle("active", b.dataset.b3dMode === modeKey);
      });
    }
    applyVisualStyle();
  }

  function renderFallbackSvg() {
    clearBootTimeout();
    if (!stageEl) return;
    fallbackMode = true;
    if (loadingEl) loadingEl.hidden = true;
    if (canvasEl) canvasEl.style.display = "none";

    let box = stageEl.querySelector(".brain3d-fallback");
    if (!box) {
      box = document.createElement("div");
      box.className = "brain3d-fallback";
      stageEl.insertBefore(box, stageEl.firstChild);
    }

    const isActive = (id) => (activeRegionId === id ? "1" : "0.52");
    box.innerHTML = `<svg viewBox="0 0 320 220" width="100%" height="100%" style="max-width:320px" role="img" aria-label="Interactive Brain Diagram">
      <g stroke="currentColor" stroke-width="2" style="cursor:pointer">
        <path data-svg-reg="frontal" d="M68,118 C62,72 95,38 148,38 L152,102 L105,126 Z" fill="#d98a78" opacity="${isActive("frontal")}"/>
        <path data-svg-reg="parietal" d="M148,38 C202,36 244,58 254,96 L188,108 L152,102 Z" fill="#d4a96a" opacity="${isActive("parietal")}"/>
        <path data-svg-reg="occipital" d="M254,96 C268,125 256,154 226,162 L195,128 L188,108 Z" fill="#7f93bd" opacity="${isActive("occipital")}"/>
        <path data-svg-reg="temporal" d="M105,126 L152,102 L195,128 C184,158 134,162 105,126 Z" fill="#74a899" opacity="${isActive("temporal")}"/>
        <ellipse data-svg-reg="cerebellum" cx="212" cy="172" rx="34" ry="20" fill="#c27b8a" opacity="${isActive("cerebellum")}"/>
        <path data-svg-reg="brainstem" d="M156,154 L176,154 L182,208 L160,208 Z" fill="#d9c2a3" opacity="${isActive("brainstem")}"/>
      </g>
    </svg>`;

    box.querySelectorAll("[data-svg-reg]").forEach((el) => {
      el.addEventListener("click", () => {
        selectedSubpart = null;
        focusedRegionId = el.getAttribute("data-svg-reg");
        selectRegion(focusedRegionId, false);
      });
    });
  }

  function loadScriptOnce(url) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${url}"]`);
      if (existing) {
        if (existing.dataset.loaded === "1") return resolve();
        existing.addEventListener("load", resolve, { once: true });
        existing.addEventListener("error", () => reject(new Error(url)), { once: true });
        return;
      }
      const s = document.createElement("script");
      s.src = url;
      s.async = false;
      s.onload = () => {
        s.dataset.loaded = "1";
        resolve();
      };
      s.onerror = () => reject(new Error(`Failed to load ${url}`));
      document.head.appendChild(s);
    });
  }

  function loadThreeDependencies() {
    if (window.THREE && window.THREE.OrbitControls && window.THREE.GLTFLoader && window.THREE.DRACOLoader) {
      return Promise.resolve(window.THREE);
    }
    if (depsPromise) return depsPromise;

    depsPromise = SCRIPT_URLS.reduce(
      (chain, url) => chain.then(() => loadScriptOnce(url)),
      Promise.resolve()
    ).then(() => {
      if (!window.THREE || !window.THREE.GLTFLoader || !window.THREE.OrbitControls) {
        throw new Error("Three.js extensions missing");
      }
      return window.THREE;
    });
    return depsPromise;
  }

  function classifyMesh(mesh, rootBox) {
    const rawName = (mesh.name || (mesh.parent && mesh.parent.name) || "").trim();
    const lower = rawName.toLowerCase();

    for (const rule of SUBPART_RULES) {
      if (rule.re.test(lower)) {
        return {
          regionId: rule.region,
          isDeep: rule.isDeep,
          subpart: {
            key: rule.key,
            chId: rule.chId,
            sci: rule.sci,
            fa: rule.fa,
            tr: rule.tr,
            descEn: rule.descEn,
            descFa: rule.descFa,
            descTr: rule.descTr
          }
        };
      }
    }

    if (/front/.test(lower)) return { regionId: "frontal", isDeep: false, subpart: null };
    if (/pariet/.test(lower)) return { regionId: "parietal", isDeep: false, subpart: null };
    if (/tempor/.test(lower)) return { regionId: "temporal", isDeep: false, subpart: null };
    if (/occip/.test(lower)) return { regionId: "occipital", isDeep: false, subpart: null };
    if (/cerebell/.test(lower)) return { regionId: "cerebellum", isDeep: false, subpart: null };
    if (/stem|brainstem/.test(lower)) return { regionId: "brainstem", isDeep: true, subpart: null };

    const THREE = window.THREE;
    const b = new THREE.Box3().setFromObject(mesh);
    const c = b.getCenter(new THREE.Vector3());
    const s = b.getSize(new THREE.Vector3());
    const rs = rootBox.getSize(new THREE.Vector3());
    const nx = c.x / (rs.x * 0.5 || 1);
    const ny = c.y / (rs.y * 0.5 || 1);
    const nz = c.z / (rs.z * 0.5 || 1);

    const isInner =
      Math.abs(nx) < 0.45 &&
      Math.abs(ny) < 0.48 &&
      Math.abs(nz) < 0.52 &&
      s.length() < rs.length() * 0.45;

    if (ny < -0.34 && Math.abs(nx) < 0.34 && Math.abs(nz) < 0.45) {
      return { regionId: "brainstem", isDeep: true, subpart: null };
    }
    if (ny < -0.15 && nz < -0.18) {
      return { regionId: "cerebellum", isDeep: false, subpart: null };
    }
    if (isInner) {
      return { regionId: "temporal", isDeep: true, subpart: null };
    }
    if (nz > 0.16) return { regionId: "frontal", isDeep: false, subpart: null };
    if (nz < -0.4) return { regionId: "occipital", isDeep: false, subpart: null };
    if (ny < 0.04 && Math.abs(nx) > 0.32) return { regionId: "temporal", isDeep: false, subpart: null };
    return { regionId: "parietal", isDeep: false, subpart: null };
  }

  function buildConnectome(THREE, parentGroup) {
    const hubs = [
      new THREE.Vector3(-0.34, 0.2, 0.68),
      new THREE.Vector3(0.34, 0.2, 0.68),
      new THREE.Vector3(-0.42, 0.45, -0.1),
      new THREE.Vector3(0.42, 0.45, -0.1),
      new THREE.Vector3(-0.48, -0.1, 0.08),
      new THREE.Vector3(0.48, -0.1, 0.08),
      new THREE.Vector3(-0.24, 0.12, -0.78),
      new THREE.Vector3(0.24, 0.12, -0.78),
      new THREE.Vector3(0, -0.4, -0.45),
      new THREE.Vector3(0, -0.22, 0.05)
    ];

    const group = new THREE.Group();
    const lineMat = new THREE.LineBasicMaterial({ color: 0x2ee6b8, transparent: true, opacity: 0.68 });
    const pulseMat = new THREE.MeshBasicMaterial({ color: 0xffca63 });
    const pulseGeo = new THREE.SphereGeometry(0.025, 8, 8);
    const pulses = [];

    const pairs = [
      [0, 2], [1, 3], [0, 4], [1, 5], [2, 6], [3, 7], [0, 1], [2, 3],
      [4, 6], [5, 7], [6, 8], [7, 8], [0, 9], [1, 9], [4, 9], [5, 9], [8, 9]
    ];

    pairs.forEach(([a, b], idx) => {
      const mid = hubs[a].clone().add(hubs[b]).multiplyScalar(0.32);
      const curve = new THREE.QuadraticBezierCurve3(hubs[a], mid, hubs[b]);
      const lineGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(24));
      group.add(new THREE.Line(lineGeo, lineMat));
      const dot = new THREE.Mesh(pulseGeo, pulseMat);
      group.add(dot);
      pulses.push({ mesh: dot, curve, t: idx / pairs.length, speed: 0.34 + (idx % 3) * 0.1 });
    });

    group.visible = false;
    parentGroup.add(group);

    return {
      group,
      lineMat,
      pulseMat,
      update(dt) {
        pulses.forEach((p) => {
          p.t = (p.t + dt * p.speed) % 1;
          p.mesh.position.copy(p.curve.getPoint(p.t));
        });
      }
    };
  }

  function applyVisualStyle() {
    if (!sceneReady) return;
    const dark = isDarkThemeActive();
    const accentHex = parseThemeHex("--accent", dark ? 0x2ee6b8 : 0x1d6f5f);
    const accent2Hex = parseThemeHex("--accent-2", dark ? 0xffd56b : 0xd96b1f);
    const cajalInkHex = dark ? accentHex : parseThemeHex("--text", 0x2a231c);
    const cajalFillHex = dark ? parseThemeHex("--bg-card-solid", 0x0e1d22) : 0xf2ead9;

    if (connectome) {
      connectome.group.visible = currentMode === "xray";
      connectome.lineMat.color.setHex(accentHex);
      connectome.pulseMat.color.setHex(accent2Hex);
    }

    wireOverlays.forEach((w) => {
      w.visible = currentMode === "cajal";
      w.material.color.setHex(cajalInkHex);
      w.material.opacity = dark ? 0.28 : 0.24;
    });

    allMeshes.forEach((mesh) => {
      const rk = mesh.userData.regionId;
      const subKey = mesh.userData.subpart ? mesh.userData.subpart.key : null;
      const region = getRegion(rk);
      const isDeep = mesh.userData.isDeep;

      const isSelected = selectedSubpart && selectedSubpart.key
        ? subKey === selectedSubpart.key || (!subKey && rk === focusedRegionId && isDeep)
        : focusedRegionId
        ? rk === focusedRegionId
        : false;

      if (currentMode === "atlas") {
        mesh.material.color.setHex(region.color);
        mesh.material.opacity = focusedRegionId ? (isSelected ? 1.0 : 0.15) : 1.0;
        mesh.material.depthWrite = !focusedRegionId || isSelected;
        mesh.material.emissive.setHex(isSelected ? 0x1c342c : 0x000000);
      } else if (currentMode === "xray") {
        mesh.material.color.setHex(isSelected || isDeep ? accent2Hex : accentHex);
        mesh.material.opacity = focusedRegionId
          ? (isSelected ? 0.9 : isDeep ? 0.35 : 0.1)
          : (isDeep ? 0.72 : 0.16);
        mesh.material.depthWrite = isSelected || isDeep;
        mesh.material.emissive.setHex(isSelected ? 0x1a4238 : 0x000000);
      } else {
        mesh.material.color.setHex(isSelected ? region.color : cajalFillHex);
        mesh.material.opacity = focusedRegionId ? (isSelected ? 1.0 : 0.38) : 1.0;
        mesh.material.depthWrite = true;
        mesh.material.emissive.setHex(0x000000);
      }
    });
  }

  function selectRegion(regionId, moveCamera = true) {
    const region = getRegion(regionId);
    activeRegionId = region.id;
    focusedRegionId = region.id;

    if (moveCamera && region.camPos) {
      autoSpin = false;
      updateSpinBtnUI();
      if (sceneReady) {
        if (brainRoot) brainRoot.rotation.y = 0;
        targetCamPos = new window.THREE.Vector3(region.camPos[0], region.camPos[1], region.camPos[2]);
      } else {
        pendingCamCoords = region.camPos;
      }
    }

    applyVisualStyle();
    renderPillsAndCard();
  }

  function highlightRegion(regionOrSubpartId) {
    const clean = String(regionOrSubpartId || "").trim().toLowerCase();
    if (!clean) return;

    if (!isExpanded && bodyEl) {
      isExpanded = true;
      bodyEl.classList.remove("hidden");
      syncUI();
      if (NEURO.getActiveView() === "atlas") {
        maybeStartBrain(40);
      }
    }

    const subRule = getSubpartRule(clean);
    if (subRule) {
      selectedSubpart = {
        key: subRule.key,
        chId: subRule.chId,
        sci: subRule.sci,
        fa: subRule.fa,
        tr: subRule.tr,
        descEn: subRule.descEn,
        descFa: subRule.descFa,
        descTr: subRule.descTr
      };
      if (subRule.isDeep && currentMode === "atlas") {
        setModeUI("xray");
      }
      selectRegion(subRule.region, true);
    } else {
      selectedSubpart = null;
      selectRegion(clean, true);
    }

    if (panelEl) {
      panelEl.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "nearest" });
    }
  }

  function setCameraView(viewKey) {
    const coords = CAMERA_VIEWS[viewKey];
    if (!coords || !sceneReady) return;
    autoSpin = false;
    updateSpinBtnUI();
    if (brainRoot) brainRoot.rotation.y = 0;
    targetCamPos = new window.THREE.Vector3(coords[0], coords[1], coords[2]);
  }

  function initAndLoadBrain(THREE) {
    if (!canvasEl || !stageEl || sceneReady || fallbackMode) return;

    const w = stageEl.clientWidth || 440;
    const h = stageEl.clientHeight || 330;

    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: true, alpha: true });
    } catch {
      renderFallbackSvg();
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(36, w / h, 0.05, 50);
    camera.position.set(CAMERA_VIEWS.reset[0], CAMERA_VIEWS.reset[1], CAMERA_VIEWS.reset[2]);

    controls = new THREE.OrbitControls(camera, canvasEl);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 1.45;
    controls.maxDistance = 6.2;

    const hemi = new THREE.HemisphereLight(0xfffaf0, 0x2c3b3e, 0.68);
    const key = new THREE.DirectionalLight(0xfff4e2, 1.05);
    key.position.set(4, 5.5, 4.5);
    const fill = new THREE.DirectionalLight(0x9ee7d8, 0.42);
    fill.position.set(-4, 1.5, -3);
    const rim = new THREE.DirectionalLight(0xffd2b3, 0.36);
    rim.position.set(0, -4, -4);
    scene.add(hemi, key, fill, rim);

    brainRoot = new THREE.Group();
    scene.add(brainRoot);

    const loader = new THREE.GLTFLoader();
    const draco = new THREE.DRACOLoader();
    draco.setDecoderPath(DRACO_DECODER_PATH);
    loader.setDRACOLoader(draco);

    loader.load(
      BRAIN_GLB_URL,
      (gltf) => {
        clearBootTimeout();
        if (fallbackMode) return;
        if (loadingEl) loadingEl.hidden = true;
        const model = gltf.scene;

        const box = new THREE.Box3().setFromObject(model);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const scale = 2.22 / (Math.max(size.x, size.y, size.z) || 1);
        model.scale.setScalar(scale);
        model.position.sub(center.multiplyScalar(scale));

        const normBox = new THREE.Box3().setFromObject(model);

        const rawMeshes = [];
        model.traverse((child) => {
          if (child.isMesh) rawMeshes.push(child);
        });

        allMeshes = [];
        wireOverlays = [];

        rawMeshes.forEach((child) => {
          const info = classifyMesh(child, normBox);
          child.userData.regionId = info.regionId;
          child.userData.isDeep = info.isDeep;
          child.userData.subpart = info.subpart;

          const reg = getRegion(info.regionId);
          child.material = new THREE.MeshPhysicalMaterial({
            color: reg.color,
            roughness: 0.46,
            metalness: 0.03,
            clearcoat: 0.12,
            clearcoatRoughness: 0.46,
            transparent: true,
            opacity: 1
          });
          allMeshes.push(child);

          const wireMat = new THREE.MeshBasicMaterial({
            color: 0x2a231c,
            wireframe: true,
            transparent: true,
            opacity: 0.24
          });
          const wireMesh = new THREE.Mesh(child.geometry, wireMat);
          wireMesh.visible = false;
          child.add(wireMesh);
          wireOverlays.push(wireMesh);
        });

        brainRoot.add(model);
        connectome = buildConnectome(THREE, brainRoot);
        sceneReady = true;
        if (pendingCamCoords) {
          brainRoot.rotation.y = 0;
          targetCamPos = new window.THREE.Vector3(pendingCamCoords[0], pendingCamCoords[1], pendingCamCoords[2]);
          pendingCamCoords = null;
        }
        applyVisualStyle();
        resizeBrainRenderer();
        if (!rafId) animateBrain();
      },
      (xhr) => {
        if (xhr.total && loadPctEl) {
          loadPctEl.textContent = `${Math.round((xhr.loaded / xhr.total) * 100)}%`;
        }
      },
      () => {
        renderFallbackSvg();
      }
    );

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downPos = null;
    let hovered = null;

    canvasEl.addEventListener("pointerdown", (e) => {
      downPos = { x: e.clientX, y: e.clientY };
    });

    canvasEl.addEventListener("pointermove", (e) => {
      if (!sceneReady || !allMeshes.length) return;
      const rect = canvasEl.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(allMeshes, false);
      const hit = hits.length ? hits[0].object : null;
      if (hovered !== hit) {
        hovered = hit;
        canvasEl.style.cursor = hovered ? "pointer" : "grab";
      }
    });

    canvasEl.addEventListener("pointerup", (e) => {
      if (!sceneReady || !downPos) return;
      if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 6) return;
      const rect = canvasEl.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(allMeshes, false);

      if (hits.length) {
        const mesh = hits[0].object;
        selectedSubpart = mesh.userData.subpart || null;
        selectRegion(mesh.userData.regionId, false);
      } else {
        focusedRegionId = null;
        selectedSubpart = null;
        applyVisualStyle();
        renderPillsAndCard();
      }
    });
  }

  function resizeBrainRenderer() {
    if (!renderer || !camera || !stageEl) return;
    const w = stageEl.clientWidth;
    const h = stageEl.clientHeight;
    if (w < 10 || h < 10) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }

  function animateBrain(now = performance.now()) {
    if (!renderer || !scene || !camera) return;
    if (!isExpanded || NEURO.getActiveView() !== "atlas") {
      rafId = null;
      return;
    }

    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
    lastFrameTime = now;

    if (sceneReady && brainRoot) {
      if (autoSpin && !prefersReducedMotion) {
        brainRoot.rotation.y += dt * 0.25;
      }
      if (targetCamPos) {
        camera.position.lerp(targetCamPos, 0.12);
        if (camera.position.distanceTo(targetCamPos) < 0.02) {
          camera.position.copy(targetCamPos);
          targetCamPos = null;
        }
      }
      if (connectome && currentMode === "xray") {
        connectome.update(dt);
      }
    }

    if (controls) controls.update();
    renderer.render(scene, camera);
    rafId = requestAnimationFrame(animateBrain);
  }

  function startBrain() {
    if (fallbackMode) return;
    if (sceneReady) {
      resizeBrainRenderer();
      if (!rafId) {
        lastFrameTime = performance.now();
        animateBrain();
      }
      return;
    }
    if (isBooting || renderer) return;
    isBooting = true;
    if (loadingEl) loadingEl.hidden = false;
    if (loadPctEl) loadPctEl.textContent = "";

    clearBootTimeout();
    bootTimeoutId = setTimeout(() => {
      if (!sceneReady && !fallbackMode) {
        renderFallbackSvg();
      }
    }, 12000);

    loadThreeDependencies()
      .then((THREE) => initAndLoadBrain(THREE))
      .catch(() => renderFallbackSvg());
  }

  // PERF: Only start loading the 3D brain AFTER:
  // 1. window.load has fired (fonts, layout, main JS already done)
  // 2. The atlas view is active and the panel is expanded
  // 3. The panel is actually inside the viewport (IntersectionObserver)
  // This avoids competing with FCP/LCP on the critical path.
  function panelInViewport(marginPx = 120) {
    if (!panelEl) return false;
    const rect = panelEl.getBoundingClientRect();
    return rect.top < window.innerHeight + marginPx && rect.bottom > -marginPx;
  }

  function maybeStartBrain(delayMs = 100) {
    if (!pageLoaded) return;
    if (NEURO.getActiveView() !== "atlas") return;
    if (!isExpanded) return;
    if (sceneReady || isBooting || fallbackMode) return;
    if (!panelInViewport()) return;

    clearTimeout(maybeStartBrain._t);
    maybeStartBrain._t = setTimeout(() => {
      if (panelInViewport()) startBrain();
    }, delayMs);
  }

  if (panelEl && "IntersectionObserver" in window) {
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0] && entries[0].isIntersecting) {
          maybeStartBrain(80);
        }
      },
      { rootMargin: "140px 0px" }
    );
    io.observe(panelEl);
  }

  if (modesWrap) {
    modesWrap.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-b3d-mode]");
      if (!btn) return;
      setModeUI(btn.dataset.b3dMode);
    });
  }

  if (viewsWrap) {
    viewsWrap.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-b3d-view]");
      if (!btn) return;
      const view = btn.dataset.b3dView;
      if (view === "reset") {
        focusedRegionId = null;
        selectedSubpart = null;
        applyVisualStyle();
        renderPillsAndCard();
      }
      setCameraView(view);
    });
  }

  if (spinBtn) {
    spinBtn.addEventListener("click", () => {
      autoSpin = !autoSpin;
      updateSpinBtnUI();
    });
  }

  if (pillsEl) {
    pillsEl.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-region]");
      if (!btn) return;
      selectedSubpart = null;
      selectRegion(btn.dataset.region, true);
    });
  }

  if (cardEl) {
    cardEl.addEventListener("click", (e) => {
      const openBtn = e.target.closest("[data-b3d-open]");
      if (openBtn) {
        const idx = +openBtn.dataset.b3dOpen;
        const atlasMod = NEURO.getModule("atlas");
        if (idx >= 0 && atlasMod.openChapter) {
          atlasMod.openChapter(idx);
          const contentEl = document.getElementById("chapterContent");
          if (contentEl) {
            contentEl.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "start" });
          }
        }
        return;
      }

      const aiBtn = e.target.closest("[data-b3d-ai]");
      if (aiBtn) {
        const region = getRegion(aiBtn.dataset.b3dAi);
        const subRule = selectedSubpart ? getSubpartRule(selectedSubpart.key) : null;
        const titleText = formatDisplayTitle(region, selectedSubpart);
        const enDesc = selectedSubpart ? getSubpartDescription(selectedSubpart, "en") : region.en[1];
        const chatMod = NEURO.getModule("chat");
        if (chatMod.askWithContext) {
          chatMod.askWithContext({
            displayText: `🧠 ${titleText}`,
            prompt: `${t("brain3dAskAiBtn")}: ${titleText}`,
            context: `Region: ${selectedSubpart ? selectedSubpart.sci + " (" + region.sci + ")" : region.sci} — ${enDesc} (Related Chapter ${(subRule && subRule.chId) || region.chId})`
          });
        }
      }
    });
  }

  if (toggleBtn && bodyEl) {
    toggleBtn.addEventListener("click", () => {
      isExpanded = !isExpanded;
      bodyEl.classList.toggle("hidden", !isExpanded);
      toggleBtn.textContent = isExpanded ? t("brain3dToggleHide") : t("brain3dToggleShow");
      toggleBtn.setAttribute("aria-expanded", isExpanded ? "true" : "false");
      if (isExpanded && NEURO.getActiveView() === "atlas") {
        maybeStartBrain(60);
      }
    });
  }

  const themeObserver = new MutationObserver(() => applyVisualStyle());
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"]
  });

  window.addEventListener("resize", resizeBrainRenderer);

  function syncUI() {
    if (toggleBtn) {
      toggleBtn.textContent = isExpanded ? t("brain3dToggleHide") : t("brain3dToggleShow");
      toggleBtn.setAttribute("aria-expanded", isExpanded ? "true" : "false");
    }
    updateSpinBtnUI();
    renderPillsAndCard();
  }

  NEURO.registerModule("brain3d", {
    highlightRegion,
    onLanguageChange: syncUI,
    onViewChange: (viewName) => {
      if (viewName === "atlas" && isExpanded && panelEl) {
        maybeStartBrain(80);
      }
    }
  });

  syncUI();
  if (NEURO.getActiveView() === "atlas" && isExpanded && panelEl) {
    maybeStartBrain(80);
  }
})();