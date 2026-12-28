#!/bin/zsh
# Installe ou met à jour Uatu depuis la dernière release GitHub : l'app prête à l'emploi, modèle de transcription compris.
# Pas besoin de Xcode. À lancer dans le Terminal :
#   curl -fsSL https://raw.githubusercontent.com/Not-Skg/Tools/main/uatu/scripts/install-release.sh | zsh
# Version précise : UATU_TAG=uatu-v0.2.0 avant zsh.
set -euo pipefail
REPO="Not-Skg/Tools"

if [[ "$(uname -m)" != "arm64" ]]; then
  echo "Uatu demande un Mac à puce Apple (M1 ou plus récent)."; exit 1
fi
MACOS=$(sw_vers -productVersion); MAJOR=${MACOS%%.*}
if (( MAJOR < 26 )); then
  echo "Attention : macOS $MACOS. Uatu marche, mais la transcription n'utilise la carte graphique qu'à partir de macOS 26 : elle sera très lente."
fi

TAG="${UATU_TAG:-}"
if [[ -z "$TAG" ]]; then
  TAG=$(curl -fsSL "https://api.github.com/repos/$REPO/releases?per_page=50" \
    | grep -o '"tag_name": *"uatu-v[^"]*"' | head -1 | sed -E 's/.*"(uatu-v[^"]*)"/\1/')
fi
[[ -n "$TAG" ]] || { echo "Aucune release Uatu trouvée sur github.com/$REPO."; exit 1; }
VER="${TAG#uatu-v}"
URL="https://github.com/$REPO/releases/download/$TAG/Uatu-v$VER.zip"

TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
echo "1/3 Téléchargement d'Uatu $VER (environ 470 Mo, le modèle de transcription est inclus)…"
curl -fL --progress-bar -o "$TMP/uatu.zip" "$URL"

echo "2/3 Installation dans ~/Applications…"
ditto -x -k "$TMP/uatu.zip" "$TMP/x"
[[ -d "$TMP/x/Uatu.app" ]] || { echo "Archive inattendue : Uatu.app manquante."; exit 1; }
mkdir -p ~/Applications
pkill -x Uatu 2>/dev/null || true
rm -rf ~/Applications/Uatu.app
mv "$TMP/x/Uatu.app" ~/Applications/
xattr -dr com.apple.quarantine ~/Applications/Uatu.app 2>/dev/null || true

echo "3/3 Présentation de l'extension à Safari…"
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f ~/Applications/Uatu.app
open -gj ~/Applications/Uatu.app

cat <<'EOF'

Uatu est installé. Il reste trois réglages dans Safari, une seule fois :
  1. Safari > Réglages > Avancées : cocher « Afficher les fonctionnalités pour les développeurs Web ».
  2. Safari > Réglages > Développeur : cocher « Autoriser les extensions non signées ».
     (Safari le décoche à chaque fois qu'il quitte : à recocher après chaque relance.)
  3. Safari > Réglages > Extensions : cocher Uatu, puis « Modifier les sites web… » > « Autoriser » sur tous les sites.
Après une mise à jour : relancer cette commande, puis recharger les onglets ouverts.
EOF
