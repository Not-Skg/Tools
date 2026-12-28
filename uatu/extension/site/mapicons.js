// Uatu — Carte : icônes des repères, dessinées sur place (aucune image à charger).
// Une icône est un nom de la liste, ou « txt:X » pour une lettre, un chiffre ou un emoji.
(function (root) {
  'use strict';
  // Tracés dans une grille de 16 ; f = rempli, sinon trait.
  const ICONS = {
    dot: ['Repère', 'M8 4.8a3.2 3.2 0 1 0 0 6.4a3.2 3.2 0 0 0 0-6.4z', 1],
    star: ['Étoile', 'M8 1.8l1.9 4 4.3.5-3.2 3 .9 4.3L8 11.4l-3.9 2.2.9-4.3-3.2-3 4.3-.5z', 1],
    flag: ['Drapeau', 'M4 14V2.5M4 3h8l-1.8 2.8L12 8.6H4'],
    cross: ['Cible', 'M8 1.5v4M8 10.5v4M1.5 8h4M10.5 8h4M8 3.5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 0 0 0-9z'],
    question: ['À vérifier', 'M5.4 5.6a2.6 2.6 0 1 1 3.9 2.3C8.4 8.4 8 8.9 8 10M8 13v.1'],
    warning: ['Danger', 'M8 2.2l6.3 11.3H1.7zM8 6.4v3.4M8 11.8v.1'],
    check: ['Confirmé', 'M2.8 8.4l3.4 3.6 7-7.6'],
    house: ['Maison', 'M2 8l6-5.5L14 8M3.8 6.8v6.7h8.4V6.8M6.6 13.5V9.6h2.8v3.9'],
    building: ['Immeuble', 'M3.5 14V2.2h9V14M1.8 14h12.4M6 5h.1M10 5h.1M6 8h.1M10 8h.1M7 14v-3h2v3'],
    tower: ['Antenne', 'M8 6.8V14M5.4 14L8 6.8 10.6 14M8 5.6v.1M5.5 8a3.6 3.6 0 0 1 0-5M10.5 8a3.6 3.6 0 0 0 0-5M3.4 9.6a6.4 6.4 0 0 1 0-8.2M12.6 9.6a6.4 6.4 0 0 0 0-8.2'],
    camera: ['Photo', 'M1.8 5h3l1.2-2h4l1.2 2h3v8H1.8zM8 6.4a2.3 2.3 0 1 0 0 4.6a2.3 2.3 0 0 0 0-4.6z'],
    eye: ['Point de vue', 'M1.2 8S3.8 3.6 8 3.6 14.8 8 14.8 8 12.2 12.4 8 12.4 1.2 8 1.2 8zM8 6.2a1.8 1.8 0 1 0 0 3.6a1.8 1.8 0 0 0 0-3.6z'],
    person: ['Personne', 'M8 2.2a2.6 2.6 0 1 0 0 5.2a2.6 2.6 0 0 0 0-5.2zM2.8 14c0-3 2.3-4.8 5.2-4.8s5.2 1.8 5.2 4.8'],
    car: ['Voiture', 'M2 11.5V8.2l1.8-4h8.4l1.8 4v3.3zM2 8.2h12M4 11.5v1.8M12 11.5v1.8M4.6 9.9h.1M11.3 9.9h.1'],
    train: ['Train', 'M4 2h8v9H4zM4 7h8M6 9.2h.1M10 9.2h.1M5.6 11L4 14M10.4 11l1.6 3'],
    plane: ['Avion', 'M8 1.4c.8 0 1.1 1 1.1 2v2.8l5.1 3.2v1.4L9.1 9.4v2.9l1.6 1.2v1L8 13.8l-2.7.7v-1l1.6-1.2V9.4l-5.1 1.4V9.4l5.1-3.2V3.4c0-1 .3-2 1.1-2z', 1],
    ship: ['Bateau', 'M2 9.2h12l-1.8 4.3H3.8zM4.2 9V5.6h7.6V9M8 5.4V2.4'],
    phone: ['Téléphone', 'M4.5 1.8h7v12.4h-7zM7.2 12h1.6'],
    wifi: ['Wi-Fi', 'M1.6 6.4a9 9 0 0 1 12.8 0M3.9 8.9a5.8 5.8 0 0 1 8.2 0M6.1 11.2a2.7 2.7 0 0 1 3.8 0M8 13.2v.1'],
    key: ['Clé', 'M5 7.4a2.9 2.9 0 1 0 0 5.8a2.9 2.9 0 0 0 0-5.8zM7.1 8.4L13.4 2.4M10.6 5l2 2'],
    tree: ['Nature', 'M8 1.6l4 5h-2.2l3 4H3.2l3-4H4zM8 10.6V14.4', 1],
    food: ['Restaurant', 'M4.6 1.8v12.4M2.8 1.8v3.6a1.8 1.8 0 0 0 3.6 0V1.8M11.6 14.2V1.8c-2 .8-2.6 3-2.6 6.4h2.6'],
    shop: ['Commerce', 'M2.6 5.4h10.8l-.8 8.4H3.4zM5.4 7.4V4.2a2.6 2.6 0 0 1 5.2 0v3.2'],
    heart: ['Cœur', 'M8 13.8S1.8 10 1.8 5.8A3.2 3.2 0 0 1 8 4.6a3.2 3.2 0 0 1 6.2 1.2C14.2 10 8 13.8 8 13.8z', 1]
  };
  const dark = (hex) => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) > 165; };
  const char = (icon) => (String(icon).startsWith('txt:') ? String(icon).slice(4) : '');
  // Premier caractère affiché, emojis composés compris.
  function first(s) {
    s = String(s || '').trim();
    if (!s) return '';
    if (root.Intl && Intl.Segmenter) { const g = [...new Intl.Segmenter('fr', { granularity: 'grapheme' }).segment(s)].map((x) => x.segment); return /^[0-9A-Za-z]{2}$/.test(s) ? s : g[0]; }
    return /^[0-9A-Za-z]{2}$/.test(s) ? s : [...s][0];
  }
  function glyph(g, icon, ink, x, y, size) {
    const t = char(icon);
    if (t) {
      g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `700 ${size * (t.length === 2 && /^\w+$/.test(t) ? 0.8 : 0.95)}px -apple-system, "Helvetica Neue", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
      g.fillText(t, x + size / 2, y + size / 2 + size * 0.05);
      return;
    }
    const [, d, full] = ICONS[icon] || ICONS.dot, p = new Path2D(d);
    g.save(); g.translate(x, y); g.scale(size / 16, size / 16);
    g.lineCap = g.lineJoin = 'round'; g.lineWidth = full ? 1 : 1.9; g.strokeStyle = g.fillStyle = ink;
    if (full) g.fill(p);
    g.stroke(p);
    g.restore();
  }
  const W = 32, H = 42, K = 3; // repère de 32 × 42, dessiné trois fois plus grand ; la pointe est en bas au milieu
  function pin(color, icon) {
    const c = document.createElement('canvas');
    c.width = W * K; c.height = H * K;
    const g = c.getContext('2d');
    g.scale(K, K);
    const p = new Path2D('M16 41C14.5 36 3 27.5 3 15.6a13 13 0 0 1 26 0C29 27.5 17.5 36 16 41z');
    g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 2 * K; g.shadowOffsetY = 0.5 * K;
    g.fillStyle = color; g.fill(p);
    g.shadowColor = 'transparent';
    g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(p);
    glyph(g, icon, dark(color) ? '#14201b' : '#fff', 8.5, 8, 15);
    return { width: W * K, height: H * K, data: g.getImageData(0, 0, W * K, H * K).data, ratio: K };
  }
  // Icône seule, pour les boutons et la liste.
  function chip(icon, size, ink) {
    const c = document.createElement('canvas');
    c.width = c.height = size * 3; c.style.width = c.style.height = size + 'px'; c.setAttribute('aria-hidden', 'true');
    const g = c.getContext('2d'); g.scale(3, 3);
    glyph(g, icon, ink, 0, 0, size);
    return c;
  }
  root.UATU_ICONS = { ICONS, pin, chip, first, char, dark };
})(typeof self !== 'undefined' ? self : globalThis);
