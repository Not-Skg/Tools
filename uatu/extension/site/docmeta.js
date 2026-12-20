// Uatu — métadonnées des documents liés (PDF, Word/Excel/PowerPoint, OpenDocument).
// Le fichier n'est téléchargé que sur clic ; la lecture se fait ici, sans service extérieur.
(function (root) {
  'use strict';

  const TYPES = [
    [/\.pdf$/i, 'pdf', 'PDF'],
    [/\.(docx|docm|dotx)$/i, 'ooxml', 'Word'],
    [/\.(xlsx|xlsm|xltx)$/i, 'ooxml', 'Excel'],
    [/\.(pptx|pptm|potx|ppsx)$/i, 'ooxml', 'PowerPoint'],
    [/\.(odt|ods|odp|odg)$/i, 'odf', 'OpenDocument'],
    [/\.(doc|xls|ppt)$/i, 'ole', 'Office ancien'],
    [/\.(rtf)$/i, 'rtf', 'RTF']
  ];
  function typeOf(url) {
    let p; try { p = new URL(url).pathname; } catch (e) { return null; }
    for (const [re, kind, label] of TYPES) if (re.test(p)) return { kind, label, ext: (p.match(/\.(\w+)$/) || [])[1].toLowerCase() };
    return null;
  }
  const readable = (kind) => kind === 'pdf' || kind === 'ooxml' || kind === 'odf' || kind === 'rtf';

  const latin1 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return s; };
  async function inflate(bytes, format) {
    const ds = new DecompressionStream(format);
    const out = new Response(new Blob([bytes]).stream().pipeThrough(ds));
    return new Uint8Array(await out.arrayBuffer());
  }

  // --- ZIP (OOXML, ODF) : on ne lit que les quelques fichiers utiles ---
  function zipEntries(b) {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    let eocd = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) return null;
    const n = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const out = new Map();
    for (let i = 0; i < n && p + 46 <= b.length; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
      const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
      const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl));
      out.set(name, { method, csize, off });
      p += 46 + nl + el + cl;
    }
    return out;
  }
  async function zipRead(b, entries, name, max) {
    const e = entries.get(name);
    if (!e) return null;
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (dv.getUint32(e.off, true) !== 0x04034b50) return null;
    const start = e.off + 30 + dv.getUint16(e.off + 26, true) + dv.getUint16(e.off + 28, true);
    if (e.csize > (max || 8e6)) return null;
    const raw = b.subarray(start, start + e.csize);
    const data = e.method === 0 ? raw : e.method === 8 ? await inflate(raw, 'deflate-raw') : null;
    return data ? new TextDecoder().decode(data) : null;
  }
  const xml = (s) => s ? new DOMParser().parseFromString(s, 'application/xml') : null;
  const tag = (doc, local) => { if (!doc) return ''; const n = doc.getElementsByTagNameNS('*', local)[0]; return n ? n.textContent.trim() : ''; };

  const fmtDate = (v) => {
    if (!v) return '';
    const d = new Date(v);
    return isNaN(d) ? v : d.toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }) + ' (' + v + ')';
  };

  async function readOoxml(b) {
    const z = zipEntries(b);
    if (!z) throw new Error('archive illisible');
    const core = xml(await zipRead(b, z, 'docProps/core.xml'));
    const app = xml(await zipRead(b, z, 'docProps/app.xml'));
    const f = [
      ['Titre', tag(core, 'title')], ['Sujet', tag(core, 'subject')], ['Auteur', tag(core, 'creator')],
      ['Dernière modification par', tag(core, 'lastModifiedBy')], ['Créé', fmtDate(tag(core, 'created'))], ['Modifié', fmtDate(tag(core, 'modified'))],
      ['Imprimé', fmtDate(tag(core, 'lastPrinted'))], ['Révision', tag(core, 'revision')], ['Mots-clés', tag(core, 'keywords')],
      ['Description', tag(core, 'description')], ['Catégorie', tag(core, 'category')],
      ['Logiciel', [tag(app, 'Application'), tag(app, 'AppVersion')].filter(Boolean).join(' ')], ['Société', tag(app, 'Company')],
      ['Responsable', tag(app, 'Manager')], ['Modèle', tag(app, 'Template')], ['Temps d\'édition (min)', tag(app, 'TotalTime')]
    ];
    // Word : auteurs des commentaires et des modifications suivies (souvent de vrais noms)
    const people = new Set();
    for (const name of ['word/comments.xml', 'word/document.xml', 'word/people.xml']) {
      const t = await zipRead(b, z, name, 20e6);
      if (t) for (const m of t.matchAll(/w(?:15)?:author="([^"]{1,120})"/g)) people.add(m[1]);
    }
    if (people.size) f.push(['Auteurs de commentaires ou de modifications', [...people].slice(0, 20).join(', ')]);
    // Excel : noms des feuilles, parfois masquées
    const wb = await zipRead(b, z, 'xl/workbook.xml');
    if (wb) {
      const sheets = [...wb.matchAll(/<sheet\b[^>]*>/g)].map((m) => { const n = (/\bname="([^"]+)"/.exec(m[0]) || [])[1] || '?'; const st = (/\bstate="(\w+)"/.exec(m[0]) || [])[1]; return n + (st === 'veryHidden' ? ' (très masquée)' : st === 'hidden' ? ' (masquée)' : ''); });
      if (sheets.length) f.push(['Feuilles', sheets.join(', ')]);
    }
    return f;
  }

  async function readOdf(b) {
    const z = zipEntries(b);
    if (!z) throw new Error('archive illisible');
    const m = xml(await zipRead(b, z, 'meta.xml'));
    if (!m) throw new Error('pas de meta.xml');
    return [
      ['Titre', tag(m, 'title')], ['Sujet', tag(m, 'subject')], ['Créateur initial', tag(m, 'initial-creator')], ['Dernière modification par', tag(m, 'creator')],
      ['Créé', fmtDate(tag(m, 'creation-date'))], ['Modifié', fmtDate(tag(m, 'date'))], ['Imprimé par', tag(m, 'printed-by')], ['Imprimé', fmtDate(tag(m, 'print-date'))],
      ['Logiciel', tag(m, 'generator')], ['Cycles d\'édition', tag(m, 'editing-cycles')], ['Durée d\'édition', tag(m, 'editing-duration')], ['Mots-clés', tag(m, 'keyword')]
    ];
  }

  // --- PDF : dictionnaire Info et XMP, y compris dans les flux compressés ---
  function pdfString(raw) {
    let bytes;
    if (raw[0] === '<') {
      const hex = raw.slice(1, -1).replace(/\s+/g, '');
      bytes = []; for (let i = 0; i < hex.length; i += 2) bytes.push(parseInt(hex.substr(i, 2).padEnd(2, '0'), 16));
    } else {
      const s = raw.slice(1, -1); bytes = [];
      for (let i = 0; i < s.length; i++) {
        let c = s[i];
        if (c !== '\\') { bytes.push(c.charCodeAt(0) & 0xff); continue; }
        c = s[++i];
        const map = { n: 10, r: 13, t: 9, b: 8, f: 12, '(': 40, ')': 41, '\\': 92 };
        if (c in map) bytes.push(map[c]);
        else if (/[0-7]/.test(c)) { let o = c; while (o.length < 3 && /[0-7]/.test(s[i + 1])) o += s[++i]; bytes.push(parseInt(o, 8) & 0xff); }
        else if (c === '\r' || c === '\n') { if (c === '\r' && s[i + 1] === '\n') i++; }
        else if (c != null) bytes.push(c.charCodeAt(0) & 0xff);
      }
    }
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(new Uint8Array(bytes.slice(2))).replace(/\0/g, '');
    if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return new TextDecoder().decode(new Uint8Array(bytes.slice(3)));
    return String.fromCharCode(...bytes).replace(/\0/g, '');
  }
  const pdfDate = (v) => {
    const m = /^D?:?(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?([Z+-])?(\d{2})?'?(\d{2})?/.exec(v || '');
    if (!m) return v || '';
    const iso = `${m[1]}-${m[2] || '01'}-${m[3] || '01'}T${m[4] || '00'}:${m[5] || '00'}:${m[6] || '00'}${m[7] && m[7] !== 'Z' && m[8] ? m[7] + m[8] + ':' + (m[9] || '00') : m[7] === 'Z' ? 'Z' : ''}`;
    const d = new Date(iso);
    return isNaN(d) ? v : d.toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }) + ' (' + v + ')';
  };
  const INFO_KEYS = { Title: 'Titre', Author: 'Auteur', Subject: 'Sujet', Keywords: 'Mots-clés', Creator: 'Logiciel de création', Producer: 'Producteur PDF', CreationDate: 'Créé', ModDate: 'Modifié', Company: 'Société', SourceModified: 'Source modifiée' };
  function scanInfo(text, found) {
    const re = /\/(Title|Author|Subject|Keywords|Creator|Producer|CreationDate|ModDate|Company|SourceModified)\s*(\((?:\\[\s\S]|\((?:\\[\s\S]|[^\\)])*\)|[^\\)])*\)|<[0-9A-Fa-f\s]*>)/g;
    for (const m of text.matchAll(re)) {
      const label = INFO_KEYS[m[1]];
      let v = pdfString(m[2]).trim();
      if (/Date|SourceModified/.test(m[1])) v = pdfDate(v);
      if (v && !found.has(label)) found.set(label, v);
    }
  }
  function scanXmp(text, found) {
    const i = text.indexOf('<x:xmpmeta'); if (i < 0) return;
    const j = text.indexOf('</x:xmpmeta>', i); if (j < 0) return;
    let s = text.slice(i, j + 12);
    try { s = decodeURIComponent(escape(s)); } catch (e) { /* déjà en UTF-8 */ }
    const d = xml(s);
    if (!d || d.querySelector('parsererror')) return;
    const li = (local) => { const n = d.getElementsByTagNameNS('*', local)[0]; if (!n) return ''; const items = n.getElementsByTagNameNS('*', 'li'); return items.length ? [...items].map((x) => x.textContent.trim()).filter(Boolean).join(', ') : n.textContent.trim(); };
    const attr = (local) => { for (const el of d.getElementsByTagNameNS('*', 'Description')) for (const a of el.attributes) if (a.localName === local) return a.value; return ''; };
    const get = (local) => li(local) || attr(local);
    const add = (label, v) => { if (v && !found.has(label)) found.set(label, v); };
    add('Titre', get('title')); add('Auteur', get('creator')); add('Logiciel de création', get('CreatorTool')); add('Producteur PDF', get('Producer'));
    add('Créé', fmtDate(get('CreateDate'))); add('Modifié', fmtDate(get('ModifyDate'))); add('Métadonnées modifiées', fmtDate(get('MetadataDate')));
    add('ID du document (XMP)', get('DocumentID')); add('ID d\'origine (XMP)', get('OriginalDocumentID'));
    const hist = [...d.getElementsByTagNameNS('*', 'softwareAgent')].map((x) => x.textContent.trim()).filter(Boolean);
    if (hist.length) add('Historique (logiciels)', [...new Set(hist)].slice(0, 8).join(', '));
  }
  async function readPdf(b) {
    const text = latin1(b);
    if (!/^%PDF-/.test(text.slice(0, 1024).trimStart())) throw new Error('pas un PDF');
    const found = new Map();
    const version = (text.match(/%PDF-(\d\.\d)/) || [])[1];
    scanInfo(text, found); scanXmp(text, found);
    // Info ou XMP rangés dans des flux compressés (PDF 1.5+)
    if (!found.has('Auteur') || !found.has('Producteur PDF')) {
      let n = 0;
      for (const m of text.matchAll(/<<((?:(?!>>\s*stream)[\s\S]){0,600}?)>>\s*stream\r?\n/g)) {
        if (n >= 80) break;
        const dict = m[1];
        if (!/FlateDecode/.test(dict) || !/ObjStm|Metadata/.test(dict)) continue;
        const start = m.index + m[0].length;
        const lenM = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(dict);
        const end = lenM ? start + +lenM[1] : text.indexOf('endstream', start);
        if (end <= start || end - start > 20e6) continue;
        n++;
        try { const t = latin1(await inflate(b.subarray(start, end), 'deflate')); scanInfo(t, found); scanXmp(t, found); } catch (e) { /* flux illisible */ }
      }
    }
    const fields = [...found.entries()];
    if (version) fields.push(['Version PDF', version]);
    if (/\/Encrypt\b/.test(text)) fields.push(['Chiffré', 'oui : certains champs peuvent être illisibles']);
    const pages = (text.match(/\/Type\s*\/Page(?!s)\b/g) || []).length;
    if (pages) fields.push(['Pages (approx.)', String(pages)]);
    return fields;
  }

  function readRtf(b) {
    const t = latin1(b.subarray(0, 200000));
    const g = (k) => { const m = new RegExp('\\{\\\\' + k + ' ([^}]*)\\}').exec(t); return m ? m[1].trim() : ''; };
    const dt = (k) => { const m = new RegExp('\\{\\\\' + k + '\\\\yr(\\d+)\\\\mo(\\d+)\\\\dy(\\d+)(?:\\\\hr(\\d+))?(?:\\\\min(\\d+))?').exec(t); return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4] || '00'}:${(m[5] || '0').padStart(2, '0')}` : ''; };
    return [['Titre', g('title')], ['Auteur', g('author')], ['Dernière modification par', g('operator')], ['Société', g('company')], ['Créé', dt('creatim')], ['Modifié', dt('revtim')]];
  }

  // Lit les métadonnées d'un fichier déjà téléchargé
  async function read(bytes, kind) {
    const f = kind === 'pdf' ? await readPdf(bytes) : kind === 'ooxml' ? await readOoxml(bytes) : kind === 'odf' ? await readOdf(bytes) : kind === 'rtf' ? readRtf(bytes) : [];
    // Les personnes d'abord, puis l'entreprise, les dates et les logiciels
    const ORDER = ['Titre', 'Auteur', 'Créateur initial', 'Dernière modification par', 'Auteurs de commentaires ou de modifications', 'Imprimé par', 'Société', 'Responsable', 'Créé', 'Modifié', 'Imprimé', 'Métadonnées modifiées', 'Logiciel', 'Logiciel de création', 'Producteur PDF'];
    const rank = (k) => { const i = ORDER.indexOf(k); return i < 0 ? 99 : i; };
    return f.filter(([, v]) => v != null && String(v).trim() !== '').map((x, i) => [x, i]).sort((a, b) => (rank(a[0][0]) - rank(b[0][0])) || (a[1] - b[1])).map(([x]) => x);
  }

  root.UATU_DOCMETA = { typeOf, readable, read, pdfString, pdfDate, zipEntries };
})(typeof self !== 'undefined' ? self : this);
