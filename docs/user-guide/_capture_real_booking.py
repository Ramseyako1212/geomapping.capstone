"""Reliable UI login + real booking form capture."""
from __future__ import annotations

import json
import time
from pathlib import Path

from PIL import Image
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.keys import Keys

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
    print("saved", name, Image.open(p).size, "url", d.current_url)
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
    time.sleep(0.25)


def key(d, text=None, key_code=None):
    if text is not None:
        for ch in text:
            d.execute_cdp_cmd("Input.dispatchKeyEvent", {"type": "keyDown", "text": ch})
            d.execute_cdp_cmd("Input.dispatchKeyEvent", {"type": "keyUp", "text": ch})
    if key_code is not None:
        d.execute_cdp_cmd(
            "Input.dispatchKeyEvent",
            {"type": "rawKeyDown", "windowsVirtualKeyCode": key_code, "nativeVirtualKeyCode": key_code},
        )
        d.execute_cdp_cmd(
            "Input.dispatchKeyEvent",
            {"type": "keyUp", "windowsVirtualKeyCode": key_code, "nativeVirtualKeyCode": key_code},
        )


def fill_field(d, x, y, value):
    click(d, x, y)
    time.sleep(0.35)
    # select all + delete
    d.execute_cdp_cmd(
        "Input.dispatchKeyEvent",
        {"type": "rawKeyDown", "windowsVirtualKeyCode": 65, "modifiers": 2},  # Ctrl+A
    )
    d.execute_cdp_cmd(
        "Input.dispatchKeyEvent",
        {"type": "keyUp", "windowsVirtualKeyCode": 65, "modifiers": 2},
    )
    key(d, key_code=8)  # backspace
    time.sleep(0.1)
    key(d, text=value)
    time.sleep(0.2)


def looks_like_form(path: Path) -> bool:
    im = Image.open(path).convert("RGB")
    # Booking form title area is white app bar; create-account also is.
    # Prefer detecting 'Select Service' teal-ish + lots of white mid page.
    white_mid = 0
    for y in range(200, 500, 4):
        for x in range(40, 740, 4):
            r, g, b = im.getpixel((x, y))
            if r > 245 and g > 245 and b > 245:
                white_mid += 1
    return white_mid > 1500


def scroll(d, y1=680, y2=220):
    d.execute_cdp_cmd(
        "Input.dispatchMouseEvent",
        {"type": "mousePressed", "x": 195, "y": y1, "button": "left", "buttons": 1, "clickCount": 1},
    )
    for i in range(1, 16):
        y = y1 + (y2 - y1) * i / 15
        d.execute_cdp_cmd(
            "Input.dispatchMouseEvent",
            {"type": "mouseMoved", "x": 195, "y": y, "button": "left", "buttons": 1},
        )
    d.execute_cdp_cmd(
        "Input.dispatchMouseEvent",
        {"type": "mouseReleased", "x": 195, "y": y2, "button": "left", "buttons": 0, "clickCount": 1},
    )


def main():
    d = make_driver()
    try:
        d.get("https://washqueue.online/#/")
        time.sleep(2)
        d.execute_script("localStorage.clear(); sessionStorage.clear();")
        d.get("https://washqueue.online/#/login")
        time.sleep(4)
        shot(d, "i00-login")

        # Customer role (left card)
        click(d, 110, 250)
        time.sleep(0.4)

        fill_field(d, 200, 355, CREDS["email"])
        fill_field(d, 200, 459, CREDS["password"])
        shot(d, "i01-filled")

        # SIGN IN button
        click(d, 195, 590)
        time.sleep(6)
        shot(d, "i02-after-signin")
        print("hash after signin", d.execute_script("return location.hash"))

        # If still login, try Enter
        if "login" in d.current_url or d.execute_script("return location.hash").find("login") >= 0:
            key(d, key_code=13)
            time.sleep(5)
            shot(d, "i02b-enter")

        d.get("https://washqueue.online/#/user-dashboard")
        time.sleep(6)
        shot(d, "i03-dashboard")

        # Search Bigboiz
        click(d, 180, 118)
        time.sleep(0.5)
        key(d, text="Bigboiz")
        time.sleep(2.3)
        shot(d, "i04-search")
        click(d, 200, 140)
        time.sleep(2.5)
        shop = shot(d, "i05-shop")

        # Book Now
        click(d, 280, 760)
        time.sleep(3)
        after = shot(d, "i06-after-book")

        # If sign-in sheet, click SIGN IN then we're already logged in hopefully won't happen
        # If booking form, capture scrolls
        for i in range(3):
            scroll(d)
            time.sleep(1)
            shot(d, f"i07-form-scroll-{i}")

        # Tap confirm area
        click(d, 195, 780)
        time.sleep(1.5)
        shot(d, "i08-confirm")

    finally:
        d.quit()

    # Promote
    Image.open(OUT / "i05-shop.png").convert("RGB").save(IMG / "40-customer-shop-book-now.png", optimize=True)
    print("promoted shop")

    candidates = ["i06-after-book.png"] + [f"i07-form-scroll-{i}.png" for i in range(3)] + ["i08-confirm.png"]
    form_shots = [OUT / c for c in candidates if (OUT / c).exists() and looks_like_form(OUT / c)]
    print("form-like", [p.name for p in form_shots])
    if form_shots:
        Image.open(form_shots[0]).convert("RGB").save(IMG / "41-customer-book-service-slots.png", optimize=True)
        if len(form_shots) > 1:
            Image.open(form_shots[1]).convert("RGB").save(IMG / "42-customer-book-vehicle.png", optimize=True)
        if len(form_shots) > 2:
            Image.open(form_shots[-1]).convert("RGB").save(IMG / "43-customer-book-confirm.png", optimize=True)
        print("promoted forms")


if __name__ == "__main__":
    main()
