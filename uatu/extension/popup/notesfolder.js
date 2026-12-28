// Uatu — dossier du carnet : chaque note est un fichier .md du dossier choisi, relu à l'ouverture d'Uatu.
// Safari ne donne pas accès aux fichiers : tout passe par la partie Mac d'Uatu (native/SafariWebExtensionHandler.swift).
// Une note liée porte : file (nom dans le dossier), ft (date du fichier), fh (empreinte du texte du fichier), auto (le nom suit le titre).
// Le dossier fait foi : un fichier modifié, ajouté ou retiré ailleurs (Obsidian, Finder…) se retrouve ici. En cas de doute, on garde les deux textes.
/* global notes, curNote, showNote, storeNotes, notesState, refreshPicker, paintKeeps, reloadNoteText, toast, imgStore, keepImage, IMG_REF, UATU_MD, NOTE_TEMPLATE, syncMaps, unfileMaps */
const TPL_DIR = 'Modèles/';
const folder = { path: '', lost: false, ok: false, images: [], queue: Promise.resolve(), last: 0, waiting: 0 };
const nfc = (s) => String(s).normalize('NFC');
const folderName = () => folder.path.split('/').filter(Boolean).pop() || folder.path;

function noteHash(s) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

async function nativeCall(msg) {
  const rt = (globalThis.browser && browser.runtime) || chrome.runtime;
  const fail = (code, detail) => Object.assign(new Error(detail || code), { code });
  if (!rt.sendNativeMessage) throw fail('natif');
  let timer;
  const late = new Promise((_, ko) => { timer = setTimeout(() => ko(fail('delai', 'pas de réponse')), 20000); });
  let r;
  try { r = await Promise.race([rt.sendNativeMessage('com.skg.Uatu', msg), late]); }
  catch (e) { throw e.code ? e : fail('natif', e.message); }
  finally { clearTimeout(timer); }
  if (!r || r.ok !== true) throw fail((r && r.erreur) || 'natif', r && r.detail);
  return r;
}
// Une opération à la fois, dans l'ordre demandé.
function folderDo(job) {
  const run = folder.queue.then(job);
  folder.queue = run.catch(folderError);
  return folder.queue;
}
function folderError(e) {
  if (e.code === 'perdu' || e.code === 'dossier') { folder.ok = false; folder.lost = true; }
  paintFolder();
  notesState(folder.lost ? 'Dossier inaccessible : notes gardées ici' : 'Dossier : ' + e.message, true);
}

