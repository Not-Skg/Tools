// Uatu — plusieurs cartes : une par enquête, chacune avec ses points, ses calques, sa vue et son fond, reliées aux notes du carnet.
// Index : 'uatuMaps' (localStorage et storage.local, la plus récente copie gagne) = { t, cur, list: [{ id, name, main, t, ft, pm, check }], gone: { e, i } } ; gone : la dernière supprimée.
// Contenu : 'uatu-map' pour la première carte (main), celle d'avant les cartes multiples ; 'uatu-map:<id>' pour les autres. Idem pour la vue.
// ft : date du fichier cartes/<id>.geojson dans le dossier du carnet ; pm : état enregistré dans ce fichier ; check : à comparer au prochain passage.
// Lien dans une note : [Nom](cartes/<id>.geojson), donc lisible aussi dans Obsidian. Le fichier garde son nom quand la carte est renommée.
/* global $, el, notes, curNote, toast, folder, folderDo, syncFolder, nativeCall, nfc, paintKeeps, replaceText, setNotesMode, notesWriting, openMap, openNote, openNotes, toggleKeep, addToNotes, noteBlock, mdText, mdUrl, sendMap, UATU_MAP, UATU_MD */
const MAPS_KEY = 'uatuMaps', MAPS_DIR = 'cartes/', FIRST_MAP = 'Ma carte';
const maps = { t: 0, cur: '', list: [] };
let mapsLoaded = false;
const mapOf = (id) => maps.list.find((e) => e.id.toLowerCase() === String(id).toLowerCase());
const curMap = () => mapOf(maps.cur) || maps.list[0];
const mapKey = (e) => (e.main ? '' : e.id);
const mapKeys = (e) => (e.main ? ['uatu-map', 'uatu-map-view'] : ['uatu-map:' + e.id, 'uatu-map-view:' + e.id]);

function freshId(name) {
  const stem = nfc(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '') || 'carte';
  let id;
  do id = stem + '-' + Math.random().toString(36).slice(2, 6).padEnd(4, '0'); while (mapOf(id));
  return id;
}
function freeName(name) {
  const used = new Set(maps.list.map((e) => e.name));
  let s = name;
  for (let i = 2; used.has(s); i++) s = name + ' ' + i;
  return s;
}
function storeMaps() {
  if (!mapsLoaded) return;
  maps.t = Date.now();
  try { localStorage.setItem(MAPS_KEY, JSON.stringify(maps)); } catch (e) { /* la copie de storage.local suffit */ }
  chrome.storage.local.set({ [MAPS_KEY]: maps }).catch(() => { /* idem */ });
}
// storage.local peut échouer un instant dans Safari.
async function mapStore(fn) {
  for (let i = 0; ; i++) { try { return await fn(); } catch (e) { if (i === 3) throw e; await new Promise((ok) => setTimeout(ok, 250 * (i + 1))); } }
}
async function readMap(e) {
  const [k, v] = mapKeys(e), o = await mapStore(() => chrome.storage.local.get([k, v]));
  return { blob: o[k], view: o[v], stamp: ((o[k] && o[k].m) || 0) + '|' + ((o[v] && o[v].m) || 0) };
}
function writeMap(e, blob, view) {
  const [k, v] = mapKeys(e);
  return mapStore(() => chrome.storage.local.set({ [k]: blob, ...(view ? { [v]: view } : {}) }));
}

