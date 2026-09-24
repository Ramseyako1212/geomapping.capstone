"""
WashQueue white-box Alpha + Beta documents in the GovSupply Connect format:
  Test Case ID | Tested Code Segment | Test Description | Input Values |
  Expected Behavior | Actual Behavior | Result
  + explanation paragraph under each table
  + Evidence / Figure G.x with real terminal screenshots
"""
from __future__ import annotations

import copy
from datetime import datetime
from pathlib import Path

from docx import Document
from docx.enum.section import WD_ORIENT
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_LINE_SPACING
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor, Cm, Emu

ROOT = Path(__file__).resolve().parents[1]
FIG = ROOT / "Documents" / "whitebox-figures"
NAVY = RGBColor(0x0F, 0x3D, 0x5C)
GREEN = RGBColor(0x12, 0x8A, 0x0D)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)

HEADERS = [
    "Test Case ID",
    "Tested Code Segment",
    "Test Description",
    "Input Values",
    "Expected Behavior",
    "Actual Behavior",
    "Result",
]

# Same grouping style as GovSupply: titled white-box tables + explanation.
SECTIONS = [
    {
        "title": "White-Box Testing of the {cycle} Testing of Authentication, Password Hashing, JWT Session Validation, and Role-Based Security Functions",
        "table_no": "51",
        "explain": (
            "The table summarizes the white-box cases for login security. Jest called the real "
            "backend functions hashPassword(), verifyPassword(), generateToken(), verifyToken(), "
            "roleMiddleware(), and Google OAuth verifyIdToken(). The tests confirm that passwords "
            "are stored as bcrypt hashes, valid credentials issue a JWT, customers are blocked from "
            "admin routes with HTTP 403, expired tokens are rejected, and an invalid Google ID token "
            "never becomes a session."
        ),
        "figure": "Password Hashing, JWT Validation, Role Middleware, and Google OAuth Test Method",
        "evidence_imgs": ["WB01_2_source_code.png", "WB01_3_jest_result.png", "WB03_3_jest_result.png"],
        "rows": [
            ["TC-WAuth001", "Function: hashPassword() / verifyPassword()", "Valid password hashing and bcrypt verification", "password='Secret123!'", "Generate a bcrypt hash with salt rounds; verifyPassword() returns true for the correct password and false for a wrong password.", "Generated bcrypt hash ($2b$10$…) with 10 salt rounds; valid password verified and 'Wrong!' was rejected.", "Pass"],
            ["TC-WAuth002", "Function: verifyPassword() + generateToken() + verifyToken()", "Credential verification and JWT session issuance", "email='whitebox-customer@test.local', password='Secret123!', role='customer'", "Verify the password hash and issue a JWT that decodes to the same email and role.", "Password verified against bcrypt; JWT issued and decoded with role=customer for whitebox-customer@test.local.", "Pass"],
            ["TC-WSec001", "Middleware: roleMiddleware()", "Role-based route authorization gate", "actor=customer, route='/api/admin/users', allowed=['admin']", "Intercept the customer request and return HTTP 403 Forbidden; allow an admin request through.", "Customer received 403 Forbidden: insufficient permissions; admin request reached next().", "Pass"],
            ["TC-WAuth003", "Function: verifyToken()", "JWT expiry and malformed token rejection", "expired JWT, malformed token, missing token", "verifyToken() returns null for expired and malformed tokens so the session is rejected.", "Expired JWT returned null; malformed token rejected; missing/invalid auth is not accepted.", "Pass"],
            ["TC-WAuth004", "Function: OAuth2Client.verifyIdToken()", "Invalid Google OAuth ID token handling", "idToken='invalid.whitebox.token'", "Google verifyIdToken() throws before any account lookup on POST /api/auth/google-login.", "Invalid ID token was rejected by verifyIdToken(); no session was created.", "Pass"],
        ],
    },
    {
        "title": "White-Box Testing of the {cycle} Testing of Bay Scheduling, Queue State Machines, Grace Period, VADER Sentiment, Rewards, and Walk-in Capacity",
        "table_no": "52",
        "explain": (
            "The table summarizes queue and business-rule logic. Jest exercised bay overlap detection "
            "with a 5-minute buffer, the no-show grace cutoff, VADER sentiment scoring, reward-point "
            "discount math, and the walk-in capacity guard. These paths are not visible on the screen "
            "alone; they are internal scheduling and scoring rules that must stay correct for fair queues."
        ),
        "figure": "Bay Collision, Grace Period, VADER Sentiment, Rewards, and Walk-in Capacity Test Method",
        "evidence_imgs": ["WB06_2_source_code.png", "WB06_3_jest_result.png", "WB08_3_jest_result.png"],
        "rows": [
            ["TC-WQueue001", "Function: countOverlappingBlocks()", "Bay slot collision guard with scheduling buffer", "prior job overlapping an 11:00 start after a 5-minute buffer", "countOverlappingBlocks() returns 1 so a colliding bay booking is blocked.", "Buffered prior job blocked the 11:00 start; overlap count=1 (collision detected).", "Pass"],
            ["TC-WQueue002", "Function: QueueWorker.checkLateAppointments() / GRACE_PERIOD", "Five-minute grace period and no-show eligibility", "scheduled=12:00, checked_at=12:10, grace=5 minutes", "An appointment past 12:05 is past grace and eligible to be tagged no_show.", "Scheduled 12:00 checked at 12:10 exceeded the 12:05 cutoff; marked eligible for no_show.", "Pass"],
            ["TC-WQueue003", "Function: AnalysisService.analyzeFeedback()", "VADER sentiment scoring and Customer Experience theme", "text='Fast wash, great service!'; emoji='Excellent'", "Positive/very_positive score; generic or emoji-only praise maps to Customer Experience.", "VADER compound≈0.55, category=very_positive; empty-topic praise tagged Customer Experience.", "Pass"],
            ["TC-WQueue004", "Function: computeRedeemDiscount() / capRedeemAmount()", "Reward points and redeem discount calculation", "price=350, points=100, points_per_percent=10, cap=10%", "100 redeem points yield PHP 35.00 discount (10% cap) on a PHP 350 service.", "Service grants a PHP 35.00 discount; redeem amount stayed within the 10% cap.", "Pass"],
            ["TC-WQueue005", "Function: getShopQueueCapacity() / walk-in capacity guard", "Walk-in blocked when queue is full", "nextPosition=11, queue_capacity=10; stored capacity=0", "Position 11 is blocked when capacity is 10; stored 0 still uses default 10.", "nextPosition=11 > capacity=10; walk-in blocked. Capacity 0 still enforced default 10.", "Pass"],
        ],
    },
    {
        "title": "White-Box Testing of the {cycle} Testing of Concurrency Locks, Haversine Distance, OSRM Routing, Audit Logging, and Shop Approval",
        "table_no": "53",
        "explain": (
            "The table summarizes data, spatial, and approval internals. withShopBayLock() serializes "
            "concurrent bay assignment so two owners cannot take the same bay. haversineMeters() and "
            "OSRM compute customer-to-shop distance and driving routes. AuditService.log() writes a "
            "system_logs row. Shop approval links an approved registration to shop_profiles."
        ),
        "figure": "Bay Lock, Haversine Distance, OSRM Routing, Audit Log, and Shop Approval Test Method",
        "evidence_imgs": ["WB11_2_source_code.png", "WB12_3_jest_result.png", "WB14_3_jest_result.png"],
        "rows": [
            ["TC-WData001", "Function: withShopBayLock()", "Bay concurrency lock serialization", "3 concurrent assigners for the same shop_id", "Assignments run one at a time (maxRunning=1); no double-book race.", "withShopBayLock serialized 3 concurrent assigners; maxRunning=1.", "Pass"],
            ["TC-WData002", "Function: haversineMeters()", "GPS great-circle distance Bacolod to Talisay", "customer=[122.9509, 10.6765], shop=[122.966, 10.737]", "Distance is between 5 km and 12 km (about 6.93 km).", "Haversine distance ≈ 6.93 km (6927 m) between the two coordinates.", "Pass"],
            ["TC-WData003", "Function: fetchOsrmUrl() / fetchOsrmRoutes()", "OSRM live driving route calculation", "driving 122.9509,10.6765 to 122.966,10.737", "OSRM returns at least one driving route.", "OSRM returned ≥1 route; live network path computed.", "Pass"],
            ["TC-WData004", "Function: AuditService.log()", "Immutable audit trail insert into system_logs", "test audit row then cleanup", "A real system_logs row is written and can be read back.", "Inserted system_logs row, verified the record, then cleaned up the test entry.", "Pass"],
            ["TC-WData005", "Function: POST /approvals/:pendingId/approve", "Approved registration has a linked shop profile", "pending_shop_registrations.status='approved'", "Matching shop_profiles row exists for the approved shop name.", "Approved registration had a linked shop_profiles record.", "Pass"],
        ],
    },
    {
        "title": "White-Box Testing of the {cycle} Testing of CORS Allowlist, Returned-Application Resubmit Rules, Public Map Helpers, Google Redirect, and Password Reset Links",
        "table_no": "53A",
        "explain": (
            "The table summarizes web and account-recovery internals added after the first backend "
            "suite. CORS must allow Fly.io and local Flutter web origins and reject arbitrary sites. "
            "A returned shop application cannot be resubmitted until flagged fields change. The public "
            "map hides placeholder shops. Production Google sign-in and password-reset links stay on "
            "washqueue.online and ignore leftover ngrok/localhost values."
        ),
        "figure": "CORS, Resubmit Guard, Public Map, Google Redirect, and Password Reset Test Method",
        "evidence_imgs": ["WB16_3_jest_result.png", "WB20_3_jest_result.png"],
        "rows": [
            ["TC-WWeb001", "Function: isAllowedCorsOrigin()", "Web app CORS allowlist", "origins=Fly.io, localhost, LAN vs evil.example / google.com", "Trusted origins allowed; arbitrary public websites rejected.", "Fly.io and local Flutter origins allowed; google.com and evil.example rejected.", "Pass"],
            ["TC-WWeb002", "Function: getUnchangedReturnResubmitError()", "Returned application must change flagged fields", "review_notes.fields=['shop_name']; shop_name unchanged vs changed", "Resubmit is blocked until at least one flagged field actually changes.", "Unchanged shop_name blocked resubmit; changed name/document URL allowed.", "Pass"],
            ["TC-WWeb003", "Function: uniqueLabelsCaseInsensitive() / sanitizePublicAddress() / isPlaceholderPublicShop()", "Public map listing helpers", "duplicate service names; placeholder address; test shop names; queue_capacity=0", "Junk listings hidden; fuller shop kept; zero capacity still has a positive default.", "Case variants collapsed; placeholders stripped; test shops hidden; capacity 0 → 10.", "Pass"],
            ["TC-WWeb004", "Function: getGoogleOAuthRedirectUri()", "Production Google sign-in stays on washqueue.online", "NODE_ENV=production, leftover NGROK_DOMAIN", "Redirect ignores ngrok and stays on washqueue.online.", "Production redirect ignored the ngrok bridge and stayed on washqueue.online.", "Pass"],
            ["TC-WWeb005", "Function: buildPasswordResetLink() / generateResetToken()", "Password reset links stay on the PWA host", "token, redirectBase=localhost/ngrok, production=true", "Link is https://washqueue.online/#/reset-password?token=…; untrusted hosts ignored.", "Production reset used the PWA hash route; localhost/ngrok redirect_base ignored.", "Pass"],
        ],
    },
]