// ---------- Images ----------
const IMG_EXT = { 'image/jpeg': 'jpg', 'image/svg+xml': 'svg', 'image/x-icon': 'ico', 'image/vnd.microsoft.icon': 'ico' };
const IMG_TYPE = { jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml', ico: 'image/x-icon', tif: 'image/tiff' };
const IMG_OK = /^(png|jpe?g|gif|webp|svg|avif|heic|heif|bmp|tiff?|ico)$/;
function imageExt(type) {
  const x = IMG_EXT[type] || String(type).replace(/^image\/(x-)?|\W.*$/g, '');
  return IMG_OK.test(x) ? x : 'png';
}
const imageStem = (ref) => (ref.startsWith('uatu:') ? ref.slice(5) : 'web-' + noteHash(ref));
const imageFile = (ref) => { const s = imageStem(ref) + '.'; return folder.images.find((n) => n.startsWith(s)); };

async function putImage(ref) {
  const known = imageFile(ref);
  if (known) return known;
  const r = await imgStore('readonly', (s) => s.get(ref)).catch(() => null);
  if (!r) return '';
  const name = imageStem(ref) + '.' + imageExt(r.type), bytes = new Uint8Array(r.data), step = 900000;
  for (let at = 0; at < bytes.length || !at; at += step) {
    let bin = '';
    const part = bytes.subarray(at, at + step);
    for (let i = 0; i < part.length; i += 8192) bin += String.fromCharCode(...part.subarray(i, i + 8192));
    await nativeCall({ cmd: 'ecrire-image', nom: 'images/' + name, donnees: btoa(bin), de: at, fin: at + step >= bytes.length });
  }
  folder.images.push(name);
  return name;
}
// Image absente du stockage de Safari : relue dans le dossier. ref : uatu:…, adresse web, ou chemin « images/… » d'un fichier du dossier.
async function folderImage(ref) {
  await folder.queue;
  if (!folder.ok) return false;
  const local = /^(?:\.\.?\/)*images\/([^/]+)$/.exec(ref);
  let name = '';
  if (local) { try { name = decodeURIComponent(local[1]); } catch (e) { name = local[1]; } name = folder.images.find((n) => nfc(n) === nfc(name)); }
  else name = imageFile(ref);
  if (!name) return false;
  const parts = [];
  for (let at = 0, total = 1; at < total;) {
    const r = await nativeCall({ cmd: 'lire-image', nom: 'images/' + name, de: at });
    const part = Uint8Array.from(atob(r.donnees), (c) => c.charCodeAt(0));
    if (!part.length) break;
    parts.push(part); at += part.length; total = r.total;
  }
  const ext = name.split('.').pop().toLowerCase();
  await keepImage(ref, new Blob(parts, { type: IMG_TYPE[ext] || 'image/' + ext }));
  return true;
}

// ---------- Texte de la note ↔ texte du fichier ----------
// Dans le fichier, les images sont des chemins ordinaires (images/x.png) : il se lit dans n'importe quelle app Markdown.
async function fileText(n) {
  const src = n.text, names = new Map();
  for (const ref of new Set([...src.matchAll(IMG_REF)].map((m) => m[2]))) {
    if (!ref.startsWith('uatu:') && !/^https?:/i.test(ref)) continue;
    const name = await putImage(ref);
    if (name && ref.startsWith('uatu:')) names.set(ref, (n.tpl ? '../' : '') + 'images/' + name);
  }
  return src.replace(IMG_REF, (m, a, ref) => (names.has(ref) ? a + names.get(ref) : m));
}
const noteText = (raw) => raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(IMG_REF, (m, a, ref) => {
  const x = /^(?:\.\.\/)?images\/([a-z0-9]+-[a-z0-9]{1,6})\.\w+$/.exec(ref);
  return x && !x[1].startsWith('web-') ? a + 'uatu:' + x[1] : m;
});

const baseName = (n) => (UATU_MD.title(n.text) || 'Nouvelle note').replace(/[\\/:*?"<>|#^[\]\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 80).trim() || 'Note';
const pathOf = (n, i) => (n.tpl ? TPL_DIR : '') + nfc(baseName(n)) + (i > 1 ? ' ' + i : '') + '.md';
const followsTitle = (n, file) => {
  const stem = file.slice(0, -3), base = pathOf(n, 1).slice(0, -3);
  return stem === base || (stem.startsWith(base + ' ') && /^\d+$/.test(stem.slice(base.length + 1)));
};

// Écrit la note si elle diffère de son fichier ; le fichier prend le titre de la note.
async function pushNote(n) {
  if (!n.file && !n.text.trim()) return;
  const text = await fileText(n), h = noteHash(text);
  const taken = (p) => notes.items.some((o) => o !== n && o.file && o.file.toLowerCase() === p.toLowerCase());
  if (!n.file) {
    for (let i = 1; i < 200; i++) {
      const p = pathOf(n, i);
      if (taken(p)) continue;
      try {
        const r = await nativeCall({ cmd: 'ecrire', nom: p, texte: text, si: 0 });
        Object.assign(n, { file: p, ft: r.t, fh: h, auto: true });
        return;
      } catch (e) { if (e.code !== 'change') throw e; } // un fichier de ce nom existe déjà : nom suivant
    }
    throw new Error('aucun nom libre pour « ' + baseName(n) + ' »');
  }
  if (h !== n.fh) {
    const r = await nativeCall({ cmd: 'ecrire', nom: n.file, texte: text, si: n.ft });
    n.ft = r.t; n.fh = h;
  }
  if (n.auto && !followsTitle(n, n.file)) {
    for (let i = 1; i < 200; i++) {
      const p = pathOf(n, i);
      if (taken(p)) continue;
      try { const r = await nativeCall({ cmd: 'renommer', nom: n.file, vers: p, si: n.ft }); n.file = p; n.ft = r.t; return; }
      catch (e) { if (e.code !== 'existe') throw e; }
    }
  }
}

async function readFile(name) {
  const r = await nativeCall({ cmd: 'lire', nom: name });
  return { text: noteText(r.texte), ft: r.t, fh: noteHash(r.texte) };
}

// Met le carnet et le dossier d'accord, dans les deux sens.
async function syncFolder() {
  if (!folder.ok) return;
  const l = await nativeCall({ cmd: 'lister' });
  folder.path = l.chemin; folder.images = l.images; folder.last = Date.now();
  const files = new Map(l.notes.map((f) => [nfc(f.nom), f]));
  const dirty = async (n) => noteHash(await fileText(n)) !== n.fh;
  const skipped = [], removed = [];
  let news = 0;

  // Modèle fourni par Uatu, jamais modifié : inutile si le dossier a déjà les siens.
  if ([...files.keys()].some((f) => f.startsWith(TPL_DIR))) notes.items = notes.items.filter((n) => !(n.tpl && !n.file && n.text === NOTE_TEMPLATE && n.id !== notes.current));

  for (const [name, f] of files) {
    if ([...folderDead].some((x) => x.file === name)) continue; // supprimée ici, bientôt à la Corbeille
    const n = notes.items.find((x) => x.file === name);
    if (n && f.t === n.ft) continue;
    let d;
    try { d = await readFile(name); } catch (e) { if (e.code === 'perdu') throw e; skipped.push(name); continue; }
    if (n) {
      if (d.fh === n.fh) { n.ft = d.ft; continue; }
      if (!(await dirty(n))) { Object.assign(n, d, { t: Date.now() }); reloadNoteText(n); continue; }
      // Modifiée des deux côtés : la version d'Uatu devient une note à part, à côté de celle du dossier.
      Object.assign(n, { file: '', ft: 0, fh: '', auto: true });
      toast('« ' + baseName(n) + ' » a changé des deux côtés : les deux versions sont gardées.', true);
    } else {
      const tpl = name.startsWith(TPL_DIR);
      // Fichier renommé dans le Finder, ou note déjà présente ici : on les relie au lieu de créer un double.
      let twin = notes.items.find((x) => x.file && !files.has(x.file) && x.fh === d.fh && !!x.tpl === tpl);
      if (!twin) for (const x of notes.items) if (!x.file && !!x.tpl === tpl && x.text.trim() && noteHash(await fileText(x)) === d.fh) { twin = x; break; }
      if (twin) { Object.assign(twin, { file: name, ft: d.ft, fh: d.fh, auto: followsTitle(twin, name) }); continue; }
    }
    const fresh = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t: d.ft, ...d, file: name };
    if (name.startsWith(TPL_DIR)) fresh.tpl = true;
    fresh.auto = followsTitle(fresh, name);
    notes.items.push(fresh); news++;
  }
  // Fichier disparu : la note le suit, sauf si elle a changé ici ou si le dossier entier paraît vide.
  for (const n of notes.items.filter((x) => x.file && !files.has(x.file))) {
    if (!l.notes.length || await dirty(n)) Object.assign(n, { file: '', ft: 0, fh: '', auto: true });
    else { removed.push(n); notes.items.splice(notes.items.indexOf(n), 1); }
  }
  // Note vide créée par défaut avant la relecture : on montre plutôt la dernière note du dossier.
  const cur = curNote();
  if (news && cur && !cur.tpl && !cur.file && !cur.text.trim()) notes.items.splice(notes.items.indexOf(cur), 1);
  if (news) notes.items.sort((a, b) => (b.t || 0) - (a.t || 0));
  if (!curNote()) showNote(); else refreshPicker();
  for (const n of [...notes.items]) await pushNote(n);
  storeNotes();
  await syncMaps(l.cartes);
  paintKeeps(); paintFolder(); savedState();
  if (removed.length) toast(removed.length > 1 ? removed.length + ' notes retirées : leurs fichiers ne sont plus dans le dossier.' : 'Note retirée : son fichier n\'est plus dans le dossier.', false, 'Remettre', () => {
    for (const n of removed) notes.items.push(Object.assign(n, { file: '', ft: 0, fh: '', auto: true }));
    refreshPicker(); folderDo(syncFolder);
  });
  if (skipped.length) toast('Non lus dans le dossier : ' + skipped.slice(0, 3).join(', ') + (skipped.length > 3 ? '…' : ''), true);
  return { news, total: files.size };
}

// Après chaque enregistrement.
let pushTimer = 0;
function folderPush(now) {
  if (!folder.ok) return;
  clearTimeout(pushTimer);
  const go = () => folderDo(async () => {
    if (!folder.ok) return;
    try { for (const n of [...notes.items]) await pushNote(n); storeNotes(); savedState(); }
    catch (e) { if (e.code !== 'change' && !/^fichier$/.test(e.code)) throw e; await syncFolder(); } // changé ailleurs entre-temps
  });
  if (now) go(); else pushTimer = setTimeout(go, 700);
}
// La note supprimée va dans la Corbeille du Mac. L'annulation réécrit un fichier.
// Le fichier est lu au moment de l'opération : une écriture en cours a pu changer sa date ou son nom. D'ici là, une relecture du dossier l'ignore.
const folderDead = new Set();
function folderTrash(n) {
  if (!n.file) return;
  if (!folder.ok) { Object.assign(n, { file: '', ft: 0, fh: '', auto: true }); return; }
  folderDead.add(n);
  folderDo(async () => {
    if (!folderDead.has(n)) return; // annulé entre-temps
    const { file, ft } = n;
    try { await nativeCall({ cmd: 'corbeille', nom: file, si: ft }); }
    catch (e) {
      if (e.code !== 'change') throw e;
      toast('Ce fichier a changé dans le dossier : il y reste.', true);
    } finally {
      folderDead.delete(n);
      Object.assign(n, { file: '', ft: 0, fh: '', auto: true });
      if (notes.items.includes(n)) folderPush(); // remise pendant l'opération : son fichier est réécrit
    }
  });
}

// ---------- Choix du dossier ----------
async function chooseFolder() {
  const turn = ++folder.waiting;
  try {
    await nativeCall({ cmd: 'choisir' });
    notesState('Choisis le dossier dans la fenêtre d\'Uatu…');
    for (const end = Date.now() + 6e5; Date.now() < end;) {
      await new Promise((ok) => setTimeout(ok, 600));
      if (turn !== folder.waiting) return; // nouvelle demande entre-temps
      const r = await nativeCall({ cmd: 'choix' });
      if (r.attente) continue;
      if (r.annule) { savedState(); return; }
      await folderDo(async () => {
        if (notes.folder !== r.dossier) { for (const n of notes.items) Object.assign(n, { file: '', ft: 0, fh: '', auto: true }); unfileMaps(); }
        Object.assign(folder, { path: r.dossier, ok: true, lost: false });
        notes.folder = r.dossier;
        const s = await syncFolder();
        toast(s.news ? s.news + (s.news > 1 ? ' notes relues' : ' note relue') + ' depuis « ' + folderName() + ' ».' : 'Tes notes sont dans « ' + folderName() + ' ».');
      });
      return;
    }
    savedState();
  } catch (e) {
    if (e.code === 'natif') toast('Le choix du dossier demande l\'app Uatu à jour : relance ./scripts/install.sh.', true);
    else toast('Dossier non choisi : ' + e.message, true);
    savedState();
  }
}
async function forgetFolder() {
  await folderDo(async () => {
    await nativeCall({ cmd: 'oublier' });
    Object.assign(folder, { path: '', ok: false, lost: false });
    notes.folder = '';
    for (const n of notes.items) Object.assign(n, { file: '', ft: 0, fh: '', auto: true });
    unfileMaps(); storeNotes(); paintFolder(); savedState();
  });
  toast('Dossier oublié. Les fichiers y restent, et tes notes restent dans Uatu.');
}

function paintFolder() {
  const b = document.querySelector('#notes-folder');
  b.classList.toggle('on', folder.ok); b.classList.toggle('lost', folder.lost);
  b.title = folder.ok ? 'Dossier du carnet : ' + folder.path : folder.lost ? 'Dossier inaccessible : clique pour le choisir à nouveau' : 'Choisir le dossier où enregistrer tes notes';
  b.setAttribute('aria-label', b.title);
}
const savedState = () => { if (!folder.lost) notesState(folder.ok ? 'Dans ' + folderName() : 'Enregistré'); };

async function initFolder() {
  paintFolder();
  await folderDo(async () => {
    let r;
    try { r = await nativeCall({ cmd: 'etat' }); } catch (e) { if (notes.folder) throw e; return; } // extension temporaire, ou app pas à jour
    if (r.dossier) {
      Object.assign(folder, { path: r.dossier, ok: true });
      notes.folder = r.dossier;
      await syncFolder();
    } else if (r.perdu) {
      Object.assign(folder, { path: r.ancien || '', lost: true });
      paintFolder();
      notesState('Dossier inaccessible : notes gardées ici', true);
      toast('Uatu n\'a plus accès au dossier de ton carnet.', true, 'Choisir à nouveau', chooseFolder);
    }
  });
  // Retour sur la fenêtre : un fichier a pu changer dans une autre app.
  window.addEventListener('focus', () => { if (folder.ok && Date.now() - folder.last > 4000) { folder.last = Date.now(); folderDo(syncFolder); } });
}
