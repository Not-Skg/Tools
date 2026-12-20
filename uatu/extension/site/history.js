// Uatu — historique des recherches d'un outil (Lieux, Pseudo, Décoder), affiché en bas de la page en mode embed.
// Le panneau (popup.js) garde la liste en mémoire et l'envoie : { type: 'uatu-tool:history', items: [{ q, t }], current }.
// Un clic relance la recherche dans la page (le formulaire signale 'uatu-tool:searched') ; « Effacer » envoie 'uatu-tool:history-clear'.
(function () {
  'use strict';
  if (window.parent === window) return;
  const send = (msg) => window.parent.postMessage(msg, location.origin);
  const sec = document.createElement('section');
  sec.className = 'card history';
  sec.hidden = true;
  const head = document.createElement('div');
  head.className = 'history-head';
  const title = document.createElement('h2');
  title.textContent = 'Historique';
  const clear = document.createElement('button');
  clear.type = 'button';
  clear.className = 'ghost mini';
  clear.textContent = 'Effacer';
  clear.title = 'Vide l\'historique de cet outil (il disparaît aussi à la fermeture d\'Uatu)';
  clear.addEventListener('click', () => send({ type: 'uatu-tool:history-clear' }));
  head.append(title, clear);
  const list = document.createElement('div');
  list.className = 'history-list';
  sec.append(head, list);
  (document.querySelector('main') || document.body).append(sec);

  const hhmm = (t) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  function render(items, current) {
    sec.hidden = !items.length;
    list.replaceChildren(...items.map(({ q, t }) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'history-item' + (q === current ? ' current' : '');
      b.title = q;
      const v = document.createElement('code');
      v.textContent = q.replace(/\s+/g, ' ').trim();
      const time = document.createElement('span');
      time.className = 'time';
      time.textContent = t ? hhmm(t) : '';
      b.append(v, time);
      b.addEventListener('click', () => {
        const box = document.getElementById('q'), form = document.getElementById('form');
        if (!box || !form) return;
        box.value = q;
        form.requestSubmit();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
      return b;
    }));
  }
  window.addEventListener('message', (e) => {
    if (e.source !== window.parent || e.origin !== location.origin) return;
    const d = e.data;
    if (!d || d.type !== 'uatu-tool:history' || !Array.isArray(d.items)) return;
    render(d.items.filter((x) => x && typeof x.q === 'string').slice(0, 20), typeof d.current === 'string' ? d.current : '');
  });
  send({ type: 'uatu-tool:history-request' });
})();
