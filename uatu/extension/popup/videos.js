// Uatu — pastille « Vidéo & audio » du panneau : balises <video> et <audio>, fichiers du Mac, vidéos intégrées (YouTube, Vimeo…), liens vers des fichiers vidéo.
// Rien n'est téléchargé sans clic : métadonnées (lecture partielle), images clés (fichier entier, en local).
/* global $, el, currentTab, openViewer, openBeside, revealImage, flash, showView, loadTool, shortUrl, UATU_MP4 */

const VIDEO_FILE = /\.(mp4|m4v|mov|3gp|3g2|webm|mkv|ogv|avi)$/i;
const AUDIO_FILE = /\.(mp3|wav|wave|ogg|oga|opus|m4a|aac|flac|aiff?|caf|amr|weba)$/i;
const ISO_FILE = /\.(mp4|m4v|mov|3gp|3g2)$/i;      // lisibles par UATU_MP4
const FRAMEABLE = /\.(mp4|m4v|mov|webm|ogv)$/i;     // décodables par Safari pour les images clés

// Reconnaît la plateforme d'une URL de vidéo et en déduit la page publique, l'identifiant et les miniatures.
function videoPlatform(u) {
  let url; try { url = new URL(u); } catch (e) { return null; }
  const host = url.hostname.replace(/^(www|m|mobile|player)\./, '');
  const path = url.pathname;
  let m;
  if (/(^|\.)youtube(-nocookie)?\.com$/.test(host) || host === 'youtu.be') {
    const id = host === 'youtu.be' ? path.slice(1).split('/')[0]
      : (m = /^\/(?:embed|shorts|live|v)\/([\w-]{11})/.exec(path)) ? m[1] : url.searchParams.get('v');
    if (!/^[\w-]{11}$/.test(id || '')) return null;
    const t = (k) => `https://i.ytimg.com/vi/${id}/${k}.jpg`;
    // hq1/hq2/hq3 : images prises par YouTube vers 25 %, 50 % et 75 % de la vidéo.
    return { name: 'YouTube', id, page: 'https://www.youtube.com/watch?v=' + id, thumb: t('hqdefault'), keyframes: [[t('maxresdefault'), 'couverture HD'], [t('hq1'), '≈ 25 %'], [t('hq2'), '≈ 50 %'], [t('hq3'), '≈ 75 %']] };
  }
  if (host === 'vimeo.com' && (m = /^\/(?:video\/)?(\d{5,})/.exec(path))) return { name: 'Vimeo', id: m[1], page: 'https://vimeo.com/' + m[1], thumb: 'https://vumbnail.com/' + m[1] + '.jpg' };
  if ((host === 'dailymotion.com' && (m = /\/video\/([a-z0-9]+)/i.exec(path))) || (host === 'dai.ly' && (m = /^\/([a-z0-9]+)/i.exec(path)))) return { name: 'Dailymotion', id: m[1], page: 'https://www.dailymotion.com/video/' + m[1], thumb: 'https://www.dailymotion.com/thumbnail/video/' + m[1] };
  if (host === 'tiktok.com' && (m = /\/(?:video|embed(?:\/v2)?)\/(\d{15,})/.exec(path))) return { name: 'TikTok', id: m[1], page: 'https://www.tiktok.com/@/video/' + m[1] };
  if (/^(x|twitter)\.com$/.test(host) && (m = /\/status\/(\d+)/.exec(path))) return { name: 'X', id: m[1], page: 'https://x.com/i/status/' + m[1] };
  if (host === 'platform.twitter.com' && url.searchParams.get('id')) return { name: 'X', id: url.searchParams.get('id'), page: 'https://x.com/i/status/' + url.searchParams.get('id') };
  if (host === 'facebook.com' && /plugins\/video/.test(path) && url.searchParams.get('href')) return { name: 'Facebook', id: '', page: url.searchParams.get('href') };
  if (host === 'facebook.com' && (m = /\/(?:videos|reel|watch)\/?(\d+)?/.exec(path)) && (m[1] || url.searchParams.get('v'))) { const id = m[1] || url.searchParams.get('v'); return { name: 'Facebook', id, page: 'https://www.facebook.com/watch/?v=' + id }; }
  if (host === 'instagram.com' && (m = /^\/(?:p|reel|tv)\/([\w-]+)/.exec(path))) return { name: 'Instagram', id: m[1], page: 'https://www.instagram.com/p/' + m[1] + '/' };
  if (host === 'twitch.tv' && (m = /^\/videos\/(\d+)/.exec(path))) return { name: 'Twitch', id: m[1], page: 'https://www.twitch.tv/videos/' + m[1] };
  if (host === 'rumble.com' && (m = /^\/(?:embed\/)?(v[\w]+)/.exec(path))) return { name: 'Rumble', id: m[1], page: u };
  if (host === 'streamable.com' && (m = /^\/(?:e\/)?(\w+)$/.exec(path))) return { name: 'Streamable', id: m[1], page: 'https://streamable.com/' + m[1] };
  if (host === 'ok.ru' && (m = /\/video(?:embed)?\/(\d+)/.exec(path))) return { name: 'OK.ru', id: m[1], page: 'https://ok.ru/video/' + m[1] };
  if (host === 'vk.com' && /video/.test(path + url.search)) return { name: 'VK', id: '', page: u };
  return null;
}

