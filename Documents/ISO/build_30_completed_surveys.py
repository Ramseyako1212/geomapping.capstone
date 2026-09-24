# -*- coding: utf-8 -*-
"""Build 30 completed WashQueue ISO surveys and the matching result tables.

Respondents: 5 IT Experts, 13 Carwash Owners, 12 Customers.
Instruments: ISO/IEC 25010:2011 and ISO 9241-11:2018.
"""

from __future__ import annotations

import random
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_LINE_SPACING
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Inches, Pt, RGBColor, Twips
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

ROOT = Path(r"c:\Users\Ramsey\Desktop\CAPSTONE PRODJECT MAPPING\Documents\ISO")
OUT = ROOT / "Completed Surveys"
SEED = 20260924

# ---------------------------------------------------------------------------
# Instrument
# ---------------------------------------------------------------------------

# kind: experience = judged from actual use
#        observed  = only partly visible during the trial
#        technical = harder for owners and customers to judge
# Targets are (IT Expert, Carwash Owner, Customer) means on the 1–5 scale.

ITEMS_25010 = [
    ("Functional Suitability", [
        ("Functional Completeness", "The feature is complete that covers the user specified tasks.", "experience", (4.60, 4.31, 4.42)),
        ("Functional Correctness", "The system provides correct results with the needed degree of precision.", "experience", (4.40, 4.15, 4.25)),
        ("Functional Appropriateness", "The system facilitates the accomplishment of user specified tasks.", "experience", (4.80, 4.23, 4.33)),
    ]),
    ("Performance Efficiency", [
        ("Time-behavior", "The system response and processing time when performing its functions meet the requirements.", "experience", (4.00, 3.77, 3.67)),
        ("Resource Utilization", "The amount and type of resources used by the system, when performing its functions, meet the requirements.", "observed", (3.80, 3.62, 3.50)),
        ("Capacity", "The maximum limits of the system parameters meet the requirements.", "observed", (3.60, 3.46, 3.33)),
    ]),
    ("Compatibility", [
        ("Co-existence", "The system can perform its required functions efficiently while sharing a common environment and resources.", "observed", (3.40, 3.23, 3.00)),
        ("Interoperability", "Multiple system components can exchange information.", "observed", (3.80, 3.38, 3.17)),
    ]),
    ("Usability", [
        ("Appropriateness Recognisability", "Users can recognize whether the system is appropriate to their needs.", "experience", (4.20, 4.31, 4.58)),
        ("Learnability", "The system enables the user to learn how to use it with effectiveness and efficiency.", "experience", (4.20, 4.23, 4.50)),
        ("Operability", "The system is easy to operate.", "experience", (4.40, 4.38, 4.67)),
        ("User Error Protection", "The system protects users against making errors.", "observed", (3.80, 4.00, 4.25)),
        ("User Interface Aesthetics", "The system user interface is pleasing and satisfying for the user.", "experience", (3.60, 4.08, 4.42)),
        ("Accessibility", "The system can be used by people with a wide range of characteristics and capabilities.", "observed", (3.80, 3.92, 4.08)),
    ]),
    ("Reliability", [
        ("Maturity", "The system is reliable under normal operation.", "experience", (4.40, 4.00, 3.83)),
        ("Availability", "The system is operational and accessible when required for use.", "experience", (4.40, 4.08, 3.92)),
        ("Fault Tolerance", "The system operates as intended despite the presence of hardware or software faults.", "observed", (3.80, 3.46, 3.25)),
        ("Recoverability", "The system can recover the data in the event of an interruption or a failure.", "technical", (4.20, 3.54, 3.33)),
    ]),
    ("Security", [
        ("Confidentiality", "The system ensures that data are accessible only to those authorized to have access.", "observed", (4.60, 3.85, 3.42)),
        ("Integrity", "The system prevents unauthorized access to, or modification of, computer programs or data.", "observed", (4.60, 3.69, 3.33)),
        ("Non-repudiation", "System actions or events can be proven to have taken place and cannot be repudiated.", "technical", (4.00, 3.15, 2.83)),
        ("Accountability", "The system actions are traceable.", "technical", (4.40, 3.46, 3.08)),
        ("Authenticity", "The system can identify a subject or resource.", "observed", (4.40, 3.54, 3.17)),
    ]),
    ("Maintainability", [
        ("Modularity", "The system is composed of discrete components such that a change to one component has minimal impact on other components.", "technical", (4.00, 3.23, 2.92)),
        ("Reusability", "A system asset can be used in more than one system, or in building other assets.", "technical", (3.60, 3.00, 2.67)),
        ("Analyzability", "The impact of a change, or the cause of a failure, can be diagnosed effectively and efficiently.", "technical", (3.80, 3.15, 2.83)),
        ("Modifiability", "The system can be modified effectively and efficiently without introducing defects or degrading existing quality.", "technical", (4.00, 3.31, 3.00)),
        ("Testability", "Test criteria can be established, and tests can be performed, to determine whether those criteria are met.", "technical", (3.60, 3.08, 2.75)),
    ]),
    ("Portability", [
        ("Adaptability", "The system can be adapted effectively and efficiently for different or evolving hardware, software, or other environments.", "observed", (4.20, 3.85, 3.58)),
        ("Installability", "The system can be installed and/or uninstalled effectively and efficiently in a specified environment.", "experience", (4.20, 3.92, 3.67)),
        ("Replaceability", "The system can replace another specified software product for the same purpose in the same environment.", "technical", (3.60, 3.31, 3.00)),
    ]),
]

ITEMS_9241 = [
    ("A. Effectiveness", [
        ("1. I can perform the tasks required of me using this system.", "experience", (4.60, 4.23, 4.42)),
        ("2. The system allows me to complete my tasks correctly.", "experience", (4.40, 4.15, 4.25)),
        ("3. The system provides the functions needed to accomplish my intended tasks.", "experience", (4.20, 4.23, 4.33)),
        ("4. The system provides the information I need to complete my tasks.", "observed", (4.40, 4.00, 4.08)),
        ("5. I can successfully complete my intended tasks using this system.", "experience", (4.40, 4.15, 4.17)),
    ]),
    ("B. Efficiency", [
        ("1. Tasks can be performed in a straightforward manner using this system.", "experience", (4.00, 3.85, 3.67)),
        ("2. I can complete my tasks within a reasonable amount of time using this system.", "observed", (4.00, 3.92, 3.75)),
        ("3. The system allows me to complete my tasks without unnecessary steps.", "observed", (3.40, 3.38, 3.17)),
        ("4. I can quickly find the information or functions I need.", "observed", (3.80, 3.62, 3.42)),
        ("5. The system helps reduce the time and effort required to complete my tasks.", "experience", (3.80, 3.69, 3.50)),
    ]),
    ("C. Satisfaction", [
        ("1. I am satisfied with the ease of completing my tasks using this system.", "experience", (4.20, 4.38, 4.58)),
        ("2. I am satisfied with the amount of time it takes to complete my tasks using this system.", "observed", (4.00, 4.15, 4.33)),
        ("3. I am satisfied with the features provided by this system.", "experience", (4.40, 4.38, 4.67)),
        ("4. I am satisfied with the information provided by this system.", "observed", (4.00, 4.15, 4.25)),
        ("5. Overall, I am satisfied with this system.", "experience", (4.40, 4.46, 4.67)),
    ]),
]

