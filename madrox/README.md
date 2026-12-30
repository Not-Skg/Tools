<p align="center">
  <img src="icone.png" alt="Logo MADROX" width="160">
</p>

<h1 align="center">MADROX</h1>

<p align="center">
  <b>Une adresse, et la blockchain se lit comme une carte.</b><br>
  Qui a payé qui, avec les messages écrits directement sur les flèches. Pensé pour les challenges OSINT crypto.
</p>

<p align="center">
  <a href="https://github.com/Not-Skg/Tools/releases"><img alt="Version" src="https://img.shields.io/badge/version-0.2.0-b884cf"></a>
  <img alt="Page web" src="https://img.shields.io/badge/page%20web-rien%20à%20installer-54305f">
  <a href="../LICENSE"><img alt="Licence MIT" src="https://img.shields.io/badge/licence-MIT-54305f"></a>
</p>

<p align="center">
  <a href="https://madrox.not-skg.fr"><b>Ouvrir MADROX</b></a>
</p>

<p align="center">
  <img src="docs/carte.png" alt="Une carte : le wallet de départ à gauche, les wallets liés vers la droite, trois messages posés sur les flèches" width="900">
</p>

> L'enquête des captures est inventée : adresses, montants et messages.

## Commencer

1. Ouvrir [madrox.not-skg.fr](https://madrox.not-skg.fr), ou télécharger [index.html](index.html) et l'ouvrir dans un navigateur.
2. Coller une adresse, puis Entrée. Bitcoin marche tout de suite.
3. Pour Ethereum et les autres : bouton « Ma clé », avec une clé gratuite d'Etherscan ([comment la créer](https://docs.etherscan.io/set-up-your-api-key)).
4. Pour Solana : même bouton, onglet « Solana », avec une clé gratuite de Helius ([créer un compte](https://dashboard.helius.dev)).

Deux exemples, sur la page d'accueil, s'ouvrent sans clé ni connexion.

## Ce que MADROX sait faire

- **Messages** : le texte caché dans une transaction est décodé et posé sur sa flèche.
- **Wallets liés** : la carte se déplie depuis l'adresse de départ. Le petit « + » à côté d'un wallet continue la piste.
- **Bruit à part** : un wallet très actif (échangeur, faucet, pool) est affiché en pointillés, mais pas suivi d'office.
- **Fiches** : un clic sur un wallet ou une flèche montre les totaux, une frise chronologique et chaque transaction.
- **Jetons Solana** : coller l'adresse d'un jeton (CA) donne son nom, son créateur et sa date de création, puis la carte part du créateur.
- **NFT et transactions internes** : listés dans la fiche d'un wallet, avec l'image des NFT.
- **Période** : choisir des dates estompe tout le reste.
- **Mes repères** : noms, couleurs, formes, groupes et textes, sur un calque qui s'éteint d'un clic.
- **Image et enquête** : export en PNG, avec ou sans fond et repères. L'enquête s'enregistre dans un fichier, pour la rouvrir ou la partager.

<table>
<tr>
<td width="50%" valign="top"><a href="docs/fiche.png"><img src="docs/fiche.png" alt="La fiche d'un wallet, avec les totaux et la frise chronologique" width="430"></a><br><b>La fiche d'un wallet</b></td>
<td width="50%" valign="top"><a href="docs/reperes.png"><img src="docs/reperes.png" alt="La même carte avec des wallets nommés et un groupe encadré" width="430"></a><br><b>La même carte, avec ses repères</b></td>
</tr>
</table>

## Blockchains

| Blockchain | Source | Clé |
|---|---|---|
| Bitcoin | mempool.space | aucune |
| Ethereum, Polygon, Arbitrum, Linea | Etherscan | gratuite |
| Solana | Helius | gratuite |
| Réseaux de test : Sepolia, Hoodi, Amoy, Arbitrum Sepolia | Etherscan | gratuite |

## Vie privée

- Pas de compte, pas de serveur, pas de traceur : MADROX est un seul fichier HTML, sans bibliothèque.
- Les clés et les enquêtes restent dans le navigateur. Chaque clé n'est envoyée qu'à son service, et n'est pas dans le fichier d'enquête.
- mempool.space, Etherscan et Helius voient, eux, les adresses cherchées.
- Les images de NFT viennent de passerelles publiques. Si une image est sur un autre site, MADROX demande avant de l'afficher, car ce site verrait votre adresse IP.

## Licence

MIT, voir [LICENSE](../LICENSE).
