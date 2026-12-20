// Uatu — page « Localiser un code » : ouverte par le clic droit sur une sélection, ou à la main.
// Le décodage est local (geocodes.js). Seules la carte d'aperçu OpenStreetMap et les liens cliqués contactent un service tiers.
(function () {
  'use strict';
  const G = self.UATU_GEO;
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

  function render(text) {
    const items = G.findAll(text, { strict: false });
    $('status').textContent = items.length ? `${items.length} code(s) reconnu(s).` : (text.trim() ? 'Aucun format reconnu. Formats acceptés : coordonnées décimales ou DMS, ///what3words, plus code, geohash, MGRS / UTM, Maidenhead, lien de carte.' : '');
    const firstMap = items.findIndex((r) => r.lat != null);
    $('results').replaceChildren(...items.map((r, i) => {
      const has = r.lat != null;
      return h('section', { class: 'card res' + (has ? '' : ' nomap') + (i === firstMap ? ' grow' : '') },
        h('div', null,
          h('h2', null, h('span', { class: 'chip accent' }, r.kind), h('code', null, r.raw.length > 120 ? r.raw.slice(0, 117) + '…' : r.raw)),
          has ? h('div', { class: 'll' }, `${r.lat.toFixed(6)}, ${r.lon.toFixed(6)}`, h('small', null, precision(r.err))) : h('p', { class: 'hint' }, r.w3w ? 'what3words ne se décode qu\'avec leur service : le bouton ouvre le carré sur leur carte.' : 'Code court : Google Maps le résout avec la ville indiquée.'),
          h('div', { class: 'links' }, ...G.mapLinks(r).map((m) => h('button', { type: 'button', class: m.name === 'Google Maps' ? 'primary' : '', title: m.url, onclick: () => self.uatuOpenExternal(m.url) }, m.name))),
          has ? h('table', { class: 'conv' }, ...G.convert(r.lat, r.lon).map(([k, v]) => h('tr', null, h('td', null, k), h('td', { class: 'v' }, v), h('td', { class: 'c' }, copyBtn(v))))) : null),
        has && i < 5 ? h('iframe', { class: 'map', src: G.embedUrl(r.lat, r.lon), title: 'Aperçu OpenStreetMap', loading: 'lazy', referrerpolicy: 'no-referrer' }) : null);
    }));
  }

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
