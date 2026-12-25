// Reads an uploaded video, finds the ball in every frame and works out where the touches are.
const MB = window.Mediabunny, NET = 416;

/* ---------- detector pool ---------- */
const Detector = (() => {
  let pool = null, wait = new Map(), id = 0;
  function start() {
    if (pool) return pool;
    const cores = navigator.hardwareConcurrency || 4, n = clamp(cores >> 1, 1, 4), all = [];
    for (let i = 0; i < n; i++) {
      const w = new Worker('detect.worker.js'), o = { w, busy: 0 };
      o.ready = new Promise((ok, no) => { w.addEventListener('message', e => { if (e.data.ready) ok(); if (e.data.failed) no(new Error(e.data.failed)); }); w.onerror = e => no(new Error(e.message || 'worker')); });
      w.addEventListener('message', e => { const f = wait.get(e.data.id); if (f) { wait.delete(e.data.id); o.busy--; f(e.data); } });
      all.push(o);
    }
    pool = Promise.all(all.map(o => o.ready)).then(() => all); pool.catch(() => { all.forEach(o => o.w.terminate()); pool = null; }); return pool;
  }
  async function find(bmp, job = {}) {
    const all = await start(), o = all.reduce((a, b) => b.busy < a.busy ? b : a); o.busy++;
    return new Promise(ok => { const k = ++id; wait.set(k, ok); o.w.postMessage({ id: k, bmp, ...job }, [bmp]); });
  }
  return { start, find, size: async () => (await start()).length };
})();

/* ---------- opening a file ---------- */
class ClipError extends Error {}
async function openClip(file, name) {
  if (!window.VideoDecoder || !window.VideoEncoder) throw new ClipError('This browser can’t edit video. Update it, or open the site in a recent Chrome, Edge or Safari.');
  const input = new MB.Input({ source: new MB.BlobSource(file), formats: MB.ALL_FORMATS }); let v;
  try { v = await input.getPrimaryVideoTrack(); } catch (e) { throw new ClipError('That file isn’t a video this site can read. Try an MP4, MOV or WebM.'); }
  if (!v) throw new ClipError('There is no picture in that file. Try an MP4, MOV or WebM video.');
  if (!await v.canDecode()) throw new ClipError('This browser can’t open that video’s format (' + (await v.getCodec() || 'unknown') + '). On iPhone, set Camera > Formats to Most Compatible, or convert the clip to H.264 MP4.');
  const au = await input.getPrimaryAudioTrack().catch(() => null), W = await v.getDisplayWidth(), H = await v.getDisplayHeight(), end = await v.computeDuration();
  return { file, name, input, video: v, audio: au && await au.canDecode() ? au : null, W, H, dur: end, from: 0, to: end };
}

/* ---------- tracking ---------- */
function toBitmap(sample, box) {
  const c = new OffscreenCanvas(NET, NET), g = c.getContext('2d'), k = NET / box.s;
  g.fillStyle = 'rgb(114,114,114)'; g.fillRect(0, 0, NET, NET); g.imageSmoothingQuality = 'high';
  sample.draw(g, -box.x * k, -box.y * k, sample.displayWidth * k, sample.displayHeight * k); return c.transferToImageBitmap();
}
// square windows that cover the whole picture, overlapping
function tiles(W, H) {
  const s = Math.min(W, H), L = Math.max(W, H), n = Math.max(1, Math.ceil((L / s - 1) / .85) + 1), out = [];
  for (let i = 0; i < n; i++) { const o = n > 1 ? (L - s) * i / (n - 1) : 0; out.push(W >= H ? { x: o, y: 0, s } : { x: 0, y: o, s }); }
  return out;
}
const place = (box, hits) => hits.map(h => { const k = box.s / NET; return { p: h[0], x: box.x + h[1] * k, y: box.y + h[2] * k, r: Math.max(h[3], h[4]) * k / 2, asp: h[3] / h[4] }; });

// the most believable single path through all candidates: strong finds, steady size, no jumps, and it has to move
function link(frames, W, H, loose) {
  // a round thing that stays in one spot (a spare ball, a sign) counts for less than one that travels
  const seen = frames.filter(f => f.c.length), some = seen.filter((f, i) => i % Math.ceil(seen.length / 60) === 0);
  for (const f of frames) for (const c of f.c) { let n = 0; for (const q of some) if (q.c.some(o => Math.hypot(o.x - c.x, o.y - c.y) < c.r * .3 && o.r > c.r * .7 && o.r < c.r * 1.4)) n++; const still = n / Math.max(8, some.length); c.w = c.p * (still > .3 ? clamp(1 - (still - .3) * 3, .12, 1) : 1); }
  const first = chain(frames, W, H, null), big = first.filter(c => c && c.p > .4); if (big.length < 6) return first;
  // the usual size of the ball around each moment, so that a shoe or a sock can't take its place. Filmed from above, the
  // ball's size changes a lot, so the limits are as wide as the sizes seen
  const size = frames.map((f, i) => { let l = []; for (let w = 45; l.length < 5 && w < 1e4; w *= 2) l = first.slice(Math.max(0, i - w), i + w).filter(c => c && c.p > .4); l.sort((a, b) => a.r - b.r); const q = k => l[Math.min(l.length - 1, l.length * k | 0)].r; return loose ? [q(.5) * .4, q(.5) * 2.6] : [Math.min(q(.5) * .62, q(.1) * .75), Math.max(q(.5) * 1.6, q(.9) * 1.4)]; });
  return chain(frames, W, H, size);
}
function chain(frames, W, H, size) {
  const S = Math.min(W, H), nodes = []; frames.forEach((f, i) => f.c.forEach(c => { if (c.r > S * .006 && c.r < S * .3 && c.asp > .5 && c.asp < 2 && (!size || (c.r > size[i][0] && c.r < size[i][1]))) nodes.push({ ...c, i, t: f.t, best: c.w, from: -1 }); }));
  let lo = 0, top = -1;
  nodes.forEach((n, b) => {
    while (nodes[lo].i < n.i - 24) lo++;
    for (let a = lo; a < b; a++) {
      const m = nodes[a]; if (m.i === n.i) break; const dt = Math.max(.016, n.t - m.t), d = Math.hypot(n.x - m.x, n.y - m.y), r = (n.r + m.r) / 2, speed = d / r / dt, gap = n.i - m.i;
      let s = m.best + n.w - Math.min(.5, (gap - 1) * .03) - Math.abs(Math.log(n.r / m.r)) * .8 - Math.max(0, speed - 26) * .025 + Math.min(.22, d / r * .3 / gap);
      if (s > n.best) { n.best = s; n.from = a; }
    }
    if (top < 0 || n.best > nodes[top].best) top = b;
  });
  const path = new Array(frames.length).fill(null); for (let k = top; k >= 0; k = nodes[k].from) path[nodes[k].i] = nodes[k]; return path;
}

