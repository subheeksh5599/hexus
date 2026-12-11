"""Generate the landing page's pictures for Hexus into site/art (committed).

No people and no stock art. Every word and hash drawn into a picture is read from the
running Hexus API (http://localhost:8787 by default, HEXUS_API to override):

- hexus-icon.png, favicon.svg, meta/*.png: the Hexus mark (a hex outline with a check tick)
- team/*: role tiles (Hexus, Author, Reader, Verifier, Publisher) instead of portraits
- home/source-*.jpg: small source tiles for the quote bylines
- home/rev-*.jpeg: the demo post's four revisions as cards (label, diff, Arc tx, Walrus blob)
- home/hero*.webp, home/extend-*.png: ONLY when no dashboard capture exists yet
  (`--placeholders`), a drawn timeline of the demo post. scripts/site/capture.py replaces
  them with real captures of the dashboard.

Run: python3 scripts/site/make_art.py [--placeholders]
"""
from __future__ import annotations

import json
import math
import os
import sys
import urllib.request
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
ART = ROOT / "site" / "art"
API = os.environ.get("HEXUS_API", "http://localhost:8787") + "/api"
SLUG = "deposit-rules-mxirkhub"

INK = "#171717"
PAPER = "#fafafa"
GREEN = "#22c55e"
GREEN_DARK = "#15803d"
RED = "#dc2626"
RED_DARK = "#991b1b"
GREY = "#52525b"

LABEL_BG = {"original": "#27272a", "paid": GREEN_DARK, "own-fix": "#3f3f46", "dodged": "#b91c1c",
            "silent": RED_DARK, "unreadable": "#71717a"}

FONTS = ["/System/Library/Fonts/SFNS.ttf", "/System/Library/Fonts/Helvetica.ttc",
         "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"]
MONO = ["/System/Library/Fonts/SFNSMono.ttf", "/System/Library/Fonts/Menlo.ttc",
        "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"]


def _font(paths: list[str], px: int):
    for p in paths:
        if Path(p).exists():
            return ImageFont.truetype(p, px)
    return ImageFont.load_default(size=px)


def font(px: int):
    return _font(FONTS, px)


def mono(px: int):
    return _font(MONO, px)


def get(path: str):
    with urllib.request.urlopen(API + path, timeout=60) as r:
        return json.load(r)


def short(h: str, a: int = 10, b: int = 0) -> str:
    return h[:a] + "…" + (h[-b:] if b else "")


# ---------------------------------------------------------------- the mark
def hex_points(cx: float, cy: float, r: float) -> list[tuple[float, float]]:
    """Pointy-top hexagon, clockwise in screen coordinates."""
    return [(cx + r * math.cos(math.radians(a)), cy + r * math.sin(math.radians(a)))
            for a in (-90, -30, 30, 90, 150, 210)]


def tick_points(cx: float, cy: float, s: float) -> list[tuple[float, float]]:
    return [(cx - 0.42 * s, cy + 0.02 * s), (cx - 0.12 * s, cy + 0.32 * s), (cx + 0.45 * s, cy - 0.30 * s)]


def draw_mark(d: ImageDraw.ImageDraw, cx: float, cy: float, r: float, ring: str, tick: str) -> None:
    pts = hex_points(cx, cy, r)
    w = max(2, int(r * 0.2))
    d.line(pts + [pts[0], pts[1]], fill=ring, width=w, joint="curve")
    d.line(tick_points(cx, cy, r), fill=tick, width=w, joint="curve")


def mark_png(size: int, rounded: bool = True, pad: float = 0.0) -> Image.Image:
    s = size * 4  # supersample
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    p = int(s * pad)
    if rounded:
        d.rounded_rectangle([p, p, s - p, s - p], radius=int((s - 2 * p) * 0.22), fill=INK)
    else:
        d.rectangle([0, 0, s, s], fill=INK)
    draw_mark(d, s / 2, s / 2, (s - 2 * p) * 0.31, PAPER, GREEN)
    return im.resize((size, size), Image.Resampling.LANCZOS)


