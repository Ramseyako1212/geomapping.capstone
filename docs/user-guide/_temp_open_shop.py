"""Temporarily open one shop overnight so we can capture real Book Now screenshots."""
import json
import os
import urllib.request
from pathlib import Path

from dotenv import load_dotenv
from supabase import create_client

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / "packages" / "backend" / ".env")

url = os.environ["SUPABASE_URL"]
key = os.environ["SUPABASE_SERVICE_KEY"]
sb = create_client(url, key)

SHOP_ID = "bbe8b0a6-11a0-4459-bc64-41c79d1b4004"  # Bigboiz Autospa
BACKUP = Path(__file__).resolve().parent / "_hours_backup.json"


def fetch_hours():
    res = sb.table("operating_hours").select("*").eq("shop_id", SHOP_ID).execute()
    return res.data or []


def backup():
    hours = fetch_hours()
    BACKUP.write_text(json.dumps(hours, indent=2), encoding="utf-8")
    print(f"backed up {len(hours)} rows -> {BACKUP}")


def open_all_day():
    hours = fetch_hours()
    for row in hours:
        sb.table("operating_hours").update(
            {
                "opening_time": "00:00:00",
                "closing_time": "23:59:00",
                "is_closed": False,
            }
        ).eq("hours_id", row["hours_id"]).execute()
    print("set all days 00:00-23:59")


def restore():
    hours = json.loads(BACKUP.read_text(encoding="utf-8"))
    for row in hours:
        sb.table("operating_hours").update(
            {
                "opening_time": row["opening_time"],
                "closing_time": row["closing_time"],
                "is_closed": row.get("is_closed", False),
            }
        ).eq("hours_id", row["hours_id"]).execute()
    print(f"restored {len(hours)} rows")


def check_maps():
    req = urllib.request.Request(
        "https://washqueue.online/api/maps/shops",
        headers={"User-Agent": "washqueue-guide"},
    )
    data = json.load(urllib.request.urlopen(req, timeout=30))
    for m in data.get("markers") or []:
        if m.get("shop_id") == SHOP_ID:
            print(
                "maps:",
                m.get("shop_name"),
                "open=",
                m.get("is_open"),
                "book=",
                m.get("accepting_bookings"),
                "status=",
                m.get("manual_status"),
            )
            return
    print("shop not in map markers")


if __name__ == "__main__":
    import sys

    cmd = sys.argv[1] if len(sys.argv) > 1 else "open"
    if cmd == "backup":
        backup()
    elif cmd == "open":
        if not BACKUP.exists():
            backup()
        open_all_day()
        check_maps()
    elif cmd == "restore":
        restore()
        check_maps()
    elif cmd == "check":
        check_maps()
    else:
        raise SystemExit("usage: open|restore|backup|check")