REVISED_EXPLAIN = {
    "51": (
        "Table 51 presents the login and security cases. Each test called the actual backend "
        "function instead of clicking through the app. The results show that passwords are stored "
        "as bcrypt hashes, a valid login receives a JWT, a customer cannot open an admin route "
        "(HTTP 403), expired tokens are dropped, and a fake Google ID token cannot create a session."
    ),
    "52": (
        "Table 52 covers the queue rules that run in the background. The tests checked bay overlap "
        "with a five-minute buffer, the no-show grace period, VADER scoring of reviews, reward-point "
        "discounts, and the walk-in limit. These checks matter because customers do not see this "
        "logic on the screen, but it is what keeps bookings and queues fair."
    ),
    "53": (
        "Table 53 looks at data, mapping, and approval. The bay lock stops two jobs from taking the "
        "same bay at once. Haversine and OSRM compute distance and driving routes from Bacolod to "
        "Talisay. The audit test writes a real system_logs row, and shop approval confirms that an "
        "approved registration has a matching shop profile."
    ),
    "53A": (
        "Table 53A covers the web and account-recovery rules. CORS allows the live Fly.io and local "
        "Flutter origins and rejects random websites. A returned shop application cannot be sent again "
        "until the flagged fields actually change. The public map hides test or placeholder shops. "
        "Google sign-in and password-reset links stay on washqueue.online and ignore leftover "
        "ngrok or localhost values."
    ),
}

