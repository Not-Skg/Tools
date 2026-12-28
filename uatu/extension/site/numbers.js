// Uatu — suites de nombres lues comme du texte : codes ASCII (décimal, hexadécimal, octal), A1Z26 (1 = A)
// et clavier de téléphone (UATU_MORSE.multitap, lib/morse.js). Logique pure, sans DOM : testable avec Node (tests/numbers.mjs).
(function (root) {
  'use strict';
  // Paires de lettres courantes en français et en anglais : une vraie phrase en est pleine, une suite au hasard non.
  const PAIRS = new Set(('th he in er an re on at en nd ti es or te of ed is it al ar st to nt ng se ha as ou io le ve co me de hi ri ro ic ne ea ra ce li ch ll be ma si om ur ' +
    'ca el ta la ns di fo ho pe ec pr no ct us ac ot il tr ly nc et ut ss so rs un lo wa ge ie wh ee wi em ad ol rt po we na ul ni ts mo ow pa im mi ai sh ir su id os iv ia am fi ci vi pl ig tu ev ld ry mp fe bl ab gh ty op wo sa ay ex ke ui av ck ' +
    'qu eu ue au oi ux du ie que lu ré is ns ré pu bo do go ba bi da ga up ag ap ob oo ot if ef ff od nu ju je ja jo vo va gu gr br cr dr fr rd rm rn ru rc rv sc sp ys ye yo my by mm nn tt rr pp cl gl fl fa fu ki kn ks lt ls lf hu ht ws wn').split(' ').filter((p) => /^[a-z]{2}$/.test(p)));

  // Vrai si le texte ressemble à des mots français ou anglais.
  function readable(text) {
    const t = String(text).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    const letters = (t.match(/[a-z]/g) || []).length;
    if (letters < 3 || letters < 0.75 * t.replace(/\s/g, '').length || !/[aeiouy]/.test(t)) return false;
    let n = 0, ok = 0;
    for (const w of t.match(/[a-z]+/g)) for (let i = 1; i < w.length; i++) { n++; if (PAIRS.has(w.slice(i - 1, i + 1))) ok++; }
    return n > 0 && ok / n >= 0.6;
  }

  // « 8-5-12 23-15 » → nombres et fins de mots. Le séparateur le plus fréquent sépare les lettres, les autres les mots.
  function split(input) {
    const s = String(input).trim().replace(/^[[({"'«\s]+|[\])}"'».,;\s]+$/g, '');
    if (!/^\d{1,4}(?:[\s,;./|_–—-]+\d{1,4})+$/.test(s)) return null;
    const nums = s.match(/\d+/g);
    const seps = s.match(/\D+/g).map((x) => x.trim() ? x.trim().replace(/[–—]/g, '-').replace(/\s+/g, ' ') : /\n/.test(x) ? '\n' : /\t/.test(x) ? '\t' : x.length > 1 ? '  ' : ' ');
    // Date, adresse IP, coordonnées décimales : ce ne sont pas des lettres.
    if (/^(\d{1,2}([/.-])\d{1,2}\2(\d{2}|\d{4})|\d{4}([/.-])\d{1,2}\4\d{1,2})$/.test(s)) return null;
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(s) && nums.every((n) => +n < 256 && String(+n) === n) && (+nums[1] < 32 || +nums[2] < 32 || +nums[3] < 32)) return null;
    if (seps.includes('.') && seps.some((x) => x !== '.' && x !== ' ' && x !== '\n')) return null;
    if (/^-?\d+[.,]\d+[\s,;]+-?\d+[.,]\d+$/.test(s)) return null;
    const rank = (x) => x === '\n' ? 4 : x === '\t' || x === '  ' ? 3 : x === '/' || x === '|' ? 2 : 1;
    const count = {};
    for (const x of seps) count[x] = (count[x] || 0) + 1;
    const inner = Object.keys(count).sort((a, b) => count[b] - count[a] || rank(a) - rank(b))[0];
    return { nums, brk: seps.map((x) => x !== inner), lines: seps.map((x) => x === '\n' && x !== inner) };
  }

  const okByte = (b) => b === 9 || b === 10 || b === 13 || (b >= 32 && b !== 127 && b < 256);
  function bytesText(bytes) {
    if (!bytes.every(okByte)) return '';
    if (bytes.every((b) => b < 127)) return String.fromCharCode(...bytes);
    // Accents : UTF-8, sinon Windows-1252. Au-delà de l'ASCII, on exige des mots.
    let t;
    try { t = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bytes)); } catch (e) { t = new TextDecoder('windows-1252').decode(Uint8Array.from(bytes)); }
    return readable(t) ? t : '';
  }
  // Nombres collés : « 72101108108111 ». Un code ASCII affichable a trois chiffres s'il commence par 1, deux sinon.
  function glued(s) {
    const g = s.match(/1\d\d|[2-9]\d/g);
    return g && g.join('') === s ? bytesText(g.map(Number)) : '';
  }

  // → [{ name, value, note, clear }], la plus lisible d'abord ; clear : des mots reconnaissables.
  function read(input) {
    const all = [];
    const add = (name, value, note) => { if (value && value.trim() && !all.some((r) => r.value === value)) all.push({ name, value, note, clear: readable(value) }); };
    const s = String(input || '').trim();
    if (/^\d{8,4000}$/.test(s)) {
      // Sans séparateur, seuls de vrais mots comptent : sinon c'est un identifiant ou un téléphone.
      add('ASCII → texte', glued(s), 'Codes collés, découpés par deux ou trois chiffres');
      if (s.length % 2 === 0) add('Hexadécimal → texte', bytesText(s.match(/../g).map((x) => parseInt(x, 16))), '');
      return all.filter((r) => r.clear && r.value.length > 4 && r.value.match(/[A-Za-z]+/g).every((w) => /^([A-Z]?[a-z]+|[A-Z]+)$/.test(w)));
    }
    const p = split(s);
    if (!p || p.nums.length < 3) return all;
    const { nums, brk, lines } = p;
    const v = nums.map(Number);
    const words = (chars, at) => chars.map((c, i) => c + (at[i] ? ' ' : '')).join('');

    // Un retour à la ligne dans une suite ASCII coupe la feuille, pas le texte (l'espace y a son propre code, 32).
    const ascii = bytesText(v);
    add('ASCII → texte', ascii && !v.includes(32) && !/[^\x20-\x7e]/.test(ascii) ? words([...ascii], brk.map((b, i) => b && !lines[i])) : ascii, '');
    if (v.every((n) => n <= 26) && v.some((n) => n)) {
      add('A1Z26 → texte', words(v.map((n) => n ? String.fromCharCode(64 + n) : ' '), brk).replace(/ {2,}/g, ' ').trim(), '1 = A, 2 = B… 26 = Z' + (v.includes(0) ? ', 0 = espace' : ''));
    }
    const sure = all.length;
    if (nums.every((n) => n.length === 2)) add('Hexadécimal → texte', bytesText(nums.map((n) => parseInt(n, 16))), '');
    if (nums.every((n) => /^[0-7]{2,3}$/.test(n))) add('Octal → texte', bytesText(nums.map((n) => parseInt(n, 8))), '');
    if (root.UATU_MORSE) add('Clavier de téléphone → texte', root.UATU_MORSE.multitap(nums.map((n, i) => n + (brk[i] ? ' 0' : '')).join(' ')), '2 = A, 22 = B, 222 = C, 0 = espace');

    // Une lecture en vrais mots écarte les autres ; sans elle, ASCII et A1Z26 restent (mot de passe, texte encore chiffré).
    const clear = all.filter((r) => r.clear);
    if (clear.length) return clear;
    if (sure) return all.slice(0, sure);
    return all.slice(-1);
  }

  // Chiffre nihiliste plausible : que des nombres de 22 à 110, et aucune lecture en vrais mots.
  function maybeNihilist(input) {
    const p = split(input);
    return !!p && p.nums.length >= 4 && p.nums.every((n) => +n >= 22 && +n <= 110) && !read(input).some((r) => r.clear);
  }

  root.UATU_NUMBERS = { read, readable, maybeNihilist };
})(typeof self !== 'undefined' ? self : globalThis);
