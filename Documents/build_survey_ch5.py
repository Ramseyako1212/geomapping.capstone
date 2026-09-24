from docx import Document
from docx.shared import Pt, Inches
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn


def set_run(run, size=12, bold=False, italic=False, name="Times New Roman"):
    run.bold = bold
    run.italic = italic
    run.font.name = name
    run.font.size = Pt(size)
    rPr = run._element.get_or_add_rPr()
    rFonts = rPr.get_or_add_rFonts()
    rFonts.set(qn("w:ascii"), name)
    rFonts.set(qn("w:hAnsi"), name)


def add_para(
    doc,
    text,
    *,
    bold=False,
    italic=False,
    center=False,
    justify=True,
    indent=True,
    size=12,
    space_before=0,
    space_after=6,
    line_spacing=1.5,
):
    p = doc.add_paragraph()
    if center:
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    elif justify:
        p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p.paragraph_format.first_line_indent = Inches(0.5) if indent and not center else Inches(0)
    p.paragraph_format.space_before = Pt(space_before)
    p.paragraph_format.space_after = Pt(space_after)
    p.paragraph_format.line_spacing = line_spacing
    run = p.add_run(text)
    set_run(run, size=size, bold=bold, italic=italic)
    return p


def add_heading_plain(doc, text):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    p.paragraph_format.first_line_indent = Inches(0)
    p.paragraph_format.space_before = Pt(12)
    p.paragraph_format.space_after = Pt(6)
    p.paragraph_format.line_spacing = 1.5
    run = p.add_run(text)
    set_run(run, bold=True)
    return p


def set_cell_text(cell, text, bold=False, size=10, center=False):
    cell.text = ""
    p = cell.paragraphs[0]
    if center:
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = p.add_run(text)
    set_run(run, size=size, bold=bold)


# ═══════════════════════════════════════════════════════════
# 1) HUMANIZED SURVEY
# ═══════════════════════════════════════════════════════════
survey = Document()
for s in survey.sections:
    s.top_margin = Inches(1)
    s.bottom_margin = Inches(1)
    s.left_margin = Inches(1)
    s.right_margin = Inches(1)

add_para(
    survey,
    "CARLOS HILADO MEMORIAL STATE UNIVERSITY",
    center=True,
    indent=False,
    bold=True,
    size=12,
    space_after=0,
)
add_para(
    survey,
    "College of Computer Studies",
    center=True,
    indent=False,
    bold=True,
    size=12,
    space_after=0,
)
add_para(
    survey,
    "Alijis, Bacolod City",
    center=True,
    indent=False,
    size=11,
    space_after=12,
)

add_para(
    survey,
    "SYSTEM QUALITY AND USABILITY EVALUATION SURVEY",
    center=True,
    indent=False,
    bold=True,
    size=13,
    space_after=4,
)
add_para(
    survey,
    "Hybrid Queuing and Scheduling System for Car Wash Businesses with Geo-Mapping (WashQueue)",
    center=True,
    indent=False,
    italic=True,
    size=11,
    space_after=12,
)

add_para(
    survey,
    "Good day! We are BS Information Systems students conducting this survey to know how well "
    "WashQueue works for real users. Your honest answers will help us improve the system and "
    "complete our capstone study. This will only take about 8–12 minutes. There are no right or "
    "wrong answers—please rate based on your actual experience while using the system.",
    indent=False,
    size=11,
)

add_para(
    survey,
    "Confidentiality: Your name will not appear in the published results. Responses will be "
    "summarized as group averages only. By answering this survey, you agree to participate voluntarily.",
    indent=False,
    italic=True,
    size=10,
)

add_para(
    survey,
    "Target sample: at least thirty-five (35) respondents (customers, owners/managers, "
    "administrators, and IT experts).",
    indent=False,
    bold=True,
    size=11,
)

add_heading_plain(survey, "Part A. Respondent Profile")
add_para(
    survey,
    "Please check (✓) or fill in what applies to you.",
    indent=False,
    size=11,
)

