/* ==========================================================================
   NEUROATLAS — Lightweight EEG Waveform & Frequency Band Analyzer
   Strict CSV/TXT Parser + Nyquist-Aware DFT + Sample CSV Export + Chapter Links
   ========================================================================== */

(function () {
  "use strict";

  const NEURO = window.NEURO;
  const { escapeHtml, t, showToast, dismissToast } = NEURO;

  const MAX_EEG_FILE_BYTES = 512 * 1024;
  const MAX_SAMPLES = 4096;
  const MIN_SAMPLES = 16;
  const MAX_ANALYSIS_WINDOW = 1024;
  const STRICT_NUM_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
  const EEG_ERROR_TOAST_ID = "eeg-file-error";

  const presetEl = document.getElementById("eegPresetSelect");
  const loadSampleBtn = document.getElementById("eegLoadSampleBtn");
  const downloadSampleBtn = document.getElementById("eegDownloadSampleBtn");
  const relatedChBtn = document.getElementById("eegRelatedChBtn");
  const sampleRateEl = document.getElementById("eegSampleRate");
  const fileInputEl = document.getElementById("eegFileInput");
  const askAiBtn = document.getElementById("eegAskAiBtn");

  const domValEl = document.getElementById("eegDominantVal");
  const peakValEl = document.getElementById("eegPeakVal");
  const rmsValEl = document.getElementById("eegRmsVal");
  const countValEl = document.getElementById("eegCountVal");
  const waveCanvas = document.getElementById("eegWaveCanvas");
  const bandsListEl = document.getElementById("eegBandsList");

  let currentSamples = [];
  let currentSampleRate = 128;
  let lastAnalysis = null;
  let currentSourceMeta = { kind: "simulation", label: "alpha", timeWarning: "" };
  let lastUploadedText = "";
  let lastUploadedFileName = "";

  function uiText(key) {
    const lang = NEURO.getLang();
    const dict = {
      en: {
        simBadge: "Educational Simulation",
        realBadge: "Uploaded CSV/TXT Data",
        sourceLbl: "Active source",
        fsLbl: "Sampling rate (Fs)",
        windowLbl: "Analyzed window",
        samplesLbl: "Samples analyzed / input",
        unitLbl: "Input unit & assumptions",
        unitVal: "µV (microvolts) · Hann-windowed DFT (first up to 1024 samples) · Educational only",
        nyquistWarn: "Fs < 64 Hz: Nyquist limit is {nyq} Hz. Full 0.5–30 Hz analysis requires Fs ≥ 64 Hz; bands above {nyq} Hz are marked unavailable.",
        bandUnavailable: "N/A (above Nyquist)",
        bandPartial: "Incomplete (>{nyq} Hz out of range)",
        colLbl: "Voltage column",
        timeWarnIrregular: "Irregular time intervals detected in column 1 (Δt varies significantly).",
        timeWarnMismatch: "Time column implies ~{inferred} Hz, differing from Fs={fs} Hz."
      },
      fa: {
        simBadge: "شبیه‌سازی آموزشی",
        realBadge: "داده آپلودشده CSV/TXT",
        sourceLbl: "منبع فعال",
        fsLbl: "نرخ نمونه‌برداری (Fs)",
        windowLbl: "بازه زمانی تحلیل‌شده",
        samplesLbl: "نمونه تحلیل‌شده / ورودی",
        unitLbl: "واحد ورودی و فرض‌ها",
        unitVal: "میکروولت (µV) · تبدیل DFT با پنجره Hann (حداکثر ۱۰۲۴ نمونه اول) · فقط آموزشی",
        nyquistWarn: "نرخ Fs کمتر از ۶۴ هرتز است (حد نایکوئیست {nyq} هرتز). برای تحلیل کامل ۰٫۵ تا ۳۰ هرتز حداقل ۶۴ هرتز لازم است؛ باندهای خارج محدوده محاسبه نمی‌شوند.",
        bandUnavailable: "خارج از محدوده نایکوئیست",
        bandPartial: "ناقص (بالاتر از {nyq} هرتز نامعلوم)",
        colLbl: "ستون ولتاژ",
        timeWarnIrregular: "فاصله زمانی نامنظم در ستون زمان مشاهده شد.",
        timeWarnMismatch: "ستون زمان نرخ ~{inferred} هرتز را نشان می‌دهد که با Fs={fs} هرتز متفاوت است."
      },
      tr: {
        simBadge: "Eğitim Simülasyonu",
        realBadge: "Yüklenen CSV/TXT Verisi",
        sourceLbl: "Etkin kaynak",
        fsLbl: "Örnekleme hızı (Fs)",
        windowLbl: "Analiz edilen pencere",
        samplesLbl: "Analiz edilen / toplam örnek",
        unitLbl: "Giriş birimi ve varsayımlar",
        unitVal: "µV (mikrovolt) · Hann pencereli DFT (ilk en fazla 1024 örnek) · Yalnızca eğitim",
        nyquistWarn: "Fs < 64 Hz: Nyquist sınırı {nyq} Hz. Tam 0,5–30 Hz analizi için Fs ≥ 64 Hz gerekir; sınır üstü bantlar hesaplanmaz.",
        bandUnavailable: "Nyquist sınırı dışında",
        bandPartial: "Eksik (>{nyq} Hz kapsam dışı)",
        colLbl: "Voltaj sütunu",
        timeWarnIrregular: "Zaman sütununda düzensiz örnekleme aralıkları saptandı.",
        timeWarnMismatch: "Zaman sütunu ~{inferred} Hz gösteriyor; seçilen Fs={fs} Hz ile uyuşmuyor."
      }
    };
    return (dict[lang] || dict.en)[key] || dict.en[key];
  }

  function ensureStatusContainers() {
    if (!bandsListEl) return { metaBox: null, warnBox: null, colSelect: null };
    const subEeg = document.getElementById("sub-eeg");
    if (!subEeg) return { metaBox: null, warnBox: null, colSelect: null };

    let colSelect = document.getElementById("eegColumnSelect");
    const controlsEl = subEeg.querySelector(".eeg-controls");
    if (controlsEl && !colSelect) {
      const wrap = document.createElement("div");
      wrap.className = "eeg-control-group eeg-control-group--sm";
      wrap.id = "eegColumnWrap";
      wrap.hidden = true;
      wrap.innerHTML = `<label for="eegColumnSelect" id="eegColumnLbl">${escapeHtml(uiText("colLbl"))}:</label>
        <select id="eegColumnSelect" class="field">
          <option value="auto">Auto (last / col 2)</option>
          <option value="1">Col 1</option>
          <option value="2">Col 2</option>
          <option value="3">Col 3</option>
          <option value="4">Col 4</option>
        </select>`;
      controlsEl.appendChild(wrap);
      colSelect = document.getElementById("eegColumnSelect");
    }

    let warnBox = document.getElementById("eegParseWarnBox");
    if (!warnBox) {
      warnBox = document.createElement("div");
      warnBox.id = "eegParseWarnBox";
      warnBox.className = "callout";
      warnBox.hidden = true;
      warnBox.style.marginTop = "10px";
      warnBox.setAttribute("role", "alert");
      const statsRow = subEeg.querySelector(".eeg-stats-row");
      if (statsRow) statsRow.before(warnBox);
    }

    let metaBox = document.getElementById("eegMetaBox");
    if (!metaBox) {
      metaBox = document.createElement("div");
      metaBox.id = "eegMetaBox";
      metaBox.className = "callout";
      metaBox.style.cssText = "margin-top:10px;font-size:0.84rem;display:flex;flex-wrap:wrap;gap:12px;align-items:center";
      const statsRow = subEeg.querySelector(".eeg-stats-row");
      if (statsRow) statsRow.before(metaBox);
    }

    return { metaBox, warnBox, colSelect };
  }

  function generateReferenceSample(kind, fs = 128, seconds = 4) {
    const total = fs * seconds;
    const out = [];
    for (let n = 0; n < total; n++) {
      const sec = n / fs;
      const microVar =
        Math.sin(n * 1.73) * 3.1 +
        Math.cos(n * 2.91) * 2.4 +
        Math.sin(n * 4.17) * 1.6;

      let v = 0;
      if (kind === "alpha") {
        v =
          34 * Math.sin(2 * Math.PI * 10.2 * sec) +
          9 * Math.sin(2 * Math.PI * 6.1 * sec) +
          5 * Math.sin(2 * Math.PI * 18.0 * sec);
      } else if (kind === "beta") {
        v =
          22 * Math.sin(2 * Math.PI * 19.5 * sec) +
          12 * Math.sin(2 * Math.PI * 24.0 * sec) +
          7 * Math.sin(2 * Math.PI * 10.0 * sec);
      } else if (kind === "theta") {
        v =
          38 * Math.sin(2 * Math.PI * 5.8 * sec) +
          12 * Math.sin(2 * Math.PI * 2.4 * sec) +
          8 * Math.sin(2 * Math.PI * 9.5 * sec);
      } else {
        v =
          68 * Math.sin(2 * Math.PI * 1.8 * sec) +
          22 * Math.sin(2 * Math.PI * 3.1 * sec) +
          9 * Math.sin(2 * Math.PI * 5.2 * sec);
      }
      out.push(+(v + microVar).toFixed(3));
    }
    return out;
  }

  function splitCsvRow(trimmed) {
    if (trimmed.includes(";")) return trimmed.split(";").map((s) => s.trim());
    if (trimmed.includes(",")) return trimmed.split(",").map((s) => s.trim());
    if (trimmed.includes("\t")) return trimmed.split("\t").map((s) => s.trim());
    return trimmed.split(/\s+/).map((s) => s.trim());
  }

  function parseStrictNumber(cell, allowCommaDecimal) {
    let norm = String(cell || "").trim();
    if (!norm) return NaN;
    if (allowCommaDecimal && !norm.includes(".") && /^-?\d+,\d+$/.test(norm)) {
      norm = norm.replace(",", ".");
    }
    if (!STRICT_NUM_RE.test(norm)) return NaN;
    const val = Number(norm);
    return Number.isFinite(val) && Math.abs(val) < 1e6 ? val : NaN;
  }

  function parseSignalText(raw, options = {}) {
    if (typeof raw !== "string" || raw.includes("\u0000")) {
      return { ok: false, samples: [], error: "Invalid or binary file content.", row: 1, col: 1 };
    }

    const lines = raw.split(/\r?\n/);
    while (lines.length && !lines[lines.length - 1].trim()) {
      lines.pop();
    }
    if (!lines.length) {
      return { ok: false, samples: [], error: "File is empty.", row: 1, col: 1 };
    }

    const allowCommaDecimal = !raw.includes(",") && raw.includes(";");
    const selectedColOpt = options.voltageCol || "auto";
    const expectedFs = Number(options.fs) || 128;

    let expectedCols = null;
    let voltageColIdx = null;
    let timeColIdx = null;
    let headerSeen = false;
    const samples = [];
    const times = [];

    for (let idx = 0; idx < lines.length; idx++) {
      const rowNum = idx + 1;
      const trimmed = lines[idx].trim();

      if (trimmed.startsWith("#")) continue;
      if (!trimmed) {
        return {
          ok: false,
          samples: [],
          error: `Empty row at row ${rowNum}, column 1.`,
          row: rowNum,
          col: 1
        };
      }

      const cells = splitCsvRow(trimmed);
      if (cells.some((c) => c === "")) {
        const emptyCol = cells.findIndex((c) => c === "") + 1;
        return {
          ok: false,
          samples: [],
          error: `Empty cell at row ${rowNum}, column ${emptyCol}.`,
          row: rowNum,
          col: emptyCol
        };
      }

      if (!headerSeen && samples.length === 0) {
        const numericFlags = cells.map((c) => Number.isFinite(parseStrictNumber(c, allowCommaDecimal)));
        if (numericFlags.every((f) => !f)) {
          headerSeen = true;
          expectedCols = cells.length;
          if (selectedColOpt === "auto") {
            const vIdx = cells.findIndex((c) => /volt|uv|µv|eeg|signal|ch/i.test(c));
            const tIdx = cells.findIndex((c) => /time|sec|ms|timestamp/i.test(c));
            if (tIdx >= 0) timeColIdx = tIdx;
            if (vIdx >= 0) voltageColIdx = vIdx;
          }
          continue;
        }
      }

      if (expectedCols === null) expectedCols = cells.length;
      if (cells.length !== expectedCols) {
        return {
          ok: false,
          samples: [],
          error: `Inconsistent column count at row ${rowNum} (expected ${expectedCols}, got ${cells.length}).`,
          row: rowNum,
          col: cells.length
        };
      }

      if (voltageColIdx === null) {
        if (selectedColOpt !== "auto") {
          const picked = Number(selectedColOpt) - 1;
          if (!Number.isInteger(picked) || picked < 0 || picked >= cells.length) {
            return {
              ok: false,
              samples: [],
              error: `Selected column ${selectedColOpt} does not exist (file has ${cells.length} columns).`,
              row: rowNum,
              col: 1
            };
          }
          voltageColIdx = picked;
        } else if (cells.length === 1) {
          voltageColIdx = 0;
        } else if (cells.length === 2) {
          timeColIdx = 0;
          voltageColIdx = 1;
        } else {
          voltageColIdx = cells.length - 1;
        }
      }

      if (timeColIdx !== null && timeColIdx !== voltageColIdx) {
        const tVal = parseStrictNumber(cells[timeColIdx], allowCommaDecimal);
        if (!Number.isFinite(tVal)) {
          return {
            ok: false,
            samples: [],
            error: `Invalid time value "${cells[timeColIdx]}" at row ${rowNum}, column ${timeColIdx + 1}.`,
            row: rowNum,
            col: timeColIdx + 1
          };
        }
        if (times.length && tVal <= times[times.length - 1]) {
          return {
            ok: false,
            samples: [],
            error: `Non-increasing time value at row ${rowNum}, column ${timeColIdx + 1}.`,
            row: rowNum,
            col: timeColIdx + 1
          };
        }
        times.push(tVal);
      }

      const vVal = parseStrictNumber(cells[voltageColIdx], allowCommaDecimal);
      if (!Number.isFinite(vVal)) {
        return {
          ok: false,
          samples: [],
          error: `Invalid voltage value "${cells[voltageColIdx]}" at row ${rowNum}, column ${voltageColIdx + 1}.`,
          row: rowNum,
          col: voltageColIdx + 1
        };
      }

      samples.push(vVal);
      if (samples.length >= MAX_SAMPLES) break;
    }

    if (samples.length < MIN_SAMPLES) {
      return {
        ok: false,
        samples: [],
        error: `At least ${MIN_SAMPLES} valid samples are required (found ${samples.length}).`,
        row: 1,
        col: 1
      };
    }

    let timeWarning = "";
    let inferredFs = null;
    if (times.length >= 4) {
      const diffs = [];
      for (let i = 1; i < times.length; i++) diffs.push(times[i] - times[i - 1]);
      const sorted = [...diffs].sort((a, b) => a - b);
      const medianDt = sorted[Math.floor(sorted.length / 2)];
      const minDt = sorted[0];
      const maxDt = sorted[sorted.length - 1];
      if (medianDt > 0) {
        inferredFs = Math.round(1 / medianDt);
        if (maxDt / Math.max(minDt, 1e-9) > 1.5) {
          timeWarning = uiText("timeWarnIrregular");
        } else if (Math.abs(inferredFs - expectedFs) / expectedFs > 0.25) {
          timeWarning = uiText("timeWarnMismatch")
            .replace("{inferred}", String(inferredFs))
            .replace("{fs}", String(expectedFs));
        }
      }
    }

    return {
      ok: true,
      samples,
      colCount: expectedCols || 1,
      voltageCol: voltageColIdx + 1,
      hasTimeColumn: timeColIdx !== null,
      inferredFs,
      timeWarning,
      error: ""
    };
  }

  function analyzeSignal(samples, fs) {
    const slice = samples.slice(0, MAX_ANALYSIS_WINDOW);
    const N = slice.length;
    if (N < MIN_SAMPLES || !Number.isFinite(fs) || fs < 8) return null;

    const nyquist = fs / 2;
    const analyzableMaxHz = Math.min(30.0, nyquist);
    const fullRangeSupported = fs >= 64;

    const mean = slice.reduce((acc, x) => acc + x, 0) / N;
    const centered = slice.map((x) => x - mean);
    const rms = Math.sqrt(centered.reduce((acc, x) => acc + x * x, 0) / N);

    const windowed = centered.map(
      (x, n) => x * 0.5 * (1 - Math.cos((2 * Math.PI * n) / (N - 1)))
    );

    const freqStep = fs / N;
    const maxK = Math.min(Math.floor(analyzableMaxHz / freqStep), Math.floor(N / 2));
    const minK = Math.max(1, Math.ceil(0.5 / freqStep));
    if (maxK < minK) return null;

    const bands = {
      delta: { label: "Delta (0.5–4 Hz)", low: 0.5, high: 4.0, power: 0, pct: null, status: "ok" },
      theta: { label: "Theta (4–8 Hz)", low: 4.0, high: 8.0, power: 0, pct: null, status: "ok" },
      alpha: { label: "Alpha (8–13 Hz)", low: 8.0, high: 13.0, power: 0, pct: null, status: "ok" },
      beta: { label: "Beta (13–30 Hz)", low: 13.0, high: 30.0, power: 0, pct: null, status: "ok" }
    };

    Object.values(bands).forEach((b) => {
      if (nyquist <= b.low) {
        b.status = "unavailable";
      } else if (nyquist < b.high) {
        b.status = "partial";
      }
    });

    let peakFreq = 0;
    let peakPower = -1;

    for (let k = minK; k <= maxK; k++) {
      const freq = k * freqStep;
      let re = 0;
      let im = 0;
      const angleBase = (2 * Math.PI * k) / N;
      for (let n = 0; n < N; n++) {
        const a = angleBase * n;
        re += windowed[n] * Math.cos(a);
        im -= windowed[n] * Math.sin(a);
      }
      const pwr = re * re + im * im;

      if (pwr > peakPower) {
        peakPower = pwr;
        peakFreq = freq;
      }

      if (freq < 4.0 && bands.delta.status === "ok") bands.delta.power += pwr;
      else if (freq >= 4.0 && freq < 8.0 && bands.theta.status === "ok") bands.theta.power += pwr;
      else if (freq >= 8.0 && freq < 13.0 && bands.alpha.status === "ok") bands.alpha.power += pwr;
      else if (freq >= 13.0 && freq <= 30.0 && bands.beta.status === "ok") bands.beta.power += pwr;
    }

    const totalAnalyzablePower = Object.values(bands)
      .filter((b) => b.status === "ok")
      .reduce((acc, b) => acc + b.power, 0);

    let dominantKey = "delta";
    let maxBandPower = -1;
    Object.entries(bands).forEach(([key, obj]) => {
      if (obj.status !== "ok") {
        obj.pct = null;
        return;
      }
      obj.pct = totalAnalyzablePower > 0 ? Math.round((obj.power / totalAnalyzablePower) * 100) : 0;
      if (obj.power > maxBandPower) {
        maxBandPower = obj.power;
        dominantKey = key;
      }
    });

    return {
      count: samples.length,
      analyzedCount: N,
      durationSec: +(N / fs).toFixed(2),
      fs,
      nyquist,
      fullRangeSupported,
      analyzableMaxHz: +analyzableMaxHz.toFixed(1),
      rms: rms.toFixed(1),
      peakFreq: peakFreq.toFixed(1),
      dominantKey,
      dominantLabel: bands[dominantKey].label,
      bands
    };
  }

  function drawWaveform() {
    if (!waveCanvas || waveCanvas.hidden || !currentSamples.length) return;
    const parent = waveCanvas.parentElement;
    const w = parent ? parent.clientWidth : 520;
    const h = parent ? parent.clientHeight : 220;
    if (w < 20 || h < 20) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    waveCanvas.width = w * dpr;
    waveCanvas.height = h * dpr;
    const ctx = waveCanvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const st = getComputedStyle(document.documentElement);
    const accent = st.getPropertyValue("--accent").trim() || "#22d3ee";
    const accent2 = st.getPropertyValue("--accent-2").trim() || "#34d399";

    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 36) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    const midY = h / 2;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(w, midY);
    ctx.stroke();

    const visible = currentSamples.slice(0, Math.min(currentSamples.length, currentSampleRate * 3));
    const maxAbs = Math.max(10, ...visible.map((v) => Math.abs(v)));
    const scaleY = (h * 0.4) / maxAbs;

    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, accent);
    grad.addColorStop(1, accent2);

    ctx.strokeStyle = grad;
    ctx.lineWidth = 2;
    ctx.beginPath();
    visible.forEach((v, i) => {
      const x = (i / Math.max(1, visible.length - 1)) * w;
      const y = midY - v * scaleY;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    ctx.fillStyle = "rgba(248, 250, 252, 0.78)";
    ctx.font = '11px "JetBrains Mono", monospace';
    ctx.fillText(`±${Math.round(maxAbs)} µV · ${currentSampleRate} Hz`, 10, 18);
  }

  function clearAnalysisState() {
    currentSamples = [];
    lastAnalysis = null;
    currentSourceMeta = { kind: "none", label: "", timeWarning: "" };
    lastUploadedText = "";
    lastUploadedFileName = "";

    if (askAiBtn) askAiBtn.disabled = true;
    if (domValEl) domValEl.textContent = "—";
    if (peakValEl) peakValEl.textContent = "—";
    if (rmsValEl) rmsValEl.textContent = "—";
    if (countValEl) countValEl.textContent = "—";
    if (bandsListEl) bandsListEl.innerHTML = "";

    const { metaBox, colSelect } = ensureStatusContainers();
    if (metaBox) {
      metaBox.innerHTML = "";
      metaBox.hidden = true;
    }
    const colWrap = document.getElementById("eegColumnWrap");
    if (colWrap) colWrap.hidden = true;
    if (colSelect) colSelect.value = "auto";

    if (waveCanvas) {
      const ctx = waveCanvas.getContext("2d");
      if (ctx) ctx.clearRect(0, 0, waveCanvas.width, waveCanvas.height);
      waveCanvas.hidden = true;
      waveCanvas.setAttribute("aria-label", "EEG waveform unavailable");
    }

    if (fileInputEl) fileInputEl.value = "";
  }

  function renderAnalysisUI() {
    const { metaBox, warnBox } = ensureStatusContainers();

    if (!lastAnalysis) {
      if (askAiBtn) askAiBtn.disabled = true;
      return;
    }

    if (typeof dismissToast === "function") {
      dismissToast(EEG_ERROR_TOAST_ID);
    }

    if (askAiBtn) askAiBtn.disabled = false;
    if (domValEl) domValEl.textContent = lastAnalysis.dominantKey.toUpperCase();
    if (peakValEl) peakValEl.textContent = `${lastAnalysis.peakFreq} Hz`;
    if (rmsValEl) rmsValEl.textContent = `${lastAnalysis.rms} µV`;
    if (countValEl) countValEl.textContent = `${lastAnalysis.analyzedCount}/${lastAnalysis.count}`;

    if (metaBox) {
      const kindBadge =
        currentSourceMeta.kind === "simulation" ? uiText("simBadge") : uiText("realBadge");
      metaBox.hidden = false;
      metaBox.innerHTML = `
        <span class="tag" style="margin:0">${escapeHtml(kindBadge)}</span>
        <span><strong>${escapeHtml(uiText("sourceLbl"))}:</strong> ${escapeHtml(currentSourceMeta.label)}</span>
        <span><strong>${escapeHtml(uiText("fsLbl"))}:</strong> ${lastAnalysis.fs} Hz (0.5–${lastAnalysis.analyzableMaxHz} Hz)</span>
        <span><strong>${escapeHtml(uiText("windowLbl"))}:</strong> ${lastAnalysis.durationSec} s</span>
        <span><strong>${escapeHtml(uiText("samplesLbl"))}:</strong> ${lastAnalysis.analyzedCount} / ${lastAnalysis.count}</span>
        <span class="muted" style="width:100%;font-size:0.78rem">${escapeHtml(uiText("unitLbl"))}: ${escapeHtml(uiText("unitVal"))}</span>
      `;
    }

    if (warnBox) {
      const warnings = [];
      if (!lastAnalysis.fullRangeSupported) {
        warnings.push(uiText("nyquistWarn").replace(/\{nyq\}/g, String(lastAnalysis.nyquist)));
      }
      if (currentSourceMeta.timeWarning) {
        warnings.push(currentSourceMeta.timeWarning);
      }
      if (warnings.length) {
        warnBox.hidden = false;
        warnBox.style.borderColor = "#d97706";
        warnBox.innerHTML = warnings.map((w) => `<div style="font-size:0.84rem">⚠ ${escapeHtml(w)}</div>`).join("");
      } else {
        warnBox.hidden = true;
        warnBox.innerHTML = "";
      }
    }

    if (waveCanvas) {
      waveCanvas.hidden = false;
      waveCanvas.setAttribute(
        "aria-label",
        `EEG waveform (${currentSourceMeta.label}): ${lastAnalysis.dominantLabel}, peak ${lastAnalysis.peakFreq} Hz, RMS ${lastAnalysis.rms} microvolts`
      );
    }

    if (bandsListEl) {
      bandsListEl.innerHTML = Object.values(lastAnalysis.bands)
        .map((b) => {
          if (b.status !== "ok") {
            const note =
              b.status === "partial"
                ? uiText("bandPartial").replace(/\{nyq\}/g, String(lastAnalysis.nyquist))
                : uiText("bandUnavailable");
            return `<div class="eeg-band-row">
              <div class="eeg-band-head"><span>${escapeHtml(b.label)}</span><span class="muted">${escapeHtml(note)}</span></div>
              <div class="eeg-band-track"><div class="eeg-band-fill" style="width:0%;opacity:0.25"></div></div>
            </div>`;
          }
          return `<div class="eeg-band-row">
            <div class="eeg-band-head"><span>${escapeHtml(b.label)}</span><span>${b.pct}%</span></div>
            <div class="eeg-band-track"><div class="eeg-band-fill" style="width:${b.pct}%"></div></div>
          </div>`;
        })
        .join("");
    }

    drawWaveform();
  }

  function showParseError(msg) {
    clearAnalysisState();
    const { warnBox } = ensureStatusContainers();
    if (warnBox) {
      warnBox.hidden = false;
      warnBox.style.borderColor = "#dc2626";
      warnBox.setAttribute("role", "alert");
      warnBox.innerHTML = `<strong style="color:#ef4444;font-size:0.86rem">✗ ${escapeHtml(msg)}</strong>`;
    }
    showToast(msg, "error", { id: EEG_ERROR_TOAST_ID });
  }

  function runSampleAnalysis(samples, fs, sourceMeta) {
    const result = analyzeSignal(samples, fs);
    if (!result) {
      showParseError(t("eegBadFileToast"));
      return false;
    }
    currentSamples = samples;
    currentSampleRate = fs;
    currentSourceMeta = sourceMeta;
    lastAnalysis = result;
    renderAnalysisUI();
    return true;
  }

  function loadSelectedPreset(notify = false) {
    const kind = presetEl ? presetEl.value : "alpha";
    const fs = sampleRateEl ? Math.max(16, Math.min(1024, +sampleRateEl.value || 128)) : 128;
    lastUploadedText = "";
    lastUploadedFileName = "";
    const colWrap = document.getElementById("eegColumnWrap");
    if (colWrap) colWrap.hidden = true;
    const ok = runSampleAnalysis(generateReferenceSample(kind, fs, 4), fs, {
      kind: "simulation",
      label: `Simulated ${kind}`,
      timeWarning: ""
    });
    if (ok && notify) showToast(t("eegLoadedToast"));
  }

  function downloadSampleCsv() {
    const kind = presetEl ? presetEl.value : "alpha";
    const fs = sampleRateEl ? Math.max(16, Math.min(1024, +sampleRateEl.value || 128)) : 128;
    const rows = generateReferenceSample(kind, fs, 4).map((val, i) => `${(i / fs).toFixed(4)},${val}`);
    const csv = "time_s,voltage_uV\n" + rows.join("\n") + "\n";
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `neuroatlas-eeg-${kind}-${fs}hz-sample.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function processUploadedText(rawText, fileName) {
    const fs = sampleRateEl ? Math.max(16, Math.min(1024, +sampleRateEl.value || 128)) : 128;
    const colSelect = document.getElementById("eegColumnSelect");
    const voltageCol = colSelect ? colSelect.value : "auto";
    const parsed = parseSignalText(rawText, { fs, voltageCol });

    if (!parsed.ok) {
      showParseError(parsed.error);
      return;
    }

    if (runSampleAnalysis(parsed.samples, fs, {
      kind: "file",
      label: `${fileName} (col ${parsed.voltageCol})`,
      timeWarning: parsed.timeWarning || ""
    })) {
      lastUploadedText = rawText;
      lastUploadedFileName = fileName;
      const colWrap = document.getElementById("eegColumnWrap");
      if (colWrap) {
        colWrap.hidden = parsed.colCount <= 1;
      }
      showToast(t("eegLoadedToast"));
    }
  }

  if (presetEl) {
    presetEl.addEventListener("change", () => loadSelectedPreset(false));
  }

  if (loadSampleBtn) {
    loadSampleBtn.addEventListener("click", () => loadSelectedPreset(true));
  }

  if (downloadSampleBtn) {
    downloadSampleBtn.addEventListener("click", downloadSampleCsv);
  }

  if (relatedChBtn) {
    relatedChBtn.addEventListener("click", () => {
      const targetCh = lastAnalysis && (lastAnalysis.dominantKey === "delta" || lastAnalysis.dominantKey === "theta") ? "19" : "21";
      NEURO.switchView("atlas", true, { chapterId: targetCh });
    });
  }

  if (sampleRateEl) {
    sampleRateEl.min = "16";
    sampleRateEl.addEventListener("change", () => {
      const fs = Math.max(16, Math.min(1024, +sampleRateEl.value || 128));
      sampleRateEl.value = String(fs);
      if (currentSourceMeta.kind === "simulation") {
        loadSelectedPreset(false);
      } else if (currentSourceMeta.kind === "file" && lastUploadedText) {
        processUploadedText(lastUploadedText, lastUploadedFileName);
      }
    });
  }

  if (fileInputEl) {
    fileInputEl.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      if (file.size > MAX_EEG_FILE_BYTES) {
        showParseError(t("eegFileTooLargeToast"));
        return;
      }

      const colSelect = document.getElementById("eegColumnSelect");
      if (colSelect) colSelect.value = "auto";

      const reader = new FileReader();
      reader.onload = () => {
        processUploadedText(String(reader.result || ""), file.name);
      };
      reader.onerror = () => {
        showParseError(t("eegBadFileToast"));
      };
      reader.readAsText(file, "UTF-8");
    });
  }

  document.addEventListener("change", (e) => {
    if (e.target && e.target.id === "eegColumnSelect" && lastUploadedText) {
      processUploadedText(lastUploadedText, lastUploadedFileName);
    }
  });

  if (askAiBtn) {
    askAiBtn.addEventListener("click", () => {
      if (!lastAnalysis || lastAnalysis.count < MIN_SAMPLES) {
        showToast(t("eegBadFileToast"), "error", { id: EEG_ERROR_TOAST_ID });
        return;
      }
      const bandText = Object.values(lastAnalysis.bands)
        .map((b) => `${b.label}: ${b.status === "ok" ? b.pct + "%" : "N/A (above Nyquist)"}`)
        .join(", ");
      const summary = [
        `Source (${currentSourceMeta.kind}): ${currentSourceMeta.label}`,
        `Sample Rate: ${lastAnalysis.fs} Hz (Nyquist ${lastAnalysis.nyquist} Hz, window ${lastAnalysis.durationSec}s, analyzed ${lastAnalysis.analyzedCount} of ${lastAnalysis.count} samples)`,
        `Peak Frequency: ${lastAnalysis.peakFreq} Hz`,
        `Dominant Analyzable Band: ${lastAnalysis.dominantLabel}`,
        `RMS Amplitude: ${lastAnalysis.rms} µV`,
        `Band Power Distribution: ${bandText}`,
        `Note: Educational spectrum summary only — not medical diagnosis.`
      ].join("\n");

      const chatMod = NEURO.getModule("chat");
      if (chatMod.askWithContext) {
        chatMod.askWithContext({
          displayText: `📈 EEG (${lastAnalysis.dominantKey.toUpperCase()} · ${lastAnalysis.peakFreq} Hz)`,
          prompt: `${t("eegPromptPrefix")}\n${summary}`,
          context: summary
        });
      }
    });
  }

  document.querySelectorAll('#view-research .sub-tab[data-sub="eeg"]').forEach((btn) => {
    btn.addEventListener("click", () => setTimeout(drawWaveform, 30));
  });

  window.addEventListener("resize", () => {
    if (NEURO.getActiveView() === "research") drawWaveform();
  });

  NEURO.eegParser = { parseSignalText, analyzeSignal };

  NEURO.registerModule("eeglab", {
    onLanguageChange: () => {
      renderAnalysisUI();
    },
    onViewChange: (viewName) => {
      if (viewName === "research") setTimeout(drawWaveform, 40);
    }
  });

  loadSelectedPreset(false);
})();