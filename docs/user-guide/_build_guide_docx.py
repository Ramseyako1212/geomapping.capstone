"""Build the FINAL WashQueue paper: User Guide · Owner Guide · Admin Guide."""
from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_LINE_SPACING
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor

ROOT = Path(__file__).resolve().parent
IMG = ROOT / "images"
OUT = ROOT / "WashQueue-User-Guide.docx"

TEAL = RGBColor(0x0D, 0x94, 0x88)
INK = RGBColor(0x0F, 0x17, 0x2A)
MUTED = RGBColor(0x47, 0x55, 0x69)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)


def shade(paragraph, hex_color: str):
    pPr = paragraph._p.get_or_add_pPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), hex_color)
    pPr.append(shd)


def set_run(run, size=11, bold=False, color=INK, font="Calibri"):
    run.bold = bold
    run.font.size = Pt(size)
    run.font.color.rgb = color
    run.font.name = font
    rPr = run._element.get_or_add_rPr()
    rFonts = rPr.get_or_add_rFonts()
    rFonts.set(qn("w:eastAsia"), font)


def add_para(doc, text, *, size=11, bold=False, color=INK, space_after=8, space_before=0, align=None):
    p = doc.add_paragraph()
    if align is not None:
        p.alignment = align
    p.paragraph_format.space_after = Pt(space_after)
    p.paragraph_format.space_before = Pt(space_before)
    p.paragraph_format.line_spacing_rule = WD_LINE_SPACING.SINGLE
    run = p.add_run(text)
    set_run(run, size=size, bold=bold, color=color)
    return p


def add_h1(doc, text):
    p = doc.add_paragraph()
    p.style = doc.styles["Heading 1"]
    p.clear()
    run = p.add_run(text)
    set_run(run, size=18, bold=True, color=TEAL)
    p.paragraph_format.space_before = Pt(16)
    p.paragraph_format.space_after = Pt(8)
    return p


def add_h2(doc, text):
    p = doc.add_paragraph()
    p.style = doc.styles["Heading 2"]
    p.clear()
    run = p.add_run(text)
    set_run(run, size=14, bold=True, color=INK)
    p.paragraph_format.space_before = Pt(12)
    p.paragraph_format.space_after = Pt(6)
    return p


def add_steps(doc, steps):
    for i, step in enumerate(steps, 1):
        p = doc.add_paragraph()
        p.paragraph_format.space_after = Pt(4)
        p.paragraph_format.left_indent = Inches(0.12)
        num = p.add_run(f"{i}. ")
        set_run(num, size=11, bold=True, color=TEAL)
        body = p.add_run(step)
        set_run(body, size=11, color=INK)


def add_note(doc, text):
    p = add_para(doc, f"Note. {text}", size=10, color=RGBColor(0x11, 0x5E, 0x59), space_after=10)
    shade(p, "F0FDFA")
    return p


def add_figure(doc, path: Path, caption: str, explanation: str, width=2.55):
    if not path.exists():
        add_para(doc, f"[Missing image: {path.name}]", size=10, color=RGBColor(0xB9, 0x1C, 0x1C))
        return
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(8)
    p.paragraph_format.space_after = Pt(2)
    p.add_run().add_picture(str(path), width=Inches(width))
    add_para(doc, caption, size=10, bold=True, color=INK, space_after=2, align=WD_ALIGN_PARAGRAPH.CENTER)
    add_para(doc, explanation, size=10, color=MUTED, space_after=12, align=WD_ALIGN_PARAGRAPH.CENTER)


def add_wide(doc, path: Path, caption: str, explanation: str, width=5.9):
    add_figure(doc, path, caption, explanation, width=width)


