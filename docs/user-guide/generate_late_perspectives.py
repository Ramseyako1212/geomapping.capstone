import os
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(r"C:\Users\Ramsey\Desktop\CAPSTONE PRODJECT MAPPING")
IMG = ROOT / "docs" / "user-guide" / "images"
ART_DIR = Path(r"C:\Users\Ramsey\.gemini\antigravity\brain\e7c3a383-ad97-4ee9-8cbe-df4f45086ce4")

def fnt(size, bold=False):
    name = "arialbd.ttf" if bold else "arial.ttf"
    try:
        return ImageFont.truetype(str(Path(r"C:\Windows\Fonts") / name), size=size)
    except:
        return ImageFont.load_default()

def rounded_rect(draw, xy, radius, fill=None, outline=None, width=1):
    draw.rounded_rectangle(xy, radius=radius, fill=fill, outline=outline, width=width)

def draw_check(draw, x, y, size=18, color=(255, 255, 255), width=3):
    p1 = (x + int(size * 0.18), y + int(size * 0.52))
    p2 = (x + int(size * 0.42), y + int(size * 0.76))
    p3 = (x + int(size * 0.84), y + int(size * 0.24))
    draw.line([p1, p2, p3], fill=color, width=width, joint="curve")

def make_customer_perspective():
    base = Image.open(IMG / "63-customer-queue-bookings.png").convert("RGB")
    w, h = base.size  # 780 x 1688
    canvas = base.copy()
    draw = ImageDraw.Draw(canvas)

    # 1. Clear body below top navigation header
    draw.rectangle((0, 180, w, h), fill=(248, 250, 252))

    # Top title: "My Bookings"
    draw.text((48, 196), "My Bookings", font=fnt(32, True), fill=(15, 23, 42))

    # Active Card Container
    card_y1, card_y2 = 250, 680
    rounded_rect(draw, (40, card_y1, w - 40, card_y2), radius=28, fill=(255, 255, 255), outline=(226, 232, 240), width=2)

    # Shop Name & Status
    draw.text((68, card_y1 + 24), "Don's JDM Autospa", font=fnt(24, True), fill=(15, 23, 42))
    rounded_rect(draw, (w - 190, card_y1 + 22, w - 68, card_y1 + 62), radius=12, fill=(254, 243, 199))
    draw.text((w - 176, card_y1 + 30), "RUNNING LATE", font=fnt(15, True), fill=(180, 83, 9))

    # Service & Details
    draw.text((68, card_y1 + 68), "Full Body Wash & Wax", font=fnt(18, False), fill=(100, 116, 139))
    draw.text((w - 160, card_y1 + 68), "₱250.00", font=fnt(20, True), fill=(13, 148, 136))
    draw.text((68, card_y1 + 98), "Today • 3:00 PM  ·  Toyota Vios (White) • ABC 1234", font=fnt(16, False), fill=(71, 85, 105))

    # ── Displayed Late Report Card on Customer Screen ──
    late_y1, late_y2 = card_y1 + 138, card_y1 + 290
    rounded_rect(draw, (64, late_y1, w - 64, late_y2), radius=18, fill=(255, 251, 235), outline=(253, 230, 138), width=2)
    
    # Alert icon + Reason
    draw.ellipse((84, late_y1 + 16, 104, late_y1 + 36), fill=(217, 119, 6))
    draw.text((91, late_y1 + 16), "!", font=fnt(16, True), fill=(255, 255, 255))
    draw.text((114, late_y1 + 16), "Reported Running Late: Traffic Congestion", font=fnt(18, True), fill=(146, 64, 14))

    # Person Contacted row
    draw.text((84, late_y1 + 48), "👤 Person Contacted: Front Desk (Staff Maria)", font=fnt(16, True), fill=(146, 64, 14))

    # Comments / Reason Note
    draw.text((84, late_y1 + 76), "💬 Reason / Comments: \"Heavy traffic at Lacson flyover, moving slowly\"", font=fnt(16, False), fill=(120, 53, 15))

    # Est arrival & Grace status
    draw.text((84, late_y1 + 106), "⏰ Estimated Arrival: 3:15 PM (+15 mins)  ·  Shop Review Pending", font=fnt(15, True), fill=(180, 83, 9))

    # Action Buttons: On the Way, I've Arrived, Running Late
    btn_y1 = card_y1 + 310
    btn_h = 56
    bw = (w - 128 - 20) // 3

    # On My Way
    rounded_rect(draw, (64, btn_y1, 64 + bw, btn_y1 + btn_h), radius=14, fill=(239, 246, 255), outline=(147, 197, 253), width=1)
    draw.text((64 + 20, btn_y1 + 18), "On My Way", font=fnt(16, True), fill=(37, 99, 235))

    # I've Arrived
    x2 = 64 + bw + 10
    rounded_rect(draw, (x2, btn_y1, x2 + bw, btn_y1 + btn_h), radius=14, fill=(13, 148, 136))
    draw.text((x2 + 20, btn_y1 + 18), "I've Arrived", font=fnt(16, True), fill=(255, 255, 255))

    # Running Late (Active)
    x3 = x2 + bw + 10
    rounded_rect(draw, (x3, btn_y1, x3 + bw, btn_y1 + btn_h), radius=14, fill=(217, 119, 6))
    draw.text((x3 + 14, btn_y1 + 18), "Running Late", font=fnt(16, True), fill=(255, 255, 255))

    # ── Overlay: The "I'm Running Late" Modal Form (Bottom Sheet) ──
    modal_y1 = 710
    # Shadow overlay
    draw.rectangle((0, modal_y1 - 10, w, h), fill=(15, 23, 42, 120))
    # Sheet
    rounded_rect(draw, (0, modal_y1, w, h), radius=32, fill=(255, 255, 255), outline=(203, 213, 225), width=2)
    # Drag handle
    rounded_rect(draw, ((w - 60) // 2, modal_y1 + 14, (w + 60) // 2, modal_y1 + 20), radius=3, fill=(203, 213, 225))

    # Modal Header
    draw.ellipse((48, modal_y1 + 36, 78, modal_y1 + 66), fill=(254, 243, 199))
    draw.text((56, modal_y1 + 38), "⏰", font=fnt(18))
    draw.text((88, modal_y1 + 38), "I'm Running Late", font=fnt(26, True), fill=(15, 23, 42))
    draw.text((w - 74, modal_y1 + 38), "✕", font=fnt(22, True), fill=(100, 116, 139))

    draw.text((48, modal_y1 + 78), "Notify Don's JDM Autospa about your delay", font=fnt(16, False), fill=(100, 116, 139))

    # Shop Contact badge
    rounded_rect(draw, (48, modal_y1 + 108, w - 48, modal_y1 + 148), radius=10, fill=(240, 253, 250), outline=(153, 246, 228), width=1)
    draw.text((64, modal_y1 + 118), "📞 Shop Contact Hotline: +63 917 123 4567  (Tap to call staff directly)", font=fnt(15, True), fill=(13, 148, 136))

    # Notice warning
    rounded_rect(draw, (48, modal_y1 + 160, w - 48, modal_y1 + 226), radius=12, fill=(255, 251, 235), outline=(253, 230, 138), width=1)
    draw.text((64, modal_y1 + 170), "⚠️ Alerts shop staff of your delay, but does NOT auto-extend the 5-min", font=fnt(14, True), fill=(146, 64, 14))
    draw.text((64, modal_y1 + 194), "grace period. Shop staff will review and approve your exception.", font=fnt(14, False), fill=(146, 64, 14))

    # Field 1: Reason for Delay (Dropdown)
    draw.text((48, modal_y1 + 242), "Reason for Delay *", font=fnt(16, True), fill=(15, 23, 42))
    rounded_rect(draw, (48, modal_y1 + 270, w - 48, modal_y1 + 322), radius=14, fill=(255, 255, 255), outline=(203, 213, 225), width=2)
    draw.text((68, modal_y1 + 284), "Traffic Congestion", font=fnt(17, True), fill=(15, 23, 42))
    draw.text((w - 88, modal_y1 + 284), "▼", font=fnt(14, True), fill=(100, 116, 139))

    # Field 2: Additional Delay Chips
    draw.text((48, modal_y1 + 338), "Estimated Additional Delay", font=fnt(16, True), fill=(15, 23, 42))
    chips = ["+5 mins", "+10 mins", "+15 mins", "+20 mins", "+30 mins"]
    cx = 48
    for i, c in enumerate(chips):
        cw = 120
        is_sel = (i == 2)  # +15 mins selected
        fill_col = (13, 148, 136) if is_sel else (241, 245, 249)
        text_col = (255, 255, 255) if is_sel else (51, 65, 85)
        rounded_rect(draw, (cx, modal_y1 + 366, cx + cw, modal_y1 + 412), radius=22, fill=fill_col)
        draw.text((cx + 22, modal_y1 + 378), c, font=fnt(15, True), fill=text_col)
        cx += cw + 12

    draw.text((48, modal_y1 + 422), "Estimated Arrival: 3:15 PM (15m from now)", font=fnt(15, True), fill=(13, 148, 136))

    # Field 3: Person Contacted
    draw.text((48, modal_y1 + 452), "Person Contacted", font=fnt(16, True), fill=(15, 23, 42))
    rounded_rect(draw, (48, modal_y1 + 478, w - 48, modal_y1 + 530), radius=14, fill=(255, 255, 255), outline=(203, 213, 225), width=2)
    draw.text((68, modal_y1 + 494), "Staff Maria / Front Desk", font=fnt(16, False), fill=(15, 23, 42))

    # Field 4: Comments / Why are you late?
    draw.text((48, modal_y1 + 546), "Comments / Why are you late?", font=fnt(16, True), fill=(15, 23, 42))
    rounded_rect(draw, (48, modal_y1 + 574, w - 48, modal_y1 + 656), radius=14, fill=(255, 255, 255), outline=(13, 148, 136), width=2)
    draw.text((68, modal_y1 + 590), "Heavy traffic at Lacson flyover, moving slowly.", font=fnt(16, False), fill=(15, 23, 42))
    draw.text((68, modal_y1 + 616), "Will arrive in about 15 minutes, please hold spot.", font=fnt(16, False), fill=(71, 85, 105))

    # Field 5: Submit Button
    rounded_rect(draw, (48, modal_y1 + 678, w - 48, modal_y1 + 746), radius=18, fill=(217, 119, 6))
    draw.text(((w - 240) // 2, modal_y1 + 698), "Send Late Notification", font=fnt(20, True), fill=(255, 255, 255))

    # Bottom Home Indicator
    rounded_rect(draw, ((w - 180) // 2, h - 28, (w + 180) // 2, h - 22), radius=3, fill=(15, 23, 42))

    canvas.save(IMG / "customer_late_perspective.png", "PNG", optimize=True)
    canvas.save(ART_DIR / "customer_late_perspective.png", "PNG", optimize=True)
    print("Saved customer_late_perspective.png successfully")

def make_owner_perspective():
    base = Image.open(IMG / "52-owner-bookings.png").convert("RGB")
    w, h = base.size  # 780 x 1688
    canvas = base.copy()
    draw = ImageDraw.Draw(canvas)

    # 1. Header Area: Show Bookings + Owner Name & Phone Number
    draw.rectangle((0, 0, w, 220), fill=(255, 255, 255))

    # Time / Status Bar
    draw.text((54, 20), "9:41", font=fnt(20, True), fill=(15, 23, 42))

    # Header title & Owner Info
    draw.text((48, 70), "Bookings", font=fnt(32, True), fill=(15, 23, 42))
    rounded_rect(draw, (48, 112, 490, 146), radius=10, fill=(240, 253, 250), outline=(153, 246, 228), width=1)
    draw.text((62, 120), "Owner: Arman Uy  ·  📞 +63 917 555 8899", font=fnt(16, True), fill=(13, 148, 136))

    # Refresh icon
    draw.text((w - 78, 80), "🔄", font=fnt(22))

    # Tabs: Today (1) | Upcoming (0) | History
    tab_y = 160
    draw.line((0, tab_y + 45, w, tab_y + 45), fill=(241, 245, 249), width=2)
    # Today active
    draw.text((70, tab_y + 8), "Today  (1)", font=fnt(18, True), fill=(13, 148, 136))
    draw.line((50, tab_y + 44, 180, tab_y + 44), fill=(13, 148, 136), width=4)
    # Upcoming
    draw.text((270, tab_y + 8), "Upcoming  (0)", font=fnt(18, False), fill=(148, 163, 184))
    # History
    draw.text((510, tab_y + 8), "History", font=fnt(18, False), fill=(148, 163, 184))

    # Clear Card Area
    draw.rectangle((0, 225, w, h), fill=(241, 245, 249))

    # ── Booking Card Container ──
    card_y1 = 245
    card_y2 = 820
    rounded_rect(draw, (36, card_y1, w - 36, card_y2), radius=30, fill=(255, 255, 255), outline=(226, 232, 240), width=2)

    # ── Card Header (Customer Info) ──
    hdr_h = 92
    rounded_rect(draw, (36, card_y1, w - 36, card_y1 + hdr_h), radius=30, fill=(248, 250, 252))
    # Clip square bottom of header
    draw.rectangle((36, card_y1 + hdr_h - 15, w - 36, card_y1 + hdr_h), fill=(248, 250, 252))

    # Customer Avatar 'J'
    draw.ellipse((58, card_y1 + 18, 114, card_y1 + 74), fill=(13, 148, 136))
    draw.text((76, card_y1 + 26), "J", font=fnt(28, True), fill=(255, 255, 255))

    # Customer Name & Phone Number (Prominent for Owner to dial manually)
    draw.text((130, card_y1 + 18), "Juan Dela Cruz", font=fnt(22, True), fill=(15, 23, 42))
    draw.text((130, card_y1 + 50), "📞 Contact: +63 928 345 6789", font=fnt(16, True), fill=(13, 148, 136))

    # Status Pill: Confirmed
    rounded_rect(draw, (w - 180, card_y1 + 24, w - 58, card_y1 + 64), radius=16, fill=(220, 252, 231))
    draw.text((w - 162, card_y1 + 32), "CONFIRMED", font=fnt(14, True), fill=(22, 101, 52))

    # Card Body: Service & Time
    draw.text((64, card_y1 + 110), "✂ Full Body Wash & Wax", font=fnt(18, True), fill=(15, 23, 42))
    draw.text((w - 160, card_y1 + 110), "₱250.00", font=fnt(20, True), fill=(13, 148, 136))

    draw.text((64, card_y1 + 144), "⏰ Today • 3:00 PM (Scheduled)", font=fnt(16, False), fill=(71, 85, 105))
    draw.text((64, card_y1 + 174), "🚗 Toyota Vios (White) • ABC 1234", font=fnt(16, False), fill=(71, 85, 105))
    draw.text((64, card_y1 + 204), "👥 Assigned Bay: Bay 1  ·  Staff: Ranie (Washer)", font=fnt(16, False), fill=(71, 85, 105))

    # ── Live Customer Late Notification Banner on Owner Screen ──
    late_y1 = card_y1 + 242
    late_y2 = card_y1 + 465
    rounded_rect(draw, (56, late_y1, w - 56, late_y2), radius=20, fill=(255, 251, 235), outline=(253, 230, 138), width=2)

    # Title with Alert Warning Icon
    draw.ellipse((76, late_y1 + 18, 98, late_y1 + 40), fill=(217, 119, 6))
    draw.text((83, late_y1 + 18), "!", font=fnt(18, True), fill=(255, 255, 255))
    draw.text((108, late_y1 + 18), "Customer Reported Running Late: Traffic Congestion", font=fnt(18, True), fill=(146, 64, 14))

    # User Info Badge inside delay notice
    rounded_rect(draw, (76, late_y1 + 52, w - 76, late_y1 + 96), radius=10, fill=(255, 255, 255), outline=(253, 230, 138), width=1)
    draw.text((92, late_y1 + 62), "👤 Customer: Juan Dela Cruz    ·    📞 Phone: +63 928 345 6789", font=fnt(15, True), fill=(15, 23, 42))

    # Person Contacted
    draw.text((76, late_y1 + 108), "👤 Person Contacted: Staff Maria / Front Desk", font=fnt(16, True), fill=(146, 64, 14))

    # Reason / Comments
    draw.text((76, late_y1 + 138), "💬 Reason / Comments: \"Heavy traffic at Lacson flyover, moving slowly.", font=fnt(16, False), fill=(120, 53, 15))
    draw.text((76, late_y1 + 162), "Will arrive in about 15 minutes, please hold spot.\"", font=fnt(16, False), fill=(120, 53, 15))

    # Est delay
    draw.text((76, late_y1 + 190), "⏰ Customer Est. Delay: +15 mins  ·  Est. Arrival: 3:15 PM", font=fnt(15, True), fill=(180, 83, 9))

    # ── Action Button: Approve Grace Exception ──
    appr_y1 = card_y1 + 485
    rounded_rect(draw, (56, appr_y1, w - 56, appr_y1 + 56), radius=16, fill=(217, 119, 6))
    draw.text(((w - 320) // 2, appr_y1 + 16), "⏰ Approve Grace Exception (+15m)", font=fnt(18, True), fill=(255, 255, 255))

    # Bottom Card Action Buttons
    btm_y = card_y1 + 565
    draw.line((36, btm_y, w - 36, btm_y), fill=(241, 245, 249), width=2)

    # Check In / Add to Queue
    rounded_rect(draw, (56, btm_y + 16, w // 2 - 10, btm_y + 70), radius=16, fill=(13, 148, 136))
    draw.text((90, btm_y + 30), "✓ Add to Queue", font=fnt(18, True), fill=(255, 255, 255))

    # View Details
    rounded_rect(draw, (w // 2 + 10, btm_y + 16, w - 56, btm_y + 70), radius=16, fill=(255, 255, 255), outline=(203, 213, 225), width=2)
    draw.text((w // 2 + 50, btm_y + 30), "View Details", font=fnt(18, True), fill=(71, 85, 105))

    # Second appointment placeholder below
    card2_y = card_y2 + 24
    rounded_rect(draw, (36, card2_y, w - 36, card2_y + 240), radius=30, fill=(255, 255, 255), outline=(226, 232, 240), width=2)
    draw.ellipse((58, card2_y + 18, 114, card2_y + 74), fill=(99, 102, 241))
    draw.text((76, card2_y + 26), "M", font=fnt(28, True), fill=(255, 255, 255))
    draw.text((130, card2_y + 18), "Maria Santos", font=fnt(22, True), fill=(15, 23, 42))
    draw.text((130, card2_y + 50), "📞 +63 917 888 2345", font=fnt(17, True), fill=(13, 148, 136))
    rounded_rect(draw, (w - 180, card2_y + 24, w - 58, card2_y + 64), radius=16, fill=(220, 252, 231))
    draw.text((w - 162, card2_y + 32), "CONFIRMED", font=fnt(14, True), fill=(22, 101, 52))
    draw.text((64, card2_y + 110), "✂ Express Wash  ·  ₱180.00", font=fnt(18, True), fill=(15, 23, 42))
    draw.text((64, card2_y + 144), "⏰ Today • 4:00 PM  ·  Honda Civic (Black) • NIK 5678", font=fnt(16, False), fill=(71, 85, 105))

    # Bottom Navigation Bar
    nav_y = h - 110
    draw.rectangle((0, nav_y, w, h), fill=(255, 255, 255))
    draw.line((0, nav_y, w, nav_y), fill=(226, 232, 240), width=1)
    
    items = [("Queue", "📋"), ("Bookings", "📅"), ("Staff", "👥"), ("Shop", "🏬"), ("Settings", "⚙")]
    spacing = w // len(items)
    for idx, (label, ico) in enumerate(items):
        ix = idx * spacing + spacing // 2
        is_active = (label == "Bookings")
        col = (13, 148, 136) if is_active else (148, 163, 184)
        draw.text((ix - 12, nav_y + 14), ico, font=fnt(22))
        draw.text((ix - 24, nav_y + 52), label, font=fnt(14, is_active), fill=col)

    # Home indicator
    rounded_rect(draw, ((w - 180) // 2, h - 20, (w + 180) // 2, h - 14), radius=3, fill=(15, 23, 42))

    canvas.save(IMG / "owner_late_perspective.png", "PNG", optimize=True)
    canvas.save(ART_DIR / "owner_late_perspective.png", "PNG", optimize=True)
    print("Saved owner_late_perspective.png successfully")

if __name__ == "__main__":
    make_customer_perspective()
    make_owner_perspective()
