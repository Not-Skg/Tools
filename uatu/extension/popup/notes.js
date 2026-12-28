// Uatu — Carnet : bloc-notes Markdown, gardé sur le Mac.
// Enregistrement au fil de la frappe, en deux copies : localStorage (immédiat, donc sûr quand on ferme la fenêtre)
// et storage.local, qui peut échouer dans Safari (« Disk I/O error »). Au chargement, la plus récente gagne.
// Une note avec tpl est un modèle : elle s'écrit comme les autres, et le bouton + en crée des copies.
/* global $, el, lay, currentTab, openNotes, toast, openBeside, openMap, showView, loadTool, importFiles, makeZip, saveBlob, UATU_MD, UATU_KEEP, UATU_NOTEENTS, folder, initFolder, folderPush, folderTrash, folderDead, folderImage, chooseFolder, forgetFolder, folderDo, syncFolder, savedState, noteMapLink, mapsIn, mapFilesOf, paintMapName, insertMapLink */
const NOTES_KEY = 'uatuNotes';
const notes = { t: 0, current: '', items: [] }; // items : [{ id, text, t }], la plus récente créée en premier
const NOTE_TEMPLATE = `# Challenge

## Énoncé


## Pistes

- [ ] Lire l'Exif des images
- [ ] Chercher les images (Lens, Yandex, Bing)
- [ ] Relire la page : commentaires et fichiers

## Preuves


## Flag

`;
let notesTimer = null, notesDirty = false, notesDeleted = null, notesUndoTimer = null, notesWriting = false;

const curNote = () => notes.items.find((n) => n.id === notes.current);

function newNote(text = '', tpl = false) {
  const n = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text, t: Date.now() };
  if (tpl) n.tpl = true;
  notes.items.unshift(n);
  notes.current = n.id;
  return n;
}

function notesState(msg, isError) {
  $('#notes-state').textContent = msg;
  $('#notes-state').classList.toggle('error', !!isError);
}

function saveNotes() {
  clearTimeout(notesTimer);
  if (!notesDirty) return;
  storeNotes(savedState);
  folderPush(document.hidden);
}
function storeNotes(after) {
  notesDirty = false;
  notes.t = Date.now();
  let local = true;
  try { localStorage.setItem(NOTES_KEY, JSON.stringify(notes)); } catch (e) { local = false; }
  const done = () => { if (!notesDirty && after) after(); };
  if (local) done();
  chrome.storage.local.set({ [NOTES_KEY]: notes }).then(done, () => {
    if (!local) { notesDirty = true; notesState('Non enregistré : copie ta note avant de fermer', true); }
  });
}
function touchNotes(now) {
  notesDirty = true;
  clearTimeout(notesTimer);
  if (now) saveNotes(); else notesTimer = setTimeout(saveNotes, 300);
}

function fillPicker() {
  const option = (n) => {
    const o = el('option', '', UATU_MD.title(n.text) || (n.tpl ? 'Nouveau modèle' : 'Nouvelle note'));
    o.value = n.id;
    return o;
  };
  const group = el('optgroup');
  group.label = 'Modèles';
  group.append(...notes.items.filter((n) => n.tpl).map(option));
  $('#notes-pick').replaceChildren(...notes.items.filter((n) => !n.tpl).map(option), ...(group.children.length ? [group] : []));
  $('#notes-pick').value = notes.current;
}
const refreshPicker = fillPicker;
// Texte changé hors de l'éditeur (dossier) : la note affichée suit, sans changer de mode.
function reloadNoteText(n) {
  if (n !== curNote()) return;
  $('#notes-text').value = n.text;
  setNotesMode(notesWriting);
}

function setNotesMode(writing, focus) {
  const text = $('#notes-text'), read = $('#notes-read');
  const from = notesWriting ? text : read, to = writing ? text : read;
  const ratio = from.hidden ? 0 : from.scrollTop / Math.max(1, from.scrollHeight - from.clientHeight);
  const switched = writing !== notesWriting;
  notesWriting = writing;
  if (!writing) {
    read.replaceChildren(text.value.trim()
      ? decorateNote(UATU_MD.render(text.value, { onLink: noteLink, onFile: noteMapLink, onTask, image: noteImage }))
      : el('p', 'md-empty', 'Note vide. Double-clique ici pour écrire.'));
  }
  text.hidden = !writing;
  read.hidden = writing;
  $('#notes-bar').hidden = !writing;
  $('#notes-write').setAttribute('aria-pressed', String(writing));
  $('#notes-view').setAttribute('aria-pressed', String(!writing));
  if (focus) to.focus({ preventScroll: true });
  if (switched) to.scrollTop = ratio * (to.scrollHeight - to.clientHeight);
}

// Affiche la note courante : mise en forme si elle est remplie, prête à écrire sinon.
function showNote(focus) {
  const n = curNote() || notes.items.find((x) => !x.tpl) || newNote();
  notes.current = n.id;
  $('#notes-text').value = n.text;
  fillPicker();
  setNotesMode(!n.text.trim(), focus);
  $('#notes-text').scrollTop = $('#notes-read').scrollTop = 0;
  paintKeeps();
}

// ---------- Note cliquable ----------
const STAMP = /^(\s*)\[(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})\]\s?/;
const pad2 = (x) => String(x).padStart(2, '0');
const dayOf = (d) => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
const stampNow = () => { const d = new Date(); return '[' + dayOf(d) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ']'; };

