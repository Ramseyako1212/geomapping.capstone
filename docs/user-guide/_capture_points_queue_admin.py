"""Capture real Points, customer/owner queue, and admin process screens."""
from __future__ import annotations

import json
import time
from pathlib import Path

from PIL import Image
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys

ROOT = Path(__file__).resolve().parent
IMG = ROOT / "images"
OUT = ROOT / "_real_shots"
OUT.mkdir(exist_ok=True)
SESSION = json.loads((ROOT / "_guide_session.json").read_text(encoding="utf-8"))


def shot(d, name):
    p = OUT / f"{name}.png"
    d.save_screenshot(str(p))
    print("saved", name, Image.open(p).size)
    return p


def promote(src: str, dest: str):
    sp = OUT / src
    if not sp.exists():
        print("missing", src)
        return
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
    time.sleep(0.1)


def wheel(d, y=420, delta=900):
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
    time.sleep(1.4)
    d.execute_script("localStorage.clear(); sessionStorage.clear();")
    d.get("https://washqueue.online/#/login")
    time.sleep(3.6)
    click(d, 280 if owner else 110, 250)
    time.sleep(0.35)
    fill_field(d, 200, 355, email)
    fill_field(d, 200, 459, password)
    click(d, 195, 590)
    time.sleep(6)


def capture_customer():
    d = mobile_driver()
    try:
        login_role(d, SESSION["customer_email"], SESSION["customer_password"], owner=False)
        shot(d, "c00-after-login")

        # Points tab
        click(d, 244, 812)
        time.sleep(4.5)
        shot(d, "c01-points")
        wheel(d, 500, 1100)
        shot(d, "c02-points-redeem-guide")
        wheel(d, 500, 900)
        shot(d, "c03-points-activity")

        # Bookings tab
        click(d, 146, 812)
        time.sleep(4)
        shot(d, "c04-bookings")
        click(d, 195, 280)
        time.sleep(2)
        shot(d, "c05-booking-timeline")

        # Profile / Live Queue
        click(d, 342, 812)
        time.sleep(4)
        shot(d, "c06-profile-queue")
        wheel(d, 500, 700)
        shot(d, "c07-profile-lower")

        # Booking form loyalty card at BS7
        click(d, 48, 812)
        time.sleep(3)
        click(d, 180, 118)
        time.sleep(0.4)
        key(d, text="BS7")
        time.sleep(2.2)
        shot(d, "c08-search-bs7")
        click(d, 200, 170)
        time.sleep(2.5)
        shot(d, "c09-shop-card")
        click(d, 280, 760)
        time.sleep(3.5)
        shot(d, "c10-book-form-top")
        for i in range(4):
            wheel(d, 520, 1000)
            shot(d, f"c11-book-scroll-{i}")
    finally:
        d.quit()


def capture_owner():
    d = mobile_driver()
    try:
        login_role(d, SESSION["owner_email"], SESSION["owner_password"], owner=True)
        d.get("https://washqueue.online/#/owner-dashboard")
        time.sleep(6)
        shot(d, "o10-dashboard")

        click(d, 98, 812)  # Queue
        time.sleep(4)
        shot(d, "o11-queue-waiting")

        # + Walk-in FAB
        click(d, 338, 738)
        time.sleep(2.2)
        shot(d, "o12-walkin-sheet")

        # Close sheet (tap drag handle / back area)
        click(d, 40, 40)
        time.sleep(0.6)
        click(d, 195, 40)
        time.sleep(1.2)
        shot(d, "o13-queue-after-sheet")

        # Overflow / next-stage on first card (top-right of card)
        click(d, 350, 430)
        time.sleep(1.4)
        shot(d, "o14-queue-actions")

        click(d, 162, 812)  # Bookings
        time.sleep(3.5)
        shot(d, "o15-bookings")
    finally:
        d.quit()


