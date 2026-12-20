// Uatu — page « Pivoter sur un pseudo » : ouverte par le clic droit sur une sélection (dans la fenêtre Uatu), ou à la main.
// Rien n'est envoyé au site analysé ; les services tiers ne s'ouvrent que sur clic.
(function () {
  'use strict';
  const P = self.UATU_PIVOTS;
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
  const open = (url) => self.uatuOpenExternal(url);

  function render(raw) {
    // Plusieurs pseudos possibles, un par ligne ou séparés par des virgules
    const handles = [...new Set(String(raw).split(/[\n,;]+/).map(P.cleanHandle).filter(Boolean))].slice(0, 10);
    $('status').textContent = handles.length ? '' : (raw.trim() ? 'Pseudo vide après nettoyage.' : '');
    $('results').replaceChildren(...handles.map((v) => h('section', { class: 'card res nomap' },
      h('div', null,
        h('h2', null, h('span', { class: 'chip accent' }, 'pseudo'), h('code', null, v), copyBtn(v)),
        h('div', { class: 'links' },
          ...P.PSEUDO.map((p) => h('button', { type: 'button', class: p.name === 'WhatsMyName' ? 'primary' : '', title: p.title, onclick: () => { if (p.copy) { navigator.clipboard.writeText(v).then(() => { $('status').textContent = `« ${v} » copié : colle-le sur ${p.name}.`; }, () => {}); } open(p.url(v)); } }, p.name)),
          h('button', { type: 'button', title: 'Ouvre tous ces services (sauf ceux à remplir à la main)', onclick: () => open(P.PSEUDO.filter((p) => !p.copy).map((p) => p.url(v))) }, 'Tout ouvrir')),
        h('table', { class: 'conv' }, ...P.commandsFor('pseudo', v).map((c) => h('tr', { title: P.cmdTitle(c) }, h('td', null, c.name), h('td', { class: 'v' }, c.cmd, h('div', { class: 'cmd-what' }, c.what)), h('td', { class: 'c' }, h('button', { type: 'button', class: 'ghost mini', title: P.cmdTitle(c), onclick: () => navigator.clipboard.writeText(c.cmd).then(() => { $('status').textContent = `Commande ${c.name} copiée : colle-la dans le Terminal (installation : ${c.install}).`; }, () => {}) }, 'Copier'))))),
        h('p', { class: 'hint' }, 'Sherlock et Maigret sont des commandes à coller dans le Terminal (survole-les pour la ligne d\'installation). WhatsMyName : clique sur la loupe une fois la page ouverte.')))));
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
