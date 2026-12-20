// Uatu — volet « analyse de site », partie service worker.
// Chargé par background.js via importScripts('site/background-site.js').
// Pas de DOM ici. Menus préfixés "site-", messages préfixés "site:".
(function () {
  const api = (typeof browser !== 'undefined' && browser.tabs) ? browser : chrome;

  const MAX_HEIGHT_CSS = 150000;  // au-delà, la capture s'arrête (pages infinies) ; l'image est découpée en parties
  const SETTLE_MS = 550;          // attente après chaque défilement (lazy-load + limite de débit de captureVisibleTab)

  function analyzeUrl(tabId) {
    return api.runtime.getURL('site/analyze.html') + '?tab=' + encodeURIComponent(String(tabId));
  }

  api.runtime.onInstalled.addListener(() => {
    api.contextMenus.create(
      { id: 'site-analyze', title: 'Uatu : analyser cette page', contexts: ['page', 'frame', 'selection', 'link'] },
      () => void api.runtime.lastError
    );
    api.contextMenus.create(
      { id: 'site-decode', title: 'Uatu : décoder la sélection (base64, timestamp, ID…)', contexts: ['selection'] },
      () => void api.runtime.lastError
    );
    api.contextMenus.create(
      { id: 'site-user', title: 'Uatu : pivoter sur ce pseudo', contexts: ['selection'] },
      () => void api.runtime.lastError
    );
    api.contextMenus.create(
      { id: 'site-geo', title: 'Uatu : localiser ce code (coordonnées, what3words, plus code…)', contexts: ['selection'] },
      () => void api.runtime.lastError
    );
  });

  // Affichage dans la fenêtre Uatu (panneau du volet images) plutôt que dans un onglet.
  // Contrat avec popup/popup.js : la demande est posée dans storage.local['uatu-panel-request'] = { view, q?, tabId?, ts }
  // et envoyée en message { type: 'uatu:panel-show', view, q?, tabId? }. Le panneau efface la clé quand il l'a prise en compte.
  // Si personne ne l'a prise au bout de 2,5 s (panneau absent ou trop ancien), on ouvre la page dans un onglet comme avant.
  const PANEL_KEY = 'uatu-panel-request';
  async function showInPanel(req, tab, fallbackUrl) {
    const openPanel = self.openPanel;
    const fallback = () => api.tabs.create({ url: fallbackUrl, index: tab.index + 1, openerTabId: tab.id, windowId: tab.windowId });
    if (typeof openPanel !== 'function') return fallback();
    const stamp = Date.now();
    await api.storage.local.set({ [PANEL_KEY]: { ...req, ts: stamp } });
    try { await openPanel(tab); } catch (e) { /* le repli s'en charge */ }
    try { await api.runtime.sendMessage({ type: 'uatu:panel-show', ...req }); } catch (e) { /* panneau pas encore chargé : il lira la clé */ }
    await sleep(2500);
    const left = (await api.storage.local.get(PANEL_KEY))[PANEL_KEY];
    if (left && left.ts === stamp) { await api.storage.local.remove(PANEL_KEY); fallback(); }
  }

  api.contextMenus.onClicked.addListener((info, tab) => {
    if (!tab) return;
    if (info.menuItemId === 'site-analyze') showInPanel({ view: 'site', tabId: tab.id }, tab, analyzeUrl(tab.id));
    else if (info.menuItemId === 'site-geo') {
      const q = (info.selectionText || '').slice(0, 2000);
      showInPanel({ view: 'geo', q }, tab, api.runtime.getURL('site/geo.html') + '?q=' + encodeURIComponent(q));
    } else if (info.menuItemId === 'site-decode') {
      const q = (info.selectionText || '').slice(0, 20000);
      showInPanel({ view: 'decode', q }, tab, api.runtime.getURL('site/decode.html') + '?q=' + encodeURIComponent(q.slice(0, 4000)));
    } else if (info.menuItemId === 'site-user') {
      const q = (info.selectionText || '').slice(0, 500);
      showInPanel({ view: 'user', q }, tab, api.runtime.getURL('site/user.html') + '?q=' + encodeURIComponent(q));
    }
  });

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function run(tabId, func, args) {
    const res = await api.scripting.executeScript({ target: { tabId }, func, args: args || [] });
    return res && res[0] ? res[0].result : undefined;
  }

  // --- Fonctions injectées dans la page (sérialisées, donc autonomes) ---
  function pageMetrics() {
    const de = document.documentElement;
    const body = document.body || de;
    const height = Math.max(de.scrollHeight, body.scrollHeight, de.offsetHeight, body.offsetHeight);
    const vh = window.innerHeight, vw = de.clientWidth || window.innerWidth;
    const prev = { x: window.scrollX, y: window.scrollY, behavior: de.style.scrollBehavior };
    de.style.scrollBehavior = 'auto';
    // Page qui défile dans un bloc interne (appli web, messagerie, carte…) : le document ne défile pas,
    // on prend le plus grand bloc visible qui défile verticalement.
    let box = null;
    if (height <= vh + 50) {
      let best = null, bestArea = 0;
      for (const el of document.querySelectorAll('body *')) {
        if (el.scrollHeight <= el.clientHeight + 100 || el.clientHeight < vh * 0.35) continue;
        const oy = getComputedStyle(el).overflowY;
        if (oy !== 'auto' && oy !== 'scroll' && oy !== 'overlay') continue;
        const r = el.getBoundingClientRect();
        const area = Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
        if (area > bestArea) { best = el; bestArea = area; }
      }
      if (best) {
        document.querySelectorAll('[data-uatu-scroller]').forEach((e) => e.removeAttribute('data-uatu-scroller'));
        best.setAttribute('data-uatu-scroller', '');
        const r = best.getBoundingClientRect();
        const top = Math.max(0, r.top), bottom = Math.min(vh, r.top + best.clientHeight);
        box = { left: Math.max(0, r.left), top, width: Math.min(vw, r.left + best.clientWidth) - Math.max(0, r.left), height: bottom - top, scrollHeight: best.scrollHeight, prevTop: best.scrollTop, behavior: best.style.scrollBehavior };
        best.style.scrollBehavior = 'auto';
      }
    }
    return { height: box ? Math.round(box.top + box.scrollHeight + (vh - box.top - box.height)) : height, vw, vh, dpr: window.devicePixelRatio || 1, prev, box };
  }
  function scrollToY(y) {
    const el = document.querySelector('[data-uatu-scroller]');
    if (el) { el.scrollTop = y; return el.scrollTop; }
    window.scrollTo(0, y);
    return window.scrollY;
  }
  function hideFixed() {
    // Après la première tranche, on masque les bandeaux fixes/collants pour éviter qu'ils se répètent.
    let n = 0;
    for (const el of document.querySelectorAll('body *')) {
      const pos = getComputedStyle(el).position;
      if (pos === 'fixed' || pos === 'sticky') {
        el.setAttribute('data-uatu-prev-vis', el.style.getPropertyValue('visibility') || '');
        el.style.setProperty('visibility', 'hidden', 'important');
        n++;
      }
    }
    return n;
  }
  function restore(prev) {
    for (const el of document.querySelectorAll('[data-uatu-prev-vis]')) {
      const v = el.getAttribute('data-uatu-prev-vis');
      if (v) el.style.setProperty('visibility', v); else el.style.removeProperty('visibility');
      el.removeAttribute('data-uatu-prev-vis');
    }
    const el = document.querySelector('[data-uatu-scroller]');
    if (el && prev.box) { el.scrollTop = prev.box.prevTop; el.style.scrollBehavior = prev.box.behavior || ''; el.removeAttribute('data-uatu-scroller'); }
    window.scrollTo(prev.x, prev.y);
    document.documentElement.style.scrollBehavior = prev.behavior || '';
    return true;
  }

  async function captureWithRetry(windowId) {
    for (let i = 0; ; i++) {
      try { return await api.tabs.captureVisibleTab(windowId, { format: 'png' }); }
      catch (e) {
        // Chrome limite à 2 captures/s ; Safari n'a pas de quota documenté, la relance ne coûte rien.
        if (i >= 3 || !/quota|rate|MAX_CAPTURE/i.test(String(e && e.message))) throw e;
        await sleep(700);
      }
    }
  }

  // Capture en étapes, pilotée par la page d'analyse : elle assemble chaque tranche au fur et à mesure,
  // ce qui permet les très longues pages sans tout garder en mémoire.
  async function captureBegin(tabId) {
    const tab = await api.tabs.get(tabId);
    await api.tabs.update(tabId, { active: true });
    if (api.windows && tab.windowId !== undefined) {
      try { await api.windows.update(tab.windowId, { focused: true }); } catch (e) { /* facultatif */ }
    }
    await sleep(300);
    const m = await run(tabId, pageMetrics);
    m.prev.box = m.box;
    const total = Math.min(m.height, MAX_HEIGHT_CSS);
    return { ...m, windowId: tab.windowId, total, truncated: m.height > MAX_HEIGHT_CSS };
  }
  async function captureAt(tabId, windowId, y, hide) {
    const actual = await run(tabId, scrollToY, [y]);
    await sleep(SETTLE_MS);
    const dataUrl = await captureWithRetry(windowId);
    if (hide) await run(tabId, hideFixed);
    return { y: actual, dataUrl };
  }
  // back : { tabId, windowId } de la page qui a demandé la capture (onglet d'analyse ou panneau Uatu).
  async function captureEnd(tabId, prev, windowId, back) {
    try { await run(tabId, restore, [prev]); } catch (e) { /* onglet fermé */ }
    if (back && back.tabId !== undefined) {
      try {
        if (back.windowId === windowId) await api.tabs.update(back.tabId, { active: true });   // onglet voisin
        else if (api.windows) await api.windows.update(back.windowId, { focused: true });      // fenêtre panneau
      } catch (e) { /* fermé entre-temps */ }
    }
  }

  api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || typeof msg.type !== 'string' || !msg.type.startsWith('site:')) return;
    if (msg.type === 'site:capture-begin' || msg.type === 'site:capture-at' || msg.type === 'site:capture-end') {
      const back = sender && sender.tab ? { tabId: sender.tab.id, windowId: sender.tab.windowId } : msg.back;
      const job = msg.type === 'site:capture-begin' ? captureBegin(msg.tabId)
        : msg.type === 'site:capture-at' ? captureAt(msg.tabId, msg.windowId, msg.y, msg.hide)
        : captureEnd(msg.tabId, msg.prev, msg.windowId, back).then(() => ({}));
      job.then((r) => sendResponse({ ok: true, ...r })).catch((e) => sendResponse({ ok: false, error: String((e && e.message) || e) }));
      return true; // réponse asynchrone
    }
    if (msg.type === 'site:tool' && msg.view === 'user' && typeof msg.q === 'string') {
      // Bouton « Pseudo » de l'onglet Site : vue Pseudo dans la fenêtre Uatu
      const q = msg.q.slice(0, 200);
      api.tabs.get(msg.tabId).then((tab) => showInPanel({ view: 'user', q, tabId: tab.id }, tab, api.runtime.getURL('site/user.html') + '?q=' + encodeURIComponent(q))).catch(() => {});
      sendResponse({ ok: true });
      return;
    }
    if (msg.type === 'site:open') {
      api.tabs.create({ url: analyzeUrl(msg.tabId), index: typeof msg.index === 'number' ? msg.index + 1 : undefined });
      sendResponse({ ok: true });
    }
  });
})();
