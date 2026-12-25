// Finds the ball in one square picture with YOLOX-nano (Apache-2.0), running on this device through ONNX Runtime.
importScripts('lib/ort.wasm.min.js');
const N = 416, BALL = 32; // COCO class 32: sports ball
let net, grid = [];
const cv = new OffscreenCanvas(N, N), g = cv.getContext('2d', { willReadFrequently: true });
for (const s of [8, 16, 32]) for (let y = 0; y < N / s; y++) for (let x = 0; x < N / s; x++) grid.push([x, y, s]);

async function start() {
  const base = new URL('.', self.location.href).href;
  ort.env.wasm.numThreads = 1; ort.env.wasm.wasmPaths = base + 'lib/';
  // the ONNX file is kept as base64 in JSON, because the host serves no .onnx files
  const res = await fetch(base + 'lib/yolox_nano.json'); if (!res.ok) throw new Error('model ' + res.status);
  const model = Uint8Array.from(atob((await res.json()).base64), c => c.charCodeAt(0));
  net = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
}
const ready = start();
ready.then(() => postMessage({ ready: true }), e => postMessage({ failed: String(e && e.message || e) }));

/* A second opinion for frames where the network saw nothing: look for a circle of the known size near the expected
   place (the middle of the picture, radius 1/8 of its width). Every edge votes for the centre it would belong to, and a
   centre needs votes from many directions, so a leg or a line can't win. */
const M = 208, WIN = 60, D = WIN * 2 + 1, vc = new OffscreenCanvas(M, M), vg = vc.getContext('2d', { willReadFrequently: true });
const KER = Array.from({ length: 13 }, (_, i) => Math.exp(-((i - 6) ** 2) / (2 * 2.2 * 2.2))), KS = KER.reduce((a, b) => a + b); KER.forEach((v, i) => KER[i] = v / KS);
function blur(a, tmp) {
  for (let y = 0; y < D; y++) for (let x = 0; x < D; x++) { let s = 0; for (let k = -6; k <= 6; k++) { const q = x + k; if (q >= 0 && q < D) s += a[y * D + q] * KER[k + 6]; } tmp[y * D + x] = s; }
  for (let y = 0; y < D; y++) for (let x = 0; x < D; x++) { let s = 0; for (let k = -6; k <= 6; k++) { const q = y + k; if (q >= 0 && q < D) s += tmp[q * D + x] * KER[k + 6]; } a[y * D + x] = s; }
}
function circle(bmp) {
  vg.imageSmoothingQuality = 'high'; vg.drawImage(bmp, 0, 0, M, M); const px = vg.getImageData(0, 0, M, M).data, y = new Float32Array(M * M); for (let i = 0, j = 0; i < y.length; i++, j += 4) y[i] = px[j] * .3 + px[j + 1] * .5 + px[j + 2] * .2;
  const edges = []; for (let r = 1; r < M - 1; r++) for (let c = 1; c < M - 1; c++) { const i = r * M + c, gx = y[i - M + 1] + 2 * y[i + 1] + y[i + M + 1] - y[i - M - 1] - 2 * y[i - 1] - y[i + M - 1], gy = y[i + M - 1] + 2 * y[i + M] + y[i + M + 1] - y[i - M - 1] - 2 * y[i - M] - y[i - M + 1], m = Math.hypot(gx, gy); if (m > 30) edges.push([c, r, gx / m, gy / m, Math.min(m, 120) / 120, Math.floor(Math.atan2(gy, gx) / Math.PI * 4 + 8) % 8]); }
  const o = M / 2 - WIN, R = 26, tmp = new Float32Array(D * D); let best = [-1, 0, 0, 1];
  for (const q of [.9, 1, 1.1]) {
    const A = Array.from({ length: 8 }, () => new Float32Array(D * D));
    for (const [c, r, ux, uy, w, a] of edges) for (const s of [1, -1]) { const vx = Math.round(c + s * ux * R * q) - o, vy = Math.round(r + s * uy * R * q) - o; if (vx >= 0 && vy >= 0 && vx < D && vy < D) A[s > 0 ? a : (a + 4) % 8][vy * D + vx] += w; }
    A.forEach(a => blur(a, tmp));
    for (let j = 0; j < D * D; j++) { let t = 0; for (const a of A) t += Math.sqrt(Math.min(a[j], .6)); const dx = j % D - WIN, dy = (j / D | 0) - WIN; t *= Math.exp(-(dx * dx + dy * dy) / (2 * (R * .9) ** 2)); if (t > best[0]) best = [t, (dx + M / 2) * N / M, (dy + M / 2) * N / M, q]; }
  }
  return best;
}

/* A fast ball in dim light smears into a streak that is no longer round. Its colour survives, so the good finds teach the
   colours of this ball against what is around it, and a patch of those colours with the area of a ball or a streak counts. */
