# Uatu · volet « analyse de site »

Ouverture : bouton « Analyser le site » du popup, ou clic droit > « Uatu : analyser cette page ».
Page : `site/analyze.html?tab=<id>` (sans paramètre : dernier onglet web de la fenêtre).

| Fichier | Rôle |
|---|---|
| `background-site.js` | Menu contextuel `site-analyze`, capture pleine page par étapes (messages `site:capture-begin` / `-at` / `-end`, pilotés par `analyze.js`), ouverture (`site:open`). Chargé par `background.js` via `importScripts`. |
| `inject.js` | `uatuCollectPage()` : injectée dans la page et ses iframes ; lit commentaires, éléments masqués, scripts, meta, mails et téléphones. Ne modifie rien. |
| `archives.js` | Liens Wayback Machine, archive.today, Memento Time Travel, Arquivo.pt, Ghostarchive. |
| `calendar.js` | Agendas Google : détection de l'ID (page, iframe, lien), lecture du flux iCal public, export CSV/ICS. |
| `geocodes.js` / `geo.html` | Codes de localisation : reconnaissance, décodage, conversions ; page « Localiser un code » du clic droit. |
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
Sources : texte affiché, texte masqué, liens mailto/tel/sms/wa.me, attributs (value, content, title, alt, data-*), commentaires, et scripts inline (mails seulement). Mails camouflés « [at] / [dot] » reconnus. Téléphones repérés par motif (+/00 puis 9 à 15 chiffres, ou 0 initial puis 9 à 12 chiffres). Écartés : dates (AAAA-MM-JJ, JJ.MM.AAAA), IP, décimaux et coordonnées, nombres collés à des lettres ou qui prolongent un nombre plus long (IBAN, SIRET, ISBN), montants (€, $, %…), et ce qui suit un mot comme SIRET, TVA, IBAN, commande, facture, réf., n° de série/suivi, ISBN, EAN, IMEI, id, version, prix, lat/lon, timestamp… sauf si « tél », « portable », « fax », « contact »… est juste avant. Sans préfixe ni séparateur (« 0612345678 ») : seulement un mobile 06/07 ou avec un tel mot, ou dans un attribut data-phone/tel. Pièges testés : `node uatu/tests/phone.mjs` (49 cas, hors navigateur).

## Infos cachées dans le code

Moteur du site (meta generator, chemins typiques), fiche pour les moteurs de recherche (JSON-LD, objets imbriqués mis à plat : adresse, auteur…), dates écrites dans le code (`<time>`, attributs data-*, variables createdOn/upload_date… des scripts inline, date déduite des ID TikTok), ID de comptes (chaîne YouTube, Gaia ID, Facebook, Instagram) et traceurs (Analytics, Tag Manager, AdSense, Pixel). Chaque trouvaille dit d'où elle vient et a un bouton « Voir la source » (extrait du code). Les images sont dans l'onglet Images. La balise generator n'est plus répétée dans « Balises meta ».

## Décoder une sélection

Clic droit « Uatu : décoder la sélection » (vue `decode.html` dans la fenêtre Uatu, décodage local dans `decoders.js`) : base64, hex, JWT, binaire, morse, URL, entités HTML, ROT13, timestamps Unix (s, ms, µs, ns), ID Snowflake (X, Discord, Instagram, TikTok, LinkedIn, Mastodon), empreintes (MD5/SHA), liens défangés, adresses MAC. Boutons CyberChef (Magic), fabricant MAC, Wigle (copie la valeur : Wigle exige une connexion), et cartes si la sélection est un lieu.

## Pivot sur un pseudo

Clic droit sur une sélection « Uatu : pivoter sur ce pseudo » (vue `user.html` dans la fenêtre Uatu) : WhatsMyName, recherche Google exacte (générale et limitée aux grands réseaux), commandes Sherlock et Maigret à copier. Accepte @pseudo, un lien de profil, ou plusieurs pseudos séparés par des virgules.

## Lieux et coordonnées

Section affichée seulement si la page en contient : coordonnées décimales ou DMS, ///what3words, plus codes, MGRS / UTM, liens Google Maps / OSM / Apple Plans, cartes Google intégrées, balises meta géo. Décodage local (`geocodes.js`). Clic droit sur une sélection : « Uatu : localiser ce code » ouvre `geo.html` (conversions décimal, DMS, plus code, geohash, MGRS, Maidenhead ; liens Google Maps, Street View, OSM, Google Earth, what3words ; aperçu OpenStreetMap). En sélection, geohash et Maidenhead sont aussi reconnus.

## Entreprises et portefeuilles crypto (deux sections)

