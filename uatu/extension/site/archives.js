// Uatu — liens vers les archives du web (Wayback Machine et alternatives).
// Ce ne sont que des liens : aucune requête n'est envoyée au site analysé.
(function (root) {
  const enc = encodeURIComponent;
  // u : URL de la page (sans #fragment) ; d : domaine enregistrable
  const SERVICES = [
    {
      id: 'wayback', wide: true, name: 'Wayback Machine', note: 'Internet Archive, la plus grande archive.',
      links: [
        { name: 'Plus ancienne', url: (u) => `https://web.archive.org/web/1/${u}` },
        { name: 'Plus récente', url: (u) => `https://web.archive.org/web/${u}` },
        { name: 'Calendrier', url: (u) => `https://web.archive.org/web/*/${u}` },
        { name: 'URLs archivées du domaine', on: 'domain', url: (u, d) => `https://web.archive.org/web/*/${d}/*` },
        { name: 'Liste brute (CDX)', on: 'domain', url: (u, d) => `https://web.archive.org/cdx/search/cdx?url=${enc(d)}&matchType=domain&fl=timestamp,original,mimetype,statuscode&collapse=urlkey&limit=10000` }
      ]
    },
    {
      id: 'archivetoday', wide: true, name: 'archive.today', warn: 'fiabilité douteuse',
      note: 'archive.ph / archive.is. Utile car il garde des pages absentes de Wayback, mais en 2026 certaines captures ont été retouchées par son opérateur et sa page CAPTCHA contenait du code d\'attaque : à recouper.',
      links: [
        { name: 'Plus ancienne', url: (u) => `https://archive.ph/oldest/${u}` },
        { name: 'Plus récente', url: (u) => `https://archive.ph/newest/${u}` },
        { name: 'Toutes les captures', url: (u) => `https://archive.ph/${u}` },
        { name: 'Tout le domaine', on: 'domain', url: (u, d) => `https://archive.ph/*.${d}` }
      ]
    },
    {
      id: 'memento', name: 'Memento Time Travel', note: 'Interroge plusieurs archives d\'un coup (bibliothèques nationales, archive.today, Arquivo.pt…).',
      links: [
        { name: 'Toutes les archives', url: (u) => `https://timetravel.mementoweb.org/list/19960101000000/${u}` }
      ]
    },
    {
      id: 'arquivo', name: 'Arquivo.pt', note: 'Archive publique portugaise, couverture internationale.',
      links: [
        { name: 'Plus ancienne', url: (u) => `https://arquivo.pt/wayback/19960101000000/${u}` },
        { name: 'Versions', url: (u) => `https://arquivo.pt/textsearch?versionHistory=${enc(u)}&prettyPrint=true` }
      ]
    },
    {
      id: 'ghost', name: 'Ghostarchive', note: 'Archive à la demande, souvent utilisée pour les réseaux sociaux.',
      links: [
        { name: 'Rechercher', url: (u) => `https://ghostarchive.org/search?term=${enc(u)}` }
      ]
    }
  ];

  function cleanUrl(u) {
    try { const x = new URL(u); x.hash = ''; return x.href; } catch (e) { return u; }
  }

  // Page d'archive Wayback (web.archive.org/web/<date>/<url>) : on retrouve l'URL d'origine.
  function originalUrl(u) {
    const m = /^https?:\/\/web\.archive\.org\/web\/[^/]+\/(.+)$/i.exec(u || '');
    if (!m) return null;
    let o = m[1];
    if (!/^https?:\/\//i.test(o)) o = 'http://' + o.replace(/^https?:\/+/i, '');
    try { return cleanUrl(new URL(o).href); } catch (e) { return null; }
  }

  root.UATU_ARCHIVES = { SERVICES, cleanUrl, originalUrl };
})(typeof self !== 'undefined' ? self : this);