// Regroupe ce que la page a renvoyé (toutes frames confondues) en une liste par vidéo.
function buildVideos(raw) {
  const out = new Map();
  for (const v of raw) {
    const plat = v.url && !v.url.startsWith('blob:') ? videoPlatform(v.url) : null;
    const isHttp = v.url && /^https?:/.test(v.url);
    const audio = v.kind === 'audio' || (isHttp && AUDIO_FILE.test(new URL(v.url).pathname));
    const isFile = isHttp && (audio || VIDEO_FILE.test(new URL(v.url).pathname));
    if (!plat && !isFile && v.kind !== 'video' && v.kind !== 'audio') continue;
    const key = plat ? plat.name + ':' + (plat.id || plat.page) : v.url || ('video:' + v.path);
    const prev = out.get(key);
    if (prev) { if (!prev.path && v.path) { prev.path = v.path; prev.frameId = v.frameId; } if (!prev.poster && v.poster) prev.poster = v.poster; if (!prev.dur && v.dur) prev.dur = v.dur; continue; }
    out.set(key, { ...v, plat, isFile, audio: audio && !plat });
  }
  return [...out.values()];
}

const videoMetaCache = new Map();
const videoOpen = new Map();   // url → 'meta' | 'frames'
const frameCache = new Map();

function fmtDur(s) { if (!s || !isFinite(s)) return ''; s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); }

function kvGrid(out, fields, gps, name) {
  out.replaceChildren(...fields.map(([k, v]) => {
    const kv = el('div', 'kv' + (/GPS|Fabricant|Modèle|Auteur|Date de prise/.test(k) ? ' hot' : ''));
    const val = valueWithKeep(k + ' de ' + name, v);
    if (k === 'GPS' && gps) {
      const b = el('button', 'ghost mini', 'Lieux');
      b.type = 'button';
      b.title = 'Montre ces coordonnées sur la carte';
      b.addEventListener('click', () => { showView('geo'); loadTool('geo', gps.lat.toFixed(6) + ', ' + gps.lon.toFixed(6)); });
      val.append(' ', b);
    }
    kv.append(el('span', 'k', k), val);
    return kv;
  }));
}

async function readVideoMeta(v, row) {
  if (row.busy) return;
  row.busy = true;
  videoOpen.set(v.url, 'meta');
  row.out.hidden = false;
  row.out.className = 'doc-out';
  row.out.replaceChildren(el('p', 'doc-msg', 'Lecture de l\'en-tête de la vidéo…'));
  try {
    let r = videoMetaCache.get(v.url);
    if (!r) {
      const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 45000);
      try { r = await UATU_MP4.read(v.url, ctl.signal); } finally { clearTimeout(timer); }
      videoMetaCache.set(v.url, r);
    }
    kvGrid(row.out, r.fields, r.gps, vLabel(v));
  } catch (e) {
    row.out.replaceChildren(el('p', 'doc-msg error', 'Lecture impossible : ' + (e.name === 'AbortError' ? 'délai dépassé' : e.message) + '.'));
  } finally { row.busy = false; }
}

// Images clés d'un fichier vidéo : téléchargé une fois (gardé en mémoire), décodé ici. Fréquence au choix.
const FRAME_MAX_BYTES = 150e6;
const FRAME_MAX_COUNT = 300;
// Fréquence en images par seconde (décimales acceptées) + plage début / fin facultative.
let frameOpts = { fps: '1', start: '', end: '' };
const durCache = new Map();
const fpsCache = new Map();  // images/s natives de la vidéo, si on a pu les lire
// Crans du curseur : serrés en bas (une image toutes les 10 s) et jusqu'à 60 i/s.
const FPS_STEPS = [0.1, 0.2, 0.25, 0.5, 1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 24, 25, 30, 50, 60];
const fpsText = (f) => f < 1 ? '1 image / ' + String(Math.round(1 / f * 10) / 10).replace('.', ',') + ' s' : String(f).replace('.', ',') + ' image' + (f > 1 ? 's' : '') + ' / s';