def add_table(doc, headers, rows):
    table = doc.add_table(rows=1 + len(rows), cols=len(headers))
    table.style = "Table Grid"
    for i, h in enumerate(headers):
        cell = table.rows[0].cells[i]
        cell.text = ""
        p = cell.paragraphs[0]
        run = p.add_run(h)
        set_run(run, size=10, bold=True, color=MUTED)
        shade(p, "F8FAFC")
    for r_i, row in enumerate(rows):
        for c_i, val in enumerate(row):
            cell = table.rows[r_i + 1].cells[c_i]
            cell.text = ""
            p = cell.paragraphs[0]
            run = p.add_run(val)
            set_run(run, size=10, bold=(c_i == 0), color=INK)
    doc.add_paragraph()


def part_banner(doc, title: str, subtitle: str, fill="0F766E"):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(8)
    p.paragraph_format.space_after = Pt(4)
    shade(p, fill)
    run = p.add_run(f"  {title}")
    set_run(run, size=16, bold=True, color=WHITE)
    add_para(doc, subtitle, size=11, color=MUTED, space_after=12)


def build():
    doc = Document()
    section = doc.sections[0]
    section.top_margin = Inches(0.7)
    section.bottom_margin = Inches(0.7)
    section.left_margin = Inches(0.75)
    section.right_margin = Inches(0.75)

    # ----- COVER -----
    cover = ROOT / "WashQueue-User-Guide-Cover.png"
    if cover.exists():
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.add_run().add_picture(str(cover), width=Inches(6.2))
    else:
        add_para(doc, "WashQueue", size=28, bold=True, color=TEAL, align=WD_ALIGN_PARAGRAPH.CENTER)
        add_para(doc, "Complete User Guide", size=20, bold=True, color=INK, align=WD_ALIGN_PARAGRAPH.CENTER)

    add_para(doc, "USER GUIDE  ·  OWNER GUIDE  ·  ADMIN GUIDE", size=12, bold=True, color=TEAL, align=WD_ALIGN_PARAGRAPH.CENTER)
    add_para(
        doc,
        "Step-by-step instructions with real screenshots from washqueue.online and washqueue-admin.online",
        size=11,
        color=MUTED,
        align=WD_ALIGN_PARAGRAPH.CENTER,
    )
    add_para(doc, "Negros Occidental  ·  Capstone Project", size=10, color=MUTED, align=WD_ALIGN_PARAGRAPH.CENTER, space_after=18)
    doc.add_page_break()

    # ----- HOW TO USE -----
    add_h1(doc, "1. How to use this paper")
    add_para(
        doc,
        "This document is the complete WashQueue operations guide. It is divided into three labeled guides so each role only follows the screens that belong to them.",
    )
    add_table(
        doc,
        ["Guide", "Who it is for", "App / site"],
        [
            ["USER GUIDE", "Customers who find a shop and book a wash", "washqueue.online (app or website)"],
            ["OWNER GUIDE", "Shop owners who register and run the queue", "washqueue.online (sign in as Shop owner)"],
            ["ADMIN GUIDE", "Administrators who approve shops and manage the network", "washqueue-admin.online"],
        ],
    )
    add_para(
        doc,
        "Every picture has a figure number. Read the short explanation under the picture before you move on. Numbered steps match what you do on the screen.",
    )
    add_note(
        doc,
        "Customers and owners share washqueue.online. Administrators use the separate site washqueue-admin.online.",
    )

    add_h2(doc, "Open WashQueue (shared start)")
    add_steps(
        doc,
        [
            "Open https://washqueue.online on a phone or computer. On Android you can also install the app.",
            "Tap Get started to create an account or sign in.",
            "Tap Continue as guest to look at the map only. Booking, points, and profile ask you to sign in.",
            "Tap Download Android app to save WashQueue on your phone.",
        ],
    )
    add_figure(
        doc,
        IMG / "01-welcome.png",
        "Figure 1. Welcome screen",
        "Get started opens an account. Continue as guest opens the map. Download Android app installs the phone app.",
    )
    add_figure(
        doc,
        IMG / "02-choose-role.png",
        "Figure 2. Choose a role",
        "Consumer = User Guide (customer). Business owner = Owner Guide.",
    )
    add_figure(
        doc,
        IMG / "17-signin-labeled.png",
        "Figure 3. Sign in (Customer or Shop owner)",
        "1 Customer · 2 Shop owner · 3 Sign in · 4 Google · 5 Forgot password. Pick the role you registered.",
        width=3.5,
    )

    doc.add_page_break()

    # =========================
    # USER GUIDE
    # =========================
    part_banner(
        doc,
        "USER GUIDE (CUSTOMER)",
        "Step-by-step: find a shop, book a bay, redeem points, track the live queue, and open Benefits.",
    )

    add_h1(doc, "U1. Create a customer account")
    add_steps(
        doc,
        [
            "On Welcome, tap Get started.",
            "Choose Consumer, then Sign up as customer.",
            "Enter email and password (8+ characters, 1 uppercase, 1 number), or use Google.",
            "Finish your profile with first name, second name, and Philippine mobile number.",
        ],
    )
    add_figure(doc, IMG / "04-create-account.png", "Figure U1. Create account", "Email, password, or Google sign-up for a customer.")
    add_figure(doc, IMG / "05-forgot-password.png", "Figure U2. Reset password", "Forgot password sends a reset link to your email.")

    add_h1(doc, "U2. Find a shop on the map")
    add_para(doc, "After sign-in as Customer, Explore is your home screen. Approved car washes appear as pins.")
    add_steps(
        doc,
        [
            "Open the bell for announcements.",
            "Search by shop name or service.",
            "Filter with All, Open now, New, Saved, or a service chip.",
            "Use map layers for car washes, public restrooms, and peso vendo.",
            "Tap a shop pin (or a search result) to open the shop card.",
            "Bottom bar: Explore, Bookings, Points, Profile.",
        ],
    )
    add_figure(doc, IMG / "10-map-labeled.png", "Figure U3. Explore map", "1 Announcements · 2 Search · 3 Filters · 4 Layers · 5 Shop pin · 6 My location · 7 Menu.", width=3.6)
    add_figure(doc, IMG / "12-filters-labeled.png", "Figure U4. Filters", "Open now and service chips narrow the map pins.", width=3.6)
    add_figure(doc, IMG / "13-layers-labeled.png", "Figure U5. Map layers", "Turn car washes, restrooms, and peso vendo on or off.", width=3.6)

    add_h1(doc, "U3. How to book a wash (step by step)")
    add_para(doc, "You must be signed in as a Customer. Guests who tap Book Now are asked to sign in first.")

    add_h2(doc, "Step 1 - Open a shop that accepts bookings")
    add_steps(
        doc,
        [
            "Tap a shop pin or search result.",
            "Confirm the shop shows Open now (not Closed or Busy).",
            "Read Queue and Available Services.",
            "Tap Book Now.",
        ],
    )
    add_figure(
        doc,
        IMG / "40-customer-shop-book-now.png",
        "Figure U6. Shop card with Book Now",
        "Real shop sheet: Open now, Featured, Queue, services, Navigate, and Book Now.",
    )

    add_h2(doc, "Step 2 - Choose service, date, and time")
    add_steps(
        doc,
        [
            "Select Service - each option shows price and reward points.",
            "Select Date - tap the calendar card to change the day.",
            "Available Slots - tap an hour. Each slot shows how many bays are free. The selected slot turns teal.",
        ],
    )
    add_figure(
        doc,
        IMG / "41-customer-book-service-slots.png",
        "Figure U7. Booking form - service, date, slots",
        "Book at [shop]: Select Service, Select Date, and Available Slots with bay-free counts.",
    )

    add_h2(doc, "Step 3 - Choose bay and enter vehicle info")
    add_steps(
        doc,
        [
            "Choose Bay - tap an available bay (example: Bay 1).",
            "Fill Vehicle Info (REQUIRED): Model, Color, Type, Plate No.",
            "Read Important Notes (arrive early; shop must confirm; cancel from Bookings).",
        ],
    )
    add_figure(
        doc,
        IMG / "41b-customer-book-slot-bay.png",
        "Figure U8. Selected slot, bay, and vehicle fields",
        "After a slot is selected, Choose Bay and Vehicle Info appear.",
    )
    add_figure(
        doc,
        IMG / "42-customer-book-vehicle.png",
        "Figure U9. Vehicle Info and notes",
        "Until vehicle fields are filled, the button says Add Vehicle Info to Continue.",
    )

    add_h2(doc, "Step 4 - Redeem shop loyalty points (optional)")
    add_para(
        doc,
        "This is the points system during booking. Points stay with the shop that served you. You can only redeem them at that same shop, and only if the shop allows it.",
    )
    add_steps(
        doc,
        [
            "On the booking form, find SHOP LOYALTY POINTS under the service.",
            "The card shows how many points you have at this shop.",
            "Turn the switch on if you have enough points (shops set their own minimum).",
            "Slide to choose how many points to redeem. 10 points = 1% off, up to 100 points = 10%.",
            "The discount is deducted when the wash is completed, not when you tap Confirm.",
        ],
    )
    add_figure(
        doc,
        IMG / "68-customer-redeem.png",
        "Figure U11. Loyalty points on the booking form",
        "SHOP LOYALTY POINTS shows your balance at this shop (example: 120 pts at BS7 CARWASH).",
    )
    add_figure(
        doc,
        IMG / "68b-customer-redeem-on.png",
        "Figure U12. Redeem switch on",
        "Turn the switch on, slide points, and read Discount / You save. Only points from this shop can be used.",
    )

    add_h2(doc, "Step 5 - Confirm Appointment")
    add_steps(
        doc,
        [
            "When all vehicle fields are filled, the button becomes Confirm Appointment.",
            "Tap Confirm Appointment to send the request.",
            "Status stays pending until the shop accepts. Track it under Bookings.",
        ],
    )
    add_figure(
        doc,
        IMG / "43-customer-book-confirm.png",
        "Figure U13. Confirm Appointment",
        "Filled vehicle details with the teal Confirm Appointment button.",
    )
    add_note(
        doc,
        "Arrive about 5 minutes early. Cancel or reschedule from Bookings while the booking is still booked or confirmed.",
    )

    add_h1(doc, "U4. Track your place in the queue")
    add_para(
        doc,
        "After the shop confirms and you are checked in, WashQueue shows your live place in line. This is the customer queue guide.",
    )
    add_steps(
        doc,
        [
            "Open the Bookings tab (labeled Timeline).",
            "Your confirmed appointment shows service, time, vehicle, and You are #N in line.",
            "Use Reschedule or Cancel while the booking is still allowed.",
            "Open Profile to see Live Queue Active with the same position and shop name.",
            "Status updates as the owner moves you: waiting, arrived / your turn, in wash, then drying.",
        ],
    )
    add_figure(
        doc,
        IMG / "63-customer-queue-bookings.png",
        "Figure U14. Bookings Timeline - queue position",
        "Confirmed booking with You are #1 in line, plus Reschedule and Cancel.",
    )
    add_figure(
        doc,
        IMG / "65-customer-live-queue.png",
        "Figure U15. Profile - Live Queue Active",
        "Live Queue Active: You are currently #1 in line at the shop. Washes and points totals sit below.",
    )

    add_h1(doc, "U5. Points system (Benefits tab)")
    add_para(
        doc,
        "The Points tab is titled Benefits. It is the full loyalty wallet. Points are earned when a wash is completed, not when you book.",
    )
    add_steps(
        doc,
        [
            "Open Points on the bottom bar.",
            "Read Total balance. This is the sum of all shop wallets.",
            "Points by shop lists each car wash separately. You redeem only at the shop that granted those points.",
            "How to redeem: 1 Complete a wash. 2 Points stay with the shop. 3 Apply when you book.",
            "Activity lists earned and redeemed transactions. Recent receipts appear when a wash is finished.",
        ],
    )
    add_figure(
        doc,
        IMG / "60-customer-points.png",
        "Figure U16. Benefits - points by shop",
        "Total balance, Points by shop, Earned / Redeemed / Washes, and How to redeem.",
    )
    add_figure(
        doc,
        IMG / "61-customer-points-how.png",
        "Figure U17. Benefits - activity",
        "How to redeem plus Activity (points earned per shop and date).",
    )
    add_note(
        doc,
        "You cannot move Tesoro points to BS7, or the other way around. Guests who open Points are asked to sign in first.",
    )

    add_h1(doc, "U6. Profile")
    add_steps(
        doc,
        [
            "Open Profile for your name, washes, and points summary.",
            "If you are in line, Live Queue Active appears at the top.",
            "Account Details holds name and phone. Sign out is at the bottom.",
        ],
    )
    add_figure(
        doc,
        IMG / "65-customer-live-queue.png",
        "Figure U18. Profile tab",
        "Name, Live Queue Active (when in line), washes, points, and account settings.",
    )

    doc.add_page_break()

    # =========================
    # OWNER GUIDE
    # =========================
    part_banner(
        doc,
        "OWNER GUIDE (SHOP OWNER)",
        "Step-by-step: register the shop, wait for approval, run the dashboard, live queue (On Site to Service Complete), and booking requests.",
        fill="0E7490",
    )

    add_h1(doc, "O1. Sign in as Shop owner")
    add_steps(
        doc,
        [
            "Open washqueue.online and tap Get started (or Sign in).",
            "Choose Shop owner (not Customer).",
            "Enter the owner email and password, then tap Sign in.",
            "A new owner without an approved shop is sent to Shop Registration.",
        ],
    )
    add_figure(
        doc,
        IMG / "55-owner-signin.png",
        "Figure O1. Owner sign-in",
        "Sign in with the Shop owner role selected.",
    )

    add_h1(doc, "O2. Register your shop (step by step)")
    add_steps(
        doc,
        [
            "Enter Shop Name, Shop Address, and Phone Number (+63).",
            "Set Latitude and Longitude, or tap Use my current location. The pin must be inside Bacolod City or the Negros Occidental 3rd District.",
            "Upload a shop photo (optional but recommended).",
            "Upload business permit, ID front, and ID back (required for approval).",
            "Submit the registration.",
        ],
    )
    add_figure(
        doc,
        IMG / "53-owner-register.png",
        "Figure O2. Shop Registration",
        "Real registration form: basic information, coordinates, service-area note, and shop photo upload.",
    )

    add_h1(doc, "O3. Wait for admin approval")
    add_steps(
        doc,
        [
            "After submit, status shows Pending / Awaiting Approval.",
            "Tap Check Approval Status to refresh.",
            "When an administrator approves the shop, the owner dashboard unlocks.",
            "If rejected, read the notes, fix the flagged fields, and resubmit.",
        ],
    )
    add_figure(
        doc,
        IMG / "54-owner-pending.png",
        "Figure O3. Awaiting Approval",
        "Pending badge and Check Approval Status after the shop is submitted.",
    )

    add_h1(doc, "O4. Owner dashboard (step by step)")
    add_para(doc, "After approval, Dashboard is the owner home screen.")
    add_steps(
        doc,
        [
            "Read Today's Overview (date and shop name).",
            "Set shop status to Open, Busy, or Closed. Only Open shops accept new customer bookings during operating hours.",
            "Check Active Queue, revenue, points earned, and Pending Requests.",
            "Use Manage Workforce to open staff tools when needed.",
            "Bottom menu: Dashboard, Queue, Bookings, Staff, Shop, Settings.",
        ],
    )
    add_figure(
        doc,
        IMG / "50-owner-dashboard.png",
        "Figure O4. Owner Dashboard",
        "Shop is OPEN with Open / Busy / Closed controls, queue and booking counters, and Manage Workforce.",
    )

    add_h1(doc, "O5. Run the live queue (step by step)")
    add_para(
        doc,
        "Queue is where the owner moves every car: booked customers who checked in, and walk-ins. This is the owner queue guide.",
    )
    add_steps(
        doc,
        [
            "Open the Queue tab.",
            "Read Quick Stats: Waiting, Called, In Wash, Drying.",
            "Check Washing Bays (free vs busy) and Live Queue (how many on queue).",
            "Each card shows position, bay, phone, appointment or walk-in, plate, and service.",
            "Tap ON SITE when the customer has arrived. Then In Service, Drying & Detailing, and Service Complete.",
            "Use Details for the full card. Use TRACK LIVE LOCATION for booked customers (not walk-ins).",
            "Tap + Walk-in to add a customer who arrived without a booking.",
        ],
    )
    add_figure(
        doc,
        IMG / "70-owner-queue-live.png",
        "Figure O5. Live Queue with cars in line",
        "2 waiting. POS #1 is a booked appointment (ON SITE). POS #2 is a walk-in. + Walk-in sits on the right.",
    )
    add_figure(
        doc,
        IMG / "71-owner-walkin.png",
        "Figure O6. Add Walk-in Customer",
        "Enter name, contact, service, plate, vehicle type, notes, then Add to Queue.",
    )
    add_table(
        doc,
        ["Queue button", "What it means"],
        [
            ["ON SITE", "Customer has arrived. Moves Waiting to Called."],
            ["In Service", "Wash has started. Moves to In Wash."],
            ["Drying & Detailing", "Wash is done; finishing work."],
            ["Service Complete", "Done. Points are granted here if the shop awards them."],
            ["+ Walk-in", "Add a customer who did not book ahead."],
        ],
    )

    add_h1(doc, "O6. Accept or decline bookings (step by step)")
    add_steps(
        doc,
        [
            "Open the Bookings tab.",
            "Use Today, Upcoming, or History.",
            "Open a pending request and Accept if you can serve that slot.",
            "Decline if you cannot - the customer sees the update in their Bookings tab.",
            "After check-in, the card shows In Queue with the live position.",
        ],
    )
    add_figure(
        doc,
        IMG / "73-owner-bookings-inqueue.png",
        "Figure O7. Owner Bookings - in queue",
        "Today list with a confirmed customer and In Queue #1 after check-in.",
    )
    add_figure(
        doc,
        IMG / "52-owner-bookings.png",
        "Figure O8. Owner Bookings tabs",
        "Today / Upcoming / History. New appointment requests appear here for accept or decline.",
    )
    add_note(
        doc,
        "Busy and Closed stop new Book Now actions on the customer map. Keep hours accurate under Shop / Hours.",
    )

    doc.add_page_break()

    # =========================
    # ADMIN GUIDE
    # =========================
    part_banner(
        doc,
        "ADMIN GUIDE (ADMINISTRATOR)",
        "Step-by-step: sign in to the admin site, approve shops (view documents, accept / return / reject), manage the network, announcements, maintenance, and logs.",
        fill="1E3A5F",
    )

    add_h1(doc, "A1. Sign in to the admin site")
    add_steps(
        doc,
        [
            "Open https://washqueue-admin.online (not the customer app).",
            "Enter the admin email and password, then tap Sign in.",
            "Use Forgot password if you need a reset link.",
            "Confirm API online at the bottom of the sign-in page.",
        ],
    )
    add_wide(doc, IMG / "07-admin-sign-in.png", "Figure A1. Admin sign-in", "Administrator-only sign-in page.")
    add_wide(doc, IMG / "32-admin-forgot-password.png", "Figure A2. Admin password recovery", "Reset link for admin accounts only.")

    add_h1(doc, "A2. Admin menu overview")
    add_table(
        doc,
        ["Menu", "What you do"],
        [
            ["Overview", "Counts for shops, accounts, approval queue, activity, bookings."],
            ["Facilities", "Map of car washes, restrooms, and peso vendo."],
            ["Announcements", "Send messages to app users."],
            ["Carwash Shops", "Pending Queue + Decision History for approvals."],
            ["Platform Users", "Look up customers, owners, admins."],
            ["Add-on Map Layers", "Add restrooms and peso vendo for the customer map."],
            ["Settings", "Admin account settings."],
            ["Maintenance", "Pause customer and owner apps."],
            ["Activity Logs", "Booking logs and system logs."],
        ],
    )

    add_h1(doc, "A3. Overview")
    add_para(doc, "After sign-in, read Overview first. If shops waiting for approval is not zero, open Carwash Shops next.")
    add_wide(doc, IMG / "20-admin-overview.png", "Figure A3. Overview", "Dashboard counters and recent activity.")

    add_h1(doc, "A4. Facilities map")
    add_steps(doc, ["Open Facilities.", "Filter by All, Carwash, Restrooms, or Vendo.", "Click a pin or list row to focus that place."])
    add_wide(doc, IMG / "21-admin-facilities.png", "Figure A4. Facilities", "Network map across Negros Occidental.")

    add_h1(doc, "A5. Announcements")
    add_steps(doc, ["Write a title and message (or pick a preset).", "Choose who should see it.", "Send. Past announcements stay on the page."])
    add_wide(doc, IMG / "22-admin-announcements.png", "Figure A5. Announcements", "Compose and send in-app announcements.")

    add_h1(doc, "A6. Approve a car wash shop (the process)")
    add_para(
        doc,
        "This is the administrator approval process. Each screenshot is one step. Do not approve until permit and ID photos are clear and the pin is inside Bacolod City or the Negros Occidental 3rd District.",
    )
    add_h2(doc, "Step 1 - Open the pending queue")
    add_steps(
        doc,
        [
            "Open Carwash Shops.",
            "Stay on Pending Queue.",
            "Read the counters (pending shops, approved today, rejected total, live on map).",
            "Open the shop card: owner name, contact, location, documents uploaded, and Inside / Outside service area.",
        ],
    )
    add_wide(
        doc,
        IMG / "80-admin-pending-process.png",
        "Figure A6. Pending Queue with a shop to review",
        "Shop card with VIEW, ACCEPT, RETURN, and REJECT. Check Inside service area and 4/4 documents.",
    )

    add_h2(doc, "Step 2 - View owner, shop, and documents")
    add_steps(
        doc,
        [
            "Tap VIEW.",
            "Read owner name, email, and contact.",
            "Read shop name, address, map pin, and service area.",
            "Open Shop photo, Permit, National ID (front), and National ID (back).",
        ],
    )
    add_wide(
        doc,
        IMG / "81-admin-review-details.png",
        "Figure A7. Application Review",
        "Owner + shop details and verification documents, with Accept / Return / Reject at the bottom.",
    )

    add_h2(doc, "Step 3 - Accept, return, or reject")
    add_steps(
        doc,
        [
            "ACCEPT opens Approve Application. Confirm to put the shop on the map and unlock the owner dashboard.",
            "RETURN sends the application back. Tick the fields to fix. The owner can resubmit.",
            "REJECT is final. Tick the reasons and add a note. The owner cannot resubmit this application.",
            "Cancel if you are not ready to decide.",
        ],
    )
    add_wide(
        doc,
        IMG / "82-admin-approve-dialog.png",
        "Figure A8. Approve Application",
        "Confirm shop and owner. Approve Shop cannot be undone from this screen.",
    )
    add_wide(
        doc,
        IMG / "84-admin-return-dialog.png",
        "Figure A9. Return Application",
        "Not a final rejection. Tick what to fix, then Return to Owner.",
    )
    add_wide(
        doc,
        IMG / "83-admin-reject-dialog.png",
        "Figure A10. Reject Application",
        "Final. Tick reasons, optional note, then Reject Application.",
    )

    add_h2(doc, "Step 4 - Decision History")
    add_steps(
        doc,
        [
            "Open Decision History.",
            "Filter by approved / rejected, shop name, or date.",
            "Expand Detail to see notes and the submitted documents.",
        ],
    )
    add_wide(
        doc,
        IMG / "85-admin-history.png",
        "Figure A11. Decision History",
        "Approved and rejected shops with who decided and when.",
    )
    add_wide(
        doc,
        IMG / "86-admin-history-detail.png",
        "Figure A12. History detail with documents",
        "Decision context, admin notes, shop photo, permit, and both sides of the ID.",
    )
    add_note(doc, "Approve only when permit and ID photos are clear. Returned owners can fix and resubmit. Rejected applications cannot.")

    add_h1(doc, "A7. Platform users")
    add_steps(doc, ["Open Platform Users.", "Filter by customer, owner, or admin.", "Open Details, or Deactivate to stop sign-in without deleting history."])
    add_wide(doc, IMG / "25-admin-users.png", "Figure A13. Platform users", "Account list with roles and active status.")

    add_h1(doc, "A8. Add-on map layers")
    add_steps(doc, ["Open Add-on Map Layers.", "Add a public restroom or peso vendo with photo and coordinates.", "Confirm the pin on Facilities."])
    add_wide(doc, IMG / "26-admin-restrooms.png", "Figure A14. Public restrooms", "Restroom cards on the customer map layers.")
    add_wide(doc, IMG / "27-admin-vendo.png", "Figure A15. Peso vendo", "Vendo machine cards for the customer map.")

    add_h1(doc, "A9. Settings")
    add_wide(doc, IMG / "28-admin-settings.png", "Figure A16. Admin settings", "Display name, password, and session controls.")

    add_h1(doc, "A10. Maintenance mode")
    add_steps(
        doc,
        [
            "Open Maintenance only when customer and owner apps should pause.",
            "Write the message users will see.",
            "Commit / enable maintenance.",
            "Turn maintenance off when the update is finished. The admin site stays open.",
        ],
    )
    add_wide(doc, IMG / "29-admin-maintenance.png", "Figure A17. Maintenance", "Status, message, and preview of what customers see.")

    add_h1(doc, "A11. Activity logs")
    add_steps(doc, ["Open Activity Logs.", "Bookings lists appointments and status.", "System lists sign-ins, approvals, and admin actions.", "Use Export CSV when needed."])
    add_wide(doc, IMG / "30-admin-booking-logs.png", "Figure A18. Booking logs", "Appointment activity with filters and export.")
    add_wide(doc, IMG / "31-admin-system-logs.png", "Figure A19. System logs", "Sign-ins, decisions, and severity levels.")

    doc.add_page_break()

    # =========================
    # QUICK REFERENCE
    # =========================
    add_h1(doc, "2. Quick reference (all roles)")
    add_table(
        doc,
        ["I want to...", "Guide", "Do this"],
        [
            ["Book a wash", "USER", "Sign in as Customer -> shop pin -> Book Now -> service -> (optional) redeem points -> slot -> bay -> vehicle -> Confirm Appointment"],
            ["See my place in line", "USER", "Bookings Timeline (You are #N in line) or Profile -> Live Queue Active"],
            ["Check loyalty points", "USER", "Points (Benefits) tab, or redeem on the booking form at that shop"],
            ["Change a booking", "USER", "Bookings -> Cancel or Reschedule"],
            ["Register my shop", "OWNER", "Sign in as Shop owner -> Shop Registration -> submit documents -> wait for approval"],
            ["Serve the next car", "OWNER", "Queue -> ON SITE -> In Service -> Drying -> Service Complete / or + Walk-in"],
            ["Answer a booking request", "OWNER", "Bookings -> Today/Upcoming -> Accept or Decline"],
            ["Approve a shop", "ADMIN", "Carwash Shops -> Pending Queue -> VIEW documents -> Accept, Return, or Reject"],
            ["Pause the app", "ADMIN", "Maintenance -> enable, then disable when done"],
            ["Send an announcement", "ADMIN", "Announcements -> write -> Send"],
        ],
    )
    add_para(
        doc,
        "Screenshots in this paper were taken from the live customer/owner app at washqueue.online and the live administrator site at washqueue-admin.online.",
        size=10,
        color=MUTED,
    )

    try:
        doc.save(OUT)
        print(f"Wrote {OUT}")
    except PermissionError:
        alt = ROOT / "WashQueue-User-Guide-FINAL.docx"
        doc.save(alt)
        print(f"Original locked, wrote {alt}")


if __name__ == "__main__":
    build()
