// Uatu — transcription avec Whisper, dans un Worker (ou dans la page si la carte graphique n'est visible que de là). Source de extension/lib/whisper/worker.js (voir build.sh).
// Reçoit { audio: Float32Array mono 16 kHz, lang, cpu }. Le modèle est livré avec l'extension (dossier model/) :
// aucune requête ne part sur Internet, ni pour le son ni pour le modèle.
import { env, LogLevel, WhisperForConditionalGeneration, WhisperFeatureExtractor, AutoTokenizer, Tensor } from '@huggingface/transformers';
import { env as ortEnv, InferenceSession } from 'onnxruntime-web/webgpu';

const MODEL = 'uatu/whisper', FOLDER = new URL('model/', import.meta.url).href;
const RATE = 16000, WIN = 30 * RATE;
const inPage = typeof document !== 'undefined';
const page = inPage ? (globalThis.uatuWhisperPage = { onmessage: null, stopped: false, postMessage: (d) => receive(d), terminate() { this.stopped = true; } }) : null;
const say = (type, o) => { const d = { type, ...o }; if (!inPage) postMessage(d); else if (!page.stopped && page.onmessage) page.onmessage({ data: d }); };

// Transformers.js croit lire un dépôt en ligne : chaque adresse demandée est servie depuis model/, jamais ailleurs.
env.logLevel = LogLevel.ERROR;
env.allowLocalModels = false;
env.useBrowserCache = false;
env.useWasmCache = false;
env.useCustomCache = true;
env.customCache = {
  async match(url) {
    const f = (String(url).split('/resolve/main/')[1] || '').replace('encoder_model', 'encoder_0');
    if (!f) return undefined;
    try { const r = await fetch(FOLDER + f); return r.ok ? r : undefined; } catch (e) { return undefined; }
  },
  async put() {},
};
env.fetch = async () => new Response('', { status: 404 });
env.backends.onnx.wasm.wasmPaths = { wasm: new URL('ort-wasm-simd-threaded.asyncify.wasm', import.meta.url).href };
env.backends.onnx.wasm.numThreads = 1;

// L'encodeur est livré en PARTS morceaux, lancés l'un après l'autre : Safari coupe la carte graphique quand un calcul
// attend plus de 3 s, et l'encodeur entier dépasse cette limite. Lire chaque résultat force à attendre la fin du morceau.
const PARTS = 8;
let loaded = null;        // { device, why, model, tokenizer, features, times }
let trying = 'wasm';      // moteur en cours d'essai, pour le message d'erreur
let lost = null;          // raison donnée par Safari si la carte graphique décroche

async function gpuProblem() {
  if (!navigator.gpu) return 'absent';
  try { return (await navigator.gpu.requestAdapter()) ? '' : 'Safari ne donne pas accès à la carte graphique'; } catch (e) { return String(e.message || e); }
}

async function load(cpu) {
  if (loaded) return loaded;
  const t0 = performance.now(), why = cpu || (await gpuProblem()), device = why ? 'wasm' : 'webgpu';
  if (inPage && why) { trying = 'webgpu'; throw new Error(why); } // jamais de calcul au processeur dans la page : il la figerait
  trying = device;
  const tokenizer = await AutoTokenizer.from_pretrained(MODEL);
  const features = await WhisperFeatureExtractor.from_pretrained(MODEL);
  const model = await WhisperForConditionalGeneration.from_pretrained(MODEL, { device, dtype: 'fp32' }); // « fp32 » : noms de fichiers sans suffixe, les poids sont en 4 bits
  if (device === 'webgpu') (await ortEnv.webgpu.device).lost.then((i) => { lost = i.message || i.reason || 'raison inconnue'; });
  const parts = [model.sessions.model];
  for (let k = 1; k < PARTS; k++) parts.push(await InferenceSession.create(new Uint8Array(await (await fetch(FOLDER + `onnx/encoder_${k}.onnx`)).arrayBuffer()), { executionProviders: [device] }));
  const run = parts.map((p) => p.run.bind(p)); // gardé : la première partie est aussi model.sessions.model
  model.encode = async (x) => {
    for (const [k, p] of parts.entries()) {
      const out = (await run[k]({ [p.inputNames[0]]: x }))[p.outputNames[0]];
      if (k) x.dispose();
      x = out; say('part', { p: (k + 1) / PARTS });
      if (lost) throw new Error(lost);
    }
    return x;
  };
  model.forward_params = [...model.forward_params, 'encoder_outputs']; // sinon generate() refait l'écoute déjà faite par listen()
  return loaded = { device, why, model, tokenizer, features, took: performance.now() - t0 };
}

