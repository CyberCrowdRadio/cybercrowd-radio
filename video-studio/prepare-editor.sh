#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
version=0.21.1
digest=76ac2218397c3a1452dd3b9c7f434be1040820e9d4eff0d6c25f272276200854
if [[ -e editor || -L editor ]]; then
  printf 'Editor already exists.\n'
  exit 0
fi
stage=$(mktemp -d .filmcraft.XXXXXXXX)
trap 'rm -rf -- "$stage"' EXIT
archive="filmcraft-web-$version.zip"
if [[ $# == 1 ]]; then
  cp -- "$1" "$stage/$archive"
else
  curl -fsSL --max-time 120 "https://github.com/storytold/filmcraft/releases/download/v$version/$archive" -o "$stage/$archive"
fi
printf '%s  %s\n' "$digest" "$stage/$archive" | sha256sum -c -
unzip -q "$stage/$archive" -d "$stage"
test -f "$stage/filmcraft-web-$version/filmcraft_web_bg.wasm"
mv -- "$stage/filmcraft-web-$version" editor
printf 'FilmCraft %s prepared.\n' "$version"
