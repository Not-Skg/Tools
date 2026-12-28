// Uatu — transcription d'un son avec Whisper (lib/whisper/). Moteur et modèle sont livrés avec l'extension
// et tournent ici, dans un Worker : rien n'est téléchargé ni envoyé.
/* global el, miniBtn, copyBtn, videoBlob, UATU_KEEP */

const WH_LANGS = 'af am ar as az ba be bg bn bo br bs ca cs cy da de el en es et eu fa fi fo fr gl gu ha haw he hi hr ht hu hy id is it ja jw ka kk km kn ko la lb ln lo lt lv mg mi mk ml mn mr ms mt my ne nl nn no oc pa pl ps pt ro ru sa sd si sk sl sn so sq sr su sv sw ta te tg th tk tl tr tt uk ur uz vi yi yo yue zh'.split(' ');
const langName = (() => { let d; try { d = new Intl.DisplayNames(['fr'], { type: 'language' }); } catch (e) { /* codes bruts */ } return (c) => { const n = d ? d.of(c === 'jw' ? 'jv' : c) : c; return n.charAt(0).toUpperCase() + n.slice(1); }; })();
const whClock = (t) => { const s = Math.floor(t), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };

const textCache = new Map(); // url → { segs, lang } : revenir sur la fiche ne relance rien
let whWorker = null, whBusy = null, whIdle = 0, whInPage = false;
let whLang = ''; // langue choisie à la main, '' = reconnue toute seule

function whStop() { clearTimeout(whIdle); if (whWorker) whWorker.terminate(); if (!whInPage) whWorker = null; whBusy = null; }
async function whEngine() {
  const url = chrome.runtime.getURL('lib/whisper/worker.js');
  if (!whInPage) return new Worker(url, { type: 'module' });
  await import(url); return globalThis.uatuWhisperPage;
}
const whSecs = (ms) => (ms < 9950 ? (ms / 1000).toFixed(1).replace('.', ',') : Math.round(ms / 1000)) + ' s';

// Son mono à 16 kHz, comme Whisper l'attend.
async function monoSound(r, url) {
  let chans = r.chans, rate = r.rate;
  if (rate < 16000 && r.reduced) { // analysé en basse qualité : on reprend le fichier
    const b = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(await (await videoBlob(url, () => {})).arrayBuffer());
    chans = Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c)); rate = 16000;
  }
  const n = chans[0].length;
  if (rate === 16000) { const x = new Float32Array(n); for (const c of chans) for (let i = 0; i < n; i++) x[i] += c[i] / chans.length; return x; }
  const ctx = new OfflineAudioContext(1, Math.ceil(n / rate * 16000), 16000);
  const buf = ctx.createBuffer(chans.length, n, rate); chans.forEach((c, i) => buf.copyToChannel(c, i));
  const s = ctx.createBufferSource(); s.buffer = buf; s.connect(ctx.destination); s.start();
  return (await ctx.startRendering()).getChannelData(0);
}

// Lance une transcription. on(type, données) suit l'avancée ; la promesse finit avec { device, why, time }.
// cpu : raison de se passer de la carte graphique, ou rien.
async function whRun(audio, lang, on, cpu) {
  clearTimeout(whIdle);
  const w = whWorker ||= await whEngine();
  return new Promise((ok, no) => {
    const mine = whBusy = {};
    const end = (fn, v) => { if (whBusy !== mine) return; whBusy = null; if (!whInPage) whIdle = setTimeout(whStop, 600000); fn(v); }; // le modèle reste prêt 10 min
    w.onmessage = ({ data: d }) => {
      if (whBusy !== mine) return;
      if (d.type === 'done') end(ok, d);
      else if (d.type === 'error') end(no, Object.assign(new Error(d.message), { device: d.device }));
      else on(d.type, d);
    };
    w.onerror = (e) => { if (e.preventDefault) e.preventDefault(); if (whBusy !== mine) return; whStop(); no(new Error(e.message || 'le moteur de transcription ne démarre pas')); };
    w.postMessage({ audio, lang, cpu });
  });
}