// Les heures passent dans une étiquette masquable ; lieux, mails, pseudos et codes deviennent des boutons.
function decorateNote(frag) {
  frag.normalize();
  const walk = document.createTreeWalker(frag, NodeFilter.SHOW_TEXT);
  const texts = [];
  while (walk.nextNode()) if (!walk.currentNode.parentElement || !walk.currentNode.parentElement.closest('a, pre, button, .note-img')) texts.push(walk.currentNode);
  let day = dayOf(new Date());
  for (const t of texts) {
    let s = t.data;
    const out = [], m = STAMP.exec(s);
    if (m && t.parentElement && (!t.previousSibling || t.previousSibling.nodeName === 'INPUT')) {
      const time = el('time', 'note-time', (m[2] === day ? '' : m[2].slice(8) + '/' + m[2].slice(5, 7) + ' ') + m[3]);
      time.dateTime = m[2] + 'T' + m[3];
      time.title = 'Ajouté le ' + m[2].split('-').reverse().join('/') + ' à ' + m[3];
      day = m[2];
      out.push(m[1], time);
      s = s.slice(m[0].length);
    }
    let at = 0;
    for (const f of UATU_NOTEENTS.find(s)) {
      const b = el('button', 'ent', s.slice(f.start, f.end));
      b.type = 'button';
      b.title = { geo: 'Voir ce lieu sur la carte', mail: 'Pivots dans Outils', user: 'Chercher ce pseudo dans Outils', decode: 'Lire ce code dans Outils' }[f.tool];
      b.addEventListener('click', () => openFromNote(f.tool, f.q));
      out.push(s.slice(at, f.start), b);
      at = f.end;
    }
    if (out.length) t.replaceWith(...out, s.slice(at));
  }
  $('#notes-times').hidden = !frag.querySelector('.note-time');
  return frag;
}
function openFromNote(tool, q) {
  if (tool === 'geo') openMap(); else showView('tools');
  loadTool(tool, q);
}
// Les lieux ajoutés avant le 25/12 étaient des liens Google Maps : ils s'ouvrent aussi sur la carte d'Uatu.
function noteLink(url) {
  const m = /^https:\/\/www\.google\.com\/maps\?q=(-?\d+\.\d+),(-?\d+\.\d+)$/.exec(url);
  if (m) openFromNote('geo', m[1] + ', ' + m[2]); else openBeside(url);
}
function paintTimes() {
  const on = notes.times !== false;
  $('#notes-read').classList.toggle('no-times', !on);
  $('#notes-times').setAttribute('aria-pressed', String(on));
  $('#notes-times').title = on ? 'Masquer les heures (elles restent dans la note)' : 'Afficher l\'heure de chaque ajout';
}

function onTask(i) {
  const text = $('#notes-text');
  text.value = UATU_MD.toggleTask(text.value, i);
  onNoteInput();
  setNotesMode(false);
}

function onNoteInput() {
  const n = curNote();
  n.text = $('#notes-text').value;
  n.t = Date.now();
  const o = $('#notes-pick').selectedOptions[0];
  if (o) o.textContent = UATU_MD.title(n.text) || (n.tpl ? 'Nouveau modèle' : 'Nouvelle note');
  touchNotes();
  paintKeeps();
}

// ---------- Édition ----------
// Remplace [from, to[ puis sélectionne [a, b[. execCommand garde ⌘Z ; repli sinon.
function replaceText(from, to, str, a, b) {
  const t = $('#notes-text');
  t.focus();
  t.setSelectionRange(from, to);
  const ok = document.execCommand(str ? 'insertText' : 'delete', false, str);
  if (!ok) { t.setRangeText(str, from, to, 'end'); onNoteInput(); }
  t.setSelectionRange(a === undefined ? from + str.length : a, b === undefined ? (a === undefined ? from + str.length : a) : b);
}

function wrapText(mark) {
  const t = $('#notes-text'), s = t.selectionStart, e = t.selectionEnd, v = t.value, k = mark.length;
  const sel = v.slice(s, e);
  const run = (str, re) => (re.exec(str) || [''])[0].length;
  const c = mark[0] === '*' ? '\\*' : mark[0];
  // Déjà entouré : on retire. « *mot* » ne doit pas être confondu avec « **mot** ».
  const left = run(v.slice(0, s), new RegExp(c + '+$')), right = run(v.slice(e), new RegExp('^' + c + '+'));
  const has = (n) => (mark === '*' ? n % 2 === 1 : n >= k);
  if (has(left) && has(right)) replaceText(s - k, e + k, sel, s - k, e - k);
  else replaceText(s, e, mark + sel + mark, s + k, e + k);
}

