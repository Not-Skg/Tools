// Uatu — pivots sur les mails et téléphones trouvés : liens vers des services tiers et commandes à copier.
// Aucun de ces liens ne contacte le site analysé ; ils ne s'ouvrent que sur clic.
(function (root) {
  const enc = encodeURIComponent;

  // Numéro au format international (+33…). Hypothèse : un numéro à 10 chiffres commençant par 0 est français.
  function toE164(raw) {
    let d = String(raw || '').replace(/\(0\)/g, '').replace(/[^\d+]/g, ''); // +44 (0)20… → +4420…
    if (d.startsWith('00')) d = '+' + d.slice(2);
    if (d.startsWith('+')) return d.replace(/^\+330(\d{9})$/, '+33$1'); // +33 06… → +336…
    if (/^0[1-9]\d{8}$/.test(d)) return '+33' + d.slice(1);
    return d;
  }

  // Variantes d'écriture d'un numéro français pour une recherche exacte
  function phoneVariants(raw) {
    const e = toE164(raw);
    const v = new Set([String(raw).trim(), e]);
    if (e.startsWith('+')) v.add('00' + e.slice(1)); // écriture internationale « 00 »
    const m = /^\+33(\d)(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(e);
    if (m) {
      const nat = '0' + m.slice(1).join('');
      v.add(nat);
      v.add('0' + m[1] + ' ' + m.slice(2).join(' '));
      v.add('0' + m[1] + '.' + m.slice(2).join('.'));
      v.add('+33 ' + m[1] + ' ' + m.slice(2).join(' '));
    }
    return [...v];
  }

  const EMAIL = [
    { name: 'Epieos', url: (v) => `https://epieos.com/?q=${enc(v)}&t=email`, title: 'Comptes Google, réseaux et services liés à ce mail' },
    { name: 'OSINTsearch', url: (v) => `https://osintsearch.org/?q=${enc(v)}`, title: 'Recherche en direct sur ~1100 sources (5 recherches gratuites par jour)' },
    { name: 'OSINT.Rocks', url: () => 'https://osint.rocks/', copy: true, title: 'La valeur est copiée : colle-la dans le champ du site (pas de préremplissage possible)' },
    { name: 'Have I Been Pwned', url: (v) => `https://haveibeenpwned.com/account/${enc(v)}`, title: 'Fuites de données contenant ce mail' },
    { name: 'Whoxy', url: () => 'https://www.whoxy.com/', copy: true, title: 'Reverse whois : domaines enregistrés avec ce mail. La valeur est copiée : colle-la dans la recherche de Whoxy' },
    { name: 'Google exact', url: (v) => `https://www.google.com/search?q=${enc('"' + v + '"')}`, title: 'Recherche exacte du mail' }
  ];
  const PHONE = [
    { name: 'Epieos', url: (v) => `https://epieos.com/?q=${enc(toE164(v))}&t=phone`, title: 'Comptes liés à ce numéro' },
    { name: 'Google exact', url: (v) => `https://www.google.com/search?q=${enc(phoneVariants(v).map((x) => '"' + x + '"').join(' OR '))}`, title: 'Recherche exacte, toutes les écritures du numéro' },
    { name: 'OSINTsearch', url: (v) => `https://osintsearch.org/?q=${enc(toE164(v))}`, title: 'Recherche en direct sur ~1100 sources (5 recherches gratuites par jour)' },
    { name: 'OSINT.Rocks', url: () => 'https://osint.rocks/', copy: true, title: 'La valeur est copiée : colle-la dans le champ du site (pas de préremplissage possible)' },
    { name: 'WhatsApp', url: (v) => `https://wa.me/${toE164(v).replace('+', '')}`, title: 'Ouvre la fiche WhatsApp du numéro (sans envoyer de message)' }
  ];

  // Commandes à coller dans le Terminal (outils installés sur le Mac)
  const cmdTitle = (c) => `${c.what}. Copie la commande et colle-la dans le Terminal. Installation : ${c.install}`;
  function commandsFor(kind, v) {
    // Guillemets simples pour le terminal ; la valeur est nettoyée des caractères qui casseraient la commande.
    const safe = (x) => "'" + String(x).replace(/'/g, '') + "'";
    // what : ce que fait l'outil (une ligne) ; install : commande d'installation sur Mac
    if (kind === 'pseudo') return [
      { name: 'Sherlock', cmd: 'sherlock ' + safe(v), what: 'Cherche ce pseudo sur environ 400 sites et liste les comptes qui existent', install: 'pipx install sherlock-project' },
      { name: 'Maigret', cmd: 'maigret ' + safe(v), what: 'Comme Sherlock, sur plus de 3 000 sites, et lit les infos des profils trouvés', install: 'pipx install maigret' }];
    return kind === 'emails'
      ? [{ name: 'holehe', cmd: 'holehe ' + safe(v), what: 'Teste sur environ 120 sites si ce mail a un compte, sans les prévenir', install: 'pipx install holehe' }]
      : [{ name: 'PhoneInfoga', cmd: 'phoneinfoga scan -n ' + safe(toE164(v)), what: 'Pays, opérateur, type de ligne, et recherches Google prêtes pour ce numéro', install: 'brew install phoneinfoga' }];
  }

  // Pseudo : « @Jean_Test », un lien de profil ou « jean test » → « Jean_Test »
  function cleanHandle(raw) {
    let v = String(raw || '').trim();
    try {
      if (/^https?:\/\//i.test(v)) {
        const u = new URL(v);
        const seg = u.pathname.split('/').filter(Boolean).filter((x) => !/^(in|company|user|u|c|channel|profile|people|@)$/i.test(x));
        v = u.searchParams.get('id') || seg[0] || u.hostname.split('.')[0];
      }
    } catch (e) { /* texte libre */ }
    return decodeURIComponent(v).replace(/^[@/]+|\/+$/g, '').replace(/\s+/g, '').slice(0, 80);
  }
  const PSEUDO = [
    { name: 'WhatsMyName', url: (v) => `https://whatsmyname.app/?q=${enc(v)}`, title: 'Cherche le pseudo sur plus de 600 sites (clique sur la loupe une fois la page ouverte)' },
    { name: 'OSINTsearch', url: (v) => `https://osintsearch.org/?q=${enc(v)}`, title: 'Recherche en direct sur ~1100 sources (5 recherches gratuites par jour)' },
    { name: 'OSINT.Rocks', url: () => 'https://osint.rocks/', copy: true, title: 'La valeur est copiée : colle-la dans le champ du site (pas de préremplissage possible)' },
    { name: 'Google exact', url: (v) => `https://www.google.com/search?q=${enc('"' + v + '"')}`, title: 'Recherche exacte du pseudo' },
    { name: 'Google (réseaux)', url: (v) => `https://www.google.com/search?q=${enc('"' + v + '" (site:x.com OR site:instagram.com OR site:facebook.com OR site:tiktok.com OR site:linkedin.com OR site:github.com OR site:reddit.com OR site:youtube.com)')}`, title: 'Recherche exacte limitée aux principaux réseaux' }
  ];

  // ID de comptes et traceurs trouvés dans le code de la page
  const G = (v) => `https://www.google.com/search?q=${enc('"' + v + '"')}`;
  const BW = (v) => ({ name: 'BuiltWith (sites liés)', url: `https://builtwith.com/relationships/tag/${enc(v)}`, title: 'Autres sites qui utilisent le même identifiant' });
  const ROCKS = { name: 'OSINT.Rocks', url: () => 'https://osint.rocks/', copy: true, title: 'La valeur est copiée : colle-la dans le champ du site (pas de préremplissage possible)' };
  const ACCOUNT = {
    ip: { label: 'Adresse IP', abbr: 'IP', what: 'Adresse IP publique écrite dans la page (serveur, caméra, panneau d\'admin…)', pivots: (v) => [
      ROCKS,
      { name: 'Reverse IP', url: `https://viewdns.info/reverseip/?host=${enc(v)}&t=1`, title: 'Autres sites hébergés sur cette IP (ViewDNS)' },
      { name: 'IPinfo', url: `https://ipinfo.io/${enc(v)}`, title: 'Hébergeur, pays, ASN' },
      { name: 'Shodan', url: `https://www.shodan.io/host/${enc(v)}`, title: 'Ports et services exposés' },
      { name: 'Google exact', url: G(v) }] },
    youtube: { label: 'YouTube', abbr: 'YT', what: 'ID unique d\'une chaîne YouTube (ne change pas, même si le nom change)', pivots: (v) => [
      { name: 'Chaîne', url: `https://www.youtube.com/channel/${enc(v)}` },
      { name: 'À propos', url: `https://www.youtube.com/channel/${enc(v)}/about` },
      { name: 'Google exact', url: G(v) }] },
    gaia: { label: 'Google (Gaia ID)', abbr: 'G', what: 'ID interne d\'un compte Google : donne accès à ses avis et photos Maps', pivots: (v) => [
      { name: 'Avis Google Maps', url: `https://www.google.com/maps/contrib/${enc(v)}/reviews`, title: 'Avis laissés par ce compte Google' },
      { name: 'Photos Maps', url: `https://www.google.com/maps/contrib/${enc(v)}/photos` },
      { name: 'Google exact', url: G(v) }] },
    facebook: { label: 'Facebook', abbr: 'f', what: 'ID numérique d\'un profil ou d\'une page Facebook', pivots: (v) => [
      { name: 'Profil', url: `https://www.facebook.com/profile.php?id=${enc(v)}` },
      { name: 'Marketplace', url: `https://www.facebook.com/marketplace/profile/${enc(v)}`, title: 'Annonces Marketplace de ce compte' },
      { name: 'Google exact', url: G(v) }] },
    instagram: { label: 'Instagram', abbr: 'IG', what: 'ID numérique d\'un compte Instagram', pivots: (v) => [{ name: 'Google exact', url: G(v) }] },
    tiktok: { label: 'Vidéo TikTok', abbr: 'TT', what: 'ID d\'une vidéo TikTok (contient sa date de mise en ligne)', pivots: (v) => [{ name: 'Google exact', url: G(v) }] },
    ga: { label: 'Google Analytics', abbr: 'GA', what: 'Compte de statistiques du site : le même ID sur un autre site = souvent le même propriétaire', pivots: (v) => [BW(v.replace(/-\d+$/, '')), { name: 'Google exact', url: G(v.replace(/-\d+$/, '')) }] },
    gtm: { label: 'Tag Manager', abbr: 'GTM', what: 'Conteneur Google Tag Manager du site : partagé = souvent le même gestionnaire', pivots: (v) => [BW(v), { name: 'Google exact', url: G(v) }] },
    adsense: { label: 'AdSense', abbr: 'Ad', what: 'Compte publicitaire qui encaisse les revenus : partagé = même bénéficiaire', pivots: (v) => [BW(v.replace(/^ca-/, '')), { name: 'Google exact', url: G(v.replace(/^ca-/, '')) }] },
    fbpixel: { label: 'Pixel Facebook', abbr: 'px', what: 'Compte publicitaire Facebook qui suit les visiteurs', pivots: (v) => [BW(v), { name: 'Google exact', url: G(v) }] }
  };

  root.UATU_PIVOTS = { ROCKS, copyValue: (kind, v) => kind === 'phones' ? toE164(v) : v, EMAIL, PHONE, PSEUDO, ACCOUNT, commandsFor, cmdTitle, cleanHandle, toE164, phoneVariants };
})(typeof self !== 'undefined' ? self : this);
