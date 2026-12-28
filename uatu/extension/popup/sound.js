// Uatu — section « Son » de la fiche vidéo ou audio : forme d'onde, spectrogramme, points remarquables, morse, transcription (transcribe.js).
// Tout est calculé ici (lib/morse.js) ; le fichier n'est téléchargé qu'une fois, sur clic, et rien n'est envoyé.
/* global el, miniBtn, section, flash, showView, loadTool, videoBlob, fmtDur, UATU_MORSE, UATU_GEO, transcribeCard */

const soundCache = new Map(); // url → résultat d'analyse

const secs = (t) => t < 60 ? t.toFixed(t < 10 ? 2 : 1).replace('.', ',') + ' s' : fmtDur(Math.floor(t));

function wavRate(b) {
  const d = new DataView(b);
  if (d.byteLength < 44 || d.getUint32(0) !== 0x52494646) return 0;
  for (let p = 12; p + 16 < Math.min(d.byteLength, 65536);) { if (d.getUint32(p) === 0x666d7420) return d.getUint32(p + 12, true); const n = d.getUint32(p + 4, true); p += 8 + n + (n & 1); }
  return 0;
}

async function analyzeSound(url, duration, onProgress) {
  if (soundCache.has(url)) return soundCache.get(url);
  const blob = await videoBlob(url, onProgress);
  onProgress('décodage du son');
  const bytes = await blob.arrayBuffer();
  // Fréquence d'origine quand elle est connue ; plus basse sur les très longs fichiers, pour ménager la mémoire.
  let rate = duration > 2400 ? 8000 : duration > 900 ? 16000 : wavRate(bytes) || 44100;
  rate = Math.max(8000, Math.min(96000, rate));
  let buf;
  try { buf = await new OfflineAudioContext(1, 1, rate).decodeAudioData(bytes); }
  catch (e) { throw new Error('pas de piste son lisible par Safari dans ce fichier'); }
  const chans = [];
  for (let c = 0; c < Math.min(2, buf.numberOfChannels); c++) chans.push(buf.getChannelData(c));
  // Deux canaux identiques : un seul suffit.
  if (chans.length === 2) { let same = true; for (let i = 0; i < chans[0].length; i += 7) if (Math.abs(chans[0][i] - chans[1][i]) > 1e-4) { same = false; break; } if (same) chans.pop(); }
  const tick = () => new Promise((ok) => setTimeout(ok));
  onProgress('recherche de morse');
  await tick();
  const morse = await UATU_MORSE.findMorse(chans, buf.sampleRate, { tick });
  const marks = UATU_MORSE.findMarks(chans, buf.sampleRate, morse.slice(0, 1));
  const r = { chans, rate: buf.sampleRate, dur: buf.duration, morse, marks, reduced: duration > 900 };
  soundCache.set(url, r);
  if (soundCache.size > 3) soundCache.delete(soundCache.keys().next().value);
  return r;
}