Sections « Entreprises » et « Portefeuilles crypto », chacune affichée seulement si la page en contient (texte visible ou masqué, liens bitcoin:). SIREN et SIRET : clé de Luhn et un mot qui les annonce à côté (SIREN, SIRET, RCS, immatriculation) ; TVA FR : clé vérifiée. Pivots : Annuaire des entreprises, Pappers, Societe.com, BODACC, Google. Portefeuilles : sommes de contrôle vérifiées (BTC, LTC, DOGE, Tron) ; ETH et Monero seulement près d'un mot qui parle de crypto. Pivots : mempool.space, Blockchair, WalletExplorer, Etherscan, Blockscan, Arkham, Tronscan. Réseaux de test : adresses tb1…, m/n/2… (testnet4, testnet3, signet sur mempool.space), testnets Litecoin et Dogecoin (Google) ; pour ETH et Tron, explorateurs Sepolia, Hoodi, Nile, Shasta proposés en plus. Aussi dans Décoder (sans exiger de mot-clé).

## Documents liés

Affichés dans l'onglet Images (bloc « Documents », thread images), qui utilise `docmeta.js` : `UATU_DOCMETA.typeOf(url)`, `readable(kind)`, `read(bytes, kind)` → `[[libellé, valeur]]`. Ne pas changer ces noms ni leurs retours sans prévenir le thread images. Lecture locale : PDF (Info, XMP, flux compressés), OOXML (core/app, auteurs w:author, feuilles masquées), ODF (meta.xml), RTF.

## Outils de la Toolbox de skg

- Décoder : une URL sélectionnée affiche ses paramètres, chacun décodé sur place (timestamps, ID Snowflake, base64…), plus le bouton Unfurl (hindsig.ht, copie l'URL). Adresse MAC → 3wifi (BSSID) ; nom de Wi-Fi → 3wifi (ESSID). Plaque probable (SIV, FNI, ou court mélange lettres/chiffres) → platesmania (copie la plaque).
- Domaine et infra : Whoxy (reverse whois par mot-clé, /keyword/<nom>). Mails : Whoxy (copie le mail).
- Lieux (section et page Lieux) : ADS-B Exchange (avions autour du point, `lat`/`lon`/`zoom`), Overpass Turbo (`?C=lat;lon;16`), findthatspot, movie-locations.
- Unfurl, 3wifi, platesmania et Whoxy (mail) ne se préremplissent pas : Uatu copie la valeur avant d'ouvrir.

## Domaine et infra

Bloc ViewDNS (whois, DNS, reverse IP…) plus une ligne « Infra » : crt.sh (sous-domaines par les certificats), RDAP (client.rdap.org), web-check, Shodan (hostname ou IP), urlscan, SecurityTrails. « Hash favicon » lit l'icône du site (une requête, sans cookies, cache accepté) et calcule le hash Shodan (MurmurHash3 du base64 à 76 colonnes, comme `mmh3.hash(codecs.encode(data, 'base64'))`) : bouton Shodan `http.favicon.hash:`.

## Boutons selon le site

Barre affichée en haut de l'onglet Site seulement sur ces sites, construite depuis l'URL (aucune requête) :
- GitHub : commit ou PR → `.patch` (nom et mail de l'auteur) et commit en API ; profil → fiche API, activité API, ses commits, Pseudo ; dépôt → commits, dépôt et contributeurs en API.
- Facebook : Marketplace avec l'ID du profil (URL profile.php, ou balise fb:// / meta de la page, jamais l'ID du visiteur connecté), Pseudo.
- X : ses listes, listes où il figure, Pseudo.
- YouTube : vidéo → YCF (copie l'adresse) ; chaîne → À propos, ID chaîne, Pseudo.
- Reddit : u/… → rosint (copie le pseudo), Pseudo.
« Pseudo » ouvre la vue Pseudo de la fenêtre Uatu (message `site:tool`).

## Fichiers du site

Section de l'onglet Site. Rien n'est demandé au site sans clic. Une ligne par URL tentée (statut, URL cliquable, Wayback) ; contenu repliable seulement si trouvé. « Les 3 principaux » : robots.txt, sitemap, /.well-known/security.txt, espacés de 1,5 à 3 s. Le sitemap pris est celui que robots.txt déclare, sinon /sitemap.xml ; les autres emplacements (sitemap_index.xml, /security.txt, app-ads.txt) ne sont proposés qu'en bouton si le premier est absent. ads.txt et humans.txt sur demande. Une requête par fichier, sans cookies ni referrer.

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

## Discrétion
- L'analyse lit le DOM déjà chargé : aucune requête vers le site.
- Seul le bouton « Comparer avec le HTML source » envoie une requête GET (cache préféré).
- La capture fait défiler la page comme un humain ; ça peut déclencher le chargement paresseux d'images, comme une lecture normale.
- Les liens ViewDNS interrogent ViewDNS, pas le site. Attention : « En-têtes HTTP » fait faire une requête au site par ViewDNS.

## Limites connues
- Capture : un seul bloc interne est déroulé (le plus grand) ; tronquée à 150 000 px CSS ; les éléments fixes sont masqués après la première tranche.
- Domaine enregistrable : liste courte de suffixes, pas la Public Suffix List (champ modifiable).
- Les iframes d'un autre domaine sont lues seulement si Safari a autorisé Uatu sur ce domaine.
