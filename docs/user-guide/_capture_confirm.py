"""Fill vehicle fields on real form and capture Confirm dialog + success."""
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
    time.sleep(0.15)


def wheel(d, dy):
    d.execute_cdp_cmd(
        "Input.dispatchMouseEvent",
        {"type": "mouseWheel", "x": 195, "y": 500, "deltaX": 0, "deltaY": dy},
    )
    time.sleep(0.4)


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

        # Select a slot then wheel to vehicle
        click(d, 195, 560)
        time.sleep(1)
        for _ in range(3):
            wheel(d, 1000)
        shot(d, "m01-vehicle-screen")

        # Fill 2x2 vehicle fields (approx from k03-wheel-7 layout)
        fill_field(d, 110, 430, "Toyota Vios")
        fill_field(d, 280, 430, "White")
        fill_field(d, 110, 520, "Sedan")
        fill_field(d, 280, 520, "ABC1234")
        time.sleep(0.5)
        shot(d, "m02-vehicle-filled")

        wheel(d, 600)
        time.sleep(0.5)
        shot(d, "m03-confirm-btn")
        # Tap Confirm Appointment
        click(d, 195, 780)
        time.sleep(1.8)
        shot(d, "m04-dialog")
        # Confirm in dialog (right button)
        click(d, 270, 520)
        time.sleep(2.5)
        shot(d, "m05-success")

    finally:
        d.quit()

    # Promote definitive real screenshots
    if (OUT / "i05-shop.png").exists():
        Image.open(OUT / "i05-shop.png").convert("RGB").save(
            IMG / "40-customer-shop-book-now.png", optimize=True
        )
    if (OUT / "k01-form-top.png").exists():
        Image.open(OUT / "k01-form-top.png").convert("RGB").save(
            IMG / "41-customer-book-service-slots.png", optimize=True
        )
    elif (OUT / "i06-after-book.png").exists():
        Image.open(OUT / "i06-after-book.png").convert("RGB").save(
            IMG / "41-customer-book-service-slots.png", optimize=True
        )
    # Best vehicle: k03-wheel-7 shows notes + CTA
    veh = OUT / "k03-wheel-7.png"
    if not veh.exists():
        veh = OUT / "m01-vehicle-screen.png"
    if veh.exists():
        Image.open(veh).convert("RGB").save(IMG / "42-customer-book-vehicle.png", optimize=True)
    if (OUT / "m02-vehicle-filled.png").exists():
        Image.open(OUT / "m02-vehicle-filled.png").convert("RGB").save(
            IMG / "42b-customer-book-vehicle-filled.png", optimize=True
        )
    for src, dest in [
        ("m04-dialog.png", "43-customer-book-confirm.png"),
        ("m05-success.png", "44-customer-book-success.png"),
        ("m03-confirm-btn.png", "42c-confirm-appointment-btn.png"),
    ]:
        p = OUT / src
        if p.exists():
            Image.open(p).convert("RGB").save(IMG / dest, optimize=True)
            print("promoted", dest)
    print("done")


if __name__ == "__main__":
    main()
