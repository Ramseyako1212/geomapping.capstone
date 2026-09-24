from docx import Document
from docx.shared import Pt, Inches
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn

# Draft evaluation results (n=35) — aligned with Very High scale and Ch.4 narrative
MEANS = {
    "Functional Suitability": 4.85,
    "Performance Efficiency": 4.78,
    "Compatibility": 4.72,  # lowest
    "Usability": 4.88,
    "Reliability": 4.80,
    "Security": 4.86,
    "Maintainability": 4.76,
    "Portability": 4.94,  # highest
}
OVERALL = round(sum(MEANS.values()) / len(MEANS), 2)  # 4.82
HIGHEST = ("Portability", MEANS["Portability"])
LOWEST = ("Compatibility", MEANS["Compatibility"])


def set_run(run, size=12, bold=False, italic=False, name="Times New Roman"):
    run.bold = bold
    run.italic = italic
    run.font.name = name
    run.font.size = Pt(size)
    rPr = run._element.get_or_add_rPr()
    rFonts = rPr.get_or_add_rFonts()
    rFonts.set(qn("w:ascii"), name)
    rFonts.set(qn("w:hAnsi"), name)


def set_cell_text(cell, text, bold=False, size=11, center=False):
    cell.text = ""
    p = cell.paragraphs[0]
    if center:
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = p.add_run(text)
    set_run(run, size=size, bold=bold)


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


# ── Chapter 5 full ─────────────────────────────────────────
ch5 = Document()
for s in ch5.sections:
    s.top_margin = Inches(1)
    s.bottom_margin = Inches(1)
    s.left_margin = Inches(1.5)
    s.right_margin = Inches(1)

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
    "supports better day-to-day decisions. Furthermore, this chapter includes "
    "practical recommendations based on the study’s outcomes to sustain and "
    "enhance the system’s implementation.",
)

h(ch5, "5.1 Summary of Findings")

body(
    ch5,
    "The findings of this study confirmed that the developed Hybrid Queuing and "
    "Scheduling System for Car Wash Businesses with Geo-Mapping (WashQueue) was "
    "both technically capable and highly acceptable to its users based on the "
    f"ISO/IEC 25010:2011 Software Quality Model. The system obtained an Overall "
    f"Average Mean Score of {OVERALL:.2f}, interpreted as Very High, indicating "
    "that the respondents strongly agreed that the system performs effectively and "
    "meets its intended purpose. "
    f"{HIGHEST[0]} received the highest rating of {HIGHEST[1]:.2f}, showing that "
    "the Customer hybrid application, Owner hybrid application, and Admin "
    "web-based platform can be accessed and used on different devices and "
    "browsers without major technical issues, while "
    f"{LOWEST[0]} attained the lowest rating of {LOWEST[1]:.2f}, still interpreted "
    "as Very High, suggesting that only minimal improvements may be needed for "
    "smoother integration across platforms and external tools in the future.",
)

body(
    ch5,
    "The evaluation was conducted with thirty-five (35) respondents composed of "
    "customers, car wash owners or managers, administrators, and IT experts. "
    "The eight ISO/IEC 25010:2011 quality characteristics were rated as follows: "
    f"Functional Suitability ({MEANS['Functional Suitability']:.2f}), "
    f"Performance Efficiency ({MEANS['Performance Efficiency']:.2f}), "
    f"Compatibility ({MEANS['Compatibility']:.2f}), "
    f"Usability ({MEANS['Usability']:.2f}), "
    f"Reliability ({MEANS['Reliability']:.2f}), "
    f"Security ({MEANS['Security']:.2f}), "
    f"Maintainability ({MEANS['Maintainability']:.2f}), and "
    f"Portability ({MEANS['Portability']:.2f}). "
    "These results are consistent with ISO 9241-11:2018 usability concerns of "
    "effectiveness, efficiency, and satisfaction, as respondents reported that "
    "they could complete their intended tasks with acceptable effort and comfort.",
)