// Le modèle écoute 30 s d'un coup et dit quelle langue il entend, et s'il pense n'entendre aucune parole.
async function listen(L, input_features) {
  const gc = L.model.generation_config, sot = gc.decoder_start_token_id;
  const enc = new Tensor(await L.model.encode(input_features.ort_tensor));
  const out = await L.model({ encoder_outputs: enc, decoder_input_ids: new Tensor('int64', [BigInt(sot)], [1, 1]) });
  const lg = out.logits.data;
  let top = -Infinity; for (const v of lg) if (v > top) top = v;
  let sum = 0; for (const v of lg) sum += Math.exp(v - top);
  const p = (t) => Math.exp(lg[t] - top) / sum;
  const langs = Object.entries(gc.lang_to_id).map(([k, t]) => [k.slice(2, -2), p(t)]).sort((a, b) => b[1] - a[1]);
  const all = langs.reduce((s, l) => s + l[1], 0) || 1;
  const none = L.tokenizer.convert_tokens_to_ids?.('<|nospeech|>') ?? L.tokenizer.convert_tokens_to_ids?.('<|nocaptions|>');
  const silent = p(typeof none === 'number' && none !== L.tokenizer.unk_token_id ? none : gc.no_timestamps_token_id - 1);
  for (const t of Object.values(out.past_key_values || {})) t.dispose?.();
  return { enc, lang: langs[0][0], sure: langs[0][1] / all, silent };
}

// Texte qui se répète en boucle : défaut connu de Whisper sur le bruit et la musique.
function looping(ids) {
  for (let n = 1; n <= 12; n++) { let run = 0; for (let i = n; i < ids.length; i++) { run = ids[i] === ids[i - n] ? run + 1 : 0; if (run >= Math.max(12, n * 3)) return true; } }
  return false;
}

async function transcribe({ audio, lang, cpu }) {
  say('load', {});
  const kept = !!loaded, L = await load(cpu), gc = L.model.generation_config;
  const time = { load: kept ? 0 : L.took, hear: 0, write: 0 }; // millisecondes
  say('ready', { device: L.device, why: L.why });
  const T0 = gc.no_timestamps_token_id + 1, total = audio.length;
  let peak = 0; for (let i = 0; i < total; i += 3) { const v = Math.abs(audio[i]); if (v > peak) peak = v; }
  let seek = 0, spoken = lang || null, told = false;
  while (seek < total) {
    say('at', { t: seek / RATE, dur: total / RATE, len: Math.min(WIN, total - seek) / RATE });
    const win = audio.subarray(seek, Math.min(total, seek + WIN)), len = win.length;
    // Passage muet : Whisper y inventerait des mots, on saute.
    let e = 0; for (let i = 0; i < len; i++) e += win[i] * win[i];
    if (len < RATE / 10 || Math.sqrt(e / len) < Math.max(1e-4, peak * 1e-3)) { seek += WIN; continue; }
    if (inPage && page.stopped) return;
    let t = performance.now();
    const { input_features } = await L.features(win);
    const h = await listen(L, input_features);
    time.hear += performance.now() - t; t = performance.now();
    const use = spoken || h.lang;
    if (!lang && !spoken && h.silent < 0.6 && h.sure > 0.5) spoken = h.lang;
    if (!told && (lang || spoken)) { told = true; say('lang', { lang: use, sure: lang ? 1 : h.sure }); }
    const opt = { inputs: input_features, encoder_outputs: h.enc, language: use, task: 'transcribe', return_timestamps: true, max_new_tokens: 224 };
    const run = async (more) => { const o = await L.model.generate({ ...opt, ...more }); const a = Array.from(o.data, Number); const s = a.findIndex((t) => t >= T0); return s < 0 ? [] : a.slice(s).filter((t) => t >= T0 || t < gc.decoder_start_token_id && t !== gc.eos_token_id); };
    let ids = await run({}), loop = looping(ids);
    if (loop) { ids = await run({ no_repeat_ngram_size: 4 }); loop = looping(ids); }
    h.enc.dispose?.();
    time.write += performance.now() - t;

    // Morceaux encadrés par deux repères de temps ; le dernier, s'il est coupé, est repris à la fenêtre suivante.
    const segs = []; let a = null, txt = [], lastEnd = 0;
    for (const t of ids) {
      if (t < T0) { txt.push(t); continue; }
      const s = (t - T0) * 0.02;
      if (txt.length) { segs.push({ a: a ?? 0, b: s, ids: txt }); txt = []; lastEnd = s; a = null; } else a = s;
    }
    const whole = seek + WIN >= total;
    let next = seek + WIN;
    if (txt.length) {
      if (segs.length && !whole && lastEnd > 1) next = seek + Math.round(lastEnd * RATE);
      else segs.push({ a: a ?? lastEnd, b: len / RATE, ids: txt });
    } else if (a !== null && segs.length && !whole && lastEnd > 1) next = seek + Math.round(lastEnd * RATE);
    const base = seek / RATE, end = len / RATE;
    const out = segs.map((s) => ({ a: base + Math.min(s.a, end), b: base + Math.min(Math.max(s.a, s.b), end), text: L.tokenizer.decode(s.ids, { skip_special_tokens: true }).trim(), doubt: h.silent > 0.6 || loop })).filter((s) => s.text);
    if (out.length) say('text', { segs: out });
    seek = next;
  }
  say('done', { device: L.device, why: L.why, time });
}

let queue = Promise.resolve();
function receive(d) {
  if (inPage) page.stopped = false;
  queue = queue.then(async () => {
    // Carte graphique invisible d'ici : le panneau essaiera depuis sa page avant de se rabattre sur le processeur.
    if (!inPage && !d.cpu && !loaded && (await gpuProblem()) === 'absent') { say('error', { message: 'absent', device: 'none' }); return; }
    await transcribe(d);
  }).catch((err) => say('error', { message: lost || String((err && err.message) || err), device: trying }));
}
if (!inPage) onmessage = (e) => receive(e.data);