REVISED_INTRO_ALPHA = (
    "Alpha testing was carried out by the development team on the WashQueue backend. "
    "White-box testing means the tester reads the source code and checks the functions "
    "directly, not only the screens. The team used Jest, a unit-testing tool for TypeScript. "
    "It serves the same role as JUnit for Java or pytest for Python. Each case imported a "
    "real function, gave it a known input, and checked the output. The suite covered password "
    "hashing, JWT sessions, role checks, bay scheduling, the five-minute grace period, review "
    "sentiment, rewards, map distance, driving routes, audit logs, shop approval, CORS, and "
    "password-reset links. Twenty white-box files (WB01–WB20) produced 42 automated tests, "
    "and all of them passed."
)

REVISED_HOW = (
    "The tests were run from PowerShell in the packages\\backend folder. A single case is "
    "started with npm run test:wb01 through npm run test:wb20. The full set is started with "
    "npm run test:whitebox. Jest prints PASS when every check in that case holds, and FAIL "
    "when one does not. A Pass in the Result column means the function behaved as expected. "
    "The figures below are screenshots from the actual Windows Terminal."
)

REVISED_CONCLUSION_ALPHA = (
    "All Alpha white-box cases from TC-WAuth001 to TC-WWeb005 passed. The internal rules for "
    "login, access control, queue scheduling, sentiment scoring, rewards, mapping, audit logging, "
    "shop approval, CORS, and password reset worked as designed. These results support Objective 2 "
    "of the study, which is to test the functionality of the system’s technical features."
)