def capture_admin():
    d = desktop_driver()
    try:
        d.get("https://washqueue-admin.online/")
        time.sleep(3)
        shot(d, "a00-login")
        email_el = d.find_element(By.CSS_SELECTOR, "input[type='email'], input[name='email'], input[placeholder*='email' i]")
        pass_el = d.find_element(By.CSS_SELECTOR, "input[type='password']")
        email_el.clear()
        email_el.send_keys(SESSION.get("admin_email") or "rcinsoma.chmsu@gmail.com")
        pass_el.clear()
        pass_el.send_keys("Ramseyako12#")
        pass_el.send_keys(Keys.ENTER)
        time.sleep(5)
        if "dashboard" not in d.current_url:
            # try second admin
            try:
                email_el = d.find_element(By.CSS_SELECTOR, "input[type='email'], input[name='email']")
                pass_el = d.find_element(By.CSS_SELECTOR, "input[type='password']")
                email_el.clear()
                email_el.send_keys("admin@washqueue.com")
                pass_el.clear()
                pass_el.send_keys("AdminPassword123")
                pass_el.send_keys(Keys.ENTER)
                time.sleep(5)
            except Exception as e:
                print("second admin", e)
        shot(d, "a01-overview")
        print("admin url", d.current_url)

        d.get("https://washqueue-admin.online/dashboard/approvals")
        time.sleep(4.5)
        shot(d, "a02-pending")

        # View button
        buttons = d.find_elements(By.XPATH, "//button[contains(., 'View') or contains(., 'VIEW')]")
        print("view buttons", len(buttons))
        if buttons:
            d.execute_script("arguments[0].click();", buttons[0])
            time.sleep(2)
            shot(d, "a03-view-details")
            # close modal
            closes = d.find_elements(By.XPATH, "//button[contains(., 'Close') or contains(., 'CLOSE')]")
            if closes:
                d.execute_script("arguments[0].click();", closes[0])
                time.sleep(1)

        accepts = d.find_elements(By.XPATH, "//button[contains(., 'Accept') or contains(., 'Approve')]")
        print("accept buttons", len(accepts), [b.text for b in accepts[:6]])
        if accepts:
            d.execute_script("arguments[0].click();", accepts[0])
            time.sleep(1.4)
            shot(d, "a04-approve-dialog")
            cancels = d.find_elements(By.XPATH, "//button[contains(., 'Cancel') or contains(., 'CANCEL')]")
            if cancels:
                d.execute_script("arguments[0].click();", cancels[0])
                time.sleep(1)

        rejects = d.find_elements(By.XPATH, "//button[contains(., 'Reject') or contains(., 'REJECT')]")
        print("reject buttons", len(rejects), [b.text for b in rejects[:6]])
        if rejects:
            d.execute_script("arguments[0].click();", rejects[0])
            time.sleep(1.4)
            shot(d, "a05-reject-dialog")
            cancels = d.find_elements(By.XPATH, "//button[contains(., 'Cancel') or contains(., 'CANCEL')]")
            if cancels:
                d.execute_script("arguments[0].click();", cancels[0])
                time.sleep(1)

        returns = d.find_elements(By.XPATH, "//button[contains(., 'Return') or contains(., 'RETURN')]")
        if returns:
            d.execute_script("arguments[0].click();", returns[0])
            time.sleep(1.4)
            shot(d, "a06-return-dialog")
            cancels = d.find_elements(By.XPATH, "//button[contains(., 'Cancel') or contains(., 'CANCEL')]")
            if cancels:
                d.execute_script("arguments[0].click();", cancels[0])
                time.sleep(1)

        hist = d.find_elements(By.XPATH, "//button[contains(., 'Decision History') or contains(., 'HISTORY')]")
        if hist:
            d.execute_script("arguments[0].click();", hist[0])
            time.sleep(3.5)
            shot(d, "a07-history")
            details = d.find_elements(By.XPATH, "//button[contains(., 'Detail') or contains(., '▼') or contains(., 'Expand')]")
            # click first row chevron if present
            chevrons = d.find_elements(By.CSS_SELECTOR, "tbody tr td:last-child button, tbody tr button")
            if chevrons:
                d.execute_script("arguments[0].click();", chevrons[0])
                time.sleep(1.6)
                shot(d, "a08-history-detail")

        d.get("https://washqueue-admin.online/dashboard/announcements")
        time.sleep(3.2)
        shot(d, "a09-announcements")

        d.get("https://washqueue-admin.online/dashboard/users")
        time.sleep(3.2)
        shot(d, "a10-users")
        details = d.find_elements(By.XPATH, "//button[contains(., 'Details') or contains(., 'View')]")
        if details:
            d.execute_script("arguments[0].click();", details[0])
            time.sleep(1.8)
            shot(d, "a11-user-details")
    finally:
        d.quit()


def main():
    print("=== customer ===")
    capture_customer()
    print("=== owner ===")
    capture_owner()
    print("=== admin ===")
    capture_admin()

    mapping = {
        "c01-points.png": "60-customer-points.png",
        "c02-points-redeem-guide.png": "61-customer-points-how.png",
        "c03-points-activity.png": "62-customer-points-activity.png",
        "c04-bookings.png": "63-customer-bookings.png",
        "c05-booking-timeline.png": "64-customer-queue-timeline.png",
        "c06-profile-queue.png": "65-customer-live-queue.png",
        "c09-shop-card.png": "66-customer-shop-bs7.png",
        "c11-book-scroll-2.png": "67-customer-redeem.png",
        "c11-book-scroll-3.png": "67b-customer-redeem.png",
        "o11-queue-waiting.png": "70-owner-queue-live.png",
        "o12-walkin-sheet.png": "71-owner-walkin.png",
        "o14-queue-actions.png": "72-owner-queue-actions.png",
        "o15-bookings.png": "73-owner-bookings-pending.png",
        "a02-pending.png": "80-admin-pending-process.png",
        "a03-view-details.png": "81-admin-review-details.png",
        "a04-approve-dialog.png": "82-admin-approve-dialog.png",
        "a05-reject-dialog.png": "83-admin-reject-dialog.png",
        "a06-return-dialog.png": "84-admin-return-dialog.png",
        "a07-history.png": "85-admin-history.png",
        "a08-history-detail.png": "86-admin-history-detail.png",
        "a09-announcements.png": "87-admin-announcements.png",
        "a11-user-details.png": "88-admin-user-details.png",
    }
    for src, dest in mapping.items():
        promote(src, dest)


if __name__ == "__main__":
    main()
