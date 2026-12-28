// Uatu — disposition du panneau : onglets « Cette page » et « Outils », tiroirs Carte et Carnet en bas.
// Fenêtre large : la carte, ou le détail d'une image, passe à droite. Toutes les bordures se glissent à la souris.
// Les volets sont placés en position absolue : déplacer une iframe dans la page la rechargerait (carte et fiche perdues).
/* global $, mapShown, notesShown, mapLayoutChanged, reading */
const LAYOUT_KEY = 'uatuLayout'; // localStorage : lisible tout de suite, et storage.local peut échouer dans Safari
const WIDE = 820; // largeur à partir de laquelle un volet passe à droite
const MIN = { main: 110, map: 150, notes: 150, fiche: 150, left: 340, right: 360 };
const SIZES = { map: 270, notes: 250, fiche: 330, left: 460 };
const lay = { tab: 'images', map: false, notes: false, big: false, fiche: false, front: 'detail', sizes: { ...SIZES } };
let laySmall = false; // carte affichée en petit (tiroir)

function loadLayout() {
  try {
    const o = JSON.parse(localStorage.getItem(LAYOUT_KEY)) || {};
    if (o.tab === 'tools') lay.tab = 'tools';
    lay.map = !!o.map; lay.notes = !!o.notes;
    for (const k of Object.keys(SIZES)) if (o.sizes && o.sizes[k] > 0) lay.sizes[k] = +o.sizes[k];
  } catch (e) { /* première fois */ }
}
function saveLayout() {
  try { localStorage.setItem(LAYOUT_KEY, JSON.stringify({ tab: lay.tab, map: lay.map, notes: lay.notes, sizes: lay.sizes })); } catch (e) { /* facultatif */ }
}

const detailShown = () => ['#detail', '#vdetail', '#mdetail'].some((s) => !$(s).hidden);
const isWide = () => $('#shell').clientWidth >= WIDE && (lay.map || detailShown());

function place(sel, r) {
  const e = $(sel);
  e.hidden = !r;
  if (r) Object.assign(e.style, { left: r[0] + 'px', top: r[1] + 'px', width: Math.max(0, r[2]) + 'px', height: Math.max(0, r[3]) + 'px' });
}

// keep : tiroir en cours de réglage ; c'est l'autre qui cède la place quand la fenêtre est trop petite.
function layout(keep) {
  const W = $('#shell').clientWidth, H = $('#shell').clientHeight, G = 9, s = lay.sizes;
  const wide = isWide(), detail = detailShown();
  const big = lay.big && lay.map && !wide;
  document.documentElement.classList.toggle('wide', wide);
  document.documentElement.classList.toggle('big', big);
  const L = wide ? Math.max(MIN.left, Math.min(s.left, W - MIN.right)) : W;
  const tabsH = big ? 0 : $('.tabs').offsetHeight + 10, dockH = $('#dock').offsetHeight;
  const avail = H - tabsH - dockH;
  const mapDrawer = lay.map && !wide && !big;
  let nh = lay.notes ? Math.max(MIN.notes, s.notes) : 0, mh = mapDrawer ? Math.max(MIN.map, s.map) : 0;
  const room = avail - (big ? MIN.map : MIN.main);
  let over = nh + mh - room;
  for (const k of keep === 'notes' ? ['map', 'notes'] : ['notes', 'map']) {
    if (over <= 0) break;
    if (k === 'map' && mh) { const cut = Math.min(over, mh - 90); mh -= cut; over -= cut; }
    if (k === 'notes' && nh) { const cut = Math.min(over, nh - 90); nh -= cut; over -= cut; }
  }
  const notesTop = H - dockH - nh, mapTop = notesTop - mh, mainH = Math.max(0, (big ? notesTop : mapTop) - tabsH);
  $('.tabs').style.width = L - 24 + 'px';
  $('.tabs').hidden = big;
  $('#dock').style.width = L + 'px';
  place('#view-notes', lay.notes && [0, notesTop, L, nh]);
  place('#g-notes', lay.notes && [0, notesTop - 4, L, G]);
  place('#g-map', mapDrawer && [0, mapTop - 4, L, G]);
  place('#g-left', wide && [L - 4, 0, G, H]);
  place('#view-images', !big && lay.tab === 'images' && [0, tabsH, L, mainH]);
  place('#view-tools', !big && lay.tab === 'tools' && [0, tabsH, L, mainH]);

  // Détail (Exiftool, vidéo, mail) : à la place de la liste, ou à droite dans une fenêtre large.
  const detailSide = wide && detail && (lay.front === 'detail' || !lay.map);
  place('#view-detail', detail && !big && (wide ? detailSide && [L, 0, W - L, H] : lay.tab === 'images' && [0, tabsH, L, mainH]));

  // Carte : tiroir, agrandie, ou à droite. La fiche d'un lieu va dessous, ou sous la barre des Outils.
  const box = !lay.map || detailSide ? null : wide ? [L, 0, W - L, H] : big ? [0, 0, L, notesTop] : [0, mapTop, L, mh];
  const inTools = !big && lay.tab === 'tools' && reading() === 'geo';
  const ficheBelow = !!box && lay.fiche && (wide || big) && !inTools;
  let fh = 0;
  if (ficheBelow) fh = Math.max(MIN.fiche, Math.min(s.fiche, box[3] - 190));
  place('#view-map', box && [box[0], box[1], box[2], box[3] - fh]);
  place('#g-fiche', ficheBelow && [box[0], box[1] + box[3] - fh - 4, box[2], G]);
  const bar = $('#tool-head').offsetHeight;
  place('#view-fiche', ficheBelow ? [box[0], box[1] + box[3] - fh, box[2], fh] : inTools ? [0, tabsH + bar, L, mainH - bar] : null);
  laySmall = mapDrawer;
  $('#dock-map').setAttribute('aria-pressed', String(lay.map && !detailSide));
  $('#dock-notes').setAttribute('aria-pressed', String(lay.notes));
  $('#map-big').hidden = wide;
  $('#map-big').textContent = big ? 'Réduire' : 'Agrandir';
  $('#map-points').setAttribute('aria-pressed', String(!!box && !mapDrawer && !ficheBelow));
  $('#map-fiche').setAttribute('aria-pressed', String(ficheBelow));
  mapLayoutChanged({ small: mapDrawer, side: !mapDrawer && !ficheBelow });
}