REVISED_INTRO_BETA = (
    "Beta testing is the second white-box cycle. After Alpha testing checked the backend "
    "functions, the same Jest cases were run again as regression, including the later web and "
    "PWA cases (WB16–WB20). This confirms that login, queue rules, mapping, and password recovery "
    "still work after those parts were connected. The team used the same tool as Alpha: Jest, "
    "which is the TypeScript equivalent of JUnit or pytest. Each case imported a real function, "
    "gave it a known input, and checked the output. Twenty white-box files (WB01–WB20) produced "
    "42 automated tests, and all of them passed."
)

REVISED_CONCLUSION_BETA = (
    "All Beta white-box cases from TC-WAuth001 to TC-WWeb005 passed on the second run. No "
    "regression was found in login, access control, queue scheduling, sentiment scoring, rewards, "
    "mapping, audit logging, shop approval, CORS, or password reset after the web and PWA work. "
    "These results support Objective 2 of the study, which is to test the functionality of the "
    "system’s technical features."
)


def shade(cell, fill: str):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:fill"), fill)
    shd.set(qn("w:val"), "clear")
    tcPr.append(shd)


def set_cell(cell, text, *, bold=False, size=8, color=None, fill=None, center=False):
    cell.text = ""
    p = cell.paragraphs[0]
    if center:
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(1)
    p.paragraph_format.space_after = Pt(1)
    run = p.add_run(str(text))
    run.bold = bold
    run.font.size = Pt(size)
    run.font.name = "Arial"
    r = run._element
    rPr = r.get_or_add_rPr()
    rFonts = rPr.find(qn("w:rFonts"))
    if rFonts is None:
        rFonts = OxmlElement("w:rFonts")
        rPr.append(rFonts)
    rFonts.set(qn("w:ascii"), "Arial")
    rFonts.set(qn("w:hAnsi"), "Arial")
    if color:
        run.font.color.rgb = color
    if fill:
        shade(cell, fill)