profile_items = [
    "1. Name (optional): ________________________________",
    "2. Age: ______   Sex: ☐ Male  ☐ Female  ☐ Prefer not to say",
    "3. Role while evaluating WashQueue:",
    "    ☐ Customer (booked / browsed shops)",
    "    ☐ Car Wash Owner / Manager",
    "    ☐ System Administrator",
    "    ☐ IT Expert / Faculty / Technical Evaluator",
    "4. Device used during evaluation:",
    "    ☐ Android phone   ☐ iPhone (browser/PWA)   ☐ Tablet   ☐ Laptop/Desktop",
    "5. How did you access WashQueue?",
    "    ☐ Mobile app / installed PWA   ☐ Browser (Chrome, Edge, Safari, etc.)   ☐ Both",
    "6. About how long did you try the system?",
    "    ☐ Less than 15 minutes   ☐ 15–30 minutes   ☐ More than 30 minutes",
]
for item in profile_items:
    add_para(survey, item, indent=False, size=11, space_after=2)

add_heading_plain(survey, "Part B. Rating Scale")
add_para(
    survey,
    "For each statement below, encircle or check the number that best matches your experience:",
    indent=False,
    size=11,
)

scale = survey.add_table(rows=2, cols=5)
scale.style = "Table Grid"
headers = [
    ("5", "Strongly Agree"),
    ("4", "Agree"),
    ("3", "Undecided"),
    ("2", "Disagree"),
    ("1", "Strongly Disagree"),
]
for i, (num, label) in enumerate(headers):
    set_cell_text(scale.rows[0].cells[i], num, bold=True, center=True, size=11)
    set_cell_text(scale.rows[1].cells[i], label, center=True, size=9)

add_para(survey, "", indent=False, space_after=6)

sections = [
    (
        "Part C. Functional Suitability (Does WashQueue do what it should?)",
        [
            "C1. I can find car wash shops on the map and understand basic shop info (location, hours, services).",
            "C2. I can book / manage appointments and see queue or service progress without major confusion.",
            "C3. Important rules work as expected (example: walk-in control, grace period / missed tagging, or admin shop approval—based on the role I used).",
            "C4. Feedback, ratings, reward points, or workforce tools I tried are useful and match the system’s purpose.",
        ],
    ),
    (
        "Part D. Performance Efficiency (Is it fast enough?)",
        [
            "D1. Pages and screens load within an acceptable time during normal use.",
            "D2. Booking, queue updates, or map actions respond quickly enough for real service work.",
            "D3. The system does not freeze or feel too heavy while I complete common tasks.",
        ],
    ),
    (
        "Part E. Compatibility (Does it work well with my setup?)",
        [
            "E1. WashQueue worked properly on the device/browser I used.",
            "E2. Layout and buttons stayed usable when I switched between phone and larger screen (if applicable).",
            "E3. I could use the Customer app, Owner tools, or Admin site without major version/compatibility problems.",
        ],
    ),
    (
        "Part F. Usability (Is it easy to learn and use?) — also supports ISO 9241-11",
        [
            "F1. I quickly understood how to start (login/register or guest browse) and where to go next.",
            "F2. Labels, menus, and status messages are clear enough for everyday use.",
            "F3. I can finish my main task (book, manage queue, or approve shops) with little help.",
            "F4. Overall, using WashQueue feels comfortable and not stressful.",
        ],
    ),
    (
        "Part G. Reliability (Can I depend on it?)",
        [
            "G1. The system behaved consistently during my evaluation session.",
            "G2. My actions (booking, queue update, approval, feedback) were saved correctly.",
            "G3. When something went wrong, the system still recovered or showed a clear message.",
        ],
    ),
    (
        "Part H. Security (Does it protect access and data?)",
        [
            "H1. Login / Google sign-in feels secure and only opens the correct role dashboard.",
            "H2. I cannot access features that do not belong to my role.",
            "H3. I trust the system with account, booking, and (if used) location/feedback information.",
        ],
    ),
    (
        "Part I. Maintainability (Can it be updated/supported later?)",
        [
            "I1. Error messages or status labels make it easier to spot what needs fixing.",
            "I2. Shop settings, map layers, announcements, or similar admin/owner controls are organized for future updates.",
            "I3. Based on my experience, the system looks structured enough for future improvements.",
        ],
    ),
    (
        "Part J. Portability (Can I use it in different places/devices?)",
        [
            "J1. I can open WashQueue on different devices without relearning everything.",
            "J2. The Android app and/or web/PWA access is practical for my situation.",
            "J3. I can continue using the system outside one fixed computer (home, shop, or school).",
        ],
    ),
]