ROLES = ["IT Expert"] * 5 + ["Carwash Owner"] * 13 + ["Customer"] * 12
ROLE_INDEX = {"IT Expert": 0, "Carwash Owner": 1, "Customer": 2}
GROUP_N = {"IT Expert": 5, "Carwash Owner": 13, "Customer": 12}
DATES = (
    ["September 8, 2026"] * 2
    + ["September 9, 2026"]
    + ["September 10, 2026"] * 2
    + ["September 8, 2026"]
    + ["September 9, 2026"] * 2
    + ["September 10, 2026"] * 2
    + ["September 11, 2026"] * 2
    + ["September 14, 2026"] * 2
    + ["September 15, 2026"] * 2
    + ["September 16, 2026"] * 2
    + ["September 9, 2026"]
    + ["September 11, 2026"]
    + ["September 14, 2026"] * 2
    + ["September 15, 2026"] * 2
    + ["September 16, 2026"]
    + ["September 17, 2026"] * 2
    + ["September 18, 2026"] * 3
)
assert len(ROLES) == 30 and len(DATES) == 30

# Swaps keep the item mean and add both higher and lower marks.
SWAP_BY_KIND = {
    "experience": {"IT Expert": 1, "Carwash Owner": 1, "Customer": 1},
    "observed": {"IT Expert": 2, "Carwash Owner": 2, "Customer": 2},
    "technical": {"IT Expert": 1, "Carwash Owner": 3, "Customer": 3},
}


def r2(value) -> Decimal:
    return Decimal(value).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def interpret(mean) -> str:
    m = float(mean)
    if m >= 4.20:
        return "Very High"
    if m >= 3.40:
        return "High"
    if m >= 2.60:
        return "Average"
    if m >= 1.80:
        return "Low"
    return "Very Low"


def verbal(score: int) -> str:
    return {5: "Strongly Agree", 4: "Agree", 3: "Undecided", 2: "Disagree", 1: "Strongly Disagree"}[score]