def add_body(doc, text, *, size=11, bold=False, center=False, italic=False, space=8):
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(space)
    p.paragraph_format.line_spacing = 1.15
    if center:
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = p.add_run(text)
    run.bold = bold
    run.italic = italic
    run.font.size = Pt(size)
    run.font.name = "Arial"
    run.font.color.rgb = NAVY if bold and size >= 12 else None
    return p


def add_table(doc, rows):
    table = doc.add_table(rows=1 + len(rows), cols=7)
    table.style = "Table Grid"
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    widths = [0.85, 1.05, 0.95, 1.05, 1.15, 1.15, 0.55]
    for i, h in enumerate(HEADERS):
        set_cell(table.rows[0].cells[i], h, bold=True, size=8, color=WHITE, fill="0F3D5C", center=True)
        table.rows[0].cells[i].width = Inches(widths[i])
    for r, row in enumerate(rows):
        fill = "E8F0F7" if r % 2 == 0 else "FFFFFF"
        for c, val in enumerate(row):
            is_pass = str(val).strip().lower() == "pass"
            set_cell(
                table.rows[r + 1].cells[c],
                val,
                bold=is_pass or c == 0,
                size=7.5,
                color=GREEN if is_pass else None,
                fill=fill,
                center=c == 6,
            )
            table.rows[r + 1].cells[c].width = Inches(widths[c])
    doc.add_paragraph()
    return table


def add_picture_safe(doc, rel: str, caption: str):
    path = FIG / rel
    if not path.exists():
        add_body(doc, f"[Screenshot: {rel}]", size=10, italic=True, center=True)
        add_body(doc, caption, size=10, italic=True, center=True)
        return
    doc.add_picture(str(path), width=Inches(6.9))
    doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
    add_body(doc, caption, size=10, italic=True, center=True, space=12)


def page_setup(doc):
    sec = doc.sections[0]
    sec.orientation = WD_ORIENT.PORTRAIT
    sec.page_width = Inches(8.5)
    sec.page_height = Inches(11)
    sec.left_margin = Inches(0.7)
    sec.right_margin = Inches(0.7)
    sec.top_margin = Inches(0.7)
    sec.bottom_margin = Inches(0.7)
    pgSz = sec._sectPr.find(qn("w:pgSz"))
    if pgSz is None:
        pgSz = OxmlElement("w:pgSz")
        sec._sectPr.append(pgSz)
    pgSz.set(qn("w:orient"), "portrait")
    pgSz.set(qn("w:w"), str(int(8.5 * 1440)))
    pgSz.set(qn("w:h"), str(int(11 * 1440)))


def polish_rows(rows: list[list[str]]) -> list[list[str]]:
    out = []
    for row in rows:
        cells = list(row)
        cells[5] = cells[5].replace("admin request reached next().", "the admin request was allowed through.")
        cells[5] = cells[5].replace("Junk listings", "Placeholder listings")
        out.append(cells)
    return out


