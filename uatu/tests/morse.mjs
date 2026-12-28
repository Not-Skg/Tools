// Décodeur morse : node tests/morse.mjs [fichier.wav …] (sans argument : signaux fabriqués seulement)
import fs from 'fs';
new Function(fs.readFileSync(new URL("../extension/lib/morse.js", import.meta.url), 'utf8')).call(globalThis);
const M = globalThis.UATU_MORSE;
const ENC = Object.fromEntries(Object.entries(M.CODE).map(([c, l]) => [l, c]));
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.2832 * rnd());
// o : wpm, f (0 = bruit), amp, noise, jitter, farns (écart des lettres), lead (s), music
function synth(text, o = {}) {
  const rate = o.rate || 8000, u = 1.2 / (o.wpm || 20), J = () => 1 + (o.jitter || 0) * gauss(); const seq = [];
  text.split(' ').forEach((w, wi) => { if (wi) seq.push([0, 7 * (o.farns || 1)]); [...w].forEach((ch, i) => { if (i) seq.push([0, 3 * (o.farns || 1)]); [...ENC[ch]].forEach((s, k) => { if (k) seq.push([0, 1]); seq.push([1, s === '-' ? 3 : 1]); }); }); });
  const lead = o.lead ?? 0.5; const parts = [[0, lead / u], ...seq, [0, lead / u]]; const x = []; let ph = 0;
  for (const [on, d] of parts) { const n = Math.round(d * u * J() * rate); for (let i = 0; i < n; i++) { ph += 2 * Math.PI * (o.f ?? 600) / rate; const edge = Math.min(1, i / (0.004 * rate), (n - i) / (0.004 * rate)); const s = o.f === 0 ? gauss() * 0.4 : Math.sin(ph); x.push((on ? (o.amp || 0.5) * edge * s : (o.base || 0) * s) + (o.noise || 0) * gauss()); } }
  if (o.music) for (let i = 0; i < x.length; i++) x[i] += music(i / rate);
  return [Float32Array.from(x), rate];
}
const notes = [196, 220, 247, 262, 294, 330, 392]; const pick = (k) => notes[Math.floor(Math.abs(Math.sin(k * 91.7) * 1e4) % 7)];
const music = (t) => { let s = 0; for (const [beat, g] of [[0.25, 0.12], [0.5, 0.15], [1, 0.12]]) { const k = Math.floor(t / beat), p = t - k * beat, f = pick(k + beat); for (let h = 1; h < 5; h++) s += g / h * Math.exp(-4 * p) * Math.sin(6.2832 * f * h * t); } return s; };
const speech = (n, r) => { const x = new Float32Array(n); let f = 120, a = 0, tgt = 0; for (let i = 0; i < n; i++) { if (i % Math.round(r * 0.07) === 0) { tgt = rnd() < 0.3 ? 0 : rnd(); f = 100 + 60 * rnd(); } a += (tgt - a) * 0.002; x[i] = a * 0.3 * (Math.sin(6.2832 * f * i / r) + 0.6 * Math.sin(6.2832 * f * 4 * i / r) + 0.2 * gauss()); } return x; };
const T = 'RENDEZ VOUS AU PONT 47.21 A 18H30';
const cases = [['20 mots/min', T], ['lent 6', T, { wpm: 6 }], ['rapide 40', T, { wpm: 40 }], ['bruit', T, { noise: 0.25 }], ['bruit fort', T, { noise: 0.5 }], ['à la main', T, { jitter: 0.12 }], ['lettres écartées', T, { farns: 2.5 }],
  ['sans ton (souffle)', T, { f: 0 }], ['deux volumes', T, { base: 0.2 }], ['caché sous musique', T, { f: 1800, amp: 0.05, music: 1 }], ['ton aigu 44,1 kHz', T, { rate: 44100, f: 15000, amp: 0.03, music: 1 }], ['SOS', 'SOS'], ['chiffres', '48 51 24'], ['points seuls', 'HIS HEISES'], ['traits seuls', 'TOM MOTTO'], ['clé', 'FLAG_IS=YES?']];
