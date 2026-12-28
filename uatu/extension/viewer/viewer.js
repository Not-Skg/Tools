// Visualiseur : charge l'image (URL, onglet, fichier local) et affiche ses métadonnées.
// Discrétion : au plus une requête GET par image, servie depuis le cache du navigateur
// quand c'est possible, sans cookies ni Referer depuis l'extension.
const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
const EMBED = params.get('embed') === '1';
if (EMBED) document.documentElement.classList.add('embed');
let targetWindow = null; // fenêtre Safari de l'onglet analysé, pour y ouvrir les liens

// Ouvre une URL dans la fenêtre Safari (et non dans le panneau quand on y est intégré).
// Règle de skg : un site externe s'ouvre toujours dans un nouvel onglet Safari, jamais dans le panneau.
async function openExternal(url) {
  if (targetWindow) return chrome.tabs.create({ url, windowId: targetWindow.windowId, index: targetWindow.index + 1, active: true });
  try {
    const wins = await chrome.windows.getAll({ windowTypes: ['normal'] });
    const w = wins.find((x) => x.focused) || wins[0];
    if (w) return chrome.tabs.create({ url, windowId: w.id, active: true });
  } catch (e) { /* windowTypes non géré */ }
  return chrome.tabs.create({ url, active: true });
}
document.addEventListener('click', (e) => {
  const a = e.target.closest && e.target.closest('a[target="_blank"]');
  if (!a || !/^https?:/i.test(a.href)) return;
  e.preventDefault();
  openExternal(a.href);
});
let current = null; // { name, bytes, src, headers, result }

// ---------- Chargement ----------

