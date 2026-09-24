"""Academic flowchart sitemap for WashQueue (thesis-style boxes and arrows)."""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

W, H = 1500, 1120
OUT = Path(__file__).with_name("WASHQUEUE_SITEMAP.png")

FONT = ImageFont.truetype(r"C:\Windows\Fonts\arial.ttf", 16)
FONT_SM = ImageFont.truetype(r"C:\Windows\Fonts\arial.ttf", 15)

BOX_W, BOX_H = 210, 44
CHILD_W, CHILD_H = 210, 40
RADIUS = 8
STROKE = 2
BLACK = (0, 0, 0)
WHITE = (255, 255, 255)
BG = (255, 255, 255)


def text_size(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.FreeTypeFont):
    box = draw.textbbox((0, 0), text, font=font)
    return box[2] - box[0], box[3] - box[1]


def box(draw: ImageDraw.ImageDraw, x: int, y: int, text: str, w: int = BOX_W, h: int = BOX_H):
    draw.rounded_rectangle(
        [x, y, x + w, y + h],
        radius=RADIUS,
        outline=BLACK,
        width=STROKE,
        fill=WHITE,
    )
    tw, th = text_size(draw, text, FONT)
    draw.text((x + (w - tw) / 2, y + (h - th) / 2 - 1), text, fill=BLACK, font=FONT)
    return x, y, w, h


def arrow_down(draw: ImageDraw.ImageDraw, x: int, y1: int, y2: int):
    draw.line([(x, y1), (x, y2 - 8)], fill=BLACK, width=STROKE)
    draw.polygon([(x, y2), (x - 6, y2 - 10), (x + 6, y2 - 10)], fill=BLACK)


def arrow_right(draw: ImageDraw.ImageDraw, x1: int, y: int, x2: int):
    draw.line([(x1, y), (x2 - 8, y)], fill=BLACK, width=STROKE)
    draw.polygon([(x2, y), (x2 - 10, y - 6), (x2 - 10, y + 6)], fill=BLACK)


def arrow_left(draw: ImageDraw.ImageDraw, x1: int, y: int, x2: int):
    """x1 is right (start), x2 is left (arrow tip)."""
    draw.line([(x1, y), (x2 + 8, y)], fill=BLACK, width=STROKE)
    draw.polygon([(x2, y), (x2 + 10, y - 6), (x2 + 10, y + 6)], fill=BLACK)


def from_right_then_down(draw: ImageDraw.ImageDraw, box_right: int, box_mid_y: int, target_cx: int, target_top: int):
    """Leave the right edge of a box, run across, then drop into the target (sample style)."""
    draw.line([(box_right, box_mid_y), (target_cx, box_mid_y)], fill=BLACK, width=STROKE)
    arrow_down(draw, target_cx, box_mid_y, target_top)


def spine_children(draw: ImageDraw.ImageDraw, parent_cx: int, parent_bottom: int, items: list[str], child_x: int, start_y: int, gap: int = 16):
    """Vertical spine from parent into stacked children with right arrows."""
    boxes = []
    y = start_y
    for text in items:
        boxes.append((child_x, y, text))
        y += CHILD_H + gap
    last_mid = boxes[-1][1] + CHILD_H // 2
    spine_x = child_x - 28
    draw.line([(parent_cx, parent_bottom), (parent_cx, start_y - 12)], fill=BLACK, width=STROKE)
    draw.line([(parent_cx, start_y - 12), (spine_x, start_y - 12)], fill=BLACK, width=STROKE)
    draw.line([(spine_x, start_y - 12), (spine_x, last_mid)], fill=BLACK, width=STROKE)
    for cx, cy, text in boxes:
        mid = cy + CHILD_H // 2
        arrow_right(draw, spine_x, mid, cx)
        box(draw, cx, cy, text, CHILD_W, CHILD_H)
    return y


