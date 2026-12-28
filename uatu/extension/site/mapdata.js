// Uatu — Carte : données et calculs, sans interface. Tout est local.
// Un calque contient des éléments et des groupes ; un groupe contient des éléments.
// Élément : point { c }, circle { c, d }, line { pts }, area { pts } ; positions [lon, lat], d = diamètre en mètres.
// Tracé enregistré (GPX…) : line avec track { t0 (s Unix), t: [secondes depuis t0 ou null], z: [altitude en m ou null] }, un par point ; ses points ne se déplacent pas.
// Point de passage : time (s Unix) et ele (m) facultatifs.
// Utilise geocodes.js (UATU_GEO) et geomeasure.js (UATU_MEASURE). Test : node tests/mapdata.mjs
(function (root) {
  'use strict';
  const M = root.UATU_MEASURE, G = root.UATU_GEO;
  const RAD = Math.PI / 180, R = 6371008.8;
  const E2 = 0.00669437999014, E = Math.sqrt(E2), RQ = 6371007.181; // sphère de même surface que l'ellipsoïde WGS84
  const MAX_D = 2e7; // diamètre maximal d'un cercle : la moitié du tour de la Terre
  const LL = (p) => ({ lon: p[0], lat: p[1] });
  const normLon = (x) => { const y = ((x + 180) % 360 + 360) % 360 - 180; return y === -180 ? 180 : y; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const clean = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n || 200);

  const empty = () => { const id = uid(); return { v: 1, layers: [{ id, name: 'Calque 1', on: true, open: true }], groups: [], items: [], dest: { layer: id, group: null }, labels: true }; };

  // --- Mesures ---
  const segments = (pts, closed) => {
    const out = [], n = closed ? pts.length : pts.length - 1;
    for (let i = 0; i < n; i++) { const a = LL(pts[i]), b = LL(pts[(i + 1) % pts.length]); out.push({ a, b, ...M.sphere(a, b) }); }
    return out;
  };
  const length = (pts, closed) => segments(pts, closed).reduce((t, s) => t + s.dist, 0);
  const lengthWgs = (pts, closed) => segments(pts, closed).reduce((t, s) => t + M.inverse(s.a, s.b).dist, 0);

  // Latitude « authalique » : ramène l'ellipsoïde à une sphère de même surface (écart de 0,2 % sinon, en France).
  const q = (s) => (1 - E2) * (s / (1 - E2 * s * s) - Math.log((1 - E * s) / (1 + E * s)) / (2 * E));
  const QP = q(1), authalic = (lat) => Math.asin(Math.max(-1, Math.min(1, q(Math.sin(lat * RAD)) / QP)));
  function area(pts) {
    if (pts.length < 3) return 0;
    let sum = 0, turn = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], dl = normLon(b[0] - a[0]) * RAD;
      const t1 = Math.tan(authalic(a[1]) / 2), t2 = Math.tan(authalic(b[1]) / 2);
      sum += 2 * Math.atan2(Math.tan(dl / 2) * (t1 + t2), 1 + t1 * t2);
      turn += dl;
    }
    const x = Math.abs(turn) > Math.PI ? 2 * Math.PI - Math.abs(sum) : Math.abs(sum); // un pôle est à l'intérieur
    return x * RQ * RQ;
  }
  const circleArea = (d) => 2 * Math.PI * R * R * (1 - Math.cos(d / 2 / R));
  const circleLength = (d) => 2 * Math.PI * R * Math.sin(d / 2 / R);
  // Contour qui se croise : l'aire n'a plus de sens.
  function crosses(pts) {
    const n = pts.length;
    if (n < 4 || n > 400) return false;
    const p = [pts[0]];
    for (let i = 1; i < n; i++) p.push([p[i - 1][0] + normLon(pts[i][0] - p[i - 1][0]), pts[i][1]]);
    const side = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
    for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const a = p[i], b = p[i + 1], c = p[j], d = p[(j + 1) % n];
      if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return true;
    }
    return false;
  }

  // --- Tracés pour la carte (longitudes continues, grands cercles) ---
  function path(pts, closed) {
    const out = [[pts[0][0], pts[0][1]]];
    for (const s of segments(pts, closed)) {
      const last = out[out.length - 1], from = { lon: last[0], lat: last[1] };
      if (s.dist > 50000 && s.az != null) out.push(...M.path(from, s.az, s.dist).slice(1));
      else out.push([last[0] + normLon(s.b.lon - last[0]), s.b.lat]);
    }
    return out;
  }
  const circle = (c, d, n) => {
    const out = [], k = n || 128;
    for (let i = 0; i <= k; i++) { const p = M.sphereDirect(LL(c), i * 360 / k, d / 2), prev = i ? out[i - 1][0] : c[0]; out.push([prev + normLon(p.lon - prev), p.lat]); }
    return out;
  };
  // Contour fermé → anneau à remplir ; s'il fait le tour de la Terre, il passe par le pôle qu'il entoure.
  function fill(line, north) {
    const a = line[0], b = line[line.length - 1];
    if (Math.abs(b[0] - a[0]) < 180) return [...line.slice(0, -1), a];
    const pole = north ? 90 : -90;
    return [...line, [b[0], pole], [a[0], pole], a];
  }
  const outline = (it) => (it.type === 'circle' ? circle(it.c, it.d) : it.type === 'point' ? null : path(it.pts, it.type === 'area'));
  const isNorth = (it) => (it.type === 'circle' ? it.c[1] : it.pts.reduce((t, p) => t + p[1], 0)) >= 0;

  // --- Écriture ---
  const fmtDist = (m) => (m < 1000 ? `${m.toFixed(m < 100 ? 1 : 0)} m` : `${(m / 1000).toFixed(m < 1e6 ? 2 : 0)} km`);
  const fmtArea = (a) => (a < 10000 ? `${a.toFixed(a < 100 ? 1 : 0)} m²` : a < 1e6 ? `${(a / 1e4).toFixed(2)} ha` : `${(a / 1e6).toFixed(a < 1e10 ? 2 : 0)} km²`);
  const fmtAz = (a) => (a == null ? '' : `${(+a.toFixed(2) % 360).toFixed(2)}°`);
  const fmtLL = (c, n) => `${c[1].toFixed(n || 6)}, ${normLon(c[0]).toFixed(n || 6)}`;
  const UNITS = { m: 1, km: 1000, mi: 1609.344, NM: 1852 };

  // --- Lecture d'une liste collée ---
  const trimName = (s) => clean(String(s).replace(/^[\s,;:|=)–—-]+|[\s,;:|=(–—-]+$/g, '').replace(/^"(.*)"$/, '$1').replace(/""/g, '"').replace(/^\((.*)\)$/, '$1'));
  const DEC = /(?<![\d.,])[+-]?\d{1,3}\.\d+\s*°?(?:\s*[NS](?![A-Za-zÀ-ÿ]))?[\s,;|/]+[+-]?\d{1,3}\.\d+(?:\s*°)?(?:\s*[EWO](?![A-Za-zÀ-ÿ]))?(?![\d.])/i;
  const DECC = /(?<![\d.,])[+-]?\d{1,3},\d+\s*°?(?:\s*[NS](?![A-Za-zÀ-ÿ]))?\s*[\s;|/]\s*[+-]?\d{1,3},\d+(?:\s*°)?(?:\s*[EWO](?![A-Za-zÀ-ÿ]))?(?![\d,])/i;
  const INTS = /^(.*?)[;,\t|]\s*([+-]?\d{1,3}(?:\.\d+)?)\s*[;,\t|]\s*([+-]?\d{1,3}(?:\.\d+)?)\s*$/;
  const point = (r, name) => ({ type: 'point', name: trimName(name || ''), c: [r.lon, r.lat], ...(r.options ? { ambiguous: true } : {}), ...(r.notes && r.notes.length ? { hint: r.notes.join(' ') } : {}) });
  // Un code court sans chiffre (« dunes » est un geohash valide) est un mot, pas un lieu.
  const codes = (s) => G.findAll(s, { strict: false }).filter((r) => r.lat != null && (/\d/.test(r.raw) || /https?:/.test(r.raw)));
  function readLine(raw) {
    const line = raw.replace(/^\s*(?:[•*]\s+|-\s+(?=\D))/, '').trim();
    const whole = M.loose(line);
    if (whole) return point(whole);
    if (!/https?:/i.test(line)) {
      for (const re of [DEC, DECC]) {
        const m = line.match(re), r = m && M.loose(m[0].replace(/[|/]/g, ' ; '));
        if (r) return point(r, line.slice(0, m.index).trim() || line.slice(m.index + m[0].length));
      }
      const i = line.match(INTS), ri = i && M.loose(`${i[2]}.0 ; ${i[3]}.0`.replace(/(\.\d+)\.0/g, '$1'));
      if (ri && /[^\d\s]/.test(i[1])) return point(ri, i[1]);
      // « Nom : coordonnées » ou « coordonnées : nom ».
      const seps = [...line.matchAll(/\s*[;\t|:=,]\s*|\s+[-–—]\s+/g)];
      for (const s of seps) { const r = M.loose(line.slice(s.index + s[0].length)); if (r) return point(r, line.slice(0, s.index)); }
      for (const s of seps.reverse()) { const r = M.loose(line.slice(0, s.index)); if (r) return point(r, line.slice(s.index + s[0].length)); }
    }
    const found = codes(line);
    if (!found.length) {
      // Geohash, plus code ou locator au début ou à la fin de la ligne.
      for (const m of [line.match(/^(.*\s)(\S+)$/), line.match(/^(\S+)(\s.*)$/)]) for (const k of m ? [2, 1] : []) {
        const w = m[k].trim(), r = /\s/.test(w) || !/\d/.test(w) || !/[a-z]/i.test(w) || w.length < 6 ? [] : codes(w);
        if (r.length === 1) return point(r[0], m[3 - k]);
      }
    }
    if (found.length !== 1) return null;
    const at = line.indexOf(found[0].raw);
    return point(found[0], at < 0 ? '' : line.slice(0, at) + ' ' + line.slice(at + found[0].raw.length));
  }

  // --- Tableau avec en-têtes (CSV, tableur copié) ---
  function rows(text, sep) {
    const out = [[]]; let cell = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
      else if (c === sep) { out[out.length - 1].push(cell); cell = ''; }
      else if (c === '\n') { out[out.length - 1].push(cell); cell = ''; out.push([]); }
      else if (c !== '\r') cell += c;
    }
    out[out.length - 1].push(cell);
    return out.filter((r) => r.some((x) => x.trim()));
  }
  function readTable(text) {
    const head = text.split('\n', 1)[0];
    if (/\d{2}/.test(head)) return null;
    const sep = ['\t', ';', ','].find((s) => head.includes(s));
    if (!sep) return null;
    const [cols, ...lines] = rows(text, sep), names = cols.map((c) => c.trim().toLowerCase().replace(/^\ufeff/, '').normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
    const find = (re) => names.findIndex((n) => re.test(n));
    const la = find(/^(lat|latitude|y|gps[_ ]?lat(itude)?)$/), lo = find(/^(lon|lng|long|longitude|x|gps[_ ]?(lon|lng|long)(gitude)?)$/);
    const both = la < 0 || lo < 0 ? find(/^(coord|coordonnees?|coordinates?|gps|position|lat.*lon.*)$/) : -1;
    if (both < 0 && (la < 0 || lo < 0)) return null;
    const nm = find(/^(nom|name|titre|title|label|libelle|lieu|poi)$/), nt = find(/^(note|notes|description|desc|commentaire|comment)$/), gr = find(/^(groupe|group|dossier|folder|categorie|category|type)$/), co = find(/^(couleur|color|colour)$/);
    const items = [], bad = [];
    for (const r of lines) {
      const v = (i) => (i < 0 ? '' : (r[i] || '').trim());
      const p = both >= 0 ? M.loose(v(both)) : M.loose(`${v(la).replace(',', '.')} ; ${v(lo).replace(',', '.')}`.replace(/(^|\s)([+-]?\d+)(?=\s|$)/g, '$1$2.0'));
      if (!p) { bad.push(r.join(sep)); continue; }
      items.push({ ...point(p), name: clean(v(nm)), ...(v(nt) ? { note: v(nt).slice(0, 4000) } : {}), ...(v(gr) ? { group: clean(v(gr)) } : {}), ...(color(v(co)) ? { color: color(v(co)) } : {}) });
    }
    return { items, bad };
  }
  function readText(text) {
    text = String(text || '').replace(/\r\n?/g, '\n').trim();
    if (!text) return { items: [], bad: [] };
    if (/^[{[]/.test(text)) { try { return readGeojson(JSON.parse(text)); } catch (e) { /* pas du JSON */ } }
    if (/^(?:\ufeff)?<(?:\?xml|kml|gpx)/i.test(text)) return readXml(text);
    const table = readTable(text);
    if (table) return table;
    const items = [], bad = [];
    for (const l of text.split('\n')) { if (!l.trim()) continue; const p = readLine(l); if (p) items.push(p); else bad.push(l.trim()); }
    return { items, bad };
  }

  // --- Tracé enregistré : heures et altitudes ---
  // Sans fuseau écrit, l'heure est lue en UTC, comme le veut le format GPX (JavaScript la prendrait pour l'heure du Mac).
  function parseTime(s) {
    s = String(s == null ? '' : s).trim();
    if (!/^\d{4}-\d{2}-\d{2}T/.test(s)) return null;
    const v = Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(s) ? s : s + 'Z');
    return isFinite(v) ? v / 1000 : null;
  }
  const number = (s) => { const v = typeof s === 'number' ? s : parseFloat(s); return isFinite(v) && Math.abs(v) < 1e5 ? +v.toFixed(1) : null; };
  function makeTrack(times, alts) {
    const t0 = times.find((x) => x != null), z = alts.some((x) => x != null) ? alts : null;
    if (t0 == null && !z) return {};
    return { track: { ...(t0 == null ? {} : { t0, t: times.map((x) => (x == null ? null : +(x - t0).toFixed(1))) }), ...(z ? { z } : {}) } };
  }
  const goodTrack = (it) => { const k = it.track, n = it.pts && it.pts.length, ok = (a) => Array.isArray(a) && a.length === n; return !!k && typeof k === 'object' && (k.t ? isFinite(k.t0) && ok(k.t) : !!k.z) && (!k.z || ok(k.z)); };
  const STOP = { radius: 25, time: 120 }, GAP = 300;
  // → { cum, dist, points, start, end, duration, sorted, stops, gaps, moving, avg, max, zmin, zmax, up, down } ; temps en secondes Unix, vitesses en m/s. Avec des heures qui se suivent : v (une vitesse par segment, null si inconnue) et scale (pas des couleurs, km/h).
  function trackInfo(it) {
    const pts = it.pts, k = it.track, n = pts.length, cum = [0], T = (i) => (k.t && k.t[i] != null ? k.t0 + k.t[i] : null);
    const step = (a, b) => { const x = normLon(b[0] - a[0]) * RAD * Math.cos((a[1] + b[1]) / 2 * RAD), y = (b[1] - a[1]) * RAD; return Math.hypot(x, y) * R; };
    for (let i = 1; i < n; i++) cum.push(cum[i - 1] + M.sphere(LL(pts[i - 1]), LL(pts[i])).dist);
    const out = { cum, dist: cum[n - 1], points: n, stops: [], gaps: [] };
    const timed = []; for (let i = 0; i < n; i++) if (T(i) != null) timed.push(i);
    if (timed.length) {
      out.start = { i: timed[0], t: T(timed[0]) }; out.end = { i: timed[timed.length - 1], t: T(timed[timed.length - 1]) };
      out.sorted = timed.every((i, j) => !j || T(i) >= T(timed[j - 1]));
      out.duration = out.end.t - out.start.t;
    }
    if (out.sorted && out.duration > 0) {
      const way = steady(timed.map(T), timed.map((i) => pts[i]), step), at = new Map(timed.map((i, a) => [i, way[a]]));
      let still = 0, gone = 0; // temps et distance hors mouvement
      for (let a = 0; a < timed.length - 1;) {
        // Arrêt : au moins 2 minutes sans s'éloigner de plus de 25 m du premier point.
        let b = a;
        while (b + 1 < timed.length && step(pts[timed[a]], pts[timed[b + 1]]) <= STOP.radius) b++;
        const i = timed[a], j = timed[b], dt = T(j) - T(i);
        if (dt >= STOP.time) {
          let x = 0, y = 0; for (let m = a; m <= b; m++) { x += normLon(pts[timed[m]][0] - pts[i][0]); y += pts[timed[m]][1]; }
          out.stops.push({ i, j, from: T(i), to: T(j), c: [+normLon(pts[i][0] + x / (b - a + 1)).toFixed(7), +(y / (b - a + 1)).toFixed(7)] });
          still += dt; gone += way[b] - way[a]; a = b;
          if (a >= timed.length - 1) break;
        }
        const p = timed[a], q2 = timed[a + 1], hole = T(q2) - T(p);
        if (hole >= GAP && step(pts[p], pts[q2]) > STOP.radius) { out.gaps.push({ i: p, j: q2, from: T(p), to: T(q2), dist: cum[q2] - cum[p] }); still += hole; gone += at.get(q2) - at.get(p); }
        a++;
      }
      out.moving = Math.max(0, out.duration - still);
      out.avg = out.moving > 0 ? (way[way.length - 1] - gone) / out.moving : null;
      // Vitesse maximale tenue au moins 10 s : une position aberrante compte moins.
      out.max = 0;
      for (let a = 0, b = 0; a < timed.length; a++) {
        while (b < timed.length && T(timed[b]) - T(timed[a]) < 10) b++;
        if (b === timed.length) break;
        out.max = Math.max(out.max, (way[b] - way[a]) / (T(timed[b]) - T(timed[a])));
      }
      Object.assign(out, speeds(timed, timed.map(T), way, n, new Set(out.gaps.map((g) => g.i))));
    }
    if (k.z) {
      let ref = null; out.up = out.down = 0;
      for (const z of k.z) {
        if (z == null) continue;
        if (out.zmin == null || z < out.zmin) out.zmin = z;
        if (out.zmax == null || z > out.zmax) out.zmax = z;
        // Dénivelé : seules les variations de 5 m et plus comptent, sinon le bruit du GPS s'additionne.
        if (ref == null) ref = z; else if (z - ref >= 5) { out.up += z - ref; ref = z; } else if (ref - z >= 5) { out.down += ref - z; ref = z; }
      }
    }
    return out;
  }
  // Vitesse autour d'un point (± 5 s environ), en m/s.
  // Distance parcourue à chaque point, sans les sauts du GPS : jusqu'à 3 points partis au loin puis revenus, bien plus vite que le reste du tracé.
  function steady(t, pts, step) {
    const n = t.length, way = [0], leg = []; for (let i = 1; i < n; i++) leg.push(step(pts[i - 1], pts[i]));
    const usual = leg.map((d, i) => d / (t[i + 1] - t[i])).filter((v) => isFinite(v) && v > 0.3).sort((a, b) => a - b), fast = Math.max(8.3, 4 * (usual[usual.length >> 1] || 0));
    const leap = (i) => leg[i] > 30 && t[i + 1] - t[i] <= 30 && leg[i] > fast * (t[i + 1] - t[i]);
    for (let i = 1; i < n;) {
      let back = 0;
      if (leap(i - 1)) for (let k = i; k < Math.min(n - 1, i + 3) && !back; k++) if (leap(k) && step(pts[i - 1], pts[k + 1]) < 0.3 * Math.min(leg[i - 1], leg[k])) back = k + 1;
      if (!back) { way.push(way[i - 1] + leg[i - 1]); i++; continue; }
      const from = i - 1, d = step(pts[from], pts[back]), dt = t[back] - t[from];
      for (; i <= back; i++) way.push(way[from] + (dt > 0 ? d * (t[i] - t[from]) / dt : d));
    }
    return way;
  }
  // Vitesse de chaque segment, moyennée sur 10 s environ. L'échelle ignore les 5 % de temps les plus rapides : une pointe isolée ne l'écrase pas.
  const STEPS = [0.5, 1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80, 100, 150, 200];
  function speeds(idx, t, way, n, gaps) {
    const v = new Array(n - 1).fill(null), run = [];
    for (let a = 0; a < idx.length - 1; a++) {
      if (gaps.has(idx[a])) continue;
      let lo = a, hi = a + 1;
      while (t[hi] - t[lo] < 10) {
        const l = lo > 0 ? t[lo] - t[lo - 1] : Infinity, r = hi < t.length - 1 ? t[hi + 1] - t[hi] : Infinity;
        if (Math.min(l, r) > 30) break;
        if (l <= r) lo--; else hi++;
      }
      if (!(t[hi] > t[lo])) continue;
      const s = (way[hi] - way[lo]) / (t[hi] - t[lo]);
      for (let i = idx[a]; i < idx[a + 1]; i++) v[i] = s;
      if (s > 0.3) run.push([s, t[a + 1] - t[a]]);
    }
    run.sort((a, b) => a[0] - b[0]);
    let left = run.reduce((x, r) => x + r[1], 0) * 0.95, high = 0;
    for (const [s, dt] of run) { high = s; left -= dt; if (left <= 0) break; }
    return { v, scale: STEPS.find((x) => x * 5 >= high * 3.6) || STEPS[STEPS.length - 1] };
  }
  // Classe de couleur, de 0 (lent) à 4 (rapide) ; -1 si la vitesse est inconnue.
  const speedClass = (info, v) => (v == null ? -1 : Math.min(4, Math.floor(v * 3.6 / info.scale)));
  // Vitesse à un point : moyenne des deux segments voisins.
  function speedAt(it, info, i) {
    if (!info.v || it.track.t[i] == null) return null;
    const l = [info.v[i - 1], info.v[i]].filter((x) => x != null);
    return l.length ? l.reduce((a, b) => a + b, 0) / l.length : null;
  }
  // Passages du tracé à moins de r mètres d'une position : un par passage, au plus près. → [{ i, f, d }], f = place dans le segment (0 à 1).
  function passes(it, c, r) {
    const kx = RAD * R * Math.cos(c[1] * RAD), ky = RAD * R, out = [], pts = it.pts;
    let best = null, ax = normLon(pts[0][0] - c[0]) * kx, ay = (pts[0][1] - c[1]) * ky;
    for (let i = 0; i < pts.length - 1; i++) {
      const bx = normLon(pts[i + 1][0] - c[0]) * kx, by = (pts[i + 1][1] - c[1]) * ky, dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
      const f = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0, d = Math.hypot(ax + f * dx, ay + f * dy);
      if (d <= r) { if (!best || d < best.d) best = { i, f, d }; } else if (best) { out.push(best); best = null; }
      ax = bx; ay = by;
    }
    if (best) out.push(best);
    return out;
  }
  const fmtSpan = (s) => { s = Math.round(s); const d = Math.floor(s / 86400), p = (n) => String(n).padStart(2, '0'); const hh = Math.floor(s / 3600) % 24, mm = Math.floor(s / 60) % 60; return s < 60 ? `${s} s` : s < 3600 ? `${mm} min${s % 60 && s < 600 ? ' ' + p(s % 60) + ' s' : ''}` : (d ? `${d} j ` : '') + `${hh} h ${p(mm)}`; };
  const fmtSpeed = (v) => (v == null ? '' : `${(v * 3.6).toFixed(1)} km/h`);
  const fmtTime = (t, day) => { const s = new Date(Math.round(t) * 1000).toISOString(); return (day ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)} ` : '') + s.slice(11, 19); };

  // --- GeoJSON (échange et sauvegarde) ---
  function color(s) {
    const m = String(s || '').trim().match(/^#?([0-9a-f]{6}|[0-9a-f]{3})$/i);
    return m ? '#' + (m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]).toLowerCase() : null;
  }
  const when = (s) => { const t = parseTime(s); return t == null ? {} : { time: t }; };
  const okPt = (p) => Array.isArray(p) && isFinite(p[0]) && isFinite(p[1]) && Math.abs(p[1]) <= 90 && Math.abs(p[0]) <= 540;
  const pts2 = (a) => (Array.isArray(a) && a.every(okPt) ? a.map((p) => [+p[0], +p[1]]) : null);
  const open = (a) => (a && a.length > 1 && a[0][0] === a[a.length - 1][0] && a[0][1] === a[a.length - 1][1] ? a.slice(0, -1) : a);
  function readGeojson(j) {
    const items = [], bad = [], own = j && j.uatu && Array.isArray(j.uatu.layers) ? j.uatu : null;
    let holes = false;
    const feats = j.type === 'FeatureCollection' ? j.features || [] : j.type === 'Feature' ? [j] : [{ type: 'Feature', geometry: j, properties: {} }];
    for (const f of feats) {
      const p = (f && f.properties) || {}, u = p.uatu || {};
      const base = { ...(typeof f.id === 'string' && f.id ? { id: f.id } : {}), name: clean(p.name || p.nom || p.title || p.titre), note: String(p.description || p.note || p.desc || '').slice(0, 4000), color: color(p.color || p['marker-color'] || p.stroke || p.fill) || undefined, icon: typeof u.icon === 'string' ? u.icon.slice(0, 20) : undefined, on: u.on !== false, ...(u.speed === true ? { speed: true } : {}), layer: u.layer, group: u.group, unit: UNITS[u.unit] ? u.unit : undefined };
      const add = (g) => {
        if (!g) return bad.push(base.name || 'élément sans position');
        const c = g.coordinates;
        if (u.type === 'circle' && okPt(u.center) && u.diameter > 0 && u.diameter <= MAX_D) return items.push({ ...base, type: 'circle', c: [+u.center[0], +u.center[1]], d: +u.diameter });
        if (g.type === 'Point' && okPt(c)) return items.push({ ...base, ...when(p.time), ...(number(c[2]) ? { ele: number(c[2]) } : {}), type: 'point', c: [+c[0], +c[1]] });
        if (g.type === 'MultiPoint') return (c || []).forEach((x) => add({ type: 'Point', coordinates: x }));
        if (g.type === 'MultiLineString') return (c || []).forEach((x) => add({ type: 'LineString', coordinates: x }));
        if (g.type === 'MultiPolygon') return (c || []).forEach((x) => add({ type: 'Polygon', coordinates: x }));
        if (g.type === 'GeometryCollection') return (g.geometries || []).forEach(add);
        const src = u.type && Array.isArray(u.pts) ? pts2(u.pts) : null; // points posés à la main, sans les points ajoutés pour l'arrondi
        if (g.type === 'LineString') { const l = src || pts2(c); if (l && l.length > 1) {
          // Heures d'un tracé : « coordTimes » (togeojson) ou « coordinateProperties.times ».
          const times = p.coordTimes || (p.coordinateProperties && p.coordinateProperties.times), n = l.length, alts = c.length === n ? c.map((x) => number(x[2])) : [];
          return items.push({ ...base, type: 'line', pts: l, ...makeTrack(Array.isArray(times) && times.length === n ? times.map(parseTime) : [], alts.some((z) => z) ? alts : []) });
        } }
        if (g.type === 'Polygon') { const l = src || open(pts2((c || [])[0])); if (l && l.length > 2) { if (c.length > 1) holes = true; return items.push({ ...base, type: 'area', pts: l }); } }
        bad.push(base.name || g.type || 'élément illisible');
      };
      add(f && f.geometry);
    }
    return { items, bad, own, holes };
  }
  function toGeojson(st) {
    const style = (it) => (it.type === 'point' ? { 'marker-color': it.color } : { stroke: it.color, 'stroke-width': 3, ...(it.type === 'line' ? {} : { fill: it.color, 'fill-opacity': 0.15 }) });
    const name = (list, id) => (list.find((x) => x.id === id) || {}).name;
    return {
      type: 'FeatureCollection',
      uatu: { v: 1, layers: st.layers.map((l) => ({ id: l.id, name: l.name, on: l.on })), groups: st.groups.map((g) => ({ id: g.id, layer: g.layer, name: g.name, on: g.on })) },
      features: st.items.map((it) => {
        const line = it.track ? it.pts.map((p, i) => (it.track.z && it.track.z[i] != null ? [...p, it.track.z[i]] : p)) : outline(it), iso = (t) => new Date(t * 1000).toISOString();
        const geometry = it.type === 'point' ? { type: 'Point', coordinates: it.ele == null ? it.c : [...it.c, it.ele] } : it.type === 'line' ? { type: 'LineString', coordinates: line } : { type: 'Polygon', coordinates: [fill(line, isNorth(it))] };
        return { type: 'Feature', id: it.id, geometry, properties: { name: it.name, ...(it.note ? { description: it.note } : {}), calque: name(st.layers, it.layer), ...(it.group ? { groupe: name(st.groups, it.group) } : {}), ...style(it),
          ...(it.track && it.track.t ? { coordTimes: it.track.t.map((x) => (x == null ? null : iso(it.track.t0 + x))) } : {}), ...(it.time != null ? { time: iso(it.time) } : {}),
          uatu: { type: it.type, layer: it.layer, group: it.group || null, on: it.on, ...(it.speed ? { speed: true } : {}), ...(it.type === 'point' ? { icon: it.icon } : it.type === 'circle' ? { center: it.c, diameter: it.d, unit: it.unit } : it.track ? {} : { pts: it.pts }) } } };
      })
    };
  }

  // --- Carte enregistrée : un GeoJSON ordinaire, plus ce qu'il faut pour la rouvrir telle quelle (nom, vue, fond, calques) ---
  // more : { name, view: { center, zoom }, sat, poi }
  function toFile(st, more) {
    const j = toGeojson(st), v = more.view;
    j.uatu = { ...j.uatu, name: more.name, ...(v ? { view: { center: v.center.map((x) => +x.toFixed(6)), zoom: +v.zoom.toFixed(2) } } : {}), base: { sat: !!more.sat, poi: more.poi !== false }, labels: st.labels !== false, dest: st.dest };
    for (const k of ['layers', 'groups']) j.uatu[k].forEach((x, i) => { x.open = st[k][i].open !== false; });
    return JSON.stringify(j);
  }
  // → { st, name, view, sat, poi, bad } ; un GeoJSON venu d'ailleurs donne une carte à un seul calque.
  function fromFile(text) {
    const j = JSON.parse(text.replace(/^\ufeff/, ''));
    if (!j || typeof j !== 'object' || !j.type) throw new Error('ce n\'est pas une carte GeoJSON');
    const r = readGeojson(j), u = r.own || {}, st = empty(), used = new Set(), ok = (x) => x && typeof x.id === 'string';
    if (r.own && u.layers.some(ok)) {
      st.layers = u.layers.filter(ok).map((l) => ({ id: l.id, name: clean(l.name, 80) || 'Calque', on: l.on !== false, open: l.open !== false }));
      st.groups = (Array.isArray(u.groups) ? u.groups : []).filter(ok).map((g) => ({ id: g.id, layer: g.layer, name: clean(g.name, 80) || 'Groupe', on: g.on !== false, open: g.open !== false }));
      st.dest = u.dest;
    }
    st.labels = u.labels !== false;
    st.items = r.items.map((i) => {
      const id = i.id && !used.has(i.id) ? i.id : uid(), it = { id, name: '', note: '', ...i, color: i.color || '#c2264f', group: i.group || null };
      used.add(id); it.id = id;
      if (i.type === 'point') it.icon = i.icon || 'dot'; else delete it.icon;
      for (const k of Object.keys(it)) if (it[k] === undefined) delete it[k];
      return it;
    });
    const v = u.view, seen = v && okPt(v.center) && isFinite(v.zoom);
    return { st: repair(st), name: clean(u.name || j.name, 80), view: seen ? { center: [+v.center[0], +v.center[1]], zoom: +v.zoom } : null, sat: !!(u.base && u.base.sat), poi: !(u.base && u.base.poi === false), bad: r.bad };
  }

  // --- GPX et KML ---
  // Certains outils écrivent <gpx_style:color> ou <gx:Track> sans déclarer le préfixe : le navigateur refuse alors tout le fichier.
  // On déclare sur la racine chaque préfixe qui n'est déclaré nulle part ; un fichier correct n'est pas modifié.
  function declarePrefixes(text) {
    const m = /^(?:\s|<\?[^]*?\?>|<!--[^]*?-->|<![^>]*>)*<[\w:.-]+/.exec(text);
    if (!m) return text;
    const used = new Set();
    for (const x of text.matchAll(/<([A-Za-z_][\w.-]*):[A-Za-z_]|\s([A-Za-z_][\w.-]*):[\w.-]+\s*=\s*["']/g)) used.add(x[1] || x[2]);
    const add = [...used].filter((p) => !/^xml/i.test(p) && !new RegExp('xmlns:' + p.replace(/[.-]/g, '\\$&') + '\\s*=').test(text));
    return m[0] + add.map((p) => ` xmlns:${p}="urn:uatu:${p}"`).join('') + text.slice(m[0].length);
  }
  const GARMIN = { black: '#2b3431', darkred: '#8b0000', darkgreen: '#006400', darkyellow: '#b5b820', darkblue: '#00008b', darkmagenta: '#8b008b', darkcyan: '#008b8b', lightgray: '#cccccc', darkgray: '#444444', red: '#ff0000', green: '#00ff00', yellow: '#ffff00', blue: '#0000ff', magenta: '#ff00ff', cyan: '#00ffff', white: '#ffffff' };
  function readXml(text) {
    const doc = new root.DOMParser().parseFromString(declarePrefixes(text.replace(/^\ufeff/, '')), 'text/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('fichier XML abîmé');
    const all = (n, t) => [...n.getElementsByTagNameNS('*', t)], kid = (n, t) => [...n.children].find((c) => c.localName === t), txt = (n, t) => { const k = kid(n, t); return k ? k.textContent.trim() : ''; };
    const items = [], bad = [];
    let holes = false;
    const plain = (s) => (/<[a-z]/i.test(s) ? new root.DOMParser().parseFromString(s.replace(/<br\s*\/?>/gi, '\n'), 'text/html').body.textContent : s).trim().slice(0, 4000);
    if (doc.documentElement.localName === 'gpx') {
      const at = (n) => [parseFloat(n.getAttribute('lon')), parseFloat(n.getAttribute('lat'))];
      // Couleur : <color> (gpx_style, OsmAnd) ou nom de couleur Garmin (<DisplayColor>), dans <extensions>.
      const tint = (n) => { const e = kid(n, 'extensions'), c = e && all(e, 'color')[0], g = e && all(e, 'DisplayColor')[0], v = (c && color(c.textContent.trim().replace(/^#?[0-9a-f]{2}(?=[0-9a-f]{6}$)/i, ''))) || (g && GARMIN[g.textContent.trim().toLowerCase()]); return v ? { color: v } : {}; };
      const base = (n) => ({ name: clean(txt(n, 'name')), note: plain(txt(n, 'desc') || txt(n, 'cmt')), ...tint(n) });
      const meta = kid(doc.documentElement, 'metadata'), title = clean((meta && txt(meta, 'name')) || txt(doc.documentElement, 'name'));
      for (const w of all(doc, 'wpt')) { const c = at(w); if (okPt(c)) items.push({ ...base(w), ...when(txt(w, 'time')), ...(number(txt(w, 'ele')) == null ? {} : { ele: number(txt(w, 'ele')) }), type: 'point', c }); else bad.push(txt(w, 'name') || 'point GPX'); }
      const line = (n, list, part) => {
        const good = list.filter((x) => okPt(at(x))), b = base(n), name = b.name = b.name || title;
        if (part) b.name = `${b.name || 'Tracé'} (${part})`;
        if (good.length > 1) items.push({ ...b, type: 'line', pts: good.map((x) => at(x).map((v) => +v.toFixed(7))), ...makeTrack(good.map((x) => parseTime(txt(x, 'time'))), good.map((x) => number(txt(x, 'ele')))) });
        else if (list.length !== 1 || !part) bad.push(name || 'trace GPX'); // un morceau d'un seul point n'est pas un tracé
        if (good.length > 1 && good.length < list.length) bad.push(`${name || 'trace GPX'} : ${list.length - good.length} point(s) sans position`);
      };
      for (const r of all(doc, 'rte')) line(r, all(r, 'rtept'));
      for (const t of all(doc, 'trk')) { const segs = all(t, 'trkseg').filter((s) => kid(s, 'trkpt')); segs.forEach((s, i) => line(t, all(s, 'trkpt'), segs.length > 1 ? `${i + 1}/${segs.length}` : '')); }
      return { items, bad };
    }
    // KML : couleur au format aabbvvrr, directe ou par renvoi (Style, StyleMap).
    const styles = new Map(all(doc, 'Style').concat(all(doc, 'StyleMap')).filter((s) => s.id).map((s) => [s.id, s]));
    const styleOf = (ref, n) => { let s = styles.get(String(ref).split('#').pop()); if (s && s.localName === 'StyleMap' && n < 5) { const p = all(s, 'Pair').find((x) => txt(x, 'key') === 'normal'); s = p ? kid(p, 'Style') || styleOf(txt(p, 'styleUrl'), n + 1) : null; } return s; };
    const colorOf = (pm, which) => { const s = kid(pm, 'Style') || styleOf(txt(pm, 'styleUrl'), 0), b = s && kid(s, which), m = b && txt(b, 'color').match(/^[0-9a-f]{2}([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i); return m ? color(m[3] + m[2] + m[1]) : null; };
    const raw = (n) => (n ? n.textContent.trim().split(/\s+/).map((c) => c.split(',').map(Number)).filter(okPt) : []), list = (n) => raw(n).map((p) => [p[0], p[1]]);
    const alts = (l) => (l.some((p) => number(p[2])) ? l.map((p) => number(p[2])) : []); // 0 partout : altitude non renseignée
    for (const pm of all(doc, 'Placemark')) {
      const folder = pm.parentElement && pm.parentElement.localName === 'Folder' ? clean(txt(pm.parentElement, 'name')) : '';
      const base = { name: clean(txt(pm, 'name')), note: plain(txt(pm, 'description')), ...(folder ? { group: folder } : {}) }, before = items.length;
      const paint = (w) => { const c = colorOf(pm, w); return c ? { color: c } : {}; };
      for (const g of all(pm, 'Point')) { const c = list(kid(g, 'coordinates'))[0]; if (c) items.push({ ...base, ...paint('IconStyle'), type: 'point', c }); }
      for (const g of all(pm, 'LineString')) { const l = raw(kid(g, 'coordinates')); if (l.length > 1) items.push({ ...base, ...paint('LineStyle'), type: 'line', pts: l.map((p) => [p[0], p[1]]), ...makeTrack([], alts(l)) }); }
      // Tracé horodaté de Google Earth (gx:Track) : une heure <when> par position <gx:coord>.
      for (const g of all(pm, 'Track')) {
        const w = [...g.children].filter((x) => x.localName === 'when').map((x) => parseTime(x.textContent)), l = [...g.children].filter((x) => x.localName === 'coord').map((x, i) => [x.textContent.trim().split(/\s+/).map(Number), w[i] == null ? null : w[i]]).filter((x) => okPt(x[0]));
        if (l.length > 1) items.push({ ...base, ...paint('LineStyle'), type: 'line', pts: l.map((x) => [x[0][0], x[0][1]]), ...makeTrack(l.map((x) => x[1]), alts(l.map((x) => x[0]))) });
      }
      for (const g of all(pm, 'Polygon')) { const o = kid(g, 'outerBoundaryIs'), l = o ? open(list(all(o, 'coordinates')[0])) : []; if (l.length > 2) { if (kid(g, 'innerBoundaryIs')) holes = true; items.push({ ...base, ...paint('LineStyle'), type: 'area', pts: l }); } }
      if (items.length === before) bad.push(base.name || 'repère KML sans position');
    }
    return { items, bad, holes };
  }

  // État relu du stockage : tout ce qui est incohérent est réparé, jamais jeté en silence.
  function repair(st) {
    const base = empty();
    if (!st || typeof st !== 'object' || !Array.isArray(st.items)) return base;
    const layers = Array.isArray(st.layers) && st.layers.length ? st.layers : base.layers, ids = new Set(layers.map((l) => l.id));
    const groups = (st.groups || []).filter((g) => ids.has(g.layer)), gid = new Map(groups.map((g) => [g.id, g]));
    for (const it of st.items) { if (it.track && !goodTrack(it)) delete it.track; if (!ids.has(it.layer)) it.layer = layers[0].id; if (it.group && (!gid.has(it.group) || gid.get(it.group).layer !== it.layer)) it.group = null; }
    const dest = st.dest && ids.has(st.dest.layer) ? { layer: st.dest.layer, group: gid.has(st.dest.group) ? st.dest.group : null } : { layer: layers[0].id, group: null };
    return { ...st, v: 1, layers, groups, dest, labels: st.labels !== false };
  }

  root.UATU_MAP = { MAX_D, UNITS, uid, empty, repair, segments, length, lengthWgs, area, circleArea, circleLength, crosses, path, circle, fill, outline, isNorth, normLon, fmtDist, fmtArea, fmtAz, fmtLL, color, readText, readTable, readLine, trackInfo, speedAt, speedClass, passes, parseTime, fmtSpan, fmtSpeed, fmtTime, readGeojson, toGeojson, toFile, fromFile };
})(typeof self !== 'undefined' ? self : globalThis);
