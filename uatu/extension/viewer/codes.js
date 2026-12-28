// Uatu — lecture des QR codes et codes-barres, partagée par la fiche Exiftool et le mode retouche.
// Lecteur zxing livré dans l'extension (lib/zxing) et chargé au premier usage : rien n'est envoyé.
/* global openExternal, EMBED, UATU_KEEP */
const UATU_CODES = (() => {
  let zxing = null;
  function load() {
    if (zxing) return zxing;
    zxing = (async () => {
      await new Promise((ok, ko) => {
        const s = document.createElement('script');
        s.src = '../lib/zxing/reader.js'; s.onload = ok; s.onerror = () => ko(new Error('lecteur introuvable'));
        document.head.append(s);
      });
      const url = new URL('../lib/zxing/zxing_reader.wasm', location.href).href;
      const wasmBinary = await (await fetch(url)).arrayBuffer();
      // Sans ces deux réglages, la bibliothèque irait chercher son moteur sur un CDN.
      self.ZXingWASM.prepareZXingModule({ overrides: { wasmBinary, locateFile: () => url } });
      return self.ZXingWASM;
    })();
    zxing.catch(() => { zxing = null; });
    return zxing;
  }

  // Plusieurs essais : avec les réglages, sans, puis à d'autres tailles. Un code flou ou minuscule passe parfois mieux ainsi.
  const TRIES = [{ max: 2400 }, { max: 2400, adjusted: false }, { max: 1000 }, { max: 3000, min: 900 }, { max: 500 }, { max: 6000 }];

  // render({ max, min, adjusted, bg }) → { c: contexte 2D, k: échelle, s: zone { x, y }, w, h }.
  // → [{ format, text, quad: 4 points en px de l'image rendue }]
  async function read(render) {
    const zx = await load(), found = new Map(), seen = new Set();
    for (const t of TRIES) {
      const r = render({ ...t, bg: '#fff' });
      // Même taille et mêmes réglages qu'un essai précédent : inutile de recommencer.
      const id = r.w + 'x' + r.h + (r.adjusted ? 'a' : '');
      if (seen.has(id)) continue;
      seen.add(id);
      const res = await zx.readBarcodes(r.c.getImageData(0, 0, r.w, r.h), { tryHarder: true, tryRotate: true, tryInvert: true, tryDownscale: true, maxNumberOfSymbols: 20 });
      for (const b of res) {
        const key = b.format + '|' + b.text;
        if (!b.isValid || found.has(key)) continue;
        const p = b.position, pt = (v) => ({ x: r.s.x + v.x / r.k, y: r.s.y + v.y / r.k });
        found.set(key, { format: b.format, text: b.text, quad: [p.topLeft, p.topRight, p.bottomRight, p.bottomLeft].map(pt) });
      }
      if (found.size) break;
    }
    return [...found.values()];
  }

  // Lecture d'un fichier image tel quel (fiche Exiftool).
  async function readFile(bytes, type) {
    const url = URL.createObjectURL(new Blob([bytes], { type }));
    try {
      const img = new Image(); img.src = url; await img.decode();
      const iw = img.naturalWidth, ih = img.naturalHeight;
      return await read((o) => {
        let k = Math.min(1, o.max / Math.max(iw, ih));
        if (o.min && Math.min(iw, ih) < o.min) k = Math.max(1, Math.min(4, o.min / Math.min(iw, ih), o.max / Math.max(iw, ih)));
        const w = Math.max(1, Math.round(iw * k)), h = Math.max(1, Math.round(ih * k));
        const c = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
        c.fillStyle = o.bg; c.fillRect(0, 0, w, h);
        c.imageSmoothingQuality = 'high'; c.drawImage(img, 0, 0, w, h);
        return { c, k, s: { x: 0, y: 0 }, w, h };
      });
    } finally { URL.revokeObjectURL(url); }
  }

  const FORMATS = { QRCode: 'QR code', QRCodeModel2: 'QR code', QRCodeModel1: 'QR code', MicroQRCode: 'Micro QR', DataMatrix: 'Data Matrix' };
  // Déjà lisibles tels quels : le décodeur n'y ajouterait rien.
  const PLAIN = /^(WIFI|BEGIN|MECARD|MATMSG|SMSTO|SMS|TEL|MAILTO):/i;

  // from : nom de l'image, pour le carnet.
  function show(list, codes, say, from) {
    list.textContent = ''; list.hidden = !codes.length;
    const btn = (label, title, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.title = title; b.addEventListener('click', fn); return b; };
    codes.forEach((c, i) => {
      const row = document.createElement('div'); row.className = 'rt-code';
      const kind = document.createElement('span'); kind.className = 'chip accent'; kind.textContent = (codes.length > 1 ? i + 1 + ' · ' : '') + (FORMATS[c.format] || c.format);
      const text = document.createElement('span'); text.className = 'mono rt-code-text'; text.textContent = c.text || '(vide)';
      row.append(kind, text, btn('Copier', 'Copie le texte', () => navigator.clipboard.writeText(c.text).then(() => say('Texte copié.'), (e) => say('Copie impossible : ' + e.message, true))));
      row.append(UATU_KEEP.button((FORMATS[c.format] || c.format) + (from ? ' de ' + from : ''), c.text) || '');
      // Le panneau ouvre Outils > Décoder avec ce texte : paramètres d'URL, base64, coordonnées, dates, ID…
      if (EMBED && c.text.length >= 4 && !PLAIN.test(c.text)) row.append(btn('Décoder', 'Ouvre ce texte dans Outils > Décoder', () => parent.postMessage({ type: 'uatu-viewer:decode', q: c.text }, location.origin)));
      if (/^https?:\/\//i.test(c.text)) row.append(btn('Ouvrir', 'Ouvre le lien dans Safari', () => openExternal(c.text)));
      list.append(row);
    });
  }

  return { read, readFile, show };
})();
