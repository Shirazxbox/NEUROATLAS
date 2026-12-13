#!/usr/bin/env python3
"""Automated integrity, syntax, i18n parity, JS contract & unit-test check for NEUROATLAS."""
import ast
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parent

BACKEND_FILES = [
    "server.py",
    "NEUROATLAS.py",
    "check_project.py",
    "api/__init__.py",
    "api/status.py",
    "api/chat.py",
    "tests/__init__.py",
    "tests/test_api.py",
    ".env.example",
    ".gitignore",
]

FRONTEND_FILES = [
    "index.html",
    "app.html",
    "offline.html",
    "manifest.webmanifest",
    "sw.js",
    "css/layout.css",
    "js/data/neuroatlas-data.js",
    "js/data/neuroatlas-i18n-data.js",
    "js/data/themes-registry.js",
    "js/data/ui-i18n.js",
    "js/core/state.js",
    "js/core/ui.js",
    "js/modules/chat.js",
    "js/modules/atlas.js",
    "js/modules/brain3d.js",
    "js/modules/research.js",
    "js/modules/eeglab.js",
    "js/modules/learn.js",
    "js/modules/contact.js",
]

PURE_DATA_JS = [
    "js/data/neuroatlas-data.js",
    "js/data/neuroatlas-i18n-data.js",
    "js/data/themes-registry.js",
    "js/data/ui-i18n.js",
]


def check_pure_data_js_balance(text: str) -> str | None:
    stack = []
    in_str = None
    in_line_comment = False
    in_block_comment = False
    escaped = False
    i = 0
    n = len(text)

    while i < n:
        ch = text[i]
        nxt = text[i + 1] if i + 1 < n else ""

        if in_line_comment:
            if ch == "\n":
                in_line_comment = False
            i += 1
            continue

        if in_block_comment:
            if ch == "*" and nxt == "/":
                in_block_comment = False
                i += 2
                continue
            i += 1
            continue

        if in_str:
            if escaped:
                escaped = False
            elif ch == "\\":
                escaped = True
            elif ch == in_str:
                in_str = None
            i += 1
            continue

        if ch == "/" and nxt == "/":
            in_line_comment = True
            i += 2
            continue
        if ch == "/" and nxt == "*":
            in_block_comment = True
            i += 2
            continue
        if ch in ('"', "'", "`"):
            in_str = ch
        elif ch in ("{", "[", "("):
            stack.append(ch)
        elif ch in ("}", "]", ")"):
            pairs = {"}": "{", "]": "[", ")": "("}
            if not stack or stack[-1] != pairs[ch]:
                return f"Unmatched closing '{ch}' at index {i}"
            stack.pop()
        i += 1

    if in_str:
        return f"Unclosed string literal ({in_str}) — file may be truncated"
    if stack:
        return f"Unclosed brackets/braces remaining: {''.join(stack)}"
    return None


def check_i18n_parity(node_bin: str | None, i18n_file: Path, html_keys: set[str], html_name: str) -> list[str]:
    errs: list[str] = []
    if not i18n_file.is_file() or not html_keys:
        return errs

    if node_bin:
        checker = """
const fs = require("fs");
const vm = require("vm");
const [i18nPath, keysJson] = process.argv.slice(-2);
const code = fs.readFileSync(i18nPath, "utf8");
const keys = JSON.parse(keysJson);
const sandbox = { window: {} };
vm.runInNewContext(code, sandbox);
const dict = sandbox.window.NEURO_I18N || {};
const missing = [];
for (const lang of ["en", "fa", "tr"]) {
  const obj = dict[lang] || {};
  for (const k of keys) {
    if (obj[k] === undefined || obj[k] === "") {
      missing.push(lang + ":" + k);
    }
  }
}
console.log(JSON.stringify(missing));
"""
        proc = subprocess.run(
            [node_bin, "-", str(i18n_file), json.dumps(sorted(html_keys))],
            input=checker,
            capture_output=True,
            text=True,
            encoding="utf-8",
        )
        if proc.returncode != 0:
            errs.append(f"Failed to evaluate ui-i18n.js in Node: {proc.stderr.strip()}")
            return errs
        try:
            missing = json.loads(proc.stdout.strip() or "[]")
            if missing:
                errs.append(f"Missing i18n keys in ui-i18n.js ({html_name}): {', '.join(missing[:20])}")
        except Exception as exc:
            errs.append(f"Could not parse i18n check output: {exc}")
        return errs

    i18n_text = i18n_file.read_text(encoding="utf-8")
    for k in sorted(html_keys):
        if f"{k}:" not in i18n_text:
            errs.append(f"{html_name} uses i18n key '{k}' not found in js/data/ui-i18n.js")
    return errs


