// Uatu — page « Décoder une sélection » : ouverte par le clic droit (dans la fenêtre Uatu), ou à la main.
// Les décodages sont locaux ; CyberChef, Wigle et la recherche de fabricant MAC ne s'ouvrent que sur clic, dans Safari.
(function () {
  'use strict';
  const D = self.UATU_DECODE, G = self.UATU_GEO, E = self.UATU_ENT;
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
  const copyBtn = (text) => { const b = h('button', { type: 'button', class: 'ghost mini', onclick: () => navigator.clipboard.writeText(text).then(() => { b.textContent = 'Copié'; setTimeout(() => { b.textContent = 'Copier'; }, 1200); }, () => {}) }, 'Copier'); return b; };
  const open = (url) => self.uatuOpenExternal(url);
  const copyOpen = (value, url, site) => () => { navigator.clipboard.writeText(value).then(() => { $('status').textContent = `« ${value} » copié : colle-le sur ${site}.`; }, () => {}); open(url); };

  function render(text) {
    const s = String(text || '').trim();
    const geo = s ? G.findAll(s, { strict: false }).filter((r) => r.lat != null || r.w3w) : [];
    const weak = (r) => r.name === 'ROT13' || r.name === 'À l\'envers';
    const ents = s ? E.findAll(s, { strict: false }) : [];
    const url0 = s && !/\s/.test(s) ? D.urlParams(s) : null;
    const plate0 = s && !url0 ? D.plate(s) : null;
    const url = url0, plate = plate0;
    const res = (s ? D.analyze(s) : []).filter((r) => !((geo.length || ents.length || url0 || plate0) && weak(r)) && !((ents.length || plate0) && /octets|Hex/i.test(r.name)));
    const several = res.filter((r) => /^(ID Snowflake|Timestamp Unix \()/.test(r.name)).length > 1;
    $('status').textContent = !s ? '' : several ? 'Un même nombre se lit de plusieurs façons : garde la ligne du site d\'où vient l\'ID.' : (res.length || geo.length || ents.length || url || plate) ? '' : 'Aucun format reconnu ici : essaie CyberChef (recette Magic), qui teste des dizaines de décodages.';
    const mac = res.find((r) => r.mac);
    const ssid = !mac && !url && !plate && s.length <= 32 && !/\n/.test(s) && res.every(weak) && !geo.length && !ents.length;
    $('tools').replaceChildren(...(s ? [
      h('button', { type: 'button', class: 'primary', title: 'Ouvre CyberChef avec la sélection et la recette Magic (détection automatique)', onclick: () => open(D.cyberChefUrl(s, true)) }, 'CyberChef (Magic)'),
      h('button', { type: 'button', title: 'Ouvre CyberChef avec la sélection, sans recette', onclick: () => open(D.cyberChefUrl(s, false)) }, 'CyberChef'),
      mac ? h('button', { type: 'button', title: 'Fabricant de la carte réseau', onclick: () => open(D.macVendorUrl(mac.mac)) }, 'Fabricant MAC') : null,
      mac ? h('button', { type: 'button', title: 'Copie la MAC et ouvre Wigle (connexion requise) : colle-la dans « BSSID / MAC »', onclick: copyOpen(mac.mac, D.WIGLE, 'Wigle') }, 'Wigle (BSSID)')
        : ssid ? h('button', { type: 'button', title: 'Copie le texte et ouvre Wigle (connexion requise) : colle-le dans « SSID »', onclick: copyOpen(s, D.WIGLE, 'Wigle') }, 'Wigle (nom de Wi-Fi)') : null,
      mac ? h('button', { type: 'button', title: 'Copie la MAC et ouvre 3wifi : colle-la dans « BSSID » (clé Wi-Fi, position)', onclick: copyOpen(mac.mac, D.WIFI3, '3wifi') }, '3wifi (BSSID)')
        : ssid ? h('button', { type: 'button', title: 'Copie le texte et ouvre 3wifi : colle-le dans « ESSID »', onclick: copyOpen(s, D.WIFI3, '3wifi') }, '3wifi (nom de Wi-Fi)') : null,
      url ? h('button', { type: 'button', title: 'Copie l\'URL et ouvre Unfurl : arbre de l\'URL, clics, timestamps, ID', onclick: copyOpen(s, D.UNFURL, 'Unfurl') }, 'Unfurl') : null,
      plate ? h('button', { type: 'button', title: 'Copie la plaque et ouvre platesmania : photos de véhicules par plaque', onclick: copyOpen(plate.value, D.PLATES, 'platesmania') }, 'platesmania') : null
    ] : []).filter(Boolean));
    $('results').replaceChildren(...[
      url ? h('section', { class: 'card res nomap' }, h('div', null,
        h('h2', null, h('span', { class: 'chip accent' }, 'URL · ' + url.host), url.rows.length ? h('span', { class: 'hint' }, url.rows.length + ' paramètre(s)') : null),
        url.rows.length ? h('table', { class: 'params' }, ...url.rows.map((r) => h('tr', null,
          h('td', { class: 'k' }, r.key),
          h('td', { class: 'v' }, h('code', null, r.value), ...r.decoded.map((d) => h('div', { class: 'dec' }, h('span', { class: 'chip' }, d.name), ' ', d.value.length > 120 ? d.value.slice(0, 117) + '…' : d.value))),
          h('td', { class: 'c' }, copyBtn(r.value))))) : h('p', { class: 'hint' }, 'Pas de paramètre dans cette URL.'))) : null,
      plate ? h('section', { class: 'card res nomap' }, h('div', null,
        h('h2', null, h('span', { class: 'chip accent' }, 'Plaque · ' + plate.country), h('code', null, plate.value), copyBtn(plate.value)),
        h('p', { class: 'hint' }, 'Peut-être une plaque d\'immatriculation : platesmania (bouton en haut) cherche des photos du véhicule.'))) : null,
      ...ents.map((r) => h('section', { class: 'card res nomap' }, h('div', null,
        h('h2', null, h('span', { class: 'chip accent' }, r.label), h('code', null, r.value), copyBtn(r.value)),
        ['siren', 'siret'].includes(r.kind) ? h('p', { class: 'hint' }, 'Clé de contrôle valide : peut être un numéro d\'entreprise, à confirmer sur l\'annuaire.') : null,
        r.pivots.length ? h('div', { class: 'links' }, ...r.pivots.flatMap((p, i, a) => [p.testnet && !(a[i - 1] || {}).testnet ? h('span', { class: 'hint' }, 'Réseaux de test :') : null, h('button', { type: 'button', title: p.title || p.url, onclick: () => open(p.url) }, p.name)].filter(Boolean))) : null))),
      ...res.map((r) => h('section', { class: 'card res nomap' }, h('div', null,
        h('h2', null, h('span', { class: 'chip accent' }, r.name), copyBtn(r.value)),
        h('pre', { class: 'out' }, r.value),
        r.note ? h('p', { class: 'hint' }, r.note) : null))),
      ...geo.map((r) => h('section', { class: 'card res nomap' }, h('div', null,
        h('h2', null, h('span', { class: 'chip accent' }, 'Lieu · ' + r.kind), h('code', null, r.raw)),
        r.lat != null ? h('div', { class: 'll' }, `${r.lat.toFixed(6)}, ${r.lon.toFixed(6)}`) : null,
        h('div', { class: 'links' }, ...G.mapLinks(r).map((m) => h('button', { type: 'button', title: m.url, onclick: () => open(m.url) }, m.name))))))].filter(Boolean));
  }

  // Signale la recherche au panneau (historique des outils), même origine uniquement.
  const signal = (q) => { if (window.parent !== window && String(q).trim()) window.parent.postMessage({ type: 'uatu-tool:searched', q: String(q) }, location.origin); };
  const PARAMS = new URLSearchParams(location.search);
  if (PARAMS.get('embed') === '1') document.documentElement.classList.add('embed');
  $('q').value = PARAMS.get('q') || '';
  render($('q').value);
  signal($('q').value);
  $('form').addEventListener('submit', (e) => { e.preventDefault(); signal($('q').value); PARAMS.set('q', $('q').value); history.replaceState(null, '', '?' + PARAMS.toString()); render($('q').value); });
  $('q').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('form').requestSubmit(); } });
})();
