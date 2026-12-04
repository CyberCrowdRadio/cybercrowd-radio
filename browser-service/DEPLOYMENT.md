# Browser profile storage

The browser gateway stores Chromium profiles under `/var/lib/cc-browser/profiles`. Use a dedicated LUKS2-backed filesystem mounted at that exact path on the gateway's Docker host. Provision and unlock the encrypted device through the host's normal disk-management process. Register the mount with systemd so it is available before `browser-gateway.service` starts.

Keep the underlying mountpoint root-owned and empty. On the mounted filesystem, give the `cc-browser` service account permission to create profile directories and restrict access to that account. The gateway checks the live mount and LUKS2 device before serving requests and again before admitting a browser session. Docker binds each profile directory to Chromium's `/config`.

## Existing profiles

If the gateway has previously been run with Docker named volumes, stop the existing gateway and its managed browser containers before copying profiles. Preserve the existing `PROFILE_KEY_FILE` so the same UIDL and slot still resolve to the same directory name. Copy each existing `cc-browser-profile-…` volume into an equally named directory on the encrypted mount, preserving numeric ownership and permissions. Compare the copy with the source before starting the updated service. Original volumes are retained for recovery and need their own storage protection while retained.

## Verify the host before activating

1. Use `findmnt --mountpoint /var/lib/cc-browser/profiles --output TARGET,SOURCE,FSROOT,MAJ:MIN` to check the exact mount. The filesystem root should be `/` and the source should be the unlocked LUKS2 mapping.
2. Use `cryptsetup status <mapping-name>` to confirm the source is active and has type `LUKS2`.
3. After the service starts, use a verified test account to open a saved profile, close it, then reopen it. Confirm that the same profile settings persist and that the container's `/config` mount is backed by the encrypted profile directory.