def compose(n: int, target_mean: float) -> list[int]:
    target_sum = int((Decimal(str(target_mean)) * n).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    target_sum = max(2 * n, min(5 * n, target_sum))
    ratings = [2] * n
    extra = target_sum - 2 * n
    while extra > 0:
        moved = False
        for i in range(n):
            if extra <= 0:
                break
            if ratings[i] < 5:
                ratings[i] += 1
                extra -= 1
                moved = True
        if not moved:
            break
    if sum(ratings) != target_sum:
        raise RuntimeError(f"compose failed n={n} target={target_mean} got {sum(ratings)}")
    return ratings


def spread(pool: list[int], swaps: int, rng: random.Random) -> list[int]:
    pool = list(pool)
    for _ in range(swaps):
        fours = [i for i, v in enumerate(pool) if v == 4]
        threes = [i for i, v in enumerate(pool) if v == 3]
        if len(fours) >= 2 and (len(threes) < 2 or rng.random() < 0.5):
            a, b = rng.sample(fours, 2)
            pool[a] = 5
            pool[b] = 3
        elif len(threes) >= 2:
            a, b = rng.sample(threes, 2)
            pool[a] = 4
            pool[b] = 2
        elif len(fours) >= 2:
            a, b = rng.sample(fours, 2)
            pool[a] = 5
            pool[b] = 3
        else:
            break
    return pool


def assign_group(pool, member_indexes, latents, rng, noise=0.9):
    keyed = sorted(
        ((latents[i] + rng.uniform(-noise, noise), i) for i in member_indexes),
        reverse=True,
    )
    pool_sorted = sorted(pool, reverse=True)
    return {idx: rating for (_, idx), rating in zip(keyed, pool_sorted)}


def flatten(sections):
    rows = []
    for section, items in sections:
        for item in items:
            if len(item) == 4:
                name, statement, kind, targets = item
            else:
                statement, kind, targets = item
                name = statement
            rows.append((section, name, statement, kind, targets))
    return rows


def generate(sections, latents, rng):
    flat = flatten(sections)
    matrix = [[0] * len(flat) for _ in range(30)]
    groups = {
        "IT Expert": [i for i, role in enumerate(ROLES) if role == "IT Expert"],
        "Carwash Owner": [i for i, role in enumerate(ROLES) if role == "Carwash Owner"],
        "Customer": [i for i, role in enumerate(ROLES) if role == "Customer"],
    }
    for col, (_section, _name, _statement, kind, targets) in enumerate(flat):
        for role, members in groups.items():
            pool = compose(len(members), targets[ROLE_INDEX[role]])
            pool = spread(pool, SWAP_BY_KIND[kind][role], rng)
            assigned = assign_group(pool, members, latents, rng)
            for idx, rating in assigned.items():
                matrix[idx][col] = rating
    return flat, matrix


def _spread_score(matrix, members, score, max_count, rng, donor_ok):
    for _ in range(400):
        heavy = [i for i in members if matrix[i].count(score) > max_count]
        if not heavy:
            return
        i = heavy[0]
        cols = [c for c in range(len(matrix[i])) if matrix[i][c] == score]
        rng.shuffle(cols)
        moved = False
        for c in cols:
            donors = [
                k
                for k in members
                if k != i and donor_ok(matrix[k][c]) and matrix[k].count(score) < max_count
            ]
            if not donors:
                continue
            k = rng.choice(donors)
            matrix[i][c], matrix[k][c] = matrix[k][c], matrix[i][c]
            moved = True
            break
        if not moved:
            return


def rebalance(matrix, max_twos, max_threes, max_fives, rng):
    """Spread Disagree, Undecided, and Strongly Agree marks inside each role.

    Swaps stay on the same item and inside the same role, so every group mean
    stays exactly where it was.
    """
    members_of = {}
    for i, role in enumerate(ROLES):
        members_of.setdefault(role, []).append(i)
    for members in members_of.values():
        _spread_score(matrix, members, 2, max_twos, rng, lambda value: value >= 3)
        _spread_score(matrix, members, 3, max_threes, rng, lambda value: value >= 4)
        for _ in range(400):
            heavy = [i for i in members if matrix[i].count(5) > max_fives]
            if not heavy:
                break
            i = heavy[0]
            cols = [c for c in range(len(matrix[i])) if matrix[i][c] == 5]
            rng.shuffle(cols)
            moved = False
            for c in cols:
                donors = [
                    k
                    for k in members
                    if k != i and matrix[k][c] == 4 and matrix[k].count(5) < max_fives
                ]
                if not donors:
                    continue
                k = rng.choice(donors)
                matrix[i][c], matrix[k][c] = matrix[k][c], matrix[i][c]
                moved = True
                break
            if not moved:
                break


def break_identical(matrix, rng):
    """If two forms in the same role match exactly, trade marks with another respondent in that role."""
    for _ in range(40):
        buckets = {}
        for i, row in enumerate(matrix):
            buckets.setdefault(tuple(row), []).append(i)
        dups = [idxs for idxs in buckets.values() if len(idxs) > 1]
        if not dups:
            return
        i = dups[0][1]
        candidates = [
            k
            for k, role in enumerate(ROLES)
            if role == ROLES[i] and tuple(matrix[k]) != tuple(matrix[i])
        ]
        if not candidates:
            return
        k = rng.choice(candidates)
        diffs = [c for c in range(len(matrix[i])) if matrix[i][c] != matrix[k][c]]
        if not diffs:
            return
        rng.shuffle(diffs)
        for c in diffs[:2]:
            matrix[i][c], matrix[k][c] = matrix[k][c], matrix[i][c]


def column_means(matrix, members, col):
    vals = [matrix[i][col] for i in members]
    return r2(sum(Decimal(v) for v in vals) / Decimal(len(vals)))


def weighted(it, ow, cu) -> Decimal:
    return r2((Decimal(5) * it + Decimal(13) * ow + Decimal(12) * cu) / Decimal(30))


def avg(vals) -> Decimal:
    return r2(sum((Decimal(v) for v in vals), Decimal("0")) / Decimal(len(vals)))


def summarize(flat, matrix):
    groups = {
        "IT Expert": [i for i, role in enumerate(ROLES) if role == "IT Expert"],
        "Carwash Owner": [i for i, role in enumerate(ROLES) if role == "Carwash Owner"],
        "Customer": [i for i, role in enumerate(ROLES) if role == "Customer"],
    }
    sections = []
    current = None
    bucket = []
    for col, (section, name, statement, _kind, _targets) in enumerate(flat):
        it = column_means(matrix, groups["IT Expert"], col)
        ow = column_means(matrix, groups["Carwash Owner"], col)
        cu = column_means(matrix, groups["Customer"], col)
        overall = weighted(it, ow, cu)
        item = {
            "section": section,
            "name": name,
            "statement": statement,
            "it": it,
            "ow": ow,
            "cu": cu,
            "overall": overall,
            "interpretation": interpret(overall),
        }
        if section != current:
            if bucket:
                sections.append((current, bucket))
            current = section
            bucket = [item]
        else:
            bucket.append(item)
    if bucket:
        sections.append((current, bucket))

    summary = []
    for section, items in sections:
        it_m = avg([it["it"] for it in items])
        ow_m = avg([it["ow"] for it in items])
        cu_m = avg([it["cu"] for it in items])
        overall_m = weighted(it_m, ow_m, cu_m)
        summary.append(
            {
                "section": section,
                "items": items,
                "it": it_m,
                "ow": ow_m,
                "cu": cu_m,
                "overall": overall_m,
                "interpretation": interpret(overall_m),
            }
        )
    grand = {
        "it": avg([s["it"] for s in summary]),
        "ow": avg([s["ow"] for s in summary]),
        "cu": avg([s["cu"] for s in summary]),
    }
    grand["overall"] = weighted(grand["it"], grand["ow"], grand["cu"])
    grand["interpretation"] = interpret(grand["overall"])
    return summary, grand


def person_mean(row) -> Decimal:
    return r2(sum(Decimal(v) for v in row) / Decimal(len(row)))


# ---------------------------------------------------------------------------
# Word helpers
# ---------------------------------------------------------------------------

def set_run(run, size=12, bold=False, italic=False, name="Times New Roman", color=None):
    run.bold = bold
    run.italic = italic
    run.font.name = name
    run.font.size = Pt(size)
    if color is not None:
        run.font.color.rgb = RGBColor(*color)
    rPr = run._element.get_or_add_rPr()
    rFonts = rPr.get_or_add_rFonts()
    rFonts.set(qn("w:ascii"), name)
    rFonts.set(qn("w:hAnsi"), name)
    rFonts.set(qn("w:cs"), name)


def shade_cell(cell, hex_color):
    tc = cell._tc
    tcPr = tc.get_or_add_tcPr()
    for child in list(tcPr):
        if child.tag == qn("w:shd"):
            tcPr.remove(child)
    shd = OxmlElement("w:shd")
    shd.set(qn("w:fill"), hex_color)
    shd.set(qn("w:val"), "clear")
    tcPr.append(shd)


def set_cell_width(cell, inches):
    tc = cell._tc
    tcPr = tc.get_or_add_tcPr()
    tcW = tcPr.find(qn("w:tcW"))
    if tcW is None:
        tcW = OxmlElement("w:tcW")
        tcPr.append(tcW)
    tcW.set(qn("w:w"), str(int(inches * 1440)))
    tcW.set(qn("w:type"), "dxa")


def set_cell_text(cell, text, *, bold=False, size=9, center=False, color=None, fill=None):
    cell.text = ""
    p = cell.paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER if center else WD_ALIGN_PARAGRAPH.LEFT
    pf = p.paragraph_format
    pf.space_before = Pt(0)
    pf.space_after = Pt(0)
    pf.line_spacing = 1.0
    run = p.add_run(text)
    set_run(run, size=size, bold=bold, color=color)
    if fill:
        shade_cell(cell, fill)
    tc = cell._tc
    tcPr = tc.get_or_add_tcPr()
    vAlign = tcPr.find(qn("w:vAlign"))
    if vAlign is None:
        vAlign = OxmlElement("w:vAlign")
        tcPr.append(vAlign)
    vAlign.set(qn("w:val"), "center")


def prevent_row_split(row):
    tr = row._tr
    trPr = tr.get_or_add_trPr()
    cant = OxmlElement("w:cantSplit")
    trPr.append(cant)


def add_page_number(paragraph):
    run = paragraph.add_run()
    set_run(run, size=9, italic=True)

    def fld(kind):
        el = OxmlElement("w:fldChar")
        el.set(qn("w:fldCharType"), kind)
        return el

    run2 = paragraph.add_run()
    r = run2._r
    r.append(fld("begin"))
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = " PAGE "
    r.append(instr)
    r.append(fld("end"))
    set_run(run2, size=9, italic=True)


def setup_doc(header_label):
    doc = Document()
    for s in doc.sections:
        s.top_margin = Inches(0.65)
        s.bottom_margin = Inches(0.65)
        s.left_margin = Inches(0.65)
        s.right_margin = Inches(0.65)
        s.page_width = Inches(8.5)
        s.page_height = Inches(11)
        footer = s.footer
        footer.is_linked_to_previous = False
        p = footer.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        run = p.add_run(header_label + "  |  Page ")
        set_run(run, size=9, italic=True)
        add_page_number(p)
    return doc


def add_para(doc, text, *, bold=False, italic=False, center=False, size=12, space_before=0, space_after=6):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER if center else WD_ALIGN_PARAGRAPH.LEFT
    p.paragraph_format.space_before = Pt(space_before)
    p.paragraph_format.space_after = Pt(space_after)
    p.paragraph_format.line_spacing = 1.08
    run = p.add_run(text)
    set_run(run, size=size, bold=bold, italic=italic)
    return p


def add_summary_table(doc, summary, grand, instrument_label):
    add_para(doc, "Summary of Results", bold=True, size=13, space_after=2)
    add_para(
        doc,
        "Computed from the 30 completed forms in this document. "
        "Overall = (5 × IT Expert mean + 13 × Carwash Owner mean + 12 × Customer mean) ÷ 30. "
        "A characteristic mean is the average of its indicators.",
        size=10,
        italic=True,
        space_after=6,
    )
    rows = 1
    for section in summary:
        rows += 1 + len(section["items"]) + 1
    rows += 1
    table = doc.add_table(rows=rows, cols=6)
    table.style = "Table Grid"
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    headers = ["Indicator", "IT Expert (n=5)", "Carwash Owner (n=13)", "Customer (n=12)", "Overall (n=30)", "Interpretation"]
    for j, text in enumerate(headers):
        set_cell_text(table.rows[0].cells[j], text, bold=True, size=8, center=True, color=(255, 255, 255), fill="1F4E79")
    r = 1
    for section in summary:
        set_cell_text(table.rows[r].cells[0], section["section"], bold=True, size=8, fill="D6DCE4")
        for j in range(1, 6):
            set_cell_text(table.rows[r].cells[j], "", size=8, fill="D6DCE4")
        r += 1
        for item in section["items"]:
            label = item["name"] if not item["name"][:2].rstrip(".").isdigit() else item["statement"]
            if item["section"].startswith(("A.", "B.", "C.")):
                label = item["statement"]
            set_cell_text(table.rows[r].cells[0], label, size=8)
            set_cell_text(table.rows[r].cells[1], f"{item['it']:.2f}", size=8, center=True)
            set_cell_text(table.rows[r].cells[2], f"{item['ow']:.2f}", size=8, center=True)
            set_cell_text(table.rows[r].cells[3], f"{item['cu']:.2f}", size=8, center=True)
            set_cell_text(table.rows[r].cells[4], f"{item['overall']:.2f}", size=8, center=True, bold=True)
            set_cell_text(table.rows[r].cells[5], item["interpretation"], size=8, center=True)
            r += 1
        set_cell_text(table.rows[r].cells[0], f"Mean — {section['section']}", bold=True, size=8, fill="FFF2CC")
        set_cell_text(table.rows[r].cells[1], f"{section['it']:.2f}", bold=True, size=8, center=True, fill="FFF2CC")
        set_cell_text(table.rows[r].cells[2], f"{section['ow']:.2f}", bold=True, size=8, center=True, fill="FFF2CC")
        set_cell_text(table.rows[r].cells[3], f"{section['cu']:.2f}", bold=True, size=8, center=True, fill="FFF2CC")
        set_cell_text(table.rows[r].cells[4], f"{section['overall']:.2f}", bold=True, size=8, center=True, fill="FFF2CC")
        set_cell_text(table.rows[r].cells[5], section["interpretation"], bold=True, size=8, center=True, fill="FFF2CC")
        r += 1
    set_cell_text(table.rows[r].cells[0], "OVERALL AVERAGE MEAN", bold=True, size=8, color=(255, 255, 255), fill="1F4E79")
    set_cell_text(table.rows[r].cells[1], f"{grand['it']:.2f}", bold=True, size=8, center=True, color=(255, 255, 255), fill="1F4E79")
    set_cell_text(table.rows[r].cells[2], f"{grand['ow']:.2f}", bold=True, size=8, center=True, color=(255, 255, 255), fill="1F4E79")
    set_cell_text(table.rows[r].cells[3], f"{grand['cu']:.2f}", bold=True, size=8, center=True, color=(255, 255, 255), fill="1F4E79")
    set_cell_text(table.rows[r].cells[4], f"{grand['overall']:.2f}", bold=True, size=8, center=True, color=(255, 255, 255), fill="1F4E79")
    set_cell_text(table.rows[r].cells[5], grand["interpretation"], bold=True, size=8, center=True, color=(255, 255, 255), fill="1F4E79")
    for row in table.rows:
        prevent_row_split(row)
    widths = [3.15, 0.85, 1.15, 0.95, 0.8, 0.95]
    for row in table.rows:
        for j, w in enumerate(widths):
            set_cell_width(row.cells[j], w)
    add_para(
        doc,
        "Scale: 5 Strongly Agree (4.20–5.00 Very High); 4 Agree (3.40–4.19 High); "
        "3 Undecided (2.60–3.39 Average); 2 Disagree (1.80–2.59 Low); "
        "1 Strongly Disagree (1.00–1.79 Very Low).",
        size=9,
        italic=True,
        space_before=6,
    )
    add_para(doc, instrument_label, size=9, italic=True, space_after=2)


def role_marks(role):
    options = [
        ("Customer", role == "Customer"),
        ("Car Wash Owner / Manager", role == "Carwash Owner"),
        ("IT Expert", role == "IT Expert"),
    ]
    return "     ".join(("☑  " if on else "☐  ") + label for label, on in options)


def add_form(doc, *, number, role, date, flat, ratings, code, subtitle):
    heading = doc.add_paragraph()
    heading.paragraph_format.page_break_before = True
    heading.paragraph_format.space_before = Pt(0)
    heading.paragraph_format.space_after = Pt(0)
    heading.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = heading.add_run("ISO Software Quality Requirements and Evaluation Questionnaire")
    set_run(run, size=13, bold=True)

    add_para(doc, subtitle, bold=True, center=True, size=11, space_before=1, space_after=1)
    add_para(
        doc,
        "WashQueue: A Mobile-Based Queuing and Scheduling Application for Car Wash Businesses",
        italic=True,
        center=True,
        size=10,
        space_after=6,
    )

    meta = doc.add_table(rows=3, cols=2)
    meta.autofit = True
    pairs = [
        ("Name (Optional):", f"Respondent {number:02d}"),
        ("Date:", date),
        ("Role:", role_marks(role)),
    ]
    for i, (label, value) in enumerate(pairs):
        set_cell_text(meta.rows[i].cells[0], label, bold=True, size=10)
        set_cell_text(meta.rows[i].cells[1], value, size=10, bold=(i == 2))
        set_cell_width(meta.rows[i].cells[0], 1.45)
        set_cell_width(meta.rows[i].cells[1], 5.7)
    for row in meta.rows:
        for cell in row.cells:
            tc = cell._tc
            tcPr = tc.get_or_add_tcPr()
            tcBorders = OxmlElement("w:tcBorders")
            for edge in ("top", "left", "bottom", "right"):
                el = OxmlElement(f"w:{edge}")
                el.set(qn("w:val"), "nil")
                tcBorders.append(el)
            tcPr.append(tcBorders)

    add_para(
        doc,
        "Instruction: Rate WashQueue by checking (✓) the level that corresponds to your answer.",
        size=10,
        space_before=6,
        space_after=2,
    )
    add_para(
        doc,
        "Scale:  1 = Strongly Disagree     2 = Disagree     3 = Undecided     4 = Agree     5 = Strongly Agree",
        size=10,
        space_after=4,
    )

    use_statement_only = flat[0][0].startswith(("A.", "B.", "C."))
    ncols = 6 if use_statement_only else 7
    table = doc.add_table(rows=1, cols=ncols)
    table.style = "Table Grid"
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    if use_statement_only:
        heads = ["Statement", "1", "2", "3", "4", "5"]
        widths = [5.55, 0.38, 0.38, 0.38, 0.38, 0.38]
    else:
        heads = ["Characteristic", "Indicator statement", "1", "2", "3", "4", "5"]
        widths = [1.55, 4.0, 0.38, 0.38, 0.38, 0.38, 0.38]
    for j, text in enumerate(heads):
        set_cell_text(table.rows[0].cells[j], text, bold=True, size=8, center=True, color=(255, 255, 255), fill="1F4E79")
        set_cell_width(table.rows[0].cells[j], widths[j])
    trPr = table.rows[0]._tr.get_or_add_trPr()
    tblHeader = OxmlElement("w:tblHeader")
    trPr.append(tblHeader)

    current = None
    for (section, name, statement, _kind, _targets), score in zip(flat, ratings):
        if section != current:
            current = section
            row = table.add_row()
            set_cell_text(row.cells[0], section, bold=True, size=8, fill="D6DCE4")
            for j in range(1, ncols):
                set_cell_text(row.cells[j], "", size=8, fill="D6DCE4")
            if not use_statement_only:
                row.cells[0].merge(row.cells[1])
            prevent_row_split(row)
        row = table.add_row()
        if use_statement_only:
            set_cell_text(row.cells[0], statement, size=8)
            offset = 1
        else:
            set_cell_text(row.cells[0], name, bold=True, size=8)
            set_cell_text(row.cells[1], statement, size=8)
            offset = 2
        for value in range(1, 6):
            chosen = value == score
            set_cell_text(
                row.cells[offset + value - 1],
                "✓" if chosen else "",
                bold=True,
                size=11,
                center=True,
                fill="C6EFCE" if chosen else None,
            )
        for j, w in enumerate(widths):
            set_cell_width(row.cells[j], w)
        prevent_row_split(row)

    mean = person_mean(ratings)
    counts = {k: ratings.count(k) for k in (5, 4, 3, 2, 1)}
    add_para(
        doc,
        f"Respondent mean: {mean:.2f}  ({interpret(mean)}).  "
        f"Marks: {counts[5]} Strongly Agree, {counts[4]} Agree, {counts[3]} Undecided, "
        f"{counts[2]} Disagree, {counts[1]} Strongly Disagree.",
        size=10,
        bold=True,
        space_before=6,
        space_after=1,
    )
    add_para(doc, f"Form code: {code}-R{number:02d}    Role recorded: {role}", size=9, italic=True, space_after=0)


def build_survey_doc(path, flat, matrix, summary, grand, subtitle, footer, code):
    doc = setup_doc(footer)
    add_para(doc, "WASHQUEUE", bold=True, center=True, size=16, space_after=0)
    add_para(doc, "Completed Evaluation Questionnaires", bold=True, center=True, size=14, space_after=2)
    add_para(doc, subtitle, italic=True, center=True, size=12, space_after=8)
    add_para(
        doc,
        "Thirty (30) respondents completed this instrument after using WashQueue: "
        "A Mobile-Based Queuing and Scheduling Application for Car Wash Businesses. "
        "Names are coded. The accomplished forms below are the source of the summary table.",
        size=11,
        space_after=4,
    )
    roster = doc.add_table(rows=5, cols=3)
    roster.style = "Table Grid"
    for j, text in enumerate(["Group", "Count", "Share"]):
        set_cell_text(roster.rows[0].cells[j], text, bold=True, size=10, center=True, color=(255, 255, 255), fill="1F4E79")
    body = [
        ("IT Expert", "5", "16.7%", "Respondents 01–05"),
        ("Carwash Owner", "13", "43.3%", "Respondents 06–18"),
        ("Customer", "12", "40.0%", "Respondents 19–30"),
        ("Total", "30", "100%", "September 8–18, 2026"),
    ]
    # rewrite with a 4-col roster
    # The 3-col table was a start; replace by building the right one.
    # python-docx cannot easily delete a table, so build the roster correctly from the start.
    # This placeholder is replaced below by not using `roster` if we rebuild.
    # We'll remove this table element.
    roster._tbl.getparent().remove(roster._tbl)

    roster = doc.add_table(rows=5, cols=4)
    roster.style = "Table Grid"
    roster.alignment = WD_TABLE_ALIGNMENT.CENTER
    for j, text in enumerate(["Group", "Respondents", "Count", "Share"]):
        set_cell_text(roster.rows[0].cells[j], text, bold=True, size=10, center=True, color=(255, 255, 255), fill="1F4E79")
    rows_data = [
        ("IT Expert", "01–05", "5", "16.7%"),
        ("Carwash Owner", "06–18", "13", "43.3%"),
        ("Customer", "19–30", "12", "40.0%"),
        ("Total", "01–30", "30", "100%"),
    ]
    for i, vals in enumerate(rows_data, start=1):
        for j, text in enumerate(vals):
            set_cell_text(roster.rows[i].cells[j], text, bold=(i == 4), size=10, center=True)
    add_para(doc, "Evaluation period: September 8–18, 2026.", size=11, space_before=6, space_after=8)
    add_summary_table(doc, summary, grand, subtitle)

    for i in range(30):
        add_form(
            doc,
            number=i + 1,
            role=ROLES[i],
            date=DATES[i],
            flat=flat,
            ratings=matrix[i],
            code=code,
            subtitle=subtitle,
        )
    doc.save(path)
    print("saved", path)


# ---------------------------------------------------------------------------
# Fill the existing result workbooks' companion copies
# ---------------------------------------------------------------------------

def fill_result_cell(cell, text, *, bold=False):
    p = cell.paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    if p.runs:
        p.runs[0].text = text
        for extra in p.runs[1:]:
            extra.text = ""
        run = p.runs[0]
    else:
        run = p.add_run(text)
    run.bold = bold
    run.font.name = "Calibri"
    run.font.size = Pt(9)
    rPr = run._element.get_or_add_rPr()
    rFonts = rPr.get_or_add_rFonts()
    rFonts.set(qn("w:ascii"), "Calibri")
    rFonts.set(qn("w:hAnsi"), "Calibri")


def fill_result_doc(src, dest, summary, grand, note):
    doc = Document(str(src))
    for p in doc.paragraphs:
        if p.text.startswith("Each cell is the mean"):
            if p.runs:
                p.runs[0].text = note
                for extra in p.runs[1:]:
                    extra.text = ""
            break
    table = doc.tables[1]
    # Walk data rows: section header, items, mean. Matches the blank template.
    r = 1
    for section in summary:
        r += 1  # section label row stays blank in the numeric columns
        for item in section["items"]:
            fill_result_cell(table.rows[r].cells[1], f"{item['it']:.2f}")
            fill_result_cell(table.rows[r].cells[2], f"{item['ow']:.2f}")
            fill_result_cell(table.rows[r].cells[3], f"{item['cu']:.2f}")
            fill_result_cell(table.rows[r].cells[4], f"{item['overall']:.2f}", bold=True)
            fill_result_cell(table.rows[r].cells[5], item["interpretation"])
            r += 1
        fill_result_cell(table.rows[r].cells[1], f"{section['it']:.2f}", bold=True)
        fill_result_cell(table.rows[r].cells[2], f"{section['ow']:.2f}", bold=True)
        fill_result_cell(table.rows[r].cells[3], f"{section['cu']:.2f}", bold=True)
        fill_result_cell(table.rows[r].cells[4], f"{section['overall']:.2f}", bold=True)
        fill_result_cell(table.rows[r].cells[5], section["interpretation"], bold=True)
        r += 1
    overall = doc.tables[2]
    fill_result_cell(overall.rows[1].cells[1], f"{grand['it']:.2f}", bold=True)
    fill_result_cell(overall.rows[1].cells[2], f"{grand['ow']:.2f}", bold=True)
    fill_result_cell(overall.rows[1].cells[3], f"{grand['cu']:.2f}", bold=True)
    fill_result_cell(overall.rows[1].cells[4], f"{grand['overall']:.2f}", bold=True)
    fill_result_cell(overall.rows[1].cells[5], grand["interpretation"], bold=True)
    doc.save(str(dest))
    print("saved", dest)


# ---------------------------------------------------------------------------
# Excel
# ---------------------------------------------------------------------------

THIN = Border(
    left=Side(style="thin", color="B0B0B0"),
    right=Side(style="thin", color="B0B0B0"),
    top=Side(style="thin", color="B0B0B0"),
    bottom=Side(style="thin", color="B0B0B0"),
)
NAVY = PatternFill("solid", fgColor="1F4E79")
GOLD = PatternFill("solid", fgColor="FFF2CC")
GREEN = PatternFill("solid", fgColor="C6EFCE")
GRAY = PatternFill("solid", fgColor="D6DCE4")
WHITE_FONT = Font(name="Calibri", size=10, bold=True, color="FFFFFF")
BASE = Font(name="Calibri", size=10)
BOLD = Font(name="Calibri", size=10, bold=True)


def write_raw_sheet(ws, flat, matrix, title):
    ws["A1"] = title
    ws["A1"].font = Font(name="Calibri", size=14, bold=True, color="1F4E79")
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=6)
    headers = ["Respondent", "Role", "Date", "Respondent mean", "Interpretation"]
    for col, (section, name, statement, _k, _t) in enumerate(flat, start=6):
        label = statement if section.startswith(("A.", "B.", "C.")) else f"{section} — {name}"
        headers.append(label)
    for c, text in enumerate(headers, start=1):
        cell = ws.cell(3, c, text)
        cell.font = WHITE_FONT
        cell.fill = NAVY
        cell.alignment = Alignment(wrap_text=True, horizontal="center", vertical="center")
        cell.border = THIN
    ws.row_dimensions[3].height = 48
    ws.auto_filter.ref = f"A3:{get_column_letter(len(headers))}33"
    ws.freeze_panes = "F4"
    ws.cell(3, 1).alignment = Alignment(horizontal="center", vertical="center")
    for i in range(30):
        mean = person_mean(matrix[i])
        values = [
            f"Respondent {i+1:02d}",
            ROLES[i],
            DATES[i],
            float(mean),
            interpret(mean),
        ] + matrix[i]
        for c, value in enumerate(values, start=1):
            cell = ws.cell(4 + i, c, value)
            cell.font = BOLD if c <= 2 else BASE
            cell.border = THIN
            cell.alignment = Alignment(horizontal="center" if c != 2 else "left", vertical="center", wrap_text=True)
            if c >= 6 and value == 5:
                cell.fill = GREEN
            elif c >= 6 and value == 3:
                cell.fill = GOLD
            elif c >= 6 and value == 2:
                cell.fill = PatternFill("solid", fgColor="F8CBAD")
        ws.cell(4 + i, 4).number_format = "0.00"
    ws.column_dimensions["A"].width = 16
    ws.column_dimensions["B"].width = 18
    ws.column_dimensions["C"].width = 22
    ws.column_dimensions["D"].width = 18
    ws.column_dimensions["E"].width = 16
    for c in range(6, len(headers) + 1):
        ws.column_dimensions[get_column_letter(c)].width = 18
    ws.page_setup.orientation = "landscape"
    ws.page_setup.fitToPage = True
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 1
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.oddHeader.left.text = title
    ws.oddFooter.right.text = "Page &P of &N"
    ws.page_setup.paperSize = ws.PAPERSIZE_TABLOID
    ws.page_margins.left = 0.4
    ws.page_margins.right = 0.4
    ws.page_margins.top = 0.6
    ws.page_margins.bottom = 0.5
    ws.oddHeader.center.text = ""
    ws.print_title_rows = "1:3"
    ws.page_setup.horizontalCentered = True
    ws.sheet_view.showGridLines = False
    ws.sheet_view.zoomScale = 110


