import json
import urllib.request

req = urllib.request.Request(
    "https://washqueue.online/api/maps/shops",
    headers={"User-Agent": "washqueue-guide"},
)
data = json.load(urllib.request.urlopen(req, timeout=30))
markers = data.get("markers") or []
print("count", len(markers))
for m in markers:
    name = m.get("shop_name")
    if not name:
        continue
    services = m.get("service_names") or []
    print(
        f"{name} | open={m.get('is_open')} | book={m.get('accepting_bookings')} | "
        f"status={m.get('manual_status')} | q={m.get('queue_count')} | nsvc={len(services)}"
    )
