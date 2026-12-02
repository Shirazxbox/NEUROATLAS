/* ==========================================================================
   NEUROATLAS — Chat Module (Evidence-Led NeuroAI + Whitelisted Actions + Voice)
   ========================================================================== */

(function () {
  "use strict";

  const NEURO = window.NEURO;
  const { escapeHtml, t, showToast } = NEURO;

  const chatMessages = document.getElementById("chatMessages");
  const chatForm = document.getElementById("chatForm");
  const chatInput = document.getElementById("chatInput");
  const sendBtn = document.getElementById("sendBtn");
  const clearBtn = document.getElementById("clearChatBtn");
  const promptChipsEl = document.getElementById("promptChips");
  const voiceMicBtn = document.getElementById("voiceMicBtn");

  const VALID_SECTIONS = new Set(["home", "atlas", "research", "learn", "built", "about", "contact"]);
  const VALID_REGIONS = new Set([
    "frontal", "parietal", "temporal", "occipital", "cerebellum", "brainstem",
    "hippocampus", "amygdala", "thalamus", "hypothalamus", "corpus_callosum",
    "basal_ganglia", "cingulate", "insula", "pons", "medulla", "midbrain"
  ]);

  let chatHistory = [];
  let recognition = null;
  let isListening = false;

  function autoResizeInput() {
    if (!chatInput) return;
    chatInput.style.height = "auto";
    chatInput.style.height = Math.min(chatInput.scrollHeight, 132) + "px";
  }

  function localizeArticleType(articleType, lang) {
    const clean = String(articleType || "Research Article").trim();
    if (lang === "fa") {
      return (
        {
          "Systematic Review": "مرور نظام‌مند",
          "Meta-Analysis": "فراتحلیل",
          Review: "مقاله مروری",
          Book: "کتاب",
          "Clinical Trial": "کارآزمایی بالینی",
          "Research Article": "مقاله پژوهشی"
        }[clean] || "مقاله علمی"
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
          "Research Article": "Araştırma Makalesi"
        }[clean] || "Bilimsel Makale"
      );
    }
    return clean;
  }

  function formatInlineMarkdown(escapedLine, citations = []) {
    let out = escapedLine
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>");

    if (Array.isArray(citations) && citations.length) {
      out = out.replace(/\[(\d+)\]/g, (full, numStr) => {
        const idx = Number(numStr) - 1;
        const cite = citations[idx];
        if (!cite || !cite.url) return full;
        return `<a class="cite-badge" href="${escapeHtml(cite.url)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(cite.title)}">[${numStr}]</a>`;
      });
    }
    return out;
  }

  function formatBotMarkdown(raw, citations = []) {
    const blocks = [];
    const textWithPlaceholders = String(raw || "").replace(
      /```([a-zA-Z0-9_-]*)\n?([\s\S]*?)```/g,
      (_, codeLang, code) => {
        const id = blocks.length;
        blocks.push({ lang: codeLang || "code", code: code.replace(/\n$/, "") });
        return `\n@@CODEBLOCK_${id}@@\n`;
      }
    );

    const lines = escapeHtml(textWithPlaceholders).split(/\r?\n/);
    const out = [];
    let listType = null;

    function closeList() {
      if (listType) {
        out.push(`</${listType}>`);
        listType = null;
      }
    }

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        closeList();
        continue;
      }

      const codeMatch = trimmed.match(/^@@CODEBLOCK_(\d+)@@$/);
      if (codeMatch) {
        closeList();
        const b = blocks[+codeMatch[1]];
        out.push(
          `<div class="code-wrap"><div class="code-head"><span>${escapeHtml(
            b.lang
          )}</span><button type="button" class="copy-code-btn" aria-label="${escapeHtml(
            t("copyCodeBtn")
          )}">${escapeHtml(t("copyCodeBtn"))}</button></div><pre>${escapeHtml(
            b.code
          )}</pre></div>`
        );
        continue;
      }

      if (/^#{1,4}\s+/.test(trimmed)) {
        closeList();
        const headingText = trimmed.replace(/^#{1,4}\s+/, "");
        out.push(`<h4>${formatInlineMarkdown(headingText, citations)}</h4>`);
        continue;
      }

      if (/^[-*•]\s+/.test(trimmed)) {
        if (listType !== "ul") {
          closeList();
          listType = "ul";
          out.push("<ul>");
        }
        out.push(`<li>${formatInlineMarkdown(trimmed.replace(/^[-*•]\s+/, ""), citations)}</li>`);
        continue;
      }

      if (/^\d+[\.\)]\s+/.test(trimmed)) {
        if (listType !== "ol") {
          closeList();
          listType = "ol";
          out.push("<ol>");
        }
        out.push(`<li>${formatInlineMarkdown(trimmed.replace(/^\d+[\.\)]\s+/, ""), citations)}</li>`);
        continue;
      }

      closeList();
      out.push(`<p>${formatInlineMarkdown(trimmed, citations)}</p>`);
    }

    closeList();
    return `<div class="msg-rich">${out.join("")}</div>`;
  }

  function sanitizeCitations(rawList) {
    if (!Array.isArray(rawList)) return [];
    return rawList
      .filter((c) => {
        if (!c || typeof c !== "object") return false;
        const pmid = String(c.pmid || "").trim();
        const url = String(c.url || "").trim();
        return /^\d+$/.test(pmid) && url.startsWith("https://pubmed.ncbi.nlm.nih.gov/") && Boolean(c.title);
      })
      .map((c) => ({
        pmid: String(c.pmid).trim(),
        title: String(c.title).trim(),
        year: c.year ? String(c.year).trim() : "",
        journal: c.journal ? String(c.journal).trim() : "PubMed",
        articleType: c.articleType ? String(c.articleType).trim() : "Research Article",
        selectionReason: c.selectionReason ? String(c.selectionReason).trim() : "",
        url: String(c.url).trim()
      }));
  }

  function buildCitationsHtml(citations, evidenceStatus) {
    const clean = sanitizeCitations(citations);
    let badgeHtml = "";
    if (evidenceStatus === "available" && clean.length) {
      badgeHtml = `<div class="evidence-badge is-available">${escapeHtml(t("evidenceAvailable"))}</div>`;
    } else if (evidenceStatus === "none") {
      badgeHtml = `<div class="evidence-badge is-none">${escapeHtml(t("evidenceNone"))}</div>`;
    } else if (evidenceStatus === "unavailable") {
      badgeHtml = `<div class="evidence-badge is-warn">${escapeHtml(t("evidenceUnavailable"))}</div>`;
    }

    if (!clean.length) return badgeHtml;

    const lang = NEURO.getLang();
    const listHtml = clean
      .map((c, i) => {
        const typeLabel = localizeArticleType(c.articleType, lang);
        const reasonHtml = c.selectionReason
          ? `<span class="citation-reason">${escapeHtml(c.selectionReason)}</span>`
          : "";
        return `<a class="cite-item" href="${escapeHtml(c.url)}" target="_blank" rel="noopener noreferrer">
          <span class="cite-num">[${i + 1}]</span>
          <span class="cite-body">
            <strong>${escapeHtml(c.title)}</strong>
            <span class="cite-badges-row">
              <span class="source-type-badge">${escapeHtml(typeLabel)}</span>
              ${c.year ? `<span class="source-type-badge" dir="ltr">${escapeHtml(c.year)}</span>` : ""}
              <small>${escapeHtml(c.journal || "PubMed")} · PMID ${escapeHtml(c.pmid)}</small>
            </span>
            ${reasonHtml}
          </span>
        </a>`;
      })
      .join("");

    return `${badgeHtml}<div class="cite-list">${listHtml}</div>`;
  }

  function executeWhitelistedAction(action) {
    if (!action || typeof action !== "object") return "";
    const type = String(action.type || "").trim();

    if (type === "open_chapter") {
      const chId = String(action.chapterId || "").trim().padStart(2, "0");
      if (!NEURO.isValidChapterId(chId)) return "";
      NEURO.switchView("atlas");
      const atlasMod = NEURO.getModule("atlas");
      if (atlasMod.openChapterById) atlasMod.openChapterById(chId);
      return `${t("actionExecuted")} ${t("chapterWord")} ${chId}`;
    }

    if (type === "highlight_region") {
      const regionId = String(action.regionId || "").trim().toLowerCase();
      if (!VALID_REGIONS.has(regionId)) return "";
      NEURO.switchView("atlas");
      const brainMod = NEURO.getModule("brain3d");
      if (brainMod.highlightRegion) brainMod.highlightRegion(regionId);
      return `${t("actionExecuted")} 3D · ${regionId}`;
    }

    if (type === "navigate_section") {
      const sec = String(action.section || "").trim().toLowerCase();
      if (!VALID_SECTIONS.has(sec)) return "";
      NEURO.switchView(sec);
      return `${t("actionExecuted")} ${sec}`;
    }

    if (type === "start_quiz") {
      NEURO.switchView("learn");
      NEURO.switchSubTab("learn", "flashquiz");
      const chId = action.chapterId ? String(action.chapterId).trim().padStart(2, "0") : null;
      const learnMod = NEURO.getModule("learn");
      if (learnMod.startChapterQuiz && chId && NEURO.isValidChapterId(chId)) {
        learnMod.startChapterQuiz(chId);
        return `${t("actionExecuted")} Quiz (${chId})`;
      }
      return `${t("actionExecuted")} Quiz`;
    }

    if (type === "set_learning_language") {
      const lang = String(action.lang || "").trim().toLowerCase();
      if (!["en", "fa", "tr"].includes(lang)) return "";
      if (NEURO.applyLanguage) NEURO.applyLanguage(lang);
      return `${t("actionExecuted")} ${lang.toUpperCase()}`;
    }

    return "";
  }

  function appendMessage(role, content, options = {}) {
    if (!chatMessages) return null;
    const { meta = "", citations = [], evidenceStatus = "", actionLabel = "", allowSpeak = false } = options;
    const box = document.createElement("div");
    box.className = `msg ${role === "user" ? "user" : "bot"}`;

    if (role === "user") {
      box.textContent = content;
    } else {
      const cleanCites = sanitizeCitations(citations);
      let html = formatBotMarkdown(content, cleanCites);
      html += buildCitationsHtml(cleanCites, evidenceStatus);
      if (actionLabel) {
        html += `<div class="action-pill">${escapeHtml(actionLabel)}</div>`;
      }
      box.innerHTML = html;

      if (allowSpeak && "speechSynthesis" in window && content) {
        const speakBtn = document.createElement("button");
        speakBtn.type = "button";
        speakBtn.className = "speak-msg-btn";
        speakBtn.setAttribute("aria-label", t("voiceSpeakBtn"));
        speakBtn.textContent = `🔊 ${t("voiceSpeakBtn")}`;
        speakBtn.addEventListener("click", () => {
          if (window.speechSynthesis.speaking) {
            window.speechSynthesis.cancel();
            return;
          }
          const utter = new SpeechSynthesisUtterance(String(content).replace(/[#*`]/g, ""));
          const langMap = { en: "en-US", fa: "fa-IR", tr: "tr-TR" };
          utter.lang = langMap[NEURO.getLang()] || "en-US";
          window.speechSynthesis.speak(utter);
        });
        box.appendChild(speakBtn);
      }
    }

    if (meta) {
      const m = document.createElement("div");
      m.className = "msg-meta";
      m.textContent = meta;
      box.appendChild(m);
    }

    chatMessages.appendChild(box);
    chatMessages.scrollTop = chatMessages.scrollHeight;
    return box;
  }

  function renderStarterExample() {
    if (!chatMessages) return;
    appendMessage("bot", t("welcomeMsg"));
    appendMessage("user", t("starterUserQ"));
    const lang = NEURO.getLang();
    const bookBadge = lang === "fa" ? "کتاب مرجع" : lang === "tr" ? "Kitap" : "Book";
    const box = document.createElement("div");
    box.className = "msg bot";
    box.innerHTML =
      formatBotMarkdown(t("starterBotA").replace("[1]", ""), []) +
      `<div class="cite-list"><a class="cite-item" href="https://www.ncbi.nlm.nih.gov/books/NBK482171/" target="_blank" rel="noopener noreferrer"><span class="cite-num">[1]</span><span class="cite-body"><strong>${escapeHtml(
        t("starterCitationTitle")
      )}</strong><span class="cite-badges-row"><span class="source-type-badge">${escapeHtml(
        bookBadge
      )}</span><small>NIH / National Library of Medicine · NBK482171</small></span></span></a></div>`;
    chatMessages.appendChild(box);
  }

  function renderMessages() {
    if (!chatMessages) return;
    chatMessages.innerHTML = "";
    if (chatHistory.length === 0) {
      renderStarterExample();
      return;
    }
    chatHistory.forEach((m) =>
      appendMessage(m.role, m.content, {
        meta: m.meta || "",
        citations: m.citations || [],
        evidenceStatus: m.evidenceStatus || "",
        actionLabel: m.actionLabel || "",
        allowSpeak: m.role === "assistant"
      })
    );
  }

  function renderPromptChips() {
    if (!promptChipsEl) return;
    const prompts = t("prompts");
    const list = Array.isArray(prompts) ? prompts : [];
    promptChipsEl.innerHTML = "";
    list.forEach((p) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chip";
      btn.textContent = p;
      btn.addEventListener("click", () => sendMessage(p));
      promptChipsEl.appendChild(btn);
    });
  }

  async function sendMessage(rawText, options = {}) {
    const text = String(rawText || "").trim().slice(0, 2000);
    if (!text || !sendBtn || sendBtn.disabled) return;

    if (chatHistory.length === 0 && chatMessages) {
      chatMessages.innerHTML = "";
    }

    const displayLabel = options.displayText || text;
    const historySnapshot = chatHistory.slice(-8).map((item) => ({
      role: item.role,
      content: item.content
    }));

    appendMessage("user", displayLabel);
    if (chatInput && !options.keepInput) {
      chatInput.value = "";
      autoResizeInput();
    }

    sendBtn.disabled = true;
    const typingEl = appendMessage("bot", t("thinking"));

    try {
      const payload = {
        message: text,
        history: historySnapshot,
        lang: NEURO.getLang(),
        mode: "chat"
      };
      if (options.context) {
        payload.context = String(options.context).slice(0, 4000);
      }

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (typingEl) typingEl.remove();

      if (!res.ok) {
        appendMessage("bot", data.error || t("chatErrorFallback"));
      } else {
        const reply = data.answer || data.reply || "";
        const citations = sanitizeCitations(data.citations);
        const evidenceStatus = data.evidenceStatus || "";
        const actionLabel = data.action ? executeWhitelistedAction(data.action) : "";
        const meta = data.provider ? `NeuroAI · ${data.provider}` : "";

        chatHistory.push({ role: "user", content: text });
        chatHistory.push({
          role: "assistant",
          content: reply,
          meta,
          citations,
          evidenceStatus,
          actionLabel
        });
        appendMessage("bot", reply, {
          meta,
          citations,
          evidenceStatus,
          actionLabel,
          allowSpeak: true
        });
      }
    } catch {
      if (typingEl) typingEl.remove();
      appendMessage("bot", t("chatErrorFallback"));
    } finally {
      sendBtn.disabled = false;
      if (chatInput && window.innerWidth > 1024) {
        chatInput.focus();
      }
    }
  }

  /* ========================================================================
     Web Speech API Voice Input (Optional, Explicit Click Only)
     ======================================================================== */

  function initVoiceInput() {
    if (!voiceMicBtn) return;
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      voiceMicBtn.hidden = true;
      return;
    }

    voiceMicBtn.hidden = false;
    voiceMicBtn.addEventListener("click", () => {
      if (isListening && recognition) {
        recognition.stop();
        return;
      }
      try {
        recognition = new SpeechRec();
        const langMap = { en: "en-US", fa: "fa-IR", tr: "tr-TR" };
        recognition.lang = langMap[NEURO.getLang()] || "en-US";
        recognition.interimResults = false;
        recognition.maxAlternatives = 1;

        recognition.onstart = () => {
          isListening = true;
          voiceMicBtn.classList.add("is-listening");
          voiceMicBtn.setAttribute("aria-label", t("voiceStopBtn"));
          showToast(t("voiceListening"));
        };

        recognition.onresult = (event) => {
          const transcript = event.results?.[0]?.[0]?.transcript || "";
          if (transcript && chatInput) {
            chatInput.value = (chatInput.value ? chatInput.value + " " : "") + transcript;
            autoResizeInput();
            chatInput.focus();
          }
        };

        recognition.onerror = () => {
          isListening = false;
          voiceMicBtn.classList.remove("is-listening");
        };

        recognition.onend = () => {
          isListening = false;
          voiceMicBtn.classList.remove("is-listening");
          voiceMicBtn.setAttribute("aria-label", t("voiceStartBtn"));
        };

        recognition.start();
      } catch {
        showToast(t("voiceUnsupported"), "error");
      }
    });
  }

  if (chatMessages) {
    chatMessages.addEventListener("click", (e) => {
      const btn = e.target.closest(".copy-code-btn");
      if (!btn) return;
      const pre = btn.closest(".code-wrap")?.querySelector("pre");
      if (!pre || !navigator.clipboard) return;
      navigator.clipboard
        .writeText(pre.textContent)
        .then(() => {
          btn.textContent = t("copiedWord");
          setTimeout(() => {
            btn.textContent = t("copyCodeBtn");
          }, 1400);
        })
        .catch(() => {});
    });
  }

  if (chatForm && chatInput) {
    chatInput.addEventListener("input", autoResizeInput);
    chatForm.addEventListener("submit", (e) => {
      e.preventDefault();
      sendMessage(chatInput.value);
    });
    chatInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        chatForm.dispatchEvent(new Event("submit"));
      }
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener("click", () => {
      chatHistory = [];
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
      renderMessages();
    });
  }

  function askWithContext({ displayText, prompt, context }) {
    if (sendBtn && sendBtn.disabled) {
      showToast(t("thinking"), "error");
      return;
    }
    NEURO.jumpToChat();
    setTimeout(() => {
      sendMessage(prompt, {
        displayText: displayText || prompt,
        context: context || "",
        keepInput: true
      });
    }, 120);
  }

  function askAboutChapter({ title, summary }) {
    askWithContext({
      displayText: `📘 ${title}`,
      prompt: `${t("chapterContextPrompt")} "${title}"`,
      context: summary
    });
  }

  function runDemoSample(isAiAvailable) {
    if (isAiAvailable) {
      sendMessage(t("starterUserQ"), { keepInput: true });
      return;
    }
    if (chatHistory.length === 0 && chatMessages) {
      chatMessages.innerHTML = "";
    }
    appendMessage("bot", `**${t("demoOfflineNotice")}**`);
    renderStarterExample();
  }

  NEURO.registerModule("chat", {
    askWithContext,
    askAboutChapter,
    runDemoSample,
    onLanguageChange: () => {
      renderPromptChips();
      if (chatHistory.length === 0) renderMessages();
    }
  });

  initVoiceInput();
  renderPromptChips();
  renderMessages();
})();