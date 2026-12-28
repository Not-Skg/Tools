// Uatu — page « Localiser un code » : ouverte par le clic droit sur une sélection, ou à la main.
// Le décodage est local (geocodes.js). Seules la carte d'aperçu OpenStreetMap et les liens cliqués contactent un service tiers.
(function () {
  'use strict';
  const G = self.UATU_GEO, M = self.UATU_MEASURE;
  const $ = (id) => document.getElementById(id);
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    if (props) for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return el;
  }
  const copyBtn = (text) => { const b = h('button', { type: 'button', class: 'ghost mini', onclick: async () => { try { await navigator.clipboard.writeText(text); b.textContent = 'Copié'; setTimeout(() => { b.textContent = 'Copier'; }, 1200); } catch (e) {} } }, 'Copier'); return b; };
  const precision = (err) => { if (!err) return ''; const m = err * 111000; return m < 1 ? '' : `précision ± ${m < 1000 ? Math.round(m) + ' m' : Math.round(m / 1000) + ' km'}`; };

  const open = (url) => self.uatuOpenExternal(url);
  const ll = (p, n) => `${p.lat.toFixed(n || 6)}, ${p.lon.toFixed(n || 6)}`;

  // Date et heure de SunCalc : gardées d'un point à l'autre.
  const sun = { date: '', time: '' };
  function sunRow(r) {
    const date = h('input', { type: 'date', value: sun.date, 'aria-label': 'Date', oninput: () => { sun.date = date.value; } });
    const time = h('input', { type: 'time', value: sun.time, 'aria-label': 'Heure', oninput: () => { sun.time = time.value; } });
    return h('div', { class: 'sun', hidden: 'hidden' }, date, time, h('button', { type: 'button', class: 'primary', onclick: () => open(G.sunCalcUrl(r.lat, r.lon, date.value, time.value)) }, 'Ouvrir SunCalc'), h('span', { class: 'hint' }, 'Sans date : aujourd\'hui à midi.'));
  }

  const LABEL = { N: 'Nord', S: 'Sud', E: 'Est', O: 'Ouest' };
  function card(r, i, grow, picked) {
    const has = r.lat != null, o = r.options;
    const sel = o ? { ...r, lat: o[picked].lat, lon: o[picked].lon } : r;
    const sunBox = has ? sunRow(sel) : null;
    const el = h('section', { class: 'card res' + (has ? '' : ' nomap') + (grow ? ' grow' : '') },
      h('div', null,
        h('h2', null, h('span', { class: 'chip accent' }, r.kind), h('code', null, r.raw.length > 120 ? r.raw.slice(0, 117) + '…' : r.raw)),
        o ? h('div', { class: 'hemi' }, h('span', { class: 'hint' }, 'Hémisphère non précisé :'), ...o.map((x, k) => h('button', { type: 'button', 'aria-pressed': String(k === picked), title: ll(x), onclick: () => { picks[i] = k; tell(); const next = card(r, i, grow, k); el.replaceWith(next); next.querySelectorAll('.hemi button')[k].focus(); } }, x.label.split(' ').map((c) => LABEL[c]).join(' ')))) : null,
        (r.notes || []).map((n) => h('p', { class: 'hint note' }, n)),
        has ? h('div', { class: 'll' }, h('span', null, ll(sel)), h('small', null, precision(r.err)),
          h('span', { class: 'm-set' },
            h('button', { type: 'button', class: 'mini', title: 'Mesurer une distance ou un azimut à partir de ce point', onclick: () => setPoint('from', sel) }, 'Départ'),
            h('button', { type: 'button', class: 'mini', title: 'Mesurer jusqu\'à ce point', onclick: () => setPoint('to', sel) }, 'Arrivée'),
            window.parent !== window ? h('button', { type: 'button', class: 'mini', title: 'Garder ce point sur ta carte', onclick: () => window.parent.postMessage({ type: 'uatu-tool:map-add', item: { lat: sel.lat, lon: sel.lon, name: nameFor(r) } }, location.origin) }, 'Garder') : null,
            window.parent !== window ? UATU_KEEP.raw(UATU_KEEP.place(flat(r, i)), { cls: 'mini', word: 'Carnet', title: 'Ajoute ce lieu à la note ouverte' }) : null))
          : h('p', { class: 'hint' }, r.w3w ? 'what3words ne se décode qu\'avec leur service : le bouton ouvre le carré sur leur carte.' : 'Code court : Google Maps le résout avec la ville indiquée.'),
        h('div', { class: 'links' }, ...G.mapLinks(sel).map((m) => m.name === 'SunCalc'
          ? h('button', { type: 'button', title: m.title, 'aria-expanded': 'false', onclick: (e) => { sunBox.hidden = !sunBox.hidden; e.currentTarget.setAttribute('aria-expanded', String(!sunBox.hidden)); } }, 'SunCalc…')
          : h('button', { type: 'button', class: m.name === 'Google Maps' ? 'primary' : '', title: m.url, onclick: () => open(m.url) }, m.name))),
        sunBox,
        has ? h('table', { class: 'conv' }, ...G.convert(sel.lat, sel.lon).map(([k, v]) => h('tr', null, h('td', null, k), h('td', { class: 'v' }, v), h('td', { class: 'c' }, copyBtn(v))))) : null),
      // Dans la fenêtre Uatu, c'est la carte qui montre le point. Hémisphère à choisir : carte large, pour voir le pays (ou la mer) d'un coup d'œil.
      has && i < 5 && window.parent === window ? h('iframe', { class: 'map', src: G.embedUrl(sel.lat, sel.lon, o ? 6 : 0), title: 'Aperçu OpenStreetMap', loading: 'lazy', referrerpolicy: 'no-referrer' }) : null);
    return el;
  }

  // Les points lus partent au panneau, qui les montre sur la carte sans les enregistrer. picks : hémisphère choisi.
  let items = [], picks = [];
  const nameFor = (r) => (/[a-z]/i.test(r.raw) && r.raw.length < 40 && !/https?:|°/.test(r.raw) ? r.raw : '');
  function flat(r, i) {
    const p = r.options ? r.options[picks[i] || 0] : r;
    return { lat: p.lat, lon: p.lon, raw: r.raw, kind: r.kind, name: nameFor(r), err: r.err || 0, w3w: !!r.w3w, ambiguous: !!r.options && picks[i] == null };
  }
  function tell() {
    if (window.parent !== window) window.parent.postMessage({ type: 'uatu-tool:places', items: items.map(flat) }, location.origin);
  }

  function render(text) {
    items = M.read(text); picks = [];
    tell();
    $('status').textContent = items.length ? `${items.length} code(s) reconnu(s).` : (text.trim() ? 'Aucun format reconnu. Formats acceptés : coordonnées décimales ou DMS, ///what3words, plus code, geohash, MGRS / UTM, Maidenhead, lien de carte.' : '');
    const firstMap = items.findIndex((r) => r.lat != null);
    $('results').replaceChildren(...items.map((r, i) => card(r, i, i === firstMap, 0)));
  }

  // --- Distance et azimut ---
  // Gardé le temps de la fenêtre (sessionStorage) : localiser un autre point recharge la page sans perdre le départ.
  const KEY = 'uatu-measure';
  const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify({ from: $('m-from').value, to: $('m-to').value, chain: $('m-chain').checked, open: $('measure').open })); } catch (e) { /* facultatif */ } };
  const fmtDist = (m) => (m < 1000 ? `${m.toFixed(m < 100 ? 1 : 0)} m` : `${(m / 1000).toFixed(2)} km`);
  const fmtAz = (a) => (a == null ? '' : `${(+a.toFixed(2) % 360).toFixed(2)}°`);

  function setPoint(which, p) {
    const to = $('m-to');
    if (which === 'from') $('m-from').value = ll(p);
    else to.value = ll(p);
    $('measure').open = true;
    measure();
    $('measure').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  // Calcul sur la sphère, comme dCode ; WGS84 (ellipsoïde, plus exact) affiché à côté.
  function legs(from, lines, chain) {
    let at = from;
    return lines.map((line) => {
      if (!at) return { line, error: 'L\'étape précédente n\'a pas été comprise.' };
      const leg = M.parseLeg(line), p = leg ? null : M.point(line), a = at;
      if (!leg && !p) { if (chain) at = null; return { line, error: 'Ni un point, ni un azimut et une distance.' }; }
      const b = leg ? M.sphereDirect(a, leg.az, leg.dist) : { lat: p.lat, lon: p.lon };
      const s = leg ? { dist: leg.dist, az: leg.az, back: M.sphere(a, b).back } : M.sphere(a, b);
      if (!leg && s.dist < 0.01) s.az = s.back = null;
      if (chain) at = b;
      return { line, a, b, s, leg, w: leg ? M.direct(a, leg.az, leg.dist) : M.inverse(a, b), ambiguous: !!(p && p.options), notes: (p && p.notes) || [] };
    });
  }
  const lineOf = (r) => (r.s.az == null ? [[r.a.lon, r.a.lat], [r.b.lon, r.b.lat]] : M.path(r.a, r.s.az, r.s.dist)).map((c) => c.map((x) => +x.toFixed(6)));
  function traceUrl(rows) {
    const features = rows.map((r) => ({ type: 'Feature', properties: { distance: fmtDist(r.s.dist), azimut: fmtAz(r.s.az) }, geometry: { type: 'LineString', coordinates: lineOf(r) } }));
    for (const p of [rows[0].a, ...rows.map((r) => r.b)]) features.push({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [+p.lon.toFixed(6), +p.lat.toFixed(6)] } });
    return 'https://geojson.io/#data=data:application/json,' + encodeURIComponent(JSON.stringify({ type: 'FeatureCollection', features }));
  }

  function row(r, n, many) {
    if (r.error) return h('div', { class: 'm-row' }, h('p', { class: 'hint note' }, many ? `Étape ${n + 1} : ` : '', r.error));
    const needle = h('span', { class: 'needle', 'aria-hidden': 'true' }, '↑');
    if (r.s.az != null) needle.style.transform = `rotate(${r.s.az}deg)`;
    const main = r.leg ? ll(r.b) : fmtDist(r.s.dist) + (r.s.az == null ? '' : ` · ${fmtAz(r.s.az)}`);
    const second = r.leg
      ? [`${fmtDist(r.s.dist)} · ${fmtAz(r.s.az)} ${M.cardinal(r.s.az)}`, `WGS84 : ${ll(r.w)}`]
      : r.s.az == null ? ['Même point.'] : [`retour ${fmtAz(r.s.back)}`, `WGS84 : ${fmtDist(r.w.dist)} · ${fmtAz(r.w.az)}`, `${(r.s.dist / 1609.344).toFixed(2)} mi`, `${(r.s.dist / 1852).toFixed(2)} NM`];
    return h('div', { class: 'm-row' },
      h('div', { class: 'm-main' }, r.s.az == null ? null : needle, many ? h('span', { class: 'chip' }, String(n + 1)) : null, h('strong', null, main), !r.leg && r.s.az != null ? h('span', { class: 'chip accent' }, M.cardinal(r.s.az)) : null, copyBtn(main)),
      h('div', { class: 'hint', title: 'Grand chiffre : Terre sphérique, comme dCode. WGS84 : ellipsoïde du GPS, plus exact.' }, second.join(' · ')),
      r.ambiguous ? h('p', { class: 'hint note' }, 'Hémisphère non précisé : Nord et Est supposés. Ajoute N/S et E/O pour corriger.') : null,
      r.notes.map((x) => h('p', { class: 'hint note' }, x)),
      h('div', { class: 'links' },
        h('button', { type: 'button', class: 'mini', title: 'Afficher ce point avec sa carte et ses conversions', onclick: () => { $('q').value = ll(r.b); $('form').requestSubmit(); $('results').scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, 'Localiser l\'arrivée'),
        r.s.az == null ? null : h('button', { type: 'button', class: 'mini', title: 'Continuer tout droit : ajoute une étape avec le même cap et la même distance', onclick: () => prolong(r) }, 'Prolonger')));
  }
  // Même droite, même longueur, depuis l'arrivée. Le cap change en route sur une longue distance : on prend celui de l'arrivée.
  function prolong(r) {
    const az = (r.s.back + 180) % 360, line = `${az.toFixed(2)}° ${(r.s.dist / 1000).toFixed(3)} km`;
    $('m-chain').checked = true;
    const to = $('m-to');
    to.value = to.value.trim() + '\n' + line;
    measure();
  }

  // Carte du tracé, dans la fenêtre : seulement quand le bloc est ouvert, et après une courte pause de frappe.
  let traceTimer = 0, traced = [];
  function trace(rows) {
    traced = rows;
    clearTimeout(traceTimer);
    traceTimer = setTimeout(() => {
      if (!$('measure').open) return;
      const many = rows.length > 1;
      self.UATU_TRACE.show($('m-map'), rows.length ? { lines: rows.map((x) => lineOf(x.r)), labels: ['Départ', ...rows.map((x) => (many ? String(x.n + 1) : 'Arrivée'))] } : null);
    }, 400);
  }

  function measure() {
    const lines = $('m-to').value.split(/\n+/).map((x) => x.trim()).filter(Boolean), fromText = $('m-from').value.trim();
    const from = fromText ? M.point(fromText) : null, chain = $('m-chain').checked;
    $('m-chain-l').hidden = lines.length < 2;
    $('m-to').rows = Math.min(8, Math.max(2, lines.length + 1));
    save();
    const out = $('m-out');
    $('m-sum').textContent = '';
    if (!from) trace([]);
    if (!from) return out.replaceChildren(...(fromText ? [h('p', { class: 'hint note' }, 'Départ non reconnu.')] : lines.length ? [h('p', { class: 'hint' }, 'Indique le point de départ.')] : []));
    const rows = legs(from, lines, chain), ok = rows.filter((r) => !r.error), many = rows.length > 1;
    trace(rows.map((r, n) => ({ r, n })).filter((x) => !x.r.error));
    if (ok.length === 1 && !many) $('m-sum').textContent = `${fmtDist(ok[0].s.dist)} · ${fmtAz(ok[0].s.az)}`;
    out.replaceChildren(...[
      from.options ? h('p', { class: 'hint note' }, 'Départ sans hémisphère : Nord et Est supposés. Ajoute N/S et E/O pour corriger.') : null,
      ...(from.notes || []).map((n) => h('p', { class: 'hint note' }, n)),
      ...rows.map((r, n) => row(r, n, many)),
      ok.length ? h('div', { class: 'm-foot' },
        many && chain && ok.length === rows.length ? h('span', null, 'Total : ', h('strong', null, fmtDist(ok.reduce((t, r) => t + r.s.dist, 0)))) : null,
        h('button', { type: 'button', class: 'ghost', title: 'Ouvre le tracé dans geojson.io, dans Safari (vue satellite, dessin)', onclick: () => open(traceUrl(ok)) }, 'Ouvrir en grand')) : null
    ].filter(Boolean));
  }
  for (const id of ['m-from', 'm-to']) $(id).addEventListener('input', measure);
  $('m-chain').addEventListener('change', measure);
  $('measure').addEventListener('toggle', () => { save(); if ($('measure').open) trace(traced); });
  $('m-swap').addEventListener('click', () => {
    const lines = $('m-to').value.split(/\n+/).map((x) => x.trim()).filter(Boolean), from = M.point($('m-from').value);
    if (!lines.length || !from) return;
    // Un azimut n'est pas un point : on inverse avec le point atteint.
    const last = legs(from, lines, $('m-chain').checked).pop();
    if (last.error) return;
    $('m-to').value = $('m-from').value.trim();
    $('m-from').value = last.leg || lines.length > 1 ? ll(last.b) : lines[0];
    measure();
  });
  try {
    const old = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    if (old) { $('m-from').value = old.from || ''; $('m-to').value = old.to || ''; $('m-chain').checked = old.chain !== false; $('measure').open = !!old.open; measure(); }
  } catch (e) { /* facultatif */ }

  // Signale la recherche au panneau (historique des outils), même origine uniquement.
  const signal = (q) => { if (window.parent !== window && String(q).trim()) window.parent.postMessage({ type: 'uatu-tool:searched', q: String(q) }, location.origin); };
  const PARAMS = new URLSearchParams(location.search);
  if (PARAMS.get('embed') === '1') document.documentElement.classList.add('embed');
  const q = PARAMS.get('q') || '';
  $('q').value = q;
  render(q);
  signal(q);
  $('form').addEventListener('submit', (e) => { e.preventDefault(); signal($('q').value); PARAMS.set('q', $('q').value); history.replaceState(null, '', '?' + PARAMS.toString()); render($('q').value); });
  $('q').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('form').requestSubmit(); } });
})();
