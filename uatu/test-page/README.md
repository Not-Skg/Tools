# Page de test Uatu

Page locale qui déclenche chaque fonction de l'extension. Toutes les données sont factices :
numéros dans les plages réservées à la fiction (ARCEP 01 99 00, 06 39 98 ; Ofcom 020 7946 0),
mails en `.example`, IP dans les plages de documentation (192.0.2.x, 198.51.100.x, 203.0.113.x).

Lancer : `./serve.sh` puis ouvrir http://localhost:8765/ dans Safari.

Images (`img/`) régénérables avec ImageMagick + exiftool :
- `photo-exif.jpg` : EXIF complet (Canon EOS R6, séries, dates, GPS Tour Eiffel), XMP, commentaire JPEG, données après la fin.
- `photo.webp` : EXIF + XMP (iPhone 15 Pro, GPS Lyon).
- `anim.gif` : commentaire GIF, XMP, données après la fin.
- `png-text.png` : blocs tEXt.
- `og-image.png`, `favicon.png`, `hd.jpg` / `small.jpg` (srcset), `bg.jpg` (fond CSS), `poster.jpg`, `lazy.jpg`, `hidden.jpg`, `linked.jpg`.

Seules ressources externes chargées : une photo de la Tour Eiffel sur Wikimedia Commons (la recherche inversée n'accepte qu'une URL publique), l'agenda Google intégré (jours fériés, public) et la carte OpenStreetMap intégrée.

## Fichiers du site servis
`robots.txt` (Sitemap: → `sitemap_uatu.xml`), `sitemap.xml` (index), `sitemap_uatu.xml`, `.well-known/security.txt`, `ads.txt` (DIRECT = ID AdSense de la page), `humans.txt`, `favicon.ico`.
Absents exprès : `/sitemap_index.xml`, `/security.txt`, `/app-ads.txt`.

## Entreprises et crypto
SIREN/SIRET/TVA à clé valide mais inventés ; adresses BTC/LTC/DOGE/TRX/ETH/XMR générées à partir de données factices (sommes de contrôle valides, aucune clé privée). Adresses testnet (BTC tb1/m/n/2, LTC, DOGE, ETH Sepolia, Tron Nile) et pièges dans la section 10.

## Documents liés (docs/)
Générés par `../scripts/make_test_docs.py docs` (bibliothèque standard Python) : PDF avec Info + XMP, PDF 1.6 avec XMP compressé, PDF nettoyé, DOCX (société, commentaire, modifications suivies), XLSX (feuille masquée et très masquée), PPTX, ODT/ODS/ODP, RTF. `ancien-contrat.doc` vient de `textutil -convert doc lettre-mission.rtf`.

## Vidéos (videos/)
Générées par `../scripts/make_test_videos.sh videos` (ffmpeg + exiftool) : MP4 avec GPS ©xyz et DJI, MOV iPhone avec clés QuickTime (GPS ISO6709), WebM, MP4 masquée, MP4 nettoyée (og:video). YouTube réel intégré ; Vimeo/Dailymotion/TikTok/X/Facebook/Instagram en data-src (non chargés).

## Capture (Big ScreenShot Scroll)
`capture-appli.html` (seul `main` défile, en-tête/menu/pied fixes) et `capture-longue.html` (40 bandes de 1 000 px, parties de 16 000 px d'image : 3 en dpr 1, 5 en Retina).
- `anim-flash.gif` : GIF animé de 5 images, l'image 3 dure 10 ms (flag{gif_10ms}).

## Son et morse (videos/video-morse-cache.mp4)
`videos/video-morse-cache.mp4` (morse à ~1 800 Hz sous la bande son : « LA CLE EST SOUS LE PONT »). Fichier fourni avec la fonction, section 1 ter.

## Transcription (audio/parole-*)
Générés avec `say -o` (voix déjà installées, rien joué) : `parole-fr.m4a` (Thomas), `parole-ja.mp3` (Kyoko, converti avec ffmpeg), `parole-ru.wav` (Milena, mono 16 kHz). Phrases inventées, texte attendu dans la section 1 quater.
- `img/retouche-rue-sombre.jpg` : photo sombre et penchée (plaque RUE DES ARCHIVES + QR code) pour le mode Retoucher.
- Lieux (section 7) : coordonnées mal tapées, distance/azimut (arrivées écrites « lat … et lon … » pour ne pas créer de lieux), pièges dates/parties/3D.

## Mails .eml (mails/)
`mail-piege.eml` et `mail-anonyme.eml`, fournis avec la fonction (inventés, domaines et IP d'exemple). Section 3 bis.
- `img/retouche-panneau-biais.jpg` : panneau vu de biais pour Retoucher > Déformer > Mettre à plat.
- Section 17 « Ajouter au carnet et localiser » : paragraphe et image à ajouter au carnet, trois cas à localiser (simple, trois points, sans hémisphère). Les consignes parlent des onglets « Cette page » et « Outils » et des boutons Carte et Carnet.
- Section 18 « Fichiers à télécharger » : 7 liens et boutons (files/, get/77, export/9), dont un bouton sans adresse et un lien qui apparaît après « Ouvrir l'énoncé ». Fichiers factices.
- Section 18 : photo-jeton.png (files/cd34/), nouvelle adresse à chaque clic, une seule carte attendue.
- Section 19 « GPX, KML et CSV sur la carte » : copies de tests/cartes/ dans cartes/ (promenade.gpx, reperes.kml, lieux.csv, sans-position.csv, prefixe-non-declare.gpx, trajet-vitesses.gpx).
