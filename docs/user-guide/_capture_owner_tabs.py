"""Recapture owner Queue and Bookings with correct 6-tab bar coords."""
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
CREDS = json.loads((ROOT / "_owner_creds.json").read_text(encoding="utf-8"))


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


def main():
    d = make_driver()
    try:
        d.get("https://washqueue.online/#/")
        time.sleep(1)
        d.execute_script("localStorage.clear(); sessionStorage.clear();")
        d.get("https://washqueue.online/#/login")
        time.sleep(3.5)
        click(d, 280, 250)  # owner
        fill_field(d, 200, 355, CREDS["email"])
        fill_field(d, 200, 459, CREDS["password"])
        click(d, 195, 590)
        time.sleep(6)
        d.get("https://washqueue.online/#/owner-dashboard")
        time.sleep(5)
        shot(d, "p01-dashboard")

        # 6 tabs across 390px → centers ~32.5, 97.5, 162.5, 227.5, 292.5, 357.5
        # y near bottom of phone content (~810)
        click(d, 98, 810)  # Queue
        time.sleep(3)
        shot(d, "p02-queue")

        click(d, 163, 810)  # Bookings
        time.sleep(3)
        shot(d, "p03-bookings")

        click(d, 33, 810)  # Dashboard
        time.sleep(2)
        shot(d, "p04-dashboard")

        # Also open Bookings via route if available
        d.get("https://washqueue.online/#/owner-bookings")
        time.sleep(4)
        shot(d, "p05-bookings-route")

    finally:
        d.quit()

    for src, dest in [
        ("p01-dashboard.png", "50-owner-dashboard.png"),
        ("p02-queue.png", "51-owner-queue.png"),
        ("p03-bookings.png", "52-owner-bookings.png"),
        ("p05-bookings-route.png", "52b-owner-bookings.png"),
        ("o06-register.png", "53-owner-register.png"),
        ("o07-pending.png", "54-owner-pending.png"),
        ("o00-owner-login.png", "55-owner-signin.png"),
    ]:
        sp = OUT / src
        if sp.exists():
            Image.open(sp).convert("RGB").save(IMG / dest, optimize=True)
            print("promoted", dest)


if __name__ == "__main__":
    main()
