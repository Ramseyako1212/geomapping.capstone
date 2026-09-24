"""Restore live shop/owner data after screenshot capture."""
from __future__ import annotations

import json
import os
import urllib.request
import urllib.error
from pathlib import Path

from dotenv import load_dotenv
from supabase import create_client

ROOT = Path(__file__).resolve().parents[2]
GUIDE = Path(__file__).resolve().parent
load_dotenv(ROOT / "packages" / "backend" / ".env")
sb = create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_KEY"])
API = "https://washqueue.online/api"


def api(method, path, token=None, body=None):
    req = urllib.request.Request(
        f"{API}{path}",
        method=method,
        data=json.dumps(body).encode() if body is not None else None,
        headers={"Content-Type": "application/json", "User-Agent": "washqueue-guide"},
    )
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(req, timeout=45) as res:
            raw = res.read().decode()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        err = e.read().decode(errors="replace")
        print(f"api {method} {path} {e.code} {err[:300]}")
        return None


def restore_hours():
    src = GUIDE / "_hours_backup.json"
    if not src.exists():
        print("no hours backup")
        return
    rows = json.loads(src.read_text(encoding="utf-8"))
    for row in rows:
        sb.table("operating_hours").update(
            {
                "opening_time": row["opening_time"],
                "closing_time": row["closing_time"],
                "is_closed": row.get("is_closed", False),
            }
        ).eq("hours_id", row["hours_id"]).execute()
    print("restored Bigboiz hours", len(rows))


def delete_bs7_hours():
    ids_path = GUIDE / "_bs7_hours_inserted.json"
    if not ids_path.exists():
        print("no bs7 hours file")
        return
    ids = json.loads(ids_path.read_text(encoding="utf-8"))
    for hid in ids:
        sb.table("operating_hours").delete().eq("hours_id", hid).execute()
    print("deleted bs7 temp hours", len(ids))
    ids_path.unlink()


def restore_owner_password():
    bak = GUIDE / "_owner_pw_backup.json"
    if not bak.exists():
        print("no owner password backup")
        return
    u = json.loads(bak.read_text(encoding="utf-8"))
    sb.table("users").update({"password_hash": u["password_hash"]}).eq("user_id", u["user_id"]).execute()
    print("restored owner password")


def clear_demo_queue():
    session_path = GUIDE / "_guide_session.json"
    if not session_path.exists():
        print("no session")
        return
    s = json.loads(session_path.read_text(encoding="utf-8"))
    # login while temp password still works
    login = api(
        "POST",
        "/auth/login",
        body={"email": s["owner_email"], "password": s["owner_password"], "role": "owner"},
    )
    token = login.get("token") if login else None
    qid = s.get("queue_id")
    if token and qid:
        api("DELETE", f"/owner/queue/{qid}", token=token)
        print("deleted appointment queue", qid)
    if token:
        q = api("GET", "/owner/queue", token=token) or {}
        rows = q.get("queue") or []
        for row in rows:
            api("DELETE", f"/owner/queue/{row.get('queue_id')}", token=token)
            print("deleted extra queue", row.get("queue_id"))
    appt = s.get("appointment_id")
    if token and appt:
        api("PATCH", f"/bookings/{appt}/status", token=token, body={"status": "cancelled"})
        print("cancelled appointment", appt)
    bianco = sb.table("pending_shop_registrations").select("status").eq(
        "pending_id", "1fe75285-fe39-4c97-bff1-ad5da9d1a9c9"
    ).execute().data
    print("bianco status", bianco)


def wipe_secrets():
    for name in (
        "_guide_session.json",
        "_hours_backup_session.json",
        "_owner_creds.json",
        "_guide_creds.json",
    ):
        p = GUIDE / name
        if p.exists():
            p.unlink()
            print("deleted", name)


if __name__ == "__main__":
    clear_demo_queue()
    restore_hours()
    delete_bs7_hours()
    restore_owner_password()
    wipe_secrets()
    print("cleanup done")
