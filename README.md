# Tools

Les outils que je mets à disposition de qui veut s'y intéresser, un dossier par outil.
Mes retours d'expérience et cheatsheets sont dans [Notes](https://github.com/Not-Skg/Notes).

| Outil | Description | Plateforme | Version |
|---|---|---|---|
| <img src="uatu/extension/icons/icon-64.png" width="50" alt=""> [Uatu](uatu/) | Extension Safari pour les challenges OSINT : métadonnées d'images, vidéos et documents, recherche inversée (Google Lens, Bing, Yandex), analyse de site (commentaires cachés, DNS, fichiers du site, captures), son (morse, transcription hors ligne), carte et carnet d'enquête. | macOS (puce Apple), Safari | [v0.2.0](https://github.com/Not-Skg/Tools/releases/tag/uatu-v0.2.0) |

## Organisation

```
Tools/
├── README.md   ce fichier
├── LICENSE     MIT, sauf mention contraire dans un outil
└── uatu/       un dossier autonome par outil, avec son propre README
```

Les versions prêtes à l'emploi sont dans les [Releases](https://github.com/Not-Skg/Tools/releases),
nommées `<outil>-v<version>` (par exemple `uatu-v0.1.0`).

## Licence

MIT, voir [LICENSE](LICENSE). Les bibliothèques tierces gardent leur licence (par exemple exifr, MIT, dans `uatu/extension/lib/`).
