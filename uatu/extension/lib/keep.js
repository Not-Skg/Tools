// Uatu — bouton « + » : envoie une info dans la note ouverte du carnet ; un second clic l'en retire.
// Même fichier dans le panneau et dans ses iframes (analyse, fiche image, décodeur, lieux, carte).
// iframe → panneau : 'uatu-note:hello', 'uatu-note:toggle' { key } ; panneau → iframe : 'uatu-note:has' { list }.
// La coche vient du texte de la note ouverte (popup/notes.js) : rien n'est mémorisé ici.
const UATU_KEEP = (() => {
  'use strict';
  const framed = window.parent !== window;
  let has = new Set(), onToggle = null;

  function paint(b) {
    const on = has.has(b.dataset.keep), word = b.dataset.keepWord;
    b.textContent = (on ? '✓' : '+') + (word ? ' ' + word : '');
    b.setAttribute('aria-pressed', String(on));
    const what = on ? 'Retirer de la note ouverte' : b.dataset.keepTitle || 'Ajouter à la note ouverte';
    b.title = what;
    if (!word) b.setAttribute('aria-label', what);
  }
  function set(list) {
    has = new Set(list);
    for (const b of document.querySelectorAll('[data-keep]')) paint(b);
  }
  // Change ce que porte un bouton déjà en place (page, image ou lieu affiché).
  function bind(b, key, word, title) {
    b.dataset.keep = key;
    if (word) b.dataset.keepWord = word;
    if (title) b.dataset.keepTitle = title;
    paint(b);
  }
  // add : ce qu'il faut faire pour ajouter, quand la clé n'est pas elle-même le texte à écrire (images).
  function button(key, opts = {}) {
    if (!key || (!framed && !onToggle)) return null; // page ouverte seule dans un onglet : pas de carnet
    const b = document.createElement('button');
    b.type = 'button';
    b.className = opts.cls || 'ghost mini keep';
    bind(b, key, opts.word, opts.title);
    b.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (framed) window.parent.postMessage({ type: 'uatu-note:toggle', key: b.dataset.keep }, location.origin);
      else onToggle(b.dataset.keep, opts.add);
    });
    return b;
  }

  // ---------- Texte Markdown d'une info ----------
  const plain = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  // Un caractère que Markdown interpréterait : la valeur passe entre accents graves, donc elle reste exacte et lisible.
  function value(v) {
    const t = plain(v);
    if (!/[\\[\]*`~=<]|(^|\W)_|_(\W|$)/.test(t)) return t;
    const fence = '`'.repeat(Math.max(0, ...(t.match(/`+/g) || []).map((x) => x.length)) + 1);
    return t.includes('`') ? fence + ' ' + t + ' ' + fence : '`' + t + '`';
  }
  const label = (s) => plain(s).replace(/[\\[\]*`~=<]/g, '\\$&');
  // « Libellé : valeur » ; un texte de plusieurs lignes devient un bloc de code, tel quel.
  function line(name, v) {
    const s = String(v == null ? '' : v).replace(/\r\n?/g, '\n').trim();
    if (!s) return '';
    if (!s.includes('\n') && s.length <= 400) return label(name) + ' : ' + value(s);
    const fence = '`'.repeat(Math.max(2, ...(s.match(/`+/g) || []).map((x) => x.length)) + 1);
    return [label(name) + ' :', fence, ...s.slice(0, 20000).split('\n'), fence].join('\n  ').replace(/[ \t]+$/gm, '');
  }

  // Lieu : « code : lat, lon », cliquable dans la note.
  function place(p) {
    if (p.lat == null) return value(p.raw) + ' (' + label(p.kind) + ')';
    const c = p.lat.toFixed(6) + ', ' + p.lon.toFixed(6);
    const raw = p.raw && !/^[-\d.,\s]+$/.test(p.raw) && !/^https?:/.test(p.raw) ? value(String(p.raw).slice(0, 120)) : p.name ? label(p.name) : 'Lieu';
    return raw + ' : ' + c;
  }

  if (framed) {
    window.addEventListener('message', (e) => {
      if (e.source === window.parent && e.origin === location.origin && e.data && e.data.type === 'uatu-note:has') set(e.data.list);
    });
    window.parent.postMessage({ type: 'uatu-note:hello' }, location.origin);
  }
  return { button: (name, v, opts) => button(line(name, v), opts), raw: button, bind, set, line, value, place, handle: (fn) => { onToggle = fn; } };
})();
