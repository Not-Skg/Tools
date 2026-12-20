// Analyse d'image sans DOM (testable sous Node). Dépend de exifr (global).
(function (root) {
  const EXIFR_OPTIONS = {
    tiff: true, ifd0: true, ifd1: true, exif: true, gps: true, interop: true,
    xmp: true, iptc: true, icc: true, jfif: true, ihdr: true,
    makerNote: true, userComment: true,
    mergeOutput: false, translateKeys: true, translateValues: true, reviveValues: false,
    sanitize: true, multiSegment: true
    // reviveValues: false garde les dates telles qu'écrites (comme exiftool), sans conversion de fuseau.
  };

  function detectType(b) {
    const h = (i, ...v) => v.every((x, k) => b[i + k] === x);
    if (h(0, 0xFF, 0xD8, 0xFF)) return 'image/jpeg';
    if (h(0, 0x89, 0x50, 0x4E, 0x47)) return 'image/png';
    if (h(0, 0x47, 0x49, 0x46, 0x38)) return 'image/gif';
    if (h(0, 0x52, 0x49, 0x46, 0x46) && h(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
    if (h(0, 0x49, 0x49, 0x2A, 0x00) || h(0, 0x4D, 0x4D, 0x00, 0x2A)) return 'image/tiff';
    if (h(4, 0x66, 0x74, 0x79, 0x70)) {
      const brand = String.fromCharCode(b[8], b[9], b[10], b[11]);
      if (/avif|avis/.test(brand)) return 'image/avif';
      if (/hei|mif1|msf1|hev/.test(brand)) return 'image/heic';
      return 'video/mp4 (' + brand + ')';
    }
    if (h(0, 0x42, 0x4D)) return 'image/bmp';
    if (h(0, 0x50, 0x4B, 0x03, 0x04)) return 'application/zip';
    if (h(0, 0x52, 0x61, 0x72, 0x21)) return 'application/x-rar';
    if (h(0, 0x37, 0x7A, 0xBC, 0xAF)) return 'application/x-7z';
    if (h(0, 0x25, 0x50, 0x44, 0x46)) return 'application/pdf';
    if (h(0, 0x1F, 0x8B)) return 'application/gzip';
    const head = latin1(b.subarray(0, 256));
    if (/<svg|<\?xml/i.test(head)) return 'image/svg+xml';
    return 'inconnu';
  }

  function latin1(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return s;
  }
  function utf8(bytes) { return new TextDecoder('utf-8', { fatal: false }).decode(bytes); }

  // Paquet XMP brut (y compris un éventuel second paquet « extended »).
  function rawXmp(bytes) {
    const s = latin1(bytes);
    const out = [];
    let i = 0;
    while ((i = s.indexOf('<x:xmpmeta', i)) !== -1) {
      const end = s.indexOf('</x:xmpmeta>', i);
      if (end === -1) break;
      out.push(utf8(bytes.subarray(i, end + 12)));
      i = end + 12;
    }
    return out;
  }

  // Segments que exifr ne lit pas : commentaires JPEG, blocs texte PNG, données après la fin de l'image.
  function extras(bytes, type) {
    const res = { comments: [], pngText: [], trailing: null };
    if (type === 'image/jpeg') {
      let p = 2, eoi = -1;
      while (p + 4 <= bytes.length) {
        if (bytes[p] !== 0xFF) { p++; continue; }
        const m = bytes[p + 1];
        if (m === 0xFF) { p++; continue; }
        if (m === 0xD8 || (m >= 0xD0 && m <= 0xD7) || m === 0x01) { p += 2; continue; }
        if (m === 0xD9) { eoi = p + 2; break; }
        const len = (bytes[p + 2] << 8) | bytes[p + 3];
        if (m === 0xFE) res.comments.push(utf8(bytes.subarray(p + 4, p + 2 + len)));
        if (m === 0xDA) {
          // Données compressées : on cherche le marqueur EOI suivant.
          let q = p + 2 + len;
          while (q + 1 < bytes.length && !(bytes[q] === 0xFF && bytes[q + 1] === 0xD9)) q++;
          eoi = q + 2;
          break;
        }
        p += 2 + len;
      }
      if (eoi > 0 && eoi < bytes.length) res.trailing = trailingInfo(bytes, eoi);
    } else if (type === 'image/gif') {
      // Parcours des blocs GIF : commentaires (0x21 0xFE) et données après la fin (0x3B).
      const skipSub = (q) => { while (q < bytes.length && bytes[q] !== 0) q += 1 + bytes[q]; return q + 1; };
      let q = 13;
      if (bytes[10] & 0x80) q += 3 * (1 << ((bytes[10] & 7) + 1));
      while (q < bytes.length) {
        const b0 = bytes[q];
        if (b0 === 0x3B) { if (q + 1 < bytes.length) res.trailing = trailingInfo(bytes, q + 1); break; }
        if (b0 === 0x21) {
          const label = bytes[q + 1];
          let r = q + 2, txt = '';
          while (r < bytes.length && bytes[r] !== 0) { if (label === 0xFE) txt += latin1(bytes.subarray(r + 1, r + 1 + bytes[r])); r += 1 + bytes[r]; }
          if (label === 0xFE && txt) res.comments.push(txt);
          q = r + 1;
        } else if (b0 === 0x2C) {
          let r = q + 10;
          if (bytes[q + 9] & 0x80) r += 3 * (1 << ((bytes[q + 9] & 7) + 1));
          q = skipSub(r + 1);
        } else break;
      }
    } else if (type === 'image/png') {
      let p = 8;
      while (p + 12 <= bytes.length) {
        const len = ((bytes[p] << 24) >>> 0) + (bytes[p + 1] << 16) + (bytes[p + 2] << 8) + bytes[p + 3];
        const t = latin1(bytes.subarray(p + 4, p + 8));
        const data = bytes.subarray(p + 8, p + 8 + len);
        if (t === 'tEXt') {
          const z = data.indexOf(0);
          res.pngText.push({ chunk: t, key: latin1(data.subarray(0, z)), value: latin1(data.subarray(z + 1)) });
        } else if (t === 'iTXt') {
          const z = data.indexOf(0);
          const compressed = data[z + 1] === 1;
          let q = z + 3;
          const lang0 = data.indexOf(0, q); q = lang0 + 1;
          const tk0 = data.indexOf(0, q); q = tk0 + 1;
          res.pngText.push({ chunk: t, key: latin1(data.subarray(0, z)), value: compressed ? '(compressé)' : utf8(data.subarray(q)) });
        } else if (t === 'zTXt') {
          const z = data.indexOf(0);
          res.pngText.push({ chunk: t, key: latin1(data.subarray(0, z)), value: '(compressé, ' + (data.length - z - 2) + ' octets)' });
        } else if (t === 'tIME' && len === 7) {
          const y = (data[0] << 8) | data[1];
          res.pngText.push({ chunk: t, key: 'Dernière modification', value: `${y}-${pad(data[2])}-${pad(data[3])} ${pad(data[4])}:${pad(data[5])}:${pad(data[6])} UTC` });
        }
        p += 12 + len;
        if (t === 'IEND') break;
      }
      if (p < bytes.length) res.trailing = trailingInfo(bytes, p);
    }
    return res;
  }
  function pad(n) { return String(n).padStart(2, '0'); }

  function trailingInfo(bytes, offset) {
    const data = bytes.subarray(offset);
    return { offset, length: data.length, type: detectType(data), preview: latin1(data.subarray(0, 120)).replace(/[^\x20-\x7E]/g, '.') };
  }

  // Cherche une clé dans tous les segments.
  function pick(segments, ...keys) {
    for (const k of keys) for (const seg of Object.keys(segments || {})) {
      const v = segments[seg] && segments[seg][k];
      if (v !== undefined && v !== null && v !== '') return v;
    }
    return undefined;
  }

  const HIGHLIGHTS = [
    ['Appareil', (s) => [pick(s, 'Make'), pick(s, 'Model')].filter(Boolean).join(' ')],
    ['Objectif', (s) => pick(s, 'LensModel', 'Lens', 'LensInfo')],
    ['N° de série boîtier', (s) => pick(s, 'BodySerialNumber', 'SerialNumber', 'InternalSerialNumber', 'CameraSerialNumber')],
    ['N° de série objectif', (s) => pick(s, 'LensSerialNumber')],
    ['Prise de vue', (s) => pick(s, 'DateTimeOriginal', 'DateCreated')],
    ['Numérisation', (s) => pick(s, 'CreateDate', 'DateTimeDigitized')],
    ['Modification', (s) => pick(s, 'ModifyDate', 'MetadataDate')],
    ['Fuseau', (s) => pick(s, 'OffsetTimeOriginal', 'OffsetTime')],
    ['Logiciel', (s) => pick(s, 'Software', 'CreatorTool')],
    ['Ordinateur', (s) => pick(s, 'HostComputer')],
    ['Auteur', (s) => pick(s, 'Artist', 'creator', 'Creator', 'By-line', 'XPAuthor', 'OwnerName', 'CameraOwnerName')],
    ['Copyright', (s) => pick(s, 'Copyright', 'rights', 'CopyrightNotice')],
    ['Titre / légende', (s) => pick(s, 'ImageDescription', 'description', 'title', 'Caption-Abstract', 'Headline', 'XPTitle', 'XPSubject')],
    ['Commentaire', (s) => pick(s, 'UserComment', 'XPComment')],
    ['Mots-clés', (s) => pick(s, 'Keywords', 'subject', 'XPKeywords')],
    ['Lieu (IPTC/XMP)', (s) => [pick(s, 'Sub-location', 'Location'), pick(s, 'City'), pick(s, 'Province-State', 'State'), pick(s, 'Country-PrimaryLocationName', 'Country')].filter(Boolean).join(', ')],
    ['ID document', (s) => pick(s, 'DocumentID', 'OriginalDocumentID', 'InstanceID', 'ImageUniqueID')],
    ['Historique', (s) => pick(s, 'History')],
    ['Orientation', (s) => pick(s, 'Orientation')]
  ];

  function highlights(segments) {
    const rows = [];
    for (const [label, fn] of HIGHLIGHTS) {
      const v = fn(segments || {});
      if (v !== undefined && v !== null && v !== '') rows.push([label, v]);
    }
    return rows;
  }

  // Indices utiles en OSINT.
  function flags(segments, ex) {
    const f = [];
    const sw = String(pick(segments, 'Software', 'CreatorTool') || '');
    if (/photoshop|lightroom|gimp|affinity|pixelmator|snapseed|picsart|canva|facetune|paint|luminar|capture one/i.test(sw)) f.push('Logiciel de retouche détecté : ' + sw);
    const o = pick(segments, 'DateTimeOriginal'), m = pick(segments, 'ModifyDate');
    if (o && m && String(o).slice(0, 16) !== String(m).slice(0, 16)) f.push('Date de modification différente de la prise de vue');
    if (ex && ex.trailing) f.push(`Données cachées après la fin de l'image : ${ex.trailing.length} octets (${ex.trailing.type})`);
    if (ex && ex.comments.length) f.push('Commentaire intégré dans le fichier');
    if (!segments || !Object.keys(segments).length) f.push('Aucune métadonnée : image probablement nettoyée (réseau social, CDN…)');
    return f;
  }

  // WebP (RIFF) : exifr ne le lit pas. On extrait les blocs « EXIF » (TIFF) et « XMP ».
  function webpChunks(bytes) {
    const out = {};
    let p = 12;
    while (p + 8 <= bytes.length) {
      const id = latin1(bytes.subarray(p, p + 4));
      const len = (bytes[p + 4] | (bytes[p + 5] << 8) | (bytes[p + 6] << 16) | (bytes[p + 7] << 24)) >>> 0;
      let data = bytes.subarray(p + 8, p + 8 + len);
      if (id === 'EXIF') {
        // Certains outils laissent le préfixe JPEG « Exif\0\0 ».
        if (latin1(data.subarray(0, 6)) === 'Exif\0\0') data = data.subarray(6);
        out.exif = data;
      } else if (id === 'XMP ') out.xmp = data;
      p += 8 + len + (len & 1);
    }
    return out;
  }

  // XMP isolé (sans conteneur lisible par exifr) : lu comme un fichier .xmp.
  async function parseXmpText(text) {
    try {
      const r = await root.exifr.sidecar(new TextEncoder().encode(text), { mergeOutput: false }, 'xmp');
      if (r) delete r.xmlns;
      return r || {};
    } catch (e) { return {}; }
  }

  async function analyze(bytes) {
    const type = detectType(bytes);
    let segments = {}, gps = null, thumb = null, error = null;
    let source = bytes;
    if (type === 'image/webp') {
      const c = webpChunks(bytes);
      source = c.exif || null;
      if (c.xmp) Object.assign(segments, await parseXmpText(utf8(c.xmp)));
    }
    if (source) {
      try { Object.assign(segments, (await root.exifr.parse(source, EXIFR_OPTIONS)) || {}); }
      catch (e) {
        // Format que exifr ne connaît pas (GIF, BMP…) : pas une erreur, on lit au moins le XMP brut.
        if (/unknown file format/i.test(e.message || '')) source = null;
        else error = e.message || String(e);
      }
    }
    if (source) {
      try { gps = await root.exifr.gps(source); } catch (e) { /* pas de GPS */ }
      try { thumb = await root.exifr.thumbnail(source); } catch (e) { /* pas de miniature */ }
    }
    if (!Object.keys(segments).length) {
      for (const x of rawXmp(bytes)) Object.assign(segments, await parseXmpText(x));
    }
    const ex = extras(bytes, type);
    return { type, size: bytes.length, segments, gps: gps && isFinite(gps.latitude) ? gps : null, thumb: thumb || null, xmpRaw: rawXmp(bytes), extras: ex, highlights: highlights(segments), flags: flags(segments, ex), error };
  }

  root.UatuAnalysis = { analyze, detectType, extras, rawXmp, highlights, flags };
})(typeof self !== 'undefined' ? self : globalThis);