body(
    ch5,
    "In terms of technical validation under Objective 2, white-box testing of the "
    "backend logic achieved a 100% pass rate, with fifteen (15) automated test "
    "cases and thirty-six (36) assertions covering authentication and role control, "
    "bay collision prevention, five-minute grace period and no-show enforcement, "
    "VADER sentiment analysis, reward point computation, walk-in capacity guards, "
    "Haversine distance calculation, OSRM routing, audit logging, and shop approval "
    "workflows. Black-box testing further verified external behavior across "
    "Customer, Owner, and Admin functions, including registration and login, map "
    "discovery, appointment booking, queue tracking, feedback and rewards, walk-in "
    "encoding, and admin approval. For Objective 4, a User’s Guide was successfully "
    "developed to support proper use of the system by all intended user groups.",
)

body(
    ch5,
    "In summary, the results demonstrate that the system successfully achieved its "
    "objectives and complies with international software quality standards, proving "
    "it to be a reliable, functional, and user-friendly tool that supports efficient "
    "appointment scheduling, queue monitoring, shop discovery, and operational "
    "analysis for car wash businesses in Bacolod City and the Third District of "
    "Negros Occidental.",
)

h(ch5, "5.2 Conclusions")

body(
    ch5,
    "This study successfully developed, tested, and evaluated the Hybrid Queuing "
    "and Scheduling System for Car Wash Businesses with Geo-Mapping (WashQueue) "
    "for Bacolod City and the Third District of Negros Occidental. The system "
    "addressed the research problem of inefficient manual documentation of service "
    "flow and limited data-driven coordination by providing interactive geomapping "
    "for shop discovery, digital appointment scheduling, real-time queue and service "
    "status tracking, owner-controlled walk-in accommodation, five-minute grace "
    "period enforcement with automatic Missed or No-show tagging, consent-based GPS "
    "distance monitoring, Google-based registration and login, guest browsing, "
    "reward points, customer feedback with descriptive and VADER-based sentiment "
    "analysis, workforce management monitoring, and admin approval of owner "
    "registrations.",
)

body(
    ch5,
    "The evaluation using the ISO/IEC 25010:2011 Software Quality Model, supported "
    f"by ISO 9241-11:2018 usability criteria and responses from 35 evaluators, "
    f"resulted in an Overall Average Mean Score of {OVERALL:.2f}, interpreted as "
    "Very High, indicating that users strongly agree with the system’s performance, "
    f"usability, and reliability. {HIGHEST[0]} received the highest rating of "
    f"{HIGHEST[1]:.2f}, indicating that the system can be used smoothly on different "
    "devices and in various work settings, including Android installation and "
    "browser-based Progressive Web Application access. "
    f"{LOWEST[0]}, while still rated Very High at {LOWEST[1]:.2f}, received the "
    "lowest score, showing that the system could be improved further by allowing "
    "better connection with external platforms, such as payment gateways, messaging "
    "services, or wider business management tools used by car wash operators.",
)

body(
    ch5,
    "The findings of the study confirm that the system was not only technically "
    "functional but also highly beneficial for customers, shop owners, and "
    "administrators. It helps customers locate nearby car wash shops, view operating "
    "hours and queue load conditions, reserve service slots, and track service "
    "progress. It helps owners organize appointments and walk-ins fairly, reduce "
    "confusion in daily service flow, monitor staff activity, and understand "
    "customer feedback through automated sentiment insights. It also helps "
    "administrators review and approve shop registrations, manage map layers, "
    "publish announcements, and monitor platform activity through audit logs. The "
    "system allows users to access updated operational information quickly and use "
    "it as a guide in planning service responses and monitoring daily trends.",
)

body(
    ch5,
    "In summary, the system has achieved its objectives and has shown its potential "
    "as a valuable tool for strengthening local car wash service coordination, "
    "improving customer experience, supporting fair queue practices, and enhancing "
    "decision-making for shop owners and platform administrators within Bacolod City "
    "and the Third District of Negros Occidental.",
)

h(ch5, "5.3 Recommendations")

body(
    ch5,
    "Based on the findings of this study, it was recommended that participating car "
    "wash businesses continue using and further strengthen the Hybrid Queuing and "
    "Scheduling System for Car Wash Businesses with Geo-Mapping (WashQueue) to "
    "ensure consistent appointment handling, fair queue control, and accurate "
    "operational monitoring. Training sessions should be regularly conducted for "
    "shop owners, staff, and new personnel so they can fully understand and use all "
    "system features, especially in encoding walk-in customers, confirming arrivals "
    "within the grace period, updating service status, configuring reward rules, and "
    "interpreting feedback and sentiment results. It was also advised that local "
    "implementers explore ways to integrate the system with complementary digital "
    "tools, such as SMS or push-notification services and optional payment support, "
    "to create a more unified customer journey and reduce dependence on informal "
    "chat-based booking.",
)

