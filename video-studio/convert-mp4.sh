#!/usr/bin/env bash
# Convert a private FilmCraft ProRes export into an MP4 with sound.
set -euo pipefail
if [[ $# != 2 || "$2" != *.mp4 || -e "$2" || -L "$2" ]]; then
  printf 'Usage: %s INPUT.mov NEW-OUTPUT.mp4\n' "$0" >&2
  exit 2
fi
dir=$(dirname -- "$2")
temp=$(mktemp -- "$dir/.studio-mp4.XXXXXXXX")
trap 'rm -f -- "$temp"' EXIT
ffmpeg -nostdin -hide_banner -loglevel error -y -i "$1" -map 0:v:0 -map 0:a:0 \
  -vf 'pad=ceil(iw/2)*2:ceil(ih/2)*2' -c:v libx264 -pix_fmt yuv420p \
  -c:a aac -movflags +faststart -f mp4 "$temp"
ln -- "$temp" "$2"