const mapsReady = (async () => {
  // Les scripts suivants ($, el…) doivent être chargés : le stockage répond parfois avant.
  if (document.readyState === 'loading') await new Promise((ok) => document.addEventListener('DOMContentLoaded', ok, { once: true }));
  const valid = (x) => x && Array.isArray(x.list) && x.list.length && x.list.every((e) => e && typeof e.id === 'string' && typeof e.name === 'string');
  let a = null, b = null;
  try { a = JSON.parse(localStorage.getItem(MAPS_KEY)); } catch (e) { /* illisible */ }
  try { b = (await mapStore(() => chrome.storage.local.get(MAPS_KEY)))[MAPS_KEY]; } catch (e) { /* storage indisponible */ }
  const best = [a, b].filter(valid).sort((x, y) => (y.t || 0) - (x.t || 0))[0];
  if (best) Object.assign(maps, best);
  else {
    maps.list = [{ id: freshId(FIRST_MAP), name: FIRST_MAP, main: true, t: Date.now() }];
    // Index perdu : les cartes elles-mêmes sont encore là.
    try {
      for (const k of Object.keys(await chrome.storage.local.get(null))) if (k.startsWith('uatu-map:')) maps.list.push({ id: k.slice(9), name: freeName('Carte retrouvée'), t: Date.now(), check: true });
    } catch (e) { /* seule la première carte est sûre */ }
  }
  maps.cur = curMap().id;
  mapsLoaded = true;
  storeMaps();
  paintMapName();
})();

// ---------- Dialogue avec la carte affichée ----------
const mapWaits = new Map(); // type de réponse → fonction
function mapAnswer(d) {
  if (d.type === 'uatu-map:saved') {
    const e = maps.list.find((x) => mapKey(x) === d.key);
    if (e) { e.t = Date.now(); e.check = true; storeMaps(); mapPush(); }
    return true;
  }
  const w = mapWaits.get(d.type);
  if (!w) return /^uatu-map:(opened|flushed)$/.test(d.type);
  mapWaits.delete(d.type); w(d.ok !== false);
  return true;
}
async function askMap(msg, answer) {
  await mapsReady; // après une ouverture demandée au même instant (mapShown)
  if (!$('#map-frame').getAttribute('src')) return true; // carte pas encore ouverte : rien en attente
  return new Promise((ok) => {
    const t = setTimeout(() => { mapWaits.delete(answer); ok(false); }, 15000);
    mapWaits.set(answer, (r) => { clearTimeout(t); ok(r); });
    sendMap(msg);
  });
}
const mapSettled = () => askMap({ type: 'uatu-map:flush' }, 'uatu-map:flushed');
const NOT_SAVED = 'La carte ouverte n\'a pas pu être enregistrée : je la garde à l\'écran.';

// Un changement de carte à la fois.
let mapTurn = Promise.resolve();
function mapLock(job) {
  const run = mapTurn.then(async () => { await mapsReady; return job(); });
  mapTurn = run.catch(() => { /* dit par l'appelant */ });
  return run;
}
const mapDo = (job) => mapLock(job).catch((e) => { toast('Carte : ' + e.message, true); return false; });
// Affiche une autre carte. Rien n'est écrasé : chacune a sa place.
async function showMap(e, force) {
  if (!(await askMap({ type: 'uatu-map:open', key: mapKey(e), force: !!force }, 'uatu-map:opened'))) { toast(NOT_SAVED, true); return false; }
  const old = curMap();
  if (old && old !== e) old.check = true;
  maps.cur = e.id;
  storeMaps(); paintMapName(); mapPush();
  return true;
}
// Depuis un lien ou le menu : le changement se voit, et se défait d'un clic.
const switchMap = (e, quiet) => mapDo(async () => {
  const old = curMap();
  openMap();
  if (old === e) return true;
  if (!(await showMap(e))) return false;
  if (!quiet) toast('Carte « ' + e.name + ' » ouverte.', false, 'Revenir', () => { if (maps.list.includes(old)) switchMap(old, true); });
  return true;
});
const short = (s) => (s.length > 22 ? s.slice(0, 21) + '…' : s);