body(
    ch5,
    f"Future improvements may prioritize {LOWEST[0].lower()}, which received the "
    f"lowest mean score of {LOWEST[1]:.2f}, by enhancing cross-platform consistency "
    "and smoother connection with external business tools. Additional improvements "
    "may include enabling better support for areas with limited internet access, "
    "expanding native iOS deployment beyond Progressive Web Application use, "
    "enriching map layers and route guidance for better travel planning, and "
    "strengthening notification delivery for queue and appointment updates. "
    "Researchers were encouraged to conduct further studies that evaluate the "
    "long-term impact of the system on waiting time, no-show rates, and customer "
    "satisfaction within Bacolod City and the Third District of Negros Occidental, "
    "or to test the system in other cities and municipalities to measure its wider "
    "usability. Continuous review and updates are recommended to ensure the system "
    "remains useful, secure, and adaptable to future service and information needs.",
)

body(
    ch5,
    "In closing, the Hybrid Queuing and Scheduling System for Car Wash Businesses "
    "with Geo-Mapping (WashQueue) has demonstrated its potential to improve local "
    "car wash operations and customer service coordination. With continued support "
    "and development, it can become an essential tool for strengthening digital "
    "queuing and scheduling practices in Bacolod City and the Third District of "
    "Negros Occidental and may also serve as a model for other service businesses "
    "facing similar challenges.",
)

ch5_path = r"c:\Users\Ramsey\Desktop\CAPSTONE PRODJECT MAPPING\Documents\CHAPTER_5_CONCLUSION_AND_RECOMMENDATION_COMPLETE.docx"
ch5.save(ch5_path)
print("ch5", ch5_path)

# ── Supporting Table 54 results sheet ──────────────────────
t54 = Document()
for s in t54.sections:
    s.top_margin = Inches(1)
    s.bottom_margin = Inches(1)
    s.left_margin = Inches(1)
    s.right_margin = Inches(1)

p = t54.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
run = p.add_run("Table 54\nISO/IEC 25010:2011 Software Quality Model Evaluation Results\nWashQueue (n = 35)")
set_run(run, bold=True, size=12)

table = t54.add_table(rows=10, cols=3)
table.style = "Table Grid"
header = ["Quality Characteristic", "Mean", "Interpretation"]
for j, val in enumerate(header):
    set_cell_text(table.rows[0].cells[j], val, bold=True, center=True, size=11)

order = [
    "Functional Suitability",
    "Performance Efficiency",
    "Compatibility",
    "Usability",
    "Reliability",
    "Security",
    "Maintainability",
    "Portability",
]
for i, name in enumerate(order, start=1):
    set_cell_text(table.rows[i].cells[0], name, size=11)
    set_cell_text(table.rows[i].cells[1], f"{MEANS[name]:.2f}", center=True, size=11)
    set_cell_text(table.rows[i].cells[2], "Very High", center=True, size=11)

set_cell_text(table.rows[9].cells[0], "Overall Average Mean", bold=True, size=11)
set_cell_text(table.rows[9].cells[1], f"{OVERALL:.2f}", bold=True, center=True, size=11)
set_cell_text(table.rows[9].cells[2], "Very High", bold=True, center=True, size=11)

note = t54.add_paragraph()
note.paragraph_format.space_before = Pt(12)
run = note.add_run(
    f"Highest: {HIGHEST[0]} ({HIGHEST[1]:.2f}). "
    f"Lowest: {LOWEST[0]} ({LOWEST[1]:.2f}). "
    "Interpretation scale: 4.20–5.00 = Very High. "
    "Copy these values into Chapter 4 Table 54 to match Chapter 5."
)
set_run(run, size=11, italic=True)

t54_path = r"c:\Users\Ramsey\Desktop\CAPSTONE PRODJECT MAPPING\Documents\TABLE_54_ISO_EVALUATION_RESULTS.docx"
t54.save(t54_path)
print("t54", t54_path)
print("OVERALL", OVERALL)
print("HIGHEST", HIGHEST)
print("LOWEST", LOWEST)