def svg_path(points: list[tuple[float, float]]) -> str:
    return "M" + " L".join(f"{x:.2f} {y:.2f}" for x, y in points) + " Z"


FAVICON = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#171717"/>\
<path d="{hex}" fill="none" stroke="#fafafa" stroke-width="2.2" stroke-linejoin="round"/>\
<path d="M11.2 16.2 L14.6 19.4 L20.8 12.9" fill="none" stroke="#22c55e" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
"""


def favicon() -> None:
    hx = svg_path(hex_points(16, 16, 10))
    (ART / "favicon.svg").write_text(FAVICON.format(hex=hx))


def og() -> None:
    """Social preview: the mark and the headline."""
    w, h = 1200, 630
    im = Image.new("RGB", (w, h), INK)
    d = ImageDraw.Draw(im)
    draw_mark(d, 140, 150, 60, PAPER, GREEN)
    d.text((80, 290), "Mistakes get paid.", font=font(76), fill=PAPER)
    d.text((80, 380), "Silent edits show.", font=font(76), fill="#f87171")
    d.text((80, 520), "Paid corrections for posts stored on Walrus, checks in USDC on Arc", font=font(30),
           fill="#a1a1aa")
    save(im, "meta/og.png")


# ---------------------------------------------------------------- tiles
def tile(path: str, size: int, bg: str, glyph: str, fg: str = "white") -> None:
    im = Image.new("RGB", (size, size), bg)
    d = ImageDraw.Draw(im)
    f = font(int(size * (0.42 if len(glyph) == 1 else 0.30 if len(glyph) == 2 else 0.22)))
    d.text((size / 2, size / 2), glyph, font=f, fill=fg, anchor="mm")
    save(im, path)


def hexus_tile(path: str, size: int) -> None:
    im = Image.new("RGB", (size, size), INK)
    d = ImageDraw.Draw(im)
    draw_mark(d, size / 2, size / 2, size * 0.27, PAPER, GREEN)
    save(im, path)


def save(im: Image.Image, path: str) -> None:
    out = ART / path
    out.parent.mkdir(parents=True, exist_ok=True)
    if out.suffix in (".jpg", ".jpeg"):
        im.convert("RGB").save(out, quality=92)
    elif out.suffix == ".webp":
        im.convert("RGB").save(out, quality=90, method=6)
    else:
        im.save(out)


# ---------------------------------------------------------------- revision cards
def wrap(text: str, f: ImageFont.FreeTypeFont, width: int, d: ImageDraw.ImageDraw) -> list[str]:
    lines, cur = [], ""
    for w in text.split():
        t = (cur + " " + w).strip()
        if d.textlength(t, font=f) <= width:
            cur = t
        else:
            if cur:
                lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def revision_card(rev: dict, size: tuple[int, int], path: str) -> None:
    w, h = size
    im = Image.new("RGB", (w, h), LABEL_BG.get(rev["label"], GREY))
    d = ImageDraw.Draw(im)
    pad = int(w * 0.06)
    d.text((pad, pad), f"rev {rev['index']} · {rev['label']}", font=font(int(h * 0.085)), fill="white")
    draw_mark(d, w - pad - h * 0.05, pad + h * 0.045, h * 0.045, "white", "white")
    y = int(h * 0.27)
    fb = font(int(h * 0.055))
    lines: list[tuple[str, str]] = []
    if rev["diff"]:
        for part in rev["diff"]:
            sign = "−" if part["op"] == "del" else "+"
            for i, ln in enumerate(wrap(part["text"], fb, w - 2 * pad - int(h * 0.06), d)):
                lines.append(((sign + " " if i == 0 else "   ") + ln, part["op"]))
    else:
        for ln in wrap(rev["body"].split("\n")[0], fb, w - 2 * pad, d):
            lines.append((ln, "same"))
    for ln, op in lines[:6]:
        d.text((pad, y), ln, font=fb, fill="white" if op != "del" else "#e4e4e7")
        y += int(h * 0.075)
    fm = mono(int(h * 0.045))
    arc = rev.get("arc")
    foot = f"Arc tx {short(arc['tx'], 12, 6)}" if arc else "Arc: no record"
    d.text((pad, h - pad - int(h * 0.11)), foot, font=fm, fill="white")
    d.text((pad, h - pad - int(h * 0.05)), f"Walrus blob {short(rev['blobObjectId'], 12, 6)}", font=fm,
           fill="white")
    save(im, path)


# ---------------------------------------------------------------- placeholder hero (no dashboard yet)
def mix(a: str, b: str, t: float) -> str:
    """Colour a laid over b at opacity t (ImageDraw does not blend)."""
    ca = [int(a[i:i + 2], 16) for i in (1, 3, 5)]
    cb = [int(b[i:i + 2], 16) for i in (1, 3, 5)]
    return "#" + "".join(f"{round(x * t + y * (1 - t)):02x}" for x, y in zip(ca, cb))


def chip(d: ImageDraw.ImageDraw, x: int, y: int, text: str, color: str, f: ImageFont.FreeTypeFont,
         bg: str) -> int:
    tw = d.textlength(text, font=f)
    hgt = f.size + 14
    d.rounded_rectangle([x, y, x + tw + 34, y + hgt], radius=hgt // 2, fill=mix(color, bg, 0.15))
    d.ellipse([x + 10, y + hgt / 2 - 5, x + 20, y + hgt / 2 + 5], fill=color)
    d.text((x + 26, y + hgt / 2), text, font=f, fill=color, anchor="lm")
    return int(tw + 34)


LABEL_FG = {"original": "#a1a1aa", "paid": GREEN, "own-fix": "#a1a1aa", "dodged": "#f87171", "silent": "#f87171",
            "unreadable": "#a1a1aa"}


def hero_placeholder(post: dict, size: tuple[int, int], path: str, dark: bool) -> None:
    w, h = size
    bg, fg, sub, card, line = (("#0a0a0a", "#fafafa", "#a1a1aa", "#171717", "#262626") if dark else
                               ("#ffffff", "#171717", "#71717a", "#fafafa", "#e4e4e7"))
    im = Image.new("RGBA", (w, h), bg)
    d = ImageDraw.Draw(im)
    pad = int(w * 0.04)
    side = int(w * 0.17)
    d.rectangle([0, 0, side, h], fill=card)
    d.line([side, 0, side, h], fill=line, width=2)
    draw_mark(d, pad + 18, pad + 18, 22, fg, GREEN)
    d.text((pad + 54, pad + 18), "Hexus", font=font(40), fill=fg, anchor="lm")
    for i, item in enumerate(["Overview", "Posts", "Write", "Desk", "Authors", "Verify"]):
        d.text((pad, pad + 110 + i * 62), item, font=font(32), fill=fg if item == "Posts" else sub)
    x0 = side + pad
    d.text((x0, pad), post["current"]["title"], font=font(64), fill=fg)
    d.text((x0, pad + 96), f"{post['slug']} · {len(post['revisions'])} revisions on Walrus · "
           f"{post['checksPaid']} check paid", font=font(32), fill=sub)
    y = pad + 190
    rowh = int((h - y - pad) / max(1, len(post["revisions"])))
    for rev in post["revisions"]:
        d.rounded_rectangle([x0, y, w - pad, y + rowh - 24], radius=18, fill=card, outline=line, width=2)
        cx = chip(d, x0 + 30, y + 26, rev["label"], LABEL_FG[rev["label"]], font(30), card)
        d.text((x0 + 30 + cx + 20, y + 26 + 22), f"rev {rev['index']} · {rev['text']}", font=font(32), fill=fg,
               anchor="lm")
        ty = y + 100
        for part in rev["diff"] or [{"op": "same", "text": rev["body"].split(chr(10))[0]}]:
            col = {"del": "#f87171", "add": GREEN}.get(part["op"], sub)
            d.text((x0 + 30, ty), ("− " if part["op"] == "del" else "+ " if part["op"] == "add" else "") +
                   part["text"], font=font(30), fill=col)
            ty += 46
        arc = rev.get("arc")
        d.text((w - pad - 30, y + 26 + 22), f"Arc {short(arc['tx'], 12)}" if arc else "no Arc record",
               font=mono(26), fill=sub if arc else "#f87171", anchor="rm")
        y += rowh
    save(im, path)


def extend_placeholder(posts: list[dict], health: dict, size: tuple[int, int], path: str, dark: bool) -> None:
    w, h = size
    bg, fg, sub, card, line = (("#0a0a0a", "#fafafa", "#a1a1aa", "#171717", "#262626") if dark else
                               ("#ffffff", "#171717", "#71717a", "#fafafa", "#e4e4e7"))
    im = Image.new("RGBA", (w, h), bg)
    d = ImageDraw.Draw(im)
    pad = int(w * 0.04)
    d.text((pad, pad), "Overview", font=font(64), fill=fg)
    stats = [("Events on Arc", health["arc"]["events"]), ("Checks paid", health["arc"]["checks"]),
             ("Arc head", health["arc"]["head"]), ("Backed posts", sum(1 for p in posts if p["backed"]))]
    cw = (w - 2 * pad - 3 * 30) / 4
    for i, (k, v) in enumerate(stats):
        x = pad + i * (cw + 30)
        d.rounded_rectangle([x, pad + 110, x + cw, pad + 300], radius=18, fill=card, outline=line, width=2)
        d.text((x + 30, pad + 140), k, font=font(30), fill=sub)
        d.text((x + 30, pad + 200), str(v), font=font(60), fill=fg)
    y = pad + 350
    for p in [p for p in posts if p["backed"]]:
        d.rounded_rectangle([pad, y, w - pad, y + 150], radius=18, fill=card, outline=line, width=2)
        d.text((pad + 30, y + 30), p["title"], font=font(36), fill=fg)
        d.text((pad + 30, y + 86), f"{p['slug']} · {p['revisions']} revisions · {p['checks']} checks · "
               f"{p['reports']} reports", font=font(28), fill=sub)
        y += 180
    save(im, path)


def main() -> None:
    ART.mkdir(parents=True, exist_ok=True)
    post = get(f"/posts/{SLUG}")
    # mark
    favicon()
    save(mark_png(1024, pad=0.06), "hexus-icon.png")
    save(mark_png(64), "home/group.png")
    for name, s in (("meta/apple-touch-icon.png", 180), ("meta/android-chrome-192x192.png", 192),
                    ("meta/android-chrome-512x512.png", 512)):
        save(mark_png(s, rounded=False), name)
    mark_png(256).save(ART / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
    og()
    # role tiles (replace portraits)
    hexus_tile("team/hexus.jpeg", 460)
    tile("team/reader.jpg", 460, GREEN_DARK, "R")
    tile("team/publisher.jpg", 400, "#1d4ed8", "P")
    tile("team/verifier.jpeg", 400, "#7c3aed", "V")
    tile("team/author.png", 224, "#b45309", "A")
    # quote byline tiles
    tile("home/source-knuth.jpg", 400, "#3f3f46", "DK")
    tile("home/source-checks.jpg", 184, "#3f3f46", "GT")
    tile("home/source-hex.jpg", 400, "#3f3f46", "GT")
    # the demo post's revisions as cards
    sizes = [(1100, 616), (1456, 816), (1456, 816), (1456, 816)]
    for rev, size in zip(post["revisions"], sizes):
        revision_card(rev, size, f"home/rev-{rev['label']}.jpeg")
    if "--placeholders" in sys.argv:
        hero_placeholder(post, (3288, 2006), "home/hero.webp", dark=False)
        hero_placeholder(post, (3288, 2006), "home/hero-dark.webp", dark=True)
        posts = get("/posts")
        health = get("/health")
        extend_placeholder(posts, health, (2564, 1268), "home/extend-light.png", dark=False)
        extend_placeholder(posts, health, (2564, 1268), "home/extend-dark.png", dark=True)
        print("placeholders drawn: run scripts/site/capture.py once the dashboard is built")
    print("art ->", ART)


if __name__ == "__main__":
    main()