function openMap(opts) {
  lay.map = true; lay.front = 'map';
  if (opts) Object.assign(lay, opts);
  mapShown();
  layout(); saveLayout();
}
function toggleMap() {
  if (lay.map && isWide() && lay.front === 'detail' && detailShown()) { openMap(); return; } // cachée par une image : on la ramène
  if (lay.map) { lay.map = lay.big = false; layout(); saveLayout(); } else openMap();
}
function openNotes(focus) {
  lay.notes = true;
  layout(); saveLayout();
  if (focus) notesShown();
}
function toggleNotes() {
  if (!lay.notes) { openNotes(true); return; }
  lay.notes = false;
  layout(); saveLayout();
}

function initGrip(sel, size, measure, axis) {
  const g = $(sel);
  const set = (v) => { lay.sizes[size] = Math.round(Math.max(MIN[size], v)); layout(size); };
  g.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    e.preventDefault();
    g.setPointerCapture(e.pointerId);
    // Point saisi : la bordure ne saute pas sous la souris.
    const pos = (ev) => measure(ev.clientX, ev.clientY - $('#shell').getBoundingClientRect().top);
    const now = { map: () => $('#view-map').offsetHeight, notes: () => $('#view-notes').offsetHeight, fiche: () => $('#view-fiche').offsetHeight, left: () => $('#dock').offsetWidth }[size]();
    const d = now - pos(e);
    document.documentElement.classList.add('resizing', axis);
    const move = (ev) => set(pos(ev) + d);
    const up = () => {
      g.removeEventListener('pointermove', move);
      document.documentElement.classList.remove('resizing', axis);
      // Taille retenue = celle qui est affichée, pas celle demandée au-delà des limites.
      lay.sizes[size] = { map: () => $('#view-map').offsetHeight, notes: () => $('#view-notes').offsetHeight, fiche: () => $('#view-fiche').offsetHeight, left: () => $('#dock').offsetWidth }[size]() || lay.sizes[size];
      saveLayout();
    };
    g.addEventListener('pointermove', move);
    g.addEventListener('lostpointercapture', up, { once: true });
  });
  g.addEventListener('dblclick', () => { lay.sizes[size] = SIZES[size]; layout(size); saveLayout(); });
  g.addEventListener('keydown', (e) => {
    const k = { ArrowUp: 20, ArrowDown: -20, ArrowRight: 20, ArrowLeft: -20 }[e.key];
    if (!k) return;
    e.preventDefault();
    set(lay.sizes[size] + k); saveLayout();
  });
}

function initShell() {
  loadLayout();
  initGrip('#g-notes', 'notes', (x, y) => -y, 'row');
  initGrip('#g-map', 'map', (x, y) => -y, 'row');
  initGrip('#g-fiche', 'fiche', (x, y) => -y, 'row');
  initGrip('#g-left', 'left', (x) => x, 'col');
  $('#dock-map').addEventListener('click', toggleMap);
  $('#dock-notes').addEventListener('click', toggleNotes);
  $('#map-big').addEventListener('click', () => { lay.big = !lay.big; if (!lay.big) lay.fiche = false; layout(); });
  $('#map-close').addEventListener('click', () => { lay.map = lay.big = false; layout(); saveLayout(); });
  $('#map-points').addEventListener('click', () => { lay.big = true; lay.fiche = false; layout(); });
  $('#map-fiche').addEventListener('click', () => { lay.big = true; lay.fiche = true; layout(); });
  // Un détail s'ouvre ou se ferme (popup.js, videos.js, mail.js) : la disposition suit.
  let had = false;
  const seen = new MutationObserver(() => {
    const now = detailShown();
    if (now) { lay.big = false; if (!had) lay.front = 'detail'; }
    had = now;
    layout();
  });
  for (const s of ['#detail', '#vdetail', '#mdetail']) seen.observe($(s), { attributes: true, attributeFilter: ['hidden'] });
  new ResizeObserver(() => layout()).observe($('#shell'));
  new ResizeObserver(() => layout()).observe($('#tool-head'));
  if (lay.map) mapShown();
  layout();
}

let toastTimer = 0;
function toast(msg, isError, label, fn) {
  const t = $('#toast');
  t.replaceChildren(msg);
  t.classList.toggle('error', !!isError);
  if (label) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'mini'; b.textContent = label;
    b.addEventListener('click', () => { t.hidden = true; fn(); });
    t.append(b);
  }
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, Math.max(label ? 7000 : 3500, msg.length * 60));
}
