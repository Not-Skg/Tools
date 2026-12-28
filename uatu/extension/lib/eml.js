// Uatu — lecture d'un mail .eml (UATU_EML). Logique pure : rien n'est exécuté, chargé ni envoyé.
// parse(octets) → { headers, parts, bodies, attachments… } ; analyze(mail) → trajet, IP d'origine, authentification, incohérences ;
// readHtml(document inerte) → texte affiché, texte caché, liens, contenus distants. Test : node tests/eml.mjs
// Un .eml est un fichier hostile : tout ce qui sort d'ici est du texte, à afficher avec textContent uniquement.
(function (root) {
  'use strict';
  const MAX_PARTS = 400, MAX_DEPTH = 12, MAX_HEADERS = 1500;
  const VD = () => root.UATU_VIEWDNS;
  const reg = (h) => VD().registrable(String(h || '').toLowerCase().replace(/\.$/, ''));

  // ---------- Octets et jeux de caractères ----------
  const latin1 = (b) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return s; };
  const toBytes = (s) => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; };
  function utf7(s) {
    return s.replace(/\+([A-Za-z0-9+/]*)-?/g, (m, b) => {
      if (!b) return '+';
      const raw = unbase64(b); let out = '';
      for (let i = 0; i + 1 < raw.length; i += 2) out += String.fromCharCode(raw[i] << 8 | raw[i + 1]);
      return out;
    });
  }
  // UTF-8 valable : gardé quel que soit le jeu annoncé (erreur fréquente) ; sinon le jeu annoncé, sinon windows-1252.
  function decodeText(bytes, charset, warn) {
    const cs = String(charset || '').trim().toLowerCase().replace(/^cp-?(125\d)$/, 'windows-$1');
    if (/^(unicode-1-1-)?utf-7$/.test(cs)) return utf7(latin1(bytes));
    if (!/^(utf-?16|iso-2022)/.test(cs)) { try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes); } catch (e) { /* autre jeu */ } }
    if (cs && !/^(utf-?8|us-ascii|ascii)$/.test(cs)) {
      try { return new TextDecoder(cs).decode(bytes); } catch (e) { if (warn) warn(cs); }
    }
    return new TextDecoder('windows-1252').decode(bytes);
  }
  function unbase64(s) {
    let out = '';
    for (const chunk of s.replace(/[^A-Za-z0-9+/=]+/g, '').split(/=+/)) {
      const c = chunk.length % 4 === 1 ? chunk.slice(0, -1) : chunk;
      if (c) out += atob(c);
    }
    return toBytes(out);
  }
  const unqp = (s) => s.split('\n').map((l, i, t) => i < t.length - 1 ? l.trimEnd() : l).join('\n').replace(/=\r?\n/g, '').replace(/=([0-9A-Fa-f]{2})/g, (m, h) => String.fromCharCode(parseInt(h, 16)));
  function decodeBody(raw, cte) {
    cte = String(cte || '').trim().toLowerCase();
    if (cte === 'base64') return unbase64(raw);
    if (cte === 'quoted-printable') return toBytes(unqp(raw));
    return toBytes(raw);
  }

  // ---------- En-têtes ----------
  // RFC 2047 : =?charset?Q|B?texte?=. Deux mots voisins de même codage sont recollés en octets (un accent peut être coupé en deux).
  function decodeWords(v) {
    const re = /=\?([^?\s]{1,60})\?([QqBb])\?([^?]*)\?=/g;
    let out = '', last = 0, acc = null, m;
    const flush = () => { if (acc) { out += decodeText(toBytes(acc.s), acc.cs); acc = null; } };
    while ((m = re.exec(v))) {
      const gap = v.slice(last, m.index);
      if (!(acc && /^\s*$/.test(gap))) { flush(); out += decodeText(toBytes(gap)); }
      const cs = m[1].split('*')[0].toLowerCase();
      const s = m[2].toUpperCase() === 'B' ? latin1(unbase64(m[3])) : unqp(m[3].replace(/_/g, ' '));
      if (acc && acc.cs === cs) acc.s += s; else { flush(); acc = { cs, s }; }
      last = re.lastIndex;
    }
    flush();
    return out + decodeText(toBytes(v.slice(last)));
  }
  function parseHeaders(text) {
    const out = [];
    for (const line of text.split(/\r\n|\n|\r/)) {
      if (/^[ \t]/.test(line) && out.length) { out[out.length - 1].parts.push(line.trim()); continue; }
      const i = line.indexOf(':');
      if (i < 1 || /[^\x21-\x7e]/.test(line.slice(0, i).trimEnd())) continue;
      if (out.length >= MAX_HEADERS) break;
      out.push({ name: line.slice(0, i).trimEnd(), parts: [line.slice(i + 1).trim()] });
    }
    return out.map((h) => ({ name: h.name, key: h.name.toLowerCase(), raw: h.parts.join(' ').trim().slice(0, 100000) }));
  }
  const get = (hs, k) => { const h = hs.find((x) => x.key === k); return h ? h.raw : ''; };
  const all = (hs, k) => hs.filter((x) => x.key === k).map((x) => x.raw);

  // « type/sous-type; nom="valeur"; nom*0*=utf-8''… » → { value, params }
  function parseParams(raw) {
    const segs = []; let cur = '', q = false;
    for (let i = 0; i < raw.length; i++) {
      const c = raw[i];
      if (q && c === '\\') { cur += c + (raw[++i] || ''); continue; }
      if (c === '"') q = !q;
      if (c === ';' && !q) { segs.push(cur); cur = ''; } else cur += c;
    }
    segs.push(cur);
    const params = {}, multi = {};
    for (const s of segs.slice(1)) {
      const i = s.indexOf('='); if (i < 0) continue;
      const k = s.slice(0, i).trim().toLowerCase();
      let v = s.slice(i + 1).trim();
      if (v[0] === '"') v = v.slice(1, v.endsWith('"') && v.length > 1 ? -1 : undefined).replace(/\\(.)/g, '$1');
      const m = /^([^*]+)\*(?:(\d+)(\*)?)?$/.exec(k);
      if (m) (multi[m[1]] = multi[m[1]] || []).push({ n: +(m[2] || 0), enc: m[2] === undefined || !!m[3], v });
      else if (!(k in params)) params[k] = decodeWords(v);
    }
    for (const [k, list] of Object.entries(multi)) {
      list.sort((a, b) => a.n - b.n);
      let cs = '', bin = '';
      for (const [i, p] of list.entries()) {
        let v = p.v;
        if (i === 0 && p.enc) { const m = /^([^']*)'[^']*'([\s\S]*)$/.exec(v); if (m) { cs = m[1]; v = m[2]; } }
        bin += p.enc ? v.replace(/%([0-9A-Fa-f]{2})/g, (x, h) => String.fromCharCode(parseInt(h, 16))) : v;
      }
      params[k] = decodeText(toBytes(bin), cs);
    }
    return { value: segs[0].trim().toLowerCase(), params };
  }

  // « "Nom" <a@b>, c@d (commentaire) » → [{ name, addr }]
  function parseAddresses(raw) {
    const items = []; let cur = '', q = false, ang = false, par = 0;
    for (let i = 0; i < raw.length; i++) {
      const c = raw[i];
      if (c === '\\' && (q || par)) { cur += c + (raw[++i] || ''); continue; }
      if (c === '"' && !par) q = !q;
      else if (!q) {
        if (c === '(') par++; else if (c === ')' && par) par--;
        else if (c === '<') ang = true; else if (c === '>') ang = false;
        else if ((c === ',' || c === ';') && !ang && !par) { items.push(cur); cur = ''; continue; }
        else if (c === ':' && !ang && !par && !cur.includes('@')) { cur = ''; continue; } // nom de groupe
      }
      cur += c;
    }
    items.push(cur);
    return items.map((s) => {
      s = s.trim().slice(0, 2000); if (!s) return null;
      const j = s.lastIndexOf('<'), k = s.indexOf('>', j);
      let name = '', addr = '';
      if (j >= 0) { addr = s.slice(j + 1, k < 0 ? undefined : k); name = s.slice(0, j); }
      else { const m = /[^\s<>()",;]+@[^\s<>()",;]+/.exec(s); if (m) { addr = m[0]; name = s.replace(m[0], '').replace(/[()]/g, ''); } else name = s; }
      name = decodeWords(name.trim().replace(/^"([\s\S]*)"$/, '$1').replace(/\\(.)/g, '$1')).trim();
      return { name: name.replace(/^'(.*)'$/, '$1'), addr: decodeWords(addr.trim()) };
    }).filter((a) => a && (a.addr || a.name)).slice(0, 500);
  }
  const domainOf = (addr) => { const i = String(addr || '').lastIndexOf('@'); return i < 0 ? '' : addr.slice(i + 1).toLowerCase().replace(/[>\].\s]+$/, ''); };

  // Date RFC 5322 → { ts, off (minutes), offKnown, raw }. Date.parse n'accepte pas les mêmes écritures d'un navigateur à l'autre.
  const MONTHS = 'janfebmaraprmayjunjulaugsepoctnovdec';
  const ZONES = { est: -300, edt: -240, cst: -360, cdt: -300, mst: -420, mdt: -360, pst: -480, pdt: -420, cet: 60, cest: 120, bst: 60, msk: 180, jst: 540 };
  function parseDate(raw) {
    const s = String(raw || '').replace(/\([^()]*\)/g, ' ');
    let d, mo, y, t, m = /(\d{1,2})[\s-]+([A-Za-z]{3})[A-Za-z]*[\s-]+(\d{2,4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?\s*([+-]\d{4}|[A-Za-z]{1,5})?/.exec(s);
    if (m) { d = +m[1]; mo = m[2]; y = +m[3]; t = m.slice(4, 7); }
    else {
      m = /([A-Za-z]{3})\s+(\d{1,2})\s+(\d{1,2}):(\d{2}):(\d{2})\s+(?:([+-]\d{4}|[A-Z]{2,5})\s+)?(\d{4})/.exec(s); // « Wed Dec 23 10:00:00 2026 »
      if (!m) return null;
      d = +m[2]; mo = m[1]; y = +m[7]; t = m.slice(3, 6); m[7] = m[6];
    }
    const mi = MONTHS.indexOf(mo.toLowerCase());
    if (mi < 0 || mi % 3) return null;
    if (y < 100) y += y < 50 ? 2000 : 1900;
    const z = (m[7] || '').toLowerCase();
    let off = 0, offKnown = true;
    if (/^[+-]/.test(z)) { off = (z[0] === '-' ? -1 : 1) * (+z.slice(1, 3) * 60 + +z.slice(3)); if (z === '-0000') offKnown = false; }
    else if (z in ZONES) off = ZONES[z];
    else if (!/^(gmt|ut|utc|z)$/.test(z)) offKnown = false;
    const ts = Date.UTC(y, mi / 3, d, +t[0], +t[1], +(t[2] || 0)) - off * 60000;
    return isNaN(ts) || Math.abs(off) > 900 ? null : { ts, off, offKnown, raw: String(raw).trim() };
  }

  // ---------- Structure MIME ----------
  function splitHead(bin) {
    if (/^\r?\n/.test(bin)) return ['', bin.replace(/^\r?\n/, '')];
    const m = /\r\n\r\n|\n\n|\r\r|\n\r\n/.exec(bin);
    return m ? [bin.slice(0, m.index), bin.slice(m.index + m[0].length)] : [bin, ''];
  }
  function splitMultipart(body, boundary) {
    const sep = '--' + boundary, out = [];
    let i = 0, start = -1;
    while (out.length < MAX_PARTS) {
      const p = body.indexOf(sep, i);
      if (p < 0) break;
      i = p + sep.length;
      if (p && body[p - 1] !== '\n' && body[p - 1] !== '\r') continue;
      const nl = /[^\r\n]*(?:\r\n|\n|\r|$)/g; nl.lastIndex = i;
      const rest = nl.exec(body)[0];
      const end = rest.startsWith('--');
      if (!end && rest.trim()) continue; // autre séparateur qui commence pareil
      if (start >= 0) out.push(body.slice(start, p).replace(/\r?\n$/, ''));
      start = i + rest.length; i = start;
      if (end) return out;
    }
    if (start >= 0 && start < body.length && out.length < MAX_PARTS) out.push(body.slice(start)); // fin manquante : fichier tronqué
    return out;
  }

  function parse(bytes) {
    let bin = latin1(bytes);
    const notes = [];
    if (bin.startsWith('\xEF\xBB\xBF')) bin = bin.slice(3);
    const emlx = /^\s*(\d{1,10})\s*\r?\n(?=[A-Za-z])/.exec(bin); // Mail d'Apple : taille, message, puis une liste de propriétés
    if (emlx) bin = bin.slice(emlx[0].length, emlx[0].length + +emlx[1]);
    if (/^>?From [^\r\n]*\r?\n/.test(bin)) { // boîte mbox
      bin = bin.replace(/^>?From [^\r\n]*\r?\n/, '');
      const next = /\r?\n\r?\nFrom \S+ [^\r\n]*\d{4}[^\r\n]*\r?\n[A-Za-z-]+:/.exec(bin);
      if (next) { bin = bin.slice(0, next.index); notes.push('Ce fichier contient plusieurs mails (boîte mbox) : seul le premier est lu.'); }
    }
    const mail = { headers: [], texts: [], htmls: [], attachments: [], notes, encrypted: false };
    let count = 0;
    const badCs = new Set();
    (function walk(src, depth, inDigest, parentType) {
      const [head, body] = splitHead(src);
      const hs = parseHeaders(head);
      if (!depth) mail.headers = hs;
      if (++count > MAX_PARTS) return;
      const ct = parseParams(get(hs, 'content-type') || (inDigest ? 'message/rfc822' : 'text/plain'));
      const cd = parseParams(get(hs, 'content-disposition'));
      const type = /^[\w.+-]+\/[\w.+-]+$/.test(ct.value) ? ct.value : 'text/plain';
      if (type.startsWith('multipart/') && ct.params.boundary && depth < MAX_DEPTH) {
        if (type === 'multipart/encrypted') mail.encrypted = true;
        const subs = splitMultipart(body, ct.params.boundary);
        if (subs.length) { for (const s of subs) walk(s, depth + 1, type === 'multipart/digest', type); return; }
      }
      const cte = get(hs, 'content-transfer-encoding').split(/[;\s(]/)[0];
      const name = (cd.params.filename || ct.params.name || '').replace(/[\r\n\0]/g, '');
      if ((type === 'text/plain' || type === 'text/html') && cd.value !== 'attachment' && !name) {
        const text = decodeText(decodeBody(body, cte), ct.params.charset, (c) => badCs.add(c));
        if (text.trim()) (type === 'text/html' ? mail.htmls : mail.texts).push(text);
        return;
      }
      if (/pkcs7-mime$/.test(type) && !/signed-data/.test(ct.params['smime-type'] || '')) mail.encrypted = true;
      if (type.startsWith('multipart/') && !body.trim()) return;
      let cache = null;
      const sub = type === 'message/rfc822' ? parseHeaders(splitHead(cte.toLowerCase() === 'base64' ? latin1(decodeBody(body, cte)) : body)[0]) : null;
      const ext = { 'text/calendar': 'ics', 'text/plain': 'txt', 'text/html': 'html', 'message/rfc822': 'eml', 'message/delivery-status': 'txt', 'text/rfc822-headers': 'txt', 'application/pdf': 'pdf', 'image/jpeg': 'jpg' }[type] || (/^(image|audio|video)\/([\w-]+)$/.exec(type) || [])[2] || 'bin';
      mail.attachments.push({
        name: name || ((sub && decodeWords(get(sub, 'subject')).replace(/[/\\:]/g, ' ').trim().slice(0, 80)) || 'sans nom') + '.' + ext,
        named: !!name, type, inline: cd.value === 'inline' || parentType === 'multipart/related',
        cid: get(hs, 'content-id').replace(/^<|>$/g, ''),
        date: cd.params['modification-date'] || cd.params['creation-date'] || '',
        bytes: () => cache || (cache = decodeBody(body, cte))
      });
    })(bin, 0, false, '');
    if (count > MAX_PARTS) notes.push('Plus de ' + MAX_PARTS + ' parties : la suite n\'est pas lue.');
    if (badCs.size) notes.push('Jeu de caractères non reconnu (' + [...badCs].join(', ').slice(0, 80) + ') : des accents peuvent être faux.');
    if (mail.encrypted) notes.push('Le contenu est chiffré : seuls les en-têtes se lisent.');
    return mail;
  }

  // ---------- Adresses IP ----------
  function normIp(s) {
    s = String(s || '').replace(/^IPv6:/i, '').replace(/%.*$/, '');
    const m = /^(?:::ffff:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/i.exec(s);
    if (m) return m.slice(1).every((x) => +x < 256) ? m.slice(1).map(Number).join('.') : '';
    if (!/^[0-9a-f:]{2,39}$/i.test(s) || !s.includes(':') || (s.match(/::/g) || []).length > 1 || /:::/.test(s)) return '';
    const n = s.split(':').filter(Boolean);
    return n.every((x) => x.length <= 4) && (s.includes('::') ? n.length <= 7 : n.length === 8) ? s.toLowerCase() : '';
  }
  // 'public' | 'private' | 'example' | 'reserved'
  function ipKind(ip) {
    if (ip.includes(':')) {
      if (/^2001:0?db8:/.test(ip)) return 'example';
      if (/^2002:/.test(ip)) { const p = ip.split(':'); const v = parseInt(p[1] || '0', 16), w = parseInt(p[2] || '0', 16); return ipKind([v >> 8, v & 255, w >> 8, w & 255].join('.')); } // 6to4 : Gmail y cache ses adresses internes
      return /^(fe[89ab]|f[cd])/.test(ip) || ip === '::1' || ip === '::' ? 'private' : 'public';
    }
    const [a, b, c] = ip.split('.').map(Number);
    if (a === 10 || a === 127 || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b < 128)) return 'private';
    if ((a === 192 && b === 0 && c === 2) || (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113)) return 'example';
    return a === 0 || a >= 224 ? 'reserved' : 'public';
  }
  const routable = (ip) => !!ip && /public|example/.test(ipKind(ip));
  const IP_RE = /(?<![\w.:-])(?:IPv6:)?((?:\d{1,3}\.){3}\d{1,3}|[0-9a-f]{0,4}(?::[0-9a-f]{0,4}){2,7}(?:(?:\d{1,3}\.){3}\d{1,3})?)(?![\w:-]|\.\d)/gi;
  const findIps = (s) => [...String(s).slice(0, 4000).matchAll(IP_RE)].map((m) => normIp(m[1])).filter(Boolean);

  // ---------- Trajet (Received) ----------
  // Découpe hors parenthèses : { from, by, with, id, for } + commentaires de chaque champ.
  function parseReceived(raw) {
    raw = raw.slice(0, 8000);
    let depth = 0, semi = -1;
    const words = []; let cur = '';
    const push = () => { if (cur) words.push(cur); cur = ''; };
    for (let i = 0; i < raw.length; i++) {
      const c = raw[i];
      if (c === '(') { if (!depth) push(); depth++; cur += c; continue; }
      if (c === ')' && depth) { cur += c; if (!--depth) push(); continue; }
      if (!depth && c === ';') { semi = i; push(); break; }
      if (!depth && /\s/.test(c)) push(); else cur += c;
    }
    push();
    const f = {}; let k = '';
    for (const w of words) {
      const lw = w.toLowerCase();
      if (/^(from|by|via|with|id|for)$/.test(lw) && !(lw in f)) { k = lw; f[k] = { v: '', c: [] }; continue; }
      if (!k) continue;
      if (w[0] === '(') f[k].c.push(w.slice(1, w.endsWith(')') ? -1 : undefined)); else f[k].v += (f[k].v ? ' ' : '') + w;
    }
    const from = f.from || { v: '', c: [] };
    const com = from.c.join(' ');
    // Le nom annoncé (HELO) est choisi par l'expéditeur ; l'IP de la connexion est notée par le serveur qui reçoit.
    const helo = (/\bhelo[= ]\[?([^\s\])]+)/i.exec(com) || [])[1] || from.v.split(' ')[0].replace(/^\[|\]$/g, '');
    const seen = com.replace(/\bhelo[= ]\S+/gi, ' ');
    const inCom = findIps(seen), inVal = findIps(from.v);
    const ip = inCom[inCom.length - 1] || inVal[inVal.length - 1] || '';
    const rdns = ((/([\w-]+(?:\.[\w-]+)+)\.?\s*[[(]/.exec(seen + (inCom.length ? '' : ' ' + from.v)) || [])[1] || '').toLowerCase();
    const with_ = f.with ? f.with.v.split(' ')[0] : '';
    const authUser = (/authenticated (?:sender|user)?:?\s*([^\s)]+)/i.exec(raw) || /\bauth(?:enticated)?[=_-](?:sender|user|id)?[=:]?\s*([^\s);]+@[^\s);]+)/i.exec(raw) || [])[1] || '';
    return {
      raw, helo: helo.toLowerCase(), rdns: normIp(rdns) ? '' : rdns, unknown: /\bunknown\b/i.test(seen) || from.v === 'unknown', ip,
      by: (f.by ? f.by.v.split(' ')[0] : '').toLowerCase(), with: with_,
      // Connexion d'une personne qui s'identifie (et non d'un serveur) : ESMTPA/ESMTPSA, page web, « Authenticated sender »
      client: /^(utf8)?e?smtps?a$/i.test(with_) || /^https?/i.test(with_) || !!authUser, authUser,
      for: f.for ? f.for.v.replace(/[<>]/g, '').split(' ')[0] : '',
      date: parseDate(semi >= 0 ? raw.slice(semi + 1) : raw)
    };
  }

  // Serveurs d'envoi de grands fournisseurs : leur IP n'est pas celle de la personne.
  const PROVIDERS = [[/(^|\.)(google|googlemail|gmail)\.com$/, 'Google'], [/(^|\.)(outlook|hotmail|office365|microsoft|exchangelabs)\.com$/, 'Microsoft'], [/(^|\.)(yahoo|yahoodns|aol)\.(com|net)$/, 'Yahoo'], [/(^|\.)(icloud|apple|me)\.com$/, 'Apple'],
    [/(^|\.)(proton|protonmail)\.(ch|me|com)$/, 'Proton'], [/(^|\.)amazonses\.com$/, 'Amazon SES'], [/(^|\.)(sendgrid\.net|sendgrid\.com)$/, 'SendGrid'], [/(^|\.)(mailgun\.(net|org|com))$/, 'Mailgun'], [/(^|\.)(mcsv|mcdlv|rsgsv|mandrillapp)\.(net|com)$/, 'Mailchimp'],
    [/(^|\.)(mailjet\.com|sendinblue\.com|brevo\.com|sender-sib\.com)$/, 'Brevo ou Mailjet'], [/(^|\.)(ovh\.net|ovh\.ca|mail-out\.ovh\.net)$/, 'OVH'], [/(^|\.)(orange|wanadoo|laposte|free|sfr|bbox|proxad)\.(fr|net)$/, 'un fournisseur français'], [/(^|\.)(gmx|ionos|kundenserver|zoho|yandex|mail)\.(com|net|de|ru|eu)$/, 'un fournisseur de mail']];
  const provider = (h) => { for (const [re, n] of PROVIDERS) if (re.test(h || '')) return n; return ''; };

  // SPF, DKIM, DMARC : recopiés des en-têtes, jamais recalculés.
  function parseAuth(hs) {
    const out = { spf: null, dkim: null, dmarc: null, by: '', clientIp: '', signed: [] };
    const lists = [...all(hs, 'authentication-results').map((r) => [r, '']), ...all(hs, 'arc-authentication-results').map((r) => [r.replace(/^\s*i=\d+\s*;/, ''), 'ARC'])];
    for (const [raw, via] of lists) {
      const srv = raw.split(';')[0].trim().split(/\s/)[0];
      const flat = raw.replace(/\([^()]*\)/g, ' ');
      for (const k of ['spf', 'dkim', 'dmarc']) {
        if (out[k]) continue;
        const found = [...flat.matchAll(new RegExp('(?:^|[;\\s])' + k + '=([a-z]+)([^;]*)', 'gi'))].map((m) => ({
          res: m[1].toLowerCase(), by: /=/.test(srv) ? '' : srv, via,
          dom: ((k === 'spf' ? /smtp\.(?:mailfrom|helo)=(\S+)/i : k === 'dkim' ? /header\.(?:d|i)=(\S+)/i : /header\.from=(\S+)/i).exec(m[2]) || [])[1] || '' }));
        if (!found.length) continue;
        out[k] = found.find((x) => x.res === 'pass') || found[0];
        out[k].dom = out[k].dom.replace(/^.*@|["<>]/g, '').toLowerCase();
        if (k === 'dkim') out[k].doms = found.filter((x) => x.res === 'pass').map((x) => x.dom.replace(/^.*@/, '').toLowerCase());
      }
      if (!out.clientIp && !via) out.clientIp = findIps((/designates ([^\s]+) as/i.exec(raw) || /sender ip is ([^\s)]+)/i.exec(raw) || [])[1] || '')[0] || '';
    }
    const rs = get(hs, 'received-spf');
    if (rs) {
      if (!out.spf) out.spf = { res: rs.trim().split(/[\s(]/)[0].toLowerCase(), by: (/receiver=([^\s;]+)/i.exec(rs) || [])[1] || '', via: '', dom: ((/envelope-from="?([^\s;"]+)/i.exec(rs) || /domain of (\S+)/i.exec(rs) || [])[1] || '').replace(/^.*@|[<>]/g, '').toLowerCase() };
      out.clientIp = out.clientIp || findIps((/client-ip=([^\s;]+)/i.exec(rs) || [])[1] || '')[0] || '';
    }
    out.clientIp = out.clientIp || findIps((/\bCIP:([^;\s]+)/.exec(get(hs, 'x-forefront-antispam-report')) || [])[1] || '')[0] || '';
    out.signed = [...new Set(all(hs, 'dkim-signature').map((r) => (/(?:^|;)\s*d=\s*([^;\s]+)/i.exec(r) || [])[1]).filter(Boolean).map((x) => x.toLowerCase()))];
    return out;
  }

  // ---------- Analyse ----------
  const DANGER_EXT = /\.(exe|scr|com|pif|bat|cmd|ps1|vbs?|vbe|js|jse|wsf|hta|lnk|msi|jar|iso|img|vhdx?|dll|cpl|reg|chm|one|app|pkg|dmg|command|scpt|apk|xll|html?|shtml|svg)$/i;
  const BIDI = /[\u202A-\u202E\u2066-\u2069\u200E\u200F]/;
  const lookKey = (d) => d.toLowerCase().replace(/rn/g, 'm').replace(/vv/g, 'w').replace(/0/g, 'o').replace(/[1i|]/g, 'l').replace(/5/g, 's').replace(/3/g, 'e').replace(/-/g, '');
  const oddDomain = (d) => /(^|\.)xn--/.test(d) || /[^\x00-\x7f]/.test(d);
  const day = 86400000;

  function analyze(mail) {
    const hs = mail.headers;
    const a = {};
    a.subject = decodeWords(get(hs, 'subject')).trim();
    a.from = all(hs, 'from').flatMap(parseAddresses);
    a.sender = parseAddresses(get(hs, 'sender'));
    a.replyTo = parseAddresses(get(hs, 'reply-to'));
    a.to = all(hs, 'to').flatMap(parseAddresses); a.cc = all(hs, 'cc').flatMap(parseAddresses); a.bcc = all(hs, 'bcc').flatMap(parseAddresses);
    a.returnPath = (parseAddresses(get(hs, 'return-path'))[0] || {}).addr || '';
    a.date = parseDate(get(hs, 'date'));
    a.dateRaw = get(hs, 'date');
    a.messageId = get(hs, 'message-id').replace(/^<|>$/g, '');
    a.mailer = decodeWords(get(hs, 'x-mailer') || get(hs, 'user-agent') || get(hs, 'x-mimeole'));
    a.receipt = [...new Set(['disposition-notification-to', 'return-receipt-to', 'x-confirm-reading-to'].flatMap((k) => parseAddresses(get(hs, k))).map((x) => x.addr).filter(Boolean))];
    const listed = new Set([...a.to, ...a.cc, ...a.bcc].map((x) => x.addr.toLowerCase()));

    // Trajet : l'en-tête du haut est le dernier ajouté ; on le remet du départ à l'arrivée.
    const hops = all(hs, 'received').slice(0, 60).map(parseReceived).reverse();
    hops.forEach((h, i) => { const p = hops.slice(0, i).reverse().find((x) => x.date); h.delay = h.date && p ? Math.round((h.date.ts - p.date.ts) / 1000) : null; });
    a.hops = hops;
    a.delivered = [...new Set([...all(hs, 'delivered-to'), ...all(hs, 'x-original-to'), ...all(hs, 'envelope-to'), ...hops.map((h) => h.for)].map((x) => x.replace(/[<>]/g, '').trim()).filter((x) => /@/.test(x) && !listed.has(x.toLowerCase())))].slice(0, 5);
    a.auth = parseAuth(hs);

    // IP qui a remis le mail au domaine du destinataire : première connexion extérieure en partant de l'arrivée.
    let hand = -1;
    for (let i = hops.length - 1; i >= 0; i--) {
      const h = hops[i];
      if (!routable(h.ip)) continue;
      const src = h.rdns || (h.unknown ? '' : h.helo);
      const same = src && !normIp(src) && !normIp(h.by) && src.includes('.') && reg(src) === reg(h.by);
      if (!same || h.ip === a.auth.clientIp) { hand = i; break; }
    }
    a.handoff = hand >= 0 ? { ip: hops[hand].ip, host: hops[hand].rdns || hops[hand].helo, by: hops[hand].by, hop: hand } : null;

    // IP d'origine probable : en-tête du webmail d'abord, sinon la plus ancienne étape avec une IP publique.
    let origin = null;
    const xh = hs.find((h) => /^x-(originating|sender|source|client|mail|real|remote|authenticated|user|php-originating)-?(ip|ip-address|client-ip|remote-ip)$|^x-originating-client-ip$|^x-ip$/.test(h.key) && findIps(h.raw).some(routable));
    if (xh) origin = { ip: findIps(xh.raw).find(routable), via: xh.name, hop: -1, client: true, host: '' };
    else { const i = hops.findIndex((h) => routable(h.ip)); if (i >= 0) origin = { ip: hops[i].ip, via: 'Received', hop: i, client: hops[i].client, host: hops[i].rdns || hops[i].helo }; }
    if (origin) {
      // seen : notée par le serveur du destinataire ; sinon écrite plus tôt, donc falsifiable.
      origin.seen = !!a.handoff && origin.ip === a.handoff.ip;
      origin.kind = ipKind(origin.ip);
      origin.provider = origin.client ? '' : provider(origin.host);
    }
    a.origin = origin;
    a.otherIps = [...new Set([...hops.map((h) => h.ip), ...hs.filter((h) => /^x-.*ip/.test(h.key)).flatMap((h) => findIps(h.raw)), a.auth.clientIp])].filter((ip) => ip && ip !== (origin && origin.ip) && ip !== (a.handoff && a.handoff.ip));

    a.flags = flags(mail, a);
    return a;
  }

  function flags(mail, a) {
    const out = [];
    const add = (level, title, text) => out.push({ level, title, text });
    const from = a.from[0] || { name: '', addr: '' };
    const fd = domainOf(from.addr);
    if (a.from.length > 1) add('warn', 'Plusieurs expéditeurs', 'L\'en-tête From contient ' + a.from.length + ' adresses : ' + a.from.map((x) => x.addr || x.name).slice(0, 4).join(', ') + '.');
    const inName = (/[^\s<>()",;]+@[^\s<>()",;]+\.[a-z]{2,}/i.exec(from.name) || [])[0];
    if (inName && inName.toLowerCase() !== from.addr.toLowerCase()) add('danger', 'Le nom affiché cache une autre adresse', 'Le nom montre « ' + inName + ' », mais le mail vient de ' + (from.addr || 'nulle part') + '.');
    const rt = a.replyTo.find((x) => x.addr && x.addr.toLowerCase() !== from.addr.toLowerCase());
    if (rt) { const other = reg(domainOf(rt.addr)) !== reg(fd); add(other ? 'danger' : 'info', other ? 'La réponse part vers un autre domaine' : 'La réponse part vers une autre adresse', 'Répondre écrit à ' + rt.addr + ', pas à ' + from.addr + '.'); }
    for (const [k, name] of [['spf', 'SPF'], ['dkim', 'DKIM'], ['dmarc', 'DMARC']]) {
      const r = a.auth[k];
      if (!r || !/^(fail|softfail|permerror|hardfail)$/.test(r.res)) continue;
      add(k === 'dmarc' || r.res === 'fail' || r.res === 'hardfail' ? 'danger' : 'warn', name + ' : ' + r.res, { spf: 'Le serveur qui a envoyé le mail n\'est pas autorisé par ' + (r.dom || 'le domaine') + '.', dkim: 'La signature ne correspond pas : mail modifié en route, ou fausse signature.', dmarc: 'Le domaine affiché (' + (r.dom || fd) + ') ne confirme pas ce mail : usurpation possible.' }[k]);
    }
    const dk = a.auth.dkim;
    if (dk && dk.res === 'pass' && fd && dk.doms.length && !dk.doms.some((d) => reg(d) === reg(fd)) && !(a.auth.dmarc && a.auth.dmarc.res === 'pass')) add('info', 'Signé par un autre domaine', 'La signature DKIM valide est celle de ' + dk.doms[0] + ', pas de ' + fd + '. Courant avec un service d\'envoi.');
    const rd = domainOf(a.returnPath);
    if (rd && fd && reg(rd) !== reg(fd)) add('info', 'Adresse d\'envoi différente', 'Le mail a été envoyé au nom de ' + a.returnPath + ' (Return-Path). Courant avec un service d\'envoi, suspect pour une personne.');
    const mid = domainOf(a.messageId);
    if (mid && mid.includes('.') && fd && reg(mid) !== reg(fd) && reg(mid) !== reg(rd) && !a.hops.some((h) => h.by && reg(h.by) === reg(mid))) add('info', 'Message-ID d\'un autre domaine', 'Le Message-ID vient de ' + mid + ' : souvent le vrai nom du serveur ou du logiciel d\'envoi.');
    const dated = a.hops.filter((h) => h.date);
    if (a.date && dated.length) {
      const gap = dated[0].date.ts - a.date.ts;
      if (Math.abs(gap) > 3600000) add('warn', 'Date d\'envoi incohérente', 'La date affichée est ' + duration(Math.abs(gap) / 1000) + (gap > 0 ? ' avant' : ' après') + ' le premier serveur : horloge fausse, envoi différé ou date inventée.');
    }
    const back = a.hops.find((h) => h.delay !== null && h.delay < -300);
    if (back) add('warn', 'Le trajet remonte le temps', 'Une étape est datée de ' + duration(-back.delay) + ' avant la précédente : horloge fausse ou étape inventée.');
    if (a.auth.clientIp && a.hops.length && !a.hops.some((h) => h.ip === a.auth.clientIp)) add('info', 'IP du contrôle SPF absente du trajet', 'Le contrôle SPF a vu ' + a.auth.clientIp + ', qui n\'apparaît dans aucune étape.');
    for (const [who, d] of [['L\'expéditeur', fd], ['L\'adresse de réponse', domainOf((rt || {}).addr)]]) if (d && oddDomain(d)) add('danger', 'Domaine en lettres spéciales', who + ' utilise ' + d + ' : des lettres d\'un autre alphabet peuvent imiter un vrai nom.');
    for (const at of mail.attachments) {
      const n = at.name.replace(/[\u202A-\u202E\u2066-\u2069]/g, '');
      if (BIDI.test(at.name)) add('danger', 'Nom de pièce jointe truqué', 'Un caractère invisible inverse une partie du nom : l\'extension réelle est .' + (n.split('.').pop() || '?') + '.');
      else if (/\.(pdf|docx?|xlsx?|jpe?g|png|txt|mp4)\s*\.\w{2,7}$/i.test(n) && DANGER_EXT.test(n)) add('danger', 'Pièce jointe à double extension', '« ' + n + ' » se fait passer pour un document.');
      else if (at.named && DANGER_EXT.test(n)) add('warn', 'Pièce jointe à risque', '« ' + n + ' » peut exécuter du code si on l\'ouvre hors d\'Uatu.');
    }
    return out;
  }
  // Incohérences qui demandent les liens : à appeler après readHtml / textLinks.
  function linkFlags(a, links) {
    const out = [];
    const lie = links.filter((l) => l.lie);
    if (lie.length) out.push({ level: 'danger', title: lie.length > 1 ? lie.length + ' liens trompeurs' : 'Lien trompeur', text: 'Le texte montre ' + lie[0].lie + ', le lien mène à ' + lie[0].host + '.' });
    const doms = [...new Set([...a.from, ...a.replyTo].map((x) => reg(domainOf(x.addr))).concat(links.map((l) => reg(l.host))).filter((d) => d && !normIp(d)))].slice(0, 200);
    const seen = new Map();
    for (const d of doms) { const k = lookKey(d); if (seen.has(k)) out.push({ level: 'danger', title: 'Domaines presque identiques', text: seen.get(k) + ' et ' + d + ' se ressemblent trop : l\'un imite sans doute l\'autre.' }); else seen.set(k, d); }
    const odd = links.find((l) => oddDomain(l.host));
    if (odd) out.push({ level: 'warn', title: 'Lien en lettres spéciales', text: odd.host + ' peut imiter un vrai nom avec un autre alphabet.' });
    return out;
  }

  function duration(s) {
    s = Math.round(s);
    if (s < 60) return s + ' s';
    if (s < 3600) return Math.floor(s / 60) + ' min' + (s % 60 ? ' ' + (s % 60) + ' s' : '');
    if (s < 86400) return Math.floor(s / 3600) + ' h' + (Math.floor(s % 3600 / 60) ? ' ' + Math.floor(s % 3600 / 60) + ' min' : '');
    const d = Math.round(s / 86400); return d + (d > 1 ? ' jours' : ' jour');
  }

  // ---------- Liens ----------
  // Services qui réécrivent les liens : la vraie destination est dans l'adresse elle-même (aucune requête).
  function unwrap(href) {
    let cur = href; const via = [];
    for (let i = 0; i < 5; i++) {
      let u; try { u = new URL(cur); } catch (e) { break; }
      const h = u.hostname; let next = '';
      const v3 = /^\/v3\/__(.+?)__;/.exec(u.pathname + u.search);
      if (/(^|\.)urldefense\.(com|us)$/.test(h) && v3) next = v3[1].replace(/^(https?):\/(?!\/)/, '$1://');
      else if (/(^|\.)urldefense\.proofpoint\.com$/.test(h) && u.searchParams.get('u')) { try { next = decodeURIComponent(u.searchParams.get('u').replace(/-/g, '%').replace(/_/g, '/')); } catch (e) { /* illisible */ } }
      else for (const [k, v] of u.searchParams) if (/^(url|u|q|to|target|dest|destination|redirect|redirect_url|redirect_uri|link|goto|r|continue)$/i.test(k) && /^https?:\/\/[^\s]+\.[^\s]+/i.test(v)) { next = v; break; }
      if (!next || next === cur) break;
      via.push(h); cur = next;
    }
    return { url: cur, via };
  }
  const SHOWN = /^(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,24})(?=[/:?#\s]|$)/i;
  function makeLink(href, text, what) {
    href = String(href).trim().slice(0, 8000); text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 300);
    let u; try { u = new URL(href); } catch (e) { return null; }
    if (!/^(https?|ftp):$/.test(u.protocol)) return /^(mailto|tel|sms|cid|about|#):?/i.test(u.protocol) ? { raw: href, url: href, host: '', text, soft: true, via: [], what } : { raw: href, url: href, host: '', text, via: [], what, odd: 'Lien « ' + u.protocol.slice(0, 20) + ' » : peut exécuter du code ou ouvrir une app.' };
    const w = unwrap(href);
    let r; try { r = new URL(w.url); } catch (e) { r = u; }
    const l = { raw: href, url: w.url, host: r.hostname, text, via: w.via, what, odd: '' };
    const m = SHOWN.exec(text);
    if (m && reg(m[1]) !== reg(r.hostname) && !w.via.some((v) => reg(v) === reg(m[1]))) l.lie = m[1].toLowerCase();
    if (r.username) l.odd = 'Le début « ' + decodeSafe(r.username).slice(0, 60) + ' » n\'est qu\'un identifiant : le vrai site est ' + r.hostname + '.';
    else if (normIp(r.hostname.replace(/^\[|\]$/g, ''))) l.odd = 'Lien vers une adresse IP, sans nom de domaine.';
    return l;
  }
  const decodeSafe = (s) => { try { return decodeURIComponent(s); } catch (e) { return s; } };
  function dedupe(links) {
    const m = new Map();
    for (const l of links) { if (!l) continue; const k = l.raw; const p = m.get(k); if (p) { p.n++; if (!p.text || (l.lie && !p.lie)) { p.text = l.text || p.text; p.lie = p.lie || l.lie; } } else m.set(k, Object.assign(l, { n: 1 })); }
    return [...m.values()];
  }
  function textLinks(text) {
    return dedupe([...text.matchAll(/\bhttps?:\/\/[^\s<>"'\u00ab\u00bb]{3,4000}/gi)].slice(0, 2000).map((m) => makeLink(m[0].replace(/[.,;:!?)\]}]+$/, ''), '', 'texte')));
  }

  // ---------- Corps HTML ----------
  // doc doit venir de DOMParser : document inerte (ni script, ni image, ni requête). Il ne doit jamais être inséré dans la page.
  const BLOCK = /^(address|article|aside|blockquote|center|dd|div|dl|dt|fieldset|footer|form|h[1-6]|header|hr|li|main|nav|ol|p|pre|section|table|tr|ul)$/;
  const styleOf = (e) => (e.getAttribute && e.getAttribute('style') || '').toLowerCase().replace(/\s+/g, '');
  function hiddenWhy(e) {
    if (e.hasAttribute('hidden')) return 'attribut hidden';
    const s = ';' + styleOf(e);
    if (/;display:none/.test(s)) return 'display:none';
    if (/;visibility:hidden/.test(s)) return 'visibility:hidden';
    if (/;opacity:0(\.0+)?(;|!|$)/.test(s)) return 'opacity:0';
    if (/;font-size:[01](\.\d+)?(px|pt|em|%)?(;|!|$)/.test(s)) return 'taille de texte nulle';
    if (/;max-height:0/.test(s) && /overflow:hidden/.test(s)) return 'hauteur nulle';
    const col = (/;color:([^;!]+)/.exec(s) || [])[1], bg = (/;background(?:-color)?:([^;!]+)/.exec(s) || [])[1];
    if (col && bg && col === bg) return 'texte de la couleur du fond';
    if (/;text-indent:-\d{3,}/.test(s) || /;(left|top):-\d{3,}/.test(s)) return 'hors de l\'écran';
    return '';
  }
  const TRACK = /(\/|[?&._-])(open|opens|track|tracking|pixel|beacon|spacer|wf\/open|trk|imp|o\.gif|t\.gif|1x1|blank\.gif)([/?&=._-]|$)/i;
  function readHtml(doc) {
    let text = ''; const hidden = [], comments = [], links = [], remote = new Map();
    let base = ''; const b = doc.querySelector('base[href]'); if (b && /^https?:/i.test(b.getAttribute('href'))) base = b.getAttribute('href');
    const abs = (v) => { v = String(v || '').trim(); if (/^\/\//.test(v)) return 'https:' + v; if (/^[a-z][a-z0-9+.-]*:/i.test(v)) return v; if (!base || !v || v[0] === '#') return ''; try { return new URL(v, base).href; } catch (e) { return ''; } };
    const rem = (v, info) => { const u = abs(v); if (!/^https?:\/\//i.test(u)) return; const p = remote.get(u); if (!p || (info.pixel && !p.pixel)) remote.set(u, Object.assign({ url: u, host: (() => { try { return new URL(u).hostname; } catch (e) { return ''; } })() }, info)); };
    const cssUrls = (css, what) => { css = String(css).slice(0, 500000); for (const m of css.matchAll(/url\(\s*["']?([^"')\s]{1,4000})/gi)) rem(m[1], { what }); for (const m of css.matchAll(/@import\s+["']([^"']{1,4000})/gi)) rem(m[1], { what }); };
    const clean = (t) => t.replace(/[\s\u00a0\u034f\u200b-\u200d\u00ad\ufeff]+/g, ' ').trim();
    const nl = () => { if (text && !text.endsWith('\n')) text += '\n'; };
    // Parcours sans récursion : un mail piégé peut imbriquer des milliers de balises.
    const stack = [{ n: doc.documentElement, hid: false }];
    while (stack.length) {
      const it = stack.pop(), n = it.n;
      if (it.close) { if (!it.hid) nl(); continue; }
      if (!n) continue;
      if (n.nodeType === 8) { const c = n.data.trim(); if (c && !/^\[if\b|^<!\[endif|^\[endif/i.test(c)) comments.push(c.slice(0, 4000)); continue; }
      if (n.nodeType === 3) { if (!it.hid) { const t = n.data.replace(/[ \t\r\n\u00a0]+/g, ' '); text += /(\n|^)$/.test(text) || text.endsWith(' ') ? t.replace(/^ /, '') : t; } continue; }
      if (n.nodeType !== 1) continue;
      const tag = n.localName;
      if (tag === 'style') { cssUrls(n.textContent, 'feuille de style'); continue; }
      if (tag === 'script' || tag === 'title' || tag === 'template') continue;
      let hid = it.hid;
      const why = hiddenWhy(n);
      if (why && !hid) { hid = true; const t = clean(n.textContent); if (t && tag !== 'body') hidden.push({ why, text: t.slice(0, 2000) }); }
      const st = n.getAttribute('style'); if (st) cssUrls(st, 'image de fond');
      const at = (k) => n.getAttribute(k);
      if (at('background')) rem(at('background'), { what: 'image de fond' });
      if (tag === 'img' || (tag === 'input' && at('type') === 'image')) {
        const s = styleOf(n), dim = (k) => { const m = new RegExp('(?:^|;)(?:max-)?' + k + ':([\\d.]+)(?:px|;|!|$)').exec(s); return m ? +m[1] : at(k) != null && /^\s*\d/.test(at(k)) && !/%/.test(at(k)) ? parseFloat(at(k)) : null; };
        const w = dim('width'), h = dim('height');
        const tiny = (w !== null && w <= 3) || (h !== null && h <= 3), src = at('src') || at('data-src');
        const pixel = tiny ? (w === null ? '?' : w) + ' × ' + (h === null ? '?' : h) + ' px' : hid ? 'image cachée' : w === null && h === null && TRACK.test(src || '') ? 'adresse de suivi, sans taille' : '';
        rem(src, { what: 'image', pixel });
        for (const part of (at('srcset') || '').slice(0, 20000).split(/,\s+/)) rem(part.trim().split(/\s/)[0], { what: 'image', pixel });
        if (!hid && at('alt') && clean(at('alt'))) text += '[' + clean(at('alt')) + ']';
      } else if (/^(iframe|embed|video|audio|source|script|track|frame|image)$/.test(tag)) { rem(at('src') || at('href') || at('poster'), { what: tag }); if (at('poster')) rem(at('poster'), { what: 'image' }); }
      else if (tag === 'object') rem(at('data'), { what: tag });
      else if (tag === 'link') rem(at('href'), { what: 'feuille de style' });
      else if (tag === 'meta' && /refresh/i.test(at('http-equiv') || '')) { const m = /url\s*=\s*['"]?([^'"\s]+)/i.exec(at('content') || ''); if (m) links.push(makeLink(abs(m[1]), 'redirection automatique', 'redirection')); }
      if (/^(a|area)$/.test(tag) && at('href')) links.push(makeLink(abs(at('href')), clean(n.textContent) || (n.querySelector('img[alt]') ? clean(n.querySelector('img[alt]').getAttribute('alt')) : ''), 'lien'));
      if (tag === 'form' && at('action')) links.push(makeLink(abs(at('action')), '', 'formulaire'));
      if (at('formaction')) links.push(makeLink(abs(at('formaction')), clean(n.textContent), 'formulaire'));
      if (tag === 'br' && !hid) { text += '\n'; continue; }
      if ((tag === 'td' || tag === 'th') && !hid && text && !/\s$/.test(text)) text += ' ';
      const block = BLOCK.test(tag);
      if (block && !hid) { nl(); if (tag === 'p' || /^h[1-6]$/.test(tag)) { if (text && !text.endsWith('\n\n')) text += '\n'; } if (tag === 'li') text += '• '; stack.push({ close: true, hid }); }
      for (let c = n.lastChild; c; c = c.previousSibling) stack.push({ n: c, hid });
    }
    return { text: text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim(), hidden, comments, links: dedupe(links), remote: [...remote.values()] };
  }

  // Reconnaît un mail à ses premiers octets (en-têtes connus en début de ligne).
  const KNOWN = /^(received|x-received|from|to|cc|subject|date|message-id|return-path|delivered-to|mime-version|content-type|dkim-signature|arc-seal|arc-message-signature|arc-authentication-results|authentication-results|received-spf|reply-to|x-original-to|x-mailer|user-agent|x-originating-ip|envelope-to|thread-topic|thread-index|references|in-reply-to|sender)$/;
  const STRONG = /^(received|x-received|from|subject|message-id|return-path|delivered-to|dkim-signature|arc-seal)$/;
  function looksLikeMail(s) {
    s = s.replace(/^\xEF\xBB\xBF/, '').replace(/^\s*\d{1,10}\s*\r?\n/, '').replace(/^>?From [^\r\n]*\r?\n/, '');
    if (!/^[A-Za-z][A-Za-z0-9-]*[ \t]*:/.test(s)) return false;
    const keys = new Set(); let strong = false;
    const head = splitHead(s)[0], lines = head.split(/\r\n|\n|\r/);
    if (head.length === s.length && lines.length > 2) lines.pop(); // extrait coupé au milieu d'une ligne
    for (const line of lines) { const m = /^([A-Za-z][A-Za-z0-9-]*)[ \t]*:/.exec(line); if (m && KNOWN.test(m[1].toLowerCase())) { keys.add(m[1].toLowerCase()); strong = strong || STRONG.test(m[1].toLowerCase()); } else if (!m && !/^[ \t]/.test(line)) return false; }
    return strong && keys.size >= 2;
  }

  // Rend visibles les caractères qui retournent ou cachent du texte à l'écran.
  const show = (s) => String(s == null ? '' : s).replace(/[\u202A-\u202E\u2066-\u2069\u200E\u200F]/g, (c) => '⟦U+' + c.charCodeAt(0).toString(16).toUpperCase() + '⟧').replace(/[\0-\x08\x0b\x0c\x0e-\x1f]/g, '');

  root.UATU_EML = { parse, analyze, readHtml, textLinks, linkFlags, looksLikeMail, dedupe, duration, show, ipKind, domainOf, registrable: reg, decodeWords, parseAddresses, parseDate, parseReceived, parseParams, decodeText, unwrap, makeLink, findIps, DANGER_EXT };
})(typeof self !== 'undefined' ? self : globalThis);
