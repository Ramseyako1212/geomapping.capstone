"""Use mouseWheel to reach vehicle section on real booking form."""
from __future__ import annotations

import json
import time
from pathlib import Path

from PIL import Image
from selenium import webdriver
from selenium.webdriver.chrome.options import Options

ROOT = Path(__file__).resolve().parent
IMG = ROOT / "images"
OUT = ROOT / "_real_shots"
CREDS = json.loads((ROOT / "_shot_creds.json").read_text(encoding="utf-8"))


def make_driver():
    opts = Options()
    opts.add_argument("--headless=new")
    opts.add_argument("--disable-gpu")
    opts.add_argument("--hide-scrollbars")
    opts.add_experimental_option(
        "mobileEmulation",
        {
            "deviceMetrics": {"width": 390, "height": 844, "pixelRatio": 2.0},
            "userAgent": (
                "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 "
                "(KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36"
            ),
        },
    )
    d = webdriver.Chrome(options=opts)
    d.set_window_size(420, 920)
    return d


def shot(d, name):
    p = OUT / f"{name}.png"
    d.save_screenshot(str(p))
    print("saved", name)
    return p


def click(d, x, y):
    for typ in ("mousePressed", "mouseReleased"):
        d.execute_cdp_cmd(
            "Input.dispatchMouseEvent",
            {
                "type": typ,
                "x": x,
                "y": y,
                "button": "left",
                "buttons": 1 if typ == "mousePressed" else 0,
                "clickCount": 1,
            },
        )
    time.sleep(0.2)


def key(d, text=None, key_code=None, modifiers=0):
    if text is not None:
        for ch in text:
            d.execute_cdp_cmd("Input.dispatchKeyEvent", {"type": "keyDown", "text": ch})
            d.execute_cdp_cmd("Input.dispatchKeyEvent", {"type": "keyUp", "text": ch})
    if key_code is not None:
        d.execute_cdp_cmd(
            "Input.dispatchKeyEvent",
            {
                "type": "rawKeyDown",
                "windowsVirtualKeyCode": key_code,
                "nativeVirtualKeyCode": key_code,
                "modifiers": modifiers,
            },
        )
        d.execute_cdp_cmd(
            "Input.dispatchKeyEvent",
            {
                "type": "keyUp",
                "windowsVirtualKeyCode": key_code,
                "nativeVirtualKeyCode": key_code,
                "modifiers": modifiers,
            },
        )


def fill_field(d, x, y, value):
    click(d, x, y)
    time.sleep(0.25)
    key(d, key_code=65, modifiers=2)
    key(d, key_code=8)
    key(d, text=value)


def wheel(d, x, y, dy):
    d.execute_cdp_cmd(
        "Input.dispatchMouseEvent",
        {"type": "mouseWheel", "x": x, "y": y, "deltaX": 0, "deltaY": dy},
    )
    time.sleep(0.35)


def main():
    d = make_driver()
    try:
        d.get("https://washqueue.online/#/login")
        time.sleep(3.5)
        click(d, 110, 250)
        fill_field(d, 200, 355, CREDS["email"])
        fill_field(d, 200, 459, CREDS["password"])
        click(d, 195, 590)
        time.sleep(5)
        d.get("https://washqueue.online/#/user-dashboard")
        time.sleep(5)
        click(d, 180, 118)
        time.sleep(0.4)
        key(d, text="Bigboiz")
        time.sleep(2)
        click(d, 200, 140)
        time.sleep(2.2)
        click(d, 280, 760)
        time.sleep(2.5)
        shot(d, "k01-form-top")

        # Select mid-day slot (around row with 09:00) — click lower mid of slot grid
        click(d, 195, 560)
        time.sleep(1.2)
        shot(d, "k02-slot")

        # Wheel down to bay / vehicle / confirm
        for i in range(8):
            wheel(d, 195, 500, 900)
            shot(d, f"k03-wheel-{i}")

        # Try fill vehicle if on that screen
        click(d, 110, 380)
        time.sleep(0.2)
        key(d, text="Toyota Vios")
        click(d, 280, 380)
        time.sleep(0.2)
        key(d, text="White")
        click(d, 110, 470)
        time.sleep(0.2)
        key(d, text="Sedan")
        click(d, 280, 470)
        time.sleep(0.2)
        key(d, text="ABC1234")
        time.sleep(0.4)
        shot(d, "k04-vehicle")

        wheel(d, 195, 500, 700)
        time.sleep(0.5)
        shot(d, "k05-notes")
        click(d, 195, 780)
        time.sleep(1.5)
        shot(d, "k06-confirm")

    finally:
        d.quit()

    # Detect vehicle section by looking for REQUIRED red badge-ish pixels or field labels
    def score_vehicle(path: Path) -> int:
        im = Image.open(path).convert("RGB")
        score = 0
        w, h = im.size
        for y in range(0, h, 3):
            for x in range(0, w, 3):
                r, g, b = im.getpixel((x, y))
                # red-ish REQUIRED badge
                if r > 180 and g < 100 and b < 100:
                    score += 1
                # teal notes box
                if abs(r - 240) < 20 and abs(g - 253) < 20 and abs(b - 249) < 20:
                    score += 1
        return score

    best = None
    best_score = -1
    for p in sorted(OUT.glob("k03-wheel-*.png")) + [OUT / "k04-vehicle.png", OUT / "k05-notes.png"]:
        if not p.exists():
            continue
        s = score_vehicle(p)
        print(p.name, "score", s)
        if s > best_score:
            best_score = s
            best = p

    Image.open(OUT / "k01-form-top.png").convert("RGB").save(
        IMG / "41-customer-book-service-slots.png", optimize=True
    )
    if (OUT / "k02-slot.png").exists():
        Image.open(OUT / "k02-slot.png").convert("RGB").save(
            IMG / "41b-customer-book-slot-selected.png", optimize=True
        )
    if best and best_score > 20:
        Image.open(best).convert("RGB").save(IMG / "42-customer-book-vehicle.png", optimize=True)
        print("vehicle promoted from", best.name, best_score)
    if (OUT / "k06-confirm.png").exists():
        Image.open(OUT / "k06-confirm.png").convert("RGB").save(
            IMG / "43-customer-book-confirm.png", optimize=True
        )
    # keep shop
    if (OUT / "i05-shop.png").exists():
        Image.open(OUT / "i05-shop.png").convert("RGB").save(
            IMG / "40-customer-shop-book-now.png", optimize=True
        )
    print("done")


if __name__ == "__main__":
    main()
