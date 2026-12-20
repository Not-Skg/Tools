#!/bin/zsh
# Change le logo d'Uatu : ./scripts/set-logo.sh logos/Uatu-amethyste.png
# Régénère les icônes de l'extension et, si le projet Xcode existe, celles de l'app.
set -e
cd "$(dirname "$0")/.."
SRC="${1:?Usage: set-logo.sh <image carrée, 1024 px idéalement>}"
for s in 16 32 48 64 96 128 256 512; do
  sips -z $s $s "$SRC" --out "extension/icons/icon-$s.png" >/dev/null
done
APPICON=$(find xcode -path '*AppIcon.appiconset' -type d 2>/dev/null | head -1)
if [[ -n "$APPICON" ]]; then
  for px in 16 32 64 128 256 512 1024; do
    sips -z $px $px "$SRC" --out "$APPICON/icon_$px.png" >/dev/null
  done
  python3 - "$APPICON" <<'PY'
import json, sys, os
d = sys.argv[1]
imgs = [{"idiom": "mac", "size": f"{s}x{s}", "scale": f"{k}x", "filename": f"icon_{s*k}.png"}
        for s in (16, 32, 128, 256, 512) for k in (1, 2)]
json.dump({"images": imgs, "info": {"author": "xcode", "version": 1}}, open(os.path.join(d, "Contents.json"), "w"), indent=2)
PY
fi
echo "Logo appliqué : $SRC"
