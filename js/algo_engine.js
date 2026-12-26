/* MEDIA CLEANER — Core Pattern Detection & Video Tracking Engine
 * Pure JavaScript factory (zero DOM deps) so it runs identically on the
 * main thread and inside a dedicated Web Worker.
 */
function createAlgorithmEngine(WM_B64, BIG_B64) {
  // ---- Small-star maps & exact inverse alpha blending ----
  // shown = a*255 + (1-a)*real  =>  real = (shown - a*255) / (1-a)
  const WM_BASE = (() => {
    const dec = s => {
      const b = atob(s);
      const u = new Float32Array(b.length);
      for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i) / 255;
      return u;
    };
    return [
      { id: "a48", n: 48 },
      { id: "a96", n: 96 },
      { id: "a96b", n: 96 },
      { id: "a36v2", n: 36 }
    ].map(o => ({ ...o, a: dec(WM_B64[o.id]) }));
  })();
  const WM_BASE_BY_ID = Object.fromEntries(WM_BASE.map(b => [b.id, b]));
  const WM_SPOTS = [[48, 32], [96, 64], [96, 192], [48, 96], [48, 89], [46, 32], [36, 96]];
  const WM_GAINS = [0.45, 0.6, 1];
  const wmCache = new Map();

  function wmTemplate(base, size, fx, fy) {
    const key = base.id + ":" + size + ":" + fx + ":" + fy;
    if (wmCache.has(key)) return wmCache.get(key);
    const n = base.n, f = n / size, W = Math.ceil(size + Math.max(fx, fy)) + (fx || fy ? 1 : 0);
    const wts = off => {
      const L = [];
      for (let x = 0; x < W; x++) {
        const u0 = (x - off) * f, u1 = (x + 1 - off) * f, row = [];
        for (let i = Math.max(0, Math.floor(u0)); i < Math.min(n, Math.ceil(u1)); i++) {
          const ov = Math.min(u1, i + 1) - Math.max(u0, i);
          if (ov > 1e-6) row.push(i, ov / f);
        }
        L.push(row);
      }
      return L;
    };
    const WX = wts(fx), WY = wts(fy), a = new Float32Array(W * W);
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      const ry = WY[y], rx = WX[x];
      let acc = 0;
      for (let j = 0; j < ry.length; j += 2) {
        const r = ry[j] * n;
        let s2 = 0;
        for (let i = 0; i < rx.length; i += 2) s2 += base.a[r + rx[i]] * rx[i + 1];
        acc += s2 * ry[j + 1];
      }
      a[y * W + x] = acc;
    }
    const P = [], A = (x, y) => (x < 0 || y < 0 || x >= W || y >= W) ? 0 : a[y * W + x];
    for (let y = -1; y < W; y++) for (let x = -1; x < W; x++) {
      const a0 = A(x, y), ah = A(x + 1, y), av = A(x, y + 1);
      if (y >= 0 && Math.abs(ah - a0) > 0.004) P.push(x, y, x + 1, y, a0, ah);
      if (x >= 0 && Math.abs(av - a0) > 0.004) P.push(x, y, x, y + 1, a0, av);
    }
    const t = { a, W, P: Float32Array.from(P) };
    if (wmCache.size > 4000) wmCache.clear();
    wmCache.set(key, t);
    return t;
  }

  function wmScore(G, s, t, x0, y0, g) {
    const P = t.P;
    let num = 0, den = 0;
    const un = (v, a) => {
      a = Math.min(a * g, 0.99);
      return a > 0.002 ? (v - a * 255) / (1 - a) : v;
    };
    for (let k = 0; k < P.length; k += 6) {
      const i0 = (y0 + P[k + 1]) * s + x0 + P[k];
      const i1 = (y0 + P[k + 3]) * s + x0 + P[k + 2];
      const w = Math.abs(P[k + 5] - P[k + 4]);
      const g0 = G[i0], g1 = G[i1];
      num += w * Math.abs(un(g1, P[k + 5]) - un(g0, P[k + 4]));
      den += w * Math.abs(g1 - g0);
    }
    return { r: num / (den + 1e-6), den: den / (P.length / 6 + 1e-6) };
  }

  function exactRemove(px, w, h, bx, by, s, G, seeds, lossy, maxR) {
    const evalAt = (base, size, X, Y, g) => {
      const ix = Math.floor(X), iy = Math.floor(Y);
      const fx = +(X - ix).toFixed(3), fy = +(Y - iy).toFixed(3);
      if (size < 14 || ix - bx < 1 || iy - by < 1) return null;
      const t = wmTemplate(base, size, fx, fy);
      if (ix + t.W > w - 1 || iy + t.W > h - 1 || ix - bx + t.W > s - 1 || iy - by + t.W > s - 1) return null;
      const sc = wmScore(G, s, t, ix - bx, iy - by, g);
      if (sc.den < 1) return null;
      return { r: sc.r, den: sc.den, base, size, X, Y, g, t, ix, iy };
    };
    const bases = m => WM_BASE.filter(b => b.n === 96 || (b.n === 48 && m <= 72) || (b.n === 36 && m <= 54));
    let pool = [];
    for (const sd of seeds) for (let m = sd.m0; m <= sd.m1; m++) for (const b of bases(m)) for (const g of WM_GAINS) {
      let best = null;
      for (let dy = -sd.d; dy <= sd.d; dy++) for (let dx = -sd.d; dx <= sd.d; dx++) {
        const X = sd.right ? w - sd.gap - m + dx : Math.round(sd.cx - m / 2) + dx;
        const Y = sd.right ? h - sd.gap - m + dy : Math.round(sd.cy - m / 2) + dy;
        const c = evalAt(b, m, X, Y, g);
        if (c && (!best || c.r < best.r)) best = c;
      }
      if (best) pool.push(best);
    }
    pool.sort((p, q) => p.r - q.r);
    pool = pool.filter(c => c.r < 0.72).slice(0, 4);
    if (!pool.length) return null;
    let best = null;
    for (let pi = 0; pi < pool.length; pi++) {
      const c0 = pool[pi];
      if (best && best.r < 0.06 && c0.r > best.r * 2.5) continue;
      let c = c0;
      const step = (fn) => { const n = fn(c); if (n && n.r < c.r) c = n; };
      for (let g = 0.3; g <= 1.5001; g += 0.05) step(cc => evalAt(cc.base, cc.size, cc.X, cc.Y, +g.toFixed(2)));
      if (c.r > 0.015 && c.r < 0.68) {
        for (let pass = 0; pass < 2; pass++) {
          for (let ds = -1.5; ds <= 1.5; ds += 0.5) for (let dy = -1; dy <= 1; dy += 0.25) for (let dx = -1; dx <= 1; dx += 0.25) {
            const cc = c;
            step(() => evalAt(cc.base, cc.size + ds, cc.X + dx - ds / 2, cc.Y + dy - ds / 2, cc.g));
          }
          for (let dg = -0.06; dg <= 0.0601; dg += 0.02) {
            const cc = c;
            step(() => evalAt(cc.base, cc.size, cc.X, cc.Y, +(cc.g + dg).toFixed(2)));
          }
          if (c.r < 0.02 || c.r > 0.56) break;
        }
      }
      if (!best || c.r < best.r) best = c;
      if (best.r < 0.015) break;
    }
    if (best.r > (maxR || 0.45)) return null;

    // Anti-black-hole guard: verify unblending with (t, best.g) never over-subtracts the star into a dark/black spot!
    // Measures mean luminance of restored star core vs surrounding un-watermarked ring.
    const checkCoreAndRing = (tObj, ix0, iy0, gainVal) => {
      const W0 = tObj.W;
      let coreSum = 0, coreCnt = 0, zeroCnt = 0;
      let ringSum = 0, ringCnt = 0, ringZero = 0;
      for (let y = -4; y < W0 + 4; y++) {
        const py = iy0 + y;
        if (py < 0 || py >= h) continue;
        for (let x = -4; x < W0 + 4; x++) {
          const pxIdx = ix0 + x;
          if (pxIdx < 0 || pxIdx >= w) continue;
          const inside = (x >= 0 && x < W0 && y >= 0 && y < W0);
          const rawA = inside ? tObj.a[y * W0 + x] * gainVal : 0;
          const p = (py * w + pxIdx) * 4;
          if (rawA >= 0.18) {
            const al = Math.min(rawA, 0.99);
            const r0 = Math.max(0, Math.min(255, (px[p] - al * 255) / (1 - al)));
            const g0 = Math.max(0, Math.min(255, (px[p + 1] - al * 255) / (1 - al)));
            const b0 = Math.max(0, Math.min(255, (px[p + 2] - al * 255) / (1 - al)));
            const lum = 0.299 * r0 + 0.587 * g0 + 0.114 * b0;
            coreSum += lum; coreCnt++;
            if (r0 <= 1 && g0 <= 1 && b0 <= 1) zeroCnt++;
          } else if (rawA < 0.01) {
            const lum = 0.299 * px[p] + 0.587 * px[p + 1] + 0.114 * px[p + 2];
            ringSum += lum; ringCnt++;
            if (px[p] <= 3 && px[p + 1] <= 3 && px[p + 2] <= 3) ringZero++;
          }
        }
      }
      return {
        coreLum: coreCnt ? coreSum / coreCnt : 0,
        ringLum: ringCnt ? ringSum / ringCnt : 0,
        zeroFrac: coreCnt ? zeroCnt / coreCnt : 0,
        ringZeroFrac: ringCnt ? ringZero / ringCnt : 0,
        coreCnt
      };
    };

    if (lossy) {
      let chk = checkCoreAndRing(best.t, best.ix, best.iy, best.g);
      // If high gain (> 1.05) or over-subtraction crushes core pixels toward black, pull gain down to match ring!
      const isOverSub = (chk.coreCnt > 0 && ((chk.zeroFrac > 0.16 && chk.ringZeroFrac < 0.04) || (chk.ringLum > 32 && chk.coreLum < chk.ringLum * 0.42)));
      if (isOverSub || best.g > 1.18) {
        let safeG = Math.min(best.g, 1.18);
        let bestSafe = null, bestGap = 1e9;
        for (let gv = safeG; gv >= 0.35; gv = +(gv - 0.04).toFixed(2)) {
          const c = checkCoreAndRing(best.t, best.ix, best.iy, gv);
          if (c.zeroFrac > 0.18 && c.ringZeroFrac < 0.04) continue;
          const gap = Math.abs(c.coreLum - c.ringLum);
          if (gap < bestGap) { bestGap = gap; bestSafe = { g: gv, c }; }
        }
        if (bestSafe && bestSafe.c.coreLum >= Math.min(10, bestSafe.c.ringLum * 0.35)) {
          best = { ...best, g: bestSafe.g };
        } else if (isOverSub) {
          return null; // Refuse to paint a black hole!
        }
      }
    }

    const { t, ix, iy, g } = best, W = t.W;
    const minAlpha = lossy ? 0.004 : 0.012;
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      const raw = t.a[y * W + x] * g;
      if (raw < minAlpha) continue;
      const al = Math.min(raw, 0.99), p = ((iy + y) * w + ix + x) * 4;
      for (let k = 0; k < 3; k++) px[p + k] = Math.max(0, Math.min(255, Math.round((px[p + k] - al * 255) / (1 - al))));
    }
    const rimFixed = lossy || (best.size % 48 !== 0 && best.size % 96 !== 0);
    if (rimFixed) wmOutlineFix(px, w, h, t.a, W, ix, iy, g, lossy);
    const padBox = rimFixed ? 4 : 0;
    const size = Math.round(best.size);
    return {
      ok: true,
      exact: true,
      x: Math.round(best.X + best.size / 2),
      y: Math.round(best.Y + best.size / 2),
      size,
      box: [
        Math.max(0, ix - padBox),
        Math.max(0, iy - padBox),
        Math.min(w - 1, ix + W - 1 + padBox),
        Math.min(h - 1, iy + W - 1 + padBox)
      ],
      meta: {
        kind: "small",
        baseId: best.base.id,
        size: best.size,
        X: best.X,
        Y: best.Y,
        g: best.g,
        ix,
        iy,
        W,
        r: best.r,
        den: best.den
      }
    };
  }

  function wmOutlineFix(px, w, h, a, m, X, Y, g, isLossy) {
    const A = (x, y) => (x < 0 || y < 0 || x >= m || y >= m) ? 0 : a[y * m + x] * g;
    const band = [];
    const gradThr = isLossy ? 0.011 : 0.018;
    for (let y = -1; y <= m; y++) for (let x = -1; x <= m; x++) {
      const gx = (A(x + 1, y) - A(x - 1, y)) / 2;
      const gy = (A(x, y + 1) - A(x, y - 1)) / 2;
      if (Math.hypot(gx, gy) > gradThr && X + x >= 2 && Y + y >= 2 && X + x < w - 2 && Y + y < h - 2) {
        band.push(X + x, Y + y);
      }
    }
    const runBilateral = (R, sigmaR, blendAmt, onlyOutlier) => {
      const sr2 = 2 * sigmaR * sigmaR, ss2 = 2 * (R / 1.5) ** 2;
      const out = new Float32Array((band.length / 2) * 3);
      for (let b = 0; b < band.length; b += 2) {
        const cx = band[b], cy = band[b + 1], c = (cy * w + cx) * 4;
        let s0 = 0, s1 = 0, s2 = 0, ws = 0;
        for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
          if (cy + dy < 0 || cy + dy >= h || cx + dx < 0 || cx + dx >= w) continue;
          const q = ((cy + dy) * w + cx + dx) * 4;
          const d0 = px[q] - px[c], d1 = px[q + 1] - px[c + 1], d2 = px[q + 2] - px[c + 2];
          const wt = Math.exp(-(dx * dx + dy * dy) / ss2 - (d0 * d0 + d1 * d1 + d2 * d2) / sr2);
          s0 += px[q] * wt; s1 += px[q + 1] * wt; s2 += px[q + 2] * wt; ws += wt;
        }
        out[(b / 2) * 3] = s0 / (ws || 1);
        out[(b / 2) * 3 + 1] = s1 / (ws || 1);
        out[(b / 2) * 3 + 2] = s2 / (ws || 1);
      }
      for (let b = 0; b < band.length; b += 2) {
        const c = (band[b + 1] * w + band[b]) * 4;
        const bi = (b / 2) * 3;
        if (onlyOutlier) {
          const dLum = Math.abs(0.299 * (px[c] - out[bi]) + 0.587 * (px[c + 1] - out[bi + 1]) + 0.114 * (px[c + 2] - out[bi + 2]));
          if (dLum < 9) continue;
        }
        for (let k = 0; k < 3; k++) {
          px[c + k] = Math.round(px[c + k] * (1 - blendAmt) + out[bi + k] * blendAmt);
        }
      }
    };
    runBilateral(2, isLossy ? 24 : 20, 1.0, false);
    // Video-only 2nd pass: eliminate faint H.264/HEVC rim ringing outliers without blurring sharp scene details
    if (isLossy) {
      runBilateral(3, 28, 0.7, true);
    }
  }

  function wmFind(G, s, bx, by, fullBox) {
    const base = WM_BASE[1], levels = new Map(), cands = [];
    const lvl = f => {
      if (levels.has(f)) return levels.get(f);
      const n = Math.floor(s / f), L = new Float32Array(n * n);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        let a = 0;
        for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) a += G[(y * f + j) * s + x * f + i];
        L[y * n + x] = a / (f * f);
      }
      const o = { n, L };
      levels.set(f, o);
      return o;
    };
    for (let m = 16; m <= Math.min(160, s * 0.45); m *= 1.04) {
      const f = Math.max(1, 2 ** Math.floor(Math.log2(m / 16)));
      const { n, L } = lvl(f);
      const t = wmTemplate(base, +(m / f).toFixed(2), 0, 0), P = t.P;
      let da2 = 0;
      for (let k = 0; k < P.length; k += 6) da2 += (P[k + 5] - P[k + 4]) ** 2;
      const lo = fullBox ? 1 : Math.max(1, Math.floor((s - 4 * m) / f));
      const hi = fullBox ? n - t.W - 1 : Math.min(n - t.W - 1, Math.ceil((s - 1.3 * m) / f));
      let b1 = null;
      for (let y = lo; y <= hi; y++) for (let x = lo; x <= hi; x++) {
        let sxy = 0, syy = 0;
        for (let k = 0; k < P.length; k += 6) {
          const dg = L[(y + P[k + 3]) * n + x + P[k + 2]] - L[(y + P[k + 1]) * n + x + P[k]];
          sxy += (P[k + 5] - P[k + 4]) * dg;
          syy += dg * dg;
        }
        const c = sxy / Math.sqrt(da2 * syy + 1e-6);
        if (!b1 || c > b1.c) b1 = { c, cx: bx + x * f + m / 2, cy: by + y * f + m / 2, m, f };
      }
      if (b1 && b1.c > 0.3) cands.push(b1);
    }
    cands.sort((p, q) => q.c - p.c);
    const out = [];
    for (const c of cands) {
      if (out.every(o => Math.hypot(o.cx - c.cx, o.cy - c.cy) > o.m * 0.3 || Math.abs(o.m - c.m) > o.m * 0.15)) {
        out.push(c);
      }
      if (out.length >= 4) break;
    }
    return out;
  }

  function wmSeeds(w, h, blobs, hint, includeRightSpots) {
    const seeds = [];
    if (includeRightSpots !== false) {
      for (const [m, gap] of WM_SPOTS) seeds.push({ right: true, gap, m0: m - 2, m1: m + 2, d: 2 });
    }
    for (const b of blobs) {
      seeds.push({ cx: b.cx, cy: b.cy, m0: Math.max(14, Math.floor(b.m * 0.95)), m1: Math.ceil(b.m * 1.06), d: b.f + 1 });
    }
    if (hint) seeds.push({ cx: hint.x, cy: hint.y, m0: 16, m1: 150, d: 4 });
    return seeds;
  }

  function wmBoxSize(w, h) {
    const mn = Math.min(w, h);
    return Math.min(mn, Math.max(40, Math.floor(mn * 0.16), 320));
  }

  function removeSmallStar(px, w, h, hint, lossy, opts) {
    const s = wmBoxSize(w, h);
    let bx = w - s, by = h - s, outsideCorner = false;
    // Allow manual selection anywhere in the image/video frame
    if (hint && (hint.x < bx + 8 || hint.y < by + 8 || hint.x > w || hint.y > h)) {
      bx = Math.max(0, Math.min(w - s, Math.round(hint.x - s / 2)));
      by = Math.max(0, Math.min(h - s, Math.round(hint.y - s / 2)));
      outsideCorner = true;
    }
    const N = s * s, G = new Float32Array(N);
    let gMin = 255, gMax = 0;
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const i = ((by + y) * w + bx + x) * 4;
      const v = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      G[y * s + x] = v;
      if (v < gMin) gMin = v;
      if (v > gMax) gMax = v;
    }
    // Flat/blank region (e.g. black fade-in/out or solid screen): nothing to detect
    if (gMax - gMin < 6 && !hint) return { ok: false };
    const boxMean = (A, r) => {
      const I = new Float64Array((s + 1) * (s + 1));
      for (let y = 0; y < s; y++) {
        let row = 0;
        for (let x = 0; x < s; x++) {
          row += A[y * s + x];
          I[(y + 1) * (s + 1) + x + 1] = I[y * (s + 1) + x + 1] + row;
        }
      }
      const out = new Float32Array(N);
      for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(s, x + r + 1);
        const y0 = Math.max(0, y - r), y1 = Math.min(s, y + r + 1);
        out[y * s + x] = (I[y1 * (s + 1) + x1] - I[y0 * (s + 1) + x1] - I[y1 * (s + 1) + x0] + I[y0 * (s + 1) + x0]) / ((x1 - x0) * (y1 - y0));
      }
      return out;
    };
    const autoInpaint = !!(opts && opts.autoInpaint);
    const refW = (opts && opts.scaleRefW) ? opts.scaleRefW : Math.max(w, (opts && opts.scaleRefMin) || w);
    const refMin = (opts && opts.scaleRefMin) ? opts.scaleRefMin : Math.min(w, h);
    const bg = boxMean(G, 20);
    const lightThr = autoInpaint ? 6 : 8;
    const light = new Uint8Array(N);
    for (let i = 0; i < N; i++) light[i] = G[i] - bg[i] > lightThr ? 1 : 0;
    const lab = new Int32Array(N), comps = [];
    let n = 0;
    const st = [];
    for (let i = 0; i < N; i++) if (light[i] && !lab[i]) {
      n++; lab[i] = n; st.push(i);
      let area = 0, x0 = s, y0 = s, x1 = 0, y1 = 0, sx = 0, sy = 0, peak = 0;
      while (st.length) {
        const j = st.pop(), x = j % s, y = (j / s) | 0;
        area++; sx += x; sy += y;
        const dv = G[j] - bg[j];
        if (dv > peak) peak = dv;
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= s || yy >= s) continue;
          const k = yy * s + xx;
          if (light[k] && !lab[k]) { lab[k] = n; st.push(k); }
        }
      }
      const c = { id: n, area, x0, y0, bw: x1 - x0 + 1, bh: y1 - y0 + 1, cx: sx / area, cy: sy / area, peak };
      let inter = 0, interV = 0;
      for (let yy = 0; yy < c.bh; yy++) for (let xx = 0; xx < c.bw; xx++) {
        if (lab[(y0 + yy) * s + x0 + xx] !== n) continue;
        if (lab[(y0 + yy) * s + x0 + (c.bw - 1 - xx)] === n) inter++;
        if (lab[(y0 + (c.bh - 1 - yy)) * s + x0 + xx] === n) interV++;
      }
      c.sym = Math.min(inter, interV) / area;
      c.fill = area / (c.bw * c.bh);
      comps.push(c);
    }
    let ex, ey, tol;
    if (hint) { ex = hint.x - bx; ey = hint.y - by; tol = s * 0.22; }
    else { ex = ey = Math.max(0, s - Math.round(Math.min(s * 0.28, refW * 0.074))); tol = s * 0.55; }
    const minArea = Math.max(12, Math.round(30 * (refW / 1438) ** 2 * 0.45));
    const minStarSz = autoInpaint ? 14 : Math.max(12, refW * 0.02);
    const maxStarSz = autoInpaint ? Math.min(s * 0.55, Math.max(160, refW * 0.14)) : refW * 0.06;
    const minSym = autoInpaint ? 0.58 : ((opts && opts.videoStrictFallback) ? 0.80 : 0.75);
    const minFill = autoInpaint ? 0.14 : 0.20;
    const maxFill = autoInpaint ? 0.62 : 0.50;
    const maxAspect = autoInpaint ? 0.42 : 0.20;
    let best = null, bd = 1e9;
    for (const c of comps) {
      const m = Math.max(c.bw, c.bh);
      if (c.area < minArea || c.area > N * 0.25 || c.bw > s * 0.6 || c.bh > s * 0.6 || Math.abs(c.bw - c.bh) > m * (hint ? 0.45 : maxAspect)) continue;
      if (!hint && (m < minStarSz || m > maxStarSz || c.sym < minSym || c.fill < minFill || c.fill > maxFill)) continue;
      const d = Math.hypot(c.cx - ex, c.cy - ey);
      // In autoInpaint mode, prefer bright symmetric sparkle shapes near the corner
      const scoreD = autoInpaint ? (d - Math.min(60, c.sym * 35 + Math.min(c.peak, 40) * 0.4)) : d;
      if (d <= tol && scoreD < bd) { bd = scoreD; best = c; }
    }
    // Fast path: check exact known corner spots (or standard sizes centered at manual hint)
    if (!outsideCorner && !hint) {
      const quickSeeds = WM_SPOTS.map(([m, gap]) => ({ right: true, gap, m0: m, m1: m, d: 1 }));
      const quick = exactRemove(px, w, h, bx, by, s, G, quickSeeds, lossy, 0.20);
      if (quick) return quick;
    } else if (hint) {
      const quickHintSeeds = [48, 96, 36, 46].map(m => ({ cx: hint.x, cy: hint.y, m0: m, m1: m, d: 4 }));
      const quick = exactRemove(px, w, h, bx, by, s, G, quickHintSeeds, lossy, 0.20);
      if (quick) return quick;
    }
    if (opts && opts.quickOnly) return null;

    // 1st choice: exact inverse alpha blend (full shape scan + known spots + hint)
    const blobs = wmFind(G, s, bx, by, outsideCorner);
    const filteredBlobs = (opts && opts.exactOnly && !hint) ? blobs.filter(b => b.c >= 0.45) : blobs;
    const exactSeeds = (opts && opts.exactOnly && !hint)
      ? (filteredBlobs.length ? filteredBlobs.map(b => ({ cx: b.cx, cy: b.cy, m0: Math.max(14, Math.floor(b.m * 0.96)), m1: Math.ceil(b.m * 1.04), d: b.f + 1 })) : [])
      : wmSeeds(w, h, blobs, hint, !outsideCorner);
    const exact = exactSeeds.length ? exactRemove(px, w, h, bx, by, s, G, exactSeeds, lossy) : null;
    if (exact) return exact;

    // Strict exact-only path: never run Tier-2 inpaint when caller explicitly asks for exact-only photo math
    if (opts && opts.noFallback && !hint) return { ok: false };
    if (opts && opts.exactOnly) return { ok: false };

    // Tier-2 seamless texture-aware inpainting (guarantees 100% invisible removal on non-standard / compressed video stars!)
    const mask = new Uint8Array(N);
    let size = 0, cx = 0, cy = 0, cueSource = "";

    // Cue A: Relaxed template correlation mask from wmFind (catches faint/translucent/compressed Gemini & Veo stars even if gain/softness differs!)
    const bestBlob = blobs && blobs.length ? blobs[0] : null;
    const minBlobC = hint ? 0.28 : (autoInpaint ? 0.34 : 0.48);
    if (bestBlob && bestBlob.c >= minBlobC) {
      const mSize = Math.max(16, Math.round(bestBlob.m));
      const tMask = wmTemplate(WM_BASE[1], mSize, 0, 0);
      const tx0 = Math.round(bestBlob.cx - bx - tMask.W / 2);
      const ty0 = Math.round(bestBlob.cy - by - tMask.W / 2);
      let cntM = 0;
      for (let yy = 0; yy < tMask.W; yy++) for (let xx = 0; xx < tMask.W; xx++) {
        if (tMask.a[yy * tMask.W + xx] >= 0.04) {
          const mx = tx0 + xx, my = ty0 + yy;
          if (mx >= 0 && my >= 0 && mx < s && my < s) { mask[my * s + mx] = 1; cntM++; }
        }
      }
      if (cntM >= 16) {
        size = mSize;
        cx = bestBlob.cx - bx;
        cy = bestBlob.cy - by;
        cueSource = "template-inpaint";
      }
    }

    // Cue B: Connected-component bright star/glow shape
    if (best && (!cueSource || (Math.hypot(best.cx - cx, best.cy - cy) <= Math.max(best.bw, best.bh) * 0.65 && Math.max(best.bw, best.bh) > size * 1.15))) {
      for (let i = 0; i < N; i++) if (lab[i] === best.id) mask[i] = 1;
      size = Math.max(size, Math.max(best.bw, best.bh));
      cx = best.cx;
      cy = best.cy;
      if (!cueSource) cueSource = "comp-inpaint";
    }

    // Cue C: Adaptive corner local-std glow detector for very soft/low-opacity video stars
    if (!cueSource && autoInpaint && !hint) {
      let varSum = 0;
      for (let i = 0; i < N; i++) { const d = G[i] - bg[i]; varSum += d * d; }
      const lStd = Math.sqrt(varSum / N);
      const gThr = Math.max(4.5, Math.min(14, 0.45 * lStd));
      const gMask = new Uint8Array(N);
      const z0 = Math.max(0, Math.floor(s * 0.42));
      for (let y = z0; y < s; y++) for (let x = z0; x < s; x++) {
        const idx = y * s + x;
        if (G[idx] - bg[idx] > gThr) gMask[idx] = 1;
      }
      const gLab = new Int32Array(N);
      let gn = 0, gBest = null, gBestScore = -1e9;
      for (let y = z0; y < s; y++) for (let x = z0; x < s; x++) {
        const si = y * s + x;
        if (!gMask[si] || gLab[si]) continue;
        gn++; gLab[si] = gn; st.push(si);
        let area = 0, x0 = s, y0 = s, x1 = 0, y1 = 0, sx = 0, sy = 0, peak = 0;
        while (st.length) {
          const j = st.pop(), xx0 = j % s, yy0 = (j / s) | 0;
          area++; sx += xx0; sy += yy0;
          const dv = G[j] - bg[j];
          if (dv > peak) peak = dv;
          if (xx0 < x0) x0 = xx0; if (xx0 > x1) x1 = xx0;
          if (yy0 < y0) y0 = yy0; if (yy0 > y1) y1 = yy0;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const xx = xx0 + dx, yy = yy0 + dy;
            if (xx < z0 || yy < z0 || xx >= s || yy >= s) continue;
            const k = yy * s + xx;
            if (gMask[k] && !gLab[k]) { gLab[k] = gn; st.push(k); }
          }
        }
        const bw = x1 - x0 + 1, bh = y1 - y0 + 1, mm = Math.max(bw, bh);
        if (area < minArea || mm < 14 || mm > Math.min(160, s * 0.50) || Math.abs(bw - bh) > mm * 0.45) continue;
        const fill = area / (bw * bh);
        if (fill < 0.14 || fill > 0.65) continue;
        let inter = 0, interV = 0;
        for (let yy = 0; yy < bh; yy++) for (let xx = 0; xx < bw; xx++) {
          if (gLab[(y0 + yy) * s + x0 + xx] !== gn) continue;
          if (gLab[(y0 + yy) * s + x0 + (bw - 1 - xx)] === gn) inter++;
          if (gLab[(y0 + (bh - 1 - yy)) * s + x0 + xx] === gn) interV++;
        }
        const sym = Math.min(inter, interV) / area;
        if (sym < 0.52) continue;
        const sc = sym * 50 + Math.min(peak, 35) * 0.8 - Math.hypot((sx / area) - ex, (sy / area) - ey) * 0.2;
        if (sc > gBestScore) { gBestScore = sc; gBest = { id: gn, mm, cx: sx / area, cy: sy / area }; }
      }
      if (gBest) {
        for (let i = 0; i < N; i++) if (gLab[i] === gBest.id) mask[i] = 1;
        size = gBest.mm; cx = gBest.cx; cy = gBest.cy;
        cueSource = "glow-inpaint";
      }
    }

    // Cue D: Explicit manual target point -> always erase cleanly around user click!
    if (!cueSource && hint && ex >= 0 && ey >= 0 && ex < s && ey < s) {
      const mRad = (opts && opts.manualRadius) ? opts.manualRadius : Math.max(18, Math.round(refMin * 0.032));
      size = mRad * 2;
      cx = ex;
      cy = ey;
      for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
        if (Math.hypot(x - cx, y - cy) <= mRad) mask[y * s + x] = 1;
      }
      cueSource = "manual-inpaint";
    }

    if (!cueSource) return { ok: false };

    // Glow-halo flood expansion: push mask boundary past any faint outer glow onto TRUE clean background!
    // Prevents onion-peel inpainting from sampling bright halo pixels and leaving a smudge.
    if (cueSource !== "manual-inpaint") {
      // Measure clean background luminance around an outer ring (36..56px from center)
      let bgSum = 0, bgCnt = 0;
      const bgLocal = boxMean(G, 36);
      const qStack = [];
      for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
        const idx = y * s + x;
        if (mask[idx]) {
          qStack.push(idx);
          bgSum += bgLocal[idx]; bgCnt++;
        }
      }
      const maxGrowR = Math.min(s * 0.36, Math.max(36, size * 1.15));
      // Flood-fill only mild-to-bright glow pixels (G - bgLocal > 2.5) within maxGrowR of center
      const seen = new Uint8Array(mask);
      let minGx = s, maxGx = 0, minGy = s, maxGy = 0, grown = 0;
      const maxGrowPx = Math.round(maxGrowR * maxGrowR * 2.2);
      // Use a smooth wide-radius baseline so inner glow doesn't cancel itself
      const ringSamples = [];
      const rIn = Math.max(24, Math.min(s * 0.35, size * 1.05));
      const rOut = Math.min(s * 0.48, rIn + 18);
      for (let y = Math.max(0, Math.floor(cy - rOut)); y < Math.min(s, Math.ceil(cy + rOut)); y += 2) {
        for (let x = Math.max(0, Math.floor(cx - rOut)); x < Math.min(s, Math.ceil(cx + rOut)); x += 2) {
          const d = Math.hypot(x - cx, y - cy);
          if (d >= rIn && d <= rOut) ringSamples.push(G[y * s + x]);
        }
      }
      ringSamples.sort((a, b) => a - b);
      const ringVar = ringSamples.length > 8
        ? Math.abs(ringSamples[Math.floor(ringSamples.length * 0.75)] - ringSamples[Math.floor(ringSamples.length * 0.25)])
        : 6;
      const growThr = Math.max(3.5, Math.min(10, ringVar * 0.45));
      while (qStack.length && grown < maxGrowPx) {
        const j = qStack.pop();
        const x = j % s, y = (j / s) | 0;
        if (x < minGx) minGx = x; if (x > maxGx) maxGx = x;
        if (y < minGy) minGy = y; if (y > maxGy) maxGy = y;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= s || yy >= s) continue;
          const k = yy * s + xx;
          if (seen[k]) continue;
          if (Math.hypot(xx - cx, yy - cy) > maxGrowR) continue;
          if (G[k] - bgLocal[k] > growThr) {
            seen[k] = 1;
            mask[k] = 1;
            qStack.push(k);
            grown++;
          }
        }
      }
      // Enforce symmetric star+halo cover when wmFind caught a smaller inner core
      if (maxGx >= minGx && maxGy >= minGy) {
        const grownSpan = Math.max(maxGx - minGx + 1, maxGy - minGy + 1);
        if (grownSpan > size) size = Math.min(Math.round(maxGrowR * 2), grownSpan);
      }
    }

    const dilR = Math.min(10, Math.max(5, Math.round(size * 0.14)));
    // Crop to tight mask bounding box + margin so inpainting runs in ~100ms instead of scanning full 320x320 patch!
    let sx0 = s, sy0 = s, sx1 = 0, sy1 = 0;
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      if (mask[y * s + x]) {
        if (x < sx0) sx0 = x; if (x > sx1) sx1 = x;
        if (y < sy0) sy0 = y; if (y > sy1) sy1 = y;
      }
    }
    if (sx1 < sx0 || sy1 < sy0) return { ok: false };
    const cropPad = dilR + 18;
    const cx0 = Math.max(0, sx0 - cropPad), cy0 = Math.max(0, sy0 - cropPad);
    const cx1 = Math.min(s - 1, sx1 + cropPad), cy1 = Math.min(s - 1, sy1 + cropPad);
    const cw = cx1 - cx0 + 1, ch = cy1 - cy0 + 1;
    const subMask = new Uint8Array(cw * ch);
    const subG = new Float32Array(cw * ch);
    for (let y = 0; y < ch; y++) {
      const syRow = (cy0 + y) * s + cx0;
      const dyRow = y * cw;
      for (let x = 0; x < cw; x++) {
        subMask[dyRow + x] = mask[syRow + x];
        subG[dyRow + x] = G[syRow + x];
      }
    }
    const resFill = inpaintMaskClean(px, w, h, bx + cx0, by + cy0, cw, ch, subG, subMask, dilR, 3, { cueSource, iters: 40 });
    if (!resFill) return { ok: false };

    // Save compact bounding-box mask for flicker-free cross-frame locking in Tier-2 mode
    let mx0 = cw, my0 = ch, mx1 = 0, my1 = 0;
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      if (resFill.mask[y * cw + x]) {
        if (x < mx0) mx0 = x; if (x > mx1) mx1 = x;
        if (y < my0) my0 = y; if (y > my1) my1 = y;
      }
    }
    const mw = mx1 - mx0 + 1, mh = my1 - my0 + 1;
    const compactMask = new Uint8Array(mw * mh);
    for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) compactMask[y * mw + x] = resFill.mask[(my0 + y) * cw + (mx0 + x)];

    return {
      ok: true,
      exact: false,
      inpainted: true,
      x: Math.round(bx + cx),
      y: Math.round(by + cy),
      size: Math.round(size),
      box: resFill.box,
      meta: {
        kind: "inpaint",
        cueSource,
        cx: Math.round(bx + cx),
        cy: Math.round(by + cy),
        size: Math.round(size),
        bx: bx + cx0 + mx0,
        by: by + cy0 + my0,
        mw,
        mh,
        mask: compactMask
      }
    };
  }

  // ---- Tier-2 seamless texture-aware inpainting (zero black holes, zero color tint!) ----
  function inpaintMaskClean(px, w, h, bx, by, bw, bh, Gopt, rawMask, dilR, featherR) {
    const N = bw * bh;
    if (N <= 0) return null;
    const boxMeanRect = (A, r) => {
      const I = new Float64Array((bw + 1) * (bh + 1));
      for (let y = 0; y < bh; y++) {
        let row = 0;
        for (let x = 0; x < bw; x++) {
          row += A[y * bw + x];
          I[(y + 1) * (bw + 1) + x + 1] = I[y * (bw + 1) + x + 1] + row;
        }
      }
      const out = new Float32Array(N);
      for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(bw, x + r + 1);
        const y0 = Math.max(0, y - r), y1 = Math.min(bh, y + r + 1);
        out[y * bw + x] = (I[y1 * (bw + 1) + x1] - I[y0 * (bw + 1) + x1] - I[y1 * (bw + 1) + x0] + I[y0 * (bw + 1) + x0]) / ((x1 - x0) * (y1 - y0));
      }
      return out;
    };
    const G = Gopt || (() => {
      const g = new Float32Array(N);
      for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
        const i = ((by + y) * w + bx + x) * 4;
        g[y * bw + x] = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      }
      return g;
    })();
    const dil = (M, r) => {
      if (r <= 0) return M;
      const out = new Uint8Array(N);
      const r2 = r * r;
      for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) if (M[y * bw + x]) {
        const y0 = Math.max(0, y - r), y1 = Math.min(bh - 1, y + r);
        const x0 = Math.max(0, x - r), x1 = Math.min(bw - 1, x + r);
        for (let yy = y0; yy <= y1; yy++) {
          const dy = yy - y, dy2 = dy * dy;
          for (let xx = x0; xx <= x1; xx++) {
            const dx = xx - x;
            if (dx * dx + dy2 <= r2) out[yy * bw + xx] = 1;
          }
        }
      }
      return out;
    };

    const M = dilR > 0 ? dil(rawMask, dilR) : rawMask;
    let mCount = 0;
    for (let i = 0; i < N; i++) if (M[i]) mCount++;
    if (mCount === 0 || mCount >= N) return null;

    // Measure local high-pass grain/texture from clean perimeter ring (keeps erased area natural, never plastic!)
    const hp = new Float32Array(N), lb = boxMeanRect(G, 2);
    for (let i = 0; i < N; i++) hp[i] = G[i] - lb[i];
    const ringM = dil(M, 12);
    let sum = 0, sum2 = 0, cnt = 0;
    for (let i = 0; i < N; i++) if (ringM[i] && !M[i]) { sum += hp[i]; sum2 += hp[i] * hp[i]; cnt++; }
    const sd = cnt ? Math.sqrt(Math.max(0, sum2 / cnt - (sum / cnt) ** 2)) * 0.72 : 0;

    // Copy original RGB channels (boundary values strictly stay in [0..255] -> zero black holes!)
    const C = [new Float32Array(N), new Float32Array(N), new Float32Array(N)];
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      const i = ((by + y) * w + bx + x) * 4;
      for (let c = 0; c < 3; c++) C[c][y * bw + x] = px[i + c];
    }

    // Fast active-list distance-weighted onion-peel propagation (50x faster on large masks!)
    const known = new Uint8Array(N);
    let unknown = [];
    for (let i = 0; i < N; i++) {
      if (M[i]) unknown.push(i);
      else known[i] = 1;
    }
    let guard = 0;
    while (unknown.length > 0 && guard++ < Math.max(bw, bh) + 20) {
      const front = [];
      const nextUnknown = [];
      for (let u = 0; u < unknown.length; u++) {
        const i = unknown[u];
        const x = i % bw, y = (i / bw) | 0;
        let a0 = 0, a1 = 0, a2 = 0, wsum = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= bw || yy >= bh) continue;
          const k = yy * bw + xx;
          if (known[k]) {
            const wt = (dx && dy) ? 0.7 : 1.0;
            wsum += wt;
            a0 += C[0][k] * wt; a1 += C[1][k] * wt; a2 += C[2][k] * wt;
          }
        }
        if (wsum > 0) front.push(i, a0 / wsum, a1 / wsum, a2 / wsum);
        else nextUnknown.push(i);
      }
      if (!front.length) break;
      for (let f = 0; f < front.length; f += 4) {
        const idx = front[f];
        C[0][idx] = front[f + 1];
        C[1][idx] = front[f + 2];
        C[2][idx] = front[f + 3];
        known[idx] = 1;
      }
      unknown = nextUnknown;
    }

    // Harmonic Gauss-Seidel membrane smoothing inside mask (eliminates internal creases & directional streaks)
    const idxList = [];
    for (let i = 0; i < N; i++) if (M[i]) idxList.push(i);
    for (let it = 0; it < 40; it++) {
      for (let li = 0; li < idxList.length; li++) {
        const i = idxList[li];
        const x = i % bw, y = (i / bw) | 0;
        for (let c = 0; c < 3; c++) {
          let v = 0, k = 0;
          if (x > 0) { v += C[c][i - 1]; k++; }
          if (x < bw - 1) { v += C[c][i + 1]; k++; }
          if (y > 0) { v += C[c][i - bw]; k++; }
          if (y < bh - 1) { v += C[c][i + bw]; k++; }
          if (k) C[c][i] = v / k;
        }
      }
    }

    // Deterministic band-limited noise matching surrounding ring std dev
    let seed = 1337;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const nz = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const u = rnd() || 1e-9, v = rnd();
      nz[i] = Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2831853 * v);
    }
    const nzb = boxMeanRect(nz, 1);
    let ns = 0;
    for (let i = 0; i < N; i++) ns += nzb[i] * nzb[i];
    ns = Math.sqrt(ns / N) || 1;

    // 3px feathered edge blend so there is zero hard border seam
    const Mf = new Float32Array(N);
    for (let i = 0; i < N; i++) Mf[i] = M[i];
    const soft = boxMeanRect(Mf, Math.max(1, featherR || 3));
    let fx0 = bw, fy0 = bh, fx1 = 0, fy1 = 0;
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      const i = y * bw + x;
      const sf = M[i] ? Math.max(soft[i], 0.55) : soft[i] * 0.45;
      if (sf < 0.02) continue;
      const g = (nzb[i] / ns) * sd * sf;
      const p = ((by + y) * w + bx + x) * 4;
      for (let c = 0; c < 3; c++) {
        const orig = px[p + c];
        const dst = C[c][i] + g;
        px[p + c] = Math.max(0, Math.min(255, Math.round(orig * (1 - sf) + dst * sf)));
      }
      if (x < fx0) fx0 = x; if (x > fx1) fx1 = x;
      if (y < fy0) fy0 = y; if (y > fy1) fy1 = y;
    }
    if (fx1 < fx0 || fy1 < fy0) return null;
    return {
      mask: M,
      box: [bx + fx0, by + fy0, bx + fx1, by + fy1]
    };
  }

  // ---- Erase any arbitrary user-drawn rectangle cleanly (for Veo text, corner badges, non-standard logos) ----
  function eraseBox(px, w, h, x0, y0, x1, y1) {
    const rx0 = Math.max(0, Math.min(w - 1, Math.floor(Math.min(x0, x1))));
    const ry0 = Math.max(0, Math.min(h - 1, Math.floor(Math.min(y0, y1))));
    const rx1 = Math.max(0, Math.min(w - 1, Math.ceil(Math.max(x0, x1))));
    const ry1 = Math.max(0, Math.min(h - 1, Math.ceil(Math.max(y0, y1))));
    if (rx1 - rx0 < 4 || ry1 - ry0 < 4) return { ok: false };
    const pad = 20;
    const bx = Math.max(0, rx0 - pad), by = Math.max(0, ry0 - pad);
    const bx1 = Math.min(w - 1, rx1 + pad), by1 = Math.min(h - 1, ry1 + pad);
    const bw = bx1 - bx + 1, bh = by1 - by + 1;
    const mask = new Uint8Array(bw * bh);
    for (let y = ry0 - by; y <= ry1 - by; y++) {
      if (y < 0 || y >= bh) continue;
      for (let x = rx0 - bx; x <= rx1 - bx; x++) {
        if (x < 0 || x >= bw) continue;
        mask[y * bw + x] = 1;
      }
    }
    const res = inpaintMaskClean(px, w, h, bx, by, bw, bh, null, mask, 2, 3);
    if (!res) return { ok: false };
    return {
      ok: true,
      exact: false,
      inpainted: true,
      x: Math.round((rx0 + rx1) / 2),
      y: Math.round((ry0 + ry1) / 2),
      size: Math.max(rx1 - rx0 + 1, ry1 - ry0 + 1),
      box: res.box,
      meta: { kind: "box", x0: rx0, y0: ry0, x1: rx1, y1: ry1 }
    };
  }

  function applyLockedInpaint(px, w, h, lock) {
    if (!lock || lock.kind !== "inpaint" || !lock.mask) return null;
    const pad = 16;
    const bx = Math.max(0, lock.bx - pad), by = Math.max(0, lock.by - pad);
    const bx1 = Math.min(w - 1, lock.bx + lock.mw - 1 + pad);
    const by1 = Math.min(h - 1, lock.by + lock.mh - 1 + pad);
    const bw = bx1 - bx + 1, bh = by1 - by + 1;
    const mask = new Uint8Array(bw * bh);
    for (let y = 0; y < lock.mh; y++) {
      const dy = lock.by + y - by;
      if (dy < 0 || dy >= bh) continue;
      for (let x = 0; x < lock.mw; x++) {
        const dx = lock.bx + x - bx;
        if (dx < 0 || dx >= bw) continue;
        if (lock.mask[y * lock.mw + x]) mask[dy * bw + dx] = 1;
      }
    }
    const res = inpaintMaskClean(px, w, h, bx, by, bw, bh, null, mask, 0, 3);
    if (!res) return null;
    return {
      ok: true,
      exact: false,
      inpainted: true,
      held: true,
      x: lock.cx,
      y: lock.cy,
      size: lock.size,
      box: res.box,
      meta: lock
    };
  }

  // ---- Large-star maps (2K images: 103px pattern) ----
  // real = (shown - p) / (1 - a)
  const BIG_MAPS = BIG_B64.map(m => {
    const d = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
    return {
      n: m.n,
      a: Float32Array.from(d(m.a), v => v * m.as),
      p: Float32Array.from(d(m.p), v => v * m.ps)
    };
  });
  const bigCache = new Map();

  function bigTemplate(m, k, fx, fy) {
    const BIG = BIG_MAPS[m];
    const key = m + ":" + k.toFixed(4) + ":" + fx + ":" + fy;
    if (bigCache.has(key)) return bigCache.get(key);
    const n = BIG.n, c = (n - 1) / 2, R = Math.ceil(c * k) + 1, W = 2 * R + 1;
    const a = new Float32Array(W * W), p = new Float32Array(W * W);
    const S = k === 1 ? 1 : 4;
    const at = (M, x, y) => {
      const x0 = Math.floor(x), y0 = Math.floor(y), u = x - x0, v = y - y0;
      const g = (i, j) => (i < 0 || j < 0 || i >= n || j >= n) ? 0 : M[j * n + i];
      return (g(x0, y0) * (1 - u) + g(x0 + 1, y0) * u) * (1 - v) +
        (g(x0, y0 + 1) * (1 - u) + g(x0 + 1, y0 + 1) * u) * v;
    };
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      let A = 0, B = 0;
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
        const u = (x - R - fx + (i + 0.5) / S - 0.5) / k + c;
        const v = (y - R - fy + (j + 0.5) / S - 0.5) / k + c;
        A += at(BIG.a, u, v);
        B += at(BIG.p, u, v);
      }
      a[y * W + x] = A / (S * S);
      p[y * W + x] = B / (S * S);
    }
    const E = [];
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      for (const j of [x + 1 < W ? i + 1 : -1, y + 1 < W ? i + W : -1]) {
        if (j >= 0 && (Math.abs(a[j] - a[i]) > 0.012 || Math.abs(p[j] - p[i]) > 3)) E.push(i, j);
      }
    }
    const t = { a, p, R, W, E: Int32Array.from(E) };
    if (bigCache.size > 600) bigCache.clear();
    bigCache.set(key, t);
    return t;
  }

  function bigScore(px, w, h, t, cx, cy) {
    const x0 = cx - t.R, y0 = cy - t.R, W = t.W;
    if (x0 < 0 || y0 < 0 || x0 + W > w || y0 + W > h) return null;
    let de = 0, ee = 0, dd = 0;
    const E = t.E, a = t.a, p = t.p;
    for (let k = 0; k < E.length; k += 2) {
      const i = E[k], j = E[k + 1];
      const q = ((y0 + (i / W | 0)) * w + x0 + (i % W)) * 4;
      const r = ((y0 + (j / W | 0)) * w + x0 + (j % W)) * 4;
      for (let c = 0; c < 3; c++) {
        const I = px[q + c], J = px[r + c];
        const real = ((I - p[i]) / (1 - a[i]) + (J - p[j]) / (1 - a[j])) / 2;
        const e = p[j] - p[i] - (a[j] - a[i]) * Math.max(0, Math.min(255, real));
        const d = J - I;
        de += d * e; ee += e * e; dd += d * d;
      }
    }
    return { g: de / (ee + 1e-6), c: de / Math.sqrt(ee * dd + 1e-6), e: Math.sqrt(ee / (E.length * 1.5 + 1e-6)) };
  }

  function removeBigStar(px, w, h, hint, lossy, opts) {
    const mn = (opts && opts.scaleRefMin) ? opts.scaleRefMin : Math.min(w, h);
    let best = null;
    const tryAt = (m, k, X, Y) => {
      const cx = Math.round(X), cy = Math.round(Y);
      const t = bigTemplate(m, k, +(X - cx).toFixed(3), +(Y - cy).toFixed(3));
      const s = bigScore(px, w, h, t, cx, cy);
      if (s && (!best || s.c > best.c)) best = { ...s, m, k, X, Y, cx, cy, t };
    };
    const native = mn >= 1500 && mn <= 1600;
    for (const k of native ? [1] : [mn / 1536, mn / 1530]) {
      if (k < 0.2 || k > 3) continue;
      const X = hint ? hint.x : w - 254.5 * k - 0.5;
      const Y = hint ? hint.y : h - 254.5 * k - 0.5;
      const d = hint ? Math.ceil(30 * k) : 4, st = hint ? 2 : 1;
      for (let y = -d; y <= d; y += st) for (let x = -d; x <= d; x += st) {
        for (const m of native ? [0, 1] : [0]) tryAt(m, k, Math.round(X) + x, Math.round(Y) + y);
      }
    }
    if (!best || best.c < 0.12) return null;
    if (hint) {
      const b = best;
      for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) tryAt(b.m, b.k, b.X + x, b.Y + y);
    }
    if (!native) {
      for (const q of [0.5, 0.25]) {
        const b = best;
        for (const s of [0.99, 0.995, 1, 1.005, 1.01]) {
          for (let y = -q * 2; y <= q * 2; y += q) for (let x = -q * 2; x <= q * 2; x += q) {
            tryAt(b.m, b.k * s, b.X + x, b.Y + y);
          }
        }
      }
    }
    if (best.g < 0.55 || best.g > 1.5 || best.c < 0.25 || best.e < 0.6) {
      removeBigStar.last = best;
      return null;
    }
    removeBigStar.last = best;
    const { t, cx, cy } = best, W = t.W, x0 = cx - t.R, y0 = cy - t.R;
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      const a = t.a[y * W + x], p = t.p[y * W + x];
      if (a < 0.003 && p < 0.35) continue;
      const q = ((y0 + y) * w + x0 + x) * 4;
      for (let c = 0; c < 3; c++) px[q + c] = Math.max(0, Math.min(255, Math.round((px[q + c] - p) / (1 - a))));
    }
    const rimFixed = lossy || !native;
    if (rimFixed) wmOutlineFix(px, w, h, t.a, W, x0, y0, 1, lossy);
    const padBox = rimFixed ? 4 : 0;
    return {
      ok: true,
      exact: true,
      x: cx,
      y: cy,
      size: Math.round(103 * best.k),
      box: [
        Math.max(0, x0 - padBox),
        Math.max(0, y0 - padBox),
        Math.min(w - 1, x0 + W - 1 + padBox),
        Math.min(h - 1, y0 + W - 1 + padBox)
      ],
      big: true,
      meta: {
        kind: "big",
        m: best.m,
        k: best.k,
        X: best.X,
        Y: best.Y,
        cx,
        cy,
        native,
        W,
        x0,
        y0,
        g: best.g,
        c: best.c,
        e: best.e
      }
    };
  }

  function removeSparkle(px, w, h, hint, lossy, opts) {
    // 0. Explicit user-drawn rectangle -> guaranteed clean texture-aware erase everywhere inside box
    if (opts && opts.manualBox) {
      const b = opts.manualBox;
      return eraseBox(px, w, h, b.x0, b.y0, b.x1, b.y1);
    }

    // 1. Always verify exact known small-star templates first (cannot match a real big star,
    //    and prevents weak scaled big-star matches from hijacking real 48px/96px/36px stars!).
    const quickSmall = removeSmallStar(px, w, h, hint, lossy, { ...opts, exactOnly: true, quickOnly: true });
    if (quickSmall && quickSmall.ok) return quickSmall;

    // 2. When user specifies a manual hint, check full exact small-star match before big-star.
    if (hint) {
      const small = removeSmallStar(px, w, h, hint, lossy, { ...opts, exactOnly: true });
      if (small && small.ok) return small;
      const big = removeBigStar(px, w, h, hint, lossy, opts);
      if (big && big.ok) return big;
      if (opts && opts.exactOnly) return { ok: false };
      return removeSmallStar(px, w, h, hint, lossy, opts);
    }

    // 3. Check native/scaled big-star pattern.
    const big = removeBigStar(px, w, h, hint, lossy, opts);
    if (big && big.meta && (big.meta.native || big.meta.c >= 0.72)) return big;

    // 4. Full small-star detection (exact inverse-alpha first; if autoInpaint is enabled, seamlessly erases non-standard/compressed stars).
    const small = removeSmallStar(px, w, h, hint, lossy, opts);
    if (small && small.ok) return small;

    if (big && big.ok) return big;
    return { ok: false };
  }

  // ---- Fast scene-change signature (16x9 luma grid) ----
  function computeLumaSignature(px, w, h) {
    const cols = 16, rows = 9;
    const sig = new Float32Array(cols * rows);
    for (let r = 0; r < rows; r++) {
      const y = Math.min(h - 1, Math.floor(((r + 0.5) / rows) * h));
      for (let c = 0; c < cols; c++) {
        const x = Math.min(w - 1, Math.floor(((c + 0.5) / cols) * w));
        const p = (y * w + x) * 4;
        sig[r * cols + c] = 0.299 * px[p] + 0.587 * px[p + 1] + 0.114 * px[p + 2];
      }
    }
    return sig;
  }

  function signatureMAD(a, b) {
    if (!a || !b || a.length !== b.length) return 0;
    let sum = 0;
    for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
    return sum / a.length;
  }

  // ---- Video adaptive frame processor & coordinate tracker ----
  function createVideoTrackerState(manualHint) {
    return {
      lock: null,
      bestLock: null,
      bestLockQuality: 0,
      lockHits: 0,
      prevSig: null,
      frameCount: 0,
      framesSinceFull: 0,
      consecutiveMisses: 0,
      lastScoreBad: false,
      manualHint: manualHint || null,
      everAcquired: false,
      totalSceneChanges: 0,
      totalReacquired: 0
    };
  }

  function applyLockedSmall(px, w, h, lock, forceHold, refineGain, strictMaxR) {
    const base = WM_BASE_BY_ID[lock.baseId];
    if (!base) return null;
    const pad = 6;
    const ix0 = Math.floor(lock.X), iy0 = Math.floor(lock.Y);
    const fx0 = +(lock.X - ix0).toFixed(3), fy0 = +(lock.Y - iy0).toFixed(3);
    const t0 = wmTemplate(base, lock.size, fx0, fy0);
    const bx = Math.max(0, ix0 - pad), by = Math.max(0, iy0 - pad);
    const bx1 = Math.min(w, ix0 + t0.W + pad), by1 = Math.min(h, iy0 + t0.W + pad);
    const sw = bx1 - bx, sh = by1 - by;
    if (sw <= t0.W + 2 || sh <= t0.W + 2) return null;

    const G = new Float32Array(sw * sh);
    let gMin = 255, gMax = 0;
    for (let y = 0; y < sh; y++) {
      let rowP = ((by + y) * w + bx) * 4;
      let rowG = y * sw;
      for (let x = 0; x < sw; x++, rowP += 4) {
        const v = 0.299 * px[rowP] + 0.587 * px[rowP + 1] + 0.114 * px[rowP + 2];
        G[rowG + x] = v;
        if (v < gMin) gMin = v;
        if (v > gMax) gMax = v;
      }
    }
    // Never invert a solid/black fade frame
    if (gMax - gMin < 6) return null;

    const evalLocal = (X, Y, g) => {
      const ix = Math.floor(X), iy = Math.floor(Y);
      const fx = +(X - ix).toFixed(3), fy = +(Y - iy).toFixed(3);
      const t = wmTemplate(base, lock.size, fx, fy);
      if (ix - bx < 1 || iy - by < 1 || ix - bx + t.W > sw - 1 || iy - by + t.W > sh - 1) return null;
      const sc = wmScore(G, sw, t, ix - bx, iy - by, g);
      if (sc.den < 0.75) return null;
      return { r: sc.r, den: sc.den, X, Y, ix, iy, g, t };
    };

    let best = evalLocal(lock.X, lock.Y, lock.g);
    let moved = false;
    if (!best || best.r > 0.26) {
      const rad = (!best || best.r > 0.36) ? 3 : 2;
      for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
        if (!dx && !dy) continue;
        const c = evalLocal(lock.X + dx, lock.Y + dy, lock.g);
        if (c && (!best || c.r < best.r)) { best = c; moved = true; }
      }
    }
    if (best && (best.r > 0.06 || refineGain)) {
      const baseG = best.g;
      for (const dg of [-0.16, -0.12, -0.08, -0.04, -0.02, 0.02, 0.04, 0.08, 0.12, 0.16]) {
        const g = Math.max(0.25, Math.min(1.5, +(baseG + dg).toFixed(2)));
        const c = evalLocal(best.X, best.Y, g);
        if (c && c.r < best.r) best = c;
      }
    }
    if (best && best.r > 0.04 && best.r <= 0.52) {
      for (let dy = -0.5; dy <= 0.5; dy += 0.25) for (let dx = -0.5; dx <= 0.5; dx += 0.25) {
        if (!dx && !dy) continue;
        const c = evalLocal(best.X + dx, best.Y + dy, best.g);
        if (c && c.r < best.r) { best = c; moved = true; }
      }
    }
    // Anti-flicker hold: on brief low-contrast moments in the same scene, reuse the exact locked template
    const maxAllowedR = (typeof strictMaxR === "number") ? strictMaxR : 0.52;
    const held = !best || best.r > maxAllowedR;
    if (held) {
      if (!forceHold || ix0 < 0 || iy0 < 0 || ix0 + t0.W > w || iy0 + t0.W > h) return null;
      best = { r: maxAllowedR, den: 1, X: lock.X, Y: lock.Y, ix: ix0, iy: iy0, g: lock.g, t: t0 };
    }

    // Anti-black-hole guard on video frames (prevents over-subtracting white into black star holes!)
    const { t, ix, iy } = best, W = t.W;
    let g = best.g;
    if (g > 1.18) g = 1.18;
    let coreSum = 0, coreCnt = 0, zeroCnt = 0, ringSum = 0, ringCnt = 0, ringZero = 0;
    for (let y = -3; y < W + 3; y++) {
      const py = iy + y;
      if (py < 0 || py >= h) continue;
      for (let x = -3; x < W + 3; x++) {
        const pxIdx = ix + x;
        if (pxIdx < 0 || pxIdx >= w) continue;
        const inside = (x >= 0 && x < W && y >= 0 && y < W);
        const rawA = inside ? t.a[y * W + x] * g : 0;
        const p = (py * w + pxIdx) * 4;
        if (rawA >= 0.18) {
          const al = Math.min(rawA, 0.99);
          const r0 = Math.max(0, Math.min(255, (px[p] - al * 255) / (1 - al)));
          const g0 = Math.max(0, Math.min(255, (px[p + 1] - al * 255) / (1 - al)));
          const b0 = Math.max(0, Math.min(255, (px[p + 2] - al * 255) / (1 - al)));
          coreSum += 0.299 * r0 + 0.587 * g0 + 0.114 * b0; coreCnt++;
          if (r0 <= 1 && g0 <= 1 && b0 <= 1) zeroCnt++;
        } else if (rawA < 0.01) {
          ringSum += 0.299 * px[p] + 0.587 * px[p + 1] + 0.114 * px[p + 2]; ringCnt++;
          if (px[p] <= 3 && px[p + 1] <= 3 && px[p + 2] <= 3) ringZero++;
        }
      }
    }
    const coreLum = coreCnt ? coreSum / coreCnt : 0;
    const ringLum = ringCnt ? ringSum / ringCnt : 0;
    if (coreCnt > 0 && (((zeroCnt / coreCnt) > 0.16 && (ringZero / Math.max(1, ringCnt)) < 0.04) || (ringLum > 32 && coreLum < ringLum * 0.40))) {
      return null; // Reject black-hole over-subtraction cleanly
    }

    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      const raw = t.a[y * W + x] * g;
      if (raw < 0.004) continue;
      const al = Math.min(raw, 0.99), p = ((iy + y) * w + ix + x) * 4;
      for (let k = 0; k < 3; k++) px[p + k] = Math.max(0, Math.min(255, Math.round((px[p + k] - al * 255) / (1 - al))));
    }
    wmOutlineFix(px, w, h, t.a, W, ix, iy, g, true);

    return {
      ok: true,
      exact: true,
      moved,
      held,
      x: Math.round(best.X + lock.size / 2),
      y: Math.round(best.Y + lock.size / 2),
      size: Math.round(lock.size),
      box: [Math.max(0, ix - 4), Math.max(0, iy - 4), Math.min(w - 1, ix + W - 1 + 4), Math.min(h - 1, iy + W - 1 + 4)],
      score: best.r,
      meta: {
        kind: "small",
        baseId: lock.baseId,
        size: lock.size,
        X: best.X,
        Y: best.Y,
        g: best.g,
        ix,
        iy,
        W,
        r: best.r,
        den: best.den
      }
    };
  }

  function applyLockedBig(px, w, h, lock, forceHold) {
    const evalLocal = (X, Y) => {
      const cx = Math.round(X), cy = Math.round(Y);
      const t = bigTemplate(lock.m, lock.k, +(X - cx).toFixed(3), +(Y - cy).toFixed(3));
      const sc = bigScore(px, w, h, t, cx, cy);
      if (!sc) return null;
      return { ...sc, X, Y, cx, cy, t };
    };
    let best = evalLocal(lock.X, lock.Y);
    let moved = false;
    if (!best || best.c < 0.30 || best.g < 0.60 || best.g > 1.45) {
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        if (!dx && !dy) continue;
        const c = evalLocal(lock.X + dx, lock.Y + dy);
        if (c && (!best || c.c > best.c)) { best = c; moved = true; }
      }
    }
    const held = !best || best.g < 0.50 || best.g > 1.55 || best.c < 0.22 || best.e < 0.50;
    if (held) {
      if (!forceHold) return null;
      const cx = Math.round(lock.X), cy = Math.round(lock.Y);
      const t = bigTemplate(lock.m, lock.k, +(lock.X - cx).toFixed(3), +(lock.Y - cy).toFixed(3));
      const x0 = cx - t.R, y0 = cy - t.R;
      if (x0 < 0 || y0 < 0 || x0 + t.W > w || y0 + t.W > h) return null;
      best = { g: 1, c: 0.22, e: 1, X: lock.X, Y: lock.Y, cx, cy, t };
    }
    const { t, cx, cy } = best, W = t.W, x0 = cx - t.R, y0 = cy - t.R;
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      const a = t.a[y * W + x], p = t.p[y * W + x];
      if (a < 0.004 && p < 0.5) continue;
      const q = ((y0 + y) * w + x0 + x) * 4;
      for (let c = 0; c < 3; c++) px[q + c] = Math.max(0, Math.min(255, Math.round((px[q + c] - p) / (1 - a))));
    }
    wmOutlineFix(px, w, h, t.a, W, x0, y0, 1, true);
    return {
      ok: true,
      exact: true,
      big: true,
      moved,
      held,
      x: cx,
      y: cy,
      size: Math.round(103 * lock.k),
      box: [Math.max(0, x0 - 3), Math.max(0, y0 - 3), Math.min(w - 1, x0 + W - 1 + 3), Math.min(h - 1, y0 + W - 1 + 3)],
      score: best.c,
      meta: {
        kind: "big",
        m: lock.m,
        k: lock.k,
        X: best.X,
        Y: best.Y,
        cx,
        cy,
        native: lock.native,
        W,
        x0,
        y0,
        g: best.g,
        c: best.c,
        e: best.e
      }
    };
  }

  function processVideoFrame(px, w, h, state, options) {
    const opts = options || {};
    const autoInpaint = !!opts.autoInpaint;
    // Explicit user-drawn rectangle: erase cleanly on every single frame (100% consistent, zero flicker)
    if (opts.manualBox) {
      const b = opts.manualBox;
      const res = eraseBox(px, w, h, b.x0, b.y0, b.x1, b.y1);
      state.frameCount++;
      if (res && res.ok) {
        state.everAcquired = true;
        return { ...res, skipped: false, sceneChange: false, reacquired: false, trackingMode: "manual-box" };
      }
      return { ok: false, exact: false, skipped: true, sceneChange: false, reacquired: false, trackingMode: "absent" };
    }
    const sig = opts.externalSig || computeLumaSignature(px, w, h);
    const mad = state.prevSig ? signatureMAD(sig, state.prevSig) : 0;
    const sceneChange = !!(state.prevSig && mad > 24);
    state.prevSig = sig;
    state.frameCount++;
    state.framesSinceFull++;
    if (sceneChange) {
      state.totalSceneChanges++;
    }

    // Fast pinned-watermark verification across scene cuts!
    // AI videos cut scenes frequently while the corner watermark stays pinned at the exact same pixels.
    if (!opts.strictPerFrame && state.bestLock && sceneChange) {
      let pin = null;
      if (state.bestLock.kind === "big") pin = applyLockedBig(px, w, h, state.bestLock, false);
      else if (state.bestLock.kind === "small") pin = applyLockedSmall(px, w, h, state.bestLock, false, true, 0.42);
      else if (state.bestLock.kind === "inpaint" && autoInpaint) pin = applyLockedInpaint(px, w, h, state.bestLock);
      if (pin) {
        state.totalReacquired++;
        state.lock = pin.meta;
        state.lockHits++;
        state.consecutiveMisses = 0;
        state.lastScoreBad = pin.meta.kind === "small" ? pin.meta.r > 0.34 : (pin.meta.kind === "big" ? pin.meta.c < 0.30 : false);
        return {
          ...pin,
          skipped: false,
          sceneChange: true,
          reacquired: true,
          trackingMode: "reacquire-pin"
        };
      }
      // Genuine scene cut where pinned watermark wasn't verified at old spot -> clear active lock for full scan
      state.lock = null;
      state.lockHits = 0;
    }

    const hadLock = !!state.lock;
    const shouldTryLock =
      !opts.strictPerFrame &&
      state.lock &&
      (state.lock.kind === "small" || state.lock.kind === "big" || (state.lock.kind === "inpaint" && autoInpaint)) &&
      !sceneChange &&
      !(state.lastScoreBad && state.framesSinceFull >= 30);

    if (shouldTryLock) {
      // Zero-skip persistence: hold high-confidence consensus lock across low-contrast moments
      const canHold = !sceneChange && state.lockHits >= 2 && state.consecutiveMisses < (autoInpaint ? 24 : 12);
      const lockSrc = (state.bestLock && state.consecutiveMisses > 0) ? state.bestLock : state.lock;
      if (lockSrc.kind === "inpaint") {
        // Re-check exact template every 15 frames in case contrast improves to exact inverse-alpha
        if (state.framesSinceFull < 15) {
          const inp = applyLockedInpaint(px, w, h, lockSrc);
          if (inp) {
            state.lockHits++;
            state.consecutiveMisses = 0;
            return { ...inp, skipped: false, sceneChange: false, reacquired: false, trackingMode: "inpaint-lock" };
          }
        }
      } else {
        const refineGain = (state.lockHits > 0 && state.lockHits % 12 === 0);
        const res = lockSrc.kind === "big"
          ? applyLockedBig(px, w, h, lockSrc, false)
          : applyLockedSmall(px, w, h, lockSrc, false, refineGain);
        if (res) {
          const qScore = res.meta.kind === "small" ? (1 - res.meta.r) : res.meta.c;
          if (qScore > state.bestLockQuality) {
            state.bestLockQuality = qScore;
            state.bestLock = res.meta;
          }
          state.lock = res.meta;
          state.lockHits++;
          state.consecutiveMisses = 0;
          state.lastScoreBad = res.meta.kind === "small" ? res.meta.r > 0.34 : res.meta.c < 0.30;
          return {
            ...res,
            skipped: false,
            sceneChange: false,
            reacquired: false,
            trackingMode: res.moved ? "track-shift" : "track-lock"
          };
        }
        // Same scene with high-confidence lock: hold on low-contrast frames so ZERO frames flash the watermark!
        if (canHold) {
          const heldRes = lockSrc.kind === "big"
            ? applyLockedBig(px, w, h, lockSrc, true)
            : applyLockedSmall(px, w, h, lockSrc, true);
          if (heldRes) {
            state.consecutiveMisses++;
            return {
              ...heldRes,
              skipped: false,
              sceneChange: false,
              reacquired: false,
              trackingMode: "track-hold"
            };
          }
        }
      }
    }

    // Full detection / re-acquisition path
    const hint = state.manualHint
      ? state.manualHint
      : (!sceneChange && state.lock ? { x: state.lock.cx || Math.round((state.lock.X || 0) + (state.lock.size || 0) / 2), y: state.lock.cy || Math.round((state.lock.Y || 0) + (state.lock.size || 0) / 2) } : null);

    const allowFill = autoInpaint || !!state.manualHint;
    const res = removeSparkle(px, w, h, hint, true, {
      exactOnly: !allowFill,
      autoInpaint,
      videoStrictFallback: !autoInpaint,
      scaleRefMin: opts.scaleRefMin,
      scaleRefW: opts.scaleRefW,
      scaleRefH: opts.scaleRefH
    });
    state.framesSinceFull = 0;

    if (res && res.ok) {
      const isReacquire = state.everAcquired && (!hadLock || sceneChange || state.consecutiveMisses > 0);
      if (isReacquire) state.totalReacquired++;
      state.everAcquired = true;
      state.consecutiveMisses = 0;
      if (res.meta && (res.meta.kind === "small" || res.meta.kind === "big" || (res.meta.kind === "inpaint" && autoInpaint))) {
        const qScore = res.meta.kind === "small" ? (1 - res.meta.r) : (res.meta.kind === "big" ? res.meta.c : 0.65);
        state.lock = res.meta;
        state.lockHits = 1;
        if (!state.bestLock || qScore >= state.bestLockQuality || state.bestLock.kind === "inpaint") {
          state.bestLock = res.meta;
          state.bestLockQuality = qScore;
        }
        state.lastScoreBad = res.meta.kind === "small" ? res.meta.r > 0.34 : (res.meta.kind === "big" ? res.meta.c < 0.30 : false);
      } else {
        state.lock = null;
        state.lockHits = 0;
        state.lastScoreBad = false;
      }
      return {
        ...res,
        skipped: false,
        sceneChange,
        reacquired: isReacquire,
        trackingMode: isReacquire ? "reacquire" : "acquire"
      };
    }

    // If autoInpaint is enabled and we previously detected a real watermark on this video,
    // apply the pinned Tier-2 inpaint mask so even a noisy/low-contrast frame NEVER flashes the star!
    if (autoInpaint && state.bestLock && state.bestLock.kind === "inpaint" && state.consecutiveMisses < 45) {
      const heldInp = applyLockedInpaint(px, w, h, state.bestLock);
      if (heldInp) {
        state.consecutiveMisses++;
        return { ...heldInp, skipped: false, sceneChange, reacquired: false, trackingMode: "inpaint-hold" };
      }
    }

    // No reliable pattern found in this frame (e.g., fade, cut, or clean scene) -> leave untouched!
    state.consecutiveMisses++;
    if (sceneChange || state.consecutiveMisses >= 5) {
      state.lock = null;
      if (!autoInpaint || state.consecutiveMisses >= 45) {
        state.bestLock = null;
        state.bestLockQuality = 0;
      }
      state.lockHits = 0;
    }
    return {
      ok: false,
      exact: false,
      skipped: true,
      sceneChange,
      reacquired: false,
      trackingMode: "absent"
    };
  }

  return {
    WM_BASE,
    BIG_MAPS,
    wmBoxSize,
    removeBigStar,
    removeSmallStar,
    removeSparkle,
    eraseBox,
    inpaintMaskClean,
    applyLockedInpaint,
    createVideoTrackerState,
    processVideoFrame,
    computeLumaSignature,
    signatureMAD
  };
}
