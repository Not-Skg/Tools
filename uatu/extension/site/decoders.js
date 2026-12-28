// Uatu — décodeurs sur une sélection : suites de nombres (numbers.js), base64, hex, URL, JWT, binaire, morse, ROT13, timestamps, ID Snowflake
// (X, Discord, Instagram, TikTok, LinkedIn, Mastodon), adresses MAC, liens défangés. Tout est calculé en local.
(function (root) {
  'use strict';
  const NOW = Date.now();
  const okMs = (ms) => ms >= Date.UTC(2004, 0, 1) && ms <= NOW + 86400000;
  const fmt = (ms) => {
    const d = new Date(ms);
    return d.toLocaleString('fr-FR', { dateStyle: 'full', timeStyle: 'medium' }) + ' (heure locale) · ' + d.toISOString().replace('T', ' ').replace('.000Z', ' UTC').replace(/\.(\d{3})Z$/, '.$1 UTC');
  };
  const printable = (s) => s.length > 0 && [...s].filter((c) => /[\p{L}\p{N}\p{P}\p{S}\s]/u.test(c)).length / [...s].length > 0.92;
  const utf8 = (bytes) => { try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch (e) { return null; } };
  const hexOf = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join(' ');

  function b64bytes(s) {
    let t = s.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(t) || t.length < 8) return null;
    t = t.replace(/=+$/, '');
    if (t.length % 4 === 1) return null;
    t += '='.repeat((4 - t.length % 4) % 4);
    try { return Uint8Array.from(atob(t), (c) => c.charCodeAt(0)); } catch (e) { return null; }
  }
  const MORSE = { '.-': 'A', '-...': 'B', '-.-.': 'C', '-..': 'D', '.': 'E', '..-.': 'F', '--.': 'G', '....': 'H', '..': 'I', '.---': 'J', '-.-': 'K', '.-..': 'L', '--': 'M', '-.': 'N', '---': 'O', '.--.': 'P', '--.-': 'Q', '.-.': 'R', '...': 'S', '-': 'T', '..-': 'U', '...-': 'V', '.--': 'W', '-..-': 'X', '-.--': 'Y', '--..': 'Z', '-----': '0', '.----': '1', '..---': '2', '...--': '3', '....-': '4', '.....': '5', '-....': '6', '--...': '7', '---..': '8', '----.': '9', '.-.-.-': '.', '--..--': ',', '..--..': '?', '-..-.': '/', '.--.-.': '@', '-.-.--': '!', '---...': ':', '-....-': '-' };

  // Snowflakes : [nom, fonction id(BigInt) → ms]
  const SNOW = [
    ['X / Twitter', (id) => Number(id >> 22n) + 1288834974657, 'ID de tweet ou de compte récent'],
    ['Discord', (id) => Number(id >> 22n) + 1420070400000, 'ID de message, salon, serveur ou compte'],
    ['Instagram', (id) => Number(id >> 23n) + 1314220021721, 'ID de publication (partie avant « _ »)'],
    ['TikTok', (id) => Number(id >> 32n) * 1000, 'ID de vidéo ou de commentaire'],
    ['LinkedIn', (id) => Number(id >> 22n), 'ID de publication (urn:li:activity:…)'],
    ['Mastodon', (id) => Number(id >> 16n), 'ID de statut']
  ];

  function analyze(input) {
    const raw = String(input || '');
    const s = raw.trim();
    const out = [];
    const add = (name, value, note) => { if (value != null && value !== '' && value !== s) out.push({ name, value: String(value), note: note || '' }); };
    if (!s) return out;

    // Suites de nombres : ASCII, A1Z26, clavier de téléphone
    if (root.UATU_NUMBERS) for (const r of root.UATU_NUMBERS.read(s)) out.push({ ...r, numbers: true });
    // Nombres : timestamps et Snowflakes
    const num = s.replace(/^urn:li:(?:activity|share|ugcPost):/i, '').replace(/_\d+$/, '');
    if (/^\d{9,20}$/.test(num)) {
      const n = BigInt(num), len = num.length;
      const unit = len <= 10 ? [1000, 'secondes'] : len <= 13 ? [1, 'millisecondes'] : len <= 16 ? [0.001, 'microsecondes'] : [0.000001, 'nanosecondes'];
      const ms = Number(n) * unit[0];
      if (okMs(ms)) add('Timestamp Unix (' + unit[1] + ')', fmt(ms), 'Nombre de ' + unit[1] + ' depuis le 1er janvier 1970');
      if (len >= 15) for (const [name, f, note] of SNOW) { const m = f(n); if (okMs(m)) add('ID Snowflake ' + name, fmt(m), note + ' : date de création encodée dans l\'ID'); }
    }
    // Dates ISO → timestamp
    if (/^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/.test(s)) {
      const d = new Date(s.length === 10 ? s + 'T00:00:00Z' : s);
      if (!isNaN(d)) add('Timestamp Unix', `${Math.floor(d / 1000)} s · ${d.getTime()} ms`, 'La même date en secondes / millisecondes depuis 1970');
    }
    // JWT
    const jwt = s.match(/^(eyJ[\w-]+)\.(eyJ[\w-]+)\.[\w-]*$/);
    if (jwt) {
      for (const [i, part] of [[0, 'en-tête'], [1, 'contenu']].map(([i, n]) => [i, n])) {
        const b = b64bytes(jwt[i + 1]); const t = b && utf8(b);
        if (t) { try { add('JWT · ' + part, JSON.stringify(JSON.parse(t), null, 2)); } catch (e) { add('JWT · ' + part, t); } }
      }
      try { const p = JSON.parse(utf8(b64bytes(jwt[2]))); for (const k of ['iat', 'exp', 'nbf', 'auth_time']) if (typeof p[k] === 'number') add('JWT · ' + k, fmt(p[k] * 1000)); } catch (e) { /* sans dates */ }
    } else {
      // Base64 (standard ou URL)
      const b = b64bytes(s);
      if (b) {
        const t = utf8(b);
        if (t && printable(t)) add('Base64 → texte', t);
        else if (b.length <= 256 && s.length >= 16 && !/\s/.test(s) && /[A-Z]/.test(s) && /[a-z]/.test(s) && /[\d+/=_-]/.test(s) && !/^[0-9a-f]+$/i.test(s)) add('Base64 → octets (hex)', hexOf(b), 'Pas du texte lisible : données binaires, clé ou hash');
      }
    }
    // Hex
    const hx = s.replace(/^0x/i, '').replace(/[\s:]/g, '');
    const isMac = /^([0-9a-f]{2}[:\-. ]?){5}[0-9a-f]{2}$/i.test(s);
    if (!isMac && /^[0-9a-f]+$/i.test(hx) && hx.length >= 6 && hx.length % 2 === 0 && !/^\d+$/.test(hx)) {
      const bytes = Uint8Array.from(hx.match(/../g), (x) => parseInt(x, 16));
      const t = utf8(bytes);
      if (t && printable(t)) add('Hexadécimal → texte', t);
      if (hx.length <= 16) add('Hexadécimal → nombre', BigInt('0x' + hx).toString());
      if ([32, 40, 64, 128].includes(hx.length)) add('Empreinte probable', { 32: 'MD5', 40: 'SHA-1', 64: 'SHA-256', 128: 'SHA-512' }[hx.length], 'Un hash ne se « décode » pas : cherche-le tel quel (Google, VirusTotal, CrackStation)');
    }
    // Binaire
    const bin = s.replace(/\s+/g, '');
    if (/^[01]+$/.test(bin) && bin.length >= 16 && bin.length % 8 === 0) {
      const t = utf8(Uint8Array.from(bin.match(/.{8}/g), (x) => parseInt(x, 2)));
      if (t && printable(t)) add('Binaire → texte', t);
    }
    // Morse
    if (/^[.\-–—·•_\s/|]+$/.test(s) && /[.\-·•]/.test(s) && s.length >= 3) {
      const norm = s.replace(/[–—_]/g, '-').replace(/[·•]/g, '.');
      const t = norm.split(/\s*[/|]\s*|\s{2,}/).map((w) => w.trim().split(/\s+/).map((c) => MORSE[c] || '?').join('')).join(' ');
      if (!/^\?+$/.test(t.replace(/\s/g, ''))) add('Morse → texte', t);
    }
    // URL encodée
    if (/%[0-9a-f]{2}/i.test(s)) { try { add('URL décodée', decodeURIComponent(s.replace(/\+/g, ' '))); } catch (e) { /* séquence invalide */ } }
    // Entités HTML
    if (/&(#\d+|#x[0-9a-f]+|[a-z]+);/i.test(s)) { const t = document.createElement('textarea'); t.innerHTML = s; add('Entités HTML décodées', t.value); }
    // Lien défangé
    if (/hxxps?|\[\.\]|\(\.\)|\[:\]|\[at\]/i.test(s)) add('Lien « refangé »', s.replace(/hxxp/gi, 'http').replace(/\[\.\]|\(\.\)|\{\.\}/g, '.').replace(/\[:\]/g, ':').replace(/\[at\]/gi, '@'), 'À ne pas ouvrir sans précaution');
    else if (!jwt && /^(https?:\/\/\S+|(?:[a-z0-9-]{1,40}\.){1,4}[a-z]{2,12}(\/\S*)?)$/i.test(s)) add('Lien « défangé »', s.replace(/^http/i, 'hxxp').replace(/\./g, '[.]'), 'Pour le coller dans un rapport sans qu\'il soit cliquable');
    // Adresse MAC / BSSID
    const mac = s.match(/^([0-9a-f]{2})[:\-. ]?([0-9a-f]{2})[:\-. ]?([0-9a-f]{2})[:\-. ]?([0-9a-f]{2})[:\-. ]?([0-9a-f]{2})[:\-. ]?([0-9a-f]{2})$/i);
    // Six nombres séparés par des espaces : du texte en chiffres, pas une adresse MAC.
    if (mac && !(out.some((r) => r.numbers) && /^\d\d( \d\d){5}$/.test(s))) out.push({ name: 'Adresse MAC / BSSID', value: mac.slice(1).join(':').toUpperCase(), note: 'Identifiant d\'une borne Wi-Fi ou d\'un appareil', mac: mac.slice(1).join(':').toUpperCase() });
    // ROT13 / à l'envers (texte court en lettres)
    if (/[a-z]/i.test(s) && s.length <= 300 && !out.length) {
      add('ROT13', s.replace(/[a-z]/gi, (c) => String.fromCharCode((c <= 'Z' ? 65 : 97) + (c.toUpperCase().charCodeAt(0) - 65 + 13) % 26)), 'Chiffre de César classique (décalage 13)');
      add('À l\'envers', [...s].reverse().join(''));
    }
    return out;
  }

  // CyberChef : l'entrée est passée en base64 dans l'ancre ; la recette Magic essaie les décodages courants.
  const VIGENERE = 'Vigenère_Decode(\'\')';
  function cyberChefUrl(text, recipe) {
    const b = btoa(String.fromCharCode(...new TextEncoder().encode(String(text).slice(0, 20000)))).replace(/=+$/, '');
    return 'https://gchq.github.io/CyberChef/#' + (recipe ? 'recipe=' + (recipe === true ? 'Magic(3,false,false,\'\')' : encodeURIComponent(recipe)) + '&' : '') + 'input=' + encodeURIComponent(b);
  }
  // Wigle exige une connexion et perd les paramètres : on copie la valeur et on ouvre la recherche.
  const WIGLE = 'https://wigle.net/search';
  const WIFI3 = 'https://3wifi.dev/search.html';
  const UNFURL = 'https://hindsig.ht/unfurl/';
  const NIHILIST = 'https://www.dcode.fr/chiffre-nihiliste';
  const PLATES = 'https://platesmania.com/';
  // Plaque d'immatriculation probable : SIV (AB-123-CD), FNI (123 ABC 45), ou court mélange lettres/chiffres
  function plate(s) {
    const t = s.trim().toUpperCase();
    if (/^[A-HJ-NP-TV-Z]{2}[\s-]?\d{3}[\s-]?[A-HJ-NP-TV-Z]{2}$/.test(t)) return { country: 'France (SIV)', value: t.replace(/[\s-]/g, '').replace(/^(..)(...)(..)$/, '$1-$2-$3') };
    if (/^\d{1,4}[\s-]?[A-Z]{1,3}[\s-]?(\d{2}|2A|2B|97\d)$/.test(t)) return { country: 'France (ancien FNI)', value: t };
    if (/^[A-Z]{2}\d{2}\s?[A-Z]{3}$/.test(t)) return { country: 'Royaume-Uni', value: t.replace(/^(....)\s?(...)$/, '$1 $2') };
    if (/^\d{4}[\s-]?[BCDFGHJKLMNPRSTVWXYZ]{3}$/.test(t)) return { country: 'Espagne', value: t };
    if (/^[12]-[A-Z]{3}-\d{3}$/.test(t)) return { country: 'Belgique', value: t };
    if (/^[A-ZÄÖÜ]{1,3}[\s-][A-Z]{1,2}\s?\d{1,4}[EH]?$/.test(t)) return { country: 'Allemagne', value: t };
    if (t.length >= 4 && t.length <= 10 && /^[A-Z0-9][A-Z0-9 \-·.]*[A-Z0-9]$/.test(t) && /[A-Z]/.test(t) && /\d/.test(t) && !/^[0-9A-F]+$/.test(t.replace(/[\s-]/g, ''))) return { country: 'autre pays ?', value: t };
    return null;
  }
  // Paramètres d'une URL, chacun passé aux décodeurs (timestamps, ID, base64…)
  function urlParams(s) {
    let u; try { u = new URL(s.trim()); } catch (e) { return null; }
    if (!/^https?:$/.test(u.protocol)) return null;
    const rows = [];
    // Lecture qui correspond au site de l'URL en premier (ex. Snowflake Discord sur discord.com)
    const SITE = [[/discord(app)?\.(com|gg)$/, /Discord/], [/(^|\.)(x|twitter)\.com$/, /Twitter/], [/instagram\.com$/, /Instagram/], [/tiktok\.com$/, /TikTok/], [/linkedin\.com$/, /LinkedIn/], [/mastodon|social$/, /Mastodon/]];
    const site = (SITE.find(([re]) => re.test(u.hostname)) || [])[1];
    const dec = (v) => {
      const all = analyze(v).filter((r) => !/ROT13|envers/i.test(r.name) && !(r.numbers && !r.clear));
      if (!site) return all.slice(0, 3);
      const mine = all.filter((r) => site.test(r.name));
      return mine.length ? mine : all.slice(0, 3);
    };
    for (const [k, v] of u.searchParams) rows.push({ key: k, value: v, decoded: v.length >= 4 ? dec(v) : [] });
    if (u.hash.length > 1) rows.push({ key: '#', value: u.hash.slice(1), decoded: dec(u.hash.slice(1)) });
    const segs = u.pathname.split('/').filter(Boolean).map((x) => { try { return decodeURIComponent(x); } catch (e) { return x; } });
    for (const seg of segs) { const d = /^\d{9,20}$|^[A-Za-z0-9_-]{16,}={0,2}$/.test(seg) ? dec(seg) : []; if (d.length) rows.push({ key: '/' + seg, value: seg, decoded: d, path: true }); }
    return { host: u.hostname, rows };
  }
  const macVendorUrl = (mac) => `https://maclookup.app/search/result?mac=${encodeURIComponent(mac)}`;

  root.UATU_DECODE = { analyze, cyberChefUrl, VIGENERE, NIHILIST, WIGLE, WIFI3, UNFURL, PLATES, plate, urlParams, macVendorUrl };
})(typeof self !== 'undefined' ? self : this);
