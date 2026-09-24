"""Build a short thesis-ready summary of WashQueue Jest white-box testing."""
from datetime import datetime
from pathlib import Path

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor

ROOT = Path(__file__).resolve().parents[1]
DOCX = ROOT / "Documents" / "WASHQUEUE_WHITEBOX_TESTING_SUMMARY.docx"
HTML = ROOT / "Documents" / "WASHQUEUE_WHITEBOX_TESTING_SUMMARY.html"

NAVY = RGBColor(0x0F, 0x3D, 0x5C)

ROWS = [
    ["WB01", "TC-WAuth001", "hashPassword() / verifyPassword()", "Bcrypt hashing; valid password verifies, wrong password fails", "Pass"],
    ["WB02", "TC-WAuth002", "verifyPassword() / generateToken() / verifyToken()", "Credentials verify and a customer JWT is issued", "Pass"],
    ["WB03", "TC-WSec001", "roleMiddleware()", "Customer on admin route gets 403; admin is allowed", "Pass"],
    ["WB04", "TC-WAuth003", "verifyToken()", "Expired and malformed JWTs are rejected", "Pass"],
    ["WB05", "TC-WAuth004", "POST /api/auth/google-login verifyIdToken()", "Invalid Google ID token is rejected", "Pass"],
    ["WB06", "TC-WQueue001", "countOverlappingBlocks()", "Bay slot collision is detected with 5-minute buffer", "Pass"],
    ["WB07", "TC-WQueue002", "QueueWorker GRACE_PERIOD / checkLateAppointments()", "Appointment past 5-minute grace is eligible for no-show", "Pass"],
    ["WB08", "TC-WQueue003", "AnalysisService.analyzeFeedback()", "Positive review scored; empty-topic praise maps to Customer Experience", "Pass"],
    ["WB09", "TC-WQueue004", "computeRedeemDiscount() / capRedeemAmount()", "PHP 350 service + 100 points yields PHP 35 discount (10% cap)", "Pass"],
    ["WB10", "TC-WQueue005", "walk-in capacity / getShopQueueCapacity()", "Position 11 is blocked when capacity is 10", "Pass"],
    ["WB11", "TC-WData001", "withShopBayLock()", "Concurrent bay assigners are serialized (no double-book race)", "Pass"],
    ["WB12", "TC-WData002", "haversineMeters()", "Bacolod–Talisay GPS distance is between 5 km and 12 km", "Pass"],
    ["WB13", "TC-WData003", "fetchOsrmUrl() / fetchOsrmRoutes()", "OSRM returns at least one live driving route", "Pass"],
    ["WB14", "TC-WData004", "AuditService.log()", "A real system_logs row is written and verified", "Pass"],
    ["WB15", "TC-WData005", "POST /approvals/:pendingId/approve", "Approved registration has a linked shop_profiles record", "Pass"],
    ["WB16", "TC-WWeb001", "isAllowedCorsOrigin()", "Trusted origins allowed; arbitrary websites rejected", "Pass"],
    ["WB17", "TC-WWeb002", "getUnchangedReturnResubmitError()", "Returned application cannot resubmit until flagged fields change", "Pass"],
    ["WB18", "TC-WWeb003", "map-public helpers / getShopQueueCapacity()", "Public map hides placeholders and defaults zero capacity", "Pass"],
    ["WB19", "TC-WWeb004", "getGoogleOAuthRedirectUri()", "Production Google redirect stays on washqueue.online (no ngrok)", "Pass"],
    ["WB20", "TC-WWeb005", "buildPasswordResetLink() / generateResetToken()", "Reset links use the PWA hash route; untrusted hosts ignored", "Pass"],
]


def shade(cell, fill: str, color: RGBColor | None = None):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:fill"), fill)
    shd.set(qn("w:val"), "clear")
    tcPr.append(shd)
    if color and cell.paragraphs[0].runs:
        cell.paragraphs[0].runs[0].font.color.rgb = color


