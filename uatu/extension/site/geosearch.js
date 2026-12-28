// Uatu — Recherche de la carte : éléments de skg par leur nom, coordonnées et codes de localisation, puis lieux et adresses en ligne.
// En ligne, le texte ne part que sur demande (Entrée), jamais pendant la frappe : le serveur public de Photon n'accepte que des recherches occasionnelles.
// Services : photon.komoot.io (OpenStreetMap, monde) ; data.geopf.fr (IGN, France) si le texte contient un chiffre, ou si Photon ne répond pas.
// Résultat : { name, sub, c: [lon, lat], bbox?, zoom }. Test : node tests/geosearch.mjs
(function (root) {
  'use strict';
  const PHOTON = 'https://photon.komoot.io/api/', IGN = 'https://data.geopf.fr/geocodage/search', LIMIT = 6, TIMEOUT = 7000;
  const clean = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  const flat = (s) => clean(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/['’-]/g, ' ');
  const okPt = (c) => Array.isArray(c) && isFinite(c[0]) && isFinite(c[1]) && Math.abs(c[1]) <= 90 && Math.abs(c[0]) <= 180;
  const uniq = (l) => l.map(clean).filter((x, i, a) => x && a.indexOf(x) === i);

  // Éléments dont le nom ou la note contient tous les mots ; ceux dont le nom commence par le texte d'abord.
  function mine(items, q) {
    const f = flat(q), words = f.split(' ').filter(Boolean);
    if (!words.length) return [];
    const out = [];
    for (const it of items) {
      const n = flat(it.name), all = n + ' ' + flat(it.note);
      if (words.every((w) => all.includes(w))) out.push([n.startsWith(f) ? 0 : words.every((w) => n.includes(w)) ? 1 : 2, it]);
    }
    return out.sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  }

  // ---------- Codes tapés à la main ----------
  // Plus tolérant que geocodes.js (minuscules, codes courts ou incomplets) : à ne pas utiliser sur le texte d'une page.
  // → [{ kind, name, c, err (degrés), sure }] ou { kind, name, place | w3w, sure } sans position.
  // sure : false = pourrait être un mot, un code postal ou une route ; le code est proposé, mais Entrée cherche un lieu.
  const G = root.UATU_GEO;
  const OLC = '23456789CFGHJMPQRVWX', GEOHASH = /^[0-9b-hjkmnp-z]{1,12}$/i;
  const LOOKALIKE = /^(?:\d+(?:st|nd|rd|th|e|er|eme)|[a-z]{1,2}\d[a-z\d]?\d[a-z]{2}|[a-z]\d[a-z]\d[a-z]\d|\d{4}[a-z]{2})$/i; // 7eme, 20th, codes postaux britanniques, canadiens, néerlandais
  const LABEL = /^(plus ?code|olc|mgrs|utm|geohash|maidenhead|locator|qth|what3words|w3w)\s*[:=]?\s+(?=\S)|^(plus ?code|olc|mgrs|utm|geohash|maidenhead|locator|qth|what3words|w3w)\s*[:=]\s*/i;
  function plusCode(code) { // entier, ou grande zone complétée par des zéros (8FW40000+)
    const d = code.replace('+', ''), sig = d.replace(/0+$/, '');
    if (sig.length < 2 || sig.length % 2 && sig.length < 10 || [...sig].some((x) => !OLC.includes(x)) || OLC.indexOf(sig[0]) > 8 || OLC.indexOf(sig[1]) > 17) return null;
    if (sig.length >= 8) return G.olcDecode(code);
    const r = G.olcDecode(sig.padEnd(8, '2') + '+'), half = [10, 0.5, 0.025][sig.length / 2 - 1];
    return { lat: r.lat - r.err + half, lon: r.lon - r.err + half, err: half };
  }
  // Plus code court : le plus proche du point de référence [lon, lat] (règle d'Open Location Code).
  function nearest(short, ref) {
    const pad = 8 - short.indexOf('+'), res = 20 ** (2 - pad / 2), full = G.olcEncode(ref[1], ref[0]).slice(0, pad) + short, r = plusCode(full);
    if (!r) return null;
    let { lat, lon } = r;
    if (lat - ref[1] > res / 2 && lat - res >= -90) lat -= res; else if (ref[1] - lat > res / 2 && lat + res <= 90) lat += res;
    const dl = ((lon - ref[0]) % 360 + 540) % 360 - 180;
    if (dl > res / 2) lon -= res; else if (dl < -res / 2) lon += res;
    lon = ((lon + 180) % 360 + 360) % 360 - 180;
    const digits = short.split('+')[1].length;
    return { code: G.olcEncode(lat, lon).slice(0, 9 + Math.min(3, digits)), c: [lon, lat], err: r.err };
  }
  function mgrs(s) {
    const m = s.toUpperCase().replace(/\s+/g, '').match(/^(\d{1,2})([C-HJ-NP-X])([A-HJ-NP-Z])([A-HJ-NP-V])(\d{0,10})$/);
    if (!m || m[5].length % 2 || +m[1] < 1 || +m[1] > 60) return null;
    const set = +m[1] % 3 || 3, col = ('ABCDEFGHJKLMNPQRSTUVWXYZ'.indexOf(m[3]) - [0, 8, 16][set - 1] + 24) % 24;
    if (col > 7) return null; // carré absent de ce fuseau
    const r = G.mgrsDecode(m[1] + m[2] + m[3] + m[4] + (m[5] || '5000050000')), low = 'CDEFGHJKLMNPQRSTUVWX'.indexOf(m[2]) * 8 - 80;
    if (!r || r.lat < low - 1 || r.lat > low + (m[2] === 'X' ? 13 : 9)) return null;
    const half = m[5].length / 2;
    return { lat: r.lat, lon: r.lon, err: m[5] ? r.err : 0.45, name: [m[1] + m[2], m[3] + m[4], m[5].slice(0, half), m[5].slice(half)].filter(Boolean).join(' ') };
  }
  function utm(s) {
    const m = s.toUpperCase().replace(/,/g, ' ').match(/^(\d{1,2})\s*([C-HJ-NP-X])\s+E?\s*(\d{6}(?:\.\d+)?)\s*(?:M?E)?\s+N?\s*(\d{1,8}(?:\.\d+)?)\s*(?:M?N)?$/);
    if (!m || +m[1] < 1 || +m[1] > 60 || +m[4] > 1e7) return [];
    const low = 'CDEFGHJKLMNPQRSTUVWX'.indexOf(m[2]) * 8 - 80, name = `${m[1]}${m[2]} ${m[3]} ${m[4]}`, out = [];
    const at = (south) => ({ ...G.fromUtm(+m[1], +m[3], +m[4], south), err: 0.00001, name });
    const band = at(m[2] < 'N');
    if (band.lat >= low - 1 && band.lat <= low + 13) out.push(band);
    // « 31N », « 33S » : souvent l'hémisphère, pas la bande.
    if (m[2] === 'N' && !out.length) out.push({ ...at(false), kind: 'UTM, hémisphère nord' });
    if (m[2] === 'S') out.push({ ...at(true), kind: 'UTM, hémisphère sud' });
    return out.filter((r) => Math.abs(r.lat) <= 85);
  }
  function codes(text, centre) {
    let q = clean(text);
    const label = q.match(LABEL), told = label ? flat(label[1] || label[2]).replace(' ', '') : '', out = [];
    if (label) q = q.slice(label[0].length);
    const is = (...k) => !told || k.includes(told);
    const push = (kind, name, r, sure) => { if (r && okPt([r.lon, r.lat])) out.push({ kind, name, c: [r.lon, r.lat], err: r.err, sure: !!told || sure }); };
    let m;
    if (is('pluscode', 'olc')) {
      const P = '[23456789CFGHJMPQRVWX]';
      if (new RegExp(`^(?=.{8}\\+)${P}{2,8}0*\\+${P}{0,7}$`, 'i').test(q) && !/0\+./.test(q)) push('Plus code', q.toUpperCase(), plusCode(q.toUpperCase()), true);
      else if ((m = q.match(new RegExp(`^(${P}{4}|${P}{6})\\+(${P}{2,7})(?:[\\s,]+(.*\\p{L}.*))?$`, 'iu')) || (m = q.match(new RegExp(`^(.*\\p{L}.*?)[\\s,]+(${P}{4}|${P}{6})\\+(${P}{2,7})$`, 'iu'))) && (m = [m[0], m[2], m[3], m[1]]))) {
        const short = `${m[1]}+${m[2]}`.toUpperCase(), place = clean(m[3]);
        if (place) out.push({ kind: 'Plus code court', name: short, place, sure: true });
        else if (centre) { const r = nearest(short, centre); if (r) out.push({ kind: 'Plus code court, au plus près du centre de la carte', name: short, full: r.code, c: r.c, err: r.err, sure: true }); }
      }
    }
    if (is('mgrs')) { const r = mgrs(q), digits = r ? r.name.replace(/^\d+/, '').replace(/\D/g, '').length : 0; if (r) push('MGRS', r.name, r, digits >= 6 || q === q.toUpperCase() || !/^\d+\s/.test(q)); }
    if (is('utm')) for (const r of utm(q)) push(r.kind || 'UTM', r.name, r, true);
    const loc = is('maidenhead', 'locator', 'qth') && /^[A-R]{2}\d{2}(?:[A-X]{2}(?:\d{2})?)?$/i.test(q) ? { ...G.maidenheadDecode(q) } : null;
    // « CB21 », « GL50 » sont aussi des codes postaux.
    const locator = () => { if (loc) push('Maidenhead', q.slice(0, 4).toUpperCase() + q.slice(4).toLowerCase(), loc, q.length > 4); };
    const locFirst = loc && (/[A-Z]/.test(q) || q.length === 8);
    if (locFirst) locator();
    if (is('geohash') && GEOHASH.test(q) && (told || q.length >= (/\d/.test(q) ? 4 : 5) && /[a-z]/i.test(q))) push('Geohash', q.toLowerCase(), G.geohashDecode(q), q.length >= 6 && /\d/.test(q) && !LOOKALIKE.test(q) && !locFirst);
    if (loc && !locFirst) locator();
    if (is('what3words', 'w3w')) { const w = G.findAll(told ? '///' + q.replace(/^\/+/, '') : q, { strict: false }).find((x) => x.w3w); if (w && !/\s/.test(q.replace(/^\/\/\/\s/, ''))) out.push({ kind: 'what3words', name: '///' + w.w3w, w3w: w.w3w, sure: !!told || /^\/\/\/|^https?:/.test(q) }); }
    return out;
  }

  const KINDS = { country: 'Pays', state: 'Région', county: 'Département', city: 'Ville', town: 'Ville', village: 'Village', hamlet: 'Hameau', suburb: 'Quartier', island: 'Île', peak: 'Sommet', river: 'Cours d\'eau', water: 'Plan d\'eau', station: 'Gare', aerodrome: 'Aéroport', hotel: 'Hôtel', restaurant: 'Restaurant', cafe: 'Café', bar: 'Bar', pub: 'Pub', museum: 'Musée', school: 'École', university: 'Université', hospital: 'Hôpital', place_of_worship: 'Lieu de culte', park: 'Parc', bridge: 'Pont', bus_stop: 'Arrêt', supermarket: 'Supermarché', parking: 'Parking', lodging: 'Hébergement', hostel: 'Auberge', guest_house: 'Chambres d\'hôtes', fast_food: 'Restauration rapide', beer: 'Bar', nightclub: 'Boîte de nuit', cinema: 'Cinéma', theatre: 'Théâtre', art_gallery: 'Galerie d\'art', attraction: 'Site touristique', castle: 'Château', monument: 'Monument', memorial: 'Mémorial', library: 'Bibliothèque', pharmacy: 'Pharmacie', bank: 'Banque', atm: 'Distributeur', post_office: 'Poste', post: 'Poste', police: 'Police', townhall: 'Mairie', embassy: 'Ambassade', fuel: 'Station-service', bakery: 'Boulangerie', grocery: 'Alimentation', shop: 'Commerce', clothes: 'Vêtements', hairdresser: 'Coiffeur', subway: 'Métro', tram_stop: 'Arrêt de tram', bus: 'Arrêt de bus', rail: 'Gare', airport: 'Aéroport', toilets: 'Toilettes', playground: 'Aire de jeux', cemetery: 'Cimetière', stadium: 'Stade' };
  const ZOOM = { house: 17, street: 16, locality: 14, district: 13, city: 11, county: 9, state: 7, country: 5 };
  const NUMBER_FIRST = /^(FR|MC|LU|GB|IE|US|CA|AU|NZ)$/i;
  function readPhoton(j) {
    const out = [];
    for (const f of (j && Array.isArray(j.features) && j.features) || []) {
      const p = (f && f.properties) || {}, c = f && f.geometry && f.geometry.coordinates;
      if (!okPt(c)) continue;
      const road = p.street || (p.housenumber ? p.locality || p.city : ''), addr = p.housenumber ? (NUMBER_FIRST.test(p.countrycode) ? [p.housenumber, road] : [road, p.housenumber]).filter(Boolean).join(' ') : p.street;
      const name = clean(p.name || addr);
      if (!name) continue;
      const sub = uniq([KINDS[p.osm_value], p.name ? addr : '', [p.postcode, p.city].filter(Boolean).join(' '), p.county && !p.city ? p.county : '', p.state, p.country]).filter((x) => x !== name).join(', ');
      const e = p.extent, bbox = Array.isArray(e) && e.length === 4 && okPt([e[0], e[1]]) && okPt([e[2], e[3]]) && e[0] < e[2] ? [[e[0], Math.min(e[1], e[3])], [e[2], Math.max(e[1], e[3])]] : null;
      if (!out.some((o) => o.name === name && o.sub === sub)) out.push({ name, sub, c: [+c[0], +c[1]], zoom: ZOOM[p.type] || 16, ...(bbox ? { bbox } : {}) });
    }
    return out;
  }
  // L'IGN propose toujours quelque chose, même pour une adresse étrangère : seules les réponses proches du texte sont gardées.
  function readIgn(j, min) {
    const out = [];
    for (const f of (j && Array.isArray(j.features) && j.features) || []) {
      const p = (f && f.properties) || {}, c = f && f.geometry && f.geometry.coordinates;
      if (!okPt(c) || !(p.score >= min)) continue;
      const poi = p._type === 'poi', first = (x) => (Array.isArray(x) ? x[0] : x);
      const name = clean(poi ? first(p.toponym) || first(p.name) : p.name || p.label);
      if (!name) continue;
      const kind = poi ? clean([].concat(p.category).find((x) => x !== 'administratif')) : '';
      const sub = uniq([kind && kind[0].toUpperCase() + kind.slice(1), [first(p.postcode), first(p.city)].filter(Boolean).join(' '), 'France']).filter((x) => x !== name).join(', ');
      if (!out.some((o) => o.name === name && o.sub === sub)) out.push({ name, sub, c: [+c[0], +c[1]], zoom: p.type === 'housenumber' ? 17 : p.type === 'municipality' ? 11 : 16 });
    }
    return out;
  }

  async function ask(url, signal) {
    const stop = new AbortController(), off = () => stop.abort(), timer = setTimeout(off, TIMEOUT);
    if (signal) { if (signal.aborted) off(); signal.addEventListener('abort', off); }
    try {
      const r = await fetch(url, { signal: stop.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } finally { clearTimeout(timer); if (signal) signal.removeEventListener('abort', off); }
  }
  const askPhoton = async (q, signal) => readPhoton(await ask(`${PHOTON}?${new URLSearchParams({ q, limit: LIMIT, lang: 'fr' })}`, signal));
  const askIgn = async (q, index, min, signal) => readIgn(await ask(`${IGN}?${new URLSearchParams({ q, limit: LIMIT, index })}`, signal), min);
  const usesIgn = (q) => /\d/.test(q);

  const seen = new Map(); // une même recherche n'est pas renvoyée
  // → { list, from: ['Photon', 'IGN'], partial } ; partial : Photon n'a pas répondu, résultats en France seulement.
  async function online(text, signal) {
    const q = clean(text).slice(0, 200), key = q.toLowerCase();
    if (seen.has(key)) return seen.get(key);
    const [world, fr] = await Promise.allSettled([askPhoton(q, signal), usesIgn(q) ? askIgn(q, 'address', 0.7, signal) : []]);
    if (signal && signal.aborted) throw new DOMException('', 'AbortError');
    let res;
    if (world.status === 'fulfilled') {
      const a = fr.status === 'fulfilled' ? fr.value : [];
      // Numéro exact trouvé par l'IGN : en tête, sans le doublon de Photon à moins de 100 m environ.
      const far = (x) => !a.some((y) => flat(y.name) === flat(x.name) && Math.hypot((x.c[0] - y.c[0]) * Math.cos(y.c[1] * Math.PI / 180), x.c[1] - y.c[1]) < 0.001);
      res = { list: [...a.slice(0, 3), ...world.value.filter(far)].slice(0, 8), from: a.length ? ['Photon', 'IGN'] : ['Photon'], partial: false };
      if (seen.size > 50) seen.clear();
      seen.set(key, res);
    } else {
      res = { list: await askIgn(q, 'address,poi', 0.5, signal), from: ['IGN'], partial: true };
    }
    return res;
  }
  root.UATU_SEARCH = { codes, nearest, KINDS, mine, online, usesIgn, readPhoton, readIgn, flat };
})(typeof self !== 'undefined' ? self : globalThis);