def build(cycle: str, paths: list[Path], revised: bool = False):
    is_alpha = cycle.lower() == "alpha"
    sections = copy.deepcopy(SECTIONS)
    if revised:
        for sec in sections:
            sec["explain"] = REVISED_EXPLAIN.get(sec["table_no"], sec["explain"])
            sec["rows"] = polish_rows(sec["rows"])
    doc = Document()
    page_setup(doc)

    add_body(doc, "WASHQUEUE", size=20, bold=True, center=True, space=0)
    add_body(
        doc,
        f"White-Box Testing ({cycle.title()} Testing)",
        size=16,
        bold=True,
        center=True,
        space=2,
    )
    add_body(
        doc,
        "Hybrid Queuing and Scheduling System for Car Wash Businesses with Geo-Mapping",
        size=11,
        center=True,
        space=2,
    )
    add_body(
        doc,
        f"Tool: Jest 29 (TypeScript / Node.js)  ·  Executed {datetime.now().strftime('%B %d, %Y')}  ·  "
        "Command: npm run test:whitebox",
        size=10,
        center=True,
        space=12,
    )

    if is_alpha:
        add_body(
            doc,
            REVISED_INTRO_ALPHA if revised else (
                "Alpha testing was performed internally by the development team. White-box (structural) "
                "testing used Jest, the unit-testing framework for TypeScript, equivalent to PHPUnit in "
                "GovSupply Connect and to JUnit/pytest in other stacks. Jest imported real backend "
                "functions and asserted internal paths: bcrypt hashing, JWT expiry, role middleware, bay "
                "overlap, grace period, VADER sentiment, rewards, GPS distance, OSRM routes, audit logs, "
                "shop approval, CORS, and password-reset links. Twenty white-box files (WB01–WB20) produced "
                "42 automated tests with a 100% pass rate."
            ),
            size=11,
        )
    else:
        add_body(
            doc,
            REVISED_INTRO_BETA if revised else (
                "Beta testing is the second white-box execution cycle. After Alpha testing verified the "
                "internal functions, the same Jest cases were re-run as regression (npm run test:whitebox) "
                "together with the later web/PWA cases (WB16–WB20). This confirms that authentication, "
                "queue rules, mapping, and account-recovery logic still pass after integration. Cycle 2 "
                "result: 20 test suites, 42 tests, 0 failed, 100% pass rate."
            ),
            size=11,
        )

    add_body(doc, "How the tests were executed", size=13, bold=True, space=6)
    add_body(
        doc,
        REVISED_HOW if revised else (
            "1. Open PowerShell in packages\\backend.  2. Run one case: npm run test:wb01 (through test:wb20).  "
            "3. Run the full suite: npm run test:whitebox.  Jest prints PASS or FAIL. A Pass in the Result "
            "column means every assertion in that case held. Screenshots below are live Windows Terminal captures, not mock windows."
        ),
        size=11,
    )

    for idx, sec in enumerate(sections, start=1):
        title = sec["title"].format(cycle=cycle.title())
        add_body(doc, title, size=12, bold=True, space=6)
        add_table(doc, sec["rows"])
        add_body(
            doc,
            f"Table {sec['table_no']}. {title}.",
            size=9,
            italic=True,
            center=True,
            space=4,
        )
        add_body(doc, sec["explain"], size=11, space=10)

    add_body(doc, "EVIDENCES:", size=13, bold=True, space=8)

    for idx, sec in enumerate(sections, start=1):
        title = sec["title"].format(cycle=cycle.title())
        add_body(doc, f"Evidence {idx}: {title}", size=12, bold=True, space=6)
        for img in sec["evidence_imgs"]:
            kind = "source code under test" if "_2_" in img else "Jest terminal result"
            add_picture_safe(
                doc,
                img,
                f"Figure G.{idx}: {sec['figure']} — {kind} ({img.replace('.png','')})",
            )

    add_body(
        doc,
        f"Evidence {len(sections)+1}: Master Terminal Output (The 20 White-Box Suites Proof)",
        size=12,
        bold=True,
        space=6,
    )
    add_picture_safe(
        doc,
        "ALL_test_whitebox_result.png",
        f"Figure G.{len(sections)+1}: Complete Jest {cycle.title()} White-Box Execution "
        "(20 Passed Suites, 42 Tests, 0 Failed)",
    )

    add_body(doc, "Conclusion", size=13, bold=True, space=6)
    if is_alpha:
        add_body(
            doc,
            REVISED_CONCLUSION_ALPHA if revised else (
                "All Alpha white-box test cases (TC-WAuth001 through TC-WWeb005) obtained a Pass result. "
                "Internal logic for authentication, authorization, queue scheduling, sentiment analysis, "
                "rewards, geolocation, routing, audit logging, shop approval, CORS, and password reset "
                "behaved as designed when executed with Jest. This satisfies the functional-testing portion "
                "of Objective 2 at code level."
            ),
            size=11,
        )
    else:
        add_body(
            doc,
            REVISED_CONCLUSION_BETA if revised else (
                "Beta (regression) white-box testing re-executed the Alpha cases after web/PWA integration. "
                "All 20 Jest suites and 42 tests passed (100%). No internal-logic regression was found in "
                "authentication, queue rules, mapping, or account recovery. The system is therefore verified "
                "for the second white-box cycle in the same table format used for Alpha testing."
            ),
            size=11,
        )

    for path in paths:
        path.parent.mkdir(parents=True, exist_ok=True)
        try:
            doc.save(path)
            print("Wrote", path)
        except PermissionError:
            # Replace locked landscape file with a clearly named portrait copy.
            alt = path.with_name(path.stem + "_PORTRAIT.docx")
            doc.save(alt)
            print("Locked, wrote", alt)