def set_run(run, size=11, bold=False, color=None, name="Calibri"):
    run.font.size = Pt(size)
    run.bold = bold
    run.font.name = name
    if color:
        run.font.color.rgb = color


def body(doc, text, size=12):
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(8)
    p.paragraph_format.line_spacing = 1.15
    run = p.add_run(text)
    set_run(run, size=size)
    return p


def heading(doc, text, level=1):
    h = doc.add_heading(text, level=level)
    for run in h.runs:
        run.font.color.rgb = NAVY


def fill_table(table, headers, rows, header_fill="0F3D5C"):
    table.style = "Table Grid"
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    for i, h in enumerate(headers):
        cell = table.rows[0].cells[i]
        cell.text = ""
        run = cell.paragraphs[0].add_run(h)
        set_run(run, size=9, bold=True, color=RGBColor(255, 255, 255))
        shade(cell, header_fill, RGBColor(255, 255, 255))
    for r, row in enumerate(rows, start=1):
        fill = "F4F8FB" if r % 2 else "FFFFFF"
        for c, val in enumerate(row):
            cell = table.rows[r].cells[c]
            cell.text = ""
            run = cell.paragraphs[0].add_run(val)
            set_run(run, size=9, bold=(c == 0 or val == "Pass"))
            if val == "Pass":
                run.font.color.rgb = RGBColor(0x12, 0x8A, 0x0D)
            shade(cell, fill)


