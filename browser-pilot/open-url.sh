#!/bin/sh
set -eu
case "${1-}" in https://*) ;; *) exit 2 ;; esac
exec /usr/bin/chromium --no-sandbox --user-data-dir=/home/neko/.config/chromium --new-tab "$1"
