# HLS receiver dependency

hls.js light build, pinned to 1.6.13 (BSD-2-Clause), served from this repository.
Official release: https://github.com/video-dev/hls.js/releases/tag/v1.6.13
Distribution: https://cdn.jsdelivr.net/npm/hls.js@1.6.13/dist/hls.light.min.js
The license is retained in hls-LICENSE. No external runtime CDN is used.

The surround receiver reuses the existing station audio element and EQ source.
The surround URL stays empty until the live encoder and HTTPS delivery are ready.
