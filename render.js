// Draws one finished frame. The preview and the export both use this, so what you see is what you get.
const MILES = [10, 25, 50, 100, 150, 200, 300, 500, 1000];
const FORMATS = [['src','Original'],['9:16','9:16'],['4:5','4:5'],['1:1','1:1'],['16:9','16:9']];
const LOOK = { ball: 'gold', size: 1.06, light: 1, spin: true, fx: 'none', power: .8, path: false, show: true, counter: 'normal', text: 'Touches', cx: .05, cy: .06, cs: 1, start: 0, miles: true, stats: false, orig: 1, touch: .7, fxs: .4, music: 0, cam: 'still', zoom: 1.6, fmt: 'src' };
const even = v => Math.max(2, Math.round(v / 2) * 2);
function outSize(clip, look, short) {
  const a = look.fmt === 'src' ? clip.W / clip.H : (([x, y]) => x / y)(look.fmt.split(':').map(Number)), have = look.fmt === 'src' ? Math.min(clip.W, clip.H) : a < clip.W / clip.H ? Math.min(clip.H * Math.min(1, a), clip.H) : Math.min(clip.W / Math.max(1, a), clip.W), s = Math.min(short, have);
  return a < 1 ? [even(s), even(s / a)] : [even(s * a), even(s)];
}

