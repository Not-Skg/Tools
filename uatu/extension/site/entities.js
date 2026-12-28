// Uatu — numéros d'entreprise français (SIREN, SIRET, TVA) et adresses de portefeuilles crypto.
// Tout est vérifié localement (clé de Luhn, clé TVA, sommes de contrôle base58/bech32) pour éviter les faux positifs.
(function (root) {
  'use strict';
  const enc = encodeURIComponent;
  const G = (v) => `https://www.google.com/search?q=${enc('"' + v + '"')}`;

  // --- France ---
  function luhn(d) {
    let s = 0;
    for (let i = 0; i < d.length; i++) {
      let n = +d[d.length - 1 - i];
      if (i % 2) { n *= 2; if (n > 9) n -= 9; }
      s += n;
    }
    return s % 10 === 0;
  }
  // La Poste (SIREN 356000000) : ses SIRET ne suivent pas Luhn mais « somme des chiffres multiple de 5 »
  const sirenOk = (d) => /^\d{9}$/.test(d) && !/^0+$/.test(d) && luhn(d);
  const siretOk = (d) => /^\d{14}$/.test(d) && sirenOk(d.slice(0, 9)) && (luhn(d) || (d.startsWith('356000000') && [...d].reduce((a, c) => a + +c, 0) % 5 === 0));
  const tvaKey = (siren) => (12 + 3 * (Number(siren) % 97)) % 97;
  const fmtSiren = (d) => d.replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3');

  const SIREN_PIVOTS = (s) => [
    { name: 'Annuaire des entreprises', url: `https://annuaire-entreprises.data.gouv.fr/entreprise/${s}`, title: 'Fiche officielle (data.gouv) : dirigeants, établissements, état' },
    { name: 'Pappers', url: `https://www.pappers.fr/entreprise/${s}`, title: 'Dirigeants, bénéficiaires, comptes, actes' },
    { name: 'Societe.com', url: `https://www.societe.com/cgi-bin/search?champs=${s}` },
    { name: 'BODACC', url: `https://www.bodacc.fr/pages/annonces-commerciales/?q.registre=${enc('registre:' + s)}`, title: 'Annonces légales : création, ventes, procédures collectives' },
    { name: 'Google exact', url: G(fmtSiren(s)) }];

  // --- Crypto : base58check et bech32 ---
  const K = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  function sha256(bytes) {
    const l = bytes.length, n = ((l + 9 + 63) >> 6) << 6;
    const m = new Uint8Array(n); m.set(bytes); m[l] = 0x80;
    const dv = new DataView(m.buffer); dv.setUint32(n - 4, l * 8);
    const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const W = new Uint32Array(64);
    const r = (x, k) => (x >>> k) | (x << (32 - k));
    for (let o = 0; o < n; o += 64) {
      for (let i = 0; i < 16; i++) W[i] = dv.getUint32(o + i * 4);
      for (let i = 16; i < 64; i++) W[i] = (r(W[i - 15], 7) ^ r(W[i - 15], 18) ^ (W[i - 15] >>> 3)) + W[i - 16] + (r(W[i - 2], 17) ^ r(W[i - 2], 19) ^ (W[i - 2] >>> 10)) + W[i - 7];
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) >>> 0;
        const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
    }
    const out = new Uint8Array(32); const ov = new DataView(out.buffer);
    H.forEach((x, i) => ov.setUint32(i * 4, x));
    return out;
  }
  const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  function b58decode(s) {
    const bytes = [0];
    for (const ch of s) {
      let c = B58.indexOf(ch); if (c < 0) return null;
      for (let j = 0; j < bytes.length; j++) { c += bytes[j] * 58; bytes[j] = c & 0xff; c >>= 8; }
      while (c) { bytes.push(c & 0xff); c >>= 8; }
    }
    for (const ch of s) { if (ch === '1') bytes.push(0); else break; }
    return new Uint8Array(bytes.reverse());
  }
  // Renvoie l'octet de version si la somme de contrôle est bonne, sinon null
  function b58check(s) {
    const b = b58decode(s);
    if (!b || b.length < 5) return null;
    const body = b.subarray(0, b.length - 4), sum = sha256(sha256(body));
    for (let i = 0; i < 4; i++) if (sum[i] !== b[b.length - 4 + i]) return null;
    return { version: body[0], len: body.length };
  }
  const BECH = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
  function bech32ok(s) {
    s = s.toLowerCase();
    const p = s.lastIndexOf('1'); if (p < 1 || s.length - p < 7) return false;
    const hrp = s.slice(0, p), data = [];
    for (const ch of s.slice(p + 1)) { const v = BECH.indexOf(ch); if (v < 0) return false; data.push(v); }
    const GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
    let chk = 1;
    const vals = [...[...hrp].map((c) => c.charCodeAt(0) >> 5), 0, ...[...hrp].map((c) => c.charCodeAt(0) & 31), ...data];
    for (const v of vals) { const top = chk >>> 25; chk = ((chk & 0x1ffffff) << 5) ^ v; for (let i = 0; i < 5; i++) if ((top >> i) & 1) chk ^= GEN[i]; }
    return chk === 1 || chk === 0x2bc830a3; // bech32 ou bech32m (Taproot)
  }

  const CRYPTO = {
    btc: { label: 'Bitcoin', pivots: (a) => [
      { name: 'mempool.space', url: `https://mempool.space/address/${a}`, title: 'Solde et transactions' },
      { name: 'Blockchair', url: `https://blockchair.com/bitcoin/address/${a}` },
      { name: 'WalletExplorer', url: `https://www.walletexplorer.com/address/${a}`, title: 'Regroupement d\'adresses d\'un même portefeuille, services connus' }] },
    eth: { label: 'Ethereum / EVM', pivots: (a) => [
      { name: 'Etherscan', url: `https://etherscan.io/address/${a}` },
      { name: 'Blockscan', url: `https://blockscan.com/address/${a}`, title: 'La même adresse sur toutes les chaînes EVM (BSC, Polygon, Arbitrum…)' },
      { name: 'Arkham', url: `https://intel.arkm.com/explorer/address/${a}`, title: 'Entité connue derrière l\'adresse' }] },
    ltc: { label: 'Litecoin', pivots: (a) => [{ name: 'Blockchair', url: `https://blockchair.com/litecoin/address/${a}` }] },
    doge: { label: 'Dogecoin', pivots: (a) => [{ name: 'Blockchair', url: `https://blockchair.com/dogecoin/address/${a}` }] },
    trx: { label: 'Tron (USDT)', pivots: (a) => [{ name: 'Tronscan', url: `https://tronscan.org/#/address/${a}`, title: 'Souvent de l\'USDT' }] },
    xmr: { label: 'Monero', pivots: () => [] },
    // Réseaux de test : même format que le réseau principal, pièces sans valeur (souvent des développeurs ou des démos)
    tbtc: { label: 'Bitcoin testnet / signet', pivots: (a) => [
      { name: 'Testnet4', url: `https://mempool.space/testnet4/address/${a}`, title: 'mempool.space, testnet4 (actuel)' },
      { name: 'Testnet3', url: `https://mempool.space/testnet/address/${a}`, title: 'mempool.space, ancien testnet3' },
      { name: 'Signet', url: `https://mempool.space/signet/address/${a}`, title: 'mempool.space, signet' }] },
    tltc: { label: 'Litecoin testnet', pivots: () => [] },
    tdoge: { label: 'Dogecoin testnet', pivots: () => [] }
  };
  // Explorateurs de test proposés en plus pour les formats communs avec le réseau principal
  const TESTNET_EXTRA = {
    eth: (a) => [
      { name: 'Sepolia', url: `https://sepolia.etherscan.io/address/${a}`, title: 'Réseau de test Ethereum Sepolia' },
      { name: 'Hoodi', url: `https://hoodi.etherscan.io/address/${a}`, title: 'Réseau de test Ethereum Hoodi (remplace Holesky, fermé en 2025)' }],
    trx: (a) => [
      { name: 'Nile', url: `https://nile.tronscan.org/#/address/${a}`, title: 'Réseau de test Tron Nile' },
      { name: 'Shasta', url: `https://shasta.tronscan.org/#/address/${a}`, title: 'Réseau de test Tron Shasta' }]
  };
  const cryptoPivots = (kind, a) => [...CRYPTO[kind].pivots(a), { name: 'Google exact', url: G(a) }, ...(TESTNET_EXTRA[kind] ? TESTNET_EXTRA[kind](a).map((p) => ({ ...p, testnet: true })) : [])];

  // strict : dans la page, SIREN et SIRET seulement près d'un mot qui les annonce (Luhn laisse passer 1 nombre sur 10)
  function findAll(text, opts) {
    const strict = !opts || opts.strict !== false;
    const out = [], seen = new Set();
    const push = (e) => { const k = e.kind + ':' + e.value; if (!seen.has(k)) { seen.add(k); out.push(e); } };
    if (!text) return out;
    const ctx = (i) => text.slice(Math.max(0, i - 60), i);
    const KW = /\b(siren|siret|rcs|r\.c\.s|immatricul|identifiant|n°\s*d'entreprise)/i;

    // TVA FR : clé vérifiable, pas besoin de mot-clé
    for (const m of text.matchAll(/\bFR\s?([0-9A-HJ-NP-Z]{2})\s?(\d{3})\s?(\d{3})\s?(\d{3})\b/g)) {
      const siren = m[2] + m[3] + m[4];
      if (!sirenOk(siren) || !/^\d{2}$/.test(m[1]) || +m[1] !== tvaKey(siren)) continue;
      push({ kind: 'tva', label: 'TVA intracommunautaire', value: 'FR' + m[1] + siren, raw: m[0], siren, pivots: SIREN_PIVOTS(siren) });
    }
    for (const m of text.matchAll(/(?<![\d\w])(\d{3})[\s.\u00a0]?(\d{3})[\s.\u00a0]?(\d{3})(?:[\s.\u00a0]?(\d{5}))?(?![\d\w])/g)) {
      const d = m[1] + m[2] + m[3] + (m[4] || '');
      // Morceau d'une suite de nombres plus longue (codes ASCII « 72 101 108 108 111… », listes) : pas un SIREN
      if (/\d[\s.,;\u00a0]+$/.test(text.slice(Math.max(0, m.index - 3), m.index)) || /^[\s.,;\u00a0]+\d/.test(text.slice(m.index + m[0].length, m.index + m[0].length + 3))) continue;
      if (strict && !KW.test(ctx(m.index))) continue;
      if (m[4] && siretOk(d)) push({ kind: 'siret', label: 'SIRET (établissement)', value: d, raw: m[0], siren: d.slice(0, 9),
        pivots: [{ name: 'Établissement', url: `https://annuaire-entreprises.data.gouv.fr/etablissement/${d}`, title: 'Adresse et activité de cet établissement' }, ...SIREN_PIVOTS(d.slice(0, 9))] });
      else if (!m[4] && sirenOk(d)) push({ kind: 'siren', label: 'SIREN (entreprise)', value: d, raw: m[0], siren: d, pivots: SIREN_PIVOTS(d) });
    }

    // Portefeuilles
    for (const m of text.matchAll(/(?<![\w])((?:bc|ltc|tb|tltc)1[02-9ac-hj-np-z]{11,87})(?![\w])/gi)) {
      if (!bech32ok(m[1])) continue;
      const kind = { bc: 'btc', ltc: 'ltc', tb: 'tbtc', tltc: 'tltc' }[m[1].toLowerCase().split('1')[0]];
      push({ kind, label: CRYPTO[kind].label, value: m[1], raw: m[1], pivots: cryptoPivots(kind, m[1]) });
    }
    for (const m of text.matchAll(/(?<![\w])([13LMDT9A2mnQ][1-9A-HJ-NP-Za-km-z]{25,34})(?![\w])/g)) {
      const c = b58check(m[1]);
      if (!c || c.len !== 21) continue;
      // 111/196 : testnet Bitcoin (m, n, 2) ; 58 : testnet Litecoin (Q) ; 113 : testnet Dogecoin (n)
      const kind = { 0: 'btc', 5: 'btc', 48: 'ltc', 50: 'ltc', 30: 'doge', 22: 'doge', 65: 'trx', 111: 'tbtc', 196: 'tbtc', 58: 'tltc', 113: 'tdoge' }[c.version];
      if (!kind) continue;
      push({ kind, label: CRYPTO[kind].label, value: m[1], raw: m[1], pivots: cryptoPivots(kind, m[1]) });
    }
    for (const m of text.matchAll(/(?<![\w])(0x[0-9a-fA-F]{40})(?![\w])/g)) {
      // Dans la page : un 0x… sert aussi de hash ou de couleur ; on demande un mot qui parle de crypto à côté
      if (/^0x0{30}/i.test(m[1]) || /^0x[fF]{40}$/.test(m[1])) continue; // adresses nulles ou spéciales
      if (strict && !/\b(eth|ether|ethereum|erc-?20|usdt|usdc|bsc|bnb|polygon|matic|wallet|portefeuille|adresse|address|crypto|metamask|don|donat)/i.test(text.slice(Math.max(0, m.index - 80), m.index + 120))) continue;
      push({ kind: 'eth', label: CRYPTO.eth.label, value: m[1], raw: m[1], pivots: cryptoPivots('eth', m[1]) });
    }
    for (const m of text.matchAll(/(?<![\w])([48][1-9A-HJ-NP-Za-km-z]{94})(?![\w])/g)) {
      if (strict && !/monero|xmr/i.test(text.slice(Math.max(0, m.index - 80), m.index + 120))) continue;
      push({ kind: 'xmr', label: CRYPTO.xmr.label, value: m[1], raw: m[1], pivots: cryptoPivots('xmr', m[1]) });
    }
    return out;
  }

  // Préfiltre rapide pour la collecte dans la page (même idée que pour les lieux)
  const PRE = /siren|siret|r\.?c\.?s|\bFR\s?\d{2}\s?\d{3}|\b(bc|ltc|tb|tltc)1[02-9ac-hj-np-z]{11}|\b[13LMDT2mnQ][1-9A-HJ-NP-Za-km-z]{25,34}\b|0x[0-9a-fA-F]{40}|monero|xmr/i;

  root.UATU_ENT = { findAll, PRE, sirenOk, siretOk, tvaKey, b58check, bech32ok, sha256 };
})(typeof self !== 'undefined' ? self : this);
