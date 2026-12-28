// Uatu — ce qui se reconnaît dans une note : lieux, mails, téléphones, @pseudos, codes. Local, sans requête.
// find(texte) → [{ start, end, tool, q }], sans chevauchement ; tool : 'geo', 'mail', 'user' ou 'decode'.
/* global UATU_GEO, UATU_ENT, UATU_DECODE, guess */
const UATU_NOTEENTS = (() => {
  const READS = /→ texte$|^JWT|^URL décodée$|^Empreinte|^Timestamp/;
  const decodes = (s) => UATU_DECODE.analyze(s).some((r) => READS.test(r.name));
  // Un mot ordinaire n'est pas un code : il faut des chiffres, un « = » ou un mélange de casse.
  const codeLike = (s) => /\d|=|%/.test(s) || (/[a-z][A-Z]/.test(s) && /[A-Z][a-z]/.test(s));

  function find(text) {
    const out = [];
    const add = (start, raw, tool, q) => {
      const end = start + raw.length;
      if (start < 0 || out.some((o) => start < o.end && end > o.start)) return;
      out.push({ start, end, tool, q: q || raw });
    };
    const each = (re, fn) => { for (const m of text.matchAll(re)) fn(m[0], m.index); };
    each(/[^\s@<>"'(),;:[\]]+@[^\s@<>"'(),;:[\]]+\.[a-z]{2,}/gi, (s, i) => add(i, s, 'mail'));
    // Formats sans ambiguïté : coordonnées, degrés, what3words, plus codes, MGRS.
    const low = text.toLowerCase();
    for (const r of UATU_GEO.findAll(text, { strict: true })) {
      if (/^https?:/.test(r.raw)) continue;
      const raw = r.raw.trim();
      for (let i = low.indexOf(raw.toLowerCase()); i >= 0; i = low.indexOf(raw.toLowerCase(), i + raw.length)) add(i, text.slice(i, i + raw.length), 'geo');
    }
    for (const r of UATU_ENT.findAll(text, { strict: true })) add(text.indexOf(r.raw), r.raw, 'decode');
    each(/(?<![\d\w.+])(?:(?:\+|00)\d[\d\s().-]{6,18}\d|0[1-9](?:[\s.-]?\d{2}){4})(?![\d\w])/g, (s, i) => { if (guess(s) === 'mail') add(i, s, 'mail'); });
    each(/(?<![\w@./])@[\p{L}\d_][\p{L}\d_.-]{1,38}/gu, (s, i) => add(i, s.replace(/[.-]+$/, ''), 'user'));
    // Suites de nombres ou de morse.
    each(/(?<![\w.,])\d{2,3}(?:[ ,]+\d{2,3}){4,}(?![\w.,])/g, (s, i) => { if (decodes(s)) add(i, s, 'decode'); });
    each(/(?<![^\s:«])[.\-·−]{1,6}(?:[ /]+[.\-·−]{1,6}){2,}(?![^\s»,;])/g, (s, i) => { if (/[.·]/.test(s) && /[-−]/.test(s) && decodes(s)) add(i, s, 'decode'); });
    // Mots isolés : geohash, base64, hexadécimal, empreintes, dates Unix.
    each(/[A-Za-z0-9+/_=%.-]{7,}/g, (s, i) => {
      const t = s.replace(/[.\-]+$/, '');
      if (!codeLike(t) || /^[\d.-]*$/.test(t) && !/^\d{10,}$/.test(t) || /^\d+x\d+$/i.test(t)) return; // date, version, dimensions
      if (t.length <= 12 && guess(t) === 'geo') add(i, t, 'geo');
      else if (t.length >= 10 && decodes(t)) add(i, t, 'decode');
    });
    return out.sort((a, b) => a.start - b.start);
  }
  return { find };
})();
