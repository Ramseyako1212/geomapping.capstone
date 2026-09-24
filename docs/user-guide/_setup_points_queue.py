"""Prepare live data for points, queue, and admin process screenshots."""
from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import bcrypt
from dotenv import load_dotenv
from supabase import create_client

ROOT = Path(__file__).resolve().parents[2]
GUIDE = Path(__file__).resolve().parent
load_dotenv(ROOT / "packages" / "backend" / ".env")

API = "https://washqueue.online/api"
MANILA = ZoneInfo("Asia/Manila")
OWNER_EMAIL = "jamesryantinosan@gmail.com"
TEMP_PW = "GuidePass123!"
BIGBOIZ = "bbe8b0a6-11a0-4459-bc64-41c79d1b4004"
SESSION = GUIDE / "_guide_session.json"
HOURS_BACKUP = GUIDE / "_hours_backup_session.json"
OWNER_BACKUP = GUIDE / "_owner_pw_backup.json"

sb = create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_KEY"])


def api(method: str, path: str, token: str | None = None, body: dict | None = None):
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
        raise RuntimeError(f"{method} {path} -> {e.code} {err[:800]}") from e


def register(role: str, email: str, name: str):
    return api(
        "POST",
        "/auth/register",
        body={"email": email, "password": TEMP_PW, "role": role, "full_name": name},
    )


def login(role: str, email: str, password: str):
    return api("POST", "/auth/login", body={"email": email, "password": password, "role": role})


def backup_hours(shop_ids: list[str]):
    if HOURS_BACKUP.exists():
        print("hours backup already exists, skipping overwrite")
    else:
        rows = []
        for sid in shop_ids:
            data = sb.table("operating_hours").select("*").eq("shop_id", sid).execute().data or []
            rows.extend(data)
        HOURS_BACKUP.write_text(json.dumps(rows, indent=2, default=str), encoding="utf-8")
        print(f"backed up {len(rows)} hour rows")
    for sid in shop_ids:
        data = sb.table("operating_hours").select("hours_id").eq("shop_id", sid).execute().data or []
        for row in data:
            sb.table("operating_hours").update(
                {"opening_time": "00:00:00", "closing_time": "23:59:00", "is_closed": False}
            ).eq("hours_id", row["hours_id"]).execute()
    print("shops open all day")


def ensure_owner_temp_password():
    u = (
        sb.table("users")
        .select("user_id,email,password_hash,role")
        .eq("email", OWNER_EMAIL)
        .maybe_single()
        .execute()
        .data
    )
    if not u:
        raise RuntimeError("owner not found")
    if not OWNER_BACKUP.exists():
        OWNER_BACKUP.write_text(json.dumps(u), encoding="utf-8")
    new_hash = bcrypt.hashpw(TEMP_PW.encode(), bcrypt.gensalt(rounds=10)).decode()
    sb.table("users").update({"password_hash": new_hash}).eq("user_id", u["user_id"]).execute()
    print("owner temp password set")
    return u


def seed_points(customer_id: str, shops: list[dict]):
    total = 0
    wallets = []
    for shop in shops:
        pts = shop["points"]
        total += pts
        existing_rows = (
            sb.table("customer_shop_rewards")
            .select("shop_reward_id")
            .eq("customer_id", customer_id)
            .eq("shop_id", shop["shop_id"])
            .limit(1)
            .execute()
            .data
            or []
        )
        payload = {
            "customer_id": customer_id,
            "shop_id": shop["shop_id"],
            "current_balance": pts,
            "total_points_earned": pts,
            "total_points_redeemed": 0,
        }
        if existing_rows:
            sb.table("customer_shop_rewards").update(payload).eq(
                "shop_reward_id", existing_rows[0]["shop_reward_id"]
            ).execute()
        else:
            sb.table("customer_shop_rewards").insert(payload).execute()
        wallets.append(shop["shop_name"])

    reward_rows = (
        sb.table("rewards")
        .select("reward_id")
        .eq("customer_id", customer_id)
        .limit(1)
        .execute()
        .data
        or []
    )
    reward_payload = {
        "customer_id": customer_id,
        "current_balance": total,
        "total_points_earned": total,
        "total_points_redeemed": 0,
    }
    if reward_rows:
        sb.table("rewards").update(reward_payload).eq("reward_id", reward_rows[0]["reward_id"]).execute()
        reward_id = reward_rows[0]["reward_id"]
    else:
        created = sb.table("rewards").insert(reward_payload).execute().data[0]
        reward_id = created["reward_id"]

    for shop in shops:
        sb.table("point_transactions").insert(
            {
                "reward_id": reward_id,
                "customer_id": customer_id,
                "shop_id": shop["shop_id"],
                "transaction_type": "earned",
                "point_amount": shop["points"],
                "notes": f"Completed wash at {shop['shop_name']}",
            }
        ).execute()
    print("seeded points", total, "at", wallets)
    return total


