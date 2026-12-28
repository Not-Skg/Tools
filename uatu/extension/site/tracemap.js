// Uatu — Lieux : tracé d'un trajet sur une carte, dans la fenêtre Uatu.
// MapLibre (lib/maplibre, chargé au premier tracé) + fond OpenFreeMap (données OpenStreetMap, sans clé).
// OpenStreetMap et CARTO ne conviennent pas ici : le premier refuse les requêtes sans Referer (cas d'une extension), le second exige une clé.
// Seules les zones affichées sont demandées à tiles.openfreemap.org ; le tracé reste local.
(function (root) {
  'use strict';
  const STYLE = 'https://tiles.openfreemap.org/styles/liberty';
  const LIB = '../lib/maplibre/';
  const FR = {
    'NavigationControl.ZoomIn': 'Zoomer', 'NavigationControl.ZoomOut': 'Dézoomer', 'FullscreenControl.Enter': 'Plein écran', 'FullscreenControl.Exit': 'Quitter le plein écran', 'AttributionControl.ToggleAttribution': 'Sources de la carte',
    'CooperativeGesturesHandler.MacHelpText': '⌘ + défilement pour zoomer', 'CooperativeGesturesHandler.WindowsHelpText': 'Ctrl + défilement pour zoomer', 'CooperativeGesturesHandler.MobileHelpText': 'Deux doigts pour déplacer la carte'
  };
  let lib = null, map = null, markers = [], current = null, ready = false, timer = 0;

  function load() {
    lib = lib || new Promise((ok, ko) => {
      const css = document.createElement('link');
      css.rel = 'stylesheet'; css.href = LIB + 'maplibre-gl.css';
      const js = document.createElement('script');
      js.src = LIB + 'maplibre-gl-csp.js';
      js.onload = () => { root.maplibregl.setWorkerUrl(new URL(LIB + 'maplibre-gl-csp-worker.js', location.href).href); ok(root.maplibregl); };
      js.onerror = () => { lib = null; ko(new Error('MapLibre')); };
      document.head.append(css, js);
    });
    return lib;
  }

  // Longitudes continues d'une étape à l'autre, pour ne pas traverser la carte au passage de l'antiméridien.
  function unwrap(lines) {
    let prev = null;
    return lines.map((line) => {
      const shift = prev == null ? 0 : Math.round((prev - line[0][0]) / 360) * 360, out = line.map(([x, y]) => [x + shift, y]);
      prev = out[out.length - 1][0];
      return out;
    });
  }

  function draw() {
    if (!map || !ready || !current) return;
    const ml = root.maplibregl, { lines, labels } = current;
    map.getSource('trace').setData({ type: 'FeatureCollection', features: lines.map((c) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: c } })) });
    for (const m of markers) m.remove();
    const points = [lines[0][0], ...lines.map((l) => l[l.length - 1])];
    const seen = new Map();
    points.forEach((p, i) => {
      // Étapes au même endroit (retour au départ) : un seul repère, avec les deux noms.
      const key = p.map((x) => x.toFixed(5)).join();
      if (seen.has(key)) { seen.get(key).textContent += ' · ' + labels[i]; return; }
      const el = document.createElement('span');
      el.className = 'trace-pin' + (i ? '' : ' start');
      el.textContent = labels[i];
      seen.set(key, el);
      markers.push(new ml.Marker({ element: el, anchor: 'center' }).setLngLat(p).addTo(map));
    });
    const b = new ml.LngLatBounds();
    for (const l of lines) for (const p of l) b.extend(p);
    map.fitBounds(b, { padding: 45, maxZoom: 16, duration: 0 });
  }

  // box : l'élément qui contient la carte. trace : { lines: [[[lon, lat], …], …], labels: ['Départ', '1', …] }, ou null pour cacher.
  async function show(box, trace) {
    current = trace && trace.lines.length ? { lines: unwrap(trace.lines), labels: trace.labels } : null;
    box.hidden = !current;
    if (!current) return;
    if (map) { map.resize(); draw(); return; }
    const fail = () => {
      clearTimeout(timer);
      if (map) { map.remove(); map = null; }
      ready = false; markers = [];
      box.classList.add('failed');
      box.textContent = 'La carte ne s\'est pas chargée. Le tracé reste visible avec le bouton « Ouvrir en grand ».';
    };
    try {
      const ml = await load();
      if (map) { draw(); return; }
      if (box.hidden || !current) return;
      box.classList.remove('failed');
      box.replaceChildren();
      map = new ml.Map({ container: box, style: STYLE, center: current.lines[0][0], zoom: 3, locale: FR, cooperativeGestures: true, attributionControl: { compact: false }, dragRotate: false, pitchWithRotate: false });
      map.touchZoomRotate.disableRotation();
      map.addControl(new ml.NavigationControl({ showCompass: false }), 'top-right');
      timer = setTimeout(() => { if (!ready) fail(); }, 15000);
      map.on('error', (e) => { if (!ready && !map.isStyleLoaded() && !(e && e.tile)) fail(); });
      map.on('style.load', () => {
        clearTimeout(timer);
        // Noms en français quand ils existent, sinon dans la langue locale (le style les affiche en anglais).
        for (const l of map.getStyle().layers) {
          const t = l.type === 'symbol' && l.layout && JSON.stringify(l.layout['text-field'] || '');
          if (t && /name[:_]en/.test(t)) map.setLayoutProperty(l.id, 'text-field', ['coalesce', ['get', 'name:fr'], ['get', 'name']]);
        }
        map.addSource('trace', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        map.addLayer({ id: 'trace-bord', type: 'line', source: 'trace', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 7, 'line-opacity': 0.9 } });
        map.addLayer({ id: 'trace', type: 'line', source: 'trace', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#c2264f', 'line-width': 3.5 } });
        ready = true;
        draw();
      });
    } catch (e) { fail(); }
  }
  root.UATU_TRACE = { show, unwrap };
})(typeof self !== 'undefined' ? self : globalThis);