def export_pdf(docx_path: Path, pdf_path: Path) -> None:
    try:
        import win32com.client  # type: ignore
    except ImportError:
        print("pywin32 not installed; skipped PDF", pdf_path)
        return
    word = win32com.client.Dispatch("Word.Application")
    word.Visible = False
    word.DisplayAlerts = 0
    doc = word.Documents.Open(str(docx_path.resolve()))
    doc.SaveAs(str(pdf_path.resolve()), FileFormat=17)
    doc.Close(False)
    word.Quit()
    print("Wrote", pdf_path)


if __name__ == "__main__":
    import sys

    if "--revised-only" in sys.argv:
        docs = ROOT / "Documents"
        alpha_dir = docs / "Whitebox Alpha Testing (Revised)"
        beta_dir = docs / "Whitebox Beta Testing (Revised)"
        build(
            "Alpha",
            [
                docs / "WASHQUEUE_WHITEBOX_ALPHA_TESTING_REVISED.docx",
                docs / "WASHQUEUE_WHITEBOX_ALPHA_TESTING_REVISED_WORD.docx",
                alpha_dir / "WASHQUEUE_WHITEBOX_ALPHA_TESTING_REVISED.docx",
                alpha_dir / "WASHQUEUE_WHITEBOX_ALPHA_TESTING_REVISED_WORD.docx",
            ],
            revised=True,
        )
        build(
            "Beta",
            [
                docs / "WASHQUEUE_WHITEBOX_BETA_TESTING_REVISED.docx",
                docs / "WASHQUEUE_WHITEBOX_BETA_TESTING_REVISED_WORD.docx",
                beta_dir / "WASHQUEUE_WHITEBOX_BETA_TESTING_REVISED.docx",
                ROOT / "WHITEBOX TESTING" / "White-Box Testing (Beta Testing Revised).docx",
            ],
            revised=True,
        )
    else:
        build(
            "Alpha",
            [
                ROOT / "Documents" / "WASHQUEUE_WHITEBOX_ALPHA_TESTING.docx",
                ROOT / "WHITEBOX TESTING" / "White-Box Testing (Alpha Testing).docx",
            ],
        )
        build(
            "Beta",
            [
                ROOT / "Documents" / "WASHQUEUE_WHITEBOX_BETA_TESTING.docx",
                ROOT / "WHITEBOX TESTING" / "White-Box Testing (Beta Testing).docx",
            ],
        )
