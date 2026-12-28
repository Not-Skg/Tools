# Uatu · volet « analyse de site »

Ouverture : bouton « Analyser le site » du popup, ou clic droit > « Uatu : analyser cette page ».
Dans le panneau, cette page est la suite de « Cette page » : une iframe haute comme son contenu (`uatu-site:height`), filtrée et commandée par `popup/popup.js` (`uatu-site:filter`, `:open`, `:click`).

Page : `site/analyze.html?tab=<id>` (sans paramètre : dernier onglet web de la fenêtre).

| Fichier | Rôle |
|---|---|
| `background-site.js` | Menu contextuel `site-analyze`, capture pleine page par étapes (messages `site:capture-begin` / `-at` / `-end`, pilotés par `analyze.js`), ouverture (`site:open`). Chargé par `background.js` via `importScripts`. |
| `inject.js` | `uatuCollectPage()` : injectée dans la page et ses iframes ; lit commentaires, éléments masqués, scripts, meta, mails et téléphones. Ne modifie rien. |
| `archives.js` | Liens Wayback Machine, archive.today, Memento Time Travel, Arquivo.pt, Ghostarchive. |
| `archdocs.js` | `UATU_ARCHDOCS` : documents du domaine gardés par la Wayback Machine (API CDX) : requête, tri, doublons, liste. Utilise `docmeta.js`. Test : `node tests/archdocs.mjs`. |
| `archdiff.js` | `UATU_ARCHDIFF` : page ouverte (ou capture) comparée à une capture de la Wayback Machine. Utilise `archdocs.js` (requêtes) et `socials.js`. Test : `node tests/archdiff.mjs`. |
| `calendar.js` | Agendas Google : détection de l'ID (page, iframe, lien), lecture du flux iCal public, export CSV/ICS. |
| `geocodes.js` / `geo.html` | Codes de localisation : reconnaissance, décodage, conversions ; fiche d'un lieu, dans le panneau. Envoie les points lus à la carte (`uatu-tool:places`). |
| `geomeasure.js` | `UATU_MEASURE` : distance, azimut, point atteint (sphère et WGS84), lecture des coordonnées mal tapées. Chargé seulement par `geo.html`. |
| `tracemap.js` | `UATU_TRACE` : carte du tracé dans Lieux, MapLibre (`lib/maplibre`) et fond OpenFreeMap. |
| `geosearch.js` | `UATU_SEARCH` : recherche de la carte (éléments, Photon, IGN). Test : `node tests/geosearch.mjs`. |
| `map.html/.css/.js` | Carte du panneau (tiroir, agrandie ou à droite) : carte de skg (points, distances, cercles, surfaces, groupes, calques). Reliée au panneau par `popup/mapview.js`. |
| `mapdata.js` | `UATU_MAP` : mesures, lecture des listes et des fichiers (CSV, GeoJSON, KML, GPX), export. Test : `node tests/mapdata.mjs`. |
| `mapicons.js` | `UATU_ICONS` : repères et icônes, dessinés sur place. |
| `sitefiles.js` | Fichiers du site (robots.txt, sitemap, security.txt, ads.txt, humans.txt) : récupération sur clic et lecture. |
| `siteactions.js` | Boutons selon le site visité (GitHub, Facebook, X, YouTube, Reddit). |
| `entities.js` | SIREN/SIRET (Luhn), TVA FR (clé), adresses BTC/LTC/DOGE/TRX (base58check, bech32), ETH, XMR : reconnaissance et pivots. |
| `docmeta.js` | Métadonnées des documents liés (PDF, OOXML, ODF, RTF), lecture locale. |
| `decoders.js` / `decode.html` | Décodeurs de la sélection (clic droit « décoder »). |
| `pivots.js` | Pivots sur mails/téléphones : Epieos, Have I Been Pwned, recherche Google exacte, WhatsApp, commandes holehe / PhoneInfoga. Numéro à 10 chiffres commençant par 0 supposé français (+33). Pivots des ID de comptes (avis Google Maps, Marketplace, BuiltWith). |
| `socials.js` | Reconnaissance des liens vers les réseaux sociaux. |
| `viewdns.js` | Liens ViewDNS + heuristique de domaine enregistrable. |
| `analyze.html/.js/.css` | Panneau de résultats, filtre, export JSON, assemblage de la capture. |

