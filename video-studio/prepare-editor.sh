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
bundle="$stage/filmcraft-web-$version"
wasm="$bundle/filmcraft_web_bg.wasm"
test -f "$wasm"
gzip -n -9 -c "$wasm" > "$bundle/engine.bin"
test "$(wc -c < "$bundle/engine.bin")" -lt 26214400
python3 - "$bundle/index.html" <<'PYHTML'
from pathlib import Path
import sys

entry = Path(sys.argv[1])
source = entry.read_text()
original = 'await init({ module_or_path: new URL("filmcraft_web_bg.wasm" + v, location.href) });'
replacement = """const engine = await fetch(new URL("engine.bin" + v, location.href));
      if (!engine.ok || !engine.body) throw new Error("FilmCraft engine did not load.");
      const wasm = new Response(engine.body.pipeThrough(new DecompressionStream("gzip")), {
        headers: {"Content-Type": "application/wasm"},
      });
      await init({ module_or_path: wasm });"""
if source.count(original) != 1:
    raise SystemExit("FilmCraft loader changed. Review before preparing the editor.")
entry.write_text(source.replace(original, replacement))
PYHTML
rm -- "$wasm"
mv -- "$stage/filmcraft-web-$version" editor
printf 'FilmCraft %s prepared.\n' "$version"