// Dessin de l'onde ou du spectrogramme, avec zoom, tête de lecture et bande « morse » sous l'onde.
function soundView(r, media) {
  const css = getComputedStyle(document.documentElement);
  const C = (n) => css.getPropertyValue(n).trim();
  const H = 132, AXIS = 16, ROW = 13;
  let mode = 'wave', from = 0, span = r.dur, reading = r.morse[0] || null, dead = false;
  const box = el('div', 'snd');
  const bar = el('div', 'snd-bar');
  const cv = el('canvas', 'snd-cv');
  cv.title = 'Clic : écouter à partir d\'ici';
  const pos = el('input', 'snd-pos'); pos.type = 'range'; pos.min = '0'; pos.max = '1000'; pos.value = '0'; pos.title = 'Se déplacer dans le son'; pos.setAttribute('aria-label', 'Se déplacer dans le son');
  const back = document.createElement('canvas'); // fond redessiné seulement quand la vue change

  const tog = (id, label, title) => { const b = el('button', 'toggle mini', label); b.type = 'button'; b.title = title; b.setAttribute('aria-pressed', String(mode === id)); b.addEventListener('click', () => { mode = id; wB.setAttribute('aria-pressed', String(id === 'wave')); sB.setAttribute('aria-pressed', String(id === 'spec')); draw(); }); return b; };
  const wB = tog('wave', 'Onde', 'Forme d\'onde : le volume au fil du temps');
  const sB = tog('spec', 'Spectrogramme', 'Fréquences au fil du temps : montre les tons cachés, et les textes ou dessins glissés dans le son');
  const range = el('span', 'snd-range');
  bar.append(wB, sB, range,
    miniBtn('−', 'Dézoomer', () => zoom(2)), miniBtn('+', 'Zoomer', () => zoom(0.5)), miniBtn('Tout', 'Voir tout le son', () => view(0, r.dur)));

  // Résumé min/max par blocs de 128 échantillons, pour redessiner vite.
  const x = r.chans[0], BL = 128, nb = Math.ceil(x.length / BL), mn = new Float32Array(nb), mx = new Float32Array(nb);
  let peak = 1e-4;
  for (const [c, d] of r.chans.entries()) for (let b = 0; b < nb; b++) {
    let lo = c ? mn[b] : 0, hi = c ? mx[b] : 0;
    for (let i = b * BL, e = Math.min(d.length, i + BL); i < e; i++) { if (d[i] < lo) lo = d[i]; if (d[i] > hi) hi = d[i]; }
    mn[b] = lo; mx[b] = hi; if (hi > peak) peak = hi; if (-lo > peak) peak = -lo;
  }

  function view(a, s) {
    span = Math.max(Math.min(0.05, r.dur), Math.min(r.dur, s));
    from = Math.max(0, Math.min(r.dur - span, a));
    pos.hidden = span >= r.dur * 0.999;
    pos.value = String(r.dur > span ? Math.round(from / (r.dur - span) * 1000) : 0);
    draw();
  }
  const zoom = (k) => { const t = media && media.currentTime >= from && media.currentTime <= from + span && media.currentTime > 0 ? media.currentTime : from + span / 2; view(t - span * k / 2, span * k); };
  pos.addEventListener('input', () => { from = +pos.value / 1000 * (r.dur - span); draw(); });
  cv.addEventListener('wheel', (e) => { if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || span >= r.dur) return; e.preventDefault(); view(from + e.deltaX / cv.clientWidth * span, span); }, { passive: false });
  cv.addEventListener('click', (e) => seek(from + (e.clientX - cv.getBoundingClientRect().left) / cv.clientWidth * span));
  function seek(t) {
    if (!media) return;
    media.currentTime = t;
    const p = media.play(); if (p) p.catch(() => {});
  }

  // Place le texte sous l'onde sans jamais sauter une lettre : lettres sous leurs signes si toutes tiennent,
  // sinon mots entiers sur trois lignes au plus, sinon une invitation à zoomer.
  const LFONT = '600 10.5px ' + C('--mono');
  const pen = document.createElement('canvas').getContext('2d'); pen.font = LFONT;
  const CW = pen.measureText('M').width;
  function layLetters(W, f0, s0) {
    if (!reading) return { rows: 1, items: [] };
    const X = (t) => (t - f0) / s0 * W, inside = (x, w) => Math.max(w / 2 + 1, Math.min(W - w / 2 - 1, x));
    const seen = (l) => l.b >= f0 && l.a <= f0 + s0;
    const items = []; let prev = -Infinity, fits = true;
    for (const l of reading.letters) {
      if (!seen(l)) continue;
      const x = inside((X(l.a) + X(l.b)) / 2, CW);
      if (x - prev < CW + 0.5) { fits = false; break; }
      items.push({ text: l.ch, x, row: 0 }); prev = x;
    }
    if (fits) return { rows: 1, items };
    const words = []; let cur = null;
    for (const l of reading.letters) {
      if (seen(l)) { if (!cur) words.push(cur = { text: '', a: l.a, b: l.b }); cur.text += l.ch; cur.b = l.b; }
      if (l.word) cur = null;
    }
    const end = [-Infinity, -Infinity, -Infinity]; let rows = 1;
    for (const w of words) {
      const len = w.text.length * CW; w.x = inside((X(Math.max(f0, w.a)) + X(Math.min(f0 + s0, w.b))) / 2, len);
      w.row = end.findIndex((e) => w.x - len / 2 > e + CW * 0.8);
      if (w.row < 0) return { rows: 1, items: [], hint: true };
      end[w.row] = w.x + len / 2; rows = Math.max(rows, w.row + 1);
    }
    return { rows, items: words };
  }

  let job = 0;
  async function draw() {
    const mine = ++job;
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = Math.max(200, cv.clientWidth || 380);
    const lay = layLetters(W, from, span), STRIP = 11 + ROW * lay.rows, tot = H + STRIP + AXIS;
    range.textContent = span >= r.dur * 0.999 ? secs(r.dur) : secs(from) + ' à ' + secs(from + span);
    const f0 = from, s0 = span;
    let sp = null;
    if (mode === 'spec') sp = await UATU_MORSE.spectrogram(x, r.rate, { from: Math.floor(f0 * r.rate), to: Math.ceil((f0 + s0) * r.rate), cols: Math.round(W * dpr), n: s0 < 1 ? 512 : 1024 });
    if (mine !== job || dead) return;
    cv.style.height = tot + 2 + 'px'; // bordure comprise
    back.width = cv.width = Math.round(W * dpr); back.height = cv.height = Math.round(tot * dpr);
    const g = back.getContext('2d'); g.scale(dpr, dpr);
    g.fillStyle = C('--sunken'); g.fillRect(0, 0, W, tot);
    const X = (t) => (t - f0) / s0 * W;
    if (sp) drawSpec(g, sp, W); else {
      for (const m of r.marks) if (m.b) { g.fillStyle = m.kind === 'eclat' ? C('--danger-soft') : 'rgba(141,154,148,.12)'; g.fillRect(X(m.a), 0, Math.max(2, X(m.b) - X(m.a)), H); }
      g.fillStyle = C('--accent');
      const px = 1 / dpr, per = s0 * r.rate / (W * dpr);
      for (let i = 0; i < W * dpr; i++) {
        const a = f0 * r.rate + i * per, b = a + per; let lo = 0, hi = 0;
        if (per >= BL * 2) for (let k = Math.floor(a / BL); k < Math.min(nb, b / BL); k++) { if (mn[k] < lo) lo = mn[k]; if (mx[k] > hi) hi = mx[k]; }
        else { lo = Infinity; hi = -Infinity; for (const d of r.chans) for (let k = Math.floor(a); k <= Math.min(d.length - 1, b); k++) { if (d[k] < lo) lo = d[k]; if (d[k] > hi) hi = d[k]; } if (lo > hi) lo = hi = 0; }
        const y = H / 2 - hi / peak * (H / 2 - 4), h = (hi - lo) / peak * (H / 2 - 4);
        g.fillRect(i * px, y, px, Math.max(px, h));
      }
    }
    // Bande morse : points et traits calés sous l'onde, puis le texte.
    if (reading) {
      g.fillStyle = C('--warn'); g.textAlign = 'center';
      for (const l of reading.letters) if (l.b >= f0 && l.a <= f0 + s0) for (const [a, b] of l.marks) g.fillRect(X(a), H + 4, Math.max(0.7, X(b) - X(a)), 4);
      g.font = LFONT;
      for (const t of lay.items) g.fillText(t.text, t.x, H + 20 + ROW * t.row);
      if (lay.hint) { g.fillStyle = C('--faint'); g.fillText('Zoome (+) pour voir les lettres sous l\'onde', W / 2, H + 20); }
    }
    // Axe du temps
    g.fillStyle = C('--faint'); g.font = '10px ' + C('--mono'); g.textAlign = 'left';
    const raw = s0 / (W / 70), mag = 10 ** Math.floor(Math.log10(raw)), step = s0 > 60 ? [5, 10, 15, 30, 60, 120, 300, 600, 1200, 3600].find((v) => v >= raw) || 7200 : [1, 2, 5, 10].map((v) => v * mag).find((v) => v >= raw);
    for (let t = Math.ceil(f0 / step) * step; t < f0 + s0 - step * 0.3; t += step) { g.fillRect(X(t), H + STRIP, 1, 4); g.fillText(s0 > 60 ? fmtDur(t) || '0:00' : (+t.toFixed(3) + '').replace('.', ',') + ' s', X(t) + 3, H + STRIP + 12); }
    head();
  }
  function drawSpec(g, sp, W) {
    const { db, cols, bins } = sp, h = Math.min(bins, H * 2), im = new ImageData(cols, h);
    let top = -120; for (let i = 0; i < db.length; i += 3) if (db[i] > top) top = db[i];
    for (let c = 0; c < cols; c++) for (let y = 0; y < h; y++) {
      const k0 = Math.floor((h - 1 - y) * bins / h), k1 = Math.max(k0 + 1, Math.floor((h - y) * bins / h));
      let v = -200; for (let k = k0; k < k1; k++) if (db[c * bins + k] > v) v = db[c * bins + k];
      const t = Math.max(0, Math.min(1, (v - top + 70) / 70)), p = (y * cols + c) * 4;
      // Noir → vert sapin → ivoire
      const a = Math.min(1, t / 0.65), b = Math.max(0, (t - 0.65) / 0.35);
      im.data[p] = 10 + a * 69 + b * 157; im.data[p + 1] = 15 + a * 164 + b * 51; im.data[p + 2] = 13 + a * 127 + b * 77; im.data[p + 3] = 255;
    }
    const t = document.createElement('canvas'); t.width = cols; t.height = h; t.getContext('2d').putImageData(im, 0, 0);
    g.drawImage(t, 0, 0, W, H);
    g.font = '10px ' + C('--mono'); g.textAlign = 'right';
    const top2 = sp.rate / 2, st = [250, 500, 1000, 2000, 4000, 5000, 10000].find((s) => top2 / s <= 5) || 10000;
    for (let f = st; f < top2 * 0.97; f += st) { const y = H - f / top2 * H, s = f >= 1000 ? (f / 1000 + '').replace('.', ',') + ' kHz' : f + ' Hz', w = g.measureText(s).width; g.fillStyle = 'rgba(10,15,13,.7)'; g.fillRect(W - w - 7, y - 7, w + 6, 13); g.fillStyle = C('--fg'); g.fillText(s, W - 4, y + 3); }
  }
  function head() {
    if (!back.width) return;
    const g = cv.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(back, 0, 0);
    if (!media) return;
    const t = media.currentTime; if (t < from || t > from + span) return;
    g.fillStyle = C('--fg'); g.fillRect(Math.round((t - from) / span * cv.width), 0, Math.max(1, cv.width / cv.clientWidth), cv.height);
  }
  // Tête de lecture : la vue zoomée suit la lecture.
  let raf = 0;
  const loop = () => { if (!cv.isConnected) { dead = true; ro.disconnect(); return; } if (media.currentTime > from + span && span < r.dur * 0.999) view(media.currentTime, span); else head(); if (!media.paused) raf = requestAnimationFrame(loop); };
  if (media) { media.addEventListener('play', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(loop); }); media.addEventListener('seeked', head); }
  let lastW = 0;
  const ro = new ResizeObserver(() => { if (cv.clientWidth && cv.clientWidth !== lastW) { lastW = cv.clientWidth; draw(); } });
  ro.observe(cv);
  pos.hidden = true;
  box.append(bar, cv, pos);
  box.layout = () => layLetters(cv.clientWidth, from, span); // pour les tests
  return { box, view, seek, setReading: (m) => { reading = m; draw(); } };
}