// ---------- Actions ----------
const newMap = () => nameForm('Nom de la nouvelle carte', freeName('Nouvelle carte'), (name) => mapDo(async () => {
  if (!(await mapSettled())) { toast(NOT_SAVED, true); return; }
  const cur = await readMap(curMap()), now = Date.now(), e = { id: freshId(name), name, t: now };
  // Même endroit et même fond que la carte qu'on quitte.
  await writeMap(e, { ...UATU_MAP.empty(), prefs: (cur.blob && cur.blob.prefs) || {}, m: now }, cur.view && { ...cur.view, m: now });
  maps.list.unshift(e);
  const old = curMap();
  if (!(await showMap(e))) { maps.list.splice(maps.list.indexOf(e), 1); return; }
  openMap();
  toast('Nouvelle carte « ' + e.name + ' » ouverte. « ' + short(old.name) + ' » reste enregistrée.', false, 'Revenir', () => { if (maps.list.includes(old)) switchMap(old, true); });
}));
const copyMap = () => mapDo(async () => {
  if (!(await mapSettled())) { toast(NOT_SAVED, true); return; }
  const from = curMap(), cur = await readMap(from), now = new Date(), p = (x) => String(x).padStart(2, '0');
  const e = { id: freshId(from.name), name: freeName(from.name + ', ' + p(now.getDate()) + '/' + p(now.getMonth() + 1) + ' ' + p(now.getHours()) + ':' + p(now.getMinutes())), t: Date.now(), check: true };
  await writeMap(e, { ...(cur.blob || UATU_MAP.empty()), m: Date.now() }, cur.view);
  maps.list.splice(maps.list.indexOf(from) + 1, 0, e);
  storeMaps(); mapPush();
  toast('Copie enregistrée : « ' + e.name + ' ».', false, 'L\'ouvrir', () => switchMap(e));
});
const deleteMap = () => mapDo(async () => {
  if (!(await mapSettled())) { toast(NOT_SAVED, true); return; }
  const e = curMap(), i = maps.list.indexOf(e), kept = await readMap(e), now = Date.now();
  let next = maps.list[i + 1] || maps.list[i - 1], made = false;
  if (!next) {
    next = { id: freshId(FIRST_MAP), name: FIRST_MAP, t: now }; made = true;
    await writeMap(next, { ...UATU_MAP.empty(), prefs: (kept.blob && kept.blob.prefs) || {}, m: now }, kept.view && { ...kept.view, m: now });
    maps.list.push(next);
  }
  if (!(await showMap(next))) { if (made) maps.list.pop(); return; }
  maps.list.splice(maps.list.indexOf(e), 1);
  // Son contenu reste en place jusqu'à la suppression suivante : le menu permet de la remettre.
  if (maps.gone) await mapStore(() => chrome.storage.local.remove(mapKeys(maps.gone.e)));
  maps.gone = { e, i };
  mapTrash(e);
  storeMaps(); paintMapName(); relinkNote();
  toast('Carte « ' + e.name + ' » supprimée.', false, 'Annuler', restoreMap);
});
const restoreMap = () => mapDo(async () => {
  const g = maps.gone;
  if (!g) return;
  delete maps.gone;
  await putBack([g]);
  openMap();
  await showMap(g.e);
});
async function putBack(list) {
  for (const { e, kept, i } of list) {
    if (kept && kept.blob) await writeMap(e, kept.blob, kept.view);
    maps.list.splice(Math.min(i, maps.list.length), 0, Object.assign(e, { ft: 0, pm: '', check: true }));
  }
  storeMaps(); paintMapName(); relinkNote(); mapPush();
}
// Le nom se change dans le menu lui-même.
function renameMap(e) {
  nameForm('Nom de la carte', e.name, (name) => {
    if (name === e.name) return;
    e.name = name; e.check = true; e.pm = '';
    storeMaps(); paintMapName(); relinkNote(); mapPush();
  });
}
function nameForm(title, value, done) {
  const form = el('form', 'menu-row'), q = el('input'), ok = el('button', 'mini primary', 'OK');
  q.type = 'text'; q.value = value; q.maxLength = 80; q.setAttribute('aria-label', 'Nom de la carte');
  form.append(q, ok);
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const name = q.value.replace(/\s+/g, ' ').trim();
    closeMapMenu();
    if (name) done(name);
  });
  showMapMenu([el('p', 'menu-text', title), form]);
  q.focus(); q.select();
}