// Captions and stickers stay put while the camera moves. They are noted, so that the new ball can pass behind them.
class Veil {
  constructor(W, H) { const k = 320 / Math.max(W, H); this.w = Math.round(W * k); this.h = Math.round(H * k); this.k = this.w / W; this.g = new OffscreenCanvas(this.w, this.h).getContext('2d', { willReadFrequently: true }); this.n = 0; this.runs = []; this.held = 0; }
  // returns how much the picture changed since the last one
  look(s) {
    this.g.drawImage(s.toCanvasImageSource(), 0, 0, this.w, this.h); const d = this.g.getImageData(0, 0, this.w, this.h).data, n = this.w * this.h, v = new Uint8Array(n); let e = 0; for (let i = 0, j = 0; i < n; i++, j += 4) v[i] = d[j] * .3 + d[j + 1] * .59 + d[j + 2] * .11;
    if (this.was) for (let i = 0; i < n; i++) e += Math.abs(v[i] - this.was[i]); this.was = v; return this.n ? e / n : 99;
  }
  keep() { const v = this.was, i = this.n++; if (!i) { this.ref = v.slice(); this.at = new Int32Array(v.length); return; } for (let p = 0; p < v.length; p++) if (Math.abs(v[p] - this.ref[p]) > 9) this.stop(p, i, v[p]); }
  stop(p, i, v) { const a = this.at[p]; if (i - a >= 20) { this.runs.push([p, a, i - 1, this.ref[p]]); this.held += i - a; } this.at[p] = i; this.ref[p] = v; }
  list() {
    const { w, h, n } = this, N = w * h; if (n < 20) return []; for (let p = 0; p < N; p++) this.stop(p, n, 0); if (this.held > N * n * .3) return []; const out = [];
    for (let k = 6; k < n; k += 10) {
      const A = new Int32Array(N).fill(-1), B = new Int32Array(N), m = new Uint8Array(N), val = new Int16Array(N).fill(-1); for (const [p, a, b, v] of this.runs) if (a <= k && b >= k) { m[p] = 1; A[p] = a; B[p] = b; val[p] = v; }
      const grow = (q, on) => { const o = new Uint8Array(N); for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) { let hit = on ? 0 : 1; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const v = q[(y + b) * w + x + a]; if (on) hit |= v; else hit &= v; } o[y * w + x] = hit; } return o; }, c = grow(grow(m, 1), 0), seen = new Uint8Array(N);
      for (let i = 0; i < N; i++) if (c[i] && !seen[i]) {
        const st = [i], px = []; seen[i] = 1; let x0 = w, x1 = 0, y0 = h, y1 = 0; while (st.length) { const q = st.pop(), x = q % w, y = q / w | 0; px.push(q); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); for (const o of [q - 1, q + 1, q - w, q + w]) if (c[o] && !seen[o]) { seen[o] = 1; st.push(o); } }
        if (px.length < N * .002 || px.length > N * .14 || x0 < 4 || y0 < 4 || x1 > w - 5 || y1 > h - 5 || Math.min(x1 - x0, y1 - y0) < 7) continue;
        // lettering: sharp steps between still points. Smooth grass or sky can look still too, but has none
        let steps = 0; for (const q of px) if (val[q] >= 0 && ((val[q + 1] >= 0 && Math.abs(val[q] - val[q + 1]) > 70) || (val[q + w] >= 0 && Math.abs(val[q] - val[q + w]) > 70))) steps++; if (steps < px.length * .06) continue;
        const L = px.map(q => A[q]).filter(v => v >= 0).sort((a, b) => a - b), R = px.filter(q => A[q] >= 0).map(q => B[q]).sort((a, b) => a - b), a = L[L.length >> 1], b = R[R.length >> 1];
        if (out.some(o => Math.abs(o.a - a) < 5 && Math.abs(o.b - b) < 5 && Math.abs(o.x0 - x0) < 8 && Math.abs(o.y0 - y0) < 8)) continue; out.push({ a, b, x0, x1, y0, y1, px });
      }
    }
    return out.map(o => { const bw = o.x1 - o.x0 + 1, bh = o.y1 - o.y0 + 1, c = document.createElement('canvas'); c.width = bw; c.height = bh; const g = c.getContext('2d'), im = g.createImageData(bw, bh); for (const q of o.px) im.data[((q / w | 0) - o.y0) * bw * 4 + (q % w - o.x0) * 4 + 3] = 255; g.putImageData(im, 0, 0); return { a: o.a, b: o.b, x: o.x0 / this.k, y: o.y0 / this.k, w: bw / this.k, h: bh / this.k, mask: c }; });
  }
}