function copyBtn(label, text, title) {
  const b = miniBtn(label, title || 'Copier', () => { navigator.clipboard.writeText(text); b.textContent = 'Copié'; setTimeout(() => { b.textContent = label; }, 1200); });
  return b;
}

// Une lecture du texte trouvé : libellé, texte, et boutons utiles (copier, décoder, lieux).
function readingRow(label, text, title) {
  const row = el('div', 'mrs-more');
  const k = el('span', 'chip accent', label); k.title = title;
  const acts = el('div', 'vid-actions');
  acts.append(copyBtn('Copier', text), UATU_KEEP.button(label, text));
  const geo = UATU_GEO.findAll(text.toLowerCase(), { strict: false }).find((g) => g.kind === 'geohash' && g.raw.length >= 6 && /\d/.test(g.raw));
  if (geo) acts.append(miniBtn('Localiser', 'Ce code se lit comme un geohash : l\'ouvrir sur la carte', () => { showView('geo'); loadTool('geo', geo.raw); }, 'primary'));
  row.append(k, el('code', 'mrs-t2', text), acts);
  if (geo) row.append(el('p', 'doc-msg', `Peut être un geohash : ${geo.lat.toFixed(6)}, ${geo.lon.toFixed(6)}. À confirmer avec le reste du message.`));
  return row;
}

