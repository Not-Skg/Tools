// Popup : liste les images de l'onglet courant et propose métadonnées + recherche inversée.
const $ = (s) => document.querySelector(s);
let currentTab = null;
let allImages = [];
let allDocs = [];   // documents liés et fichiers à télécharger (popup/downloads.js)
let pageBase = { images: [], videos: [], docs: [] }; // ce que lit collectImages, avant d'y ranger les téléchargements
let foundKey = '';
let allVideos = [];
let imgMax = 12; // cartes d'images construites ; « Afficher les autres » les montre toutes

// ---------- Sections de « Cette page » : images, vidéo & audio, documents (le reste est dans site/analyze.html) ----------
const SECS_KEY = 'uatuPageOpen';
const secOpen = { images: true, videos: false, docs: false };
try { Object.assign(secOpen, JSON.parse(localStorage.getItem(SECS_KEY))); } catch (e) { /* première fois */ }
function openSec(kind, open = true) {
  secOpen[kind] = open;
  try { localStorage.setItem(SECS_KEY, JSON.stringify(secOpen)); } catch (e) { /* facultatif */ }
}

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
  // Vidéos et sons : balises <video> et <audio>, lecteurs intégrés, liens vers des fichiers, og:video, et la page elle-même.
  const videos = [];
  const abs = (u) => { try { return new URL(u, location.href).href; } catch (e) { return ''; } };
  document.querySelectorAll('video, audio').forEach((v) => {
    const srcs = [v.currentSrc, v.getAttribute('src'), ...[...v.querySelectorAll('source[src]')].map((s) => s.getAttribute('src'))].filter(Boolean).map(abs);
    const file = srcs.find((u) => /^https?:/.test(u)) || srcs[0] || '';
    videos.push({ url: file, kind: v.localName, poster: v.poster ? abs(v.getAttribute('poster')) : '', w: v.videoWidth || 0, h: v.videoHeight || 0, dur: isFinite(v.duration) ? v.duration : 0, path: cssPath(v) });
  });
  document.querySelectorAll('iframe[src], embed[src], iframe[data-src]').forEach((f) => {
    const u = abs(f.getAttribute('src') || f.getAttribute('data-src'));
    if (/youtube|youtu\.be|vimeo|dailymotion|dai\.ly|tiktok|twitter|x\.com|facebook\.com\/plugins\/video|instagram|twitch|rumble|streamable|ok\.ru|vk\.com/i.test(u)) videos.push({ url: u, kind: 'embed', path: cssPath(f) });
  });
  document.querySelectorAll('a[href]').forEach((a) => {
    if (/\.(mp4|m4v|mov|3gp|3g2|webm|mkv|ogv|avi|mp3|wav|wave|ogg|oga|opus|m4a|aac|flac|aiff?|caf|amr|weba)(\?|#|$)/i.test(a.getAttribute('href'))) videos.push({ url: a.href, kind: 'lien', text: (a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120), path: cssPath(a) });
  });
  document.querySelectorAll('meta[property="og:video"], meta[property="og:video:url"], meta[property="og:video:secure_url"], meta[property="og:audio"], meta[property="og:audio:url"], meta[name="twitter:player"], meta[name="twitter:player:stream"]').forEach((m) => { if (m.content) videos.push({ url: abs(m.content), kind: 'og' }); });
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
  const W = isLink ? 'Lien' : what === 'audio' ? 'Lecteur' : what === 'video' ? 'Vidéo' : 'Image', e = isLink || what === 'audio' ? '' : 'e';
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
  $('#detail-note').hidden = !src;
  if (src) UATU_KEEP.bind($('#detail-note'), imageKey(src), 'Carnet', 'Copie cette image dans la note ouverte, avec le lien de la page');
  $('#detail-note').onclick = () => toggleImage(src, { alt: shortUrl(src).fullName || shortUrl(src).name, tabId: tid });
  $('#detail-name').textContent = (extra && extra.name) || (src ? shortUrl(src).name : 'Fichier de ton Mac');
  $('#detail-frame').src = chrome.runtime.getURL('viewer/viewer.html') + '?' + q.toString();
  $('#detail').hidden = false;
  $('#list-wrap').hidden = true;
  // Ouvert depuis une fiche vidéo : on y revient en fermant Exiftool.
  if (typeof videoDetailOpen !== 'undefined' && videoDetailOpen) $('#vdetail').hidden = true;
  $('#mdetail').hidden = true; // fiche mail : on y revient aussi
  $('#view-images').classList.add('detail-open');
}

function closeViewer() {
  if ($('#detail').hidden) return;
  $('#detail').hidden = true;
  $('#detail-frame').src = 'about:blank';
  if (typeof videoDetailOpen !== 'undefined' && videoDetailOpen) { $('#vdetail').hidden = false; return; }
  if (mailShown()) { $('#mdetail').hidden = false; return; }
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

const imgRank = (i) => i.dl ? 0 : i.kind === 'icon' ? 2 : 1; // à télécharger d'abord, icônes du site en dernier
function render() {
  const showSmall = isOn('#show-small');
  const showThumbs = isOn('#show-thumbs');
  const q = $('#filter').value.trim().toLowerCase();
  const list = $('#images');
  list.textContent = '';
  const imgs = allImages
    .filter((i) => showSmall || i.dl || i.kind === 'og' || i.kind === 'lien' || i.kind === 'srcset' || (i.w === 0 && i.h === 0) || (i.w >= 50 && i.h >= 50))
    .filter((i) => !q || i.url.toLowerCase().includes(q) || i.kind.includes(q) || (i.dlName || '').toLowerCase().includes(q))
    .sort((a, b) => imgRank(a) - imgRank(b) || (b.w * b.h) - (a.w * a.h));
  const nDocs = renderDocs();
  const nVids = renderVideos(allVideos, q, showThumbs);
  // Le filtre ouvre les sections qui ont un résultat et cache les autres, sans changer le réglage enregistré.
  const counts = { images: imgs.length, videos: nVids, docs: nDocs };
  const all = { images: allImages.length, videos: allVideos.length, docs: allDocs.length + localDocs.length };
  $('#count').textContent = allImages.length || allDocs.length || allVideos.length ? String(q ? all.images + all.videos + all.docs : imgs.length + nVids + nDocs) : '';
  $('#count').title = imgs.length + ' image(s), ' + nVids + ' vidéo(s) ou son(s), ' + nDocs + ' document(s) ou fichier(s) à télécharger';
  const isOpen = {};
  for (const [k, n] of Object.entries(counts)) {
    const sec = $('#sec-' + k);
    $('#n-' + k).textContent = String(n);
    $('#n-' + k).classList.toggle('accent', n > 0);
    isOpen[k] = q ? n > 0 : secOpen[k];
    sec.hidden = !!q && !n;
    sec.classList.toggle('collapsed', !isOpen[k]);
    sec.querySelector('.sec-head').setAttribute('aria-expanded', String(isOpen[k]));
  }
  $('#videos-empty').textContent = nVids ? '' : all.videos ? 'Aucune vidéo ni aucun son ne correspond au filtre.' : 'Aucune vidéo ni aucun son dans cette page.';
  $('#docs-empty').textContent = nDocs ? '' : all.docs ? 'Aucun fichier ne correspond au filtre.' : 'Aucun document ni autre fichier à télécharger dans cette page.';
  $('#docs').hidden = !nDocs;
  // Section repliée : les premiers noms restent lisibles dans le titre.
  $('#docs-peek').textContent = isOpen.docs ? '' : [...document.querySelectorAll('#docs-list .doc-name')].slice(0, 5).map((n) => n.textContent).join(', ');
  $('#images-empty').textContent = imgs.length ? '' : !all.images ? 'Aucune image dans cette page.' : q ? 'Aucune image ne correspond au filtre.' : 'Seulement des icônes : active « Icônes » pour les voir.';
  paintJump(counts);
  $('#images-more').hidden = imgs.length <= imgMax;
  $('#images-more').textContent = 'Afficher les ' + (imgs.length - imgMax) + ' autres images';
  if (!isOpen.images) return; // section repliée : aucune vignette n'est demandée
  for (const img of imgs.slice(0, imgMax)) {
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
    if (img.dl && !/\.\w{2,5}$/.test(short.name)) short.name = short.fullName = img.dlName; // l'adresse ne montre pas le nom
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
    if (img.dl) chips.append(downloadChip());
    if (!img.dl || img.kind !== 'lien') chips.append(el('span', 'chip' + (img.kind === 'og' ? ' accent' : ''), KIND_LABELS[img.kind] || img.kind));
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
    const keep = UATU_KEEP.raw(imageKey(img.url), { cls: 'ghost show', word: 'Carnet', title: 'Copie l\'image dans la note ouverte, avec le lien de la page',
      add: () => noteImageFrom(img.url, { alt: img.alt || short.fullName || short.name, tabId: currentTab && currentTab.id }) });
    nameRow.append(name, show, keep);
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
// Documents ouverts depuis le Mac : dans la même liste que ceux de la page, lus tout de suite (aucune requête).
const localDocs = [];
const docType = (d) => d.type || UATU_DOCMETA.typeOf(d.url);
function addLocalDocs(files) { // [[fichier, résultat de sniffFile], …]
  for (const [f, t] of files) {
    const d = { url: URL.createObjectURL(f), local: true, name: f.name, type: t.doc, text: '', path: null };
    localDocs.unshift(d);
    if (UATU_DOCMETA.readable(t.doc.kind)) docOpen.add(d.url);
  }
  openSec('docs');
  $('#filter').value = '';
  render();
  $('#view-images').scrollTop = 0;
}
// Valeur suivie de son « + ».
function valueWithKeep(label, v) {
  const s = el('span', 'v', v), b = UATU_KEEP.button(label, v);
  if (b) s.append(b);
  return s;
}
async function readDoc(d, row) {
  const kind = docType(d).kind;
  if (row.busy) return;
  row.busy = true; row.btn.disabled = true; docsBusy++;
  docOpen.add(d.url);
  row.out.hidden = false;
  row.out.replaceChildren(el('p', 'doc-msg', 'Téléchargement…'));
  try {
    const fields = await fetchDocMeta(d, kind);
    if (!fields.length) row.out.replaceChildren(el('p', 'doc-msg', 'Aucune métadonnée dans ce fichier (nettoyé ?).'));
    else row.out.replaceChildren(...fields.map(([k, v]) => {
      const kv = el('div', 'kv' + (HOT_FIELD.test(k) ? ' hot' : ''));
      kv.append(el('span', 'k', k), valueWithKeep(k + ' de ' + (d.name || shortUrl(d.url).name), String(v)));
      return kv;
    }));
    row.btn.textContent = 'Masquer';
  } catch (e) {
    row.out.replaceChildren(el('p', 'doc-msg error', 'Lecture impossible : ' + (e.name === 'AbortError' ? 'délai dépassé' : e.message) + '.'));
    row.btn.textContent = 'Réessayer';
  } finally { row.busy = false; row.btn.disabled = false; docsBusy--; }
}
let docsBusy = 0; // lecture en cours : on ne redessine pas la liste sous les doigts
function renderDocs() {
  const box = $('#docs');
  const q = $('#filter').value.trim().toLowerCase();
  const docs = [...localDocs, ...allDocs].filter((d) => !q || (d.name || d.url).toLowerCase().includes(q) || d.text.toLowerCase().includes(q) || docType(d).ext.includes(q));
  const list = $('#docs-list');
  list.textContent = '';
  let pageHost = '';
  try { pageHost = new URL(currentTab.url).hostname.replace(/^www\./, ''); } catch (e) { /* rien */ }
  const rows = [];
  for (const d of docs) {
    const t = docType(d);
    const button = t.kind === 'button', web = /^https?:/.test(d.url);
    const short = d.local ? { name: d.name, host: '' } : d.name ? { name: d.name, host: web ? shortUrl(d.url).host : '' } : shortUrl(d.url);
    const li = el('li', 'doc');
    const line = el('div', 'doc-line');
    const ext = el('span', 'chip accent doc-ext', (t.ext || (button ? 'clic' : '?')).toUpperCase());
    ext.title = t.label;
    const name = el('span', 'name doc-name', short.fullName || short.name);
    name.title = d.local || button ? d.name : d.url + (d.text ? '\n« ' + d.text + ' »' : '') + '\n\nClic : copier l\'URL complète';
    if (d.local || button) name.style.cursor = 'default';
    else name.addEventListener('click', () => {
      navigator.clipboard.writeText(d.url);
      name.classList.add('copied');
      setTimeout(() => name.classList.remove('copied'), 1000);
    });
    const main = el('div', 'doc-main');
    main.append(name);
    const sub = [];
    if (d.text && d.text !== (short.fullName || short.name)) sub.push('« ' + d.text + ' »');
    if (short.host && short.host !== pageHost) sub.push(short.host);
    if (d.local) sub.push('fichier du Mac');
    if (button) sub.push('bouton : adresse connue seulement au clic');
    if (sub.length) main.append(el('div', 'doc-sub', sub.join(' · ')));
    const tools = el('div', 'doc-tools');
    const out = el('div', 'doc-out');
    out.hidden = true;
    const row = { btn: null, out, busy: false };
    if (d.mail) {
      const btn = el('button', 'primary mini', 'Fiche mail');
      btn.type = 'button';
      btn.title = 'Expéditeur, trajet, IP d\'origine, liens et pièces jointes';
      btn.addEventListener('click', () => openMail(d));
      tools.append(btn);
    } else if (UATU_DOCMETA.readable(t.kind)) {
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
    } else if (t.kind === 'file') {
      const btn = el('button', 'primary mini', 'Analyser');
      btn.type = 'button';
      btn.title = 'Télécharge ce fichier (sans cookies d\'abord) et ouvre la fiche qui convient : type réel, empreinte, métadonnées…';
      btn.addEventListener('click', () => analyzeDownload(d, btn));
      tools.append(btn);
    } else if (!button) {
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
    if (d.local) {
      const rm = el('button', 'ghost mini', 'Retirer');
      rm.type = 'button';
      rm.title = 'Retire ce fichier de la liste (il reste sur ton Mac)';
      rm.addEventListener('click', () => { localDocs.splice(localDocs.indexOf(d), 1); URL.revokeObjectURL(d.url); docMetaCache.delete(d.url); docOpen.delete(d.url); render(); });
      tools.append(rm);
    } else if (web) tools.append(open, wb, UATU_KEEP.button('Fichier ' + (short.fullName || short.name), d.url));
    line.append(ext, main, tools);
    li.append(line, out);
    list.append(li);
    // Déjà lu : on réaffiche sans nouvelle requête.
    if (row.btn && docOpen.has(d.url) && (d.local || docMetaCache.has(d.url))) readDoc(d, row);
  }
  const readAll = $('#docs-read-all');
  const unread = rows.filter(([d]) => !docMetaCache.has(d.url)).slice(0, 15);
  readAll.hidden = unread.length < 2;
  readAll.textContent = 'Tout lire (' + unread.length + ')';
  readAll.onclick = async (e) => {
    e.preventDefault(); e.stopPropagation();
    readAll.disabled = true; docsBusy++;
    // Un fichier après l'autre, espacés de 1,5 à 3 s, pour rester discret.
    for (const [i, [d, row]] of unread.entries()) {
      if (i) await new Promise((r) => setTimeout(r, 1500 + Math.random() * 1500));
      if (!row.out.isConnected) break;
      await readDoc(d, row);
    }
    readAll.disabled = false; docsBusy--;
    readAll.hidden = true;
  };
  return docs.length;
}

// Nom de fichier laissé par l'appareil ou l'application (non renommé).
const ORIGINAL_NAME = /^(IMG|DSC|DSCN|DSCF|PXL|P|DJI|GOPR|GH|MVIMG|VID|Screenshot|Capture|WhatsApp|Photo|image|signal|FB_IMG|received|Snapchat)[-_ ]?\d|^\d{8}[-_]\d{6}|^(IMG|PXL|VID)_\d{8}|^Screenshot|^Capture d.écran|^WhatsApp Image|^photo_\d{4}-\d{2}-\d{2}/i;

const KIND_LABELS = { img: 'image', srcset: 'haute déf.', og: 'aperçu de partage', css: 'fond CSS', poster: 'vidéo', icon: 'icône', lien: 'image liée', picture: 'picture', 'data-src': 'lazy', 'data-original': 'lazy', 'data-lazy-src': 'lazy', 'data-full': 'pleine taille' };

// Ouvre un onglet dans la fenêtre Safari analysée (pas dans le panneau), juste après l'onglet courant.
function openBeside(url) {
  const props = { url, active: true };
  if (currentTab) { props.windowId = currentTab.windowId; props.index = currentTab.index + 1; }
  chrome.tabs.create(props);
  if (currentTab) chrome.windows.update(currentTab.windowId, { focused: true });
}

// ---------- Onglets ----------
let currentView = 'images'; // 'images' (Cette page) ou 'tools' (Outils) ; la carte et le carnet sont des tiroirs (shell.js)
let siteStale = true;

// Accepte aussi les noms de volets d'avant : 'site', 'geo', 'user', 'decode', 'map', 'notes'.
function showView(view) {
  if (view === 'map' || view === 'geo') { openMap(); return; } // un lieu s'affiche sur la carte, sans quitter l'onglet
  if (view === 'notes') { openNotes(true); return; }
  currentView = lay.tab = READINGS.includes(view) || view === 'tools' ? 'tools' : 'images';
  lay.big = false; // carte agrandie : on revient au contenu demandé
  for (const b of document.querySelectorAll('.tabs button')) b.setAttribute('aria-selected', String(b.dataset.view === currentView));
  if (currentView === 'images') loadSite();
  layout(); saveLayout();
}

// ---------- Suite de « Cette page » : l'analyse (volet site/), dans une iframe haute comme son contenu ----------
let siteLinks = []; // sections de l'analyse : [{ id, label, n, hot }]
function siteSend(msg) { const w = $('#site-frame').contentWindow; if (w) w.postMessage(msg, location.origin); }

function loadSite() {
  if (!siteStale) return;
  const frame = $('#site-frame');
  siteLinks = [];
  if (!currentTab || !/^https?:|^file:/.test(currentTab.url || '')) { frame.hidden = true; return; }
  frame.hidden = false;
  frame.src = chrome.runtime.getURL('site/analyze.html') + '?tab=' + currentTab.id + '&embed=1';
  siteStale = false;
}

// Rangée de raccourcis : une pastille par section qui a du contenu.
function paintJump(counts) {
  const mine = [['images', 'Images'], ['videos', 'Vidéo & audio'], ['docs', 'Documents et autres']].filter(([k]) => counts[k]).map(([k, label]) => ({ label, n: counts[k], go: () => { openSec(k); render(); $('#sec-' + k).scrollIntoView({ block: 'start' }); } }));
  const theirs = siteLinks.filter((x) => x.n !== 0).map((x) => ({ ...x, go: () => siteSend({ type: 'uatu-site:open', id: x.id }) }));
  $('#jump').replaceChildren(...[...mine, ...theirs].map((x) => {
    const b = el('button', '', x.label);
    b.type = 'button';
    if (x.n != null) b.append(el('span', 'chip ' + (x.hot ? 'danger' : 'accent'), String(x.n)));
    b.addEventListener('click', x.go);
    return b;
  }));
}

window.addEventListener('message', (e) => {
  const frame = $('#site-frame');
  if (e.origin !== location.origin || !e.data || e.source !== frame.contentWindow) return;
  const d = e.data;
  if (d.type === 'uatu-site:height') frame.style.height = d.h + 'px';
  else if (d.type === 'uatu-site:status') { if (!/^(Analyse terminée|Lecture de la page)/.test(d.msg) || d.kind === 'error') flash(d.msg, d.kind === 'error'); }
  else if (d.type === 'uatu-site:summary') { siteLinks = d.links; render(); siteSend({ type: 'uatu-site:filter', q: $('#filter').value }); }
  else if (d.type === 'uatu-site:at') { const v = $('#view-images'); v.scrollTop += frame.getBoundingClientRect().top + d.top - v.getBoundingClientRect().top - $('.page-top').offsetHeight - 4; }
  else if (d.type === 'uatu-site:busy') { $('#page-shot').disabled = d.on; $('#page-shot').textContent = d.on ? 'Capture…' : 'Capture'; }
  else if (d.type === 'uatu-site:locate') { openMap(); loadTool('geo', String(d.q)); }
});

// ---------- Demandes d'affichage (menus contextuels) ----------
// Contrat avec background.js et site/background-site.js : storage.local['uatu-panel-request'] = { view, q?, src?, qr?, tabId?, ts }
// + message { type: 'uatu:panel-show', ... }. On efface la clé une fois prise en compte.
const PANEL_KEY = 'uatu-panel-request';
let lastRequestTs = 0;

function applyPanelRequest(req) {
  if (!req || !req.view) return;
  if (req.ts && (Date.now() - req.ts > 10000 || req.ts === lastRequestTs)) return;
  lastRequestTs = req.ts || Date.now();
  chrome.storage.local.remove(PANEL_KEY).catch(() => {});
  if (TOOL_PAGES[req.view]) { showView(req.view); loadTool(req.view, req.q || ''); }
  else if (req.view === 'site') { showView('images'); }
  else if (req.view === 'note') { if (req.src) noteImageFrom(req.src, req); else noteSelection(req); }
  else if (req.view === 'exif' && req.src) { openViewer(req.src, req.qr ? { qr: '1' } : null, req.tabId); }
  else if (req.view === 'images') { showView('images'); }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === 'uatu:panel-show') {
    // Le message porte le même ts que la clé : applyPanelRequest ignore un doublon. Accusé de réception pour le fond.
    applyPanelRequest(msg.ts ? msg : { ...msg, ts: Date.now() });
    sendResponse({ ok: true });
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

// Fichier apparu après coup (énoncé ouvert dans une fenêtre de la page, liste chargée en JS) : on relit le DOM
// toutes les 3 s tant que « Cette page » est affichée. Aucune requête ; les listes ne sont redessinées que si elles changent.
const listDownloads = (tabId) => chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: collectDownloads }).catch(() => []);
// Réunit ce que collectImages a lu dans toutes les frames.
function pageContent(results) {
  const merged = new Map();
  const docs = new Map();
  for (const r of results) for (const d of ((r.result && r.result.docs) || [])) {
    if (!docs.has(d.url)) docs.set(d.url, { ...d, frameId: r.frameId });
    else if (!docs.get(d.url).text && d.text) docs.get(d.url).text = d.text;
  }
  const videos = buildVideos(results.flatMap((r) => ((r.result && r.result.videos) || []).map((v) => ({ ...v, frameId: r.frameId }))));
  for (const r of results) for (const i of ((r.result && r.result.images) || [])) {
    i.frameId = r.frameId;
    const p = merged.get(i.url);
    if (!p || i.w * i.h > p.w * p.h) merged.set(i.url, p && p.path && !i.path ? { ...i, path: p.path, frameId: p.frameId } : i);
  }
  return { images: [...merged.values()], videos, docs: [...docs.values()].filter((d) => UATU_DOCMETA.typeOf(d.url)) };
}
const readPage = (tabId) => chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: collectImages });
function applyDownloads(found) {
  foundKey = downloadsKey(found);
  ({ images: allImages, videos: allVideos, docs: allDocs } = placeDownloads(pageBase, found));
}
let readSeq = 0;   // change à chaque lecture complète : une relecture partie avant est jetée
let pageRead = false;
async function watchDownloads() {
  if (!pageRead || docsBusy || document.hidden || currentView !== 'images' || !currentTab) return;
  const seq = readSeq;
  const found = await listDownloads(currentTab.id);
  if (seq !== readSeq || docsBusy || !found.length) return;
  if (downloadsKey(found) === foundKey) return;
  // La page a changé : tout est relu, sinon un lien disparu (énoncé fermé, jeton d'adresse renouvelé) resterait à côté du nouveau.
  const results = await readPage(currentTab.id).catch(() => null);
  if (!results || seq !== readSeq || docsBusy) return;
  pageBase = pageContent(results);
  applyDownloads(found);
  render();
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
  paintPageKeep();
  // Titre de la fenêtre panneau : « UATU · site suivi ».
  document.title = hostText ? 'UATU · ' + hostText.replace(/^www\./, '') : 'UATU';
  document.querySelector('.dot').classList.toggle('off', !currentTab || !/^https?:|^file:/.test(currentTab.url || ''));
  siteStale = true;
  // Le détail Exiftool reste ouvert : ouvrir un lien (carte, Aperi'Solve…) change l'onglet actif.
  if (currentView === 'images') loadSite();
  imgMax = 12;
  allImages = [];
  allDocs = [];
  allVideos = [];
  const seq = ++readSeq;
  pageRead = false;
  $('#images').textContent = '';
  render(); // garde à l'écran les fichiers ouverts depuis le Mac
  if (!currentTab || !/^https?:|^file:/.test(currentTab.url || '')) {
    $('#status').textContent = 'Aucune page web dans l\'onglet actif.';
    return;
  }
  $('#status').classList.remove('error');
  $('#status').textContent = 'Lecture de la page…';
  try {
    const [results, found] = await Promise.all([
      readPage(currentTab.id),
      listDownloads(currentTab.id)
    ]);
    if (seq !== readSeq) return; // une lecture plus récente a commencé
    pageBase = pageContent(results);
    applyDownloads(found);
    $('#status').textContent = '';
    pageRead = true;
    render();
  } catch (e) {
    $('#status').textContent = 'Impossible de lire la page : ' + e.message + ' (autorise Uatu sur ce site dans Safari).';
    $('#status').classList.add('error');
  }
}

async function init() {
  initShell();
  initTools();
  initMapView();
  initNotes();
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
  $('#mbtn-back').addEventListener('click', () => closeMail());
  // Fichier du Mac (popup/import.js choisit la fiche) : bouton, ou glisser-déposer dans l'un des deux onglets.
  $('#media-file').addEventListener('change', (e) => { const files = [...e.target.files]; e.target.value = ''; importFiles(files); });
  for (const v of ['#view-images', '#view-detail', '#view-tools']) {
    $(v).addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
    $(v).addEventListener('drop', (e) => { if (!e.dataTransfer.files.length) return; e.preventDefault(); importFiles([...e.dataTransfer.files]); });
  }
  for (const b of document.querySelectorAll('.tabs button')) b.addEventListener('click', () => {
    if (b.dataset.view === 'images' && currentView === 'images') closeViewer();
    showView(b.dataset.view);
  });
  currentView = lay.tab;
  for (const b of document.querySelectorAll('.tabs button')) b.setAttribute('aria-selected', String(b.dataset.view === currentView));
  showTool('');
  for (const h of document.querySelectorAll('.sec-head')) {
    const flip = () => { const k = h.parentElement.dataset.kind; openSec(k, h.parentElement.classList.contains('collapsed')); render(); };
    h.addEventListener('click', flip);
    h.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } });
  }
  $('#images-more').addEventListener('click', () => { imgMax = Infinity; render(); });
  $('#page-note').addEventListener('click', notePage);
  for (const [id, act] of [['#page-shot', 'btn-capture'], ['#page-md', 'btn-export-md'], ['#page-json', 'btn-export']]) $(id).addEventListener('click', () => siteSend({ type: 'uatu-site:click', id: act }));
  $('#btn-refresh').addEventListener('click', () => refresh(true));
  const prefs = await chrome.storage.local.get({ showThumbs: true, showSmall: false }).catch(() => ({ showThumbs: true, showSmall: false }));
  setOn('#show-thumbs', prefs.showThumbs);
  setOn('#show-small', prefs.showSmall);
  $('#show-small').addEventListener('click', () => { setOn('#show-small', !isOn('#show-small')); chrome.storage.local.set({ showSmall: isOn('#show-small') }); render(); });
  $('#show-thumbs').addEventListener('click', () => { setOn('#show-thumbs', !isOn('#show-thumbs')); chrome.storage.local.set({ showThumbs: isOn('#show-thumbs') }); render(); });
  $('#filter').addEventListener('input', () => { $('#view-images').scrollTop = 0; render(); siteSend({ type: 'uatu-site:filter', q: $('#filter').value }); });
  document.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    if (e.key === '/' && !typing) { e.preventDefault(); $(currentView === 'images' ? '#filter' : '#one').focus(); }
    if (e.key === 'Escape' && document.activeElement === $('#filter')) { $('#filter').value = ''; $('#filter').dispatchEvent(new Event('input')); $('#filter').blur(); }
    else if (e.key === 'Escape' && lay.big) $('#map-big').click();
    else if (e.key === 'Escape') { if (!$('#detail').hidden) closeViewer(); else if (videoDetailOpen) closeVideo(); else closeMail(); }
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
  setInterval(watchDownloads, 3000);
  const pending = (await chrome.storage.local.get(PANEL_KEY).catch(() => ({})))[PANEL_KEY];
  if (pending) applyPanelRequest(pending);
}
init();