def next_slot() -> str:
    now = datetime.now(MANILA)
    start = now.replace(minute=0, second=0, microsecond=0) + timedelta(hours=1)
    if start.hour >= 22:
        start = (start + timedelta(days=1)).replace(hour=9)
    return start.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def sample_doc_urls():
    row = (
        sb.table("pending_shop_registrations")
        .select("business_permit_url,personal_id_front_url,personal_id_back_url,shop_photo_url")
        .not_.is_("business_permit_url", "null")
        .limit(1)
        .execute()
        .data
    )
    if row:
        return row[0]
    shop = (
        sb.table("shop_profiles")
        .select("shop_photo_url,business_permit_url")
        .not_.is_("shop_photo_url", "null")
        .limit(1)
        .execute()
        .data
    )
    photo = (shop[0]["shop_photo_url"] if shop else None) or "https://washqueue.online/branding/washqueue-logo.png"
    return {
        "business_permit_url": photo,
        "personal_id_front_url": photo,
        "personal_id_back_url": photo,
        "shop_photo_url": photo,
    }


def ensure_pending_shop(admin_token: str | None):
    pending = (
        sb.table("pending_shop_registrations")
        .select("pending_id,shop_name,status")
        .in_("status", ["pending", "under_review"])
        .limit(5)
        .execute()
        .data
        or []
    )
    if pending:
        print("existing pending", [(p["shop_name"], p["status"]) for p in pending])
        return pending[0]

    ts = datetime.now(MANILA).strftime("%Y%m%d%H%M%S")
    email = f"guide.pending.{ts}@example.com"
    reg = register("owner", email, "Guide Pending Owner")
    owner_token = reg["token"]
    owner_user = reg["user"]
    profile = (
        sb.table("owner_profile")
        .select("owner_id")
        .eq("user_id", owner_user["user_id"])
        .maybe_single()
        .execute()
        .data
    )
    if not profile:
        raise RuntimeError("owner_profile missing after register")
    docs = sample_doc_urls()
    inserted = (
        sb.table("pending_shop_registrations")
        .insert(
            {
                "owner_id": profile["owner_id"],
                "shop_name": "Guide Demo Carwash",
                "shop_address": "Lacson Street, Bacolod City, Negros Occidental",
                "contact_number": "9123456789",
                "latitude": 10.6713,
                "longitude": 122.9511,
                "business_permit_url": docs["business_permit_url"],
                "personal_id_type": "PhilID",
                "personal_id_front_url": docs["personal_id_front_url"],
                "personal_id_back_url": docs["personal_id_back_url"],
                "shop_photo_url": docs["shop_photo_url"],
                "status": "pending",
            }
        )
        .execute()
        .data[0]
    )
    print("created pending shop", inserted["pending_id"], "owner", email)
    return {
        "pending_id": inserted["pending_id"],
        "shop_name": inserted["shop_name"],
        "status": "pending",
        "owner_email": email,
        "owner_token": owner_token,
        "created": True,
    }


