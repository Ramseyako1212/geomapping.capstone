from pathlib import Path
from PIL import Image

src_dir = Path(r"c:\Users\Ramsey\wq-guide\_chrome-shots")
out_dir = Path(__file__).resolve().parent / "images"
mapping = {
    "c-shop-open.png": "40-customer-shop-book-now.png",
    "c-book-service.png": "41-customer-book-service-slots.png",
    "c-book-vehicle.png": "42-customer-book-vehicle.png",
    "c-book-confirm.png": "43-customer-book-confirm.png",
    "c-book-success.png": "44-customer-book-success.png",
    "c-bookings.png": "45-customer-bookings.png",
    "c-points.png": "46-customer-points.png",
    "c-profile.png": "47-customer-profile.png",
    "o-register.png": "50-owner-register.png",
    "o-pending.png": "51-owner-pending.png",
    "o-dashboard.png": "52-owner-dashboard.png",
    "o-queue.png": "53-owner-queue.png",
    "o-bookings.png": "54-owner-bookings.png",
}


def crop_phone(im: Image.Image) -> Image.Image:
    px = im.load()
    w, h = im.size

    def is_bg(x, y):
        r, g, b = px[x, y][:3]
        return abs(r - 203) < 25 and abs(g - 213) < 25 and abs(b - 225) < 25

    minx, miny, maxx, maxy = w, h, 0, 0
    for y in range(0, h, 2):
        for x in range(0, w, 2):
            if not is_bg(x, y):
                if x < minx:
                    minx = x
                if y < miny:
                    miny = y
                if x > maxx:
                    maxx = x
                if y > maxy:
                    maxy = y
    if maxx <= minx:
        return im
    pad = 4
    box = (
        max(0, minx - pad),
        max(0, miny - pad),
        min(w, maxx + pad + 1),
        min(h, maxy + pad + 1),
    )
    return im.crop(box)


for src_name, dest_name in mapping.items():
    im = Image.open(src_dir / src_name).convert("RGB")
    cropped = crop_phone(im)
    cropped.save(out_dir / dest_name, optimize=True)
    print(dest_name, cropped.size)