const Q = 160, qc = new OffscreenCanvas(Q, Q), qg = qc.getContext('2d', { willReadFrequently: true });
const bin = (r, g, b) => (clamp5((r - g) >> 4) << 7) | (clamp5((g - b) >> 4) << 2) | Math.min(3, (r * 3 + g * 5 + b * 2) / 640 | 0), clamp5 = v => v < -16 ? 0 : v > 15 ? 31 : v + 16;
function pixels(bmp) { qg.imageSmoothingQuality = 'high'; qg.drawImage(bmp, 0, 0, Q, Q); return qg.getImageData(0, 0, Q, Q).data; }
// the ball sits in the middle; `r` is its radius in these pixels
function teach(bmp, r) {
  const px = pixels(bmp), inn = new Float32Array(4096), out = new Float32Array(4096), shade = new Float32Array(4096); // shade: the same ball on its dark side
  for (let y = 0, j = 0; y < Q; y++) for (let x = 0; x < Q; x++, j += 4) { const d = Math.hypot(x - Q / 2, y - Q / 2) / r; if (d < .97) { const R = px[j], G = px[j + 1], B = px[j + 2]; inn[bin(R, G, B)]++; shade[bin(R * .74, G * .74, B * .74)] += .35; shade[bin(R * .55, G * .55, B * .55)] += .25; } else if (d > 1.35) out[bin(px[j], px[j + 1], px[j + 2])]++; }
  return { inn, out, shade };
}
function patch(bmp, r, like) {
  const px = pixels(bmp), m = new Float32Array(Q * Q), on = new Uint8Array(Q * Q), stack = [], found = [], full = Math.PI * r * r;
  for (let i = 0, j = 0; i < m.length; i++, j += 4) m[i] = like[bin(px[j], px[j + 1], px[j + 2])];
  for (let y = 1; y < Q - 1; y++) for (let x = 1; x < Q - 1; x++) { const i = y * Q + x; let s = 0; for (let a = -Q; a <= Q; a += Q) s += m[i + a - 1] + m[i + a] + m[i + a + 1]; on[i] = s > 4.5 ? 1 : 0; }
  for (let i = 0; i < on.length; i++) if (on[i] === 1) {
    let n = 0, sx = 0, sy = 0, x0 = Q, x1 = 0, y0 = Q, y1 = 0; stack.push(i); on[i] = 2;
    while (stack.length) { const k = stack.pop(), x = k % Q, y = k / Q | 0; n++; sx += x; sy += y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; for (const o of [1, -1, Q, -Q]) if (on[k + o] === 1) { on[k + o] = 2; stack.push(k + o); } }
    const w = x1 - x0 + 1, h = y1 - y0 + 1; if (n < full * .4 || n > full * 3.4 || Math.min(w, h) > r * 3.1 || Math.max(w, h) > r * 6 || n < w * h * .38) continue;
    found.push([n / full, sx / n / Q * N, sy / n / Q * N]);
  }
  return found;
}

/* The exact circle. Each guess is moved and resized until ball colours are just inside the line, other colours just
   outside, and the sharpest edge is on it. Also returns a small picture of the ball's face, used to measure its spin. */
