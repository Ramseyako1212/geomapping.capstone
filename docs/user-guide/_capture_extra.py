"""Recapture redeem, owner queue details, and admin process."""
from __future__ import annotations

import json
import os
import time
import urllib.request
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
SHOP = SESSION["shop_id"]
INSERTED_HOURS = []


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
    else:
        print("missing", src)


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


def wheel(d, y=520, delta=1000):
    d.execute_cdp_cmd(
        "Input.dispatchMouseEvent",
        {"type": "mouseWheel", "x": 195, "y": y, "deltaX": 0, "deltaY": delta},
    )
    time.sleep(0.8)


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


def login_role(d, email, password, owner=False):
    d.get("https://washqueue.online/#/")
    time.sleep(1.2)
    d.execute_script("localStorage.clear(); sessionStorage.clear();")
    d.get("https://washqueue.online/#/login")
    time.sleep(3.4)
    click(d, 280 if owner else 110, 250)
    time.sleep(0.3)
    fill_field(d, 200, 355, email)
    fill_field(d, 200, 459, password)
    click(d, 195, 590)
    time.sleep(6)


def open_bs7_hours():
    existing = sb.table("operating_hours").select("hours_id").eq("shop_id", SHOP).execute().data or []
    if existing:
        for row in existing:
            sb.table("operating_hours").update(
                {"opening_time": "00:00:00", "closing_time": "23:59:00", "is_closed": False}
            ).eq("hours_id", row["hours_id"]).execute()
        print("updated existing hours", len(existing))
        return
    rows = []
    for day in range(7):
        rows.append(
            {
                "shop_id": SHOP,
                "day_of_week": day,
                "opening_time": "00:00:00",
                "closing_time": "23:59:00",
                "is_closed": False,
            }
        )
    created = sb.table("operating_hours").insert(rows).execute().data or []
    INSERTED_HOURS.extend([r["hours_id"] for r in created])
    print("inserted hours", INSERTED_HOURS)
    (GUIDE / "_bs7_hours_inserted.json").write_text(json.dumps(INSERTED_HOURS), encoding="utf-8")


def capture_redeem():
    d = mobile_driver()
    try:
        login_role(d, SESSION["customer_email"], SESSION["customer_password"])
        click(d, 48, 812)
        time.sleep(3)
        click(d, 180, 118)
        time.sleep(0.4)
        key(d, text="BS7")
        time.sleep(2.4)
        shot(d, "r00-search")
        click(d, 200, 170)
        time.sleep(2.8)
        shot(d, "r01-shop")
        click(d, 280, 760)
        time.sleep(3.5)
        shot(d, "r02-form")
        for i in range(5):
            wheel(d, 520, 1100)
            shot(d, f"r03-scroll-{i}")
    finally:
        d.quit()


def capture_owner_extra():
    d = mobile_driver()
    try:
        login_role(d, SESSION["owner_email"], SESSION["owner_password"], owner=True)
        d.get("https://washqueue.online/#/owner-dashboard")
        time.sleep(5.5)
        click(d, 98, 812)
        time.sleep(3.5)
        shot(d, "q00-queue")
        click(d, 318, 328)  # Details
        time.sleep(2)
        shot(d, "q01-details")
        click(d, 40, 50)
        time.sleep(1)
        click(d, 195, 40)
        time.sleep(1.2)
        click(d, 350, 610)  # 3-dot overflow
        time.sleep(1.5)
        shot(d, "q02-menu")
        click(d, 195, 40)
        time.sleep(0.8)
        click(d, 195, 590)  # ON SITE
        time.sleep(2)
        shot(d, "q03-onsite-dialog")
    finally:
        d.quit()


