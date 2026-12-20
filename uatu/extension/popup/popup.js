// Popup : liste les images de l'onglet courant et propose métadonnées + recherche inversée.
const $ = (s) => document.querySelector(s);
let currentTab = null;
let allImages = [];
let allDocs = [];
let allVideos = [];
let listKind = 'images'; // pastille choisie : 'images' ou 'docs'

// Exécuté DANS la page : collecte les images visibles et cachées.
function collectImages() {
  const out = new Map();
  // Chemin CSS unique d'un élément, pour le « Montrer » (même principe que site/inject.js).
  const cssPath = (el) => {
    const parts = [];
    for (let e = el; e && e.nodeType === 1 && e !== document.documentElement; e = e.parentElement) {
      if (e.id && /^[A-Za-z][\w-]*$/.test(e.id) && document.querySelectorAll('#' + e.id).length === 1) { parts.unshift('#' + e.id); break; }
      let i = 1;
      for (let s = e.previousElementSibling; s; s = s.previousElementSibling) if (s.localName === e.localName) i++;
      parts.unshift(e.localName + ':nth-of-type(' + i + ')');
    }
    return parts.join(' > ');
  };
  const add = (url, w, h, kind, alt, el) => {
    if (!url) return;
    try { url = new URL(url, location.href).href; } catch (e) { return; }
    const prev = out.get(url);
    const path = el ? cssPath(el) : null;
    if (!prev || (w * h) > (prev.w * prev.h)) {
      out.set(url, { url, w: w || 0, h: h || 0, kind, alt: alt !== undefined ? alt : (prev ? prev.alt : undefined), path: (prev && prev.path) || path });
    } else {
      if (alt !== undefined && prev.alt === undefined) prev.alt = alt;
      if (!prev.path && path) prev.path = path;
    }
  };
  const largestFromSrcset = (srcset) => {
    if (!srcset) return null;
    let best = null, bestScore = -1;
    for (const part of srcset.split(',')) {
      const [u, d] = part.trim().split(/\s+/);
      const score = d ? parseFloat(d) : 1;
      if (u && score > bestScore) { best = u; bestScore = score; }
    }
    return best;
  };
  document.querySelectorAll('img').forEach((img) => {
    // alt : null = attribut absent, '' = vide (image décorative).
    const alt = img.hasAttribute('alt') ? img.getAttribute('alt').trim() : null;
    add(img.currentSrc || img.src, img.naturalWidth, img.naturalHeight, 'img', alt, img);
    const big = largestFromSrcset(img.getAttribute('srcset'));
    if (big) add(big, img.naturalWidth, img.naturalHeight, 'srcset', undefined, img);
    for (const a of ['data-src', 'data-original', 'data-lazy-src', 'data-full']) {
      if (img.getAttribute(a)) add(img.getAttribute(a), 0, 0, a, undefined, img);
    }
  });
  document.querySelectorAll('picture source[srcset]').forEach((s) => add(largestFromSrcset(s.getAttribute('srcset')), 0, 0, 'picture', undefined, s.parentElement));
  document.querySelectorAll('video[poster]').forEach((v) => add(v.getAttribute('poster'), v.videoWidth, v.videoHeight, 'poster', undefined, v));
  document.querySelectorAll('meta[property="og:image"], meta[name="twitter:image"], meta[property="og:image:url"]').forEach((m) => add(m.content, 9999, 9999, 'og'));
  document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"]').forEach((l) => add(l.href, 0, 0, 'icon'));
  document.querySelectorAll('a[href]').forEach((a) => {
    if (/\.(jpe?g|png|gif|webp|heic|heif|tiff?|avif)(\?|#|$)/i.test(a.getAttribute('href'))) add(a.href, 0, 0, 'lien', undefined, a);
  });
  // Images en fond CSS (limité pour rester rapide).
  let n = 0;
  for (const el of document.querySelectorAll('body *')) {
    if (++n > 4000) break;
    const bg = getComputedStyle(el).backgroundImage;
    if (bg && bg !== 'none') {
      for (const m of bg.matchAll(/url\(["']?([^"')]+)["']?\)/g)) add(m[1], el.clientWidth, el.clientHeight, 'css', undefined, el);
    }
  }
  // Documents liés (PDF, Office, OpenDocument, RTF) : liens et documents intégrés. Rien n'est téléchargé ici.
  const docs = new Map();
  const DOC_RE = /\.(pdf|docx|docm|dotx|xlsx|xlsm|xltx|pptx|pptm|potx|ppsx|odt|ods|odp|odg|doc|xls|ppt|rtf)$/i;
  const addDoc = (raw, text, el) => {
    let u; try { u = new URL(raw, location.href); } catch (e) { return; }
    if (!/^https?:$/.test(u.protocol) || !DOC_RE.test(u.pathname)) return;
    const prev = docs.get(u.href);
    if (prev) { if (text && !prev.text) prev.text = text; return; }
    docs.set(u.href, { url: u.href, text: text || '', path: el ? cssPath(el) : null });
  };
  document.querySelectorAll('a[href]').forEach((a) => addDoc(a.getAttribute('href'), (a.textContent || a.title || '').replace(/\s+/g, ' ').trim().slice(0, 120), a));
  document.querySelectorAll('iframe[src], embed[src], object[data]').forEach((e) => addDoc(e.getAttribute('src') || e.getAttribute('data'), 'intégré dans la page', e));
  // Vidéos : balises <video>, lecteurs intégrés, liens vers des fichiers, og:video, et la page elle-même.
  const videos = [];
  const abs = (u) => { try { return new URL(u, location.href).href; } catch (e) { return ''; } };
  document.querySelectorAll('video').forEach((v) => {
    const srcs = [v.currentSrc, v.getAttribute('src'), ...[...v.querySelectorAll('source[src]')].map((s) => s.getAttribute('src'))].filter(Boolean).map(abs);
    const file = srcs.find((u) => /^https?:/.test(u)) || srcs[0] || '';
    videos.push({ url: file, kind: 'video', poster: v.poster ? abs(v.getAttribute('poster')) : '', w: v.videoWidth || 0, h: v.videoHeight || 0, dur: isFinite(v.duration) ? v.duration : 0, path: cssPath(v) });
  });
  document.querySelectorAll('iframe[src], embed[src], iframe[data-src]').forEach((f) => {
    const u = abs(f.getAttribute('src') || f.getAttribute('data-src'));
    if (/youtube|youtu\.be|vimeo|dailymotion|dai\.ly|tiktok|twitter|x\.com|facebook\.com\/plugins\/video|instagram|twitch|rumble|streamable|ok\.ru|vk\.com/i.test(u)) videos.push({ url: u, kind: 'embed', path: cssPath(f) });
  });
  document.querySelectorAll('a[href]').forEach((a) => {
    if (/\.(mp4|m4v|mov|3gp|3g2|webm|mkv|ogv|avi)(\?|#|$)/i.test(a.getAttribute('href'))) videos.push({ url: a.href, kind: 'lien', text: (a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120), path: cssPath(a) });
  });
  document.querySelectorAll('meta[property="og:video"], meta[property="og:video:url"], meta[property="og:video:secure_url"], meta[name="twitter:player"], meta[name="twitter:player:stream"]').forEach((m) => { if (m.content) videos.push({ url: abs(m.content), kind: 'og' }); });
  if (window === window.top) videos.push({ url: location.href, kind: 'page' });
  return { images: [...out.values()], docs: [...docs.values()], videos };
}

// « .../dossier/photo%20plage.jpg?w=800 » → { name: 'photo plage.jpg', host: 'site.fr' }
function shortUrl(u) {
  if (u.startsWith('data:')) return { name: 'image intégrée (data:)', host: '' };
  if (u.startsWith('blob:')) return { name: 'image générée (blob:)', host: '' };
  try {
    const url = new URL(u);
    const parts = url.pathname.split('/').filter(Boolean);
    let name = parts.length ? parts[parts.length - 1] : url.hostname;
    try { name = decodeURIComponent(name); } catch (e) { /* nom tel quel */ }
    const fullName = name;
    if (name.length > 42) name = name.slice(0, 26) + '…' + name.slice(-14);
    return { name, fullName, host: url.hostname.replace(/^www\./, '') };
  } catch (e) { return { name: u.slice(0, 42), host: '' }; }
}

function engineButton(label, title, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.title = title;
  b.addEventListener('click', onClick);
  return b;
}

// « Montrer » : réutilise uatuRevealInPage du volet site (site/inject.js), chargé par popup.html.
async function revealImage(img, what) {
  if (!currentTab || !img.path) return;
  const isLink = what === true || what === 'lien';
  const W = isLink ? 'Lien' : what === 'video' ? 'Vidéo' : 'Image', e = isLink ? '' : 'e';
  try {
    await chrome.tabs.update(currentTab.id, { active: true });
    const target = { tabId: currentTab.id };
    if (typeof img.frameId === 'number' && img.frameId !== 0) target.frameIds = [img.frameId];
    const res = await chrome.scripting.executeScript({ target, func: uatuRevealInPage, args: [img.path, ''] });
    const r = res && res[0] && res[0].result;
    flash(!r || !r.ok ? W + ' introuvable : la page a changé, relis-la avec ↻.' : r.hidden ? (r.unhidden ? W + ' masqué' + e + ' : affiché' + e + ' 6 secondes dans la page, puis remasqué' + e + '.' : W + ' masqué' + e + ' : la page encadre le bloc qui ' + (isLink ? 'le' : 'la') + ' contient.') : W + ' encadré' + e + ' en rouge dans la page.', !r || !r.ok);
  } catch (e) { flash('Impossible de montrer cet élément : ' + e.message, true); }
}

function flash(msg, isError) {
  const st = $('#status');
  st.textContent = msg;
  st.classList.toggle('error', !!isError);
  clearTimeout(flash.t);
  flash.t = setTimeout(() => { if (st.textContent === msg) { st.textContent = ''; st.classList.remove('error'); } }, Math.max(5000, msg.length * 70));
}

function openReverse(src, engine) {
  chrome.runtime.sendMessage({ type: 'uatu:reverse', src, engine, tabIndex: currentTab ? currentTab.index : undefined, windowId: currentTab ? currentTab.windowId : undefined });
}

// Exiftool s'affiche dans le panneau (iframe), la liste reste en mémoire pour le retour.
function openViewer(src, extra, tabId) {
  const q = new URLSearchParams({ embed: '1', ...(extra || {}) });
  if (src) q.set('src', src);
  const tid = tabId !== undefined ? tabId : (currentTab ? currentTab.id : undefined);
  if (tid !== undefined) q.set('tab', String(tid));
  showView('images');
  $('#detail-name').textContent = (extra && extra.name) || (src ? shortUrl(src).name : 'Image de ton Mac');
  $('#detail-frame').src = chrome.runtime.getURL('viewer/viewer.html') + '?' + q.toString();
  $('#detail').hidden = false;
  $('#list-wrap').hidden = true;
  // Ouvert depuis une fiche vidéo : on y revient en fermant Exiftool.
  if (typeof videoDetailOpen !== 'undefined' && videoDetailOpen) $('#vdetail').hidden = true;
  $('#view-images').classList.add('detail-open');
}

function closeViewer() {
  if ($('#detail').hidden) return;
  $('#detail').hidden = true;
  $('#detail-frame').src = 'about:blank';
  if (typeof videoDetailOpen !== 'undefined' && videoDetailOpen) { $('#vdetail').hidden = false; return; }
  $('#list-wrap').hidden = false;
  $('#view-images').classList.remove('detail-open');
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
const isOn = (id) => $(id).getAttribute('aria-pressed') === 'true';
function setOn(id, on) { $(id).setAttribute('aria-pressed', String(!!on)); }

function render() {
  const showSmall = isOn('#show-small');
  const showThumbs = isOn('#show-thumbs');
  const q = $('#filter').value.trim().toLowerCase();
  const list = $('#images');
  list.textContent = '';
  const imgs = allImages
    .filter((i) => showSmall || i.kind === 'og' || i.kind === 'lien' || i.kind === 'srcset' || (i.w === 0 && i.h === 0) || (i.w >= 50 && i.h >= 50))
    .filter((i) => !q || i.url.toLowerCase().includes(q) || i.kind.includes(q))
    .sort((a, b) => (b.w * b.h) - (a.w * a.h));
  const nDocs = renderDocs();
  const nVids = renderVideos(allVideos, q, showThumbs);
  $('#count').textContent = allImages.length || allDocs.length || allVideos.length ? String(imgs.length + nVids + nDocs) : '';
  $('#count').title = imgs.length + ' image(s), ' + nVids + ' vidéo(s), ' + nDocs + ' document(s)';
  $('#n-images').textContent = String(imgs.length);
  $('#n-videos').textContent = String(nVids);
  $('#n-docs').textContent = String(nDocs);
  const docsMode = listKind === 'docs', vidMode = listKind === 'videos';
  for (const b of document.querySelectorAll('.kind-pills button')) b.setAttribute('aria-pressed', String(b.dataset.kind === listKind));
  $('#images').hidden = docsMode || vidMode;
  $('#docs').hidden = !docsMode || !nDocs;
  $('#videos').hidden = !vidMode || !nVids;
  $('#show-small').hidden = docsMode || vidMode;
  $('#show-thumbs').hidden = docsMode;
  if (vidMode) {
    $('#status').textContent = nVids ? '' : allVideos.length ? 'Aucune vidéo ne correspond au filtre.' : 'Aucune vidéo dans cette page.';
    return;
  }
  if (docsMode) {
    if (!nDocs) $('#status').textContent = allDocs.length ? 'Aucun document ne correspond au filtre.' : 'Aucun document lié dans cette page (PDF, Word, Excel, PowerPoint, OpenDocument, RTF).';
    else $('#status').textContent = '';
    return;
  }
  if (allImages.length && !imgs.length) $('#status').textContent = q ? 'Aucune image ne correspond au filtre.' : 'Seulement des icônes : active « Icônes » pour les voir.';
  else if (allImages.length) $('#status').textContent = '';
  for (const img of imgs) {
    const li = el('li', 'card img-card' + (showThumbs ? '' : ' no-thumb'));
    const th = el('img', 'thumb');
    th.alt = '';
    th.loading = 'lazy';
    th.referrerPolicy = 'no-referrer';
    th.title = 'Exiftool';
    th.addEventListener('error', () => th.classList.add('broken'));
    th.addEventListener('click', () => openViewer(img.url));
    // Aperçu : la plupart des images sont déjà dans le cache du navigateur ; « Aperçus » désactivé = aucune requête.
    if (showThumbs) th.src = img.url;

    const info = el('div', 'info');
    const short = shortUrl(img.url);
    const name = el('div', 'name', short.name);
    name.title = img.url + '\n\nClic : copier l\'URL complète';
    name.addEventListener('click', () => {
      navigator.clipboard.writeText(img.url);
      name.classList.add('copied');
      setTimeout(() => name.classList.remove('copied'), 1000);
    });

    const chips = el('div', 'chips');
    if (ORIGINAL_NAME.test(short.fullName || short.name)) {
      const c = el('span', 'chip danger', 'nom d\'origine');
      c.title = 'Le fichier porte encore le nom donné par l\'appareil ou l\'application : il n\'a pas été renommé.';
      chips.append(c);
    }
    if (img.w && img.h && img.kind !== 'og') chips.append(el('span', 'chip', `${img.w}×${img.h}`));
    chips.append(el('span', 'chip' + (img.kind === 'og' ? ' accent' : ''), KIND_LABELS[img.kind] || img.kind));
    // L'hôte n'est affiché que s'il diffère de la page (CDN, site tiers…).
    let pageHost = '';
    try { pageHost = new URL(currentTab.url).hostname.replace(/^www\./, ''); } catch (e) { /* rien */ }
    if (short.host && short.host !== pageHost) chips.append(el('span', 'chip', short.host));

    const actions = el('div', 'actions');
    const exif = el('button', 'primary', 'Exiftool');
    exif.type = 'button';
    exif.title = 'Métadonnées EXIF / XMP / IPTC';
    exif.addEventListener('click', () => openViewer(img.url));
    const aperi = el('button', '', 'Aperi\'Solve');
    aperi.type = 'button';
    aperi.title = 'Stéganographie : envoie l\'image à aperisolve.com (après confirmation)';
    aperi.addEventListener('click', () => openViewer(img.url, { aperi: '1' }));
    actions.append(exif, aperi);
    // Barre RIS sur toute la largeur de la carte, sous la vignette : elle tient à toutes les tailles.
    let risRow = null;
    if (uatuIsSearchable(img.url)) {
      risRow = el('div', 'ris');
      risRow.append(el('span', 'ris-label', 'RIS'));
      for (const e of UATU_ENGINES) risRow.append(engineButton(e.label.replace(/^RIS /, ''), `Recherche inversée ${e.name}`, () => openReverse(img.url, e.id)));
      const all = engineButton('ALL', 'Tous les moteurs (Lens, Yandex, Bing, TinEye)', () => openReverse(img.url, 'all'));
      all.classList.add('all');
      risRow.append(all);
    }
    const nameRow = el('div', 'name-row');
    const show = el('button', 'ghost show', 'Montrer');
    show.type = 'button';
    if (img.path) {
      show.title = 'Défiler jusqu\'à l\'image et l\'encadrer dans la page (affichée temporairement si elle est masquée)';
      show.addEventListener('click', () => revealImage(img));
    } else {
      show.disabled = true;
      show.title = img.kind === 'og' ? 'Aperçu de partage (og:image) : déclaré dans le code, pas affiché dans la page' : 'Pas d\'élément visible dans la page';
    }
    nameRow.append(name, show);
    const parts = [nameRow];
    if (img.kind === 'img' || img.alt !== undefined) {
      if (img.alt) {
        const alt = el('div', 'alt', img.alt);
        alt.title = 'Texte alternatif (alt) : ' + img.alt;
        parts.push(alt);
      } else if (img.kind === 'img') {
        chips.append(el('span', 'chip faint', img.alt === '' ? 'alt vide' : 'sans alt'));
      }
    }
    info.append(...parts, chips);
    // Carte : [vignette | texte] puis, sur toute la largeur et calés en bas, les actions et la barre RIS.
    const head = el('div', 'card-head');
    head.append(th, info);
    const foot = el('div', 'card-foot');
    foot.append(actions);
    if (risRow) foot.append(risRow);
    li.append(head, foot);
    list.append(li);
  }
}

// --- Documents liés : liste compacte au-dessus des images, métadonnées lues seulement sur clic ---
const docMetaCache = new Map();
const docOpen = new Set();
function docSize(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + ' Mo' : n >= 1024 ? Math.round(n / 1024) + ' Ko' : n + ' o'; }
async function fetchDocMeta(d, kind) {
  if (docMetaCache.has(d.url)) return docMetaCache.get(d.url);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 30000);
  try {
    // Une seule requête, sans cookies ni référent.
    const res = await fetch(d.url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: ctl.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const len = +res.headers.get('content-length') || 0;
    if (len > 40e6) { ctl.abort(); throw new Error('fichier trop lourd (' + Math.round(len / 1e6) + ' Mo)'); }
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (/text\/html/i.test(res.headers.get('content-type') || '') && kind !== 'rtf') throw new Error('le lien renvoie une page web, pas le document');
    const fields = await UATU_DOCMETA.read(bytes, kind);
    fields.push(['Taille', docSize(bytes.length)]);
    docMetaCache.set(d.url, fields);
    return fields;
  } finally { clearTimeout(timer); }
}
const HOT_FIELD = /Auteur|modification par|Créateur|Société|Imprimé par|Responsable/;
async function readDoc(d, row) {
  const kind = UATU_DOCMETA.typeOf(d.url).kind;
  if (row.busy) return;
  row.busy = true; row.btn.disabled = true;
  docOpen.add(d.url);
  row.out.hidden = false;
  row.out.replaceChildren(el('p', 'doc-msg', 'Téléchargement…'));
  try {
    const fields = await fetchDocMeta(d, kind);
    if (!fields.length) row.out.replaceChildren(el('p', 'doc-msg', 'Aucune métadonnée dans ce fichier (nettoyé ?).'));
    else row.out.replaceChildren(...fields.map(([k, v]) => {
      const kv = el('div', 'kv' + (HOT_FIELD.test(k) ? ' hot' : ''));
      kv.append(el('span', 'k', k), el('span', 'v', String(v)));
      return kv;
    }));
    row.btn.textContent = 'Masquer';
  } catch (e) {
    row.out.replaceChildren(el('p', 'doc-msg error', 'Lecture impossible : ' + (e.name === 'AbortError' ? 'délai dépassé' : e.message) + '.'));
    row.btn.textContent = 'Réessayer';
  } finally { row.busy = false; row.btn.disabled = false; }
}
function renderDocs() {
  const box = $('#docs');
  const q = $('#filter').value.trim().toLowerCase();
  const docs = allDocs.filter((d) => !q || d.url.toLowerCase().includes(q) || d.text.toLowerCase().includes(q) || UATU_DOCMETA.typeOf(d.url).ext.includes(q));
  const list = $('#docs-list');
  list.textContent = '';
  let pageHost = '';
  try { pageHost = new URL(currentTab.url).hostname.replace(/^www\./, ''); } catch (e) { /* rien */ }
  const rows = [];
  for (const d of docs) {
    const t = UATU_DOCMETA.typeOf(d.url);
    const short = shortUrl(d.url);
    const li = el('li', 'doc');
    const line = el('div', 'doc-line');
    const ext = el('span', 'chip accent doc-ext', t.ext.toUpperCase());
    ext.title = t.label;
    const name = el('span', 'name doc-name', short.fullName || short.name);
    name.title = d.url + (d.text ? '\n« ' + d.text + ' »' : '') + '\n\nClic : copier l\'URL complète';
    name.addEventListener('click', () => {
      navigator.clipboard.writeText(d.url);
      name.classList.add('copied');
      setTimeout(() => name.classList.remove('copied'), 1000);
    });
    const main = el('div', 'doc-main');
    main.append(name);
    const sub = [];
    if (d.text && d.text !== (short.fullName || short.name)) sub.push('« ' + d.text + ' »');
    if (short.host && short.host !== pageHost) sub.push(short.host);
    if (sub.length) main.append(el('div', 'doc-sub', sub.join(' · ')));
    const tools = el('div', 'doc-tools');
    const out = el('div', 'doc-out');
    out.hidden = true;
    const row = { btn: null, out, busy: false };
    if (UATU_DOCMETA.readable(t.kind)) {
      const btn = el('button', 'primary mini', 'Métadonnées');
      btn.type = 'button';
      btn.title = 'Télécharge ce fichier (une requête, sans cookies) et lit ses métadonnées ici : auteur, société, logiciel, dates…';
      btn.addEventListener('click', () => {
        if (!out.hidden && docMetaCache.has(d.url)) { out.hidden = true; docOpen.delete(d.url); btn.textContent = 'Métadonnées'; return; }
        readDoc(d, row);
      });
      row.btn = btn;
      tools.append(btn);
      rows.push([d, row]);
    } else {
      const old = el('span', 'chip faint', 'format ancien');
      old.title = 'Ancien format Office binaire : métadonnées non lues ici';
      tools.append(old);
    }
    if (d.path) {
      const show = el('button', 'ghost mini', 'Montrer');
      show.type = 'button';
      show.title = 'Défiler jusqu\'au lien dans la page et l\'encadrer';
      show.addEventListener('click', () => revealImage(d, true));
      tools.append(show);
    }
    const open = el('button', 'ghost mini', 'Ouvrir');
    open.type = 'button';
    open.title = 'Ouvre le document dans un nouvel onglet Safari';
    open.addEventListener('click', () => openBeside(d.url));
    const wb = el('button', 'ghost mini', 'Wayback');
    wb.type = 'button';
    wb.title = 'Versions archivées de ce document (web.archive.org)';
    wb.addEventListener('click', () => openBeside('https://web.archive.org/web/*/' + d.url));
    tools.append(open, wb);
    line.append(ext, main, tools);
    li.append(line, out);
    list.append(li);
    // Déjà lu : on réaffiche sans nouvelle requête.
    if (row.btn && docOpen.has(d.url) && docMetaCache.has(d.url)) readDoc(d, row);
  }
  const readAll = $('#docs-read-all');
  const unread = rows.filter(([d]) => !docMetaCache.has(d.url)).slice(0, 15);
  readAll.hidden = unread.length < 2;
  readAll.textContent = 'Tout lire (' + unread.length + ')';
  readAll.onclick = async (e) => {
    e.preventDefault(); e.stopPropagation();
    readAll.disabled = true;
    // Un fichier après l'autre, espacés de 1,5 à 3 s, pour rester discret.
    for (const [i, [d, row]] of unread.entries()) {
      if (i) await new Promise((r) => setTimeout(r, 1500 + Math.random() * 1500));
      if (!row.out.isConnected) break;
      await readDoc(d, row);
    }
    readAll.disabled = false;
    readAll.hidden = true;
  };  return docs.length;
}

// Nom de fichier laissé par l'appareil ou l'application (non renommé).
const ORIGINAL_NAME = /^(IMG|DSC|DSCN|DSCF|PXL|P|DJI|GOPR|GH|MVIMG|VID|Screenshot|Capture|WhatsApp|Photo|image|signal|FB_IMG|received|Snapchat)[-_ ]?\d|^\d{8}[-_]\d{6}|^(IMG|PXL|VID)_\d{8}|^Screenshot|^Capture d.écran|^WhatsApp Image|^photo_\d{4}-\d{2}-\d{2}/i;

const KIND_LABELS = { img: 'image', srcset: 'haute déf.', og: 'aperçu de partage', css: 'fond CSS', poster: 'vidéo', icon: 'icône', lien: 'lien', picture: 'picture', 'data-src': 'lazy', 'data-original': 'lazy', 'data-lazy-src': 'lazy', 'data-full': 'pleine taille' };

// Ouvre un onglet dans la fenêtre Safari analysée (pas dans le panneau), juste après l'onglet courant.
function openBeside(url) {
  const props = { url, active: true };
  if (currentTab) { props.windowId = currentTab.windowId; props.index = currentTab.index + 1; }
  chrome.tabs.create(props);
  if (currentTab) chrome.windows.update(currentTab.windowId, { focused: true });
}

// ---------- Onglets Images / Site ----------
let currentView = 'images';
let siteStale = true;

const TOOLS = ['geo', 'user', 'decode'];
const TOOL_PAGES = { geo: 'site/geo.html', user: 'site/user.html', decode: 'site/decode.html' };
let currentTool = 'geo';

function showView(view, initial) {
  if (TOOLS.includes(view)) { currentTool = view; view = 'tools'; }
  currentView = ['site', 'tools'].includes(view) ? view : 'images';
  for (const b of document.querySelectorAll('.tabs button')) b.setAttribute('aria-selected', String(b.dataset.view === currentView));
  $('#view-images').hidden = currentView !== 'images';
  $('#view-site').hidden = currentView !== 'site';
  $('#view-tools').hidden = currentView !== 'tools';
  if (currentView === 'tools') showTool(currentTool, initial);
  if (!initial) chrome.storage.local.set({ panelView: currentView === 'tools' ? currentTool : currentView });
  if (currentView === 'site' && !initial) loadSite();
}

// Outils (volet site/) : Lieux, Pseudo, Décoder, chacun dans son iframe (l'état de chacun est conservé).
function showTool(tool, initial) {
  currentTool = TOOLS.includes(tool) ? tool : 'geo';
  for (const b of document.querySelectorAll('.subtabs button')) b.setAttribute('aria-pressed', String(b.dataset.tool === currentTool));
  for (const f of document.querySelectorAll('.tool-frame')) f.hidden = f.dataset.tool !== currentTool;
  const frame = $('#' + currentTool + '-frame');
  if (!frame.getAttribute('src')) loadTool(currentTool, '');
  if (!initial) chrome.storage.local.set({ panelView: currentTool });
}

function loadTool(tool, q) {
  $('#' + tool + '-frame').src = chrome.runtime.getURL(TOOL_PAGES[tool]) + '?embed=1' + (q ? '&q=' + encodeURIComponent(q) : '');
  if (q) addHistory(tool, q);
}

// ---------- Historique des outils ----------
// Gardé en mémoire dans la fenêtre seulement : il disparaît quand on ferme Uatu (choix de skg).
// Le panneau tient l'historique et l'envoie à la page de l'outil, qui l'affiche sous ses résultats :
//   panneau → outil : { type: 'uatu-tool:history', items: [{ q, t }], current }
//   outil → panneau : { type: 'uatu-tool:searched', q } et { type: 'uatu-tool:history-clear' }
const toolHistory = { geo: [], user: [], decode: [] };
const currentQuery = { geo: '', user: '', decode: '' };
const HIST_MAX = 20;

function addHistory(tool, q) {
  q = String(q || '').trim();
  if (!q || !toolHistory[tool]) return;
  // Une recherche déjà présente (relancée depuis l'historique) garde sa place et son heure.
  if (!toolHistory[tool].some((x) => x.q === q)) {
    toolHistory[tool].unshift({ q, t: Date.now() });
    toolHistory[tool] = toolHistory[tool].slice(0, HIST_MAX);
  }
  currentQuery[tool] = q;
  sendHistory(tool);
}

function sendHistory(tool) {
  const frame = $('#' + tool + '-frame');
  if (frame && frame.contentWindow) {
    frame.contentWindow.postMessage({ type: 'uatu-tool:history', items: toolHistory[tool], current: currentQuery[tool] }, location.origin);
  }
}

window.addEventListener('message', (e) => {
  if (e.origin !== location.origin || !e.data) return;
  const frame = [...document.querySelectorAll('.tool-frame')].find((f) => f.contentWindow === e.source);
  if (!frame) return;
  const tool = frame.dataset.tool;
  if (e.data.type === 'uatu-tool:searched') addHistory(tool, e.data.q);
  else if (e.data.type === 'uatu-tool:history-clear') { toolHistory[tool] = []; currentQuery[tool] = ''; sendHistory(tool); }
  else if (e.data.type === 'uatu-tool:history-request') sendHistory(tool);
});
for (const f of document.querySelectorAll('.tool-frame')) f.addEventListener('load', () => sendHistory(f.dataset.tool));

// L'analyse de site (volet site/) est affichée dans une iframe, rechargée quand l'onglet suivi change.
function loadSite() {
  if (!siteStale) return;
  const frame = $('#site-frame');
  if (!currentTab || !/^https?:|^file:/.test(currentTab.url || '')) {
    $('#site-status').textContent = 'Aucune page web dans l\'onglet actif.';
    frame.hidden = true;
    return;
  }
  $('#site-status').textContent = '';
  frame.hidden = false;
  frame.src = chrome.runtime.getURL('site/analyze.html') + '?tab=' + currentTab.id + '&embed=1';
  siteStale = false;
}

// ---------- Demandes d'affichage (menus contextuels) ----------
// Contrat avec background.js et site/background-site.js : storage.local['uatu-panel-request'] = { view, q?, src?, tabId?, ts }
// + message { type: 'uatu:panel-show', ... }. On efface la clé une fois prise en compte.
const PANEL_KEY = 'uatu-panel-request';
let lastRequestTs = 0;

function applyPanelRequest(req) {
  if (!req || !req.view) return;
  if (req.ts && (Date.now() - req.ts > 10000 || req.ts === lastRequestTs)) return;
  lastRequestTs = req.ts || Date.now();
  chrome.storage.local.remove(PANEL_KEY);
  if (TOOLS.includes(req.view)) { showView(req.view); loadTool(req.view, req.q || ''); }
  else if (req.view === 'site') { showView('site'); }
  else if (req.view === 'exif' && req.src) { openViewer(req.src, null, req.tabId); }
  else if (req.view === 'images') { showView('images'); }
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.type === 'uatu:panel-show') {
    // Le message accompagne la clé : on relit la clé pour avoir le même ts (évite un double traitement).
    chrome.storage.local.get(PANEL_KEY).then((o) => applyPanelRequest(o[PANEL_KEY] || { ...msg, ts: Date.now() }));
  }
});

// ---------- Suivi de l'onglet actif ----------
let panelWindowId = null;
let lastNormalWindowId = null;
let refreshTimer = null;

async function findTargetTab() {
  const tabs = await chrome.tabs.query({ active: true });
  const candidates = tabs.filter((t) => t.windowId !== panelWindowId && !(t.url || '').startsWith(chrome.runtime.getURL('')));
  return candidates.find((t) => t.windowId === lastNormalWindowId) || candidates[0] || tabs.find((t) => t.windowId !== panelWindowId) || null;
}

let pendingForce = false;
function scheduleRefresh(force) {
  pendingForce = pendingForce || !!force;
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => { const f = pendingForce; pendingForce = false; refresh(f); }, 250);
}

async function refresh(force) {
  const prev = currentTab;
  currentTab = await findTargetTab();
  // Même onglet, même URL : rien n'a changé (ex. la capture qui ramène l'onglet au premier plan).
  if (!force && prev && currentTab && prev.id === currentTab.id && prev.url === currentTab.url) return;
  const title = $('#page-title');
  title.textContent = currentTab ? (currentTab.title || currentTab.url || 'Sans titre') : 'Aucune page';
  title.title = currentTab ? currentTab.url || '' : '';
  let hostText = '';
  try { hostText = currentTab ? new URL(currentTab.url).host : ''; } catch (e) { /* URL spéciale */ }
  $('#page-host').textContent = hostText;
  // Titre de la fenêtre panneau : « UATU · site suivi ».
  document.title = hostText ? 'UATU · ' + hostText.replace(/^www\./, '') : 'UATU';
  document.querySelector('.dot').classList.toggle('off', !currentTab || !/^https?:|^file:/.test(currentTab.url || ''));
  siteStale = true;
  // Le détail Exiftool reste ouvert : ouvrir un lien (carte, Aperi'Solve…) change l'onglet actif.
  if (currentView === 'site') loadSite();
  allImages = [];
  allDocs = [];
  allVideos = [];
  $('#images').textContent = '';
  renderDocs();
  $('#count').textContent = '';
  if (!currentTab || !/^https?:|^file:/.test(currentTab.url || '')) {
    $('#status').textContent = 'Aucune page web dans l\'onglet actif.';
    return;
  }
  $('#status').classList.remove('error');
  $('#status').textContent = 'Lecture de la page…';
  try {
    const results = await chrome.scripting.executeScript({ target: { tabId: currentTab.id, allFrames: true }, func: collectImages });
    const merged = new Map();
    const docs = new Map();
    for (const r of results) for (const d of ((r.result && r.result.docs) || [])) {
      if (!docs.has(d.url)) docs.set(d.url, { ...d, frameId: r.frameId });
      else if (!docs.get(d.url).text && d.text) docs.get(d.url).text = d.text;
    }
    allDocs = [...docs.values()].filter((d) => UATU_DOCMETA.typeOf(d.url));
    allVideos = buildVideos(results.flatMap((r) => ((r.result && r.result.videos) || []).map((v) => ({ ...v, frameId: r.frameId }))));
    for (const r of results) for (const i of ((r.result && r.result.images) || [])) {
      i.frameId = r.frameId;
      const p = merged.get(i.url);
      if (!p || i.w * i.h > p.w * p.h) merged.set(i.url, p && p.path && !i.path ? { ...i, path: p.path, frameId: p.frameId } : i);
    }
    allImages = [...merged.values()];
    $('#status').textContent = allImages.length || allDocs.length || allVideos.length ? '' : 'Aucune image trouvée.';
    render();
  } catch (e) {
    $('#status').textContent = 'Impossible de lire la page : ' + e.message + ' (autorise Uatu sur ce site dans Safari).';
    $('#status').classList.add('error');
  }
}

async function init() {
  try { panelWindowId = (await chrome.windows.getCurrent()).id; } catch (e) { /* inconnu */ }
  try {
    const last = await chrome.windows.getLastFocused();
    if (last && last.id !== panelWindowId) lastNormalWindowId = last.id;
  } catch (e) { /* inconnu */ }
  $('#btn-local').addEventListener('click', () => openViewer(null));
  // Toolbox de skg : les outils qui n'ont pas leur place dans l'extension.
  $('#btn-toolbox').addEventListener('click', () => openBeside('https://not-skg.fr/Toolbox/Toolbox'));
  $('#btn-back').addEventListener('click', closeViewer);
  $('#vbtn-back').addEventListener('click', closeVideo);
  for (const b of document.querySelectorAll('.subtabs button')) b.addEventListener('click', () => showTool(b.dataset.tool));
  for (const b of document.querySelectorAll('.tabs button')) b.addEventListener('click', () => {
    if (b.dataset.view === 'images' && currentView === 'images') closeViewer();
    showView(b.dataset.view);
  });
  const saved = await chrome.storage.local.get({ panelView: 'images' });
  showView(saved.panelView, true);
  $('#btn-refresh').addEventListener('click', () => refresh(true));
  const prefs = await chrome.storage.local.get({ showThumbs: true, showSmall: false });
  setOn('#show-thumbs', prefs.showThumbs);
  setOn('#show-small', prefs.showSmall);
  $('#show-small').addEventListener('click', () => { setOn('#show-small', !isOn('#show-small')); chrome.storage.local.set({ showSmall: isOn('#show-small') }); render(); });
  $('#show-thumbs').addEventListener('click', () => { setOn('#show-thumbs', !isOn('#show-thumbs')); chrome.storage.local.set({ showThumbs: isOn('#show-thumbs') }); render(); });
  $('#filter').addEventListener('input', render);
  for (const b of document.querySelectorAll('.kind-pills button')) b.addEventListener('click', () => { listKind = b.dataset.kind; render(); $('#view-images').scrollTop = 0; });
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement !== $('#filter') && currentView === 'images') { e.preventDefault(); $('#filter').focus(); }
    if (e.key === 'Escape' && document.activeElement === $('#filter')) { $('#filter').value = ''; render(); $('#filter').blur(); }
    else if (e.key === 'Escape') { if (!$('#detail').hidden) closeViewer(); else closeVideo(); }
  });

  // Le panneau suit l'onglet actif de la fenêtre Safari.
  chrome.tabs.onActivated.addListener((info) => {
    if (info.windowId === panelWindowId) return;
    lastNormalWindowId = info.windowId;
    if (currentTab && info.tabId === currentTab.id) return;
    scheduleRefresh();
  });
  chrome.tabs.onUpdated.addListener((tabId, change) => {
    if (!currentTab || tabId !== currentTab.id) return;
    if (change.status === 'complete') scheduleRefresh(true);
    else if (change.url) scheduleRefresh(false); // navigation sans rechargement (site en JS)
  });
  if (chrome.windows.onFocusChanged) {
    chrome.windows.onFocusChanged.addListener((wid) => {
      if (wid === panelWindowId || wid === chrome.windows.WINDOW_ID_NONE || wid === -1) return;
      if (wid !== lastNormalWindowId) { lastNormalWindowId = wid; scheduleRefresh(); }
    });
  }
  await refresh(true);
  const pending = (await chrome.storage.local.get(PANEL_KEY))[PANEL_KEY];
  if (pending) applyPanelRequest(pending);
}
init();
