#!/usr/bin/env python3
"""Remove duplicate border: lines introduced by theme migration."""
import re
from pathlib import Path

LIB = Path(__file__).resolve().parents[1] / "lib"

def fix_box_decorations(text: str) -> str:
    # Remove glass border when another border follows in same BoxDecoration block
    text = re.sub(
        r"border: Border\.all\(color: Color\(0x14FFFFFF\)\),\s*\n\s*",
        "",
        text,
    )
    text = re.sub(
        r"border: Border\.all\(color: Color\(0x14FFFFFF\)\),\s*",
        "",
        text,
    )
    # Same-line duplicate: keep only the second border
    text = re.sub(
        r"border: Border\.all\(color: Color\(0x14FFFFFF\)\),\s*borderRadius:",
        "borderRadius:",
        text,
    )
    text = re.sub(
        r",\s*border: Border\.all\(color: const Color\(0xFFE2E8F0\)\)\),\s*border: Border\.all",
        ", border: Border.all",
        text,
    )
    # Fix duplicated border on same line (booking_form)
    while ", border: Border.all" in text and text.count("border: Border.all") > text.count("BoxDecoration("):
        text = re.sub(
            r"(border: Border\.all\([^)]+\)),\s*border: Border\.all",
            r"\1",
            text,
            count=1,
        )
    return text

def fix_file(path: Path) -> bool:
    orig = path.read_text(encoding="utf-8")
    fixed = fix_box_decorations(orig)
    # Per-BoxDecoration: if still multiple borders in a block, keep last only
    def dedupe_block(m):
        block = m.group(0)
        borders = list(re.finditer(r"border: Border\.all\([^)]+\),?", block))
        if len(borders) <= 1:
            return block
        for b in borders[:-1]:
            block = block.replace(b.group(0), "", 1)
        return block

    fixed = re.sub(
        r"BoxDecoration\([^)]*(?:\([^)]*\)[^)]*)*\)",
        dedupe_block,
        fixed,
        flags=re.DOTALL,
    )
    if fixed != orig:
        path.write_text(fixed, encoding="utf-8")
        return True
    return False

def main():
    n = 0
    for dart in LIB.rglob("*.dart"):
        if fix_file(dart):
            n += 1
            print("fixed", dart.relative_to(LIB))
    print(f"done {n} files")

if __name__ == "__main__":
    main()
