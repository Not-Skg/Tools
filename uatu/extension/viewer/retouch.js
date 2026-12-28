// Uatu — mode retouche de la fiche Exiftool.
// On y entre par « Retoucher », on en sort par « ‹ Fiche ». Tout est calculé sur le Mac et rien n'est écrasé :
// l'image d'origine reste en mémoire telle quelle, la retouche n'est qu'une liste de réglages rejoués dessus.
/* global UATU_ZIP, uploadToLens, uploadToYandex, uploadToBing, uploadToTineye, uploadToAll, UATU_CODES, UATU_WARP */
const UATU_RETOUCH = (() => {
  const q = (id) => document.getElementById('rt-' + id);
  const box = document.getElementById('retouch');
  const stage = q('stage'), canvas = q('canvas'), selBox = q('sel'), quads = q('quads');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const SEND_MAX = 3000;  // côté max envoyé aux moteurs : au-delà, certains refusent l'image
  const SEND_MIN = 200;   // petit côté min : une zone minuscule est agrandie (×4 au plus)
  const KEEP = 40;        // px de l'image toujours visibles quand on la déplace
  const PIXELS_MAX = 100e6; // limite prudente d'un canvas
  const NEUTRAL = { light: 0, contrast: 0, sharp: 0, black: 0, white: 255, gamma: 1 };

  let base = null;        // image d'origine décodée : { id, img, w, h }
  let name = 'image';
  // Géométrie : pixel source = centre + L · (pixel retouché − milieu). L est une rotation, avec miroir éventuel.
  // `angle` (redressement, en degrés) s'ajoute à la base ; w0 × h0 est le cadre avant redressement.
  // src : image sur laquelle porte la géométrie, l'originale ou celle issue d'une déformation (gardée dans l'historique).
  let st = null;          // { src, cx, cy, L:[a,b,c,d], angle, w0, h0, adj, sel }
  let past = [], future = [], pending = null;
  let view = { zoom: 1, x: 0, y: 0 }; // zoom relatif à « ajusté », décalage en px CSS
  let raw = null;         // pixels visibles avant réglages (cache)
  let peek = false;       // « Original » maintenu
  let codes = [];
  let codesAt = '';
  let isOpen = false;

  // ---------- État et historique ----------
  const clone = (s) => ({ ...s, L: [...s.L], adj: { ...s.adj }, sel: s.sel && { ...s.sel } });
  const whole = (src) => ({ src, cx: src.w / 2, cy: src.h / 2, L: [1, 0, 0, 1], angle: 0, w0: src.w, h0: src.h });
  const fresh = () => ({ ...whole(base), adj: { ...NEUTRAL }, sel: null });
  const sig = (s) => JSON.stringify([s.src.id, s.cx, s.cy, s.L, s.angle, s.w0, s.h0, s.adj]);
  const isEdited = () => !!st && sig(st) !== sig(fresh());

  function begin() { if (!pending) pending = clone(st); }
  function commit() {
    if (pending && sig(pending) !== sig(st)) { past.push(pending); if (past.length > 100) past.shift(); future = []; trim(); }
    pending = null;
    syncUi();
  }
  // Chaque déformation garde son image en mémoire : au-delà de 6, les plus vieilles étapes sont oubliées.
  function trim() {
    while (new Set([...past, st].map((s) => s.src.id)).size > 7) past.shift();
  }
  function edit(fn) { begin(); fn(); raw = null; commit(); draw(); }
  function step(from, to) {
    commit();
    if (!from.length) return;
    const size = () => [st.w0, st.h0].sort().join(), before = size();
    to.push(clone(st));
    st = from.pop();
    raw = null;
    if (size() !== before) fit(); // recadrage défait ou refait : le cadre n'est plus le même
    syncUi(); draw();
  }

  // ---------- Géométrie ----------
  const mul = (m, n) => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3]];
  const rot = (deg) => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [c, -s, s, c]; };

  // Matrice et taille effectives. Redressée, l'image est resserrée juste assez pour ne pas montrer de coins vides.
  function frame() {
    const L = mul(st.L, rot(-st.angle));
    let s = 1;
    if (st.angle) {
      for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const x = sx * st.w0 / 2, y = sy * st.h0 / 2;
        const dx = L[0] * x + L[1] * y, dy = L[2] * x + L[3] * y;
        if (Math.abs(dx) > 1e-9) s = Math.min(s, (dx > 0 ? st.src.w - st.cx : st.cx) / Math.abs(dx));
        if (Math.abs(dy) > 1e-9) s = Math.min(s, (dy > 0 ? st.src.h - st.cy : st.cy) / Math.abs(dy));
      }
    }
    return { L, w: Math.max(1, st.w0 * s), h: Math.max(1, st.h0 * s) };
  }

  // Dessine l'image retouchée (sans les réglages) : 1 px retouché = k px du canvas, origine en (ox, oy).
  function paint(c, f, k, ox, oy) {
    const T = [f.L[0], f.L[2], f.L[1], f.L[3]]; // inverse d'une matrice orthogonale = sa transposée
    c.save();
    c.beginPath(); c.rect(ox, oy, f.w * k, f.h * k); c.clip();
    c.setTransform(k * T[0], k * T[2], k * T[1], k * T[3],
      ox + k * (f.w / 2 - T[0] * st.cx - T[1] * st.cy), oy + k * (f.h / 2 - T[2] * st.cx - T[3] * st.cy));
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    c.drawImage(st.src.img, 0, 0, st.src.w, st.src.h);
    c.restore();
  }

  function turn(dir) {
    edit(() => {
      const f = frame(), s = st.sel, k = metrics().k;
      st.L = mul(st.L, rot(-90 * dir));
      [st.w0, st.h0] = [st.h0, st.w0];
      if (s) st.sel = dir > 0 ? { x: f.h - s.y - s.h, y: s.x, w: s.h, h: s.w } : { x: s.y, y: f.w - s.x - s.w, w: s.h, h: s.w };
      // La position choisie est gardée ; zoomé, on tourne autour de ce qu'on regarde, à la même échelle.
      if (view.zoom > 1) view = { zoom: view.zoom * k / metrics().k, x: -view.y * dir, y: view.x * dir };
    });
  }
  function mirror() {
    edit(() => {
      const f = frame(), s = st.sel;
      st.L = mul(st.L, [-1, 0, 0, 1]);
      st.angle = -st.angle;
      if (s) s.x = f.w - s.x - s.w;
      if (view.zoom > 1) view.x = -view.x;
    });
  }
  function crop() {
    if (!st.sel) return;
    edit(() => {
      const f = frame(), s = roundSel(st.sel, f);
      const x = s.x + s.w / 2 - f.w / 2, y = s.y + s.h / 2 - f.h / 2;
      st.cx += f.L[0] * x + f.L[1] * y;
      st.cy += f.L[2] * x + f.L[3] * y;
      st.L = f.L; st.angle = 0; st.w0 = s.w; st.h0 = s.h; st.sel = null;
      view = { zoom: 1, x: 0, y: 0 };
    });
  }
  function roundSel(s, f) {
    const x = clamp(Math.round(s.x), 0, Math.max(0, f.w - 1)), y = clamp(Math.round(s.y), 0, Math.max(0, f.h - 1));
    return { x, y, w: clamp(Math.round(s.w), 1, f.w - x), h: clamp(Math.round(s.h), 1, f.h - y) };
  }

  // ---------- Réglages (lumière, contraste, niveaux, netteté) ----------
  function lut(a) {
    const t = new Uint8ClampedArray(256);
    const k = a.contrast >= 0 ? 1 + a.contrast / 100 * 3 : 1 + a.contrast / 100;
    const gain = Math.pow(2, a.light / 100 * 2.5);
    for (let i = 0; i < 256; i++) {
      let v = clamp((i - a.black) / Math.max(1, a.white - a.black), 0, 1);
      v = Math.min(1, Math.pow(v, 1 / a.gamma) * gain);
      t[i] = ((v - 0.5) * k + 0.5) * 255;
    }
    return t;
  }

  // Flou gaussien d'un plan de gris, pour le masque de netteté.
  function blur(src, w, h, sigma) {
    const r = Math.max(1, Math.ceil(sigma * 2.5)), kern = new Float32Array(r + 1);
    let sum = 0;
    for (let i = 0; i <= r; i++) { kern[i] = Math.exp(-i * i / (2 * sigma * sigma)); sum += i ? 2 * kern[i] : kern[i]; }
    for (let i = 0; i <= r; i++) kern[i] /= sum;
    const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0, o = y * w; x < w; x++) {
      let v = src[o + x] * kern[0];
      for (let i = 1; i <= r; i++) v += kern[i] * (src[o + (x < i ? 0 : x - i)] + src[o + (x + i >= w ? w - 1 : x + i)]);
      tmp[o + x] = v;
    }
    for (let y = 0; y < h; y++) {
      const o = y * w;
      for (let x = 0; x < w; x++) out[o + x] = tmp[o + x] * kern[0];
      for (let i = 1; i <= r; i++) {
        const up = (y < i ? 0 : y - i) * w, dn = (y + i >= h ? h - 1 : y + i) * w, kv = kern[i];
        for (let x = 0; x < w; x++) out[o + x] += kv * (tmp[up + x] + tmp[dn + x]);
      }
    }
    return out;
  }

  function adjust(src, a, sigma) {
    const out = new ImageData(src.width, src.height), s = src.data, d = out.data, t = lut(a), n = s.length;
    for (let i = 0; i < n; i += 4) { d[i] = t[s[i]]; d[i + 1] = t[s[i + 1]]; d[i + 2] = t[s[i + 2]]; d[i + 3] = s[i + 3]; }
    if (a.sharp > 0) {
      const gray = new Float32Array(n / 4), amount = a.sharp / 100 * 3;
      for (let i = 0, p = 0; i < n; i += 4, p++) gray[p] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const soft = blur(gray, src.width, src.height, sigma);
      for (let i = 0, p = 0; i < n; i += 4, p++) { const e = (gray[p] - soft[p]) * amount; d[i] += e; d[i + 1] += e; d[i + 2] += e; }
    }
    return out;
  }
  const hasAdj = (a) => Object.keys(NEUTRAL).some((k) => a[k] !== NEUTRAL[k]);
  // Rayon de netteté en px retouchés, puis à l'échelle affichée : l'aperçu ressemble ainsi au fichier produit.
  const sigmaFor = (f, k) => clamp(Math.max(f.w, f.h) / 1200, 0.8, 4) * k;

  // ---------- Affichage ----------
  function metrics() {
    const f = frame(), sw = stage.clientWidth, sh = stage.clientHeight;
    const k = Math.min(sw / f.w, sh / f.h, 8) * view.zoom;
    // L'image se déplace librement, même hors du cadre : il en reste toujours un bout visible.
    const place = (len, room, off) => clamp((room - len) / 2 + off, KEEP - len, room - KEEP);
    const ox = place(f.w * k, sw, view.x), oy = place(f.h * k, sh, view.y);
    view.x = ox - (sw - f.w * k) / 2; view.y = oy - (sh - f.h * k) / 2;
    return { f, k, ox, oy, sw, sh };
  }

  let queued = false;
  function draw() { if (!queued && isOpen) { queued = true; requestAnimationFrame(() => { queued = false; if (isOpen && st) drawNow(); }); } }
  function drawNow() {
    const m = metrics(), dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.round(m.sw * dpr), ch = Math.round(m.sh * dpr);
    if (!cw || !ch) return;
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; raw = null; }
    const a = peek ? NEUTRAL : st.adj;
    if (!raw) {
      if (warp && warp.mode === 'pull') raw = pulled(m, dpr, cw, ch);
      else {
        ctx.clearRect(0, 0, cw, ch);
        paint(ctx, m.f, m.k * dpr, m.ox * dpr, m.oy * dpr);
        raw = ctx.getImageData(0, 0, cw, ch);
      }
    }
    ctx.putImageData(hasAdj(a) ? adjust(raw, a, Math.max(0.5, sigmaFor(m.f, m.k * dpr))) : raw, 0, 0);
    placeSel(m);
    placeQuads(m);
    placeWarp(m);
    q('dims').textContent = `${Math.round(m.f.w)} × ${Math.round(m.f.h)} px`;
    q('pct').textContent = Math.round(m.k * 100) + ' %';
    q('fit').hidden = view.zoom === home() && Math.abs(view.x) < 1 && Math.abs(view.y) < 1;
  }
  function placeSel(m) {
    const s = st.sel;
    selBox.hidden = !s || !!warp;
    if (s) Object.assign(selBox.style, { left: m.ox + s.x * m.k + 'px', top: m.oy + s.y * m.k + 'px', width: s.w * m.k + 'px', height: s.h * m.k + 'px' });
  }
  function placeQuads(m) {
    quads.textContent = '';
    if (warp || codesAt !== geoSig()) return;
    codes.forEach((c, i) => {
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      p.setAttribute('points', c.quad.map((v) => `${m.ox + v.x * m.k},${m.oy + v.y * m.k}`).join(' '));
      quads.append(p);
      if (codes.length > 1) {
        const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        t.setAttribute('x', m.ox + c.quad[0].x * m.k + 4); t.setAttribute('y', m.oy + c.quad[0].y * m.k + 14);
        t.textContent = String(i + 1);
        quads.append(t);
      }
    });
  }
  const geoSig = () => JSON.stringify([st.src.id, st.cx, st.cy, st.L, st.angle, st.w0, st.h0]);
  // Quand on tire les coins, un peu de marge autour pour pouvoir sortir du cadre.
  const home = () => (warp && warp.mode === 'pull' ? 0.75 : 1);
  function fit() { view = { zoom: home(), x: 0, y: 0 }; raw = null; draw(); }
  function zoomAt(z, px, py) {
    const m = metrics();
    const cx = (px - m.ox) / m.k, cy = (py - m.oy) / m.k;
    const z2 = clamp(z, 0.4, 40), k2 = m.k / view.zoom * z2;
    view = { zoom: z2, x: px - cx * k2 - (m.sw - m.f.w * k2) / 2, y: py - cy * k2 - (m.sh - m.f.h * k2) / 2 };
    raw = null; draw();
  }

  // ---------- Histogramme et niveaux ----------
  function histogram() {
    const f = frame(), s = st.sel ? roundSel(st.sel, f) : { x: 0, y: 0, w: f.w, h: f.h };
    const k = Math.min(1, 300 / Math.max(s.w, s.h));
    const c = new OffscreenCanvas(Math.max(1, Math.round(s.w * k)), Math.max(1, Math.round(s.h * k))).getContext('2d', { willReadFrequently: true });
    paint(c, f, k, -s.x * k, -s.y * k);
    const d = c.getImageData(0, 0, c.canvas.width, c.canvas.height).data, h = new Uint32Array(256);
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 8) h[Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2])]++;
    return h;
  }
  function drawHist() {
    const c = q('hist'), g = c.getContext('2d'), h = histogram();
    // Racine carrée : les petits groupes de pixels restent visibles à côté d'un grand aplat.
    const max = Math.sqrt(Math.max(1, ...h));
    g.clearRect(0, 0, 256, 40);
    g.fillStyle = '#5e6b66';
    for (let i = 0; i < 256; i++) { const y = Math.sqrt(h[i]) / max * 40; g.fillRect(i, 40 - y, 1, y); }
  }
  function autoLevels() {
    const h = histogram();
    let total = 0; for (const n of h) total += n;
    const cut = total * 0.005;
    let b = 0, w = 255;
    for (let s = h[0]; b < 254 && s <= cut; s += h[++b]);
    for (let s = h[255]; w > 1 && s <= cut; s += h[--w]);
    if (w - b < 4) { say('Zone presque unie : rien à étirer.'); return; }
    let sum = 0, n = 0;
    for (let i = b; i <= w; i++) { sum += h[i] * (i - b) / (w - b); n += h[i]; }
    const mean = clamp(sum / n, 0.02, 0.98);
    edit(() => { Object.assign(st.adj, { black: b, white: w, gamma: +clamp(Math.log(mean) / Math.log(0.45), 0.5, 2.5).toFixed(2) }); });
  }
  const midPos = (a) => a.black + (a.white - a.black) * Math.pow(0.5, a.gamma);
  function setLevel(which, v) {
    const a = st.adj;
    if (which === 'black') a.black = Math.round(clamp(v, 0, a.white - 4));
    else if (which === 'white') a.white = Math.round(clamp(v, a.black + 4, 255));
    else a.gamma = +clamp(Math.log(clamp((v - a.black) / (a.white - a.black), 0.02, 0.98)) / Math.log(0.5), 0.1, 5).toFixed(2);
    syncLevels(); draw();
  }
  function syncLevels() {
    const a = st.adj;
    const put = (id, pos, label, now) => { const e = q(id); e.style.left = pos / 255 * 100 + '%'; e.setAttribute('aria-valuenow', now); e.title = label; };
    put('black', a.black, 'Sombres : vers la droite, les ombres deviennent plus noires', a.black);
    put('gamma', midPos(a), 'Moyens : vers la gauche, l\'image s\'éclaircit sans brûler les clairs', a.gamma);
    put('white', a.white, 'Clairs : vers la gauche, les parties claires deviennent plus blanches', a.white);
  }
  for (const which of ['black', 'gamma', 'white']) {
    const h = q(which);
    h.addEventListener('pointerdown', (e) => { e.preventDefault(); h.focus(); h.setPointerCapture(e.pointerId); begin(); h.dataset.drag = '1'; });
    h.addEventListener('pointermove', (e) => { if (!h.dataset.drag) return; const r = q('levels').getBoundingClientRect(); setLevel(which, (e.clientX - r.left) / r.width * 255); });
    for (const ev of ['pointerup', 'pointercancel']) h.addEventListener(ev, () => { if (h.dataset.drag) { delete h.dataset.drag; commit(); } });
    h.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
      if (!d) return;
      e.preventDefault(); begin();
      setLevel(which, (which === 'gamma' ? midPos(st.adj) : st.adj[which]) + d * (e.shiftKey ? 10 : which === 'gamma' ? 2 : 1));
      commit();
    });
  }

  // ---------- Curseurs ----------
  const SLIDERS = { light: ['adj', ''], contrast: ['adj', ''], sharp: ['adj', ''], angle: ['', '°'] };
  const getVal = (id) => SLIDERS[id][0] ? st.adj[id] : st.angle;
  function setVal(id, v) {
    if (id !== 'angle') { st.adj[id] = v; return; }
    const before = frame(), s = st.sel;
    st.angle = v; raw = null;
    if (s) { // la zone suit le cadre, qui se resserre un peu
      const f = frame();
      const x0 = clamp(s.x + (f.w - before.w) / 2, 0, f.w - 1), y0 = clamp(s.y + (f.h - before.h) / 2, 0, f.h - 1);
      st.sel = { x: x0, y: y0, w: Math.min(s.w, f.w - x0), h: Math.min(s.h, f.h - y0) };
    }
  }
  for (const id of Object.keys(SLIDERS)) {
    const r = q(id);
    r.addEventListener('input', () => { begin(); setVal(id, +r.value); showVal(id); stage.classList.toggle('grid', id === 'angle'); draw(); });
    r.addEventListener('change', () => { stage.classList.remove('grid'); commit(); });
    // Double-clic sur le curseur ou son nom : retour à zéro.
    r.closest('label').addEventListener('dblclick', (e) => { e.preventDefault(); edit(() => setVal(id, 0)); });
  }
  function showVal(id) {
    const v = getVal(id);
    q(id + '-v').textContent = (v > 0 ? '+' : v < 0 ? '−' : '') + String(Math.abs(v)).replace('.', ',') + SLIDERS[id][1];
  }

  function syncUi() {
    for (const id of Object.keys(SLIDERS)) { q(id).value = String(getVal(id)); showVal(id); }
    syncLevels(); drawHist(); syncSel();
    q('undo').disabled = !past.length;
    q('redo').disabled = !future.length;
    q('reset').disabled = !isEdited();
    q('peek').disabled = !hasAdj(st.adj);
    if (codesAt && codesAt !== geoSig()) clearCodes();
  }
  function syncSel() {
    const f = frame(), s = st.sel && roundSel(st.sel, f);
    q('crop').disabled = !s;
    q('target').textContent = s ? `zone ${Math.round(s.w)} × ${Math.round(s.h)}` : isEdited() ? 'image retouchée' : 'image entière';
    q('target').classList.toggle('accent', !!s);
  }
  function say(t, bad) { const n = q('note'); n.textContent = t; n.classList.toggle('flag', !!bad); }

  // ---------- Déformation ----------
  // « Tirer » : les coins et les bords de l'image se déplacent, l'image suit.
  // « Mettre à plat » : on pose les 4 coins sur un panneau, un écran… vu de biais ; il devient un rectangle vu de face.
  const WARP_PIXELS = 16e6; // taille max de l'image déformée
  let warp = null;          // { mode, pts: 4 points en px retouchés (haut gauche, haut droite, bas droite, bas gauche), back, last, small }
  let warpId = 0;
  const corners = (x, y, w, h) => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
  const copyPts = (p) => p.map((v) => ({ ...v }));

  function startWarp(mode) {
    const f = frame(), s = st.sel;
    warp = { mode, back: [], last: -1, small: null, pts: mode === 'pull' ? corners(0, 0, f.w, f.h) : s ? corners(s.x, s.y, s.w, s.h) : corners(f.w * 0.25, f.h * 0.25, f.w * 0.5, f.h * 0.5) };
    warp.start = copyPts(warp.pts);
    box.classList.add('warping');
    q('warp-bar').hidden = false; q('warp').hidden = false;
    q('warp-pull').setAttribute('aria-pressed', String(mode === 'pull'));
    q('warp-flat').setAttribute('aria-pressed', String(mode === 'flat'));
    q('warp-help').textContent = mode === 'pull'
      ? 'Tire un coin pour la perspective, un bord pour étirer ou incliner (Maj : étirer seulement).'
      : 'Pose les 4 coins sur ceux du panneau, de la plaque ou de l\'écran vu de biais : il sera remis de face.';
    setHand(false);
    fit(); syncWarp();
  }
  function endWarp() {
    if (!warp) return;
    warp = null; drag = null;
    stage.classList.remove('panning');
    box.classList.remove('warping');
    q('warp-bar').hidden = true; q('warp').hidden = true;
    fit();
  }
  const syncWarp = () => { q('warp-ok').disabled = warp.mode === 'pull' && JSON.stringify(warp.pts) === JSON.stringify(warp.start); };
  function moveWarp(pts) { if (UATU_WARP.valid(pts)) { warp.pts = pts; if (warp.mode === 'pull') raw = null; syncWarp(); draw(); } }
  // Poignées 0 à 3 : coins ; 4 à 7 : bords (haut, droite, bas, gauche), qui emmènent leurs deux coins.
  function shifted(pts, i, dx, dy, straight) {
    const p = copyPts(pts), a = i % 4, b = (i + 1) % 4;
    if (i < 4) { p[i].x += dx; p[i].y += dy; return p; }
    if (straight) { // seulement perpendiculairement au bord
      const ex = p[b].x - p[a].x, ey = p[b].y - p[a].y, l = Math.hypot(ex, ey), n = (dx * -ey + dy * ex) / l;
      dx = n * -ey / l; dy = n * ex / l;
    }
    for (const j of [a, b]) { p[j].x += dx; p[j].y += dy; }
    return p;
  }

  // L'image retouchée entière, sans les réglages de lumière, à l'échelle k.
  function raster(k) {
    const f = frame(), c = new OffscreenCanvas(Math.max(1, Math.round(f.w * k)), Math.max(1, Math.round(f.h * k))).getContext('2d', { willReadFrequently: true });
    paint(c, f, Math.max(c.canvas.width / f.w, c.canvas.height / f.h), 0, 0);
    return UATU_WARP.levels(c.canvas);
  }
  // Aperçu en direct de « tirer », en px du canvas affiché.
  function pulled(m, dpr, cw, ch) {
    const k = Math.min(1, m.k * dpr, 2400 / Math.max(m.f.w, m.f.h));
    if (!warp.small || warp.small.k !== k) warp.small = { k, src: raster(k) };
    const src = warp.small.src;
    const seen = warp.pts.map((p) => ({ x: (m.ox + p.x * m.k) * dpr, y: (m.oy + p.y * m.k) * dpr }));
    return UATU_WARP.warp(src, UATU_WARP.homography(seen, corners(0, 0, src[0].w, src[0].h)), cw, ch);
  }
  function placeWarp(m) {
    if (!warp) return;
    const p = warp.pts.map((v) => ({ x: m.ox + v.x * m.k, y: m.oy + v.y * m.k }));
    const path = 'M' + p.map((v) => `${v.x},${v.y}`).join('L') + 'Z';
    q('warp-line').setAttribute('d', path);
    q('warp-shade').setAttribute('d', warp.mode === 'flat' ? `M0,0H${m.sw}V${m.sh}H0Z${path}` : '');
    for (const h of q('warp').querySelectorAll('i')) {
      const i = +h.dataset.w, a = p[i % 4], b = p[(i + 1) % 4], at = i < 4 ? a : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      h.style.left = at.x + 'px'; h.style.top = at.y + 'px';
      h.classList.toggle('on', i === warp.last);
    }
  }
  async function applyWarp() {
    if (!warp || q('warp-ok').disabled) return;
    const job = warp, btn = q('warp-ok');
    btn.disabled = true; say('Calcul…');
    await new Promise((r) => setTimeout(r, 30)); // laisse le message s'afficher
    if (warp !== job || !st) return;
    try {
      let to, w, h;
      if (job.mode === 'pull') {
        const xs = job.pts.map((p) => p.x), ys = job.pts.map((p) => p.y), x0 = Math.min(...xs), y0 = Math.min(...ys);
        w = Math.max(...xs) - x0; h = Math.max(...ys) - y0;
        to = job.pts.map((p) => ({ x: p.x - x0, y: p.y - y0 }));
      } else {
        const len = (a, b) => Math.hypot(job.pts[a].x - job.pts[b].x, job.pts[a].y - job.pts[b].y);
        w = Math.max(len(0, 1), len(3, 2)); h = Math.max(len(0, 3), len(1, 2));
        // Proportions vraies : calculables tant que l'image vient telle quelle de la photo (centre optique connu).
        const f = frame(), photo = job.pts.map((p) => { const x = p.x - f.w / 2, y = p.y - f.h / 2; return { x: st.cx + f.L[0] * x + f.L[1] * y, y: st.cy + f.L[2] * x + f.L[3] * y }; });
        const r = st.src === base ? UATU_WARP.ratio(photo, { x: base.w / 2, y: base.h / 2 }, Math.max(base.w, base.h)) : null;
        if (r) { if (w / h < r) w = h * r; else h = w / r; }
        to = corners(0, 0, w, h);
      }
      const f = frame(), k = Math.min(1, Math.sqrt(WARP_PIXELS / (f.w * f.h))), src = raster(k);
      const z = Math.min(1, Math.sqrt(WARP_PIXELS / (w * h)), 8000 / Math.max(w, h)), W = Math.max(1, Math.round(w * z)), H = Math.max(1, Math.round(h * z));
      const from = job.mode === 'pull' ? corners(0, 0, src[0].w, src[0].h) : job.pts.map((p) => ({ x: p.x * src[0].w / f.w, y: p.y * src[0].h / f.h }));
      const pix = UATU_WARP.warp(src, UATU_WARP.homography(to.map((p) => ({ x: p.x * W / w, y: p.y * H / h })), from), W, H);
      const c = new OffscreenCanvas(W, H);
      c.getContext('2d').putImageData(pix, 0, 0);
      endWarp();
      edit(() => { Object.assign(st, whole({ id: ++warpId, img: c, w: W, h: H }), { sel: null }); });
      fit(); say('');
    } catch (e) { btn.disabled = false; say('Déformation impossible : ' + e.message, true); }
  }
  q('deform').addEventListener('click', () => startWarp('pull'));
  q('warp-pull').addEventListener('click', () => startWarp('pull'));
  q('warp-flat').addEventListener('click', () => startWarp('flat'));
  q('warp-no').addEventListener('click', endWarp);
  q('warp-ok').addEventListener('click', applyWarp);

  // ---------- Sélection, déplacement, zoom ----------
  let drag = null, space = false, hand = false;
  // Deux outils : « Zone » (glisser choisit une zone) et « Déplacer » (glisser bouge l'image). Espace : main provisoire.
  const syncTool = () => {
    stage.classList.toggle('pan', hand || space);
    q('tool-zone').setAttribute('aria-pressed', String(!hand));
    q('tool-hand').setAttribute('aria-pressed', String(hand));
  };
  const setHand = (on) => { hand = on; syncTool(); };
  q('tool-zone').addEventListener('click', () => setHand(false));
  q('tool-hand').addEventListener('click', () => setHand(true));
  const at = (e) => { const r = stage.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  stage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button') || (e.button !== 0 && e.button !== 1)) return;
    e.preventDefault(); stage.focus({ preventScroll: true }); stage.setPointerCapture(e.pointerId);
    const p = at(e), m = metrics(), o = { x: (p.x - m.ox) / m.k, y: (p.y - m.oy) / m.k };
    if (hand || space || e.button === 1) { stage.classList.add('panning'); drag = { mode: 'pan', p, view: { ...view } }; return; }
    if (warp) {
      const i = e.target.dataset && e.target.dataset.w;
      if (i != null) { warp.last = +i; drag = { mode: 'warp', i: +i, p, pts: copyPts(warp.pts), k: m.k }; draw(); }
      else { stage.classList.add('panning'); drag = { mode: 'pan', p, view: { ...view } }; }
      return;
    }
    const h = e.target.dataset && e.target.dataset.h;
    if (h) drag = { mode: 'size', h, s: { ...st.sel }, o };
    else if (e.target === selBox) drag = { mode: 'move', s: { ...st.sel }, o };
    else drag = { mode: 'new', o, p, before: st.sel };
  });
  stage.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const p = at(e), m = metrics(), W = m.f.w, H = m.f.h;
    if (drag.mode === 'pan') { view.x = drag.view.x + p.x - drag.p.x; view.y = drag.view.y + p.y - drag.p.y; raw = null; draw(); return; }
    if (drag.mode === 'warp') { drag.on = true; moveWarp(shifted(drag.pts, drag.i, (p.x - drag.p.x) / drag.k, (p.y - drag.p.y) / drag.k, e.shiftKey)); return; }
    const x = clamp((p.x - m.ox) / m.k, 0, W), y = clamp((p.y - m.oy) / m.k, 0, H);
    if (drag.mode === 'new') {
      if (!drag.on && Math.hypot(p.x - drag.p.x, p.y - drag.p.y) < 5) return;
      drag.on = true;
      const x0 = clamp(drag.o.x, 0, W), y0 = clamp(drag.o.y, 0, H);
      st.sel = { x: Math.min(x, x0), y: Math.min(y, y0), w: Math.abs(x - x0), h: Math.abs(y - y0) };
    } else if (drag.mode === 'move') {
      const s = drag.s;
      st.sel = { ...s, x: clamp(s.x + (p.x - m.ox) / m.k - drag.o.x, 0, W - s.w), y: clamp(s.y + (p.y - m.oy) / m.k - drag.o.y, 0, H - s.h) };
    } else {
      let { x: l, y: t, w, h } = drag.s, r = l + w, b = t + h;
      if (drag.h.includes('w')) l = x; if (drag.h.includes('e')) r = x;
      if (drag.h.includes('n')) t = y; if (drag.h.includes('s')) b = y;
      st.sel = { x: Math.min(l, r), y: Math.min(t, b), w: Math.abs(r - l), h: Math.abs(b - t) };
    }
    placeSel(m); syncSel();
  });
  const endDrag = () => {
    if (!drag) return;
    const d = drag; drag = null; stage.classList.remove('panning');
    if (d.mode === 'pan') return;
    if (d.mode === 'warp') { if (d.on && warp) warp.back.push(d.pts); return; }
    if (d.mode === 'new' && !d.on) st.sel = null; // simple clic : on retire la zone
    if (st.sel && (st.sel.w < 2 || st.sel.h < 2)) st.sel = null;
    placeSel(metrics()); syncSel(); drawHist();
  };
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);
  stage.addEventListener('wheel', (e) => {
    const p = at(e);
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoomAt(view.zoom * Math.exp(-e.deltaY * 0.01), p.x, p.y); }
    else { e.preventDefault(); view.x -= e.deltaX; view.y -= e.deltaY; raw = null; draw(); }
  }, { passive: false });
  // Pincement sur le trackpad : Safari envoie ses propres événements.
  let g0 = 1;
  stage.addEventListener('gesturestart', (e) => { e.preventDefault(); g0 = view.zoom; });
  stage.addEventListener('gesturechange', (e) => { e.preventDefault(); const p = at(e); zoomAt(g0 * e.scale, p.x, p.y); });
  stage.addEventListener('gestureend', (e) => e.preventDefault());
  const zoomBy = (r) => {
    const m = metrics(), s = st.sel; // vers la zone choisie si elle existe
    if (s) zoomAt(view.zoom * r, clamp(m.ox + (s.x + s.w / 2) * m.k, 0, m.sw), clamp(m.oy + (s.y + s.h / 2) * m.k, 0, m.sh));
    else zoomAt(view.zoom * r, m.sw / 2, m.sh / 2);
  };
  new ResizeObserver(() => { if (isOpen) { raw = null; draw(); } }).observe(stage);

  // ---------- Image produite ----------
  // opts : max / min (côtés, px), adjusted, bg (fond pour le JPEG, qui n'a pas de transparence).
  function render(opts = {}) {
    const f = frame(), s = st.sel ? roundSel(st.sel, f) : { x: 0, y: 0, w: f.w, h: f.h };
    let k = Math.min(1, Math.sqrt(PIXELS_MAX / (s.w * s.h)));
    if (opts.max) k = Math.min(k, opts.max / Math.max(s.w, s.h));
    if (opts.min && Math.min(s.w, s.h) < opts.min) k = Math.max(1, Math.min(4, opts.min / Math.min(s.w, s.h), (opts.max || Infinity) / Math.max(s.w, s.h)));
    if (opts.scale) k *= opts.scale;
    const w = Math.max(1, Math.round(s.w * k)), h = Math.max(1, Math.round(s.h * k));
    const c = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
    paint(c, f, k, -s.x * k, -s.y * k);
    if (opts.adjusted !== false && hasAdj(st.adj)) c.putImageData(adjust(c.getImageData(0, 0, w, h), st.adj, Math.max(0.5, sigmaFor(f, k))), 0, 0);
    if (opts.bg) { c.globalCompositeOperation = 'destination-over'; c.fillStyle = opts.bg; c.fillRect(0, 0, w, h); }
    return { c, k, s, w, h, adjusted: opts.adjusted !== false && hasAdj(st.adj) };
  }
  const png = () => render().c.canvas.convertToBlob({ type: 'image/png' });

  async function reverse(fn, btn) {
    btn.disabled = true;
    say('Préparation de l\'image…');
    try {
      const r = render({ max: SEND_MAX, min: SEND_MIN, bg: '#fff' });
      const blob = await r.c.canvas.convertToBlob({ type: 'image/jpeg', quality: 0.94 });
      await fn(new Uint8Array(await blob.arrayBuffer()), 'image/jpeg');
    } catch (e) { say('Envoi impossible : ' + e.message + '. « Copier » puis ⌘V dans la page du moteur.', true); }
    btn.disabled = false;
  }
  for (const [id, fn] of [['lens', (b, t) => uploadToLens(b, t)], ['yandex', (b, t) => uploadToYandex(b, t)], ['bing', (b, t) => uploadToBing(b, t)], ['tineye', (b, t) => uploadToTineye(b, t)], ['all', (b, t) => uploadToAll(b, t)]]) {
    q(id).addEventListener('click', (e) => { q('note').classList.remove('flag'); reverse(fn, e.currentTarget); });
  }
  q('copy').addEventListener('click', () => {
    // Safari exige que l'écriture parte du clic : on lui passe une promesse d'image.
    navigator.clipboard.write([new ClipboardItem({ 'image/png': png() })]).then(() => say('Image copiée.'), (e) => say('Copie impossible : ' + e.message, true));
  });
  q('save').addEventListener('click', async () => {
    try {
      const file = name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[^\p{L}\p{N}_.-]+/gu, '_').slice(0, 60) + (st.sel ? '_zone' : '_retouche') + '.png';
      UATU_ZIP.save(await png(), file);
      say('Enregistrée dans Téléchargements : ' + file);
    } catch (e) { say('Enregistrement impossible : ' + e.message, true); }
  });

  // ---------- QR codes et codes-barres (codes.js) ----------
  function clearCodes() { codes = []; codesAt = ''; quads.textContent = ''; q('codes').hidden = true; q('codes').textContent = ''; }
  async function readCodes() {
    const btn = q('scan');
    btn.disabled = true; clearCodes(); say('Lecture…');
    try {
      const where = geoSig(), zone = !!st.sel;
      const found = await UATU_CODES.read(render);
      if (!st || geoSig() !== where) { say(''); return; }
      codes = found; codesAt = where;
      UATU_CODES.show(q('codes'), codes, say, name);
      placeQuads(metrics());
      say(codes.length ? '' : `Aucun code lu dans ${zone ? 'la zone' : 'l\'image'}. ` + (zone ? 'Élargis un peu la zone ou augmente le contraste.' : 'Entoure le code avec la souris, puis relance.'));
    } catch (e) { say('Lecture impossible : ' + e.message, true); }
    finally { btn.disabled = false; }
  }

  // ---------- Boutons et clavier ----------
  q('back').addEventListener('click', () => close());
  q('undo').addEventListener('click', () => step(past, future));
  q('redo').addEventListener('click', () => step(future, past));
  q('reset').addEventListener('click', () => { edit(() => { st = fresh(); }); fit(); });
  q('left').addEventListener('click', () => turn(-1));
  q('right').addEventListener('click', () => turn(1));
  q('mirror').addEventListener('click', mirror);
  q('crop').addEventListener('click', crop);
  q('auto').addEventListener('click', autoLevels);
  q('fine').addEventListener('click', () => {
    const on = q('levels-box').hidden;
    q('levels-box').hidden = !on;
    q('fine').setAttribute('aria-expanded', String(on));
  });
  q('scan').addEventListener('click', readCodes);
  q('fit').addEventListener('click', fit);
  q('in').addEventListener('click', () => zoomBy(1.5));
  q('out').addEventListener('click', () => zoomBy(1 / 1.5));
  const setPeek = (on) => { if (peek !== on) { peek = on; draw(); } };
  q('peek').addEventListener('pointerdown', () => setPeek(true));
  q('peek').addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setPeek(true); } });
  q('peek').addEventListener('keyup', () => setPeek(false));
  for (const ev of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(ev, () => setPeek(false));

  document.addEventListener('keydown', (e) => {
    if (!isOpen || !st) return;
    const free = e.target === stage || e.target === document.body; // rien d'autre n'attend cette touche
    const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
    if (warp) {
      if (mod && k === 'z') { e.preventDefault(); if (warp.back.length) moveWarp(warp.back.pop()); return; }
      if (e.key === 'Escape') { e.preventDefault(); endWarp(); return; }
      if (e.key === 'Enter' && free) { e.preventDefault(); applyWarp(); return; }
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (d && free && warp.last >= 0) { // le dernier point saisi, pixel d'écran par pixel d'écran
        e.preventDefault();
        const n = (e.shiftKey ? 10 : 1) / metrics().k;
        warp.back.push(copyPts(warp.pts)); moveWarp(shifted(warp.pts, warp.last, d[0] * n, d[1] * n));
        return;
      }
    }
    if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) step(future, past); else step(past, future); }
    else if (mod && k === '0') { e.preventDefault(); fit(); }
    else if (e.key === 'Escape') { e.preventDefault(); if (st.sel) { st.sel = null; placeSel(metrics()); syncSel(); drawHist(); } else close(); }
    else if (e.key === ' ' && (free || e.target.type === 'range')) { e.preventDefault(); space = true; syncTool(); }
    else if (free) {
      if (e.key === 'Enter') { e.preventDefault(); crop(); }
      else if (e.key.startsWith('Arrow')) { // flèches : décaler l'image
        e.preventDefault();
        const d = e.shiftKey ? 80 : 20;
        view.x += e.key === 'ArrowRight' ? d : e.key === 'ArrowLeft' ? -d : 0;
        view.y += e.key === 'ArrowDown' ? d : e.key === 'ArrowUp' ? -d : 0;
        raw = null; draw();
      }
      else if (e.key === '+' || e.key === '=') zoomBy(1.5);
      else if (e.key === '-') zoomBy(1 / 1.5);
    }
  });
  // Après un clic sur un bouton, le clavier revient à l'image : Espace + glisser marche aussitôt.
  box.addEventListener('click', (e) => { if (isOpen && e.detail && e.target.closest('button')) stage.focus({ preventScroll: true }); });
  const endSpace = () => { space = false; syncTool(); };
  document.addEventListener('keyup', (e) => { if (e.key === ' ') endSpace(); });
  window.addEventListener('blur', endSpace);

  // ---------- Entrée, sortie ----------
  let loadedFrom = null;
  // Même image qu'à la dernière ouverture : on reprend la retouche où elle en était.
  async function open(bytes, type, fileName) {
    if (loadedFrom !== bytes) {
      const url = URL.createObjectURL(new Blob([bytes], { type }));
      try {
        const i = new Image(); i.src = url; await i.decode();
        if (!i.naturalWidth) throw new Error('image sans dimensions');
        // Décodée une fois pour toutes (orientation EXIF comprise) ; à défaut on garde l'élément image.
        base = { id: 0, img: await createImageBitmap(i).catch(() => i), w: i.naturalWidth, h: i.naturalHeight };
      } finally { URL.revokeObjectURL(url); }
      loadedFrom = bytes; name = fileName || 'image';
      st = fresh(); past = []; future = []; pending = null; clearCodes(); say('Glisse sur l\'image pour choisir une zone : les boutons ne prennent alors que cette zone.');
    }
    isOpen = true;
    box.hidden = false;
    document.documentElement.classList.add('retouching');
    window.scrollTo(0, 0);
    setHand(false); fit(); syncUi();
    stage.focus({ preventScroll: true });
  }
  function close() {
    if (!isOpen) return;
    endWarp(); commit();
    isOpen = false; peek = false; drag = null; endSpace();
    box.hidden = true;
    document.documentElement.classList.remove('retouching');
    document.dispatchEvent(new CustomEvent('uatu-retouch-close'));
  }
  function forget() { close(); loadedFrom = null; base = null; st = null; past = []; future = []; }

  return { open, close, forget, isOpen: () => isOpen, isEdited };
})();
