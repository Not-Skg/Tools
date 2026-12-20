<p align="center">
  <img src="logos/Uatu-vert-sapin.png" alt="Logo Uatu" width="160">
</p>

<h1 align="center">Uatu</h1>

<p align="center">
  <b>La boîte à outils OSINT dans Safari.</b><br>
  Métadonnées, recherche inversée, analyse de site, pivots et décodage, dans une seule fenêtre.
</p>

<p align="center">
  <a href="https://github.com/Not-Skg/Tools/releases"><img alt="Version" src="https://img.shields.io/badge/version-0.1.0-2f5d50"></a>
  <img alt="macOS, puce Apple" src="https://img.shields.io/badge/macOS-puce%20Apple-000000?logo=apple&logoColor=white">
  <img alt="Safari" src="https://img.shields.io/badge/Safari-extension-1a73e8?logo=safari&logoColor=white">
  <img alt="Manifest V3" src="https://img.shields.io/badge/Manifest-V3-555555">
  <a href="../LICENSE"><img alt="Licence MIT" src="https://img.shields.io/badge/licence-MIT-2f5d50"></a>
</p>

<p align="center">
  <a href="#installation">Installation</a> ·
  <a href="#onglet--médias--docs-">Médias & docs</a> ·
  <a href="#onglet--site-">Site</a> ·
  <a href="#onglet--outils-">Outils</a> ·
  <a href="#clics-droits">Clics droits</a> ·
  <a href="#discrétion">Discrétion</a>
</p>

<p align="center">
  <img src="docs/captures/demo-exiftool.gif" alt="Clic droit sur une image, Uatu, Exiftool : la fiche s'ouvre dans la fenêtre Uatu" width="900">
</p>

> À gauche la page analysée, à droite la fenêtre Uatu. Démos générées automatiquement sur la page de test fournie, avec des données inventées.
> Vidéo complète (47 s) : [docs/demo.mp4](docs/demo.mp4).

## En bref

- **Une fenêtre à part**, collée à droite de Safari, qui suit l'onglet actif. Elle s'ouvre avec le bouton Uatu de la barre d'outils.
- **Trois onglets** : Médias & docs, Site, Outils.
- **Des clics droits** dans n'importe quelle page : sur une image, sur une sélection, sur la page.
- **Discrète** : elle lit ce que la page a déjà chargé, sans injecter de script en permanence, et ne contacte le site que quand vous cliquez.

## Onglet « Médias & docs »

Trois pastilles : **Images**, **Vidéos**, **Documents**. Elles listent tout ce que la page contient, même caché :
srcset, lazy-load, og:image, fonds CSS, liens vers des fichiers, vidéos masquées. Un filtre et deux interrupteurs
(« Aperçus » pour ne faire aucune requête vers le site, « Icônes » pour montrer les images de moins de 50 px).

<p align="center"><img src="docs/captures/demo-montrer.gif" alt="Montrer : une image masquée de la page est affichée et encadrée" width="900"></p>
<p align="center"><img src="docs/captures/exiftool.png" alt="Exiftool sur photo-exif.jpg" width="400"></p>

**Images**
- **Exiftool** : type réel, SHA-256, position GPS avec liens vers les cartes, soleil et ombres (SunCalc, ShadeMap),
  points clés (appareil, n° de série, dates, logiciel, auteur), indices de retouche, données cachées après la fin du fichier,
  miniature EXIF intégrée, en-têtes HTTP, toutes les métadonnées (EXIF, XMP, IPTC, ICC, MakerNote, textes PNG), export JSON.
- **Retouche** : ELA calculée en local, plus des liens vers FotoForensics, Forensically et des détecteurs d'IA.
- **Recherche inversée (RIS)** : Google Lens, Yandex, Bing, TinEye, ou les quatre d'un coup. Marche aussi avec une image de votre Mac.
- **Stéganographie** : envoi à Aperi'Solve, après confirmation.
- « Ouvrir une image locale » : glisser-déposer, ⌘V ou fichier.

<p align="center">
  <img src="docs/captures/videos.png" alt="Liste des vidéos" width="400">
  <img src="docs/captures/video-fiche.png" alt="Fiche d'une vidéo" width="400">
</p>

