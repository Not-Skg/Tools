// Uatu — fichiers proposés au téléchargement par la page (lien ou bouton), quel que soit leur type.
// Lecture du DOM seulement : aucune requête tant qu'on n'a pas cliqué.
/* global el, currentTab, flash, importFiles, UATU_DOCMETA */

// Exécuté DANS la page (toutes les frames) : doit rester autonome.
function collectDownloads() {
  const DOC = 'pdf|docx|docm|dotx|xlsx|xlsm|xltx|pptx|pptm|potx|ppsx|odt|ods|odp|odg|doc|xls|ppt|rtf|epub|mobi|djvu';
  const IMG = 'jpe?g|png|gif|webp|heic|heif|tiff?|avif|bmp|svg|psd|xcf|dng|cr2|nef|arw';
  const MEDIA = 'mp4|m4v|mov|3gp|3g2|webm|mkv|ogv|avi|mp3|wav|wave|ogg|oga|opus|m4a|aac|flac|aiff?|caf|amr|weba|mid|midi';
  const ARCH = 'zip|7z|rar|tar|gz|tgz|bz2|xz|zst|iso|dmg|img|dd|e01|vmdk|vdi|qcow2|ova|vhdx?|ad1';
  const DATA = 'csv|tsv|json|jsonl|geojson|xml|ya?ml|sql|db|sqlite3?|log|txt|md|ics|vcf|eml|msg|mbox|kml|kmz|gpx|shp|torrent|pcap|pcapng|cap|evtx|mem|dmp|raw|bin|dat|key|pem|asc|gpg|sig|crt';
  const PROG = 'exe|dll|msi|pkg|deb|rpm|apk|ipa|jar|elf|py|ipynb|sh|ps1|bat|vbs|rs|cpp|java|class|pyc|wasm|blend|stl|obj|ttf|otf';
  const FILE = new RegExp('\\.(' + [DOC, IMG, MEDIA, ARCH, DATA, PROG].join('|') + ')$', 'i');
  const dec = (s) => { try { return decodeURIComponent(s); } catch (e) { return s; } };
  const last = (p) => dec(p.split('/').filter(Boolean).pop() || '');
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const cssPath = (el) => { // même principe que collectImages
    const parts = [];
    for (let e = el; e && e.nodeType === 1 && e !== document.documentElement; e = e.parentElement) {
      if (e.id && /^[A-Za-z][\w-]*$/.test(e.id) && document.querySelectorAll('#' + e.id).length === 1) { parts.unshift('#' + e.id); break; }
      let i = 1;
      for (let s = e.previousElementSibling; s; s = s.previousElementSibling) if (s.localName === e.localName) i++;
      parts.unshift(e.localName + ':nth-of-type(' + i + ')');
    }
    return parts.join(' > ');
  };
  // Texte qui est à lui seul un nom de fichier : « meeting.png », « capture.pcap (2 Mo) ».
  const nameInText = (t) => { const m = /^([^\\/:*?"<>|]{1,120}\.\w{1,7})(?:\s*[([]?\s*[\d.,]+\s*(?:[kmg]?i?[bo]|octets|bytes)\s*[)\]]?)?$/i.exec(t); return m && FILE.test(m[1]) ? m[1].trim() : ''; };
  // Nom porté par un paramètre : ?file=a.zip, ?filename=…, response-content-disposition=attachment; filename="…".
  const nameInQuery = (u) => {
    for (const [k, v] of u.searchParams) {
      const m = /disposition/i.test(k) ? /filename\*?=(?:UTF-8'')?"?([^";]+)/i.exec(v) : /^(file|filename|file_name|name|path|download|attachment|document|doc|src|f)$/i.test(k) ? [0, v] : null;
      if (m && FILE.test(m[1])) return last(m[1]);
    }
    return '';
  };
  // Adresses qui finissent comme un fichier mais ouvrent une page : wiki, vue de code, flux.
  const isPage = (u) => /\/(wiki|blob|tree|blame|commits?|edit)\//i.test(u.pathname) || /\/(File|Fichier|Image|Datei|Archivo):/i.test(dec(u.pathname)) || /(^|[/_.-])(rss|atom|feed|sitemap)[\w-]*\.xml$/i.test(u.pathname);
  const WANTS = (u) => /^(1|true|yes|download|attachment)$/i.test(u.searchParams.get('dl') || u.searchParams.get('download') || u.searchParams.get('export') || '') || /\/\w*\d\w*\/download\/?$/i.test(u.pathname);

  const out = new Map();
  const seen = new Set();
  const put = (key, item, el) => {
    if (out.has(key)) { const p = out.get(key); if (item.text && !p.text) p.text = item.text; return; }
    if (out.size < 300) out.set(key, { ...item, path: cssPath(el) });
  };
  const consider = (raw, el, dl) => {
    let u; try { u = new URL(raw, document.baseURI); } catch (e) { return false; }
    const text = clean(el.textContent || el.value || el.title || el.getAttribute('aria-label')).slice(0, 120);
    if (dl === null && /^(blob|data):/.test(u.protocol)) return false;
    if (!/^(https?|file|blob|data):$/.test(u.protocol)) return false;
    const web = /^(https?|file):$/.test(u.protocol);
    const inPath = web && FILE.test(dec(u.pathname)) ? last(u.pathname) : '';
    const byName = inPath || (web ? nameInQuery(u) : '') || nameInText(text);
    if (dl === null) {
      if (web && isPage(u)) return false;
      // Même page (ancre) ou vignette d'une galerie : déjà dans « Images ».
      if (web && u.hash && u.href.split('#')[0] === location.href.split('#')[0]) return false;
      if (new RegExp('\\.(' + IMG + ')$', 'i').test(byName) && el.querySelector('img, picture') && !nameInText(text)) return false;
      if (!byName && !WANTS(u)) return false;
    }
    put(u.href, { url: u.href, name: clean(dl) || byName || text || (web ? last(u.pathname) : '') || 'fichier', text }, el);
    return true;
  };
  document.querySelectorAll('a[href], area[href]').forEach((a) => { if (consider(a.getAttribute('href'), a, a.hasAttribute('download') ? a.getAttribute('download') : null)) seen.add(a); });
  // Boutons : adresse dans un attribut data-*, dans onclick ou dans le formulaire ; à défaut, le bouton seul.
  document.querySelectorAll('button, input[type="button"], input[type="submit"], [role="button"], a:not([href]), a[href^="#"], a[href^="javascript:"], [data-href], [data-url], [data-file], [data-download], [data-download-url], [onclick]').forEach((b) => {
    if (seen.has(b)) return;
    const tries = ['data-href', 'data-url', 'data-file', 'data-download', 'data-download-url', 'data-src', 'formaction'].map((k) => b.getAttribute(k)).filter(Boolean);
    for (const m of (b.getAttribute('onclick') || '').matchAll(/(["'`])((?:(?!\1).){2,500})\1/g)) if (/[/.]/.test(m[2])) tries.push(m[2]);
    if (b.form && /^(submit|)$/.test(b.type || '') && (b.form.getAttribute('method') || 'get').toLowerCase() === 'get' && b.form.getAttribute('action')) tries.push(b.form.getAttribute('action'));
    for (const t of tries) if (consider(t, b, null)) return;
    const text = clean(b.textContent || b.value || b.title || b.getAttribute('aria-label')).slice(0, 120);
    const name = nameInText(text);
    if (name || (text.length < 60 && /^(t[ée]l[ée]charger|download)(\s|$)/i.test(text))) put('bouton:' + cssPath(b), { url: '', name: name || text, text }, b);
  });
  return [...out.values()];
}

const DL_IMAGE = /^(jpe?g|png|gif|webp|heic|heif|tiff?|avif|bmp)$/;
const DL_MEDIA = /^(mp4|m4v|mov|3gp|3g2|webm|mkv|ogv|avi|mp3|wav|wave|ogg|oga|opus|m4a|aac|flac|aiff?|caf|amr|weba)$/;

// Range chaque fichier trouvé dans une seule section : images avec les images, sons et vidéos avec les leurs (marqués « dl »),
// le reste avec les documents. base = { images, videos, docs } tels que lus dans la page ; rien n'y est modifié.
const downloadsKey = (results) => (results || []).flatMap((r) => ((r && r.result) || []).map((d) => r.frameId + ' ' + (d.url || d.path))).join('\n');
// Même fichier servi avec un autre jeton d'accès (CTFd, S3…) : une seule entrée. Le nom doit être dans le chemin :
// /download?token=a et /download?token=b, ou ?id=12 et ?id=13, peuvent être des fichiers différents.
const TOKEN_PARAM = /^(token|sig|signature|expires?|expiry|policy|key-pair-id|awsaccesskeyid|x-(amz|goog)-.+)$/i;
function fileKey(url) {
  let u; try { u = new URL(url); } catch (e) { return url; }
  if (!/^https?:$/.test(u.protocol) || !/\.\w{1,7}$/.test(u.pathname)) return url;
  for (const k of [...u.searchParams.keys()]) if (TOKEN_PARAM.test(k)) u.searchParams.delete(k);
  return u.href;
}
function mergeSameFile(list) {
  const out = new Map();
  for (const x of list) {
    const k = fileKey(x.url), p = out.get(k);
    if (!p) { out.set(k, x); continue; }
    const [a, b] = x.dl && !p.dl ? [x, p] : [p, x]; // on garde l'adresse proposée au téléchargement
    out.set(k, { ...b, ...a, w: Math.max(a.w || 0, b.w || 0), h: Math.max(a.h || 0, b.h || 0), kind: a.kind === 'lien' ? b.kind : a.kind, text: a.text || b.text, alt: a.alt !== undefined ? a.alt : b.alt });
  }
  return [...out.values()];
}
function placeDownloads(base, results) {
  const images = new Map(base.images.map((i) => [i.url, i]));
  const videos = base.videos.slice();
  const docs = new Map(base.docs.map((d) => [d.url, d]));
  for (const r of results || []) for (const d of (r && r.result) || []) {
    const ext = ((/\.(\w{1,7})$/.exec(d.name) || [])[1] || '').toLowerCase();
    if (DL_IMAGE.test(ext) && /^(https?|file|data):/.test(d.url)) {
      const i = images.get(d.url) || { url: d.url, w: 0, h: 0, kind: 'lien', path: d.path, frameId: r.frameId };
      images.set(d.url, { ...i, dl: true, dlName: d.name });
      continue;
    }
    // Un son ou une vidéo sans extension dans l'adresse n'a pas de fiche dans « Vidéo & audio » : il reste avec les fichiers.
    const v = DL_MEDIA.test(ext) ? videos.findIndex((x) => x.url === d.url) : -1;
    if (v >= 0) { videos[v] = { ...videos[v], dl: true }; continue; }
    const key = d.url || 'bouton:' + r.frameId + ':' + d.path;
    const prev = docs.get(key);
    if (prev) { if (!prev.text && d.text) docs.set(key, { ...prev, text: d.text }); continue; }
    const kind = d.url ? 'file' : 'button';
    const type = (d.url && UATU_DOCMETA.typeOf('file:///f.' + ext)) || { kind, ext, label: d.url ? 'Fichier' : 'Bouton de téléchargement' };
    docs.set(key, { ...d, url: d.url || key, frameId: r.frameId, type });
  }
  const first = (list) => [...list.filter((x) => x.dl), ...list.filter((x) => !x.dl)];
  return { images: first(mergeSameFile([...images.values()])), videos: first(mergeSameFile(videos)), docs: mergeSameFile([...docs.values()]) };
}
function downloadChip() {
  const c = el('span', 'chip accent', '⬇ à télécharger');
  c.title = 'La page propose ce fichier au téléchargement (lien ou bouton)';
  return c;
}

// Télécharge un fichier sur clic et le confie à la fiche qui convient (import.js décide d'après le contenu).
const DL_MAX = 60e6;
async function analyzeDownload(d, btn) {
  const label = btn.textContent;
  btn.disabled = true; btn.textContent = 'Téléchargement…';
  try {
    let blob = await fetchDownload(d.url).catch((e) => { if (e.final) throw e; return null; });
    // Dernier recours : fichier réservé aux connectés, relu depuis la page elle-même (même site seulement).
    if (!blob) blob = await fetchFromPage(d);
    await importFiles([new File([blob], d.name, { type: blob.type })]);
  } catch (e) {
    flash('Lecture impossible : ' + (e.name === 'AbortError' ? 'délai dépassé' : e.message) + '. Télécharge-le depuis la page, puis glisse-le ici.', true);
  } finally { btn.disabled = false; btn.textContent = label; }
}
function tooBig(n) { const e = new Error('fichier trop lourd (' + Math.round(n / 1e6) + ' Mo)'); e.final = true; return e; }
async function fetchDownload(url) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 60000);
  try {
    const res = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: ctl.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const len = +res.headers.get('content-length') || 0;
    if (len > DL_MAX) { ctl.abort(); throw tooBig(len); }
    if (/text\/html/i.test(res.headers.get('content-type') || '')) throw new Error('page web');
    return await res.blob();
  } finally { clearTimeout(timer); }
}
async function fetchFromPage(d) {
  const target = { tabId: currentTab.id };
  if (d.frameId) target.frameIds = [d.frameId];
  const res = await chrome.scripting.executeScript({ target, args: [d.url, DL_MAX], func: async (url, max) => {
    try {
      if (!url.startsWith('blob:') && new URL(url).origin !== location.origin) return { error: 'le site refuse l\'accès sans connexion' };
      const r = await fetch(url, { credentials: 'same-origin' });
      if (!r.ok) return { error: 'HTTP ' + r.status };
      if (/text\/html/i.test(r.headers.get('content-type') || '')) return { error: 'le lien renvoie une page web, pas un fichier' };
      const b = await r.blob();
      if (b.size > max) return { error: 'fichier trop lourd (' + Math.round(b.size / 1e6) + ' Mo)' };
      return { data: await new Promise((ok, ko) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = () => ko(f.error); f.readAsDataURL(b); }) };
    } catch (e) { return { error: e.message }; }
  } });
  const r = res && res[0] && res[0].result;
  if (!r || !r.data) throw new Error((r && r.error) || 'pas de réponse de la page');
  return (await fetch(r.data)).blob();
}
