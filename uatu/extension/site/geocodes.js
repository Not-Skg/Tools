// Uatu — codes de localisation : reconnaissance, décodage et conversions, entièrement en local.
// Formats : coordonnées décimales, DMS / degrés-minutes, what3words (///mot.mot.mot), plus codes Google (Open Location Code),
// geohash, MGRS / UTM, locator Maidenhead, liens de cartes (Google Maps, OSM, Apple Plans, geohash.org, plus.codes).
// what3words ne se décode pas sans leur API : le code est ouvert sur leur site.
(function (root) {
  'use strict';
  const enc = encodeURIComponent;
  const round = (x, n) => Math.round(x * 10 ** n) / 10 ** n;
  const validLL = (lat, lon) => isFinite(lat) && isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0);

  // --- Geohash ---
  const GH = '0123456789bcdefghjkmnpqrstuvwxyz';
  function geohashDecode(s) {
    let even = true, lat = [-90, 90], lon = [-180, 180];
    for (const c of s.toLowerCase()) {
      const v = GH.indexOf(c);
      if (v < 0) return null;
      for (let b = 4; b >= 0; b--) {
        const r = even ? lon : lat, mid = (r[0] + r[1]) / 2;
        if ((v >> b) & 1) r[0] = mid; else r[1] = mid;
        even = !even;
      }
    }
    return { lat: (lat[0] + lat[1]) / 2, lon: (lon[0] + lon[1]) / 2, err: Math.max(lat[1] - lat[0], lon[1] - lon[0]) / 2 };
  }
  function geohashEncode(lat, lon, len) {
    let even = true, la = [-90, 90], lo = [-180, 180], bit = 0, ch = 0, out = '';
    while (out.length < (len || 9)) {
      const r = even ? lo : la, v = even ? lon : lat, mid = (r[0] + r[1]) / 2;
      if (v >= mid) { ch = (ch << 1) | 1; r[0] = mid; } else { ch <<= 1; r[1] = mid; }
      even = !even;
      if (++bit === 5) { out += GH[ch]; bit = 0; ch = 0; }
    }
    return out;
  }

  // --- Plus codes (Open Location Code) ---
  const OLC = '23456789CFGHJMPQRVWX';
  const RES = [20, 1, 0.05, 0.0025, 0.000125];
  function olcDecode(code) {
    const c = code.toUpperCase().replace('+', '').replace(/0+$/, '');
    if (c.length < 8 || [...c].some((x) => OLC.indexOf(x) < 0)) return null;
    let lat = -90, lon = -180, h = 0, w = 0;
    for (let i = 0; i < Math.min(10, c.length); i += 2) {
      h = RES[i / 2]; w = RES[i / 2];
      lat += OLC.indexOf(c[i]) * h;
      lon += OLC.indexOf(c[i + 1] || '2') * w;
    }
    for (let i = 10; i < c.length; i++) {
      h /= 5; w /= 4;
      const v = OLC.indexOf(c[i]);
      lat += Math.floor(v / 4) * h; lon += (v % 4) * w;
    }
    return { lat: lat + h / 2, lon: lon + w / 2, err: Math.max(h, w) / 2 };
  }
  function olcEncode(lat, lon) {
    lat = Math.min(89.9999999, Math.max(-90, lat)) + 90;
    lon = ((lon + 180) % 360 + 360) % 360;
    let out = '';
    for (const r of RES) {
      const a = Math.floor(lat / r + 1e-9), b = Math.floor(lon / r + 1e-9);
      out += OLC[a] + OLC[b]; lat -= a * r; lon -= b * r;
      if (out.length === 8) out += '+';
    }
    const row = Math.floor(lat / (0.000125 / 5)), col = Math.floor(lon / (0.000125 / 4));
    return out + OLC[Math.min(19, row * 4 + col)];
  }

  // --- UTM / MGRS (WGS84) ---
  const A = 6378137, E2 = 0.00669438, K0 = 0.9996, EP2 = E2 / (1 - E2);
  const mArc = (p) => A * ((1 - E2 / 4 - 3 * E2 ** 2 / 64 - 5 * E2 ** 3 / 256) * p - (3 * E2 / 8 + 3 * E2 ** 2 / 32 + 45 * E2 ** 3 / 1024) * Math.sin(2 * p) + (15 * E2 ** 2 / 256 + 45 * E2 ** 3 / 1024) * Math.sin(4 * p) - (35 * E2 ** 3 / 3072) * Math.sin(6 * p));
  function toUtm(lat, lon) {
    const zone = Math.min(60, Math.floor((lon + 180) / 6) + 1);
    const p = lat * Math.PI / 180, l0 = ((zone - 1) * 6 - 180 + 3) * Math.PI / 180;
    const N = A / Math.sqrt(1 - E2 * Math.sin(p) ** 2), T = Math.tan(p) ** 2, C = EP2 * Math.cos(p) ** 2, Aa = Math.cos(p) * (lon * Math.PI / 180 - l0);
    const e = K0 * N * (Aa + (1 - T + C) * Aa ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * EP2) * Aa ** 5 / 120) + 500000;
    let n = K0 * (mArc(p) + N * Math.tan(p) * (Aa * Aa / 2 + (5 - T + 9 * C + 4 * C * C) * Aa ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * EP2) * Aa ** 6 / 720));
    if (lat < 0) n += 10000000;
    return { zone, e, n, south: lat < 0 };
  }
  function fromUtm(zone, e, n, south) {
    const x = e - 500000, y = south ? n - 10000000 : n;
    const mu = (y / K0) / (A * (1 - E2 / 4 - 3 * E2 ** 2 / 64 - 5 * E2 ** 3 / 256));
    const e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
    const p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu) + (151 * e1 ** 3 / 96) * Math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
    const N1 = A / Math.sqrt(1 - E2 * Math.sin(p1) ** 2), T1 = Math.tan(p1) ** 2, C1 = EP2 * Math.cos(p1) ** 2;
    const R1 = A * (1 - E2) / (1 - E2 * Math.sin(p1) ** 2) ** 1.5, D = x / (N1 * K0);
    const lat = p1 - (N1 * Math.tan(p1) / R1) * (D * D / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * EP2) * D ** 4 / 24 + (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * EP2 - 3 * C1 * C1) * D ** 6 / 720);
    const lon = (D - (1 + 2 * T1 + C1) * D ** 3 / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * EP2 + 24 * T1 * T1) * D ** 5 / 120) / Math.cos(p1);
    return { lat: lat * 180 / Math.PI, lon: (zone - 1) * 6 - 180 + 3 + lon * 180 / Math.PI };
  }
  const BANDS = 'CDEFGHJKLMNPQRSTUVWX';
  const COLS = 'ABCDEFGHJKLMNPQRSTUVWXYZ', ROWS = 'ABCDEFGHJKLMNPQRSTUV';
  const MIN_N = { C: 1.1e6, D: 2.0e6, E: 2.8e6, F: 3.7e6, G: 4.6e6, H: 5.5e6, J: 6.4e6, K: 7.3e6, L: 8.2e6, M: 9.1e6, N: 0, P: 0.8e6, Q: 1.7e6, R: 2.6e6, S: 3.5e6, T: 4.4e6, U: 5.3e6, V: 6.2e6, W: 7.0e6, X: 7.9e6 };
  function mgrsEncode(lat, lon) {
    if (lat < -80 || lat > 84) return '';
    const u = toUtm(lat, lon), set = u.zone % 6 || 6;
    const band = BANDS[Math.min(19, Math.floor((lat + 80) / 8))];
    const colOrigin = [0, 8, 16][(set - 1) % 3];
    const col = COLS[(colOrigin + Math.floor(u.e / 1e5) - 1 + 24) % 24];
    const row = ROWS[(Math.floor(u.n / 1e5) % 20 + (set % 2 === 0 ? 5 : 0)) % 20];
    const pad = (v) => String(Math.floor(v % 1e5)).padStart(5, '0');
    return `${u.zone}${band} ${col}${row} ${pad(u.e)} ${pad(u.n)}`;
  }
  function mgrsDecode(s) {
    const m = s.toUpperCase().replace(/\s+/g, '').match(/^(\d{1,2})([C-HJ-NP-X])([A-HJ-NP-Z])([A-HJ-NP-V])(\d{2,10})$/);
    if (!m || m[5].length % 2) return null;
    const zone = +m[1], band = m[2], set = zone % 6 || 6;
    if (zone < 1 || zone > 60) return null;
    const half = m[5].length / 2, prec = 10 ** (5 - half);
    const colOrigin = [0, 8, 16][(set - 1) % 3];
    const e100 = ((COLS.indexOf(m[3]) - colOrigin + 24) % 24 + 1) * 1e5;
    let n100 = ((ROWS.indexOf(m[4]) - (set % 2 === 0 ? 5 : 0) + 20) % 20) * 1e5;
    while (n100 < MIN_N[band]) n100 += 2e6;
    const e = e100 + (+m[5].slice(0, half)) * prec + prec / 2, n = n100 + (+m[5].slice(half)) * prec + prec / 2;
    const r = fromUtm(zone, e, n, band < 'N');
    return { ...r, err: prec / 2 / 111000 };
  }
  function utmDecode(s) {
    const m = s.toUpperCase().match(/^(\d{1,2})\s*([C-HJ-NP-X])\s+(\d{5,7}(?:\.\d+)?)\s*(?:M?E)?\s+(\d{6,8}(?:\.\d+)?)\s*(?:M?N)?$/);
    if (!m) return null;
    return fromUtm(+m[1], +m[3], +m[4], m[2] < 'N');
  }

  // --- Maidenhead (radioamateurs) ---
  function maidenheadDecode(s) {
    const m = s.match(/^([A-R]{2})(\d{2})([A-X]{2})?(\d{2})?$/i);
    if (!m) return null;
    let lon = -180 + (m[1].toUpperCase().charCodeAt(0) - 65) * 20 + (+m[2][0]) * 2, lat = -90 + (m[1].toUpperCase().charCodeAt(1) - 65) * 10 + (+m[2][1]);
    let w = 2, h = 1;
    if (m[3]) { w = 2 / 24; h = 1 / 24; lon += (m[3].toUpperCase().charCodeAt(0) - 65) * w; lat += (m[3].toUpperCase().charCodeAt(1) - 65) * h; }
    if (m[4]) { w /= 10; h /= 10; lon += (+m[4][0]) * w; lat += (+m[4][1]) * h; }
    return { lat: lat + h / 2, lon: lon + w / 2, err: Math.max(w, h) / 2 };
  }
  function maidenheadEncode(lat, lon) {
    lon += 180; lat += 90;
    const f = String.fromCharCode(65 + Math.floor(lon / 20), 65 + Math.floor(lat / 10));
    const sq = `${Math.floor((lon % 20) / 2)}${Math.floor(lat % 10)}`;
    const sub = String.fromCharCode(97 + Math.floor((lon % 2) * 12), 97 + Math.floor((lat % 1) * 24));
    return f + sq + sub;
  }

  // --- Degrés minutes secondes ---
  const toDms = (v, pos, neg) => {
    const a = Math.abs(v), d = Math.floor(a), mf = (a - d) * 60, m = Math.floor(mf), s = round((mf - m) * 60, 1);
    return `${d}°${String(m).padStart(2, '0')}'${s.toFixed(1).padStart(4, '0')}"${v >= 0 ? pos : neg}`;
  };
  const NUM = '(\\d{1,3}(?:[.,]\\d+)?)';
  // « d » seul ne vaut un degré que suivi de minutes (48d51m) : sinon « 1 de », « 2 décembre » ou « 3D » feraient de faux lieux.
  const DMS_PART = new RegExp(`(?:(?<![a-zà-ÿ])(nord|north|sud|south|ouest|west|est|east|[NSEWO]))?\\s*(?<![\\d.,])${NUM}\\s*(?:[°º˚]|deg(?![a-z])|d(?=\\s*\\d{1,2}(?:[.,]\\d+)?\\s*['′’´m]))\\s*(?:${NUM}\\s*['′’´m]\\s*)?(?:${NUM}\\s*(?:["″”]|''|’’|′′|s(?![a-zà-ÿ]))\\s*)?`, 'gi');
  // Hémisphère écrit après la valeur : un mot entier (« nord »), ou une lettre qui ne commence pas un autre mot
  // (« 2°19' Opéra » n'est pas à l'Ouest). « 0°7'WLondres » (cellules collées) reste lu W.
  const HEMI_WORD = /^\s*(nord|north|sud|south|ouest|west|est|east)(?![a-zà-ÿ])/i;
  const HEMI_LETTER = /^\s*([NSEWOnsewo])(?![A-Za-zÀ-ÿ])|^\s*([NSEWO])(?=[A-ZÀ-Þ][a-zß-ÿ])/;
  const hemiAfter = (s) => { const m = s.match(HEMI_WORD) || s.match(HEMI_LETTER); return m && { len: m[0].length, h: (m[1] || m[2])[0] }; };
  // Secondes sans leur signe (« 48°51'30 2°17'40 »). null : pas de nombre après les minutes ; bad : nombre collé qui n'est pas des secondes.
  function bareSeconds(done, tail, minutes) {
    const m = tail.match(/^\d+(?:[.,]\d+)?/), glued = !/\s$/.test(done);
    if (!m) return null;
    const n = m[0];
    if (/^\s*(?:[°º˚]|deg(?![a-z]))/.test(tail.slice(n.length))) return null; // ce nombre commence la valeur suivante
    const v = +n.replace(',', '.');
    return v < 60 && !/[.,]/.test(minutes) ? { v, len: n.length, spaced: !glued } : glued ? { bad: true } : null;
  }
  function parseDmsPair(text) {
    const parts = [];
    DMS_PART.lastIndex = 0;
    for (let m; (m = DMS_PART.exec(text));) {
      const plain = { raw: m[0], end: DMS_PART.lastIndex };
      const bare = m[3] && !m[4] ? bareSeconds(m[0], text.slice(DMS_PART.lastIndex), m[3]) : null;
      if (bare && bare.v !== undefined) { DMS_PART.lastIndex += bare.len; m[0] = text.slice(m.index, DMS_PART.lastIndex); }
      // « N 48°51' W 2°17' » : la lettre qui suit appartient à la valeur suivante.
      const after = m[1] ? null : hemiAfter(text.slice(DMS_PART.lastIndex, DMS_PART.lastIndex + 40));
      if (after) { m[0] = text.slice(m.index, DMS_PART.lastIndex + after.len); DMS_PART.lastIndex += after.len; }
      // Deux valeurs loin l'une de l'autre dans un texte ne forment pas une paire.
      if (parts.length && m.index - parts[0].index - parts[0].len > 40) parts.length = 0;
      // « 48°51'30 S » : S majuscule après les secondes = Sud, sauf dans « 48D51M30S ».
      const south = m[4] && !after && /\dS$|\d\sS$/.test(m[0].trim()) && !/\dM/.test(m[0]);
      const hemi = (m[1] ? m[1][0] : after ? after.h : south ? 'S' : '').toUpperCase();
      // Sans hémisphère, des mots entre les deux valeurs (« 3° toutes les 10 minutes, puis 120° ») : pas une paire.
      if (parts.length && !hemi && !parts[0].hemi && /[a-zà-ÿ]/i.test(text.slice(parts[0].index + parts[0].len, m.index).replace(/\b(?:longitude|long|lon|lng|et|and)\b/gi, ''))) parts.length = 0;
      // Deux latitudes ou deux longitudes de suite : ce n'est pas une paire non plus.
      if (parts.length && hemi && parts[0].hemi && /[NS]/.test(hemi) === /[NS]/.test(parts[0].hemi)) parts.length = 0;
      const v = (+m[2].replace(',', '.')) + (m[3] ? +m[3].replace(',', '.') / 60 : 0) + (m[4] ? +m[4].replace(',', '.') / 3600 : 0);
      const part = { v: v + (bare && bare.v ? bare.v / 3600 : 0), hemi, index: m.index, len: m[0].length, raw: m[0], sec: !!m[4] || !!(bare && !bare.bad), spaced: !!(bare && bare.spaced), bad: !!(bare && bare.bad) || (/[.,]/.test(m[2]) && !!m[3]) }; // « 30,2°17' » : des degrés à virgule n'ont pas de minutes
      const first = parts[0];
      if (first) {
        // Un nombre resté entre deux valeurs sans hémisphère : lecture incomplète. Mieux vaut ne rien montrer qu'un point à côté.
        const left = !(first.hemi && hemi) && /\d/.test(text.slice(first.index + first.len, m.index));
        // Secondes séparées par une espace : crues seulement si les deux valeurs en ont.
        if (first.bad || part.bad || left || (first.spaced && !part.sec)) parts.length = 0;
        else if (part.spaced && !first.sec) { part.v = v; part.len = plain.raw.length; }
      }
      parts.push(part);
      if (parts.length === 2) break;
    }
    if (parts.length < 2) return null;
    let [a, b] = parts;
    if (/[EWO]/.test(a.hemi) || /[NS]/.test(b.hemi)) [a, b] = [b, a];
    const lat = /S/.test(a.hemi) ? -a.v : a.v, lon = /[WO]/.test(b.hemi) ? -b.v : b.v;
    if (!validLL(lat, lon)) return null;
    return { lat, lon, start: Math.min(parts[0].index, parts[1].index), end: Math.max(parts[0].index + parts[0].len, parts[1].index + parts[1].len) };
  }

  // --- Reconnaissance ---
  // strict : texte de page (évite les faux positifs) ; sinon : sélection faite à la main (accepte geohash, Maidenhead, w3w sans ///).
  function findAll(text, opts) {
    const strict = !opts || opts.strict !== false;
    const res = [];
    const seen = new Set();
    const push = (kind, raw, r, extra) => {
      const key = kind + ':' + raw.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      res.push({ kind, raw: raw.trim(), lat: r && r.lat, lon: r && r.lon, err: r && r.err, ...extra });
    };
    if (!text) return res;
    const t = String(text);
    // Liens de cartes
    for (const m of t.matchAll(/https?:\/\/[^\s"'<>]+/g)) {
      const u = m[0];
      let mm;
      if (/google\.[a-z.]+\/maps|maps\.google\.|goo\.gl\/maps|maps\.app\.goo\.gl/.test(u)) {
        if ((mm = u.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/)) || (mm = u.match(/[?&](?:q|ll|query|destination|center|daddr|viewpoint)=(-?\d{1,2}\.\d+)(?:,|%2C)\s*(-?\d{1,3}\.\d+)/i)) || (mm = u.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/))) push('lien Google Maps', u, { lat: +mm[1], lon: +mm[2] });
        else if ((mm = u.match(/!2d(-?\d{1,3}\.\d+)!3d(-?\d{1,2}\.\d+)/))) push('carte Google intégrée', u, { lat: +mm[2], lon: +mm[1] });
        else if (/[?&](?:q|query)=|\/place\//.test(u)) push('lien Google Maps (adresse)', u, null, { url: u });
      } else if (/openstreetmap\.org/.test(u)) {
        if ((mm = u.match(/mlat=(-?\d+\.\d+).*?mlon=(-?\d+\.\d+)/)) || (mm = u.match(/#map=\d+\/(-?\d+\.\d+)\/(-?\d+\.\d+)/))) push('lien OpenStreetMap', u, { lat: +mm[1], lon: +mm[2] });
      } else if (/maps\.apple\.com/.test(u) && (mm = u.match(/[?&](?:ll|sll|q)=(-?\d+\.\d+),(-?\d+\.\d+)/))) push('lien Apple Plans', u, { lat: +mm[1], lon: +mm[2] });
      else if ((mm = u.match(/(?:what3words\.com|w3w\.co)\/(?:\/\/\/)?([\p{L}]+\.[\p{L}]+\.[\p{L}]+)/u))) push('what3words', '///' + decodeURIComponent(mm[1]), null, { w3w: decodeURIComponent(mm[1]) });
      else if ((mm = u.match(/geohash\.org\/([0-9b-hjkmnp-z]{4,12})/))) push('geohash', mm[1], geohashDecode(mm[1]));
      else if ((mm = u.match(/plus\.codes\/([23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3})/i))) push('plus code', mm[1], olcDecode(mm[1]));
    }
    const noUrl = t.replace(/https?:\/\/[^\s"'<>]+/g, ' ');
    // what3words
    for (const m of noUrl.matchAll(/\/\/\/\s?([\p{L}]{2,}\.[\p{L}]{2,}\.[\p{L}]{2,})/gu)) push('what3words', '///' + m[1], null, { w3w: m[1] });
    // plus codes complets (les codes courts « V75V+8Q Paris » sont ouverts dans Google Maps)
    for (const m of noUrl.matchAll(/(?<![\w+])([23456789CFGHJMPQRVWX]{8}\+[23456789CFGHJMPQRVWX]{2,3})(?![\w+])/gi)) push('plus code', m[1].toUpperCase(), olcDecode(m[1]));
    for (const m of noUrl.matchAll(/(?<![\w+])([23456789CFGHJMPQRVWX]{4,6}\+[23456789CFGHJMPQRVWX]{2,3})(?:[ ,]+(\p{Lu}[\p{L}'-]{1,30}(?: \p{Lu}[\p{L}'-]{1,30})?))?/gu)) if (m[1].indexOf('+') < 8) push('plus code court', m[0].trim(), null, { url: `https://www.google.com/maps/search/${enc(m[0].trim())}` });
    // MGRS / UTM
    for (const m of noUrl.matchAll(/(?<![\w])(\d{1,2}[C-HJ-NP-X]\s?[A-HJ-NP-Z][A-HJ-NP-V]\s?(?:\d{5}\s?\d{5}|\d{4}\s?\d{4}|\d{3}\s?\d{3}))(?![\w])/g)) { const r = mgrsDecode(m[1]); if (r && validLL(r.lat, r.lon)) push('MGRS', m[1], r); }
    for (const m of noUrl.matchAll(/(?<![\w])(\d{1,2}\s?[C-HJ-NP-X]\s+\d{6}(?:\.\d+)?\s*m?E?\s+\d{7}(?:\.\d+)?\s*m?N?)(?![\w])/g)) { const r = utmDecode(m[1].replace(/m?E|m?N/g, ' ').replace(/\s+/g, ' ').trim()); if (r && validLL(r.lat, r.lon)) push('UTM', m[1], r); }
    // DMS / degrés-minutes (deux valeurs avec °)
    let rest = noUrl, guard = 0;
    while (guard++ < 20) {
      const r = parseDmsPair(rest);
      if (!r) break;
      push('degrés minutes secondes', rest.slice(r.start, r.end), r);
      rest = rest.slice(r.end);
    }
    // Décimales : « 48.8566, 2.3522 » ou « 48.8566 N 2.3522 E »
    for (const m of noUrl.matchAll(/(?<![\d.\w-])(-?\d{1,2}[.,]\d{3,})\s*°?\s*((?:nord|north|sud|south|[NS])(?![a-zà-ÿ]))?\s*[,;/ ]\s*(-?\d{1,3}[.,]\d{3,})\s*°?\s*((?:ouest|west|est|east|[EWO])(?![a-zà-ÿ]))?(?![\d.])/gi)) {
      if (m[1].includes(',') && !/[ ;/]/.test(m[0].slice(m[1].length, m[0].length - m[3].length))) continue; // « 48,85,2,35 » ambigu
      let lat = +m[1].replace(',', '.'), lon = +m[3].replace(',', '.');
      if (m[2] && /S/i.test(m[2])) lat = -Math.abs(lat);
      if (m[4] && /[WO]/i.test(m[4])) lon = -Math.abs(lon);
      if (validLL(lat, lon)) push('coordonnées décimales', m[0], { lat, lon });
    }
    if (!strict) {
      const s = t.trim();
      if (/^[0-9b-hjkmnp-z]{4,12}$/.test(s) && !/^\d+$/.test(s) && !res.length) push('geohash', s, geohashDecode(s));
      if (/^[A-R]{2}\d{2}([A-X]{2}(\d{2})?)?$/i.test(s)) push('locator Maidenhead', s, maidenheadDecode(s));
      if (/^[\p{L}]{2,}\.[\p{L}]{2,}\.[\p{L}]{2,}$/u.test(s) && !/^www\.|\.(com|fr|org|net|io|eu|de|uk|be|ch|ca|info|gouv|edu|gov|co|app|dev|html?|php)$/i.test(s) && !res.length) push('what3words', '///' + s, null, { w3w: s });
    }
    return res;
  }

  // --- Conversions et liens ---
  function convert(lat, lon) {
    return [
      ['Décimal', `${round(lat, 6)}, ${round(lon, 6)}`],
      ['DMS', `${toDms(lat, 'N', 'S')} ${toDms(lon, 'E', 'W')}`],
      ['Plus code', olcEncode(lat, lon)],
      ['Geohash', geohashEncode(lat, lon, 9)],
      ['MGRS', mgrsEncode(lat, lon)],
      ['Maidenhead', maidenheadEncode(lat, lon)]
    ].filter(([, v]) => v);
  }
  // date « AAAA-MM-JJ » et heure « HH:MM » facultatives : aujourd'hui à midi par défaut.
  function sunCalcUrl(lat, lon, date, time) {
    const now = new Date(), p2 = (n) => String(n).padStart(2, '0');
    const d = /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? date : `${now.getFullYear()}-${p2(now.getMonth() + 1)}-${p2(now.getDate())}`;
    return `https://www.suncalc.org/#/${lat.toFixed(5)},${lon.toFixed(5)},17/${d.replace(/-/g, '.')}/${/^\d{2}:\d{2}/.test(time || '') ? time.slice(0, 5) : '12:00'}/1/3`;
  }
  function mapLinks(item) {
    if (item.lat == null) {
      if (item.w3w) return [{ name: 'what3words', url: `https://what3words.com/${enc(item.w3w)}` }];
      if (item.url) return [{ name: 'Google Maps', url: item.url }];
      return [];
    }
    const ll = `${round(item.lat, 6)},${round(item.lon, 6)}`;
    return [
      { name: 'Google Maps', url: `https://www.google.com/maps/search/?api=1&query=${ll}` },
      { name: 'Street View', url: `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${ll}` },
      { name: 'OpenStreetMap', url: `https://www.openstreetmap.org/?mlat=${round(item.lat, 6)}&mlon=${round(item.lon, 6)}#map=17/${round(item.lat, 6)}/${round(item.lon, 6)}` },
      { name: 'Google Earth', url: `https://earth.google.com/web/search/${ll}` },
      { name: 'what3words', url: `https://what3words.com/${ll}` },
      { name: 'SunCalc', url: sunCalcUrl(item.lat, item.lon), title: 'Position du soleil et direction des ombres à cet endroit' },
      { name: 'ADS-B Exchange', url: `https://globe.adsbexchange.com/?lat=${round(item.lat, 4)}&lon=${round(item.lon, 4)}&zoom=11`, title: 'Avions autour de ce point, en direct (bouton Replay pour une date passée)' },
      { name: 'Overpass Turbo', url: `https://overpass-turbo.eu/?C=${round(item.lat, 5)};${round(item.lon, 5)};16`, title: 'Requêtes OpenStreetMap centrées ici' },
      { name: 'findthatspot', url: 'https://www.findthatspot.io/', title: 'Trouver un endroit par combinaison d\'objets (église + pont + rivière…), dans le monde entier' },
      { name: 'movie-locations', url: 'https://movie-locations.com/', title: 'Lieux de tournage, classés par film : utile si l\'image vient d\'un film ou d\'une série' }
    ];
  }
  const embedUrl = (lat, lon, span) => { const d = span || 0.006; return `https://www.openstreetmap.org/export/embed.html?bbox=${lon - d},${lat - d / 2},${lon + d},${lat + d / 2}&layer=mapnik&marker=${lat},${lon}`; };

  root.UATU_GEO = { findAll, convert, mapLinks, embedUrl, sunCalcUrl, geohashDecode, geohashEncode, olcDecode, olcEncode, mgrsDecode, mgrsEncode, utmDecode, maidenheadDecode, maidenheadEncode, toUtm, fromUtm };
})(typeof self !== 'undefined' ? self : this);
