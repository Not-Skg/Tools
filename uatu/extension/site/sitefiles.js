// Uatu — fichiers standards du site (robots.txt, sitemap, security.txt, ads.txt, humans.txt).
// Récupérés UNIQUEMENT sur clic (une requête GET par fichier, sans cookies) ; analyse locale.
(function (root) {
  'use strict';

  // Chemins qui méritent un coup d'œil : administration, sauvegardes, environnements de test, données…
  const INTERESTING = new RegExp('(?:^|[/._?=&-])(?:' + ['admin\\w*', 'administrat\\w*', 'login', 'signin', 'connexion', 'wp-admin', 'wp-login', 'back-?office', 'dashboard', 'panel', 'cpanel', 'phpmyadmin', 'manager', 'console', 'priv\\w*', 'secret\\w*', 'hidden', 'cach[ée]e?s?', 'internal', 'interne', 'intranet', 'backups?', 'sauvegardes?', 'bak', 'old', 'orig', 'save', 'swp', 'sql', 'db', 'dump\\w*', 'zip', 'tar', 'gz', '7z', 'rar', 'env', 'git', 'svn', 'hg', 'ds_store', 'config\\w*', 'conf', 'settings', 'credentials', 'passw\\w*', 'htpasswd', 'htaccess', 'tests?', 'staging', 'preprod', 'recette', 'dev', 'beta', 'archives?', 'tmp', 'temp', 'drafts?', 'brouillons?', 'uploads?', 'exports?', 'api', 'graphql', 'swagger', 'debug', 'trace', 'logs?', 'stats', 'cgi-bin', 'server-status', 'well-known'].join('|') + ')(?=$|[/._?=&-]|\\d)', 'i');
  const isInteresting = (p) => INTERESTING.test(p);

  function parseRobots(text) {
    const groups = [];
    const sitemaps = [];
    let cur = null, lastWasAgent = false;
    const comments = [];
    for (const raw of text.split(/\r?\n/)) {
      const cm = raw.match(/#(.*)$/);
      if (cm && cm[1].trim()) comments.push(cm[1].trim());
      const line = raw.replace(/#.*$/, '').trim();
      if (!line) continue;
      const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
      if (!m) continue;
      const key = m[1].toLowerCase(), val = m[2].trim();
      if (key === 'user-agent') {
        if (!cur || !lastWasAgent) { cur = { agents: [], rules: [] }; groups.push(cur); }
        cur.agents.push(val);
        lastWasAgent = true;
        continue;
      }
      lastWasAgent = false;
      if (key === 'sitemap') { sitemaps.push(val); continue; }
      if (!cur) { cur = { agents: ['(aucun)'], rules: [] }; groups.push(cur); }
      if (key === 'disallow' || key === 'allow' || key === 'crawl-delay' || key === 'noindex' || key === 'host' || key === 'clean-param') cur.rules.push({ type: key, path: val });
    }
    const paths = new Map();
    for (const g of groups) for (const r of g.rules) if ((r.type === 'disallow' || r.type === 'allow' || r.type === 'noindex') && r.path) {
      const k = r.type + ' ' + r.path;
      if (!paths.has(k)) paths.set(k, { type: r.type, path: r.path, agents: [] });
      for (const a of g.agents) if (!paths.get(k).agents.includes(a)) paths.get(k).agents.push(a);
    }
    return { groups, sitemaps, comments, paths: [...paths.values()] };
  }

  function parseSitemap(text) {
    let doc;
    try { doc = new DOMParser().parseFromString(text, 'application/xml'); } catch (e) { return null; }
    if (doc.querySelector('parsererror')) {
      // Sitemap texte : une URL par ligne
      const urls = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => /^https?:\/\//.test(l));
      return urls.length ? { kind: 'urls', items: urls.map((loc) => ({ loc })) } : null;
    }
    const pick = (el, name) => { const n = el.getElementsByTagNameNS('*', name)[0]; return n ? n.textContent.trim() : ''; };
    const idx = [...doc.getElementsByTagNameNS('*', 'sitemap')].map((s) => ({ loc: pick(s, 'loc'), lastmod: pick(s, 'lastmod') })).filter((x) => x.loc);
    if (idx.length) return { kind: 'index', items: idx };
    const urls = [...doc.getElementsByTagNameNS('*', 'url')].map((u) => ({ loc: pick(u, 'loc'), lastmod: pick(u, 'lastmod'), image: pick(u, 'loc') && (u.getElementsByTagNameNS('*', 'image')[0] ? pick(u.getElementsByTagNameNS('*', 'image')[0], 'loc') : '') })).filter((x) => x.loc);
    return { kind: 'urls', items: urls };
  }

  function parseSecurity(text) {
    const out = [];
    for (const raw of text.split(/\r?\n/)) {
      const m = raw.match(/^\s*([A-Za-z-]+)\s*:\s*(.+?)\s*$/);
      if (m && !/^-----/.test(raw) && !/^Hash$/i.test(m[1])) out.push([m[1], m[2]]);
    }
    return out;
  }

  // ads.txt : « domaine, ID éditeur, DIRECT|RESELLER[, ID autorité] » ; les lignes DIRECT désignent les comptes du propriétaire.
  function parseAds(text) {
    const rows = [], vars = [];
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.replace(/#.*$/, '').trim();
      if (!line) continue;
      const v = line.match(/^([A-Za-z]+)\s*=\s*(.+)$/);
      if (v) { vars.push([v[1], v[2]]); continue; }
      const p = line.split(',').map((x) => x.trim());
      if (p.length >= 3) rows.push({ domain: p[0].toLowerCase(), id: p[1], rel: p[2].toUpperCase() });
    }
    return { rows, vars };
  }

  // main : récupérés par « Les 3 principaux ». Seul le premier chemin est essayé ; les autres sont proposés si absent.
  const FILES = [
    { id: 'robots', name: 'robots.txt', main: true, paths: ['/robots.txt'] },
    { id: 'sitemap', name: 'sitemap.xml', main: true, paths: ['/sitemap.xml', '/sitemap_index.xml', '/sitemap.txt'] },
    { id: 'security', name: 'security.txt', main: true, paths: ['/.well-known/security.txt', '/security.txt'] },
    { id: 'ads', name: 'ads.txt', paths: ['/ads.txt', '/app-ads.txt'] },
    { id: 'humans', name: 'humans.txt', paths: ['/humans.txt'] }
  ];

  // Une seule requête GET par chemin, sans cookies ni référent ; réponse HTML = fichier absent (page d'erreur « soft 404 »).
  async function fetchFile(origin, path, signal) {
    const url = origin + path;
    const res = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'follow', cache: 'no-store', signal });
    const type = res.headers.get('content-type') || '';
    let text = await res.text();
    if (text.length > 3000000) text = text.slice(0, 3000000);
    const html = /text\/html/i.test(type) || /^\s*<(!doctype html|html)/i.test(text);
    return { url, finalUrl: res.url, status: res.status, ok: res.ok && !html, html, type, text };
  }

  root.UATU_SITEFILES = { FILES, fetchFile, parseRobots, parseSitemap, parseSecurity, parseAds, isInteresting };
})(typeof self !== 'undefined' ? self : this);