def capture_admin():
    d = desktop_driver()
    urls = [
        "https://washqueue-admin.fly.dev/",
        "https://washqueue-admin.online/",
    ]
    try:
        opened = None
        for url in urls:
            d.get(url)
            time.sleep(4)
            shot(d, "a20-" + url.split("//")[1].split("/")[0].replace(".", "-"))
            print("try", url, d.title, d.current_url[:80])
            if "isn't working" in d.page_source or "ERR_" in d.page_source:
                continue
            opened = url
            break
        if not opened:
            print("admin sites down")
            return
        inputs = d.find_elements(By.CSS_SELECTOR, "input")
        print("inputs", [(i.get_attribute("type"), i.get_attribute("placeholder")) for i in inputs])
        email_el = next((i for i in inputs if (i.get_attribute("type") or "") == "email"), None)
        pass_el = next((i for i in inputs if (i.get_attribute("type") or "") == "password"), None)
        if not email_el or not pass_el:
            print("no login fields")
            return
        email_el.clear()
        email_el.send_keys("rcinsoma.chmsu@gmail.com")
        pass_el.clear()
        pass_el.send_keys("Ramseyako12#")
        pass_el.send_keys(Keys.ENTER)
        time.sleep(6)
        if "dashboard" not in d.current_url:
            email_el = d.find_element(By.CSS_SELECTOR, "input[type='email']")
            pass_el = d.find_element(By.CSS_SELECTOR, "input[type='password']")
            email_el.clear()
            email_el.send_keys("admin@washqueue.com")
            pass_el.clear()
            pass_el.send_keys("AdminPassword123")
            btn = d.find_elements(By.CSS_SELECTOR, "button[type='submit']")
            if btn:
                btn[0].click()
            time.sleep(6)
        shot(d, "a21-after-login")
        print("admin url", d.current_url)
        base = opened.rstrip("/")
        d.get(base + "/dashboard/approvals")
        time.sleep(5)
        shot(d, "a22-pending")
        for label, name in (
            ("View", "a23-view"),
            ("Accept", "a24-accept"),
        ):
            btns = d.find_elements(By.XPATH, f"//button[contains(., '{label}')]")
            print(label, len(btns), [b.text[:40] for b in btns[:5]])
            if btns:
                d.execute_script("arguments[0].scrollIntoView({block:'center'});", btns[0])
                time.sleep(0.4)
                d.execute_script("arguments[0].click();", btns[0])
                time.sleep(1.6)
                shot(d, name)
                cancels = d.find_elements(By.XPATH, "//button[contains(., 'Cancel') or contains(., 'Close')]")
                if cancels:
                    d.execute_script("arguments[0].click();", cancels[0])
                    time.sleep(0.8)
        # Reject after closing accept
        d.get(base + "/dashboard/approvals")
        time.sleep(4)
        rejects = d.find_elements(By.XPATH, "//button[contains(., 'Reject')]")
        if rejects:
            d.execute_script("arguments[0].click();", rejects[0])
            time.sleep(1.5)
            shot(d, "a25-reject")
            cancels = d.find_elements(By.XPATH, "//button[contains(., 'Cancel')]")
            if cancels:
                d.execute_script("arguments[0].click();", cancels[0])
                time.sleep(0.7)
        returns = d.find_elements(By.XPATH, "//button[contains(., 'Return')]")
        if returns:
            d.execute_script("arguments[0].click();", returns[0])
            time.sleep(1.5)
            shot(d, "a26-return")
            cancels = d.find_elements(By.XPATH, "//button[contains(., 'Cancel')]")
            if cancels:
                d.execute_script("arguments[0].click();", cancels[0])
                time.sleep(0.7)
        hist = d.find_elements(By.XPATH, "//*[contains(., 'Decision History')]")
        clickable = [h for h in hist if h.tag_name in ("button", "a") or h.get_attribute("role") == "button"]
        if not clickable:
            clickable = d.find_elements(By.XPATH, "//button[contains(., 'History')]")
        if clickable:
            d.execute_script("arguments[0].click();", clickable[0])
            time.sleep(3.5)
            shot(d, "a27-history")
            row_btns = d.find_elements(By.CSS_SELECTOR, "tbody tr button")
            if row_btns:
                d.execute_script("arguments[0].click();", row_btns[0])
                time.sleep(1.6)
                shot(d, "a28-history-detail")
    finally:
        d.quit()


def main():
    open_bs7_hours()
    print("=== redeem ===")
    capture_redeem()
    print("=== owner extra ===")
    capture_owner_extra()
    print("=== admin ===")
    capture_admin()
    mapping = {
        "r01-shop.png": "66-customer-shop-open.png",
        "r02-form.png": "67-customer-book-form.png",
        "r03-scroll-2.png": "68-customer-redeem.png",
        "r03-scroll-3.png": "68b-customer-redeem.png",
        "r03-scroll-4.png": "68c-customer-redeem.png",
        "q01-details.png": "74-owner-queue-details.png",
        "q02-menu.png": "75-owner-queue-menu.png",
        "q03-onsite-dialog.png": "76-owner-onsite.png",
        "a22-pending.png": "80-admin-pending-process.png",
        "a23-view.png": "81-admin-review-details.png",
        "a24-accept.png": "82-admin-approve-dialog.png",
        "a25-reject.png": "83-admin-reject-dialog.png",
        "a26-return.png": "84-admin-return-dialog.png",
        "a27-history.png": "85-admin-history.png",
        "a28-history-detail.png": "86-admin-history-detail.png",
    }
    for s, d in mapping.items():
        promote(s, d)


if __name__ == "__main__":
    main()