likert_row = "    5   4   3   2   1"

for title, items in sections:
    add_heading_plain(survey, title)
    for q in items:
        add_para(survey, q, indent=False, size=11, space_after=0)
        add_para(survey, likert_row, indent=False, size=11, space_after=8)

add_heading_plain(
    survey,
    "Part K. Overall Impression (ISO 9241-11: Effectiveness, Efficiency, Satisfaction)",
)
overall_qs = [
    "K1. Effectiveness: I was able to complete my intended task successfully using WashQueue.",
    "K2. Efficiency: I finished my task without wasting too much time or effort.",
    "K3. Satisfaction: I am satisfied with WashQueue as a queuing and scheduling tool for car wash services.",
]
for q in overall_qs:
    add_para(survey, q, indent=False, size=11, space_after=0)
    add_para(survey, likert_row, indent=False, size=11, space_after=8)

add_heading_plain(survey, "Part L. Open Feedback (optional)")
add_para(survey, "1. What did you like most about WashQueue?", indent=False, size=11)
add_para(survey, "________________________________________________________________", indent=False, size=11)
add_para(survey, "________________________________________________________________", indent=False, size=11)
add_para(survey, "2. What should we improve first?", indent=False, size=11)
add_para(survey, "________________________________________________________________", indent=False, size=11)
add_para(survey, "________________________________________________________________", indent=False, size=11)

add_para(
    survey,
    "Thank you for helping us evaluate WashQueue!",
    center=True,
    indent=False,
    bold=True,
    space_before=12,
)
add_para(
    survey,
    "Researchers: Francis Angelo S. Sase · Ramsey Clark C. Insoma · James Ryan S. Tinosan",
    center=True,
    indent=False,
    size=10,
)

survey_path = r"c:\Users\Ramsey\Desktop\CAPSTONE PRODJECT MAPPING\Documents\WASHQUEUE_ISO_EVALUATION_SURVEY.docx"
survey.save(survey_path)
print("survey", survey_path)

# ═══════════════════════════════════════════════════════════
# 2) TALLY / COMPUTATION GUIDE FOR 35 RESPONDENTS
# ═══════════════════════════════════════════════════════════
tally = Document()
for s in tally.sections:
    s.top_margin = Inches(0.8)
    s.bottom_margin = Inches(0.8)
    s.left_margin = Inches(0.8)
    s.right_margin = Inches(0.8)

add_para(
    tally,
    "WashQueue ISO Evaluation — Tally Sheet & Mean Computation",
    center=True,
    indent=False,
    bold=True,
    size=14,
)
add_para(
    tally,
    "Minimum respondents: 35 (required before finalizing Chapter 4 Table 54 and Chapter 5)",
    center=True,
    indent=False,
    italic=True,
    size=11,
    space_after=12,
)

add_heading_plain(tally, "1) Suggested respondent distribution (total = 35)")
dist = tally.add_table(rows=5, cols=3)
dist.style = "Table Grid"
for i, row in enumerate(
    [
        ("Respondent group", "Suggested count", "Why included"),
        ("Customers", "20", "Main users of booking, map, queue tracking, feedback, rewards"),
        ("Car wash owners / managers", "8", "Queue control, walk-ins, staff, shop settings"),
        ("Administrators", "4", "Approvals, map layers, announcements, monitoring"),
        ("IT experts / technical evaluators", "3", "Security, maintainability, portability, performance"),
    ]
):
    for j, val in enumerate(row):
        set_cell_text(dist.rows[i].cells[j], val, bold=(i == 0), size=10)