## Mails et téléphones
Sources : texte affiché, texte masqué, liens mailto/tel/sms/wa.me, attributs (value, content, title, alt, data-*), commentaires, et scripts inline (mails seulement). Mails camouflés « [at] / [dot] » reconnus. Téléphones repérés par motif (+/00 puis 9 à 15 chiffres, ou 0 initial puis 9 à 12 chiffres). Écartés : dates (AAAA-MM-JJ, JJ.MM.AAAA), IP, décimaux et coordonnées, nombres collés à des lettres ou qui prolongent un nombre plus long (IBAN, SIRET, ISBN), montants (€, $, %…), et ce qui suit un mot comme SIRET, TVA, IBAN, commande, facture, réf., n° de série/suivi, ISBN, EAN, IMEI, id, version, prix, lat/lon, timestamp… sauf si « tél », « portable », « fax », « contact »… est juste avant. Sans préfixe ni séparateur (« 0612345678 ») : seulement un mobile 06/07 ou avec un tel mot, ou dans un attribut data-phone/tel. Un numéro français écrit « 02 61 91 04 13 » et « tel:+33261910413 » ne compte qu'une fois (les autres pays ne sont pas fusionnés, faute de certitude). Deux balises collées (« <span>Directrice</span><a>a.dupont@…</a> ») ne donnent plus « Directricea.dupont@… » : le mail est coupé au début de son nœud texte (`tests/contacts.mjs`). Pièges testés : `node uatu/tests/phone.mjs` (49 cas, hors navigateur).

## Infos cachées dans le code

Moteur du site (meta generator, chemins typiques), fiche pour les moteurs de recherche (JSON-LD, objets imbriqués mis à plat : adresse, auteur…), dates écrites dans le code (`<time>`, attributs data-*, variables createdOn/upload_date… des scripts inline, date déduite des ID TikTok), ID de comptes (chaîne YouTube, Gaia ID, Facebook, Instagram) et traceurs (Analytics, Tag Manager, AdSense, Pixel). Chaque trouvaille dit d'où elle vient et a un bouton « Voir la source » (extrait du code). Les images sont dans l'onglet Images. La balise generator n'est plus répétée dans « Balises meta ».

## Décoder une sélection

Clic droit « Uatu : décoder la sélection » (vue `decode.html` dans la fenêtre Uatu, décodage local dans `decoders.js`) : base64, hex, JWT, binaire, morse, URL, entités HTML, ROT13, timestamps Unix (s, ms, µs, ns), ID Snowflake (X, Discord, Instagram, TikTok, LinkedIn, Mastodon), empreintes (MD5/SHA), liens défangés, adresses MAC. Boutons CyberChef (Magic), fabricant MAC, Wigle (copie la valeur : Wigle exige une connexion), et cartes si la sélection est un lieu.

## Pivot sur un pseudo

Clic droit sur une sélection « Uatu : pivoter sur ce pseudo » (vue `user.html` dans la fenêtre Uatu) : WhatsMyName, recherche Google exacte (générale et limitée aux grands réseaux), commandes Sherlock et Maigret à copier. Accepte @pseudo, un lien de profil, ou plusieurs pseudos séparés par des virgules.

## Lieux et coordonnées

Section affichée seulement si la page en contient : coordonnées décimales ou DMS, ///what3words, plus codes, MGRS / UTM, liens Google Maps / OSM / Apple Plans, cartes Google intégrées, balises meta géo. Décodage local (`geocodes.js`). Clic droit sur une sélection : « Uatu : localiser ce code » ouvre `geo.html` (conversions décimal, DMS, plus code, geohash, MGRS, Maidenhead ; liens Google Maps, Street View, OSM, Google Earth, what3words ; aperçu OpenStreetMap). En sélection, geohash et Maidenhead sont aussi reconnus.

