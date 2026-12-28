// Uatu — Lieux : distance, azimut et coordonnées mal tapées. Tout est local.
// Chargé seulement par geo.html : cette lecture tolérante ne sert qu'à ce qui est saisi ou sélectionné,
// jamais à l'analyse automatique d'une page (qui utilise geocodes.js seul).
(function (root) {
  'use strict';
  const RAD = Math.PI / 180;
  const A = 6378137, F = 1 / 298.257223563, B = A * (1 - F), R = 6371008.8;
  const norm360 = (d) => ((d % 360) + 360) % 360;
  const normLon = (d) => { const x = ((d + 180) % 360 + 360) % 360 - 180; return x === -180 ? 180 : x; };

  // --- Sphère (ce que calculent beaucoup de sites) ---
  function sphere(a, b) {
    const p1 = a.lat * RAD, p2 = b.lat * RAD, dl = (b.lon - a.lon) * RAD;
    const h = Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
    const az = (q1, q2, d) => norm360(Math.atan2(Math.sin(d) * Math.cos(q2), Math.cos(q1) * Math.sin(q2) - Math.sin(q1) * Math.cos(q2) * Math.cos(d)) / RAD);
    return { dist: 2 * R * Math.asin(Math.min(1, Math.sqrt(h))), az: az(p1, p2, dl), back: az(p2, p1, -dl) };
  }

  // Point atteint depuis a en partant à l'azimut az (degrés) sur dist mètres.
  function sphereDirect(a, az, dist) {
    const p = a.lat * RAD, t = az * RAD, d = dist / R;
    const lat = Math.asin(Math.sin(p) * Math.cos(d) + Math.cos(p) * Math.sin(d) * Math.cos(t));
    return { lat: lat / RAD, lon: normLon(a.lon + Math.atan2(Math.sin(t) * Math.sin(d) * Math.cos(p), Math.cos(d) - Math.sin(p) * Math.sin(lat)) / RAD) };
  }

  // --- Ellipsoïde WGS84 (Vincenty) ---
  function series(cos2Alpha) {
    const u2 = cos2Alpha * (A * A - B * B) / (B * B);
    return [1 + u2 / 16384 * (4096 + u2 * (-768 + u2 * (320 - 175 * u2))), u2 / 1024 * (256 + u2 * (-128 + u2 * (74 - 47 * u2)))];
  }
  const deltaSigma = (b, s, c, m) => b * s * (m + b / 4 * (c * (-1 + 2 * m * m) - b / 6 * m * (-3 + 4 * s * s) * (-3 + 4 * m * m)));
  // Distance en mètres, azimut au départ et azimut retour. Points presque opposés : repli sur la sphère.
  function inverse(a, b) {
    if (Math.abs(a.lat - b.lat) < 1e-12 && Math.abs(normLon(a.lon - b.lon)) < 1e-12) return { dist: 0, az: null, back: null };
    const U1 = Math.atan((1 - F) * Math.tan(a.lat * RAD)), U2 = Math.atan((1 - F) * Math.tan(b.lat * RAD));
    const L = normLon(b.lon - a.lon) * RAD, s1 = Math.sin(U1), c1 = Math.cos(U1), s2 = Math.sin(U2), c2 = Math.cos(U2);
    let lam = L;
    for (let i = 0; i < 200; i++) {
      const sl = Math.sin(lam), cl = Math.cos(lam);
      const ss = Math.hypot(c2 * sl, c1 * s2 - s1 * c2 * cl), cs = s1 * s2 + c1 * c2 * cl, sig = Math.atan2(ss, cs);
      if (ss === 0) break;
      const sa = c1 * c2 * sl / ss, ca2 = 1 - sa * sa, m = ca2 ? cs - 2 * s1 * s2 / ca2 : 0;
      const C = F / 16 * ca2 * (4 + F * (4 - 3 * ca2)), prev = lam;
      lam = L + (1 - C) * F * sa * (sig + C * ss * (m + C * cs * (-1 + 2 * m * m)));
      if (Math.abs(lam) > Math.PI) break;
      if (Math.abs(lam - prev) < 1e-12) {
        const [k, q] = series(ca2);
        return { dist: B * k * (sig - deltaSigma(q, ss, cs, m)), az: norm360(Math.atan2(c2 * sl, c1 * s2 - s1 * c2 * cl) / RAD), back: norm360(Math.atan2(c1 * sl, -s1 * c2 + c1 * s2 * cl) / RAD + 180) };
      }
    }
    return { ...sphere(a, b), approx: true };
  }
  function direct(a, az, dist) {
    const a1 = az * RAD, tU = (1 - F) * Math.tan(a.lat * RAD), cU = 1 / Math.sqrt(1 + tU * tU), sU = tU * cU;
    const s1 = Math.atan2(tU, Math.cos(a1)), sa = cU * Math.sin(a1), ca2 = 1 - sa * sa, [k, q] = series(ca2);
    let sig = dist / (B * k), ss, cs, m;
    for (let i = 0; i < 200; i++) {
      m = Math.cos(2 * s1 + sig); ss = Math.sin(sig); cs = Math.cos(sig);
      const next = dist / (B * k) + deltaSigma(q, ss, cs, m), done = Math.abs(next - sig) < 1e-12;
      sig = next;
      if (done) break;
    }
    m = Math.cos(2 * s1 + sig); ss = Math.sin(sig); cs = Math.cos(sig);
    const x = sU * ss - cU * cs * Math.cos(a1);
    const lat = Math.atan2(sU * cs + cU * ss * Math.cos(a1), (1 - F) * Math.hypot(sa, x));
    const lam = Math.atan2(ss * Math.sin(a1), cU * cs - sU * ss * Math.cos(a1)), C = F / 16 * ca2 * (4 + F * (4 - 3 * ca2));
    const L = lam - (1 - C) * F * sa * (sig + C * ss * (m + C * cs * (-1 + 2 * m * m)));
    return { lat: lat / RAD, lon: normLon(a.lon + L / RAD) };
  }
  // Points le long du trajet (pour un tracé), longitudes continues même au passage de l'antiméridien.
  function path(a, az, dist) {
    const n = Math.min(64, Math.max(1, Math.ceil(dist / 100000))), out = [[a.lon, a.lat]];
    for (let i = 1; i <= n; i++) { const p = sphereDirect(a, az, dist * i / n), prev = out[i - 1][0]; out.push([prev + normLon(p.lon - prev), p.lat]); }
    return out;
  }

  // --- Points cardinaux ---
  const ROSE = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
  const cardinal = (az) => ROSE[Math.round(norm360(az) / 22.5) % 16];
  const letters = (s) => s.replace(/\b(?:nord|north)\b/gi, 'N').replace(/\b(?:sud|south)\b/gi, 'S').replace(/\b(?:ouest|west)\b/gi, 'O').replace(/\b(?:est|east)\b/gi, 'E');

  // --- Azimut et distance écrits à la main : « 246° 1919.48 km », « 124 ➡️ 659 », « 5 km au nord-est » ---
  const UNIT = { km: 1000, kilometre: 1000, kilometres: 1000, m: 1, metre: 1, metres: 1, mi: 1609.344, mile: 1609.344, miles: 1609.344, nm: 1852, mn: 1852, nautique: 1852, nautiques: 1852 };
  const N1 = '(\\d+(?:[.,]\\d+)?)', U = '(kilom[eè]tres?|km|m[eè]tres?|miles?|nautiques?|mi|nm|mn|m)';
  const num = (s) => parseFloat(String(s).replace(',', '.'));
  const unit = (s) => UNIT[s.toLowerCase().replace(/è/g, 'e')];
  function parseLeg(text) {
    let s = letters(String(text).trim().replace(/(\d)[\u00a0\u202f](?=\d{3}(?!\d))/g, '$1')).replace(/\b(?:azimut|cap|distance|vers|au|à|le|l')(?=[\s:])\s*:?/gi, ' ').trim();
    const ok = (az, d, u) => (az >= 0 && az <= 360 && d > 0 && d * u <= 20037508 ? { az: norm360(az), dist: d * u } : null);
    const arrow = '\\s*(?:(?:->|=>|→|➡\\ufe0f?|⇾|⇒|>|:|;|\\/|,(?=\\s))\\s*)', DEG = '\\s*(?:°|º|˚|deg(?:r[eé]s?)?)\\s*';
    let m;
    if ((m = s.match(new RegExp(`^${N1}(?:${DEG})?(?:${arrow}|\\s+|(?<=\\D))${U}?\\s*${N1}\\s*${U}$`, 'i'))) && !m[2]) return ok(num(m[1]), num(m[3]), unit(m[4]));
    if ((m = s.match(new RegExp(`^${N1}\\s*${U}[\\s,;:@à]+${N1}(?:${DEG})?$`, 'i')))) return ok(num(m[3]), num(m[1]), unit(m[2]));
    // Sans unité : des kilomètres, si la forme montre bien un azimut (° ou flèche), ou si ça ne peut pas être un lieu.
    if ((m = s.match(new RegExp(`^${N1}(?:${DEG}(?:${arrow})?|\\s*(?:->|=>|→|➡\\ufe0f?|⇾|⇒|>)\\s*)${N1}$`, 'i')))) return ok(num(m[1]), num(m[2]), 1000);
    if ((m = s.match(new RegExp(`^${N1}[\\s,;:/]+${N1}$`))) && (num(m[2]) > 180 || (num(m[1]) > 90 && num(m[2]) > 90))) return ok(num(m[1]), num(m[2]), 1000);
    const rose = (t) => { const i = ROSE.indexOf(t.toUpperCase().replace(/W/g, 'O').replace(/[-\s]/g, '')); return i < 0 ? null : i * 22.5; };
    const DIR = '([NSEOW](?:[-\\s]?[NSEOW]){0,2})';
    if ((m = s.match(new RegExp(`^${N1}\\s*${U}\\s+${DIR}$`, 'i'))) && rose(m[3]) != null) return ok(rose(m[3]), num(m[1]), unit(m[2]));
    if ((m = s.match(new RegExp(`^${DIR}[\\s:,]+${N1}\\s*${U}$`, 'i'))) && rose(m[1]) != null) return ok(rose(m[1]), num(m[2]), unit(m[3]));
    return null;
  }

  // --- Coordonnées mal tapées ---
  // Le texte entier doit être une paire de coordonnées ; s'il reste autre chose, on ne devine rien.
  // Renvoie { kind, raw, lat, lon, notes[], options? } ; options : hémisphères possibles quand N/S/E/O manque.
  function loose(text) {
    const raw = String(text || '').trim();
    if (!raw || raw.length > 160 || /https?:/i.test(raw)) return null;
    const notes = [];
    let s = letters(raw).replace(/[\u00a0\u202f\u2009\t\r\n]+/g, ' ')
      .replace(/\b(?:coordonn[ée]es?|coordinates?|position|gps|dms)\b\s*:?/gi, ' ');
    const lonFirst = /^\W*(?:lon|lng)/i.test(s);
    s = s.replace(/\b(?:latitude|longitude|long|lat|lng|lon)\b\s*[:=]?/gi, ' ')
      .replace(/[−–—](?=\s*\d)/g, '-').replace(/[’‘′´`ʹ]/g, "'").replace(/[″”“„ʺ]/g, '"').replace(/''/g, '"')
      .replace(/[º˚]|\bdeg(?:r[eé]s?|rees?)?\b|(?<=\d)\s*deg(?:r[eé]s?|rees?)?(?![a-z])/gi, '°')
      .replace(/(\d)\s*(?:minutes?|min|mn)(?![a-z])/gi, "$1'").replace(/(\d)\s*(?:secondes?|seconds?|sec)(?![a-z])/gi, '$1"')
      .replace(/(\d)\s*d(?=[\s\d])/g, '$1°').replace(/(\d)\s*m(?=[\s\d]|$|[NSEOW])/g, "$1'").replace(/('\s*\d+(?:[.,]\d+)?)\s*s(?=[\s,;NSEOW]|$)/g, '$1"')
      .replace(/w/gi, 'O').trim();

    // Forme aéronautique collée : 485130N 0021740E
    let m = s.match(/^(\d{2})(\d{2})(\d{2}(?:\.\d+)?)?\s*([NS])[\s,;/]*(\d{3})(\d{2})(\d{2}(?:\.\d+)?)?\s*([EO])$/i);
    let parts;
    if (m) parts = [{ n: [m[1], m[2], m[3]].filter(Boolean).map(Number), h: m[4].toUpperCase() }, { n: [m[5], m[6], m[7]].filter(Boolean).map(Number), h: m[8].toUpperCase() }];
    else {
      // Virgules : décimales ou séparateur ?
      const tight = (s.match(/\d,(?=\d)/g) || []).length;
      if (tight && !/\d\.\d/.test(s)) {
        if (tight === 3 && /^\W*\d+,\d+,\W?\d+,\d+\W*$/.test(s)) s = s.replace(/^(\W*\d+),(\d+),(\W?\d+),(\d+)/, '$1.$2 ; $3.$4');
        else if (tight > 1 || /\d,\d.*[\s;/_|°NSEO].*\d|\d.*[\s;/_|°NSEO].*\d,\d/i.test(s)) s = s.replace(/(\d),(?=\d)/g, '$1.');
      }
      const tok = [];
      let i = 0;
      const re = /([+-]?\s*\d+(?:\.\d+)?)|([NSEO])(?![a-z])|([°'"])|([,;/_|])|([\s()[\]:*]+)/iy;
      while (i < s.length) {
        re.lastIndex = i;
        const t = re.exec(s);
        if (!t) return null;
        i = re.lastIndex;
        if (t[1] != null) tok.push({ t: 'n', v: parseFloat(t[1].replace(/\s/g, '')), dec: t[1].includes('.'), neg: t[1].includes('-'), sign: /[+-]/.test(t[1]) });
        else if (t[2]) tok.push({ t: 'h', v: t[2].toUpperCase() });
        else if (t[3]) tok.push({ t: 'u', v: t[3] });
        else if (t[4]) tok.push({ t: 'x' });
      }
      const nums = tok.filter((k) => k.t === 'n'), hs = tok.filter((k) => k.t === 'h');
      if (nums.length < 2 || nums.length > 6 || hs.length > 2) return null;
      const at = (k) => tok.indexOf(k), before = (idx) => tok.slice(0, idx).filter((k) => k.t === 'n').length;
      // Où commence la deuxième coordonnée ? Signe, lettre, séparateur, deuxième « ° », sinon la moitié.
      let cut = 0;
      const degs = tok.filter((k) => k.t === 'u' && k.v === '°'), seps = tok.filter((k) => k.t === 'x');
      const second = nums.slice(1).filter((k) => k.sign);
      if (second.length === 1) cut = nums.indexOf(second[0]);
      else if (hs.length === 2) cut = at(hs[0]) < at(nums[0]) ? before(at(hs[1])) : before(at(hs[0]));
      else if (degs.length === 2) cut = before(at(degs[1])) - 1;
      else if (seps.length === 1 && before(at(seps[0])) > 0) cut = before(at(seps[0]));
      else if (hs.length === 1 && before(at(hs[0])) > 0 && before(at(hs[0])) < nums.length) cut = before(at(hs[0]));
      else if (nums.length % 2 === 0) cut = nums.length / 2;
      if (cut < 1 || cut > 3 || nums.length - cut < 1 || nums.length - cut > 3) return null;
      // Deux entiers sans signe, unité ni lettre : trop peu pour un lieu.
      if (nums.length === 2 && !hs.length && !degs.length && !nums.some((k) => k.dec)) return null;
      const split = at(nums[cut]);
      const make = (list) => {
        const p = { n: list.map((k) => k.v), neg: list[0].neg, sign: list[0].sign, dec: list.map((k) => k.dec), h: '' };
        const u = list.map((k) => { const nx = tok[at(k) + 1]; return nx && nx.t === 'u' ? nx.v : ''; });
        if (list.length === 2 && u[1] === '"' && u[0] === '°') p.n = [p.n[0], 0, p.n[1]], p.dec = [p.dec[0], false, p.dec[1]];
        return p;
      };
      const a = make(nums.slice(0, cut)), b = make(nums.slice(cut));
      if (nums.some((k, j) => k.neg && j !== 0 && j !== cut)) return null;
      if (hs.length === 2) { a.h = hs[0].v; b.h = hs[1].v; }
      else if (hs.length === 1) { const p = at(hs[0]); (p < split && !(p === split - 1 && tok.slice(0, p).some((k) => k.t === 'x')) ? a : b).h = hs[0].v; }
      parts = [a, b];
    }
    let [a, b] = parts;
    const val = (p) => {
      const [d, mi = 0, se = 0] = p.n;
      if ((p.dec && p.n.length > 1 && p.dec.slice(0, -1).some(Boolean)) || mi >= 100 || se >= 100) return NaN;
      if (mi >= 60 || se >= 60) notes.push(`${mi >= 60 ? 'Minutes' : 'Secondes'} au-dessus de 59 : probable faute de frappe, vérifie le point.`);
      return Math.abs(d) + mi / 60 + se / 3600;
    };
    const isLon = (h) => h === 'E' || h === 'O', isLat = (h) => h === 'N' || h === 'S';
    if ((isLat(a.h) && isLat(b.h)) || (isLon(a.h) && isLon(b.h))) return null;
    let va = val(a), vb = val(b);
    if (!isFinite(va) || !isFinite(vb)) return null;
    if (isLon(a.h) || isLat(b.h) || (lonFirst && !a.h && !b.h)) [a, b, va, vb] = [b, a, vb, va];
    else if (va > 90 && vb <= 90 && !a.h && !b.h) { [a, b, va, vb] = [b, a, vb, va]; notes.push('Ordre inversé : la première valeur dépasse 90°, c\'est donc la longitude.'); }
    if (va > 90 || vb > 180 || (va === 0 && vb === 0)) return null;
    const sexa = a.n.length > 1 || b.n.length > 1;
    const signs = (p, neg) => (p.h ? [p.h === neg ? -1 : 1] : p.sign ? [p.neg ? -1 : 1] : sexa ? [1, -1] : [1]);
    const options = [];
    for (const y of signs(a, 'S')) for (const x of signs(b, 'O')) options.push({ label: (y < 0 ? 'S' : 'N') + ' ' + (x < 0 ? 'O' : 'E'), lat: y * va, lon: x * vb });
    return { kind: sexa ? 'degrés minutes secondes' : 'coordonnées décimales', raw, lat: options[0].lat, lon: options[0].lon, notes, ...(options.length > 1 ? { options } : {}) };
  }

  // Lecture d'une saisie : les formats de geocodes.js, plus la lecture tolérante.
  function read(text) {
    const G = root.UATU_GEO, t = String(text || '');
    const isDms = (r) => r.kind === 'degrés minutes secondes';
    const one = (s) => {
      const items = G.findAll(s, { strict: false }), l = loose(s);
      const near = (r) => r.lat != null && Math.abs(r.lat - l.lat) < 1e-6 && Math.abs(r.lon - l.lon) < 1e-6;
      if (l && (!items.length || (items.length === 1 && (isDms(items[0]) || items[0].kind === 'coordonnées décimales')) || (items.length > 1 && items.every(near)))) return [l];
      return items.map((r) => { const x = isDms(r) && loose(r.raw); return x ? { ...x, raw: r.raw } : r; });
    };
    const lines = t.split(/\n+/).filter((x) => x.trim());
    if (lines.length > 1 && lines.length <= 50) {
      const each = lines.map(one);
      if (each.every((x) => x.length)) return each.flat();
    }
    return one(t);
  }
  // Premier point d'une saisie courte (champs Départ et Vers).
  const point = (text) => read(text).find((r) => r.lat != null) || null;

  root.UATU_MEASURE = { sphere, sphereDirect, inverse, direct, path, cardinal, parseLeg, loose, read, point };
})(typeof self !== 'undefined' ? self : globalThis);