const LIST_PREFIX = /^(\s*)(?:[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)?/;
function prefixLines(kind) {
  const t = $('#notes-text'), v = t.value;
  const from = v.lastIndexOf('\n', t.selectionStart - 1) + 1;
  let to = v.indexOf('\n', Math.max(from, t.selectionEnd - (t.selectionEnd > t.selectionStart && v[t.selectionEnd - 1] === '\n' ? 1 : 0)));
  if (to < 0) to = v.length;
  const one = t.selectionStart === t.selectionEnd;
  const lines = v.slice(from, to).split('\n');
  const is = { list: /^\s*[-*+]\s+(?!\[[ xX]\]\s)/, task: /^\s*[-*+]\s+\[[ xX]\]\s/ }[kind];
  let out;
  if (kind === 'head') out = lines.map((l) => { const m = /^(#{1,6})\s+/.exec(l); return !m ? '# ' + l : m[1].length >= 3 ? l.slice(m[0].length) : '#' + l; });
  else {
    const off = lines.every((l) => !l.trim() || is.test(l)) && lines.some((l) => l.trim());
    out = lines.map((l) => (lines.length > 1 && !l.trim() ? l : l.replace(LIST_PREFIX, (_, sp) => sp + (off ? '' : kind === 'task' ? '- [ ] ' : '- '))));
  }
  const str = out.join('\n');
  if (one) replaceText(from, to, str);
  else replaceText(from, to, str, from, from + str.length);
}

function insertLink() {
  const t = $('#notes-text'), s = t.selectionStart, e = t.selectionEnd, sel = t.value.slice(s, e);
  if (/^https?:\/\/\S+$/.test(sel)) replaceText(s, e, `[](${sel})`, s + 1);
  else replaceText(s, e, `[${sel}](https://)`, sel ? s + sel.length + 3 : s + 1, sel ? s + sel.length + 11 : s + 1);
}

function insertPage() {
  if (!currentTab || !/^(https?|file):/.test(currentTab.url || '')) { notesState('Aucune page web dans l\'onglet actif.', true); return; }
  const t = $('#notes-text');
  replaceText(t.selectionStart, t.selectionEnd, pageLink(currentTab.url, currentTab.title));
}

// ---------- « Ajouter au carnet » : page, texte sélectionné, image, lieu ----------
const mdText = (s) => String(s || '').replace(/\s+/g, ' ').trim().replace(/[\\[\]*_`~=<]/g, '\\$&');
const mdUrl = (u) => String(u).replace(/[()\s]/g, (c) => '%' + c.charCodeAt(0).toString(16).padStart(2, '0'));
const pageLink = (url, title) => `[${mdText(title || url)}](${mdUrl(url)})`;

// Chaque ajout est une ligne de liste datée : « - [2026-12-25 16:53] Mail sur exemple.fr : … », suite en retrait de deux espaces.
// Morceaux de la note ouverte : { from, to, body, keys }. body : le texte de l'ajout, sans puce, case ni heure.
function noteBlocks(text) {
  const out = [], lines = text.split('\n');
  let at = 0, cur = null, fence = false;
  const close = () => { if (cur) { cur.body = cur.lines.join('\n').replace(/\s+$/, ''); out.push(cur); cur = null; } };
  for (const l of lines) {
    const end = at + l.length;
    const m = /^[-*+]\s+(?:\[[ xX]\]\s+)?(?:\[\d{4}-\d{2}-\d{2} \d{2}:\d{2}\]\s?)?(.*)$/.exec(l);
    if (!fence && m && !/^([-*_])\s*(\1\s*){2,}$/.test(l)) { close(); cur = { from: at, to: end, lines: [m[1]] }; }
    else if (cur && /^ {2}/.test(l)) { cur.lines.push(l); cur.to = end; }
    else {
      if (cur && l.trim()) close();
      else if (cur) cur.lines.push(l);
      if (/^\s*(`{3,}|~{3,})/.test(l)) fence = !fence;
      if (!fence && /^!\[.*\]\([^)\s]+\)\s*$/.test(l)) out.push({ from: at, to: end, body: l.trim() }); // image d'avant le 25/12, hors liste
    }
    at = end + 1;
  }
  close();
  for (const b of out) {
    b.keys = [b.body];
    for (const x of b.body.matchAll(IMG_REF)) { b.keys.push('img:' + x[2]); if (imgSources.has(x[2])) b.keys.push('img:' + imgSources.get(x[2])); }
    const page = /^\[.*\]\(([^)\s]+)\)$/.exec(b.body);
    if (page) b.keys.push('page:' + page[1]);
    const map = /^(?:Carte : )?\[(?:\\.|[^\]\\])*\]\([^)\s]+\)$/.test(b.body) && [...mapsIn(b.body)][0];
    if (map) b.keys.push('map:' + map);
  }
  return out;
}
const noteBlock = (key) => noteBlocks(curNote().text).find((b) => b.keys.includes(key));

// Coches des boutons « + », dans le panneau et ses iframes : d'après la note ouverte, et elle seule.
const KEEP_FRAMES = ['#site-frame', '#detail-frame', '#decode-frame', '#user-frame', '#geo-frame', '#map-frame'];
let keepList = [], keepTimer = 0;
function paintKeeps() {
  if (keepTimer) return;
  keepTimer = requestAnimationFrame(() => {
    keepTimer = 0;
    const n = curNote();
    paintMapName();
    const list = n && !n.tpl ? [...new Set(noteBlocks(n.text).flatMap((b) => b.keys))] : [];
    if (list.length === keepList.length && list.every((k, i) => k === keepList[i])) return;
    keepList = list;
    UATU_KEEP.set(list);
    for (const f of KEEP_FRAMES) sendKeeps($(f));
  });
}
function sendKeeps(f) { if (f && f.getAttribute('src') && f.contentWindow) f.contentWindow.postMessage({ type: 'uatu-note:has', list: keepList }, location.origin); }
window.addEventListener('message', (e) => {
  if (e.origin !== location.origin || !e.data || !/^uatu-note:/.test(e.data.type || '')) return;
  const f = KEEP_FRAMES.map((s) => $(s)).find((x) => x.contentWindow === e.source);
  if (!f) return;
  if (e.data.type === 'uatu-note:hello') sendKeeps(f);
  else if (e.data.type === 'uatu-note:toggle' && typeof e.data.key === 'string') toggleKeep(e.data.key);
});

UATU_KEEP.handle(toggleKeep); // dès le chargement : les listes se dessinent avant la relecture des notes
function noTemplate() {
  if (!curNote().tpl) return true;
  openNotes();
  toast('Un modèle est ouvert : choisis d\'abord une note.', true);
  return false;
}
// add : pour une image, dont le texte n'est connu qu'une fois copiée.
function toggleKeep(key, add) {
  if (!noTemplate()) return;
  const b = noteBlock(key);
  if (!b) { if (add) add(); else addToNotes(key); return; }
  const text = curNote().text;
  let from = b.from, to = b.to;
  if (text[to] === '\n') to++; else if (from) from--;
  // Le vide laissé entre deux paragraphes ne double pas.
  while (text.slice(0, from).endsWith('\n\n') && text[to] === '\n') to++;
  changeNote(from, to, '');
  notesState('Retiré de la note');
}
// Remplace un morceau de la note ouverte, sans quitter l'écriture ou la lecture en cours.
function changeNote(from, to, str) {
  const n = curNote(), t = $('#notes-text');
  if (notesWriting && n.text.trim() && lay.notes) replaceText(from, to, str);
  else {
    const read = $('#notes-read'), top = read.scrollTop;
    t.value = n.text.slice(0, from) + str + n.text.slice(to);
    onNoteInput();
    setNotesMode(false);
    read.scrollTop = top;
  }
  touchNotes(true);
}

