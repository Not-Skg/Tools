// Uatu — service worker (MV3). Menus contextuels « image ».
importScripts('lib/engines.js');
// Volet « analyse de site » (autre partie du projet), facultatif tant qu'il n'existe pas.
try { importScripts('site/background-site.js'); } catch (e) { /* pas encore présent */ }

const MENU = [
  { id: 'img-meta',   title: 'Exiftool' },
  { id: 'img-qr',     title: 'Lire un QR code' },
  { id: 'img-lens',   title: 'RIS GG Lens' },
  { id: 'img-yandex', title: 'RIS Yandex' },
  { id: 'img-bing',   title: 'RIS Bing' },
  { id: 'img-tineye', title: 'RIS TinEye' },
  { id: 'img-all',    title: 'RIS ALL' },
  { id: 'img-note',   title: 'Ajouter au carnet' }
];

chrome.runtime.onInstalled.addListener(() => {
  // On recrée nos menus (ids « img-* ») sans toucher à ceux du volet site.
  chrome.contextMenus.remove('img-root', () => void chrome.runtime.lastError);
  chrome.contextMenus.create({ id: 'img-root', title: 'Uatu', contexts: ['image'] }, () => void chrome.runtime.lastError);
  for (const m of MENU) {
    chrome.contextMenus.create({ id: m.id, parentId: 'img-root', title: m.title, contexts: ['image'] }, () => void chrome.runtime.lastError);
  }
  chrome.contextMenus.create({ id: 'note-text', title: 'Uatu : ajouter au carnet', contexts: ['selection'] }, () => void chrome.runtime.lastError);
});

function openTabs(urls, opener) {
  let index = opener && typeof opener.index === 'number' ? opener.index + 1 : undefined;
  for (const url of urls) {
    const props = { url, active: false };
    if (index !== undefined) { props.index = index++; }
    if (opener && opener.windowId !== undefined) props.windowId = opener.windowId;
    chrome.tabs.create(props);
  }
}

// ---------- Panneau : fenêtre à part, collée à droite de la fenêtre Safari ----------
const PANEL_URL = chrome.runtime.getURL('popup/popup.html');
const PANEL_WIDTH = 440;

async function findPanelWindow() {
  const tabs = await chrome.tabs.query({});
  const t = tabs.find((x) => (x.url || '').startsWith(PANEL_URL));
  return t ? t.windowId : null;
}

async function openPanel(fromTab) {
  const existing = await findPanelWindow();
  if (existing !== null) {
    chrome.windows.update(existing, { focused: true });
    return;
  }
  let win = null;
  try { win = fromTab ? await chrome.windows.get(fromTab.windowId) : await chrome.windows.getLastFocused(); } catch (e) { /* inconnue */ }
  const props = { url: PANEL_URL + '?panel=1', type: 'popup', width: PANEL_WIDTH, focused: true };
  if (win && typeof win.left === 'number' && typeof win.width === 'number') {
    props.left = Math.max(0, win.left + win.width - PANEL_WIDTH);
    props.top = win.top;
    props.height = win.height;
  }
  // Repli progressif si Safari refuse le type ou la position.
  const attempts = [props, { url: props.url, type: 'popup', width: PANEL_WIDTH }, { url: props.url }];
  for (const a of attempts) {
    try { await chrome.windows.create(a); return; } catch (e) { /* essai suivant */ }
  }
}

// Demande d'affichage au panneau (même contrat que site/background-site.js, qui appelle celle-ci).
// Le panneau accuse réception du message ({ ok: true }). La clé storage.local ne sert qu'au panneau qui se charge.
// storage.local peut échouer dans Safari (« Disk I/O error ») : on n'en dépend plus, on réessaie le message
// pendant 2,5 s, puis repli (onglet) si personne n'a répondu.
async function showInPanel(req, tab, fallback) {
  const full = { ...req, ts: Date.now() };
  const KEY = 'uatu-panel-request';
  let stored = false;
  try { await chrome.storage.local.set({ [KEY]: full }); stored = true; } catch (e) { /* storage indisponible */ }
  try { await openPanel(tab); } catch (e) { /* repli plus bas */ }
  const deadline = Date.now() + 2500;
  while (Date.now() < deadline) {
    try {
      const r = await chrome.runtime.sendMessage({ type: 'uatu:panel-show', ...full });
      if (r && r.ok) return;
    } catch (e) { /* panneau en cours de chargement */ }
    await new Promise((res) => setTimeout(res, 300));
  }
  if (stored) {
    try {
      const o = await chrome.storage.local.get(KEY);
      if (!(o[KEY] && o[KEY].ts === full.ts)) return; // le panneau l'a lue au chargement
      await chrome.storage.local.remove(KEY);
    } catch (e) { /* on se replie */ }
  }
  if (fallback) fallback();
}
self.showInPanel = showInPanel;

chrome.action.onClicked.addListener((tab) => { openPanel(tab); });

function viewerUrl(src, tabId, qr) {
  const q = new URLSearchParams({ src });
  if (qr) q.set('qr', '1');
  if (tabId !== undefined && tabId >= 0) q.set('tab', String(tabId));
  return chrome.runtime.getURL('viewer/viewer.html') + '?' + q.toString();
}

function reverseUrls(src, which) {
  return UATU_ENGINES.filter((e) => which === 'all' || e.id === which).map((e) => e.url(src));
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  const page = { url: (tab && tab.url) || info.pageUrl, title: tab && tab.title, tabId: tab && tab.id };
  if (info.menuItemId === 'note-text') { showInPanel({ view: 'note', q: (info.selectionText || '').slice(0, 20000), ...page }, tab); return; }
  if (!info.menuItemId || !String(info.menuItemId).startsWith('img-')) return;
  const src = info.srcUrl;
  if (!src) return;
  if (info.menuItemId === 'img-note') { showInPanel({ view: 'note', src, ...page }, tab); return; }
  const which = String(info.menuItemId).slice(4);
  const qr = which === 'qr';
  if (which === 'meta' || qr || !uatuIsSearchable(src)) {
    // Exiftool s'affiche dans le panneau (et aussi les images blob:/data:, que les moteurs ne peuvent pas lire).
    // « Lire un QR code » ouvre la même fiche et lance la lecture.
    showInPanel({ view: 'exif', src, qr, tabId: tab && tab.id }, tab, () => chrome.tabs.create({ url: viewerUrl(src, tab && tab.id, qr), index: tab ? tab.index + 1 : undefined }));
    return;
  }
  openTabs(reverseUrls(src, which), tab);
});

// Messages du popup / visualiseur.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'uatu:reverse' && uatuIsSearchable(msg.src)) {
    openTabs(reverseUrls(msg.src, msg.engine || 'all'), msg.tabIndex !== undefined ? { index: msg.tabIndex, windowId: msg.windowId } : null);
    sendResponse({ ok: true });
  }
});