let bad = 0;
for (const [name, text, o] of cases) { const [x, r] = synth(text, o); const t0 = Date.now(); const m = await M.findMorse([x], r); const ok = m[0] && m[0].text === text; if (!ok) bad++; console.log(ok ? 'ok    ' : 'ÉCHEC ', name, ok ? '' : '→ ' + (m[0] ? m[0].text : 'rien'), m[0] ? `(${m[0].via.join('+')} ${Math.round(m[0].freq)} Hz, ${m[0].score.toFixed(2)}, ${Math.round(m[0].wpm)} mots/min, ${Date.now() - t0} ms)` : ''); }
const R = 8000; const noise = Float32Array.from({ length: R * 30 }, () => 0.2 * gauss()); const tone = Float32Array.from({ length: R * 20 }, (_, i) => 0.4 * Math.sin(i * 0.4));
const beat = Float32Array.from({ length: R * 30 }, (_, i) => (i % 4000 < 500 ? 0.5 * Math.sin(i * 0.5) : 0));
// Fond radio : parole imitée et souffle bien plus forts que le ton, morse par passages seulement.
const radio = (n) => { const v = speech(n, R), w = speech(n, R); let a = 0, b = 0; return Float32Array.from({ length: n }, (_, i) => { const g = gauss(); a += (g - a) * 0.6; b += (a - b) * 0.2; return 0.9 * v[i] + 0.7 * w[n - 1 - i] + 0.12 * (a - b); }); };
{ const bg = radio(R * 90); let ok = 0; const parts = [['LE CODE', 6], ['EST', 30], ['ORION FALCON', 50]];
  for (const [t, at] of parts) { const [m] = synth(t, { wpm: 12, f: 800, amp: 0.13, lead: 0 }); m.forEach((v, i) => { bg[at * R + i] += v; }); }
  const m = await M.findMorse([bg], R); ok = m[0] && m[0].text === 'LE CODE EST ORION FALCON'; if (!ok) bad++; console.log(ok ? 'ok    ' : 'ÉCHEC ', 'passages sous fond radio', m[0] ? m[0].text + ' ' + m[0].score.toFixed(2) : 'rien'); }
for (const [name, x] of [['fond radio seul', radio(R * 60)], ['souffle', noise], ['ton continu', tone], ['musique', Float32Array.from({ length: R * 60 }, (_, i) => music(i / R))], ['parole imitée', speech(R * 60, R)], ['parole imitée 2', speech(R * 40, R)], ['bips réguliers', beat], ['silence', new Float32Array(R * 5)]]) { const m = await M.findMorse([x], R); if (m.length) bad++; console.log(m.length ? 'FAUX POSITIF' : 'ok    ', 'rien dans :', name, m[0] ? m[0].text.slice(0, 60) + ' ' + m[0].score.toFixed(2) : ''); }
const eq = (a, b) => { if (a !== b) { bad++; console.log('ÉCHEC', a, '≠', b); } };
eq(M.multitap('44 666 555 2'), 'HOLA'); eq(M.multitap('12 45 78'), ''); eq(M.multitap('444 0 9 444 555 555'), 'I WILL'); eq(M.multitap('SOS'), '');
eq(M.spelled('AT D Q C J THREE U S EIGHT'), 'DQCJ3US8'); eq(M.spelled('I AM A CAT'), '');
{ const [x, r] = synth(T, { rate: 44100, lead: 150 }); const t0 = Date.now(); const m = await M.findMorse([x], r); console.log('5 min 44,1 kHz :', Date.now() - t0, 'ms', m[0] && m[0].text === T ? 'ok' : (bad++, 'ÉCHEC')); }
for (const f of process.argv.slice(2)) {
  const b = fs.readFileSync(f), v = new DataView(b.buffer, b.byteOffset, b.length); let p = 12, fmt, d; while (p + 8 <= b.length) { const id = b.toString('latin1', p, p + 4), n = v.getUint32(p + 4, true); if (id === 'fmt ') fmt = p + 8; if (id === 'data') { d = [p + 8, Math.min(n, b.length - p - 8)]; break; } p += 8 + n + (n & 1); }
  const r = v.getUint32(fmt + 4, true), bits = v.getUint16(fmt + 14, true), ch = v.getUint16(fmt + 2, true), by = bits / 8, n = Math.floor(d[1] / by / ch);
  const cs = Array.from({ length: ch }, (_, c) => Float32Array.from({ length: n }, (_, i) => { const q = d[0] + (i * ch + c) * by; return by === 1 ? (b[q] - 128) / 128 : v.getInt16(q, true) / 32768; }));
  for (const m of await M.findMorse(cs, r)) console.log('\n' + f.split('/').pop(), m.via, Math.round(m.freq), m.score.toFixed(3), m.wpm.toFixed(1) + '\n' + m.text + '\n' + m.code);
}
console.log('échecs :', bad); process.exitCode = bad ? 1 : 0;