def main():
    ts = datetime.now(MANILA).strftime("%Y%m%d%H%M%S")
    cust_email = f"guide.points.{ts}@example.com"
    cust = register("customer", cust_email, "Guide Customer")
    cust_token = cust["token"]
    user_id = cust["user"]["user_id"]
    print("customer", cust_email, user_id)

    api(
        "PUT",
        "/auth/profile",
        token=cust_token,
        body={"full_name": "Guide Customer", "contact_number": "9123456789"},
    )

    cust_profile = (
        sb.table("customer_profile")
        .select("customer_id")
        .eq("user_id", user_id)
        .maybe_single()
        .execute()
        .data
    )
    if not cust_profile:
        raise RuntimeError("customer_profile missing")
    customer_id = cust_profile["customer_id"]

    owner_row = (
        sb.table("users")
        .select("user_id")
        .eq("email", OWNER_EMAIL)
        .maybe_single()
        .execute()
        .data
    )
    owner_profile = (
        sb.table("owner_profile")
        .select("owner_id")
        .eq("user_id", owner_row["user_id"])
        .maybe_single()
        .execute()
        .data
    )
    business = (
        sb.table("approved_business_records")
        .select("business_id")
        .eq("owner_id", owner_profile["owner_id"])
        .order("approval_date", desc=True)
        .limit(1)
        .execute()
        .data
    )
    if not business:
        raise RuntimeError("owner business not found")
    shop = (
        sb.table("shop_profiles")
        .select("shop_id,shop_name,manual_status,accepts_point_redemption,business_id")
        .eq("business_id", business[0]["business_id"])
        .maybe_single()
        .execute()
        .data
    )
    if not shop:
        raise RuntimeError("owner shop not found")
    print("owner shop", shop)

    sb.table("shop_profiles").update({"manual_status": "open"}).eq("shop_id", shop["shop_id"]).execute()
    sb.table("shop_profiles").update({"manual_status": "open"}).eq("shop_id", BIGBOIZ).execute()

    tesoro = (
        sb.table("shop_profiles")
        .select("shop_id,shop_name")
        .ilike("shop_name", "%Tesoro%")
        .limit(1)
        .execute()
        .data
    )
    tesoro_id = tesoro[0]["shop_id"] if tesoro else BIGBOIZ
    tesoro_name = tesoro[0]["shop_name"] if tesoro else "Partner Shop"

    seed_points(
        customer_id,
        [
            {"shop_id": shop["shop_id"], "shop_name": shop["shop_name"], "points": 40},
            {"shop_id": tesoro_id, "shop_name": tesoro_name, "points": 25},
        ],
    )

    backup_hours([shop["shop_id"], BIGBOIZ])
    ensure_owner_temp_password()
    time.sleep(1)
    owner = login("owner", OWNER_EMAIL, TEMP_PW)
    owner_token = owner["token"]
    print("owner login ok")

    services = api("GET", "/owner/shop/services", token=owner_token)
    svc_list = services.get("services") or services.get("data") or services
    if isinstance(svc_list, dict):
        svc_list = svc_list.get("services") or []
    db_services = (
        sb.table("services")
        .select("service_id,service_name,price,is_active")
        .eq("shop_id", shop["shop_id"])
        .execute()
        .data
        or []
    )
    print("db services", db_services)
    if not svc_list:
        created_svc = api(
            "POST",
            "/owner/shop/services",
            token=owner_token,
            body={
                "service_name": "Exterior Washing",
                "service_description": "Exterior wash",
                "price": 150,
                "estimated_duration_minutes": 30,
                "reward_points": 15,
            },
        )
        print("created service", created_svc)
        services = api("GET", "/owner/shop/services", token=owner_token)
        svc_list = services.get("services") or []
    if not svc_list and db_services:
        svc_list = db_services
    if not svc_list:
        raise RuntimeError(f"no services: {services}")
    service = svc_list[0]
    print("service", service.get("service_name"), service.get("service_id"))

    try:
        bay_list = (
            sb.table("shop_bays")
            .select("bay_id,bay_number,label")
            .eq("shop_id", shop["shop_id"])
            .execute()
            .data
            or []
        )
    except Exception as e:
        print("bays query", e)
        bay_list = []
    bay_id = bay_list[0]["bay_id"] if bay_list else None
    print("bay", bay_id, bay_list[:2])

    slot = next_slot()
    booking_body = {
        "shop_id": shop["shop_id"],
        "service_id": service["service_id"],
        "scheduled_datetime": slot,
        "vehicle_type": "Sedan",
        "plate_number": "GUIDE123",
        "vehicle_model": "Toyota Vios",
        "vehicle_color": "White",
        "payment_method": "cash",
    }
    if bay_id:
        booking_body["bay_id"] = bay_id
    booking = api("POST", "/bookings", token=cust_token, body=booking_body)
    appt = booking.get("appointment") or booking.get("data") or booking
    appointment_id = appt.get("appointment_id")
    print("booking", appointment_id, appt.get("status"), slot)

    if str(appt.get("status")) != "confirmed":
        try:
            api(
                "PATCH",
                f"/bookings/{appointment_id}/status",
                token=owner_token,
                body={"status": "confirmed"},
            )
            print("booking confirmed")
        except Exception as e:
            print("confirm skip", e)
    else:
        print("booking already confirmed")

    checkin = api(
        "POST",
        "/owner/queue/checkin",
        token=owner_token,
        body={"appointment_id": appointment_id},
    )
    print("checkin", json.dumps(checkin, default=str)[:400])

    queue = api("GET", "/owner/queue", token=owner_token)
    qrows = queue.get("queue") or queue.get("data") or queue
    if isinstance(qrows, dict):
        qrows = qrows.get("queue") or []
    queue_id = None
    for row in qrows:
        if row.get("appointment_id") == appointment_id or str(row.get("queue_status")) == "waiting":
            queue_id = row.get("queue_id")
            break
    if qrows and not queue_id:
        queue_id = qrows[0].get("queue_id")
    print("queue_id", queue_id, "entries", len(qrows) if isinstance(qrows, list) else qrows)

    walkin = None
    try:
        walkin = api(
            "POST",
            "/owner/queue/walkin",
            token=owner_token,
            body={
                "customer_name": "Walk-in Demo",
                "customer_contact": "9128887777",
                "plate_number": "WIN123",
                "vehicle_type": "SUV",
                "service_id": service["service_id"],
                "bay_id": bay_id,
                "force": True,
            },
        )
        print("walkin", json.dumps(walkin, default=str)[:400])
    except Exception as e:
        print("walkin skip", e)

    admin = None
    for email, pw in (
        ("rcinsoma.chmsu@gmail.com", "Ramseyako12#"),
        ("admin@washqueue.com", "AdminPassword123"),
    ):
        try:
            admin = login("admin", email, pw)
            admin["email"] = email
            print("admin login", email)
            break
        except Exception as e:
            print("admin fail", email, str(e)[:200])
    pending = ensure_pending_shop(admin["token"] if admin else None)

    session = {
        "customer_email": cust_email,
        "customer_password": TEMP_PW,
        "customer_token": cust_token,
        "customer_user_id": user_id,
        "customer_id": customer_id,
        "owner_email": OWNER_EMAIL,
        "owner_password": TEMP_PW,
        "owner_token": owner_token,
        "shop_id": shop["shop_id"],
        "shop_name": shop["shop_name"],
        "bigboiz_id": BIGBOIZ,
        "service_id": service["service_id"],
        "bay_id": bay_id,
        "appointment_id": appointment_id,
        "queue_id": queue_id,
        "admin_email": admin["email"] if admin else None,
        "admin_password": pw if admin else None,
        "admin_token": admin["token"] if admin else None,
        "pending": pending,
    }
    SESSION.write_text(json.dumps(session, indent=2, default=str), encoding="utf-8")
    print("wrote", SESSION)


if __name__ == "__main__":
    main()
