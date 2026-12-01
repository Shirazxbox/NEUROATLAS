/* ==========================================================================
   NEUROATLAS — Lightweight EEG Waveform & Frequency Band Analyzer
   Reference Samples (PhysioNet-style distributions) + Strict CSV Validation
   + Hann-windowed DFT + Cautious Educational AI Interpretation
   ========================================================================== */

(function () {
  "use strict";

  const NEURO = window.NEURO;
  const { escapeHtml, t, showToast } = NEURO;

  const MAX_EEG_FILE_BYTES = 512 * 1024; // 512 KB limit
  const MAX_SAMPLES = 4096;
  const MIN_SAMPLES = 16;

  const presetEl = document.getElementById("eegPresetSelect");
  const loadSampleBtn = document.getElementById("eegLoadSampleBtn");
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
  let currentSourceName = "alpha";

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
        // Resting eyes-closed occipital alpha (~10.2 Hz)
        v =
          34 * Math.sin(2 * Math.PI * 10.2 * sec) +
          9 * Math.sin(2 * Math.PI * 6.1 * sec) +
          5 * Math.sin(2 * Math.PI * 18.0 * sec);
      } else if (kind === "beta") {
        // Focused cognitive task beta (13-30 Hz)
        v =
          22 * Math.sin(2 * Math.PI * 19.5 * sec) +
          12 * Math.sin(2 * Math.PI * 24.0 * sec) +
          7 * Math.sin(2 * Math.PI * 10.0 * sec);
      } else if (kind === "theta") {
        // Drowsy transition theta (4-8 Hz)
        v =
          38 * Math.sin(2 * Math.PI * 5.8 * sec) +
          12 * Math.sin(2 * Math.PI * 2.4 * sec) +
          8 * Math.sin(2 * Math.PI * 9.5 * sec);
      } else {
        // Slow-wave N3 sleep delta (0.5-4 Hz)
        v =
          68 * Math.sin(2 * Math.PI * 1.8 * sec) +
          22 * Math.sin(2 * Math.PI * 3.1 * sec) +
          9 * Math.sin(2 * Math.PI * 5.2 * sec);
      }
      out.push(+(v + microVar).toFixed(3));
    }
    return out;
  }

  function parseSignalText(raw) {
    if (typeof raw !== "string" || raw.includes("\u0000")) return [];
    const lines = raw.split(/\r?\n/);
    const values = [];
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const parts = trimmed.split(/[\s,;]+/).filter(Boolean);
      const nums = parts
        .map((p) => Number(p))
        .filter((x) => Number.isFinite(x) && Math.abs(x) < 1e6);

      // Skip header rows where no numeric column exists
      if (nums.length === 0) continue;
      if (nums.length === 1) {
        values.push(nums[0]);
      } else {
        // Support [time, voltage] or [channel1, channel2] by taking the last numeric column
        values.push(nums[nums.length - 1]);
      }
      if (values.length >= MAX_SAMPLES) break;
    }
    return values;
  }

  function analyzeSignal(samples, fs) {
    const slice = samples.slice(0, 1024);
    const N = slice.length;
    if (N < MIN_SAMPLES) return null;

    const mean = slice.reduce((acc, x) => acc + x, 0) / N;
    const centered = slice.map((x) => x - mean);
    const rms = Math.sqrt(centered.reduce((acc, x) => acc + x * x, 0) / N);

    const windowed = centered.map(
      (x, n) => x * 0.5 * (1 - Math.cos((2 * Math.PI * n) / (N - 1)))
    );

    const freqStep = fs / N;
    const maxK = Math.min(Math.floor(30.5 / freqStep), Math.floor(N / 2));
    const minK = Math.max(1, Math.ceil(0.5 / freqStep));
    if (maxK < minK) return null;

    const bands = {
      delta: { label: "Delta (0.5–4 Hz)", power: 0, pct: 0 },
      theta: { label: "Theta (4–8 Hz)", power: 0, pct: 0 },
      alpha: { label: "Alpha (8–13 Hz)", power: 0, pct: 0 },
      beta: { label: "Beta (13–30 Hz)", power: 0, pct: 0 }
    };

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

      if (freq < 4.0) bands.delta.power += pwr;
      else if (freq < 8.0) bands.theta.power += pwr;
      else if (freq < 13.0) bands.alpha.power += pwr;
      else if (freq <= 30.5) bands.beta.power += pwr;
    }

    const totalPower =
      bands.delta.power + bands.theta.power + bands.alpha.power + bands.beta.power;

    let dominantKey = "alpha";
    let maxBandPower = -1;
    Object.entries(bands).forEach(([key, obj]) => {
      obj.pct = totalPower > 0 ? Math.round((obj.power / totalPower) * 100) : 25;
      if (obj.power > maxBandPower) {
        maxBandPower = obj.power;
        dominantKey = key;
      }
    });

    return {
      count: samples.length,
      analyzedCount: N,
      fs,
      rms: rms.toFixed(1),
      peakFreq: peakFreq.toFixed(1),
      dominantKey,
      dominantLabel: bands[dominantKey].label,
      bands
    };
  }

  function drawWaveform() {
    if (!waveCanvas || !currentSamples.length) return;
    const parent = waveCanvas.parentElement;
    const w = parent ? parent.clientWidth : 520;
    const h = parent ? parent.clientHeight : 220;
    if (w < 20 || h < 20) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    waveCanvas.width = w * dpr;
    waveCanvas.height = h * dpr;
    const ctx = waveCanvas.getContext("2d");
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

  function renderAnalysisUI() {
    if (!lastAnalysis) {
      if (askAiBtn) askAiBtn.disabled = true;
      return;
    }
    if (askAiBtn) askAiBtn.disabled = false;
    if (domValEl) domValEl.textContent = lastAnalysis.dominantKey.toUpperCase();
    if (peakValEl) peakValEl.textContent = `${lastAnalysis.peakFreq} Hz`;
    if (rmsValEl) rmsValEl.textContent = `${lastAnalysis.rms} µV`;
    if (countValEl) countValEl.textContent = String(lastAnalysis.count);

    if (waveCanvas) {
      waveCanvas.setAttribute(
        "aria-label",
        `EEG waveform: ${lastAnalysis.dominantLabel}, peak ${lastAnalysis.peakFreq} Hz, RMS ${lastAnalysis.rms} microvolts`
      );
    }

    if (bandsListEl) {
      bandsListEl.innerHTML = Object.values(lastAnalysis.bands)
        .map(
          (b) => `<div class="eeg-band-row">
            <div class="eeg-band-head"><span>${escapeHtml(b.label)}</span><span>${b.pct}%</span></div>
            <div class="eeg-band-track"><div class="eeg-band-fill" style="width:${b.pct}%"></div></div>
          </div>`
        )
        .join("");
    }

    drawWaveform();
  }

  function runSampleAnalysis(samples, fs, sourceName) {
    const result = analyzeSignal(samples, fs);
    if (!result) {
      showToast(t("eegBadFileToast"), "error");
      return false;
    }
    currentSamples = samples;
    currentSampleRate = fs;
    currentSourceName = sourceName;
    lastAnalysis = result;
    renderAnalysisUI();
    return true;
  }

  function loadSelectedPreset(notify = false) {
    const kind = presetEl ? presetEl.value : "alpha";
    const fs = sampleRateEl ? Math.max(32, Math.min(1024, +sampleRateEl.value || 128)) : 128;
    const ok = runSampleAnalysis(generateReferenceSample(kind, fs, 4), fs, `reference:${kind}`);
    if (ok && notify) showToast(t("eegLoadedToast"));
  }

  if (presetEl) {
    presetEl.addEventListener("change", () => loadSelectedPreset(false));
  }

  if (loadSampleBtn) {
    loadSampleBtn.addEventListener("click", () => loadSelectedPreset(true));
  }

  if (sampleRateEl) {
    sampleRateEl.addEventListener("change", () => {
      const fs = Math.max(32, Math.min(1024, +sampleRateEl.value || 128));
      sampleRateEl.value = String(fs);
      if (currentSourceName.startsWith("reference:")) {
        loadSelectedPreset(false);
      } else if (currentSamples.length) {
        runSampleAnalysis(currentSamples, fs, currentSourceName);
      }
    });
  }

  if (fileInputEl) {
    fileInputEl.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      if (file.size > MAX_EEG_FILE_BYTES) {
        showToast(t("eegFileTooLargeToast"), "error");
        fileInputEl.value = "";
        return;
      }

      const reader = new FileReader();
      reader.onload = () => {
        const parsed = parseSignalText(String(reader.result || ""));
        const fs = sampleRateEl ? Math.max(32, Math.min(1024, +sampleRateEl.value || 128)) : 128;
        if (parsed.length < MIN_SAMPLES) {
          showToast(t("eegBadFileToast"), "error");
          return;
        }
        if (runSampleAnalysis(parsed, fs, file.name)) {
          showToast(t("eegLoadedToast"));
        }
      };
      reader.onerror = () => {
        showToast(t("eegBadFileToast"), "error");
      };
      reader.readAsText(file, "UTF-8");
    });
  }

  if (askAiBtn) {
    askAiBtn.addEventListener("click", () => {
      if (!lastAnalysis || lastAnalysis.count < MIN_SAMPLES) {
        showToast(t("eegBadFileToast"), "error");
        return;
      }
      const b = lastAnalysis.bands;
      const summary = [
        `Source: ${currentSourceName}`,
        `Sample Rate: ${lastAnalysis.fs} Hz (analyzed ${lastAnalysis.analyzedCount} of ${lastAnalysis.count} samples)`,
        `Peak Frequency: ${lastAnalysis.peakFreq} Hz`,
        `Dominant Band: ${lastAnalysis.dominantLabel}`,
        `RMS Amplitude: ${lastAnalysis.rms} µV`,
        `Band Power Distribution: Delta ${b.delta.pct}%, Theta ${b.theta.pct}%, Alpha ${b.alpha.pct}%, Beta ${b.beta.pct}%`,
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