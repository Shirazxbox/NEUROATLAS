/* ==========================================================================
   NEUROATLAS — Interactive 3D Brain Explorer (Lazy Three.js + SVG Fallback)
   ========================================================================== */

(function () {
  "use strict";

  const NEURO = window.NEURO;
  const { DATA, escapeHtml, t, getChapterMeta } = NEURO;

  const THREE_CDN = "https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js";

  const REGIONS = [
    {
      id: "frontal",
      chId: "06",
      color: 0xe07a5f,
      rotY: 0.35,
      rotX: 0.12,
      en: ["Frontal Lobe", "Executive control, planning, reasoning, working memory, and voluntary movement initiation."],
      fa: ["لوب پیشانی (Frontal Lobe)", "مرکز کارکردهای اجرایی، برنامه‌ریزی، استدلال، حافظه کاری و آغاز حرکات ارادی."],
      tr: ["Frontal Lob", "Yürütücü işlevler, planlama, akıl yürütme, çalışma belleği ve istemli hareket başlatma."]
    },
    {
      id: "parietal",
      chId: "07",
      color: 0x3b82f6,
      rotY: -0.45,
      rotX: 0.38,
      en: ["Parietal Lobe", "Integrates touch, spatial awareness, body position, and multisensory attention."],
      fa: ["لوب آهیانه‌ای (Parietal Lobe)", "یکپارچه‌سازی حس پیکری، درک فضایی، موقعیت بدن و توجه چندحسی."],
      tr: ["Parietal Lob", "Dokunma, mekânsal farkındalık, vücut konumu ve çoklu duyusal dikkati bütünleştirir."]
    },
    {
      id: "temporal",
      chId: "10",
      color: 0xd49b63,
      rotY: 1.35,
      rotX: 0.05,
      en: ["Temporal Lobe & Hippocampus", "Auditory processing, language comprehension, and medial-temporal memory consolidation."],
      fa: ["لوب گیجگاهی و هیپوکامپ", "پردازش شنوایی، درک زبان و تثبیت حافظه‌های جدید در ساختارهای گیجگاهی میانی."],
      tr: ["Temporal Lob ve Hipokampus", "İşitsel işleme, dil anlama ve mediyal temporal bellek pekiştirme merkezi."]
    },
    {
      id: "occipital",
      chId: "16",
      color: 0x10b981,
      rotY: 2.85,
      rotX: 0.08,
      en: ["Occipital Lobe", "Primary and associative visual cortex processing edges, motion, depth, and color."],
      fa: ["لوب پس‌سری (Occipital Lobe)", "قشر بینایی اولیه و ارتباطی برای پردازش خطوط، حرکت، عمق و رنگ."],
      tr: ["Oksipital Lob", "Kenar, hareket, derinlik ve rengi işleyen birincil ve asosiyasyon görme korteksi."]
    },
    {
      id: "cerebellum",
      chId: "11",
      color: 0x8b5cf6,
      rotY: 2.45,
      rotX: -0.25,
      en: ["Cerebellum", "Motor coordination, timing, predictive error correction, and procedural learning."],
      fa: ["مخچه (Cerebellum)", "هماهنگی ظریف حرکات، زمان‌بندی، پیش‌بینی خطا، تعادل و یادگیری حرکتی."],
      tr: ["Beyincik (Serebellum)", "Motor koordinasyon, zamanlama, öngörüsel hata düzeltme ve motor öğrenme."]
    },
    {
      id: "brainstem",
      chId: "12",
      color: 0x14b8a6,
      rotY: 0.65,
      rotX: -0.35,
      en: ["Brainstem", "Midbrain, pons, and medulla—relaying tracts and regulating breathing, heart rate, and arousal."],
      fa: ["ساقه مغز (Brainstem)", "مغز میانی، پل مغزی و بصل‌النخاع؛ تنظیم تنفس، ضربان قلب، هوشیاری و اعصاب جمجمه‌ای."],
      tr: ["Beyin Sapı", "Orta beyin, pons ve medulla; solunum, kalp hızı, uyanıklık ve kraniyal sinir yolları."]
    }
  ];

  const panelEl = document.getElementById("brain3dPanel");
  const bodyEl = document.getElementById("brain3dBody");
  const toggleBtn = document.getElementById("brain3dToggleBtn");
  const resetBtn = document.getElementById("brain3dResetBtn");
  const stageEl = document.getElementById("brain3dStage");
  const canvasEl = document.getElementById("brain3dCanvas");
  const pillsEl = document.getElementById("brain3dPills");
  const cardEl = document.getElementById("brain3dCard");

  let isExpanded = true;
  let activeRegionId = "frontal";
  let threePromise = null;
  let sceneReady = false;
  let fallbackMode = false;

  let renderer = null;
  let scene = null;
  let camera = null;
  let brainGroup = null;
  let regionMeshes = {};
  let rafId = null;

  let targetRotY = 0.4;
  let targetRotX = 0.12;
  let isDragging = false;
  let dragDistance = 0;
  let lastPointer = { x: 0, y: 0 };
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function getRegionText(region) {
    const lang = NEURO.getLang();
    return region[lang] || region.en;
  }

  function findChapterIdx(chId) {
    return (DATA.CHAPTERS || []).findIndex((c) => c.id === chId);
  }

  function renderPillsAndCard() {
    const region = REGIONS.find((r) => r.id === activeRegionId) || REGIONS[0];
    const pair = getRegionText(region);
    const chIdx = findChapterIdx(region.chId);
    const chObj = chIdx >= 0 ? DATA.CHAPTERS[chIdx] : null;
    const chTitle = chObj ? `${chObj.id} · ${getChapterMeta(chObj, NEURO.getLang()).title}` : region.chId;

    if (pillsEl) {
      pillsEl.innerHTML = REGIONS.map((r) => {
        const label = getRegionText(r)[0].split("(")[0].trim();
        return `<button type="button" class="brain3d-pill ${
          r.id === region.id ? "active" : ""
        }" data-region="${escapeHtml(r.id)}">${escapeHtml(label)}</button>`;
      }).join("");
    }

    if (cardEl) {
      cardEl.innerHTML = `<div class="tag">${escapeHtml(t("chapterWord"))} ${escapeHtml(
        region.chId
      )}</div><strong style="font-size:1.05rem;display:block">${escapeHtml(
        pair[0]
      )}</strong><p class="muted" style="margin:6px 0 12px">${escapeHtml(
        pair[1]
      )}</p><p class="muted" style="font-size:0.78rem;margin-bottom:10px">${escapeHtml(
        chTitle
      )}</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn-primary" data-b3d-open="${chIdx}">${escapeHtml(
        t("brain3dOpenChBtn")
      )}</button><button type="button" class="btn-ghost" data-b3d-ai="${escapeHtml(
        region.id
      )}">${escapeHtml(t("brain3dAskAiBtn"))}</button></div>`;
    }

    if (fallbackMode) renderFallbackSvg();
  }

  function highlightMesh(regionId) {
    Object.entries(regionMeshes).forEach(([id, meshes]) => {
      const selected = id === regionId;
      meshes.forEach((m) => {
        if (m.material) {
          m.material.emissiveIntensity = selected ? 0.45 : 0.1;
          m.material.opacity = selected ? 1 : 0.88;
        }
      });
    });
  }

  function selectRegion(regionId, rotateTo = true) {
    const region = REGIONS.find((r) => r.id === regionId);
    if (!region) return;
    activeRegionId = region.id;
    if (rotateTo) {
      targetRotY = region.rotY;
      targetRotX = region.rotX;
    }
    highlightMesh(region.id);
    renderPillsAndCard();
  }

  function renderFallbackSvg() {
    if (!stageEl) return;
    fallbackMode = true;
    const isActive = (id) => (activeRegionId === id ? "1" : "0.55");
    stageEl.innerHTML = `<div class="brain3d-fallback">
      <svg viewBox="0 0 320 220" width="100%" height="100%" style="max-width:320px" aria-label="Interactive Brain Diagram">
        <g stroke="currentColor" stroke-width="2" style="cursor:pointer">
          <path data-svg-reg="frontal" d="M68,118 C62,72 95,38 148,38 L152,102 L105,126 Z" fill="#e07a5f" opacity="${isActive("frontal")}"/>
          <path data-svg-reg="parietal" d="M148,38 C202,36 244,58 254,96 L188,108 L152,102 Z" fill="#3b82f6" opacity="${isActive("parietal")}"/>
          <path data-svg-reg="occipital" d="M254,96 C268,125 256,154 226,162 L195,128 L188,108 Z" fill="#10b981" opacity="${isActive("occipital")}"/>
          <path data-svg-reg="temporal" d="M105,126 L152,102 L195,128 C184,158 134,162 105,126 Z" fill="#d49b63" opacity="${isActive("temporal")}"/>
          <ellipse data-svg-reg="cerebellum" cx="212" cy="172" rx="34" ry="20" fill="#8b5cf6" opacity="${isActive("cerebellum")}"/>
          <path data-svg-reg="brainstem" d="M156,154 L176,154 L182,208 L160,208 Z" fill="#14b8a6" opacity="${isActive("brainstem")}"/>
        </g>
      </svg>
    </div>`;

    stageEl.querySelectorAll("[data-svg-reg]").forEach((el) => {
      el.addEventListener("click", () => selectRegion(el.getAttribute("data-svg-reg"), false));
    });
  }

  function loadThreeLibrary() {
    if (window.THREE) return Promise.resolve(window.THREE);
    if (threePromise) return threePromise;
    threePromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = THREE_CDN;
      s.async = true;
      s.onload = () => (window.THREE ? resolve(window.THREE) : reject(new Error("THREE missing")));
      s.onerror = () => reject(new Error("CDN unavailable"));
      document.head.appendChild(s);
    });
    return threePromise;
  }

  function sculptGeometry(geom, amp, freq, seed) {
    const pos = geom.attributes.position;
    const v = new window.THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const ridge =
        Math.sin(v.x * freq + seed) *
        Math.cos(v.y * (freq * 1.15) - seed) *
        Math.sin(v.z * freq + seed * 0.5);
      v.addScaledVector(v.clone().normalize(), ridge * amp);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    geom.computeVertexNormals();
    return geom;
  }

  function buildBrainScene(THREE) {
    if (!canvasEl || !stageEl || sceneReady) return;
    const w = stageEl.clientWidth || 420;
    const h = stageEl.clientHeight || 295;

    renderer = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 100);
    camera.position.set(0, 0.2, 5.1);

    scene.add(new THREE.AmbientLight(0xffffff, 0.72));
    const keyLight = new THREE.DirectionalLight(0xffffff, 0.85);
    keyLight.position.set(4, 5, 5);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x99e6ff, 0.4);
    rimLight.position.set(-4, -2, -3);
    scene.add(rimLight);

    brainGroup = new THREE.Group();
    scene.add(brainGroup);

    function makeMat(hex) {
      return new THREE.MeshStandardMaterial({
        color: hex,
        emissive: hex,
        emissiveIntensity: 0.1,
        roughness: 0.52,
        metalness: 0.08,
        transparent: true,
        opacity: 0.92
      });
    }

    function addPart(regionId, geom, scale, pos, seed) {
      const region = REGIONS.find((r) => r.id === regionId);
      const g = sculptGeometry(geom, 0.045, 7.5, seed);
      const mesh = new THREE.Mesh(g, makeMat(region.color));
      mesh.scale.set(scale[0], scale[1], scale[2]);
      mesh.position.set(pos[0], pos[1], pos[2]);
      mesh.userData.regionId = regionId;
      brainGroup.add(mesh);
      if (!regionMeshes[regionId]) regionMeshes[regionId] = [];
      regionMeshes[regionId].push(mesh);
    }

    [-1, 1].forEach((side, idx) => {
      // Frontal lobes (anterior)
      addPart("frontal", new THREE.SphereGeometry(0.68, 28, 22), [0.85, 0.96, 1.15], [side * 0.48, 0.34, 0.78], idx + 1.1);
      // Parietal lobes (superior-middle)
      addPart("parietal", new THREE.SphereGeometry(0.66, 28, 22), [0.88, 0.92, 1.0], [side * 0.5, 0.58, -0.22], idx + 2.4);
      // Temporal lobes (lateral-inferior)
      addPart("temporal", new THREE.SphereGeometry(0.52, 24, 18), [0.76, 0.65, 1.25], [side * 0.8, -0.14, 0.12], idx + 3.7);
      // Occipital lobes (posterior)
      addPart("occipital", new THREE.SphereGeometry(0.54, 24, 18), [0.82, 0.82, 0.92], [side * 0.42, 0.08, -1.02], idx + 4.9);
      // Cerebellum (bilobed inferior-posterior)
      addPart("cerebellum", new THREE.SphereGeometry(0.46, 24, 18), [1.05, 0.68, 0.8], [side * 0.42, -0.68, -0.78], idx + 6.2);
    });

    // Brainstem (midbrain, pons, medulla)
    const stemGeom = new THREE.CylinderGeometry(0.24, 0.16, 1.15, 22);
    const stemMat = makeMat(0x14b8a6);
    const stemMesh = new THREE.Mesh(stemGeom, stemMat);
    stemMesh.position.set(0, -0.82, -0.18);
    stemMesh.rotation.x = 0.25;
    stemMesh.userData.regionId = "brainstem";
    brainGroup.add(stemMesh);
    regionMeshes.brainstem = [stemMesh];

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();

    canvasEl.addEventListener("pointerdown", (e) => {
      isDragging = true;
      dragDistance = 0;
      lastPointer = { x: e.clientX, y: e.clientY };
      canvasEl.setPointerCapture?.(e.pointerId);
    });

    canvasEl.addEventListener("pointermove", (e) => {
      if (!isDragging) return;
      const dx = e.clientX - lastPointer.x;
      const dy = e.clientY - lastPointer.y;
      dragDistance += Math.hypot(dx, dy);
      targetRotY += dx * 0.01;
      targetRotX = Math.max(-0.85, Math.min(0.85, targetRotX + dy * 0.008));
      lastPointer = { x: e.clientX, y: e.clientY };
    });

    const endPointer = (e) => {
      if (!isDragging) return;
      isDragging = false;
      if (dragDistance < 6 && e.type === "pointerup") {
        const rect = canvasEl.getBoundingClientRect();
        pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObjects(brainGroup.children, false);
        if (hits.length && hits[0].object.userData.regionId) {
          selectRegion(hits[0].object.userData.regionId, false);
        }
      }
    };

    canvasEl.addEventListener("pointerup", endPointer);
    canvasEl.addEventListener("pointercancel", () => {
      isDragging = false;
    });

    sceneReady = true;
    highlightMesh(activeRegionId);
    resizeBrainRenderer();
  }

  function resizeBrainRenderer() {
    if (!sceneReady || !renderer || !camera || !stageEl) return;
    const w = stageEl.clientWidth;
    const h = stageEl.clientHeight;
    if (w < 10 || h < 10) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }

  function animateBrain() {
    if (!sceneReady || !renderer || !scene || !camera || !brainGroup) return;
    if (!isExpanded || NEURO.getActiveView() !== "atlas") {
      rafId = null;
      return;
    }

    if (!isDragging && !prefersReducedMotion) {
      targetRotY += 0.0028;
    }
    brainGroup.rotation.y += (targetRotY - brainGroup.rotation.y) * 0.1;
    brainGroup.rotation.x += (targetRotX - brainGroup.rotation.x) * 0.1;
    renderer.render(scene, camera);
    rafId = requestAnimationFrame(animateBrain);
  }

  function startBrain() {
    if (fallbackMode) return;
    if (sceneReady) {
      resizeBrainRenderer();
      if (!rafId) animateBrain();
      return;
    }
    loadThreeLibrary()
      .then((THREE) => {
        buildBrainScene(THREE);
        if (!rafId) animateBrain();
      })
      .catch(() => {
        renderFallbackSvg();
      });
  }

  if (pillsEl) {
    pillsEl.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-region]");
      if (!btn) return;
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
          if (contentEl) contentEl.scrollIntoView({ behavior: "smooth", block: "start" });
        }
        return;
      }

      const aiBtn = e.target.closest("[data-b3d-ai]");
      if (aiBtn) {
        const region = REGIONS.find((r) => r.id === aiBtn.dataset.b3dAi);
        if (!region) return;
        const pair = getRegionText(region);
        const chatMod = NEURO.getModule("chat");
        if (chatMod.askWithContext) {
          chatMod.askWithContext({
            displayText: `🧠 ${pair[0]}`,
            prompt: `${t("brain3dAskAiBtn")}: ${pair[0]}`,
            context: `Region: ${region.en[0]} — ${region.en[1]} (Related Chapter ${region.chId})`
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
      if (isExpanded && NEURO.getActiveView() === "atlas") {
        startBrain();
      }
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener("click", () => {
      targetRotY = 0.4;
      targetRotX = 0.12;
      if (prefersReducedMotion && sceneReady && renderer) {
        brainGroup.rotation.set(targetRotX, targetRotY, 0);
        renderer.render(scene, camera);
      }
    });
  }

  window.addEventListener("resize", resizeBrainRenderer);

  function syncUI() {
    if (toggleBtn) {
      toggleBtn.textContent = isExpanded ? t("brain3dToggleHide") : t("brain3dToggleShow");
    }
    renderPillsAndCard();
  }

  NEURO.registerModule("brain3d", {
    onLanguageChange: syncUI,
    onViewChange: (viewName) => {
      if (viewName === "atlas" && isExpanded && panelEl) {
        setTimeout(startBrain, 40);
      }
    }
  });

  syncUI();
})();