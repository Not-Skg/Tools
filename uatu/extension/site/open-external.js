// Uatu — ouvre les services externes dans un nouvel onglet de la fenêtre Safari (à côté de l'onglet actif),
// jamais dans la fenêtre Uatu. Utilisé par geo.html et user.html (affichées dans le panneau).
// Même logique que popup.js (findTargetTab / openBeside) : on écarte la fenêtre du panneau et les pages de l'extension.
(function (root) {
  const api = (typeof browser !== 'undefined' && browser.tabs) ? browser : chrome;
  const own = api.runtime.getURL('');
  async function targetTab() {
    let selfWin = null;
    try { selfWin = (await api.windows.getCurrent()).id; } catch (e) { /* inconnue */ }
    const tabs = await api.tabs.query({ active: true });
    const ok = tabs.filter((t) => t.windowId !== selfWin && !(t.url || t.pendingUrl || '').startsWith(own));
    if (!ok.length) return null;
    let focused = null;
    try { focused = (await api.windows.getLastFocused()).id; } catch (e) { /* inconnue */ }
    return ok.find((t) => t.windowId === focused) || ok[0];
  }
  root.uatuOpenExternal = async function (urls) {
    urls = [].concat(urls).filter(Boolean);
    let tab = null;
    try { tab = await targetTab(); } catch (e) { /* repli ci-dessous */ }
    if (tab) {
      let index = tab.index + 1;
      for (const [i, url] of urls.entries()) await api.tabs.create({ url, windowId: tab.windowId, index: index++, active: i === 0 });
      try { await api.windows.update(tab.windowId, { focused: true }); } catch (e) { /* facultatif */ }
    } else {
      // Aucune fenêtre Safari trouvée : on en ouvre une, plutôt que de remplacer le panneau.
      await api.windows.create({ url: urls, type: 'normal' });
    }
  };
})(typeof self !== 'undefined' ? self : this);
