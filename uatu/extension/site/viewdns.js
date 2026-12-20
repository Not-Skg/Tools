// Uatu — liens ViewDNS et calcul du domaine enregistrable.
(function (root) {
  const enc = encodeURIComponent;
  const BASE = 'https://viewdns.info';
  // on: 'host' (nom d'hôte complet) ou 'domain' (domaine enregistrable)
  const TOOLS = [
    { id: 'whois',       name: 'Whois',            on: 'domain', url: (v) => `${BASE}/whois/?domain=${enc(v)}` },
    { id: 'dnsrecord',   name: 'Enregistrements DNS', on: 'host', url: (v) => `${BASE}/dnsrecord/?domain=${enc(v)}` },
    { id: 'reverseip',   name: 'Reverse IP',       on: 'host',   url: (v) => `${BASE}/reverseip/?host=${enc(v)}&t=1` },
    { id: 'iphistory',   name: 'Historique IP',    on: 'host',   url: (v) => `${BASE}/iphistory/?domain=${enc(v)}` },
    { id: 'subdomains',  name: 'Sous-domaines',    on: 'domain', url: (v) => `${BASE}/subdomains/?domain=${enc(v)}` },
    { id: 'httpheaders', name: 'En-têtes HTTP',    on: 'host',   url: (v) => `${BASE}/httpheaders/?domain=${enc(v)}` },
    { id: 'reversewhois', name: 'Reverse whois',   on: 'domain', url: (v) => `${BASE}/reversewhois/?q=${enc(v)}` }
  ];

  // Infra du domaine : services externes (liens seulement, le site n'est pas contacté)
  const INFRA = [
    { id: 'crtsh', name: 'crt.sh', on: 'domain', title: 'Sous-domaines vus dans les certificats TLS', url: (v) => `https://crt.sh/?q=${enc('%.' + v)}` },
    { id: 'rdap', name: 'RDAP', on: 'domain', title: 'Whois moderne : registrar, dates de création et d\'expiration', url: (v) => `https://client.rdap.org/?type=${isIp(v) ? 'ip' : 'domain'}&object=${enc(v)}` },
    { id: 'webcheck', name: 'web-check', on: 'host', title: 'Rapport complet : DNS, TLS, en-têtes, technos, ports…', url: (v) => `https://web-check.xyz/check/${enc(v)}` },
    { id: 'shodan', name: 'Shodan', on: 'host', title: 'Serveurs exposés pour ce nom d\'hôte', url: (v) => isIp(v) ? `https://www.shodan.io/host/${enc(v)}` : `https://www.shodan.io/search?query=${enc('hostname:' + v)}` },
    { id: 'urlscan', name: 'urlscan', on: 'domain', title: 'Analyses déjà faites du domaine (captures, IP, liens)', url: (v) => `https://urlscan.io/domain/${enc(v)}` },
    { id: 'whoxy', name: 'Whoxy', on: 'domain', title: 'Reverse whois par mot-clé : autres domaines qui contiennent ce nom', url: (v) => `https://www.whoxy.com/keyword/${enc(isIp(v) ? v : v.split('.')[0])}` },
    { id: 'securitytrails', name: 'SecurityTrails', on: 'domain', title: 'Historique DNS (connexion demandée)', url: (v) => `https://securitytrails.com/domain/${enc(v)}/dns` }
  ];

  // Hash Shodan d'un favicon : MurmurHash3 32 bits (signé, graine 0) du base64 avec retour à la ligne tous les 76 caractères
  function b64lines(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    const b = btoa(bin);
    let out = '';
    for (let i = 0; i < b.length; i += 76) out += b.slice(i, i + 76) + '\n';
    return out;
  }
  function mmh3(str) {
    const c1 = 0xcc9e2d51, c2 = 0x1b873593;
    const len = str.length, nb = len >> 2;
    let h = 0, k;
    for (let i = 0; i < nb; i++) {
      k = (str.charCodeAt(i * 4) & 0xff) | ((str.charCodeAt(i * 4 + 1) & 0xff) << 8) | ((str.charCodeAt(i * 4 + 2) & 0xff) << 16) | ((str.charCodeAt(i * 4 + 3) & 0xff) << 24);
      k = Math.imul(k, c1); k = (k << 15) | (k >>> 17); k = Math.imul(k, c2);
      h ^= k; h = (h << 13) | (h >>> 19); h = (Math.imul(h, 5) + 0xe6546b64) | 0;
    }
    k = 0;
    const t = nb * 4;
    switch (len & 3) {
      case 3: k ^= (str.charCodeAt(t + 2) & 0xff) << 16; // fallthrough
      case 2: k ^= (str.charCodeAt(t + 1) & 0xff) << 8; // fallthrough
      case 1: k ^= str.charCodeAt(t) & 0xff; k = Math.imul(k, c1); k = (k << 15) | (k >>> 17); k = Math.imul(k, c2); h ^= k;
    }
    h ^= len;
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
    return h | 0;
  }
  const faviconHash = (bytes) => mmh3(b64lines(bytes));

  // Petite liste de suffixes à deux niveaux. Pas la Public Suffix List complète :
  // le champ « Domaine » reste modifiable si l'heuristique se trompe.
  const TWO_LEVEL = new Set([
    'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'me.uk', 'ltd.uk', 'plc.uk', 'net.uk',
    'com.au', 'net.au', 'org.au', 'edu.au', 'gov.au',
    'co.nz', 'org.nz', 'co.jp', 'ne.jp', 'or.jp', 'ac.jp', 'co.kr', 'or.kr',
    'com.br', 'com.cn', 'com.tw', 'com.hk', 'com.sg', 'com.my', 'com.mx', 'com.ar', 'com.tr', 'com.ua', 'com.pl',
    'co.in', 'co.za', 'co.il', 'co.id', 'co.th',
    'gouv.fr', 'asso.fr', 'nom.fr', 'com.fr', 'tm.fr', 'gov.br', 'gc.ca', 'qc.ca',
    'github.io', 'gitlab.io', 'herokuapp.com', 'blogspot.com', 'netlify.app', 'vercel.app', 'pages.dev', 'workers.dev',
    'azurewebsites.net', 'cloudfront.net', 'appspot.com', 'firebaseapp.com', 'web.app', 'wordpress.com', 'wixsite.com'
  ]);

  function isIp(h) { return /^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(':'); }

  function hostOf(url) {
    try { return new URL(url).hostname.replace(/^www\./i, '').replace(/\.$/, ''); } catch (e) { return ''; }
  }

  function registrable(host) {
    if (!host || isIp(host)) return host;
    const p = host.split('.');
    if (p.length <= 2) return host;
    const last2 = p.slice(-2).join('.');
    return TWO_LEVEL.has(last2) ? p.slice(-3).join('.') : last2;
  }

  root.UATU_VIEWDNS = { INFRA, faviconHash, mmh3, TOOLS, hostOf, registrable, isIp };
})(typeof self !== 'undefined' ? self : this);
