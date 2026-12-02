#!/usr/bin/env python3
"""Generate PNG icons (192, 512, maskable), 1200x630 Open Graph cover,
and compact local WebP copies of public-domain microscopy archive specimens."""
import io
from pathlib import Path
import struct
import urllib.request
import zlib

ROOT = Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT / "assets"

FONT_5X7 = {
    "A": [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
    "B": ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
    "C": [".####", "#....", "#....", "#....", "#....", "#....", ".####"],
    "D": ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
    "E": ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
    "G": [".####", "#....", "#....", "#..##", "#...#", "#...#", ".####"],
    "H": ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
    "I": ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "#####"],
    "K": ["#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#...#"],
    "L": ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
    "N": ["#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#", "#...#"],
    "O": [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
    "P": ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
    "R": ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
    "S": [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
    "T": ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
    "U": ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
    "V": ["#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", "..#.."],
    "W": ["#...#", "#...#", "#...#", "#.#.#", "#.#.#", "##.##", "#...#"],
    "X": ["#...#", "#...#", ".#.#.", "..#..", ".#.#.", "#...#", "#...#"],
    "0": [".###.", "#..##", "#.#.#", "#.#.#", "##..#", "#...#", ".###."],
    "2": [".###.", "#...#", "....#", "..##.", ".#...", "#....", "#####"],
    "6": [".###.", "#....", "#....", "####.", "#...#", "#...#", ".###."],
    ".": [".....", ".....", ".....", ".....", ".....", "..##.", "..##."],
    " ": [".....", ".....", ".....", ".....", ".....", ".....", "....."],
}

SPECIMEN_SOURCES = [
    (
        "specimen-tractography.webp",
        "https://upload.wikimedia.org/wikipedia/commons/3/33/Mouse_Tractography.jpg",
    ),
    (
        "specimen-hippocampus.webp",
        "https://upload.wikimedia.org/wikipedia/commons/6/6f/Hippocampus_mossy_fiber_interneuron.jpg",
    ),
    (
        "specimen-spiny.webp",
        "https://upload.wikimedia.org/wikipedia/commons/e/e0/Confocal_image_of_spiny_neuron_-_1.jpg",
    ),
    (
        "specimen-cajal.webp",
        "https://upload.wikimedia.org/wikipedia/commons/5/5b/Cajal_cortex_drawings.png",
    ),
]


def make_chunk(chunk_type: bytes, data: bytes) -> bytes:
    chunk = chunk_type + data
    crc = zlib.crc32(chunk) & 0xFFFFFFFF
    return struct.pack("!I", len(data)) + chunk + struct.pack("!I", crc)


def write_rgb_png(path: Path, width: int, height: int, buf: bytearray):
    rows = bytearray()
    stride = width * 3
    for y in range(height):
        rows.append(0)
        start = y * stride
        rows.extend(buf[start : start + stride])

    ihdr = struct.pack("!IIBBBBB", width, height, 8, 2, 0, 0, 0)
    idat = zlib.compress(bytes(rows), level=6)
    png_bytes = b"".join([
        b"\x89PNG\r\n\x1a\n",
        make_chunk(b"IHDR", ihdr),
        make_chunk(b"IDAT", idat),
        make_chunk(b"IEND", b""),
    ])
    path.write_bytes(png_bytes)


def create_canvas(width: int, height: int, c1: tuple[int, int, int], c2: tuple[int, int, int]) -> bytearray:
    buf = bytearray(width * height * 3)
    for y in range(height):
        t = y / max(1, height - 1)
        r = int(c1[0] + (c2[0] - c1[0]) * t)
        g = int(c1[1] + (c2[1] - c1[1]) * t)
        b = int(c1[2] + (c2[2] - c1[2]) * t)
        row = bytes([r, g, b]) * width
        start = y * width * 3
        buf[start : start + width * 3] = row
    return buf


def set_pixel(buf: bytearray, w: int, h: int, x: int, y: int, color: tuple[int, int, int]):
    if 0 <= x < w and 0 <= y < h:
        idx = (y * w + x) * 3
        buf[idx] = color[0]
        buf[idx + 1] = color[1]
        buf[idx + 2] = color[2]


def draw_circle(buf: bytearray, w: int, h: int, cx: int, cy: int, radius: int, color: tuple[int, int, int]):
    r2 = radius * radius
    for dy in range(-radius, radius + 1):
        for dx in range(-radius, radius + 1):
            if dx * dx + dy * dy <= r2:
                set_pixel(buf, w, h, cx + dx, cy + dy, color)


def draw_thick_line(buf: bytearray, w: int, h: int, x0: int, y0: int, x1: int, y1: int, thickness: int, color: tuple[int, int, int]):
    steps = max(abs(x1 - x0), abs(y1 - y0), 1) * 2
    rad = max(1, thickness // 2)
    for s in range(steps + 1):
        t = s / steps
        x = int(round(x0 + (x1 - x0) * t))
        y = int(round(y0 + (y1 - y0) * t))
        draw_circle(buf, w, h, x, y, rad, color)


def draw_text(buf: bytearray, w: int, h: int, text: str, x0: int, y0: int, scale: int, color: tuple[int, int, int]):
    cursor = x0
    for ch in text.upper():
        glyph = FONT_5X7.get(ch, FONT_5X7[" "])
        for ry, row in enumerate(glyph):
            for rx, bit in enumerate(row):
                if bit == "#":
                    for sy in range(scale):
                        for sx in range(scale):
                            set_pixel(buf, w, h, cursor + rx * scale + sx, y0 + ry * scale + sy, color)
        cursor += 6 * scale


def build_icon(size: int, padding_ratio: float = 0.28) -> bytearray:
    buf = create_canvas(size, size, (12, 23, 19), (22, 46, 38))
    pad = int(size * padding_ratio)
    left = pad
    right = size - pad
    top = pad
    bottom = size - pad
    mid_x = size // 2
    mid_y = size // 2

    stroke = max(4, int(size * 0.068))
    teal = (104, 176, 138)
    gold = (212, 155, 99)
    cream = (244, 238, 225)

    draw_thick_line(buf, size, size, left, bottom, left, top, stroke, gold)
    draw_thick_line(buf, size, size, left, top, right, bottom, stroke, teal)
    draw_thick_line(buf, size, size, right, bottom, right, top, stroke, teal)

    node_r = max(5, int(size * 0.065))
    draw_circle(buf, size, size, left, top, node_r, gold)
    draw_circle(buf, size, size, left, bottom, node_r, gold)
    draw_circle(buf, size, size, right, top, node_r, teal)
    draw_circle(buf, size, size, right, bottom, node_r, teal)
    draw_circle(buf, size, size, mid_x, mid_y, max(4, int(size * 0.052)), cream)
    return buf


def build_og_cover() -> bytearray:
    w, h = 1200, 630
    buf = create_canvas(w, h, (11, 22, 18), (21, 44, 36))

    teal = (104, 176, 138)
    gold = (212, 155, 99)
    cream = (244, 238, 225)
    soft = (182, 206, 194)

    for x in range(32, w - 32):
        set_pixel(buf, w, h, x, 32, teal)
        set_pixel(buf, w, h, x, h - 33, teal)
    for y in range(32, h - 32):
        set_pixel(buf, w, h, 32, y, teal)
        set_pixel(buf, w, h, w - 33, y, teal)

    nodes = [(500, 175), (600, 120), (700, 175), (540, 235), (660, 235), (600, 180)]
    edges = [(0, 1), (1, 2), (0, 3), (2, 4), (3, 4), (0, 5), (1, 5), (2, 5), (3, 5), (4, 5)]
    for a, b in edges:
        draw_thick_line(buf, w, h, nodes[a][0], nodes[a][1], nodes[b][0], nodes[b][1], 3, (56, 108, 86))
    for i, (nx, ny) in enumerate(nodes):
        draw_circle(buf, w, h, nx, ny, 9 if i == 5 else 7, gold if i % 2 == 0 else teal)

    draw_text(buf, w, h, "NEUROATLAS", 210, 285, 13, cream)
    draw_text(buf, w, h, "EXPLORE THE BRAIN. LEARN WITH EVIDENCE.", 132, 425, 4, soft)
    draw_text(buf, w, h, "GENHACKS 2026", 444, 500, 4, gold)
    return buf


def generate_specimen_webp():
    try:
        from PIL import Image
    except ImportError:
        print("Note: Pillow not installed; skipping WebP specimen download (run `pip install pillow` locally to generate local WebP specimens).")
        return

    headers = {"User-Agent": "NEUROATLAS-AssetGen/2.1 (https://neuroatlas-alpha.vercel.app)"}
    for filename, url in SPECIMEN_SOURCES:
        out_path = ASSETS_DIR / filename
        try:
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=15) as resp:
                raw = resp.read()
            with Image.open(io.BytesIO(raw)) as img:
                rgb = img.convert("RGB")
                rgb.thumbnail((480, 360))
                rgb.save(out_path, format="WEBP", quality=80, method=6)
            print(f"Saved WebP specimen: {out_path.name} ({out_path.stat().st_size} bytes)")
        except Exception as exc:
            print(f"Warning: could not fetch/convert {filename}: {exc}")


def main():
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    write_rgb_png(ASSETS_DIR / "icon-192.png", 192, 192, build_icon(192, 0.24))
    write_rgb_png(ASSETS_DIR / "icon-512.png", 512, 512, build_icon(512, 0.24))
    write_rgb_png(ASSETS_DIR / "icon-maskable-512.png", 512, 512, build_icon(512, 0.30))
    write_rgb_png(ASSETS_DIR / "og-cover.png", 1200, 630, build_og_cover())
    generate_specimen_webp()
    print("Generated assets in:", ASSETS_DIR)


if __name__ == "__main__":
    main()