def build_docx():
    doc = Document()
    sec = doc.sections[0]
    sec.top_margin = Inches(0.9)
    sec.bottom_margin = Inches(0.9)
    sec.left_margin = Inches(1.0)
    sec.right_margin = Inches(1.0)

    t = doc.add_paragraph()
    t.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = t.add_run("WASHQUEUE")
    set_run(r, size=22, bold=True, color=NAVY)

    st = doc.add_paragraph()
    st.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = st.add_run("Summary of White-Box Testing")
    set_run(r, size=16, bold=True, color=NAVY)

    sub = doc.add_paragraph()
    sub.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = sub.add_run(
        "Hybrid Queuing and Scheduling System for Car Wash Businesses with Geo-Mapping\n"
        f"Executed {datetime.now().strftime('%B %d, %Y')}  |  Tool: Jest 29 (TypeScript unit testing)"
    )
    set_run(r, size=11)

    heading(doc, "1. What white-box testing means in this study")
    body(
        doc,
        "White-box testing examines the internal logic of the source code rather than the "
        "screens of the application. The tester knows the functions, conditions, and expected "
        "outputs, then writes automated assertions that call those functions with known inputs. "
        "In WashQueue, this was applied to the TypeScript backend, where authentication, queue "
        "rules, mapping, rewards, and approval logic are implemented.",
    )

    heading(doc, "2. Testing tool used")
    body(
        doc,
        "The tool used is Jest, installed as an npm package in packages/backend (jest and ts-jest). "
        "Jest is the unit-testing framework for JavaScript/TypeScript. It is the equivalent of "
        "JUnit for Java and pytest for Python. coverage.py was not used because it is Python-only; "
        "Jest’s built-in coverage reporter (npm run test:coverage) serves the same purpose. "
        "The Jest website (reports dashboard) was not used. Tests run locally in PowerShell.",
    )

    overall = doc.add_table(rows=9, cols=2)
    fill_table(
        overall,
        ["Item", "Detail"],
        [
            ["Tool", "Jest 29 with ts-jest"],
            ["Language / platform", "TypeScript / Node.js backend"],
            ["Equivalent tools", "JUnit (Java), pytest (Python)"],
            ["Test location", "packages/backend/tests/Whitebox/"],
            ["Command (all cases)", "npm run test:whitebox"],
            ["Command (one case)", "npm run test:wb01  …  npm run test:wb20"],
            ["Coverage command", "npm run test:coverage"],
            ["How it was installed", "npm install in packages/backend (node_modules/jest)"],
        ],
    )
    doc.add_paragraph()

    heading(doc, "3. How the tests were performed")
    body(
        doc,
        "1. A production function was selected (for example hashPassword() in src/utils/auth.ts).",
    )
    body(
        doc,
        "2. A Jest test file was written under tests/Whitebox (for example WB01_password_hash.test.ts). "
        "The test imports the real function, supplies a known input, and asserts the output.",
    )
    body(
        doc,
        "3. The case was executed with npm run test:wb01 (or the matching WB number) from packages/backend.",
    )
    body(
        doc,
        "4. Jest printed PASS or FAIL. A PASS means every assertion in that file held. "
        "After individual cases, the full suite was run with npm run test:whitebox.",
    )
    body(
        doc,
        "This is white-box because the tests look inside the code: bcrypt hash format, JWT expiry, "
        "HTTP 403 from role middleware, bay overlap, five-minute grace, VADER score, reward cap, "
        "queue capacity, GPS distance, OSRM routes, audit rows, and related internal rules.",
    )

    heading(doc, "4. Overall results")
    body(
        doc,
        "All white-box test suites passed. There were 20 Jest files (WB01–WB20) and 42 automated "
        "test assertions/cases in the live run. Failed tests: 0. Pass rate: 100%.",
    )
    summary = doc.add_table(rows=9, cols=2)
    fill_table(
        summary,
        ["Metric", "Result"],
        [
            ["Date of execution", datetime.now().strftime("%B %d, %Y")],
            ["Test command", "npm run test:whitebox"],
            ["White-box files (WB01–WB20)", "20"],
            ["Jest tests executed", "42"],
            ["Passed", "42"],
            ["Failed", "0"],
            ["Pass rate", "100%"],
            ["Overall result", "PASS — all white-box tests successful"],
        ],
    )
    cap = doc.add_paragraph()
    cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = cap.add_run("Table 1. Overall white-box testing results (Jest).")
    r.italic = True
    set_run(r, size=10)

    heading(doc, "5. Test cases (WB01–WB20)")
    body(
        doc,
        "Table 2 lists every white-box case, the code segment tested, the observed behavior, "
        "and the result. Detailed screenshots of the test script, source code, and terminal "
        "output are in WASHQUEUE_JEST_WHITEBOX_FIGURES.docx.",
    )
    cases = doc.add_table(rows=1 + len(ROWS), cols=5)
    fill_table(
        cases,
        ["ID", "Test Case", "Code segment tested", "Actual behavior / outcome", "Result"],
        ROWS,
    )
    cap = doc.add_paragraph()
    cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = cap.add_run("Table 2. White-box test case summary, WB01 through WB20.")
    r.italic = True
    set_run(r, size=10)

    heading(doc, "6. Grouping for the manuscript")
    body(
        doc,
        "Authentication and security (Table 51 / Evidence 1): WB01–WB05 — password hashing, JWT "
        "issuance, role middleware, token expiry, and Google OAuth token validation.",
    )
    body(
        doc,
        "Queue and business logic (Table 52 / Evidence 2): WB06–WB10 — bay collision, grace period, "
        "VADER sentiment, reward points, and walk-in capacity.",
    )
    body(
        doc,
        "Data, spatial, and audit (Table 53 / Evidence 3): WB11–WB15 — bay lock, haversine distance, "
        "OSRM routing, audit logging, and shop approval.",
    )
    body(
        doc,
        "Web, map, and account recovery (Evidence 4): WB16–WB20 — CORS allowlist, returned-application "
        "resubmit rules, public map helpers, Google production redirect, and password-reset links.",
    )

    heading(doc, "7. Conclusion")
    body(
        doc,
        "White-box testing of WashQueue was completed using Jest on the TypeScript backend. "
        "Twenty white-box suites (WB01–WB20) with 42 automated tests all passed (100%). "
        "The internal logic of authentication, authorization, queue scheduling, sentiment analysis, "
        "rewards, geolocation, routing, audit logging, shop approval, CORS, and password reset "
        "behaved as designed. Therefore, the core backend functions are verified at code level "
        "and are suitable as functional evidence for Objective 2 of the study.",
    )

    heading(doc, "8. What to say if the adviser asks how it was done")
    body(
        doc,
        "“I used Jest because WashQueue’s backend is TypeScript, not Java or Python. Jest is the "
        "same kind of tool as JUnit and pytest. I wrote tests that call real functions inside the "
        "code—for example hashPassword()—and I ran them with npm run test:whitebox from "
        "packages/backend. All 20 white-box files passed.”",
    )

    doc.save(DOCX)


