"""Exercise the local pilot against a real Neko Chromium container."""
import os
import subprocess

from playwright.sync_api import sync_playwright

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(args=["--no-sandbox"])
    page = browser.new_page(viewport={"width": 420, "height": 840})
    page.add_init_script("""localStorage.setItem('cc-channels-guest-profiles-v1',
        JSON.stringify([['https://x.com/', 'X']]))""")
    page.goto("http://127.0.0.1:8090/channels")
    page.wait_for_function("Boolean(window.CCBrowserPilot)")
    page.locator('[data-lane="socials"] .lock-face').click()
    page.get_by_label("Test browser password").fill(os.environ["NEKO_ADMIN_PASSWORD"])
    page.get_by_role("button", name="Connect browser").click()
    page.get_by_text("Browser connected.", exact=True).wait_for(timeout=60000)
    page.wait_for_function("""() => {
        const video = document.querySelector('.cc-browser-stage video');
        return video && video.videoWidth > 0 && video.srcObject?.getAudioTracks().length > 0;
    }""", timeout=30000)
    page.evaluate("""() => {
        const setActive = window.CCEQEngine.setExternalAudioActive;
        window.browserAudioTransitions = [];
        window.CCEQEngine.setExternalAudioActive = active => {
          window.browserAudioTransitions.push(active);
          setActive(active);
        };
    }""")
    page.get_by_role("button", name="Enable browser sound", exact=True).click()
    page.get_by_text("Browser sound enabled.", exact=True).wait_for()
    assert page.evaluate("window.browserAudioTransitions.length === 0")
    with subprocess.Popen(
        ["docker", "compose", "-f", "browser-pilot/compose.yaml", "exec", "-T", "browser",
         "gst-launch-1.0", "-q", "audiotestsrc", "num-buffers=175", "volume=0.25",
         "!", "audioconvert", "!", "pulsesink"],
    ) as tone:
        page.wait_for_function("window.browserAudioTransitions.includes(true)", timeout=15000)
        assert tone.wait(timeout=15) == 0
    page.wait_for_function("window.browserAudioTransitions.at(-1) === false", timeout=10000)
    page.get_by_role("button", name="Expand", exact=True).click()
    page.wait_for_function("""document.fullscreenElement ||
        document.querySelector('#social-content-viewer').classList.contains('cc-browser-expanded')""")
    page.locator("#social-content-close").click()
    page.wait_for_function("!document.querySelector('.cc-browser-pane')")
    browser.close()