const F = 208, fc = new OffscreenCanvas(F, F), fg = fc.getContext('2d', { willReadFrequently: true }), FACE = 40;
const RAY = Array.from({ length: 48 }, (_, i) => [Math.cos(i / 48 * Math.PI * 2), Math.sin(i / 48 * Math.PI * 2)]);
// hold: how far the size may leave the guess, as a share of it
function fit(bmp, guess, like, strict, rect, veil, hold) {
  fg.imageSmoothingQuality = 'high'; fg.drawImage(bmp, 0, 0, F, F); const px = fg.getImageData(0, 0, F, F).data, z = F / N, L = new Float32Array(F * F), T = new Float32Array(F * F), X0 = Math.max(1, rect[0] * z + 1), Y0 = Math.max(1, rect[1] * z + 1), X1 = Math.min(F - 2, rect[2] * z - 2), Y1 = Math.min(F - 2, rect[3] * z - 2), V = veil.map(b => b.map(v => v * z));
  const open = (x, y) => x >= X0 && y >= Y0 && x <= X1 && y <= Y1 && !V.some(b => x > b[0] && y > b[1] && x < b[2] && y < b[3]);
  const paint = table => { for (let i = 0, j = 0; i < T.length; i++, j += 4) T[i] = table[bin(px[j], px[j + 1], px[j + 2])]; for (let y = 1; y < F - 1; y++) for (let x = 1; x < F - 1; x++) { const i = y * F + x; L[i] = (T[i] * 2 + T[i - 1] + T[i + 1] + T[i - F] + T[i + F]) / 6; } };
  const at = (x, y) => x < 0 || y < 0 || x >= F || y >= F ? 0 : L[(y | 0) * F + (x | 0)];
  const rough = (x, y, r) => { let s = 0, n = 0; for (let k = 0; k < 48; k += 2) { const [a, b] = RAY[k], ox = x + a * r * 1.13, oy = y + b * r * 1.13; if (!open(ox, oy)) continue; n++; s += at(x + a * r * .88, y + b * r * .88) + .5 * at(x + a * r * .7, y + b * r * .7) - 1.1 * at(ox, oy) - .4 * at(Math.max(0, Math.min(F - 1, x + a * r * 1.3)), Math.max(0, Math.min(F - 1, y + b * r * 1.3))); } return n < 8 ? -9 : s / n / 1.5 - (n < 14 ? .1 : 0); };
  const c3 = (x, y) => { const a = x | 0, b = y | 0, u = x - a, v = y - b, i = (b * F + a) * 4, w = [(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v], o = [i, i + 4, i + F * 4, i + F * 4 + 4]; let R = 0, G = 0, B = 0; for (let q = 0; q < 4; q++) { R += px[o[q]] * w[q]; G += px[o[q] + 1] * w[q]; B += px[o[q] + 2] * w[q]; } return [R, G, B]; };
  const step = (x, y, r, k) => { const [a, b] = RAY[k], g = Math.max(1, r * .035), p = x + a * (r + g), q = y + b * (r + g); if (!open(p, q)) return -1; const A = c3(p, q), C = c3(x + a * (r - g), y + b * (r - g)); return Math.min(150, Math.abs(A[0] - C[0]) + Math.abs(A[1] - C[1]) + Math.abs(A[2] - C[2])) / 150; };
  const fine = (x, y, r) => { let e = 0, n = 0; for (let k = 0; k < 48; k++) { const v = step(x, y, r, k); if (v >= 0) { e += v; n++; } } return n < 12 ? -9 : (rough(x, y, r) * .95 + e / n * .6 + Math.log(r) * .12) * (.65 + .35 * n / 48); };
  // behind a caption too little of the ball is left for its usual colours: there, whatever differs from the ground around it counts too
  let plain = false; const ground = (x0, y0, r0) => { const O = new Float32Array(4096); let n = 0; for (let y = Math.max(0, y0 - r0 * 2.4 | 0); y < Math.min(F, y0 + r0 * 2.4); y++) for (let x = Math.max(0, x0 - r0 * 2.4 | 0); x < Math.min(F, x0 + r0 * 2.4); x++) { const d = Math.hypot(x - x0, y - y0) / r0; if (d < 1.5 || d > 2.4 || !open(x, y)) continue; const j = (y * F + x) * 4, k = bin(px[j], px[j + 1], px[j + 2]); n++; for (const [q, w] of NEAR) if (O[k + q] !== undefined) O[k + q] += w; } return n < 200 ? like : like.map((v, k) => Math.max(v, .85 / (1 + O[k] / n / .012))); };
  return guess.map(G => {
    const x0 = G[0] * z, y0 = G[1] * z, r0 = G[2] * z, wide = G[3] || 1, tight = wide < .5; if (r0 < 3) return null;
    if (like) { const hid = V.some(b => { const x = Math.max(b[0], Math.min(b[2], x0)), y = Math.max(b[1], Math.min(b[3], y0)); return Math.hypot(x - x0, y - y0) < r0 * 1.15; }); if (hid) { paint(ground(x0, y0, r0)); plain = false; } else if (!plain) { paint(like); plain = true; } }
    if (!like) { const I = new Float32Array(4096), O = new Float32Array(4096); let a = 0, b = 0; for (let y = Math.max(0, y0 - r0 * 2.2 | 0); y < Math.min(F, y0 + r0 * 2.2); y++) for (let x = Math.max(0, x0 - r0 * 2.2 | 0); x < Math.min(F, x0 + r0 * 2.2); x++) { if (!open(x, y)) continue; const d = Math.hypot(x - x0, y - y0) / r0, j = (y * F + x) * 4, k = bin(px[j], px[j + 1], px[j + 2]); if (d < .72) { a++; for (const [q, w] of NEAR) if (I[k + q] !== undefined) I[k + q] += w; } else if (d > 1.4 && d < 2.2) { b++; for (const [q, w] of NEAR) if (O[k + q] !== undefined) O[k + q] += w; } } paint(I.map((v, k) => (v / (a || 1)) / (v / (a || 1) + O[k] / (b || 1) * 1.6 + 2e-3))); }
    let top = [];
    for (let q = tight ? .88 : .62; q < (tight ? 1.14 : 1.65); q *= tight ? 1.03 : 1.075) if (!hold || Math.abs(q - 1) < .045) for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) { const x = x0 + i * .1 * r0 * wide, y = y0 + j * .1 * r0 * wide, r = r0 * q, v = rough(x, y, r) - .02 * (Math.abs(Math.log(q)) + Math.hypot(i, j) * .05); if (top.length < 5 || v > top[top.length - 1][3]) { top.push([x, y, r, v]); top.sort((a, b) => b[3] - a[3]); if (top.length > 5) top.pop(); } }
    let best = null;
    for (const c of top.slice(0, 3)) { let [x, y, r] = c, v = fine(x, y, r); for (let d = r * .07; d > .12; d *= .6) for (let turn = 0; turn < 4; turn++) { let moved = 0; for (const [a, b, q] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 0, -1], [-1, 0, -1], [0, 1, -1], [0, -1, -1]]) { if (hold && Math.abs((r + q * d) / r0 - 1) > hold) continue; const w = fine(x + a * d, y + b * d, r + q * d); if (w > v) { v = w; x += a * d; y += b * d; r += q * d; moved = 1; } } if (!moved) break; } if (!best || v > best[3]) best = [x, y, r, v]; }
    const [x, y, r, v] = best; let n = 0, inn = 0, all = 0; const face = new Uint8Array(FACE * FACE * 3), rim = [];
    for (let j = 0; j < FACE; j++) for (let i = 0; i < FACE; i++) { const a = (i + .5) / FACE * 2 - 1, b = (j + .5) / FACE * 2 - 1; if (a * a + b * b > .96) continue; const X = x + a * r, Y = y + b * r; all++; if (!open(X, Y)) continue; const c = c3(X, Y), k = (j * FACE + i) * 3; face[k] = Math.max(1, c[0]); face[k + 1] = c[1]; face[k + 2] = c[2]; n++; inn += strict ? strict[bin(c[0], c[1], c[2])] : at(X, Y); }
    for (let k = 0; k < 48; k += 4) { let e = 0, m = 0; for (let q = 0; q < 4; q++) { const w = step(x, y, r, k + q); if (w >= 0) { e += w; m++; } } rim.push(m ? e / m : -1); }
    const air = [0, 0, 0]; let an = 0; for (let k = 0; k < 48; k++) { const X = x + RAY[k][0] * r * 1.4, Y = y + RAY[k][1] * r * 1.4; if (open(X, Y)) { const c = c3(X, Y); air[0] += c[0]; air[1] += c[1]; air[2] += c[2]; an++; } }
    return { x: x / z, y: y / z, r: r / z, v, own: n ? inn / n : 0, seen: n / all, face, rim, air: an ? air.map(v => v / an) : null };
  });
}
const NEAR = [[0, 1], [1, .3], [-1, .3], [4, .4], [-4, .4], [128, .4], [-128, .4]];