### Distance, azimut et coordonnées mal tapées

Dans Outils > Lieux. « Distance et azimut » : un départ, puis un point ou un azimut et une distance par ligne (« 246° 12.5 km », « 5 km au nord-est »), à la suite ou tous depuis le départ. Le grand chiffre est calculé sur la sphère, comme dCode ; WGS84 est à côté. Le tracé s'affiche sur une carte dans la fenêtre (MapLibre, fond OpenFreeMap, chargés seulement quand le bloc est ouvert avec un trajet) ; « Ouvrir en grand » l'ouvre dans geojson.io. Les coordonnées mal tapées sont lues seulement si tout le texte est une paire de coordonnées ; sans N/S/E/O, les hémisphères possibles sont proposés. Cette tolérance n'est pas dans `geocodes.js`, donc pas dans l'analyse automatique. Test : `node tests/geomeasure.mjs`.

## Carte

Carte du panneau, indépendante de la page visitée. Tout est gardé dans `storage.local` (`uatu-map` ; position de la carte dans `uatu-map-view`). Un calque contient des éléments et des groupes. `site/map.js` réessaie quand le stockage de Safari échoue, puis l'affiche ; une carte qui n'a pas pu être lue n'est jamais écrasée. Distances sur la sphère, comme dans Lieux, WGS84 à côté ; surfaces ramenées à l'ellipsoïde WGS84. 5000 éléments au plus. L'export est un GeoJSON que d'autres outils lisent ; la propriété `uatu` garde calques, groupes, icônes et cercles pour le réimport. Seules les zones affichées sont demandées à tiles.openfreemap.org.

