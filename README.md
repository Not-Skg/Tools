# Tools

Les outils que je mets à disposition de qui veut s'y intéresser, un dossier par outil.
Mes retours d'expérience et cheatsheets sont dans [Notes](https://github.com/Not-Skg/Notes).

| Outil | Description | Plateforme | Version |
|---|---|---|---|
| <img src="uatu/extension/icons/icon-64.png" width="50" alt=""> [Uatu](uatu/) | Boîte à outils OSINT qui s'utilise en parallèle de Safari : analyse d'images, de sites et de sons, carte et carnet d'enquête. | Extension Safari, macOS (puce Apple) | [v0.2.0](https://github.com/Not-Skg/Tools/releases/tag/uatu-v0.2.0) |
| <img src="madrox/icone.png" width="50" alt=""> [MADROX](madrox/) | Lecteur de blockchain pour les challenges OSINT. Il suffit d'une adresse pour voir les wallets liés et lire leurs messages sur un graphe. | Page web : [madrox.not-skg.fr](https://madrox.not-skg.fr) | [v0.2.0](https://github.com/Not-Skg/Tools/releases/tag/madrox-v0.2.0) |

## Organisation

```
Tools/
├── README.md   ce fichier
├── LICENSE     MIT, sauf mention contraire dans un outil
├── madrox/     un dossier autonome par outil, avec son propre README
└── uatu/
```

Les versions prêtes à l'emploi sont dans les [Releases](https://github.com/Not-Skg/Tools/releases),
nommées `<outil>-v<version>` (par exemple `uatu-v0.1.0`).

## Licence

MIT, voir [LICENSE](LICENSE). Les bibliothèques tierces gardent leur licence (par exemple exifr, MIT, dans `uatu/extension/lib/`).