// Exécuté DANS la page d'origine : relit l'image depuis le cache de la page.
async function fetchInPage(src) {
  try {
    const r = await fetch(src, { cache: 'force-cache', credentials: 'same-origin' });
    if (!r.ok) return { error: 'HTTP ' + r.status };
    const buf = new Uint8Array(await r.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    const headers = {};
    r.headers.forEach((v, k) => { headers[k] = v; });
    return { b64: btoa(bin), headers };
  } catch (e) { return { error: e.message || String(e) }; }
}

function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function headersObj(r) { const h = {}; r.headers.forEach((v, k) => { h[k] = v; }); return h; }

async function loadFromSrc(src, tabId) {
  if (src.startsWith('data:')) {
    const r = await fetch(src);
    return { bytes: new Uint8Array(await r.arrayBuffer()), headers: null, via: 'data:' };
  }
  const errors = [];
  let pageOrigin = null;
  if (tabId) {
    try { pageOrigin = new URL((await chrome.tabs.get(tabId)).url).origin; } catch (e) { /* onglet fermé */ }
  }
  const sameOrigin = (() => { try { return pageOrigin && new URL(src).origin === pageOrigin; } catch (e) { return false; } })();
  // 1) Image de la même origine ou blob: → lue dans la page, depuis son cache.
  if (tabId && (sameOrigin || src.startsWith('blob:'))) {
    const res = await inTab(tabId, src);
    if (res && res.b64) return { bytes: b64ToBytes(res.b64), headers: res.headers, via: 'page' };
    errors.push('page : ' + (res && res.error));
  }
  // 2) Depuis l'extension, cache d'abord, sans cookies ni Referer.
  if (/^https?:/i.test(src)) {
    try {
      const r = await fetch(src, { cache: 'force-cache', credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (r.ok) return { bytes: new Uint8Array(await r.arrayBuffer()), headers: headersObj(r), via: 'extension' };
      errors.push('extension : HTTP ' + r.status);
    } catch (e) { errors.push('extension : ' + e.message); }
  }
  // 3) Dernier recours : dans la page avec ses cookies (image protégée).
  if (tabId && !sameOrigin && !src.startsWith('blob:')) {
    const res = await inTab(tabId, src);
    if (res && res.b64) return { bytes: b64ToBytes(res.b64), headers: res.headers, via: 'page' };
    errors.push('page : ' + (res && res.error));
  }
  throw new Error('Impossible de lire l\'image (' + errors.join(' ; ') + ').');
}

async function inTab(tabId, src) {
  try {
    const [r] = await chrome.scripting.executeScript({ target: { tabId }, func: fetchInPage, args: [src] });
    return r && r.result;
  } catch (e) { return { error: e.message }; }
}

// ---------- Affichage ----------

function fmtBytes(n) {
  if (n < 1024) return n + ' o';
  if (n < 1048576) return (n / 1024).toFixed(1) + ' Kio';
  return (n / 1048576).toFixed(2) + ' Mio';
}

function fmtValue(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return isNaN(v) ? String(v) : v.toISOString().replace('T', ' ').replace('.000Z', ' (UTC si pas de fuseau)');
  if (v instanceof Uint8Array || v instanceof ArrayBuffer) {
    const b = v instanceof ArrayBuffer ? new Uint8Array(v) : v;
    const hex = [...b.subarray(0, 48)].map((x) => x.toString(16).padStart(2, '0')).join(' ');
    return `[${b.length} octets] ${hex}${b.length > 48 ? ' …' : ''}`;
  }
  if (Array.isArray(v)) return v.map(fmtValue).join(', ');
  if (typeof v === 'object') return JSON.stringify(v, jsonReplacer);
  return String(v);
}

function jsonReplacer(k, v) {
  if (v instanceof Uint8Array) return { bytes: v.length };
  if (v && v.type === 'Buffer' && Array.isArray(v.data)) return { bytes: v.data.length };
  return v;
}

// kind : ce qui suit le nom du fichier dans la note (« Auteur de phare.jpg (Exif) »). Pas de « + » sur les lignes sans valeur à noter.
function fillTable(table, rows, kind) {
  table.textContent = '';
  for (const [k, v, cls] of rows) {
    const tr = document.createElement('tr');
    const th = document.createElement('th');
    th.textContent = k;
    const td = document.createElement('td');
    if (v instanceof Node) td.append(v); else td.textContent = fmtValue(v);
    if (cls) td.className = cls;
    const text = v instanceof Node || k === '—' || k === 'Nom' ? '' : fmtValue(v);
    const plus = text && current ? UATU_KEEP.button(k.replace(/^⚠︎ /, '') + ' de ' + (current.name || 'l\'image') + (kind ? ' (' + kind + ')' : ''), text) : null;
    if (plus) td.append(plus);
    tr.append(th, td);
    table.append(tr);
  }
}

function link(text, href) {
  const a = document.createElement('a');
  a.textContent = text;
  a.href = href;
  a.target = '_blank';
  a.rel = 'noreferrer noopener';
  return a;
}

async function sha256(bytes) {
  const d = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

function imageSize(url) {
  return new Promise((res) => {
    const i = new Image();
    i.onload = () => res([i.naturalWidth, i.naturalHeight]);
    i.onerror = () => res(null);
    i.src = url;
  });
}

function reverseMsg(src, engine) {
  const m = { type: 'uatu:reverse', src, engine };
  if (targetWindow) { m.windowId = targetWindow.windowId; m.tabIndex = targetWindow.index; }
  return m;
}

function renderReverse(src, bytes, type) {
  const box = $('#reverse');
  box.textContent = '';
  const note = $('#reverse-note');
  if (src && uatuIsSearchable(src)) {
    for (const e of UATU_ENGINES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = e.label;
      b.addEventListener('click', () => chrome.runtime.sendMessage(reverseMsg(src, e.id)));
      box.append(b);
    }
    const all = document.createElement('button');
    all.type = 'button';
    all.className = 'primary';
    all.textContent = 'RIS ALL';
    all.addEventListener('click', () => chrome.runtime.sendMessage(reverseMsg(src, 'all')));
    box.append(all);
    note.textContent = 'Les moteurs téléchargent eux-mêmes l\'image depuis son URL.';
    return;
  }
  // Fichier local, capture ou image blob:/data: (pas d'URL publique) : Uatu envoie lui-même le fichier à chaque moteur.
  const mk = (label, cls, fn, title) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; if (cls) b.className = cls; b.title = title || ''; b.addEventListener('click', fn); return b; };
  const run = (fn) => async () => { try { await fn(bytes, type); } catch (e) { note.textContent = 'Envoi impossible : ' + e.message + '. Copie l\'image et colle-la (⌘V) dans la page du moteur.'; } };
  box.append(
    mk('RIS GG Lens', '', run(uploadToLens), 'Envoie le fichier à Google Lens'),
    mk('RIS Yandex', '', run(uploadToYandex), 'Envoie le fichier à Yandex Images'),
    mk('RIS Bing', '', run(uploadToBing), 'Envoie le fichier à Bing Visual Search'),
    mk('RIS TinEye', '', run(uploadToTineye), 'Ouvre TinEye et y dépose le fichier'),
    mk('RIS ALL', 'primary', run(uploadToAll), 'Les 4 moteurs à la suite'),
    mk('Copier l\'image', 'ghost', run(copyImage), 'Copie l\'image dans le presse-papiers : à coller (⌘V) dans n\'importe quel moteur'));
  note.textContent = 'Pas d\'URL publique : Uatu envoie le fichier lui-même à chaque moteur (un onglet Safari par moteur). Si un moteur refuse, « Copier l\'image » puis ⌘V dans sa page.';
}

// Où dire ce que devient un envoi : dans le mode retouche s'il est ouvert, sinon dans la fiche.
const risNote = () => $(UATU_RETOUCH.isOpen() ? '#rt-note' : '#reverse-note');

// Image en JPEG (Bing l'exige, et c'est le plus sûr partout), réduite si elle est très grande.
async function asJpeg(bytes, type, maxSide) {
  const bmp = await createImageBitmap(new Blob([bytes], { type: type || 'image/jpeg' }));
  const sc = Math.min(1, (maxSide || 4000) / Math.max(bmp.width, bmp.height));
  if (sc === 1 && /jpe?g/.test(type || '')) return { bytes, type: 'image/jpeg' };
  const c = new OffscreenCanvas(Math.round(bmp.width * sc), Math.round(bmp.height * sc));
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
  return { bytes: new Uint8Array(await blob.arrayBuffer()), type: 'image/jpeg' };
}
const toB64 = (b) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };

// Ouvre la page du moteur dans un onglet Safari, puis y poste le fichier depuis la page elle-même
// (même origine que le moteur : c'est ce qui marche dans Safari, comme pour TinEye).
async function openTabReady(url) {
  const tab = await openExternal(url);
  if (!tab || tab.id == null) throw new Error('onglet introuvable');
  await new Promise((ok) => {
    const done = (id, info) => { if (id === tab.id && info.status === 'complete') { chrome.tabs.onUpdated.removeListener(done); ok(); } };
    chrome.tabs.onUpdated.addListener(done);
    setTimeout(() => { chrome.tabs.onUpdated.removeListener(done); ok(); }, 15000);
  });
  return tab;
}
async function postFromEngine(pageUrl, action, field, b64, asFile) {
  const tab = await openTabReady(pageUrl);
  const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, args: [action, field, b64, asFile], func: (action, field, b64, asFile) => {
    const form = document.createElement('form');
    form.method = 'POST'; form.enctype = 'multipart/form-data'; form.action = action; form.style.display = 'none';
    const input = document.createElement('input');
    input.name = field;
    if (asFile) {
      const bin = atob(b64); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      input.type = 'file';
      const dt = new DataTransfer(); dt.items.add(new File([u8], 'image.jpg', { type: 'image/jpeg' }));
      input.files = dt.files;
    } else { input.type = 'hidden'; input.value = b64; }
    form.append(input);
    document.body.append(form);
    HTMLFormElement.prototype.submit.call(form);
    return true;
  } });
  if (!res || !res.result) throw new Error('la page du moteur n\'a pas accepté l\'envoi');
}

// Google Lens : formulaire d'envoi posté depuis la page de Lens.
async function uploadToLens(bytes, type) {
  const note = risNote();
  const img = await asJpeg(bytes, type, 3000);
  note.textContent = 'Google Lens : envoi de l\'image…';
  await postFromEngine('https://lens.google.com/', 'https://lens.google.com/v3/upload', 'encoded_image', toB64(img.bytes), true);
  note.textContent = 'Image envoyée à Google Lens.';
}

