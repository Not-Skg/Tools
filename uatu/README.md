<p align="center">
  <img src="logos/Uatu-vert-sapin.png" alt="Logo Uatu" width="160">
</p>

<h1 align="center">Uatu</h1>

<p align="center">
  <b>La boîte à outils OSINT dans Safari.</b><br>
  Métadonnées, recherche inversée, analyse de site, son, décodage, carte et carnet d'enquête, dans une seule fenêtre.
</p>

<p align="center">
  <a href="https://github.com/Not-Skg/Tools/releases"><img alt="Version" src="https://img.shields.io/badge/version-0.2.0-2f5d50"></a>
  <img alt="macOS, puce Apple" src="https://img.shields.io/badge/macOS%2014%2B-puce%20Apple-000000?logo=apple&logoColor=white">
  <img alt="Safari" src="https://img.shields.io/badge/Safari-extension-1a73e8?logo=safari&logoColor=white">
  <img alt="Manifest V3" src="https://img.shields.io/badge/Manifest-V3-555555">
  <a href="../LICENSE"><img alt="Licence MIT" src="https://img.shields.io/badge/licence-MIT-2f5d50"></a>
</p>

<p align="center">
  <a href="#une-enquête-en-13-étapes">Enquête</a> ·
  <a href="#ce-quuatu-sait-faire">Fonctions</a> ·
  <a href="#installation">Installation</a> ·
  <a href="#clics-droits">Clics droits</a> ·
  <a href="#discrétion">Discrétion</a>
</p>

<p align="center">
  <img src="docs/enquete/05-auteur-de-la-photo.gif" alt="Exiftool sur la photo d'une annonce : l'auteur et le copyright ressortent, un clic les ajoute au carnet" width="900">
</p>

<!-- VIDEO : glisser ici Uatu-presentation-github.mp4 dans l'éditeur de github.com (voir les étapes) -->

> À gauche la page analysée, à droite la fenêtre Uatu. L'enquête, les sites, les personnes et les sociétés sont inventés pour la démonstration.
> Photos sous licence CC BY 2.0 : voir [les crédits](docs/CREDITS.md).

## En bref

- **Une fenêtre à part**, collée à droite de Safari, qui suit l'onglet actif. Elle s'ouvre avec le bouton Uatu de la barre d'outils.
- **Deux onglets** : « Cette page » réunit tout ce qui vient du site (images, vidéo et son, documents, contacts, infos cachées,
  domaine, archives, capture) ; « Outils » décode ce qu'on colle (lieu, pseudo, code, mail).
