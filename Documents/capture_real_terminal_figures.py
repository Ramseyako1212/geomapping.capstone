"""
Capture REAL Windows PowerShell windows running Jest / type commands.
Replaces the fake editor/terminal PNGs in Documents/whitebox-figures.
"""
from __future__ import annotations

import ctypes
import importlib.util
import os
import subprocess
import sys
import time
from ctypes import wintypes
from pathlib import Path

from PIL import ImageGrab

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "packages" / "backend"
OUT_DIR = ROOT / "Documents" / "whitebox-figures"
SCRATCH = ROOT / "Documents" / "whitebox-figures" / "_capture"
CREATE_NEW_CONSOLE = 0x00000010
SW_RESTORE = 9
SW_SHOW = 5
HWND_TOP = 0

user32 = ctypes.windll.user32
dwmapi = ctypes.windll.dwmapi
user32.SetProcessDPIAware()

WNDENUMPROC = ctypes.WINFUNCTYPE(ctypes.c_bool, wintypes.HWND, wintypes.LPARAM)


class RECT(ctypes.Structure):
    _fields_ = [
        ("left", ctypes.c_long),
        ("top", ctypes.c_long),
        ("right", ctypes.c_long),
        ("bottom", ctypes.c_long),
    ]


def load_cases():
    path = ROOT / "Documents" / "build_jest_whitebox_figures.py"
    spec = importlib.util.spec_from_file_location("fig", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod.CASES


def find_hwnd(title: str) -> int | None:
    found = []

    def cb(hwnd, _lparam):
        if not user32.IsWindowVisible(hwnd):
            return True
        buf = ctypes.create_unicode_buffer(512)
        user32.GetWindowTextW(hwnd, buf, 512)
        if title.lower() in buf.value.lower():
            found.append(hwnd)
        return True

    user32.EnumWindows(WNDENUMPROC(cb), 0)
    return found[0] if found else None


def window_rect(hwnd: int) -> tuple[int, int, int, int]:
    rect = RECT()
    # Visible frame without Win11 drop shadow
    DWMWA_EXTENDED_FRAME_BOUNDS = 9
    hr = dwmapi.DwmGetWindowAttribute(
        wintypes.HWND(hwnd),
        ctypes.c_uint(DWMWA_EXTENDED_FRAME_BOUNDS),
        ctypes.byref(rect),
        ctypes.sizeof(rect),
    )
    if hr != 0 or rect.right <= rect.left:
        user32.GetWindowRect(hwnd, ctypes.byref(rect))
    return rect.left, rect.top, rect.right, rect.bottom


def place_and_focus(hwnd: int) -> None:
    user32.ShowWindow(hwnd, SW_RESTORE)
    user32.SetWindowPos(hwnd, HWND_TOP, 40, 40, 1280, 820, 0x0040)
    user32.SetForegroundWindow(hwnd)
    time.sleep(0.45)


def crop_empty_bottom(img):
    from PIL import Image as PILImage
    px = img.convert("RGB")
    w, h = px.size
    pixels = px.load()
    last = int(h * 0.35)
    for y in range(h - 8, 80, -1):
        bright = 0
        for x in range(8, w - 8, 6):
            r, g, b = pixels[x, y]
            if r + g + b > 70:
                bright += 1
                if bright >= 3:
                    last = y
                    break
        if last != int(h * 0.35) and bright >= 3:
            break
    bottom = min(h, last + 36)
    return px.crop((0, 0, w, max(bottom, 220)))


def screenshot_hwnd(hwnd: int, dest: Path) -> bool:
    place_and_focus(hwnd)
    left, top, right, bottom = window_rect(hwnd)
    if right - left < 200 or bottom - top < 150:
        return False
    img = ImageGrab.grab(bbox=(left, top, right, bottom), all_screens=True)
    img = crop_empty_bottom(img)
    dest.parent.mkdir(parents=True, exist_ok=True)
    img.save(dest, "PNG")
    return dest.exists() and dest.stat().st_size > 8000


def ps_literal(text: str) -> str:
    return "'" + text.replace("'", "''") + "'"


def write_runner(path: Path, title: str, body: str) -> None:
    done = SCRATCH / "done.flag"
    script = f"""
$Host.UI.RawUI.WindowTitle = {ps_literal(title)}
try {{
  $Host.UI.RawUI.BufferSize = New-Object System.Management.Automation.Host.Size(140, 4000)
}} catch {{}}
try {{
  $Host.UI.RawUI.WindowSize = New-Object System.Management.Automation.Host.Size(120, 38)
}} catch {{}}
$Host.UI.RawUI.ForegroundColor = 'Gray'
$Host.UI.RawUI.BackgroundColor = 'Black'
Clear-Host
cd {ps_literal(str(BACKEND))}
{body}
Set-Content -Path {ps_literal(str(done))} -Value 'done'
Start-Sleep -Seconds 12
"""
    path.write_text(script, encoding="utf-8")


def run_window(title: str, body: str, dest: Path, wait_s: float = 25) -> bool:
    SCRATCH.mkdir(parents=True, exist_ok=True)
    done = SCRATCH / "done.flag"
    if done.exists():
        done.unlink()
    runner = SCRATCH / "run.ps1"
    write_runner(runner, title, body)
    proc = subprocess.Popen(
        [
            "powershell.exe",
            "-NoLogo",
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            str(runner),
        ],
        creationflags=CREATE_NEW_CONSOLE,
        cwd=str(BACKEND),
    )
    hwnd = None
    deadline = time.time() + wait_s
    while time.time() < deadline:
        hwnd = find_hwnd(title)
        if hwnd and done.exists():
            time.sleep(0.8)
            ok = screenshot_hwnd(hwnd, dest)
            try:
                proc.terminate()
            except Exception:
                pass
            return ok
        time.sleep(0.25)
    # last try even if done flag missed
    hwnd = find_hwnd(title) or hwnd
    ok = False
    if hwnd:
        ok = screenshot_hwnd(hwnd, dest)
    try:
        proc.kill()
    except Exception:
        pass
    return ok


def source_select(start: int, end: int) -> str:
    skip = max(0, start - 1)
    take = max(1, end - start + 1)
    return f"Select-Object -Skip {skip} -First {take}"


def capture_case(case: dict) -> dict[str, bool]:
    wid = case["id"]
    test_rel = Path(case["test_file"]).name
    test_path = ROOT / case["test_file"]
    src_path = ROOT / case["source_file"]
    src_name = src_path.name
    skip = max(0, case["source_start"] - 1)
    take = min(42, max(1, case["source_end"] - case["source_start"] + 1))
    extra = ""
    if wid == "WB07":
        extra = (
            f"Write-Host ''; Get-Content -LiteralPath {ps_literal(str(src_path))} | "
            "Select-Object -Skip 120 -First 36"
        )

    results = {}

    body_test = f"""
Write-Host 'PS packages\\backend>' -NoNewline -ForegroundColor DarkGreen
Write-Host ' Get-Content .\\tests\\Whitebox\\{test_rel}'
Get-Content -LiteralPath {ps_literal(str(test_path))}
"""
    results["script"] = run_window(
        f"WashQueue {wid} test script",
        body_test,
        OUT_DIR / f"{wid}_1_test_script.png",
        wait_s=18,
    )

    body_src = f"""
Write-Host 'PS packages\\backend>' -NoNewline -ForegroundColor DarkGreen
Write-Host ' Get-Content .\\{src_path.relative_to(BACKEND)} | {source_select(case["source_start"], case["source_end"])}'
Get-Content -LiteralPath {ps_literal(str(src_path))} | Select-Object -Skip {skip} -First {take}
{extra}
"""
    results["source"] = run_window(
        f"WashQueue {wid} source",
        body_src,
        OUT_DIR / f"{wid}_2_source_code.png",
        wait_s=18,
    )

    body_jest = f"""
Write-Host 'PS packages\\backend>' -NoNewline -ForegroundColor DarkGreen
Write-Host ' {case["cmd"]}'
{case["cmd"]}
Write-Host ''
"""
    results["result"] = run_window(
        f"WashQueue {case['cmd']}",
        body_jest,
        OUT_DIR / f"{wid}_3_jest_result.png",
        wait_s=55,
    )
    return results


def capture_all_suite() -> bool:
    body = """
Write-Host 'PS packages\\backend>' -NoNewline -ForegroundColor DarkGreen
Write-Host ' npm run test:whitebox'
npm run test:whitebox
Write-Host ''
"""
    return run_window(
        "WashQueue npm run test:whitebox",
        body,
        OUT_DIR / "ALL_test_whitebox_result.png",
        wait_s=70,
    )


def main() -> int:
    only = [a.upper() for a in sys.argv[1:] if a.upper().startswith("WB") or a.upper() == "ALL"]
    cases = load_cases()
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    failed = []
    for case in cases:
        if only and case["id"] not in only and "ALL" not in only:
            continue
        print(f"Capturing {case['id']} ...", flush=True)
        res = capture_case(case)
        print(" ", res, flush=True)
        if not all(res.values()):
            failed.append(case["id"])
    if not only or "ALL" in only or not only:
        print("Capturing full suite ...", flush=True)
        ok = capture_all_suite()
        print("  ALL", ok, flush=True)
        if not ok:
            failed.append("ALL")
    print("Failed:" , failed or "none")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