// ---------- Liens avec les notes ----------
const MAP_LINK = /\]\((?:\.\.?\/)*cartes\/([^)\s]+)\.geojson\)/gi;
const mapIdOf = (raw) => { try { return nfc(decodeURIComponent(raw)); } catch (e) { return nfc(raw); } };
const mapHref = (e) => MAPS_DIR + mdUrl(encodeURIComponent(e.id)) + '.geojson';
const mapLinkText = (e) => 'Carte : [' + mdText(e.name) + '](' + mapHref(e) + ')';
const mapsIn = (text) => new Set([...text.matchAll(MAP_LINK)].map((m) => mapIdOf(m[1]).toLowerCase()));
const notesOf = (e) => notes.items.filter((n) => !n.tpl && mapsIn(n.text).has(e.id.toLowerCase()));
const noteName = (n) => UATU_MD.title(n.text) || 'Nouvelle note';

// Lie ou délie la carte ouverte et la note ouverte, elle seule.
function toggleMapLink() {
  const e = curMap(), n = curNote(), key = 'map:' + e.id.toLowerCase();
  if (!noteBlock(key) && mapsIn(n.text).has(e.id.toLowerCase())) { openNotes(); toast('Ce lien est dans une phrase de ta note : retire-le dans le texte.', true); return; }
  toggleKeep(key, () => addToNotes(mapLinkText(e)));
}
// Lien d'une note mise en forme : bouton avec le nom actuel de la carte.
function noteMapLink(href, kids) {
  const m = /^(?:\.\.?\/)*cartes\/(.+)\.geojson$/i.exec(href);
  if (!m) return null;
  const id = mapIdOf(m[1]), e = mapOf(id), b = el('button', 'ent map-link');
  b.type = 'button';
  b.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.8 4l4-1.6 4.4 1.6 4-1.6v9.6l-4 1.6-4.4-1.6-4 1.6zM5.8 2.4V12M10.2 4v9.6"/></svg>';
  if (e) b.append(e.name); else b.append(...kids);
  b.classList.toggle('gone', !e);
  b.title = e ? 'Ouvrir cette carte' : 'Cette carte n\'est pas dans Uatu';
  b.addEventListener('click', () => { const now = mapOf(id); if (now) switchMap(now); else toast('Cette carte n\'est plus dans Uatu.', true); });
  return b;
}
// Une carte a changé de nom, ou n'existe plus : la note affichée le montre.
function relinkNote() { if (!notesWriting && curNote() && mapsIn(curNote().text).size) { const r = $('#notes-read'), top = r.scrollTop; setNotesMode(false); r.scrollTop = top; } }
function insertMapLink() {
  const t = $('#notes-text');
  replaceText(t.selectionStart, t.selectionEnd, mapLinkText(curMap()).replace(/^Carte : /, ''));
}