def main() -> None:
    img = Image.new("RGB", (W, H), BG)
    draw = ImageDraw.Draw(img)

    # --- Top: System ---
    sys_x, sys_y = 430, 36
    box(draw, sys_x, sys_y, "WashQueue System")
    sys_cx = sys_x + BOX_W // 2
    sys_bottom = sys_y + BOX_H

    # --- Login ---
    login_x, login_y = 430, 140
    box(draw, login_x, login_y, "Login")
    login_cx = login_x + BOX_W // 2
    arrow_down(draw, sys_cx, sys_bottom, login_y)

    # --- Main menu ---
    menu_x, menu_y = 430, 244
    box(draw, menu_x, menu_y, "Main Menu")
    menu_cx = menu_x + BOX_W // 2
    menu_bottom = menu_y + BOX_H
    arrow_down(draw, login_cx, login_y + BOX_H, menu_y)

    # --- Guest (public, like User in the sample) ---
    guest_x, guest_y = 1120, 244
    box(draw, guest_x, guest_y, "Guest")
    guest_cx = guest_x + BOX_W // 2
    from_right_then_down(draw, sys_x + BOX_W, sys_y + BOX_H // 2, guest_cx, guest_y)

    # Role headers
    admin_x, role_y = 40, 370
    owner_x = 430
    cust_x = 820
    box(draw, admin_x, role_y, "Administrator")
    box(draw, owner_x, role_y, "Owner")
    box(draw, cust_x, role_y, "Customer")

    admin_cx = admin_x + BOX_W // 2
    owner_cx = owner_x + BOX_W // 2
    cust_cx = cust_x + BOX_W // 2
    role_bottom = role_y + BOX_H

    # Main menu fans out to three roles
    bus_y = menu_bottom + 36
    draw.line([(menu_cx, menu_bottom), (menu_cx, bus_y)], fill=BLACK, width=STROKE)
    draw.line([(admin_cx, bus_y), (cust_cx, bus_y)], fill=BLACK, width=STROKE)
    arrow_down(draw, admin_cx, bus_y, role_y)
    arrow_down(draw, owner_cx, bus_y, role_y)
    arrow_down(draw, cust_cx, bus_y, role_y)

    child_y = role_bottom + 28
    gap = 14

    spine_children(
        draw,
        admin_cx,
        role_bottom,
        [
            "Shop approvals",
            "Platform users",
            "Facilities map",
            "Map layers",
            "Announcements",
            "Maintenance",
            "Activity logs",
        ],
        admin_x,
        child_y,
        gap,
    )
    spine_children(
        draw,
        owner_cx,
        role_bottom,
        [
            "Shop registration",
            "Dashboard",
            "Queue management",
            "Bookings",
            "Staff",
            "Shop profile",
            "Feedback",
        ],
        owner_x,
        child_y,
        gap,
    )
    spine_children(
        draw,
        cust_cx,
        role_bottom,
        [
            "Explore map",
            "Book appointment",
            "My bookings",
            "Loyalty points",
            "Feedback",
            "Profile",
        ],
        cust_x,
        child_y,
        gap,
    )

    guest_items = [
        "Explore map",
        "View shops",
        "View hours / queue",
    ]
    gy = guest_y + BOX_H + 28
    guest_boxes = []
    for text in guest_items:
        guest_boxes.append((guest_x, gy))
        gy += CHILD_H + gap
    spine_x = guest_x - 28
    last_mid = guest_boxes[-1][1] + CHILD_H // 2
    draw.line([(guest_cx, guest_y + BOX_H), (guest_cx, guest_y + BOX_H + 12)], fill=BLACK, width=STROKE)
    draw.line([(guest_cx, guest_y + BOX_H + 12), (spine_x, guest_y + BOX_H + 12)], fill=BLACK, width=STROKE)
    draw.line([(spine_x, guest_y + BOX_H + 12), (spine_x, last_mid)], fill=BLACK, width=STROKE)
    for (gx, gy_), text in zip(guest_boxes, guest_items):
        mid = gy_ + CHILD_H // 2
        arrow_right(draw, spine_x, mid, gx)
        box(draw, gx, gy_, text, CHILD_W, CHILD_H)

    img.save(OUT, "PNG")

    mask = img.convert("L").point(lambda p: 0 if p > 250 else 255)
    bbox = mask.getbbox()
    if bbox:
        pad = 36
        left, top, right, bottom = bbox
        left = max(0, left - pad)
        top = max(0, top - pad)
        right = min(W, right + pad)
        bottom = min(H, bottom + pad)
        img = img.crop((left, top, right, bottom))
        img.save(OUT, "PNG")
    print(f"wrote {OUT} {img.size}")


if __name__ == "__main__":
    main()
