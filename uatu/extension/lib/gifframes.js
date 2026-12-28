// Uatu — décodage d'un GIF animé image par image (comme la barre latérale d'Aperçu sur Mac).
// Chaque image est recomposée comme le navigateur l'affiche (méthodes d'effacement comprises),
// avec sa durée d'affichage : les images très brèves, invisibles à l'œil, ressortent.
(function (root) {
  'use strict';
  const MAX_FRAMES = 3000;

  function lzw(data, minSize, count) {
    const out = new Uint8Array(count);
    const clear = 1 << minSize, eoi = clear + 1;
    let size = minSize + 1, mask = (1 << size) - 1, next = eoi + 1;
    const prefix = new Int32Array(4096), suffix = new Uint8Array(4096), stack = new Uint8Array(4097);
    for (let i = 0; i < clear; i++) { prefix[i] = -1; suffix[i] = i; }
    let bits = 0, acc = 0, pos = 0, o = 0, prev = -1, first = 0;
    while (o < count) {
      while (bits < size) { if (pos >= data.length) return out; acc |= data[pos++] << bits; bits += 8; }
      let code = acc & mask; acc >>>= size; bits -= size;
      if (code === clear) { size = minSize + 1; mask = (1 << size) - 1; next = eoi + 1; prev = -1; continue; }
      if (code === eoi) break;
      let sp = 0, c = code;
      if (prev === -1) { out[o++] = suffix[code]; prev = code; first = code; continue; }
      if (code >= next) { stack[sp++] = first; c = prev; }
      while (c >= clear) { stack[sp++] = suffix[c]; c = prefix[c]; }
      stack[sp++] = c; first = c;
      while (sp && o < count) out[o++] = stack[--sp];
      if (next < 4096) { prefix[next] = prev; suffix[next] = first; next++; if (next > mask && size < 12) { size++; mask = (1 << size) - 1; } }
      prev = code;
    }
    return out;
  }

  // Renvoie { width, height, loops, frames: [{ index, x, y, w, h, delay (ms), rawDelay, disposal, rgba (Uint8ClampedArray de l'image composée) }] }
  function decode(b) {
    if (b.length < 13 || String.fromCharCode(b[0], b[1], b[2]) !== 'GIF') throw new Error('ce n\'est pas un GIF');
    const W = b[6] | (b[7] << 8), H = b[8] | (b[9] << 8);
    if (!W || !H || W * H > 40e6) throw new Error('dimensions invalides');
    let p = 13;
    let gct = null;
    if (b[10] & 0x80) { const n = 3 << ((b[10] & 7) + 1); gct = b.subarray(p, p + n); p += n; }
    const canvas = new Uint8ClampedArray(W * H * 4);
    const frames = [];
    let gce = null, loops = null;
    const readBlocks = () => { const parts = []; let len = 0; while (p < b.length) { const n = b[p++]; if (!n) break; parts.push(b.subarray(p, p + n)); len += n; p += n; } const out = new Uint8Array(len); let o = 0; for (const x of parts) { out.set(x, o); o += x.length; } return out; };
    while (p < b.length && frames.length < MAX_FRAMES) {
      const t = b[p++];
      if (t === 0x3b) break;
      if (t === 0x21) {
        const label = b[p++];
        if (label === 0xf9 && b[p] === 4) { const pk = b[p + 1]; gce = { disposal: (pk >> 2) & 7, transparent: pk & 1 ? b[p + 4] : -1, delay: b[p + 2] | (b[p + 3] << 8) }; p += 6; }
        else if (label === 0xff) { const d = readBlocks(); const id = String.fromCharCode(...d.subarray(0, 11)); if (/NETSCAPE2\.0|ANIMEXTS1\.0/.test(id) && d.length >= 14) loops = d[12] | (d[13] << 8); }
        else readBlocks();
        continue;
      }
      if (t !== 0x2c) break; // données inattendues : on s'arrête là (la suite est signalée par l'analyse « données après la fin »)
      const x = b[p] | (b[p + 1] << 8), y = b[p + 2] | (b[p + 3] << 8), w = b[p + 4] | (b[p + 5] << 8), h = b[p + 6] | (b[p + 7] << 8), pk = b[p + 8];
      p += 9;
      let ct = gct;
      if (pk & 0x80) { const n = 3 << ((pk & 7) + 1); ct = b.subarray(p, p + n); p += n; }
      const interlaced = !!(pk & 0x40);
      const minSize = b[p++];
      const idx = lzw(readBlocks(), minSize, w * h);
      const g = gce || { disposal: 0, transparent: -1, delay: 0 };
      gce = null;
      const saved = g.disposal === 3 ? canvas.slice() : null;
      // lignes entrelacées : ordre 0,8,16… puis 4,12… puis 2,6… puis 1,3…
      const rowOf = [];
      if (interlaced) { for (const [s, st] of [[0, 8], [4, 8], [2, 4], [1, 2]]) for (let r = s; r < h; r += st) rowOf.push(r); } else for (let r = 0; r < h; r++) rowOf.push(r);
      if (ct) for (let i = 0; i < h; i++) {
        const yy = y + rowOf[i]; if (yy >= H) continue;
        for (let j = 0; j < w; j++) {
          const xx = x + j; if (xx >= W) continue;
          const c = idx[i * w + j];
          if (c === g.transparent) continue;
          const q = (yy * W + xx) * 4, k = c * 3;
          canvas[q] = ct[k]; canvas[q + 1] = ct[k + 1]; canvas[q + 2] = ct[k + 2]; canvas[q + 3] = 255;
        }
      }
      frames.push({ index: frames.length, x, y, w, h, rawDelay: g.delay, delay: g.delay * 10, disposal: g.disposal, rgba: canvas.slice() });
      if (g.disposal === 2) { for (let yy = y; yy < Math.min(H, y + h); yy++) canvas.fill(0, (yy * W + x) * 4, (yy * W + Math.min(W, x + w)) * 4); }
      else if (g.disposal === 3 && saved) canvas.set(saved);
    }
    return { width: W, height: H, loops, frames, truncated: frames.length >= MAX_FRAMES };
  }

  root.UATU_GIF = { decode };
})(typeof self !== 'undefined' ? self : this);
