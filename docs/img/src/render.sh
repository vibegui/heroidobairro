#!/bin/sh
# uso: ./render.sh arquivo.html LARGURA ALTURA saida.png  (renderiza @2x)
C="$HOME/Library/Caches/ms-playwright/chromium_headless_shell-1254/chrome-headless-shell-mac-arm64/chrome-headless-shell"
D=$(cd "$(dirname "$1")" && pwd)
"$C" --hide-scrollbars --force-device-scale-factor=2 --allow-file-access-from-files --virtual-time-budget=6000 --window-size="$2,$3" --screenshot="$4" "file://$D/$(basename "$1")" >/dev/null 2>&1