// Yandex : API d'envoi (renvoie un identifiant cbir), puis page de résultats.
async function uploadToYandex(bytes, type) {
  const note = risNote();
  note.textContent = 'Envoi à Yandex…';
  const img = await asJpeg(bytes, type, 3000);
  const fd = new FormData();
  fd.append('upfile', new File([img.bytes], 'image.jpg', { type: 'image/jpeg' }));
  for (const host of ['yandex.com', 'yandex.ru']) {
    try {
      const r = await fetch(`https://${host}/images/touch/search?rpt=imageview&format=json&request=${encodeURIComponent('{"blocks":[{"block":"cbir-uploader__get-cbir-id"}]}')}`, { method: 'POST', body: fd, credentials: 'omit', referrerPolicy: 'no-referrer', headers: { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' } });
      if (!r.ok) continue;
      const p = (await r.json()).blocks[0].params;
      if (!p || !p.cbirId) continue;
      await openExternal(`https://${host}/images/search?cbir_id=${encodeURIComponent(p.cbirId)}&rpt=imageview&tabInt=1&url=${encodeURIComponent(p.originalImageUrl || '')}`);
      note.textContent = 'Résultats Yandex ouverts dans Safari.';
      return;
    } catch (e) { /* hôte suivant */ }
  }
  throw new Error('Yandex n\'a pas accepté l\'envoi (captcha ?)');
}

// Bing : formulaire « imageBin » (image en base64) posté depuis un onglet Safari.
async function uploadToBing(bytes, type) {
  const img = await asJpeg(bytes, type, 2000);
  risNote().textContent = 'Bing : envoi de l\'image…';
  await postFromEngine('https://www.bing.com/images/feed', 'https://www.bing.com/images/search?view=detailv2&iss=sbiupload&FORM=SBIHMP&sbifnm=image.jpg', 'imageBin', toB64(img.bytes), false);
  risNote().textContent = 'Image envoyée à Bing.';
}

// TinEye : ouvre la page d'accueil et y dépose le fichier dans le champ d'envoi.
async function uploadToTineye(bytes, type) {
  const img = await asJpeg(bytes, type, 4000);
  risNote().textContent = 'TinEye : dépôt de l\'image…';
  const tab = await openTabReady('https://tineye.com/');
  const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, args: [toB64(img.bytes)], func: async (b64) => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    let input = null;
    for (let i = 0; i < 40 && !input; i++) { input = document.querySelector('input#upload-box, input[type=file][name=image], input[type=file]'); if (!input) await wait(250); }
    if (!input) return false;
    const bin = atob(b64); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const dt = new DataTransfer(); dt.items.add(new File([u8], 'image.jpg', { type: 'image/jpeg' }));
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  } });
  if (!res || !res.result) throw new Error('TinEye a changé sa page d\'envoi');
  risNote().textContent = 'Image envoyée à TinEye.';
}

// Les 4 moteurs à la suite. Un refus n'arrête pas les autres : il est signalé à la fin.
async function uploadToAll(bytes, type) {
  const refused = [];
  for (const [label, f] of [['Google Lens', uploadToLens], ['Yandex', uploadToYandex], ['Bing', uploadToBing], ['TinEye', uploadToTineye]]) {
    try { await f(bytes, type); } catch (e) { refused.push(label); }
    await new Promise((r) => setTimeout(r, 400));
  }
  if (refused.length === 4) throw new Error('aucun moteur n\'a accepté l\'image');
  risNote().textContent = refused.length ? `Envoyée, sauf à ${refused.join(', ')} (refus).` : 'Envoyée aux 4 moteurs : un onglet Safari par moteur.';
}

// Presse-papiers (PNG, accepté partout) : pour coller dans un moteur à la main.
// Safari exige que l'écriture parte tout de suite du clic : on lui passe une promesse d'image.
function copyImage(bytes, type) {
  const png = (async () => {
    const bmp = await createImageBitmap(new Blob([bytes], { type: type || 'image/jpeg' }));
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    c.getContext('2d').drawImage(bmp, 0, 0);
    return c.convertToBlob({ type: 'image/png' });
  })();
  return navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]).then(() => { risNote().textContent = 'Image copiée : colle-la (⌘V) dans la page du moteur.'; });
}

function uploadToLensForm(bytes, type) {
  const form = document.createElement('form');
  form.method = 'POST';
  form.enctype = 'multipart/form-data';
  form.action = 'https://lens.google.com/v3/upload';
  form.target = '_blank';
  const input = document.createElement('input');
  input.type = 'file';
  input.name = 'encoded_image';
  const ext = (type.split('/')[1] || 'jpg').replace('jpeg', 'jpg').split(/[^a-z0-9]/)[0];
  const dt = new DataTransfer();
  dt.items.add(new File([bytes], 'image.' + ext, { type: type.startsWith('image/') ? type : 'image/jpeg' }));
  input.files = dt.files;
  form.append(input);
  form.style.display = 'none';
  document.body.append(form);
  form.submit();
  form.remove();
}

