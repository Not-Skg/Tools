// Uatu — service worker (MV3). Menus contextuels « image ».
importScripts('lib/engines.js');
// Volet « analyse de site » (autre partie du projet), facultatif tant qu'il n'existe pas.
try { importScripts('site/background-site.js'); } catch (e) { /* pas encore présent */ }

const MENU = [
  { id: 'img-meta',   title: 'Exiftool' },
  { id: 'img-lens',   title: 'RIS GG Lens' },
  { id: 'img-yandex', title: 'RIS Yandex' },
  { id: 'img-bing',   title: 'RIS Bing' },
  { id: 'img-tineye', title: 'RIS TinEye' },
  { id: 'img-all',    title: 'RIS ALL' }
];

chrome.runtime.onInstalled.addListener(() => {
  // On recrée nos menus (ids « img-* ») sans toucher à ceux du volet site.
  chrome.contextMenus.remove('img-root', () => void chrome.runtime.lastError);
  chrome.contextMenus.create({ id: 'img-root', title: 'Uatu', contexts: ['image'] }, () => void chrome.runtime.lastError);
  for (const m of MENU) {
    chrome.contextMenus.create({ id: m.id, parentId: 'img-root', title: m.title, contexts: ['image'] }, () => void chrome.runtime.lastError);
  }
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

// Demande d'affichage au panneau (même contrat que site/background-site.js).
// Repli : si le panneau n'a pas pris la demande en 2,5 s, on ouvre un onglet.
async function showInPanel(req, tab, fallback) {
  const full = { ...req, ts: Date.now() };
  await chrome.storage.local.set({ 'uatu-panel-request': full });
  try { await openPanel(tab); } catch (e) { /* repli plus bas */ }
  try { await chrome.runtime.sendMessage({ type: 'uatu:panel-show', ...full }); } catch (e) { /* panneau en cours de chargement : il lira la clé */ }
  setTimeout(async () => {
    const o = await chrome.storage.local.get('uatu-panel-request');
    if (o['uatu-panel-request'] && o['uatu-panel-request'].ts === full.ts) { await chrome.storage.local.remove('uatu-panel-request'); if (fallback) fallback(); }
  }, 2500);
}

chrome.action.onClicked.addListener((tab) => { openPanel(tab); });

function viewerUrl(src, tabId) {
  const q = new URLSearchParams({ src });
  if (tabId !== undefined && tabId >= 0) q.set('tab', String(tabId));
  return chrome.runtime.getURL('viewer/viewer.html') + '?' + q.toString();
}

function reverseUrls(src, which) {
  return UATU_ENGINES.filter((e) => which === 'all' || e.id === which).map((e) => e.url(src));
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!info.menuItemId || !String(info.menuItemId).startsWith('img-')) return;
  const src = info.srcUrl;
  if (!src) return;
  const which = String(info.menuItemId).slice(4);
  if (which === 'meta' || !uatuIsSearchable(src)) {
    // Exiftool s'affiche dans le panneau (et aussi les images blob:/data:, que les moteurs ne peuvent pas lire).
    showInPanel({ view: 'exif', src, tabId: tab && tab.id }, tab, () => chrome.tabs.create({ url: viewerUrl(src, tab && tab.id), index: tab ? tab.index + 1 : undefined }));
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