onmessage = async e => {
  const { id, bmp, round, learn, like, strict, r, guess, rect, veil, hold } = e.data;
  try {
    if (guess) { const f = fit(bmp, guess, like, strict, rect, veil, hold); bmp.close(); postMessage({ id, fits: f }); return; }
    if (learn) { const t = teach(bmp, r * Q / N); bmp.close(); postMessage({ id, ...t }); return; }
    if (like) { const f = patch(bmp, r * Q / N, like); bmp.close(); postMessage({ id, found: f }); return; }
    if (round) { const c = circle(bmp); bmp.close(); postMessage({ id, circle: c }); return; }
    await ready;
    g.drawImage(bmp, 0, 0, N, N); bmp.close();
    const px = g.getImageData(0, 0, N, N).data, n = N * N, x = new Float32Array(3 * n); let lum = 0;
    for (let i = 0, j = 0; i < n; i++, j += 4) { x[i] = px[j + 2]; x[i + n] = px[j + 1]; x[i + 2 * n] = px[j]; lum += px[j] * .3 + px[j + 1] * .59 + px[j + 2] * .11; }
    const out = await net.run({ [net.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, N, N]) }), o = out[net.outputNames[0]].data, w = o.length / grid.length;
    let hits = [];
    for (let i = 0; i < grid.length; i++) {
      const k = i * w, p = o[k + 4] * o[k + 5 + BALL]; if (p < .05) continue; const [gx, gy, s] = grid[i];
      hits.push([p, (o[k] + gx) * s, (o[k + 1] + gy) * s, Math.exp(o[k + 2]) * s, Math.exp(o[k + 3]) * s]);
    }
    hits.sort((a, b) => b[0] - a[0]); const keep = [];
    for (const h of hits) if (keep.length < 6 && !keep.some(q => Math.hypot(q[1] - h[1], q[2] - h[2]) < Math.max(q[3], h[3]) * .6)) keep.push(h);
    postMessage({ id, hits: keep, lum: lum / n });
  } catch (err) { postMessage({ id, hits: [], lum: 110, error: String(err && err.message || err) }); }
};