// Place d'un ajout : à la fin de la partie « Preuves » s'il y en a une, sinon à la fin de la note.
function addSlot(text) {
  let end = text.length;
  const m = /^(#{1,6})[ \t]+preuves\b.*$/im.exec(text);
  if (m) {
    const rest = text.slice(m.index + m[0].length), next = new RegExp('^#{1,' + m[1].length + '}[ \\t]', 'm').exec(rest);
    if (next) end = m.index + m[0].length + next.index;
  }
  const from = text.slice(0, end).replace(/\s+$/, '').length;
  const last = text.slice(text.lastIndexOf('\n', from - 1) + 1, from);
  return { from, to: end, before: !from ? '' : /^(?:[-*+]\s| {2,}\S)/.test(last) ? '\n' : '\n\n', after: end < text.length ? '\n\n' : '\n' };
}
function addToNotes(body) {
  if (!noTemplate()) return;
  openNotes();
  const s = addSlot(curNote().text), item = '- ' + stampNow() + ' ' + body;
  changeNote(s.from, s.to, s.before + item + s.after);
  if (notesWriting) { const p = s.from + s.before.length + item.length; $('#notes-text').setSelectionRange(p, p); }
  else {
    const show = () => { const t = [...$('#notes-read').querySelectorAll('li')]; const li = t[noteItemIndex(s.from + s.before.length)]; if (li) li.scrollIntoView({ block: 'nearest' }); };
    show(); setTimeout(show, 200); // l'image ajoutée s'affiche un instant après
  }
  notesState('Ajouté à « ' + (UATU_MD.title(curNote().text) || 'Nouvelle note') + ' »');
}
// Rang, parmi les lignes de liste, de celle qui commence à cette position.
const noteItemIndex = (pos) => curNote().text.slice(0, pos).split('\n').filter((l) => /^\s*(?:[-*+]|\d+[.)])\s/.test(l)).length;

const pageKey = () => (currentTab && /^(https?|file):/.test(currentTab.url || '') ? 'page:' + mdUrl(currentTab.url) : 'page:');
// Le bouton de la page suit l'onglet actif (appelé par popup.js).
function paintPageKeep() { UATU_KEEP.bind($('#page-note'), pageKey(), 'Carnet', 'Ajoute un lien vers cette page à la note ouverte'); }
function notePage() {
  if (pageKey() === 'page:') { toast('Aucune page web dans l\'onglet actif.', true); return; }
  toggleKeep(pageKey(), () => addToNotes(pageLink(currentTab.url, currentTab.title)));
}
function noteSelection({ q, url, title }) {
  const quote = String(q || '').trim().split(/\n+/).map((l) => '  > ' + l.trim().replace(/[\\*_`~=<[\]]/g, '\\$&')).join('\n  >\n');
  addToNotes((url ? pageLink(url, title) : 'Extrait') + '\n' + quote);
}
// L'image est copiée sur le Mac (une seule requête, sans cookies ni référent) ; si le site refuse, il reste son adresse.
const imgSources = new Map(); // référence uatu: → adresse data: ou blob: d'origine, pour retrouver l'ajout
const imageKey = (src) => 'img:' + (/^https?:/i.test(src) ? mdUrl(src) : src);
const toggleImage = (src, info) => toggleKeep(imageKey(src), () => noteImageFrom(src, info));
async function noteImageFrom(src, { alt, url, title, tabId } = {}) {
  if (!noTemplate()) return;
  if (noteBlock(imageKey(src))) { openNotes(); toast('Cette image est déjà dans la note.'); return; }
  const target = curNote();
  const page = url ? { url, title } : currentTab || {};
  const name = mdText(alt || 'image').slice(0, 120).replace(/!/g, '') || 'image';
  let ref = '', lost = '';
  try {
    if (/^https?:/i.test(src)) { ref = mdUrl(src); if (!imgUrls.has(ref)) await fetchImage(ref); }
    else {
      let data = src;
      if (/^blob:/i.test(src)) { // image fabriquée par la page : elle seule peut la lire
        const res = await chrome.scripting.executeScript({ target: { tabId }, args: [src], func: async (u) => { const b = await (await fetch(u)).blob(); return new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); }); } });
        data = res && res[0] && res[0].result;
      }
      const blob = await (await fetch(data)).blob();
      ref = 'uatu:' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
      await keepImage(ref, blob);
      imgSources.set(ref, src);
    }
  } catch (e) {
    lost = e.name === 'TimeoutError' ? 'délai dépassé' : e.message;
    if (!/^https?:/i.test(src)) { toast('Image non ajoutée : ' + lost, true); return; }
  }
  if (curNote() !== target) { toast('Image non ajoutée : tu as changé de note pendant la copie.', true); return; }
  addToNotes(`![${name}](${ref})` + (/^(https?|file):/.test(page.url || '') ? '\n  ' + pageLink(page.url, page.title) : ''));
  if (lost) toast('Image non copiée (' + lost + ') : son adresse est dans le carnet.', true);
}

function insertCode() {
  const t = $('#notes-text'), s = t.selectionStart, e = t.selectionEnd, sel = t.value.slice(s, e);
  if (!sel.includes('\n')) { wrapText('`'); return; }
  const before = s && t.value[s - 1] !== '\n' ? '\n' : '';
  replaceText(s, e, before + '```\n' + sel.replace(/\n$/, '') + '\n```\n');
}

function insertTime() {
  const t = $('#notes-text'), v = t.value, s = t.selectionStart;
  const from = v.lastIndexOf('\n', s - 1) + 1, m = /^\s*(?:[-*+]\s+(?:\[[ xX]\]\s+)?)?/.exec(v.slice(from))[0].length;
  const at = from + m, old = STAMP.exec(v.slice(at)), str = (m ? '' : '- ') + stampNow() + ' ';
  replaceText(at, at + (old ? old[0].length : 0), str, Math.max(s, at) + str.length - (old ? old[0].length : 0));
}

const NOTE_ACTIONS = { bold: () => wrapText('**'), italic: () => wrapText('*'), head: () => prefixLines('head'), list: () => prefixLines('list'), task: () => prefixLines('task'), code: insertCode, link: insertLink, page: insertPage, map: () => insertMapLink(), time: insertTime };

function onNoteKey(e) {
  const t = e.target, v = t.value, s = t.selectionStart;
  if (e.isComposing) return;
  if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey) {
    const act = { b: 'bold', i: 'italic', k: 'link' }[e.key.toLowerCase()];
    if (act) { e.preventDefault(); NOTE_ACTIONS[act](); }
    return;
  }
  const from = v.lastIndexOf('\n', s - 1) + 1;
  if (e.key === 'Enter' && !e.shiftKey && s === t.selectionEnd) {
    // Entrée continue la liste ; sur une puce vide, elle en sort.
    const m = /^(\s*(?:>\s?)*)([-*+]|\d+(?=[.)]))([.)]?\s+)(\[[ xX]\]\s+)?/.exec(v.slice(from, s));
    if (!m) return;
    e.preventDefault();
    const end = v.indexOf('\n', s) < 0 ? v.length : v.indexOf('\n', s);
    if (!v.slice(from + m[0].length, end).trim()) { replaceText(from, end, ''); return; }
    replaceText(s, s, '\n' + m[1] + (/\d/.test(m[2]) ? +m[2] + 1 : m[2]) + m[3] + (m[4] ? '[ ] ' : ''));
  } else if (e.key === 'Tab' && !e.altKey) {
    // Tab décale une ligne de liste ; ailleurs, il garde son rôle (passer au bouton suivant).
    const line = v.slice(from, (v + '\n').indexOf('\n', s));
    if (!/^\s*([-*+]|\d+[.)])\s/.test(line)) return;
    if (!e.shiftKey) { e.preventDefault(); replaceText(from, from, '    ', s + 4); }
    else {
      const n = /^ {0,4}/.exec(line)[0].length;
      e.preventDefault();
      if (n) replaceText(from, from + n, '', Math.max(from, s - n));
    }
  }
}

