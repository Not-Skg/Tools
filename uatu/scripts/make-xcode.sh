#!/bin/zsh
# Génère le projet Xcode « Uatu » (app macOS + extension Safari) à partir de extension/.
# Le projet référence extension/ sans copie : modifier les fichiers web suffit, puis ⌘R dans Xcode.
set -e
cd "$(dirname "$0")/.."
if ! xcrun --find safari-web-extension-converter >/dev/null 2>&1; then
  echo "Xcode (complet, pas seulement les Command Line Tools) est requis : installe-le depuis l'App Store,"
  echo "puis : sudo xcode-select -s /Applications/Xcode.app/Contents/Developer"
  exit 1
fi
xcrun safari-web-extension-converter extension \
  --project-location xcode \
  --app-name Uatu \
  --bundle-identifier "${UATU_BUNDLE_ID:-com.skg.Uatu}" \
  --swift --macos-only --no-open --no-prompt --force
# Icône de l'app hôte = logo choisi.
"$(dirname "$0")/set-logo.sh" "${1:-logos/Uatu-vert-sapin.png}"
echo
echo "Projet créé : $(pwd)/xcode/Uatu/Uatu.xcodeproj"
open xcode/Uatu/Uatu.xcodeproj
