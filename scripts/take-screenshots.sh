#!/usr/bin/env bash
# Regenerate screenshots/ with headless Chrome.
# Requires a CJK font (e.g. fonts-noto-cjk) for Chinese UI text.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CHROME="${CHROME:-/home/ubuntu/.hermes/tools/chromium-1254/chrome-linux-arm64/chrome}"
BASE="file://$ROOT/game/index.html"
OUT="$ROOT/screenshots"
mkdir -p "$OUT"

shot() { # name url height
  "$CHROME" --headless=new --no-sandbox --disable-gpu --hide-scrollbars \
    --window-size="1440,$3" --virtual-time-budget=9000 \
    --screenshot="$OUT/$1" "$BASE?$2" 2>/dev/null
  echo "wrote $OUT/$1"
}

shot 1-arena-live.png        'screen=arena&seed=42&step=13'            1400
shot 2-replay-step.png       'screen=replay&seed=42&step=17'           1500
shot 3-leaderboard.png       'screen=leaderboard'                      1100
shot 4-version-compare.png   'screen=versions'                         1500