// ---------- Nom et menu, en tête de la carte ----------
function paintMapName() {
  const e = curMap();
  if (!e) return;
  const n = notes.items.length ? notesOf(e).length : 0;
  $('#map-name').textContent = e.name;
  $('#map-menu').title = 'Choisir une carte, la dupliquer, la renommer ou la lier à une note. Ouverte : ' + e.name;
  $('#map-notes').hidden = !n;
  $('#map-notes-n').textContent = String(n);
  $('#map-notes').title = $('#map-notes').ariaLabel = n > 1 ? n + ' notes liées à cette carte' : 'Ouvrir la note liée à cette carte';
}
function closeMapMenu() { $('#maps-menu').hidden = true; }
function menuItem(label, act, opts = {}) {
  const b = el('button', 'ghost' + (opts.cls ? ' ' + opts.cls : ''));
  b.type = 'button';
  b.append(el('b', '', label));
  if (opts.hint) b.append(el('span', '', opts.hint));
  if (opts.current != null) b.setAttribute('aria-current', String(opts.current));
  b.addEventListener('click', () => { closeMapMenu(); act(); });
  const row = el('div', 'menu-row');
  row.append(b);
  return row;
}
function showMapMenu(kids) {
  const box = $('#maps-menu'), a = $('#map-menu').getBoundingClientRect();
  box.replaceChildren(...kids);
  box.hidden = false;
  const up = a.top > innerHeight - a.bottom;
  box.style.top = up ? 'auto' : a.bottom + 4 + 'px';
  box.style.bottom = up ? innerHeight - a.top + 4 + 'px' : 'auto';
  box.style.left = Math.max(8, Math.min(a.left, innerWidth - 308)) + 'px';
  box.style.maxHeight = (up ? a.top : innerHeight - a.bottom) - 14 + 'px';
}
const linkedRows = (e) => notesOf(e).map((n) => menuItem(noteName(n), () => { openNotes(); openNote(n); }));
function menuMaps() {
  if (!$('#maps-menu').hidden) { closeMapMenu(); return; }
  const e = curMap(), n = curNote(), linked = notesOf(e), on = !!n && linked.includes(n), acts = el('div', 'menu-acts');
  const act = (label, fn, title) => { const b = el('button', 'mini', label); b.type = 'button'; b.title = title; b.addEventListener('click', () => { closeMapMenu(); fn(); }); return b; };
  acts.append(act('Dupliquer', copyMap, 'Garde une copie de la carte telle qu\'elle est maintenant'),
    act('Renommer', () => renameMap(e), 'Change le nom de cette carte'),
    act('Supprimer', deleteMap, 'Supprime cette carte (annulable)'));
  const list = el('div', 'menu-list');
  list.append(...maps.list.map((x) => { const k = x === e ? 0 : notesOf(x).length; return menuItem(x.name, () => switchMap(x), { current: x === e, hint: k ? (k > 1 ? k + ' notes liées' : 'Liée à « ' + short(noteName(notesOf(x)[0])) + ' »') : '' }); }));
  if (maps.gone) list.append(menuItem('Remettre « ' + short(maps.gone.e.name) + ' »', restoreMap, { hint: 'Dernière carte supprimée' }));
  showMapMenu([list, acts,
    ...(linked.length ? [el('p', 'menu-text', linked.length > 1 ? 'Notes liées' : 'Note liée'), ...linkedRows(e)] : []),
    ...(n && !n.tpl ? [menuItem((on ? 'Délier de « ' : 'Lier à « ') + short(noteName(n)) + ' »', toggleMapLink, { cls: 'accent', hint: on ? '' : 'La note ouverte dans le carnet' })] : [])]);
  $('#maps-menu button').focus({ preventScroll: true });
}
function initMaps() {
  $('#map-menu').addEventListener('click', menuMaps);
  $('#map-new').addEventListener('click', () => newMap());
  $('#map-notes').addEventListener('click', () => {
    const e = curMap(), l = notesOf(e);
    if (l.length === 1) { openNotes(); openNote(l[0]); } else if (!$('#maps-menu').hidden) closeMapMenu(); else showMapMenu([el('p', 'menu-text', 'Notes liées'), ...linkedRows(e)]);
  });
  const away = (t) => !$('#maps-menu').contains(t) && !(t.closest && t.closest('#map-menu, #map-new, #map-notes'));
  document.addEventListener('pointerdown', (e) => { if (away(e.target)) closeMapMenu(); });
  window.addEventListener('blur', () => { if (document.activeElement && document.activeElement.tagName === 'IFRAME') closeMapMenu(); }); // clic dans la carte
  window.addEventListener('resize', closeMapMenu);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#maps-menu').hidden) { e.preventDefault(); e.stopPropagation(); closeMapMenu(); $('#map-menu').focus(); } }, true);
}