// ---------- Images ----------
// Les octets sont dans IndexedDB, la note n'en garde que la référence : ![nom](uatu:<id>).
// Une image du web n'est demandée que sur clic (sans cookies ni référent), puis gardée sous son URL : le site n'est contacté qu'une fois.
const IMG_MAX = 30e6;
const IMG_REF = /(!\[(?:\\.|[^\]\\])*\]\()([^)\s]+)/g;
const imgUrls = new Map(); // référence → URL blob:
let imgDb = null;

function imgStore(mode, run) {
  imgDb = imgDb || new Promise((ok, ko) => {
    const r = indexedDB.open('uatuNotesImages', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('img');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { imgDb = null; ko(r.error); };
  });
  return imgDb.then((db) => new Promise((ok, ko) => {
    const tx = db.transaction('img', mode), r = run(tx.objectStore('img'));
    tx.oncomplete = () => ok(r.result);
    tx.onerror = tx.onabort = () => ko(tx.error);
  }));
}

async function keepImage(ref, blob) {
  if (blob.size > IMG_MAX) throw new Error('image trop lourde (30 Mo au plus)');
  const data = await blob.arrayBuffer();
  await imgStore('readwrite', (s) => s.put({ type: blob.type, data }, ref));
  imgUrls.set(ref, URL.createObjectURL(blob));
}

async function fetchImage(url) {
  const res = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  if (+res.headers.get('content-length') > IMG_MAX) throw new Error('image trop lourde (30 Mo au plus)');
  const blob = await res.blob();
  if (!/^image\//.test(blob.type)) throw new Error('ce lien ne renvoie pas une image');
  await keepImage(url, blob);
}

// Image d'une note mise en forme.
function noteImage(ref, alt) {
  const box = el('span', 'note-img');
  const web = /^https?:\/\//i.test(ref);
  const show = (src) => {
    const i = el('img');
    i.src = src; i.alt = alt || ''; i.title = (alt ? alt + '\n' : '') + 'Clic : taille réelle';
    i.addEventListener('click', () => box.classList.toggle('big'));
    i.addEventListener('error', () => box.replaceChildren(el('span', 'note-img-msg', 'Image illisible : ' + (alt || ref))));
    box.replaceChildren(i);
  };
  const offer = (msg) => {
    const b = el('button', 'mini', msg ? 'Réessayer' : 'Afficher l\'image');
    b.type = 'button';
    b.title = 'Demande l\'image une seule fois à ' + new URL(ref).host + ', puis la garde sur ton Mac';
    b.addEventListener('click', async () => {
      b.disabled = true; b.textContent = 'Chargement…';
      try { await fetchImage(ref); show(imgUrls.get(ref)); } catch (e) { offer(e.name === 'TimeoutError' ? 'délai dépassé' : e.message); }
    });
    const a = el('a', '', alt || ref);
    a.href = ref; a.title = ref;
    a.addEventListener('click', (e) => { e.preventDefault(); openBeside(ref); });
    box.replaceChildren(b, ' ', a);
    if (msg) box.append(el('span', 'note-img-msg', ' ' + msg));
  };
  const fromFolder = (none) => folderImage(ref).catch(() => false).then((ok) => { if (ok) show(imgUrls.get(ref)); else none(); });
  if (/^data:image\//i.test(ref)) show(ref);
  else if (imgUrls.has(ref)) show(imgUrls.get(ref));
  else if (web && !URL.canParse(ref)) box.append(alt || ref);
  else if (web || ref.startsWith('uatu:')) {
    imgStore('readonly', (s) => s.get(ref)).catch(() => null).then((r) => {
      if (r) { imgUrls.set(ref, URL.createObjectURL(new Blob([r.data], { type: r.type }))); show(imgUrls.get(ref)); }
      else fromFolder(() => { if (web) offer(); else box.replaceChildren(el('span', 'note-img-msg', 'Image introuvable : ' + (alt || ref))); });
    });
  } else if (/^(?:\.\.?\/)*images\//.test(ref)) fromFolder(() => box.replaceChildren(alt || ref));
  else box.append(alt || ref);
  return box;
}

// Ajoute du Markdown d'image à la note n : au curseur si on l'écrit, à la fin sinon.
function insertImages(n, md) {
  const t = $('#notes-text');
  if (n === curNote() && notesWriting) {
    const s = t.selectionStart, e = t.selectionEnd;
    replaceText(s, e, (s && t.value[s - 1] !== '\n' ? '\n' : '') + md + '\n');
    return;
  }
  const text = n.text.replace(/\n*$/, '') + (n.text.trim() ? '\n\n' : '') + md + '\n';
  if (n !== curNote()) { n.text = text; touchNotes(); return; }
  t.value = text;
  onNoteInput();
  setNotesMode(false);
  $('#notes-read').scrollTop = $('#notes-read').scrollHeight;
}

async function addImages(files) {
  const n = curNote(), md = [];
  try {
    for (const f of files) {
      const ref = 'uatu:' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
      await keepImage(ref, f);
      md.push(`![${(f.name || 'image').replace(/\.\w+$/, '').replace(/[\\[\]]/g, '')}](${ref})`);
    }
  } catch (e) { notesState('Image non ajoutée : ' + ((e && e.message) || 'stockage indisponible'), true); }
  if (!md.length) return;
  insertImages(n, md.join('\n'));
  if (notesWriting && md.length === files.length) notesState('Image ajoutée : « Lire » pour la voir');
}

// Collage ou dépôt : renvoie true si une image a été prise en charge.
function takeImages(data) {
  const files = [...data.files].filter((f) => /^image\//.test(f.type));
  if (files.length) { addImages(files); return true; }
  // Image glissée depuis une page sans son fichier : on garde son adresse.
  const img = new DOMParser().parseFromString(data.getData('text/html'), 'text/html').querySelector('img[src]');
  const src = img ? img.getAttribute('src') : '';
  if (!/^https?:\/\//i.test(src)) return false;
  insertImages(curNote(), `![${(img.alt || 'image').replace(/\s+/g, ' ').replace(/[\\[\]]/g, '')}](${src.replace(/[()\s]/g, (c) => '%' + c.charCodeAt(0).toString(16))})`);
  return true;
}

function initNoteImages() {
  const pick = el('input');
  pick.type = 'file'; pick.accept = 'image/*'; pick.multiple = true;
  pick.addEventListener('change', () => { addImages([...pick.files]); pick.value = ''; });
  const b = el('button', 'ghost', 'Image');
  b.type = 'button'; b.dataset.md = 'image';
  b.title = 'Ajoute une image de ton Mac. Tu peux aussi la coller (⌘V) ou la glisser dans la note.';
  NOTE_ACTIONS.image = () => pick.click();
  $('#notes-bar').append(b);

  document.addEventListener('paste', (e) => {
    // Le carnet partage la fenêtre : on ne prend que ce qui est collé dans lui, ou nulle part ailleurs.
    if (!lay.notes || !e.clipboardData || !(e.target === document.body || $('#view-notes').contains(e.target))) return;
    // Texte copié avec des images (Word, page web) : le texte prime.
    const text = e.clipboardData.getData('text/plain').trim();
    if (text && !/^\S+:\/\/\S+$/.test(text)) return;
    if (takeImages(e.clipboardData)) e.preventDefault();
  });
  const view = $('#view-notes');
  const has = (e, type) => [...e.dataTransfer.types].includes(type);
  view.addEventListener('dragover', (e) => { if (has(e, 'Files') || has(e, 'text/html')) e.preventDefault(); });
  view.addEventListener('drop', (e) => {
    const others = [...e.dataTransfer.files].filter((f) => !/^image\//.test(f.type));
    if (takeImages(e.dataTransfer) || others.length) e.preventDefault();
    else if (e.target !== $('#notes-text')) e.preventDefault(); // un lien déposé hors du texte remplacerait le panneau
    if (others.length) importFiles(others);
  });
}

// Au démarrage : efface les images qui ne sont plus dans aucune note (sauf celles du jour, par prudence).
async function sweepImages() {
  const all = notes.items.map((n) => n.text).join('\n');
  const day = Date.now() - 864e5;
  const old = (k) => !k.startsWith('uatu:') || parseInt(k.slice(5).split('-')[0], 36) < day;
  const gone = (await imgStore('readonly', (s) => s.getAllKeys())).filter((k) => !all.includes(k) && old(k));
  if (gone.length) await imgStore('readwrite', (s) => { gone.forEach((k) => s.delete(k)); return {}; });
}

// ---------- Actions sur les notes ----------
function deleteNote() {
  saveNotes();
  const i = notes.items.indexOf(curNote());
  const [gone] = notes.items.splice(i, 1);
  const left = notes.items.filter((n) => !n.tpl);
  notes.current = (left[Math.min(i, left.length - 1)] || newNote()).id;
  folderTrash(gone);
  touchNotes(true);
  showNote();
  if (!gone.text.trim()) return;
  notesDeleted = { note: gone, i };
  $('#notes-undo').hidden = false;
  clearTimeout(notesUndoTimer);
  notesUndoTimer = setTimeout(() => { $('#notes-undo').hidden = true; notesDeleted = null; }, 15000);
  notesState(gone.tpl ? 'Modèle supprimé' : 'Note supprimée');
}

function undoDelete() {
  if (!notesDeleted) return;
  folderDead.delete(notesDeleted.note);
  notes.items.splice(notesDeleted.i, 0, notesDeleted.note);
  notes.current = notesDeleted.note.id;
  notesDeleted = null;
  $('#notes-undo').hidden = true;
  touchNotes(true);
  showNote();
}

// Fichier .md, ou .zip (note + dossiers images et cartes) quand la note contient des images gardées ici ou des cartes.
async function downloadNote() {
  const n = curNote();
  const name = (UATU_MD.title(n.text) || 'note').replace(/[\\/:*?"<>|\x00-\x1f]+/g, ' ').replace(/^[.\s]+/, '').trim() || 'note';
  const paths = new Map(), files = [];
  for (const ref of new Set([...n.text.matchAll(IMG_REF)].map((m) => m[2]))) {
    const r = await imgStore('readonly', (s) => s.get(ref)).catch(() => null);
    if (!r) continue;
    const ext = { 'image/jpeg': 'jpg', 'image/svg+xml': 'svg', 'image/x-icon': 'ico' }[r.type] || r.type.replace(/^image\/(x-)?|\W.*$/g, '') || 'png';
    paths.set(ref, 'images/' + (files.length + 1) + '.' + ext);
    files.push({ name: paths.get(ref), data: new Uint8Array(r.data) });
  }
  const text = n.text.replace(IMG_REF, (m, a, ref) => (paths.has(ref) ? a + paths.get(ref) : m));
  files.push(...await mapFilesOf(n.text));
  if (files.length) saveBlob(makeZip([{ name: name + '.md', data: new TextEncoder().encode(text) }, ...files]), name + '.zip');
  else saveBlob(new Blob([text], { type: 'text/markdown;charset=utf-8' }), name + '.md');
}

// ---------- Petit menu au-dessus d'un bouton du carnet ----------
// items : { label, hint, act, edit } ; edit ajoute un crayon à droite.
function noteMenu(anchor, items) {
  const box = $('#notes-menu');
  if (!box.hidden && box.dataset.of === anchor.id) { box.hidden = true; return; }
  box.dataset.of = anchor.id;
  box.replaceChildren(...items.map((x) => {
    if (x.text) return el('p', 'menu-text', x.text);
    const row = el('div', 'menu-row'), b = el('button', 'ghost');
    b.type = 'button';
    b.append(el('b', '', x.label));
    if (x.hint) b.append(el('span', '', x.hint));
    b.addEventListener('click', () => { box.hidden = true; x.act(); });
    row.append(b);
    if (x.edit) {
      const e = el('button', 'ghost mini', 'Modifier');
      e.type = 'button';
      e.setAttribute('aria-label', 'Modifier le modèle ' + x.label);
      e.addEventListener('click', () => { box.hidden = true; x.edit(); });
      row.append(e);
    }
    return row;
  }));
  box.hidden = false;
  const a = anchor.getBoundingClientRect(), v = $('#view-notes').getBoundingClientRect(), up = a.top - v.top > v.height / 2;
  box.style.top = up ? 'auto' : a.bottom - v.top + 4 + 'px';
  box.style.bottom = up ? v.bottom - a.top + 4 + 'px' : 'auto';
  box.style.maxHeight = Math.max(90, (up ? a.top - v.top : v.bottom - a.bottom) - 10) + 'px';
  box.style.left = up ? '12px' : 'auto';
  box.style.right = up ? 'auto' : '12px';
  box.querySelector('button').focus({ preventScroll: true });
}
function openNote(n, writing) {
  notes.current = n.id;
  touchNotes(true);
  showNote();
  if (writing) setNotesMode(true, true);
}
function newFrom(tpl) {
  const n = curNote();
  if (!tpl) { if (n.tpl || n.text.trim()) newNote(); touchNotes(true); showNote(true); return; }
  openNote(newNote(tpl.text), true);
  // Le titre est sélectionné : le premier mot tapé nomme la note.
  const m = /^#{1,6}[ \t]+(.*)$/m.exec(tpl.text);
  if (m) $('#notes-text').setSelectionRange(m.index + m[0].length - m[1].length, m.index + m[0].length);
}
function menuNew() {
  noteMenu($('#notes-new'), [
    { label: 'Note vide', act: () => newFrom() },
    ...notes.items.filter((n) => n.tpl).map((n) => ({
      label: UATU_MD.title(n.text) || 'Modèle sans titre',
      hint: [...n.text.matchAll(/^#{2,6}[ \t]+(.+)$/gm)].map((m) => m[1]).slice(0, 4).join(', '),
      act: () => newFrom(n), edit: () => openNote(n, true)
    })),
    { label: 'Nouveau modèle…', act: () => openNote(newNote('# Nouveau modèle\n\n## Preuves\n', true), true) },
    { text: 'Les « + » se rangent sous le titre « Preuves » s\'il existe, sinon à la fin.' }
  ]);
}
function menuFolder() {
  if (!folder.ok) { chooseFolder(); return; }
  noteMenu($('#notes-folder'), [
    { text: folder.path },
    { label: 'Relire le dossier', act: () => folderDo(syncFolder) },
    { label: 'Changer de dossier…', act: chooseFolder },
    { label: 'Ne plus utiliser ce dossier', hint: 'Les fichiers y restent', act: forgetFolder }
  ]);
}

// ---------- Recherche dans toutes les notes ----------
// Sans accents ni majuscules, lettre pour lettre : les positions restent celles du texte.
const foldText = (s) => [...s].map((c) => { const f = c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); return f.length === c.length ? f : c.toLowerCase().length === c.length ? c.toLowerCase() : c; }).join('');
function setNoteSearch(on) {
  $('#notes-search').hidden = !on;
  $('#notes-top').hidden = on;
  $('#notes-found').hidden = !on;
  $('#view-notes').classList.toggle('searching', on);
  if (on) { $('#notes-q').focus(); $('#notes-q').select(); searchNotes(); } else setNotesMode(notesWriting);
}
function searchNotes() {
  const q = foldText($('#notes-q').value.trim()), out = [];
  let hits = 0;
  if (q) for (const n of notes.items.filter((x) => !x.tpl)) {
    const lines = n.text.split('\n').map((l) => l.replace(IMG_REF, '$1…')).map((l) => [l, foldText(l)]).filter(([, f]) => f.includes(q));
    if (!lines.length) continue;
    hits += lines.length;
    const box = el('div', 'found-note');
    box.append(el('strong', '', UATU_MD.title(n.text) || 'Nouvelle note'));
    for (const [l, f] of lines.slice(0, 8)) {
      const b = el('button', 'ghost');
      b.type = 'button';
      const i = f.indexOf(q), from = Math.max(0, i - 40);
      const show = (s) => s.replace(/^\s*(?:#{1,6}\s+|[-*+]\s+(?:\[[ xX]\]\s+)?)?(?:\[\d{4}-\d{2}-\d{2} \d{2}:\d{2}\]\s?)?/, '');
      b.append(from ? '…' + l.slice(from, i) : show(l.slice(0, i)), el('mark', '', l.slice(i, i + q.length)), l.slice(i + q.length, i + q.length + 120));
      b.addEventListener('click', () => { setNoteSearch(false); openNote(n); showFound(q, f); });
      box.append(b);
    }
    if (lines.length > 8) box.append(el('p', 'menu-text', 'et ' + (lines.length - 8) + ' autres lignes'));
    out.push(box);
  }
  $('#notes-found').replaceChildren(...(out.length ? out : [el('p', 'md-empty', q ? 'Rien dans tes notes.' : 'Cherche un mot, un pseudo, une coordonnée…')]));
  $('#notes-hits').textContent = q && hits ? String(hits) : '';
}
// Amène à l'écran la ligne trouvée, dans la note mise en forme.
function showFound(q, line) {
  const parts = [...$('#notes-read').querySelectorAll('li, p, h1, h2, h3, h4, h5, h6, td, pre')].filter((e) => foldText(e.textContent).includes(q) && ![...e.children].some((c) => /^(UL|OL|LI|P)$/.test(c.nodeName) && foldText(c.textContent).includes(q)));
  const words = line.replace(/[^\p{L}\d]+/gu, ' ').trim();
  const e = parts.find((x) => { const w = foldText(x.textContent).replace(/[^\p{L}\d]+/gu, ' ').trim(); return w && words.includes(w); }) || parts[0];
  if (!e) return;
  e.scrollIntoView({ block: 'center' });
  e.classList.add('found');
  setTimeout(() => e.classList.remove('found'), 1800);
}

// Appelé quand le carnet s'ouvre.
function notesShown() { if (notesWriting) $('#notes-text').focus({ preventScroll: true }); }

async function initNotes() {
  const valid = (x) => x && Array.isArray(x.items) && x.items.every((n) => n && typeof n.text === 'string' && n.id);
  let a = null, b = null;
  try { a = JSON.parse(localStorage.getItem(NOTES_KEY)); } catch (e) { /* illisible */ }
  try { b = (await chrome.storage.local.get(NOTES_KEY))[NOTES_KEY]; } catch (e) { /* storage indisponible */ }
  const best = [a, b].filter(valid).sort((x, y) => (y.t || 0) - (x.t || 0))[0];
  if (best) Object.assign(notes, best);
  if (!notes.tpl) { // premier lancement avec les modèles
    notes.tpl = 1;
    const cur = notes.current;
    if (!notes.items.length) newNote();
    const keep = cur || notes.current;
    newNote(NOTE_TEMPLATE, true);
    notes.items.push(notes.items.shift());
    notes.current = keep;
  }
  paintTimes();
  showNote();
  initNoteImages();
  savedState();
  initFolder().then(() => { if (best) return sweepImages(); }).catch(() => { /* sans gravité : nouvel essai au prochain démarrage */ });

  const text = $('#notes-text');
  text.disabled = false;
  text.addEventListener('input', onNoteInput);
  text.addEventListener('keydown', onNoteKey);
  $('#notes-read').addEventListener('dblclick', (e) => { if (!e.target.closest('a, input, button')) setNotesMode(true, true); });
  $('#notes-write').addEventListener('click', () => setNotesMode(true, true));
  $('#notes-view').addEventListener('click', () => setNotesMode(false, true));
  $('#notes-pick').addEventListener('change', (e) => { notes.current = e.target.value; touchNotes(true); showNote(); });
  $('#notes-new').addEventListener('click', menuNew);
  $('#notes-folder').addEventListener('click', menuFolder);
  $('#notes-times').addEventListener('click', () => { notes.times = notes.times === false; paintTimes(); touchNotes(true); });
  $('#notes-find').addEventListener('click', () => setNoteSearch(true));
  $('#notes-find-close').addEventListener('click', () => setNoteSearch(false));
  $('#notes-q').addEventListener('input', searchNotes);
  document.addEventListener('pointerdown', (e) => { const m = $('#notes-menu'); if (!m.hidden && !m.contains(e.target) && !e.target.closest('#' + m.dataset.of)) m.hidden = true; });
  $('#notes-del').addEventListener('click', deleteNote);
  $('#notes-undo').addEventListener('click', undoDelete);
  $('#notes-md').addEventListener('click', downloadNote);
  $('#notes-copy').addEventListener('click', () => navigator.clipboard.writeText(curNote().text).then(() => notesState('Note copiée'), () => notesState('Copie refusée par Safari', true)));
  for (const b of document.querySelectorAll('#notes-bar button')) {
    b.addEventListener('mousedown', (e) => e.preventDefault()); // garde la sélection du texte
    b.addEventListener('click', () => NOTE_ACTIONS[b.dataset.md]());
  }
  // ⌘E : passer de l'écriture à la note mise en forme (comme Obsidian) ; Échap : relire.
  $('#view-notes').addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'e') { e.preventDefault(); setNotesMode(!notesWriting, true); }
    else if (e.key === 'Escape' && !$('#notes-menu').hidden) { e.stopPropagation(); $('#notes-menu').hidden = true; }
    else if (e.key === 'Escape' && !$('#notes-search').hidden) { e.stopPropagation(); setNoteSearch(false); }
    else if (e.key === 'Escape') { e.stopPropagation(); if (notesWriting) setNotesMode(false, true); }
  });
  window.addEventListener('pagehide', saveNotes);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveNotes(); });
}