class Scene {
  constructor(clip, path, touches, look) { Object.assign(this, { clip, path, touches, look }); this.fx = new FX(); this.last = null; const l = path.lum ?? 110; this.base = clamp(.62 + l / 300, .7, 1); }
  count(t) { const a = this.touches, f = this.first ?? 0; let n = 0; for (const x of a) if (x >= f && x <= t + 1e-3) n++; return n; }
  lastTouch(t) { let r = -9; for (const x of this.touches) if (x <= t + 1e-3 && x >= (this.first ?? 0)) r = x; return r; }
  // part of the source picture that is visible at time t
  view(t, w, h) {
    const { clip: c, look: L } = this, a = w / h, crop = Math.abs(a - c.W / c.H) > .01, fol = L.cam === 'follow'; let vw = Math.min(c.W, c.H * a), vh = vw / a; if (fol) { vw /= L.zoom; vh /= L.zoom; }
    let x = c.W / 2, y = c.H / 2; if ((fol || crop) && this.path.found) { const p = this.path.cam(t); x = p[0]; y = p[1] - (fol ? vh * .08 : 0); }
    return { x: clamp(x - vw / 2, 0, c.W - vw), y: clamp(y - vh / 2, 0, c.H - vh), w: vw, h: vh, k: w / vw };
  }
  ballAt(t, u) { const b = this.path.ball(t); return b && { x: b.x / u, y: b.y / u, r: b.r / u * (this.look.ball === 'none' ? 1 : this.look.size) }; }
  step(a, b, u) {
    const L = this.look, B = this.ballAt(b, u); this.fx.step(b - a, L.fx, B, L.power, true); if (!B) this.fx.h.length = 0;
    for (const x of this.touches) if (x > a && x <= b && x >= (this.first ?? 0)) { const q = this.ballAt(x, u); if (q) this.fx.burst(L.fx, q, L.power); if (L.miles && L.show && MILES.includes(this.count(x) + L.start)) this.fx.confetti(this.confW || UNIT); }
  }
  // bring the effects to time t, playing the last moments again after a jump
  advance(t) {
    const u = Math.min(this.clip.W, this.clip.H) / UNIT; if (this.last !== null && t === this.last) return;
    if (this.last === null || t < this.last || t - this.last > .25) { this.fx.clear(); let a = Math.max(0, t - .9); while (a < t - 1e-6) { const b = Math.min(t, a + 1 / 30); this.step(a, b, u); a = b; } } else { let a = this.last; while (a < t - 1e-6) { const b = Math.min(t, a + 1 / 30); this.step(a, b, u); a = b; } }
    this.last = t;
  }
  // pic(g): draws the source frame at 0,0 in source pixels
  draw(g, w, h, t, pic, { aim = false } = {}) {
    const { clip: c, look: L, fx } = this, v = this.view(t, w, h), u = Math.min(c.W, c.H) / UNIT, s = Math.min(w, h) / 390; this.confW = c.W / u; this.advance(t);
    g.setTransform(v.k, 0, 0, v.k, -v.x * v.k, -v.y * v.k); g.imageSmoothingQuality = 'high'; pic(g); const real = !aim && L.ball !== 'none' && L.size < 1.2 && this.path.ball(t); if (real) this.heal(g, v, t, pic, real);
    const m = v.k * u; g.setTransform(m, 0, 0, m, -v.x * v.k, -v.y * v.k); const b = this.ballAt(t, u);
    if (!aim) {
      if (L.path) this.trail(g, t, u);
      fx.back(g, L.fx, b, L.power);
      if (b && L.ball !== 'none') { const [x, y] = this.path.vel(t), sh = (this.path.look ? this.path.look.shutter : .25) / 30, li = this.path.light(t), k = L.light ** 2; drawBall(g, L.ball, b, { turn: L.spin ? this.path.turn(t) : SPIN0, vx: x / u * sh, vy: y / u * sh, light: { ...li, key: li.key * k, fill: li.fill * k } }); }
      fx.front(g, L.fx, b, L.power); this.captions(g, v, t, pic);
    }
    g.setTransform(1, 0, 0, 1, 0, 0); this.box = null; if (aim) return v;
    if (L.stats) this.stats(g, w, h, t, s);
    if (L.show) { const n = this.count(t), q = t - this.lastTouch(t); g.save(); g.translate(L.cx * w, L.cy * h); g.scale(s * L.cs, s * L.cs); const z = t - (this.first ?? 0), S = drawCounter(g, L.counter, n + L.start, { text: L.text, pop: n && q < .3 ? 1 - q / .3 : 0, clock: `${String(z / 60 | 0).padStart(2, '0')}:${String(Math.max(0, z) % 60 | 0).padStart(2, '0')}` }); g.restore(); this.box = [L.cx * w, L.cy * h, S[0] * s * L.cs, S[1] * s * L.cs]; }
    return v;
  }
  // hides the thin rim of the filmed ball that would peek out: the ground just outside it is drawn a little inwards
  heal(g, v, t, pic, b) {
    const k = Math.min(2, v.k), R = b.r * 1.17, S = Math.ceil(R * 2 * k); if (S < 6) return; const c = this.rim || (this.rim = document.createElement('canvas')); c.width = c.height = S; const q = c.getContext('2d'), z = k * .87;
    q.setTransform(z, 0, 0, z, S / 2 - b.x * z, S / 2 - b.y * z); pic(q); const l = this.pieces(t); if (l) { q.globalCompositeOperation = 'destination-out'; for (const o of l) for (const [x, y] of [[0, 0], [3, 3], [-3, 3], [3, -3], [-3, -3]]) q.drawImage(o.mask, o.x + x, o.y + y, o.w, o.h); }
    q.setTransform(1, 0, 0, 1, 0, 0); q.globalCompositeOperation = 'destination-in'; const f = q.createRadialGradient(S / 2, S / 2, b.r * .9 * k, S / 2, S / 2, R * k); f.addColorStop(0, '#000'); f.addColorStop(.62, '#000'); f.addColorStop(1, 'rgba(0,0,0,0)'); q.fillStyle = f; q.fillRect(0, 0, S, S);
    g.setTransform(v.k, 0, 0, v.k, -v.x * v.k, -v.y * v.k); g.drawImage(c, b.x - S / 2 / k, b.y - S / 2 / k, S / k, S / k);
  }
  pieces(t) { const h = this.path.hold[Math.round(t * 1000)]; return this.path.caps && this.path.caps[h !== undefined ? h : this.path.idx(t + .002)]; }
  // captions that were in the video stay in front of the new ball
  captions(g, v, t, pic) {
    const l = this.pieces(t); if (!l) return;
    for (const o of l) { const k = Math.min(2, v.k), c = this.cap || (this.cap = document.createElement('canvas')), W = Math.ceil(o.w * k), H = Math.ceil(o.h * k); c.width = W; c.height = H; const q = c.getContext('2d'); q.setTransform(k, 0, 0, k, -o.x * k, -o.y * k); pic(q); q.setTransform(1, 0, 0, 1, 0, 0); q.globalCompositeOperation = 'destination-in'; q.imageSmoothingQuality = 'high'; q.drawImage(o.mask, 0, 0, W, H); g.setTransform(v.k, 0, 0, v.k, -v.x * v.k, -v.y * v.k); g.drawImage(c, o.x, o.y, o.w, o.h); }
  }
  trail(g, t, u) {
    const c = (FXDEF[this.look.fx].c || [])[1] || (FXDEF[this.look.fx].lines || [[]])[0][0] || '#ffdc55', P = []; for (let q = 0; q <= 1.1; q += .02) { const b = this.path.ball(t - q); if (!b || t - q < 0) break; P.push([b.x / u, b.y / u]); }
    g.save(); g.lineCap = g.lineJoin = 'round'; for (const [col, k] of [[c + '40', 22], [c, 8], ['#fff', 2.5]]) for (let i = 0; i < P.length - 1; i++) { const a = 1 - i / P.length; g.globalAlpha = a; g.strokeStyle = col; g.lineWidth = k * (.35 + a * .65); g.beginPath(); g.moveTo(...P[i]); g.lineTo(...P[i + 1]); g.stroke(); } g.restore();
  }
  stats(g, w, h, t, s) {
    const W = Math.min(w / s - 28, 362), H = 112, x = (w / s - W) / 2, y = h / s - H - 18, { path: p } = this; g.save(); g.scale(s, s); g.translate(x, y); g.fillStyle = 'rgba(14,22,10,.62)'; g.beginPath(); g.roundRect(0, 0, W, H, 20); g.fill(); g.strokeStyle = '#ffffff2e'; g.lineWidth = 1; g.stroke();
    if (this.rng === undefined) { let a = 1e9, b = -1e9; p.y.forEach((v, i) => { if (p.on[i]) { a = Math.min(a, v); b = Math.max(b, v); } }); this.rng = [a, Math.max(b, a + 1)]; }
    const Y = v => 14 + (v - this.rng[0]) / (this.rng[1] - this.rng[0]) * 36, X = q => 16 + (q - t + 2.6) / 3.2 * (W - 32); g.save(); g.beginPath(); g.rect(16, 0, W - 32, H); g.clip();
    for (const [a, b, c, k] of [[t - 2.6, t + .6, '#ffffff45', 1.4], [t - 2.6, t, '#ffdc55', 2.6]]) { g.beginPath(); let on = 0; for (let q = a; q <= b; q += .02) { const o = q >= 0 && p.ball(q); if (!o) { on = 0; continue; } g[on ? 'lineTo' : 'moveTo'](X(q), Y(o.y)); on = 1; } g.strokeStyle = c; g.lineWidth = k; g.lineJoin = 'round'; g.stroke(); }
    g.fillStyle = '#ffdc55'; for (const q of this.touches) if (q > t - 2.6 && q <= t) g.fillRect(X(q) - 1, 55, 2, 6); g.restore(); const b = p.ball(t); if (b) { g.fillStyle = '#fff'; g.beginPath(); g.arc(X(t), Y(b.y), 4, 0, TAU); g.fill(); }
    const l = this.touches.filter(q => q <= t && q >= (this.first ?? 0)).slice(-5), iv = l.length > 1 ? (l[l.length - 1] - l[0]) / (l.length - 1) : 0; g.textBaseline = 'alphabetic';
    [['Rhythm', iv ? Math.round(60 / iv) + ' / min' : '–'], ['Between touches', iv ? iv.toFixed(2) + ' s' : '–']].forEach(([a, v], i) => { const q = 16 + i * W * .48; g.font = '500 11px Inter,' + SANS; g.fillStyle = '#ffffffb0'; g.fillText(a, q, 78); g.font = '700 19px Inter,' + SANS; g.fillStyle = '#fff'; g.fillText(v, q, 99); }); g.restore();
  }
}