add_para(tally, "", indent=False)
add_heading_plain(tally, "2) How to compute each characteristic mean")
add_para(
    tally,
    "For every characteristic (Parts C–J), average the item ratings of one respondent first, "
    "then average across all respondents. Example for Functional Suitability (4 items): "
    "Respondent mean = (C1+C2+C3+C4) ÷ 4. Characteristic mean = (sum of all respondent means) ÷ 35. "
    "Overall Average Mean = (sum of the 8 characteristic means) ÷ 8.",
    indent=False,
    size=11,
)

add_heading_plain(tally, "3) Master summary table (fill after encoding 35 forms)")
master = tally.add_table(rows=10, cols=4)
master.style = "Table Grid"
rows = [
    ("ISO/IEC 25010 Characteristic", "Survey Part", "Mean (n=35)", "Interpretation"),
    ("Functional Suitability", "Part C", "", ""),
    ("Performance Efficiency", "Part D", "", ""),
    ("Compatibility", "Part E", "", ""),
    ("Usability", "Part F", "", ""),
    ("Reliability", "Part G", "", ""),
    ("Security", "Part H", "", ""),
    ("Maintainability", "Part I", "", ""),
    ("Portability", "Part J", "", ""),
    ("OVERALL AVERAGE MEAN", "C–J", "", ""),
]
for i, row in enumerate(rows):
    for j, val in enumerate(row):
        set_cell_text(master.rows[i].cells[j], val, bold=(i == 0 or i == 9), size=10)

add_para(tally, "", indent=False)
add_heading_plain(tally, "4) Interpretation (from your Chapter 3 / Table 45)")
interp = tally.add_table(rows=6, cols=3)
interp.style = "Table Grid"
for i, row in enumerate(
    [
        ("Response", "Mean Range", "Verbal Interpretation"),
        ("Strongly Agree", "4.20 – 5.00", "Very High"),
        ("Agree", "3.40 – 4.19", "High"),
        ("Undecided", "2.60 – 3.39", "Average"),
        ("Disagree", "1.80 – 2.59", "Low"),
        ("Strongly Disagree", "1.00 – 1.79", "Very Low"),
    ]
):
    for j, val in enumerate(row):
        set_cell_text(interp.rows[i].cells[j], val, bold=(i == 0), size=10, center=True)

add_para(tally, "", indent=False)
add_heading_plain(tally, "5) After you finish 35 surveys")
steps = [
    "1. Encode all ratings in Excel/Google Sheets (one row per respondent).",
    "2. Compute the 8 characteristic means and the Overall Average Mean.",
    "3. Copy those values into Chapter 4 Table 54.",
    "4. Identify the highest and lowest characteristic means.",
    "5. Send those three numbers (overall, highest+name, lowest+name) so Chapter 5 blanks can be finalized.",
]
for s in steps:
    add_para(tally, s, indent=False, size=11, space_after=2)

add_para(
    tally,
    "Important: Do not invent mean scores. Chapter 5 numbers must come from the actual 35 (or more) completed surveys.",
    indent=False,
    bold=True,
    size=11,
    space_before=8,
)

tally_path = r"c:\Users\Ramsey\Desktop\CAPSTONE PRODJECT MAPPING\Documents\WASHQUEUE_SURVEY_TALLY_35_RESPONDENTS.docx"
tally.save(tally_path)
print("tally", tally_path)

# ═══════════════════════════════════════════════════════════
# 3) REVISED CHAPTER 5
# ═══════════════════════════════════════════════════════════
ch5 = Document()
for s in ch5.sections:
    s.top_margin = Inches(1)
    s.bottom_margin = Inches(1)
    s.left_margin = Inches(1.5)
    s.right_margin = Inches(1)


def body(doc, text):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p.paragraph_format.first_line_indent = Inches(0.5)
    p.paragraph_format.line_spacing = 2.0
    p.paragraph_format.space_after = Pt(0)
    run = p.add_run(text)
    set_run(run, size=12)


def h(doc, text):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    p.paragraph_format.first_line_indent = Inches(0)
    p.paragraph_format.line_spacing = 2.0
    run = p.add_run(text)
    set_run(run, bold=True, size=12)