// The exact outline of a caption, dot by dot, in the frames where the ball comes near it: caption dots keep their colour for
// a while, everything around them moves. Returns, per frame, the pieces to lay over the new ball.
async function outline(labels, path, frames, sink, alive) {
  const n = frames.length, caps = {}, boxes = []; let N = 0;
  for (const l of labels) { let b = [l.x - 6, l.y - 6, l.x + l.w + 6, l.y + l.h + 6], q; while ((q = boxes.findIndex(o => o[0] < b[2] && o[2] > b[0] && o[1] < b[3] && o[3] > b[1])) >= 0) { const o = boxes.splice(q, 1)[0]; b = [Math.min(b[0], o[0]), Math.min(b[1], o[1]), Math.max(b[2], o[2]), Math.max(b[3], o[3])]; } boxes.push(b); }
  for (const b of boxes) {
    const x = Math.floor(b[0]), y = Math.floor(b[1]), w = Math.ceil(b[2]) - x, h = Math.ceil(b[3]) - y, k = Math.min(1, Math.sqrt(180000 / (w * h))), W = Math.round(w * k), H = Math.round(h * k), M = W * H, near = [], need = new Uint8Array(n);
    for (let i = 0; i < n; i++) { const p = path[i]; if (!p) continue; const a = clamp(p.x, x, x + w), c = clamp(p.y, y, y + h); if (Math.hypot(a - p.x, c - p.y) < p.r * 1.35) { near[i] = 1; for (let j = Math.max(0, i - 22); j <= Math.min(n - 1, i + 22); j++) need[j] = 1; } }
    const list = []; need.forEach((v, i) => v && list.push(i)); if (!list.length || (N += list.length * M) > 9e7) continue;
    const g = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true }), still = {}, ref = new Uint8ClampedArray(M * 3), at = new Int32Array(M); let prev = -9, q = 0; for (const i of list) if (near[i]) still[i] = new Uint8Array(M);
    const stop = (p, i) => { if (i - at[p] >= 18) for (let j = at[p]; j < i; j++) if (still[j]) still[j][p] = 1; };
    for await (const s of sink.samplesAtTimestamps(list.map(i => frames[i].t + 1e-4))) {
      const i = list[q++]; if (!s) continue; if (!alive()) { s.close(); return caps; } g.setTransform(k, 0, 0, k, -x * k, -y * k); s.draw(g, 0, 0); s.close(); const d = g.getImageData(0, 0, W, H).data, cut = i !== prev + 1;
      for (let p = 0, a = 0, c = 0; p < M; p++, a += 3, c += 4) { if (!cut && Math.abs(d[c] - ref[a]) < 26 && Math.abs(d[c + 1] - ref[a + 1]) < 26 && Math.abs(d[c + 2] - ref[a + 2]) < 26) continue; if (prev >= 0) stop(p, prev + 1); at[p] = i; ref[a] = d[c]; ref[a + 1] = d[c + 1]; ref[a + 2] = d[c + 2]; }
      prev = i;
    }
    for (let p = 0; p < M; p++) stop(p, prev + 1);
    // only what lies in a caption found before, without specks and pinholes
    const pass = (m, all) => { const o = new Uint8Array(M); for (let v = 1; v < H - 1; v++) for (let u = 1; u < W - 1; u++) { const p = v * W + u, c = m[p] + m[p - 1] + m[p + 1] + m[p - W] + m[p + W] + m[p - W - 1] + m[p - W + 1] + m[p + W - 1] + m[p + W + 1]; o[p] = all ? c === 9 : c > 0; } return o; }; let was = null, piece = null;
    for (const key in still) {
      const i = +key; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); for (const l of labels) if (i >= l.a - 12 && i <= l.b + 12) for (const [a, c] of [[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]]) g.drawImage(l.mask, (l.x - x + a) * k, (l.y - y + c) * k, l.w * k, l.h * k);
      const lim = g.getImageData(0, 0, W, H).data, m = still[i]; for (let p = 0; p < M; p++) if (!lim[p * 4 + 3]) m[p] = 0; const o = pass(pass(pass(pass(m, 0), 1), 1), 0); let diff = 0, sum = 0; for (let p = 0; p < M; p++) { sum += o[p]; if (was) diff += o[p] !== was[p]; } if (!sum) continue;
      if (!was || diff) { const c = document.createElement('canvas'); c.width = W; c.height = H; const e = c.getContext('2d'), im = e.createImageData(W, H); for (let p = 0; p < M; p++) if (o[p]) im.data[p * 4 + 3] = 255; e.putImageData(im, 0, 0); piece = { x, y, w, h, mask: c }; was = o; } (caps[i] = caps[i] || []).push(piece);
    }
  }
  return caps;
}

// Where frame i should be, judged from its neighbours alone. In the air a ball follows a smooth curve, but at a touch it
// turns sharply, so curves before, after and around the frame are tried and the best-behaved one counts.
function carry(P, T, i, reach = 6) {
  let best = null; const n = P.length;
  for (const [a, b] of [[-reach, reach], [-reach, 1], [-1, reach], [-reach, 3], [-3, reach]]) {
    const L = []; for (let j = Math.max(0, i + a); j <= Math.min(n - 1, i + b); j++) if (j !== i && P[j]) L.push(j); if (L.length < 5 || !(L[0] < i || L[L.length - 1] > i)) continue; const t0 = T[i], h = (T[L[L.length - 1]] - T[L[0]]) / 2 || 1, r0 = P[L[L.length >> 1]].r;
    let w = L.map(j => P[j].w ?? 1), C = null, e = [];
    for (let turn = 0; turn < 5; turn++) { C = ['x', 'y', 'r'].map(k => quad(L.map(j => (T[j] - t0) / h), L.map(j => k === 'r' ? Math.log(P[j].r) * r0 : P[j][k]), w)); if (C.some(c => !c)) break; e = L.map(j => { const u = (T[j] - t0) / h, f = c => c[0] + c[1] * u + c[2] * u * u; return Math.hypot(f(C[0]) - P[j].x, f(C[1]) - P[j].y, f(C[2]) - Math.log(P[j].r) * r0) / r0; }); w = L.map((j, q) => (P[j].w ?? 1) / (1 + (e[q] / .08) ** 2)); }
    if (!C || C.some(c => !c)) continue; const s = e.slice().sort((a, b) => a - b), side = L[0] < i && L[L.length - 1] > i ? 0 : .05, cost = s[s.length * .7 | 0] + side + .15 / L.length; if (!best || cost < best.cost) best = { x: C[0][0], y: C[1][0], r: Math.exp(C[2][0] / r0), cost, err: s[s.length * .7 | 0] };
  }
  return best;
}
// weighted least squares for a + bu + cu²
function quad(u, v, w) {
  const S = [0, 0, 0, 0, 0], Q = [0, 0, 0]; u.forEach((x, i) => { let p = w[i]; for (let k = 0; k < 5; k++) { S[k] += p; if (k < 3) Q[k] += p * v[i]; p *= x; } }); S[2] += 1e-9; S[4] += 1e-6;
  const [a, b, c, d, e] = S, D = a * (c * e - d * d) - b * (b * e - c * d) + c * (b * d - c * c); if (Math.abs(D) < 1e-12) return null; const [p, q, r] = Q;
  return [(p * (c * e - d * d) - b * (q * e - d * r) + c * (q * d - c * r)) / D, (a * (q * e - d * r) - p * (b * e - c * d) + c * (b * r - q * c)) / D, (a * (c * r - q * d) - b * (b * r - q * c) + p * (b * d - c * c)) / D];
}
const soft = a => { const b = new Float64Array(4096); for (let i = 0; i < 4096; i++) if (a[i]) for (const [d, w] of [[0, 1], [1, .3], [-1, .3], [4, .4], [-4, .4], [128, .4], [-128, .4]]) if (b[i + d] !== undefined) b[i + d] += a[i] * w; const s = b.reduce((x, y) => x + y, 0) || 1; return b.map(v => v / s); };

