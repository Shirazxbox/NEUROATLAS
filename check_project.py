#!/usr/bin/env python3
"""Automated integrity, syntax & readiness check for NEUROATLAS."""
import ast
from pathlib import Path
import re
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parent

REQUIRED_FILES = [
    "index.html",
    "server.py",
    "api/__init__.py",
    "api/status.py",
    "api/chat.py",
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
    """Verify quotes and braces are balanced in pure JSON-like JS data files."""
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


def main() -> int:
    errors = []
    warnings = []

    print("=== NEUROATLAS Project Integrity Check ===")

    # 1. Required files
    for rel in REQUIRED_FILES:
        if not (ROOT / rel).is_file():
            errors.append(f"Missing required file: {rel}")

    # 2. Python syntax check
    py_targets = [ROOT / "server.py", ROOT / "NEUROATLAS.py", ROOT / "check_project.py", *(ROOT / "api").glob("*.py")]
    for py_file in py_targets:
        if py_file.is_file():
            try:
                ast.parse(py_file.read_text(encoding="utf-8"), filename=str(py_file))
            except SyntaxError as exc:
                errors.append(f"Python syntax error in {py_file.relative_to(ROOT)}: {exc}")

    # 3. JavaScript syntax / truncation check
    node_bin = shutil.which("node")
    if node_bin:
        for js_file in (ROOT / "js").rglob("*.js"):
            proc = subprocess.run([node_bin, "--check", str(js_file)], capture_output=True, text=True)
            if proc.returncode != 0:
                errors.append(f"JS syntax error in {js_file.relative_to(ROOT)}: {proc.stderr.strip()}")
    else:
        for rel in PURE_DATA_JS:
            p = ROOT / rel
            if p.is_file():
                err = check_pure_data_js_balance(p.read_text(encoding="utf-8"))
                if err:
                    errors.append(f"JS data integrity error in {rel}: {err}")

    # 4. Theme registry vs css/themes/
    reg_file = ROOT / "js/data/themes-registry.js"
    if reg_file.is_file():
        reg_text = reg_file.read_text(encoding="utf-8")
        theme_ids = re.findall(r'id:\s*"([a-z0-9-]+)"', reg_text)
        theme_paths = re.findall(r'css:\s*"(/css/themes/[a-z0-9-]+\.css)"', reg_text)

        if len(theme_ids) != len(theme_paths):
            errors.append("Mismatch between theme ids and css paths in themes-registry.js")

        registered_files = set()
        for tid, tpath in zip(theme_ids, theme_paths):
            target = ROOT / tpath.lstrip("/")
            registered_files.add(target.name)
            if not target.is_file():
                errors.append(f"Theme '{tid}' points to missing file: {tpath}")
            else:
                css_text = target.read_text(encoding="utf-8")
                if f'[data-theme="{tid}"]' not in css_text:
                    warnings.append(f"Theme CSS {tpath} is missing selector [data-theme=\"{tid}\"]")

        themes_dir = ROOT / "css/themes"
        if themes_dir.is_dir():
            for css_file in themes_dir.glob("*.css"):
                if css_file.name not in registered_files:
                    warnings.append(f"Unregistered theme file in css/themes/: {css_file.name}")

    # 5. index.html local asset links & data-i18n keys
    index_file = ROOT / "index.html"
    i18n_file = ROOT / "js/data/ui-i18n.js"
    if index_file.is_file():
        html = index_file.read_text(encoding="utf-8")
        local_refs = re.findall(r'(?:src|href)="(/(?!/)[^"]+)"', html)
        for ref in local_refs:
            if not (ROOT / ref.lstrip("/")).is_file():
                errors.append(f"index.html references missing local asset: {ref}")

        if i18n_file.is_file():
            i18n_text = i18n_file.read_text(encoding="utf-8")
            keys = set(re.findall(r'data-i18n(?:-placeholder)?="([A-Za-z0-9_]+)"', html))
            for k in sorted(keys):
                if f"{k}:" not in i18n_text:
                    errors.append(f"index.html uses i18n key '{k}' not found in js/data/ui-i18n.js")

    # 6. Security / .gitignore check
    gitignore = ROOT / ".gitignore"
    if not gitignore.is_file():
        warnings.append("No .gitignore file found. Ensure .env is never committed to GitHub!")
    else:
        gi_text = gitignore.read_text(encoding="utf-8")
        if ".env" not in gi_text:
            errors.append(".gitignore exists but does NOT ignore '.env'!")

    # 7. Legacy cleanup reminders
    for legacy in ("css/themes.css", "js/ui.js", "js/app.js", "neuroatlas-data.js", "neuroatlas-i18n-data.js"):
        if (ROOT / legacy).is_file():
            warnings.append(f"Legacy file still at old path (safe to remove after testing): {legacy}")

    if warnings:
        print("\nWarnings:")
        for w in warnings:
            print(f"  [!] {w}")

    if errors:
        print("\nErrors found:")
        for e in errors:
            print(f"  [X] {e}")
        return 1

    print("\n[OK] All files, JS/Python syntax, themes, and i18n keys passed!")
    return 0


if __name__ == "__main__":
    sys.exit(main())