function renderGroups(result) {
  const groups = $('#groups');
  groups.textContent = '';
  const add = (name, rows) => {
    if (!rows.length) return;
    const d = document.createElement('details');
    d.className = 'group';
    d.open = true;
    const s = document.createElement('summary');
    s.textContent = `${name} (${rows.length})`;
    const t = document.createElement('table');
    t.className = 'kv';
    fillTable(t, rows, name.replace(/ \(.*$/, ''));
    d.append(s, t);
    groups.append(d);
  };
  const LABELS = { ifd0: 'IFD0 (image)', ifd1: 'IFD1 (miniature)', exif: 'EXIF', gps: 'GPS', interop: 'Interop', xmp: 'XMP', iptc: 'IPTC', icc: 'ICC (profil couleur)', jfif: 'JFIF', ihdr: 'PNG IHDR', makerNote: 'MakerNote (constructeur)' };
  for (const [seg, obj] of Object.entries(result.segments || {})) {
    if (!obj || typeof obj !== 'object') continue;
    add(LABELS[seg] || seg, Object.entries(obj).filter(([k]) => k !== 'thumbnail'));
  }
  const ex = result.extras;
  add('Commentaires intégrés', ex.comments.map((c, i) => ['COM #' + (i + 1), c]));
  add('Textes PNG', ex.pngText.map((t) => [`${t.key} (${t.chunk})`, t.value]));
  if (ex.trailing) add('Données après la fin de l\'image', [['Position', ex.trailing.offset], ['Taille', fmtBytes(ex.trailing.length)], ['Type détecté', ex.trailing.type], ['Début', ex.trailing.preview]]);
  result.xmpRaw.forEach((x, i) => {
    const pre = document.createElement('pre');
    pre.className = 'mono';
    pre.style.whiteSpace = 'pre-wrap';
    pre.textContent = x;
    add('XMP brut' + (result.xmpRaw.length > 1 ? ' #' + (i + 1) : ''), [['Paquet', pre]]);
  });
  applyFilter();
}

function applyFilter() {
  const q = $('#filter').value.trim().toLowerCase();
  for (const tr of document.querySelectorAll('#groups tr')) {
    tr.hidden = q && !tr.textContent.toLowerCase().includes(q);
  }
}

function exportJson(result) {
  return JSON.stringify({
    source: current.src || current.name, sha256: current.sha256, type: result.type, size: result.size,
    http: current.headers || undefined, gps: result.gps || undefined, flags: result.flags,
    segments: result.segments, extras: result.extras
  }, jsonReplacer, 2);
}

async function show(name, bytes, src, headers) {
  UATU_RETOUCH.forget();
  elaSource = null;
  $('#ela-canvas').hidden = true;
  $('#ela-status').textContent = '';
  $('#drop').hidden = true;
  $('#main').hidden = false;
  $('#error').hidden = true;
  const result = await UatuAnalysis.analyze(bytes);
  current = { name, bytes, src, headers, result, sha256: await sha256(bytes) };
  document.title = 'UATU · ' + (name || 'image');

  const blobUrl = URL.createObjectURL(new Blob([bytes], { type: result.type.startsWith('image/') ? result.type : 'application/octet-stream' }));
  $('#preview').src = blobUrl;
  const dims = await imageSize(blobUrl);
  $('#img-tools').hidden = !dims || !dims[0];
  $('#qr-codes').hidden = true;
  qrSay('');
  $('#rt-open span').textContent = 'Retoucher';

  const fileRows = [
    ['Nom', name || ''],
    ['Source', src ? link(src.length > 120 ? src.slice(0, 120) + '…' : src, src) : 'fichier local'],
    ['Type réel', result.type],
    ['Taille', `${fmtBytes(bytes.length)} (${bytes.length} octets)`],
    ['Dimensions', dims ? `${dims[0]} × ${dims[1]} px` : 'non affichable'],
    ['SHA-256', current.sha256]
  ];
  // Ni image ni nom d'image : pas de recherche inversée, d'ELA ni d'Aperi'Solve.
  const isImage = !!dims || result.type.startsWith('image/') || /\.(jpe?g|png|gif|webp|hei[cf]|avif|tiff?|bmp|dng|cr2|nef|arw|svg)$/i.test(name || '');
  $('#main').querySelector('.left').hidden = !isImage;
  document.documentElement.classList.toggle('not-image', !isImage);
  for (const f of result.flags) if (isImage || !/^Aucune métadonnée/.test(f)) fileRows.push(['⚠︎ Indice', f, 'flag']);
  fillTable($('#file-info'), fileRows);
  renderGif(result.type === 'image/gif' ? bytes : null, name);

  fillTable($('#highlights'), result.highlights.length ? result.highlights : [['—', 'Aucune donnée d\'appareil ou d\'auteur']], 'Exif');

  if (result.gps) {
    const { latitude: lat, longitude: lon } = result.gps;
    const g = (result.segments && result.segments.gps) || {};
    fillTable($('#gps'), [
      ['Latitude, longitude', `${lat.toFixed(6)}, ${lon.toFixed(6)}`],
      ['Altitude', g.GPSAltitude !== undefined ? g.GPSAltitude + ' m' : undefined],
      ['Direction', g.GPSImgDirection !== undefined ? g.GPSImgDirection + '°' : undefined],
      ['Horodatage GPS (UTC)', [g.GPSDateStamp, Array.isArray(g.GPSTimeStamp) ? g.GPSTimeStamp.join(':') : g.GPSTimeStamp].filter(Boolean).join(' ')]
    ].filter((r) => r[1]), 'Exif');
    const links = $('#gps-links');
    links.textContent = '';
    links.append(
      link('Google Maps', `https://www.google.com/maps?q=${lat},${lon}`),
      link('Street View', `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lon}`),
      link('OpenStreetMap', `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=18/${lat}/${lon}`),
      link('Apple Plans', `https://maps.apple.com/?ll=${lat},${lon}&q=Photo`),
      link('Bing Maps', `https://www.bing.com/maps?cp=${lat}~${lon}&lvl=18&style=h`),
      link('Yandex Maps', `https://yandex.com/maps/?pt=${lon},${lat}&z=18&l=map`)
    );
    $('#gps-block').hidden = false;
  } else {
    $('#gps-block').hidden = true;
  }

  if (headers && Object.keys(headers).length) {
    const keep = ['content-type', 'content-length', 'last-modified', 'date', 'etag', 'server', 'x-amz-meta-*', 'cache-control', 'age', 'via', 'x-cache', 'cf-cache-status'];
    const rows = Object.entries(headers).filter(([k]) => keep.some((p) => p.endsWith('*') ? k.startsWith(p.slice(0, -1)) : k === p) || k.startsWith('x-'));
    fillTable($('#http'), rows, 'HTTP');
    $('#http-block').hidden = !rows.length;
  } else {
    $('#http-block').hidden = true;
  }

  if (result.thumb) {
    $('#thumb').src = URL.createObjectURL(new Blob([result.thumb], { type: 'image/jpeg' }));
    $('#thumb-wrap').hidden = false;
  } else {
    $('#thumb-wrap').hidden = true;
  }

  renderSun(result);
  renderReverse(src, bytes, result.type);
  renderGroups(result);
  if (result.error) showError('Lecture partielle : ' + result.error);
}

function showError(msg) {
  $('#main').hidden = false;
  $('#error').hidden = false;
  $('#error').textContent = msg;
}

async function openFile(file, fromPanel) {
  // Dans le panneau, c'est lui qui choisit la fiche (popup/import.js) : son, vidéo et document n'ont rien à faire ici.
  if (EMBED && !fromPanel) { parent.postMessage({ type: 'uatu-viewer:files', files: [file] }, location.origin); return; }
  const bytes = new Uint8Array(await file.arrayBuffer());
  // Fichier local : on garde la date de modification du système de fichiers.
  await show(file.name, bytes, null, { 'fichier : modifié le': new Date(file.lastModified).toISOString() });
  $('#http-block').hidden = true;
}

// ---------- Mode retouche (retouch.js) ----------
async function openRetouch(bytes, type, name) {
  try { await UATU_RETOUCH.open(bytes, type, name); } catch (e) { showError('Retouche impossible sur ce format : ' + e.message); }
}
$('#rt-open').addEventListener('click', () => { if (current) openRetouch(current.bytes, current.result.type, current.name); });
document.addEventListener('uatu-retouch-close', () => { $('#rt-open span').textContent = UATU_RETOUCH.isEdited() ? 'Reprendre la retouche' : 'Retoucher'; });

// ---------- QR codes et codes-barres (codes.js) ----------
function qrSay(text, bad, offerRetouch) {
  $('#qr-note').textContent = text;
  $('#qr-note').classList.toggle('flag', !!bad);
  $('#qr-retouch').hidden = !offerRetouch;
  $('#qr-msg').hidden = !text;
}
async function readQr() {
  if (!current) return;
  const btn = $('#qr-read'), image = current;
  btn.disabled = true;
  $('#qr-codes').hidden = true;
  qrSay('Lecture…');
  try {
    const codes = await UATU_CODES.readFile(image.bytes, image.result.type);
    if (current !== image) return; // une autre image a été ouverte entre-temps
    UATU_CODES.show($('#qr-codes'), codes, qrSay, image.name);
    if (codes.length) qrSay(''); else qrSay('Aucun code lu. S\'il est petit, flou ou sombre, entoure-le en mode retouche.', false, true);
  } catch (e) { if (current === image) qrSay('Lecture impossible : ' + e.message, true); }
  finally { btn.disabled = false; }
}
$('#qr-read').addEventListener('click', readQr);
$('#qr-retouch').addEventListener('click', () => $('#rt-open').click());

// ---------- Soleil et ombres (SunCalc, ShadeMap) ----------
// Date EXIF « 2024:05:01 14:22:33 » ou ISO XMP « 2005-09-07T15:07:40-07:00 ».
function parseExifDate(v) {
  if (!v) return null;
  const m = String(v).match(/^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?\s*(Z|[+-]\d{2}:?\d{2})?/);
  if (!m) return null;
  const d = { y: +m[1], mo: +m[2], d: +m[3], h: +m[4], mi: +m[5], s: +(m[6] || 0), offsetMin: null };
  if (m[7]) d.offsetMin = m[7] === 'Z' ? 0 : (m[7][0] === '-' ? -1 : 1) * (parseInt(m[7].slice(1, 3), 10) * 60 + parseInt(m[7].slice(-2), 10));
  return d;
}
function parseOffset(v) {
  const m = String(v || '').match(/^([+-])(\d{2}):?(\d{2})$/);
  return m ? (m[1] === '-' ? -1 : 1) * (+m[2] * 60 + +m[3]) : null;
}
const p2 = (n) => String(n).padStart(2, '0');

let sunState = null;

function renderSun(result) {
  const seg = result.segments || {};
  const pick = (...keys) => { for (const k of keys) for (const g of Object.values(seg)) if (g && g[k]) return g[k]; return null; };
  const raw = pick('DateTimeOriginal', 'CreateDate', 'DateTimeDigitized', 'DateCreated');
  const d = parseExifDate(raw);
  // Section toujours affichée : sans date EXIF, on la saisit.
  $('#sun-block').hidden = false;
  $('#sun-date-wrap').hidden = !!d;
  if (!d) {
    sunState = { d: null, manualDate: true, gpsUtc: null, pos: result.gps ? { lat: result.gps.latitude, lon: result.gps.longitude } : null };
    $('#sun-when').textContent = '';
    $('#sun-place').hidden = !!sunState.pos;
    updateSunButtons();
    return;
  }
  // Décalage horaire : celui écrit dans la date, sinon OffsetTimeOriginal / OffsetTime.
  if (d.offsetMin === null) d.offsetMin = parseOffset(pick('OffsetTimeOriginal', 'OffsetTimeDigitized', 'OffsetTime'));
  // Heure UTC fournie par le GPS (la plus fiable quand elle existe).
  const g = seg.gps || {};
  let gpsUtc = null;
  const ds = g.GPSDateStamp && String(g.GPSDateStamp).match(/(\d{4})[:-](\d{2})[:-](\d{2})/);
  const ts = Array.isArray(g.GPSTimeStamp) ? g.GPSTimeStamp : null;
  if (ds && ts) gpsUtc = Date.UTC(+ds[1], +ds[2] - 1, +ds[3], ts[0], ts[1], Math.floor(ts[2] || 0));
  sunState = { d, gpsUtc, pos: result.gps ? { lat: result.gps.latitude, lon: result.gps.longitude } : null };
  $('#sun-when').textContent = `Photo prise le ${p2(d.d)}/${p2(d.mo)}/${d.y} à ${p2(d.h)}:${p2(d.mi)} (heure de l'appareil)` +
    (d.offsetMin !== null ? `, fuseau UTC${d.offsetMin >= 0 ? '+' : '−'}${p2(Math.floor(Math.abs(d.offsetMin) / 60))}:${p2(Math.abs(d.offsetMin) % 60)}` : '') + '.';
  $('#sun-place').hidden = !!sunState.pos;
  updateSunButtons();
}

function sunPosition() {
  if (!sunState) return null;
  if (sunState.pos) return sunState.pos;
  const text = $('#sun-input').value.trim();
  if (!text) return null;
  try {
    const found = self.UATU_GEO ? self.UATU_GEO.findAll(text, { strict: false }) : [];
    const hit = found.find((f) => isFinite(f.lat) && isFinite(f.lon));
    if (hit) return { lat: hit.lat, lon: hit.lon };
  } catch (e) { /* on tente le format simple */ }
  const m = text.match(/(-?\d+(?:\.\d+)?)\s*[,; ]\s*(-?\d+(?:\.\d+)?)/);
  return m && Math.abs(+m[1]) <= 90 && Math.abs(+m[2]) <= 180 ? { lat: +m[1], lon: +m[2] } : null;
}

// Instant UTC (ms) pour ShadeMap, et d'où vient l'heure.
function sunUtc(pos) {
  const d = sunState.d;
  if (sunState.gpsUtc) return { ms: sunState.gpsUtc, how: 'heure UTC du GPS' };
  const local = Date.UTC(d.y, d.mo - 1, d.d, d.h, d.mi, d.s);
  if (d.offsetMin !== null) return { ms: local - d.offsetMin * 60000, how: 'fuseau indiqué dans la photo' };
  const est = Math.round(pos.lon / 15) * 60;
  return { ms: local - est * 60000, how: `fuseau estimé d'après la longitude (UTC${est >= 0 ? '+' : '−'}${Math.abs(est / 60)}), vérifie l'heure dans ShadeMap` };
}

// Date seule obligatoire ; l'heure est souvent ce qu'on cherche (midi par défaut).
function readManualDate() {
  const m = $('#sun-date').value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const t = $('#sun-time').value.match(/^(\d{2}):(\d{2})/);
  return { y: +m[1], mo: +m[2], d: +m[3], h: t ? +t[1] : 12, mi: t ? +t[2] : 0, s: 0, offsetMin: null, noTime: !t };
}

function updateSunButtons() {
  if (!sunState) return;
  if (sunState.manualDate) sunState.d = readManualDate();
  const pos = sunPosition();
  const ready = !!(pos && sunState.d);
  $('#btn-suncalc').disabled = !ready;
  $('#btn-shademap').disabled = !ready;
  if (!sunState.pos) $('#sun-place-status').textContent = pos ? `Lieu reconnu : ${pos.lat.toFixed(5)}, ${pos.lon.toFixed(5)}` : 'Pas de GPS dans la photo : indique le lieu supposé pour vérifier les ombres.';
  $('#sun-note').textContent = ready
    ? (sunState.d.noTime ? 'Ouverture à midi (heure locale) : fais glisser le curseur horaire pour retrouver l\'heure. ' : 'Point de départ : ' + p2(sunState.d.h) + ':' + p2(sunState.d.mi) + ', ajuste le curseur si besoin. ') + 'ShadeMap : ' + sunUtc(pos).how + '.'
    : (!sunState.d ? 'Indique au moins la date pour activer les boutons.' : '');
}

function sunCalcUrl(pos) {
  const d = sunState.d;
  return `https://www.suncalc.org/#/${pos.lat.toFixed(5)},${pos.lon.toFixed(5)},17/${d.y}.${p2(d.mo)}.${p2(d.d)}/${p2(d.h)}:${p2(d.mi)}/1/3`;
}
function shadeMapUrl(pos) {
  return `https://shademap.app/@${pos.lat.toFixed(5)},${pos.lon.toFixed(5)},17z,${sunUtc(pos).ms}t,0b,0p,0m`;
}

$('#sun-input').addEventListener('input', updateSunButtons);
$('#sun-date').addEventListener('input', updateSunButtons);
$('#sun-time').addEventListener('input', updateSunButtons);
$('#btn-suncalc').addEventListener('click', () => { const p = sunPosition(); if (p && sunState.d) openExternal(sunCalcUrl(p)); });
$('#btn-shademap').addEventListener('click', () => { const p = sunPosition(); if (p && sunState.d) openExternal(shadeMapUrl(p)); });

// ---------- Retouche : ELA local ----------
// Recompresse l'image en JPEG (qualité q) et amplifie l'écart pixel par pixel. Tout reste local.
const ELA_MAX = 2000; // côté max, pour rester rapide sur les grosses photos
let elaSource = null; // ImageBitmap de l'image courante

async function runEla() {
  const st = $('#ela-status');
  if (!current) return;
  try {
    st.textContent = 'Calcul…';
    if (!elaSource) elaSource = await createImageBitmap(new Blob([current.bytes], { type: current.result.type }));
    const scale = Math.min(1, ELA_MAX / Math.max(elaSource.width, elaSource.height));
    const w = Math.round(elaSource.width * scale), h = Math.round(elaSource.height * scale);
    const a = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
    a.drawImage(elaSource, 0, 0, w, h);
    const orig = a.getImageData(0, 0, w, h);
    const q = Number($('#ela-q').value) / 100;
    const jpeg = await a.canvas.convertToBlob({ type: 'image/jpeg', quality: q });
    const re = await createImageBitmap(jpeg);
    const b = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
    b.drawImage(re, 0, 0);
    const rec = b.getImageData(0, 0, w, h);
    const amp = Number($('#ela-amp').value);
    const out = new ImageData(w, h);
    const o = out.data, x = orig.data, y = rec.data;
    let sum = 0;
    for (let i = 0; i < o.length; i += 4) {
      const r = Math.abs(x[i] - y[i]), g = Math.abs(x[i + 1] - y[i + 1]), bl = Math.abs(x[i + 2] - y[i + 2]);
      o[i] = Math.min(255, r * amp); o[i + 1] = Math.min(255, g * amp); o[i + 2] = Math.min(255, bl * amp); o[i + 3] = 255;
      sum += r + g + bl;
    }
    const c = $('#ela-canvas');
    c.width = w; c.height = h;
    c.getContext('2d').putImageData(out, 0, 0);
    c.hidden = false;
    const mean = sum / (w * h * 3);
    st.textContent = `Écart moyen : ${mean.toFixed(2)} (qualité ${Math.round(q * 100)}, intensité ×${amp}${scale < 1 ? ', image réduite à ' + w + '×' + h : ''}). Compare les zones de même texture : une zone nettement plus claire que ses voisines mérite un coup d'œil. Les bords nets et le texte ressortent toujours un peu.`;
  } catch (e) {
    st.textContent = 'ELA impossible sur ce format : ' + e.message;
  }
}

$('#ela-run').addEventListener('click', runEla);
$('#ela-q').addEventListener('change', () => { if (!$('#ela-canvas').hidden) runEla(); });
$('#ela-amp').addEventListener('change', () => { if (!$('#ela-canvas').hidden) runEla(); });

// Détecteurs d'image IA : pages d'envoi (ils ne prennent pas d'URL).
const AI_DETECTORS = [
  ['Hive', 'https://hivemoderation.com/ai-generated-content-detection'],
  ['AI or Not', 'https://www.aiornot.com/'],
  ['Sightengine', 'https://sightengine.com/detect-ai-generated-images'],
  ['FotoForensics', 'https://fotoforensics.com/'],
  ['Forensically', 'https://29a.ch/photo-forensics/']
];
for (const [label, url] of AI_DETECTORS) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = label;
  btn.title = label === 'FotoForensics' || label === 'Forensically' ? 'Analyse de retouche plus poussée (ELA, clones, bruit…) : ouvre le site' : 'Détection d\'image générée par IA : ouvre le site';
  btn.addEventListener('click', () => openExternal(url));
  $('#ai-links').append(btn);
}