async function trackClip(clip, onStep, alive, film) {
  onStep(0, 'Loading the ball detector'); const workers = await Detector.size(); if (!alive()) return null;
  const sink = new MB.VideoSampleSink(clip.video), T = tiles(clip.W, clip.H), span = clip.to - clip.from, frames = [], jobs = new Set(); let last = -1, lum = 0, ln = 0, errs = 0, group = 0; const between = [], veil = new Veil(clip.W, clip.H);
  const thumbs = document.createElement('canvas'), TN = 24; thumbs.height = 96; const tw = Math.round(96 * clamp(clip.W / clip.H, .5, 1.8)); thumbs.width = tw * TN; const tg = thumbs.getContext('2d'); let th = 0;
  const push = p => { jobs.add(p); p.finally(() => jobs.delete(p)); };
  const room = async () => { while (jobs.size >= workers * 2) await Promise.race(jobs); };
  const scan = async (f, s, boxes) => { for (const b of boxes) { await room(); push(Detector.find(toBitmap(s, b)).then(r => { if (r.error) errs++; f.c.push(...place(b, r.hits)); lum += r.lum; ln++; })); } };
  for await (const s of sink.samples(clip.from, clip.to)) {
    if (!alive()) { s.close(); return null; }
    const skip = s.timestamp - last < 1 / 32;
    // clips often repeat pictures: note which ones, so that the new ball stands still when the picture does
    if (veil.look(s) > .09) group++;
    if (skip) { between.push({ t: s.timestamp, g: group, i: frames.length - 1 }); s.close(); continue; } last = s.timestamp;
    const f = { t: s.timestamp, c: [], g: group }; frames.push(f); veil.keep();
    while (th < TN && s.timestamp >= clip.from + span * th / TN - .001) { const k = Math.max(tw / s.displayWidth, 96 / s.displayHeight), w = s.displayWidth * k, h = s.displayHeight * k; tg.save(); tg.beginPath(); tg.rect(th * tw, 0, tw, 96); tg.clip(); s.draw(tg, th * tw + (tw - w) / 2, (96 - h) / 2, w, h); tg.restore(); th++; film.drawImage(thumbs, 0, 0, film.canvas.width, film.canvas.height); }
    // the whole picture on every third frame; the frames between are searched close to the ball afterwards
    if ((frames.length - 1) % 3 === 0) await scan(f, s, T);
    s.close(); onStep(.03 + .47 * (last - clip.from) / span, 'Finding the ball', f);
  }
  await Promise.all(jobs); if (errs && errs === ln) throw new Error('detector');
  const tidy = () => { for (const f of frames) f.c = f.c.filter((c, i) => !f.c.some((q, j) => j !== i && (q.p > c.p || (q.p === c.p && j < i)) && Math.hypot(q.x - c.x, q.y - c.y) < Math.max(q.r, c.r))); };
  const S = Math.min(clip.W, clip.H), good = (p, i) => p[i] && p[i].p >= .3; let path = null;
  // close-up searches where the ball should be, given the good finds on either side; the whole picture where nothing is near
  // up or down speed just before or after a frame. Between falling and rising there is a touch, so the ball makes a V there
  const speed = (i, d) => { for (let q = 1; q < 4; q++) { const m = path[i + d * q]; if (m && m.p >= .3) return (m.y - path[i].y) / (m.t - path[i].t); } return 0; };
  const plan = (reach, wide, zooms) => {
    const out = []; for (let i = 0; i < path.length; i++) if (!good(path, i)) {
      let a = i - 1, b = i + 1; while (a >= 0 && !good(path, a)) a--; while (b < path.length && !good(path, b)) b++;
      const A = path[a], B = path[b], near = Math.min(A ? i - a : 99, B ? b - i : 99); if (near > reach) { if (wide && !frames[i].full && i % 2 === 0) out.push({ i, boxes: T }); continue; }
      const k = A && B ? (i - a) / (b - a) : A ? 0 : 1, P = A || B, Q = B || A, cx = mix(P.x, Q.x, k), r = mix(P.r, Q.r, k), va = A && speed(a, -1), vb = B && speed(b, 1); let cy = mix(P.y, Q.y, k); if (va > 0 && vb < 0) cy = Math.max(cy, Math.min(A.y + va * (frames[i].t - A.t), B.y - vb * (B.t - frames[i].t))); out.push({ i, around: { s: r * 8, x: cx - r * 4, y: cy - r * 4 }, boxes: zooms.map(z => { const s = Math.min(Math.max(r * z, 90), S); return { s, x: clamp(cx - s / 2, 0, clip.W - s), y: clamp(cy - s / 2, 0, clip.H - s) }; }) });
    } return out;
  };
  const again = async (list, from, to, text) => {
    let n = 0; if (list.length) for await (const s of sink.samplesAtTimestamps(list.map(a => frames[a.i].t + 1e-4))) { const q = list[n++]; if (!s) continue; if (!alive()) { s.close(); return false; } await scan(frames[q.i], s, q.boxes); s.close(); onStep(mix(from, to, n / list.length), text, frames[q.i]); }
    await Promise.all(jobs); tidy(); path = link(frames, clip.W, clip.H); return alive();
  };
  tidy(); path = link(frames, clip.W, clip.H);
  if (!await again(plan(9, true, [8]), .5, .74, 'Following the ball')) return null;
  if (!await again(plan(14, false, [10.5]), .74, .78, 'Following the ball')) return null;
  const labels = veil.list();
  const run = async (list, job, take, from, to, text) => { let n = 0; if (list.length) for await (const s of sink.samplesAtTimestamps(list.map(q => frames[q.i].t + 1e-4))) { const q = list[n++]; if (!s) continue; if (!alive()) { s.close(); return false; } await room(); push(Detector.find(toBitmap(s, q.box), job(q)).then(a => { if (a.error) console.warn(a.error); else take(q, a); })); s.close(); if (text) onStep(mix(from, to, n / list.length), text, frames[q.i]); } await Promise.all(jobs); return alive(); };
  const square = (x, y, r, m) => ({ s: r * m * 2, x: x - r * m, y: y - r * m });
  const FIT = 2.8, cover = (i, box) => { const k = NET / box.s; return { rect: [-box.x * k, -box.y * k, (clip.W - box.x) * k, (clip.H - box.y) * k], veil: labels.filter(l => i >= l.a && i <= l.b).map(l => [(l.x - box.x) * k, (l.y - box.y) * k, (l.x + l.w - box.x) * k, (l.y + l.h - box.y) * k]) }; };
  // the colours of this ball against what is around it, from the surest finds. Odd ones out (a shadow, a shoe) are dropped
  let like = null, edge = null; const known = path.map((c, i) => ({ c, i })).filter(q => q.c && q.c.p > .25), LOOK_R = 7, pr = NET / LOOK_R / 2;
  if (known.length > 9) {
    const some = known.filter((q, k) => k % Math.ceil(known.length / 30) === 0).map(q => ({ i: q.i, p: q.c.p, box: square(q.c.x, q.c.y, q.c.r, FIT) })), got = [];
    // first the exact circle, so that the shaded edge of the ball is learnt too
    if (!await run(some, q => ({ guess: [[NET / 2, NET / 2, NET / FIT / 2]], like: null, ...cover(q.i, q.box) }), (q, a) => { const z = a.fits[0], k = q.box.s / NET; q.box = z && z.v > .5 ? square(q.box.x + z.x * k, q.box.y + z.y * k, z.r * k, LOOK_R) : square(q.box.x + q.box.s / 2, q.box.y + q.box.s / 2, q.box.s / FIT / 2, LOOK_R); }, 0, 0)) return null;
    if (!await run(some, () => ({ learn: 1, r: pr }), (q, a) => { if (a.inn) got.push({ inn: soft(a.inn), out: soft(a.out), shade: soft(a.shade), p: q.p }); }, 0, 0)) return null;
    // keep the largest group of finds that look like each other
    const same = (a, b) => { let s = 0; for (let i = 0; i < 4096; i++) s += Math.min(a[i], b[i]); return s; }; let best = null; for (const a of got) { const set = got.filter(b => same(a.inn, b.inn) > .45), v = set.length; if (!best || v > best.v) best = { v, set }; }
    const sum = k => { const t = new Float64Array(4096); best.set.forEach(q => q[k].forEach((v, i) => t[i] += v / best.set.length)); return t; }, I = sum('inn'), O = sum('out'), D = sum('shade'), table = Float32Array.from(I, (v, i) => (v + 1.5e-5) / (v + O[i] * 6 + 3e-5)), mild = Float32Array.from(I, (v, i) => { v += D[i] * .4; return (v + 1.5e-5) / (v + O[i] * 1.5 + 3e-5); }), part = a => { let n = 0; a.forEach((v, i) => { if (table[i] > .5) n += v; }); return n; };
    const own = part(I), spill = part(O); trackClip.colour = [own, spill, best.v, got.length]; if (own > .55 && spill < .05) { like = table; edge = mild; } // only when the colour really sets the ball apart
  }
  // the exact circle in every frame
  const fitJob = q => ({ guess: [[NET / 2, NET / 2, NET / FIT / 2, q.wide]], like: edge, strict: like, ...cover(q.i, q.box) });
  const fitTake = (q, a) => { const z = a.fits[0]; if (!z) return; const k = q.box.s / NET, c = { x: q.box.x + z.x * k, y: q.box.y + z.y * k, r: z.r * k, asp: 1, v: z.v, own: z.own, seen: z.seen, face: z.face, rim: z.rim, air: z.air }; c.p = clamp((z.v - .3) / 1.25, 0, 1) ** .8 * .95 + (q.p || 0) * .3; if (like) c.p *= clamp((z.own - .2) / .35, 0, 1); if (z.seen < .3) c.p *= .5; if (c.p > .12) frames[q.i].fit.push(c); };
  const list = []; frames.forEach((f, i) => { f.fit = []; const l = f.c.filter(c => c.p > .07).sort((a, b) => b.p - a.p).slice(0, 3); for (const c of l) list.push({ i, p: c.p, box: square(c.x, c.y, c.r, FIT) }); });
  if (!await run(list, fitJob, fitTake, .78, .92, 'Fitting the ball exactly')) return null;
  const relink = () => { for (const f of frames) f.c = f.fit; tidy(); path = link(frames, clip.W, clip.H, !!like); }; relink();
  // frames still missing: carry the ball's movement on from the good frames next to them, a few frames at a time
  for (let turn = 0; turn < 4; turn++) {
    const l = []; for (let i = 0; i < frames.length; i++) if (!good(path, i) && (frames[i].tried || 0) < 2) {
      let a = i - 1, b = i + 1; while (a >= 0 && !good(path, a)) a--; while (b < frames.length && !good(path, b)) b++; const da = a >= 0 ? i - a : 99, db = b < frames.length ? b - i : 99; if (Math.min(da, db) > 3) continue;
      const on = (n, d) => { const A = path[n], B = path[n - d], T = frames[i].t - frames[n].t; if (!B || B.p < .3) return A; const D = frames[n].t - frames[n - d].t, g = Math.exp(clamp(Math.log(A.r / B.r) / D * T, -.5, .5)); return { x: A.x + (A.x - B.x) / D * T, y: A.y + (A.y - B.y) / D * T, r: A.r * g }; };
      const P = da <= db ? on(a, 1) : on(b, -1), G = [P]; if (da < 9 && db < 9 && da + db > 2) { const k = da / (da + db), A = path[a], B = path[b]; G.push({ x: mix(A.x, B.x, k), y: mix(A.y, B.y, k), r: mix(A.r, B.r, k) }); }
      frames[i].tried = (frames[i].tried || 0) + 1; for (const q of G) if (q.x > -q.r && q.y > -q.r && q.x < clip.W + q.r && q.y < clip.H + q.r) l.push({ i, wide: 1.4, box: square(q.x, q.y, q.r, FIT) });
    }
    if (!l.length) break; if (!await run(l, fitJob, fitTake, .92, .95, 'Checking the hard frames')) return null; relink();
  }
  // a ball smeared into a streak has no round edge, but it keeps its colour
  if (like) {
    const l = plan(8, false, [8]).filter(q => q.around).map(q => ({ i: q.i, box: square(q.around.x + q.around.s / 2, q.around.y + q.around.s / 2, q.around.s / 8, LOOK_R) }));
    if (!await run(l, () => ({ like, r: pr }), (q, a) => { const k = q.box.s / NET; for (const h of a.found || []) frames[q.i].fit.push({ p: .5 - Math.min(.15, Math.abs(Math.log(h[0])) * .12), x: q.box.x + h[1] * k, y: q.box.y + h[2] * k, r: q.box.s / LOOK_R / 2, asp: 1, soft: 1 }); }, .95, .97, 'Looking for the blurred ball')) return null; relink();
  }
  // still missing: look for a circle of the right size where the ball should be
  const sized = path.filter(c => c && c.p > .4).length > 5; const left = sized ? plan(12, false, [8]) : []; let n = 0;
  if (left.length) for await (const s of sink.samplesAtTimestamps(left.map(a => frames[a.i].t + 1e-4))) {
    const q = left[n++]; if (!s) continue; if (!alive()) { s.close(); return null; } await room();
    push(Detector.find(toBitmap(s, q.around), { round: 1 }).then(r => { const c = r.circle; if (c && c[0] > 4.3) { const k = q.around.s / NET, f = frames[q.i]; f.fit.push({ p: clamp(.3 + (c[0] - 4.3) * .3, .3, .8), x: q.around.x + c[1] * k, y: q.around.y + c[2] * k, r: q.around.s / 8 * c[3], asp: 1, soft: 1 }); } })); s.close(); onStep(mix(.97, .985, n / left.length), 'Checking the hard frames', frames[q.i]);
  }
  await Promise.all(jobs); relink();
  // every frame against its neighbours: where a caption or the edge of the picture misled the fit, try again from the expected place
  const T0 = frames.map(f => f.t), trust = c => c && { x: c.x, y: c.y, r: c.r, w: c.soft ? .15 : clamp((c.seen ?? 1) * 1.4 - .3, .05, 1) * clamp((c.v ?? 1) - .5, .1, 1) };
  for (let turn = 0; turn < 3; turn++) {
    const P = path.map(trust), l = []; for (let i = 0; i < frames.length; i++) { const e = carry(P, T0, i); if (!e || e.err > .2) continue; const c = path[i], off = c ? Math.hypot(c.x - e.x, c.y - e.y) / e.r + Math.abs(Math.log(c.r / e.r)) : 9; if (off > (c && c.soft ? .1 : .16) && e.x > -e.r && e.y > -e.r && e.x < clip.W + e.r && e.y < clip.H + e.r) l.push({ i, e, off, wide: .35, box: square(e.x, e.y, e.r, FIT) }); }
    if (!l.length) break; const got = new Map();
    if (!await run(l, fitJob, (q, a) => { const z = a.fits[0]; if (!z) return; const k = q.box.s / NET; got.set(q, { x: q.box.x + z.x * k, y: q.box.y + z.y * k, r: z.r * k, asp: 1, v: z.v, own: z.own, seen: z.seen, face: z.face, rim: z.rim, air: z.air, p: .7 }); }, .985, .995, 'Checking the hard frames')) return null;
    for (const [q, c] of got) { const { i, e } = q, off = Math.hypot(c.x - e.x, c.y - e.y) / e.r + Math.abs(Math.log(c.r / e.r)), old = path[i]; if (c.v > .75 && off < q.off * .75 && (!like || c.own > .3) && (!old || old.soft || c.v > (old.v || 0) - .35 || (old.seen || 1) < .85)) path[i] = c; }
  }
  onStep(.995, 'Reading how the ball spins');
  const hold = {}; for (const b of between) { const A = frames[b.i], B = frames[b.i + 1]; if (b.g === A.g) hold[Math.round(b.t * 1000)] = b.i; else if (B && b.g === B.g) hold[Math.round(b.t * 1000)] = b.i + 1; }
  // a ball does not swell or shrink for a few frames and go back: there the foot or the shirt was taken along. Fit again, with the size held
  if (like) for (let turn = 0; turn < 2; turn++) {
    const own = path.filter(c => c && !c.soft).map(c => c.own).sort((a, b) => a - b), usual = own[own.length >> 1] || 0, l = [], firm = i => path[i] && !path[i].soft && !(path[i].own < usual - .12);
    for (let i = 1; i < frames.length - 1; i++) { const c = path[i]; if (!c || c.soft || firm(i) || c.held) continue; let a = i - 1, b = i + 1; while (a >= 0 && i - a < 9 && !firm(a)) a--; while (b < frames.length && b - i < 9 && !firm(b)) b++; if (!firm(a) || !firm(b) || T0[b] - T0[a] > .4) continue; const u = (T0[i] - T0[a]) / (T0[b] - T0[a]), r = Math.exp(mix(Math.log(path[a].r), Math.log(path[b].r), u)); if (Math.abs(Math.log(c.r / r)) < .1) continue; l.push({ i, r, wide: .8, box: square(c.x, c.y, r, FIT) }); }
    if (!l.length) break; const got = new Map();
    if (!await run(l, q => ({ ...fitJob(q), hold: .07 }), (q, a) => { const f = a.fits[0], k = q.box.s / NET; if (f) got.set(q.i, { ...path[q.i], ...f, x: q.box.x + f.x * k, y: q.box.y + f.y * k, r: f.r * k, p: .7, held: 1 }); }, .99, .992)) return null; for (const [i, c] of got) path[i] = c;
  }
  const caps = labels.length ? await outline(labels, path, frames, sink, alive) : {}; if (!alive()) return null;
  const track = { t: frames.map(f => f.t), hold, labels, caps, group: frames.map(f => f.g), raw: path.map(p => p && { x: p.x, y: p.y, r: p.r, p: p.p, soft: p.soft, v: p.v, own: p.own, seen: p.seen, face: p.face, rim: p.rim, air: p.air }), lum: ln ? lum / ln : 110, thumbs, tn: TN, tw };
  track.look = await Spin.read(track, new Path(track).touches(), () => new Promise(ok => setTimeout(ok))); if (!alive()) return null; for (const p of track.raw) if (p) p.face = p.rim = null;
  onStep(1, 'Done'); return track;
}

