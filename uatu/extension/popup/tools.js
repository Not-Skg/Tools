// Uatu — onglet Outils : une seule barre, qui reconnaît ce qu'on y colle. Le choix « Lu comme » se corrige d'un clic.
// Lieu → site/geo.html (fiche) et la carte ; Pseudo → site/user.html ; Code → site/decode.html ; Mail / tél. → ici même.
/* global $, el, lay, layout, saveLayout, flash, toast, openBeside, openMap, showView, probeReset, UATU_MEASURE, UATU_DECODE, UATU_PIVOTS, UATU_ENT */
const READINGS = ['geo', 'user', 'decode', 'mail'];
const TOOL_PAGES = { geo: 'site/geo.html', user: 'site/user.html', decode: 'site/decode.html' };
let currentTool = ''; // lecture affichée ; '' : accueil de l'onglet
const reading = () => currentTool;

const MAIL = /^[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}$/i;
const PHONE = /^(?:\+|00)\d[\d\s().-]{6,18}\d$|^0[1-9](?:[\s.-]?\d{2}){4}$/;
const PROFILE = /^https?:\/\/(?:www\.|m\.|mobile\.)?(?:x|twitter|instagram|facebook|tiktok|github|reddit|linkedin|snapchat|threads|pinterest|twitch|t|vk|soundcloud|medium)\.(?:com|net|me|tv)\/[^?#]+/i;

// Devine ce qui est collé. En cas de doute (geohash ou pseudo ?), un mot simple est un pseudo : l'autre lecture reste à un clic.
function guess(text) {
  const t = String(text || '').trim();
  if (!t) return '';
  if (MAIL.test(t.replace(/^mailto:/i, '')) || PHONE.test(t)) return 'mail';
  const places = UATU_MEASURE.read(t).filter((r) => r.lat != null || r.w3w);
  const firm = places.filter((r) => !/geohash|maidenhead/i.test(r.kind));
  if (firm.length) return 'geo';
  if (PROFILE.test(t)) return 'user';
  // Geohash : long, sans voyelle interdite (a, i, l, o) et avec plusieurs chiffres ; sinon c'est plutôt un pseudo.
  if (places.length && /^[0-9b-hjkmnp-z]{7,12}$/.test(t) && (t.match(/\d/g) || []).length >= 2) return 'geo';
  if (UATU_ENT.findAll(t, { strict: false }).length) return 'decode';
  if (UATU_DECODE.analyze(t).some((r) => r.name !== 'ROT13' && r.name !== 'À l\'envers' && !/défangé/.test(r.name))) return 'decode';
  if (t.split(/[\n,;]+/).every((x) => /^\s*@?[\p{L}\d._-]{2,40}\s*$/u.test(x))) return 'user';
  return 'decode';
}

function paintReading(r) {
  for (const b of document.querySelectorAll('#read-as button')) b.setAttribute('aria-pressed', String(b.dataset.tool === r));
  $('#read-as').hidden = !r;
}

// Affiche une lecture sans changer d'onglet ; '' revient à l'accueil.
function showTool(tool) {
  currentTool = READINGS.includes(tool) ? tool : '';
  for (const f of document.querySelectorAll('#view-tools .tool-frame')) f.hidden = f.dataset.tool !== currentTool;
  $('#mail-out').hidden = currentTool !== 'mail';
  $('#tool-home').hidden = !!currentTool;
  paintReading(currentTool || guess($('#one').value));
  layout();
}

function setBar(q) {
  const t = $('#one');
  if (t.value !== q) t.value = q;
  sizeBar();
}
function sizeBar() {
  const t = $('#one');
  $('#one-clear').hidden = !t.value && !currentTool;
  t.style.height = 'auto';
  if (t.scrollHeight) t.style.height = Math.min(130, t.scrollHeight + 2) + 'px';
}

// Point d'entrée commun : barre, clic droit, boutons des fiches.
function loadTool(tool, q) {
  q = String(q || '');
  if (tool === 'mail') renderMail(q.trim().replace(/^mailto:/i, ''));
  else {
    if (tool === 'geo') probeReset();
    $('#' + tool + '-frame').src = chrome.runtime.getURL(TOOL_PAGES[tool]) + '?embed=1' + (q ? '&q=' + encodeURIComponent(q) : '');
  }
  setBar(q);
  if (q) addHistory(tool, q);
  showTool(tool);
}

function runBar(tool) {
  const q = $('#one').value.trim();
  if (!q) { showTool(tool || ''); if (tool) $('#one').focus(); return; }
  const t = tool || guess(q);
  if (t === 'geo') openMap();
  loadTool(t, q);
}

// ---------- Mail ou téléphone ----------
function renderMail(v) {
  const P = UATU_PIVOTS, phone = !v.includes('@');
  const out = $('#mail-out');
  if (!MAIL.test(v) && !PHONE.test(v)) { out.replaceChildren(el('p', 'sec-empty', 'Ce texte ne ressemble ni à un mail ni à un numéro de téléphone.')); return; }
  const btn = (label, title, fn, cls) => { const b = el('button', cls || '', label); b.type = 'button'; b.title = title || ''; b.addEventListener('click', fn); return b; };
  const copy = (text, what) => navigator.clipboard.writeText(text).then(() => toast(what), () => toast('Copie refusée par Safari.', true));
  const value = P.copyValue(phone ? 'phones' : 'emails', v);
  const links = el('div', 'vid-actions');
  for (const p of phone ? P.PHONE : P.EMAIL) links.append(btn(p.name, p.title, () => { if (p.copy) copy(value, 'Copié : colle-le sur ' + p.name + '.'); openBeside(p.url(v)); }));
  if (!phone) links.append(btn('Pseudo', 'Chercher le début de l\'adresse comme pseudo', () => { $('#one').value = v.split('@')[0]; runBar('user'); }));
  const card = el('div', 'card mail-card');
  const head = el('div', 'name-row');
  head.append(el('span', 'chip accent', phone ? 'téléphone' : 'mail'), el('code', 'name', v), UATU_KEEP.button(phone ? 'Téléphone' : 'Mail', v), btn('Copier', '', () => copy(value, 'Copié.'), 'ghost mini'));
  card.append(head, links);
  for (const c of P.commandsFor(phone ? 'phones' : 'emails', v)) {
    const row = el('div', 'mail-cmd');
    row.append(el('code', '', c.cmd), btn('Copier', P.cmdTitle(c), () => copy(c.cmd, 'Commande copiée : colle-la dans le Terminal.'), 'ghost mini'), el('span', 'muted small', c.what));
    card.append(row);
  }
  out.replaceChildren(card);
}

// ---------- Récents ----------
// Gardés en mémoire dans la fenêtre seulement : ils disparaissent quand on ferme Uatu (choix de skg).
const recents = [];
const TOOL_NAMES = { geo: 'Lieu', user: 'Pseudo', decode: 'Code', mail: 'Mail / tél.' };
function addHistory(tool, q) {
  q = String(q || '').trim();
  if (!q) return;
  const i = recents.findIndex((x) => x.q === q);
  if (i >= 0) recents[i].tool = tool; // une recherche relancée garde sa place
  else { recents.unshift({ q, tool }); recents.length = Math.min(recents.length, 20); }
  paintRecents(q);
}
function paintRecents(current) {
  $('#recents').hidden = !recents.length;
  $('#recent-items').replaceChildren(...recents.map((x) => {
    const b = el('button', x.q === current ? 'current' : '', x.q.replace(/\s+/g, ' '));
    b.type = 'button';
    b.title = TOOL_NAMES[x.tool] + ' : ' + x.q;
    b.addEventListener('click', () => { $('#one').value = x.q; runBar(x.tool); });
    return b;
  }));
}

function initTools() {
  const t = $('#one');
  t.addEventListener('input', () => { sizeBar(); paintReading(guess(t.value)); });
  t.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); runBar(); }
    else if (e.key === 'Escape') { e.stopPropagation(); clearBar(); }
  });
  $('#one-go').addEventListener('click', () => runBar());
  $('#one-clear').addEventListener('click', () => { clearBar(); t.focus(); });
  for (const b of document.querySelectorAll('#read-as button')) b.addEventListener('click', () => runBar(b.dataset.tool));
  $('#recent-clear').addEventListener('click', () => { recents.length = 0; paintRecents(); });
  const HINT = { decode: 'Colle un texte chiffré ou encodé : base64, morse, nombres, timestamp…', user: 'Tape un pseudo, @pseudo ou un lien de profil', geo: 'Colle des coordonnées, ///trois.mots.ici, un plus code, un geohash…' };
  for (const b of document.querySelectorAll('#tool-home [data-hint]')) b.addEventListener('click', () => { t.placeholder = HINT[b.dataset.hint]; t.focus(); });
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || !e.data || e.data.type !== 'uatu-tool:searched') return;
    const f = [...document.querySelectorAll('.tool-frame')].find((x) => x.contentWindow === e.source);
    if (!f) return;
    // La page relance parfois sa propre recherche (« Continuer », « Localiser l'arrivée ») : la barre suit.
    if (f.dataset.tool === currentTool) setBar(String(e.data.q));
    addHistory(f.dataset.tool, e.data.q);
  });
}
function clearBar() { $('#one').value = ''; showTool(''); sizeBar(); }