- **Une carte et un carnet** en bas de la fenêtre, gardés d'une page à l'autre : chaque « + » range une trouvaille dans la note ouverte, avec l'heure et le lien.
- **Des fichiers du Mac** : glisser une image, un son, une vidéo, un PDF, un .eml ou un tracé GPS, Uatu ouvre la bonne fiche.
- **Transcription hors ligne** dans une centaine de langues (Whisper, livré avec l'app) : aucun son n'est envoyé.
- **Discrète** : elle lit ce que la page a déjà chargé, sans script injecté en permanence, et ne contacte le site que sur clic.

## Une enquête en 13 étapes

Claire a payé 320 € d'acompte pour une maison de vacances qui n'était pas à louer. Qui a publié l'annonce ?
Chaque étape tient en quelques clics, et le carnet se remplit tout seul. Cliquer sur une image pour voir l'animation.

<table>
<tr>
<td width="50%" valign="top"><a href="docs/enquete/01-carnet-vide.gif"><img src="docs/enquete/01-carnet-vide.jpg" alt="1. Ouvrir le carnet : Une note vide : on écrit juste de quoi il s'agit." width="430"></a><br><b>1. Ouvrir le carnet</b><br>Une note vide : on écrit juste de quoi il s'agit.</td>
<td width="50%" valign="top"><a href="docs/enquete/02-telephone.gif"><img src="docs/enquete/02-telephone.jpg" alt="2. Le téléphone : Un clic sur « + » : le numéro de l'annonce est dans le carnet." width="430"></a><br><b>2. Le téléphone</b><br>Un clic sur « + » : le numéro de l'annonce est dans le carnet.</td>
</tr>
<tr>
<td width="50%" valign="top"><a href="docs/enquete/03-commentaire-cache.gif"><img src="docs/enquete/03-commentaire-cache.jpg" alt="3. Un commentaire caché : Un commentaire HTML trahit l'origine des textes et des photos." width="430"></a><br><b>3. Un commentaire caché</b><br>Un commentaire HTML trahit l'origine des textes et des photos.</td>
<td width="50%" valign="top"><a href="docs/enquete/04-position-de-la-photo.gif"><img src="docs/enquete/04-position-de-la-photo.jpg" alt="4. La position de la photo : L'Exif de la vue de la terrasse donne une position, à 35 km de l'annonce." width="430"></a><br><b>4. La position de la photo</b><br>L'Exif de la vue de la terrasse donne une position, à 35 km de l'annonce.</td>
</tr>
<tr>
<td width="50%" valign="top"><a href="docs/enquete/05-auteur-de-la-photo.gif"><img src="docs/enquete/05-auteur-de-la-photo.jpg" alt="5. L'auteur de la photo : Exiftool : la façade a gardé le nom de son auteur et du gîte d'origine." width="430"></a><br><b>5. L'auteur de la photo</b><br>Exiftool : la façade a gardé le nom de son auteur et du gîte d'origine.</td>
<td width="50%" valign="top"><a href="docs/enquete/06-garder-une-photo.gif"><img src="docs/enquete/06-garder-une-photo.jpg" alt="6. Garder une photo : Clic droit, Ajouter au carnet : la photo du vrai gîte y va aussi." width="430"></a><br><b>6. Garder une photo</b><br>Clic droit, Ajouter au carnet : la photo du vrai gîte y va aussi.</td>
</tr>
<tr>
<td width="50%" valign="top"><a href="docs/enquete/07-auteur-du-contrat.gif"><img src="docs/enquete/07-auteur-du-contrat.jpg" alt="7. L'auteur du contrat : Les métadonnées du PDF donnent un premier nom." width="430"></a><br><b>7. L'auteur du contrat</b><br>Les métadonnées du PDF donnent un premier nom.</td>
<td width="50%" valign="top"><a href="docs/enquete/08-siren-et-registre.gif"><img src="docs/enquete/08-siren-et-registre.jpg" alt="8. SIREN et registre : Le SIREN des mentions légales mène à une société radiée, et à son gérant." width="430"></a><br><b>8. SIREN et registre</b><br>Le SIREN des mentions légales mène à une société radiée, et à son gérant.</td>
</tr>
<tr>
<td width="50%" valign="top"><a href="docs/enquete/09-qr-code.gif"><img src="docs/enquete/09-qr-code.jpg" alt="9. Lire un QR code : Sur l'affichette du forum, Uatu lit le QR code." width="430"></a><br><b>9. Lire un QR code</b><br>Sur l'affichette du forum, Uatu lit le QR code.</td>
<td width="50%" valign="top"><a href="docs/enquete/10-transcrire-un-vocal.gif"><img src="docs/enquete/10-transcrire-un-vocal.jpg" alt="10. Transcrire un vocal : Le message vocal est transcrit sur le Mac, rien n'est envoyé." width="430"></a><br><b>10. Transcrire un vocal</b><br>Le message vocal est transcrit sur le Mac, rien n'est envoyé.</td>
</tr>
<tr>
<td width="50%" valign="top"><a href="docs/enquete/11-courriel.gif"><img src="docs/enquete/11-courriel.jpg" alt="11. Un courriel : Le .eml glissé dans Uatu : réponse vers un autre domaine, SPF, DMARC, IP d'origine." width="430"></a><br><b>11. Un courriel</b><br>Le .eml glissé dans Uatu : réponse vers un autre domaine, SPF, DMARC, IP d'origine.</td>
<td width="50%" valign="top"><a href="docs/enquete/12-carte.gif"><img src="docs/enquete/12-carte.jpg" alt="12. La carte : Les lieux de l'enquête sur une carte liée à la note." width="430"></a><br><b>12. La carte</b><br>Les lieux de l'enquête sur une carte liée à la note.</td>
</tr>
<tr>
<td width="50%" valign="top"><a href="docs/enquete/13-carnet-rempli.gif"><img src="docs/enquete/13-carnet-rempli.jpg" alt="13. Le carnet rempli : Tout s'est rangé dans la note, au fil des clics." width="430"></a><br><b>13. Le carnet rempli</b><br>Tout s'est rangé dans la note, au fil des clics.</td>
</tr>
</table>

## Ce qu'Uatu sait faire

Un clip par fonction. Cliquer sur une image pour voir l'animation.


### Son et vidéo

<table>
<tr>
<td width="33%" valign="top"><a href="docs/fonctions/01-forme-d-onde.gif"><img src="docs/fonctions/01-forme-d-onde.jpg" alt="Forme d'onde : Les coups et les blancs sont déjà repérés." width="280"></a><br><b>Forme d'onde</b><br>Les coups et les blancs sont déjà repérés.</td>
<td width="33%" valign="top"><a href="docs/fonctions/02-morse.gif"><img src="docs/fonctions/02-morse.jpg" alt="Morse : Lu sur le ton comme sur l'onde." width="280"></a><br><b>Morse</b><br>Lu sur le ton comme sur l'onde.</td>
<td width="33%" valign="top"><a href="docs/fonctions/03-spectrogramme.gif"><img src="docs/fonctions/03-spectrogramme.jpg" alt="Spectrogramme : Quelqu'un a écrit dans le son." width="280"></a><br><b>Spectrogramme</b><br>Quelqu'un a écrit dans le son.</td>
</tr>
<tr>
<td width="33%" valign="top"><a href="docs/fonctions/04-video-image-par-image.gif"><img src="docs/fonctions/04-video-image-par-image.jpg" alt="Vidéo image par image : « Capturer cette image » l'ouvre en grand." width="280"></a><br><b>Vidéo image par image</b><br>« Capturer cette image » l'ouvre en grand.</td>
</tr>
</table>

### Images

<table>
<tr>
<td width="33%" valign="top"><a href="docs/fonctions/05-metadonnees-et-images-cles.gif"><img src="docs/fonctions/05-metadonnees-et-images-cles.jpg" alt="Métadonnées d'une vidéo : Appareil, date et position." width="280"></a><br><b>Métadonnées d'une vidéo</b><br>Appareil, date et position.</td>
<td width="33%" valign="top"><a href="docs/fonctions/06-images-d-un-gif.gif"><img src="docs/fonctions/06-images-d-un-gif.jpg" alt="Images d'un GIF : Il ouvre tout seul la plus brève." width="280"></a><br><b>Images d'un GIF</b><br>Il ouvre tout seul la plus brève.</td>
<td width="33%" valign="top"><a href="docs/fonctions/07-eclaircir-une-photo.gif"><img src="docs/fonctions/07-eclaircir-une-photo.jpg" alt="Éclaircir une photo : Une photo toute noire devient lisible." width="280"></a><br><b>Éclaircir une photo</b><br>Une photo toute noire devient lisible.</td>
</tr>
<tr>
<td width="33%" valign="top"><a href="docs/fonctions/08-mettre-a-plat.gif"><img src="docs/fonctions/08-mettre-a-plat.jpg" alt="Mettre à plat : Un panneau vu de biais remis de face." width="280"></a><br><b>Mettre à plat</b><br>Un panneau vu de biais remis de face.</td>
<td width="33%" valign="top"><a href="docs/fonctions/09-detecter-un-ajout.gif"><img src="docs/fonctions/09-detecter-un-ajout.jpg" alt="Détecter un ajout : Ce qui a été ajouté ressort en clair (ELA)." width="280"></a><br><b>Détecter un ajout</b><br>Ce qui a été ajouté ressort en clair (ELA).</td>
<td width="33%" valign="top"><a href="docs/fonctions/22-recherche-inversee.gif"><img src="docs/fonctions/22-recherche-inversee.jpg" alt="Recherche inversée : Google Lens, Yandex, Bing, TinEye, ou les quatre." width="280"></a><br><b>Recherche inversée</b><br>Google Lens, Yandex, Bing, TinEye, ou les quatre.</td>
</tr>
<tr>
<td width="33%" valign="top"><a href="docs/fonctions/23-soleil-et-ombres.gif"><img src="docs/fonctions/23-soleil-et-ombres.jpg" alt="Soleil et ombres : À 14 h, le soleil est au sud : l'heure colle bien mieux." width="280"></a><br><b>Soleil et ombres</b><br>À 14 h, le soleil est au sud : l'heure colle bien mieux.</td>
<td width="33%" valign="top"><a href="docs/fonctions/25-aperisolve.gif"><img src="docs/fonctions/25-aperisolve.jpg" alt="Stéganographie : Aperi'Solve trouve le message caché dans le bleu." width="280"></a><br><b>Stéganographie</b><br>Aperi'Solve trouve le message caché dans le bleu.</td>
</tr>
</table>

### Décoder et localiser

<table>
<tr>
<td width="33%" valign="top"><a href="docs/fonctions/10-decodeur.gif"><img src="docs/fonctions/10-decodeur.jpg" alt="Décodeur : Uatu reconnaît du base64 et le lit." width="280"></a><br><b>Décodeur</b><br>Uatu reconnaît du base64 et le lit.</td>
<td width="33%" valign="top"><a href="docs/fonctions/11-code-de-lieu.gif"><img src="docs/fonctions/11-code-de-lieu.jpg" alt="Code de lieu : « Fiche du lieu » le traduit en tous formats." width="280"></a><br><b>Code de lieu</b><br>« Fiche du lieu » le traduit en tous formats.</td>
<td width="33%" valign="top"><a href="docs/fonctions/12-distance-et-azimut.gif"><img src="docs/fonctions/12-distance-et-azimut.jpg" alt="Distance et azimut : Uatu trace la ligne et donne l'arrivée." width="280"></a><br><b>Distance et azimut</b><br>Uatu trace la ligne et donne l'arrivée.</td>
</tr>
<tr>
<td width="33%" valign="top"><a href="docs/fonctions/13-trace-gps.gif"><img src="docs/fonctions/13-trace-gps.jpg" alt="Tracé GPS : À pied, un arrêt, puis en voiture." width="280"></a><br><b>Tracé GPS</b><br>À pied, un arrêt, puis en voiture.</td>
<td width="33%" valign="top"><a href="docs/fonctions/14-pseudo.gif"><img src="docs/fonctions/14-pseudo.jpg" alt="Pseudo : Les outils à lancer sont prêts." width="280"></a><br><b>Pseudo</b><br>Les outils à lancer sont prêts.</td>
</tr>
</table>

### Analyse de site

<table>
<tr>
<td width="33%" valign="top"><a href="docs/fonctions/15-comparer-a-une-archive.gif"><img src="docs/fonctions/15-comparer-a-une-archive.jpg" alt="Comparer à une archive : Le nom, le téléphone et le mail ont changé." width="280"></a><br><b>Comparer à une archive</b><br>Le nom, le téléphone et le mail ont changé.</td>
<td width="33%" valign="top"><a href="docs/fonctions/16-documents-archives.gif"><img src="docs/fonctions/16-documents-archives.jpg" alt="Documents archivés : les PDF gardés par la Wayback Machine" width="280"></a><br><b>Documents archivés</b><br>Les PDF gardés par la Wayback Machine : l'auteur y est encore.</td>
<td width="33%" valign="top"><a href="docs/fonctions/17-infos-cachees.gif"><img src="docs/fonctions/17-infos-cachees.jpg" alt="Infos cachées : Adresse, téléphone et position écrits dans le code." width="280"></a><br><b>Infos cachées</b><br>Adresse, téléphone et position écrits dans le code.</td>
</tr>
<tr>
<td width="33%" valign="top"><a href="docs/fonctions/18-robots-et-sitemap.gif"><img src="docs/fonctions/18-robots-et-sitemap.jpg" alt="robots.txt et sitemap : Celui-ci cache un brouillon." width="280"></a><br><b>robots.txt et sitemap</b><br>Celui-ci cache un brouillon.</td>
<td width="33%" valign="top"><a href="docs/fonctions/19-fichiers-a-telecharger.gif"><img src="docs/fonctions/19-fichiers-a-telecharger.jpg" alt="Fichiers à télécharger : « Analyser » : cette sauvegarde est en fait une photo." width="280"></a><br><b>Fichiers à télécharger</b><br>« Analyser » : cette sauvegarde est en fait une photo.</td>
<td width="33%" valign="top"><a href="docs/fonctions/20-capture-de-page.gif"><img src="docs/fonctions/20-capture-de-page.jpg" alt="Capture de page : Toute la page, de haut en bas, dans Téléchargements." width="280"></a><br><b>Capture de page</b><br>Toute la page, de haut en bas, dans Téléchargements.</td>
</tr>
<tr>
<td width="33%" valign="top"><a href="docs/fonctions/24-agenda-google.gif"><img src="docs/fonctions/24-agenda-google.jpg" alt="Agenda Google : Toutes les dates, avec l'export en CSV ou ICS." width="280"></a><br><b>Agenda Google</b><br>Toutes les dates, avec l'export en CSV ou ICS.</td>
</tr>
</table>

### Carnet

<table>
<tr>
<td width="33%" valign="top"><a href="docs/fonctions/21-modeles-et-recherche.gif"><img src="docs/fonctions/21-modeles-et-recherche.jpg" alt="Modèles et recherche : La loupe cherche dans toutes les notes." width="280"></a><br><b>Modèles et recherche</b><br>La loupe cherche dans toutes les notes.</td>
</tr>
</table>

## Le détail

### Cette page

Une seule liste de sections repliables, avec un filtre commun, un export Markdown (pour un writeup) et JSON, et « + Carnet » partout.

- **Images** : tout ce que la page contient, même caché (srcset, lazy-load, og:image, fonds CSS, liens). « Montrer » fait défiler la page jusqu'à l'image.
  - **Exiftool** : type réel, SHA-256, GPS avec liens vers les cartes, soleil et ombres, appareil, n° de série, dates, auteur, indices de retouche,
    données cachées après la fin du fichier, miniature intégrée, en-têtes HTTP, toutes les métadonnées (EXIF, XMP, IPTC, ICC, MakerNote, textes PNG).
  - **Retoucher** : recadrer, pivoter, redresser, lumière, netteté, « Mettre à plat » une surface vue de biais, ELA en local. Tout est calculé sur le Mac.
  - **Lire un QR code** ou un code-barres, sans rien envoyer. **Images d'un GIF**, une par une.
  - **Recherche inversée** : Google Lens, Yandex, Bing, TinEye, ou les quatre, même pour une zone choisie ou une image du Mac. **Aperi'Solve** après confirmation.
- **Vidéo & audio** : lecteur image par image, métadonnées MP4 et MOV (GPS, appareil, dates), images clés à fréquence réglable,
  forme d'onde, spectrogramme, **morse** lu sur le ton comme sur l'onde (puis clavier de téléphone ou geohash), **transcription**
  horodatée et cliquable, commande yt-dlp à copier. YouTube, Vimeo, TikTok, X, Facebook et Instagram sont reconnus.
- **Documents** : métadonnées des PDF, Word, Excel, PowerPoint, OpenDocument et RTF (auteurs, logiciel, dates, feuilles masquées), lues en local.
- **Contacts et liens** : mails (même camouflés en « [at] ») et téléphones avec leurs pivots (Epieos, Have I Been Pwned, WhatsApp…), réseaux sociaux, sites liés.
- **Infos cachées** : commentaires HTML, éléments masqués, JSON-LD, ID de comptes, traceurs, lieux, entreprises (SIREN, SIRET, TVA), portefeuilles crypto.
- **Agenda Google** intégré : tous les événements, export CSV ou ICS.
- **Fichiers** : robots.txt, sitemap, security.txt…, seulement sur clic, et les fichiers à télécharger, que « Analyser » ouvre dans la bonne fiche.
- **Domaine** : ViewDNS, crt.sh, RDAP, web-check, Shodan (et hash du favicon), urlscan, SecurityTrails, Whoxy.
- **Archives** : Wayback Machine, archive.today, Memento… **Comparer à une archive** (ce qui a disparu, changé ou été ajouté) et **documents archivés** du domaine.
- **Capture** : toute la page en un seul PNG, même très longue, même quand c'est un bloc interne qui défile.
- **Boutons selon le site** : GitHub (`.patch` avec le mail de l'auteur), Facebook, X, YouTube, Reddit.

### Outils

Une barre où coller un lieu, un pseudo, un code ou un mail : Uatu devine ce que c'est, et « Lu comme » corrige s'il se trompe.

- **Lieux** : décimal, DMS, plus code, geohash, MGRS, UTM, Maidenhead, même mal tapés ; Google Maps, Street View, OSM, ADS-B Exchange, SunCalc.
- **Distance et azimut** : un départ, puis des étapes (`246° 12.5 km`, `5 km au nord-est`), tracées sur une carte.
- **Pseudo** : WhatsMyName, recherches exactes, commandes Sherlock et Maigret à copier.
- **Décoder** : base64, hex, JWT, morse, ROT13, timestamps, ID Snowflake, codes ASCII, A1Z26, clavier de téléphone… « Continuer » décode le résultat à son tour.
- **Mails .eml** : expéditeur, trajet, IP d'origine probable, SPF, DKIM et DMARC, vraies destinations des liens, pixels espions, pièces jointes.

Le bouton **Toolbox** ouvre [ma Toolbox](https://not-skg.fr/Toolbox/Toolbox), qui regroupe les outils qui n'ont pas leur place dans l'extension.

### Carte et carnet

- **Carnet** : notes Markdown gardées sur le Mac (titres, cases à cocher, tableaux, images), modèles de note, recherche dans toutes les notes, export .md.
  Les coordonnées, mails et pseudos d'une note se cliquent. Bouton « Dossier » : les notes deviennent des fichiers .md dans le dossier de votre choix.
- **Carte** : plusieurs cartes, chacune liée à une note, avec points, distances, cercles, surfaces et calques. Import et export GeoJSON, KML, KMZ, GPX, CSV ;
  un tracé horodaté montre vitesses, arrêts et altitude. Fond OpenFreeMap, vue satellite, Street View en clic droit.

## Clics droits

| Où | Menu |
|---|---|
| Sur une image | Uatu > Exiftool, Lire un QR code, RIS GG Lens, RIS Yandex, RIS Bing, RIS TinEye, RIS ALL, Ajouter au carnet |
| Sur la page | Uatu : analyser cette page |
| Sur une sélection | Uatu : ajouter au carnet · décoder la sélection · pivoter sur ce pseudo · localiser ce code |

## Prérequis

- Un Mac avec puce Apple (M1 ou plus récent) et environ 600 Mo d'espace libre (le modèle de transcription est inclus).
- macOS 14 ou plus récent. Testé sur macOS 27 et Safari 27.
- Pour la transcription : **macOS 26 ou plus**, pour qu'elle utilise la carte graphique. Avant, elle passe par le processeur
  et devient très lente. Mesure faite sur un seul Mac, un MacBook Air M5 : 54 s de son transcrites en 19 s,
  plus une dizaine de secondes la première fois, le temps de charger le modèle.

## Installation

> Passez par la page [Releases](https://github.com/Not-Skg/Tools/releases) (ou la commande ci-dessous) : le modèle de
> transcription est trop gros pour le code source de GitHub. Un simple `git clone` donne une extension où tout marche sauf « Transcrire ».

### Option 1 (recommandée) : une commande, sans Xcode

Dans le Terminal :

```bash
curl -fsSL https://raw.githubusercontent.com/Not-Skg/Tools/main/uatu/scripts/install-release.sh | zsh
```

Ce que fait la commande ([le script](scripts/install-release.sh), à lire avant si vous voulez) : elle vérifie que le Mac a une puce Apple,
télécharge le zip de la dernière release Uatu de ce dépôt (environ 470 Mo), installe `~/Applications/Uatu.app` en remplaçant
l'ancienne version, puis lance l'app une fois, cachée, pour que Safari découvre l'extension. Elle ne demande aucun mot de passe
et ne touche à rien d'autre. Pour mettre à jour, relancer la même commande.

> **Pourquoi aucune alerte de macOS ?** Uatu est signé sur mon Mac, pas par un compte développeur Apple, et n'est donc pas
> validé (notarisé) par Apple. macOS ne fait ce contrôle (Gatekeeper) que sur les fichiers téléchargés par un navigateur :
> un fichier récupéré avec `curl` n'est pas marqué, donc pas contrôlé. Vous faites confiance à ce dépôt plutôt qu'à Apple.
> Si vous préférez le contrôle de macOS, prenez l'option 2.

Puis, une seule fois, dans Safari :

1. Réglages > Avancées : cocher « Afficher les fonctionnalités pour les développeurs Web ».
2. Réglages > Développeur : cocher « Autoriser les extensions non signées » (mot de passe du Mac).
3. Réglages > Extensions : cocher Uatu, puis « Modifier les sites web… » > « Autoriser » sur tous les sites.

> **À savoir** : Safari décoche « Autoriser les extensions non signées » à chaque fois qu'il quitte : il faut refaire l'étape 2
> après chaque relance de Safari. Uatu n'est pas signé par un compte développeur Apple (99 $ par an), seule façon d'éviter ça.

À la première capture de page ou au premier export, Safari peut demander d'autoriser les téléchargements pour Uatu.

### Option 2 : télécharger le zip à la main

1. Télécharger `Uatu-vX.Y.Z.zip` dans les [Releases](https://github.com/Not-Skg/Tools/releases), le décompresser et glisser `Uatu.app` dans `Applications`.
2. Lancer Uatu.app. macOS la bloque la première fois : Réglages Système > Confidentialité et sécurité > « Ouvrir quand même ».
3. Faire les trois réglages Safari de l'option 1.

### Option 3 : compiler depuis les sources

Prérequis : Xcode complet (App Store), lancé une fois. Pas besoin de compte développeur.

```bash
git clone https://github.com/Not-Skg/Tools.git
cd Tools/uatu
./scripts/get-model.sh
./scripts/install.sh
```

`get-model.sh` récupère le modèle de transcription dans la dernière release. `install.sh` génère le projet Xcode dans `xcode/`,
compile avec une signature locale, installe `~/Applications/Uatu.app` et la présente à Safari. Faire ensuite les réglages Safari
de l'option 1. Pour mettre à jour : `git pull`, puis `./scripts/install.sh`, puis recharger les onglets ouverts.

### Essai rapide, sans rien installer

Safari > Réglages > Développeur > « Ajouter une extension temporaire… », puis choisir le dossier `extension` d'un clone.
Safari la retire quand il quitte. Sans `get-model.sh`, « Transcrire » ne marche pas.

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
- Transcription, morse, forme d'onde, retouche, lecture des QR codes : calculés sur le Mac.
- Le carnet et les cartes restent sur le Mac. Seules les zones de carte affichées sont demandées à OpenFreeMap.
- La capture de page fait défiler la page comme un humain, ce qui peut déclencher le chargement paresseux d'images.

## Arborescence

```
uatu/
├── extension/        l'extension web (Manifest V3), seule partie embarquée dans l'app
│   ├── manifest.json
│   ├── background.js menus contextuels
│   ├── popup/        la fenêtre Uatu (Cette page, Outils, carte, carnet)
│   ├── viewer/       fiches Exiftool, retouche
│   ├── site/         analyse de site et Outils (voir site/README.md)
│   ├── lib/          exifr, marked, MapLibre, zxing, morse, mails, styles communs
│   │   └── whisper/  moteur de transcription ; model/onnx/ n'est que dans les releases
│   ├── icons/        générées depuis logos/
│   └── _locales/
├── native/           partie Mac de l'app (dossier du carnet)
├── scripts/
│   ├── install-release.sh    installe la dernière release (option 1)
│   ├── get-model.sh          récupère le modèle de transcription (option 3)
│   ├── install.sh            compile et installe l'app
│   ├── whisper/              reconstruit le moteur de transcription (Node)
│   ├── make-xcode.sh         ouvre le projet dans Xcode
│   ├── set-logo.sh           régénère les icônes
│   ├── make_test_docs.py     documents de la page de test
│   └── make_test_videos.sh   vidéos de la page de test
├── test-page/        site local factice pour tester chaque fonction
├── tests/            tests sans navigateur (node tests/morse.mjs, node tests/eml.mjs…)
├── logos/
└── docs/             GIF du README (enquete/, fonctions/) et crédits des photos
```

Les dossiers `xcode/` (généré par les scripts) et `extension/lib/whisper/model/onnx/` (environ 560 Mo, dans le zip des releases) ne sont pas versionnés.

## Changer de logo

```bash
./scripts/set-logo.sh logos/Uatu-amethyste.png
```

## Licence

MIT. Composants tiers, chacun avec sa licence dans `extension/lib/` :
- exifr 7.1.3 (MIT), marked (MIT), fzstd (MIT), zxing-wasm (MIT), MapLibre GL JS (BSD-3-Clause).
- Whisper large-v3-turbo d'OpenAI (MIT), d'après la conversion de sherpa-onnx (Apache 2.0), réduit pour Uatu ;
  Transformers.js (Apache 2.0) et ONNX Runtime Web (MIT). Détails : `extension/lib/whisper/LICENCES.txt`.

Les photos des démonstrations sont sous licence CC BY 2.0, avec leurs auteurs dans [docs/CREDITS.md](docs/CREDITS.md).