**Vidéos**
- Fiche de chaque vidéo : lecteur image par image, métadonnées MP4 et MOV (GPS, appareil, dates).
- **Images clés** avec une fréquence réglable, une visionneuse (← → pour avancer, Espace pour garder) et un téléchargement en .zip.
- YouTube, Vimeo, Dailymotion, TikTok, X, Facebook et Instagram sont reconnus avec leur ID.
- **yt-dlp** : copie la commande qui télécharge la vidéo, sa miniature et ses infos.

<p align="center"><img src="docs/captures/documents.png" alt="Métadonnées des documents" width="400"></p>

**Documents** : métadonnées des PDF, Word, Excel, PowerPoint, OpenDocument et RTF liés depuis la page (auteurs,
logiciel, dates, feuilles masquées), lus en local, sur clic.

## Onglet « Site »

<p align="center"><img src="docs/captures/demo-site.gif" alt="Onglet Site puis Big ScreenShot Scroll : la page défile toute seule" width="900"></p>
<p align="center"><img src="docs/captures/site-domaine.png" alt="Domaine et infra, archives" width="400"></p>

- **Big ScreenShot Scroll** : capture de toute la page en un seul PNG, même très longue, même quand c'est un bloc interne qui défile (messageries, applis web).
- **Filtre** sur tous les résultats, **export Markdown** pour un writeup (filtre compris) et **export JSON**.
- **Boutons selon le site** : GitHub (`.patch` avec le mail de l'auteur, API), Facebook (Marketplace du profil), X (listes), YouTube (ID de chaîne), Reddit.
- **Domaine et infra** : ViewDNS (whois, DNS, reverse IP…), crt.sh, RDAP, web-check, Shodan, hash du favicon pour Shodan, urlscan, SecurityTrails, Whoxy.

- **Archives du web** : Wayback Machine, archive.today, Memento, Arquivo.pt, Ghostarchive.
- **Fichiers du site**, seulement sur clic : robots.txt, sitemap, security.txt, ads.txt, humans.txt.
- **Contacts** : mails (même camouflés en « [at] ») et téléphones, avec des pivots (Epieos, Have I Been Pwned, WhatsApp, holehe, PhoneInfoga…), réseaux sociaux, autres sites liés.
- **Infos cachées dans le code** : moteur du site, JSON-LD, dates, ID de comptes (YouTube, Google, Facebook, Instagram), traceurs (Analytics, Tag Manager, AdSense, Pixel).
- **Lieux** (coordonnées, what3words, plus codes, MGRS), **entreprises** (SIREN, SIRET, TVA vérifiés) et **portefeuilles crypto** (BTC, LTC, DOGE, Tron, ETH, Monero, réseaux de test compris), avec leurs pivots.
- **Commentaires HTML**, **éléments masqués** et scripts. Le bouton « Montrer » fait défiler la page jusqu'à l'élément et l'affiche quelques secondes.
- **Agendas Google** intégrés : tous les événements, export CSV ou ICS.

## Onglet « Outils »

<p align="center"><img src="docs/captures/demo-localiser.gif" alt="Sélection d'un plus code, clic droit, Uatu : localiser ce code" width="900"></p>
<p align="center"><img src="docs/captures/decoder.png" alt="Outil Décoder" width="400"></p>

- **Lieux** : convertit un code de localisation (décimal, DMS, plus code, geohash, MGRS, Maidenhead) et ouvre Google Maps, Street View, OSM, ADS-B Exchange, Overpass Turbo…
- **Pseudo** : WhatsMyName, recherches Google exactes, commandes Sherlock et Maigret à copier.
- **Décoder** : base64, hex, JWT, morse, ROT13, timestamps, ID Snowflake (X, Discord, TikTok…), paramètres d'URL, adresses MAC, plaques, avec un historique.

Le bouton **Toolbox** ouvre [ma Toolbox](https://not-skg.fr/Toolbox/Toolbox), qui regroupe les outils qui n'ont pas leur place dans l'extension.

## Clics droits

| Où | Menu |
|---|---|
| Sur une image | Uatu > Exiftool, RIS GG Lens, RIS Yandex, RIS Bing, RIS TinEye, RIS ALL |
| Sur la page | Uatu : analyser cette page |
| Sur une sélection | Uatu : décoder la sélection · pivoter sur ce pseudo · localiser ce code |

## Prérequis

- Un Mac avec puce Apple (M1 ou plus récent).
- macOS et Safari à jour (testé sur macOS 27, Safari 27).

## Installation

### Option 1 : l'app prête à l'emploi (sans Xcode)

1. Télécharger `Uatu-v0.1.0.zip` dans les [Releases](https://github.com/Not-Skg/Tools/releases), le décompresser et glisser `Uatu.app` dans `Applications`.
2. Lancer Uatu.app. macOS la bloque la première fois, car elle n'est pas signée par un compte développeur Apple :
   Réglages Système > Confidentialité et sécurité > « Ouvrir quand même ».
3. Dans Safari :
   1. Réglages > Avancées : cocher « Afficher les fonctionnalités pour les développeurs Web ».
   2. Menu Développement > « Autoriser les extensions non signées » (mot de passe du Mac).
   3. Réglages > Extensions : cocher Uatu, puis « Modifier les sites web… » > « Autoriser » sur tous les sites.

> **À savoir** : Safari désactive « Autoriser les extensions non signées » à chaque fois qu'il quitte.
> Il faut refaire l'étape 3.2 après chaque relance de Safari ; les autres réglages restent.

Au premier Big ScreenShot Scroll ou export, Safari peut demander d'autoriser les téléchargements pour Uatu.

### Option 2 : compiler depuis les sources

Prérequis : Xcode complet (App Store), lancé une fois. Pas besoin de compte développeur.

```bash
git clone https://github.com/Not-Skg/Tools.git
cd Tools/uatu
./scripts/install.sh
```

Le script génère le projet Xcode dans `xcode/`, compile avec une signature locale, installe
`~/Applications/Uatu.app` et la lance une fois pour que Safari découvre l'extension. Faire ensuite l'étape 3 de l'option 1.
Pour mettre à jour : `git pull` puis `./scripts/install.sh`, puis recharger les onglets ouverts.

### Option 3 : essai rapide, sans rien installer

Safari > Réglages > Développeur > « Ajouter une extension temporaire… », puis choisir le dossier `extension`.
Safari la retire quand il quitte.

## Page de test

```bash
./test-page/serve.sh
```

Puis ouvrir http://localhost:8765/ : un site factice (données inventées, numéros et adresses réservés à la fiction)
qui déclenche chaque fonction, avec ce qui est attendu pour chacune.

## Discrétion

- Aucun script n'est injecté en permanence. L'analyse de site lit la page déjà chargée, sans requête vers le site.
- Métadonnées : une seule requête par fichier, depuis le cache quand c'est possible, sans cookies ni Referer.
- Les fichiers du site, le HTML source et le hash du favicon ne sont demandés que sur clic.
- Recherche inversée par URL : ce sont les moteurs qui téléchargent l'image, pas vous.
- Big ScreenShot Scroll fait défiler la page comme un humain, ce qui peut déclencher le chargement paresseux d'images.

## Arborescence

```
uatu/
├── extension/        l'extension web (Manifest V3), seule partie embarquée dans l'app
│   ├── manifest.json
│   ├── background.js menus contextuels
│   ├── popup/        la fenêtre Uatu (onglets, vidéos)
│   ├── viewer/       page Exiftool (analyse d'une image)
│   ├── site/         analyse de site, Outils (voir site/README.md)
│   ├── lib/          moteurs de recherche, exifr (MIT), lecture MP4, styles communs
│   ├── icons/        générées depuis logos/
│   └── _locales/
├── scripts/
│   ├── install.sh            compile et installe l'app
│   ├── make-xcode.sh         ouvre le projet dans Xcode
│   ├── set-logo.sh           régénère les icônes
│   ├── make_test_docs.py     documents de la page de test
│   └── make_test_videos.sh   vidéos de la page de test
├── test-page/        site local factice pour tester chaque fonction
├── tests/            tests sans navigateur (node tests/phone.mjs)
├── logos/
└── docs/captures/    captures du README
```

Le dossier `xcode/` est généré par les scripts et n'est pas versionné.

## Changer de logo

```bash
./scripts/set-logo.sh logos/Uatu-amethyste.png
```

## Licence

MIT. exifr 7.1.3 (MIT), voir `extension/lib/exifr.LICENSE`.
