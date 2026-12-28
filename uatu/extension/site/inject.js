// Uatu — fonction injectée dans la page analysée (et ses iframes).
// Elle est passée à scripting.executeScript({ func }) : elle doit rester autonome et synchrone.
// Elle ne modifie pas la page.
function uatuCollectPage(opts) {
  const LIMIT = (opts && opts.limit) || 1000;
  const SNIP = (opts && opts.snippet) || 400;
  const clip = (s, n) => { s = String(s == null ? '' : s); n = n || SNIP; return s.length > n ? s.slice(0, n) + '…' : s; };

  function cssPath(el) {
    if (!(el instanceof Element)) return '';
    const parts = [];
    while (el && el.nodeType === 1 && parts.length < 40) {
      let p = el.localName;
      if (el.id) { parts.unshift(p + '#' + CSS.escape(el.id)); break; }
      const cls = [...el.classList].slice(0, 2).map((c) => '.' + CSS.escape(c)).join('');
      p += cls;
      const parent = el.parentElement;
      if (parent) {
        const same = [...parent.children].filter((c) => c.localName === el.localName);
        if (same.length > 1) p += ':nth-of-type(' + (same.indexOf(el) + 1) + ')';
      }
      parts.unshift(p);
      el = parent;
    }
    return parts.join(' > ');
  }

  const isVisible = (el) => {
    if (!el || el.nodeType !== 1) return false;
    if (el.checkVisibility) return el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    const cs = getComputedStyle(el);
    return el.getClientRects().length > 0 && cs.visibility !== 'hidden' && parseFloat(cs.opacity) !== 0;
  };
  const htmlSnippet = (el) => clip((el && el.outerHTML) || '', 600);
  // Emplacement d'une trouvaille : de quoi la retrouver et la montrer dans la page.
  const locOf = (el, kind) => el && el.nodeType === 1 ? { path: cssPath(el), hidden: !isVisible(el), kind: kind || '', html: htmlSnippet(el) } : null;

  // 1. Commentaires HTML présents dans le DOM actuel
  const comments = [];
  const commentParents = [];
  const walker = document.createTreeWalker(document, NodeFilter.SHOW_COMMENT);
  let c;
  while ((c = walker.nextNode()) && comments.length < LIMIT) {
    const text = c.nodeValue.trim();
    if (!text) continue;
    comments.push({ text: clip(text, 4000), where: c.parentElement ? cssPath(c.parentElement) : '(document)', hidden: c.parentElement ? !isVisible(c.parentElement) : false });
    commentParents.push(c.parentElement);
  }

  // 2. Éléments masqués
  const hidden = [];
  const reported = new Set();
  const SKIP = new Set(['script', 'style', 'link', 'meta', 'head', 'title', 'base', 'br', 'wbr', 'svg', 'path', 'source', 'track', 'param']);
  const isUnderReported = (el) => { for (let p = el.parentElement; p; p = p.parentElement) if (reported.has(p)) return true; return false; };
  const vw = window.innerWidth, docW = document.documentElement.scrollWidth;

  function reasonFor(el, cs) {
    if (el.localName === 'input' && (el.type || '').toLowerCase() === 'hidden') return 'input type=hidden';
    if (el.hasAttribute('hidden')) return 'attribut hidden';
    if (cs.display === 'none') return 'display:none';
    if (cs.visibility === 'hidden' || cs.visibility === 'collapse') return 'visibility:' + cs.visibility;
    if (parseFloat(cs.opacity) === 0) return 'opacity:0';
    if (cs.contentVisibility === 'hidden') return 'content-visibility:hidden';
    if (parseFloat(cs.fontSize) === 0 && el.textContent.trim()) return 'font-size:0';
    const clipPath = cs.clipPath || '';
    if ((cs.clip && cs.clip.replace(/\s/g, '') === 'rect(0px,0px,0px,0px)') || /inset\(50%|inset\(100%|circle\(0/.test(clipPath)) return 'clip (masqué visuellement)';
    if (cs.position === 'absolute' || cs.position === 'fixed') {
      const r = el.getBoundingClientRect();
      if (r.right + window.scrollX < 0 || r.bottom + window.scrollY < 0 || r.left + window.scrollX > Math.max(vw, docW) + 500) return 'positionné hors écran';
      if (r.width <= 1 && r.height <= 1 && el.textContent.trim()) return 'taille ≤ 1px';
    }
    if (cs.color && cs.color === cs.backgroundColor && el.textContent.trim() && el.children.length === 0) return 'texte de même couleur que le fond';
    if (el.getAttribute('aria-hidden') === 'true' && el.textContent.trim() && el.children.length === 0 && el.textContent.trim().length > 20) return 'aria-hidden=true';
    return null;
  }

  const all = document.body ? document.body.querySelectorAll('*') : [];
  for (const el of all) {
    if (hidden.length >= LIMIT) break;
    const tag = el.localName;
    if (SKIP.has(tag) || el.closest('svg')) continue;
    if (tag === 'template' || tag === 'noscript') {
      const t = tag === 'template' ? (el.innerHTML || '') : el.textContent;
      if (t.trim()) { hidden.push({ tag, reason: '<' + tag + '>', path: cssPath(el), text: clip(t.trim()), attrs: {} }); reported.add(el); }
      continue;
    }
    if (isUnderReported(el)) continue;
    const cs = getComputedStyle(el);
    const reason = reasonFor(el, cs);
    if (!reason) continue;
    const text = ((cs.display !== 'none' && el.innerText) || el.textContent || '').trim();
    const attrs = {};
    for (const a of ['id', 'name', 'value', 'href', 'src', 'alt', 'title', 'class', 'content', 'data-src']) {
      const v = el.getAttribute(a);
      if (v) attrs[a] = clip(v, 300);
    }
    // On ignore le bruit : éléments vides sans attribut parlant.
    const meaningful = text || tag === 'input' || tag === 'img' || tag === 'a' || tag === 'iframe' || attrs.value || attrs.href || attrs.src || attrs['data-src'];
    if (!meaningful) continue;
    hidden.push({ tag, reason, path: cssPath(el), text: clip(text), attrs, html: htmlSnippet(el) });
    reported.add(el);
  }

  // 3. Scripts
  const inlineScripts = [];
  const externalScripts = [];
  for (const s of document.scripts) {
    const type = s.type || 'text/javascript';
    if (s.src) { externalScripts.push({ src: s.src, type, async: s.async, defer: s.defer, integrity: s.integrity || '' }); continue; }
    const code = s.textContent || '';
    if (!code.trim()) continue;
    inlineScripts.push({ type, length: code.length, code: clip(code, 200000), path: cssPath(s.parentElement || s), id: s.id || '', nonce: s.nonce ? 'oui' : '' });
  }

  // 4. Méta-données utiles
  const meta = [];
  for (const m of document.querySelectorAll('meta')) {
    const k = m.getAttribute('name') || m.getAttribute('property') || m.getAttribute('http-equiv') || m.getAttribute('itemprop') || (m.getAttribute('charset') ? 'charset' : '');
    const v = m.getAttribute('content') || m.getAttribute('charset') || '';
    if (k || v) meta.push({ key: k, value: clip(v, 1000) });
  }

  // 5. Adresses mail et numéros de téléphone (texte visible, texte masqué, liens, attributs, commentaires)
  const contacts = (function () {
    const emails = new Map(), phones = new Map();
    const add = (map, key, value, src, el) => {
      if (!key) return;
      let e = map.get(key);
      if (!e) { if (map.size >= LIMIT) return; e = { value, sources: [], locs: [] }; map.set(key, e); }
      if (!e.sources.includes(src)) e.sources.push(src);
      if (el && e.locs.length < 6) {
        const l = locOf(el, src);
        if (l && !e.locs.some((x) => x.path === l.path)) e.locs.push(l);
      }
    };
    const BAD_TLD = /\.(png|jpe?g|gif|svg|webp|avif|ico|css|js|mjs|json|map|woff2?|ttf|mp4|webm)$/i;
    const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}/g;
    // Forme camouflée : « jean [at] site [dot] fr », « jean(arobase)site(point)fr »
    const OBF = /([A-Za-z0-9._%+-]+)\s*[\[({<]\s*(?:at|arobase|@)\s*[\])}>]\s*([A-Za-z0-9-]+(?:\s*[\[({<]\s*(?:dot|point|\.)\s*[\])}>]\s*[A-Za-z0-9-]+)+)/gi;
    // --- début fonctions pures contacts (testées hors navigateur : tests/contacts.mjs) ---
    // Clé d'un numéro : « 02 61 91 04 13 », « +33 2 61 91 04 13 », « 0033 (0)2… » et « tel:+33261910413 » sont le même
    // numéro français (0 + 9 chiffres). Les autres pays ne sont pas fusionnés : sans indicatif, on ne peut pas être sûr.
    const phoneKey = (raw) => {
      const k = String(raw).replace(/[^\d+]/g, '').replace(/^00/, '+').replace(/(?!^)\+/g, '');
      const fr = k.match(/^\+330?([1-9]\d{8})$/);
      return fr ? '0' + fr[1] : k;
    };
    // Texte de deux balises collées (« <span>Directrice</span><a>a.dupont@…</a> ») : innerText donne
    // « Directricea.dupont@… ». Le passage sur les nœuds texte repère où commence chaque nœud ; un mail dont la partie
    // avant @ chevauche deux nœuds (lettre ou chiffre des deux côtés) est coupé au début du second. glued → mail coupé.
    function cutAtNode(text, bounds, m) {
      const at = m.index + m[0].indexOf('@');
      let cut = -1;
      for (const b of bounds) { if (b > m.index && b < at) cut = b; else if (b >= at) break; }
      if (cut < 0 || !/[A-Za-z0-9]/.test(text[cut - 1]) || !/[A-Za-z0-9]/.test(text[cut])) return null;
      return text.slice(cut, m.index + m[0].length);
    }
    // --- fin fonctions pures contacts ---
    const glued = new Map();
    function emailsIn(text, src, el, bounds) {
      if (!text) return;
      for (const m of text.matchAll(EMAIL)) {
        let v = m[0];
        if (bounds) {
          const cut = cutAtNode(text, bounds, m);
          if (cut) { glued.set(v.replace(/^[._%+-]+|[._-]+$/g, '').toLowerCase(), cut); v = cut; }
        } else if (glued.has(v.replace(/^[._%+-]+|[._-]+$/g, '').toLowerCase())) v = glued.get(v.replace(/^[._%+-]+|[._-]+$/g, '').toLowerCase());
        v = v.replace(/^[._%+-]+|[._-]+$/g, '');
        if (BAD_TLD.test(v) || /^[0-9a-f]{24,}@/i.test(v)) continue; // fichiers @2x, identifiants techniques
        add(emails, v.toLowerCase(), v, src, el);
      }
      for (const m of text.matchAll(OBF)) {
        const v = m[1] + '@' + m[2].replace(/\s*[\[({<]\s*(?:dot|point|\.)\s*[\])}>]\s*/gi, '.');
        add(emails, v.toLowerCase(), v, src + ' (camouflé)', el);
      }
    }
    // Téléphones : préfixe international (+ ou 00) ou 0 initial, séparateurs usuels. Les faux positifs fréquents
    // (IBAN, SIRET, n° de commande/suivi/série, ISBN, dates, prix, versions…) sont écartés par la forme et le contexte.
    // --- début détection téléphone (testée hors navigateur par extraction de ce bloc) ---
    const PHONE = /(?:\+|00)[1-9]\d{0,2}[\s.\-\u00a0]?(?:\(0\)[\s.\-\u00a0]?)?(?:\(?\d{1,4}\)?[\s.\-\u00a0]?){2,6}\d{1,4}|\(?0\d{1,4}\)?(?:[\s.\-\u00a0]?\d{2,4}){2,5}/g;
    // Mots juste avant le nombre qui disent que ce n'est pas un numéro de téléphone
    const PHONE_NEG = /(?:^|[^a-zà-ÿ])(siret|siren|tva\b|vat\b|iban|bic\b|swift|rcs\b|rib\b|compte|account|commande|order\b|facture|invoice|devis|r[ée]f[ée]rence|r[ée]f\b|n[°ºo]\s*(?:de\s+)?(?:s[ée]rie|lot|client|dossier|suivi|colis|commande|contrat|police|licence|agr[ée]ment)|serial\b|s\/n|isbn|issn|ean\b|gtin|upc\b|sku\b|asin\b|imei\b|lot\b|batch|client|customer|dossier|suivi|tracking|colis|parcel|ticket|id\b|identifiant|uuid|version|build\b|v\d|ver\.|prix|price|montant|amount|total\b|tarif|€|\$|£|eur\b|usd\b|lat(?:itude)?\b|lon(?:g|gitude)?\b|lng\b|coord|gps\b|timestamp|epoch\b|date\b|hash\b|code\s+postal|zip\b|cp\b|naf\b|ape\b|siège|capital|immatricul|plaque|vin\b)[^\n\d]{0,20}$/i;
    const PHONE_POS = /(?:^|[^a-zà-ÿ])(t[ée]l[ée]?phone|t[ée]l\b|t[ée]l\.|tel\b|phone|fax|mobile|portable|gsm|cell|appel|call|whatsapp|joindre|contact|standard|hotline|sms|☎|📞)[^\n\d]{0,20}$/i;
    function phoneOk(text, idx, raw, hint) {
      const digits = raw.replace(/\D/g, '');
      const intl = /^(\+|00)/.test(raw);
      if (digits.length < 9 || digits.length > (intl ? 15 : 12)) return false;
      if (/^(\d)\1+$/.test(digits) || /^0?123456789/.test(digits) && digits.length < 10) return false;
      if (/^(19|20)\d{2}[\s.\-/](0[1-9]|1[0-2])[\s.\-/]\d{2}/.test(raw)) return false;               // date AAAA-MM-JJ
      if (/^(0[1-9]|[12]\d|3[01])[\s.\-/](0[1-9]|1[0-2])[\s.\-/](19|20)\d{2}/.test(raw)) return false; // date JJ.MM.AAAA
      if (/^\d{1,3}(\.\d{1,3}){3}$/.test(raw)) return false;                                         // adresse IP
      if (/^0\d*\.\d+$/.test(raw) || /\d\.\d{5,}/.test(raw)) return false;                             // décimal / coordonnée
      const before = text.slice(Math.max(0, idx - 40), idx), after = text.slice(idx + raw.length, idx + raw.length + 6);
      // Collé à des lettres/chiffres, ou suite d'un nombre plus long (IBAN, SIRET, ISBN…) : pas un numéro
      if (/\w$/.test(before) || /^\w/.test(after)) return false;
      // (séparateur sur la même ligne seulement : une liste de numéros, un par ligne, reste valable)
      if ((!intl && /\d[ .\-\u00a0/]$/.test(before)) || /^[ .\-\u00a0]\d/.test(after)) return false;
      if (/[€$£]|^[\s\u00a0]*(€|eur|usd|\$|£|%|km|kg|ko|mo|go|px|ms)\b/i.test(after.slice(0, 5))) return false;
      const pos = PHONE_POS.test(before) || /phone|tel|mobile|fax|whatsapp/i.test(hint || '');
      if (!pos && PHONE_NEG.test(before)) return false;
      // Sans préfixe ni séparateur (« 0612345678 ») : seulement un mobile FR ou avec un mot comme « tél » à côté
      if (!intl && /^\d+$/.test(raw) && !pos && !/^0[67]\d{8}$/.test(digits)) return false;
      return true;
    }
    // --- fin détection téléphone ---
    function phonesIn(text, src, el, hint) {
      if (!text) return;
      for (const m of text.matchAll(PHONE)) {
        const raw = m[0].trim();
        if (!phoneOk(text, m.index + m[0].indexOf(raw), raw, hint)) continue;
        add(phones, phoneKey(raw), raw.replace(/\s+/g, ' '), src, el);
      }
    }
    const body = document.body;
    if (body) {
      // Texte présent dans le DOM mais pas affiché (hors scripts/styles)
      // Nœuds texte joints par un espace : sinon deux cellules voisines (« jean » | « @site.fr ») formeraient un faux mail.
      const parts = [];
      const tw = document.createTreeWalker(body, NodeFilter.SHOW_TEXT, { acceptNode: (n) => n.parentElement && n.parentElement.closest('script,style,template,noscript') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
      // Dans un même bloc (ex. « jean<b>@</b>site.fr »), les morceaux restent collés.
      const BLOCK = 'td,th,tr,li,p,div,dd,dt,section,article,header,footer,aside,nav,h1,h2,h3,h4,h5,h6,address,pre,blockquote,ul,ol,table,form,label,option,button,figcaption';
      let prevBlock = null, len = 0;
      const bounds = []; // début de chaque nœud texte collé au précédent (même bloc)
      for (let n, i = 0; (n = tw.nextNode()) && i < 200000; i++) {
        const block = n.parentElement.closest(BLOCK);
        const piece = (block !== prevBlock ? ' ' : '') + n.nodeValue;
        if (block === prevBlock && len) bounds.push(len);
        parts.push(piece); len += piece.length;
        prevBlock = block;
      }
      const allText = parts.join('');
      // Ordre : d'abord la lecture par nœuds (qui note les mails collés), puis le texte affiché, puis le texte masqué
      for (const m of allText.matchAll(EMAIL)) { const c = cutAtNode(allText, bounds, m); if (c) glued.set(m[0].replace(/^[._%+-]+|[._-]+$/g, '').toLowerCase(), c); }
      const vis = body.innerText || '';
      emailsIn(vis, 'texte'); phonesIn(vis, 'texte');
      emailsIn(allText, 'texte masqué', null, bounds); phonesIn(allText, 'texte masqué');
      for (const t of body.querySelectorAll('template')) { emailsIn(t.innerHTML, '<template>', t); phonesIn(t.content ? t.content.textContent : '', '<template>', t); }
    }
    for (const a of document.querySelectorAll('a[href^="mailto:" i]')) {
      const v = decodeURIComponent(a.getAttribute('href').slice(7).split('?')[0]);
      for (const one of v.split(',')) if (one.includes('@')) add(emails, one.trim().toLowerCase(), one.trim(), 'lien mailto', a);
    }
    for (const a of document.querySelectorAll('a[href^="tel:" i], a[href^="sms:" i], a[href*="wa.me/" i], a[href^="callto:" i]')) {
      const href = decodeURIComponent(a.getAttribute('href'));
      const raw = href.replace(/^(tel|sms|callto):/i, '').replace(/^.*wa\.me\//i, '+').split(/[?;]/)[0];
      const digits = raw.replace(/[^\d+]/g, '');
      if (digits.replace(/\D/g, '').length >= 6) add(phones, phoneKey(digits), raw, 'lien ' + href.split(':')[0].toLowerCase().replace(/^https?/, 'whatsapp'), a);
    }
    // Attributs (value, content, title, alt, data-*), y compris meta et inputs cachés
    for (const el of document.querySelectorAll('*')) {
      for (const at of el.attributes) {
        const n = at.name;
        if (n === 'href' || n === 'src' || n === 'style' || n === 'class' || n === 'd') continue;
        if (n === 'value' || n === 'content' || n === 'title' || n === 'alt' || n === 'placeholder' || n === 'aria-label' || n.startsWith('data-')) {
          emailsIn(at.value, 'attribut ' + n, el);
          if (n !== 'content' || el.localName === 'meta') phonesIn(at.value, 'attribut ' + n, el, n);
        }
      }
    }
    comments.forEach((c, i) => { emailsIn(c.text, 'commentaire HTML', commentParents[i]); phonesIn(c.text, 'commentaire HTML', commentParents[i]); });
    // Scripts : mails seulement (les longues suites de chiffres y sont presque toujours des identifiants)
    for (const sc of document.scripts) if (!sc.src) emailsIn(sc.textContent, 'script', sc);
    // Texte : on retrouve les nœuds texte qui contiennent la valeur, pour savoir où elle est et si elle est masquée.
    if (body) {
      const texts = [];
      const tw = document.createTreeWalker(body, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement && /^(script|style|noscript|template)$/.test(n.parentElement.localName)) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
      let tn;
      while ((tn = tw.nextNode()) && texts.length < 20000) if (tn.data.trim()) texts.push(tn);
      const locate = (map, needleOf) => {
        for (const e of map.values()) {
          if (!e.sources.some((x) => x.startsWith('texte'))) continue;
          const needle = needleOf(e);
          for (const n of texts) {
            if (e.locs.length >= 6) break;
            if (!needleMatch(n.data, needle)) continue;
            const l = locOf(n.parentElement);
            if (!l || e.locs.some((x) => x.path === l.path)) continue;
            l.kind = l.hidden ? 'texte masqué' : 'texte';
            l.text = needle.raw;
            e.locs.push(l);
          }
        }
      };
      const needleMatch = (data, nd) => nd.digits ? data.replace(/\D/g, '').includes(nd.digits) && /\d/.test(data) : data.toLowerCase().includes(nd.raw.toLowerCase());
      locate(emails, (e) => ({ raw: e.value.split('@')[0].length > 2 && !e.sources.some((x) => x.includes('camouflé')) ? e.value : e.value.split('@')[0] }));
      locate(phones, (e) => ({ raw: e.value, digits: e.value.replace(/\D/g, '').slice(-8) }));
    }
    const out = (map) => [...map.values()].map((e) => {
      // « texte masqué » n'a de sens que si l'élément n'apparaît pas aussi dans le texte visible
      e.sources = e.sources.filter((x) => !(x.startsWith('texte masqué') && e.sources.includes(x.replace('texte masqué', 'texte'))));
      return e;
    });
    return { emails: out(emails), phones: out(phones) };
  })();

  // 6. Liens sortants (réseaux sociaux et autres sites : le classement se fait dans le panneau)
  const links = [];
  const seenLinks = new Map();
  for (const a of document.querySelectorAll('a[href], area[href]')) {
    let href;
    try { href = new URL(a.getAttribute('href'), document.baseURI); } catch (e) { continue; }
    if (!/^https?:$/.test(href.protocol)) continue;
    href.hash = '';
    const key = href.href;
    let e = seenLinks.get(key);
    if (!e) {
      if (links.length >= LIMIT) break;
      e = { href: key, host: href.hostname.replace(/^www\./, ''), texts: [], locs: [], rel: a.getAttribute('rel') || '' };
      seenLinks.set(key, e); links.push(e);
    }
    const t = (a.innerText || a.textContent || a.getAttribute('aria-label') || a.getAttribute('title') || '').replace(/\s+/g, ' ').trim();
    if (t && e.texts.length < 3 && !e.texts.includes(clip(t, 120))) e.texts.push(clip(t, 120));
    if (e.locs.length < 4) { const l = locOf(a, 'lien'); if (l) { l.text = t.slice(0, 80); e.locs.push(l); } }
  }

  // 7. Iframes (adresse seulement : sert à repérer les agendas Google intégrés)
  const iframes = [...document.querySelectorAll('iframe[src]')].slice(0, 200).map((f) => { try { return new URL(f.getAttribute('src'), document.baseURI).href; } catch (e) { return ''; } }).filter(Boolean);

  // 8. Identifiants cachés : moteur du site, fiche JSON-LD, dates écrites dans le code, ID de comptes et traceurs.
  //    Lecture du DOM déjà chargé uniquement. Chaque trouvaille garde un extrait de sa source.
  const ids = (function () {
    const out = { tech: [], jsonld: [], dates: [], accounts: [] };
    const html = (document.documentElement.outerHTML || '').slice(0, 4000000);
    const around = (text, i, len, n) => { n = n || 90; const a = Math.max(0, i - n), b = Math.min(text.length, i + len + n); return (a ? '…' : '') + text.slice(a, b).replace(/\s+/g, ' ') + (b < text.length ? '…' : ''); };
    const startTag = (el) => { const m = (el.outerHTML || '').match(/^<[^>]*>/); return clip(m ? m[0] : el.outerHTML, 400); };
    // Moteur / CMS
    const tech = new Map();
    const addTech = (name, src) => { if (!tech.has(name)) tech.set(name, { name, sources: [] }); const t = tech.get(name); if (!t.sources.includes(src)) t.sources.push(src); };
    for (const m of document.querySelectorAll('meta[name="generator" i]')) if (m.content) addTech(m.content.trim(), 'balise meta generator');
    const HINTS = [[/\/wp-(content|includes)\//, 'WordPress'], [/cdn\.shopify\.com|Shopify\.theme/, 'Shopify'], [/static\.wixstatic\.com|wix-bolt|_wixCIDX/, 'Wix'], [/squarespace(-cdn)?\.com/, 'Squarespace'], [/\/sites\/(default|all)\/(files|modules|themes)\//, 'Drupal'], [/\/media\/jui\/|\/components\/com_/, 'Joomla'], [/ghost\.io|content\/images\/size\//, 'Ghost'], [/__NEXT_DATA__|\/_next\/static\//, 'Next.js'], [/__NUXT__|\/_nuxt\//, 'Nuxt'], [/webflow\.(com|io)|data-wf-page/, 'Webflow'], [/prestashop/i, 'PrestaShop'], [/\/static\/version\d+\/frontend\//, 'Magento'], [/gatsby-/, 'Gatsby'], [/blogger\.com|blogspot\./, 'Blogger'], [/framerusercontent|framer\.com\/m\//, 'Framer']];
    for (const [re, name] of HINTS) if (re.test(html)) addTech(name, 'chemins de fichiers typiques');
    out.tech = [...tech.values()];

    // Fiche JSON-LD : une entrée par objet principal ; les objets imbriqués (adresse, auteur…) sont mis à plat en texte lisible.
    const DATE_KEY = /(date|time|created|creat|publish|modif|updat|upload|posted|birth|founded|since|start|end)/i;
    const flatten = (v, depth) => {
      if (v == null) return '';
      if (typeof v !== 'object') return String(v);
      if (Array.isArray(v)) return v.map((x) => flatten(x, depth + 1)).filter(Boolean).join(' · ');
      if (depth > 4) return '';
      const t = [].concat(v['@type'] || '').join(',');
      if (/PostalAddress/i.test(t)) return [v.streetAddress, [v.postalCode, v.addressLocality].filter(Boolean).join(' '), v.addressRegion, flatten(v.addressCountry, depth + 1)].filter(Boolean).join(', ');
      if (/GeoCoordinates/i.test(t)) return [v.latitude, v.longitude].filter((x) => x != null).join(', ');
      if (v.name || v.url || v['@id']) return [typeof v.name === 'string' ? v.name : '', v.url || v['@id'] || ''].filter(Boolean).join(' — ');
      return Object.entries(v).filter(([k, x]) => !k.startsWith('@') && x != null && typeof x !== 'object').map(([k, x]) => k + ' : ' + x).join(', ');
    };
    for (const sc of document.querySelectorAll('script[type="application/ld+json" i]')) {
      let data; try { data = JSON.parse(sc.textContent); } catch (e) { out.jsonld.push({ type: '(JSON illisible)', name: '', fields: [], raw: clip(sc.textContent, 20000) }); continue; }
      const tops = [].concat(Array.isArray(data) ? data : (data && data['@graph']) ? data['@graph'] : data).filter((x) => x && typeof x === 'object');
      for (const n of tops.slice(0, 30)) {
        const type = [].concat(n['@type'] || '?').join(', ');
        const fields = [];
        for (const [k, v] of Object.entries(n)) {
          if (k === '@context' || k === '@type' || k === 'name') continue;
          const txt = clip(flatten(v, 0), 500);
          if (txt) fields.push([k, txt]);
        }
        const walkDates = (o, path, depth) => {
          if (!o || typeof o !== 'object' || depth > 5) return;
          for (const [k, v] of Object.entries(o)) {
            if (v && typeof v === 'object') walkDates(v, path.concat(k), depth + 1);
            else if (v != null && DATE_KEY.test(k) && out.dates.length < 300) out.dates.push({ value: String(v), key: k, where: 'jsonld', detail: type, snippet: JSON.stringify({ [path.concat(k).join('.')]: v }) });
          }
        };
        walkDates(n, [], 0);
        out.jsonld.push({ type, name: clip([n.name, n.headline, n.title].find((x) => typeof x === 'string') || '', 200), fields: fields.slice(0, 40), raw: clip(JSON.stringify(n, null, 2), 20000) });
      }
    }

    // Dates écrites dans le code : <time datetime>, attributs data-*, variables des scripts inline (createdOn, upload_date…)
    for (const t of document.querySelectorAll('time[datetime]')) if (out.dates.length < 300) out.dates.push({ value: t.getAttribute('datetime'), key: 'datetime', where: 'time', detail: clip((t.textContent || '').trim(), 60), path: cssPath(t), snippet: htmlSnippet(t) });
    for (const el of document.querySelectorAll('*')) {
      if (out.dates.length >= 300) break;
      for (const at of el.attributes) if (/^data-/.test(at.name) && DATE_KEY.test(at.name) && /\d{4}|^\d{10,13}$/.test(at.value)) out.dates.push({ value: at.value, key: at.name, where: 'attr', detail: el.localName, path: cssPath(el), snippet: startTag(el) });
    }
    const DATE_RE = /["']?([A-Za-z_$][\w$]{0,40})["']?\s*[:=]\s*["']?(\d{13}|\d{10}|\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?)(?![\d])/g;
    for (const sc of document.scripts) {
      if (sc.src || /ld\+json/i.test(sc.type)) continue;
      const text = (sc.textContent || '').slice(0, 2000000);
      for (const m of text.matchAll(DATE_RE)) {
        if (out.dates.length >= 300) break;
        if (!DATE_KEY.test(m[1])) continue;
        out.dates.push({ value: m[2], key: m[1], where: 'script', detail: sc.id || '', snippet: around(text, m.index, m[0].length) });
      }
    }

    // ID de comptes et traceurs (cherchés dans le HTML, scripts inline compris)
    const acc = new Map();
    const findEl = (id) => { try { return document.querySelector(['href', 'src', 'content', 'value', 'data-ad-client', 'action'].map((a) => `[${a}*="${id}"]`).join(',')); } catch (e) { return null; } };
    const addAcc = (kind, id, src, idx, len) => {
      const k = kind + ':' + id;
      if (!acc.has(k)) {
        if (acc.size >= 200) return;
        const el = findEl(id);
        acc.set(k, { kind, id, sources: [], snippet: el ? startTag(el) : around(html, idx, len), path: el ? cssPath(el) : '', hidden: el ? !isVisible(el) : false });
      }
      const a = acc.get(k); if (!a.sources.includes(src)) a.sources.push(src);
    };
    const RULES = [
      ['youtube', /\b(UC[\w-]{22})(?![\w-])/g, 'identifiant de chaîne'],
      ['gaia', /maps\/contrib\/(\d{19,22})/g, 'lien vers des avis Google Maps'],
      ['gaia', /gaia[_-]?id["'\\]*\s*[:=]\s*["'\\]*(\d{19,22})/gi, 'champ gaia_id'],
      ['gaia', /plus\.google\.com\/(\d{19,22})/g, 'ancien lien Google+'],
      ['facebook', /facebook\.com\/profile\.php\?(?:[^"'\s<>]*?&(?:amp;)?)?id=(\d{5,20})/g, 'lien profile.php'],
      ['facebook', /facebook\.com\/(?:people\/[^/"'\s<>]+\/)(\d{8,20})/g, 'lien facebook.com/people'],
      ['facebook', /fb:\/\/(?:profile|page)\/(\d{5,20})/g, 'lien fb://'],
      ['facebook', /["'](?:userID|actorID|profile_id|pageID|page_id|owner_id|entity_id)["']\s*:\s*["']?(\d{8,20})/g, 'champ d\'un script'],
      ['facebook', /property=["']fb:(?:page_id|admins|profile_id)["'][^>]*content=["'](\d{5,20})/g, 'balise meta fb:page_id / fb:admins'],
      ['facebook', /content=["'](\d{5,20})["'][^>]*property=["']fb:(?:page_id|admins|profile_id)["']/g, 'balise meta fb:page_id / fb:admins'],
      ['instagram', /["'](?:profilePage_|instagram_id["']\s*:\s*["']?)(\d{5,20})/g, 'champ d\'un script'],
      ['tiktok', /tiktok\.com\/@[\w.]+\/video\/(\d{18,20})/g, 'lien vers une vidéo'],
      ['ga', /\b(UA-\d{4,10}-\d{1,4})\b/g, 'ancien Universal Analytics'],
      ['ga', /\b(G-[A-Z0-9]{8,12})\b/g, 'Google Analytics 4'],
      ['gtm', /\b(GTM-[A-Z0-9]{5,8})\b/g, 'conteneur Tag Manager'],
      ['adsense', /\b(ca-pub-\d{10,20})\b/g, 'compte éditeur AdSense'],
      ['fbpixel', /fbq\(\s*["']init["']\s*,\s*["'](\d{10,20})/g, 'pixel de suivi Facebook']
    ];
    for (const [kind, re, src] of RULES) for (const m of html.matchAll(re)) addAcc(kind, m[1], src, m.index, m[0].length);
    // Adresses IPv4 publiques écrites dans la page (les plages privées et les numéros de version sont écartés)
    const PRIV = /^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|22[4-9]\.|23\d\.|24\d\.|25[0-5]\.)/;
    for (const m of html.matchAll(/(?<![\w.\-/])((?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3})(?![\w.\-])/g)) {
      const before = html.slice(Math.max(0, m.index - 12), m.index);
      if (PRIV.test(m[1]) || /(v|ver|version|rev|build)[\s=:"']*$/i.test(before) || /[?&=]$/.test(before)) continue;
      addAcc('ip', m[1], 'adresse IP écrite dans la page', m.index, m[0].length);
    }
    out.accounts = [...acc.values()];
    return out;
  })();

  // 9. Candidats de localisation (coordonnées, what3words, plus codes, MGRS, liens de cartes) : le décodage se fait dans le panneau.
  const geoText = (function () {
    const out = [], seenGeo = new Set();
    const PRE = /\/\/\/\s?\p{L}|°|\d{1,2}[.,]\d{3,}\s*[NS]?\s*[,;/ ]\s*-?\d{1,3}[.,]\d{3,}|[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2}|\b\d{1,2}[C-X]\s?[A-Z]{2}\s?\d{3,5}\s?\d{3,5}\b|\b\d{1,2}\s?[C-X]\s+\d{6}/u;
    const MAPS = /google\.[a-z.]+\/maps|maps\.google\.|goo\.gl\/maps|maps\.app\.goo\.gl|openstreetmap\.org|maps\.apple\.com|what3words\.com|w3w\.co|geohash\.org|plus\.codes/;
    if (document.body) {
      const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: (n) => n.parentElement && /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(n.parentElement.tagName) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
      let n, guard = 0;
      while ((n = tw.nextNode()) && guard++ < 200000 && out.length < 300) {
        const t = n.nodeValue;
        if (t.length < 6 || !PRE.test(t)) continue;
        const el = n.parentElement;
        // Le texte d'un nœud peut être coupé (ex. <b>48°</b> 51'…) : on lit le bloc parent.
        let block = el;
        for (let up = 0; up < 3 && block.parentElement && block.parentElement !== document.body && (block.textContent || '').length < 80; up++) block = block.parentElement;
        const path = cssPath(block);
        if (seenGeo.has(path)) continue;
        seenGeo.add(path);
        out.push({ text: clip((block.innerText || block.textContent || t), 1500), source: 'texte', path, hidden: !isVisible(block) });
      }
    }
    for (const a of document.querySelectorAll('a[href], area[href]')) {
      if (out.length >= 500) break;
      const href = a.href || '';
      if (MAPS.test(href)) out.push({ text: href, source: 'lien', path: cssPath(a), hidden: !isVisible(a) });
    }
    for (const f of document.querySelectorAll('iframe[src]')) if (MAPS.test(f.src)) out.push({ text: f.src, source: 'carte intégrée', path: cssPath(f), hidden: !isVisible(f) });
    const metaGeo = [];
    for (const m of document.querySelectorAll('meta[name="geo.position" i], meta[name="ICBM" i]')) metaGeo.push(m.content.replace(';', ','));
    const mlat = document.querySelector('meta[property="place:location:latitude"], meta[property="og:latitude"]'), mlon = document.querySelector('meta[property="place:location:longitude"], meta[property="og:longitude"]');
    if (mlat && mlon) metaGeo.push(mlat.content + ', ' + mlon.content);
    for (const v of metaGeo) out.push({ text: v.trim(), source: 'balise meta géo', path: '', hidden: true, meta: true });
    return out;
  })();

  // 10. Candidats « entreprise et crypto » (SIREN/SIRET, TVA, portefeuilles) : la vérification se fait dans le panneau (entities.js).
  const bizText = (function () {
    const out = [], seenB = new Set();
    const PRE = /siren|siret|r\.?c\.?s|\bFR\s?\d{2}\s?\d{3}|\b(bc|ltc|tb|tltc)1[02-9ac-hj-np-z]{11}|\b[13LMDT2mnQ][1-9A-HJ-NP-Za-km-z]{25,34}\b|0x[0-9a-fA-F]{40}|monero|xmr/i;
    if (document.body) {
      const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: (n) => n.parentElement && /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(n.parentElement.tagName) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
      let n, guard = 0;
      while ((n = tw.nextNode()) && guard++ < 200000 && out.length < 200) {
        const t = n.nodeValue;
        if (t.length < 3 || !PRE.test(t)) continue;
        // Le mot-clé (« SIRET : ») et le numéro sont souvent dans deux balises voisines : on lit le bloc parent.
        // Texte masqué : innerText du parent l'ignore, on garde donc son propre élément.
        const own = n.parentElement, ownHidden = !isVisible(own);
        let block = own;
        if (!ownHidden) for (let up = 0; up < 3 && block.parentElement && block.parentElement !== document.body && (block.textContent || '').length < 120; up++) block = block.parentElement;
        const path = cssPath(block);
        if (seenB.has(path)) continue;
        seenB.add(path);
        out.push({ text: clip(((ownHidden ? block.textContent : block.innerText) || block.textContent || t).replace(/\s+/g, ' '), 3000), source: ownHidden ? 'texte masqué' : 'texte', path, hidden: ownHidden || !isVisible(block) });
      }
    }
    // Attributs (data-*, value, title, href de liens bitcoin:/ethereum:)
    for (const a of document.querySelectorAll('a[href^="bitcoin:" i], a[href^="bitcointestnet:" i], a[href^="ethereum:" i], a[href^="litecoin:" i], a[href^="monero:" i]')) out.push({ text: decodeURIComponent(a.getAttribute('href')).replace(/^[a-z]+:/i, (x) => x.toLowerCase().startsWith('monero') ? 'monero ' : 'wallet ').split('?')[0], source: 'lien ' + a.getAttribute('href').split(':')[0].toLowerCase(), path: cssPath(a), hidden: !isVisible(a) });
    return out;
  })();

  return {
    url: location.href,
    title: document.title,
    isTop: window.top === window,
    comments, hidden, inlineScripts, externalScripts, meta, emails: contacts.emails, phones: contacts.phones, links, iframes, ids, geoText, bizText,
    truncated: comments.length >= LIMIT || hidden.length >= LIMIT
  };
}

// Montre un élément dans la page : défile jusqu'à lui et l'encadre quelques secondes.
// Un élément masqué (display:none, hidden, visibility, opacité 0) est affiché temporairement,
// puis remasqué : seule la copie locale de la page change, rien n'est envoyé au site.
function uatuRevealInPage(path, text) {
  let el = null;
  try { el = document.querySelector(path); } catch (e) { /* sélecteur invalide */ }
  if (!el) return { ok: false };
  const vis = (e) => e.checkVisibility ? e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) : e.getClientRects().length > 0;

  // Annule un affichage temporaire précédent
  if (window.__uatuRestore) { try { window.__uatuRestore(); } catch (e) { /* déjà retiré */ } window.__uatuRestore = null; }

  let hidden = false, unhidden = false;
  if (!vis(el)) {
    hidden = true;
    const undo = [];
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      const cs = getComputedStyle(e);
      const prev = e.getAttribute('style');
      let touched = false;
      if (e.hasAttribute('hidden')) { e.removeAttribute('hidden'); undo.push(() => e.setAttribute('hidden', '')); }
      if (cs.display === 'none') { e.style.setProperty('display', e.localName === 'span' || e.localName === 'a' ? 'inline' : 'block', 'important'); touched = true; }
      if (cs.visibility !== 'visible') { e.style.setProperty('visibility', 'visible', 'important'); touched = true; }
      if (parseFloat(cs.opacity) === 0) { e.style.setProperty('opacity', '1', 'important'); touched = true; }
      if (touched) undo.push(() => { if (prev === null) e.removeAttribute('style'); else e.setAttribute('style', prev); });
    }
    window.__uatuRestore = () => undo.forEach((f) => f());
    unhidden = vis(el);
  }
  let target = el;
  while (target && target !== document.documentElement && !vis(target)) target = target.parentElement;
  if (!target || target === document.documentElement) target = document.body;
  target.scrollIntoView({ block: 'center', inline: 'nearest' });

  // Sélection du texte cherché dans la cible
  if (text) {
    const tw = document.createTreeWalker(target, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = tw.nextNode())) {
      const i = n.data.toLowerCase().indexOf(String(text).toLowerCase());
      if (i >= 0) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + String(text).length); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); break; }
    }
  }

  const old = document.getElementById('uatu-reveal-host');
  if (old) old.remove();
  const host = document.createElement('div');
  host.id = 'uatu-reveal-host';
  host.style.cssText = 'position:absolute;top:0;left:0;width:0;height:0;z-index:2147483647;pointer-events:none;';
  const root = host.attachShadow({ mode: 'closed' });
  const r = target.getBoundingClientRect();
  const box = document.createElement('div');
  box.style.cssText = `position:absolute;left:${r.left + scrollX - 4}px;top:${r.top + scrollY - 4}px;width:${r.width + 8}px;height:${r.height + 8}px;` +
    'border:3px solid #d0456a;border-radius:6px;background:rgba(208,69,106,.10);transition:opacity .4s;';
  const tag = document.createElement('div');
  tag.textContent = !hidden ? 'Uatu' : unhidden ? 'Uatu : élément masqué, affiché temporairement' : 'Uatu : élément masqué à l\'intérieur de ce bloc';
  // Étiquette toujours visible, même si le haut du cadre sort de l'écran
  const labelTop = Math.max(r.top, 8) + scrollY - (r.top >= 30 ? 26 : 0);
  tag.style.cssText = `position:absolute;left:${Math.max(r.left, 4) + scrollX}px;top:${labelTop}px;background:#d0456a;color:#fff;font:600 12px -apple-system,system-ui,sans-serif;padding:4px 8px;border-radius:5px;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,.3);transition:opacity .4s;`;
  root.append(box, tag);
  document.documentElement.append(host);
  const DURATION = hidden ? 6000 : 3500;
  setTimeout(() => {
    box.style.opacity = '0'; tag.style.opacity = '0';
    setTimeout(() => { host.remove(); if (window.__uatuRestore) { window.__uatuRestore(); window.__uatuRestore = null; } }, 450);
  }, DURATION);
  return { ok: true, hidden, unhidden };
}
