# CyberCrowd Radio browser pilot

This is a private, local test of a real browser inside Channels. It uses the
existing saved-link dialog, Neko's Chromium container and Apache-licensed
JavaScript client. The production website does not load the pilot bundle.

On a Linux machine with Docker Compose, set two distinct random values in
`NEKO_ADMIN_PASSWORD` and `NEKO_VIEWER_PASSWORD`. From the repository root, run
`docker compose -f browser-pilot/compose.yaml up --build` and open
`http://127.0.0.1:8090/channels` on that machine. Both the web and WebRTC ports
bind to loopback. This stack runs one shared browser session for the local
tester and must stay private.

Start the radio, add a public link in guest mode, and tap its slot. Enter the
local browser password when the pane asks. Test navigation, Expand and Close.
Tap Enable browser sound, play a public video, and check that Radio goes
quiet while the video is audible and returns when it stops. Verify that a
manual Radio disconnect stays disconnected. Try a second saved link too.

The local URL has its own browser storage. Use temporary test links. Account
sync, deployment to the public domain, and per-listener browser sessions are
separate from this single-session pilot. To clear the temporary browser session
and remove the test containers, run `docker compose -f browser-pilot/compose.yaml down`.