// ---------- Aperi'Solve (stéganographie) ----------
// Envoi explicite du fichier à aperisolve.com (POST /upload, champ « image »), puis ouverture du résultat.
const APERI = 'https://www.aperisolve.com';

function aperiReset() {
  $('#aperi-confirm').hidden = true;
  $('#aperi-start').hidden = false;
}

async function aperiSend() {
  if (!current) return;
  const st = $('#aperi-status');
  st.classList.remove('error');
  st.textContent = 'Envoi en cours…';
  $('#aperi-send').disabled = true;
  try {
    const type = current.result.type.startsWith('image/') ? current.result.type : 'application/octet-stream';
    const fd = new FormData();
    fd.append('image', new File([current.bytes], current.name || 'image', { type }));
    const pass = $('#aperi-pass').value;
    if (pass) fd.append('password', pass);
    if ($('#aperi-deep').checked) fd.append('deep', 'true');
    const r = await fetch(APERI + '/upload', { method: 'POST', body: fd, credentials: 'omit', referrerPolicy: 'no-referrer' });
    let data = {};
    try { data = await r.json(); } catch (e) { /* réponse non JSON */ }
    if (r.status === 413) throw new Error('image trop lourde pour Aperi\'Solve (' + fmtBytes(current.bytes.length) + ').');
    if (r.status === 429) throw new Error('trop d\'envois, réessaie dans une minute.');
    if (!r.ok || !data.submission_hash) throw new Error(data.error || ('HTTP ' + r.status));
    const url = APERI + '/' + data.submission_hash;
    st.textContent = '';
    st.append('Envoyé. Résultats : ', (() => { const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.textContent = url.replace('https://www.', ''); return a; })());
    openExternal(url);
    aperiReset();
  } catch (e) {
    st.classList.add('error');
    st.textContent = 'Échec : ' + e.message + ' Tu peux aussi déposer l\'image sur aperisolve.com.';
  } finally {
    $('#aperi-send').disabled = false;
  }
}

