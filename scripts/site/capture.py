"""Capture the real Hexus dashboard into the landing page's pictures (site/art/home).

- hero.webp, hero-dark.webp: the demo post page (#/posts/deposit-rules-mxirkhub)
- extend-light.png, extend-dark.png: the overview page (#/)

Needs the API + dashboard on http://localhost:8787 (HEXUS_URL to override) and
`pip install --user playwright && python3 -m playwright install chromium`.
Waits until no "Reading" text is left (and, on the post page, the label "silent" is visible),
so a capture never shows a loading state. Then run scripts/site/reskin.py.
"""
from __future__ import annotations

import io
import os
import sys
import time
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
HOME = ROOT / "site" / "art" / "home"
BASE = os.environ.get("HEXUS_URL", "http://localhost:8787")
W, H, SCALE = 1440, 900, 1.5


def settle(page, need: str | None, timeout: float = 120) -> None:
    end = time.time() + timeout
    while time.time() < end:
        body = page.inner_text("body")
        ok = "Reading" not in body and "Loading" not in body
        if need:
            ok = ok and page.get_by_text(need, exact=True).first.is_visible()
        if ok:
            time.sleep(1.5)  # charts and fonts settle
            return
        time.sleep(1)
    sys.exit(f"timed out waiting for {page.url} to finish reading")


def shot(page, url: str, need: str | None, ratio: float) -> Image.Image:
    page.goto(BASE + "/")  # hash-only navigation would keep stale state
    page.goto(url)
    page.wait_for_load_state("networkidle")
    settle(page, need)
    png = page.screenshot(clip={"x": 0, "y": 0, "width": W, "height": round(W / ratio)})
    return Image.open(io.BytesIO(png)).convert("RGB")


def main() -> None:
    HOME.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": W, "height": H}, device_scale_factor=SCALE)
        errors: list[str] = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        hero = shot(page, f"{BASE}/dashboard/#/posts/deposit-rules-mxirkhub", "silent", 3288 / 2006)
        for name in ("hero.webp", "hero-dark.webp"):
            hero.save(HOME / name, quality=90, method=6)
        page.set_viewport_size({"width": W, "height": H})
        over = shot(page, f"{BASE}/dashboard/#/", None, 2564 / 1268)
        for name in ("extend-light.png", "extend-dark.png"):
            over.save(HOME / name, optimize=True)
        browser.close()
    if errors:
        print("page errors during capture:", *errors, sep="\n  ")
    print("captured ->", HOME, hero.size, over.size)


if __name__ == "__main__":
    main()
