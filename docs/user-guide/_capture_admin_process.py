"""Capture redeem-with-enough-points and admin pending process dialogs."""
from __future__ import annotations

import json
import os
import time
from pathlib import Path

from dotenv import load_dotenv
from PIL import Image
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from supabase import create_client

ROOT = Path(__file__).resolve().parents[2]
GUIDE = Path(__file__).resolve().parent
IMG = GUIDE / "images"
OUT = GUIDE / "_real_shots"
SESSION = json.loads((GUIDE / "_guide_session.json").read_text(encoding="utf-8"))
load_dotenv(ROOT / "packages" / "backend" / ".env")
sb = create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_KEY"])
BIANCO = "1fe75285-fe39-4c97-bff1-ad5da9d1a9c9"


def shot(d, name):
    p = OUT / f"{name}.png"
    d.save_screenshot(str(p))
    print("saved", name)
    return p


def promote(src, dest):
    sp = OUT / src
    if sp.exists():
        Image.open(sp).convert("RGB").save(IMG / dest, optimize=True)
        print("promoted", dest)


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
    time.sleep(0.2)
    key(d, key_code=65, modifiers=2)
    key(d, key_code=8)
    key(d, text=value)


def mobile_driver():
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


def desktop_driver():
    opts = Options()
    opts.add_argument("--headless=new")
    opts.add_argument("--disable-gpu")
    opts.add_argument("--window-size=1440,980")
    d = webdriver.Chrome(options=opts)
    d.set_window_size(1440, 980)
    return d


def bump_points():
    cid = SESSION["customer_id"]
    sid = SESSION["shop_id"]
    sb.table("customer_shop_rewards").update(
        {"current_balance": 120, "total_points_earned": 120}
    ).eq("customer_id", cid).eq("shop_id", sid).execute()
    sb.table("rewards").update({"current_balance": 145, "total_points_earned": 145}).eq(
        "customer_id", cid
    ).execute()
    print("points bumped")


def capture_redeem():
    d = mobile_driver()
    try:
        d.get("https://washqueue.online/#/")
        time.sleep(1.2)
        d.execute_script("localStorage.clear(); sessionStorage.clear();")
        d.get("https://washqueue.online/#/login")
        time.sleep(3.4)
        click(d, 110, 250)
        fill_field(d, 200, 355, SESSION["customer_email"])
        fill_field(d, 200, 459, SESSION["customer_password"])
        click(d, 195, 590)
        time.sleep(6)
        click(d, 48, 812)
        time.sleep(3)
        click(d, 180, 118)
        time.sleep(0.3)
        key(d, text="BS7")
        time.sleep(2.2)
        click(d, 200, 170)
        time.sleep(2.5)
        click(d, 280, 760)
        time.sleep(3.2)
        shot(d, "p01-redeem")
        click(d, 330, 250)  # toggle switch area
        time.sleep(1.2)
        shot(d, "p02-redeem-on")
    finally:
        d.quit()


def capture_admin_process():
    orig = (
        sb.table("pending_shop_registrations")
        .select("status")
        .eq("pending_id", BIANCO)
        .execute()
        .data[0]["status"]
    )
    print("bianco was", orig)
    sb.table("pending_shop_registrations").update({"status": "pending"}).eq(
        "pending_id", BIANCO
    ).execute()
    d = desktop_driver()
    try:
        d.get("https://washqueue-admin.fly.dev/")
        time.sleep(3.5)
        email_el = d.find_element(By.CSS_SELECTOR, "input[type='email']")
        pass_el = d.find_element(By.CSS_SELECTOR, "input[type='password']")
        email_el.send_keys("rcinsoma.chmsu@gmail.com")
        pass_el.send_keys("Ramseyako12#")
        pass_el.send_keys(Keys.ENTER)
        time.sleep(6)
        d.get("https://washqueue-admin.fly.dev/dashboard/approvals")
        time.sleep(5)
        shot(d, "p10-pending-shop")
        # scroll the shop card into view
        d.execute_script("window.scrollTo(0, 420);")
        time.sleep(0.6)
        shot(d, "p11-pending-card")
        views = d.find_elements(By.XPATH, "//button[contains(., 'View')]")
        print("view", len(views), [v.text for v in views[:4]])
        if views:
            d.execute_script("arguments[0].click();", views[0])
            time.sleep(1.8)
            shot(d, "p12-view")
            closes = d.find_elements(By.XPATH, "//button[contains(., 'Close')]")
            if closes:
                d.execute_script("arguments[0].click();", closes[0])
                time.sleep(0.8)
        accepts = d.find_elements(By.XPATH, "//button[contains(., 'Accept')]")
        print("accept", len(accepts), [a.text for a in accepts[:6]])
        if accepts:
            d.execute_script("arguments[0].click();", accepts[0])
            time.sleep(1.5)
            shot(d, "p13-accept")
            cancels = d.find_elements(By.XPATH, "//button[contains(., 'Cancel')]")
            if cancels:
                d.execute_script("arguments[0].click();", cancels[0])
                time.sleep(0.8)
        returns = d.find_elements(By.XPATH, "//button[contains(., 'Return')]")
        if returns:
            d.execute_script("arguments[0].click();", returns[0])
            time.sleep(1.5)
            shot(d, "p14-return")
            cancels = d.find_elements(By.XPATH, "//button[contains(., 'Cancel')]")
            if cancels:
                d.execute_script("arguments[0].click();", cancels[0])
                time.sleep(0.8)
        rejects = d.find_elements(By.XPATH, "//button[contains(., 'Reject')]")
        if rejects:
            d.execute_script("arguments[0].click();", rejects[0])
            time.sleep(1.5)
            shot(d, "p15-reject")
            cancels = d.find_elements(By.XPATH, "//button[contains(., 'Cancel')]")
            if cancels:
                d.execute_script("arguments[0].click();", cancels[0])
                time.sleep(0.8)
    finally:
        d.quit()
        sb.table("pending_shop_registrations").update({"status": orig}).eq(
            "pending_id", BIANCO
        ).execute()
        print("restored bianco", orig)


def main():
    bump_points()
    print("=== redeem ===")
    capture_redeem()
    print("=== admin process ===")
    capture_admin_process()
    mapping = {
        "p01-redeem.png": "68-customer-redeem.png",
        "p02-redeem-on.png": "68b-customer-redeem-on.png",
        "p10-pending-shop.png": "80-admin-pending-process.png",
        "p11-pending-card.png": "80b-admin-pending-card.png",
        "p12-view.png": "81-admin-review-details.png",
        "p13-accept.png": "82-admin-approve-dialog.png",
        "p14-return.png": "84-admin-return-dialog.png",
        "p15-reject.png": "83-admin-reject-dialog.png",
    }
    for s, d in mapping.items():
        promote(s, d)


if __name__ == "__main__":
    main()