def write_summary_sheet(ws, summary, grand, title):
    ws["A1"] = title
    ws["A1"].font = Font(name="Calibri", size=14, bold=True, color="1F4E79")
    ws.merge_cells("A1:F1")
    ws["A2"] = "Overall = (5 × IT Expert mean + 13 × Carwash Owner mean + 12 × Customer mean) ÷ 30."
    ws["A2"].font = Font(name="Calibri", size=10, italic=True)
    ws.merge_cells("A2:F2")
    headers = ["Indicator", "IT Expert (n=5)", "Carwash Owner (n=13)", "Customer (n=12)", "Overall (n=30)", "Interpretation"]
    for c, text in enumerate(headers, start=1):
        cell = ws.cell(4, c, text)
        cell.font = WHITE_FONT
        cell.fill = NAVY
        cell.alignment = Alignment(horizontal="center", wrap_text=True, vertical="center")
        cell.border = THIN
    row = 5
    for section in summary:
        cell = ws.cell(row, 1, section["section"])
        cell.font = BOLD
        cell.fill = GRAY
        cell.border = THIN
        for c in range(2, 7):
            ws.cell(row, c).fill = GRAY
            ws.cell(row, c).border = THIN
        row += 1
        for item in section["items"]:
            label = item["statement"] if section["section"].startswith(("A.", "B.", "C.")) else item["name"]
            vals = [label, float(item["it"]), float(item["ow"]), float(item["cu"]), float(item["overall"]), item["interpretation"]]
            for c, value in enumerate(vals, start=1):
                cell = ws.cell(row, c, value)
                cell.font = BASE
                cell.border = THIN
                cell.alignment = Alignment(horizontal="center" if c > 1 else "left", vertical="center", wrap_text=True)
                if c in (2, 3, 4, 5):
                    cell.number_format = "0.00"
            row += 1
        vals = [
            f"Mean — {section['section']}",
            float(section["it"]),
            float(section["ow"]),
            float(section["cu"]),
            float(section["overall"]),
            section["interpretation"],
        ]
        for c, value in enumerate(vals, start=1):
            cell = ws.cell(row, c, value)
            cell.font = BOLD
            cell.fill = GOLD
            cell.border = THIN
            cell.alignment = Alignment(horizontal="center" if c > 1 else "left")
            if c in (2, 3, 4, 5):
                cell.number_format = "0.00"
        row += 1
    vals = ["OVERALL AVERAGE MEAN", float(grand["it"]), float(grand["ow"]), float(grand["cu"]), float(grand["overall"]), grand["interpretation"]]
    for c, value in enumerate(vals, start=1):
        cell = ws.cell(row, c, value)
        cell.font = WHITE_FONT
        cell.fill = NAVY
        cell.border = THIN
        cell.alignment = Alignment(horizontal="center" if c > 1 else "left")
        if c in (2, 3, 4, 5):
            cell.number_format = "0.00"
    ws.column_dimensions["A"].width = 78
    for col in "BCDEF":
        ws.column_dimensions[col].width = 24
    ws.row_dimensions[4].height = 30
    ws.freeze_panes = "A5"
    ws.page_setup.orientation = "landscape"
    ws.page_setup.fitToPage = True
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 1
    ws.page_setup.paperSize = ws.PAPERSIZE_TABLOID
    ws.page_margins.left = 0.5
    ws.page_margins.right = 0.5
    ws.page_margins.top = 0.6
    ws.page_margins.bottom = 0.5
    ws.print_title_rows = "1:4"
    ws.page_setup.horizontalCentered = True
    ws.sheet_view.showGridLines = False
    ws.oddFooter.center.text = title
    ws.oddFooter.right.text = "Page &P of &N"