Vue satellite (rien n'est demandé en mode Plan) : photos aériennes de l'IGN en France (`data.geopf.fr`, WMTS public sans clé, Licence Ouverte) au-dessus de Sentinel-2 dans le monde (`tiles.maps.eox.at`, EOxCloudless, 10 m par pixel, CC BY-NC-SA 4.0 : usage non commercial, mention obligatoire). Le blanc que l'IGN renvoie hors de France est rendu transparent. Esri World Imagery est écarté : ses conditions demandent un compte ArcGIS. « POI » affiche les points d'intérêt du plan OpenStreetMap (bars, hôtels, musées…) : un clic montre le nom, avec « Ajouter à ma carte » et Street View, et les outils Point, Distance, Cercle et Surface s'y accrochent (lieu entouré) ; masquer les POI pour poser librement ; « Mes noms », ceux des éléments de la carte. Clic droit : Street View et Google Maps satellite (dans Safari), ajouter un point, copier la position.

Fichiers : GPX, KML, KMZ, GeoJSON, et CSV avec des colonnes de coordonnées, s'ouvrent dans la carte depuis tout point d'entrée du panneau (`isMapFile` dans `popup/import.js`, message `uatu-map:files`). Un tracé garde ses heures et altitudes (`track`, voir l'en-tête de `mapdata.js`) : sa fiche donne départ, arrivée, durée, vitesses, arrêts (2 min ou plus dans un rayon de 25 m), coupures d'enregistrement (5 min ou plus) et un profil à survoler. Les heures sont en UTC, avec celle du Mac à côté ; une heure sans fuseau est lue en UTC, comme le veut le format GPX. « Colorer selon la vitesse » colore le tracé en cinq pas (`speed: true` sur l'élément) ; l'échelle ignore les 5 % de temps les plus rapides, et un saut GPS isolé (parti au loin puis revenu) ne compte pas dans les vitesses. La souris sur un tracé horodaté donne la vitesse et l'heure, une ligne par passage. Un tracé enregistré ne se déforme pas à la souris. L'export GeoJSON garde les heures (`coordTimes`).

Recherche (raccourci `/`) : pendant la frappe, seulement les éléments de la carte, les coordonnées et les codes de localisation, lus sur place : plus code (entier, court près du centre de la carte ou avec une ville), MGRS, UTM, geohash, Maidenhead, dans n'importe quelle casse ; what3words s'ouvre sur leur site. Un code qui ressemble à un mot, une route ou un code postal est proposé, mais Entrée cherche un lieu (« geohash brest » force la lecture). Cette lecture (`UATU_SEARCH.codes`) est réservée au texte tapé à la main. La petite carte du tiroir a la même barre. Le texte part en ligne seulement sur Entrée : à `photon.komoot.io` (OpenStreetMap, monde, sans clé), et à `data.geopf.fr` (IGN, France) s'il contient un chiffre ou si Photon ne répond pas. Ni la position de la carte ni les points ne sont envoyés. Le serveur public de Photon est réservé aux recherches « très occasionnelles » et sans garantie : ne pas ajouter de recherche pendant la frappe. Nominatim est écarté : autocomplétion interdite, application à identifier par Referer ou User-Agent.

## Entreprises et portefeuilles crypto (deux sections)

Sections « Entreprises » et « Portefeuilles crypto », chacune affichée seulement si la page en contient (texte visible ou masqué, liens bitcoin:). SIREN et SIRET : clé de Luhn et un mot qui les annonce à côté (SIREN, SIRET, RCS, immatriculation) ; TVA FR : clé vérifiée. Pivots : Annuaire des entreprises, Pappers, Societe.com, BODACC, Google. Portefeuilles : sommes de contrôle vérifiées (BTC, LTC, DOGE, Tron) ; ETH et Monero seulement près d'un mot qui parle de crypto. Pivots : mempool.space, Blockchair, WalletExplorer, Etherscan, Blockscan, Arkham, Tronscan. Réseaux de test : adresses tb1…, m/n/2… (testnet4, testnet3, signet sur mempool.space), testnets Litecoin et Dogecoin (Google) ; pour ETH et Tron, explorateurs Sepolia, Hoodi, Nile, Shasta proposés en plus. Aussi dans Décoder (sans exiger de mot-clé) ; un groupe de chiffres pris dans une suite plus longue (codes ASCII « 72 101 108 108 111… », listes) n'est jamais lu comme SIREN, et un décodage qui donne du texte passe avant ces pistes (`tests/entities.mjs`).

## Documents liés

Affichés dans « Cette page » (section « Documents », thread images), qui utilise `docmeta.js` : `UATU_DOCMETA.typeOf(url)`, `readable(kind)`, `read(bytes, kind)` → `[[libellé, valeur]]`. Ne pas changer ces noms ni leurs retours sans prévenir le thread images. Lecture locale : PDF (Info, XMP, flux compressés), OOXML (core/app, auteurs w:author, feuilles masquées), ODF (meta.xml), RTF.

## Outils de la Toolbox de skg

- Décoder : une URL sélectionnée affiche ses paramètres, chacun décodé sur place (timestamps, ID Snowflake, base64…), plus le bouton Unfurl (hindsig.ht, copie l'URL). Adresse MAC → 3wifi (BSSID) ; nom de Wi-Fi → 3wifi (ESSID). Plaque probable (SIV, FNI, ou court mélange lettres/chiffres) → platesmania (copie la plaque).
- Domaine et infra : Whoxy (reverse whois par mot-clé, /keyword/<nom>). Mails : Whoxy (copie le mail).
- Lieux (section et page Lieux) : ADS-B Exchange (avions autour du point, `lat`/`lon`/`zoom`), Overpass Turbo (`?C=lat;lon;16`), findthatspot, movie-locations.
- Unfurl, 3wifi, platesmania et Whoxy (mail) ne se préremplissent pas : Uatu copie la valeur avant d'ouvrir.

## Domaine et infra

Bloc ViewDNS (whois, DNS, reverse IP…) plus une ligne « Infra » : crt.sh (sous-domaines par les certificats), RDAP (client.rdap.org), web-check, Shodan (hostname ou IP), urlscan, SecurityTrails. « Hash favicon » lit l'icône du site (une requête, sans cookies, cache accepté) et calcule le hash Shodan (MurmurHash3 du base64 à 76 colonnes, comme `mmh3.hash(codecs.encode(data, 'base64'))`) : bouton Shodan `http.favicon.hash:`.

## Boutons selon le site

Barre affichée en haut de « Cette page » seulement sur ces sites, construite depuis l'URL (aucune requête) :
- GitHub : commit ou PR → `.patch` (nom et mail de l'auteur) et commit en API ; profil → fiche API, activité API, ses commits, Pseudo ; dépôt → commits, dépôt et contributeurs en API.
- Facebook : Marketplace avec l'ID du profil (URL profile.php, ou balise fb:// / meta de la page, jamais l'ID du visiteur connecté), Pseudo.
- X : ses listes, listes où il figure, Pseudo.
- YouTube : vidéo → YCF (copie l'adresse) ; chaîne → À propos, ID chaîne, Pseudo.
- Reddit : u/… → rosint (copie le pseudo), Pseudo.
« Pseudo » ouvre la vue Pseudo de la fenêtre Uatu (message `site:tool`).

## Fichiers du site

Section de « Cette page ». Rien n'est demandé au site sans clic. Une ligne par URL tentée (statut, URL cliquable, Wayback) ; contenu repliable seulement si trouvé. « Les 3 principaux » : robots.txt, sitemap, /.well-known/security.txt, espacés de 1,5 à 3 s. Le sitemap pris est celui que robots.txt déclare, sinon /sitemap.xml ; les autres emplacements (sitemap_index.xml, /security.txt, app-ads.txt) ne sont proposés qu'en bouton si le premier est absent. ads.txt et humans.txt sur demande. Une requête par fichier, sans cookies ni referrer.

## Montrer dans la page
Chaque trouvaille garde son emplacement (chemin CSS, extrait HTML, masqué ou non). « Montrer » défile jusqu'à l'élément et l'encadre (calque en shadow DOM retiré après quelques secondes). Un élément masqué est affiché 6 s puis remasqué : seule la copie locale de la page change.

## Export
« Export MD » enregistre dans Téléchargements un Markdown pour un writeup : titre, URL, date, puis une section par catégorie non vide, une ligne par résultat (valeur · source · détail), liens cliquables, sans les boutons. Il suit ce qui est affiché : si un filtre est actif, seuls les résultats correspondants sont exportés et le filtre est indiqué en tête. « JSON » exporte toujours toutes les données brutes.

## Filtrer les résultats
Le champ « Filtrer » cherche dans les lignes de résultats (texte, liens, infobulles) de toutes les sections. Pendant un filtre, les sections sans correspondance disparaissent, celles repliées qui en ont s'ouvrent (le réglage enregistré ne change pas) et un compteur s'affiche. Les boutons d'outils (DNS, archives, fichiers du site, boutons selon le site) ne sont pas filtrés.

## Capture
Enregistrée automatiquement dans Téléchargements via un lien `<a download>` (Safari n'expose pas d'API downloads). Au premier essai, Safari peut demander d'autoriser les téléchargements pour Uatu.
- Si la page ne défile pas mais qu'un bloc interne le fait (messageries, applis web), le plus grand bloc défilant visible est déroulé : en-tête au-dessus, contenu du bloc, pied en dessous. Le bloc et la position de défilement sont remis comme avant.
- Limite à 150 000 px CSS. Toujours un seul PNG : la page est assemblée sur des canvas de 16 000 px au plus (limite WebKit), encodés à la suite dans le même fichier par un petit encodeur PNG en flux (RGB, filtre Up, deflate natif via `CompressionStream`). Repli si `CompressionStream` manque : un `.zip` de `_partieN.png`. Bouton « Réenregistrer » si rien n'arrive. Pas de bouton « Ouvrir » : une URL blob de l'extension ne s'ouvre pas dans un onglet Safari.

## Documents archivés
Archives du web > Wayback Machine > « Documents archivés » : PDF, Word, Excel, PowerPoint, OpenDocument et RTF du champ Domaine, sous-domaines compris.
- Une requête à l'API CDX d'archive.org par clic, réponses 200 seulement, 1 000 lignes par clic (3 000 prenaient une minute) ; « Chercher la suite » reprend avec la clé donnée par le serveur. Les lignes arrivent par ordre d'adresse, pas de date : tant qu'il en reste, la liste est annoncée comme partielle. Délai de 150 s, annulable ; en cas d'échec, on peut se limiter à l'hôte.
- Doublons fusionnés : même adresse (http/https, www) ou même contenu (digest). La date est celle de la première copie.
- 12 lignes au départ, avec filtre par type et par nom. Le champ « Filtrer » du haut ne porte pas sur cette liste.
- « Métadonnées » télécharge la copie d'archive.org (`id_`) et la lit avec `docmeta.js`. « En ligne ? » est la seule action qui contacte le site : une requête HEAD, sans cookies.

## Comparer à une archive
Archives du web > Wayback Machine > « Comparer à une archive » : ce qui a disparu, changé ou été ajouté dans la page du champ URL.
- Deux requêtes à archive.org, chacune sur clic : la liste des versions (API CDX, versions identiques à la suite regroupées), puis la page brute (`id_`, sans barre ni adresses réécrites). Rien ne part vers le site : la page ouverte est relue dans l'onglet.
- 24 dates réparties au départ, « Toutes les dates » sur demande ; « Plus ancienne » / « Plus récente » passent d'une version à l'autre. « Après » accepte aussi une capture. Si l'onglet montre déjà une capture, elle est comparée à la plus récente.
- Comparés : contacts et comptes (mails, téléphones, pseudos, réseaux sociaux), texte (affiché ou masqué), liens, images et textes alternatifs, commentaires HTML, balises meta. L'ordre et les déplacements sont ignorés.
- Écartés : http/https, www, paramètres de suivi, tailles d'images, jetons ; adresses camouflées par Cloudflare décodées. Ce qui ne change que par des nombres ou des dates est à part, replié : à ouvrir quand même.
- Le HTML archivé passe par `DOMParser` (aucun script, aucune image chargée) et n'est affiché qu'en texte.
- Page construite en JavaScript : son archive n'a pas le texte. Uatu le dit et ne compare que l'en-tête et les commentaires. « Chercher dans les scripts archivés » télécharge jusqu'à 4 scripts du site depuis archive.org et y lit, sans les exécuter, mails, comptes, liens et phrases absents de l'autre version.
- Captures rendues compressées en zstd ou gzip : décompressées par `../lib/fzstd.js` (fzstd 0.1.1, MIT) ou le navigateur ; sinon message d'erreur, jamais de texte illisible.
- Limites : ce que les scripts ajoutent à la page ouverte apparaît comme ajouté ; le contenu des iframes n'est pas comparé.

## Discrétion
- L'analyse lit le DOM déjà chargé : aucune requête vers le site.
- Seul le bouton « Comparer avec le HTML source » envoie une requête GET (cache préféré).
- La capture fait défiler la page comme un humain ; ça peut déclencher le chargement paresseux d'images, comme une lecture normale.
- « En ligne ? », dans les documents archivés, envoie une requête HEAD au site, un document à la fois.
- Les liens ViewDNS interrogent ViewDNS, pas le site. Attention : « En-têtes HTTP » fait faire une requête au site par ViewDNS.

## Limites connues
- Capture : un seul bloc interne est déroulé (le plus grand) ; tronquée à 150 000 px CSS ; les éléments fixes sont masqués après la première tranche.
- Domaine enregistrable : liste courte de suffixes, pas la Public Suffix List (champ modifiable).
- Les iframes d'un autre domaine sont lues seulement si Safari a autorisé Uatu sur ce domaine.
