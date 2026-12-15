"""Browser-level smoke test. Optional dev dependency: pip install playwright."""
import csv
import io
import os
from pathlib import Path
import re
import subprocess
import tempfile

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
SCREENSHOTS = os.getenv("FARMTRACK_SCREENSHOTS")


def run():
    with tempfile.TemporaryDirectory(prefix="farmtrack-e2e-") as directory:
        env = dict(os.environ, PORT="0", HOST="127.0.0.1", DATABASE_PATH=str(Path(directory) / "test.sqlite"), COOKIE_SECURE="0")
        env.pop("APP_ORIGIN", None)
        with subprocess.Popen(["node", "server.mjs"], cwd=ROOT, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True) as server:
            try:
                for _ in range(20):
                    line = server.stdout.readline()
                    found = re.search(r"http://127\.0\.0\.1:\d+", line)
                    if found:
                        base = found.group(0)
                        break
                    if server.poll() is not None:
                        raise RuntimeError(f"Server exited: {line}")
                else:
                    raise RuntimeError("Server did not start")
                with sync_playwright() as pw:
                    executable = os.getenv("CHROMIUM_EXECUTABLE")
                    browser = pw.chromium.launch(headless=True, **({"executable_path": executable} if executable else {}))
                    context = browser.new_context(viewport={"width": 1440, "height": 1000}, accept_downloads=True)
                    page = context.new_page()
                    errors = []
                    page.on("pageerror", lambda error: errors.append(str(error)))
                    page.on("dialog", lambda dialog: dialog.accept())
                    page.goto(base)
                    page.get_by_role("button", name="Create an account").click()
                    if SCREENSHOTS:
                        Path(SCREENSHOTS).mkdir(parents=True, exist_ok=True)
                        page.screenshot(path=str(Path(SCREENSHOTS) / "signin.png"), full_page=True)
                    page.get_by_label("Full name").fill("Demo Farmer")
                    page.get_by_label("Email address").fill("farmer@example.com")
                    page.get_by_label("Password").fill("testPass123!")
                    page.get_by_role("button", name="Create account", exact=True).click()
                    expect(page).to_have_url(re.compile("/dashboard.html$"))
                    expect(page.get_by_role("heading", name="Farm overview")).to_be_visible()
                    page.get_by_role("link", name="My lands").click()
                    form = page.locator("#land-form")
                    form.get_by_label("Land name").fill("North Field")
                    form.get_by_label("Area (hectares)").fill("2.5")
                    form.get_by_label("Soil type").fill("Loam")
                    form.get_by_label("Crop").fill("Wheat")
                    form.get_by_label("Irrigation").fill("Drip")
                    form.get_by_label("Location").fill("Village")
                    form.get_by_role("button", name="Save land").click()
                    expect(page.get_by_role("heading", name="North Field")).to_be_visible()
                    page.get_by_role("button", name="Edit North Field").click()
                    form.get_by_label("Land name").fill("East Field")
                    form.get_by_role("button", name="Save land").click()
                    expect(page.get_by_role("heading", name="East Field")).to_be_visible()
                    page.get_by_role("link", name="Activity tracker").click()
                    entry = page.locator("#entry-form")
                    entry.get_by_label("Land").select_option(label="East Field · Wheat")
                    entry.get_by_label("Category").select_option("Sowing")
                    entry.get_by_label("Description").fill("Sown today")
                    entry.get_by_role("button", name="Save record").click()
                    expect(page.locator("#entry-table").get_by_text("Sown today")).to_be_visible()
                    entry.get_by_label("Land").select_option(label="East Field · Wheat")
                    entry.get_by_label("Type").select_option("expense")
                    entry.get_by_label("Category").select_option("Seeds")
                    entry.get_by_label("Amount").fill("150.25")
                    entry.get_by_label("Description").fill("Seeds invoice")
                    entry.get_by_role("button", name="Save record").click()
                    expect(page.locator("#entry-table").get_by_text("Seeds invoice")).to_be_visible()
                    entry.get_by_label("Land").select_option(label="East Field · Wheat")
                    entry.get_by_label("Type").select_option("income")
                    entry.get_by_label("Category").select_option("Crop sale")
                    entry.get_by_label("Amount").fill("600")
                    entry.get_by_label("Description").fill("Crop sold")
                    entry.get_by_role("button", name="Save record").click()
                    expect(page.locator("#entry-table").get_by_text("Crop sold")).to_be_visible()
                    page.get_by_role("button", name="Edit Seeds").click()
                    entry.get_by_label("Amount").fill("200")
                    entry.get_by_role("button", name="Update record").click()
                    expect(page.locator("#entry-table").get_by_text("₹200.00")).to_be_visible()
                    page.get_by_role("link", name="Profit & loss").click()
                    expect(page.locator(".metric").filter(has_text="Net profit").get_by_text("₹400.00")).to_be_visible()
                    expect(page.get_by_role("heading", name="Land profitability")).to_be_visible()
                    page.get_by_role("link", name="Overview").click()
                    expect(page.locator(".metric").filter(has_text="Net profit").get_by_text("₹400.00")).to_be_visible()
                    if SCREENSHOTS:
                        page.screenshot(path=str(Path(SCREENSHOTS) / "dashboard.png"), full_page=True)
                    page.get_by_role("link", name="Reports", exact=True).click()
                    page.locator("#filters").get_by_label("Type").select_option("expense")
                    page.get_by_role("button", name="Apply filters").click()
                    expect(page.locator("#entry-table").get_by_text("Seeds invoice")).to_be_visible()
                    expect(page.locator("#entry-table").get_by_text("Crop sold")).to_have_count(0)
                    with page.expect_download() as download:
                        page.get_by_role("link", name="Export CSV").click()
                    contents=Path(download.value.path()).read_text(encoding="utf-8-sig")
                    exported=list(csv.DictReader(io.StringIO(contents)))
                    assert len(exported)==1 and exported[0]["Amount (INR)"]=="200.00"
                    page.get_by_role("link", name="Activity tracker").click()
                    page.get_by_role("button", name="Delete Sowing").click()
                    expect(page.locator("#entry-table").get_by_text("Sown today")).to_have_count(0)
                    page.get_by_role("link", name="My lands").click()
                    page.get_by_role("button", name="Delete East Field").click()
                    expect(page.locator("#notice")).to_contain_text("Delete or reassign")
                    # Reload: both the session and land data persist.
                    page.reload()
                    expect(page.get_by_role("heading", name="East Field")).to_be_visible()
                    page.set_viewport_size({"width": 390, "height": 844})
                    page.get_by_role("link", name="Overview").click()
                    expect(page.locator(".metric").filter(has_text="Net profit").get_by_text("₹400.00")).to_be_visible()
                    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), "Mobile horizontal overflow"
                    if SCREENSHOTS:
                        page.screenshot(path=str(Path(SCREENSHOTS) / "mobile.png"), full_page=True)
                    page.evaluate("navigator.serviceWorker.ready")
                    page.wait_for_function("!!navigator.serviceWorker.controller")
                    cache_urls=page.evaluate("async () => {const names=await caches.keys();return (await Promise.all(names.map(async n => (await (await caches.open(n)).keys()).map(r=>r.url)))).flat()}")
                    assert not any("/api/" in url for url in cache_urls), "Private API response cached"
                    context.set_offline(True)
                    page.reload(wait_until="domcontentloaded")
                    expect(page.get_by_role("heading", name="FarmTrack is unavailable")).to_be_visible()
                    expect(page.get_by_text("East Field", exact=True)).to_have_count(0)
                    context.set_offline(False)
                    page.get_by_role("link", name="Try again").click()
                    expect(page.locator(".metric").filter(has_text="Net profit").get_by_text("₹400.00")).to_be_visible()
                    page.get_by_role("button", name="Sign out").click()
                    expect(page.get_by_role("heading", name="Welcome back")).to_be_visible()
                    page.get_by_label("Email address").fill("farmer@example.com")
                    page.get_by_label("Password").fill("testPass123!")
                    page.get_by_role("button", name="Sign in", exact=True).click()
                    expect(page.locator(".metric").filter(has_text="Net profit").get_by_text("₹400.00")).to_be_visible()
                    assert not errors, errors
                    context.close()
                    browser.close()
                    print("Browser smoke passed: account, land CRUD, ledger, edits, filters, CSV, mobile, offline shell, session persistence.")
            finally:
                server.terminate()
                try:
                    server.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    server.kill()


if __name__ == "__main__":
    run()