function morseCard(r, sv) {
  const card = el('div', 'mrs');
  function show(m) {
    const kids = [];
    const top = el('div', 'chips');
    const sure = m.score >= 0.8 ? 'lecture nette' : m.score >= 0.6 ? 'lecture probable' : 'lecture incertaine';
    const c = (t, title, cls) => { const x = el('span', 'chip' + (cls || ''), t); x.title = title; top.append(x); };
    c(sure, 'Régularité du rythme et part de signes reconnus : ' + Math.round(m.score * 100) + ' %', m.score >= 0.6 ? ' accent' : '');
    if (m.freq) c(Math.round(m.freq) + ' Hz', 'Fréquence du ton qui porte le morse');
    c(Math.round(m.wpm) + ' mots/min', 'Vitesse du morse');
    c(m.via.length > 1 ? 'son et onde d\'accord' : m.via[0] === 'ton' ? 'lu dans le son' : 'lu sur l\'onde', m.via.length > 1 ? 'Le ton isolé et la forme d\'onde donnent le même texte' : m.via[0] === 'ton' ? 'Lu en isolant une fréquence du reste du son' : 'Lu sur le volume, toutes fréquences confondues');
    if (m.channel) c('canal ' + m.channel, 'Trouvé dans ce canal');
    kids.push(top);
    if (r.morse.length > 1) {
      const alt = el('div', 'mrs-alt'); alt.append(el('span', 'k', 'Lectures :'));
      for (const [i, o] of r.morse.entries()) { const b = miniBtn(String(i + 1), o.text.slice(0, 80), () => { show(o); sv.setReading(o); }, 'toggle'); b.setAttribute('aria-pressed', String(o === m)); alt.append(b); }
      kids.push(alt);
    }
    const msg = el('div', 'mrs-text');
    m.letters.forEach((l, i) => {
      const s = el('span', l.ch === UATU_MORSE.UNKNOWN ? 'bad' : '', l.ch);
      s.title = l.code.replace(/\./g, '·').replace(/-/g, '−') + ' à ' + secs(l.a) + '\nClic : écouter et voir cet endroit';
      s.addEventListener('click', () => { const w = 1.2 / m.wpm * 60; sv.view(l.a - w / 3, w); sv.seek(Math.max(0, l.a - 0.05)); });
      msg.append(s); if (l.word && i < m.letters.length - 1) msg.append(' ');
    });
    kids.push(msg);
    const acts = el('div', 'vid-actions');
    acts.append(copyBtn('Copier le texte', m.text), copyBtn('Copier le morse', m.code), UATU_KEEP.button('Morse', m.text) || '', miniBtn('Décoder', 'Envoyer ce texte à Outils > Décoder (base64, hexadécimal, ROT13…)', () => { showView('decode'); loadTool('decode', m.text); }));
    kids.push(acts);
    const tap = UATU_MORSE.multitap(m.text);
    if (tap) kids.push(readingRow('Clavier de téléphone', tap, 'Chiffres répétés comme sur un vieux clavier : 2 = A, 22 = B, 222 = C, 0 = espace'));
    const code = UATU_MORSE.spelled(tap || m.text);
    if (code) kids.push(readingRow('Code épelé', code, 'Lettres seules et chiffres écrits en toutes lettres, mis bout à bout'));
    const det = el('details', 'mrs-code'); det.append(el('summary', '', 'Points et traits'), el('code', '', m.code)); kids.push(det);
    card.replaceChildren(...kids);
  }
  show(r.morse[0]);
  return card;
}

