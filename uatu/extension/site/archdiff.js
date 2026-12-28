// Uatu — comparer la page ouverte à une capture de la Wayback Machine, ou deux captures entre elles.
// La page ouverte est lue dans l'onglet, sans requête au site. Seul web.archive.org est interrogé, sur clic.
// Le HTML archivé n'est pas fiable : DOMParser (ni script exécuté, ni image chargée), puis textContent seulement.
(function (root) {
  'use strict';
  const enc = encodeURIComponent;
  const CDX = 'https://web.archive.org/cdx/search/cdx';
  const LIMIT = 5000, SPREAD = 24; // captures demandées ; dates proposées au départ
  const LIST_TIMEOUT = 150000, PAGE_TIMEOUT = 90000, MAX_BYTES = 15e6;
  const MAX_SCRIPTS = 4;
  const FIRST = 8, STEP = 40;      // lignes affichées par groupe, puis à chaque « de plus »

  // ---------- Captures (API CDX) ----------
  // collapse=digest : une ligne par version différente ; timestamp:8 : une par jour (pages très archivées)
  function listUrl(url, collapse) {
    return `${CDX}?url=${enc(url)}&output=json&fl=timestamp,original,digest,length&filter=statuscode:200`
      + `&filter=${enc('mimetype:(text/html|application/xhtml).*')}&collapse=${collapse || 'digest'}&limit=${LIMIT}`;
  }
  function parseCaptures(text) {
    const t = text.trim();
    if (!t) return [];
    let rows; try { rows = JSON.parse(t); } catch (e) { return null; }
    if (!Array.isArray(rows)) return null;
    return rows.slice(1).filter((r) => Array.isArray(r) && /^\d{14}$/.test(r[0]) && /^https?:\/\//i.test(r[1])).map(([ts, url, digest, length]) => ({ ts, url, digest, size: +length || 0 }));
  }
  function mergeCaptures(...lists) {
    const m = new Map();
    for (const c of lists.flat()) if (!m.has(c.ts)) m.set(c.ts, c);
    return [...m.values()].sort((a, b) => a.ts.localeCompare(b.ts));
  }
  const time = (ts) => Date.UTC(+ts.slice(0, 4), +ts.slice(4, 6) - 1, +ts.slice(6, 8), +ts.slice(8, 10), +ts.slice(10, 12), +ts.slice(12, 14));
  // n captures bien réparties : la première, la dernière, puis à chaque fois la plus éloignée de celles déjà prises
  function spread(caps, n) {
    if (caps.length <= n) return caps.slice();
    const t = caps.map((c) => time(c.ts)), dist = t.map(() => Infinity), taken = new Set();
    const take = (i) => { taken.add(i); for (let j = 0; j < t.length; j++) dist[j] = Math.min(dist[j], Math.abs(t[j] - t[i])); };
    take(0); take(t.length - 1);
    while (taken.size < n) { let best = -1; for (let j = 0; j < t.length; j++) if (!taken.has(j) && (best < 0 || dist[j] > dist[best])) best = j; take(best); }
    return caps.filter((c, i) => taken.has(i));
  }

  const viewUrl = (ts, url) => `https://web.archive.org/web/${ts}/${url}`;
  const rawUrl = (c) => `https://web.archive.org/web/${c.ts}id_/${c.url}`; // page d'origine, sans barre ni adresses réécrites
  const label = (ts) => `${ts.slice(6, 8)}/${ts.slice(4, 6)}/${ts.slice(0, 4)} ${ts.slice(8, 10)}:${ts.slice(10, 12)}`;
  // Lien vers la capture, défilé et surligné sur le texte (« text fragment », Safari 16.1 et plus)
  function textLink(ts, url, text) {
    const w = String(text).replace(/…$/, '').split(/\s+/).filter(Boolean);
    const e = (a) => enc(a.join(' ')).replace(/-/g, '%2D');
    return viewUrl(ts, url).replace(/#.*$/, '') + '#:~:text=' + (w.length > 10 ? e(w.slice(0, 5)) + ',' + e(w.slice(-4)) : e(w));
  }

  // ---------- Encodage ----------
  function decodeBytes(bytes, contentType, guessed) {
    if (bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) return new TextDecoder('utf-8').decode(bytes);
    if (bytes[0] === 0xFF && bytes[1] === 0xFE) return new TextDecoder('utf-16le').decode(bytes);
    if (bytes[0] === 0xFE && bytes[1] === 0xFF) return new TextDecoder('utf-16be').decode(bytes);
    const head = new TextDecoder('windows-1252').decode(bytes.subarray(0, 4096));
    const names = [/charset=["']?([\w-]+)/i.exec(contentType || ''), /<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(head), [0, 'utf-8'], [0, guessed]].map((m) => m && m[1]).filter(Boolean);
    for (const n of names) {
      // Une page annoncée UTF-8 qui ne l'est pas : on passe au nom suivant
      try { return new TextDecoder(n, { fatal: /^utf-?8$/i.test(n) }).decode(bytes); } catch (e) { /* nom inconnu ou octets invalides */ }
    }
    return new TextDecoder('windows-1252').decode(bytes);
  }

  // Contenu resté compressé ou binaire : une erreur claire plutôt que des signes illisibles
  function checkText(bytes) {
    const n = Math.min(bytes.length, 4096); let bad = 0;
    if (/^(\xff\xfe|\xfe\xff)/.test(String.fromCharCode(bytes[0], bytes[1]))) return; // UTF-16
    for (let i = 0; i < n; i++) if (bytes[i] < 9 || (bytes[i] > 13 && bytes[i] < 32 && bytes[i] !== 27)) bad++;
    if (n && bad / n > 0.02) throw new Error('la capture n\'est pas du texte lisible (compression inconnue ou fichier binaire)');
  }

  // ---------- Normalisation ----------
  const clean = (s) => String(s || '').normalize('NFC').replace(/[\u200b-\u200d\u2060\ufeff\u00ad]/g, '').replace(/\s+/g, ' ').trim();
  const keyOf = (s) => clean(s).replace(/[\u2018\u2019\u02bc]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, '-').toLowerCase();
  const MONTH = '(?:janvier|janv|f[ée]vrier|f[ée]vr?|mars|avril|avr|mai|juin|juillet|juil|ao[uû]t|septembre|sept?|octobre|oct|novembre|nov|d[ée]cembre|d[ée]c|january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|october|december|dec)';
  const DAY = '(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?)';
  const DATES = [new RegExp('# ?(?:de |of )?' + MONTH + '(?!\\p{L})\\.?', 'gu'), new RegExp('(?<!\\p{L})' + MONTH + '\\.? ?(?=#)', 'gu'), new RegExp('(?<!\\p{L})' + DAY + '[.,]? (?=#)', 'gu')];
  // Texte sans ses nombres ni ses dates : deux textes au même masque ne diffèrent que par là.
  // Un mois ou un jour seul reste (« ouvert le samedi » devenu « ouvert le dimanche » compte).
  const mask = (s) => DATES.reduce((t, re) => t.replace(re, '#'), keyOf(s).replace(/\b(?=[0-9a-f]*\d)[0-9a-f]{12,}\b/g, '#').replace(/\d+(?:(?:er|st|nd|rd|th)\b)?/g, '#')).replace(/#(?:[\s.,:/-]*#)+/g, '#');
  const onlyNumbers = (s) => /#/.test(mask(s)) && !/\p{L}{2,}/u.test(mask(s).replace(/#/g, ' '));

  const JUNK_PARAM = /^(utm_\w+|fbclid|gclid|dclid|msclkid|igshid|mc_[ce]id|_ga|_gl|phpsessid|sessionid|sid|jsessionid|aspsessionid\w*|nonce|_wpnonce|replytocom)$/i;
  function resolve(href, base) {
    href = String(href || '').trim();
    const wb = /^(?:https?:)?(?:\/\/web\.archive\.org)?\/web\/\d{1,14}(?:[a-z]{2}_)?\/(https?:\/\/.+)$/i.exec(href);
    try { const u = new URL(wb ? wb[1] : href, base); return /^https?:$/.test(u.protocol) ? u : null; } catch (e) { return null; }
  }
  // Même adresse malgré http/https, www, port par défaut, barre finale ou paramètres de suivi
  function urlKey(u, image) {
    u = new URL(u.href);
    if (/\/_next\/image$/.test(u.pathname) && u.searchParams.get('url')) { const n = resolve(u.searchParams.get('url'), u.href); if (n) u = n; }
    for (const k of [...u.searchParams.keys()]) if (JUNK_PARAM.test(k)) u.searchParams.delete(k);
    let path = u.pathname.replace(/;jsessionid=[^/]*/i, '').replace(/\/index\.(html?|php)$/i, '/').replace(/\/+$/, '');
    try { path = decodeURIComponent(path); } catch (e) { /* tel quel */ }
    let query = u.search;
    if (image && /\.(jpe?g|png|gif|webp|avif|svg|bmp|ico|tiff?)$/i.test(path)) { query = ''; path = path.replace(/-\d{2,4}x\d{2,4}(?=\.\w+$)/, ''); }
    const hash = /^#[!/]/.test(u.hash) ? u.hash : '';
    return u.hostname.replace(/^www\./, '') + (/^(80|443)?$/.test(u.port) ? '' : ':' + u.port) + path + query + hash;
  }

  // ---------- Lecture d'une page ----------
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'HEAD', 'SVG', 'IFRAME', 'OBJECT']);
  const BLOCK = new Set('ADDRESS ARTICLE ASIDE BLOCKQUOTE BODY BR BUTTON CAPTION CENTER DD DETAILS DIALOG DIV DL DT FIELDSET FIGCAPTION FIGURE FOOTER FORM FRAMESET H1 H2 H3 H4 H5 H6 HEADER HR LEGEND LI MAIN NAV OL OPTION P PRE SECTION SELECT SUMMARY TABLE TBODY TD TEXTAREA TFOOT TH THEAD TR UL'.split(' '));
  function textBlocks(body) {
    const out = [], seen = new Set();
    let cur = '';
    const flush = () => { const t = clean(cur); cur = ''; const k = keyOf(t); if (t && /[\p{L}\p{N}]/u.test(t) && !seen.has(k) && out.length < 20000) { seen.add(k); out.push(t); } };
    (function walk(node, soft, depth) {
      for (const n of node.childNodes) {
        if (n.nodeType === 3) { cur += n.data; continue; }
        const tag = n.nodeType === 1 && n.nodeName.toUpperCase();
        if (!tag || SKIP.has(tag) || depth > 400) continue;
        if (soft && (tag === 'TD' || tag === 'TH')) { if (clean(cur)) cur += ' · '; walk(n, true, depth + 1); continue; }
        const block = BLOCK.has(tag) && !(soft && tag === 'BR');
        if (block) flush(); else if (tag === 'BR') cur += ' ';
        // Petite ligne de tableau : « Nom · Poste » reste d'un seul tenant
        const line = tag === 'TR' && !n.querySelector('table,p,div,ul,ol,h1,h2,h3,h4') && n.textContent.length < 400;
        walk(n, line, depth + 1);
        if (block) flush();
      }
    })(body, false, 0);
    flush();
    return out;
  }

  const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}/g;
  const EMAIL_OBF = /([A-Za-z0-9._%+-]+)\s*[[({<]\s*(?:at|arobase|@)\s*[\])}>]\s*([A-Za-z0-9-]+(?:\s*[[({<]\s*(?:dot|point|\.)\s*[\])}>]\s*[A-Za-z0-9-]+)+)/gi;
  const NOT_MAIL = /\.(png|jpe?g|gif|svg|webp|avif|ico|css|js|mjs|json|map|woff2?|ttf|mp4|webm)$|^[0-9a-f]{24,}@/i;
  const PHONE = /(?<![\w.,+/-])(?:(?:\+|00)[1-9]\d{0,2}[ .-]?(?:\(0\)[ .-]?)?(?:\(?\d{1,4}\)?[ .-]?){2,6}\d{1,4}|0[1-9](?:[ .-]\d{2}){4}|0[67]\d{8})(?![ .-]?\d|\w)/g;
  const HANDLE = /(?<![\p{L}\p{N}@./])@([A-Za-z0-9_][\w.]{1,28}\w)(?!@)/gu;

  // Adresses camouflées par Cloudflare : l'archive a le code, la page ouverte a déjà l'adresse
  function cfMail(hex) {
    if (!/^([0-9a-f]{2}){4,}$/i.test(hex || '')) return '';
    const b = hex.match(/../g).map((x) => parseInt(x, 16));
    try { return decodeURIComponent(b.slice(1).map((x) => '%' + (x ^ b[0]).toString(16).padStart(2, '0')).join('')); } catch (e) { return ''; }
  }

  // Contacts, comptes et liens d'une page ou d'un script, sans doublons
  function collector() {
    const SO = root.UATU_SOCIALS, contacts = new Map(), links = new Map();
    const contact = (kind, key, value, href) => { if (!contacts.has(kind + ':' + key)) contacts.set(kind + ':' + key, { kind, value, href: href || '' }); };
    const mails = (s) => {
      if (!s || !/@|at\b|arobase/i.test(s)) return;
      for (const m of s.matchAll(EMAIL)) { const v = m[0].replace(/^[._%+-]+|[._-]+$/g, ''); if (!NOT_MAIL.test(v)) contact('Mail', v.toLowerCase(), v); }
      if (s.length < 200000) for (const m of s.matchAll(EMAIL_OBF)) { const v = m[1] + '@' + m[2].replace(/\s*[[({<]\s*(?:dot|point|\.)\s*[\])}>]\s*/gi, '.'); contact('Mail', v.toLowerCase(), v); }
    };
    const phone = (v) => {
      const d = v.replace(/\(0\)/, '').replace(/[^\d+]/g, '').replace(/^00/, '+').replace(/^\+330?(?=\d{9}$)/, '0');
      const n = d.replace(/\D/g, '').length;
      if (n >= 9 && n <= 15 && !/^\D?(\d)\1+$/.test(d)) contact('Téléphone', d, clean(v));
    };
    const text = (t) => {
      mails(t);
      for (const m of t.matchAll(PHONE)) phone(m[0]);
      for (const m of t.matchAll(HANDLE)) contact('Pseudo', m[1].toLowerCase(), '@' + m[1]);
    };
    const link = (u, words) => {
      const host = u.hostname.replace(/^www\./, ''), net = SO.socialOf(host);
      if (net) {
        if (SO.isShare(u.href)) return;
        let handle = host; try { handle = SO.handleOf(u.href, host); } catch (e) { /* adresse mal encodée */ }
        const post = /^(watch|playlist|embed|shorts|p|reel|status|search|hashtag|explore|login|signup|features|about)(\/|$)/i.test(handle);
        if (handle !== host && !post) contact(net.name, handle.toLowerCase(), handle, u.href);
        // Publication, vidéo, page d'un dépôt… : l'adresse compte aussi, dans les liens
        if (!post && handle !== host && u.pathname.split('/').filter(Boolean).length <= 2 && (!u.search || /^id /.test(handle))) return;
      }
      const k = urlKey(u), old = links.get(k);
      if (!old) links.set(k, { href: u.href, host, text: words.slice(0, 160) }); else if (!old.text) old.text = words.slice(0, 160);
    };
    return { contacts, links, mails, phone, text, link };
  }

  // doc : document produit par DOMParser ; url : adresse d'origine de la page
  function extract(doc, url) {
    const baseEl = doc.querySelector('base[href]');
    const base = (baseEl && (resolve(baseEl.getAttribute('href'), url) || {}).href) || url;
    for (const e of doc.querySelectorAll('#uatu-reveal-host, #wm-ipp-base, #wm-ipp')) e.remove();
    for (const e of doc.querySelectorAll('[data-cfemail]')) { const m = cfMail(e.getAttribute('data-cfemail')); if (m) e.textContent = m; }
    for (const a of doc.querySelectorAll('a[href*="/cdn-cgi/l/email-protection#"]')) { const m = cfMail(a.getAttribute('href').split('#')[1]); if (m) a.setAttribute('href', 'mailto:' + m); }

    const text = doc.body ? textBlocks(doc.body) : [];
    const { contacts, links, mails, phone, text: readText, link } = collector();
    const images = new Map(), imageKeys = new Set(), meta = new Map(), comments = [];
    text.forEach(readText);

    const walker = doc.createTreeWalker(doc, 128 /* SHOW_COMMENT */);
    for (let c; (c = walker.nextNode()) && comments.length < 2000;) {
      const t = clean(c.data);
      if (/\p{L}{3,}/u.test(t) && !/^(FILE ARCHIVED ON|playback timings|BEGIN WAYBACK|END WAYBACK)/i.test(t)) { comments.push(t); mails(t); }
    }
    for (const s of doc.querySelectorAll('script:not([src])')) mails(s.textContent);
    for (const el of doc.querySelectorAll('*')) for (const at of el.attributes) if (/^(value|content|title|alt|placeholder|aria-label|data-.+)$/.test(at.name)) mails(at.value);

    for (const a of doc.querySelectorAll('a[href], area[href], iframe[src], frame[src]')) {
      const raw = (a.getAttribute('href') || a.getAttribute('src') || '').trim();
      if (/^mailto:/i.test(raw)) { let v = raw.slice(7).split('?')[0]; try { v = decodeURIComponent(v); } catch (e) { /* tel quel */ } mails(v); continue; }
      if (/^(tel|sms|callto):/i.test(raw)) { let v = raw.replace(/^\w+:/, '').split(/[?;]/)[0]; try { v = decodeURIComponent(v); } catch (e) { /* tel quel */ } phone(v); continue; }
      const u = raw && !/^#(?![!/])/.test(raw) ? resolve(raw, base) : null;
      if (!u || /\/cdn-cgi\//.test(u.pathname)) continue;
      link(u, /^I?FRAME$/i.test(a.nodeName) ? 'cadre intégré' : clean(a.textContent || a.getAttribute('aria-label') || a.getAttribute('title') || (a.querySelector('img[alt]') || { getAttribute() {} }).getAttribute('alt')));
    }

    const pageHost = new URL(url).hostname.replace(/^www\./, '');
    for (const l of links.values()) l.out = l.host !== pageHost;

    const addImage = (raw, alt, list) => {
      if (!raw || /^(data|blob|about):/i.test(raw.trim())) return;
      const u = resolve(raw, base); if (!u) return;
      const k = urlKey(u, true); imageKeys.add(k);
      if (!list) return;
      const old = images.get(k);
      if (!old) images.set(k, { href: u.href, alt: clean(alt) }); else if (!old.alt) old.alt = clean(alt);
    };
    for (const i of doc.querySelectorAll('img, input[type=image], video[poster]')) {
      const alt = i.getAttribute('alt');
      const main = ['data-src', 'data-lazy-src', 'data-original', 'src', 'poster'].map((n) => i.getAttribute(n)).filter((v) => v && !/^(data|blob):/i.test(v.trim()));
      main.forEach((v, n) => addImage(v, alt, n === 0));
      (i.getAttribute('srcset') || i.getAttribute('data-srcset') || '').split(/,\s+/).forEach((s, n) => addImage(s.trim().split(/\s+/)[0], alt, !main.length && n === 0));
    }
    for (const s of doc.querySelectorAll('source[srcset]')) s.getAttribute('srcset').split(/,\s+/).forEach((x) => addImage(x.trim().split(/\s+/)[0], '', false));
    for (const e of doc.querySelectorAll('[style*="url("], [background]')) {
      const m = /url\(\s*["']?([^"')]+)/.exec(e.getAttribute('style') || ''); addImage(m ? m[1] : e.getAttribute('background'), '', true);
    }

    const NOISY = /csrf|nonce|token|request-id|viewport|x-ua|theme-color|msapplication|format-detection|html-safe|turbo|^charset$|^content-type$|^cf-|visitor/i;
    const setMeta = (k, v) => { v = clean(v); if (k && v && !NOISY.test(k)) meta.set(k, meta.has(k) && meta.get(k) !== v ? meta.get(k) + ' | ' + v : v); };
    // Le premier <title> de l'en-tête : les <title> des SVG n'en sont pas
    setMeta('title', (doc.querySelector('head > title') || {}).textContent);
    setMeta('lang', doc.documentElement.getAttribute('lang'));
    for (const m of doc.querySelectorAll('meta')) {
      const k = (m.getAttribute('name') || m.getAttribute('property') || m.getAttribute('http-equiv') || m.getAttribute('itemprop') || '').toLowerCase();
      setMeta(k, m.getAttribute('content'));
      if (/image/.test(k)) addImage(m.getAttribute('content'), '', false);
    }
    for (const l of doc.querySelectorAll('link[rel~=canonical i], link[rel~=author i], link[rel~=me i]')) setMeta('link ' + l.getAttribute('rel').toLowerCase(), l.getAttribute('href'));

    // Coquille : le texte de la page n'est pas dans son HTML (posé par un script, ou dans des cadres)
    const letters = text.reduce((n, t) => n + t.length, 0);
    const mount = [...doc.querySelectorAll('#root, #app, #__next, #__nuxt, #svelte, #___gatsby, app-root, [data-reactroot]')].some((e) => !clean(e.textContent));
    const shell = letters < 200 && !!(mount || doc.querySelector('frameset'));
    const scripts = [];
    for (const s of doc.querySelectorAll('script[src], link[rel~=modulepreload i]')) {
      const u = resolve(s.getAttribute('src') || s.getAttribute('href'), base);
      const h = u && u.hostname.replace(/^www\./, '');
      if (h && (h === pageHost || h.endsWith('.' + pageHost)) && !scripts.includes(u.href)) scripts.push(u.href);
    }
    return { url, title: meta.get('title') || '', text, letters, shell, scripts, scripted: !!doc.querySelector('script[src]'), comments, contacts, links, images, imageKeys, meta };
  }

  // ---------- Scripts archivés (pages construites en JavaScript) ----------
  // Lus comme du texte, jamais exécutés : contacts, adresses et phrases écrits dans le code.
  const LIB_HOST = /(^|\.)(w3\.org|react\.dev|reactjs\.org|reactrouter\.com|fb\.me|nextjs\.org|vercel\.com|vuejs\.org|nuxt\.com|angular\.(io|dev)|svelte\.dev|jquery\.(com|org)|developer\.mozilla\.org|npms?\.im|unpkg\.com|jsdelivr\.net|tailwindcss\.com|radix-ui\.com|framer\.com|motion\.dev|lucide\.dev|schema\.org|json-schema\.org|localhost|example\.com|tc39\.es|whatwg\.org|ietf\.org|feross\.org|zod\.dev|mui\.com|redux(-toolkit)?\.js\.org|tanstack\.com)$|^[^.]+$/i;
  const LIB_REPO = /^https?:\/\/(www\.)?github\.com\/(facebook|vuejs|vercel|angular|sveltejs|remix-run|tanstack|reduxjs|framer|motiondivision|radix-ui|emotion-js|mui|zloirock|jquery|lodash|tailwindlabs|pmndrs|floating-ui|colinhacks|date-fns|i18next|axios|stefanpenner|paulmillr)\//i;
  const unescape = (s) => s.replace(/\\(?:u\{([0-9a-f]{1,6})\}|u([0-9a-f]{4})|x([0-9a-f]{2})|(\r?\n)|([\s\S]))/gi, (m, a, b, c, nl, ch) => {
    if (a || b || c) { const n = parseInt(a || b || c, 16); return n <= 0x10FFFF ? String.fromCodePoint(n) : ''; }
    return nl ? '' : ({ n: '\n', t: ' ', r: '', b: '', f: '', v: '', 0: '' })[ch] ?? ch;
  });
  // Phrase lisible, et pas une liste de classes CSS, un message de bibliothèque ou du code
  function readable(s) {
    if (s.length < 3 || s.length > 3000 || /[{}<>=;$|]|=>|%[sdo]|https?:|^[a-z]+(?:[A-Z]|[-_./:])|^[MmLlHhVvCcZz]?[\d\s.,-]+/.test(s)) return false;
    if (/\b(React|Minified|hook|Suspense|hydrat\w+|useEffect|props?|setState|prototype|iterable|serializ\w+|DOM node|invariant|undefined|null|function|callback|Router|component)\b/.test(s)) return false;
    if (/`|\w\(|\b(route (path|module|IDs)|(child|index|parent) routes?|view transition|errors? (loading|generating))\b/i.test(s)) return false;
    const w = s.split(/\s+/);
    if (w.length < 2 || !/\p{L}{2,}/u.test(s)) return false;
    if (w.filter((x) => /^-?[a-z]+(?:-[\w[\].%/]+)+$|:[a-z-]|\[.*\]|^\d+(px|rem|em|%)$/.test(x)).length * 4 >= w.length) return false; // Tailwind, CSS
    return /\p{Lu}|[À-ÿ]|[.!?,'’]/u.test(s);
  }
  // Chaînes écrites dans un script, avec le nom de la propriété ou de la variable qui les reçoit. Petit découpage
  // du code (commentaires, expressions régulières, gabarits) : sinon une apostrophe perdue décale tout le reste.
  function* literals(code) {
    const n = code.length, depth = []; // accolades ouvertes dans un gabarit `…${ }…`
    let i = 0, name = '', regexOk = true;
    const word = /[\w$\u00aa-\uffff]+/y;
    function template() { // i est juste après ` ou } ; rend le morceau, et entre dans ${ } s'il y en a
      const from = i;
      while (i < n && code[i] !== '`' && !(code[i] === '$' && code[i + 1] === '{')) i += code[i] === '\\' ? 2 : 1;
      const s = code.slice(from, i);
      if (code[i] === '$') { i += 2; depth.push(0); regexOk = true; } else { i++; regexOk = false; }
      return s;
    }
    while (i < n) {
      const c = code[i];
      if (c === '"' || c === "'") {
        const from = ++i;
        while (i < n && code[i] !== c && code[i] !== '\n') i += code[i] === '\\' ? 2 : 1;
        const s = code.slice(from, i++);
        yield [name, s]; regexOk = false;
        name = /^\s*:/.test(code.slice(i, i + 4)) ? s : name; // {"name": "…"}
      } else if (c === '`') { i++; const s = template(); yield [name, s]; }
      else if (c === '/' && code[i + 1] === '/') { const e = code.indexOf('\n', i); i = e < 0 ? n : e; }
      else if (c === '/' && code[i + 1] === '*') { const e = code.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; }
      else if (c === '/' && regexOk) {
        let set = false; i++;
        while (i < n && code[i] !== '\n' && (set || code[i] !== '/')) { if (code[i] === '\\') i++; else if (code[i] === '[') set = true; else if (code[i] === ']') set = false; i++; }
        i++; regexOk = false;
      } else if (/\s/.test(c)) i++;
      else {
        word.lastIndex = i; const m = word.exec(code);
        if (m) {
          i = word.lastIndex; const w = m[0];
          regexOk = /^(return|typeof|case|in|of|delete|void|throw|new|else|do|instanceof|yield|await)$/.test(w);
          if (/^\s*[:=](?!=|>)/.test(code.slice(i, i + 5))) name = w;
        } else {
          if (depth.length) {
            if (c === '{') depth[depth.length - 1]++;
            else if (c === '}' && depth[depth.length - 1]-- === 0) { depth.pop(); i++; yield [name, template()]; continue; }
          }
          if (/[,;(){}]/.test(c)) name = '';
          regexOk = !/[)\]}]/.test(c); i++;
        }
      }
    }
  }
  function scanScript(code, base) {
    const c = collector(), texts = new Map();
    const plain = code.replace(/\\\//g, '/');
    for (const m of plain.matchAll(/https?:\/\/[^\s"'`<>\\(){}[\]$|^,;*]+/g)) {
      const u = resolve(m[0].replace(/[.:]+$/, ''), base);
      if (u && !LIB_HOST.test(u.hostname) && !LIB_REPO.test(u.href)) c.link(u, '');
    }
    for (const m of plain.matchAll(/["'`](?:mailto|tel):([^"'`?\\]+)/g)) (/@/.test(m[1]) ? c.mails : c.phone)(m[1]);
    for (const [name, literal] of literals(code)) {
      const s = clean(unescape(literal));
      if (s.length < 2) continue;
      if (/^(className|class|style|d|viewBox|transform|transition|fontFamily|displayName)$/.test(name)) continue;
      if (/^(user_?name|pseudo|handle|nick(name)?|screen_?name|login)$/i.test(name) && /^@?[\w.-]{3,30}$/.test(s)) { c.contacts.set('Pseudo:' + s.replace(/^@/, '').toLowerCase(), { kind: 'Pseudo', value: s, href: '' }); continue; }
      const own = /^(children|title|label|alt|name|text|description|bio|role|location|city|value|content|placeholder)$/i.test(name) && /^\p{Lu}[\p{L}\p{N} .,'’&()-]+$/u.test(s) && s.length > 2;
      if (/^@[A-Za-z0-9_][\w.]{2,29}$/.test(s) || readable(s)) c.text(s);
      if ((own || readable(s)) && texts.size < 5000 && !texts.has(keyOf(s))) texts.set(keyOf(s), s);
    }
    // Les bibliothèques viennent en premier dans un script assemblé, le site à la fin
    return { contacts: c.contacts, links: c.links, texts: [...texts.values()].reverse() };
  }
  // Ce que les scripts contiennent et que l'autre page ne montre pas
  function scriptRows(found, other) {
    const known = other.text.map(keyOf).join(' '), rows = [];
    const values = new Set([...other.contacts.values()].map((c) => keyOf(c.value).replace(/^@/, '')));
    const nets = new Set(found.flatMap((f) => [...f.contacts.values()].map((c) => c.kind))); // « Instagram » seul n'apprend rien
    for (const f of found) {
      for (const [k, c] of f.contacts) if (!other.contacts.has(k) && !(c.kind === 'Pseudo' && values.has(keyOf(c.value).replace(/^@/, '')))) rows.push({ key: k, kind: 'contact', op: '?', label: c.kind, a: c.value, href: c.href });
      for (const [k, l] of f.links) if (!other.links.has(k) && !other.imageKeys.has(k)) rows.push({ key: k, kind: 'link', op: '?', a: l.href, href: l.href });
      for (const t of f.texts) if (!nets.has(t) && !known.includes(keyOf(t))) rows.push({ key: 't:' + keyOf(t), kind: 'text', op: '?', a: t });
    }
    const seen = new Set(), rank = { contact: 0, link: 1, text: 2 };
    return rows.filter((r) => !seen.has(r.key) && seen.add(r.key)).sort((x, y) => rank[x.kind] - rank[y.kind]);
  }

  // ---------- Différences ----------
  const words = (s) => keyOf(s).match(/[\p{L}\p{N}]+/gu) || [];
  // Listes de textes : disparus, ajoutés, modifiés (paires proches), et ce qui ne change que par des nombres ou des dates
  function diffTexts(a, b) {
    const ka = new Set(a.map(keyOf)), kb = new Set(b.map(keyOf));
    let del = a.filter((t) => !kb.has(keyOf(t))), add = b.filter((t) => !ka.has(keyOf(t)));
    const rows = [], minor = [];
    const byMask = new Map();
    for (const t of add) { const m = mask(t); if (!byMask.has(m)) byMask.set(m, []); byMask.get(m).push(t); }
    const used = new Set();
    del = del.filter((t) => { const l = byMask.get(mask(t)); if (!/#/.test(mask(t)) || !l || !l.length) return true; const o = l.shift(); used.add(o); minor.push({ op: '~', a: t, b: o }); return false; });
    add = add.filter((t) => !used.has(t));

    // Même texte découpé autrement (balises changées) : ce n'est pas une différence
    const joinA = ' ' + a.map(keyOf).join(' ') + ' ', joinB = ' ' + b.map(keyOf).join(' ') + ' ';
    const D = del.map((t) => ({ t, w: new Set(words(t)), same: t.length >= 25 && joinB.includes(keyOf(t)) }));
    const A = add.map((t) => ({ t, w: new Set(words(t)), same: t.length >= 25 && joinA.includes(keyOf(t)) }));
    const index = new Map();
    A.forEach((x, i) => { for (const w of x.w) { if (!index.has(w)) index.set(w, []); index.get(w).push(i); } });
    const pairs = [];
    D.forEach((x, i) => {
      // Candidats par les mots assez rares (une page de milliers de lignes semblables resterait bloquée sinon)
      const near = new Set();
      for (const w of x.w) { const l = index.get(w); if (l && l.length <= 300) for (const j of l) near.add(j); }
      for (const j of near) {
        if (x.same && A[j].same) continue;
        let c = 0, long = false;
        for (const w of x.w) if (A[j].w.has(w)) { c++; if (w.length >= 3) long = true; }
        const s = 2 * c / (x.w.size + A[j].w.size);
        if (long && s > 0.5) pairs.push([s, i, j]);
      }
    });
    pairs.sort((p, q) => q[0] - p[0] || Math.abs(p[1] - p[2]) - Math.abs(q[1] - q[2]));
    const mateOf = new Map(), taken = new Set();
    for (const [, i, j] of pairs) if (!mateOf.has(i) && !taken.has(j)) { mateOf.set(i, j); taken.add(j); }
    const put = (row, ...ts) => (ts.every(onlyNumbers) ? minor : rows).push(row);
    D.forEach((x, i) => { if (mateOf.has(i)) put({ op: '~', a: x.t, b: A[mateOf.get(i)].t }, x.t, A[mateOf.get(i)].t); else if (!x.same) put({ op: '-', a: x.t }, x.t); });
    A.forEach((x, j) => { if (!taken.has(j) && !x.same) put({ op: '+', b: x.t }, x.t); });
    return { rows, minor };
  }

  function diffMaps(a, b, make, inB, inA) {
    const rows = [];
    for (const [k, v] of a) if (!(inB || b).has(k)) rows.push(make('-', v, null, k));
    for (const [k, v] of b) if (!(inA || a).has(k)) rows.push(make('+', null, v, k));
    return rows;
  }

  function compare(A, B) {
    const minor = [];
    // Page sans son texte d'un côté : on ne compare que ce que les deux HTML contiennent (en-tête, commentaires)
    const lacks = (x, y) => x.shell ? !y.shell && y.letters > x.letters : x.scripted && x.letters < 200 && y.letters > 5 * (x.letters + 40);
    const hollow = lacks(A, B) ? 'a' : lacks(B, A) ? 'b' : '';
    if (hollow) {
      const none = { text: [], contacts: new Map(), links: new Map(), images: new Map() };
      const r = compare({ ...A, ...none, shell: false, scripted: false }, { ...B, ...none, shell: false, scripted: false });
      return { ...r, hollow, warn: r.warn };
    }
    const text = diffTexts(A.text, B.text), comments = diffTexts(A.comments, B.comments);
    minor.push(...text.minor.map((r) => ({ ...r, kind: 'text' })), ...comments.minor.map((r) => ({ ...r, kind: 'comment', label: 'commentaire' })));

    const contacts = diffMaps(A.contacts, B.contacts, (op, a, b) => { const c = a || b; return { op, label: c.kind, href: c.href, [a ? 'a' : 'b']: c.value }; });

    let links = diffMaps(A.links, B.links, (op, a, b) => ({ op, link: a || b }));
    // Même texte de lien, adresse différente : un seul changement
    const single = (op) => { const m = new Map(); for (const r of links) if (r.op === op && r.link.text) { const k = keyOf(r.link.text); m.set(k, m.has(k) ? null : r); } return m; };
    const plus = single('+');
    for (const [k, r] of single('-')) { const o = r && plus.get(k); if (o) { r.op = '~'; r.to = o.link; o.gone = true; } }
    links = links.filter((r) => !r.gone).map((r) => ({ op: r.op, href: r.link.href, out: r.link.out || !!(r.to && r.to.out), words: r.link.text, a: r.op !== '+' ? r.link.href : undefined, b: r.op === '+' ? r.link.href : r.to && r.to.href }))
      .sort((x, y) => y.out - x.out);

    const images = diffMaps(A.images, B.images, (op, a, b) => ({ op, href: (a || b).href, words: (a || b).alt, [a ? 'a' : 'b']: (a || b).href }), B.imageKeys, A.imageKeys);
    for (const [k, v] of A.images) { const o = B.images.get(k); if (o && keyOf(o.alt) !== keyOf(v.alt)) images.push({ op: '~', label: 'texte alternatif', href: v.href, name: true, a: v.alt, b: o.alt }); }

    const meta = [], bare = (v) => keyOf(v).replace(/https?:\/\/(www\.)?/g, '').replace(/\/(?=$| )/g, '');
    for (const [k, v] of A.meta) {
      if (!B.meta.has(k)) meta.push({ op: '-', label: k, a: v });
      else if (bare(v) !== bare(B.meta.get(k))) (mask(v) === mask(B.meta.get(k)) ? minor : meta).push({ op: '~', label: k, a: v, b: B.meta.get(k) });
    }
    for (const [k, v] of B.meta) if (!A.meta.has(k)) meta.push({ op: '+', label: k, b: v });

    const rank = { '-': 0, '~': 1, '+': 2 };
    const groups = [['contact', 'Contacts et comptes', contacts], ['text', 'Texte', text.rows], ['link', 'Liens', links], ['image', 'Images', images], ['comment', 'Commentaires HTML', comments.rows], ['meta', 'Balises meta', meta]]
      .map(([id, name, rows]) => ({ id, name, rows: rows.map((r) => ({ kind: id, ...r })).sort((x, y) => rank[x.op] - rank[y.op]) })).filter((g) => g.rows.length);
    const counts = { '-': 0, '~': 0, '+': 0 };
    for (const g of groups) for (const r of g.rows) counts[r.op]++;

    const BLOCKED = /just a moment|attention required|access denied|un instant|captcha|are you a robot/i;
    const warn = [['a', A], ['b', B]].filter(([, p]) => BLOCKED.test(p.title)).map(([side]) => side);
    return { groups, minor, counts, warn, hollow: A.shell && B.shell ? 'ab' : '' };
  }

  // Mots changés entre deux textes : [['=', 'texte'], ['-', …], ['+', …]]
  function diffWords(a, b) {
    const x = a.match(/[\p{L}\p{N}]+|\s+|[^\p{L}\p{N}\s]/gu) || [], y = b.match(/[\p{L}\p{N}]+|\s+|[^\p{L}\p{N}\s]/gu) || [];
    let s = 0, e = 0;
    while (s < x.length && s < y.length && x[s] === y[s]) s++;
    while (e < x.length - s && e < y.length - s && x[x.length - 1 - e] === y[y.length - 1 - e]) e++;
    const p = x.slice(s, x.length - e), q = y.slice(s, y.length - e), ops = [];
    if (p.length * q.length > 1e6) ops.push(['-', p.join('')], ['+', q.join('')]);
    else {
      const w = q.length + 1, L = new Uint16Array((p.length + 1) * w);
      for (let i = p.length - 1; i >= 0; i--) for (let j = q.length - 1; j >= 0; j--) L[i * w + j] = p[i] === q[j] ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1]);
      let i = 0, j = 0;
      while (i < p.length || j < q.length) {
        if (i < p.length && j < q.length && p[i] === q[j]) { ops.push(['=', p[i]]); i++; j++; }
        else if (j >= q.length || (i < p.length && L[(i + 1) * w + j] >= L[i * w + j + 1])) ops.push(['-', p[i++]]);
        else ops.push(['+', q[j++]]);
      }
    }
    // Un simple espace entre deux changements ne les sépare pas ; puis suppressions et ajouts voisins regroupés
    const out = []; let d = '', n = '';
    const flush = () => { if (d) out.push(['-', d]); if (n) out.push(['+', n]); d = n = ''; };
    const push = (t) => { const l = out[out.length - 1]; if (l && l[0] === '=') l[1] += t; else out.push(['=', t]); };
    if (s) push(x.slice(0, s).join(''));
    ops.forEach(([op, t], k) => {
      if (op === '-') d += t; else if (op === '+') n += t;
      else if (/^\s+$/.test(t) && (d || n) && ops[k + 1] && ops[k + 1][0] !== '=') { d += t; n += t; }
      else { flush(); push(t); }
    });
    flush();
    if (e) push(x.slice(x.length - e).join(''));
    return out;
  }

  // ---------- Interface ----------
  // ctx : { h, open(url), target() → { url, live, ts }, readPage() → Promise<{ html, url }> }
  function mount(box, { h, open, target, readPage }) {
    const { get, httpMessage, unpack } = root.UATU_ARCHDOCS;
    const life = new AbortController();
    const pages = new Map(); // captures déjà lues
    let run = null, caps = [], page = null, all = false, daily = false, a = '', b = 'live', filter = '', last = null, retry = null;

    const btn = h('button', { type: 'button', class: 'primary', title: 'Montre ce qui a disparu, changé ou été ajouté depuis une date choisie. La page ouverte est lue dans l\'onglet ; seul archive.org est contacté.', onclick: () => { if (run) run.abort(); else list(); } }, 'Comparer à une archive');
    const msg = h('span', { class: 'idsrc', role: 'status' });
    const pick = h('div', { class: 'df-pick' }), out = h('div', { class: 'ad-out' });
    box.replaceChildren(h('div', { class: 'buttons' }, btn, msg), pick, out);

    // Une tâche à la fois, annulable, avec secondes écoulées et « Réessayer »
    async function job(what, fn) {
      if (run) return;
      const ctl = run = new AbortController(), t0 = Date.now();
      const tick = () => { const s = Math.round((Date.now() - t0) / 1000); msg.textContent = what + (s >= 3 ? ` ${s} s` : '') + (s >= 15 ? ' (archive.org est lent)' : ''); };
      tick(); const timer = setInterval(tick, 1000);
      btn.textContent = 'Annuler'; btn.className = '';
      pick.querySelectorAll('button, select').forEach((e) => { e.disabled = true; });
      out.replaceChildren();
      let after = null;
      try { after = await fn(ctl.signal); if (!life.signal.aborted) msg.textContent = ''; }
      catch (e) {
        if (life.signal.aborted) return;
        msg.textContent = ctl.signal.aborted ? 'Annulé.' : '';
        if (!ctl.signal.aborted) {
          out.replaceChildren(h('div', { class: 'ad-fail' }, h('p', null, 'Comparaison impossible : ' + e.message + '.'),
            h('div', { class: 'buttons' }, h('button', { type: 'button', class: 'mini', onclick: () => retry() }, 'Réessayer'),
              h('button', { type: 'button', class: 'ghost mini', onclick: () => open(`https://web.archive.org/web/*/${page.url}`) }, 'Voir sur archive.org'))));
        }
      } finally {
        clearInterval(timer); run = null;
        btn.textContent = 'Comparer à une archive'; btn.className = caps.length ? '' : 'primary';
        pick.querySelectorAll('button, select').forEach((e) => { e.disabled = false; });
      }
      if (after && !life.signal.aborted) after();
    }

    async function captures(url, collapse, signal) {
      return get(listUrl(url, collapse), { signal, ms: LIST_TIMEOUT }, async (res) => {
        const body = await res.text();
        if (!res.ok) throw new Error(httpMessage(res.status, body));
        const r = parseCaptures(body);
        if (!r) throw new Error(/AccessControl|Blocked Site/i.test(body) ? httpMessage(403, body) : 'réponse illisible d\'archive.org');
        return r;
      });
    }

    function list(url) {
      const t = target();
      page = { ...t, url: url || t.url };
      let u; try { u = new URL(page.url); } catch (e) { /* vide ou invalide */ }
      if (!u || !/^https?:$/.test(u.protocol)) { msg.textContent = 'Remplis le champ URL avec une adresse complète (https://…).'; return; }
      retry = () => list(url);
      caps = []; pages.clear(); last = null; all = daily = false; filter = ''; pick.replaceChildren();
      job('Recherche des captures…', async (signal) => {
        let found = await captures(page.url, 'digest', signal);
        if (found.length >= LIMIT) { daily = true; found = [...found, ...await captures(page.url, 'timestamp:8', signal)]; }
        caps = mergeCaptures(found);
        return () => {
          if (!caps.length) {
            out.replaceChildren(h('p', { class: 'empty' }, 'Aucune capture de cette page dans la Wayback Machine.'),
              u.search ? h('button', { type: 'button', class: 'mini', onclick: () => list(u.origin + u.pathname) }, 'Chercher sans les paramètres (' + u.pathname + ')') : '');
            return;
          }
          if (!page.live && caps.length < 2) { out.replaceChildren(h('p', { class: 'empty' }, `Une seule capture, du ${label(caps[0].ts)}. Ouvre la page elle-même pour la comparer.`)); return; }
          // Onglet déjà sur une capture : on la compare à la plus récente
          b = page.live ? 'live' : caps[caps.length - 1].ts;
          const viewed = page.ts && caps.filter((c) => c.ts <= page.ts.padEnd(14, '9')).pop();
          a = page.live ? caps[caps.length - 1].ts : (viewed && viewed.ts !== b ? viewed : caps[0]).ts;
          renderPick();
        };
      });
    }

    function renderPick() {
      const keep = new Set([a, b]);
      const near = new Set(spread(caps, SPREAD).map((c) => c.ts));
      const shown = all ? caps : caps.filter((c) => near.has(c.ts) || keep.has(c.ts));
      const options = () => {
        const years = new Map();
        for (const c of shown.slice().reverse()) { const y = c.ts.slice(0, 4); if (!years.has(y)) years.set(y, h('optgroup', { label: y })); years.get(y).append(h('option', { value: c.ts }, label(c.ts) + (c.size ? ` · ${Math.max(1, Math.round(c.size / 1000))} Ko` : ''))); }
        return [...years.values()];
      };
      const sa = h('select', { 'aria-label': 'Version d\'avant', title: 'Heure UTC et taille compressée de la capture', onchange: () => { a = sa.value; steps(); } }, ...options());
      const sb = h('select', { 'aria-label': 'Version d\'après', title: 'Heure UTC et taille compressée de la capture', onchange: () => { b = sb.value; } }, page.live ? h('option', { value: 'live' }, 'Page ouverte') : null, ...options());
      sa.value = a; sb.value = b;
      const step = (d) => { const i = caps.findIndex((c) => c.ts === a) + d; if (caps[i]) { a = caps[i].ts; renderPick(); start(); } };
      const older = h('button', { type: 'button', class: 'ghost mini', title: 'Comparer avec la version archivée juste avant', onclick: () => step(-1) }, '◀ Plus ancienne');
      const newer = h('button', { type: 'button', class: 'ghost mini', title: 'Comparer avec la version archivée juste après', onclick: () => step(1) }, 'Plus récente ▶');
      const steps = () => { older.hidden = caps[0].ts === a; newer.hidden = caps[caps.length - 1].ts === a; };
      steps();
      pick.replaceChildren(
        h('div', { class: 'df-row' }, h('label', null, 'Avant ', sa), h('label', null, 'Après ', sb), h('button', { type: 'button', class: 'primary mini', onclick: start }, 'Comparer')),
        h('div', { class: 'df-row' }, older, newer,
          h('span', { class: 'idsrc', title: 'Les captures identiques à la suite ne comptent qu\'une fois' }, `${caps.length} version${caps.length > 1 ? 's' : ''} archivée${caps.length > 1 ? 's' : ''}` + (daily ? ' (page très archivée : pas toutes)' : '')),
          caps.length > shown.length || all && caps.length > SPREAD ? h('button', { type: 'button', class: 'ghost mini', onclick: () => { all = !all; renderPick(); } }, all ? `${SPREAD} dates réparties` : 'Toutes les dates') : null));
    }

    async function load(ts, signal) {
      if (ts === 'live') {
        const p = await readPage();
        return { ...extract(new DOMParser().parseFromString(p.html, 'text/html'), p.url), ts: null };
      }
      if (pages.has(ts)) return pages.get(ts);
      const c = caps.find((x) => x.ts === ts);
      const p = await get(rawUrl(c), { signal, ms: PAGE_TIMEOUT }, async (res) => {
        // Une capture peut renvoyer vers une autre ; jamais hors d'archive.org
        const at = /^https:\/\/web\.archive\.org\/web\/(\d{14})/.exec(res.url || '');
        if (!at) throw new Error('la capture renvoie hors d\'archive.org');
        if (!res.ok) throw new Error(res.status === 404 ? 'capture introuvable chez archive.org' : httpMessage(res.status, ''));
        if ((+res.headers.get('content-length') || 0) > MAX_BYTES) throw new Error('page trop lourde');
        const bytes = await unpack(new Uint8Array(await res.arrayBuffer()), MAX_BYTES);
        checkText(bytes);
        const html = decodeBytes(bytes, res.headers.get('content-type'), res.headers.get('x-archive-guessed-charset'));
        return { ...extract(new DOMParser().parseFromString(html, 'text/html'), c.url), ts, moved: at[1] !== ts ? at[1] : '' };
      });
      pages.set(ts, p);
      return p;
    }

    function start() {
      if (a === b) { out.replaceChildren(h('p', { class: 'empty' }, 'Choisis deux dates différentes.')); return; }
      if (b !== 'live' && a > b) { [a, b] = [b, a]; renderPick(); }
      retry = start;
      job(b === 'live' ? `Lecture de la capture du ${label(a)}…` : 'Lecture des deux captures…', async (signal) => {
        const A = await load(a, signal), B = await load(b, signal);
        last = { A, B, ...compare(A, B) }; filter = '';
        return render;
      });
    }

    const NAME = { '-': 'Disparu', '~': 'Modifié', '+': 'Ajouté', '?': 'Trouvé dans un script archivé' };
    const nameOf = (p) => p.ts ? 'capture du ' + label(p.ts) : 'page ouverte';
    const short = (href) => { let s = href.replace(/^https?:\/\/(www\.)?/, ''); try { s = decodeURI(s); } catch (e) { /* telle quelle */ } return s; };

    function change(r) {
      if (r.op !== '~') {
        const v = r.op === '+' ? r.b : r.a;
        return [r.kind === 'link' || r.kind === 'image' ? short(v) : v];
      }
      const isUrl = r.kind === 'link';
      return diffWords(isUrl ? short(r.a) : r.a || '', isUrl ? short(r.b) : r.b || '').map(([op, t]) => op === '-' ? h('del', null, t) : op === '+' ? h('ins', null, t) : t);
    }
    // Longs textes : seulement ce qui entoure les changements, texte entier sur demande
    function body(r) {
      const parts = change(r), box = h('span', { class: 'df-text' });
      let cut = false;
      const brief = parts.map((p, i) => {
        if (typeof p !== 'string') return p;
        const l = i > 0 ? 60 : 0, e = i < parts.length - 1 ? 60 : 0, max = parts.length > 1 ? 160 : 320;
        if (p.length <= max) return p;
        cut = true;
        return parts.length === 1 ? p.slice(0, max) + '…' : (l ? p.slice(0, l) : '') + ' … ' + (e ? p.slice(-e) : '');
      });
      box.append(...(cut ? brief : parts));
      if (cut) { const more = h('button', { type: 'button', class: 'ghost mini df-more', onclick: () => box.replaceChildren(...change(r)) }, 'Tout le texte'); box.append(' ', more); }
      return box;
    }

    function seeButton(r) {
      const side = r.op === '+' ? last.B : last.A;
      if (!side.ts) return null;
      const see = (title, url) => h('button', { type: 'button', class: 'ghost mini', title, onclick: () => open(url) }, 'Voir');
      if (r.kind === 'image') return see('Ouvre l\'image gardée par archive.org', `https://web.archive.org/web/${side.ts}im_/${r.href}`);
      if (r.kind === 'link' || r.href) return see('Ouvre la copie archivée de cette adresse, à la même époque', viewUrl(side.ts, r.href));
      if (r.kind === 'text' && r.op !== '?') return see('Ouvre la capture sur ce passage', textLink(side.ts, side.url, r.op === '+' ? r.b : r.a));
      return null;
    }

    function row(r) {
      const value = r.op === '+' ? r.b : r.a;
      const copy = h('button', { type: 'button', class: 'ghost mini', onclick: async () => { try { await navigator.clipboard.writeText(r.kind === 'contact' && r.href ? r.href : value || r.b || ''); copy.textContent = 'Copié'; } catch (e) { copy.textContent = 'Échec'; } setTimeout(() => { copy.textContent = 'Copier'; }, 1200); } }, 'Copier');
      return h('div', { class: 'df-line ' + ({ '-': 'del', '~': 'mod', '+': 'add', '?': 'info' })[r.op] },
        h('span', { class: 'df-op', title: NAME[r.op], 'aria-label': NAME[r.op] }, r.op === '-' ? '−' : r.op === '?' ? '•' : r.op),
        h('div', { class: 'df-main', title: r.kind === 'link' || r.kind === 'contact' ? r.href || '' : '' },
          r.label ? h('span', { class: 'chip' }, r.label) : null, r.label ? ' ' : null, body(r),
          r.name ? h('span', { class: 'df-words' }, short(r.href)) : r.words ? h('span', { class: 'df-words' }, r.words) : null),
        h('span', { class: 'tools' }, seeButton(r), copy));
    }

    function rowsBox(rows) {
      const list = h('div', { class: 'df-list' }), foot = h('div', { class: 'buttons' });
      let n = 0;
      const more = (k) => {
        list.append(...rows.slice(n, n + k).map(row)); n = Math.min(rows.length, n + k);
        foot.replaceChildren(rows.length > n ? h('button', { type: 'button', class: 'ghost mini', onclick: () => more(STEP) }, `Afficher ${Math.min(STEP, rows.length - n)} de plus (${rows.length - n} restants)`) : '');
      };
      more(FIRST);
      return [list, foot];
    }

    // Archive sans le texte de la page : le dire, ouvrir la capture, ou chercher dans ses scripts
    function hollowNote() {
      const { A, B, hollow } = last, empty = (hollow === 'b' ? [B] : hollow === 'a' ? [A] : [A, B]), side = empty.find((p) => p.ts);
      const other = side === A ? B : A;
      const note = h('div', { class: 'df-note' }, h('p', null, `La ${empty.map(nameOf).join(' et la ')} ne contien${empty.length > 1 ? 'nen' : ''}t pas le texte de la page : il est ajouté ensuite par un script ou chargé dans des cadres. Texte, liens, images et contacts ne sont donc pas comparés ici, seulement l'en-tête et les commentaires.`));
      if (!side) return note;
      const res = h('div', null), key = side.scripts.slice(0, MAX_SCRIPTS);
      const show = () => {
        const rows = scriptRows(side.found, other);
        const part = (name, list, isOpen) => list.length ? h('details', { class: 'df-group', open: isOpen && 'open' }, h('summary', null, name + ' ', h('span', { class: 'chip' }, String(list.length))), ...rowsBox(list)) : '';
        const sure = rows.filter((r) => r.kind !== 'text'), texts = rows.filter((r) => r.kind === 'text');
        res.replaceChildren(...(rows.length
          ? [h('p', { class: 'hint' }, `Trouvé dans les scripts archivés, absent de la ${nameOf(other)}. Pas forcément disparu : un script contient souvent les textes de tout le site.`),
            part('Contacts, comptes et liens', sure, true), part('Phrases', texts, !sure.length)]
          : [h('p', { class: 'empty' }, `Rien dans les scripts archivés qui manque à la ${nameOf(other)}.`)]));
      };
      const dig = key.length ? h('button', { type: 'button', class: 'primary mini', title: `Télécharge ${key.length > 1 ? 'les ' + key.length + ' scripts' : 'le script'} du site depuis archive.org et y cherche mails, comptes, liens et phrases, sans rien exécuter`, onclick: async () => {
        if (run) return;
        const ctl = run = new AbortController(); btn.textContent = 'Annuler'; dig.disabled = true;
        const found = [], errors = [];
        for (const [i, src] of key.entries()) {
          msg.textContent = `Lecture du script ${i + 1} sur ${key.length}…`;
          try { found.push(await script(side.ts, src, ctl.signal)); } catch (e) { if (ctl.signal.aborted) break; errors.push(e.message); }
        }
        run = null; if (life.signal.aborted) return;
        btn.textContent = 'Comparer à une archive'; dig.disabled = false; msg.textContent = ctl.signal.aborted ? 'Annulé.' : '';
        if (ctl.signal.aborted) return;
        if (!found.length) { res.replaceChildren(h('p', { class: 'ad-err' }, 'Scripts illisibles : ' + errors[0] + '.')); return; }
        side.found = found; dig.hidden = true; show();
        if (errors.length) res.prepend(h('p', { class: 'ad-err' }, `${errors.length} script(s) sur ${key.length} non lu(s) : ${errors[0]}.`));
      } }, 'Chercher dans les scripts archivés') : null;
      note.append(h('div', { class: 'buttons' }, h('button', { type: 'button', class: 'mini', title: 'Safari affichera la page si archive.org a gardé ses scripts', onclick: () => open(viewUrl(side.ts, side.url)) }, 'Ouvrir la capture'), dig), res);
      if (side.found) { dig.hidden = true; show(); }
      return note;
    }

    async function script(ts, src, signal) {
      return get(`https://web.archive.org/web/${ts}id_/${src}`, { signal, ms: PAGE_TIMEOUT }, async (res) => {
        if (!/^https:\/\/web\.archive\.org\//.test(res.url || '')) throw new Error('le script renvoie hors d\'archive.org');
        if (!res.ok) throw new Error(res.status === 404 ? 'script absent d\'archive.org' : httpMessage(res.status, ''));
        const bytes = await unpack(new Uint8Array(await res.arrayBuffer()), MAX_BYTES);
        checkText(bytes);
        const code = decodeBytes(bytes, res.headers.get('content-type') || '', 'utf-8');
        if (/^\s*<(!doctype|html)/i.test(code)) throw new Error('la copie du script est une page web');
        return scanScript(code, src);
      });
    }

    function render() {
      const { A, B, groups, minor, counts, warn, hollow } = last;
      const total = counts['-'] + counts['~'] + counts['+'];
      const nodes = [];
      for (const w of warn) nodes.push(h('p', { class: 'ad-part' }, `La ${nameOf(w === 'a' ? A : B)} semble être une page de blocage ou de vérification, pas la vraie page.`));
      if (hollow) nodes.push(hollowNote());
      for (const p of [A, B]) if (p.moved) nodes.push(h('p', { class: 'ad-part' }, `archive.org a renvoyé la capture du ${label(p.moved)} à la place de celle du ${label(p.ts)}.`));
      const links = [A, B].filter((p) => p.ts).map((p) => h('button', { type: 'button', class: 'ghost mini', title: 'Ouvre la capture dans Safari', onclick: () => open(viewUrl(p.ts, p.url)) }, 'Ouvrir la ' + nameOf(p)));
      if (!total) nodes.push(h('p', { class: 'empty' }, `Aucune ${hollow ? 'autre ' : ''}différence ${hollow ? 'dans l\'en-tête ni les commentaires ' : ''}entre la ${nameOf(A)} et la ${nameOf(B)}${minor.length ? ', à part des nombres ou des dates' : ''}.`), h('div', { class: 'buttons' }, ...links));
      else {
        const copy = h('button', { type: 'button', class: 'ghost mini', title: 'Copie toutes les différences en Markdown', onclick: async () => { try { await navigator.clipboard.writeText(markdown(last)); copy.textContent = 'Copié'; } catch (e) { copy.textContent = 'Échec'; } setTimeout(() => { copy.textContent = 'Tout copier'; }, 1200); } }, 'Tout copier');
        nodes.push(h('div', { class: 'ad-bar' },
          h('span', { class: 'ad-types', role: 'group', 'aria-label': 'Type de changement' }, ...[['', 'Tout', total], ['-', 'Disparu', counts['-']], ['~', 'Modifié', counts['~']], ['+', 'Ajouté', counts['+']]].map(([op, name, n]) =>
            h('button', { type: 'button', class: 'mini' + (filter === op ? ' on' : ' ghost'), 'aria-pressed': String(filter === op), onclick: () => { filter = op; render(); } }, `${name} ${n}`))),
          copy, ...links));
        for (const g of groups) {
          const rows = g.rows.filter((r) => !filter || r.op === filter);
          if (rows.length) nodes.push(h('details', { class: 'df-group', open: 'open' }, h('summary', null, g.name, ' ', h('span', { class: 'chip' }, String(rows.length))), ...rowsBox(rows)));
        }
      }
      if (minor.length && !filter) nodes.push(h('details', { class: 'df-group' }, h('summary', null, 'Seuls des nombres ou des dates changent ', h('span', { class: 'chip' }, String(minor.length))), ...rowsBox(minor)));
      if (!B.ts && !hollow) nodes.push(h('p', { class: 'hint' }, 'L\'archive est la page telle que le site l\'a envoyée ; la page ouverte contient aussi ce que ses scripts ont ajouté (bandeaux, publicités…).'));
      out.replaceChildren(...nodes);
    }

    return { destroy() { life.abort(); if (run) run.abort(); } };
  }

  function markdown({ A, B, groups, minor }) {
    const name = (p) => p.ts ? `<${viewUrl(p.ts, p.url)}>` : `<${p.url}> (page ouverte)`;
    const code = (s) => '`' + String(s || '').replace(/`/g, "'") + '`';
    const line = (r) => '- ' + ({ '-': 'Disparu', '~': 'Modifié', '+': 'Ajouté', '?': 'Trouvé' })[r.op] + ' : ' + (r.label ? r.label + ' ' : '') + (r.op === '~' ? code(r.a) + ' → ' + code(r.b) : code(r.op === '+' ? r.b : r.a))
      + (r.words ? ' ' + code(r.words) : r.kind === 'contact' && r.href ? ` <${r.href}>` : '');
    return ['# Comparaison avec la Wayback Machine', '', '- Avant : ' + name(A), '- Après : ' + name(B),
      ...groups.flatMap((g) => ['', '## ' + g.name, '', ...g.rows.map(line)]),
      ...[[A, B], [B, A]].flatMap(([p, o]) => { const l = p.found ? scriptRows(p.found, o) : []; return l.length ? ['', '## Dans les scripts archivés, absent de l\'autre version', '', ...l.map(line)] : []; }),
      ...(minor.length ? ['', '## Nombres et dates seulement', '', ...minor.map(line)] : [])].join('\n') + '\n';
  }

  root.UATU_ARCHDIFF = { listUrl, parseCaptures, mergeCaptures, spread, textLink, decodeBytes, resolve, urlKey, mask, cfMail, extract, diffTexts, compare, diffWords, checkText, scanScript, scriptRows, markdown, mount };
})(typeof self !== 'undefined' ? self : globalThis);