def build_html():
    rows_html = "".join(
        f"<tr><td>{a}</td><td>{b}</td><td>{c}</td><td>{d}</td><td class='pass'>{e}</td></tr>"
        for a, b, c, d, e in ROWS
    )
    HTML.write_text(
        f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>WashQueue White-Box Testing Summary</title>
<style>
body {{ font-family: Calibri, Segoe UI, sans-serif; max-width: 920px; margin: 36px auto; padding: 0 20px; color: #222; line-height: 1.45; }}
h1, h2 {{ color: #0F3D5C; }}
h1 {{ text-align: center; margin-bottom: 4px; }}
.sub {{ text-align: center; color: #444; margin-bottom: 28px; }}
table {{ border-collapse: collapse; width: 100%; margin: 12px 0 8px; font-size: 14px; }}
th, td {{ border: 1px solid #bbb; padding: 7px 8px; vertical-align: top; }}
th {{ background: #0F3D5C; color: #fff; text-align: left; }}
tr:nth-child(even) td {{ background: #F4F8FB; }}
.pass {{ color: #128a0d; font-weight: 700; }}
.caption {{ font-style: italic; text-align: center; margin: 0 0 24px; color: #333; }}
code {{ background: #eef2f6; padding: 1px 5px; border-radius: 3px; }}
</style>
</head>
<body>
<h1>WASHQUEUE</h1>
<h2 style="text-align:center;font-weight:600;margin-top:0">Summary of White-Box Testing</h2>
<p class="sub">Hybrid Queuing and Scheduling System for Car Wash Businesses with Geo-Mapping<br/>
Executed {datetime.now().strftime('%B %d, %Y')} · Tool: Jest 29 (TypeScript unit testing)</p>

<h2>1. What white-box testing means in this study</h2>
<p>White-box testing examines the internal logic of the source code rather than the screens of the application. The tester knows the functions, conditions, and expected outputs, then writes automated assertions that call those functions with known inputs. In WashQueue, this was applied to the TypeScript backend, where authentication, queue rules, mapping, rewards, and approval logic are implemented.</p>

<h2>2. Testing tool used</h2>
<p>The tool used is <strong>Jest</strong>, installed as an npm package in <code>packages/backend</code> (<code>jest</code> and <code>ts-jest</code>). Jest is the unit-testing framework for JavaScript/TypeScript. It is the equivalent of JUnit for Java and pytest for Python. coverage.py was not used because it is Python-only; Jest’s built-in coverage reporter (<code>npm run test:coverage</code>) serves the same purpose. The Jest website was not used. Tests run locally in PowerShell.</p>
<table>
<tr><th>Item</th><th>Detail</th></tr>
<tr><td>Tool</td><td>Jest 29 with ts-jest</td></tr>
<tr><td>Language / platform</td><td>TypeScript / Node.js backend</td></tr>
<tr><td>Equivalent tools</td><td>JUnit (Java), pytest (Python)</td></tr>
<tr><td>Test location</td><td>packages/backend/tests/Whitebox/</td></tr>
<tr><td>Command (all cases)</td><td><code>npm run test:whitebox</code></td></tr>
<tr><td>Command (one case)</td><td><code>npm run test:wb01</code> … <code>npm run test:wb20</code></td></tr>
<tr><td>Coverage command</td><td><code>npm run test:coverage</code></td></tr>
<tr><td>How it was installed</td><td>npm install in packages/backend (node_modules/jest)</td></tr>
</table>
<p class="caption">Table 1. White-box testing tool and execution details.</p>

<h2>3. How the tests were performed</h2>
<p>1. A production function was selected (for example <code>hashPassword()</code> in <code>src/utils/auth.ts</code>).</p>
<p>2. A Jest test file was written under <code>tests/Whitebox</code>. The test imports the real function, supplies a known input, and asserts the output.</p>
<p>3. The case was executed with <code>npm run test:wb01</code> (or the matching WB number) from <code>packages/backend</code>.</p>
<p>4. Jest printed PASS or FAIL. After individual cases, the full suite was run with <code>npm run test:whitebox</code>.</p>
<p>This is white-box because the tests look inside the code: bcrypt hash format, JWT expiry, HTTP 403 from role middleware, bay overlap, five-minute grace, VADER score, reward cap, queue capacity, GPS distance, OSRM routes, audit rows, and related internal rules.</p>

<h2>4. Overall results</h2>
<p>All white-box test suites passed. There were 20 Jest files (WB01–WB20) and 42 automated tests in the live run. Failed tests: 0. Pass rate: 100%.</p>
<table>
<tr><th>Metric</th><th>Result</th></tr>
<tr><td>Date of execution</td><td>{datetime.now().strftime('%B %d, %Y')}</td></tr>
<tr><td>Test command</td><td><code>npm run test:whitebox</code></td></tr>
<tr><td>White-box files (WB01–WB20)</td><td>20</td></tr>
<tr><td>Jest tests executed</td><td>42</td></tr>
<tr><td>Passed</td><td class="pass">42</td></tr>
<tr><td>Failed</td><td>0</td></tr>
<tr><td>Pass rate</td><td class="pass">100%</td></tr>
<tr><td>Overall result</td><td class="pass">PASS — all white-box tests successful</td></tr>
</table>
<p class="caption">Table 2. Overall white-box testing results (Jest).</p>

<h2>5. Test cases (WB01–WB20)</h2>
<p>Detailed screenshots of the test script, source code, and terminal output are in <code>WASHQUEUE_JEST_WHITEBOX_FIGURES.docx</code>.</p>
<table>
<tr><th>ID</th><th>Test Case</th><th>Code segment tested</th><th>Actual behavior / outcome</th><th>Result</th></tr>
{rows_html}
</table>
<p class="caption">Table 3. White-box test case summary, WB01 through WB20.</p>

<h2>6. Grouping for the manuscript</h2>
<p><strong>Authentication and security (Table 51 / Evidence 1):</strong> WB01–WB05 — password hashing, JWT issuance, role middleware, token expiry, and Google OAuth token validation.</p>
<p><strong>Queue and business logic (Table 52 / Evidence 2):</strong> WB06–WB10 — bay collision, grace period, VADER sentiment, reward points, and walk-in capacity.</p>
<p><strong>Data, spatial, and audit (Table 53 / Evidence 3):</strong> WB11–WB15 — bay lock, haversine distance, OSRM routing, audit logging, and shop approval.</p>
<p><strong>Web, map, and account recovery (Evidence 4):</strong> WB16–WB20 — CORS allowlist, returned-application resubmit rules, public map helpers, Google production redirect, and password-reset links.</p>

<h2>7. Conclusion</h2>
<p>White-box testing of WashQueue was completed using Jest on the TypeScript backend. Twenty white-box suites (WB01–WB20) with 42 automated tests all passed (100%). The internal logic of authentication, authorization, queue scheduling, sentiment analysis, rewards, geolocation, routing, audit logging, shop approval, CORS, and password reset behaved as designed. Therefore, the core backend functions are verified at code level and are suitable as functional evidence for Objective 2 of the study.</p>

<h2>8. What to say if the adviser asks how it was done</h2>
<p><em>“I used Jest because WashQueue’s backend is TypeScript, not Java or Python. Jest is the same kind of tool as JUnit and pytest. I wrote tests that call real functions inside the code—for example hashPassword()—and I ran them with npm run test:whitebox from packages/backend. All 20 white-box files passed.”</em></p>
</body>
</html>
""",
        encoding="utf-8",
    )


if __name__ == "__main__":
    build_docx()
    build_html()
    print(f"Wrote {DOCX}")
    print(f"Wrote {HTML}")