$('#aperi-start').addEventListener('click', () => { $('#aperi-start').hidden = true; $('#aperi-confirm').hidden = false; $('#aperi-status').textContent = ''; });
$('#aperi-cancel').addEventListener('click', aperiReset);
$('#aperi-send').addEventListener('click', aperiSend);

// ---------- Événements ----------

$('#file').addEventListener('change', (e) => { if (e.target.files[0]) openFile(e.target.files[0]); });
$('#filter').addEventListener('input', applyFilter);
$('#copy-json').addEventListener('click', async () => { if (current) await navigator.clipboard.writeText(exportJson(current.result)); });
$('#dl-json').addEventListener('click', () => {
  if (!current) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([exportJson(current.result)], { type: 'application/json' }));
  a.download = (current.name || 'image').replace(/\.[^.]+$/, '') + '.uatu.json';
  a.click();
});
for (const ev of ['dragenter', 'dragover']) document.addEventListener(ev, (e) => { e.preventDefault(); $('#drop').classList.add('over'); });
document.addEventListener('dragleave', () => $('#drop').classList.remove('over'));
document.addEventListener('drop', (e) => {
  e.preventDefault();
  $('#drop').classList.remove('over');
  const f = e.dataTransfer.files[0];
  if (f) openFile(f);
});
document.addEventListener('paste', (e) => {
  const f = [...(e.clipboardData && e.clipboardData.files || [])][0];
  if (f) openFile(f);
});

