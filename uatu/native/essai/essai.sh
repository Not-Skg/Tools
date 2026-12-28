#!/bin/zsh
# Essai de la partie Mac du carnet, sans aucune fenêtre. N'écrit que dans un dossier temporaire, ~/UatuEssai et un conteneur d'essai.
set -u
cd "$(dirname "$0")"
T=$(mktemp -d); F="$HOME/UatuEssai"; ID=com.skg.UatuEssai
[[ -e "$F" ]] && { echo "$F existe déjà : arrêt."; exit 1; }
mkdir -p "$F"; print -r -- "# Déjà là" > "$F/Déjà là.md"
build() { # nom, droits, marque (change la signature locale, comme une mise à jour d'Uatu)
  local A="$T/$1.app/Contents"; mkdir -p "$A/MacOS"
  plutil -create xml1 "$A/Info.plist"
  plutil -insert CFBundleIdentifier -string "$4" "$A/Info.plist"
  plutil -insert CFBundleExecutable -string "$1" "$A/Info.plist"
  plutil -insert CFBundleVersion -string "$3" "$A/Info.plist"
  swiftc -O -o "$A/MacOS/$1" ../SafariWebExtensionHandler.swift main.swift && codesign -f -s - --entitlements "$2" "$T/$1.app"
}
build v1 ../Uatu.entitlements 1 $ID || exit 1
build v2 ../Uatu.entitlements 2 $ID || exit 1
cp ../Uatu.entitlements "$T/ex.entitlements"
plutil -insert 'com\.apple\.security\.temporary-exception\.files\.home-relative-path\.read-write' -json '["/"]' "$T/ex.entitlements"
build ex "$T/ex.entitlements" 1 ${ID}Ex
swiftc -o "$T/donneur" donneur.swift || exit 1
V1="$T/v1.app/Contents/MacOS/v1"; V2="$T/v2.app/Contents/MacOS/v2"
echo "== sans accès"; "$V1" '{"cmd":"etat"}' '{"cmd":"lister"}' "ecrit-direct=$F/interdit.txt"
J=$(uuidgen); "$T/donneur" $J "$F" & sleep 1.5
echo "== choix"; "$V1" "jeton=$J" '{"cmd":"choix"}'; wait
echo "== après la fermeture du donneur (nouveau processus)"
"$V1" '{"cmd":"etat"}' '{"cmd":"lister"}' '{"cmd":"lire","nom":"Déjà là.md"}' '{"cmd":"ecrire","nom":"Phare.md","texte":"# Phare\n","si":0}' '{"cmd":"ecrire","nom":"Phare.md","texte":"écrasé","si":0}' '{"cmd":"ecrire","nom":"Modèles/Challenge.md","texte":"# Challenge","si":0}' '{"cmd":"ecrire-image","nom":"images/a-b.png","donnees":"aGVsbG8=","de":0,"fin":true}' '{"cmd":"lire-image","nom":"images/a-b.png","de":0}' '{"cmd":"lire","nom":"../x.md"}' '{"cmd":"lire","nom":"/etc/hosts"}'
echo "== cartes, en deux morceaux"
"$V1" '{"cmd":"ecrire-carte","nom":"cartes/phare é-1.geojson","donnees":"eyJ0eXBl","de":0,"fin":false,"si":0}' '{"cmd":"ecrire-carte","nom":"cartes/phare é-1.geojson","donnees":"IjoieCJ9","de":6,"fin":true,"si":0}' '{"cmd":"ecrire-carte","nom":"cartes/phare é-1.geojson","donnees":"eA==","de":0,"fin":true,"si":0}' '{"cmd":"lire-carte","nom":"cartes/phare é-1.geojson","de":0}' '{"cmd":"ecrire-carte","nom":"cartes/../x.geojson","donnees":"eA==","de":0,"fin":true,"si":0}' '{"cmd":"ecrire-carte","nom":"cartes/x.txt","donnees":"eA==","de":0,"fin":true,"si":0}' '{"cmd":"lire-carte","nom":"Phare.md","de":0}'
TT=$("$V1" '{"cmd":"lire-carte","nom":"cartes/phare é-1.geojson","de":0}' | sed -E 's/.*"t":([0-9.]+).*/\1/')
"$V1" "{\"cmd\":\"ecrire-carte\",\"nom\":\"cartes/phare é-1.geojson\",\"donnees\":\"e30=\",\"de\":0,\"fin\":true,\"si\":$TT}" '{"cmd":"lire-carte","nom":"cartes/phare é-1.geojson","de":0}' '{"cmd":"lister"}'
echo "== après une « mise à jour » (autre signature locale, même identifiant)"
"$V2" '{"cmd":"etat"}' '{"cmd":"lister"}'
echo "== autre voie : droit d'accès au dossier personnel, sans signet"
"$T/ex.app/Contents/MacOS/ex" "ecrit-direct=$F/direct.txt"
echo "== contenu"; find "$F" -type f
rm -rf "$T" "$F"; for c in $ID ${ID}Ex; do rm -rf "$HOME/Library/Containers/$c" 2>/dev/null; done
echo "Fini."
