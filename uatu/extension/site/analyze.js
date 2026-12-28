// Uatu — page d'analyse de site.
// Principe : analyse passive. On lit le DOM déjà chargé par l'onglet ; aucune requête
// n'est envoyée au site, sauf si l'utilisateur demande explicitement la comparaison
// avec le HTML source (une seule requête, servie depuis le cache si possible).
(function () {
  const api = (typeof browser !== 'undefined' && browser.tabs) ? browser : chrome;
  const VD = self.UATU_VIEWDNS;
  const $ = (id) => document.getElementById(id);

  const PARAMS = new URLSearchParams(location.search);
  const EMBED = PARAMS.get('embed') === '1';
  if (EMBED) document.documentElement.classList.add('embed');
  const toPanel = (msg) => { if (EMBED && window.parent !== window) window.parent.postMessage(msg, location.origin); };
  // Trouvailles « sensibles » : pastille cramoisie quand il y en a.
  const SENSITIVE = new Set(['sec-contacts', 'sec-comments', 'sec-hidden']);
  const SENSITIVE_COUNTS = new Set(['n-emails', 'n-phones', 'n-comments', 'n-hidden']);
  const state = { tab: null, frames: [], sourceComments: null, report: null };

  // Messages en toast en bas de la fenêtre : les confirmations disparaissent seules ; erreurs et opérations en cours restent (clic pour fermer)
  let statusTimer = 0;
  function setStatus(msg, kind) {
    const el = $('status');
    clearTimeout(statusTimer);
    el.textContent = msg || '';
    el.className = 'status' + (kind ? ' ' + kind : '') + (msg ? ' show' : '');
    if (EMBED && msg) toPanel({ type: 'uatu-site:status', msg, kind: kind || '' });
    if (msg && kind === 'ok') statusTimer = setTimeout(() => el.classList.remove('show'), 4000);
  }

  // --- Construction DOM sûre (textContent uniquement) ---
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    if (props) for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return el;
  }

  // « + » : envoie l'info dans la note ouverte du carnet, avec le site d'où elle vient. Rien hors du panneau.
  const keep = (label, value) => { const host = VD.hostOf(state.tab.url); return UATU_KEEP.button(label + (host ? ' sur ' + host.replace(/^www\./, '') : ''), value); };
  function copyButton(getText) {
    return h('button', { type: 'button', class: 'ghost mini', onclick: async (e) => {
      try { await navigator.clipboard.writeText(getText()); e.target.textContent = 'Copié'; }
      catch (err) { e.target.textContent = 'Échec'; }
      setTimeout(() => { e.target.textContent = 'Copier'; }, 1200);
    } }, 'Copier');
  }

  // --- Localisation dans la page ---
  async function reveal(frame, path, text) {
    if (!path) return;
    try {
      await api.tabs.update(state.tab.id, { active: true });
      const target = { tabId: state.tab.id };
      if (frame && !frame.isTop && typeof frame.frameId === 'number') target.frameIds = [frame.frameId];
      const res = await api.scripting.executeScript({ target, func: uatuRevealInPage, args: [path, text || ''] });
      const r = res && res[0] && res[0].result;
      if (!r || !r.ok) setStatus('Élément introuvable : la page a peut-être changé depuis l\'analyse. Relance l\'analyse.', 'error');
      else setStatus(!r.hidden ? 'Élément encadré en rouge dans la page.' : r.unhidden ? 'Élément masqué : affiché 6 secondes dans la page puis remasqué (sur ta copie seulement, rien n\'est envoyé au site).' : 'Élément masqué non affichable (champ caché…) : la page encadre le bloc qui le contient.', 'ok');
    } catch (e) { setStatus('Impossible de montrer l\'élément : ' + e.message, 'error'); }
  }

  // « Montrer » pour une trouvaille présente à plusieurs endroits : chaque clic passe à l'endroit suivant
  function showCycleButton(locs, text) {
    let i = 0;
    const label = () => locs.length > 1 ? 'Montrer ' + (i + 1) + '/' + locs.length : 'Montrer';
    const btn = h('button', { type: 'button', class: 'ghost mini', title: locs.length > 1 ? 'Présent à ' + locs.length + ' endroits : chaque clic montre le suivant' : 'Défiler jusqu\'à l\'élément et l\'encadrer dans la page', onclick: () => {
      const l = locs[i];
      reveal(l.frame, l.path, l.text || text);
      i = (i + 1) % locs.length;
      btn.textContent = label();
    } }, label());
    return btn;
  }

  function showButton(frame, path, text) {
    return h('button', { type: 'button', class: 'ghost mini', title: 'Défiler jusqu\'à l\'élément et l\'encadrer dans la page', onclick: () => reveal(frame, path, text) }, 'Montrer');
  }

  function frameBadge(f) { return !f || f.isTop ? null : h('span', { class: 'chip frame', title: f.url }, 'iframe'); }

  // --- Cible ---
  async function resolveTab() {
    const id = parseInt(PARAMS.get('tab'), 10);
    if (!Number.isNaN(id)) return api.tabs.get(id);
    // Sans paramètre : onglet web actif le plus récent d'une fenêtre Safari normale.
    const tabs = await api.tabs.query({ active: true, windowType: 'normal' });
    const web = tabs.filter((t) => /^https?:/i.test(t.url || '')).sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
    if (!web.length) throw new Error('Aucun onglet web à analyser.');
    return web[0];
  }

  // --- Collecte ---
  async function collect() {
    const res = await api.scripting.executeScript({
      target: { tabId: state.tab.id, allFrames: true },
      func: uatuCollectPage,
      args: [{ limit: 1000 }]
    });
    state.frames = (res || []).filter((r) => r && r.result).map((r) => ({ ...r.result, frameId: r.frameId }));
    state.frames.sort((a, b) => (b.isTop ? 1 : 0) - (a.isTop ? 1 : 0));
  }

  async function fetchSourceComments() {
    // Une requête GET vers l'URL de la page, en préférant le cache du navigateur.
    const r = await fetch(state.tab.url, { credentials: 'include', cache: 'force-cache', redirect: 'follow' });
    const html = await r.text();
    const out = [];
    const re = /<!--([\s\S]*?)-->/g;
    let m;
    while ((m = re.exec(html)) && out.length < 2000) {
      const t = m[1].trim();
      if (t) out.push(t);
    }
    state.sourceComments = out;
  }

  // --- Rendu ---
  // Le filtre porte sur les résultats (lignes .item), texte et liens/infobulles compris. Pendant un filtre,
  // les sections sans résultat correspondant disparaissent et celles repliées qui en ont s'ouvrent (sans changer le réglage enregistré).
  function matchesFilter(el, q) {
    if (!q) { el.hidden = false; return true; }
    const hay = (el.textContent + ' ' + [...el.querySelectorAll('[href], [title]')].map((a) => (a.getAttribute('href') || '') + ' ' + (a.title || '')).join(' ')).toLowerCase();
    el.hidden = !hay.includes(q);
    return !el.hidden;
  }
  function applyFilter() {
    const q = $('filter').value.trim().toLowerCase();
    let total = 0;
    for (const sec of document.querySelectorAll('main > section.card')) {
      let n = 0;
      sec.querySelectorAll('.item').forEach((el) => { if (matchesFilter(el, q) && !el.parentElement.closest('.item[hidden]')) n++; });
      sec.classList.toggle('filter-miss', !!q && !n);
      sec.classList.toggle('filter-open', !!q && n > 0);
      total += n;
    }
    document.body.classList.toggle('filtering', !!q);
    const out = $('filter-count');
    if (out) out.textContent = q ? (total ? `${total} résultat${total > 1 ? 's' : ''}` : 'aucun résultat') : '';
  }

  function renderList(id, countId, items, render, emptyMsg) {
    const box = $(id);
    box.replaceChildren();
    const cnt = $(countId);
    cnt.textContent = String(items.length);
    cnt.className = 'chip' + (items.length ? (SENSITIVE_COUNTS.has(countId) ? ' danger' : ' accent') : '');
    if (!items.length) { box.append(h('p', { class: 'empty' }, emptyMsg || 'Rien trouvé.')); return; }
    for (const it of items) box.append(render(it));
  }

  function renderComments() {
    const domList = [];
    for (const f of state.frames) for (const c of f.comments) domList.push({ ...c, frame: f });
    const norm = (s) => s.replace(/\s+/g, ' ').trim().replace(/…$/, '');
    const items = domList.map((c) => ({ text: c.text, where: c.where, frame: c.frame, inDom: true, inSource: null }));
    if (state.sourceComments) {
      const top = state.frames.find((f) => f.isTop);
      const topSet = new Set((top ? top.comments : []).map((c) => norm(c.text)));
      const srcSet = new Set(state.sourceComments.map(norm));
      for (const it of items) if (it.frame.isTop) it.inSource = srcSet.has(norm(it.text));
      for (const s of state.sourceComments) if (!topSet.has(norm(s))) items.push({ text: s, where: '', frame: top || { isTop: true }, inDom: false, inSource: true });
    }
    renderList('comments', 'n-comments', items, (c) => h('div', { class: 'item' },
      h('div', { class: 'meta' },
        c.inDom ? h('span', { class: 'chip' }, 'DOM') : null,
        c.inSource === true ? h('span', { class: 'chip' }, 'source') : null,
        c.inSource === true && !c.inDom ? h('span', { class: 'chip danger' }, 'source seulement') : null,
        c.inSource === false ? h('span', { class: 'chip danger' }, 'ajouté par un script') : null,
        frameBadge(c.frame),
        c.where ? h('code', { class: 'path' }, c.where) : null,
        c.inDom && c.where && c.where !== '(document)' ? showButton(c.frame, c.where) : null,
        keep('Commentaire HTML', c.text),
        copyButton(() => c.text)),
      h('pre', { class: 'code' }, c.text)
    ), 'Aucun commentaire HTML.');
  }

  function renderHidden() {
    const items = [];
    for (const f of state.frames) for (const x of f.hidden) items.push({ ...x, frame: f });
    renderList('hidden', 'n-hidden', items, (x) => {
      const attrs = Object.entries(x.attrs || {}).map(([k, v]) => k + '="' + v + '"').join('  ');
      const html = x.html ? h('pre', { class: 'code', hidden: 'hidden' }, x.html) : null;
      return h('div', { class: 'item' },
        h('div', { class: 'meta' },
          h('span', { class: 'chip tag' }, '<' + x.tag + '>'),
          h('span', { class: 'chip danger' }, x.reason),
          frameBadge(x.frame),
          h('code', { class: 'path' }, x.path),
          showButton(x.frame, x.path),
          x.html ? h('button', { type: 'button', class: 'ghost mini', onclick: (e) => { html.hidden = !html.hidden; e.target.textContent = html.hidden ? 'HTML' : 'Replier'; } }, 'HTML') : null,
          keep('Élément masqué <' + x.tag + '>', [attrs, x.text].filter(Boolean).join('\n')),
          copyButton(() => [x.path, attrs, x.text].filter(Boolean).join('\n'))),
        attrs ? h('pre', { class: 'code attrs' }, attrs) : null,
        x.text ? h('pre', { class: 'code' }, x.text) : null,
        html);
    }, 'Aucun élément masqué porteur de contenu.');
  }

  function renderInline() {
    const items = [];
    for (const f of state.frames) for (const s of f.inlineScripts) items.push({ ...s, frame: f });
    renderList('inline', 'n-inline', items, (s) => {
      const pre = h('pre', { class: 'code collapsed' }, s.code);
      return h('div', { class: 'item' },
        h('div', { class: 'meta' },
          h('span', { class: 'chip tag' }, s.type),
          h('span', { class: 'chip' }, s.length.toLocaleString('fr-FR') + ' car.'),
          s.id ? h('span', { class: 'chip' }, '#' + s.id) : null,
          frameBadge(s.frame),
          h('code', { class: 'path' }, s.path),
          showButton(s.frame, s.path),
          h('button', { type: 'button', class: 'ghost mini', onclick: (e) => { pre.classList.toggle('collapsed'); e.target.textContent = pre.classList.contains('collapsed') ? 'Déplier' : 'Replier'; } }, 'Déplier'),
          copyButton(() => s.code)),
        pre);
    }, 'Aucun script inline.');
  }

  function renderExternal() {
    const items = [];
    const pageHost = VD.hostOf(state.tab.url);
    for (const f of state.frames) for (const s of f.externalScripts) items.push({ ...s, frame: f });
    renderList('external', 'n-external', items, (s) => {
      const host = VD.hostOf(s.src);
      return h('div', { class: 'item' },
        h('div', { class: 'meta' },
          h('span', { class: 'chip' + (host && VD.registrable(host) !== VD.registrable(pageHost) ? ' danger' : ' accent') }, host || '?'),
          s.integrity ? h('span', { class: 'chip' }, 'SRI') : null,
          frameBadge(s.frame),
          keep('Script externe', s.src),
          copyButton(() => s.src)),
        h('pre', { class: 'code' }, s.src));
    }, 'Aucun script externe.');
  }

  function renderMeta() {
    const top = state.frames.find((f) => f.isTop);
    const items = top ? top.meta.filter((m) => !/^generator$/i.test(m.key)) : []; // generator : affiché dans « Identifiants cachés »
    renderList('meta', 'n-meta', items, (m) => h('div', { class: 'item kv' },
      h('code', { class: 'k' }, m.key || '(sans nom)'), h('span', { class: 'v' }, m.value, ' ', keep('Meta ' + (m.key || 'sans nom'), m.value))), 'Aucune balise meta.');
  }

  function renderSummary() {
    const nav = $('summary');
    const n = (k) => state.frames.reduce((a, f) => a + (f[k] || []).length, 0);
    const links = [
      ...((state.calendarIds || []).length ? [['sec-calendar', 'Agenda Google', state.calendarIds.length]] : []),
      ...((state.geo || []).length ? [['sec-geo', 'Lieux', state.geo.length]] : []),
      ...((state.biz || []).length ? [['sec-biz', 'Entreprises', state.biz.length]] : []),
      ...((state.wallets || []).length ? [['sec-wallets', 'Crypto', state.wallets.length]] : []),
      ['sec-contacts', 'Contacts et liens', (state.emails || []).length + (state.phones || []).length + (state.socials || []).length],
      ['sec-ids', 'Infos cachées', state.idsCount || 0], ['sec-meta', 'Meta', +$('n-meta').textContent], ['sec-files', 'Fichiers', null], ['sec-dns', 'Domaine', null], ['sec-archives', 'Archives', null],
      ['sec-comments', 'Commentaires', +$('n-comments').textContent], ['sec-hidden', 'Masqués', n('hidden')],
      ['sec-inline', 'Scripts inline', n('inlineScripts')], ['sec-external', 'Externes', n('externalScripts')]
    ];
    toPanel({ type: 'uatu-site:summary', links: links.map(([id, label, c]) => ({ id, label, n: c, hot: c > 0 && SENSITIVE.has(id) })) });
    nav.replaceChildren(...links.map(([id, label, c]) => h('a', { href: '#' + id, onclick: () => setCollapsed(id, false) }, label, c != null ? h('span', { class: 'chip' + (c > 0 ? (SENSITIVE.has(id) ? ' danger' : ' accent') : '') }, String(c)) : null)));
  }

  function mergeContacts(key) {
    const map = new Map();
    for (const f of state.frames) for (const c of (f[key] || [])) {
      const k = key === 'emails' ? c.value.toLowerCase() : c.value.replace(/[^\d+]/g, '').replace(/^00/, '+');
      const e = map.get(k) || { value: c.value, sources: [], frames: new Set(), locs: [] };
      for (const s of c.sources) if (!e.sources.includes(s)) e.sources.push(s);
      for (const l of (c.locs || [])) e.locs.push({ ...l, frame: f });
      if (!f.isTop) e.frames.add(f.url);
      map.set(k, e);
    }
    return [...map.values()];
  }

  // Pivots : services tiers (ouverts dans la fenêtre Safari, sur clic) et commandes à copier
  function pivotBlock(key, value) {
    const P = self.UATU_PIVOTS;
    const list = key === 'emails' ? P.EMAIL : key === 'pseudo' ? P.PSEUDO : P.PHONE;
    return h('div', { class: 'pivots' },
      h('div', { class: 'buttons' },
        ...list.map((p) => h('button', { type: 'button', title: p.title, onclick: () => { if (p.copy) { const cv = P.copyValue(key, value); navigator.clipboard.writeText(cv).then(() => setStatus(`« ${cv} » copié : colle-le sur ${p.name}.`, 'ok'), () => {}); } openInTargetWindow([p.url(value)]); } }, p.name)),
        h('button', { type: 'button', class: 'primary', title: 'Ouvre tous ces services à la fois', onclick: () => openInTargetWindow(list.filter((p) => p.name !== 'WhatsApp' && !p.copy).map((p) => p.url(value))) }, 'Tout ouvrir')),
      ...P.commandsFor(key, value).map((c) => h('div', { class: 'cmd', title: P.cmdTitle(c) },
        h('span', { class: 'chip' }, c.name + ' · Terminal'),
        h('code', null, c.cmd),
        h('span', { class: 'tools' }, h('button', { type: 'button', class: 'ghost mini', title: P.cmdTitle(c), onclick: () => navigator.clipboard.writeText(c.cmd).then(() => setStatus(`Commande ${c.name} copiée : colle-la dans le Terminal (installation : ${c.install}).`, 'ok'), () => {}) }, 'Copier')),
        h('div', { class: 'cmd-what' }, c.what))));
  }

  function renderContacts() {
    for (const key of ['emails', 'phones']) {
      const items = mergeContacts(key);
      state[key] = items;
      renderList(key, 'n-' + key, items, (c) => {
        const details = h('div', { class: 'details', hidden: 'hidden' }, pivotBlock(key, c.value));
        const toggle = () => { details.hidden = !details.hidden; item.classList.toggle('open', !details.hidden); };
        const item = h('div', { class: 'item contact' },
          h('div', { class: 'meta' },
            h('button', { type: 'button', class: 'val', title: 'Pivots : Epieos, Have I Been Pwned, recherche exacte, commandes', onclick: toggle }, c.value),
            ...c.sources.map((s) => h('span', { class: 'chip' + (/masqué|commentaire|attribut|script|template|camouflé/.test(s) ? ' danger' : '') }, s)),
            c.frames.size ? h('span', { class: 'chip frame', title: [...c.frames].join('\n') }, 'iframe') : null,
            h('span', { class: 'tools' },
              h('button', { type: 'button', class: 'ghost mini pivot-btn', title: 'Epieos, Have I Been Pwned, recherche exacte, commandes', onclick: toggle }, 'Pivots'),
              c.locs.length ? showCycleButton(c.locs, c.value) : null,
              keep(key === 'emails' ? 'Mail' : 'Téléphone', c.value),
              copyButton(() => c.value))),
          details);
        return item;
      }, key === 'emails' ? 'Aucune adresse mail.' : 'Aucun numéro.');
    }
  }

  function renderLinks() {
    const SO = self.UATU_SOCIALS;
    const pageDomain = VD.registrable(VD.hostOf(state.tab.url));
    const byHref = new Map();
    for (const f of state.frames) for (const l of (f.links || [])) {
      const e = byHref.get(l.href) || { href: l.href, host: l.host, texts: [], locs: [] };
      for (const t of l.texts) if (!e.texts.includes(t)) e.texts.push(t);
      for (const x of l.locs) e.locs.push({ ...x, frame: f });
      byHref.set(l.href, e);
    }
    const socials = [], others = new Map();
    for (const l of byHref.values()) {
      const net = SO.socialOf(l.host);
      if (net) { if (!SO.isShare(l.href)) socials.push({ ...l, net }); continue; }
      const dom = VD.registrable(l.host);
      if (!dom || dom === pageDomain) continue; // liens internes ignorés
      if (!others.has(dom)) others.set(dom, []);
      others.get(dom).push(l);
    }
    state.socials = socials;
    state.otherLinks = [...others.values()].flat();

    const linkRow = (l, label) => {
      const hidden = l.locs.length && l.locs.every((x) => x.hidden);
      return h('div', { class: 'item link' },
        h('div', { class: 'meta' },
          label ? h('span', { class: 'chip accent' }, label) : null,
          h('a', { href: l.href, class: 'val', title: 'Ouvrir dans la fenêtre Safari', onclick: (e) => { e.preventDefault(); openInTargetWindow([l.href]); } }, l.href.replace(/^https?:\/\/(www\.)?/, '')),
          hidden ? h('span', { class: 'chip danger' }, 'lien masqué') : null,
          h('span', { class: 'tools' },
            l.locs.length ? showButton(l.locs[0].frame, l.locs[0].path) : null,
            keep('Lien', l.href),
            copyButton(() => l.href))),
        l.texts.length ? h('div', { class: 'linktext' }, l.texts.join(' · ')) : null);
    };
    // Réseaux sociaux : un bloc par réseau (monogramme et couleur propres), comptes en lignes compactes
    $('n-socials').textContent = String(socials.length);
    $('n-socials').className = 'chip' + (socials.length ? ' accent' : '');
    const sbox = $('socials');
    sbox.replaceChildren();
    if (!socials.length) sbox.append(h('p', { class: 'empty' }, 'Aucun lien vers un réseau social.'));
    const byNet = new Map();
    for (const l of socials) { if (!byNet.has(l.net.name)) byNet.set(l.net.name, []); byNet.get(l.net.name).push(l); }
    const netGroups = [...byNet.values()].sort((a, b) => b.length - a.length || a[0].net.name.localeCompare(b[0].net.name));
    for (const list of netGroups) {
      const net = list[0].net;
      const mono = () => h('span', { class: 'mono-badge', style: '--net:' + net.color }, net.abbr);
      sbox.append(h('details', { class: 'item group net', open: 'open', style: '--net:' + net.color },
        h('summary', null, mono(), h('strong', null, net.name), h('span', { class: 'chip' }, String(list.length)),
          list.some((l) => l.locs.length && l.locs.every((x) => x.hidden)) ? h('span', { class: 'chip danger' }, 'liens masqués') : null),
        h('div', { class: 'list' },
          h('div', { class: 'soc-head' }, h('span', null, 'compte'), h('span', null, 'texte du lien sur le site'), h('span')),
          ...list.map((l) => {
          const hidden = l.locs.length && l.locs.every((x) => x.hidden);
          // Compte (tiré de l'URL) à gauche, texte du lien (écrit par le site) en gris à droite
          let acct = SO.handleOf(l.href, l.host), kind = null;
          const m = acct.match(/^(.*) \((.+)\)$/);
          if (m) { acct = m[1]; kind = m[2]; }
          const isUser = !kind && !/^\+?\d+$/.test(acct) && !/[\/\s.]/.test(acct) && !/^(id |r\/|u\/)/.test(acct);
          const norm = (x) => x.toLowerCase().replace(/^@/, '').trim();
          const texts = l.texts.filter((t) => norm(t) !== norm(acct));
          return h('div', { class: 'item link social' },
            h('span', { class: 'acct' },
              h('a', { href: l.href, class: 'val handle', title: l.href, onclick: (e) => { e.preventDefault(); openInTargetWindow([l.href]); } }, (isUser ? '@' : '') + acct),
              kind ? h('span', { class: 'chip' }, kind) : null,
              hidden ? h('span', { class: 'chip danger' }, 'masqué') : null),
            h('span', { class: 'linktext', title: texts.join(' · ') }, texts.join(' · ')),
            h('span', { class: 'tools' },
              l.locs.length ? showButton(l.locs[0].frame, l.locs[0].path) : null,
              keep(net.name, l.href),
              copyButton(() => l.href)));
        }))));
    }
    const groups = [...others.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
    $('n-others').textContent = String(groups.length);
    $('n-others').className = 'chip' + (groups.length ? ' accent' : '');
    const box = $('others');
    box.replaceChildren();
    if (!groups.length) { box.append(h('p', { class: 'empty' }, 'Aucun lien vers un autre site.')); return; }
    for (const [dom, list] of groups) {
      const det = h('details', { class: 'item group' },
        h('summary', null, h('strong', null, dom), h('span', { class: 'chip' }, String(list.length)),
          list.some((l) => l.locs.length && l.locs.every((x) => x.hidden)) ? h('span', { class: 'chip danger' }, 'liens masqués') : null),
        h('div', { class: 'list' }, ...list.map((l) => linkRow(l))));
      box.append(det);
    }
  }

  // --- Lieux et coordonnées (affiché seulement s'il y en a) ---
  function renderGeo() {
    const G = self.UATU_GEO;
    const found = new Map();
    for (const f of state.frames) for (const c of (f.geoText || [])) {
      let rs = G.findAll(c.text, { strict: true });
      if (c.meta) { const m = c.text.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/); rs = m ? [{ kind: 'balise meta géo', raw: c.text, lat: +m[1], lon: +m[2] }] : []; }
      for (const r of rs) {
        const k = r.kind + ':' + r.raw.toLowerCase();
        if (!found.has(k)) found.set(k, { ...r, sources: [], locs: [] });
        const e = found.get(k);
        if (!e.sources.includes(c.source)) e.sources.push(c.source);
        if (c.path && e.locs.length < 6) e.locs.push({ path: c.path, hidden: c.hidden, frame: f });
      }
    }
    const items = [...found.values()];
    state.geo = items;
    $('sec-geo').hidden = !items.length;
    $('n-geo').textContent = String(items.length);
    $('n-geo').className = 'chip' + (items.length ? ' accent' : '');
    $('geo').replaceChildren(...items.map((r) => {
      const hidden = r.locs.length && r.locs.every((l) => l.hidden);
      const short = r.raw.length > 70 ? r.raw.slice(0, 67) + '…' : r.raw;
      return h('div', { class: 'item georow' },
        h('div', { class: 'meta' },
          h('span', { class: 'chip accent' }, r.kind),
          h('strong', { class: 'geoval', title: r.raw }, short),
          hidden ? h('span', { class: 'chip danger' }, 'masqué') : null,
          h('span', { class: 'tools' }, r.locs.length ? showCycleButton(r.locs, '') : null, EMBED ? UATU_KEEP.raw(UATU_KEEP.place(r)) : null, copyButton(() => r.raw))),
        h('div', { class: 'idsrc' }, (r.lat != null ? `${r.lat.toFixed(6)}, ${r.lon.toFixed(6)} · ` : r.w3w ? 'what3words ne se décode qu\'en ligne · ' : '') + 'trouvé dans : ' + r.sources.join(', ')),
        h('div', { class: 'pv' }, EMBED ? h('button', { type: 'button', class: 'mini', title: 'Montrer ce lieu sur ta carte, sans quitter la page', onclick: () => toPanel({ type: 'uatu-site:locate', q: r.raw }) }, 'Sur la carte') : null, ...G.mapLinks(r).map((m) => h('button', { type: 'button', class: 'ghost mini', title: m.url, onclick: () => openInTargetWindow([m.url]) }, m.name)),
          r.lat != null ? h('button', { type: 'button', class: 'mini', title: 'Décimal, DMS, plus code, geohash, MGRS, Maidenhead', onclick: (e) => { const t = e.currentTarget.closest('.georow').querySelector('.conv'); t.hidden = !t.hidden; } }, 'Conversions') : null),
        r.lat != null ? h('table', { class: 'conv', hidden: 'hidden' }, ...G.convert(r.lat, r.lon).map(([k, v]) => h('tr', null, h('td', null, k), h('td', { class: 'v' }, v), h('td', { class: 'c' }, copyButton(() => v))))) : null);
    }));
  }

  // --- Entreprises (SIREN, SIRET, TVA) et portefeuilles crypto (affiché seulement s'il y en a) ---
  function renderBiz() {
    const E = self.UATU_ENT;
    const found = new Map();
    for (const f of state.frames) for (const c of (f.bizText || [])) for (const r of E.findAll(c.text, { strict: true })) {
      const k = r.kind + ':' + r.value;
      if (!found.has(k)) found.set(k, { ...r, sources: [], locs: [] });
      const e = found.get(k);
      if (!e.sources.includes(c.source)) e.sources.push(c.source);
      if (c.path && e.locs.length < 6) e.locs.push({ path: c.path, hidden: c.hidden, frame: f });
    }
    // Un SIREN déjà couvert par un SIRET ou une TVA de la page : on ne le répète pas
    const items = [...found.values()].filter((r) => !(r.kind === 'siren' && [...found.values()].some((o) => o !== r && o.siren === r.value)));
    const BIZ = ['siren', 'siret', 'tva'];
    state.biz = items.filter((r) => BIZ.includes(r.kind));
    state.wallets = items.filter((r) => !BIZ.includes(r.kind));
    const row = (r) => {
      const hidden = r.locs.length && r.locs.every((l) => l.hidden);
      return h('div', { class: 'item bizrow' },
        h('div', { class: 'meta' },
          h('span', { class: 'chip accent' }, r.label),
          h('code', { class: 'bizval', title: r.value }, r.kind === 'siren' ? r.value.replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3') : r.kind === 'siret' ? r.value.replace(/(\d{3})(\d{3})(\d{3})(\d{5})/, '$1 $2 $3 $4') : r.value),
          hidden ? h('span', { class: 'chip danger' }, 'masqué') : null,
          h('span', { class: 'tools' }, r.locs.length ? showCycleButton(r.locs, r.raw) : null, keep(r.label, r.value), copyButton(() => r.value))),
        r.pivots.length ? h('div', { class: 'pv' }, ...r.pivots.flatMap((p, i, a) => [p.testnet && !(a[i - 1] || {}).testnet ? h('span', { class: 'idsrc', title: 'Même format d\'adresse sur les réseaux de test' }, '· réseaux de test :') : null, h('button', { type: 'button', class: 'ghost mini', title: p.title || p.url, onclick: () => openInTargetWindow([p.url]) }, p.name)].filter(Boolean))) : h('div', { class: 'idsrc' }, 'Monero : pas d\'explorateur public par adresse (chaîne confidentielle).'));
    };
    for (const [sec, n, box, list] of [['sec-biz', 'n-biz', 'biz', state.biz], ['sec-wallets', 'n-wallets', 'wallets', state.wallets]]) {
      $(sec).hidden = !list.length;
      $(n).textContent = list.length ? String(list.length) : '';
      $(n).className = 'chip' + (list.length ? ' accent' : '');
      $(box).replaceChildren(...list.map(row));
    }
  }

  // --- Identifiants cachés ---
  function parseDate(v) {
    if (/^\d{13}$/.test(v)) return new Date(+v);
    if (/^\d{10}$/.test(v)) return new Date(+v * 1000);
    if (/^\d{4}-\d{2}-\d{2}/.test(v)) return new Date(v.length === 10 ? v + 'T00:00:00' : v);
    return null;
  }
  const okDate = (d) => d && !isNaN(d) && d.getFullYear() >= 1995 && d.getFullYear() <= 2040;
  const fmtDate = (d, v) => d.toLocaleString('fr-FR', /^\d{4}-\d{2}-\d{2}$/.test(v) ? { dateStyle: 'medium' } : { dateStyle: 'medium', timeStyle: 'short' });
  // Sens des clés de date les plus courantes
  const DATE_LABELS = [[/^datePublished$|publish|posted/i, 'Date de publication'], [/^dateModified$|modif|updat|edited/i, 'Dernière modification'], [/^dateCreated$|creat/i, 'Date de création'], [/upload/i, 'Mise en ligne'], [/founding|founded/i, 'Date de fondation'], [/birth/i, 'Date de naissance'], [/^startDate$|start/i, 'Début'], [/^endDate$|end/i, 'Fin'], [/expir/i, 'Expiration'], [/since/i, 'Depuis']];
  const dateLabel = (k, where) => (DATE_LABELS.find(([re]) => re.test(k)) || [0, where === 'time' ? 'Date affichée sur la page' : 'Date'])[1];
  const dateWhere = (x) => x.where === 'jsonld' ? `champ « ${x.key} » de la fiche pour moteurs de recherche (${x.detail})`
    : x.where === 'time' ? `balise <time> de la page${x.detail ? ', texte affiché : « ' + x.detail + ' »' : ''}`
    : x.where === 'attr' ? `attribut « ${x.key} » d'un élément <${x.detail}> (invisible à l'écran)`
    : x.where === 'tiktok' ? `déduite de l'ID de la vidéo TikTok ${x.key}`
    : `variable « ${x.key} » dans un script de la page`;
  // Libellés lisibles des champs schema.org les plus courants
  const LD_LABELS = { address: 'Adresse', telephone: 'Téléphone', email: 'Mail', url: 'Site', sameAs: 'Autres profils', author: 'Auteur', creator: 'Créateur', publisher: 'Éditeur', founder: 'Fondateur', founders: 'Fondateurs', foundingDate: 'Fondation', foundingLocation: 'Lieu de fondation', datePublished: 'Publication', dateModified: 'Modification', dateCreated: 'Création', uploadDate: 'Mise en ligne', description: 'Description', logo: 'Logo', image: 'Image', geo: 'Coordonnées GPS', legalName: 'Raison sociale', alternateName: 'Autre nom', vatID: 'N° TVA', taxID: 'N° fiscal', identifier: 'Identifiant', member: 'Membres', members: 'Membres', employee: 'Employés', contactPoint: 'Contact', areaServed: 'Zone', brand: 'Marque', jobTitle: 'Fonction', worksFor: 'Employeur', birthDate: 'Naissance', nationality: 'Nationalité', headline: 'Titre', keywords: 'Mots-clés', inLanguage: 'Langue', location: 'Lieu', startDate: 'Début', endDate: 'Fin', organizer: 'Organisateur', parentOrganization: 'Maison mère', subOrganization: 'Filiales', '@id': 'Identifiant (@id)' };
  function sourceToggle(text, label) {
    const pre = h('pre', { class: 'code src', hidden: 'hidden' }, text);
    const btn = h('button', { type: 'button', class: 'ghost mini', title: 'Afficher le morceau de code où cela a été trouvé', onclick: () => { pre.hidden = !pre.hidden; btn.textContent = pre.hidden ? (label || 'Voir la source') : 'Masquer la source'; } }, label || 'Voir la source');
    return [btn, pre];
  }
  function block(title, what, count, body) {
    return h('div', { class: 'idblock' },
      h('h3', null, title, ' ', h('span', { class: 'chip' + (count ? ' accent' : '') }, String(count))),
      h('p', { class: 'what' }, what),
      h('div', { class: 'list' }, ...body));
  }
  function renderIds() {
    const P = self.UATU_PIVOTS;
    const all = state.frames.map((f) => ({ f, ids: f.ids || { tech: [], jsonld: [], dates: [], accounts: [] } }));
    // Moteur du site
    const tech = new Map();
    for (const { ids } of all) for (const t of ids.tech) tech.set(t.name, t);
    $('ids-tech').replaceChildren(...(tech.size ? [h('span', { class: 'lbl' }, 'Site fabriqué avec'), ...[...tech.values()].map((t) => h('span', { class: 'chip accent', title: 'Repéré par : ' + t.sources.join(', ') }, t.name, h('span', { class: 'chip-src' }, ' · ' + t.sources.join(', '))))] : []));
    $('ids-tech').hidden = !tech.size;

    // Fiche pour moteurs de recherche (JSON-LD)
    const nodes = all.flatMap(({ ids }) => ids.jsonld);
    const ldBody = nodes.map((n) => {
      const [srcBtn, srcPre] = sourceToggle(n.raw || '');
      return h('details', { class: 'item group', open: nodes.length <= 2 ? 'open' : null },
        h('summary', null, h('span', { class: 'chip accent', title: 'Type déclaré (schema.org)' }, n.type), n.name ? h('strong', null, n.name) : null,
          h('span', { class: 'tools' }, n.raw ? srcBtn : null, n.raw ? copyButton(() => n.raw) : null)),
        h('div', { class: 'jl' }, ...n.fields.map(([k, v]) => h('div', { class: 'kv' },
          h('span', { class: 'k', title: 'Champ « ' + k + ' »' }, LD_LABELS[k] || k, LD_LABELS[k] ? h('code', null, k) : null),
          h('span', { class: 'v' }, v, ' ', keep(LD_LABELS[k] || k, v))))),
        srcPre);
    });

    // Dates écrites dans le code (+ date déduite des ID TikTok)
    const acc = new Map();
    for (const { f, ids } of all) for (const a of ids.accounts) {
      const k = a.kind + ':' + a.id;
      const e = acc.get(k) || { ...a, sources: [], frame: f };
      for (const x of a.sources) if (!e.sources.includes(x)) e.sources.push(x);
      acc.set(k, e);
    }
    const accounts = [...acc.values()].sort((a, b) => Object.keys(P.ACCOUNT).indexOf(a.kind) - Object.keys(P.ACCOUNT).indexOf(b.kind));
    const dmap = new Map();
    const addD = (d, x, frame) => { if (!okDate(d)) return; const k = d.getTime() + '|' + x.key + '|' + x.where; if (!dmap.has(k)) dmap.set(k, { ...x, d, frame }); };
    for (const { f, ids } of all) for (const x of ids.dates) addD(parseDate(x.value), x, f);
    for (const a of accounts) if (a.kind === 'tiktok') { try { addD(new Date(Number(BigInt(a.id) >> 32n) * 1000), { value: a.id, key: a.id, where: 'tiktok', snippet: a.snippet, path: a.path, label: 'Mise en ligne de la vidéo' }, a.frame); } catch (e) {} }
    const dates = [...dmap.values()].sort((a, b) => a.d - b.d);
    const dateBody = dates.map((x) => {
      const [srcBtn, srcPre] = sourceToggle(x.snippet || x.value);
      return h('div', { class: 'item daterow', title: 'Valeur brute : ' + x.value },
        h('div', { class: 'meta' },
          h('strong', null, fmtDate(x.d, x.value)),
          h('span', { class: 'dlabel' }, x.label || dateLabel(x.key, x.where)),
          h('span', { class: 'tools' }, x.path ? showButton(x.frame, x.path) : null, srcBtn, keep(x.label || dateLabel(x.key, x.where), fmtDate(x.d, x.value)), copyButton(() => x.value))),
        h('div', { class: 'idsrc' }, 'Trouvée dans : ' + dateWhere(x)),
        srcPre);
    });

    // Comptes et identifiants de suivi
    const accBody = accounts.map((a) => {
      const def = P.ACCOUNT[a.kind];
      const [srcBtn, srcPre] = sourceToggle(a.snippet || a.id);
      return h('div', { class: 'item idrow' },
        h('div', { class: 'meta' },
          h('span', { class: 'mono-badge', style: '--net:var(--accent)', title: def.label }, def.abbr),
          h('code', { class: 'idval' }, a.id),
          h('span', { class: 'idkind' }, def.label),
          a.hidden ? h('span', { class: 'chip danger' }, 'masqué') : null,
          h('span', { class: 'tools' }, a.path ? showButton(a.frame, a.path) : null, srcBtn, keep(def.label, a.id), copyButton(() => a.id))),
        h('div', { class: 'idsrc' }, def.what + ' · trouvé : ' + a.sources.join(', ')),
        h('div', { class: 'pv' }, h('span', { class: 'lbl' }, 'Pivots'), ...def.pivots(a.id).map((p) => h('button', { type: 'button', class: 'ghost mini', title: p.title || p.url, onclick: () => { if (p.copy) navigator.clipboard.writeText(a.id).then(() => setStatus(`« ${a.id} » copié : colle-le sur ${p.name}.`, 'ok'), () => {}); openInTargetWindow([typeof p.url === 'function' ? p.url(a.id) : p.url]); } }, p.name))),
        srcPre);
    });

    const box = $('ids-blocks');
    const blocks = [];
    if (nodes.length) blocks.push(block('Fiche pour les moteurs de recherche', "Données que le site déclare à Google dans un code invisible (format JSON-LD) : nom, adresse, auteur, dates, autres profils… Elles n'apparaissent pas forcément sur la page.", nodes.length, ldBody));
    if (dates.length) blocks.push(block('Dates dans le code', 'Dates de création, de publication ou de modification écrites dans le code de la page, souvent invisibles à l\'écran.', dates.length, dateBody));
    if (accounts.length) blocks.push(block('Comptes et identifiants de suivi', 'Numéros de comptes (YouTube, Google, Facebook…), de services de statistiques ou de publicité, et adresses IP publiques repérés dans le code.', accounts.length, accBody));
    box.replaceChildren(...(blocks.length ? blocks : [h('p', { class: 'empty' }, 'Rien trouvé : pas de fiche JSON-LD, de date technique ni d\'ID de compte dans cette page.')]));
    box.className = blocks.length > 1 ? 'cols' : '';
    const total = accounts.length + dates.length + nodes.length;
    $('n-ids').textContent = String(total);
    $('n-ids').className = 'chip' + (total ? ' accent' : '');
    state.idsCount = total;
  }

  // --- Boutons selon le site (GitHub, Facebook, X, YouTube, Reddit) : liens seulement, rien n'est demandé au site ---
  function renderSiteActions() {
    const box = $('site-actions');
    const ids = {};
    for (const f of state.frames || []) for (const a of ((f.ids && f.ids.accounts) || [])) if (a.kind === 'facebook' && a.sources.some((x) => /fb:\/\/|meta/.test(x))) (ids[a.kind] = ids[a.kind] || []).includes(a.id) || ids[a.kind].push(a.id);
    const r = self.UATU_SITEACTIONS.forUrl(state.tab.url, ids);
    box.hidden = !r;
    if (!r) { box.replaceChildren(); return; }
    const act = (a) => h('button', { type: 'button', class: a.tool ? 'ghost' : null, title: a.title || a.url || '', onclick: () => {
      if (a.copy) navigator.clipboard.writeText(a.copy).then(() => setStatus(`« ${a.copy} » copié${a.url ? ' : colle-le sur le site qui s\'ouvre.' : '.'}`, 'ok'), () => {});
      if (a.tool) api.runtime.sendMessage({ type: 'site:tool', view: a.tool, q: a.q, tabId: state.tab.id }).catch(() => {});
      else if (a.url) openInTargetWindow([a.url]);
    } }, a.name);
    box.replaceChildren(h('strong', { class: 'sa-site' }, r.site), h('code', { class: 'sa-who', title: r.who }, r.who), ...r.actions.map(act), ...(r.note ? [h('span', { class: 'idsrc' }, r.note)] : []));
  }

  function renderAll() {
    detectCalendars();
    renderContacts();
    renderLinks();
    renderIds();
    renderSiteActions();
    renderGeo();
    renderBiz();
    renderComments(); renderHidden(); renderInline(); renderExternal(); renderMeta(); renderSummary(); applyFilter();
    const frames = state.frames.length;
    const blocked = frames ? '' : ' Aucune donnée : la page est peut-être protégée (page système, App Store, autre extension) ou Safari n\'a pas encore autorisé Uatu sur ce site.';
    setStatus(`Analyse terminée : ${frames} cadre(s) lu(s), sans requête vers le site.` + blocked, frames ? 'ok' : 'error');
  }

  // --- ViewDNS ---
  function setupDns() {
    // Sur une page Wayback, on travaille sur le site d'origine, pas sur web.archive.org
    const host = VD.hostOf(self.UATU_ARCHIVES.originalUrl(state.tab.url) || state.tab.url);
    $('dns-host').value = host;
    $('dns-domain').value = VD.registrable(host);
    const box = $('dns-buttons');
    // Ouverture dans la fenêtre Safari de l'onglet analysé, juste à côté de lui (jamais dans la fenêtre panneau).
    const open = (urls) => {
      let index = state.tab.index + 1;
      urls.forEach((url, i) => api.tabs.create({ url, windowId: state.tab.windowId, index: index++, active: i === 0 && EMBED }));
    };
    const urlFor = (t) => {
      const v = (t.on === 'domain' ? $('dns-domain') : $('dns-host')).value.trim();
      return v ? t.url(v) : null;
    };
    box.replaceChildren(
      ...VD.TOOLS.map((t) => h('button', { type: 'button', title: t.on === 'domain' ? 'Sur le domaine' : 'Sur l\'hôte', onclick: () => { const u = urlFor(t); if (u) open([u]); } }, t.name)),
      h('button', { type: 'button', class: 'primary', onclick: () => open(['whois', 'dnsrecord', 'reverseip'].map((id) => urlFor(VD.TOOLS.find((t) => t.id === id))).filter(Boolean)) }, 'Whois + DNS + Reverse IP'),
      h('button', { type: 'button', title: "Copie l'hôte (ou l'IP saisie à sa place) et ouvre OSINT.Rocks : colle-le dans leur champ", onclick: () => { const v = $('dns-host').value.trim(); if (!v) return; navigator.clipboard.writeText(v).then(() => setStatus(`« ${v} » copié : colle-le sur OSINT.Rocks.`, 'ok'), () => {}); open([self.UATU_PIVOTS.ROCKS.url()]); } }, 'OSINT.Rocks')
    );
    // Ligne « Infra » : liens externes, plus le hash du favicon (une requête vers le favicon, sur clic)
    const favOut = h('span', { class: 'fav-out' });
    const favBtn = h('button', { type: 'button', class: 'ghost', title: 'Calcule le hash Shodan du favicon du site (une requête vers le favicon, sans cookies) : retrouve les autres serveurs qui servent la même icône', onclick: () => faviconHash(favBtn, favOut) }, 'Hash favicon');
    $('dns-infra').replaceChildren(h('span', { class: 'lbl' }, 'Infra'),
      ...VD.INFRA.map((t) => h('button', { type: 'button', class: 'ghost', title: t.title + (t.on === 'domain' ? ' (domaine)' : ' (hôte)'), onclick: () => { const u = urlFor(t); if (u) open([u]); } }, t.name)),
      favBtn, favOut);
  }

  async function faviconHash(btn, out) {
    let href = '';
    try {
      const [r] = await api.scripting.executeScript({ target: { tabId: state.tab.id }, func: () => { const l = document.querySelector('link[rel~="icon" i], link[rel="shortcut icon" i]'); return l ? l.href : ''; } });
      href = (r && r.result) || '';
    } catch (e) { /* page non lisible : on tente /favicon.ico */ }
    if (!/^https?:/.test(href)) { try { href = new URL('/favicon.ico', state.tab.url).href; } catch (e) { return; } }
    btn.disabled = true;
    out.replaceChildren(h('span', { class: 'idsrc' }, 'lecture…'));
    try {
      const res = await fetch(href, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'force-cache' });
      const type = res.headers.get('content-type') || '';
      if (!res.ok || /text\/html/i.test(type)) throw new Error(res.ok ? 'pas une image' : 'HTTP ' + res.status);
      const hash = VD.faviconHash(new Uint8Array(await res.arrayBuffer()));
      out.replaceChildren(
        h('code', { class: 'chip accent', title: href }, String(hash)),
        h('button', { type: 'button', class: 'mini', title: 'Serveurs indexés par Shodan avec ce même favicon', onclick: () => openInTargetWindow([`https://www.shodan.io/search?query=${encodeURIComponent('http.favicon.hash:' + hash)}`]) }, 'Shodan'),
        copyButton(() => 'http.favicon.hash:' + hash));
    } catch (e) {
      out.replaceChildren(h('span', { class: 'idsrc', title: href }, 'Favicon illisible (' + e.message + ')'));
    } finally { btn.disabled = false; }
  }

  // --- Archives ---
  function openInTargetWindow(urls) {
    let index = state.tab.index + 1;
    urls.forEach((url, i) => api.tabs.create({ url, windowId: state.tab.windowId, index: index++, active: i === 0 && EMBED }));
  }

  // --- Fichiers du site (robots.txt, sitemap, security.txt, ads.txt, humans.txt) : requêtes sur clic uniquement ---
  function setupSiteFiles() {
    const SF = self.UATU_SITEFILES;
    let origin = '';
    try { const u = new URL(state.tab.url); if (/^https?:$/.test(u.protocol)) origin = u.origin; } catch (e) { /* pas une page web */ }
    const out = $('files-out');
    out.replaceChildren();
    $('n-files').textContent = '';
    const rows = new Map(); // une ligne par URL tentée
    let robotsSitemaps = null; // sitemaps déclarés par robots.txt (évite de deviner)
    let busy = false;
    const wb = (url) => `https://web.archive.org/web/*/${url}`;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const more = (items, n, render) => items.length <= n ? items.map(render) : [...items.slice(0, n).map(render), h('details', { class: 'more' }, h('summary', null, `${items.length - n} de plus`), h('div', { class: 'list' }, ...items.slice(n).map(render)))];
    const openBtn = (url, label) => h('button', { type: 'button', class: 'ghost mini', title: 'Ouvre ' + url + ' dans Safari (requête vers le site)', onclick: () => openInTargetWindow([url]) }, label || 'Ouvrir');
    const wbBtn = (url) => h('button', { type: 'button', class: 'ghost mini', title: 'Versions archivées (le site n\'est pas contacté)', onclick: () => openInTargetWindow([wb(url)]) }, 'Wayback');
    const urlLink = (url) => h('a', { href: url, class: 'sf-url', title: 'Ouvrir dans Safari', onclick: (e) => { e.preventDefault(); openInTargetWindow([url]); } }, h('span', { class: 'host' }, url.replace(/^(https?:\/\/[^/]+).*$/, '$1')), url.replace(/^https?:\/\/[^/]+/, ''));
    const size = (n) => n > 1024 ? Math.round(n / 1024) + ' Ko' : n + ' o';

    // Ligne d'une URL : statut, URL cliquable, Wayback ; contenu repliable seulement si trouvé
    function row(url) {
      const old = rows.get(url);
      const status = h('span', { class: 'chip' }, '…');
      const tools = h('span', { class: 'tools' });
      const el = h('div', { class: 'item sf-line' }, h('div', { class: 'sf-head' }, status, urlLink(url), tools));
      if (old) old.el.replaceWith(el); else out.append(el);
      const r = { el, status, tools, url };
      rows.set(url, r);
      return r;
    }

    async function fetchOne(path) {
      const url = origin + path;
      const r = row(url);
      const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 12000);
      let got = null, why = '';
      try { got = await SF.fetchFile(origin, path, ctl.signal); if (!got.ok || !got.text.trim()) { why = got.html ? 'page HTML' : String(got.status); got = null; } }
      catch (e) { why = e.name === 'AbortError' ? 'délai' : 'erreur'; }
      finally { clearTimeout(timer); }
      if (!got) {
        r.status.textContent = 'absent · ' + why; r.status.className = 'chip';
        r.el.classList.add('miss');
        r.tools.replaceChildren(wbBtn(url));
      } else {
        r.status.textContent = 'trouvé · ' + size(got.text.length); r.status.className = 'chip accent';
      }
      updateCount();
      return { r, got };
    }

    // Contenu lu, dans un bloc repliable sous la ligne
    function attach(r, got, kind) {
      const body = h('div', { class: 'sf-body' });
      const pre = h('pre', { class: 'code', hidden: 'hidden' }, got.text.slice(0, 200000));
      const det = h('details', { class: 'sf-content', open: 'open' }, h('summary', null, 'Contenu'), body);
      const rawBtn = h('button', { type: 'button', class: 'ghost mini', onclick: () => { det.open = true; pre.hidden = !pre.hidden; rawBtn.textContent = pre.hidden ? 'Brut' : 'Lu'; } }, 'Brut');
      r.tools.replaceChildren(rawBtn, wbBtn(got.url), copyButton(() => got.text));
      const fill = (...kids) => body.append(...kids.flat().filter(Boolean));

      if (kind === 'robots') {
        const rb = SF.parseRobots(got.text);
        robotsSitemaps = rb.sitemaps;
        const list = rb.paths.map((p) => ({ ...p, hot: SF.isInteresting(p.path) })).sort((a, b) => (b.hot - a.hot) || (a.type === 'disallow' ? -1 : 1));
        fill(list.length ? h('div', { class: 'list' }, ...more(list, 25, (p) => {
          const plain = !/[*$]/.test(p.path) && p.path.startsWith('/');
          return h('div', { class: 'sf-row' + (p.hot ? ' hot' : '') },
            h('span', { class: 'chip' + (p.type === 'disallow' ? ' danger' : '') }, p.type === 'disallow' ? 'interdit' : p.type === 'allow' ? 'autorisé' : p.type),
            h('code', { class: 'sf-path', title: 'User-agent : ' + p.agents.join(', ') }, p.path),
            p.agents.some((a) => a !== '*') ? h('span', { class: 'idsrc' }, p.agents.filter((a) => a !== '*').join(', ')) : null,
            h('span', { class: 'tools' }, plain ? openBtn(origin + p.path) : null, wbBtn(origin + p.path.replace(/[*$].*$/, '') + '*'), copyButton(() => origin + p.path)));
        })) : null,
          rb.sitemaps.map((u) => h('div', { class: 'sf-row' }, h('span', { class: 'chip' }, 'sitemap'), h('code', { class: 'sf-path' }, u), h('span', { class: 'tools' }, h('button', { type: 'button', class: 'mini', title: 'Une requête vers ce fichier', onclick: () => loadSitemapUrl(u) }, 'Charger')))),
          rb.comments.length ? h('p', { class: 'idsrc' }, '# ' + rb.comments.slice(0, 8).join(' · ')) : null);
      } else if (kind === 'sitemap') {
        const sm = SF.parseSitemap(got.text);
        if (!sm || !sm.items.length) fill(h('p', { class: 'empty' }, 'Format non reconnu : voir Brut.'));
        else if (sm.kind === 'index') {
          fill(h('div', { class: 'list' }, ...more(sm.items, 20, (x) => h('div', { class: 'sf-row' }, h('span', { class: 'chip' }, x.lastmod ? x.lastmod.slice(0, 10) : 'sitemap'), h('code', { class: 'sf-path' }, x.loc),
            h('span', { class: 'tools' }, h('button', { type: 'button', class: 'mini', onclick: () => loadSitemapUrl(x.loc) }, 'Charger'))))));
        } else {
          const items = sm.items.map((x) => ({ ...x, hot: SF.isInteresting(x.loc.replace(/^https?:\/\/[^/]+/, '')) })).sort((a, b) => (b.lastmod || '').localeCompare(a.lastmod || ''));
          r.tools.prepend(h('button', { type: 'button', class: 'ghost mini', title: 'Copier les ' + items.length + ' URL', onclick: () => navigator.clipboard.writeText(items.map((x) => x.loc).join('\n')).then(() => setStatus(items.length + ' URL copiées.', 'ok')) }, items.length + ' URL'));
          fill(h('div', { class: 'list' }, ...more(items, 40, (x) => h('div', { class: 'sf-row' + (x.hot ? ' hot' : '') },
            h('span', { class: 'chip' }, x.lastmod ? x.lastmod.slice(0, 10) : '—'),
            h('a', { href: x.loc, class: 'val sf-path', title: x.loc, onclick: (e) => { e.preventDefault(); openInTargetWindow([x.loc]); } }, x.loc.replace(/^https?:\/\/[^/]+/, '') || '/'),
            h('span', { class: 'tools' }, wbBtn(x.loc), copyButton(() => x.loc))))));
        }
      } else if (kind === 'security') {
        const kv = SF.parseSecurity(got.text);
        fill(kv.length ? h('div', { class: 'jl' }, ...kv.map(([k, v]) => h('div', { class: 'kv' }, h('code', { class: 'k' }, k), h('span', { class: 'v' }, v)))) : h('p', { class: 'empty' }, 'Aucun champ reconnu : voir Brut.'));
      } else if (kind === 'ads') {
        const a = SF.parseAds(got.text);
        const direct = a.rows.filter((x) => x.rel === 'DIRECT');
        fill(direct.length ? h('div', { class: 'list' }, ...more(direct, 15, (x) => h('div', { class: 'sf-row' },
          h('span', { class: 'chip accent' }, x.domain), h('code', { class: 'sf-path' }, x.id),
          h('span', { class: 'tools' },
            h('button', { type: 'button', class: 'ghost mini', title: 'Autres sites qui déclarent ce même compte', onclick: () => openInTargetWindow([`https://www.google.com/search?q=${encodeURIComponent('"' + x.id + '" "' + x.domain + '"')}`]) }, 'Google exact'),
            /google/.test(x.domain) ? h('button', { type: 'button', class: 'ghost mini', onclick: () => openInTargetWindow([`https://builtwith.com/relationships/tag/${encodeURIComponent(x.id.replace(/^ca-/, ''))}`]) }, 'BuiltWith') : null,
            copyButton(() => x.id))))) : h('p', { class: 'empty' }, 'Aucun compte DIRECT.'));
      } else {
        fill(h('pre', { class: 'code' }, got.text.slice(0, 20000)));
      }
      body.append(pre);
      r.el.append(det);
    }

    async function load(file, path) {
      if (!origin) { setStatus('Pas de page web à interroger.', 'error'); return; }
      const p = path || file.paths[0];
      const { r, got } = await fetchOne(p);
      if (got) { attach(r, got, file.id); return; }
      // Autres emplacements possibles : proposés, jamais essayés d'office
      const alts = file.paths.filter((x) => x !== p && !rows.has(origin + x));
      if (alts.length) r.tools.prepend(...alts.map((x) => h('button', { type: 'button', class: 'ghost mini', title: 'Essayer ' + origin + x + ' (une requête)', onclick: () => load(file, x) }, x)));
    }

    async function loadSitemapUrl(u) {
      let path;
      try { const x = new URL(u); if (x.origin !== origin) { setStatus('Sitemap sur un autre domaine : ouvert dans Safari.', 'ok'); openInTargetWindow([u]); return; } path = x.pathname + x.search; } catch (e) { return; }
      await load(SF.FILES.find((f) => f.id === 'sitemap'), path);
      rows.get(origin + path).el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    function updateCount() {
      const n = [...rows.values()].filter((x) => /trouvé/.test(x.status.textContent)).length;
      $('n-files').textContent = rows.size ? `${n}/${rows.size}` : ''; $('n-files').className = 'chip' + (n ? ' accent' : '');
    }

    // Sitemap : celui que robots.txt déclare s'il y en a un, sinon /sitemap.xml
    const sitemapFile = SF.FILES.find((f) => f.id === 'sitemap');
    const loadSitemap = () => {
      const decl = (robotsSitemaps || []).find((u) => { try { return new URL(u).origin === origin; } catch (e) { return false; } });
      return decl ? loadSitemapUrl(decl) : load(sitemapFile);
    };
    const run = (fn) => async () => { if (busy) return; busy = true; try { await fn(); } finally { busy = false; } };
    const dis = origin ? null : 'disabled';
    const btn = (f) => h('button', { type: 'button', class: f.main ? null : 'ghost', title: f.paths[0], disabled: dis, onclick: run(() => f.id === 'sitemap' ? loadSitemap() : load(f)) }, f.name);
    $('files-buttons').replaceChildren(
      ...SF.FILES.map(btn),
      h('button', { type: 'button', class: 'primary', disabled: dis, title: 'robots.txt, puis sitemap, puis security.txt, espacés de quelques secondes',
        onclick: run(async () => {
          for (const f of SF.FILES.filter((x) => x.main)) {
            if (rows.size) await sleep(1500 + Math.random() * 1500);
            await (f.id === 'sitemap' ? loadSitemap() : load(f));
          }
        }) }, 'Les 3 principaux'));
  }

  let archDocs = null, archDiff = null;
  // HTML actuel de la page ouverte, lu dans l'onglet : aucune requête au site
  async function readOpenPage() {
    const res = await api.scripting.executeScript({ target: { tabId: state.tab.id }, func: () => ({ url: location.href, html: document.documentElement ? document.documentElement.outerHTML : '' }) });
    const p = res && res[0] && res[0].result;
    if (!p || !p.html) throw new Error('page ouverte illisible');
    if (self.UATU_ARCHIVES.cleanUrl(p.url) !== self.UATU_ARCHIVES.cleanUrl(state.tab.url)) throw new Error('l\'onglet a changé de page : rouvre Uatu dessus');
    return p;
  }
  function setupArchives() {
    const AR = self.UATU_ARCHIVES;
    $('arch-url').value = AR.originalUrl(state.tab.url) || AR.cleanUrl(state.tab.url);
    const urlFor = (l) => {
      const u = $('arch-url').value.trim();
      const d = $('dns-domain').value.trim();
      if (l.on === 'domain' ? !d : !u) return null;
      return l.url(u, d);
    };
    $('arch-list').replaceChildren(...AR.SERVICES.map((svc) => h('div', { class: 'archive' + (svc.wide ? ' wide' : '') },
      h('div', { class: 'archive-head' },
        h('strong', null, svc.name),
        svc.warn ? h('span', { class: 'chip danger', title: svc.note }, svc.warn) : null),
      h('p', { class: 'hint' }, svc.note),
      h('div', { class: 'buttons' }, ...svc.links.map((l, i) => h('button', {
        type: 'button', class: svc.id === 'wayback' && i === 0 ? 'primary' : null,
        title: l.on === 'domain' ? 'Sur le domaine' : 'Sur l\'URL',
        onclick: () => { const u = urlFor(l); if (u) openInTargetWindow([u]); }
      }, l.name))),
      svc.id === 'wayback' ? h('div', { id: 'arch-diff', class: 'ad' }) : null,
      svc.id === 'wayback' ? h('div', { id: 'arch-docs', class: 'ad' }) : null
    )));
    // Page ouverte (ou capture) comparée à une capture : archive.org seulement, sur clic
    if (archDiff) archDiff.destroy();
    archDiff = self.UATU_ARCHDIFF.mount($('arch-diff'), {
      h, open: (u) => openInTargetWindow([u]), readPage: readOpenPage,
      target: () => {
        const url = $('arch-url').value.trim(), viewed = AR.originalUrl(state.tab.url);
        return { url, live: !viewed && url === AR.cleanUrl(state.tab.url), ts: viewed ? (/\/web\/(\d{4,14})/.exec(state.tab.url) || [])[1] : '' };
      }
    });
    // Documents archivés du domaine : une requête à archive.org, sur clic
    if (archDocs) archDocs.destroy();
    archDocs = self.UATU_ARCHDOCS.mount($('arch-docs'), {
      h, open: (u) => openInTargetWindow([u]),
      target: () => {
        const domain = VD.hostOf('http://' + $('dns-domain').value.trim().replace(/^https?:\/\//i, ''));
        return { domain, host: VD.hostOf(self.UATU_ARCHIVES.originalUrl(state.tab.url) || state.tab.url), isIp: VD.isIp(domain) };
      }
    });
  }

  // --- Agendas Google ---
  function detectCalendars() {
    const CAL = self.UATU_CALENDAR;
    const urls = [state.tab.url];
    for (const f of state.frames) { urls.push(f.url); urls.push(...(f.iframes || [])); for (const l of (f.links || [])) urls.push(l.href); }
    const ids = [...new Set(urls.flatMap((u) => CAL.idsFromUrl(u)))];
    state.calendarIds = ids;
    const box = $('cal-found');
    box.replaceChildren(...ids.map((id) => h('button', { type: 'button', title: 'Charger cet agenda', onclick: () => { $('cal-input').value = id; loadCalendar(); } }, id)));
    if (ids.length && !$('cal-input').value) $('cal-input').value = ids[0];
    $('n-calendar').textContent = String(ids.length);
    $('n-calendar').className = 'chip' + (ids.length ? ' danger' : '');
    // La section n'existe que si un agenda Google est repéré (page, iframe ou lien)
    $('sec-calendar').hidden = !ids.length;
    if (ids.length) setCollapsed('sec-calendar', false);
  }

  const FREQ = { DAILY: 'chaque jour', WEEKLY: 'chaque semaine', MONTHLY: 'chaque mois', YEARLY: 'chaque année' };
  const fmtDay = (d) => d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const fmtTime = (d) => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  function whenText(e) {
    if (!e.start || !e.start.date) return '?';
    const s = e.start, en = e.end && e.end.date ? e.end : null;
    if (s.allDay) {
      const last = en ? new Date(en.date.getTime() - 86400000) : null; // DTEND exclusif
      return fmtDay(s.date) + (last && last > s.date ? ' → ' + fmtDay(last) : '') + ' · journée';
    }
    const sameDay = en && en.date.toDateString() === s.date.toDateString();
    return fmtDay(s.date) + ' · ' + fmtTime(s.date) + (en ? ' → ' + (sameDay ? '' : fmtDay(en.date) + ' ') + fmtTime(en.date) : '') + (s.tz ? ' (' + s.tz + ')' : '');
  }

  function download(name, text, type) {
    const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
    document.body.append(a); a.click(); a.remove();
  }

  async function loadCalendar() {
    const CAL = self.UATU_CALENDAR;
    const ids = CAL.idsFromInput($('cal-input').value);
    const out = $('cal-result');
    if (!ids.length) { out.replaceChildren(h('p', { class: 'empty' }, 'Identifiant non reconnu : colle l\'adresse de l\'agenda (xxx@gmail.com, xxx@group.calendar.google.com) ou un lien Google Calendar.')); return; }
    const id = ids[0];
    const btn = $('btn-cal');
    btn.disabled = true;
    out.replaceChildren(h('p', { class: 'hint' }, 'Lecture de l\'agenda ' + id + '…'));
    try {
      const r = await fetch(CAL.icsUrl(id), { credentials: 'omit', redirect: 'follow' });
      const text = await r.text();
      if (!r.ok || !/BEGIN:VCALENDAR/.test(text)) throw new Error(r.status === 404 ? 'agenda introuvable ou non public' : 'réponse inattendue (' + r.status + ')');
      const cal = CAL.parseICS(text);
      renderCalendar(id, cal, text);
    } catch (e) {
      out.replaceChildren(h('p', { class: 'empty' }, 'Lecture impossible : ' + e.message + '. Un agenda doit être public (ou partagé « voir tous les détails ») pour être lisible. Si l\'erreur parle de réseau, autorise Uatu sur calendar.google.com dans Safari (Réglages > Extensions).'));
    } finally { btn.disabled = false; }
  }

  function renderCalendar(id, cal, raw) {
    const CAL = self.UATU_CALENDAR;
    const safe = id.replace(/[^\w.@-]+/g, '_');
    const out = $('cal-result');
    const head = h('div', { class: 'cal-head' },
      h('strong', null, cal.name || id),
      cal.timezone ? h('span', { class: 'chip' }, cal.timezone) : null,
      h('span', { class: 'chip accent' }, cal.events.length + ' événement(s)'),
      h('span', { class: 'tools' },
        h('button', { type: 'button', class: 'ghost mini', onclick: () => openInTargetWindow([CAL.embedUrl(id)]) }, 'Ouvrir dans Google'),
        h('button', { type: 'button', class: 'ghost mini', onclick: () => download('uatu_agenda_' + safe + '.csv', '\ufeff' + CAL.toCsv(cal), 'text/csv') }, 'Export CSV'),
        h('button', { type: 'button', class: 'ghost mini', onclick: () => download('uatu_agenda_' + safe + '.ics', raw, 'text/calendar') }, 'Export ICS')));
    const body = h('div', { class: 'cal-list' });
    if (!cal.events.length) body.append(h('p', { class: 'empty' }, 'Aucun événement lisible (agenda vide, ou partagé en « disponibilités seulement »).'));
    let month = '';
    for (const e of cal.events) {
      const m = e.start && e.start.date ? e.start.date.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }) : 'Sans date';
      if (m !== month) { month = m; body.append(h('h3', { class: 'cal-month' }, m.charAt(0).toUpperCase() + m.slice(1))); }
      const extra = [
        e.organizer ? 'Organisateur : ' + e.organizer : '',
        e.attendees && e.attendees.length ? 'Participants : ' + e.attendees.join(', ') : '',
        e.created && e.created.date ? 'Créé le ' + fmtDay(e.created.date) + ' ' + fmtTime(e.created.date) : '',
        e.modified && e.modified.date && (!e.created || e.modified.raw !== e.created.raw) ? 'Modifié le ' + fmtDay(e.modified.date) + ' ' + fmtTime(e.modified.date) : ''
      ].filter(Boolean);
      const freq = e.rrule ? (FREQ[(/FREQ=(\w+)/.exec(e.rrule) || [])[1]] || e.rrule) : '';
      body.append(h('div', { class: 'item cal-ev' },
        h('div', { class: 'meta' },
          h('span', { class: 'cal-when' }, whenText(e)),
          freq ? h('span', { class: 'chip accent', title: e.rrule }, '↻ ' + freq) : null,
          e.status && e.status !== 'CONFIRMED' ? h('span', { class: 'chip danger' }, e.status.toLowerCase()) : null,
          h('span', { class: 'tools' }, copyButton(() => [whenText(e), e.summary, e.location, e.description].filter(Boolean).join('\n')))),
        h('div', { class: 'cal-title' }, e.summary || '(sans titre)'),
        e.location ? h('div', { class: 'cal-loc' }, '📍 ', h('a', { href: '#', onclick: (ev) => { ev.preventDefault(); openInTargetWindow(['https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(e.location)]); } }, e.location)) : null,
        e.description ? h('pre', { class: 'code' }, e.description) : null,
        extra.length ? h('div', { class: 'linktext' }, extra.join(' · ')) : null));
    }
    out.replaceChildren(head, body);
    $('n-calendar').textContent = String(cal.events.length);
    $('n-calendar').className = 'chip danger';
    applyFilter();
  }

  // --- Capture ---
  function loadImage(src) {
    return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('image illisible')); i.src = src; });
  }

  // Assemble les tranches au fil de la capture, sur des canvas de 16 000 px au plus (limite prudente des canvas WebKit) ;
  // chaque canvas plein est passé à onPart (ajouté au PNG en cours d'écriture).
  function makeStitcher(m, onPart) {
    const PART = 16000;
    let scale = 0, width = 0, totalPx = 0, cv = null, ctx = null, partTop = 0, n = 0;
    const box = m.box;
    const open = () => {
      const ph = Math.min(PART, totalPx - partTop);
      cv = document.createElement('canvas'); cv.width = width; cv.height = ph;
      ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, ph);
    };
    const flush = async () => { n++; await onPart(cv, n); cv = null; };
    // Dessine la zone source [sx,sy,sw,sh] (px CSS de la fenêtre) à la position dy (px CSS de l'image finale)
    async function draw(img, sx, sy, sw, sh, dx, dy) {
      let y0 = Math.round(dy * scale);
      const srcY = Math.round(sy * scale), srcH = Math.round(sh * scale), srcX = Math.round(sx * scale), srcW = Math.round(sw * scale), dstX = Math.round(dx * scale);
      let done = 0;
      while (done < srcH && y0 + done < totalPx) {
        if (!cv) open();
        const local = y0 + done - partTop;
        if (local < 0) { done += -local; continue; } // déjà couvert par une partie enregistrée
        if (local >= cv.height) { await flush(); partTop += PART; continue; }
        const h = Math.min(srcH - done, cv.height - local);
        ctx.drawImage(img, srcX, srcY + done, srcW, h, dstX, local, srcW, h);
        done += h;
      }
    }
    return {
      async add(slice, i, last) {
        const img = await loadImage(slice.dataUrl);
        if (!scale) { scale = img.naturalWidth / m.vw; width = img.naturalWidth; totalPx = Math.round(m.total * scale); }
        if (!box) { await draw(img, 0, 0, m.vw, m.vh, 0, slice.y); return; }
        // Bloc interne : la 1re tranche garde l'en-tête de la fenêtre, la dernière le bas ; sinon seulement le bloc
        if (i === 0) await draw(img, 0, 0, m.vw, box.top, 0, 0);
        await draw(img, box.left, box.top, box.width, box.height, box.left, box.top + slice.y);
        if (last) await draw(img, 0, box.top + box.height, m.vw, m.vh - box.top - box.height, 0, box.top + box.scrollHeight);
      },
      async finish() { if (cv) await flush(); return n; },
      count() { return Math.max(1, Math.ceil(totalPx / PART)); } // nombre de parties prévu, connu dès la 1re tranche
    };
  }

  // ZIP sans compression (les PNG sont déjà compressés) : en-têtes locaux + répertoire central
  const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC_T[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  async function zipStore(files) {
    const out = [], central = [];
    let off = 0;
    const d = new Date();
    const dosT = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const dosD = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    for (const f of files) {
      const data = new Uint8Array(await f.blob.arrayBuffer());
      const nm = new TextEncoder().encode(f.name), crc = crc32(data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, dosT, true); lh.setUint16(12, dosD, true); lh.setUint32(14, crc, true);
      lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, nm.length, true); lh.setUint16(28, 0, true);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
      ch.setUint16(12, dosT, true); ch.setUint16(14, dosD, true); ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true);
      ch.setUint16(28, nm.length, true); ch.setUint32(42, off, true);
      out.push(lh, nm, data); central.push(ch, nm);
      off += 30 + nm.length + data.length;
    }
    const cdSize = central.reduce((n, x) => n + x.byteLength, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, off, true);
    return new Blob([...out, ...central, end], { type: 'application/zip' });
  }

  // Encodeur PNG en flux : RGB 8 bits, filtre « Up » par ligne, deflate (format zlib) via CompressionStream.
  // La hauteur n'est écrite (IHDR) qu'à la fin : les lignes s'ajoutent canvas après canvas.
  function pngWriter(width) {
    const cs = new CompressionStream('deflate');
    const writer = cs.writable.getWriter();
    const chunks = [];
    const reading = (async () => { const r = cs.readable.getReader(); for (;;) { const { value, done } = await r.read(); if (done) break; chunks.push(value); } })();
    let rows = 0, prev = new Uint8Array(width * 3);
    const BAND = 512;
    return {
      async addCanvas(cv) {
        const ctx = cv.getContext('2d');
        for (let y0 = 0; y0 < cv.height; y0 += BAND) {
          const hh = Math.min(BAND, cv.height - y0);
          const px = ctx.getImageData(0, y0, width, hh).data;
          const out = new Uint8Array(hh * (1 + width * 3));
          let o = 0;
          for (let r = 0; r < hh; r++) {
            out[o++] = 2; // filtre Up
            const cur = new Uint8Array(width * 3);
            for (let x = 0, p = r * width * 4, c = 0; x < width; x++, p += 4) {
              cur[c] = px[p]; cur[c + 1] = px[p + 1]; cur[c + 2] = px[p + 2];
              out[o++] = (px[p] - prev[c]) & 255; out[o++] = (px[p + 1] - prev[c + 1]) & 255; out[o++] = (px[p + 2] - prev[c + 2]) & 255;
              c += 3;
            }
            prev = cur;
          }
          await writer.ready;
          await writer.write(out);
          rows += hh;
        }
      },
      async finish() {
        await writer.close();
        await reading;
        const chunk = (type, data) => {
          const head = new Uint8Array(8 + data.length);
          new DataView(head.buffer).setUint32(0, data.length);
          head.set([...type].map((ch) => ch.charCodeAt(0)), 4);
          head.set(data, 8);
          const crc = new Uint8Array(4); new DataView(crc.buffer).setUint32(0, crc32(head.subarray(4)));
          return [head, crc];
        };
        const ihdr = new Uint8Array(13); const dv = new DataView(ihdr.buffer);
        dv.setUint32(0, width); dv.setUint32(4, rows); ihdr.set([8, 2, 0, 0, 0], 8);
        const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), ...chunk('IHDR', ihdr)];
        // Données compressées regroupées en IDAT d'environ 1 Mo
        let buf = [], size = 0;
        const push = () => { if (!size) return; const d = new Uint8Array(size); let o = 0; for (const b of buf) { d.set(b, o); o += b.length; } parts.push(...chunk('IDAT', d)); buf = []; size = 0; };
        for (const c of chunks) { buf.push(c); size += c.length; if (size >= 1 << 20) push(); }
        push();
        parts.push(...chunk('IEND', new Uint8Array(0)));
        return new Blob(parts, { type: 'image/png' });
      }
    };
  }

  function fileBase() {
    const host = VD.hostOf(state.tab.url) || 'page';
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `uatu_${host}_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  }

  async function capture() {
    const btn = $('btn-capture');
    btn.disabled = true;
    btn.textContent = 'Capture…';
    toPanel({ type: 'uatu-site:busy', on: true });
    setStatus('Capture en cours : l\'onglet analysé défile, ne touchez à rien…');
    const send = async (msg) => { const r = await api.runtime.sendMessage(msg); if (!r || !r.ok) throw new Error((r && r.error) || 'pas de réponse du service worker'); return r; };
    let m = null, slices = 0, kb = 0;
    const base = fileBase();
    const links = $('capture-links');
    links.replaceChildren();
    try {
      m = await send({ type: 'site:capture-begin', tabId: state.tab.id });
      const scrollMax = m.box ? m.box.scrollHeight : m.total;
      const step = m.box ? m.box.height : m.vh;
      // Un seul PNG même au-delà de la limite des canvas : les canvas de 16 000 px sont encodés à la suite dans
      // un même fichier (encodeur PNG en flux, deflate natif). Repli sans CompressionStream : ZIP de PNG.
      const parts = [];
      let png = null;
      const st = makeStitcher(m, async (cv, i) => {
        if (st.count() > 1 && typeof CompressionStream === 'function') { png = png || pngWriter(cv.width); await png.addCanvas(cv); return; }
        const blob = await new Promise((res) => cv.toBlob(res, 'image/png'));
        parts.push({ blob, name: `${base}_partie${i}.png` });
      });
      let y = 0, hide = true;
      for (;;) {
        const sl = await send({ type: 'site:capture-at', tabId: state.tab.id, windowId: m.windowId, y, hide });
        hide = false;
        const last = sl.y < y || sl.y + step >= scrollMax; // fin (ou défilement bloqué)
        await st.add(sl, slices, last);
        slices++;
        if (slices % 5 === 0) setStatus(`Capture en cours : ${Math.round(Math.min(1, (sl.y + step) / scrollMax) * 100)} %…`);
        if (last) break;
        y = sl.y + step;
      }
      await st.finish();
      if (png) setStatus('Capture : écriture du PNG…');
      const zip = !png && parts.length > 1;
      const file = png ? await png.finish() : zip ? await zipStore(parts) : parts[0].blob;
      kb = Math.round(file.size / 1024);
      const name = base + (zip ? '.zip' : '.png');
      const a = h('a', { href: URL.createObjectURL(file), download: name, hidden: 'hidden' });
      links.append(a);
      a.click();
      links.append(h('button', { type: 'button', class: 'ghost', title: 'Si rien n\'est arrivé dans Téléchargements : ' + name, onclick: () => a.click() }, 'Réenregistrer'));
      setStatus(`Capture enregistrée dans Téléchargements : ${zip ? name + ' (' + parts.length + ' images _partie1…' + parts.length + '.png)' : name} (${slices} tranche(s), ${kb.toLocaleString('fr-FR')} Ko).`
        + (m.box ? ' Page qui défile dans un bloc : c\'est ce bloc qui a été déroulé.' : '')
        + (m.truncated ? ` Page très longue : arrêtée à ${m.total.toLocaleString('fr-FR')} px sur ${m.height.toLocaleString('fr-FR')}.` : ''), 'ok');
    } catch (e) {
      setStatus('Capture impossible : ' + e.message, 'error');
    } finally {
      if (m) { try { await api.runtime.sendMessage({ type: 'site:capture-end', tabId: state.tab.id, prev: m.prev, windowId: m.windowId }); } catch (e) { /* onglet fermé */ } }
      btn.disabled = false;
      btn.textContent = 'Big ScreenShot Scroll';
      toPanel({ type: 'uatu-site:busy', on: false });
    }
  }


  // --- Export ---
  function exportJson() {
    const report = {
      outil: 'Uatu', date: new Date().toISOString(), url: state.tab.url, titre: state.tab.title,
      hote: $('dns-host').value, domaine: $('dns-domain').value,
      commentairesSource: state.sourceComments, cadres: state.frames
    };
    download(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }), fileBase() + '.json');
  }
  function download(blob, name) {
    const a = h('a', { href: URL.createObjectURL(blob), download: name });
    document.body.append(a); a.click(); a.remove();
    setStatus(`Enregistré dans Téléchargements : ${name}`, 'ok');
  }

  // Export Markdown, pour un writeup : lu dans ce qui est affiché (donc respecte le filtre), sans les boutons.
  function exportMd() {
    const norm = (t) => t.replace(/\s+/g, ' ').trim();
    const esc = (t) => t.replace(/([\\`*_[\]<>|])/g, '\\$1');
    const visible = (el) => !el.closest('[hidden], .filter-miss') && getComputedStyle(el).display !== 'none';
    // Texte d'une ligne : les morceaux (valeur, source, détail) séparés par « · », sans les boutons d'action ;
    // liens http/mailto/tel en liens Markdown, code entre accents graves.
    const raw = (md) => { const sp = document.createElement('span'); sp.dataset.md = md; return sp; }; // déjà en Markdown
    function lineOf(item) {
      const c = item.cloneNode(true);
      c.querySelectorAll('.item, button:not(.val), input, select, textarea, script, style, .tools, .pivots, .pv, .details, [hidden], .soc-head, .mono-badge, .chev, summary .chip, .chip:empty').forEach((e) => e.remove());
      c.querySelectorAll('a[href]').forEach((a) => {
        const href = a.getAttribute('href') || '';
        if (!/^(https?|mailto|tel):/i.test(href)) return;
        const t = norm(a.textContent);
        a.replaceWith(raw(!t || t === href || href.endsWith(t) ? `<${href}>` : `[${esc(t)}](${href})`));
      });
      c.querySelectorAll('pre, code').forEach((e) => { const t = norm(e.textContent); e.replaceWith(raw(t ? '`' + (t.length > 300 ? t.slice(0, 300) + '…' : t).replace(/`/g, "'") + '`' : '')); });
      const seg = (n) => {
        if (n.nodeType === 3) return esc(norm(n.textContent));
        if (n.nodeType !== 1) return '';
        if (n.dataset.md != null) return n.dataset.md;
        const parts = [...n.childNodes].map(seg).filter(Boolean);
        return parts.join(' · ');
      };
      return seg(c);
    }
    const q = $('filter').value.trim();
    const out = [`# ${state.tab.title || 'Sans titre'}`, '', `- URL : <${state.tab.url}>`, `- Analysé le : ${new Date().toLocaleString('fr-FR')}`, '- Outil : Uatu (analyse passive de la page chargée)'];
    if (q) out.push(`- Filtre actif : « ${q} » (seuls les résultats correspondants sont exportés)`);
    for (const sec of document.querySelectorAll('main > section.card')) {
      if (!visible(sec)) continue;
      const rows = [];
      let lastH3 = null;
      for (const el of sec.querySelectorAll('h3, .item')) {
        if (el.tagName === 'H3') { lastH3 = el; continue; }
        if (!visible(el)) continue;
        if (lastH3) { const hc = lastH3.cloneNode(true); hc.querySelectorAll('button, .chip').forEach((e) => e.remove()); rows.push('', `### ${norm(hc.textContent)}`, ''); lastH3 = null; }
        let depth = 0;
        for (let p = el.parentElement.closest('.item'); p && sec.contains(p); p = p.parentElement.closest('.item')) depth++;
        const t = lineOf(el);
        if (t) rows.push('  '.repeat(depth) + '- ' + t);
      }
      if (!rows.some((r) => r.startsWith('-') || r.startsWith(' '))) continue;
      const h2 = sec.querySelector('h2').cloneNode(true);
      h2.querySelectorAll('.chev, button, .chip').forEach((e) => e.remove());
      out.push('', `## ${norm(h2.textContent)}`, ...(rows[0] === '' ? rows : ['', ...rows]));
    }
    download(new Blob([out.join('\n') + '\n'], { type: 'text/markdown' }), fileBase() + '.md');
  }

  // --- Démarrage ---
  async function analyze() {
    setStatus('Lecture de la page…');
    try {
      await collect();
      renderAll();
    } catch (e) {
      setStatus('Analyse impossible : ' + e.message + ' (Safari > Réglages > Extensions : autoriser Uatu sur ce site.)', 'error');
    }
  }

  async function start() {
    try {
      state.tab = await resolveTab();
    } catch (e) { setStatus(e.message, 'error'); return; }
    $('page-title').textContent = state.tab.title || 'Sans titre';
    $('page-url').textContent = state.tab.url;
    $('page-url').href = state.tab.url;
    document.title = 'UATU · ' + (VD.hostOf(state.tab.url) || 'Analyse');
    setupDns();
    setupArchives();
    setupSiteFiles();
    renderSiteActions();
    await analyze();
  }

  // --- Sections repliables (clic sur le titre). Commentaires et éléments masqués repliés par défaut. ---
  // Dans le panneau, tout tient dans une seule liste : seuls les lieux, contacts, entreprises, portefeuilles et agendas sont ouverts d'office.
  const COLLAPSE_KEY = EMBED ? 'uatu-page-collapsed' : 'uatu-site-collapsed';
  const DEFAULT_COLLAPSED = EMBED ? ['sec-ids', 'sec-meta', 'sec-files', 'sec-dns', 'sec-archives', 'sec-comments', 'sec-hidden', 'sec-inline', 'sec-external'] : ['sec-comments', 'sec-hidden'];
  function loadCollapsed() {
    try { const v = JSON.parse(localStorage.getItem(COLLAPSE_KEY)); if (Array.isArray(v)) return new Set(v); } catch (e) { /* première fois */ }
    return new Set(DEFAULT_COLLAPSED);
  }
  const collapsed = loadCollapsed();
  function setCollapsed(id, on) {
    const sec = $(id);
    if (!sec) return;
    sec.classList.toggle('collapsed', on);
    const btn = sec.querySelector('h2');
    if (btn) btn.setAttribute('aria-expanded', String(!on));
    if (on) collapsed.add(id); else collapsed.delete(id);
    try { localStorage.setItem(COLLAPSE_KEY, JSON.stringify([...collapsed])); } catch (e) { /* stockage indisponible */ }
  }
  function setupCollapsible() {
    for (const sec of document.querySelectorAll('main > section.card')) {
      const h2 = sec.querySelector('h2');
      if (!h2) continue;
      h2.classList.add('toggle');
      h2.setAttribute('role', 'button');
      h2.setAttribute('tabindex', '0');
      h2.title = 'Replier / déplier';
      h2.prepend(h('span', { class: 'chev', 'aria-hidden': 'true' }));
      const toggle = (e) => { if (e.target.closest('button, a, input')) return; setCollapsed(sec.id, !sec.classList.contains('collapsed')); };
      h2.addEventListener('click', toggle);
      h2.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(e); } });
      setCollapsed(sec.id, collapsed.has(sec.id));
    }
  }

  async function init() {
    setupCollapsible();
    $('btn-cal').addEventListener('click', loadCalendar);
    $('cal-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') loadCalendar(); });
    $('page-url').addEventListener('click', (e) => { e.preventDefault(); api.tabs.update(state.tab.id, { active: true }); });
    $('btn-capture').addEventListener('click', capture);
    $('status').addEventListener('click', () => $('status').classList.remove('show'));
    $('btn-refresh').addEventListener('click', analyze);
    $('btn-export').addEventListener('click', exportJson);
    $('btn-export-md').addEventListener('click', exportMd);
    $('filter').addEventListener('input', applyFilter);
    for (const key of ['emails', 'phones']) {
      $('copy-' + key).addEventListener('click', async (e) => {
        const txt = (state[key] || []).map((c) => c.value).join('\n');
        try { await navigator.clipboard.writeText(txt); e.target.textContent = 'Copié'; } catch (err) { e.target.textContent = 'Échec'; }
        setTimeout(() => { e.target.textContent = 'Tout copier'; }, 1200);
      });
    }
    $('btn-source').addEventListener('click', async () => {
      $('btn-source').disabled = true;
      try { await fetchSourceComments(); renderComments(); renderSummary(); applyFilter(); setStatus('HTML source comparé (1 requête vers le site).', 'ok'); }
      catch (e) { setStatus('Lecture du source impossible : ' + e.message, 'error'); }
      finally { $('btn-source').disabled = false; }
    });
    await start();
  }

  // Dans le panneau, l'iframe est haute comme son contenu et c'est « Cette page » qui défile : filtre, raccourcis,
  // capture et export y sont, et passent par ces messages.
  if (EMBED && window.parent !== window) {
    new ResizeObserver(() => toPanel({ type: 'uatu-site:height', h: Math.ceil(document.body.getBoundingClientRect().height) })).observe(document.body);
    window.addEventListener('message', (e) => {
      if (e.source !== window.parent || e.origin !== location.origin || !e.data) return;
      const d = e.data;
      if (d.type === 'uatu-site:filter') { $('filter').value = String(d.q || ''); applyFilter(); }
      else if (d.type === 'uatu-site:open' && $(d.id)) { setCollapsed(d.id, false); toPanel({ type: 'uatu-site:at', top: $(d.id).getBoundingClientRect().top }); }
      else if (d.type === 'uatu-site:click' && ['btn-capture', 'btn-export', 'btn-export-md'].includes(d.id)) $(d.id).click();
    });
  }

  // Le panneau parent peut changer de cible sans recharger l'iframe :
  // iframe.contentWindow.postMessage({ type: 'uatu-site:target', tabId }, '*')
  window.addEventListener('message', async (e) => {
    if (e.source !== window.parent || !e.data || e.data.type !== 'uatu-site:target') return;
    if (!location.origin || e.origin !== location.origin) return;
    const url = new URL(location.href);
    url.searchParams.set('tab', String(e.data.tabId));
    history.replaceState(null, '', url);
    PARAMS.set('tab', String(e.data.tabId));
    state.frames = []; state.sourceComments = null;
    $('cal-input').value = ''; $('cal-result').replaceChildren();
    $('capture-links').replaceChildren();
    await start();
  });

  init();
})();