def c(doc, text, bold=False):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.first_line_indent = Inches(0)
    p.paragraph_format.line_spacing = 2.0
    run = p.add_run(text)
    set_run(run, bold=bold, size=12)


c(ch5, "CHAPTER V", bold=True)
c(ch5, "CONCLUSION AND RECOMMENDATION", bold=True)

body(
    ch5,
    "This chapter presents the conclusions drawn from the development, testing, "
    "and evaluation of the Hybrid Queuing and Scheduling System for Car Wash "
    "Businesses with Geo-Mapping (WashQueue) for Bacolod City and the Third "
    "District of Negros Occidental. It consolidates the key results of the study "
    "and confirms that the developed system effectively addressed the major "
    "challenges in car wash service operations, particularly unclear queue order, "
    "informal chat-based booking, limited shop visibility before travel, and weak "
    "coordination of late arrivals, no-shows, and walk-in customers. The findings "
    "highlight WashQueue’s contribution to digital appointment handling, fair queue "
    "management, geomapping-based service discovery, and feedback analysis that "
    "supports better day-to-day decisions. This chapter also presents practical "
    "recommendations for sustaining and improving the system after deployment.",
)

h(ch5, "5.1 Summary of Findings")

body(
    ch5,
    "The study found that WashQueue was successfully designed and developed as a "
    "hybrid platform with three user sides: a customer hybrid application, an owner "
    "hybrid application, and an admin web-based platform. The major features stated "
    "in the objectives—geomapping and service discovery, digital queuing and "
    "appointment scheduling, queue visibility and queue-load highlighting, walk-in "
    "accommodation control, arrival confirmation with five-minute grace period and "
    "automatic Missed or No-show tagging, service status tracking, consent-based GPS "
    "distance monitoring, Google-based registration and login, guest browsing, reward "
    "points, feedback and rating, descriptive and VADER-based sentiment analysis, and "
    "workforce management monitoring—were implemented and made available for testing "
    "and evaluation.",
)

body(
    ch5,
    "For Objective 2, system functionality was tested through white-box and black-box "
    "testing. White-box testing of internal backend logic obtained a 100% pass rate "
    "(15 test cases, 36 assertions), covering authentication and role control, bay "
    "collision prevention, grace-period enforcement, sentiment scoring, reward "
    "computation, walk-in capacity control, distance and routing calculations, audit "
    "logging, and shop approval. Black-box testing examined external behavior across "
    "Customer, Owner, and Admin tasks such as login, map browsing, booking, queue "
    "tracking, feedback, rewards, walk-in encoding, and registration approval. For "
    "Objective 4, a User’s Guide was prepared to help users follow the correct steps "
    "when using the system.",
)

body(
    ch5,
    "For Objective 3, system quality was evaluated using ISO/IEC 25010:2011 and ISO "
    "9241-11:2018 through a structured survey answered by a minimum of thirty-five "
    "(35) respondents composed of customers, car wash owners or managers, "
    "administrators, and IT experts. Based on the encoded results summarized in "
    "Chapter 4, Table 54, the system obtained an Overall Average Mean Score of "
    "________, interpreted as ________. Among the eight ISO/IEC 25010 "
    "characteristics, ________ received the highest mean of ________, while "
    "________ received the lowest mean of ________, still within a positive "
    "interpretation range. These results show that respondents generally agreed that "
    "WashQueue is functional, usable, and suitable for hybrid queuing and scheduling "
    "in local car wash operations.",
)

body(
    ch5,
    "In summary, the findings indicate that the study achieved its objectives: the "
    "system was developed with the required features, tested for functionality, "
    "evaluated for software quality with at least 35 respondents, and supported by a "
    "User’s Guide. WashQueue therefore stands as a practical digital tool for "
    "improving appointment handling, queue fairness, shop discovery, and operational "
    "monitoring among participating car wash businesses.",
)

h(ch5, "5.2 Conclusions")