const blobCache = new Map();
async function videoBlob(url, onProgress) {
  if (blobCache.has(url)) return blobCache.get(url);
  const res = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const len = +res.headers.get('content-length') || 0;
  if (len > FRAME_MAX_BYTES) { res.body.cancel(); throw new Error('fichier trop lourd (' + Math.round(len / 1e6) + ' Mo, 150 Mo au plus)'); }
  const reader = res.body.getReader(); const parts = []; let n = 0;
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    parts.push(value); n += value.length;
    if (n > FRAME_MAX_BYTES) { reader.cancel(); throw new Error('fichier trop lourd (150 Mo au plus)'); }
    onProgress('téléchargement ' + (len ? Math.round(n / len * 100) + ' %' : Math.round(n / 1048576) + ' Mo'));
  }
  const blob = new Blob(parts, { type: res.headers.get('content-type') || 'video/mp4' });
  blobCache.set(url, blob);
  if (ISO_FILE.test(new URL(url).pathname)) { const f = UATU_MP4.fpsOf(new Uint8Array(await blob.arrayBuffer())); if (f) fpsCache.set(url, f); }
  return blob;
}
// « 83 », « 83,5 », « 1:23 », « 1:23.5 » → secondes
function parseTime(v) {
  v = String(v || '').trim().replace(',', '.');
  if (!v) return null;
  const parts = v.split(':').map(Number);
  if (parts.some((x) => !isFinite(x) || x < 0)) return NaN;
  return parts.reduce((acc, x) => acc * 60 + x, 0);
}
const parseFps = (v) => { const n = parseFloat(String(v || '').replace(',', '.')); return isFinite(n) && n > 0 ? Math.min(n, 60) : NaN; };
function framePlan(dur, o, native) {
  let fps = parseFps(o.fps);
  if (native && fps > native) fps = native;
  if (isNaN(fps)) return { error: 'fréquence invalide' };
  let start = parseTime(o.start), end = parseTime(o.end);
  if (Number.isNaN(start) || Number.isNaN(end)) return { error: 'temps invalide (ex. 12, 1:05 ou 1:05,5)' };
  start = start == null ? 0 : start;
  end = end == null ? (dur || Infinity) : end;
  if (dur) { start = Math.min(start, dur); end = Math.min(end, dur); }
  if (end <= start) return { error: 'la fin doit être après le début' };
  const step = 1 / fps;
  const total = isFinite(end) ? Math.floor((end - start) / step + 1e-6) + (start + Math.floor((end - start) / step + 1e-6) * step < end ? 1 : 0) : null;
  return { fps, step, start, end, total, count: total == null ? null : Math.min(total, FRAME_MAX_COUNT), native: native && parseFps(o.fps) > native ? native : 0 };
}
function frameTimes(dur, o, native) {
  const p = framePlan(dur, o, native);
  if (p.error) throw new Error(p.error);
  const out = [];
  for (let i = 0; out.length < FRAME_MAX_COUNT; i++) {
    const t = p.start + i * p.step;
    if (t >= p.end || t >= dur) break;
    out.push(t);
  }
  return { times: out, capped: p.total > FRAME_MAX_COUNT, total: p.total, fps: p.fps };
}
async function extractFrames(url, opts, onProgress) {
  const blobUrl = URL.createObjectURL(await videoBlob(url, onProgress));
  try {
    const video = document.createElement('video');
    video.muted = true; video.preload = 'auto'; video.src = blobUrl;
    await new Promise((ok, ko) => { video.onloadedmetadata = ok; video.onerror = () => ko(new Error('format non décodable ici')); });
    const dur = video.duration;
    if (!isFinite(dur) || dur <= 0) throw new Error('durée inconnue');
    durCache.set(url, dur);
    const plan = frameTimes(dur, opts, fpsCache.get(url));
    const times = plan.times;
    const prec = plan.fps > 2 ? 2 : plan.fps > 1 || dur < 60 ? 1 : 0;
    const frames = [];
    const cv = document.createElement('canvas');
    // Petite image de comparaison pour « ignorer les images presque identiques ».
    const tiny = document.createElement('canvas'); tiny.width = 32; tiny.height = 18;
    const tctx = tiny.getContext('2d', { willReadFrequently: true });
    let prev = null, skipped = 0;
    const painted = () => new Promise((ok) => {
      // Attendre que l'image soit vraiment affichée (sinon Safari peut rendre une image noire au début).
      const done = () => ok();
      if (video.requestVideoFrameCallback) { video.requestVideoFrameCallback(done); setTimeout(done, 120); } else setTimeout(done, 40);
    });
    for (const [i, t] of times.entries()) {
      onProgress('image ' + (i + 1) + '/' + times.length);
      const seekTo = Math.min(t + 0.001, dur - 0.01);
      await new Promise((ok) => { video.onseeked = ok; video.currentTime = seekTo; });
      await painted();
      if (opts.dedupe) {
        tctx.drawImage(video, 0, 0, 32, 18);
        const px = tctx.getImageData(0, 0, 32, 18).data;
        if (prev) {
          let d = 0; for (let k = 0; k < px.length; k += 4) d += Math.abs(px[k] - prev[k]) + Math.abs(px[k + 1] - prev[k + 1]) + Math.abs(px[k + 2] - prev[k + 2]);
          if (d / (32 * 18 * 3) < 4) { skipped++; continue; }
        }
        prev = px;
      }
      const scale = Math.min(1, (times.length > 60 ? 960 : 1280) / video.videoWidth);
      cv.width = Math.round(video.videoWidth * scale); cv.height = Math.round(video.videoHeight * scale);
      cv.getContext('2d').drawImage(video, 0, 0, cv.width, cv.height);
      const label = dur < 60 ? t.toFixed(prec).replace('.', ',') + ' s' : fmtDur(Math.floor(t)) + (prec ? ',' + String(Math.floor((t % 1) * 10 ** prec)).padStart(prec, '0') : '');
      frames.push([cv.toDataURL('image/jpeg', times.length > 60 ? 0.8 : 0.9), label, t]);
    }
    if (skipped) frames.skipped = skipped;
    return { frames, capped: plan.capped, total: plan.total, skipped };
  } finally { URL.revokeObjectURL(blobUrl); }
}

