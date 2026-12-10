#!/usr/bin/env python3
"""Generate NeuroGlass-matched PNG icons (192, 512, maskable), 1200x630 Open Graph
cover with glowing neural connectome graphics, and compact local WebP specimens."""
import io
import math
from pathlib import Path
import struct
import urllib.request
import zlib

ROOT = Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT / "assets"

BG_VOID = (5, 7, 17)
BG_DEEP = (13, 25, 54)
CYAN = (0, 245, 212)
BLUE = (0, 187, 249)
EMERALD = (16, 185, 129)
INDIGO = (99, 102, 241)
ICE = (224, 242, 254)
TEXT_MUTED = (189, 208, 232)

FONT_5X7 = {
    "A": [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
    "B": ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
    "C": [".####", "#....", "#....", "#....", "#....", "#....", ".####"],
    "D": ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
    "E": ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
    "F": ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
    "G": [".####", "#....", "#....", "#..##", "#...#", "#...#", ".####"],
    "H": ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
    "I": ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "#####"],
    "K": ["#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#...#"],
    "L": ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
    "M": ["#...#", "##.##", "#.#.#", "#...#", "#...#", "#...#", "#...#"],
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
    "Y": ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."],
    "0": [".###.", "#..##", "#.#.#", "#.#.#", "##..#", "#...#", ".###."],
    "2": [".###.", "#...#", "....#", "..##.", ".#...", "#....", "#####"],
    "3": ["####.", "....#", "....#", ".###.", "....#", "....#", "####."],
    "6": [".###.", "#....", "#....", "####.", "#...#", "#...#", ".###."],
    ".": [".....", ".....", ".....", ".....", ".....", "..##.", "..##."],
    "-": [".....", ".....", ".....", ".###.", ".....", ".....", "....."],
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


def _clamp(v: float) -> int:
    return 0 if v < 0 else 255 if v > 255 else int(v)


def _lerp_color(c1: tuple[int, int, int], c2: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    t = max(0.0, min(1.0, t))
    return (
        _clamp(c1[0] + (c2[0] - c1[0]) * t),
        _clamp(c1[1] + (c2[1] - c1[1]) * t),
        _clamp(c1[2] + (c2[2] - c1[2]) * t),
    )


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


def create_neural_backdrop(width: int, height: int) -> bytearray:
    buf = bytearray(width * height * 3)
    cx1, cy1, r1 = width * 0.22, height * 0.20, max(width, height) * 0.52
    cx2, cy2, r2 = width * 0.80, height * 0.26, max(width, height) * 0.50
    cx3, cy3, r3 = width * 0.52, height * 0.86, max(width, height) * 0.48
    inv_r1_sq = 1.0 / max(1.0, r1 * r1)
    inv_r2_sq = 1.0 / max(1.0, r2 * r2)
    inv_r3_sq = 1.0 / max(1.0, r3 * r3)

    for y in range(height):
        t = y / max(1, height - 1)
        br = BG_VOID[0] + (BG_DEEP[0] - BG_VOID[0]) * t * 0.65
        bg = BG_VOID[1] + (BG_DEEP[1] - BG_VOID[1]) * t * 0.65
        bb = BG_VOID[2] + (BG_DEEP[2] - BG_VOID[2]) * t * 0.65
        dy1 = (y - cy1) ** 2
        dy2 = (y - cy2) ** 2
        dy3 = (y - cy3) ** 2
        row_off = y * width * 3
        for x in range(width):
            g1 = max(0.0, 1.0 - ((x - cx1) ** 2 + dy1) * inv_r1_sq)
            g2 = max(0.0, 1.0 - ((x - cx2) ** 2 + dy2) * inv_r2_sq)
            g3 = max(0.0, 1.0 - ((x - cx3) ** 2 + dy3) * inv_r3_sq)
            g1 *= g1 * 0.34
            g2 *= g2 * 0.26
            g3 *= g3 * 0.20

            r = br + INDIGO[0] * g1 + CYAN[0] * g2 + EMERALD[0] * g3
            g = bg + INDIGO[1] * g1 + CYAN[1] * g2 + EMERALD[1] * g3
            b = bb + INDIGO[2] * g1 + CYAN[2] * g2 + EMERALD[2] * g3
            idx = row_off + x * 3
            buf[idx] = _clamp(r)
            buf[idx + 1] = _clamp(g)
            buf[idx + 2] = _clamp(b)
    return buf


def blend_pixel(buf: bytearray, w: int, h: int, x: int, y: int, color: tuple[int, int, int], alpha: float):
    if 0 <= x < w and 0 <= y < h and alpha > 0.0:
        a = min(1.0, alpha)
        inv = 1.0 - a
        idx = (y * w + x) * 3
        buf[idx] = _clamp(buf[idx] * inv + color[0] * a)
        buf[idx + 1] = _clamp(buf[idx + 1] * inv + color[1] * a)
        buf[idx + 2] = _clamp(buf[idx + 2] * inv + color[2] * a)


def draw_glow_disc(buf: bytearray, w: int, h: int, cx: float, cy: float, radius: float, color: tuple[int, int, int], alpha: float = 1.0, soft: float = 1.8):
    max_r = int(math.ceil(radius + soft))
    x0 = max(0, int(math.floor(cx - max_r)))
    x1 = min(w - 1, int(math.ceil(cx + max_r)))
    y0 = max(0, int(math.floor(cy - max_r)))
    y1 = min(h - 1, int(math.ceil(cy + max_r)))
    for y in range(y0, y1 + 1):
        dy = y - cy
        for x in range(x0, x1 + 1):
            d = math.hypot(x - cx, dy)
            if d <= radius:
                blend_pixel(buf, w, h, x, y, color, alpha)
            elif d <= radius + soft:
                cov = 1.0 - (d - radius) / soft
                blend_pixel(buf, w, h, x, y, color, alpha * cov * cov)


def draw_ring(buf: bytearray, w: int, h: int, cx: float, cy: float, radius: float, thickness: float, color: tuple[int, int, int], alpha: float = 0.6, dashed: bool = False):
    half_t = thickness * 0.5
    max_r = int(math.ceil(radius + half_t + 2))
    x0 = max(0, int(math.floor(cx - max_r)))
    x1 = min(w - 1, int(math.ceil(cx + max_r)))
    y0 = max(0, int(math.floor(cy - max_r)))
    y1 = min(h - 1, int(math.ceil(cy + max_r)))
    for y in range(y0, y1 + 1):
        dy = y - cy
        for x in range(x0, x1 + 1):
            dx = x - cx
            dist = abs(math.hypot(dx, dy) - radius)
            if dist <= half_t + 1.2:
                if dashed:
                    ang = (math.atan2(dy, dx) + math.pi) * 180.0 / math.pi
                    if int(ang / 12) % 2 == 1:
                        continue
                cov = 1.0 if dist <= half_t else max(0.0, 1.0 - (dist - half_t) / 1.2)
                blend_pixel(buf, w, h, x, y, color, alpha * cov)


def draw_gradient_line(buf: bytearray, w: int, h: int, x0: float, y0: float, x1: float, y1: float, thickness: float, c1: tuple[int, int, int], c2: tuple[int, int, int], alpha: float = 1.0):
    dist = math.hypot(x1 - x0, y1 - y0)
    steps = max(2, int(dist * 2.2))
    rad = thickness * 0.5
    for s in range(steps + 1):
        t = s / steps
        x = x0 + (x1 - x0) * t
        y = y0 + (y1 - y0) * t
        col = _lerp_color(c1, c2, t)
        draw_glow_disc(buf, w, h, x, y, rad, col, alpha=alpha, soft=1.1)


def draw_pixel_text(buf: bytearray, w: int, h: int, text: str, x0: int, y0: int, scale: int, color: tuple[int, int, int]):
    cursor = x0
    for ch in text.upper():
        glyph = FONT_5X7.get(ch, FONT_5X7[" "])
        for ry, row in enumerate(glyph):
            for rx, bit in enumerate(row):
                if bit == "#":
                    for sy in range(scale):
                        for sx in range(scale):
                            blend_pixel(buf, w, h, cursor + rx * scale + sx, y0 + ry * scale + sy, color, 0.96)
        cursor += 6 * scale


def build_icon(size: int, padding_ratio: float = 0.24) -> bytearray:
    buf = create_neural_backdrop(size, size)
    cx, cy = size * 0.5, size * 0.5

    # Subtle outer coordinate & telemetry rings
    draw_ring(buf, size, size, cx, cy, size * 0.43, max(1.5, size * 0.008), BLUE, alpha=0.28, dashed=True)
    draw_ring(buf, size, size, cx, cy, size * 0.36, max(1.2, size * 0.006), CYAN, alpha=0.22, dashed=False)

    pad = size * padding_ratio
    left, right = pad, size - pad
    top, bottom = pad, size - pad
    mid_x, mid_y = size * 0.5, size * 0.5

    # Delicate synaptic support filaments
    sat_nodes = [
        (left + size * 0.05, mid_y),
        (right - size * 0.05, mid_y),
        (mid_x, top + size * 0.04),
        (mid_x, bottom - size * 0.04),
    ]
    for sx, sy in sat_nodes:
        draw_gradient_line(buf, size, size, sx, sy, mid_x, mid_y, max(1.5, size * 0.012), INDIGO, CYAN, alpha=0.35)
        draw_glow_disc(buf, size, size, sx, sy, max(2.5, size * 0.022), BLUE, alpha=0.75, soft=size * 0.03)

    # Core 'N' neural circuit strokes
    stroke = max(4.0, size * 0.068)
    draw_gradient_line(buf, size, size, left, bottom, left, top, stroke * 1.4, CYAN, BLUE, alpha=0.22)
    draw_gradient_line(buf, size, size, left, top, right, bottom, stroke * 1.4, CYAN, INDIGO, alpha=0.22)
    draw_gradient_line(buf, size, size, right, bottom, right, top, stroke * 1.4, BLUE, INDIGO, alpha=0.22)

    draw_gradient_line(buf, size, size, left, bottom, left, top, stroke, CYAN, EMERALD, alpha=0.98)
    draw_gradient_line(buf, size, size, left, top, right, bottom, stroke, CYAN, BLUE, alpha=0.98)
    draw_gradient_line(buf, size, size, right, bottom, right, top, stroke, BLUE, INDIGO, alpha=0.98)

    # Synaptic junction nodes with glowing halos
    node_r = max(5.0, size * 0.062)
    junctions = [
        (left, top, CYAN),
        (left, bottom, EMERALD),
        (right, top, INDIGO),
        (right, bottom, BLUE),
    ]
    for nx, ny, col in junctions:
        draw_glow_disc(buf, size, size, nx, ny, node_r * 1.7, col, alpha=0.28, soft=node_r)
        draw_glow_disc(buf, size, size, nx, ny, node_r, col, alpha=1.0, soft=1.5)
        draw_glow_disc(buf, size, size, nx, ny, node_r * 0.42, ICE, alpha=0.95, soft=1.0)

    draw_glow_disc(buf, size, size, mid_x, mid_y, node_r * 1.5, CYAN, alpha=0.34, soft=node_r)
    draw_glow_disc(buf, size, size, mid_x, mid_y, node_r * 0.78, ICE, alpha=1.0, soft=1.5)
    return buf


def _load_ttf(size: int):
    try:
        from PIL import ImageFont
    except ImportError:
        return None
    candidates = [
        "C:/Windows/Fonts/segoeuib.ttf",
        "C:/Windows/Fonts/arialbd.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
    ]
    for fp in candidates:
        if Path(fp).is_file():
            try:
                return ImageFont.truetype(fp, size)
            except Exception:
                pass
    return None


def build_og_cover() -> bytearray:
    w, h = 1200, 630
    buf = create_neural_backdrop(w, h)

    # Translucent glass card panel (inset 44px)
    x0, y0, x1, y1 = 46, 44, w - 46, h - 44
    for y in range(y0, y1):
        for x in range(x0, x1):
            blend_pixel(buf, w, h, x, y, (10, 16, 36), 0.42)
    draw_gradient_line(buf, w, h, x0, y0, x1, y0, 2.5, CYAN, INDIGO, alpha=0.72)
    draw_gradient_line(buf, w, h, x0, y1, x1, y1, 2.5, EMERALD, BLUE, alpha=0.72)
    draw_gradient_line(buf, w, h, x0, y0, x0, y1, 2.5, CYAN, EMERALD, alpha=0.65)
    draw_gradient_line(buf, w, h, x1, y0, x1, y1, 2.5, INDIGO, BLUE, alpha=0.65)

    # Right-side 3D Neural Connectome Cluster
    cx, cy = 910, 315
    draw_ring(buf, w, h, cx, cy, 195, 2.0, CYAN, alpha=0.25, dashed=True)
    draw_ring(buf, w, h, cx, cy, 148, 1.5, INDIGO, alpha=0.32, dashed=False)

    net_nodes = [
        (815, 220, CYAN), (905, 165, BLUE), (1005, 220, INDIGO),
        (775, 315, EMERALD), (860, 295, CYAN), (960, 295, BLUE), (1045, 315, INDIGO),
        (815, 415, EMERALD), (910, 455, CYAN), (1005, 415, BLUE),
        (910, 345, ICE),
    ]
    net_edges = [
        (0, 1), (1, 2), (0, 3), (0, 4), (1, 4), (1, 5), (2, 5), (2, 6),
        (3, 4), (4, 5), (5, 6), (3, 7), (4, 7), (4, 10), (5, 10), (6, 9),
        (7, 8), (8, 9), (7, 10), (8, 10), (9, 10), (0, 10), (2, 10),
    ]
    for a, b in net_edges:
        draw_gradient_line(
            buf, w, h,
            net_nodes[a][0], net_nodes[a][1],
            net_nodes[b][0], net_nodes[b][1],
            2.4, net_nodes[a][2], net_nodes[b][2], alpha=0.52,
        )
    for idx, (nx, ny, col) in enumerate(net_nodes):
        rad = 11.0 if idx == 10 else 7.5
        draw_glow_disc(buf, w, h, nx, ny, rad * 2.2, col, alpha=0.24, soft=rad * 1.4)
        draw_glow_disc(buf, w, h, nx, ny, rad, col, alpha=0.98, soft=1.6)
        draw_glow_disc(buf, w, h, nx, ny, rad * 0.42, ICE, alpha=0.95, soft=1.0)

    # Try crisp Pillow typography; fall back cleanly to pure-stdlib bitmap text
    try:
        from PIL import Image, ImageDraw
        title_font = _load_ttf(74)
        sub_font = _load_ttf(28)
        tag_font = _load_ttf(22)
        if title_font and sub_font and tag_font:
            img = Image.frombytes("RGB", (w, h), bytes(buf))
            draw = ImageDraw.Draw(img)
            draw.text((92, 118), "INTERACTIVE NEUROSCIENCE PLATFORM", font=tag_font, fill=CYAN)
            draw.text((92, 168), "NEUROATLAS", font=title_font, fill=(248, 250, 252))
            draw.text((92, 272), "Explore the brain. Learn with evidence.", font=sub_font, fill=TEXT_MUTED)
            draw.text((92, 340), "3D Brain Explorer · 23 Chapters (EN / FA / TR)", font=tag_font, fill=ICE)
            draw.text((92, 380), "PubMed Evidence Map · EEG Spectral Lab", font=tag_font, fill=ICE)
            draw.text((92, 468), "GENHACKS 2026  ·  BY NARGES BAYAT", font=tag_font, fill=EMERALD)
            return bytearray(img.tobytes())
    except Exception:
        pass

    draw_pixel_text(buf, w, h, "NEUROATLAS", 92, 185, 11, ICE)
    draw_pixel_text(buf, w, h, "EXPLORE THE BRAIN. LEARN WITH EVIDENCE.", 92, 305, 3, TEXT_MUTED)
    draw_pixel_text(buf, w, h, "3D ATLAS - PUBMED EVIDENCE MAP - EEG LAB", 92, 365, 3, CYAN)
    draw_pixel_text(buf, w, h, "GENHACKS 2026", 92, 455, 4, EMERALD)
    return buf


def generate_specimen_webp():
    try:
        from PIL import Image
    except ImportError:
        print("Note: Pillow not installed; skipping WebP specimen download (run `pip install pillow` locally to generate local WebP specimens).")
        return

    headers = {"User-Agent": "NEUROATLAS-AssetGen/2.2 (https://neuroatlas-alpha.vercel.app)"}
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