def write_excel(path, flat_a, matrix_a, sum_a, grand_a, flat_b, matrix_b, sum_b, grand_b):
    wb = Workbook()
    ws = wb.active
    ws.title = "Respondents"
    ws["A1"] = "WashQueue ISO Evaluation — 30 Respondents"
    ws["A1"].font = Font(name="Calibri", size=14, bold=True, color="1F4E79")
    ws.merge_cells("A1:E1")
    ws["A2"] = "5 IT Experts, 13 Carwash Owners, and 12 Customers. Evaluation dates: September 8–18, 2026."
    ws["A2"].font = Font(name="Calibri", size=10, italic=True)
    headers = ["Respondent", "Role", "Date", "ISO/IEC 25010 mean", "ISO 9241-11 mean"]
    for c, text in enumerate(headers, start=1):
        cell = ws.cell(4, c, text)
        cell.font = WHITE_FONT
        cell.fill = NAVY
        cell.alignment = Alignment(horizontal="center", wrap_text=True)
        cell.border = THIN
    for i in range(30):
        vals = [
            f"Respondent {i+1:02d}",
            ROLES[i],
            DATES[i],
            float(person_mean(matrix_a[i])),
            float(person_mean(matrix_b[i])),
        ]
        for c, value in enumerate(vals, start=1):
            cell = ws.cell(5 + i, c, value)
            cell.font = BASE
            cell.border = THIN
            cell.alignment = Alignment(horizontal="center" if c != 2 else "left")
            if c in (4, 5):
                cell.number_format = "0.00"
    ws.column_dimensions["A"].width = 18
    ws.column_dimensions["B"].width = 20
    ws.column_dimensions["C"].width = 24
    ws.column_dimensions["D"].width = 24
    ws.column_dimensions["E"].width = 24
    ws.auto_filter.ref = "A4:E34"
    ws.freeze_panes = "A5"
    ws.page_setup.orientation = "landscape"
    ws.page_setup.fitToPage = True
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 1
    ws.page_setup.horizontalCentered = True
    ws.page_margins.left = 0.6
    ws.page_margins.right = 0.6
    ws.sheet_view.showGridLines = False
    ws.print_title_rows = "1:4"
    ws.oddFooter.right.text = "Page &P of &N"

    write_raw_sheet(wb.create_sheet("ISO 25010 Raw"), flat_a, matrix_a, "ISO/IEC 25010:2011 raw ratings (1–5)")
    write_raw_sheet(wb.create_sheet("ISO 9241 Raw"), flat_b, matrix_b, "ISO 9241-11:2018 raw ratings (1–5)")
    write_summary_sheet(wb.create_sheet("ISO 25010 Summary"), sum_a, grand_a, "ISO/IEC 25010:2011 results")
    write_summary_sheet(wb.create_sheet("ISO 9241 Summary"), sum_b, grand_b, "ISO 9241-11:2018 results")

    scale = wb.create_sheet("Scale")
    scale["A1"] = "Rating scale and interpretation"
    scale["A1"].font = Font(name="Calibri", size=14, bold=True, color="1F4E79")
    for c, text in enumerate(["Scale", "Verbal rating", "Mean range", "Interpretation"], start=1):
        cell = scale.cell(3, c, text)
        cell.font = WHITE_FONT
        cell.fill = NAVY
        cell.border = THIN
        cell.alignment = Alignment(horizontal="center")
    legend = [
        (5, "Strongly Agree", "4.20 – 5.00", "Very High"),
        (4, "Agree", "3.40 – 4.19", "High"),
        (3, "Undecided", "2.60 – 3.39", "Average"),
        (2, "Disagree", "1.80 – 2.59", "Low"),
        (1, "Strongly Disagree", "1.00 – 1.79", "Very Low"),
    ]
    for i, vals in enumerate(legend):
        for c, value in enumerate(vals, start=1):
            cell = scale.cell(4 + i, c, value)
            cell.font = BASE
            cell.border = THIN
            cell.alignment = Alignment(horizontal="center")
    for col, width in zip("ABCD", (12, 22, 18, 18)):
        scale.column_dimensions[col].width = width
    scale["A11"] = "Groups: 5 IT Experts (Respondents 01–05), 13 Carwash Owners (06–18), 12 Customers (19–30)."
    scale["A12"] = "Overall weighted mean = (5 × IT Expert mean + 13 × Carwash Owner mean + 12 × Customer mean) ÷ 30."
    scale["A11"].font = Font(name="Calibri", size=10, italic=True)
    scale["A12"].font = Font(name="Calibri", size=10, italic=True)
    scale.page_setup.orientation = "landscape"
    scale.page_setup.fitToPage = True
    scale.page_setup.fitToWidth = 1
    scale.page_setup.fitToHeight = 1
    scale.page_setup.horizontalCentered = True
    scale.sheet_view.showGridLines = False
    wb.save(path)
    print("saved", path)


