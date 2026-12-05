# Watch deployment checklist

- This branch puts station-origin music videos behind current $3.99 membership or an eligible active trial. No video lease without an affirmative response from the existing authority. Does not change Stripe billing, free audio, Creator pricing or third-party creator livestream URLs.
- Configure a fresh server-only WATCH_SIGNING_SECRET (at least 32 bytes) in approved staging. Never commit it.
- Only store protected objects in the existing MEMBERS R2 bucket under paid-watch-v1/music-videos/. Confirm the bucket has no public r2.dev or custom origin and no public object-serving route. The object name equals the audio R2 key below full/, suffixed by .mp4. Copy a cleared test video; do not move or delete original files.
- The old public video URLs return gone at the upgraded origin. Purge old public CDN video entries if any existed; already downloaded copies cannot be revoked. Check any old public R2 URL separately.
- Stage-test guest (403), member and trial (200/206), copied link in independent signed-out browser (403), expired and revoked access, and free listening during video enable/disable. Confirm watch checkout without paying, then restore original station if rollout is not approved.
- Third-party public livestreams cannot be paywalled by surrounding page HTML. Creator video delivery, upload/stream rights and $19.99 billing are separate.
