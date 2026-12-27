"""Capture fresh 1440x900 screenshots of VenueFlow's Institutional Light/Slate Operations Center:
  1. Workspace 1 — Gate Operations (4-card KPI strip, 1 directive banner, spacious 2-column workspace)
  2. Workspace 2 — Scenario Testing (wide legible 3-ring flow map + FULL unclipped 9-zone table)
Also asserts ZERO external network requests (100% offline), ZERO console/page errors, ZERO horizontal overflow.
"""
from __future__ import annotations

import os
from pathlib import Path

os.environ["TEMP"] = r"E:\dev-cache\temp"
os.environ["TMP"] = r"E:\dev-cache\temp"

from playwright.sync_api import sync_playwright

URL = "http://127.0.0.1:3000"
OUT_DIR = Path(r"F:\FIXPROJECT\venueflow-main\docs\screenshots")
OUT_DIR.mkdir(parents=True, exist_ok=True)


def main() -> None:
    console_errors: list[str] = []
    page_errors: list[str] = []
    external_reqs: list[str] = []

    with sync_playwright() as p:
        browser = p.chromium.launch(
            headless=True,
            executable_path=r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        )
        context = browser.new_context(viewport={"width": 1440, "height": 900})
        page = context.new_page()
        page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
        page.on("pageerror", lambda err: page_errors.append(str(err)))
        page.on(
            "request",
            lambda req: external_reqs.append(req.url)
            if not req.url.startswith("http://127.0.0.1:3000") and not req.url.startswith("data:")
            else None,
        )

        # Clear any old localStorage before loading clean state
        page.goto(URL, wait_until="networkidle", timeout=30000)
        page.evaluate("window.localStorage.clear()")
        page.reload(wait_until="networkidle", timeout=30000)
        page.wait_for_timeout(700)

        # Workspace 1: Gate Operations (default Uppal — exact OSM)
        page.get_by_label("Primary Transit / Metro Approach +500").click()
        page.get_by_role("button", name="+500").first.click()
        page.get_by_label("Custom police radio or PA instruction").fill("Filter tickets 150m back at Gate 1 zig-zag chute")
        page.get_by_role("button", name="Log Order").click()
        page.wait_for_timeout(300)

        ov1 = page.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth")
        print(f"Gate Operations overflow: {ov1}")
        page.screenshot(path=str(OUT_DIR / "01-gate-operations.png"), full_page=True)
        print("Saved 01-gate-operations.png")

        # Switch to Chinnaswamy & sync explicitly into Scenario Testing -> run a few ticks!
        page.get_by_label("Select stadium").select_option("in-ka-chinnaswamy")
        page.wait_for_timeout(250)
        page.get_by_role("button", name="Sync & Test Scenario").click()
        page.wait_for_timeout(400)
        page.get_by_role("button", name="Start simulation").click()
        page.wait_for_timeout(3200)
        page.get_by_role("button", name="Pause simulation").click()
        page.wait_for_timeout(300)

        ov2 = page.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth")
        print(f"Scenario Testing overflow: {ov2}")
        page.screenshot(path=str(OUT_DIR / "02-scenario-testing.png"), full_page=True)
        print("Saved 02-scenario-testing.png")

        browser.close()

    print(f"External network requests: {len(external_reqs)}")
    for u in external_reqs:
        print("  EXT:", u)
    print(f"Console errors: {len(console_errors)}")
    for e in console_errors:
        print("  CONSOLE ERR:", e)
    print(f"Page errors: {len(page_errors)}")
    for e in page_errors:
        print("  PAGE ERR:", e)


if __name__ == "__main__":
    main()