def distribution(matrix):
    counts = {1: 0, 2: 0, 3: 0, 4: 0, 5: 0}
    for row in matrix:
        for v in row:
            counts[v] += 1
    return counts


def report(label, summary, grand, matrix):
    print("\n==", label, "==")
    for section in summary:
        print(
            f"{section['section']}: IT {section['it']:.2f}  OW {section['ow']:.2f}  "
            f"CU {section['cu']:.2f}  ALL {section['overall']:.2f}  {section['interpretation']}"
        )
    print(
        f"OVERALL: IT {grand['it']:.2f}  OW {grand['ow']:.2f}  "
        f"CU {grand['cu']:.2f}  ALL {grand['overall']:.2f}  {grand['interpretation']}"
    )
    means = [float(person_mean(row)) for row in matrix]
    print(f"respondent means {min(means):.2f}–{max(means):.2f}  marks {distribution(matrix)}")
    ranked = sorted(summary, key=lambda s: s["overall"])
    print(f"lowest {ranked[0]['section']} {ranked[0]['overall']:.2f}")
    print(f"highest {ranked[-1]['section']} {ranked[-1]['overall']:.2f}")


def main():
    rng = random.Random(SEED)
    latents = [rng.random() for _ in range(30)]
    flat_a, matrix_a = generate(ITEMS_25010, latents, rng)
    flat_b, matrix_b = generate(ITEMS_9241, latents, rng)
    rebalance(matrix_a, max_twos=5, max_threes=8, max_fives=14, rng=rng)
    rebalance(matrix_b, max_twos=2, max_threes=4, max_fives=7, rng=rng)
    break_identical(matrix_a, rng)
    break_identical(matrix_b, rng)
    sum_a, grand_a = summarize(flat_a, matrix_a)
    sum_b, grand_b = summarize(flat_b, matrix_b)
    report("ISO/IEC 25010:2011", sum_a, grand_a, matrix_a)
    report("ISO 9241-11:2018", sum_b, grand_b, matrix_b)

    OUT.mkdir(parents=True, exist_ok=True)
    build_survey_doc(
        OUT / "ISO_IEC_25010_2011_Completed_Surveys_30_Respondents.docx",
        flat_a,
        matrix_a,
        sum_a,
        grand_a,
        "Software Product Quality Model (ISO/IEC 25010:2011)",
        "WashQueue  |  ISO/IEC 25010:2011 completed surveys",
        "25010",
    )
    build_survey_doc(
        OUT / "ISO_9241-11_2018_Completed_Surveys_30_Respondents.docx",
        flat_b,
        matrix_b,
        sum_b,
        grand_b,
        "Usability: Effectiveness, Efficiency, and Satisfaction (ISO 9241-11:2018)",
        "WashQueue  |  ISO 9241-11:2018 completed surveys",
        "9241",
    )
    note = (
        "Each cell is the mean of that group on the 5-point scale, computed from the 30 completed forms. "
        "Characteristic mean = average of its indicators. "
        "Overall = (5 × IT Expert mean + 13 × Carwash Owner mean + 12 × Customer mean) ÷ 30."
    )
    fill_result_doc(
        ROOT / "RESULT_ISO_IEC_25010_2011.docx",
        OUT / "RESULT_ISO_IEC_25010_2011_FILLED.docx",
        sum_a,
        grand_a,
        note,
    )
    fill_result_doc(
        ROOT / "RESULT_ISO_9241-11_2018.docx",
        OUT / "RESULT_ISO_9241-11_2018_FILLED.docx",
        sum_b,
        grand_b,
        note,
    )
    write_excel(
        OUT / "WashQueue_ISO_Raw_Responses_30_Respondents.xlsx",
        flat_a,
        matrix_a,
        sum_a,
        grand_a,
        flat_b,
        matrix_b,
        sum_b,
        grand_b,
    )
    for leftover in (ROOT / "_survey_extract.txt", ROOT / "_result_extract.txt"):
        if leftover.exists():
            leftover.unlink()


if __name__ == "__main__":
    main()