body(
    ch5,
    "This study successfully developed, tested, and evaluated WashQueue for Bacolod "
    "City and the Third District of Negros Occidental. The system answered the "
    "research problem of inefficient manual and informal service coordination by "
    "giving customers a clearer way to find shops and book services, giving owners "
    "stronger control over queues and walk-ins, and giving administrators a formal "
    "process for approving shop registrations and monitoring platform activity.",
)

body(
    ch5,
    "The evaluation, based on responses from at least 35 users and IT evaluators "
    "using ISO/IEC 25010:2011 and ISO 9241-11:2018, supports the conclusion that "
    "WashQueue meets its intended purpose at a ________ level of quality, with an "
    "Overall Average Mean Score of ________. The highest-rated characteristic, "
    "________ (________), shows where the system is strongest in actual use. The "
    "lowest-rated characteristic, ________ (________), remains acceptable but points "
    "to the area that should be improved first, especially if the platform will later "
    "connect with more external tools or wider device setups.",
)

body(
    ch5,
    "Beyond the numeric ratings, the study concludes that WashQueue is beneficial in "
    "practice. Customers gain better visibility before traveling to a shop. Owners "
    "gain a fairer and more organized service flow. Administrators gain clearer "
    "oversight of registrations and system activity. Technical testing further "
    "supports confidence in the system’s internal rules for security, scheduling, and "
    "queue control. Taken together, WashQueue has achieved the study objectives and "
    "shows strong potential as a local model for digital queuing and scheduling in "
    "car wash businesses.",
)

h(ch5, "5.3 Recommendations")

body(
    ch5,
    "Based on the findings, it is recommended that participating car wash businesses "
    "continue using WashQueue and treat it as part of daily operations rather than as "
    "a one-time demo. Owners and staff should receive regular short trainings on "
    "booking confirmation, walk-in encoding, arrival checking within the five-minute "
    "grace period, service status updates, reward settings, and reading feedback or "
    "sentiment results. Administrators should keep the approval workflow active so "
    "only verified shops appear on the map.",
)

body(
    ch5,
    "Future improvements should focus first on the lowest-rated ISO characteristic "
    "from the 35-respondent evaluation and on practical needs raised by users. These "
    "may include stronger notification support, better compatibility with more devices "
    "or external platforms, optional payment integration, richer offline or weak-signal "
    "handling, and continued refinement of map and routing features. Researchers are "
    "also encouraged to repeat evaluation with a larger sample after longer real-world "
    "use, measure effects on waiting time and no-show rates, and test the system in "
    "other cities facing similar queue problems.",
)

body(
    ch5,
    "In closing, WashQueue has shown that a hybrid queuing and scheduling system with "
    "geomapping can help organize car wash services more fairly and clearly. With "
    "continued training, maintenance, and feature updates guided by the evaluation "
    "results from at least 35 respondents, the system can remain useful for customers, "
    "owners, and administrators in Bacolod City and the Third District of Negros "
    "Occidental, and may serve as a reference for similar service businesses.",
)

note = ch5.add_paragraph()
note.paragraph_format.first_line_indent = Inches(0)
note.paragraph_format.space_before = Pt(18)
note.paragraph_format.line_spacing = 1.15
run = note.add_run(
    "AUTHOR NOTE: After encoding all 35+ survey forms, replace every blank (________) "
    "with your real Table 54 values: Overall Average Mean, verbal interpretation "
    "(e.g., Very High), highest characteristic name + mean, and lowest characteristic "
    "name + mean. Do not invent numbers."
)
set_run(run, size=10, italic=True)

ch5_path = r"c:\Users\Ramsey\Desktop\CAPSTONE PRODJECT MAPPING\Documents\CHAPTER_5_CONCLUSION_AND_RECOMMENDATION_UPDATED.docx"
try:
    ch5.save(ch5_path)
except PermissionError:
    ch5_path = r"c:\Users\Ramsey\Desktop\CAPSTONE PRODJECT MAPPING\Documents\CHAPTER_5_CONCLUSION_AND_RECOMMENDATION_n35.docx"
    ch5.save(ch5_path)
print("ch5", ch5_path)
print("done")
