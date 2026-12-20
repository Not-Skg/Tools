// Uatu — boutons selon le site visité (GitHub, Facebook, X, YouTube, Reddit).
// Rien n'est demandé au site : ce sont des liens construits depuis l'URL de la page et les ID déjà relevés.
// Action : { name, url, title?, copy? (valeur copiée avant d'ouvrir un site qui ne se préremplit pas), tool? ('user' : vue Pseudo du panneau) }
(function (root) {
  'use strict';
  const enc = encodeURIComponent;
  const GH_RESERVED = new Set(['about', 'apps', 'collections', 'contact', 'customer-stories', 'enterprise', 'events', 'explore', 'features', 'issues', 'login', 'marketplace', 'new', 'notifications', 'orgs', 'organizations', 'pricing', 'pulls', 'search', 'security', 'settings', 'signup', 'site', 'sponsors', 'topics', 'trending', 'codespaces', 'copilot', 'dashboard', 'join', 'readme', 'team', 'resources', 'solutions', 'stars', 'watching']);
  const X_RESERVED = new Set(['home', 'explore', 'search', 'i', 'settings', 'messages', 'notifications', 'compose', 'login', 'signup', 'tos', 'privacy', 'hashtag', 'intent', 'share', 'jobs', 'premium', 'communities', 'lists']);
  const pseudo = (u) => ({ name: 'Pseudo', tool: 'user', q: u, title: `Pivoter sur « ${u} » (WhatsMyName, Sherlock…) dans la fenêtre Uatu` });

  function github(u, p) {
    const [o, r, kind, id] = p;
    if (!o || GH_RESERVED.has(o.toLowerCase())) return null;
    if (u.hostname === 'gist.github.com') return { site: 'GitHub', who: o, actions: [{ name: 'Fiche API', url: `https://api.github.com/users/${enc(o)}`, title: 'Date de création, ID, nom, bio (JSON)' }, pseudo(o)] };
    if (r && kind === 'commit' && /^[0-9a-f]{7,40}$/i.test(id || '')) return { site: 'GitHub', who: `commit ${id.slice(0, 7)}`, actions: [
      { name: '.patch', url: `https://github.com/${o}/${r}/commit/${id}.patch`, title: 'Version brute du commit : nom et mail de l\'auteur dans l\'en-tête « From: »' },
      { name: 'Commit (API)', url: `https://api.github.com/repos/${o}/${r}/commits/${id}`, title: 'Auteur, committer, mails et dates (JSON)' }] };
    if (r && kind === 'pull' && /^\d+$/.test(id || '')) return { site: 'GitHub', who: `PR #${id}`, actions: [
      { name: '.patch', url: `https://github.com/${o}/${r}/pull/${id}.patch`, title: 'Tous les commits de la PR, avec nom et mail de chaque auteur' }] };
    if (r) return { site: 'GitHub', who: `${o}/${r}`, actions: [
      { name: 'Commits', url: `https://github.com/${o}/${r}/commits`, title: 'Ouvre un commit puis « .patch » ici pour voir le mail de l\'auteur' },
      { name: 'Dépôt (API)', url: `https://api.github.com/repos/${o}/${r}`, title: 'Création, dernier push, fork de… (JSON)' },
      { name: 'Contributeurs (API)', url: `https://api.github.com/repos/${o}/${r}/contributors`, title: 'Comptes qui ont committé (JSON)' },
      { name: 'Propriétaire', url: `https://github.com/${o}` }] };
    return { site: 'GitHub', who: o, actions: [
      { name: 'Fiche API', url: `https://api.github.com/users/${enc(o)}`, title: 'Date de création, ID numérique, nom, bio, blog (JSON)' },
      { name: 'Activité (API)', url: `https://api.github.com/users/${enc(o)}/events/public`, title: 'Derniers événements publics : dépôts touchés, ID des commits (JSON)' },
      { name: 'Ses commits', url: `https://github.com/search?q=${enc('author:' + o)}&type=commits&s=committer-date&o=desc`, title: 'Ouvre un commit puis « .patch » pour voir son mail' },
      pseudo(o)] };
  }

  function facebook(u, p, ids) {
    const fromUrl = u.pathname === '/profile.php' ? u.searchParams.get('id') : (p[0] === 'people' && /^\d+$/.test(p[2] || '') ? p[2] : null);
    const id = fromUrl || (ids.facebook || [])[0];
    const vanity = !fromUrl && p.length === 1 && /^[\w.]{5,}$/.test(p[0]) && !['marketplace', 'groups', 'watch', 'events', 'pages', 'gaming', 'login', 'help'].includes(p[0]) ? p[0] : null;
    if (!id && !vanity) return null;
    const actions = [];
    if (id) actions.push({ name: 'Marketplace', url: `https://www.facebook.com/marketplace/profile/${enc(id)}`, title: 'Profil Marketplace de ce compte (même ID), en navigation privée de préférence' }, { name: 'Copier l\'ID', copy: id, title: id });
    if (vanity) actions.push(pseudo(vanity));
    return { site: 'Facebook', who: id ? (vanity ? `${vanity} · ${id}` : id) : vanity, actions, note: id || !vanity ? '' : 'ID numérique pas trouvé dans la page : le Marketplace en a besoin.' };
  }

  function x(u, p) {
    const h = p[0];
    if (!h || X_RESERVED.has(h.toLowerCase()) || !/^\w{1,15}$/.test(h)) return null;
    return { site: 'X', who: '@' + h, actions: [
      { name: 'Ses listes', url: `https://x.com/${h}/lists`, title: 'Listes créées ou suivies par le compte' },
      { name: 'Listes où il figure', url: `https://x.com/${h}/lists/memberships`, title: 'Listes dans lesquelles d\'autres l\'ont ajouté (connexion à X demandée)' },
      pseudo(h)] };
  }

  function youtube(u, p) {
    let v = null;
    if (u.hostname === 'youtu.be') v = p[0];
    else if (u.pathname === '/watch') v = u.searchParams.get('v');
    else if (p[0] === 'shorts' || p[0] === 'live') v = p[1];
    const YCF = 'https://ytcomment.kmcat.uk/';
    if (v && /^[\w-]{11}$/.test(v)) {
      const vu = `https://www.youtube.com/watch?v=${v}`;
      return { site: 'YouTube', who: 'vidéo ' + v, actions: [
        { name: 'YCF (commentaires)', url: YCF, copy: vu, title: 'Copie l\'adresse de la vidéo et ouvre YouTube Comment Finder : colle-la pour chercher dans les commentaires' }] };
    }
    // Chaîne : seulement l'ID lu dans l'URL (la page contient aussi les ID d'autres chaînes)
    const handle = p[0] && p[0].startsWith('@') ? p[0].slice(1) : (p[0] === 'c' || p[0] === 'user') ? p[1] : null;
    const ch = p[0] === 'channel' && /^UC[\w-]{22}$/.test(p[1] || '') ? p[1] : null;
    if (!handle && !ch) return null;
    const base = ch ? `https://www.youtube.com/channel/${ch}` : `https://www.youtube.com/@${enc(handle)}`;
    const actions = [{ name: 'À propos', url: base + '/about', title: 'Date de création, pays, liens' }];
    if (ch) actions.push({ name: 'Copier l\'ID chaîne', copy: ch, title: ch + ' : ne change pas même si le nom change' });
    if (handle) actions.push(pseudo(handle));
    return { site: 'YouTube', who: handle ? '@' + handle : ch, actions };
  }

  function reddit(u, p) {
    const user = (p[0] === 'user' || p[0] === 'u') ? p[1] : null;
    if (!user || !/^[\w-]{3,20}$/.test(user)) return null;
    return { site: 'Reddit', who: 'u/' + user, actions: [
      { name: 'rosint', url: 'https://www.rosint.dev/', copy: user, title: 'Copie le pseudo et ouvre rosint.dev : analyse du compte, même en shadowban' },
      pseudo(user)] };
  }

  // ids : { facebook: [...] } : ID du profil affiché, lus dans ses balises (fb:// ou meta), jamais l'ID du visiteur connecté
  function forUrl(href, ids) {
    let u; try { u = new URL(href); } catch (e) { return null; }
    const host = u.hostname.replace(/^(www|m|mobile|old|new|mbasic|web)\./, '');
    const p = u.pathname.split('/').filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch (e) { return s; } });
    ids = ids || {};
    if (host === 'github.com' || host === 'gist.github.com') return github(u, p);
    if (host === 'facebook.com' || host === 'fb.com') return facebook(u, p, ids);
    if (host === 'x.com' || host === 'twitter.com') return x(u, p);
    if (host === 'youtube.com' || host === 'youtu.be') return youtube(u, p);
    if (host === 'reddit.com') return reddit(u, p);
    return null;
  }

  root.UATU_SITEACTIONS = { forUrl };
})(typeof self !== 'undefined' ? self : this);