// --- Téléchargement des images clés (enregistrées directement dans Téléchargements) ---
const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
// Zip sans compression (les JPEG sont déjà compressés).
function makeZip(files) {
  const enc = new TextEncoder(); const chunks = []; const central = []; let off = 0;
  const now = new Date();
  const dosT = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const dosD = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const { name, data } of files) {
    const nm = enc.encode(name); const crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
    lh.setUint16(10, dosT, true); lh.setUint16(12, dosD, true); lh.setUint32(14, crc, true);
    lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, nm.length, true);
    chunks.push(new Uint8Array(lh.buffer), nm, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
    ch.setUint16(12, dosT, true); ch.setUint16(14, dosD, true); ch.setUint32(16, crc, true);
    ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, nm.length, true); ch.setUint32(42, off, true);
    central.push(new Uint8Array(ch.buffer), nm);
    off += 30 + nm.length + data.length;
  }
  const cSize = central.reduce((n, c) => n + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cSize, true); end.setUint32(16, off, true);
  return new Blob([...chunks, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
}
function saveBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.hidden = true;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
const safeName = (s) => String(s).replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'video';
// 12,5 s → « 00m12s500 » ; 1 h 02 min → « 1h02m00s000 »
function stamp(t) {
  const ms = Math.round(t * 1000); const h = Math.floor(ms / 3600000), m = Math.floor(ms % 3600000 / 60000), sec = Math.floor(ms % 60000 / 1000), r = ms % 1000;
  return (h ? h + 'h' : '') + String(m).padStart(2, '0') + 'm' + String(sec).padStart(2, '0') + 's' + String(r).padStart(3, '0');
}
async function frameBytes(src) {
  const res = await fetch(src, src.startsWith('data:') ? {} : { credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return new Uint8Array(await res.arrayBuffer());
}
const frameFile = (base, label, t, i) => base + '_' + (t !== undefined ? stamp(t) : String(i + 1).padStart(2, '0') + '_' + safeName(label)) + '.jpg';

// Visionneuse image par image : grande image, bande défilante, ← → pour avancer, Espace pour garder.
function frameStrip(row, frames, baseName, isRemote, controls, note) {
  const base = safeName(baseName);
  let cur = 0;
  const kept = new Set();
  const wrap = el('div', 'fv');
  wrap.tabIndex = 0;
  const stage = el('div', 'fv-stage');
  const big = el('img', 'fv-img'); big.alt = ''; big.referrerPolicy = 'no-referrer';
  big.title = 'Clic : ouvrir dans Exiftool (recherche inversée, ELA…)';
  const tlabel = el('span', 'fv-time');
  const keptBadge = el('span', 'fv-kept', '★ gardée');
  const prevB = el('button', 'fv-nav fv-prev', '‹'); prevB.type = 'button'; prevB.title = 'Image précédente (←)';
  const nextB = el('button', 'fv-nav fv-next', '›'); nextB.type = 'button'; nextB.title = 'Image suivante (→)';
  stage.append(big, tlabel, keptBadge, prevB, nextB);
  const scrub = el('input', 'fv-scrub'); scrub.type = 'range'; scrub.min = '0'; scrub.max = String(Math.max(0, frames.length - 1)); scrub.step = '1';
  scrub.title = 'Glisse pour parcourir les images';
  const film = el('div', 'fv-film');
  const thumbs = frames.map(([src, label], i) => {
    const b = el('button', 'fv-th'); b.type = 'button'; b.title = label;
    const im = el('img'); im.src = src; im.alt = ''; im.loading = 'lazy'; im.referrerPolicy = 'no-referrer';
    b.append(im); b.addEventListener('click', () => go(i));
    film.append(b); return b;
  });
  const count = el('span', 'fv-count');
  const keepB = miniBtn('☆ Garder', 'Marquer cette image (Espace)', () => toggleKeep(), 'ghost');
  const exifB = miniBtn('Exiftool', 'Ouvrir cette image dans Exiftool (Entrée)', () => openCur(), 'primary');
  const dlB = miniBtn('↓ Image', 'Télécharger cette image', () => saveOne(cur));
  const zipB = miniBtn('', '', () => saveZip());
  const bar = el('div', 'fv-bar');
  bar.append(count, keepB, exifB, dlB, zipB);
  wrap.append(stage, scrub, film, bar);

  function openCur() { const [src, label, t] = frames[cur]; openViewer(src, { name: baseName + (t !== undefined ? ' @ ' + label : ' · ' + label) }); }
  function refreshBar() {
    count.textContent = (cur + 1) + ' / ' + frames.length + (kept.size ? ' · ' + kept.size + ' gardée' + (kept.size > 1 ? 's' : '') : '');
    keepB.textContent = kept.has(cur) ? '★ Gardée' : '☆ Garder';
    keepB.classList.toggle('on', kept.has(cur));
    zipB.textContent = kept.size === 1 ? 'Télécharger la gardée (.zip)' : kept.size ? 'Télécharger les ' + kept.size + ' gardées (.zip)' : 'Tout télécharger (.zip)';
    zipB.title = (kept.size ? 'Les images marquées' : 'Les ' + frames.length + ' images') + ', dans un zip enregistré dans Téléchargements (horodatage dans chaque nom).';
  }
  function go(i, fromScrub) {
    cur = Math.max(0, Math.min(frames.length - 1, i));
    const [src, label] = frames[cur];
    big.src = src; tlabel.textContent = label;
    keptBadge.hidden = !kept.has(cur);
    if (!fromScrub) scrub.value = String(cur);
    thumbs.forEach((b, k) => b.classList.toggle('cur', k === cur));
    const th = thumbs[cur];
    film.scrollLeft = th.offsetLeft - film.clientWidth / 2 + th.clientWidth / 2;
    prevB.disabled = cur === 0; nextB.disabled = cur === frames.length - 1;
    refreshBar();
  }
  function toggleKeep() {
    if (kept.has(cur)) kept.delete(cur); else kept.add(cur);
    thumbs[cur].classList.toggle('kept', kept.has(cur));
    keptBadge.hidden = !kept.has(cur);
    refreshBar();
  }
  async function saveOne(i) {
    const [src, label, t] = frames[i];
    try { saveBlob(new Blob([await frameBytes(src)], { type: 'image/jpeg' }), frameFile(base, label, t, i)); flash('Image enregistrée dans Téléchargements (' + frameFile(base, label, t, i) + ').'); }
    catch (err) { flash('Téléchargement impossible : ' + err.message, true); }
  }
  async function saveZip() {
    zipB.disabled = true;
    try {
      const idx = kept.size ? [...kept].sort((x, y) => x - y) : frames.map((_, i) => i);
      const files = [];
      for (const i of idx) { const [src, label, t] = frames[i]; try { files.push({ name: frameFile(base, label, t, i), data: await frameBytes(src) }); } catch (e) { /* indisponible */ } }
      if (!files.length) throw new Error('aucune image disponible');
      const zname = base + (kept.size ? '_selection' : '_images-cles') + '.zip';
      saveBlob(makeZip(files), zname);
      flash(files.length + ' images enregistrées dans Téléchargements (' + zname + ').');
    } catch (e) { flash('Téléchargement impossible : ' + e.message, true); }
    finally { zipB.disabled = false; }
  }
  big.addEventListener('click', openCur);
  prevB.addEventListener('click', () => go(cur - 1));
  nextB.addEventListener('click', () => go(cur + 1));
  scrub.addEventListener('input', () => go(+scrub.value, true));
  wrap.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' && e.target !== scrub) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(cur - (e.shiftKey ? 10 : 1)); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); go(cur + (e.shiftKey ? 10 : 1)); }
    else if (e.key === ' ') { e.preventDefault(); toggleKeep(); }
    else if (e.key === 'Enter' && e.target === wrap) { e.preventDefault(); openCur(); }
    else if (e.key === 'Home') { e.preventDefault(); go(0); }
    else if (e.key === 'End') { e.preventDefault(); go(frames.length - 1); }
  });
  const help = el('p', 'doc-msg', (note ? note + ' ' : '') + (isRemote ? 'Images publiées par la plateforme. ' : 'Images extraites ici, rien n\'est envoyé. ') + '← → : image par image (Maj : par 10) · Espace : garder · Entrée : Exiftool.');
  row.out.className = 'frames-out';
  row.out.replaceChildren(...(controls ? [controls] : []), wrap, help);
  go(0);
  requestAnimationFrame(() => wrap.focus({ preventScroll: true }));
}

// Barre « images/s + début/fin + Extraire » pour un fichier vidéo.
function frameControls(v, row, name) {
  const bar = el('div', 'frame-bar');
  const inp = (cls, val, ph, title) => { const i = el('input', cls); i.type = 'text'; i.inputMode = 'decimal'; i.value = val; i.placeholder = ph; i.title = title; i.spellcheck = false; return i; };
  const fps = el('input', 'fb-range');
  fps.type = 'range'; fps.min = '0'; fps.max = String(FPS_STEPS.length - 1); fps.step = '1';
  fps.value = String(Math.max(0, FPS_STEPS.indexOf(parseFps(frameOpts.fps))));
  fps.title = 'Glisse pour choisir le nombre d\'images par seconde';
  const fpsVal = el('span', 'fb-val');
  const start = inp('fb-t', frameOpts.start, 'début', 'Début (facultatif) : 12, 1:05 ou 1:05,5');
  const end = inp('fb-t', frameOpts.end, 'fin', 'Fin (facultatif) : 12, 1:05 ou 1:05,5');
  const go = miniBtn('Extraire', 'Capture les images (la vidéo n\'est téléchargée qu\'une fois)', () => run(), 'primary');
  const msg = el('span', 'doc-msg fb-msg');
  const l1 = el('label', 'fb-l fb-slider'); l1.append(fps, fpsVal);
  const l2 = el('label', 'fb-l'); l2.append(el('span', '', 'de'), start, el('span', '', 'à'), end);
  const dd = el('input'); dd.type = 'checkbox'; dd.checked = frameOpts.dedupe === true;
  const l3 = el('label', 'fb-l fb-dd'); l3.title = 'Ne garde une image que si elle change vraiment par rapport à la précédente (plan fixe, caméra immobile…)';
  l3.append(dd, el('span', '', 'ignorer les images presque identiques'));
  bar.append(l1, l2, go, l3, msg);
  function update() {
    const f = FPS_STEPS[+fps.value] || 1;
    fpsVal.textContent = fpsText(f);
    frameOpts = { fps: String(f), start: start.value, end: end.value, dedupe: dd.checked };
    const dur = durCache.get(v.url) || v.dur || 0;
    const native = fpsCache.get(v.url) || (videoMetaCache.get(v.url) && videoMetaCache.get(v.url).fps) || 0;
    const p = framePlan(dur, frameOpts, native);
    msg.classList.toggle('error', !!p.error || (p.total > FRAME_MAX_COUNT));
    go.disabled = !!p.error || row.busy;
    if (p.error) msg.textContent = p.error;
    else if (p.total == null) msg.textContent = 'Nombre d\'images connu après le téléchargement.';
    else msg.textContent = p.total > FRAME_MAX_COUNT
      ? `${p.total} images demandées : seules les ${FRAME_MAX_COUNT} premières seront capturées. Baisse la fréquence ou réduis la plage.`
      : `${p.total} image${p.total > 1 ? 's' : ''} sur ${(p.end - p.start).toFixed(1).replace('.', ',')} s.` + (p.native ? ` La vidéo n'a que ${String(Math.round(p.native * 100) / 100).replace('.', ',')} images/s : toutes seront capturées, pas plus.` : '');
  }
  dd.addEventListener('change', update);
  for (const i of [fps, start, end]) { i.addEventListener('input', update); i.addEventListener('keydown', (e) => { if (e.key === 'Enter') run(); }); }
  update();
  async function run() {
    if (row.busy || go.disabled) return;
    row.busy = true; go.disabled = true;
    const opts = { ...frameOpts };
    const key = v.url + '|' + JSON.stringify(opts);
    try {
      let r = frameCache.get(key);
      if (!r) { r = await extractFrames(v.url, opts, (p) => { msg.classList.remove('error'); msg.textContent = p + '…'; }); frameCache.set(key, r); }
      frameCache.set(v.url, key);
      update();
      frameStrip(row, r.frames, name, false, bar, [r.capped ? `Limité à ${FRAME_MAX_COUNT} images sur ${r.total} : baisse la fréquence ou réduis la plage pour la suite.` : '', r.skipped ? `${r.skipped} image${r.skipped > 1 ? 's' : ''} presque identique${r.skipped > 1 ? 's' : ''} ignorée${r.skipped > 1 ? 's' : ''}.` : ''].filter(Boolean).join(' '));
    } catch (e) {
      msg.textContent = 'Extraction impossible : ' + e.message + '.';
      msg.classList.add('error');
    } finally { row.busy = false; go.disabled = false; }
  }
  return { bar, run };
}

async function showKeyframes(v, row) {
  if (row.busy) return;
  videoOpen.set(v.url, 'frames');
  row.out.hidden = false;
  const name = v.plat ? v.plat.name + ' ' + v.plat.id : shortUrl(v.url).name;
  if (v.plat && v.plat.keyframes) { frameStrip(row, v.plat.keyframes, name, true); return; }
  const c = frameControls(v, row, name);
  const lastKey = frameCache.get(v.url);
  if (lastKey && frameCache.has(lastKey)) { const r = frameCache.get(lastKey); frameStrip(row, r.frames, name, false, c.bar); return; }
  row.out.className = 'frames-out';
  row.out.replaceChildren(c.bar, el('p', 'doc-msg', 'Glisse le curseur pour le nombre d\'images par seconde (et une plage si besoin), puis « Extraire ». La vidéo est téléchargée une fois (150 Mo au plus, sans cookies), les images sont capturées ici.'))
}

function miniBtn(label, title, onClick, cls) {
  const b = el('button', (cls || 'ghost') + ' mini', label);
  b.type = 'button'; b.title = title;
  b.addEventListener('click', onClick);
  return b;
}

const VKIND = { video: 'balise vidéo', audio: 'balise audio', local: 'fichier du Mac', embed: 'intégrée', lien: 'lien', og: 'aperçu de partage', page: 'cette page' };
const isStream = (v) => !v.local && ((v.url || '').startsWith('blob:') || !v.url);
// Nom de fichier avec extension : l'URL d'un fichier du Mac (blob:) n'en a pas.
const vPath = (v) => v.local ? '/' + (v.ext ? 'f.' + v.ext : v.name) : new URL(v.url).pathname;
const vLabel = (v) => v.local ? v.name : v.plat ? v.plat.name + (v.plat.id ? ' · ' + v.plat.id : '') : isStream(v) ? (v.kind === 'audio' ? 'Lecteur audio (flux)' : 'Lecteur vidéo (flux)') : shortUrl(v.url).fullName || shortUrl(v.url).name;
const vThumb = (v) => v.poster || (v.plat && v.plat.thumb) || '';
const vPage = (v) => v.plat ? v.plat.page : (isStream(v) || v.local ? '' : v.url);
function vChips(v, pageHost) {
  const chips = el('div', 'chips');
  if (v.dl) chips.append(downloadChip());
  if (!v.dl || v.kind !== 'lien') chips.append(el('span', 'chip' + (v.plat ? ' accent' : ''), v.plat ? v.plat.name : (VKIND[v.kind] || v.kind)));
  if (v.plat) chips.append(el('span', 'chip', VKIND[v.kind] || v.kind));
  if (v.w && v.h) chips.append(el('span', 'chip', v.w + '×' + v.h));
  if (isStream(v)) { const c = el('span', 'chip faint', 'flux, pas de fichier'); c.title = 'La page lit la vidéo par morceaux (blob:/streaming) : pas d\'URL de fichier. Essaie yt-dlp sur l\'URL de la page.'; chips.append(c); }
  if (!v.plat && !v.local && !isStream(v)) { const h = shortUrl(v.url).host; if (h && h !== pageHost) chips.append(el('span', 'chip', h)); }
  return chips;
}
function vThumbBox(v, showThumbs, cls) {
  const th = el('div', cls + ' empty' + (v.audio ? ' audio' : ''));
  const t = vThumb(v);
  if (showThumbs && t) {
    const im = el('img'); im.alt = ''; im.loading = 'lazy'; im.referrerPolicy = 'no-referrer'; im.src = t;
    im.addEventListener('load', () => th.classList.remove('empty'));
    im.addEventListener('error', () => im.remove());
    th.append(im);
  }
  if (v.dur) th.append(el('span', 'vid-dur', fmtDur(v.dur)));
  return th;
}

// Liste : une carte par vidéo, comme les images. Clic : fiche vidéo dans la fenêtre Uatu.
function renderVideos(list, q, showThumbs) {
  const box = $('#videos-list');
  box.textContent = '';
  const vids = [...localMedia, ...list].filter((v) => !q || (v.name || '').toLowerCase().includes(q) || (v.url || '').toLowerCase().includes(q) || (v.plat && (v.plat.name.toLowerCase().includes(q) || v.plat.page.toLowerCase().includes(q))) || (v.text || '').toLowerCase().includes(q));
  let pageHost = '';
  try { pageHost = new URL(currentTab.url).hostname.replace(/^www\./, ''); } catch (e) { /* rien */ }
  for (const v of vids) {
    const li = el('li', 'card vid-card' + (showThumbs ? '' : ' no-thumb'));
    const th = vThumbBox(v, showThumbs, 'vid-poster');
    const what = v.audio ? 'Fiche audio' : 'Fiche vidéo';
    th.title = 'Ouvrir la ' + what.toLowerCase();
    th.addEventListener('click', () => openVideo(v));
    const info = el('div', 'info');
    const name = el('div', 'name', vLabel(v));
    const page = vPage(v);
    name.title = (page || '') + (v.text ? '\n« ' + v.text + ' »' : '') + (page ? '\n\nClic : copier l\'URL' : '');
    if (page) name.addEventListener('click', () => { navigator.clipboard.writeText(page); name.classList.add('copied'); setTimeout(() => name.classList.remove('copied'), 1000); });
    info.append(name);
    if (v.text && v.text !== vLabel(v)) info.append(el('div', 'alt', '« ' + v.text + ' »'));
    info.append(vChips(v, pageHost));
    const actions = el('div', 'vid-actions');
    actions.append(miniBtn(what, v.audio ? 'Lecteur, forme d\'onde et morse, dans la fenêtre Uatu' : 'Lecteur, métadonnées, son et images clés, dans la fenêtre Uatu', () => openVideo(v), 'primary'));
    if (v.path) actions.append(miniBtn('Montrer', 'Défiler jusqu\'à cet élément dans la page et l\'encadrer', () => revealImage(v, v.kind === 'audio' ? 'audio' : 'video')));
    if (page) actions.append(miniBtn('Ouvrir', 'Ouvre le fichier ou la page dans un nouvel onglet Safari', () => openBeside(page)));
    if (page) actions.append(UATU_KEEP.button((v.audio ? 'Son ' : 'Vidéo ') + vLabel(v), page));
    if (v.local) actions.append(miniBtn('Retirer', 'Retire ce fichier de la liste (il reste sur ton Mac)', () => { localMedia.splice(localMedia.indexOf(v), 1); URL.revokeObjectURL(v.url); blobCache.delete(v.url); soundCache.delete(v.url); render(); }));
    const foot = el('div', 'card-foot'); foot.append(actions);
    li.append(th, info, foot);
    box.append(li);
  }
  return vids.length;
}

// --- Fichiers du Mac : lus ici, jamais envoyés ---
const localMedia = [];
function addLocalMedia(files) { // [[fichier, résultat de sniffFile], …]
  let first = null;
  for (const [f, t] of files) {
    const v = { url: URL.createObjectURL(f), kind: 'local', local: true, name: f.name, ext: t.ext, isFile: true, audio: t.kind === 'audio', plat: null };
    blobCache.set(v.url, f);
    if (ISO_FILE.test(vPath(v))) f.arrayBuffer().then((b) => { const n = UATU_MP4.fpsOf(new Uint8Array(b)); if (n) fpsCache.set(v.url, n); }).catch(() => {});
    localMedia.unshift(v);
    first = first || v;
  }
  if (!first) return;
  openSec('videos');
  render();
  openVideo(first);
}

// --- Fiche vidéo (dans le panneau, comme la fiche Exiftool) ---
let videoDetailOpen = false;
let playerBlobUrl = null;
function closeVideo() {
  if (!videoDetailOpen) return;
  videoDetailOpen = false;
  const pv = $('#vdetail-body video, #vdetail-body audio'); if (pv) pv.pause();
  $('#vdetail-body').textContent = '';
  if (playerBlobUrl) { URL.revokeObjectURL(playerBlobUrl); playerBlobUrl = null; }
  $('#vdetail').hidden = true;
  if (mailShown()) { $('#mdetail').hidden = false; return; } // ouvert depuis une fiche mail
  $('#list-wrap').hidden = false;
  $('#view-images').classList.remove('detail-open');
}
function section(title, ...kids) { const s = el('section', 'vsec'); s.append(el('h3', '', title), ...kids); return s; }

function openVideo(v) {
  videoDetailOpen = true;
  const name = vLabel(v);
  $('#vdetail-name').textContent = name;
  $('#list-wrap').hidden = true;
  $('#mdetail').hidden = true;
  $('#vdetail').hidden = false;
  $('#view-images').classList.add('detail-open');
  const body = $('#vdetail-body');
  body.textContent = '';
  body.scrollTop = 0;
  let pageHost = '';
  try { pageHost = new URL(currentTab.url).hostname.replace(/^www\./, ''); } catch (e) { /* rien */ }
  const page = vPage(v);
  if (playerBlobUrl) { URL.revokeObjectURL(playerBlobUrl); playerBlobUrl = null; }
  const fileUrl = !isStream(v) && v.isFile ? { pathname: vPath(v) } : null;

  // 1) Lecteur
  const player = el('div', 'vplayer');
  let video = null, audio = null;
  const EMBEDS = { YouTube: (id) => 'https://www.youtube-nocookie.com/embed/' + id, Vimeo: (id) => 'https://player.vimeo.com/video/' + id, Dailymotion: (id) => 'https://www.dailymotion.com/embed/video/' + id };
  if (v.audio && !isStream(v)) {
    audio = el('audio', 'vplayer-audio');
    audio.controls = true; audio.preload = 'metadata';
    audio.src = blobCache.has(v.url) ? (playerBlobUrl = URL.createObjectURL(blobCache.get(v.url))) : v.url;
    player.classList.add('audio');
    player.append(audio);
  } else if (fileUrl && FRAMEABLE.test(fileUrl.pathname)) {
    video = el('video', 'vplayer-video');
    video.controls = true; video.preload = 'metadata'; video.playsInline = true;
    if (v.poster) video.poster = v.poster;
    video.src = blobCache.has(v.url) ? (playerBlobUrl = URL.createObjectURL(blobCache.get(v.url))) : v.url;
    player.append(video);
  } else if (v.plat && EMBEDS[v.plat.name] && v.plat.id) {
    const f = el('iframe', 'vplayer-embed');
    f.src = EMBEDS[v.plat.name](v.plat.id);
    f.allow = 'fullscreen; picture-in-picture'; f.referrerPolicy = 'no-referrer'; f.title = name;
    player.append(f);
  } else {
    const th = vThumbBox(v, true, 'vplayer-thumb');
    th.append(el('p', 'vplayer-note', isStream(v) ? (v.kind === 'audio' ? 'Son lu' : 'Vidéo lue') + ' en flux par la page : pas de lecteur possible ici. Utilise Montrer, ou yt-dlp.' : 'Lecteur non intégrable : utilise « Ouvrir ».'));
    player.append(th);
  }
  const head = el('div', 'vhead');
  head.append(vChips(v, pageHost));
  body.append(player);

  // Commandes image par image pour un fichier : vitesse, ‹ image, image ›, capture.
  if (video) {
    const ctl = el('div', 'vctl');
    const fps = () => fpsCache.get(v.url) || (videoMetaCache.get(v.url) && videoMetaCache.get(v.url).fps) || 25;
    const step = (n) => { if (!video.seekable.length && !playerBlobUrl) flash('Ce serveur ne permet pas de se déplacer dans la vidéo : clique « Capturer cette image » une fois pour la charger ici.', true); video.pause(); video.currentTime = Math.max(0, Math.min(video.duration || 0, video.currentTime + n / fps())); };
    const tcode = el('span', 'vctl-time', '0,000 s');
    video.addEventListener('timeupdate', () => { tcode.textContent = video.currentTime.toFixed(3).replace('.', ',') + ' s'; });
    video.addEventListener('seeked', () => { tcode.textContent = video.currentTime.toFixed(3).replace('.', ',') + ' s'; });
    const speed = el('select', 'vctl-speed'); speed.title = 'Vitesse de lecture';
    for (const r of [0.1, 0.25, 0.5, 1, 1.5, 2]) { const o = el('option', '', '×' + String(r).replace('.', ',')); o.value = r; speed.append(o); }
    speed.value = '1';
    speed.addEventListener('change', () => { video.playbackRate = +speed.value; });
    const cap = miniBtn('Capturer cette image', 'Capture l\'image affichée et l\'ouvre dans Exiftool. La première fois, la vidéo est téléchargée (150 Mo au plus, sans cookies) pour pouvoir lire ses pixels.', async () => {
      cap.disabled = true;
      try {
        if (!playerBlobUrl) {
          const t = video.currentTime, paused = video.paused;
          const blob = await videoBlob(v.url, (p) => { cap.textContent = p + '…'; });
          playerBlobUrl = URL.createObjectURL(blob);
          video.src = playerBlobUrl;
          await new Promise((ok) => { video.onloadedmetadata = ok; });
          await new Promise((ok) => { video.onseeked = ok; video.currentTime = t; });
          if (!paused) video.play();
        }
        video.pause();
        const c = document.createElement('canvas'); c.width = video.videoWidth; c.height = video.videoHeight;
        c.getContext('2d').drawImage(video, 0, 0);
        const t = video.currentTime;
        openViewer(c.toDataURL('image/jpeg', 0.95), { name: name + ' @ ' + t.toFixed(3).replace('.', ',') + ' s' });
      } catch (e) { flash('Capture impossible : ' + e.message, true); }
      finally { cap.disabled = false; cap.textContent = 'Capturer cette image'; }
    }, 'primary');
    ctl.append(miniBtn('‹ image', 'Image précédente (touche ,)', () => step(-1)), tcode, miniBtn('image ›', 'Image suivante (touche .)', () => step(1)), speed, cap);
    body.append(ctl);
    body.tabIndex = -1;
    body.onkeydown = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
      if (e.key === ',') { e.preventDefault(); step(-1); } else if (e.key === '.') { e.preventDefault(); step(1); }
      else if (e.key === 'k' || (e.key === ' ' && e.target === body)) { e.preventDefault(); video.paused ? video.play() : video.pause(); }
    };
  }
  body.append(head);

  // 2) Actions
  const acts = el('div', 'vid-actions');
  const t = vThumb(v);
  if (t && /^https?:/.test(t)) acts.append(miniBtn('Miniature → Exiftool', 'Ouvre l\'image d\'aperçu dans Exiftool (et recherche inversée)', () => openViewer(t, { name: name + ' · miniature' })));
  if (v.path) acts.append(miniBtn('Montrer', 'Défiler jusqu\'à cet élément dans la page et l\'encadrer', () => revealImage(v, v.kind === 'audio' ? 'audio' : 'video')));
  if (page) acts.append(miniBtn('Ouvrir', 'Ouvre la vidéo dans un nouvel onglet Safari', () => openBeside(page)));
  if (page) acts.append(miniBtn('Copier l\'URL', page, () => { navigator.clipboard.writeText(page); flash('URL copiée.'); }));
  const dl = page || (currentTab && currentTab.url);
  if (dl) acts.append(miniBtn('Télécharger (yt-dlp)', 'yt-dlp est un outil en ligne de commande qui télécharge la vidéo d\'un site (YouTube, X, TikTok, Facebook…) avec sa miniature et ses infos (date, auteur, description).\nClic : copie la commande, à coller dans le Terminal.\nPas encore installé ? Dans le Terminal : brew install yt-dlp', (e) => {
    navigator.clipboard.writeText(`yt-dlp --write-info-json --write-thumbnail "${dl}"`);
    const b = e.currentTarget; b.textContent = 'Commande copiée'; setTimeout(() => { b.textContent = 'Télécharger (yt-dlp)'; }, 1500);
    flash('Commande yt-dlp copiée : colle-la dans le Terminal. Elle télécharge la vidéo, sa miniature et un fichier .info.json (date, auteur…) dans le dossier courant. Pas installé ? brew install yt-dlp');
  }));
  body.append(acts);

  // 3) Métadonnées (fichier MP4 / MOV)
  if (fileUrl && ISO_FILE.test(fileUrl.pathname)) {
    const out = el('div', 'doc-out'); out.hidden = true;
    const row = { out, busy: false };
    const b = miniBtn('Lire les métadonnées', 'Lit l\'en-tête du fichier (lecture partielle, sans cookies) : dates, appareil, GPS, logiciel…', async () => { b.hidden = true; await readVideoMeta(v, row); }, 'primary');
    body.append(section('Métadonnées', b, out));
    if (videoMetaCache.has(v.url)) { b.hidden = true; readVideoMeta(v, row); }
  }

  // 4) Son : fichier direct seulement (pas les plateformes ni les flux)
  const media = audio || video;
  if (media) {
    body.append(soundSection(v, media, async () => {
      // Fichier déjà téléchargé pour l'analyse : le lecteur passe sur cette copie, pour se déplacer partout dedans.
      if (playerBlobUrl || !blobCache.has(v.url) || !media.isConnected) return;
      const t = media.currentTime;
      playerBlobUrl = URL.createObjectURL(blobCache.get(v.url));
      media.src = playerBlobUrl;
      if (t) media.addEventListener('loadedmetadata', () => { media.currentTime = t; }, { once: true });
    }));
  }

  // 5) Images clés
  if ((v.plat && v.plat.keyframes) || (fileUrl && FRAMEABLE.test(fileUrl.pathname))) {
    const out = el('div', 'doc-out'); out.hidden = true;
    const row = { out, busy: false };
    body.append(section('Images clés', out));
    showKeyframes(v, row);
  }
  if (video) requestAnimationFrame(() => body.focus({ preventScroll: true }));
}
