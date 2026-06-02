#!/usr/bin/env python3
"""Strip light-theme scaffold/AppBar overrides so global WashQueueTheme applies."""
import re
from pathlib import Path

LIB = Path(__file__).resolve().parents[1] / "lib"

CARD_WHITE = re.compile(
    r"decoration: BoxDecoration\(\s*color: Colors\.white,",
    re.MULTILINE,
)

REPLACEMENTS = [
    (r"backgroundColor: const Color\(0xFFF8FAFC\),\s*\n\s*", ""),
    (r"backgroundColor: Color\(0xFFF8FAFC\),\s*\n\s*", ""),
    (r"backgroundColor: Colors\.white,\s*\n\s*elevation: 0,", "elevation: 0,"),
    (r"appBar: AppBar\(\s*\n\s*backgroundColor: Colors\.white,\s*\n", "appBar: AppBar(\n"),
    (
        r"backgroundColor: Colors\.white, foregroundColor: const Color\(0xFF0F172A\), elevation: 0,",
        "elevation: 0,",
    ),
    (r"title: const Text\('([^']+)'\), style: TextStyle\(color: Color\(0xFF0F172A\), fontWeight: FontWeight\.bold\)\)", r"title: const Text('\1')"),
    (r"title: Text\('([^']+)'\), style: TextStyle\(color: Color\(0xFF0F172A\), fontWeight: FontWeight\.bold\)\)", r"title: Text('\1')"),
]

GRADIENT_IMPORT = "import '../../widgets/washqueue/wq_gradient_background.dart';\n"
THEME_IMPORT = "import '../../theme/washqueue_theme.dart';\n"

def depth_to_theme_import(path: Path) -> str:
    rel = path.relative_to(LIB)
    depth = len(rel.parts) - 1
    prefix = "../" * depth
    return f"import '{prefix}theme/washqueue_theme.dart';\nimport '{prefix}widgets/washqueue/wq_gradient_background.dart';\n"

def wrap_scaffold_body(content: str, path: Path) -> str:
    if "WqGradientBackground" in content or "ExploreMapScreen" in path.name:
        return content
    if "return Scaffold(" not in content:
        return content
    # Wrap `body: ` that isn't already in gradient - simple heuristic for ListView/RefreshIndicator
    if re.search(r"body:\s*WqGradientBackground", content):
        return content
    return content

def process_file(path: Path) -> bool:
    text = path.read_text(encoding="utf-8")
    orig = text
    for pat, repl in REPLACEMENTS:
        text = re.sub(pat, repl, text)
    text = CARD_WHITE.sub(
        "decoration: BoxDecoration(\n          color: const Color(0xFF1E293B),\n          border: Border.all(color: Color(0x14FFFFFF)),",
        text,
    )
    text = text.replace(
        "const TextStyle(color: Color(0xFF0F172A)",
        "const TextStyle(color: Color(0xFFF8FAFC)",
    )
    text = text.replace(
        "TextStyle(color: Color(0xFF0F172A)",
        "TextStyle(color: Color(0xFFF8FAFC)",
    )
    text = text.replace(
        "color: Color(0xFF64748B)",
        "color: Color(0xFF94A3B8)",
    )
    if text != orig:
        path.write_text(text, encoding="utf-8")
        return True
    return False

def main():
    changed = 0
    for dart in LIB.rglob("*.dart"):
        if process_file(dart):
            changed += 1
            print("updated", dart.relative_to(LIB))
    print(f"done, {changed} files")

if __name__ == "__main__":
    main()
