"""Capture real owner guide screenshots from live WashQueue."""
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
OUT.mkdir(exist_ok=True)
CREDS = json.loads((ROOT / "_owner_creds.json").read_text(encoding="utf-8"))
NEW_OWNER = json.loads((ROOT / "_owner_creds.json").read_text(encoding="utf-8"))
# separate new owner for registration if present
reg_path = ROOT / "_guide_owner_reg.json"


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
    print("saved", name, Image.open(p).size, d.current_url)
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
    time.sleep(0.1)


def login_owner(d, email, password):
    d.get("https://washqueue.online/#/")
    time.sleep(1.5)
    d.execute_script("localStorage.clear(); sessionStorage.clear();")
    d.get("https://washqueue.online/#/login")
    time.sleep(3.5)
    # Shop owner role (right card)
    click(d, 280, 250)
    time.sleep(0.4)
    fill_field(d, 200, 355, email)
    fill_field(d, 200, 459, password)
    shot(d, "o00-owner-login")
    click(d, 195, 590)
    time.sleep(6)
    shot(d, "o01-after-login")
    print("hash", d.execute_script("return location.hash"))


def main():
    d = make_driver()
    try:
        login_owner(d, CREDS["email"], CREDS["password"])
        # Force owner dashboard
        d.get("https://washqueue.online/#/owner-dashboard")
        time.sleep(6)
        shot(d, "o02-dashboard")

        # Bottom tabs: Dashboard / Queue / Bookings — Queue center, Bookings right
        click(d, 195, 800)  # Queue
        time.sleep(3)
        shot(d, "o03-queue")

        click(d, 320, 800)  # Bookings
        time.sleep(3)
        shot(d, "o04-bookings")

        click(d, 70, 800)  # Dashboard
        time.sleep(2)
        shot(d, "o05-dashboard-again")

        # Registration screens with a fresh owner
        reg = json.loads((ROOT / "_owner_creds.json").read_text(encoding="utf-8"))
        # Use previously registered guide owner without shop
        guide = {
            "email": "guide.owner.20260924033331@example.com",
            "password": "GuidePass123!",
        }
        login_owner(d, guide["email"], guide["password"])
        time.sleep(2)
        d.get("https://washqueue.online/#/owner-shop-registration")
        time.sleep(5)
        shot(d, "o06-register")
        d.get("https://washqueue.online/#/owner-pending-approval")
        time.sleep(4)
        shot(d, "o07-pending")

    finally:
        d.quit()

    # Promote
    mapping = {
        "o02-dashboard.png": "50-owner-dashboard.png",
        "o05-dashboard-again.png": "50b-owner-dashboard.png",
        "o03-queue.png": "51-owner-queue.png",
        "o04-bookings.png": "52-owner-bookings.png",
        "o06-register.png": "53-owner-register.png",
        "o07-pending.png": "54-owner-pending.png",
        "o00-owner-login.png": "55-owner-signin.png",
    }
    for src, dest in mapping.items():
        sp = OUT / src
        if sp.exists():
            Image.open(sp).convert("RGB").save(IMG / dest, optimize=True)
            print("promoted", dest)


if __name__ == "__main__":
    main()