(async function init() {
  const tabId = params.get('tab') ? Number(params.get('tab')) : null;
  if (tabId) { try { targetWindow = await chrome.tabs.get(tabId); } catch (e) { /* onglet fermé */ } }
  if (EMBED) {
    window.addEventListener('message', (e) => { if (e.origin === location.origin && e.source === parent && e.data && e.data.type === 'uatu-panel:file') openFile(e.data.file, true); });
    parent.postMessage({ type: 'uatu-viewer:ready' }, location.origin);
  }
  const src = params.get('src');
  if (!src) return;
  const name = params.get('name') || (() => { try { return decodeURIComponent(new URL(src).pathname.split('/').pop()) || src; } catch (e) { return 'image'; } })();
  try {
    const { bytes, headers } = await loadFromSrc(src, tabId);
    await show(name, bytes, src, headers);
    if (params.get('qr') === '1' && !$('#img-tools').hidden) await readQr();
    if (params.get('aperi') === '1') {
      $('#aperi-start').click();
      $('#aperi-title').scrollIntoView({ block: 'start' });
    }
  } catch (e) {
    $('#drop').hidden = false;
    showError(e.message + ' Tu peux télécharger l\'image et la glisser ici.');
    $('#main').querySelector('.left').hidden = true;
  }
})();


