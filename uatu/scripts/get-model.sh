#!/bin/zsh
# Récupère le modèle de transcription (Whisper, dossier extension/lib/whisper/model/onnx, environ 560 Mo).
# GitHub refuse les fichiers de plus de 100 Mo dans un dépôt : le modèle n'est que dans le zip des releases.
# À lancer une fois après un git clone, avant ./scripts/install.sh. Sans lui, tout marche sauf « Transcrire ».
# Version précise : UATU_TAG=uatu-v0.2.0 ./scripts/get-model.sh
set -euo pipefail
cd "$(dirname "$0")/.."
REPO="Not-Skg/Tools"
DEST="extension/lib/whisper/model/onnx"

TAG="${UATU_TAG:-}"
if [[ -z "$TAG" ]]; then
  TAG=$(curl -fsSL "https://api.github.com/repos/$REPO/releases?per_page=50" \
    | grep -o '"tag_name": *"uatu-v[^"]*"' | head -1 | sed -E 's/.*"(uatu-v[^"]*)"/\1/')
fi
[[ -n "$TAG" ]] || { echo "Aucune release Uatu trouvée sur github.com/$REPO."; exit 1; }
VER="${TAG#uatu-v}"

TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
echo "Téléchargement de la release $TAG (environ 470 Mo)…"
curl -fL --progress-bar -o "$TMP/uatu.zip" "https://github.com/$REPO/releases/download/$TAG/Uatu-v$VER.zip"
unzip -q "$TMP/uatu.zip" 'Uatu.app/Contents/PlugIns/Uatu Extension.appex/Contents/Resources/lib/whisper/model/onnx/*' -d "$TMP/x"
SRC="$TMP/x/Uatu.app/Contents/PlugIns/Uatu Extension.appex/Contents/Resources/lib/whisper/model/onnx"
[[ -f "$SRC/decoder_model_merged.onnx" ]] || { echo "Modèle absent de cette release."; exit 1; }
rm -rf "$DEST"; mkdir -p "$(dirname "$DEST")"; mv "$SRC" "$DEST"
echo "Modèle installé dans $DEST :"; ls -la "$DEST"