// ---------- Dossier du carnet : cartes/<id>.geojson ----------
let mapPushTimer = 0, mapsInFolder = false; // l'app installée sait-elle écrire des cartes ?
function mapPush(now) {
  if (!folder.ok || !mapsInFolder) return;
  clearTimeout(mapPushTimer);
  const go = () => folderDo(async () => {
    if (!folder.ok) return;
    try { await pushMaps(); } catch (e) { if (e.code !== 'change') throw e; await syncFolder(); } // changée ailleurs entre-temps
  });
  if (now) go(); else mapPushTimer = setTimeout(go, 2000);
}
async function pushMaps() {
  for (const e of [...maps.list]) if (e.check || !e.ft || e.id === maps.cur) await pushMap(e);
  storeMaps();
}
function mapText(e, r) {
  const p = r.blob.prefs || {};
  return UATU_MAP.toFile(UATU_MAP.repair(structuredClone(r.blob)), { name: e.name, view: r.view, sat: p.sat, poi: p.poi });
}
// Première carte jamais utilisée : pas de fichier pour rien.
const mapUnused = (e, blob) => !(blob && blob.items && blob.items.length) && !e.ft && e.main && e.name === FIRST_MAP && !notesOf(e).length;
async function pushMap(e) {
  const r = await readMap(e);
  if (e.ft && r.stamp === e.pm) { e.check = false; return; }
  if (mapUnused(e, r.blob)) return;
  if (!r.blob) { if (e.ft || !e.main) return; r.blob = UATU_MAP.empty(); }
  const bytes = new TextEncoder().encode(mapText(e, r)), step = 900000;
  let a;
  for (let at = 0; at < bytes.length; at += step) {
    let bin = '';
    const part = bytes.subarray(at, at + step);
    for (let i = 0; i < part.length; i += 8192) bin += String.fromCharCode(...part.subarray(i, i + 8192));
    a = await nativeCall({ cmd: 'ecrire-carte', nom: MAPS_DIR + e.id + '.geojson', donnees: btoa(bin), de: at, fin: at + step >= bytes.length, si: e.ft || 0 });
  }
  Object.assign(e, { ft: a.t, pm: r.stamp, check: false });
}
async function readMapFile(name) {
  const parts = [];
  let t = 0;
  for (let at = 0, total = 1; at < total;) {
    const r = await nativeCall({ cmd: 'lire-carte', nom: name, de: at }), part = Uint8Array.from(atob(r.donnees), (c) => c.charCodeAt(0));
    if (at && r.t !== t) throw new Error('fichier en cours de changement');
    t = r.t;
    if (!part.length) break;
    parts.push(part); at += part.length; total = r.total;
  }
  return { ...UATU_MAP.fromFile(await new Blob(parts).text()), t };
}
// Le contenu du fichier prend la place de la carte e.
async function takeMap(e, f) {
  const old = await readMap(e), m = Date.now();
  await writeMap(e, { ...f.st, prefs: { ...((old.blob && old.blob.prefs) || {}), sat: f.sat, poi: f.poi }, m }, f.view && { ...f.view, m });
  Object.assign(e, { name: f.name || e.name, t: f.t, ft: f.t, pm: (await readMap(e)).stamp, check: false });
  if (e.id === maps.cur) await askMap({ type: 'uatu-map:open', key: mapKey(e), force: true }, 'uatu-map:opened');
}
// Changée ici et dans le dossier : la version d'Uatu devient une carte à part, qui reste à l'écran.
async function forkMap(e) {
  const r = await readMap(e), copy = { id: freshId(e.name), name: freeName(e.name + ' (version d\'Uatu)'), t: Date.now(), check: true };
  await writeMap(copy, r.blob || UATU_MAP.empty(), r.view);
  maps.list.splice(maps.list.indexOf(e), 0, copy);
  if (e.id === maps.cur) { maps.cur = copy.id; await askMap({ type: 'uatu-map:open', key: copy.id, force: true }, 'uatu-map:opened'); }
  toast('La carte « ' + e.name + ' » a changé des deux côtés : les deux versions sont gardées.', true);
}
const noView = (text) => { const j = JSON.parse(text); delete j.uatu.view; delete j.uatu.name; return JSON.stringify(j); };

