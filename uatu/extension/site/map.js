// Uatu — Carte : points, distances, cercles et surfaces de skg, rangés en calques et en groupes.
// Affichée dans le panneau (tiroir, agrandie ou à droite), indépendante de la page visitée. Tout reste dans storage.local (clé uatu-map) ;
// seules les zones affichées sont demandées à tiles.openfreemap.org, et, en vue satellite, à data.geopf.fr (IGN) et tiles.maps.eox.at (Sentinel-2).
// Recherche : le texte part à photon.komoot.io (et data.geopf.fr) seulement quand skg appuie sur Entrée ; voir geosearch.js.
// Messages avec le panneau : voir popup/mapview.js et la fin de ce fichier. Dans le tiroir du panneau (« small »), la carte est seule, sans la liste.
(function () {
  'use strict';
  const D = self.UATU_MAP, I = self.UATU_ICONS, S = self.UATU_SEARCH, M = self.UATU_MEASURE, ml = self.maplibregl;
  const $ = (id) => document.getElementById(id);
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    if (props) for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'value') el.value = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return el;
  }
  const svg = (d) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', '0 0 16 16'); p.setAttribute('d', d); s.append(p); return s; };
  const EYE = 'M1.2 8S3.8 3.6 8 3.6 14.8 8 14.8 8 12.2 12.4 8 12.4 1.2 8 1.2 8zM8 6.2a1.8 1.8 0 1 0 0 3.6a1.8 1.8 0 0 0 0-3.6z', SHUT = EYE + 'M2.5 13.5l11-11', DOTS = 'M3.5 8h.1M8 8h.1M12.5 8h.1';
  const COLORS = ['#c2264f', '#e8722c', '#f2c037', '#2f9e6e', '#1f8fc4', '#3557c9', '#8547c2', '#d65db1', '#7a5236', '#2b3431'];
  const KIND = { point: 'Point', line: 'Distance', circle: 'Cercle', area: 'Surface' };
  const MAX_ITEMS = 5000;

  let st = D.empty(), sel = null, tool = null, draft = [], cursor = null, renaming = null, opened = null;
  let prefs = { color: COLORS[0], icon: 'dot', d: 1000, unit: 'km', sat: false, poi: true };
  const byId = (list, id) => list.find((x) => x.id === id) || null;
  const item = (id) => byId(st.items, id);
  const shown = (it) => { const l = byId(st.layers, it.layer), g = it.group && byId(st.groups, it.group); return it.on !== false && l.on && (!g || g.on); };
  const kindOf = (it) => (it.track ? 'Tracé' : KIND[it.type]);
  const nameOf = (it) => it.name || kindOf(it) + ' sans nom';
  const measure = (it) => (it.type === 'line' ? D.fmtDist(D.length(it.pts)) : it.type === 'area' ? D.fmtArea(D.area(it.pts)) : it.type === 'circle' ? 'Ø ' + fmtDiam(it) : '');
  const fmtDiam = (it) => `${+(it.d / D.UNITS[it.unit || 'km']).toFixed(3)} ${it.unit || 'km'}`;

  // ---------- Enregistrement ----------
  // storage.local peut échouer dans Safari (« Disk I/O error ») : on réessaie, puis on le dit. Une carte qui n'a pas pu être lue n'est jamais écrasée.
  // Une clé par carte (popup/maps.js) : « uatu-map » pour la première, « uatu-map:<nom> » pour les autres. Le panneau dit laquelle ouvrir.
  const keysOf = (k) => (k ? ['uatu-map:' + k, 'uatu-map-view:' + k] : ['uatu-map', 'uatu-map-view']);
  let which = new URLSearchParams(location.search).get('map') || '', [KEY, VIEW] = keysOf(which), seenAt = '';
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let loaded = false, dirty = false, saving = false, saveTimer = 0;
  async function store(fn) { for (let i = 0; ; i++) { try { return await fn(); } catch (e) { if (i === 3) throw e; await wait(250 * (i + 1)); } } }
  function save() { if (probes.length) tellKnown(); dirty = true; clearTimeout(saveTimer); saveTimer = setTimeout(flush, 250); }
  async function flush() {
    clearTimeout(saveTimer);
    if (!loaded || !dirty || saving) return;
    saving = true; dirty = false;
    try { await store(() => chrome.storage.local.set({ [KEY]: { ...st, prefs, m: Date.now() } })); told(); if ($('alert').dataset.kind === 'save') alert_(); }
    catch (e) {
      dirty = true;
      alert_('save', 'La carte n\'a pas pu être enregistrée : les derniers changements seront perdus à la fermeture d\'Uatu.', ['Réessayer', flush], ['Exporter', exportAll]);
    }
    saving = false;
    if (dirty && !$('alert').dataset.kind) save();
  }
  function alert_(kind, text, ...acts) {
    const a = $('alert');
    a.hidden = !kind; a.dataset.kind = kind || '';
    a.replaceChildren(...(kind ? [text, h('div', null, ...acts.map(([t, f]) => h('button', { type: 'button', class: 'mini', onclick: f }, t)))] : []));
  }
  async function load() {
    try {
      const o = await store(() => chrome.storage.local.get([KEY, VIEW]));
      if (o[KEY]) { prefs = { ...prefs, ...(o[KEY].prefs || {}) }; const { prefs: _, m, ...rest } = o[KEY]; st = D.repair(rest); }
      loaded = true;
      alert_();
      render();
      return o[VIEW] || null;
    } catch (e) {
      alert_('load', 'Ta carte enregistrée n\'a pas pu être lue. Rien n\'est effacé ; ce que tu ajoutes maintenant ne sera pas gardé.', ['Relire', async () => { if (st.items.length && !dropOk()) return; const v = await load(); if (v && map) map.jumpTo(v); }]);
      return null;
    }
  }
  let dropAsked = false;
  const dropOk = () => { if (dropAsked) return true; dropAsked = true; toast('Relire remplacera ce que tu viens d\'ajouter. Clique encore pour confirmer.'); return false; };
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  addEventListener('pagehide', flush);

  // ---------- Changements, annulation ----------
  const past = [], future = [];
  let lastKey = '', lastAt = 0;
  // key : des frappes successives dans un même champ comptent pour un seul changement.
  function change(fn, key) {
    const now = Date.now();
    if (!key || key !== lastKey || now - lastAt > 3000) { past.push(JSON.stringify(st)); while (past.length > 40 || past.length > 1 && past.reduce((n, x) => n + x.length, 0) > 4e7) past.shift(); }
    lastKey = key || ''; lastAt = now; future.length = 0;
    fn();
    save();
  }
  function travel(from, to) {
    if (!from.length) return;
    to.push(JSON.stringify(st)); st = JSON.parse(from.pop()); lastKey = '';
    if (sel && !item(sel)) sel = null;
    renaming = null; opened = null;
    save(); hideToast(); render();
  }
  const undo = () => travel(past, future), redo = () => travel(future, past);

  let toastTimer = 0;
  function toast(text, label, fn) {
    clearTimeout(toastTimer);
    $('toast').hidden = false;
    $('toast').replaceChildren(h('span', null, text), label ? h('button', { type: 'button', class: 'mini', onclick: () => { hideToast(); fn(); } }, label) : '');
    toastTimer = setTimeout(hideToast, label ? 8000 : 5000);
  }
  function hideToast() { $('toast').hidden = true; }
  const plural = (n, w) => `${n} ${w}${n > 1 ? 's' : ''}`;

  function add(it) {
    const full = { id: D.uid(), name: '', note: '', color: prefs.color, on: true, layer: st.dest.layer, group: st.dest.group, ...(it.type === 'point' ? { icon: prefs.icon } : {}), ...it };
    change(() => {
      st.items.push(full);
      // Un élément ajouté se voit : sa destination est réaffichée et dépliée.
      for (const x of [byId(st.layers, full.layer), full.group && byId(st.groups, full.group)]) if (x) x.on = x.open = true;
    });
    return full;
  }
  function select(id, focus) {
    sel = id;
    if (id) $('import').hidden = true;
    render();
    if (id) { $('side').scrollTop = 0; if (focus) { const n = $('sheet').querySelector('input[type="text"]'); if (n) { n.focus(); n.select(); } } }
  }
  function remove(ids, what) {
    const n = ids.size;
    change(() => { st.items = st.items.filter((i) => !ids.has(i.id)); });
    if (ids.has(sel)) sel = null;
    render();
    toast(what || (n > 1 ? `${n} éléments supprimés.` : 'Élément supprimé.'), 'Annuler', undo);
  }

  // ---------- Carte ----------
  const STYLE = 'https://tiles.openfreemap.org/styles/liberty';
  const BLANK = { version: 8, sources: {}, layers: [{ id: 'fond', type: 'background', paint: { 'background-color': '#e8ebe6' } }] };
  const FR = { 'NavigationControl.ZoomIn': 'Zoomer', 'NavigationControl.ZoomOut': 'Dézoomer', 'AttributionControl.ToggleAttribution': 'Sources de la carte', 'Map.Title': 'Carte', 'Popup.Close': 'Fermer' };
  // Vue satellite, sans clé : Sentinel-2 dans le monde (10 m par pixel), photos aériennes de l'IGN par-dessus en France.
  // Esri World Imagery écarté : ses conditions demandent un compte ArcGIS hors édition d'OpenStreetMap.
  const SAT = {
    's-monde': { type: 'raster', tileSize: 256, maxzoom: 14, tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2025_3857/default/g/{z}/{y}/{x}.jpg'], attribution: '<a href="https://cloudless.eox.at" target="_blank">EOxCloudless by EOX</a> (Copernicus Sentinel 2025)' },
    's-ign': { type: 'raster', tileSize: 256, minzoom: 13, maxzoom: 19, tiles: ['uatu-ign://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/jpeg&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}'], attribution: '© IGN' }
  };
  // Hors de France, l'IGN renvoie du blanc : on le rend transparent (à partir des coins de l'image), pour voir Sentinel-2 dessous.
  ml.addProtocol('uatu-ign', async (req, abort) => {
    const r = await fetch(req.url.replace('uatu-ign:', 'https:'), { signal: abort.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!r.ok) throw new Error('IGN ' + r.status);
    const img = await createImageBitmap(await r.blob()), w = img.width, n = w * img.height, c = document.createElement('canvas');
    c.width = w; c.height = img.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, w, img.height), px = d.data, white = (i) => px[i * 4 + 3] && px[i * 4] > 250 && px[i * 4 + 1] > 250 && px[i * 4 + 2] > 250;
    const todo = [0, w - 1, n - w, n - 1].filter(white);
    if (!todo.length) return { data: img };
    while (todo.length) {
      const i = todo.pop();
      if (!white(i)) continue;
      px[i * 4 + 3] = 0;
      if (i % w) todo.push(i - 1);
      if ((i + 1) % w) todo.push(i + 1);
      if (i >= w) todo.push(i - w);
      if (i < n - w) todo.push(i + w);
    }
    g.putImageData(d, 0, 0);
    return { data: await createImageBitmap(c) };
  });
  const fc = (features) => ({ type: 'FeatureCollection', features });
  const feat = (type, coordinates, properties) => ({ type: 'Feature', properties: properties || {}, geometry: { type, coordinates } });
  let map = null, ready = false, blank = false, baseTimer = 0;
  ml.setWorkerUrl(new URL('../lib/maplibre/maplibre-gl-csp-worker.js', location.href).href); // version sans code injecté (CSP)

  const placeOf = (v) => v.center.map((x) => x.toFixed(6)) + ' ' + v.zoom.toFixed(2);
  function startMap(view) {
    if (view) seenAt = placeOf(view = { center: view.center, zoom: view.zoom });
    try {
      map = new ml.Map({ container: 'map', style: STYLE, center: [2.6, 46.7], zoom: 4.6, ...(view || {}), locale: FR, attributionControl: { compact: false }, dragRotate: false, pitchWithRotate: false, touchPitch: false, maxPitch: 0 });
    } catch (e) { mapMsg('La carte ne peut pas s\'afficher ici (WebGL indisponible). La liste et l\'import restent utilisables.'); return; }
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    map.addControl(new ml.NavigationControl({ showCompass: false }), 'top-right');
    map.addControl(new ml.ScaleControl({ maxWidth: 90 }), 'bottom-left');
    map.on('error', (e) => { if (!ready && !(e && e.tile)) noBase(); });
    const pick = (sat, t, title) => h('button', { type: 'button', 'data-sat': sat ? '1' : '', title, onclick: () => { prefs.sat = sat; save(); paintBase(); } }, t);
    const base = h('div', { class: 'maplibregl-ctrl maplibregl-ctrl-group', role: 'group', 'aria-label': 'Fond de carte' }, pick(false, 'Plan', 'Plan OpenStreetMap'), pick(true, 'Satellite', 'Photos aériennes de l\'IGN en France, Sentinel-2 ailleurs (10 m par pixel)'),
      h('button', { type: 'button', 'data-poi': '1', title: 'Points d\'intérêt du plan : bars, hôtels, restaurants, musées, arrêts… Un clic dessus pour les utiliser', onclick: () => { prefs.poi = !prefs.poi; save(); paintBase(); if (prefs.poi && map.getZoom() < 14) toast('Zoome jusqu\'au quartier pour voir les POI : bars, hôtels, musées…'); } }, 'POI'));
    base.id = 'base';
    map.addControl({ onAdd: () => base, onRemove: () => base.remove() }, 'bottom-right');
    paintBase();
    map.on('style.load', setup);
    map.on('styleimagemissing', (e) => pinImage(e.id));
    map.on('moveend', () => {
      const c = map.getCenter(), view = { center: [D.normLon(c.lng), c.lat], zoom: map.getZoom() }, at = placeOf(view);
      if (loaded && at !== seenAt) { seenAt = at; chrome.storage.local.set({ [VIEW]: { ...view, m: Date.now() } }).then(told).catch(() => {}); }
    });
    baseTimer = setTimeout(noBase, 15000);
    bindMap();
  }
  function mapMsg(text, label, fn) {
    $('mapmsg').hidden = !text;
    $('mapmsg').replaceChildren(text || '', label ? h('button', { type: 'button', class: 'mini', onclick: fn }, label) : '');
  }
  // Fond injoignable : les éléments restent visibles et mesurables sur un fond uni.
  function noBase() {
    clearTimeout(baseTimer);
    if (ready || blank) return;
    blank = true;
    map.setStyle(BLANK, { diff: false });
    mapMsg('Le fond de carte ne s\'est pas chargé. Tes éléments restent là.', 'Réessayer', () => { blank = ready = false; mapMsg(); baseTimer = setTimeout(noBase, 15000); map.setStyle(STYLE, { diff: false }); });
  }
  const streets = new Map(); // apparence d'origine des noms de rues, remise en mode Plan
  const poiLayers = () => map.getStyle().layers.filter((l) => l.type === 'symbol' && /^poi/.test(l.id)).map((l) => l.id);
  function paintBase() {
    const sat = !!prefs.sat;
    for (const b of document.querySelectorAll('#base button')) b.setAttribute('aria-pressed', String(b.dataset.poi ? prefs.poi : !!b.dataset.sat === sat));
    if (!map || !map.getLayer('s-ign')) return;
    const show = (id, on) => map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
    for (const id of Object.keys(SAT)) show(id, sat);
    for (const id of poiLayers()) show(id, prefs.poi);
    for (const l of map.getStyle().layers) {
      if (l.type === 'fill-extrusion') show(l.id, !sat); // immeubles en volume : dessinés par-dessus la photo
      if (/^highway-name/.test(l.id)) for (const [k, v] of [['text-color', '#1c1c1c'], ['text-halo-color', 'rgba(255,255,255,.9)'], ['text-halo-width', 1.6]]) {
        if (!streets.has(l.id + k)) streets.set(l.id + k, map.getPaintProperty(l.id, k));
        map.setPaintProperty(l.id, k, sat ? v : streets.get(l.id + k));
      }
    }
  }
  function pinImage(id) {
    const m = /^pin\|(#[0-9a-f]{6})\|(.*)$/.exec(id);
    if (!m || map.hasImage(id)) return;
    const p = I.pin(m[1], m[2]);
    map.addImage(id, { width: p.width, height: p.height, data: p.data }, { pixelRatio: p.ratio });
  }
  function setup() {
    clearTimeout(baseTimer);
    for (const l of map.getStyle().layers) {
      const t = l.type === 'symbol' && l.layout && JSON.stringify(l.layout['text-field'] || '');
      if (t && /name[:_]en/.test(t)) map.setLayoutProperty(l.id, 'text-field', ['coalesce', ['get', 'name:fr'], ['get', 'name']]);
    }
    // Bars, hôtels et autres lieux du plan : un cran de zoom plus tôt que le style d'origine, et plus lisibles sur une photo.
    for (const [id, z] of [['poi_r1', 14], ['poi_r7', 15], ['poi_r20', 16]]) if (map.getLayer(id)) { map.setLayerZoomRange(id, z, 24); map.setPaintProperty(id, 'text-color', '#3d3d3d'); map.setPaintProperty(id, 'text-halo-width', 1.6); }
    // Images sous les noms du plan : villes et rues restent lisibles.
    const names = map.getStyle().layers.find((l) => l.type === 'symbol');
    for (const [id, src] of Object.entries(SAT)) { map.addSource(id, src); map.addLayer({ id, type: 'raster', source: id, layout: { visibility: 'none' } }, names && names.id); }
    paintBase();
    for (const s of ['fills', 'lines', 'speed', 'pts', 'draft', 'handles']) map.addSource('u-' + s, { type: 'geojson', data: fc([]), ...(s === 'lines' || s === 'speed' ? { tolerance: 0.2 } : {}) });
    const round = { 'line-cap': 'round', 'line-join': 'round' }, on = ['==', ['get', 'sel'], 1];
    map.addLayer({ id: 'u-fills', type: 'fill', source: 'u-fills', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['case', on, 0.24, 0.13] } });
    map.addLayer({ id: 'u-edge', type: 'line', source: 'u-lines', layout: round, paint: { 'line-color': '#fff', 'line-width': ['case', on, 8, 5.5], 'line-opacity': 0.85 } });
    map.addLayer({ id: 'u-lines', type: 'line', source: 'u-lines', layout: round, paint: { 'line-color': ['get', 'color'], 'line-width': ['case', on, 4, 2.6], 'line-opacity': ['case', ['==', ['get', 'speed'], 1], 0, 1] } });
    map.addLayer({ id: 'u-speed', type: 'line', source: 'u-speed', layout: round, paint: { 'line-color': ['get', 'color'], 'line-width': ['case', on, 5, 3.4] } });
    map.addLayer({ id: 'u-hit', type: 'line', source: 'u-lines', paint: { 'line-width': 16, 'line-opacity': 0 } });
    map.addLayer({ id: 'u-pts', type: 'symbol', source: 'u-pts', layout: { 'icon-image': ['get', 'img'], 'icon-anchor': 'bottom', 'icon-size': ['case', on, 1.22, 0.92], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'symbol-sort-key': ['get', 'z'] } });
    map.addLayer({ id: 'u-draft', type: 'line', source: 'u-draft', filter: ['==', ['geometry-type'], 'LineString'], layout: round, paint: { 'line-color': ['get', 'color'], 'line-width': 3, 'line-dasharray': [0.1, 1.8] } });
    const knob = { 'circle-radius': ['case', ['==', ['get', 'main'], 1], 6, 5], 'circle-color': '#fff', 'circle-stroke-color': ['get', 'color'], 'circle-stroke-width': 2.5 };
    map.addLayer({ id: 'u-snap', type: 'circle', source: 'u-draft', filter: ['==', ['get', 'ring'], 1], paint: { 'circle-radius': 14, 'circle-color': ['get', 'color'], 'circle-opacity': 0.2, 'circle-stroke-color': ['get', 'color'], 'circle-stroke-width': 3 } });
    map.addLayer({ id: 'u-draft-pts', type: 'circle', source: 'u-draft', filter: ['all', ['==', ['geometry-type'], 'Point'], ['!', ['has', 'ring']]], paint: knob });
    map.addLayer({ id: 'u-handles', type: 'circle', source: 'u-handles', paint: knob });
    ready = !blank;
    if (ready) mapMsg();
    paint();
  }

  // Noms et mesures : du texte HTML, pour que toutes les écritures et les emojis s'affichent. Placés seulement s'il y a la place.
  const labelBox = h('div', { 'aria-hidden': 'true' });
  labelBox.id = 'labels';
  let labels = [];
  function placeLabels() {
    if (!map) return;
    const kids = [], used = [], w = map.getContainer().clientWidth, hh = map.getContainer().clientHeight;
    if (st.labels) for (const l of labels) {
      if (kids.length >= 250) break;
      const lon = map.getCenter().lng + D.normLon(l.at[0] - map.getCenter().lng), p = map.project([lon, l.at[1]]);
      if (p.x < -60 || p.y < -20 || p.x > w + 60 || p.y > hh + 20) continue;
      const long = Math.min(170, Math.max(l.text.length, (l.sub || '').length) * 6.6 + 16), tall = l.sub && l.text ? 32 : 18;
      const box = [p.x - long / 2, p.y + l.dy, p.x + long / 2, p.y + l.dy + tall];
      if (!l.sel && used.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
      used.push(box);
      const el = h('div', { class: 'lb' + (l.sel ? ' sel' : '') }, l.text ? h('span', null, l.text) : null, l.sub ? h('small', null, l.sub) : null);
      el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y + l.dy)}px) translateX(-50%)`;
      kids.push(el);
    }
    labelBox.replaceChildren(...kids);
  }
  function labelOf(it) {
    const base = { text: it.name, sel: it.id === sel, dy: 3 };
    if (it.type === 'point') return it.name ? { ...base, at: it.c } : null;
    const sub = measure(it);
    if (it.type === 'circle') { const p = M.sphereDirect({ lon: it.c[0], lat: it.c[1] }, 180, it.d / 2); return { ...base, sub, at: [p.lon, p.lat], dy: 5 }; }
    if (it.type === 'line') { const l = D.path(it.pts), total = D.length(l); let run = 0; for (const s of D.segments(l)) { if (run + s.dist >= total / 2) { const p = M.sphereDirect(s.a, s.az || 0, total / 2 - run); return { ...base, sub, at: [p.lon, p.lat], dy: 6 }; } run += s.dist; } return { ...base, sub, at: it.pts[0], dy: 6 }; }
    const l = D.path(it.pts, true), xs = l.map((p) => p[0]), ys = l.map((p) => p[1]);
    return { ...base, sub, at: [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2], dy: -14 };
  }

  let painting = 0;
  function paint() { if (!painting) painting = requestAnimationFrame(() => { painting = 0; paintNow(); }); }
  function paintNow() {
    if (!map || !map.getSource('u-pts')) return;
    const fills = [], lines = [], fast = [], pts = [], rank = new Map(st.layers.map((l, i) => [l.id, i]));
    labels = [];
    // Le premier calque de la liste passe au-dessus.
    const list = st.items.filter(shown).sort((a, b) => rank.get(b.layer) - rank.get(a.layer));
    list.forEach((it, i) => {
      const p = { id: it.id, color: it.color, sel: it.id === sel ? 1 : 0 };
      if (it.type === 'point') pts.push(feat('Point', it.c, { ...p, img: `pin|${it.color}|${it.icon || 'dot'}`, z: p.sel ? 1e6 : i }));
      else { const o = D.outline(it), byV = colored(it); lines.push(feat('LineString', o, byV ? { ...p, speed: 1 } : p)); if (byV) for (const r of speedRuns(it)) fast.push(feat('LineString', r.l, { sel: p.sel, color: r.color })); if (it.type !== 'line') fills.push(feat('Polygon', [D.fill(o, D.isNorth(it))], p)); }
      const l = labelOf(it);
      if (l) labels.push(l);
    });
    labels.sort((a, b) => b.sel - a.sel);
    map.getSource('u-fills').setData(fc(fills)); map.getSource('u-lines').setData(fc(lines)); map.getSource('u-speed').setData(fc(fast)); map.getSource('u-pts').setData(fc(pts));
    map.getSource('u-handles').setData(fc(handles()));
    paintDraft();
    placeLabels();
  }
  // Poignées de l'élément choisi : sommets, ou centre et bord d'un cercle.
  function handles() {
    const it = sel && !tool && item(sel);
    if (!it || !shown(it) || it.type === 'point') return [];
    if (it.type === 'circle') { const e = M.sphereDirect({ lon: it.c[0], lat: it.c[1] }, 90, it.d / 2); return [feat('Point', it.c, { k: 'c', main: 1, color: it.color }), feat('Point', [it.c[0] + D.normLon(e.lon - it.c[0]), e.lat], { k: 'd', main: 1, color: it.color })]; }
    if (it.track) return trackMarks(it);
    return it.pts.length > 200 ? [] : it.pts.map((p, i) => feat('Point', p, { k: i, color: it.color }));
  }

  // Tracé enregistré : départ, arrivée, arrêts, et le point lu sur le profil.
  const MARK = { start: '#2f9e6e', end: '#c2264f', stop: '#f2c037' };
  const infos = new WeakMap(); // un tracé ne change pas : calculé une fois
  const infoOf = (it) => { if (!infos.has(it.track)) infos.set(it.track, D.trackInfo(it)); return infos.get(it.track); };
  // Tracé coloré selon la vitesse : du plus clair (lent) au plus foncé (rapide), lisible aussi sans distinguer les teintes.
  const SPEED = ['#f5a623', '#ea6a2c', '#cf3355', '#8a2283', '#33105c'], NO_SPEED = '#8d9793';
  const colored = (it) => !!(it.speed && it.track && infoOf(it).v);
  const runsOf = new WeakMap();
  function speedRuns(it) {
    if (runsOf.has(it.track)) return runsOf.get(it.track);
    const f = infoOf(it), k = f.v.map((v) => D.speedClass(f, v)), out = [];
    for (let a = 0; a < k.length;) { let b = a + 1; while (b < k.length && k[b] === k[a]) b++; out.push({ l: D.path(it.pts.slice(a, b + 1)), color: k[a] < 0 ? NO_SPEED : SPEED[k[a]] }); a = b; }
    runsOf.set(it.track, out);
    return out;
  }
  function speedKey(f) {
    const n = (i) => String(+(i * f.scale).toFixed(1)).replace('.', ',');
    return h('div', { class: 'spd', role: 'img', 'aria-label': `Couleurs par pas de ${n(1)} km/h, du plus lent au plus rapide` },
      ...SPEED.map((c, i) => { const e = h('span', null, h('i'), i === 4 ? n(4) + ' et +' : i ? n(i) : '0'); e.firstChild.style.background = c; return e; }), h('b', null, 'km/h'));
  }
  // Vitesse sous la souris, sur un tracé horodaté : une ligne par passage au même endroit.
  const tip = h('div', { id: 'spdtip', hidden: true, 'aria-hidden': 'true' });
  const hideTip = () => { tip.hidden = true; };
  function speedTip(e, hits) {
    const own = hits.map((x) => item(x.properties.id)).filter((x) => x && x.track && infoOf(x).v), it = own.find((x) => x.id === sel) || own[0];
    if (!it) return hideTip();
    const a = map.unproject([e.point.x - 8, e.point.y]), b = map.unproject([e.point.x + 8, e.point.y]), r = M.sphere({ lon: a.lng, lat: a.lat }, { lon: b.lng, lat: b.lat }).dist / 2;
    const f = infoOf(it), k = it.track, l = D.passes(it, [e.lngLat.lng, e.lngLat.lat], r);
    if (!l.length) return hideTip();
    const line = ({ i, f: q }) => {
      const s = f.v[i], t = k.t[i] != null && k.t[i + 1] != null ? k.t0 + k.t[i] + (k.t[i + 1] - k.t[i]) * q : null, mk = h('i');
      mk.style.background = it.speed ? (s == null ? NO_SPEED : SPEED[D.speedClass(f, s)]) : it.color;
      return h('div', null, mk, h('b', null, s == null ? 'vitesse inconnue' : D.fmtSpeed(s)), t == null ? null : ` ${D.fmtTime(t)} UTC`);
    };
    tip.replaceChildren(...l.slice(0, 4).map(line), ...(l.length > 4 ? [h('div', null, `+ ${plural(l.length - 4, 'passage')}`)] : []));
    tip.hidden = false;
    const w = map.getContainer().clientWidth, hh = map.getContainer().clientHeight, x = e.point.x + 14, y = e.point.y + 14;
    tip.style.left = Math.max(4, x + tip.offsetWidth > w - 4 ? e.point.x - tip.offsetWidth - 12 : x) + 'px';
    tip.style.top = Math.max(4, y + tip.offsetHeight > hh - 4 ? e.point.y - tip.offsetHeight - 12 : y) + 'px';
  }
  let trackAt = null;
  function trackMarks(it) {
    const f = infoOf(it), dot = (c, color, main) => feat('Point', c, { color, ...(main ? { main: 1 } : {}) });
    return [...f.stops.map((s) => dot(s.c, MARK.stop)), dot(it.pts[it.pts.length - 1], MARK.end, 1), dot(it.pts[0], MARK.start, 1), ...(trackAt && trackAt.id === it.id ? [dot(it.pts[trackAt.i], '#16201c', 1)] : [])];
  }

  // ---------- Dessin ----------
  // Lieu du plan (bar, hôtel…) sous le curseur : { name, sub, c }. Rien si les POI sont masqués.
  function poiAt(e) {
    const r = 4, ids = map.getLayer('s-ign') && prefs.poi ? poiLayers() : [];
    const f = ids.length ? map.queryRenderedFeatures([[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]], { layers: ids })[0] : null;
    if (!f || f.geometry.type !== 'Point') return null;
    const p = f.properties, kind = S.KINDS[p.subclass] || S.KINDS[p.class] || '', name = String(p['name:fr'] || p.name || '').slice(0, 200);
    return { name: name || kind, sub: name ? kind : '', c: f.geometry.coordinates.map((x) => +x.toFixed(7)) };
  }
  const near = (e, dist) => { // point existant sous le curseur : on s'y accroche
    const r = dist || 6, f = map.queryRenderedFeatures([[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]], { layers: ['u-pts'] })[0];
    const it = f && item(f.properties.id);
    return it ? it.c : null;
  };
  let snap = null; // POI auquel le tracé s'accroche, entouré sur la carte
  const pos = (e) => { const own = near(e); snap = own ? null : poiAt(e); return own || (snap && snap.c) || free(e); };
  const free = (e) => [+e.lngLat.lng.toFixed(7), +e.lngLat.lat.toFixed(7)];
  function setTool(t) {
    tool = t && t !== tool ? t : null;
    draft = []; cursor = null; snap = null;
    if (tool && popup && popup.poi) closePopup(); // le lieu reste cliquable avec l'outil
    if (tool) { sel = null; $('import').hidden = true; }
    if (map) map.doubleClickZoom[tool ? 'disable' : 'enable']();
    $('map').classList.toggle('drawing', !!tool);
    for (const b of document.querySelectorAll('#tools button')) b.setAttribute('aria-pressed', String(b.dataset.tool === tool));
    drawBar();
    render();
  }
  function diamFields(value, unit, onset) {
    const n = h('input', { type: 'text', inputmode: 'decimal', class: 'mono', 'aria-label': 'Diamètre', size: 7, value: String(value) });
    const u = h('select', { 'aria-label': 'Unité' }, Object.keys(D.UNITS).map((k) => h('option', { value: k }, k)));
    u.value = unit;
    const go = () => { const v = parseFloat(n.value.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.')), d = v * D.UNITS[u.value]; onset(v > 0 && d >= 0.1 && d <= D.MAX_D ? d : null, u.value); };
    n.addEventListener('input', go); u.addEventListener('change', go);
    return [n, u];
  }
  const DIAM_ERR = 'Diamètre entre 10 cm et 20 000 km.';
  function drawBar() {
    const b = $('draw');
    b.hidden = !tool;
    if (!tool) return;
    const x = h('button', { type: 'button', class: 'ghost mini', title: 'Abandonner (Échap)', onclick: () => setTool(null) }, 'Annuler');
    if (tool === 'point') return b.replaceChildren('Clique sur la carte, ou sur un POI.', x);
    if (tool === 'circle') {
      const err = h('span', { class: 'err' });
      return b.replaceChildren('Diamètre', ...diamFields(+(prefs.d / D.UNITS[prefs.unit]).toFixed(3), prefs.unit, (d, u) => { err.textContent = d ? '' : DIAM_ERR; if (d) { prefs.d = d; prefs.unit = u; paintDraft(); } }), 'puis clique le centre.', err, x);
    }
    const min = tool === 'line' ? 2 : 3, live = h('strong', { id: 'live' });
    b.replaceChildren(draft.length ? live : tool === 'line' ? 'Clique le départ, puis chaque étape.' : 'Clique chaque coin de la surface.', ...(draft.length ? [
      h('button', { type: 'button', class: 'mini', title: 'Retire le dernier point posé (⌫)', onclick: back }, '⌫'),
      h('button', { type: 'button', class: 'mini primary', title: 'Entrée, ou double-clic', disabled: draft.length < min, onclick: finish }, 'Terminer')] : []), x);
    liveText();
  }
  function liveText() {
    const s = $('live');
    if (!s) return;
    const pts = cursor ? [...draft, cursor] : draft;
    if (tool === 'line') { const seg = D.segments(pts), last = seg[seg.length - 1]; s.textContent = last ? D.fmtDist(D.length(pts)) + (last.az == null ? '' : ` · ${D.fmtAz(last.az)}`) : '0 m'; }
    else s.textContent = pts.length < 3 ? D.fmtDist(D.length(pts)) : D.fmtArea(D.area(pts));
  }
  function paintDraft() {
    if (!map || !map.getSource('u-draft')) return;
    const out = [], color = prefs.color;
    if (tool === 'circle' && cursor) out.push(feat('LineString', D.circle(cursor, prefs.d), { color }), feat('Point', cursor, { color, main: 1 }));
    if ((tool === 'line' || tool === 'area') && draft.length) {
      const pts = cursor ? [...draft, cursor] : draft;
      if (pts.length > 1) out.push(feat('LineString', D.path(pts, tool === 'area' && pts.length > 2), { color }));
      draft.forEach((p) => out.push(feat('Point', p, { color })));
    }
    if (tool && snap) out.push(feat('Point', snap.c, { color, ring: 1 }));
    map.getSource('u-draft').setData(fc(out));
  }
  function back() { draft.pop(); drawBar(); paintDraft(); }
  function finish() {
    if (!tool || draft.length < (tool === 'line' ? 2 : 3)) return;
    const it = { type: tool, pts: draft };
    setTool(null);
    select(add(it).id, true);
    if (small) toast(measure(it) + ' : gardé sur ta carte.', 'Annuler', undo);
  }
  function mapClick(e) {
    if (!tool) {
      closePopup();
      const box = [[e.point.x - 3, e.point.y - 3], [e.point.x + 3, e.point.y + 3]], own = map.queryRenderedFeatures(box, { layers: ['u-pts'] })[0], poi = own ? null : poiAt(e);
      // Un POI passe avant les tracés, pour rester cliquable dans un cercle ou une surface.
      if (poi) { if (sel) select(null); return showPlace(poi, true); }
      const hit = own || map.queryRenderedFeatures(box, { layers: ['u-hit'] })[0] || map.queryRenderedFeatures(e.point, { layers: ['u-fills'] })[0];
      const id = hit ? hit.properties.id : null;
      if (id !== sel) select(id);
      return;
    }
    const p = pos(e);
    if (tool === 'point') { const poi = poiAt(e), c = poi ? poi.c : [D.normLon(e.lngLat.lng), e.lngLat.lat].map((x) => +x.toFixed(7)); setTool(null); return select(add({ type: 'point', c, name: poi ? poi.name : '' }).id, true); }
    if (tool === 'circle') { 
      setTool(null);
      const it = add({ type: 'circle', c: [D.normLon(p[0]), p[1]], d: prefs.d, unit: prefs.unit });
      select(it.id, true);
      // Trop petit ou trop grand pour l'échelle actuelle : on cadre dessus.
      const e2 = M.sphereDirect({ lon: it.c[0], lat: it.c[1] }, 0, it.d / 2), r = Math.abs(map.project([it.c[0], e2.lat]).y - map.project(it.c).y);
      if (r < 14 || r > map.getContainer().clientHeight / 2) fit([it]);
      return;
    }
    // Deuxième clic d'un double-clic : même endroit, rien à ajouter. Clic sur le premier coin : surface fermée.
    const px = (q) => { const a = map.project(q); return Math.hypot(a.x - e.point.x, a.y - e.point.y); };
    if (draft.length && px(draft[draft.length - 1]) < 5) return;
    if (tool === 'area' && draft.length > 2 && px(draft[0]) < 9) return finish();
    draft.push(p); cursor = null;
    drawBar(); paintDraft();
  }

  // ---------- Clic droit ----------
  const google = {
    street: (c) => `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${D.fmtLL(c).replace(' ', '')}`,
    sat: (c) => `https://www.google.com/maps/@?api=1&map_action=map&center=${D.fmtLL(c).replace(' ', '')}&zoom=18&basemap=satellite`
  };
  function closeMenu() { $('ctx').hidden = true; }
  function openMenu(e) {
    e.originalEvent.preventDefault();
    const f = map.queryRenderedFeatures(e.point, { layers: map.getLayer('u-pts') ? ['u-pts'] : [] })[0], it = f && item(f.properties.id);
    const poi = it ? null : poiAt(e), poiName = poi ? poi.name : '';
    const c = it ? it.c : poi ? poi.c : [+D.normLon(e.lngLat.lng).toFixed(7), +e.lngLat.lat.toFixed(7)], m = $('ctx');
    const entry = (t, title, fn) => h('button', { type: 'button', role: 'menuitem', title, onclick: () => { closeMenu(); fn(); } }, t);
    m.replaceChildren(h('p', null, (it && it.name) || poiName || D.fmtLL(c, 5)),
      entry('Street View', 'Ouvre la vue la plus proche dans Safari ; sans prise de vue à côté, Google affiche seulement la carte', () => uatuOpenExternal(google.street(c))),
      entry('Google Maps satellite', 'Images plus fines hors de France, dans Safari', () => uatuOpenExternal(google.sat(c))),
      it ? entry('Modifier ce point', '', () => { setTool(null); select(it.id); if (small) parent.postMessage({ type: 'uatu-map:big' }, location.origin); }) : entry(poiName ? 'Ajouter à ma carte' : 'Ajouter un point ici', '', () => { setTool(null); select(add({ type: 'point', c, name: poiName }).id, true); }),
      ...(embedded ? [
        entry('Fiche du lieu', 'Conversions, SunCalc, distance et azimut', () => parent.postMessage({ type: 'uatu-map:locate', q: D.fmtLL(c) }, location.origin)),
        entry('Ajouter au carnet', '', () => parent.postMessage({ type: 'uatu-map:note', item: { lat: c[1], lon: c[0], raw: (it && it.name) || poiName, kind: 'point' } }, location.origin))] : []),
      entry('Copier la position', '', () => navigator.clipboard.writeText(D.fmtLL(c)).then(() => toast('Position copiée.')).catch(() => toast('Copie refusée par Safari.'))));
    m.hidden = false;
    const s = $('stage');
    m.style.left = Math.max(4, Math.min(e.point.x, s.clientWidth - m.offsetWidth - 4)) + 'px';
    m.style.top = Math.max(4, Math.min(e.point.y, s.clientHeight - m.offsetHeight - 4)) + 'px';
    m.querySelector('button').focus({ preventScroll: true });
  }
  addEventListener('pointerdown', (e) => { if (!$('ctx').contains(e.target)) closeMenu(); }, true);
  addEventListener('blur', closeMenu);

  // ---------- Recherche ----------
  // Pendant la frappe : éléments de skg et coordonnées, lus ici. Entrée (ou un clic sur la dernière ligne) : recherche en ligne.
  let options = [], active = -1, asking = null, popup = null;
  function closeSearch() { if (asking) { asking.abort(); asking = null; } $('found').hidden = true; $('q').setAttribute('aria-expanded', 'false'); $('q').removeAttribute('aria-activedescendant'); }
  function setActive(i) {
    active = i;
    options.forEach((o, k) => o.el.setAttribute('aria-selected', String(k === i)));
    if (options[i]) { $('q').setAttribute('aria-activedescendant', options[i].el.id); options[i].el.scrollIntoView({ block: 'nearest' }); } else $('q').removeAttribute('aria-activedescendant');
  }
  // rows : { icon, name, sub, title, go } ou nœud à afficher tel quel.
  function showFound(rows, at) {
    options = [];
    $('found').replaceChildren(...rows.map((r) => {
      if (r.nodeType) return r;
      const i = options.length, el = h('div', { class: 'opt', role: 'option', id: 'opt-' + i, title: r.title || [r.name, r.sub].filter(Boolean).join('\n'), onmousemove: () => { if (active !== i) setActive(i); }, onmousedown: (e) => e.preventDefault(), onclick: r.go }, r.icon, h('div', null, h('b', null, r.name), r.sub ? h('small', null, r.sub) : null));
      options.push({ el, go: r.go });
      return el;
    }));
    $('found').hidden = !rows.length;
    $('found').scrollTop = 0;
    $('q').setAttribute('aria-expanded', String(!!rows.length));
    setActive(options.length ? at || 0 : -1);
  }
  const PIN = 'M8 14.5S3.2 9.9 3.2 6.3a4.8 4.8 0 0 1 9.6 0C12.8 9.9 8 14.5 8 14.5zM8 4.7a1.6 1.6 0 1 0 0 3.2a1.6 1.6 0 0 0 0-3.2z';
  const way = (t) => h('span', { class: 'way', 'aria-hidden': 'true' }, t);
  const mineRows = (q) => {
    const l = S.mine(st.items, q);
    return l.slice(0, 5).map((it) => { const box = it.group ? byId(st.groups, it.group) : byId(st.layers, it.layer); return { icon: mark(it), name: nameOf(it), sub: ['Ta carte', box && box.name, measure(it), shown(it) ? '' : 'masqué'].filter(Boolean).join(' · '), go: () => goMine(it.id) }; });
  };
  function suggest() {
    const q = $('q').value.trim();
    $('q-clear').hidden = !$('q').value;
    if (asking) { asking.abort(); asking = null; }
    if (!q) return showFound([]);
    const known = S.codes(q, centre()), sure = codeRows(known.filter((k) => k.sure)), maybe = codeRows(known.filter((k) => !k.sure));
    // « Londres EC1Y8SY » : le dernier mot ressemble à un code sans en être sûrement un.
    const words = q.split(/\s+/), spot = known.length ? null : D.readLine(q), doubt = spot && words.length > 1 && [words[0], words[words.length - 1]].some((w) => S.codes(w).some((k) => !k.sure));
    const rows = [...sure, ...mineRows(q)];
    if (spot) rows.unshift({ icon: way(svg(PIN)), name: D.fmtLL(spot.c), sub: spot.hint || (spot.ambiguous ? 'Coordonnées sans N/S/E/O : vérifie le signe' : 'Coordonnées'), go: () => goTo({ name: spot.name, sub: '', c: spot.c, zoom: 16 }) });
    if (q.length > 1) rows.push({ icon: way('↵'), name: `Chercher « ${q} »`, sub: 'Envoie ce texte à Photon (OpenStreetMap) ou à l\'IGN', go: () => searchOnline(q) });
    const online = rows.length - 1;
    // Entrée lance la recherche en ligne, sauf si le texte est une position ou un code sûr.
    showFound([...rows, ...maybe], sure.length || (spot && !doubt) ? 0 : online);
  }
  const centre = () => { if (!map) return null; const c = map.getCenter(); return [D.normLon(c.lng), c.lat]; };
  // Une étiquette et un cadrage à la taille de la zone que le code désigne.
  const codePlace = (k, sub) => { const e = Math.max(k.err || 0, 0.0004), w = Math.min(90, e / Math.max(0.1, Math.cos(k.c[1] * Math.PI / 180))); return { name: k.full || k.name, sub, c: k.c, zoom: 16, bbox: [[k.c[0] - w, Math.max(-85, k.c[1] - e)], [k.c[0] + w, Math.min(85, k.c[1] + e)]] }; };
  const around = (k) => { const m = (k.err || 0) * 111320; return m >= 10 ? ` · ± ${m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(m < 1e4 ? 1 : 0) + ' km'}` : ''; };
  const codeRows = (list) => list.map((k) => {
    if (k.w3w) return { icon: way('↗'), name: k.name, sub: 'what3words : ouvre le carré sur leur site, dans Safari', go: () => { closeSearch(); uatuOpenExternal('https://what3words.com/' + encodeURIComponent(k.w3w)); } };
    if (k.place) return { icon: way('↵'), name: `${k.name} près de « ${k.place} »`, sub: 'Plus code court · envoie seulement le nom du lieu à Photon ou à l\'IGN', go: () => searchShort(k) };
    const sub = `${k.kind} · ${D.fmtLL(k.c, 5)}${around(k)}`;
    return { icon: way(svg(PIN)), name: k.name, sub, go: () => goTo(codePlace(k, sub)) };
  });
  // Plus code court avec une ville : on cherche la ville, puis le code le plus proche d'elle.
  async function searchShort(k) {
    if (asking) asking.abort();
    const mine = asking = new AbortController();
    showFound([h('p', null, 'Recherche…')], -1);
    let res = null;
    try { res = await S.online(k.place, mine.signal); } catch { /* aucun service n'a répondu */ }
    if (asking !== mine) return;
    asking = null;
    const seen = new Set(), rows = [];
    for (const p of res ? res.list : []) {
      const r = S.nearest(k.name, p.c);
      if (!r || seen.has(r.code) || rows.length === 5) continue;
      seen.add(r.code);
      const near = [p.name, p.sub].filter(Boolean).join(', ');
      rows.push({ icon: way(svg(PIN)), name: r.code, sub: 'Près de ' + near, go: () => goTo(codePlace({ name: r.code, c: r.c, err: r.err }, 'Près de ' + near)) });
    }
    if (rows.length) return showFound([res.partial ? h('p', { class: 'warn' }, 'Photon ne répond pas : recherche faite en France seulement.') : null, ...rows, h('p', null, res.from.map((f) => ({ Photon: 'Photon, © OpenStreetMap', IGN: 'IGN' }[f])).join(' · '))].filter(Boolean), 0);
    showFound([h('p', { class: res ? null : 'warn' }, res ? `« ${k.place} » introuvable.` : 'La recherche en ligne ne répond pas.'), { icon: way('↻'), name: 'Réessayer', go: () => searchShort(k) }]);
  }
  async function searchOnline(q) {
    if (asking) asking.abort();
    const mine = asking = new AbortController();
    showFound([...mineRows(q), h('p', null, 'Recherche…')], -1);
    setActive(-1);
    let res = null;
    try { res = await S.online(q, mine.signal); } catch { /* aucun service n'a répondu */ }
    if (asking !== mine) return; // texte changé ou recherche fermée entre-temps
    asking = null;
    const local = mineRows(q), maybe = codeRows(S.codes(q, centre()).filter((k) => !k.place));
    if (!res) return showFound([...local, h('p', { class: 'warn' }, 'La recherche en ligne ne répond pas.'), { icon: way('↻'), name: 'Réessayer', go: () => searchOnline(q) }, ...maybe]);
    showFound([res.partial ? h('p', { class: 'warn' }, 'Photon ne répond pas : recherche faite en France seulement.') : null, ...local, ...res.list.map((r) => ({ icon: way(svg(PIN)), name: r.name, sub: r.sub, go: () => goTo(r) })), ...maybe,
      res.list.length ? null : h('p', null, res.partial ? 'Rien trouvé en France.' : 'Aucun lieu trouvé. Essaie avec la ville ou le pays.'),
      res.partial ? { icon: way('↻'), name: 'Réessayer dans le monde', go: () => searchOnline(q) } : null,
      res.list.length ? h('p', null, res.from.map((f) => ({ Photon: 'Photon, © OpenStreetMap', IGN: 'IGN' }[f])).join(' · ')) : null].filter(Boolean), res.list.length ? local.length : 0);
  }
  function goMine(id) {
    const it = item(id);
    if (!it) return;
    closeSearch(); $('q').blur(); closePopup();
    if (!shown(it)) {
      change(() => { for (const x of [it, byId(st.layers, it.layer), it.group && byId(st.groups, it.group)]) if (x) x.on = true; });
      toast('Cet élément était masqué : il est réaffiché.', 'Annuler', undo);
    }
    if (tool) render(); else select(id); // un tracé en cours n'est pas perdu
    fit([it]);
  }
  function closePopup() { if (popup) { popup.remove(); popup = null; } }
  function goTo(r) {
    closeSearch(); $('q').blur();
    const c = showPlace(r);
    if (!map) return;
    const pad = pads(), cam = r.bbox && map.cameraForBounds(r.bbox, { padding: pad, maxZoom: 17 });
    // Même décalage dans les deux cas : l'étiquette tient sous les outils.
    map.easeTo({ center: r.bbox && cam ? cam.center : c, zoom: cam ? cam.zoom : r.zoom, ...(cam ? {} : { offset: [0, 45] }), duration: 500 });
    const mine = popup;
    map.once('moveend', () => { if (popup === mine) nudge(); });
  }
  // Étiquette d'un lieu trouvé, ou d'un POI cliqué (la carte bouge alors juste assez pour la montrer).
  function showPlace(r, poi) {
    closePopup();
    const c = [+D.normLon(r.c[0]).toFixed(7), +r.c[1].toFixed(7)];
    const put = () => { closePopup(); const it = add({ type: 'point', c, name: r.name.slice(0, 200) }); if (tool) { render(); toast('Point ajouté.'); } else select(it.id, true); };
    if (!map) { put(); return c; }
    popup = new ml.Popup({ closeOnClick: false, maxWidth: 'none', focusAfterOpen: false, locale: FR }).setLngLat(c).setDOMContent(h('div', { class: 'hit' }, h('b', null, r.name || D.fmtLL(c)), r.sub ? h('p', null, r.sub) : r.name ? h('p', null, D.fmtLL(c)) : null, h('div', null, h('button', { type: 'button', class: 'mini primary', onclick: put }, 'Ajouter à ma carte'), h('button', { type: 'button', class: 'mini', onclick: () => uatuOpenExternal(google.street(c)) }, 'Street View')))).addTo(map);
    popup.poi = !!poi;
    if (poi) nudge();
    return c;
  }
  // La carte bouge juste assez pour que l'étiquette ne soit ni coupée, ni sous les outils.
  function nudge() {
    if (!popup || !popup.isOpen()) return;
    const b = popup.getElement().getBoundingClientRect(), m = map.getContainer().getBoundingClientRect(), top = $('tools').getBoundingClientRect().bottom + 6;
    const dx = b.left < m.left + 6 ? b.left - m.left - 6 : b.right > m.right - 46 ? b.right - m.right + 46 : 0, dy = b.top < top ? b.top - top : b.bottom > m.bottom - 6 ? b.bottom - m.bottom + 6 : 0;
    if (dx || dy) map.panBy([dx, dy], { duration: 250 });
  }
  function bindSearch() {
    const q = $('q');
    q.addEventListener('input', suggest);
    q.addEventListener('focus', () => { if ($('found').hidden && q.value.trim()) suggest(); });
    q.addEventListener('blur', () => { if (!asking) closeSearch(); });
    q.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (e.key === 'Escape') { e.stopPropagation(); if (!$('found').hidden) closeSearch(); else if (q.value) { q.value = ''; suggest(); closePopup(); } else q.blur(); }
      else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if ($('found').hidden) suggest(); if (!asking && options[active]) options[active].go(); }
      else if (/^Arrow(Up|Down)$/.test(e.key) && options.length) { e.preventDefault(); const n = options.length; setActive(active < 0 ? (e.key === 'ArrowDown' ? 0 : n - 1) : (active + (e.key === 'ArrowDown' ? 1 : n - 1)) % n); }
    });
    $('q-clear').addEventListener('click', () => { q.value = ''; suggest(); closePopup(); q.focus(); });
    addEventListener('pointerdown', (e) => { if (!$('search').contains(e.target)) closeSearch(); }, true);
  }

  function bindMap() {
    map.on('contextmenu', openMenu);
    map.on('movestart', () => { closeMenu(); hideTip(); });
    map.getContainer().append(labelBox, tip);
    map.on('move', placeLabels);
    map.on('resize', placeLabels);
    map.on('click', mapClick);
    map.on('dblclick', (e) => { if (tool === 'line' || tool === 'area') { e.preventDefault(); finish(); } });
    map.on('mousemove', (e) => {
      if (tool) hideTip();
      if (tool === 'point') { const was = snap; snap = poiAt(e); if (was || snap) paintDraft(); return; }
      if (tool) { cursor = pos(e); liveText(); paintDraft(); return; }
      if (tool || !map.getSource('u-pts')) return;
      const under = map.queryRenderedFeatures(e.point, { layers: ['u-pts', 'u-hit', 'u-fills'] });
      if (e.originalEvent.buttons) hideTip(); else speedTip(e, under.filter((x) => x.layer.id === 'u-hit'));
      map.getCanvas().style.cursor = grab(e) ? 'move' : under.length || poiAt(e) ? 'pointer' : '';
    });
    map.getCanvas().addEventListener('mouseleave', () => { hideTip(); if (tool && (cursor || snap)) { cursor = snap = null; liveText(); paintDraft(); } });
    map.on('mousedown', drag); map.on('touchstart', drag);
  }
  // Seul l'élément choisi se déplace : pas de repère bougé par erreur en promenant la carte.
  function grab(e) {
    const it = sel && !tool && item(sel);
    if (!it || it.track || !map.getSource('u-pts')) return null; // un tracé enregistré ne se déforme pas
    const box = [[e.point.x - 7, e.point.y - 7], [e.point.x + 7, e.point.y + 7]];
    if (it.type === 'point') return map.queryRenderedFeatures(e.point, { layers: ['u-pts'] }).some((f) => f.properties.id === sel) ? { it, k: 'p' } : null;
    const f = map.queryRenderedFeatures(box, { layers: ['u-handles'] });
    const main = f.find((x) => x.properties.k === 'd') || f[0];
    return main ? { it, k: main.properties.k } : null;
  }
  function drag(e) {
    if (e.originalEvent.button || e.originalEvent.ctrlKey || (e.points && e.points.length > 1)) return;
    const g = grab(e);
    if (!g) return;
    e.preventDefault(); // la carte ne bouge pas
    const { it, k } = g, id = it.id, start = map.unproject(e.point), from = k === 'p' ? it.c : null, touch = e.type === 'touchstart';
    let moved = false;
    const key = 'drag' + Date.now();
    const move = (ev) => {
      if (!moved && Math.hypot(ev.point.x - e.point.x, ev.point.y - e.point.y) < 3) return;
      moved = true;
      change(() => {
        const t = item(id), p = [+ev.lngLat.lng.toFixed(7), +ev.lngLat.lat.toFixed(7)];
        // Le repère suit la souris sans sauter : on garde l'écart entre le clic et sa pointe.
        if (k === 'p') { const a = map.project(start), b = map.project(from), q = map.unproject([ev.point.x + b.x - a.x, ev.point.y + b.y - a.y]); t.c = [+D.normLon(q.lng).toFixed(7), +q.lat.toFixed(7)]; }
        else if (k === 'c') t.c = [D.normLon(p[0]), p[1]];
        else if (k === 'd') { const d = 2 * M.sphere({ lon: t.c[0], lat: t.c[1] }, { lon: p[0], lat: p[1] }).dist, u = D.UNITS[t.unit || 'km']; t.d = Math.min(D.MAX_D, Math.max(0.1, +(d / u).toPrecision(4) * u)); }
        else t.pts[k] = p;
      }, key);
      lastAt = Date.now();
      paint(); renderSheet();
    };
    const end = () => { map.off(touch ? 'touchmove' : 'mousemove', move); removeEventListener(touch ? 'touchend' : 'mouseup', end); lastKey = ''; if (moved) render(); };
    map.on(touch ? 'touchmove' : 'mousemove', move);
    addEventListener(touch ? 'touchend' : 'mouseup', end);
  }

  // Place prise par les boutons posés sur la carte ; dans le tiroir, il n'y en a presque pas.
  const pads = () => (small ? { top: Math.min(82, map.getContainer().clientHeight * .42), bottom: 24, left: 40, right: 48 } : { top: 140, bottom: 50, left: 45, right: 45 });
  function fit(items) {
    if (!map || !items.length) return;
    const b = new ml.LngLatBounds(), ref = items[0].c ? items[0].c[0] : items[0].pts[0][0];
    for (const it of items) { const l = it.type === 'point' ? [it.c] : D.outline(it), s = ref + D.normLon(l[0][0] - ref) - l[0][0]; for (const p of l) b.extend([p[0] + s, Math.max(-85, Math.min(85, p[1]))]); }
    map.fitBounds(b, { padding: pads(), maxZoom: 16, duration: 500 });
  }

  // ---------- Liste : calques, groupes, éléments ----------
  // Hors saisie (annulation, œil…), la fiche est refaite en entier ; renderSheet() seul ne met à jour que les mesures.
  function render() { $('sheet').dataset.stale = '1'; renderList(); renderSheet(); paint(); }
  const countOf = (box, isGroup) => st.items.filter((i) => (isGroup ? i.group : i.layer) === box.id).length;

  function destOptions(selected) {
    const out = [];
    for (const l of st.layers) { out.push(h('option', { value: l.id + '|' }, l.name)); for (const g of st.groups) if (g.layer === l.id) out.push(h('option', { value: l.id + '|' + g.id }, `${l.name} › ${g.name}`)); }
    const s = selected.layer + '|' + (selected.group || '');
    for (const o of out) if (o.value === s) o.selected = true;
    return out;
  }
  const destOf = (v) => { const [layer, group] = v.split('|'); return { layer, group: group || null }; };

  function renderList() {
    const open = !sel && $('import').hidden;
    $('list').hidden = !open;
    if (!open) return;
    $('b-undo').disabled = !past.length;
    $('b-labels').setAttribute('aria-pressed', String(st.labels));
    $('b-export').disabled = $('b-fit').disabled = !st.items.length;
    $('dest').replaceChildren(...destOptions(st.dest));
    const kids = new Map();
    for (const it of st.items) { const k = it.group || it.layer; if (!kids.has(k)) kids.set(k, []); kids.get(k).push(it); }
    $('tree').replaceChildren(...st.layers.map((l, i) => {
      const groups = st.groups.filter((g) => g.layer === l.id);
      return h('div', { class: 'card layer' }, head(l, false, i, st.layers), l.open ? [
        ...groups.map((g, j) => h('div', { class: 'in-group' }, head(g, true, j, groups), g.open ? ((kids.get(g.id) || []).map(row).concat(kids.has(g.id) ? [] : h('p', { class: 'none' }, 'Groupe vide.'))) : null)),
        ...(kids.get(l.id) || []).map(row),
        !groups.length && !kids.has(l.id) ? h('p', { class: 'none' }, st.items.length ? 'Calque vide.' : 'Pose un point avec les outils de la carte, ou colle une liste de coordonnées avec « Importer ».') : null] : null);
    }));
    const r = $('tree').querySelector('.rename');
    if (r && document.activeElement !== r) { r.focus(); r.select(); r.scrollIntoView({ block: 'nearest' }); }
  }

  const eye = (x, what) => h('button', { type: 'button', class: 'icon', 'aria-pressed': String(x.on !== false), title: (x.on !== false ? 'Masquer ' : 'Afficher ') + what, 'aria-label': (x.on !== false ? 'Masquer ' : 'Afficher ') + (x.name || what), onclick: () => { change(() => { x.on = x.on === false; }); render(); } }, svg(x.on !== false ? EYE : SHUT));

  function head(box, isGroup, index, siblings) {
    const n = countOf(box, isGroup), what = isGroup ? 'ce groupe' : 'ce calque';
    const list = () => st.items.filter((i) => (isGroup ? i.group : i.layer) === box.id);
    const toggle = () => { box.open = !box.open; save(); renderList(); };
    let name;
    if (renaming === box.id) {
      const done = (ok) => { if (renaming !== box.id) return; renaming = null; const v = name.value.trim().slice(0, 80); if (ok && v && v !== box.name) change(() => { box.name = v; }); renderList(); };
      name = h('input', { type: 'text', class: 'rename', value: box.name, 'aria-label': 'Nom', onblur: () => done(true), onkeydown: (e) => { if (e.key === 'Enter') done(true); else if (e.key === 'Escape') { e.stopPropagation(); done(false); } } });
    } else name = h('button', { type: 'button', class: 'label', title: 'Double-clic pour renommer', onclick: (e) => { if (e.detail < 2) toggle(); }, ondblclick: () => { renaming = box.id; box.open = !box.open; renderList(); } }, box.name);
    const r = h('div', { class: 'row ' + (isGroup ? 'group' : 'head') + (box.on ? '' : ' off') },
      h('button', { type: 'button', class: 'tri', 'aria-expanded': String(!!box.open), 'aria-label': box.open ? 'Replier' : 'Déplier', onclick: toggle }, box.open ? '▼' : '▶'), name, h('span', { class: 'val' }, n || ''),
      h('button', { type: 'button', class: 'icon', title: 'Renommer, colorer, déplacer, supprimer', 'aria-label': 'Actions sur ' + box.name, 'aria-expanded': String(opened === box.id), onclick: () => { opened = opened === box.id ? null : box.id; renderList(); } }, svg(DOTS)), eye(box, what));
    droppable(r, isGroup ? { layer: box.layer, group: box.id } : { layer: box.id, group: null });
    if (opened !== box.id) return r;
    const move = (d) => { const o = siblings[index + d], src = isGroup ? st.groups : st.layers; change(() => { const a = src.indexOf(box), b = src.indexOf(o); [src[a], src[b]] = [src[b], src[a]]; }); render(); };
    return [r, h('div', { class: 'acts' },
      h('button', { type: 'button', class: 'mini', onclick: () => { renaming = box.id; opened = null; renderList(); } }, 'Renommer'),
      n ? h('button', { type: 'button', class: 'mini', onclick: () => fit(list()) }, 'Cadrer') : null,
      n ? h('input', { type: 'color', value: list()[0].color, title: 'Une même couleur pour tout ' + what, 'aria-label': 'Couleur de tout ' + what, onchange: (e) => { const c = e.target.value; change(() => list().forEach((i) => { i.color = c; })); render(); } }) : null,
      h('button', { type: 'button', class: 'mini', disabled: !index, 'aria-label': 'Monter', title: 'Monter', onclick: () => move(-1) }, '↑'),
      h('button', { type: 'button', class: 'mini', disabled: index === siblings.length - 1, 'aria-label': 'Descendre', title: 'Descendre', onclick: () => move(1) }, '↓'),
      isGroup && st.layers.length > 1 ? h('select', { 'aria-label': 'Déplacer dans un autre calque', onchange: (e) => { const to = e.target.value; change(() => { list().forEach((i) => { i.layer = to; }); box.layer = to; if (st.dest.group === box.id) st.dest.layer = to; }); render(); } }, st.layers.map((l) => h('option', { value: l.id, selected: l.id === box.layer }, l.name))) : null,
      isGroup || st.layers.length > 1 ? h('button', { type: 'button', class: 'mini', style: 'color: var(--danger); margin-left: auto', onclick: () => drop(box, isGroup) }, 'Supprimer') : null)];
  }
  function drop(box, isGroup) {
    const n = countOf(box, isGroup);
    change(() => {
      st.items = st.items.filter((i) => (isGroup ? i.group : i.layer) !== box.id);
      if (isGroup) st.groups = st.groups.filter((g) => g !== box); else { st.layers = st.layers.filter((l) => l !== box); st.groups = st.groups.filter((g) => g.layer !== box.id); }
      if (isGroup ? st.dest.group === box.id : st.dest.layer === box.id) st.dest = { layer: isGroup ? box.layer : st.layers[0].id, group: null };
    });
    opened = null;
    render();
    toast(`« ${box.name} » supprimé${n ? ' avec ' + plural(n, 'élément') : ''}.`, 'Annuler', undo);
  }

  function mark(it) {
    const d = h('span', { class: 'dot ' + it.type });
    if (it.type === 'circle') d.style.borderColor = it.color; else d.style.background = it.color;
    if (it.type === 'point') d.append(I.chip(it.icon || 'dot', 13, I.dark(it.color) ? '#14201b' : '#fff'));
    return d;
  }
  function row(it) {
    const r = h('div', { class: 'row item' + (it.on === false ? ' off' : ''), draggable: 'true' }, mark(it),
      h('button', { type: 'button', class: 'label', onclick: () => { select(it.id); fit([it]); } }, it.name || h('span', { class: 'untitled' }, nameOf(it))),
      h('span', { class: 'val' }, measure(it)), eye(it, 'cet élément'));
    r.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/uatu-item', it.id); e.dataTransfer.effectAllowed = 'move'; });
    return r;
  }
  function droppable(el, to) {
    const ok = (e) => [...e.dataTransfer.types].includes('text/uatu-item');
    el.addEventListener('dragover', (e) => { if (ok(e)) { e.preventDefault(); el.classList.add('drop'); } });
    el.addEventListener('dragleave', () => el.classList.remove('drop'));
    el.addEventListener('drop', (e) => { if (!ok(e)) return; e.preventDefault(); const it = item(e.dataTransfer.getData('text/uatu-item')); if (it) { change(() => Object.assign(it, to)); render(); } });
  }
  function newBox(isGroup) {
    const id = D.uid();
    change(() => {
      if (isGroup) { const l = byId(st.layers, st.dest.layer); l.open = l.on = true; st.groups.push({ id, layer: l.id, name: `Groupe ${st.groups.length + 1}`, on: true, open: true }); st.dest = { layer: l.id, group: id }; }
      else { st.layers.unshift({ id, name: `Calque ${st.layers.length + 1}`, on: true, open: true }); st.dest = { layer: id, group: null }; }
    });
    renaming = id;
    render();
  }

  // ---------- Fiche d'un élément ----------
  let sheetFor = null;
  function palette(cur, set) {
    const box = h('div', { class: 'sw' }), custom = h('input', { type: 'color', value: cur, title: 'Autre couleur', 'aria-label': 'Autre couleur', oninput: () => { mark_(custom.value); set(custom.value); } });
    const mark_ = (c) => { for (const b of box.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.c === c)); };
    box.append(...COLORS.map((c) => { const b = h('button', { type: 'button', 'data-c': c, 'aria-label': 'Couleur ' + c, onclick: () => { custom.value = c; mark_(c); set(c); } }); b.style.background = c; return b; }), custom);
    mark_(cur);
    return box;
  }
  function iconPicker(cur, set) {
    const box = h('div', { class: 'ic' }), free = h('input', { type: 'text', placeholder: 'A, 7, 🚩…', title: 'Une lettre, un ou deux chiffres, ou un emoji', 'aria-label': 'Lettre, chiffre ou emoji', value: I.char(cur) });
    const press = (k) => { for (const b of box.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.k === k)); };
    free.addEventListener('input', () => { const c = I.first(free.value); const k = c ? 'txt:' + c : 'dot'; press(k); set(k); });
    box.append(...Object.entries(I.ICONS).map(([k, v]) => h('button', { type: 'button', 'data-k': k, title: v[0], 'aria-label': v[0], onclick: () => { free.value = ''; press(k); set(k); } }, I.chip(k, 15, '#ece6d9'))), free);
    press(cur);
    return box;
  }
  const field = (label, ...kids) => h('div', { class: 'field' }, h('span', { class: 'lab' }, label), ...kids);
  const copy = (text, b) => navigator.clipboard.writeText(text).then(() => { const t = b.textContent; b.textContent = 'Copié'; setTimeout(() => { b.textContent = t; }, 1200); }).catch(() => toast('Copie refusée par Safari.'));

  function measures(it) {
    const box = h('div', { class: 'meas' }), big = (t) => h('div', { class: 'big' }, t), p = (t, c) => h('p', { class: c || null }, t);
    if (it.track) return trackSheet(it, box, big, p);
    if (it.type === 'line') {
      const seg = D.segments(it.pts), one = seg.length === 1;
      box.append(big(D.fmtDist(D.length(it.pts)) + (one && seg[0].az != null ? ` · ${D.fmtAz(seg[0].az)}` : '')));
      box.append(p(`WGS84 : ${D.fmtDist(D.lengthWgs(it.pts))}` + (one && seg[0].az != null ? ` · ${M.cardinal(seg[0].az)} · retour ${D.fmtAz(seg[0].back)}` : ` · ${plural(seg.length, 'étape')}`)));
      if (!one && seg.length <= 60) box.append(h('table', null, seg.map((s, i) => h('tr', null, h('td', null, `${i + 1} → ${i + 2}`), h('td', null, D.fmtDist(s.dist)), h('td', null, s.az == null ? '' : `${D.fmtAz(s.az)} ${M.cardinal(s.az)}`)))));
    } else if (it.type === 'area') {
      const a = D.area(it.pts);
      box.append(big(D.fmtArea(a)), p(`Périmètre : ${D.fmtDist(D.length(it.pts, true))}` + (a >= 10000 && a < 1e9 ? ` · ${Math.round(a)} m²` : '')));
      if (D.crosses(it.pts)) box.append(p('Le contour se croise : la surface est fausse. Déplace un coin pour le démêler.', 'warn'));
    } else box.append(big('Ø ' + fmtDiam(it)), p(`Rayon : ${D.fmtDist(it.d / 2)} · Surface : ${D.fmtArea(D.circleArea(it.d))} · Tour : ${D.fmtDist(D.circleLength(it.d))}`));
    return box;
  }

  // Heure UTC, celle du fichier, puis l'heure de ce Mac : le fuseau du lieu n'est pas dans un GPX.
  const macTime = (t) => new Date(t * 1000).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  function trackSheet(it, box, big, p) {
    const f = infoOf(it), last = it.pts.length - 1, row = (k, v, color) => h('tr', null, h('td', null, color ? h('i', { class: 'mk', style: `background:${color}` }) : null, k), h('td', null, v));
    const jump = (text, name, sub, c) => h('button', { type: 'button', class: 'link', title: 'Montrer sur la carte', onclick: () => goTo({ name, sub, c, zoom: 17 }) }, text);
    const at = (e, name, i, color) => { const c = it.pts[i]; return row(name, e ? jump(`${D.fmtTime(e.t, true)} UTC`, `${name} ${D.fmtTime(e.t, true)} UTC`, `${macTime(e.t)} à l'heure de ce Mac`, c) : jump('voir', name, '', c), color); };
    box.append(big(D.fmtDist(f.dist) + (f.duration > 0 ? ` · ${D.fmtSpan(f.duration)}` : '')));
    if (f.start) box.append(p(`${macTime(f.start.t)} → ${macTime(f.end.t)} à l'heure de ce Mac · ${plural(f.points, 'point')}`)); else box.append(p(`Pas d'heures dans ce fichier · ${plural(f.points, 'point')}`));
    if (f.sorted === false) box.append(p('Les heures ne se suivent pas : durée, vitesses et arrêts ne sont pas calculés de façon fiable.', 'warn'));
    box.append(h('table', null, at(f.start, 'Départ', f.start ? f.start.i : 0, MARK.start), at(f.end, 'Arrivée', f.end ? f.end.i : last, MARK.end),
      f.avg != null ? row('Vitesse en mouvement', D.fmtSpeed(f.avg)) : null, f.max ? row('Vitesse max. (sur 10 s)', D.fmtSpeed(f.max)) : null,
      f.zmin != null ? row('Altitude', `${Math.round(f.zmin)} à ${Math.round(f.zmax)} m`) : null, f.zmin != null ? row('Dénivelé, environ', `+${Math.round(f.up)} / −${Math.round(f.down)} m`) : null));
    if (f.v && f.v.some((v) => v != null)) box.append(h('button', { type: 'button', class: 'mini toggle', id: 'b-speed', 'aria-pressed': String(!!it.speed), title: 'Colorer le tracé sur la carte selon la vitesse', onclick: () => {
      change(() => { const t = item(it.id); if (t.speed) delete t.speed; else t.speed = true; }); hideTip(); paint(); renderSheet();
      const b = $('b-speed'); if (b) b.focus();
    } }, 'Colorer selon la vitesse'), it.speed ? speedKey(f) : '', it.speed && f.v.some((v) => v == null) ? p('En gris : vitesse inconnue (enregistrement coupé ou sans heure).') : '');
    const g = profile(it, f); if (g) box.append(g);
    const span = (s) => `${D.fmtTime(s.from).slice(0, 5)} → ${D.fmtTime(s.to).slice(0, 5)}`, many = (l, one) => l.slice(0, 40).map(one);
    if (f.stops.length) box.append(p(`${plural(f.stops.length, 'arrêt')} de 2 min ou plus (UTC)`), h('table', null, many(f.stops, (s) => row(jump(span(s), `Arrêt ${D.fmtTime(s.from, true).slice(0, 16)} → ${D.fmtTime(s.to).slice(0, 5)} UTC`, `${D.fmtSpan(s.to - s.from)} · ${macTime(s.from)} à l'heure de ce Mac`, s.c), D.fmtSpan(s.to - s.from), MARK.stop))));
    if (f.stops.length > 40) box.append(p(`… et ${f.stops.length - 40} de plus`));
    if (f.gaps.length) box.append(p('Sans enregistrement (UTC)'), h('table', null, many(f.gaps, (s) => row(jump(span(s), `Enregistrement coupé à ${D.fmtTime(s.from, true)} UTC`, `Reprend ${D.fmtSpan(s.to - s.from)} plus tard, à ${D.fmtDist(s.dist)}`, it.pts[s.i]), `${D.fmtSpan(s.to - s.from)}, ${D.fmtDist(s.dist)}`))));
    return box;
  }
  // Profil d'altitude, ou de vitesse à défaut. Le survoler montre l'heure et la position sur la carte.
  function profile(it, f) {
    const k = it.track, n = it.pts.length, timed = f.sorted && f.duration > 0 && k.t.every((x) => x != null), alt = !!k.z;
    if (!alt && !timed) return null;
    const X = timed ? k.t : f.cum, x0 = X[0], w = X[n - 1] - x0, W = 300, H = 56;
    if (!(w > 0)) return null;
    const sum = new Array(W + 1).fill(0), cnt = new Array(W + 1).fill(0);
    for (let i = 0; i < n; i++) { const v = alt ? k.z[i] : D.speedAt(it, f, i); if (v == null) continue; const b = Math.round((X[i] - x0) / w * W); sum[b] += v; cnt[b]++; }
    const pts = []; for (let b = 0; b <= W; b++) if (cnt[b]) pts.push([b, sum[b] / cnt[b]]);
    if (pts.length < 2) return null;
    const lo = alt ? Math.min(...pts.map((q) => q[1])) : 0, hi = Math.max(lo + (alt ? 10 : 1), ...pts.map((q) => q[1])), y = (v) => (H - 3 - (v - lo) / (hi - lo) * (H - 8)).toFixed(1);
    const line = pts.map((q, i) => (i ? 'L' : 'M') + q[0] + ' ' + y(q[1])).join(''), g = svg(`${line}L${pts[pts.length - 1][0]} ${H}L${pts[0][0]} ${H}Z`), bar = h('i', { hidden: true }), info = h('p', { 'aria-live': 'off' }), rest = `${alt ? 'Altitude' : 'Vitesse'} au fil ${timed ? 'du temps' : 'de la distance'} : survole pour suivre sur la carte.`;
    g.setAttribute('viewBox', `0 0 ${W} ${H}`); g.setAttribute('preserveAspectRatio', 'none');
    info.textContent = rest;
    const mark = (i) => { trackAt = i == null ? null : { id: it.id, i }; if (map && map.getSource('u-handles')) map.getSource('u-handles').setData(fc(handles())); };
    const box = h('div', { class: 'prof', onpointermove: (e) => {
      const r = box.getBoundingClientRect(), v = x0 + Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * w;
      let a = 0, b = n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (X[m] <= v) a = m; else b = m; }
      const i = v - X[a] < X[b] - v ? a : b, s = D.speedAt(it, f, i);
      bar.hidden = false; bar.style.left = (X[i] - x0) / w * 100 + '%';
      info.textContent = [k.t && k.t[i] != null ? D.fmtTime(k.t0 + k.t[i]) + ' UTC' : '', D.fmtDist(f.cum[i]), alt && k.z[i] != null ? Math.round(k.z[i]) + ' m d\'altitude' : '', D.fmtSpeed(s)].filter(Boolean).join(' · ');
      mark(i);
    }, onpointerleave: () => { bar.hidden = true; info.textContent = rest; mark(null); } }, g, bar);
    return h('div', null, box, info);
  }

  function renderSheet() {
    const it = sel && item(sel), box = $('sheet');
    box.hidden = !it;
    if (!it) { sheetFor = null; return; }
    // Pendant une saisie ou un déplacement : seules les mesures changent, le champ en cours garde le curseur.
    if (sheetFor === it.id && !box.dataset.stale) {
      const m = box.querySelector('.meas'); if (m) m.replaceWith(measures(it));
      const c = box.querySelector('.pos'); if (c && document.activeElement !== c) c.value = D.fmtLL(it.c);
      const n = box.querySelector('.diam input'); if (n && document.activeElement !== n) n.value = String(+(it.d / D.UNITS[it.unit || 'km']).toFixed(3));
      return;
    }
    sheetFor = it.id; delete box.dataset.stale;
    const id = it.id, cur = () => item(id), set = (k, v) => { change(() => { cur()[k] = v; }, id + k); paint(); };
    const err = h('p', { class: 'err' }), derr = h('p', { class: 'err' });
    const place = it.c && h('input', { type: 'text', class: 'mono pos', spellcheck: 'false', value: D.fmtLL(it.c), 'aria-label': 'Position', onchange: () => {
      const r = M.point(place.value);
      if (!r) { err.textContent = 'Position non reconnue.'; return; }
      err.textContent = r.options ? 'Sans hémisphère : Nord et Est supposés.' : '';
      set('c', [r.lon, r.lat]); place.value = D.fmtLL(cur().c); fit([cur()]);
    } });
    box.replaceChildren(
      h('div', { class: 'top' }, h('button', { type: 'button', class: 'ghost mini', title: 'Retour à la liste (Échap)', style: 'color: var(--accent)', onclick: () => select(null) }, '‹ Liste'), h('h2', null, kindOf(it)), eye2(id)),
      field('Nom', h('input', { type: 'text', value: it.name, maxlength: 200, placeholder: kindOf(it), 'aria-label': 'Nom', oninput: (e) => set('name', e.target.value), onkeydown: (e) => { if (e.key === 'Enter') select(null); } })),
      it.type !== 'point' ? measures(it) : it.time != null || it.ele != null ? h('div', { class: 'meas' }, it.time != null ? h('div', null, `${D.fmtTime(it.time, true)} UTC · ${macTime(it.time)} à l'heure de ce Mac`) : null, it.ele != null ? h('p', null, `Altitude : ${Math.round(it.ele)} m`) : null) : '',
      it.type === 'circle' ? field('Diamètre', h('div', { class: 'duo diam' }, ...diamFields(+(it.d / D.UNITS[it.unit || 'km']).toFixed(3), it.unit || 'km', (d, u) => { derr.textContent = d ? '' : DIAM_ERR; if (!d) return; prefs.d = d; prefs.unit = u; change(() => { Object.assign(cur(), { d, unit: u }); }, id + 'd'); paint(); renderSheet(); })), derr) : '',
      field('Couleur', palette(it.color, (c) => { prefs.color = c; set('color', c); })),
      it.type === 'point' ? field('Icône', iconPicker(it.icon || 'dot', (k) => { prefs.icon = k; set('icon', k); })) : '',
      field('Rangé dans', h('select', { 'aria-label': 'Calque ou groupe', onchange: (e) => { change(() => Object.assign(cur(), destOf(e.target.value))); paint(); } }, destOptions(it))),
      place ? field(it.type === 'circle' ? 'Centre' : 'Position', place, err) : '',
      field('Note', h('textarea', { rows: 2, maxlength: 4000, 'aria-label': 'Note', oninput: (e) => set('note', e.target.value) }, it.note || '')),
      h('div', { class: 'foot' },
        h('button', { type: 'button', class: 'mini', onclick: () => fit([cur()]) }, 'Cadrer'),
        it.c ? h('button', { type: 'button', class: 'mini', onclick: (e) => copy(D.fmtLL(cur().c), e.currentTarget) }, 'Copier la position') : h('button', { type: 'button', class: 'mini', onclick: (e) => copy(measure(cur()), e.currentTarget) }, 'Copier la mesure'),
        it.type === 'point' ? h('button', { type: 'button', class: 'mini', title: 'Ouvre la vue la plus proche dans Safari', onclick: () => uatuOpenExternal(google.street(cur().c)) }, 'Street View') : null,
        it.type === 'point' ? h('button', { type: 'button', class: 'mini', title: 'Trace un cercle centré sur ce point, dans le même calque', onclick: () => { const c = cur(); const n = add({ type: 'circle', c: c.c, d: prefs.d, unit: prefs.unit, color: c.color, layer: c.layer, group: c.group }); select(n.id); fit([n]); } }, 'Cercle autour') : null,
        it.c && embedded ? h('button', { type: 'button', class: 'mini', title: 'Conversions, Street View, SunCalc, distance et azimut', onclick: () => parent.postMessage({ type: 'uatu-map:locate', q: D.fmtLL(cur().c) }, location.origin) }, 'Fiche du lieu') : null,
        h('button', { type: 'button', class: 'mini del', onclick: () => remove(new Set([id])) }, 'Supprimer')));
  }
  function eye2(id) { const b = eye(item(id), 'cet élément'); b.classList.add('ghost', 'icon-btn'); b.querySelector('svg').setAttribute('style', 'fill:none;stroke:currentColor;stroke-width:1.5'); return b; }

  // ---------- Import ----------
  let batch = null, readTimer = 0;
  function openImport(text) {
    sel = null; setTool(null);
    batch = null;
    const box = $('import'), look = { color: prefs.color, icon: prefs.icon };
    const area = h('textarea', { rows: 5, spellcheck: 'false', 'aria-label': 'Liste de coordonnées', placeholder: 'Un lieu par ligne, avec ou sans nom :\nTour Eiffel, 48.8584, 2.2945\n48°51\'30"N 2°17\'40"E\nCache : u09tunquc', oninput: () => { clearTimeout(readTimer); readTimer = setTimeout(() => read(area.value), 200); } });
    const result = h('div', { 'aria-live': 'polite' });
    const where = h('select', { 'aria-label': 'Destination', onchange: () => { gname.hidden = where.value !== 'new'; } }, h('option', { value: 'new' }, 'Nouveau groupe'), destOptions({ layer: '' }));
    const gname = h('input', { type: 'text', value: '', maxlength: 80, placeholder: 'Nom du groupe', 'aria-label': 'Nom du groupe' });
    const go = h('button', { type: 'button', class: 'primary', disabled: true, onclick: () => commit() }, 'Ajouter');
    where.value = st.dest.layer + '|' + (st.dest.group || ''); gname.hidden = true;
    const place = field('Ajouter dans', h('div', { class: 'duo' }, where, gname)), style = [field('Couleur', palette(look.color, (c) => { look.color = c; })), field('Icône', iconPicker(look.icon, (k) => { look.icon = k; }))];
    function read(t) { try { show(t.trim() ? D.readText(t) : null); } catch (e) { show({ items: [], bad: [], error: e.message }); } }
    function show(r) {
      batch = r;
      const n = r ? r.items.length : 0, room = MAX_ITEMS - st.items.length, over = n > room;
      // storage.local est limité à 10 Mo environ : mieux vaut le dire avant qu'à l'enregistrement.
      const heavy = n ? JSON.stringify(r.items).length + JSON.stringify(st).length : 0, fat = heavy > 9e6;
      go.disabled = !n || over || fat;
      go.textContent = n ? `Ajouter ${plural(n, 'élément')}` : 'Ajouter';
      place.hidden = !!(r && r.own);
      for (const s of style) s.hidden = !!(r && r.own);
      const amb = r ? r.items.filter((i) => i.ambiguous).length : 0, hint = r ? r.items.filter((i) => i.hint) : [];
      result.replaceChildren(...(!r ? [] : [
        r.error ? h('p', { class: 'warn' }, 'Lecture impossible : ' + r.error) : null,
        n ? h('div', { class: 'preview' }, r.items.slice(0, 50).map((i) => h('div', null, h('b', null, i.name || kindOf(i)), h('code', null, i.type === 'point' ? D.fmtLL(i.c, 5) : measure(i) + (i.track && i.track.t ? ` · ${D.fmtTime(i.track.t0, true).slice(0, 16)} UTC` : '')))), n > 50 ? h('div', null, `… et ${n - 50} de plus`) : null) : null,
        over ? h('p', { class: 'warn' }, `La carte tient ${MAX_ITEMS} éléments ; il reste ${room} place(s).`) : null,
        fat ? h('p', { class: 'warn' }, `Trop lourd pour être gardé : ${(heavy / 1e6).toFixed(0)} Mo avec ta carte, pour 9 au plus.`) : null,
        r.own ? h('p', { class: 'hint' }, 'Carte exportée depuis Uatu : ses calques et ses groupes sont ajoutés tels quels.') : null,
        r.holes ? h('p', { class: 'warn' }, 'Une surface a des trous : ils sont ignorés, sa mesure compte tout le contour.') : null,
        amb ? h('p', { class: 'warn' }, `${amb > 1 ? amb + ' lieux' : 'Un lieu'} sans N/S ni E/O : Nord et Est supposés.`) : null,
        hint.length ? h('p', { class: 'warn' }, `${hint[0].name || D.fmtLL(hint[0].c, 5)} : ${hint[0].hint}` + (hint.length > 1 ? ` (${plural(hint.length - 1, 'autre')} à vérifier)` : '')) : null,
        r.bad.length ? h('p', { class: 'warn' }, `${plural(r.bad.length, 'ligne')} non ${r.bad.length > 1 ? 'lues' : 'lue'} : ${r.bad.slice(0, 4).map((x) => '« ' + x.slice(0, 60) + ' »').join(', ')}${r.bad.length > 4 ? '…' : ''}`) : null
      ]).filter(Boolean));
    }
    function commit() {
      if (!batch || !batch.items.length) return;
      const r = batch, made = [];
      change(() => {
        const groups = new Map(), layers = new Map();
        const group = (layer, name) => { const k = layer + '|' + name; if (!groups.has(k)) { const g = { id: D.uid(), layer, name, on: true, open: r.items.length <= 100 }; st.groups.push(g); groups.set(k, g.id); } return groups.get(k); };
        let to = where.value === 'new' ? null : destOf(where.value);
        if (r.own) {
          for (const l of r.own.layers) { const id = D.uid(); layers.set(l.id, id); st.layers.push({ id, name: String(l.name || 'Calque').slice(0, 80), on: l.on !== false, open: true }); }
          for (const g of r.own.groups || []) if (layers.has(g.layer)) { const id = D.uid(); groups.set(g.id, id); st.groups.push({ id, layer: layers.get(g.layer), name: String(g.name || 'Groupe').slice(0, 80), on: g.on !== false, open: true }); }
        } else if (!to) to = { layer: st.dest.layer, group: group(st.dest.layer, gname.value.trim() || 'Import') };
        for (const i of r.items) {
          const at = r.own ? { layer: layers.get(i.layer) || st.layers[0].id, group: groups.get(i.group) || null } : i.group ? { layer: to.layer, group: group(to.layer, i.group) } : to;
          const { ambiguous, hint, ...rest } = i;
          const it = { note: '', ...rest, id: D.uid(), name: i.name || '', on: i.on !== false, color: i.color || look.color, ...(i.type === 'point' ? { icon: i.icon || look.icon } : {}), ...at };
          st.items.push(it); made.push(it);
        }
        if (!r.own) for (const x of [byId(st.layers, to.layer), to.group && byId(st.groups, to.group)]) if (x) x.on = true;
      });
      const tracks = made.filter((i) => i.track);
      closeImport(); if (tracks.length === 1) select(tracks[0].id); // sa fiche : heures, arrêts, profil
      fit(made.filter(shown));
      toast(`${plural(made.length, 'élément')} ajouté${made.length > 1 ? 's' : ''}.`, 'Annuler', undo);
    }
    async function files(list) {
      const all = { items: [], bad: [] };
      try {
        for (const f of list) {
          if (f.size > 30e6) throw new Error(`« ${f.name} » dépasse 30 Mo.`);
          const r = D.readText(await textOf(f));
          if (list.length === 1) Object.assign(all, r); else { all.items.push(...r.items.map((i) => { const { layer, group, ...x } = i; return { ...x, group: r.own ? f.name.replace(/\.\w+$/, '') : i.group || f.name.replace(/\.\w+$/, '') }; })); all.bad.push(...r.bad); all.holes = all.holes || r.holes; }
        }
        area.value = ''; area.hidden = true;
        where.value = 'new'; gname.hidden = false; gname.value = list[0].name.replace(/\.\w+$/, '');
        if (!all.items.length && !all.bad.length) all.error = 'aucun lieu dans ce fichier.';
        show(all);
      } catch (e) { show({ items: [], bad: [], error: e.message }); }
    }
    box.replaceChildren(
      h('div', { class: 'top' }, h('button', { type: 'button', class: 'ghost mini', title: 'Retour à la liste (Échap)', style: 'color: var(--accent)', onclick: closeImport }, '‹ Liste'), h('h2', null, 'Importer des lieux')),
      area, h('p', { class: 'hint' }, h('button', { type: 'button', class: 'mini', onclick: () => $('file').click() }, 'Ouvrir un fichier…'), ' GeoJSON, KML, KMZ, GPX ou CSV, ou glisse-le ici.'),
      result, place, ...style, h('div', { class: 'go' }, go));
    box.hidden = false;
    box.files = files;
    render();
    $('side').scrollTop = 0;
    if (text) { area.value = text; read(text); } else area.focus();
  }
  function closeImport() { $('import').hidden = true; $('import').replaceChildren(); batch = null; render(); }
  async function textOf(f) {
    const b = new Uint8Array(await f.arrayBuffer());
    if (b[0] === 0x50 && b[1] === 0x4b) { // KMZ : un KML dans un zip
      const list = self.UATU_DOCMETA.zipEntries(b), name = list && [...list.keys()].find((n) => /\.kml$/i.test(n));
      if (!name) throw new Error(`« ${f.name} » ne contient pas de KML.`);
      const e = list.get(name), dv = new DataView(b.buffer), at = e.off + 30 + dv.getUint16(e.off + 26, true) + dv.getUint16(e.off + 28, true), raw = b.subarray(at, at + e.csize);
      return e.method ? new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : new TextDecoder().decode(raw);
    }
    if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
    // Un CSV d'Excel est souvent en Windows-1252, pas en UTF-8.
    try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { return new TextDecoder('windows-1252').decode(b); }
  }
  function takeFiles(list) {
    if (!list.length) return;
    if (small) parent.postMessage({ type: 'uatu-map:big' }, location.origin); // l'aperçu n'a pas la place dans la petite carte
    if ($('import').hidden) openImport(); $('import').files(list);
  }
  function exportAll() {
    const d = new Date(), p = (n) => String(n).padStart(2, '0');
    self.UATU_ZIP.save(new Blob([JSON.stringify(D.toGeojson(st), null, 1)], { type: 'application/geo+json' }), `uatu-carte-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.geojson`);
    toast('Carte enregistrée dans Téléchargements.');
  }

  // ---------- Commandes ----------
  for (const b of document.querySelectorAll('#tools button')) b.addEventListener('click', () => setTool(b.dataset.tool));
  $('b-import').addEventListener('click', () => openImport());
  bindSearch();
  $('b-export').addEventListener('click', exportAll);
  $('b-undo').addEventListener('click', undo);
  $('b-fit').addEventListener('click', () => { const l = st.items.filter(shown); if (l.length) fit(l); else toast('Tout est masqué.'); });
  $('b-labels').addEventListener('click', () => { st.labels = !st.labels; save(); renderList(); placeLabels(); });
  $('b-group').addEventListener('click', () => newBox(true));
  $('b-layer').addEventListener('click', () => newBox(false));
  $('dest').addEventListener('change', () => { st.dest = destOf($('dest').value); save(); });
  $('file').addEventListener('change', () => { const l = [...$('file').files]; $('file').value = ''; takeFiles(l); });
  const hasFiles = (e) => [...e.dataTransfer.types].includes('Files');
  addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); document.body.classList.add('dragging'); } });
  addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('dragging'); });
  addEventListener('drop', (e) => { document.body.classList.remove('dragging'); if (hasFiles(e)) { e.preventDefault(); takeFiles([...e.dataTransfer.files]); } });
  addEventListener('keydown', (e) => {
    if (!$('ctx').hidden && /^Arrow(Up|Down)$/.test(e.key)) {
      const l = [...$('ctx').querySelectorAll('button')], i = l.indexOf(document.activeElement);
      e.preventDefault(); l[(i + (e.key === 'ArrowDown' ? 1 : l.length - 1)) % l.length].focus();
      return;
    }
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
    if (e.key === 'Escape') { if (!$('ctx').hidden) closeMenu(); else if (tool) setTool(null); else if (sel) select(null); else if (!$('import').hidden) closeImport(); return; }
    if (typing && !(tool === 'circle' && e.key === 'Enter')) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (tool && draft.length) back(); else if (e.shiftKey) redo(); else undo(); return; }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (tool && e.key === 'Enter' && e.target.tagName !== 'BUTTON') return finish();
    if (e.key === 'Backspace' || e.key === 'Delete') { if (tool && draft.length) { e.preventDefault(); back(); } else if (!tool && sel) { e.preventDefault(); remove(new Set([sel])); } return; }
    if (e.key === '/') { e.preventDefault(); $('q').focus(); $('q').select(); return; }
    const k = { p: 'point', d: 'line', c: 'circle', s: 'area' }[e.key.toLowerCase()];
    if (k) { e.preventDefault(); setTool(k); }
  });

  const embedded = window.parent !== window;
  // Bordure entre la carte et la liste, à glisser (hauteur, ou largeur quand la liste est à gauche).
  function splitSide() {
    const g = h('div', { id: 'split', role: 'separator', title: 'Glisse pour régler la place de la carte et de la liste (double-clic : taille d\'origine)' });
    document.body.append(g);
    const KEY_S = 'uatuMapSplit', size = { h: 0, w: 0, ...JSON.parse(localStorage.getItem(KEY_S) || '{}') };
    const wide = matchMedia('(min-width: 760px)');
    const set = () => { for (const k of ['h', 'w']) if (size[k]) document.body.style.setProperty('--side-' + k, size[k] + 'px'); else document.body.style.removeProperty('--side-' + k); };
    set();
    g.addEventListener('pointerdown', (e) => {
      e.preventDefault(); g.setPointerCapture(e.pointerId);
      const move = (ev) => {
        if (wide.matches) size.w = Math.round(Math.max(260, Math.min(innerWidth - 260, ev.clientX)));
        else size.h = Math.round(Math.max(110, Math.min(innerHeight - 200, innerHeight - ev.clientY)));
        set();
      };
      g.addEventListener('pointermove', move);
      g.addEventListener('lostpointercapture', () => { g.removeEventListener('pointermove', move); try { localStorage.setItem(KEY_S, JSON.stringify(size)); } catch (x) { /* facultatif */ } }, { once: true });
    });
    g.addEventListener('dblclick', () => { size.h = size.w = 0; set(); try { localStorage.removeItem(KEY_S); } catch (x) { /* facultatif */ } });
  }
  let small = false;

  // ---------- Points provisoires : lieux lus dans le panneau, montrés sans être enregistrés ----------
  // Un lieu déjà enregistré ne reçoit pas de second repère : son point est choisi à la place.
  var probes = []; // var : save() la lit
  const NEAR = 3; // mètres : une note garde six décimales, un copier-coller parfois cinq
  function knownAt(x) {
    if (x.ambiguous) return null;
    let best = null, min = NEAR;
    for (const it of st.items) {
      if (it.type !== 'point') continue;
      const m = M.sphere({ lat: +x.lat, lon: +x.lon }, { lat: it.c[1], lon: it.c[0] }).dist;
      if (m < min || m === min && !best) { best = it; min = m; }
    }
    return best;
  }
  // Dit au panneau quels lieux sont déjà sur la carte ; le repère provisoire reste si le point est masqué.
  function tellKnown() {
    const list = probes.map((p) => { const it = knownAt(p.x), seen = !!it && shown(it); p.known = it && it.id; p.el.hidden = seen; return it && { i: p.i, id: it.id, name: nameOf(it), hidden: !seen }; }).filter(Boolean);
    parent.postMessage({ type: 'uatu-map:known', items: list }, location.origin);
  }
  function pickKnown(p) { if (tool) return; if (p && p.known) select(p.known); else if (sel) select(null); } // un tracé en cours n'est pas perdu
  function showProbes(items, still) {
    for (const p of probes) p.marker.remove();
    probes = [];
    if (!map) return;
    const many = items.filter((x) => isFinite(x.lat) && x.lat != null).length > 1;
    items.forEach((x, i) => {
      if (x.lat == null || !isFinite(x.lat) || !isFinite(x.lon)) return;
      const el = h('button', { type: 'button', class: 'probe', title: `${x.raw || ''}\nPoint provisoire : « Garder » l'enregistre`, onclick: (e) => { e.stopPropagation(); markProbe(i); parent.postMessage({ type: 'uatu-map:probe-pick', i }, location.origin); } }, h('span', null, many ? String(i + 1) : ''));
      probes.push({ i, x, el, marker: new ml.Marker({ element: el, anchor: 'bottom' }).setLngLat([+x.lon, +x.lat]).addTo(map) });
    });
    if (!probes.length) return;
    tellKnown();
    markProbe(probes[0].i);
    if (still) return;
    pickKnown(probes[0]);
    if (probes.length > 1) fit(probes.map((p) => ({ type: 'point', c: [p.x.lon, p.x.lat] })));
    else map.easeTo({ center: [probes[0].x.lon, probes[0].x.lat], zoom: zoomFor(probes[0].x), padding: small ? { top: 40 } : { top: 0 }, duration: 500 });
  }
  // Hémisphère à choisir : vue large, pour voir le pays (ou la mer). Code peu précis : on ne zoome pas plus que lui.
  const zoomFor = (x) => (x.ambiguous ? 4 : Math.max(4, Math.min(15, x.err ? Math.log2(360 / (x.err * 8)) : 15)));
  function markProbe(i) { for (const p of probes) p.el.classList.toggle('on', p.i === i); }

  // ---------- Plusieurs cartes ----------
  // Prévient le panneau que la carte enregistrée a changé (il la recopie dans le dossier du carnet).
  function told() { if (embedded) parent.postMessage({ type: 'uatu-map:saved', key: which, n: st.items.length }, location.origin); }
  // Tout est-il enregistré ? Attend l'écriture en cours.
  async function settled() {
    if (!loaded) return !dirty;
    for (let i = 0; (dirty || saving) && i < 40; i++) { await flush(); if (dirty || saving) await wait(100); }
    return !dirty && !saving;
  }
  // Ouvre une autre carte (force : la même, relue du dossier). La carte en cours doit d'abord être enregistrée.
  async function openOther(key, force) {
    const say = (ok) => parent.postMessage({ type: 'uatu-map:opened', key, ok }, location.origin);
    if (key === which && !force) return say(true);
    if (!(await settled())) return say(false);
    if (tool) setTool(null);
    closeMenu(); closePopup(); closeSearch(); hideToast();
    $('import').hidden = true; $('import').replaceChildren(); batch = null;
    loaded = false; which = key; [KEY, VIEW] = keysOf(key);
    st = D.empty(); sel = renaming = opened = null; past.length = future.length = 0; lastKey = '';
    const view = await load();
    dirty = false; clearTimeout(saveTimer);
    render();
    if (map) { paintBase(); if (view) { seenAt = placeOf(view); map.jumpTo({ center: view.center, zoom: view.zoom }); } }
    if (probes.length) tellKnown();
    say(true);
  }

  const BIG_HINT = $('q').placeholder;
  const TOLD = {
    'uatu-map:layout': (d) => {
      small = !!d.small;
      document.body.classList.toggle('small', small);
      document.body.classList.toggle('alone', !d.side);
      $('q').placeholder = small ? 'Lieu, code…' : BIG_HINT;
      if (small) closeSearch();
      if (map) requestAnimationFrame(() => map.resize());
    },
    'uatu-map:probe': (d) => showProbes(Array.isArray(d.items) ? d.items : [], d.still),
    'uatu-map:probe-at': (d) => { const p = probes.find((x) => x.i === d.i); if (p) { markProbe(d.i); pickKnown(p); map.easeTo({ center: [p.x.lon, p.x.lat], duration: 400 }); } },
    'uatu-map:add': (d) => {
      const i = d.item || {};
      if (!isFinite(i.lat) || !isFinite(i.lon)) return;
      setTool(null);
      const old = knownAt(i);
      if (old) {
        select(old.id);
        if (map && !map.getBounds().contains(old.c)) fit([old]);
        parent.postMessage({ type: 'uatu-map:added', id: old.id, lat: +i.lat, lon: +i.lon, old: true, hidden: !shown(old) }, location.origin);
        return;
      }
      const it = add({ type: 'point', name: String(i.name || '').slice(0, 200), c: [+i.lon, +i.lat] });
      select(it.id, false);
      if (map && !map.getBounds().contains(it.c)) fit([it]);
      parent.postMessage({ type: 'uatu-map:added', id: it.id, lat: +i.lat, lon: +i.lon }, location.origin);
    },
    'uatu-map:open': (d) => openOther(String(d.key || ''), d.force),
    'uatu-map:flush': async () => parent.postMessage({ type: 'uatu-map:flushed', ok: await settled() }, location.origin),
    'uatu-map:files': (d) => takeFiles((Array.isArray(d.files) ? d.files : []).filter((f) => f instanceof File)),
    'uatu-map:select': (d) => { if (item(d.id)) select(d.id, true); },
    // Distance depuis un lieu : l'outil est déjà lancé, il reste à cliquer l'arrivée.
    'uatu-map:measure': (d) => { if (tool === 'line') setTool(null); setTool('line'); draft = [[+d.lon, +d.lat]]; drawBar(); paintDraft(); }
  };
  addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.source !== window.parent || !embedded || !e.data) return;
    const fn = TOLD[e.data.type];
    if (fn) fn(e.data);
  });
  if (embedded) splitSide();

  (async () => {
    render();
    const view = await load();
    startMap(view);
    if (embedded) parent.postMessage({ type: 'uatu-map:ready', key: which }, location.origin);
  })();
})();
