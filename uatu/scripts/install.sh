#!/bin/zsh
# Installe (ou met à jour) Uatu dans Safari, de façon permanente.
#   ./scripts/install.sh            → régénère le projet Xcode, compile, installe ~/Applications/Uatu.app
#   ./scripts/install.sh logos/Uatu-amethyste.png   → idem avec un autre logo pour l'app
# Ne modifie rien dans extension/ : le projet Xcode (dossier xcode/) référence ces fichiers.
set -e
cd "$(dirname "$0")/.."
ROOT=$(pwd)
LOGO="${1:-logos/Uatu-vert-sapin.png}"
# Même casse que le nom de l'app : le convertisseur nomme l'app com.skg.Uatu et l'extension <id>.Extension.
BUNDLE_ID="${UATU_BUNDLE_ID:-com.skg.Uatu}"

if ! xcrun --find safari-web-extension-converter >/dev/null 2>&1; then
  echo "Xcode complet est requis (App Store), puis : sudo xcode-select -s /Applications/Xcode.app/Contents/Developer"
  exit 1
fi

if [[ ! -f extension/lib/whisper/model/onnx/decoder_model_merged.onnx ]]; then
  echo "Modèle de transcription absent (trop gros pour le dépôt GitHub) : lance d'abord ./scripts/get-model.sh."
  echo "Sans lui, tout marche sauf « Transcrire ». On continue."
fi

echo "1/4 Projet Xcode (régénéré à chaque fois pour prendre en compte les fichiers ajoutés)…"
xcrun safari-web-extension-converter extension \
  --project-location xcode --app-name Uatu --bundle-identifier "$BUNDLE_ID" \
  --swift --macos-only --no-open --no-prompt --force >/dev/null
# Dossier du carnet : la partie Mac (native/) remplace les fichiers vides du convertisseur.
cp native/AppDelegate.swift xcode/Uatu/Uatu/AppDelegate.swift
cp native/SafariWebExtensionHandler.swift "xcode/Uatu/Uatu Extension/SafariWebExtensionHandler.swift"
# L'extension ouvre uatu:// pour que l'app affiche le choix du dossier.
plutil -replace CFBundleURLTypes -json '[{"CFBundleURLName":"com.skg.Uatu.carnet","CFBundleURLSchemes":["uatu"]}]' xcode/Uatu/Uatu/Info.plist

echo "2/4 Icône de l'app ($LOGO)…"
APPICON=$(find xcode -path '*AppIcon.appiconset' -type d -not -path '*/build/*' | head -1)
# On remplace les images générées par le convertisseur (mac-icon-<taille>@<k>x.png), Contents.json reste valide.
for sz in 16 32 128 256 512; do
  for k in 1 2; do
    sips -z $((sz*k)) $((sz*k)) "$LOGO" --out "$APPICON/mac-icon-$sz@${k}x.png" >/dev/null
  done
done

VERSION=$(sed -nE 's/.*"version": *"([^"]+)".*/\1/p' extension/manifest.json)
echo "3/4 Compilation (signature locale)…"
PROJ=$(find xcode -name 'Uatu.xcodeproj' -maxdepth 3 | head -1)
xcodebuild -project "$PROJ" -scheme Uatu -configuration Release \
  -derivedDataPath "$ROOT/xcode/build" \
  CODE_SIGN_IDENTITY="-" CODE_SIGN_STYLE=Manual DEVELOPMENT_TEAM="" \
  CODE_SIGN_ENTITLEMENTS="$ROOT/native/Uatu.entitlements" ENABLE_USER_SELECTED_FILES=readwrite \
  MACOSX_DEPLOYMENT_TARGET=14.0 ARCHS=arm64 MARKETING_VERSION="$VERSION" \
  -quiet build

echo "4/4 Installation dans ~/Applications…"
mkdir -p ~/Applications
pkill -x Uatu 2>/dev/null || true
rm -rf ~/Applications/Uatu.app
LSR=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister
BUILT="$ROOT/xcode/build/Build/Products/Release"
cp -R "$BUILT/Uatu.app" ~/Applications/
# Sinon Safari voit aussi la copie compilée et affiche deux « Uatu » : on la désenregistre et on l'efface.
"$LSR" -u "$BUILT/Uatu.app" 2>/dev/null || true
rm -rf "$BUILT/Uatu.app" "$BUILT/Uatu Extension.appex"
"$LSR" -f ~/Applications/Uatu.app
open -gj ~/Applications/Uatu.app  # en arrière-plan, caché : il suffit que Safari voie l'extension

echo
echo "Uatu installé : ~/Applications/Uatu.app"
echo "Dans Safari : Réglages > Développeur > « Autoriser les extensions non signées » (à chaque lancement de Safari),"
echo "puis Réglages > Extensions > cocher Uatu. Après une mise à jour, recharger les pages ouvertes."