// Appelé par syncFolder. files : [{ nom, t }], ou rien si l'app installée est d'avant les cartes.
function syncMaps(files) {
  mapsInFolder = Array.isArray(files);
  return mapsInFolder ? mapLock(() => matchMaps(files)) : null;
}
async function matchMaps(files) {
  await mapSettled();
  const seen = new Set(), skipped = [], removed = [];
  const unused = maps.list.length === 1 && mapUnused(maps.list[0], (await readMap(maps.list[0])).blob) ? maps.list[0] : null;
  let news = 0, renamed = false;
  for (const f of files) {
    const id = nfc(f.nom).slice(MAPS_DIR.length, -8), e = mapOf(id);
    seen.add(id.toLowerCase());
    if (e && e.ft === f.t) continue;
    let d;
    try { d = await readMapFile(f.nom); } catch (x) { if (x.code === 'perdu') throw x; skipped.push(f.nom.slice(MAPS_DIR.length)); continue; }
    renamed = true;
    if (!e) { const made = { id, name: d.name || id }; maps.list.push(made); await takeMap(made, d); news++; continue; }
    const r = await readMap(e), text = r.blob ? mapText(e, r) : '';
    const same = !text || noView(text) === noView(UATU_MAP.toFile(d.st, d));
    if (e.ft ? r.stamp !== e.pm && !same : !same && r.blob.items.length) await forkMap(e);
    await takeMap(e, d);
  }
  // Fichier disparu : la carte le suit, sauf si elle est ouverte, si elle a changé ici, ou si le dossier entier paraît vide.
  for (const e of maps.list.filter((x) => x.ft && !seen.has(x.id.toLowerCase()))) {
    const kept = await readMap(e);
    if (!files.length || e.id === maps.cur || kept.stamp !== e.pm) Object.assign(e, { ft: 0, pm: '', check: true });
    else { removed.push({ e, kept, i: maps.list.indexOf(e) }); maps.list.splice(maps.list.indexOf(e), 1); await mapStore(() => chrome.storage.local.remove(mapKeys(e))); }
  }
  if (news) maps.list.sort((a, b) => (b.t || 0) - (a.t || 0));
  if (news && unused) { // stockage de Safari vidé : on montre la dernière carte du dossier plutôt qu'une carte vide
    const next = maps.list.find((x) => x !== unused);
    if (await askMap({ type: 'uatu-map:open', key: mapKey(next) }, 'uatu-map:opened')) { maps.cur = next.id; maps.list.splice(maps.list.indexOf(unused), 1); }
  }
  await pushMaps();
  paintMapName();
  if (renamed || removed.length) relinkNote();
  if (removed.length) toast(removed.length > 1 ? removed.length + ' cartes retirées : leurs fichiers ne sont plus dans le dossier.' : 'Carte « ' + removed[0].e.name + ' » retirée : son fichier n\'est plus dans le dossier.', false, 'Remettre', () => mapDo(() => putBack(removed)));
  if (skipped.length) toast('Cartes non lues : ' + skipped.slice(0, 3).join(', ') + (skipped.length > 3 ? '…' : ''), true);
}
function mapTrash(e) {
  const ft = e.ft;
  if (!ft) return;
  Object.assign(e, { ft: 0, pm: '' });
  if (folder.ok && mapsInFolder) folderDo(() => nativeCall({ cmd: 'corbeille', nom: MAPS_DIR + e.id + '.geojson', si: ft }).catch((x) => {
    if (x.code !== 'change') throw x;
    toast('Le fichier de cette carte a changé dans le dossier : il y reste.', true);
  }));
}
// Autre dossier, ou plus de dossier : les cartes n'ont plus de fichier connu.
function unfileMaps() { for (const e of maps.list) Object.assign(e, { ft: 0, pm: '', check: true }); storeMaps(); }
// Fichiers des cartes liées, pour l'export d'une note.
async function mapFilesOf(text) {
  const out = [];
  for (const id of mapsIn(text)) {
    const e = mapOf(id), r = e && await readMap(e);
    if (r && r.blob) out.push({ name: MAPS_DIR + e.id + '.geojson', data: new TextEncoder().encode(mapText(e, r)) });
  }
  return out;
}
