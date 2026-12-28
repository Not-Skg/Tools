// Uatu — documents d'un site gardés par la Wayback Machine (PDF, Word, Excel, PowerPoint, OpenDocument, RTF).
// Tout part vers web.archive.org, sur clic. Seule exception : « En ligne ? », une requête HEAD vers le site, sur clic aussi.
(function (root) {
  'use strict';
  const enc = encodeURIComponent;
  const CDX = 'https://web.archive.org/cdx/search/cdx';
  // Lignes par requête ; la suite se demande avec la clé de reprise. Mesuré une fois sur ssi.gouv.fr :
  // 3 000 lignes en 61 s, 1 000 en 14 s, 300 en 23 s. Elles arrivent par ordre d'adresse, pas de date.
  const LIMIT = 1000;
  const FIRST = 12, STEP = 40; // lignes affichées au départ, puis à chaque « Afficher plus »
  const TIMEOUT = 60000, SEARCH_TIMEOUT = 150000, MAX_BYTES = 40e6;

  // Type d'après le type MIME archivé, quand l'URL n'a pas d'extension (telecharger.php?id=12)
  const MIMES = [
    [/^application\/(x-pdf|pdf|acrobat)/, 'pdf', 'PDF', 'pdf'],
    [/^application\/vnd\.openxmlformats.*wordprocessingml|^application\/vnd\.ms-word\..*macroenabled/, 'ooxml', 'Word', 'docx'],
    [/^application\/vnd\.openxmlformats.*spreadsheetml|^application\/vnd\.ms-excel\..*macroenabled/, 'ooxml', 'Excel', 'xlsx'],
    [/^application\/vnd\.openxmlformats.*presentationml|^application\/vnd\.ms-powerpoint\..*macroenabled/, 'ooxml', 'PowerPoint', 'pptx'],
    [/^application\/vnd\.oasis\.opendocument/, 'odf', 'OpenDocument', 'odf'],
    [/^application\/(msword|vnd\.ms-word)/, 'ole', 'Word', 'doc'],
    [/^application\/(vnd\.)?ms-?excel/, 'ole', 'Excel', 'xls'],
    [/^application\/(vnd\.)?ms-?powerpoint/, 'ole', 'PowerPoint', 'ppt'],
    [/^(application|text)\/(x-)?rtf/, 'rtf', 'RTF', 'rtf']
  ];
  // Types MIME génériques : gardés seulement si l'URL finit par une extension de document
  const GENERIC = /^(application\/(octet-stream|x-download|download|force-download|x-force-download|zip)|binary\/octet-stream|unk)$/;
  // Filtre côté archive.org : la réponse ne contient ni pages, ni images, ni erreurs.
  const FILTER = 'mimetype:(application/(x-pdf|pdf|acrobat|msword|ms-?excel|ms-?powerpoint|(x-)?rtf|vnd\\.(ms-(word|excel|powerpoint)|openxmlformats|oasis\\.opendocument).*|octet-stream|x-download|download|(x-)?force-download|zip)|text/rtf|binary/octet-stream).*';
  const OLD_LABEL = { doc: 'Word', xls: 'Excel', ppt: 'PowerPoint' };

  function queryUrl(target, matchType, resumeKey) {
    return `${CDX}?url=${enc(target)}&matchType=${matchType}&output=json&fl=timestamp,original,mimetype,digest,length`
      + `&filter=statuscode:200&filter=${enc(FILTER)}&collapse=urlkey&limit=${LIMIT}&showResumeKey=true`
      + (resumeKey ? '&resumeKey=' + resumeKey : ''); // la clé est déjà encodée par le serveur
  }

  const decode = (s) => { try { return decodeURIComponent(s); } catch (e) { return s; } };
  function typeFor(url, mime) {
    const t = root.UATU_DOCMETA.typeOf(url);
    if (t) return { kind: t.kind, ext: t.ext, label: OLD_LABEL[t.ext] || t.label };
    for (const [re, kind, label, ext] of MIMES) if (re.test(mime)) return { kind, label, ext };
    return null;
  }

  // Une ligne CDX → un document, ou null si ce n'en est pas un
  function toDoc([ts, original, mime, digest, length]) {
    let u; try { u = new URL(original); } catch (e) { return null; }
    if (!/^https?:$/.test(u.protocol) || !/^\d{8,14}$/.test(ts || '')) return null;
    mime = String(mime || '').toLowerCase();
    const type = typeFor(original, mime);
    if (!type || (GENERIC.test(mime) && !root.UATU_DOCMETA.typeOf(original))) return null;
    const parts = u.pathname.split('/');
    const last = decode(parts.pop() || '');
    const named = !!root.UATU_DOCMETA.typeOf(original);
    return { ts, url: original, digest: digest || '', size: +length || 0, ...type,
      name: (named ? last : last + decode(u.search)) || u.hostname, dir: decode(parts.join('/') + '/'), host: u.hostname.replace(/^www\./, ''), copies: [] };
  }

  // Réponse JSON : ligne d'en-tête, lignes, puis éventuellement [] et [clé de reprise]
  function parse(text) {
    const t = text.trim();
    if (!t) return { docs: [], resumeKey: null, rows: 0 };
    let rows; try { rows = JSON.parse(t); } catch (e) { return null; }
    if (!Array.isArray(rows)) return null;
    let resumeKey = null;
    const n = rows.length;
    if (n >= 2 && Array.isArray(rows[n - 2]) && !rows[n - 2].length && rows[n - 1].length === 1) { resumeKey = rows[n - 1][0]; rows = rows.slice(0, n - 2); }
    rows = rows.slice(1);
    return { docs: rows.map(toDoc).filter(Boolean), resumeKey, rows: rows.length };
  }

  // Sans doublons : même adresse (http/https, www) ou même contenu à une autre adresse → une seule ligne, la plus ancienne
  function merge(list, more) {
    const out = [], byUrl = new Map(), byDigest = new Map();
    const key = (d) => d.host + d.url.replace(/^https?:\/\/[^/]+/i, '');
    for (const d of [...list.flatMap((x) => [{ ...x, copies: [] }, ...x.copies]), ...more].sort((a, b) => a.ts.localeCompare(b.ts))) {
      if (byUrl.has(key(d))) continue;
      byUrl.set(key(d), d);
      const same = d.digest && byDigest.get(d.digest);
      if (same) { same.copies.push(d); continue; }
      if (d.digest) byDigest.set(d.digest, d);
      out.push(d);
    }
    return out;
  }

  const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function select(docs, { q, label, sort }) {
    const words = norm(q || '').split(/\s+/).filter(Boolean);
    const r = docs.filter((d) => {
      if (label && d.label !== label) return false;
      const hay = norm([d, ...d.copies].map((x) => x.name + ' ' + x.host + x.dir + ' ' + x.url).join(' '));
      return words.every((w) => hay.includes(w));
    });
    return r.sort(sort === 'old' ? (a, b) => a.ts.localeCompare(b.ts) : sort === 'name' ? (a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }) : (a, b) => b.ts.localeCompare(a.ts));
  }

  const viewUrl = (d) => `https://web.archive.org/web/${d.ts}/${d.url}`;
  const rawUrl = (d) => `https://web.archive.org/web/${d.ts}id_/${d.url}`; // fichier d'origine, sans l'habillage Wayback
  const historyUrl = (d) => `https://web.archive.org/web/*/${d.url}`;
  const day = (ts) => `${ts.slice(6, 8)}/${ts.slice(4, 6)}/${ts.slice(0, 4)}`;
  const size = (n) => n > 1e6 ? (n / 1e6).toFixed(1).replace('.', ',') + ' Mo' : Math.max(1, Math.round(n / 1000)) + ' Ko';

  function httpMessage(status, body) {
    if (status === 403 || /AccessControl|Blocked Site/i.test(body)) return 'ce site est exclu de la Wayback Machine, ou archive.org refuse la demande';
    if (status === 429) return 'trop de demandes à archive.org : attends une minute ou deux';
    if (status === 503) return 'archive.org est momentanément indisponible (HTTP 503), réessaie dans quelques secondes';
    if (status >= 500) return 'archive.org est surchargé ou la recherche est trop longue (HTTP ' + status + ')';
    return 'archive.org a répondu HTTP ' + status;
  }

  // fetch avec délai et annulation ; signal : bouton « Annuler » ou changement de page
  async function get(url, { signal, ms, ...opt }, read) {
    const ctl = new AbortController();
    let late = false;
    const stop = () => ctl.abort();
    const timer = setTimeout(() => { late = true; ctl.abort(); }, ms);
    if (signal) { if (signal.aborted) ctl.abort(); else signal.addEventListener('abort', stop); }
    try { return await read(await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: ctl.signal, ...opt })); }
    catch (e) {
      if (late) throw new Error('pas de réponse en ' + ms / 1000 + ' secondes');
      if (e.name === 'TypeError') throw new Error('connexion impossible');
      throw e;
    } finally { clearTimeout(timer); if (signal) signal.removeEventListener('abort', stop); }
  }

  // archive.org rend le corps tel que le site l'avait compressé (zstd parfois) : si le navigateur ne l'a pas
  // décompressé lui-même, on le fait ici, d'après les octets de tête et sans dépasser max.
  async function unpack(bytes, max) {
    const add = (parts, size) => { const out = new Uint8Array(size); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
    const parts = []; let size = 0;
    const take = (p) => { size += p.length; if (size > max) throw new Error('contenu trop lourd'); parts.push(p); };
    if (bytes[0] === 0x28 && bytes[1] === 0xB5 && bytes[2] === 0x2F && bytes[3] === 0xFD) {
      try { new root.fzstd.Decompress((p) => take(p)).push(bytes, true); }
      catch (e) { throw /trop lourd/.test(e.message) ? e : new Error('copie compressée illisible (zstd)'); }
      return add(parts, size);
    }
    if (bytes[0] === 0x1F && bytes[1] === 0x8B) {
      const r = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
      try { for (;;) { const { value, done } = await r.read(); if (done) break; take(value); } }
      catch (e) { throw /trop lourd/.test(e.message) ? e : new Error('copie compressée illisible (gzip)'); }
      return add(parts, size);
    }
    return bytes;
  }

  async function search(target, matchType, resumeKey, signal) {
    return get(queryUrl(target, matchType, resumeKey), { signal, ms: SEARCH_TIMEOUT }, async (res) => {
      const body = await res.text();
      if (!res.ok) throw new Error(httpMessage(res.status, body));
      const r = parse(body);
      if (!r) throw new Error(/AccessControl|Blocked Site/i.test(body) ? httpMessage(403, body) : 'réponse illisible d\'archive.org');
      return r;
    });
  }

  async function readMeta(d, signal) {
    return get(rawUrl(d), { signal, ms: TIMEOUT }, async (res) => {
      if (!res.ok) throw new Error(res.status === 404 ? 'copie introuvable chez archive.org' : httpMessage(res.status, ''));
      if ((+res.headers.get('content-length') || 0) > MAX_BYTES) throw new Error('fichier trop lourd');
      const bytes = await unpack(new Uint8Array(await res.arrayBuffer()), MAX_BYTES * 2);
      if (/text\/html/i.test(res.headers.get('content-type') || '')) throw new Error('la copie est une page web, pas le document');
      return [...await root.UATU_DOCMETA.read(bytes, d.kind), ['Taille', size(bytes.length)]];
    });
  }

  // Le document est-il encore sur le site ? Une requête HEAD, sans cookies.
  async function checkOnline(d, signal) {
    const url = d.url.replace(/^http:\/\/([^/:]+)(:80)?(?=[/?]|$)/i, 'https://$1');
    return get(url, { signal, ms: 15000, method: 'HEAD', cache: 'no-store' }, async (res) => {
      if (res.status === 404 || res.status === 410) return { gone: true, text: 'disparu', title: 'Le site répond ' + res.status + ' : il ne reste que la copie archivée' };
      if (res.ok && /text\/html/i.test(res.headers.get('content-type') || '')) return { gone: true, text: 'remplacé par une page', title: 'Le site renvoie une page web à cette adresse' };
      if (res.ok) return { text: 'en ligne', title: 'Le site sert encore un fichier à cette adresse (peut-être une autre version)' };
      return { text: 'incertain · ' + res.status, title: 'Le site refuse de répondre à cette vérification (HTTP ' + res.status + ')' };
    });
  }

  // --- Interface --- box : conteneur ; ctx : { h, open(url), target() → { domain, host, isIp } }
  function mount(box, { h, open, target }) {
    let run = null;            // recherche en cours (AbortController)
    const life = new AbortController(); // coupé quand la page analysée change
    let docs = [], resumeKey = null, scope = null, shown = FIRST;
    const view = { q: '', label: '', sort: 'new' };
    const metaCache = new Map(), online = new Map(), openRows = new Set();

    const btn = h('button', { type: 'button', class: 'primary', title: 'PDF, Word, Excel, PowerPoint, OpenDocument et RTF archivés sur tout le domaine. Une requête vers archive.org, aucune vers le site.', onclick: () => { if (run) run.abort(); else start(); } }, 'Documents archivés');
    const msg = h('span', { class: 'idsrc', role: 'status' });
    const out = h('div', { class: 'ad-out' });
    box.replaceChildren(h('div', { class: 'buttons' }, btn, msg), out);

    async function start(matchType) {
      const t = target();
      if (!t.domain) { msg.textContent = 'Remplis le champ Domaine.'; return; }
      docs = []; resumeKey = null; shown = FIRST; view.q = ''; view.label = '';
      openRows.clear();
      out.replaceChildren();
      scope = matchType === 'host' ? { url: t.host, match: 'host' } : { url: t.domain, match: t.isIp ? 'host' : 'domain' };
      await load();
    }

    async function load() {
      const ctl = run = new AbortController();
      const t0 = Date.now();
      const tick = () => { const s = Math.round((Date.now() - t0) / 1000); msg.textContent = `Recherche dans les archives de ${scope.url}…` + (s >= 3 ? ` ${s} s` : '') + (s >= 12 ? ' (un gros site peut prendre une à deux minutes)' : ''); };
      tick(); const timer = setInterval(tick, 1000);
      btn.textContent = 'Annuler'; btn.className = '';
      try {
        const r = await search(scope.url, scope.match, resumeKey, ctl.signal);
        if (life.signal.aborted) return;
        docs = merge(docs, r.docs); resumeKey = r.resumeKey;
        msg.textContent = '';
        render();
      } catch (e) {
        if (life.signal.aborted) return;
        msg.textContent = '';
        fail(ctl.signal.aborted ? null : e.message);
      } finally {
        clearInterval(timer);
        if (run === ctl) run = null;
        btn.textContent = 'Documents archivés'; btn.className = docs.length ? '' : 'primary';
      }
    }

    function fail(why) {
      const old = out.querySelector('.ad-fail'); if (old) old.remove();
      if (!why) { msg.textContent = 'Recherche annulée.'; return; }
      const t = target();
      const narrow = scope.match === 'domain' && t.host;
      out.prepend(h('div', { class: 'ad-fail' },
        h('p', null, 'Recherche impossible : ' + why + '.'),
        h('div', { class: 'buttons' },
          h('button', { type: 'button', class: 'mini', onclick: () => { out.querySelector('.ad-fail').remove(); load(); } }, 'Réessayer'),
          narrow && !docs.length ? h('button', { type: 'button', class: 'mini', title: 'Recherche plus courte, sans les autres sous-domaines', onclick: () => start('host') }, 'Seulement ' + t.host + ', sans sous-domaines') : null,
          h('button', { type: 'button', class: 'ghost mini', title: 'Page d\'archive.org avec toutes les adresses archivées', onclick: () => open(`https://web.archive.org/web/*/${scope.url}/*`) }, 'Voir sur archive.org'))));
    }

    function render() {
      if (!docs.length) {
        out.replaceChildren(h('p', { class: 'empty' }, resumeKey ? 'Aucun document dans la première partie des archives.' : `Aucun document archivé trouvé pour ${scope.url}.`), nextButton());
        return;
      }
      const counts = new Map();
      for (const d of docs) counts.set(d.label, (counts.get(d.label) || 0) + 1);
      const list = h('div', { class: 'list ad-list' });
      const foot = h('div', { class: 'buttons ad-foot' });
      const types = h('span', { class: 'ad-types', role: 'group', 'aria-label': 'Type de document' });
      const refresh = (reset) => {
        if (reset) shown = FIRST;
        const sel = select(docs, view);
        types.replaceChildren(...[['', resumeKey ? 'Trouvés' : 'Tous', docs.length], ...[...counts].sort((a, b) => b[1] - a[1]).map(([l, n]) => [l, l, n])].map(([l, name, n]) =>
          h('button', { type: 'button', class: 'mini' + (view.label === l ? ' on' : ' ghost'), 'aria-pressed': String(view.label === l), onclick: () => { view.label = l; refresh(true); } }, `${name} ${n}`)));
        list.replaceChildren(...(sel.length ? sel.slice(0, shown).map(row) : [h('p', { class: 'empty' }, 'Aucun document ne correspond.')]));
        const left = sel.length - shown;
        foot.replaceChildren(...[
          left > 0 ? h('button', { type: 'button', class: 'mini', onclick: () => { shown += STEP; refresh(); } }, `Afficher ${Math.min(STEP, left)} de plus`) : null,
          left > 0 ? h('span', { class: 'idsrc' }, `${shown} sur ${sel.length}`) : null,
          nextButton(),
          sel.length ? h('button', { type: 'button', class: 'ghost mini', title: 'Copie les liens vers les ' + sel.length + ' copies archivées', onclick: async (e) => {
            const b = e.currentTarget, label = b.textContent;
            try { await navigator.clipboard.writeText(sel.map(viewUrl).join('\n')); b.textContent = 'Copié'; } catch (err) { b.textContent = 'Échec'; }
            setTimeout(() => { b.textContent = label; }, 1200);
          } }, 'Copier la liste') : null].filter(Boolean));
      };
      const q = h('input', { type: 'search', placeholder: 'Filtrer par nom…', 'aria-label': 'Filtrer les documents archivés', oninput: () => { view.q = q.value; refresh(true); } });
      q.value = view.q;
      const sort = h('select', { 'aria-label': 'Tri', title: 'Date de la première copie archivée', onchange: () => { view.sort = sort.value; refresh(true); } },
        h('option', { value: 'new' }, 'Plus récents'), h('option', { value: 'old' }, 'Plus anciens'), h('option', { value: 'name' }, 'Par nom'));
      sort.value = view.sort;
      out.replaceChildren(h('div', { class: 'ad-bar' }, types, h('span', { class: 'ad-find' }, q, sort)),
        resumeKey ? h('p', { class: 'ad-part' }, 'Liste partielle, dans l\'ordre des adresses : il reste des documents, peut-être plus récents ou plus anciens. Tri et filtre portent sur ceux déjà trouvés.') : '', list, foot);
      refresh();
    }

    function nextButton() {
      return resumeKey ? h('button', { type: 'button', class: 'mini', title: 'Les archives de ce site sont très fournies : demande la partie suivante à archive.org', onclick: () => { if (!run) load(); } }, 'Chercher la suite') : '';
    }

    function row(d) {
      const where = (d.host !== scope.url.replace(/^www\./, '') ? d.host : '') + d.dir;
      const meta = h('div', { class: 'ad-meta', hidden: 'hidden' });
      const state = h('span', { class: 'ad-state' });
      const metaBtn = root.UATU_DOCMETA.readable(d.kind) ? h('button', { type: 'button', class: 'ghost mini', title: 'Télécharge la copie depuis archive.org et lit ses métadonnées ici (auteur, société, logiciel, dates)', onclick: () => {
        if (!meta.hidden) { meta.hidden = true; openRows.delete(d.url); metaBtn.textContent = 'Métadonnées'; } else showMeta();
      } }, 'Métadonnées') : null;
      async function showMeta() {
        openRows.add(d.url); meta.hidden = false;
        if (!metaCache.has(d.url)) {
          metaBtn.disabled = true;
          meta.replaceChildren(h('p', { class: 'idsrc' }, 'Lecture de la copie archivée…'));
          try { metaCache.set(d.url, await readMeta(d, life.signal)); }
          catch (e) { meta.replaceChildren(h('p', { class: 'ad-err' }, 'Lecture impossible : ' + e.message + '.')); openRows.delete(d.url); metaBtn.textContent = 'Masquer'; return; }
          finally { metaBtn.disabled = false; }
        }
        const f = metaCache.get(d.url);
        meta.replaceChildren(...(f.length > 1 ? [] : [h('p', { class: 'idsrc' }, 'Aucune métadonnée dans ce fichier.')]), ...f.map(([k, v]) => h('div', { class: 'kv' }, h('span', { class: 'k' }, k), h('span', { class: 'v' }, String(v)))));
        metaBtn.textContent = 'Masquer';
      }
      const liveBtn = h('button', { type: 'button', class: 'ghost mini', title: 'Vérifie si le document est encore sur le site : une requête VERS LE SITE, sans cookies', onclick: async () => {
        liveBtn.disabled = true; liveBtn.textContent = '…';
        try { online.set(d.url, await checkOnline(d, life.signal)); }
        catch (e) { online.set(d.url, { text: 'incertain', title: 'Vérification impossible : ' + e.message }); }
        showLive();
      } }, 'En ligne ?');
      const showLive = () => {
        const r = online.get(d.url); if (!r) return;
        state.replaceChildren(h('span', { class: 'chip' + (r.gone ? ' danger' : r.text === 'en ligne' ? ' accent' : ''), title: r.title }, r.text));
        liveBtn.hidden = true;
      };
      showLive();
      if (openRows.has(d.url) && metaCache.has(d.url)) showMeta();
      return h('div', { class: 'ad-row' },
        h('div', { class: 'ad-line' },
          h('span', { class: 'chip accent ad-ext', title: d.label }, d.ext.toUpperCase()),
          h('div', { class: 'ad-main' },
            h('a', { class: 'val', href: viewUrl(d), title: d.url + '\n\nOuvre la copie archivée dans Safari', onclick: (e) => { e.preventDefault(); open(viewUrl(d)); } }, d.name),
            h('div', { class: 'ad-sub' }, h('span', { title: 'Première copie archivée' }, day(d.ts)), d.size ? h('span', { title: 'Taille approximative dans l\'archive' }, size(d.size)) : null,
              d.copies.length ? h('span', { title: d.copies.map((c) => c.url).join('\n') }, `aussi à ${d.copies.length} autre${d.copies.length > 1 ? 's' : ''} adresse${d.copies.length > 1 ? 's' : ''}`) : null,
              h('span', { class: 'ad-dir', title: d.url }, where))),
          h('span', { class: 'tools' }, state, metaBtn, liveBtn,
            h('button', { type: 'button', class: 'ghost mini', title: 'Toutes les copies de ce document sur archive.org', onclick: () => open(historyUrl(d)) }, 'Versions'))),
        meta);
    }

    return { destroy() { life.abort(); if (run) run.abort(); } };
  }

  root.UATU_ARCHDOCS = { queryUrl, parse, merge, select, httpMessage, get, unpack, mount };
})(typeof self !== 'undefined' ? self : globalThis);