// ---------- GIF : toutes les images qui le composent ----------
// Comme la barre latérale d'Aperçu : chaque image recomposée, avec sa durée. Les images très brèves sont signalées.
const GIF_BRIEF_MS = 60;
let gifState = null;
function renderGif(bytes, name) {
  const block = $('#gif-block');
  const box = $('#gif-viewer');
  box.textContent = '';
  gifState = null;
  if (!bytes) { block.hidden = true; return; }
  let g;
  try { g = UATU_GIF.decode(bytes); } catch (e) { block.hidden = true; return; }
  if (g.frames.length < 2) { block.hidden = true; return; }
  if (g.width * g.height * 4 * g.frames.length > 600e6) { block.hidden = false; $('#gif-summary').textContent = g.frames.length + ' images : trop lourd pour être affiché ici.'; return; }
  block.hidden = false;
  const total = g.frames.reduce((n, f) => n + (f.delay || 100), 0);
  const brief = g.frames.filter((f) => f.delay <= GIF_BRIEF_MS);
  $('#gif-summary').textContent = `${g.frames.length} images, ${(total / 1000).toFixed(2).replace('.', ',')} s par boucle` + (g.loops === 0 ? ', en boucle' : g.loops ? `, ${g.loops} répétition(s)` : ', une seule lecture') + '.' + (brief.length ? ` ⚠︎ ${brief.length} image${brief.length > 1 ? 's' : ''} très brève${brief.length > 1 ? 's' : ''} (${GIF_BRIEF_MS} ms ou moins) : n° ${brief.slice(0, 12).map((f) => f.index + 1).join(', ')}${brief.length > 12 ? '…' : ''}.` : '') + (g.truncated ? ' Limité aux 3000 premières images.' : '');
  const base = (name || 'gif').replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[^\w.-]+/g, '_').slice(0, 60) || 'gif';
  const W = g.width, H = g.height;
  const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const btn = (label, title, fn, cls) => { const b = mk('button', cls || '', label); b.type = 'button'; b.title = title; b.addEventListener('click', fn); return b; };

  const wrap = mk('div', 'gv'); wrap.tabIndex = 0;
  const stage = mk('div', 'gv-stage');
  const cv = mk('canvas', 'gv-canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  const tag = mk('span', 'gv-tag');
  const prevB = btn('‹', 'Image précédente (←)', () => go(cur - 1), 'gv-nav gv-prev');
  const nextB = btn('›', 'Image suivante (→)', () => go(cur + 1), 'gv-nav gv-next');
  stage.append(cv, tag, prevB, nextB);
  const scrub = mk('input', 'gv-scrub'); scrub.type = 'range'; scrub.min = '0'; scrub.max = String(g.frames.length - 1); scrub.step = '1';
  const film = mk('div', 'gv-film');
  const thumbs = [];
  // Miniatures : dessinées une fois, en petit.
  const tw = 72, th = Math.max(16, Math.round(72 * H / W));
  const big = new OffscreenCanvas(W, H), bctx = big.getContext('2d');
  for (const f of g.frames) {
    const b = mk('button', 'gv-th' + (f.delay <= GIF_BRIEF_MS ? ' brief' : '')); b.type = 'button';
    b.title = `Image ${f.index + 1} · ${f.delay} ms` + (f.delay <= GIF_BRIEF_MS ? ' (très brève)' : '');
    const c = mk('canvas'); c.width = tw; c.height = th;
    bctx.putImageData(new ImageData(f.rgba, W, H), 0, 0);
    c.getContext('2d').drawImage(big, 0, 0, tw, th);
    b.append(c, mk('span', 'gv-n', String(f.index + 1)));
    b.addEventListener('click', () => go(f.index));
    film.append(b); thumbs.push(b);
  }
  const count = mk('span', 'gv-count');
  const note = mk('p', 'small muted');
  const frameBytes = async (i) => { bctx.putImageData(new ImageData(g.frames[i].rgba, W, H), 0, 0); return new Uint8Array(await (await big.convertToBlob({ type: 'image/png' })).arrayBuffer()); };
  const fname = (i) => `${base}_image${String(i + 1).padStart(3, '0')}_${g.frames[i].delay}ms.png`;
  const ris = async (fn) => { try { await fn(await frameBytes(cur), 'image/png'); } catch (e) { $('#reverse-note').textContent = 'Envoi impossible : ' + e.message + '.'; } };
  const bar = mk('div', 'gv-bar');
  bar.append(count,
    btn('RIS GG Lens', 'Recherche inversée de cette image (envoi du fichier)', () => ris(uploadToLens)),
    btn('RIS Yandex', 'Recherche inversée de cette image (envoi du fichier)', () => ris(uploadToYandex)),
    btn('RIS Bing', 'Recherche inversée de cette image (envoi du fichier)', () => ris(uploadToBing)),
    btn('RIS TinEye', 'Recherche inversée de cette image (envoi du fichier)', () => ris(uploadToTineye)),
    btn('Retoucher', 'Recadrer, éclaircir ou lire un QR code dans cette image du GIF', async () => openRetouch(await frameBytes(cur), 'image/png', fname(cur))),
    btn('↓ Image', 'Télécharger cette image (PNG)', async () => { UATU_ZIP.save(new Blob([await frameBytes(cur)], { type: 'image/png' }), fname(cur)); note.textContent = 'Enregistrée dans Téléchargements : ' + fname(cur); }),
    btn('Tout (.zip)', 'Toutes les images en PNG dans un zip, dans Téléchargements', async (e) => {
      const b = e.currentTarget; b.disabled = true;
      const files = []; for (let i = 0; i < g.frames.length; i++) files.push({ name: fname(i), data: await frameBytes(i) });
      UATU_ZIP.save(UATU_ZIP.make(files), base + '_images.zip'); b.disabled = false;
      note.textContent = files.length + ' images enregistrées dans Téléchargements (' + base + '_images.zip).';
    }));
  if (brief.length) bar.append(btn('Très brève suivante', 'Aller à la prochaine image très brève (B)', () => nextBrief()));
  note.textContent = '← → : image par image · B : prochaine image très brève. Un délai de 0 ou 10 ms est en général affiché environ 100 ms par les navigateurs : quasi invisible quand même.';
  wrap.append(stage, scrub, film, bar, note);
  box.append(wrap);

  let cur = 0;
  function go(i) {
    cur = Math.max(0, Math.min(g.frames.length - 1, i));
    const f = g.frames[cur];
    ctx.putImageData(new ImageData(f.rgba, W, H), 0, 0);
    tag.textContent = `${cur + 1}/${g.frames.length} · ${f.delay} ms`;
    tag.classList.toggle('brief', f.delay <= GIF_BRIEF_MS);
    scrub.value = String(cur);
    thumbs.forEach((b, k) => b.classList.toggle('cur', k === cur));
    film.scrollLeft = thumbs[cur].offsetLeft - film.clientWidth / 2 + thumbs[cur].clientWidth / 2;
    prevB.disabled = cur === 0; nextB.disabled = cur === g.frames.length - 1;
    count.textContent = `Image ${cur + 1} / ${g.frames.length}`;
  }
  function nextBrief() { const n = brief.find((f) => f.index > cur) || brief[0]; if (n) go(n.index); }
  scrub.addEventListener('input', () => go(+scrub.value));
  wrap.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(cur - (e.shiftKey ? 10 : 1)); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); go(cur + (e.shiftKey ? 10 : 1)); }
    else if (e.key === 'b' || e.key === 'B') { e.preventDefault(); nextBrief(); }
  });
  gifState = { g, go };
  go(brief.length ? brief[0].index : 0);
}
