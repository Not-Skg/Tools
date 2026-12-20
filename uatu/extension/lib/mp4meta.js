// Uatu — métadonnées des vidéos MP4 / MOV / 3GP (conteneur ISO BMFF), lues sans service extérieur.
// Lecture partielle : seul l'en-tête et la boîte « moov » sont téléchargés (requêtes Range), pas la vidéo entière.
(function (root) {
  'use strict';
  const MAX_FULL = 60e6;     // serveur sans Range : on lit au plus 60 Mo
  const HEAD = 262144;       // premier morceau : 256 Ko
  const MOOV_MAX = 24e6;

  const txt = (b, s, e) => { let o = ''; for (let i = s; i < e; i++) o += String.fromCharCode(b[i]); return o; };
  const utf8 = (b) => new TextDecoder().decode(b);
  const u32 = (dv, p) => dv.getUint32(p);
  const u64 = (dv, p) => dv.getUint32(p) * 4294967296 + dv.getUint32(p + 4);

  async function getRange(url, start, end, signal) {
    const res = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal, headers: { Range: `bytes=${start}-${end}` } });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    if (/text\/html/i.test(res.headers.get('content-type') || '')) throw new Error('le lien renvoie une page web, pas la vidéo');
    if (res.status === 206) {
      const total = +((res.headers.get('content-range') || '').split('/')[1]) || 0;
      return { bytes: new Uint8Array(await res.arrayBuffer()), partial: true, total, type: res.headers.get('content-type') || '' };
    }
    // Pas de Range : on lit le flux en entier, avec une limite.
    const len = +res.headers.get('content-length') || 0;
    if (len > MAX_FULL) throw new Error('le serveur refuse la lecture partielle et le fichier est trop lourd (' + Math.round(len / 1e6) + ' Mo)');
    const reader = res.body.getReader(); const parts = []; let n = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); n += value.length; if (n > MAX_FULL) { reader.cancel(); throw new Error('fichier trop lourd sans lecture partielle'); } }
    const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
    return { bytes: out, partial: false, total: n, type: res.headers.get('content-type') || '' };
  }

  // Parcourt les boîtes de premier niveau jusqu'à trouver « moov » ; renvoie { ftyp, moov, total, requests }.
  async function fetchMoov(url, signal) {
    let requests = 1;
    const first = await getRange(url, 0, HEAD - 1, signal);
    const total = first.total;
    let buf = first.bytes, bufStart = 0, ftyp = null;
    let off = 0;
    for (let guard = 0; guard < 64; guard++) {
      if (total && off >= total) break;
      // en-tête de la boîte courante
      if (off + 16 > bufStart + buf.length) {
        if (!first.partial) break;
        if (++requests > 8) throw new Error('structure trop éclatée');
        buf = (await getRange(url, off, off + 65535, signal)).bytes; bufStart = off;
        if (buf.length < 8) break;
      }
      const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
      const p = off - bufStart;
      let size = u32(dv, p); const type = txt(buf, p + 4, p + 8); let hdr = 8;
      if (size === 1) { size = u64(dv, p + 8); hdr = 16; } else if (size === 0) size = (total || bufStart + buf.length) - off;
      if (size < 8 || !/^[\x20-\x7e©]{4}$/.test(type)) throw new Error('ce n\'est pas un fichier MP4 / MOV');
      if (type === 'ftyp' && p + size <= buf.length) ftyp = { major: txt(buf, p + 8, p + 12).trim(), brands: [] , minor: u32(dv, p + 12) };
      if (ftyp && type === 'ftyp') for (let i = p + 16; i + 4 <= p + size && i + 4 <= buf.length; i += 4) ftyp.brands.push(txt(buf, i, i + 4).trim());
      if (type === 'moov') {
        if (size > MOOV_MAX) throw new Error('index vidéo trop gros');
        let moov;
        if (p + size <= buf.length) moov = buf.subarray(p, p + size);
        else if (first.partial) { requests++; moov = (await getRange(url, off, off + size - 1, signal)).bytes; }
        else throw new Error('fichier tronqué');
        return { ftyp, moov, total, requests, partial: first.partial };
      }
      off += size;
    }
    throw new Error('index « moov » introuvable (flux fragmenté ou fichier tronqué)');
  }

  // --- Analyse de la boîte moov ---
  const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'udta', 'edts', 'dinf']);
  function children(b, s, e) {
    const out = []; const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    for (let p = s; p + 8 <= e;) {
      let size = u32(dv, p); const type = txt(b, p + 4, p + 8); let h = 8;
      if (size === 1) { size = u64(dv, p + 8); h = 16; } else if (size === 0) size = e - p;
      if (size < 8 || p + size > e) break;
      out.push({ type, s: p, d: p + h, e: p + size });
      p += size;
    }
    return out;
  }
  const MAC_EPOCH = Date.UTC(1904, 0, 1);
  const macDate = (sec) => sec > 0 ? new Date(MAC_EPOCH + sec * 1000) : null;
  const fmt = (d) => d && !isNaN(d) ? d.toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'UTC' }) + ' UTC' : '';
  const dur = (s) => { if (!isFinite(s) || s <= 0) return ''; const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = Math.round(s % 60); return (h ? h + ' h ' : '') + (h || m ? String(m).padStart(h ? 2 : 1, '0') + ' min ' : '') + String(x).padStart(2, '0') + ' s'; };

  // ISO 6709 « +48.8584+002.2945+035.000/ »
  function iso6709(s) {
    const m = /^([+-]\d+(?:\.\d+)?)([+-]\d+(?:\.\d+)?)([+-]\d+(?:\.\d+)?)?/.exec(String(s).trim());
    if (!m) return null;
    const conv = (v, degLen) => { // formes ±DD.DD, ±DDMM.MM, ±DDMMSS.SS
      const sign = v[0] === '-' ? -1 : 1; const [int, frac = ''] = v.slice(1).split('.');
      if (int.length <= degLen) return sign * parseFloat(v.slice(1));
      if (int.length <= degLen + 2) return sign * (+int.slice(0, degLen) + parseFloat(int.slice(degLen) + '.' + frac) / 60);
      return sign * (+int.slice(0, degLen) + +int.slice(degLen, degLen + 2) / 60 + parseFloat(int.slice(degLen + 2) + '.' + frac) / 3600);
    };
    const lat = conv(m[1], 2), lon = conv(m[2], 3);
    if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    return { lat, lon, alt: m[3] ? parseFloat(m[3]) : null };
  }

  function parseMoov(b) {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const out = { tracks: [], tags: {}, keys: {} };
    function walk(s, e, path) {
      for (const c of children(b, s, e)) {
        const here = path.concat(c.type);
        if (c.type === 'mvhd') {
          const v = b[c.d]; const q = c.d + 4;
          if (v === 1) { out.created = macDate(u64(dv, q)); out.modified = macDate(u64(dv, q + 8)); const ts = u32(dv, q + 16); out.duration = u64(dv, q + 20) / ts; }
          else { out.created = macDate(u32(dv, q)); out.modified = macDate(u32(dv, q + 4)); const ts = u32(dv, q + 8); out.duration = u32(dv, q + 12) / ts; }
        } else if (c.type === 'tkhd') {
          const t = { w: u32(dv, c.e - 8) / 65536, h: u32(dv, c.e - 4) / 65536 };
          out.tracks.push(t); out._t = t;
        } else if (c.type === 'hdlr' && path[path.length - 1] === 'mdia' && out._t) {
          out._t.kind = txt(b, c.d + 8, c.d + 12);
        } else if (c.type === 'mdhd' && out._t) {
          const v = b[c.d]; const q = c.d + 4;
          if (v === 1) { out._t.ts = u32(dv, q + 16); out._t.mdur = u64(dv, q + 20); } else { out._t.ts = u32(dv, q + 8); out._t.mdur = u32(dv, q + 12); }
        } else if (c.type === 'stsz' && out._t) {
          out._t.samples = u32(dv, c.d + 8);
        } else if (c.type === 'stsd' && out._t) {
          if (c.d + 20 <= c.e) out._t.codec = txt(b, c.d + 12, c.d + 16).trim();
        } else if (c.type === 'meta') {
          // QuickTime : meta > keys + ilst ; iTunes : meta (version/flags) > hdlr + ilst
          const inner = children(b, c.d, c.e).length && children(b, c.d, c.e)[0].type === 'hdlr' ? c.d : c.d + 4;
          readMeta(inner, c.e);
        } else if (c.type.charCodeAt(0) === 0xa9 && path[path.length - 1] === 'udta') {
          // ©xyz, ©mak, ©mod… : taille (2) + langue (2) + texte, ou une boîte data
          const kids = children(b, c.d, c.e);
          if (kids.length && kids[0].type === 'data') out.tags[c.type] = utf8(b.subarray(kids[0].d + 8, kids[0].e));
          else { const n = dv.getUint16(c.d); out.tags[c.type] = utf8(b.subarray(c.d + 4, Math.min(c.e, c.d + 4 + n))); }
        } else if (c.type === 'uuid' || c.type === 'XMP_') {
          const s2 = utf8(b.subarray(c.d, c.e)); const i = s2.indexOf('<x:xmpmeta');
          if (i >= 0) out.xmp = s2.slice(i, s2.indexOf('</x:xmpmeta>', i) + 12);
        }
        if (CONTAINERS.has(c.type)) walk(c.d, c.e, here);
      }
    }
    function readMeta(s, e) {
      const kids = children(b, s, e);
      const keys = [];
      const k = kids.find((x) => x.type === 'keys');
      if (k) { const n = u32(dv, k.d + 4); let p = k.d + 8; for (let i = 0; i < n && p + 8 <= k.e; i++) { const sz = u32(dv, p); keys.push(txt(b, p + 8, p + sz)); p += sz; } }
      const il = kids.find((x) => x.type === 'ilst');
      if (!il) return;
      for (const item of children(b, il.d, il.e)) {
        const data = children(b, item.d, item.e).find((x) => x.type === 'data');
        if (!data) continue;
        const ty = u32(dv, data.d) & 0xffffff;
        const raw = b.subarray(data.d + 8, data.e);
        const val = ty === 1 || ty === 4 ? utf8(raw) : ty === 21 || ty === 22 ? String(raw.length === 1 ? raw[0] : raw.length === 2 ? new DataView(raw.buffer, raw.byteOffset).getInt16(0) : raw.length >= 4 ? new DataView(raw.buffer, raw.byteOffset).getInt32(0) : '') : null;
        if (val == null) continue;
        const idx = u32(dv, item.s + 4);
        if (keys.length && idx >= 1 && idx <= keys.length) out.keys[keys[idx - 1]] = val;
        else out.tags[item.type] = val;
      }
    }
    walk(0, b.length, []);
    delete out._t;
    for (const t of out.tracks) if (t.samples && t.ts && t.mdur) t.fps = t.samples / (t.mdur / t.ts);
    return out;
  }

  const BRANDS = { qt: 'QuickTime (.mov, souvent iPhone / Mac)', isom: 'MP4 générique', mp41: 'MP4 v1', mp42: 'MP4 v2', avc1: 'MP4 H.264', iso5: 'MP4 fragmenté', iso6: 'MP4 fragmenté', dash: 'MP4 DASH (streaming)', '3gp4': '3GP (téléphone)', '3gp5': '3GP (téléphone)', '3g2a': '3G2 (téléphone)', M4V: 'M4V (iTunes)', MSNV: 'MP4 Sony', XAVC: 'Sony XAVC', heic: 'HEIC' };
  const CODECS = { avc1: 'H.264', avc3: 'H.264', hvc1: 'H.265 / HEVC', hev1: 'H.265 / HEVC', av01: 'AV1', vp09: 'VP9', mp4a: 'AAC', apcn: 'ProRes', apch: 'ProRes HQ', ap4h: 'ProRes 4444', 'mp4v': 'MPEG-4', 'Opus': 'Opus', ac_3: 'AC-3', 'ec-3': 'E-AC-3', ipcm: 'PCM', lpcm: 'PCM', sowt: 'PCM', twos: 'PCM' };
  const TAGS = { '©mak': 'Fabricant', '©mod': 'Modèle', '©too': 'Logiciel d\'encodage', '©swr': 'Logiciel', '©day': 'Date (balise)', '©nam': 'Titre', '©ART': 'Artiste', '©cmt': 'Commentaire', '©des': 'Description', '©aut': 'Auteur', '©enc': 'Encodé par', '©inf': 'Info', '©fmt': 'Format', desc: 'Description', ldes: 'Description', cprt: 'Copyright' };
  const KEYS = { 'com.apple.quicktime.make': 'Fabricant', 'com.apple.quicktime.model': 'Modèle', 'com.apple.quicktime.software': 'Logiciel', 'com.apple.quicktime.creationdate': 'Date de prise (appareil)', 'com.apple.quicktime.location.ISO6709': 'GPS', 'com.apple.quicktime.location.accuracy.horizontal': 'Précision GPS (m)', 'com.apple.quicktime.author': 'Auteur', 'com.apple.quicktime.title': 'Titre', 'com.apple.quicktime.description': 'Description', 'com.apple.quicktime.comment': 'Commentaire', 'com.apple.quicktime.content.identifier': 'Identifiant Live Photo', 'com.android.version': 'Version Android', 'com.android.capture.fps': 'Images/s (capture)', 'com.android.manufacturer': 'Fabricant', 'com.android.model': 'Modèle', make: 'Fabricant', model: 'Modèle', software: 'Logiciel', encoder: 'Logiciel d\'encodage', creation_time: 'Date (balise)', creationdate: 'Date de prise (appareil)', author: 'Auteur', title: 'Titre', comment: 'Commentaire', description: 'Description', copyright: 'Copyright', artist: 'Artiste' };

  // Renvoie { fields: [[clé, valeur]], gps: {lat, lon} | null }
  async function read(url, signal) {
    const { ftyp, moov, total, requests, partial } = await fetchMoov(url, signal);
    const m = parseMoov(moov);
    const f = [];
    const add = (k, v) => { if (v != null && String(v).trim() !== '') f.push([k, String(v).trim()]); };
    let gps = null;
    for (const [k, v] of Object.entries(m.keys)) {
      if (/ISO6709$|^location(-\w+)?$/.test(k)) { gps = iso6709(v); add('GPS', gps ? `${gps.lat.toFixed(6)}, ${gps.lon.toFixed(6)}` + (gps.alt != null ? ` (alt. ${gps.alt} m)` : '') : v); }
      else add(KEYS[k] || k.replace(/^com\.(apple\.quicktime|android)\./, ''), v);
    }
    for (const [k, v] of Object.entries(m.tags)) {
      if (k === '©xyz') { const g = iso6709(v); if (g && !gps) { gps = g; add('GPS', `${g.lat.toFixed(6)}, ${g.lon.toFixed(6)}` + (g.alt != null ? ` (alt. ${g.alt} m)` : '')); } }
      else if (TAGS[k]) add(TAGS[k], v);
    }
    add('Créée (conteneur)', fmt(m.created));
    if (m.modified && (!m.created || Math.abs(m.modified - m.created) > 1000)) add('Modifiée (conteneur)', fmt(m.modified));
    if (!m.created) add('Créée (conteneur)', 'vide (date remise à zéro : réencodée ou nettoyée ?)');
    add('Durée', dur(m.duration));
    const vid = m.tracks.find((t) => t.kind === 'vide');
    if (vid) add('Image', `${Math.round(vid.w)}×${Math.round(vid.h)}` + (vid.codec ? ' · ' + (CODECS[vid.codec] || vid.codec) : '') + (vid.fps ? ' · ' + (Math.round(vid.fps * 100) / 100 + '').replace('.', ',') + ' i/s' : ''));
    const aud = m.tracks.find((t) => t.kind === 'soun');
    if (aud && aud.codec) add('Son', CODECS[aud.codec] || aud.codec);
    if (ftyp) add('Conteneur', (BRANDS[ftyp.major] || ftyp.major) + (ftyp.brands.length ? ' [' + [...new Set(ftyp.brands)].join(', ') + ']' : ''));
    if (m.xmp) {
      const g = (re) => (re.exec(m.xmp) || [])[1];
      add('XMP · logiciel', g(/CreatorTool(?:>|=")([^<"]+)/));
      add('XMP · date', g(/CreateDate(?:>|=")([^<"]+)/));
      add('XMP · auteur', g(/<dc:creator>[\s\S]*?<rdf:li[^>]*>([^<]+)/));
    }
    if (total) add('Taille du fichier', total > 1048576 ? (total / 1048576).toFixed(1) + ' Mo' : Math.round(total / 1024) + ' Ko');
    add('Lu', partial ? requests + ' requête' + (requests > 1 ? 's' : '') + ' partielle' + (requests > 1 ? 's' : '') + ', pas la vidéo entière' : 'fichier entier (le serveur refuse la lecture partielle)');
    const ORDER = ['GPS', 'Précision GPS (m)', 'Fabricant', 'Modèle', 'Date de prise (appareil)', 'Créée (conteneur)', 'Modifiée (conteneur)', 'Logiciel', 'Logiciel d\'encodage', 'Auteur'];
    const rank = (k) => { const i = ORDER.indexOf(k); return i < 0 ? 99 : i; };
    const fps = vid && vid.fps ? vid.fps : 0;
    return { fps, fields: f.map((x, i) => [x, i]).sort((a, c) => rank(a[0][0]) - rank(c[0][0]) || a[1] - c[1]).map(([x]) => x), gps };
  }

  // Images par seconde d'une vidéo déjà en mémoire (0 si inconnu ou pas MP4/MOV).
  function fpsOf(bytes) {
    try {
      for (const c of children(bytes, 0, bytes.length)) if (c.type === 'moov') { const v = parseMoov(bytes.subarray(c.s, c.e)).tracks.find((t) => t.kind === 'vide'); return v && v.fps ? v.fps : 0; }
    } catch (e) { /* pas un MP4 */ }
    return 0;
  }

  root.UATU_MP4 = { read, parseMoov, iso6709, fpsOf };
})(typeof self !== 'undefined' ? self : this);