def check_js_citation_contract(node_bin: str | None) -> list[str]:
    errs: list[str] = []
    chat_js = ROOT / "js/modules/chat.js"
    if not node_bin or not chat_js.is_file():
        return errs

    tester = """
const fs = require("fs");
const vm = require("vm");
const assert = require("assert");
const chatPath = process.argv[process.argv.length - 1];
const code = fs.readFileSync(chatPath, "utf8");
const sandbox = {
  window: { SpeechRecognition: null, webkitSpeechRecognition: null },
  document: { getElementById: () => null },
  navigator: {},
};
sandbox.window.NEURO = {
  escapeHtml: (s) => String(s),
  t: (k) => k,
  showToast: () => {},
  getLang: () => "en",
  registerModule: () => {},
};
vm.runInNewContext(code, sandbox);
const fn = sandbox.window.NEURO_SANITIZE_CITATIONS;
assert.strictEqual(typeof fn, "function", "NEURO_SANITIZE_CITATIONS missing");

const cites3 = [
  { pmid: "11111111", title: "A" },
  { pmid: "22222222", title: "B" },
  { pmid: "33333333", title: "C" },
];
assert.strictEqual(
  fn("Single [1], pair [1, 2], range [1-3], clipped [2-5], and invalid [4].", cites3),
  "Single [1], pair [1, 2], range [1, 2, 3], clipped [2, 3], and invalid."
);
assert.strictEqual(
  fn("Single [1], pair [1, 2], range [1-3], and invalid [4].", []),
  "Single, pair, range, and invalid."
);
console.log("OK");
"""
    proc = subprocess.run(
        [node_bin, "-", str(chat_js)],
        input=tester,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    if proc.returncode != 0 or "OK" not in (proc.stdout or ""):
        errs.append(f"JS citation contract check failed: {(proc.stderr or proc.stdout).strip()}")
    else:
        print("JS citation contract check (Node): OK")
    return errs


def check_js_toast_contract(node_bin: str | None) -> list[str]:
    errs: list[str] = []
    state_js = ROOT / "js/core/state.js"
    if not node_bin or not state_js.is_file():
        return errs

    tester = """
const fs = require("fs");
const vm = require("vm");
const assert = require("assert");
const statePath = process.argv[process.argv.length - 1];
const code = fs.readFileSync(statePath, "utf8");

function makeNode(tag) {
  return {
    tagName: tag.toUpperCase(),
    id: "",
    className: "",
    dataset: {},
    attributes: {},
    children: [],
    textContent: "",
    parentNode: null,
    setAttribute(k, v) { this.attributes[k] = String(v); },
    appendChild(child) {
      child.parentNode = this;
      this.children.push(child);
      if (child.id) elementsById[child.id] = child;
      return child;
    },
    remove() {
      if (this.parentNode) {
        this.parentNode.children = this.parentNode.children.filter((c) => c !== this);
        this.parentNode = null;
      }
    },
    querySelectorAll(sel) {
      if (sel === ".toast") {
        return this.children.filter((c) => String(c.className).split(/\\s+/).includes("toast"));
      }
      return [];
    }
  };
}

const elementsById = {};
const bodyNode = makeNode("body");
let clearedTimers = 0;
let nextTimerId = 1;

const sandbox = {
  window: { location: { search: "" } },
  localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  document: {
    body: bodyNode,
    getElementById: (id) => elementsById[id] || null,
    createElement: (tag) => makeNode(tag),
  },
  setTimeout: () => nextTimerId++,
  clearTimeout: () => { clearedTimers++; },
};
vm.runInNewContext(code, sandbox);
const NEURO = sandbox.window.NEURO;
assert.strictEqual(typeof NEURO.showToast, "function", "showToast missing");
assert.strictEqual(typeof NEURO.dismissToast, "function", "dismissToast missing");

NEURO.showToast("Err 1", "error", { id: "diagnostic-error" });
NEURO.showToast("Err 2", "error", { id: "diagnostic-error" });
NEURO.showToast("Err 3", "error", { id: "diagnostic-error" });

const region = elementsById.toastRegion;
assert.ok(region, "toastRegion should exist");
assert.strictEqual(region.children.length, 1, "Same-form error toasts should not stack");
assert.strictEqual(region.children[0].textContent, "Err 3");
assert.strictEqual(clearedTimers, 2, "Replaced toast timers should be cleared");

NEURO.showToast("Other notice", "info", { id: "other-section" });
assert.strictEqual(region.children.length, 2, "Other section toast should remain");

NEURO.dismissToast("diagnostic-error");
assert.strictEqual(region.children.length, 1, "Targeted dismiss should remove only matching form toast");
assert.strictEqual(region.children[0].dataset.toastId, "other-section");
console.log("OK");
"""
    proc = subprocess.run(
        [node_bin, "-", str(state_js)],
        input=tester,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    if proc.returncode != 0 or "OK" not in (proc.stdout or ""):
        errs.append(f"JS toast contract check failed: {(proc.stderr or proc.stdout).strip()}")
    else:
        print("JS toast contract check (Node): OK")
    return errs


def check_js_eeg_error_reset_contract(node_bin: str | None) -> list[str]:
    errs: list[str] = []
    eeg_js = ROOT / "js/modules/eeglab.js"
    if not node_bin or not eeg_js.is_file():
        return errs

    tester = """
const fs = require("fs");
const vm = require("vm");
const assert = require("assert");
const eegPath = process.argv[process.argv.length - 1];
const code = fs.readFileSync(eegPath, "utf8");

function makeEl(id, extra = {}) {
  const el = {
    id,
    value: "",
    textContent: "",
    innerHTML: "",
    hidden: false,
    disabled: false,
    style: {},
    attributes: {},
    listeners: {},
    width: 520,
    height: 220,
    files: [],
    addEventListener(type, fn) { this.listeners[type] = fn; },
    setAttribute(k, v) { this.attributes[k] = String(v); },
    getAttribute(k) { return this.attributes[k]; },
    appendChild(child) {
      if (child.id) byId[child.id] = child;
      if (child.id === "eegColumnWrap") {
        byId.eegColumnSelect = makeEl("eegColumnSelect", { value: "auto" });
      }
    },
    before(node) {
      if (node && node.id) byId[node.id] = node;
    },
    ...extra,
  };
  return el;
}

const byId = {};
const controlsEl = makeEl("controls");
const statsRowEl = makeEl("statsRow");
const subEegEl = makeEl("sub-eeg", {
  querySelector(sel) {
    if (sel === ".eeg-controls") return controlsEl;
    if (sel === ".eeg-stats-row") return statsRowEl;
    return null;
  }
});
byId["sub-eeg"] = subEegEl;
byId.eegPresetSelect = makeEl("eegPresetSelect", { value: "alpha" });
byId.eegLoadSampleBtn = makeEl("eegLoadSampleBtn");
byId.eegDownloadSampleBtn = makeEl("eegDownloadSampleBtn");
byId.eegRelatedChBtn = makeEl("eegRelatedChBtn");
byId.eegSampleRate = makeEl("eegSampleRate", { value: "128" });
byId.eegFileInput = makeEl("eegFileInput");
byId.eegAskAiBtn = makeEl("eegAskAiBtn");
byId.eegDominantVal = makeEl("eegDominantVal");
byId.eegPeakVal = makeEl("eegPeakVal");
byId.eegRmsVal = makeEl("eegRmsVal");
byId.eegCountVal = makeEl("eegCountVal");
let clearRectCalls = 0;
const fakeCtx = {
  setTransform() {},
  clearRect() { clearRectCalls++; },
  beginPath() {},
  moveTo() {},
  lineTo() {},
  stroke() {},
  createLinearGradient() { return { addColorStop() {} }; },
  fillText() {},
};
byId.eegWaveCanvas = makeEl("eegWaveCanvas", {
  parentElement: { clientWidth: 520, clientHeight: 220 },
  getContext: () => fakeCtx,
});
byId.eegBandsList = makeEl("eegBandsList");

let nextFileContent = "";
class MockFileReader {
  readAsText() {
    this.result = nextFileContent;
    if (typeof this.onload === "function") this.onload();
  }
}

const toasts = [];
const dismissed = [];
const sandbox = {
  FileReader: MockFileReader,
  window: {
    devicePixelRatio: 1,
    addEventListener: () => {},
    NEURO: {
      escapeHtml: (s) => String(s),
      t: (k) => k,
      showToast: (msg, type, opts) => toasts.push({ msg, type, opts }),
      dismissToast: (id) => dismissed.push(id),
      getLang: () => "en",
      getActiveView: () => "research",
      switchView: () => {},
      getModule: () => ({}),
      registerModule: () => {},
    },
  },
  document: {
    documentElement: {},
    getElementById: (id) => byId[id] || null,
    createElement: (tag) => makeEl(tag),
    querySelectorAll: () => [],
    addEventListener: () => {},
  },
  getComputedStyle: () => ({ getPropertyValue: () => "" }),
  setTimeout,
  clearTimeout,
};
sandbox.window.NEURO.window = sandbox.window;
vm.runInNewContext(code, sandbox);

// 1. Initial valid sample
assert.strictEqual(byId.eegDominantVal.textContent, "ALPHA");
assert.strictEqual(byId.eegCountVal.textContent, "512/512");
assert.strictEqual(byId.eegAskAiBtn.disabled, false);
assert.strictEqual(byId.eegWaveCanvas.hidden, false);

// 2. Upload broken.csv
nextFileContent = "bad,12\\n1,14\\n2,15\\n3,12";
byId.eegFileInput.files = [{ name: "broken.csv", size: nextFileContent.length }];
byId.eegFileInput.listeners.change({ target: byId.eegFileInput });

assert.strictEqual(byId.eegDominantVal.textContent, "—");
assert.strictEqual(byId.eegPeakVal.textContent, "—");
assert.strictEqual(byId.eegRmsVal.textContent, "—");
assert.strictEqual(byId.eegCountVal.textContent, "—");
assert.strictEqual(byId.eegAskAiBtn.disabled, true, "Explain button must be disabled on invalid upload");
assert.strictEqual(byId.eegWaveCanvas.hidden, true, "Previous waveform must be hidden on invalid upload");
assert.ok(clearRectCalls > 0, "Previous canvas must be cleared");
assert.strictEqual(byId.eegMetaBox.hidden, true, "Previous Active source metaBox must be cleared/hidden");
assert.strictEqual(byId.eegMetaBox.innerHTML, "");
assert.strictEqual(byId.eegBandsList.innerHTML, "");
assert.strictEqual(byId.eegParseWarnBox.hidden, false);
assert.ok(byId.eegParseWarnBox.innerHTML.includes("Invalid time value"));

// 3. Upload valid CSV immediately after error
const validRows = Array.from({ length: 20 }, (_, i) => `${(i / 128).toFixed(4)},${(30 * Math.sin(2 * Math.PI * 10 * (i / 128))).toFixed(3)}`);
nextFileContent = validRows.join("\\n");
byId.eegFileInput.files = [{ name: "valid.csv", size: nextFileContent.length }];
byId.eegFileInput.listeners.change({ target: byId.eegFileInput });

assert.strictEqual(byId.eegCountVal.textContent, "20/20");
assert.strictEqual(byId.eegAskAiBtn.disabled, false);
assert.strictEqual(byId.eegWaveCanvas.hidden, false);
assert.strictEqual(byId.eegMetaBox.hidden, false);
assert.ok(byId.eegMetaBox.innerHTML.includes("valid.csv"));
assert.strictEqual(byId.eegParseWarnBox.hidden, true);
assert.ok(dismissed.includes("eeg-file-error"));
console.log("OK");
"""
    proc = subprocess.run(
        [node_bin, "-", str(eeg_js)],
        input=tester,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    if proc.returncode != 0 or "OK" not in (proc.stdout or ""):
        errs.append(f"JS EEG error-reset contract check failed: {(proc.stderr or proc.stdout).strip()}")
    else:
        print("JS EEG error-reset contract check (Node): OK")
    return errs


def check_secret_leaks() -> list[str]:
    errs: list[str] = []
    secret_patterns = [
        (r"AIza[0-9A-Za-z_-]{25,}", "Potential Google/Gemini API key"),
        (r"gsk_[0-9A-Za-z]{20,}", "Potential Groq API key"),
    ]
    scan_paths = [ROOT / ".env.example"]
    if (ROOT / "js").is_dir():
        scan_paths.extend((ROOT / "js").rglob("*.js"))
    for html_name in ("index.html", "app.html"):
        if (ROOT / html_name).is_file():
            scan_paths.append(ROOT / html_name)

    for p in scan_paths:
        if not p.is_file():
            continue
        txt = p.read_text(encoding="utf-8", errors="ignore")
        for pat, label in secret_patterns:
            if re.search(pat, txt):
                errs.append(f"{label} detected in {p.relative_to(ROOT)}!")
    return errs


def main() -> int:
    backend_only = "--backend-only" in sys.argv
    errors: list[str] = []
    warnings: list[str] = []

    print("=== NEUROATLAS Project Integrity Check ===")

    required = BACKEND_FILES if backend_only else (BACKEND_FILES + FRONTEND_FILES)
    for rel in required:
        if not (ROOT / rel).is_file():
            errors.append(f"Missing required file: {rel}")

    py_targets = [
        ROOT / "server.py",
        ROOT / "NEUROATLAS.py",
        ROOT / "check_project.py",
        *(ROOT / "api").glob("*.py"),
        *(ROOT / "tests").glob("*.py"),
    ]
    for py_file in py_targets:
        if py_file.is_file():
            try:
                ast.parse(py_file.read_text(encoding="utf-8"), filename=str(py_file))
            except SyntaxError as exc:
                errors.append(f"Python syntax error in {py_file.relative_to(ROOT)}: {exc}")

    node_bin = shutil.which("node")
    if not backend_only and (ROOT / "js").is_dir():
        if node_bin:
            for js_file in (ROOT / "js").rglob("*.js"):
                proc = subprocess.run([node_bin, "--check", str(js_file)], capture_output=True, text=True)
                if proc.returncode != 0:
                    errors.append(f"JS syntax error in {js_file.relative_to(ROOT)}: {proc.stderr.strip()}")
            sw_file = ROOT / "sw.js"
            if sw_file.is_file():
                proc = subprocess.run([node_bin, "--check", str(sw_file)], capture_output=True, text=True)
                if proc.returncode != 0:
                    errors.append(f"JS syntax error in sw.js: {proc.stderr.strip()}")
            errors.extend(check_js_citation_contract(node_bin))
            errors.extend(check_js_toast_contract(node_bin))
            errors.extend(check_js_eeg_error_reset_contract(node_bin))
        else:
            for rel in PURE_DATA_JS:
                p = ROOT / rel
                if p.is_file():
                    err = check_pure_data_js_balance(p.read_text(encoding="utf-8"))
                    if err:
                        errors.append(f"JS data integrity error in {rel}: {err}")

    if not backend_only:
        reg_file = ROOT / "js/data/themes-registry.js"
        if reg_file.is_file():
            reg_text = reg_file.read_text(encoding="utf-8")
            theme_ids = re.findall(r'id:\s*"([a-z0-9-]+)"', reg_text)
            theme_paths = re.findall(r'css:\s*"(/css/themes/[a-z0-9-]+\.css)"', reg_text)
            if len(theme_ids) != len(theme_paths):
                errors.append("Mismatch between theme ids and css paths in themes-registry.js")
            for tid, tpath in zip(theme_ids, theme_paths):
                target = ROOT / tpath.lstrip("/")
                if not target.is_file():
                    errors.append(f"Theme '{tid}' points to missing file: {tpath}")
                else:
                    css_text = target.read_text(encoding="utf-8")
                    if f'[data-theme="{tid}"]' not in css_text:
                        warnings.append(f'Theme CSS {tpath} is missing selector [data-theme="{tid}"]')

        i18n_file = ROOT / "js/data/ui-i18n.js"
        for html_name in ("index.html", "app.html"):
            html_file = ROOT / html_name
            if not html_file.is_file():
                continue
            html = html_file.read_text(encoding="utf-8")
            local_refs = re.findall(r'(?:src|href)="(/(?!/)[^"]+)"', html)
            for ref in local_refs:
                clean_ref = ref.split("#", 1)[0].split("?", 1)[0].lstrip("/")
                if not clean_ref:
                    continue
                if not (ROOT / clean_ref).is_file():
                    errors.append(f"{html_name} references missing local asset: {ref}")
            keys = set(re.findall(r'data-i18n(?:-placeholder|-aria)?="([A-Za-z0-9_]+)"', html))
            errors.extend(check_i18n_parity(node_bin, i18n_file, keys, html_name))

    gitignore = ROOT / ".gitignore"
    if not gitignore.is_file():
        errors.append("Missing .gitignore file!")
    elif ".env" not in gitignore.read_text(encoding="utf-8"):
        errors.append(".gitignore does NOT ignore '.env'!")

    errors.extend(check_secret_leaks())

    if (ROOT / "tests").is_dir():
        print("Running backend unit tests...")
        test_proc = subprocess.run(
            [sys.executable, "-m", "unittest", "discover", "-s", "tests", "-p", "test_*.py", "-v"],
            cwd=str(ROOT),
            capture_output=True,
            text=True,
        )
        if test_proc.returncode != 0:
            errors.append("Backend unit tests failed:\n" + (test_proc.stderr or test_proc.stdout))
        else:
            print(test_proc.stderr.strip() or test_proc.stdout.strip())

    if warnings:
        print("\nWarnings:")
        for w in warnings:
            print(f"  [!] {w}")

    if errors:
        print("\nErrors found:")
        for e in errors:
            print(f"  [X] {e}")
        return 1

    print("\n[OK] Integrity check & unit tests passed!")
    return 0


if __name__ == "__main__":
    sys.exit(main())