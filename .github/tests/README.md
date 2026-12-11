# Surround receiver checks

Run `node cc-surround-receiver.test.cjs` and `node cc-eq-surround.test.cjs` from the repository root.

The optional real-browser check requires Python Playwright, FFmpeg and Chromium:
`python .github/tests/surround-browser.py`.
Set CC_TEST_CHROMIUM to an installed Chromium binary and CC_TEST_VENDOR to the
vendored HLS build when testing outside a normal checkout. It uses only generated
audio, a temporary localhost server, the actual receiver and the existing EQ engine.

surround-browser.html is an additional preview fixture for generated audio served
from the verified Icecast check directory. Temporarily expose it as a root asset
in a non-production preview to run it. It is kept under .github/tests so the normal
website has no test page. The Dec 11 browser check passed native AAC/HLS playback
with all six analysis branches carrying signal, the same station audio element and
EQ source, and an active caption-analysis input. This does not test lyric content,
word timing, hardware speaker routing, or production owner-session writes.