// media : balise <video> ou <audio> de la fiche. onBlob : appelé une fois le fichier chargé (lecture locale).
function soundSection(v, media, onBlob) {
  const out = el('div', 'snd-out');
  const go = miniBtn('Analyser le son', 'Forme d\'onde, spectrogramme et recherche de morse. Le fichier est téléchargé une fois (150 Mo au plus, sans cookies) et analysé ici, rien n\'est envoyé.', () => run(), 'primary');
  const msg = el('p', 'doc-msg');
  const sec = section('Son', go, msg, out);
  async function run() {
    go.disabled = true; msg.className = 'doc-msg'; msg.textContent = '';
    try {
      const r = await analyzeSound(v.url, (media && isFinite(media.duration) && media.duration) || v.dur || 0, (p) => { msg.textContent = p.charAt(0).toUpperCase() + p.slice(1) + '…'; });
      if (!sec.isConnected) return;
      if (onBlob) await onBlob();
      const sv = soundView(r, media);
      const found = el('div', 'snd-found');
      for (const m of r.marks.slice(0, 10)) {
        if (m.a === undefined) { found.append(el('span', 'chip', m.label)); continue; }
        found.append(miniBtn(m.label + ' · ' + secs(m.a) + (m.b - m.a >= 0.1 ? ' (' + secs(m.b - m.a) + ')' : ''), 'Voir cet endroit', () => { const w = Math.max(1, (m.b - m.a) * 2); sv.view((m.a + m.b - w) / 2, w); }, ''));
      }
      if (r.marks.length > 10) found.append(el('span', 'chip faint', '+ ' + (r.marks.length - 10)));
      const kids = [sv.box];
      if (r.marks.length) kids.push(found);
      kids.push(el('h3', '', 'Morse'), r.morse.length ? morseCard(r, sv) : el('p', 'doc-msg', 'Aucun morse repéré, ni dans le son ni sur l\'onde.'));
      kids.push(el('h3', '', 'Transcription'), transcribeCard(r, v.url, sv, media));
      if (r.reduced) kids.push(el('p', 'doc-msg', 'Fichier long : les sons très aigus (au-dessus de ' + r.rate / 2000 + ' kHz) ne sont pas analysés.'));
      out.replaceChildren(...kids);
      go.hidden = true; msg.textContent = '';
    } catch (e) { msg.className = 'doc-msg error'; msg.textContent = 'Analyse impossible : ' + e.message + '.'; }
    finally { go.disabled = false; }
  }
  // Déjà sous la main (fichier du Mac, ou déjà téléchargé) : aucune requête, on analyse tout de suite.
  if (v.local || blobCache.has(v.url)) requestAnimationFrame(run);
  return sec;
}