/* ---------- from finds to a smooth path ---------- */
// fixes: {frame: {x, y, r} or {gone: 1}} placed by hand
class Path {
  constructor(track, fixes = {}) {
    this.hold = track.hold || {}; this.look = track.look; this.caps = track.caps; this.group = track.group; const T = this.t = track.t, n = T.length, k = this.k = track.raw.map((p, i) => fixes[i] ? (fixes[i].gone ? { gone: 1 } : { ...fixes[i], hand: 1 }) : p ? { ...p } : null);
    // the measured size where the edge was fitted; in between, the size carries on evenly. One odd size gives way to its neighbours
    const firm = i => k[i] && !k[i].gone && (k[i].hand || !k[i].soft), L = []; for (let i = 0; i < n; i++) if (firm(i)) L.push(i);
    const ok = L.map((i, q) => { if (k[i].hand) return k[i].r; const l = []; for (let d = -2; d <= 2; d++) if (L[q + d] !== undefined && Math.abs(L[q + d] - i) < 5) l.push(k[L[q + d]].r); l.sort((a, b) => a - b); const m = l[l.length >> 1]; return l.length > 2 && Math.abs(Math.log(k[i].r / m)) > .3 ? m : k[i].r; });
    const med = k.map((p, i) => 0); if (!L.length) { const l = k.filter(p => p && p.r).map(p => p.r).sort((a, b) => a - b); med.fill(l[l.length >> 1] || 1); } else for (let i = 0, q = 0; i < n; i++) { while (q < L.length - 1 && L[q + 1] <= i) q++; const a = L[q], b = L[Math.min(q + 1, L.length - 1)]; med[i] = i <= a || a === b ? ok[q] : Math.exp(mix(Math.log(ok[q]), Math.log(ok[q + 1]), (i - a) / (b - a))); }
    this.x = new Float64Array(n); this.y = new Float64Array(n); this.r = new Float64Array(n); this.on = new Uint8Array(n); this.sure = new Uint8Array(n);
    const at = i => k[i] && !k[i].gone, sure = i => at(i) && (k[i].hand || k[i].p >= .3);
    // a weak or cut-off find counts only as far as it agrees with the strong ones around it
    const weak = []; for (let i = 0; i < n; i++) if (at(i) && !sure(i)) {
      let a = i - 1, b = i + 1; while (a >= 0 && i - a < 6 && !sure(a)) a--; while (b < n && b - i < 6 && !sure(b)) b++; if (a < 0 || b >= n || !sure(a) || !sure(b)) continue;
      const u = (T[i] - T[a]) / (T[b] - T[a]), x = mix(k[a].x, k[b].x, u), y = mix(k[a].y, k[b].y, u), off = Math.hypot(k[i].x - x, k[i].y - y) / med[i]; weak.push([i, off > .3 + .12 * (b - a) ? null : { ...k[i], r: med[i], x: mix(x, k[i].x, .5), y: mix(y, k[i].y, .5) }]);
    }
    for (const [i, v] of weak) k[i] = v;
    for (let i = 0; i < n; i++) if (at(i)) { this.x[i] = k[i].x; this.y[i] = k[i].y; this.r[i] = med[i]; this.on[i] = 1; this.sure[i] = 1; }
    for (let i = 0; i < n; i++) if (!at(i) && !(k[i] && k[i].gone)) {
      let a = i - 1, b = i + 1; while (a >= 0 && !k[a]) a--; while (b < n && !k[b]) b++;
      if (a < 0 || b >= n || k[a].gone || k[b].gone || T[b] - T[a] > 1.3) continue;
      const D = T[b] - T[a], u = (T[i] - T[a]) / D; let a2 = a - 1, b2 = b + 1; const va = a2 >= 0 && at(a2) ? (k[a].y - k[a2].y) / (T[a] - T[a2]) : null, vb = b2 < n && at(b2) ? (k[b2].y - k[b].y) / (T[b2] - T[b]) : null;
      this.x[i] = mix(k[a].x, k[b].x, u); let y = mix(k[a].y, k[b].y, u);
      if (va > 0 && vb < 0) y = Math.max(y, Math.min(k[a].y + va * u * D, k[b].y - vb * (1 - u) * D)); else if (va !== null && vb !== null && D > .07) { const h = u * u, c = h * u; y = (2 * c - 3 * h + 1) * k[a].y + (c - 2 * h + u) * D * va + (3 * h - 2 * c) * k[b].y + (c - h) * D * vb; }
      this.y[i] = y; this.r[i] = mix(med[a], med[b], u); this.on[i] = 1;
    }
    { const q = this.r.slice(); for (let i = 1; i < n - 1; i++) if (this.on[i - 1] && this.on[i] && this.on[i + 1] && !(k[i] && k[i].hand)) this.r[i] = q[i] * .5 + (q[i - 1] + q[i + 1]) * .25; }
    // take out the last trembling: a little towards the curve the ball is flying on, more where the ball was half hidden
    { const P = Array.from(T, (_, i) => this.on[i] ? { x: this.x[i], y: this.y[i], r: this.r[i], w: !k[i] || k[i].gone ? .1 : k[i].hand ? 3 : k[i].soft ? .2 : clamp((k[i].seen ?? 1) * 1.4 - .3, .05, 1) } : null);
      for (let i = 0; i < n; i++) { if (!P[i] || (k[i] && k[i].hand)) continue; const e = carry(P, T, i, 5); if (!e || e.err > .1) continue; const off = Math.hypot(e.x - P[i].x, e.y - P[i].y) / e.r + Math.abs(Math.log(e.r / P[i].r)), a = clamp(.45 + (1 - Math.min(1, P[i].w)) * .5, 0, .95) * (P[i].w < .5 ? 1 : Math.exp(-((off / .12) ** 2))); this.x[i] = mix(P[i].x, e.x, a); this.y[i] = mix(P[i].y, e.y, a); this.r[i] = mix(P[i].r, e.r, a); } }
    // slow path for the camera
    this.cx = new Float64Array(n); this.cy = new Float64Array(n); let lx = null, ly = null; const fx = [], fy = [];
    for (let i = 0; i < n; i++) { if (this.on[i]) { lx = this.x[i]; ly = this.y[i]; } fx.push(lx); fy.push(ly); } let j = fx.findIndex(v => v !== null); for (let i = 0; i < j; i++) { fx[i] = fx[j]; fy[i] = fy[j]; }
    for (let i = 0; i < n; i++) { let s = 0, sx = 0, sy = 0; for (let q = Math.max(0, i - 24); q <= Math.min(n - 1, i + 24); q++) { const d = (T[q] - T[i]) / .3, w = Math.exp(-d * d); s += w; sx += w * fx[q]; sy += w * fy[q]; } this.cx[i] = sx / s; this.cy[i] = sy / s; }
    this.found = j >= 0; this.share = track.raw.filter(Boolean).length / Math.max(1, n);
  }
  // which way the ball is turned at time t
  turn(t) {
    const L = this.look; if (!L) return SPIN0; if (!this.poses) { this.poses = []; let M = SPIN0; for (const p of L.parts) { this.poses.push(M); const d = this.t[p.b] - this.t[p.a]; M = mul(turnBy(p.w[0] * d, p.w[1] * d, p.w[2] * d), M); } }
    const h = this.hold[Math.round(t * 1000)]; let i = h !== undefined ? h : this.idx(t); if (this.group) { while (i > 0 && this.group[i] === this.group[i - 1]) { i--; t = this.t[i]; } } let k = 0; while (k < L.parts.length - 1 && L.parts[k].b <= i) k++; const p = L.parts[k], d = Math.max(0, t - this.t[p.a]); return mul(turnBy(p.w[0] * d, p.w[1] * d, p.w[2] * d), this.poses[k]);
  }
  // the light on the ball at time t
  light(t) {
    const L = this.look; let q = L && L.light[this.idx(t)]; if (L && !q) q = L.light.find(Boolean); if (!q) return LIGHT; const E = clamp(Math.max(q[2] / 238, Math.sqrt((q[3] * .3 + q[4] * .59 + q[5] * .11) / 255) * 1.02), .3, 1.06), e = E * E, x = clamp(q[0] * 2.2, -.8, .8), y = clamp(q[1] * 2.2 - .22, -.85, .5);
    return { x, y, z: .72, key: .98 * e, fill: .56 * e, warm: [1, 1, 1], floor: [3, 4, 5].map(k => (q[k] / 255) ** 2 * .9 + .06) };
  }
  idx(t) { const T = this.t; let a = 0, b = T.length - 1; while (a < b) { const m = (a + b + 1) >> 1; T[m] <= t + 1e-4 ? a = m : b = m - 1; } return a; }
  ball(t) {
    const h = this.hold[Math.round(t * 1000)]; if (h !== undefined) return this.on[h] ? { x: this.x[h], y: this.y[h], r: this.r[h] } : null;
    const i = this.idx(t), T = this.t; if (!this.on[i]) return null; const j = Math.min(i + 1, T.length - 1); if (j === i || !this.on[j]) return t - T[i] > .06 ? null : { x: this.x[i], y: this.y[i], r: this.r[i] };
    const u = clamp((t - T[i]) / (T[j] - T[i]), 0, 1); return { x: mix(this.x[i], this.x[j], u), y: mix(this.y[i], this.y[j], u), r: mix(this.r[i], this.r[j], u) };
  }
  vel(t) { const i = this.idx(t), a = Math.max(0, i - 1), b = Math.min(this.t.length - 1, i + 1); if (a === b || !this.on[a] || !this.on[b]) return [0, 0]; const d = this.t[b] - this.t[a]; return [(this.x[b] - this.x[a]) / d, (this.y[b] - this.y[a]) / d]; }
  cam(t) { const i = this.idx(t), j = Math.min(i + 1, this.t.length - 1), u = j > i ? clamp((t - this.t[i]) / (this.t[j] - this.t[i]), 0, 1) : 0; return [mix(this.cx[i], this.cx[j], u), mix(this.cy[i], this.cy[j], u)]; }
  // a touch is where the falling ball turns upward
  touches() {
    const { t, y, on, r } = this, n = t.length, s = Array.from(y, (v, i) => { let a = 0, w = 0; for (let q = -1; q <= 1; q++) if (on[i + q]) { const k = q ? 1 : 2; a += y[i + q] * k; w += k; } return w ? a / w : v; }), out = [];
    for (let i = 2; i < n - 2; i++) {
      if (!on[i] || !on[i - 1] || !on[i + 1] || !(s[i] >= s[i - 1] && s[i] > s[i + 1])) continue;
      const need = r[i] * .55; let L = 0, R = 0;
      for (let q = i - 1; q >= 0 && t[i] - t[q] < .7 && on[q]; q--) { if (s[q] > s[i] + r[i] * .15) break; L = Math.max(L, s[i] - s[q]); }
      for (let q = i + 1; q < n && t[q] - t[i] < .7 && on[q]; q++) { if (s[q] > s[i] + r[i] * .15) break; R = Math.max(R, s[i] - s[q]); }
      if (Math.min(L, R) < need) {
        // a low, quick touch hardly dips, but the speed still snaps from down to up; a ball in the air never does that
        const a = Math.max(0, i - 3), b = Math.min(n - 1, i + 3); let u = 0, d = 0; for (let q = a; q < i; q++) if (on[q]) u = Math.max(u, (s[i] - s[q]) / (t[i] - t[q])); for (let q = i + 1; q <= b; q++) if (on[q]) d = Math.max(d, (s[i] - s[q]) / (t[q] - t[i]));
        if (Math.min(L, R) < r[i] * .12 || Math.max(L, R) < r[i] * .7 || (u + d) / r[i] < 5) continue;
      }
      if (out.length && t[i] - out[out.length - 1] < .16) continue; out.push(t[i]);
    }
    return out;
  }
}