function transcribeCard(r, url, sv, media) {
  const box = el('div', 'trs');
  const bar = el('div', 'trs-bar'), out = el('div', 'trs-out'), msg = el('p', 'doc-msg');
  const lSel = el('select', 'trs-sel'); lSel.title = 'Langue parlée dans le son. Si la langue reconnue est fausse, choisis la bonne ici et relance.'; lSel.setAttribute('aria-label', 'Langue parlée');
  for (const [v, t] of [['', 'Langue : auto'], ...WH_LANGS.map((c) => [c, langName(c)]).sort((a, b) => a[1].localeCompare(b[1], 'fr'))]) { const o = el('option', '', t); o.value = v; lSel.append(o); }
  lSel.value = whLang; lSel.addEventListener('change', () => { whLang = lSel.value; });
  const go = miniBtn('Transcrire', 'Écrit les paroles de ce son. Tout se passe sur ton Mac, rien n\'est envoyé.', () => run(), 'primary');
  const stop = miniBtn('Arrêter', 'Arrêter la transcription', () => { const t = live; whStop(); live = null; busy(false); msg.textContent = ''; show(t, true); });
  const prog = el('progress', 'trs-prog'); prog.max = 1;
  stop.hidden = prog.hidden = true;
  bar.append(lSel, go, stop);
  box.append(bar, prog, msg, out);
  let live = null;
  let tick = 0;
  function busy(on) { clearInterval(tick); lSel.disabled = go.disabled = on; stop.hidden = prog.hidden = !on; }

  function show(t, cut, going) {
    if (!t.segs.length) { out.replaceChildren(el('p', 'doc-msg', cut ? 'Arrêté avant les premières paroles.' : 'Aucune parole entendue dans ce son.'), ...(t.stats ? [t.stats.line] : [])); return; }
    const top = el('div', 'chips'), chip = (x, title, cls) => { const c = el('span', 'chip' + (cls || ''), x); c.title = title; top.append(c); };
    if (t.lang) { const sure = Math.round(t.lang.sure * 100) + ' %'; chip(t.lang.picked ? langName(t.lang.lang) : langName(t.lang.lang) + ' · ' + sure, t.lang.picked ? 'Langue choisie à la main' : 'Langue reconnue, sûr à ' + sure + '. Si elle est fausse, choisis la bonne dans la liste et relance.', t.lang.sure < 0.6 ? '' : ' accent'); }
    if (cut && !going) chip('incomplet', 'La transcription n\'est pas allée au bout du son');
    const list = el('div', 'trs-text');
    for (const s of t.segs) {
      const row = el('div', 'trs-seg' + (s.doubt ? ' doubt' : ''));
      const b = el('button', 'trs-t', whClock(s.a)); b.type = 'button'; b.title = 'Écouter et voir cet endroit';
      b.addEventListener('click', () => { const w = Math.max(1, (s.b - s.a) * 1.2); sv.view(s.a - w * 0.08, w); sv.seek(s.a); });
      const p = el('span', '', s.text); if (s.doubt) p.title = 'Peu sûr : peut-être du bruit ou de la musique';
      row.append(b, p); s.row = row; list.append(row);
    }
    const acts = el('div', 'vid-actions');
    acts.append(copyBtn('Copier le texte', t.segs.map((s) => s.text).join('\n')), copyBtn('Copier avec les temps', t.segs.map((s) => '[' + whClock(s.a) + '] ' + s.text).join('\n')));
    if (!going) {
      const said = t.segs.map((s) => s.text).join(' ').replace(/\s+/g, ' ').trim().slice(0, 20000);
      // Citation plutôt que bloc de code : un long texte y passe à la ligne. Un tiret ou un numéro au début ferait une liste.
      const safe = said.replace(/[\\*_`~=<>[\]]/g, '\\$&').replace(/^[-+#]|^(\d+)(?=[.)])/, (m, n) => (n ? n + '\\' : '\\' + m));
      acts.append(UATU_KEEP.raw('Transcription :\n  > ' + safe) || '');
    }
    if (t.stats) top.append(t.stats.chip);
    out.replaceChildren(top, ...(t.stats ? [t.stats.line] : []), list, acts, el('p', 'doc-msg', 'Whisper peut mal entendre, ou inventer des mots sur du bruit et de la musique : réécoute les passages importants.'));
    out.segs = t.segs;
    list.scrollTop = going ? list.scrollHeight : 0;
  }
  // Le passage en cours de lecture est surligné.
  if (media) media.addEventListener('timeupdate', () => { for (const s of out.segs || []) if (s.row) s.row.classList.toggle('on', !media.paused && media.currentTime >= s.a && media.currentTime < s.b); });

  // Durée totale, moteur utilisé et temps de chaque étape.
  function stats(d, ms) {
    const gpu = d.device === 'webgpu', chip = el('span', 'chip' + (gpu ? ' accent' : ''), gpu ? 'carte graphique' : 'processeur');
    chip.title = gpu ? 'Calculé par la carte graphique du Mac' : 'Calculé par le processeur, beaucoup plus lent';
    const line = el('p', 'doc-msg trs-time');
    line.append(el('strong', '', 'Transcrit en ' + (ms < 60000 ? whSecs(ms) : whClock(ms / 1000) + ' min')), ' pour ' + whClock(r.dur) + ' de son. '
      + (d.time.load ? 'Chargement du modèle ' + whSecs(d.time.load) : 'Modèle déjà chargé') + ', écoute ' + whSecs(d.time.hear) + ', écriture ' + whSecs(d.time.write) + '.');
    if (!gpu) line.append(el('br'), 'Carte graphique non utilisée : ' + (d.why === 'absent' ? 'Safari ne la propose pas (il faut macOS 26 ou plus récent)' : d.why) + '.');
    return { chip, line };
  }

  async function run() {
    if (whBusy) whStop(); // une autre fiche transcrivait encore
    const lang = whLang, t = live = { segs: [], lang: null }, t0 = performance.now();
    busy(true); out.replaceChildren(); out.segs = null; msg.className = 'doc-msg'; prog.removeAttribute('value');
    let step = 'Préparation du son', at = null;
    const clock = () => { msg.textContent = '⏱ ' + whClock((performance.now() - t0) / 1000) + ' · ' + step + '…'; };
    clock(); tick = setInterval(clock, 250);
    const on = (type, d) => {
      if (live !== t) return;
      if (!box.isConnected) { clearInterval(tick); whStop(); live = null; return; } // fiche fermée
      if (type === 'load') step = 'chargement du modèle';
      else if (type === 'at') { at = d; prog.value = d.t / d.dur; step = 'transcription, ' + whClock(d.t) + ' sur ' + whClock(d.dur); }
      else if (type === 'part' && at) prog.value = (at.t + at.len * d.p * 0.7) / at.dur;
      else if (type === 'lang') t.lang = { ...d, picked: !!lang };
      else if (type === 'text') { t.segs.push(...d.segs); show(t, true, true); }
      clock();
    };
    try {
      if (!(await fetch(chrome.runtime.getURL('lib/whisper/model/config.json')).then((x) => x.ok, () => false))) throw new Error('le modèle Whisper manque dans cette copie d\'Uatu. Il est dans le zip de la page Releases, pas dans le code source');
      const audio = await monoSound(r, url);
      if (live !== t) return;
      let done, cpu = '';
      for (;;) {
        try { done = await whRun(audio, lang, on, cpu); break; }
        catch (e) {
          if (live !== t) return;
          if (e.device === 'none' && navigator.gpu) { whStop(); whInPage = true; continue; } // visible depuis la page seulement
          if (cpu || (e.device !== 'webgpu' && e.device !== 'none')) throw e;
          // La carte graphique manque ou a décroché : on recommence sur le processeur, plus lent mais plus sûr.
          cpu = e.device === 'none' ? 'absent' : e.message; whStop(); if (whInPage) { whInPage = false; whWorker = null; }
          t.segs = []; t.lang = null; at = null; out.replaceChildren(); prog.removeAttribute('value');
        }
      }
      if (live !== t) return;
      t.stats = stats(done, performance.now() - t0);
      live = null; textCache.set(url, t); if (textCache.size > 10) textCache.delete(textCache.keys().next().value);
      busy(false); msg.textContent = ''; show(t);
    } catch (e) {
      if (live !== t) return;
      live = null; busy(false); if (t.segs.length) show(t, true);
      msg.className = 'doc-msg error'; msg.textContent = 'Transcription impossible : ' + e.message + '.';
    }
  }
  if (textCache.has(url)) show(textCache.get(url));
  else msg.textContent = 'Reconnaît une centaine de langues. Tout se passe sur ton Mac, rien n\'est envoyé.';
  return box;
}
