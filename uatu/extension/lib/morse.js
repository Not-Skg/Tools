// Uatu — analyse locale du son : enveloppe, morse (par le ton et par la forme d'onde), points remarquables.
// Logique pure (tableaux de nombres en entrée), sans DOM : testable avec Node (tests/morse.mjs).
(function (root) {
  const CODE = {
    '.-': 'A', '-...': 'B', '-.-.': 'C', '-..': 'D', '.': 'E', '..-.': 'F', '--.': 'G', '....': 'H', '..': 'I', '.---': 'J', '-.-': 'K', '.-..': 'L', '--': 'M',
    '-.': 'N', '---': 'O', '.--.': 'P', '--.-': 'Q', '.-.': 'R', '...': 'S', '-': 'T', '..-': 'U', '...-': 'V', '.--': 'W', '-..-': 'X', '-.--': 'Y', '--..': 'Z',
    '-----': '0', '.----': '1', '..---': '2', '...--': '3', '....-': '4', '.....': '5', '-....': '6', '--...': '7', '---..': '8', '----.': '9',
    '.-.-.-': '.', '--..--': ',', '..--..': '?', '.----.': '\'', '-.-.--': '!', '-..-.': '/', '-.--.': '(', '-.--.-': ')', '.-...': '&', '---...': ':', '-.-.-.': ';',
    '-...-': '=', '.-.-.': '+', '-....-': '-', '..--.-': '_', '.-..-.': '"', '...-..-': '$', '.--.-.': '@',
    '.--.-': 'À', '-.-..': 'Ç', '..-..': 'É', '.-..-': 'È', '--.--': 'Ñ', '---.': 'Ö', '..--': 'Ü'
  };
  const UNKNOWN = '□';
  const STEP = 0.002; // pas de l'enveloppe, en secondes

  const median = (a) => { if (!a.length) return 0; const s = Float64Array.from(a).sort(); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a), h = len >> 1;
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = i; k < i + h; k++) {
          const xr = re[k + h] * cr - im[k + h] * ci, xi = re[k + h] * ci + im[k + h] * cr;
          re[k + h] = re[k] - xr; im[k + h] = im[k] - xi; re[k] += xr; im[k] += xi;
          const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
        }
      }
    }
  }

  // Spectrogramme en décibels (0 dB = sinus à pleine échelle). from/to en échantillons.
  async function spectrogram(x, rate, opts) {
    const o = opts || {};
    const from = o.from || 0, to = o.to || x.length;
    const n = o.n || Math.max(256, 2 ** Math.round(Math.log2(rate * 0.03)));
    const cols = Math.max(1, Math.min(o.cols || 1200, Math.ceil((to - from) / (n / 4))));
    const bins = n / 2;
    const db = new Float32Array(cols * bins);
    const win = Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)));
    const re = new Float64Array(n), im = new Float64Array(n);
    for (let c = 0; c < cols; c++) {
      const s = Math.round(from + (c + 0.5) * (to - from) / cols - n / 2);
      for (let i = 0; i < n; i++) { re[i] = (x[s + i] || 0) * win[i]; im[i] = 0; }
      fft(re, im);
      for (let k = 0; k < bins; k++) db[c * bins + k] = 10 * Math.log10((re[k] * re[k] + im[k] * im[k]) * 16 / (n * n) + 1e-12);
      if (o.tick && c % 200 === 199) await o.tick();
    }
    return { db, cols, bins, n, rate, from, to };
  }

  // Les sommes sont tenues par petits blocs (0,5 ms) : un long fichier reste léger en mémoire.
  const blockOf = (rate) => Math.max(1, Math.floor(rate * 0.0005));

  // Volume au fil du temps (toutes fréquences) : la « forme d'onde ».
  function levelEnvelope(x, rate) {
    const q = blockOf(rate), nb = Math.floor(x.length / q), sum = new Float64Array(nb + 1);
    for (let b = 0, i = 0; b < nb; b++) { let t = 0; for (const e = i + q; i < e; i++) t += x[i] * x[i]; sum[b + 1] = sum[b] + t; }
    const hop = rate * STEP / q, w = Math.max(1, Math.round(rate * 0.008 / q));
    const n = Math.floor(nb / hop), out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, Math.round(i * hop) - (w >> 1)), b = Math.min(nb, a + w);
      out[i] = Math.sqrt(Math.max(0, sum[b] - sum[a]) / ((b - a) * q));
    }
    return out;
  }

  // Volume d'un seul ton (démodulation puis double moyenne glissante) : isole le morse d'un fond sonore.
  // width : durée de la fenêtre. Plus longue, elle rejette mieux le bruit, mais floute le morse rapide.
  function toneEnvelope(x, rate, freq, width) {
    const q = blockOf(rate), nb = Math.floor(x.length / q);
    const I = new Float64Array(nb + 1), Q = new Float64Array(nb + 1);
    const a = -2 * Math.PI * freq / rate, wr = Math.cos(a), wi = Math.sin(a);
    let cr = 1, ci = 0;
    for (let b = 0, i = 0; b < nb; b++) {
      let si = 0, sq = 0;
      for (const e = i + q; i < e; i++) { si += x[i] * cr; sq += x[i] * ci; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; }
      I[b + 1] = I[b] + si; Q[b + 1] = Q[b] + sq;
      if ((b & 255) === 255) { const m = Math.hypot(cr, ci); cr /= m; ci /= m; }
    }
    const hop = rate * STEP / q, w = Math.max(1, Math.round(rate * (width || 0.012) / q));
    const n = Math.floor(nb / hop), out = new Float32Array(n), part = 4; // fenêtres décalées = moins de fuites
    const at = (v) => Math.max(0, Math.min(nb, v));
    for (let i = 0; i < n; i++) {
      let si = 0, sq = 0;
      for (let p = 0; p < part; p++) {
        const s = Math.round(i * hop + (p - (part - 1) / 2) * w / part) - (w >> 1);
        si += I[at(s + w)] - I[at(s)]; sq += Q[at(s + w)] - Q[at(s)];
      }
      out[i] = 2 * Math.hypot(si, sq) / (part * w * q);
    }
    return out;
  }

  // Tons présents seulement par moments, sous d'autres sons : raie étroite qui ressort dans une tranche de 5 s.
  function passing(sp) {
    const { db, cols, bins, n, rate, from, to } = sp, kMin = Math.max(9, Math.ceil(150 * n / rate));
    const per = Math.max(10, Math.round(5 * rate / ((to - from) / cols)));
    const kMax = Math.min(bins - 13, Math.floor(12000 * n / rate));
    const found = new Map();
    const pw = new Float64Array(bins);
    for (let c0 = 0; c0 < cols; c0 += per >> 1) {
      const c1 = Math.min(cols, c0 + per); if (c1 - c0 < per / 3) break;
      pw.fill(0);
      for (let c = c0; c < c1; c++) for (let k = kMin - 1; k <= kMax + 12; k++) pw[k] += 10 ** (db[c * bins + k] / 10);
      const lv = pw.map((v) => 10 * Math.log10(v / (c1 - c0) + 1e-12));
      const top = [];
      for (let k = kMin; k <= kMax; k++) {
        if (lv[k] < -75 || lv[k] < lv[k - 1] || lv[k] < lv[k + 1]) continue;
        const nb = []; for (let j = Math.max(1, k - 8); j <= k + 8; j++) if (Math.abs(j - k) > 2) nb.push(lv[j]);
        const up = lv[k] - median(nb);
        if (up > 5) { const a = lv[k - 1], b = lv[k], e = lv[k + 1], d = a - 2 * b + e; top.push([up, k, k + (d ? Math.max(-0.5, Math.min(0.5, 0.5 * (a - e) / d)) : 0)]); }
      }
      // Une raie qui revient à plusieurs endroits pèse plus qu'une note isolée.
      for (const [up, k, exact] of top.sort((a, b) => b[0] - a[0]).slice(0, 3)) {
        const near = [k, k - 1, k + 1].find((j) => found.has(j));
        const f = found.get(near) || { sum: 0, best: 0, exact };
        f.sum += up; if (up > f.best) { f.best = up; f.exact = exact; }
        found.set(near || k, f);
      }
    }
    return [...found.values()].sort((a, b) => b.sum - a.sum).slice(0, 5).map((f) => f.exact * rate / n);
  }

  // Fréquences à essayer : pics du spectre moyen, et raies qui s'allument et s'éteignent franchement.
  function toneCandidates(sp) {
    const { db, cols, bins, n, rate } = sp;
    const mean = new Float64Array(bins), swing = new Float64Array(bins);
    const col = new Float64Array(cols);
    for (let k = 0; k < bins; k++) {
      for (let c = 0; c < cols; c++) { col[c] = db[c * bins + k]; mean[k] += 10 ** (col[c] / 10); }
      mean[k] = 10 * Math.log10(mean[k] / cols + 1e-12);
      const s = Float64Array.from(col).sort();
      swing[k] = s[Math.floor(cols * 0.97)] > -75 ? s[Math.floor(cols * 0.9)] - s[Math.floor(cols * 0.15)] : 0;
    }
    const kMin = Math.max(2, Math.ceil(150 * n / rate));
    const pick = (v, count) => {
      const p = [];
      for (let k = kMin; k < bins - 1; k++) if (v[k] >= v[k - 1] && v[k] >= v[k + 1]) p.push(k);
      return p.sort((a, b) => v[b] - v[a]).slice(0, count);
    };
    // Une raie qui dépasse nettement de son voisinage, même faible.
    const stand = mean.map((v, k) => { const nb = []; for (let j = k - 12; j <= k + 12; j++) if (j > 0 && j < bins && Math.abs(j - k) > 3) nb.push(mean[j]); return v > -80 ? v - median(nb) : 0; });
    const ks = [];
    for (const k of [...pick(mean, 4), ...pick(stand, 5), ...pick(swing, 3)]) if (!ks.some((j) => Math.abs(j - k) <= 2)) ks.push(k);
    return ks.map((k) => {
      const a = mean[k - 1], b = mean[k], c = mean[k + 1], d = a - 2 * b + c;
      return (k + (d ? Math.max(-0.5, Math.min(0.5, 0.5 * (a - c) / d)) : 0)) * rate / n;
    });
  }

  // Enveloppe → suites « son / pas de son ».
  function toRuns(env) {
    const s = Float32Array.from(env).sort();
    const top = s[Math.floor(s.length * 0.995)];
    if (!(top > 1e-4)) return [];
    // Seuil d'Otsu en décibels, puis milieu des deux niveaux en amplitude.
    const B = 100, h = new Float64Array(B), floor = -50;
    const bin = (v) => Math.max(0, Math.min(B - 1, Math.floor((Math.max(floor, 20 * Math.log10(v / top + 1e-9)) - floor) / -floor * B)));
    for (const v of env) h[bin(v)]++;
    let total = env.length, sumAll = 0; for (let i = 0; i < B; i++) sumAll += i * h[i];
    let w0 = 0, s0 = 0, best = -1, cut = B >> 1;
    for (let i = 0; i < B - 1; i++) {
      w0 += h[i]; s0 += i * h[i]; const w1 = total - w0;
      if (!w0 || !w1) continue;
      const d = s0 / w0 - (sumAll - s0) / w1, v = w0 * w1 * d * d;
      if (v > best) { best = v; cut = i; }
    }
    const lim = top * 10 ** ((floor + (cut + 1) / B * -floor) / 20);
    const hi = [], lo = [];
    const every = Math.max(1, Math.floor(env.length / 50000));
    for (let i = 0; i < env.length; i += every) (env[i] > lim ? hi : lo).push(env[i]);
    const H = median(hi), L = median(lo);
    if (!lo.length || H < L * 1.6) return [];
    const mid = (H + L) / 2, gap = (H - L) * 0.12;
    const runs = [];
    let on = env[0] > mid, start = 0;
    for (let i = 1; i <= env.length; i++) {
      const next = i === env.length ? !on : on ? env[i] > mid - gap : env[i] > mid + gap;
      if (next !== on) { runs.push({ on, a: start * STEP, b: i * STEP }); on = next; start = i; }
    }
    return runs;
  }

  function dropGlitches(runs, min) {
    let r = runs.map((x) => ({ ...x }));
    for (const lim of [min / 2, min]) {
      const out = [];
      for (const x of r) {
        const p = out[out.length - 1];
        if (p && (x.b - x.a < lim || p.on === x.on)) p.b = x.b; else out.push({ ...x });
      }
      r = out;
    }
    return r;
  }

  // Sépare des durées en deux groupes (échelle logarithmique).
  function split2(v) {
    const l = v.map(Math.log).sort((a, b) => a - b);
    let best = Infinity, cut = l[l.length - 1] + 1;
    const pre = [0], sq = [0];
    for (const x of l) { pre.push(pre[pre.length - 1] + x); sq.push(sq[sq.length - 1] + x * x); }
    const sse = (a, b) => (sq[b] - sq[a]) - (pre[b] - pre[a]) ** 2 / (b - a);
    for (let i = 1; i < l.length; i++) { const e = sse(0, i) + sse(i, l.length); if (e < best) { best = e; cut = (l[i - 1] + l[i]) / 2; } }
    const c = Math.exp(cut), lo = v.filter((x) => x <= c), hi = v.filter((x) => x > c);
    return { cut: c, lo: median(lo), hi: median(hi), nHi: hi.length };
  }

  // Un passage (suites son/silence) → lettres. Renvoie null si ce n'est pas du morse plausible.
  function decodeRuns(runs) {
    const marks = runs.filter((r) => r.on);
    const gaps = runs.filter((r, i) => !r.on && i > 0 && i < runs.length - 1);
    if (marks.length < 5) return null;
    const dOn = marks.map((r) => r.b - r.a), dOff = gaps.map((r) => r.b - r.a);
    const m = split2(dOn);
    let dot, dash, cut;
    if (m.nHi && m.hi / m.lo >= 1.9) { dot = m.lo; dash = m.hi; cut = Math.sqrt(dot * dash); }
    else {
      // Une seule longueur de signe : c'est le silence court qui dit si ce sont des points ou des traits.
      const all = median(dOn), g = split2(dOff).lo;
      if (all > 2 * g) { dash = all; dot = all / 3; cut = all / 2; } else { dot = all; dash = all * 3; cut = all * 2; }
    }
    if (dot < 0.012 || dot > 1.5 || dash / dot > 5) return null;
    // Silences : entre signes, entre lettres, entre mots. Les seuils suivent le rythme réel (lettres écartées comprises).
    const shortG = dOff.filter((d) => d < 2 * dot);
    const u = shortG.length ? median(shortG) : dot;
    const cutLetter = Math.min(2.2 * dot, Math.max(1.5 * dot, 2 * u));
    const long = dOff.filter((d) => d >= cutLetter).map((d) => Math.min(d, 9 * dot)); // une longue pause reste une fin de mot
    let cutWord = 5 * dot;
    if (long.length) {
      const g = split2(long);
      if (long.length > 1 && g.nHi && g.hi / g.lo > 1.6) cutWord = Math.sqrt(g.lo * g.hi);
      else cutWord = Math.max(5 * dot, median(long) * 1.6);
    }
    const letters = [];
    let cur = null, errOn = 0, errOff = 0, nOff = 0;
    const seq = runs.slice(runs[0].on ? 0 : 1);
    const close = (word) => { if (cur) { cur.ch = CODE[cur.code] || UNKNOWN; cur.word = word; letters.push(cur); cur = null; } };
    for (const [i, r] of seq.entries()) {
      const d = r.b - r.a;
      if (r.on) {
        const isDash = d > cut;
        errOn += Math.min(1, Math.abs(Math.log(d / (isDash ? dash : dot))));
        if (!cur) cur = { code: '', a: r.a, b: r.b, marks: [] };
        cur.code += isDash ? '-' : '.'; cur.b = r.b; cur.marks.push([r.a, r.b]);
      } else if (i < seq.length - 1) {
        if (d >= cutLetter) close(d >= cutWord);
        else { errOff += Math.min(1, Math.abs(Math.log(d / u))); nOff++; }
      }
    }
    close(false);
    const known = letters.filter((l) => l.ch !== UNKNOWN).length / letters.length;
    const ratio = dash / dot;
    const fit = Math.exp(-3 * (errOn / marks.length + (nOff ? errOff / nOff : 0) / 2)) * (ratio < 2.2 || ratio > 4.2 ? 0.8 : 1);
    // Un seul signe répété : bips réguliers (alarme, métronome), pas un message.
    if (letters.length > 3 && new Set(letters.map((l) => l.code)).size === 1) return null;
    // Que des signes très courts sur la longueur : clics d'attaque d'un autre ton, pas un message.
    if (letters.length > 8 && (new Set(letters.map((l) => l.code)).size < 3 || letters.filter((l) => l.code.length < 3).length > 0.85 * letters.length)) return null;
    // Trop de E et de T isolés : typique du bruit ou de la parole, pas d'un message.
    const single = letters.filter((l) => l.code.length === 1).length / letters.length;
    const few = Math.min(1, marks.length / 9);
    const score = known * known * fit * (single > 0.6 ? 0.6 : 1) * (0.7 + 0.3 * few);
    return { letters, dot, dash, score, wpm: 1.2 / dot, a: letters[0].a, b: letters[letters.length - 1].b };
  }

  const textOf = (letters) => letters.map((l, i) => l.ch + (l.word && i < letters.length - 1 ? ' ' : '')).join('');
  const codeOf = (letters) => letters.map((l, i) => l.code + (i === letters.length - 1 ? '' : l.word ? ' / ' : ' ')).join('');

  // Enveloppe → passages en morse (le reste du fichier peut être autre chose).
  function decodeEnvelope(env) {
    return decodePassages(toRuns(env), 0.45);
  }

  function decodePassages(raw, min) {
    if (raw.length < 9) return null;
    const runs = dropGlitches(raw, 0.01);
    const segs = [[]];
    for (const r of runs) { if (!r.on && r.b - r.a > 3.5) segs.push([]); else segs[segs.length - 1].push(r); }
    const good = [];
    for (let s of segs) {
      if (s.length < 9) continue;
      // Deuxième nettoyage, à l'échelle du point trouvé.
      const est = split2(s.filter((r) => r.on).map((r) => r.b - r.a));
      let best = null;
      for (const g of [0, 0.35 * est.lo, 0.3 * est.hi / 3]) { const d = decodeRuns(g ? dropGlitches(s, g) : s); if (d && (!best || d.score > best.score + 0.02)) best = d; }
      if (best && best.score >= min) good.push(best);
    }
    if (!good.length) return null;
    const letters = [];
    for (const g of good) { if (letters.length) letters[letters.length - 1].word = true; letters.push(...g.letters); }
    const n = good.reduce((t, g) => t + g.letters.length, 0);
    const avg = (k) => good.reduce((t, g) => t + g[k] * g.letters.length, 0) / n;
    return { letters, text: textOf(letters), code: codeOf(letters), score: avg('score'), wpm: avg('wpm'), dot: avg('dot'), dash: avg('dash'), segments: good.map((g) => [g.a, g.b]) };
  }

  // Morse sous d'autres sons : on ne garde que les moments où le ton domine nettement les fréquences voisines
  // (une voix, un parasite ou de la musique débordent sur elles), puis on lit chaque passage à part.
  function refine(marks, level, found) {
    // Rythme connu : on récupère les signes de la bonne longueur couverts par un parasite, et les passages trop courts
    // pour être lus seuls. Un signe douteux ne compte que s'il touche presque un signe net.
    const dot = found.dot, dash = found.dash;
    const fits = marks.filter((m) => { const d = m.b - m.a; return ((d > 0.7 * dot && d < 1.8 * dot) || Math.abs(d / dash - 1) < 0.22) && m.v > level * 0.55 && m.v < level * 1.7; });
    const near = fits.filter((m) => m.pure || fits.some((p) => p.pure && Math.min(Math.abs(p.a - m.b), Math.abs(m.a - p.b)) < 4 * dot));
    const groups = [];
    for (const m of near) { const g = groups[groups.length - 1]; if (g && m.a - g[g.length - 1].b < 12 * dot) g.push(m); else groups.push([m]); }
    const kept = groups.filter((g) => g.filter((m) => m.pure).length >= 3);
    if (!kept.length) return null;
    const runs = [];
    for (const m of kept.flat()) { if (runs.length) runs.push({ on: false, a: runs[runs.length - 1].b, b: m.a }); runs.push({ on: true, a: m.a, b: m.b }); }
    const d = decodeRuns(runs);
    if (!d || d.score < 0.6) return null;
    return { letters: d.letters, text: textOf(d.letters), code: codeOf(d.letters), score: d.score, wpm: d.wpm, segments: kept.map((g) => [g[0].a, g[g.length - 1].b]) };
  }

  const signs = (r) => r.letters.reduce((t, l) => t + l.code.length, 0);
  function decodeBuried(x, rate, freq) {
    let best = null;
    for (const width of [0.012, 0.03]) {
      const env = toneEnvelope(x, rate, freq, width), n = env.length;
      const d = Math.max(60, 1.6 / width), lo = toneEnvelope(x, rate, Math.max(40, freq - d), width), hi = toneEnvelope(x, rate, freq + d, width);
      const pure = []; const eps = 1e-4;
      for (let i = 0; i < n; i += 3) if (env[i] > 3 * (Math.max(lo[i], hi[i]) + eps)) pure.push(env[i]);
      if (pure.length * 3 * STEP < 0.4) continue;
      const level = Float64Array.from(pure).sort()[Math.floor(pure.length * 0.6)]; // niveau habituel du ton
      for (const part of [0.4, 0.55]) {
        const mid = level * part, gap = level * 0.08, runs = [], marks = [];
        let on = env[0] > mid, start = 0;
        for (let i = 1; i <= n; i++) {
          const next = i === n ? !on : on ? env[i] > mid - gap : env[i] > mid + gap;
          if (next === on) continue;
          let keep = on;
          if (on) { // pureté du signe entier, bords exclus
            let e = 0, s = 0; const m = Math.min(4, (i - start) >> 2);
            for (let j = start + m; j < i - m; j++) { e += env[j]; s += Math.max(lo[j], hi[j]); }
            keep = e > 1.6 * s;
            marks.push({ a: start * STEP, b: i * STEP, pure: keep, v: e / Math.max(1, i - start - 2 * m) });
          }
          const p = runs[runs.length - 1];
          if (p && p.on === keep) p.b = i * STEP; else runs.push({ on: keep, a: start * STEP, b: i * STEP });
          on = next; start = i;
        }
        const first = decodePassages(runs, 0.6);
        const r = first && (refine(marks, level, first) || first);
        // Un signe perdu coupe une lettre en deux : on compte les signes lus, pas les lettres.
        if (r && (!best || r.score * signs(r) > best.score * signs(best))) best = r;
      }
    }
    return best;
  }

  // channels : [Float32Array, …]. Renvoie les lectures en morse, de la plus sûre à la moins sûre.
  async function findMorse(channels, rate, opts) {
    const tick = (opts && opts.tick) || (async () => {});
    const readings = [];
    const rank = (r) => r.score * Math.log(4 + r.letters.length) * (r.via && r.via.length > 1 ? 1.1 : 1);
    const add = (r, via, freq, channel) => {
      if (!r) return;
      const same = readings.find((x) => x.text === r.text);
      // Même ton lu deux fois : seule la meilleure lecture reste.
      const twin = same || !freq ? -1 : readings.findIndex((x) => x.freq && Math.abs(x.freq - freq) < 40);
      if (twin >= 0) { if (rank(readings[twin]) >= rank(r)) return; readings.splice(twin, 1); }
      if (same) { if (!same.via.includes(via)) same.via.push(via); if (freq && !same.freq) same.freq = freq; if (r.score > same.score) { same.score = r.score; } return; }
      readings.push({ ...r, via: [via], freq: freq || 0, channel });
    };
    for (const [c, x] of channels.entries()) {
      const label = channels.length > 1 ? ['gauche', 'droite'][c] || 'canal ' + (c + 1) : '';
      add(decodeEnvelope(levelEnvelope(x, rate)), 'onde', 0, label);
      await tick();
      const cols = Math.min(6000, Math.ceil(x.length / rate / 0.02));
      const sp = await spectrogram(x, rate, { cols, tick });
      // Analyse plus fine en fréquence pour les tons brefs couverts par d'autres sons.
      const fine = await spectrogram(x, rate, { cols: Math.min(6000, Math.ceil(x.length / rate / 0.04)), n: 2 ** Math.round(Math.log2(rate * 0.05)), tick });
      const tones = toneCandidates(sp);
      for (const f of passing(fine)) if (!tones.some((t) => Math.abs(t - f) < 12)) tones.push(f);
      for (const f of tones) { add(decodeEnvelope(toneEnvelope(x, rate, f)), 'ton', f, label); await tick();
        // Lecture déjà nette sur ce ton : inutile de chercher plus loin.
        if (readings.some((r) => r.freq && Math.abs(r.freq - f) < 40 && r.score > 0.93)) continue;
        add(decodeBuried(x, rate, f), 'ton', f, label); await tick();
      }
    }
    readings.sort((a, b) => rank(b) - rank(a));
    // Les lectures nettement moins bonnes que la première ne feraient que du bruit.
    return readings.filter((r, i) => !i || (r.score > readings[0].score * 0.8 && r.letters.length >= 3)).slice(0, 4);
  }

  // --- Deuxième lecture : ce que le texte trouvé cache encore ---
  const KEYS = { 2: 'ABC', 3: 'DEF', 4: 'GHI', 5: 'JKL', 6: 'MNO', 7: 'PQRS', 8: 'TUV', 9: 'WXYZ' };
  // Clavier de téléphone : « 44 666 555 2 » → « HOLA » ; un 0 isolé est une espace. '' si ce n'en est pas.
  function multitap(text) {
    const g = String(text).trim().split(/[\s,./-]+/);
    if (g.length < 3 || !g.some((x) => x.length > 1)) return '';
    let out = '';
    for (const x of g) {
      if (/^0+$/.test(x)) { out += ' '; continue; }
      const k = KEYS[x[0]];
      if (!k || x.length > k.length || !/^(\d)\1*$/.test(x)) return '';
      out += k[x.length - 1];
    }
    return out.replace(/ +/g, ' ').trim();
  }
  const NUM = { ZERO: 0, ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5, SIX: 6, SEVEN: 7, EIGHT: 8, NINE: 9, UN: 1, DEUX: 2, TROIS: 3, QUATRE: 4, CINQ: 5, SEPT: 7, HUIT: 8, NEUF: 9 };
  // Code épelé dans une phrase : « … AT D Q C THREE U » → « DQC3U » (5 caractères au moins).
  function spelled(text) {
    let best = '', cur = '';
    for (const w of [...String(text).toUpperCase().split(/\s+/), '']) {
      const c = /^[A-Z0-9]$/.test(w) ? w : Object.prototype.hasOwnProperty.call(NUM, w) ? String(NUM[w]) : '';
      if (c) { cur += c; continue; }
      if (cur.length > best.length) best = cur;
      cur = '';
    }
    return best.length >= 5 ? best : '';
  }

  // Ce qui ressort de l'onde, hors morse : silences, éclats, ton pur continu, canaux différents.
  function findMarks(channels, rate, morse) {
    const out = [];
    const env = levelEnvelope(channels[0], rate);
    const all = channels.map((c) => c === channels[0] ? env : levelEnvelope(c, rate));
    const lv = env.map((_, i) => Math.max(...all.map((e) => e[i] || 0)));
    const sorted = Float32Array.from(lv).sort();
    const top = sorted[Math.floor(sorted.length * 0.995)] || 0;
    if (top < 1e-4) return [{ kind: 'silence', a: 0, b: lv.length * STEP, label: 'Fichier silencieux' }];
    const inMorse = (a, b) => (morse || []).some((m) => m.segments.some(([x, y]) => a < y && b > x));
    const quiet = top * 0.01;
    let s = -1;
    for (let i = 0; i <= lv.length; i++) {
      const q = i < lv.length && lv[i] < quiet;
      if (q && s < 0) s = i;
      if (!q && s >= 0) { const a = s * STEP, b = i * STEP; if (b - a >= 0.7 && !inMorse(a, b)) out.push({ kind: 'silence', a, b, label: 'Silence' }); s = -1; }
    }
    // Éclat : bien plus fort que l'ordinaire du fichier, et rare.
    const active = sorted.filter((v) => v >= quiet), med = median(active);
    const loud = Math.max(med * 5, top * 0.5);
    if (sorted[Math.floor(sorted.length * 0.95)] < loud) {
      let p = null; const peaks = [];
      for (let i = 0; i < lv.length; i++) if (lv[i] > loud) { if (p && i - p.b < 0.3 / STEP) p.b = i; else peaks.push(p = { a: i, b: i }); }
      if (peaks.length <= 12) for (const k of peaks) if (!inMorse(k.a * STEP, k.b * STEP)) out.push({ kind: 'eclat', a: k.a * STEP, b: (k.b + 1) * STEP, label: 'Son bien plus fort' });
    }
    if (channels.length > 1) {
      let d = 0, t = 0, e0 = 0, e1 = 0; const [l, r] = channels;
      for (let i = 0; i < l.length; i++) { d += (l[i] - r[i]) ** 2; e0 += l[i] ** 2; e1 += r[i] ** 2; } t = e0 + e1;
      if (t && Math.min(e0, e1) < t * 1e-4) out.push({ kind: 'canal', label: 'Son seulement à ' + (e0 > e1 ? 'gauche' : 'droite') });
      else if (t && d > t * 0.5) out.push({ kind: 'canal', label: 'Gauche et droite très différentes : écoute-les séparément' });
    }
    return out.sort((a, b) => (a.a || 0) - (b.a || 0));
  }

  root.UATU_MORSE = { CODE, UNKNOWN, STEP, spectrogram, levelEnvelope, toneEnvelope, findMorse, findMarks, multitap, spelled };
})(typeof self !== 'undefined' ? self : globalThis);
