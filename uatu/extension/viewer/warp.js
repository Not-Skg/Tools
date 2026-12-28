// Uatu — déformation en perspective d'une image, en local. Aucun DOM ici : géométrie et pixels seulement.
const UATU_WARP = (() => {
  // Homographie 3×3 (ligne par ligne, dernier terme = 1) qui envoie les 4 points `from` sur les 4 points `to`.
  function homography(from, to) {
    const m = [];
    for (let i = 0; i < 4; i++) {
      const { x, y } = from[i], u = to[i].x, v = to[i].y;
      m.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
    }
    for (let c = 0; c < 8; c++) { // pivot de Gauss
      let p = c;
      for (let r = c + 1; r < 8; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
      if (Math.abs(m[p][c]) < 1e-12) return null;
      [m[c], m[p]] = [m[p], m[c]];
      for (let r = 0; r < 8; r++) {
        if (r === c) continue;
        const k = m[r][c] / m[c][c];
        if (k) for (let j = c; j < 9; j++) m[r][j] -= k * m[c][j];
      }
    }
    return [...m.map((row, i) => row[8] / row[i]), 1];
  }

  // Quadrilatère convexe, dans le bon sens et pas écrasé : sinon la perspective n'a pas de sens.
  function valid(p) {
    for (let i = 0; i < 4; i++) {
      const a = p[i], b = p[(i + 1) % 4], c = p[(i + 2) % 4];
      const l1 = Math.hypot(b.x - a.x, b.y - a.y), l2 = Math.hypot(c.x - b.x, c.y - b.y);
      if (l1 < 2 || l2 < 2 || ((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)) / (l1 * l2) < 0.02) return false;
    }
    return true;
  }

  // Largeur / hauteur réelle d'un rectangle photographié de biais (méthode de Zhang et He, « Whiteboard scanning »).
  // `p` : ses 4 coins, `c` : centre de la photo, `side` : son grand côté. Mesurer les bords ne suffit pas :
  // un panneau vu de côté paraît bien plus étroit qu'il n'est.
  function ratio(p, c, side) {
    const v = p.map((q) => [(q.x - c.x) / side, (q.y - c.y) / side, 1]), [m1, m2, m4, m3] = v; // m3 : bas gauche, m4 : bas droite
    const det = (a, b, d) => (a[1] * b[2] - a[2] * b[1]) * d[0] + (a[2] * b[0] - a[0] * b[2]) * d[1] + (a[0] * b[1] - a[1] * b[0]) * d[2];
    const k2 = det(m1, m4, m3) / det(m2, m4, m3), k3 = det(m1, m4, m2) / det(m3, m4, m2);
    const n2 = m2.map((x, i) => k2 * x - m1[i]), n3 = m3.map((x, i) => k3 * x - m1[i]);
    // Focale (en grands côtés de photo) déduite de la perspective ; si elle est invraisemblable, celle d'un téléphone.
    let f2 = -(n2[0] * n3[0] + n2[1] * n3[1]) / (n2[2] * n3[2]);
    if (!(Math.abs(n2[2] * n3[2]) > 1e-4 && f2 > 0.16 && f2 < 64)) f2 = 0.56;
    const len = (n) => Math.sqrt((n[0] * n[0] + n[1] * n[1]) / f2 + n[2] * n[2]);
    const r = len(n2) / len(n3);
    return r > 0.02 && r < 50 ? r : null;
  }

  // Versions réduites de moitié en moitié : là où l'image est très resserrée, on y lit pour éviter le crénelage.
  function levels(canvas) {
    const list = [];
    let c = canvas;
    for (let s = 1; ; s /= 2) {
      const ctx = c.getContext('2d', { willReadFrequently: true });
      list.push({ s, w: c.width, h: c.height, d: ctx.getImageData(0, 0, c.width, c.height).data });
      if (Math.min(c.width, c.height) < 64 || list.length > 5) return list;
      const n = new OffscreenCanvas(Math.ceil(c.width / 2), Math.ceil(c.height / 2));
      const g = n.getContext('2d', { willReadFrequently: true });
      g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, n.width, n.height);
      c = n;
    }
  }

  // Image de w × h px où chaque pixel est lu dans `src` (levels) à la position donnée par H. Hors de src : transparent.
  function warp(src, H, w, h) {
    const out = new ImageData(w, h), o = out.data, T = 16, W = src[0].w, HH = src[0].h;
    const [h0, h1, h2, h3, h4, h5, h6, h7] = H;
    const at = (x, y) => { const z = H[6] * x + H[7] * y + 1; return [(H[0] * x + H[1] * y + H[2]) / z, (H[3] * x + H[4] * y + H[5]) / z]; };
    for (let ty = 0; ty < h; ty += T) for (let tx = 0; tx < w; tx += T) {
      const cx = tx + T / 2, cy = ty + T / 2, p = at(cx, cy), px = at(cx + 1, cy), py = at(cx, cy + 1);
      const foot = Math.max(Math.hypot(px[0] - p[0], px[1] - p[1]), Math.hypot(py[0] - p[0], py[1] - p[1]));
      const lv = src[Math.max(0, Math.min(src.length - 1, Math.floor(Math.log2(foot || 1) + 0.3) || 0))];
      const { d, w: lw, h: lh } = lv, kx = lw / W, ky = lh / HH;
      const xe = Math.min(w, tx + T), ye = Math.min(h, ty + T), mx = lw - 1, my = lh - 1;
      for (let y = ty; y < ye; y++) {
        const Y = y + 0.5, nu = h1 * Y + h2, nv = h4 * Y + h5, nz = h7 * Y + 1;
        for (let x = tx; x < xe; x++) {
          const X = x + 0.5, z = h6 * X + nz;
          if (z <= 1e-9) continue;
          const u = (h0 * X + nu) / z, v = (h3 * X + nv) / z;
          if (!(u >= 0 && v >= 0 && u <= W && v <= HH)) continue;
          let a = u * kx - 0.5, b = v * ky - 0.5;
          a = a < 0 ? 0 : a > mx ? mx : a; b = b < 0 ? 0 : b > my ? my : b;
          const x0 = a | 0, y0 = b | 0, fx = a - x0, fy = b - y0;
          const i = (y0 * lw + x0) * 4, r = i + (x0 < mx ? 4 : 0), dn = y0 < my ? lw * 4 : 0, j = i + dn, l = r + dn, q = (y * w + x) * 4;
          const k11 = fx * fy, k10 = fx - k11, k01 = fy - k11, k00 = 1 - fx - k01;
          o[q] = d[i] * k00 + d[r] * k10 + d[j] * k01 + d[l] * k11;
          o[q + 1] = d[i + 1] * k00 + d[r + 1] * k10 + d[j + 1] * k01 + d[l + 1] * k11;
          o[q + 2] = d[i + 2] * k00 + d[r + 2] * k10 + d[j + 2] * k01 + d[l + 2] * k11;
          o[q + 3] = d[i + 3] * k00 + d[r + 3] * k10 + d[j + 3] * k01 + d[l + 3] * k11;
        }
      }
    }
    return out;
  }

  return { homography, valid, ratio, levels, warp };
})();
