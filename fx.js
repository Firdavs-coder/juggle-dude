// Ball drawing and particle effects. All sizes are in a space where the short side of the video is 886 units.
const TAU = Math.PI * 2, UNIT = 886;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k;
const ease = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const img = {};
const loadImg = src => img[src] ? img[src].ready : (() => { const i = new Image(); img[src] = i; i.ready = new Promise(ok => { i.onload = i.onerror = () => ok(i); }); i.src = 'a/' + src; return i.ready; })();

const BALLS = [['gold','Gold'],['prism','Prism'],['wave','Wave'],['original','Glacier'],['night','Night Pulse'],['metal','Metal'],['lava','Lava'],['pearl','Pearl'],['volt','Volt'],['chrome','Chrome'],['arctic','Arctic Star'],['neon','Neon Circuit'],['stealth','Stealth'],['crimson','Crimson'],['elite','Gold Elite'],['galaxy','Galaxy'],['street','Street'],['aurora','Aurora'],['classic','Classic Pro']];
const EFFECTS = [['none','None'],['fire','Fire'],['blueflame','Blue flame'],['ice','Ice'],['crystal','Crystal'],['electric','Electric'],['galaxy','Galaxy'],['neon','Neon'],['glow','Glow trail'],['aura','Aura'],['rainbow','Rainbow'],['ribbon','Flame ribbon'],['ember','Ember'],['heat','Heat pulse'],['water','Water'],['spectrum','Liquid colour'],['nature','Nature']];

/* ---------- effects ---------- */
const FXDEF = {
  none: {}, fire: { p: 'puff', c: ['#ffe08a', '#ff9a2e', '#ff4a10'], rate: 75, up: 260, life: .5, size: .62, spark: '#ffcf6b', snd: 'fire' },
  ice: { p: 'puff', c: ['#d8fbff', '#59d4ff', '#1b8fd6'], rate: 50, up: 60, life: .6, size: .6, shard: .25, snd: 'crystal' },
  neon: { lines: [['#3dff8b', 9, 1], ['#3dff8b', 6, -1]], ring: '#3dff8b', snd: 'zap' },
  galaxy: { p: 'puff', c: ['#b58bff', '#6a35ff', '#3a6bff'], rate: 46, up: 20, life: .95, size: .95, star: '#ffffff', snd: 'magic' },
  electric: { bolts: '#ffd76a', glow: '#ff9d1e', snd: 'zap' },
  aura: { lines: [['#ffffff', 10, .8], ['#dfe8ff', 7, -.5], ['#ffffff', 4, 1.5]], glow: '#cfd8ff', snd: 'magic' },
  rainbow: { lines: [['#ff3b6b', 7, 1.2], ['#ffb02e', 7, .7], ['#4dff7c', 7, .2], ['#36b6ff', 7, -.3], ['#b04dff', 7, -.8]], snd: 'magic' },
  nature: { p: 'puff', c: ['#b6ff4a', '#5bff1f', '#25b80a'], rate: 34, up: 30, life: .7, size: .8, leaf: 1, snd: 'close' },
  glow: { lines: [['#49b4ff', 26, 0], ['#e6f6ff', 8, 0]], glow: '#2e9bff', snd: 'fly' },
  blueflame: { p: 'puff', c: ['#e2faff', '#38b6ff', '#0a55ff'], rate: 80, up: 280, life: .45, size: .62, ring: '#6fd0ff', snd: 'fire' },
  ember: { sparks: '#ff8a2a', rate: 70, glow: '#ff5a14', snd: 'fire' },
  ribbon: { lines: [['#ff6a14', 15, 1], ['#ffc26b', 5, 1], ['#ff3b0a', 15, -1], ['#ffb14a', 5, -1]], snd: 'fire' },
  heat: { rings: '#ff7a2a', snd: 'land' },
  spectrum: { drops: ['#ff3b5c', '#ffb22e', '#6bff4a', '#2ecbff', '#a44dff'], rate: 80, snd: 'splash' },
  water: { drops: ['#ffffff', '#dff6ff', '#a9e4ff'], rate: 85, snd: 'splash' },
  crystal: { shard: 1.15, p: 'mist', c: ['#9fdcff', '#6fc0f7'], rate: 38, up: 10, life: .7, size: 1.1, snd: 'crystal' },
};
const sprite = {};
function glowSprite(c) {
  if (sprite[c]) return sprite[c];
  const k = document.createElement('canvas'); k.width = k.height = 64; const g = k.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, c); r.addColorStop(.35, c + '99'); r.addColorStop(1, c + '00'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return sprite[c] = k;
}
function shardSprite(i) {
  const id = 'sh' + i; if (sprite[id]) return sprite[id];
  const k = document.createElement('canvas'); k.width = k.height = 96; const g = k.getContext('2d'); g.translate(48, 48);
  const n = 5 + i % 3, pts = Array.from({ length: n }, (_, j) => { const a = j / n * TAU + ((i * 37 + j * 53) % 10) / 14, r = 24 + ((i * 29 + j * 71) % 20); return [Math.cos(a) * r, Math.sin(a) * r * .8]; });
  const c = [((i * 13) % 16) - 8, ((i * 23) % 14) - 7];
  pts.forEach((p, j) => { const q = pts[(j + 1) % n], l = [.92, .5, .72, .36, .82, .44, .6][(j + i) % 7]; g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.lineTo(...c); g.closePath(); g.fillStyle = `rgba(${-10 + l * 200 | 0},${95 + l * 145 | 0},${190 + l * 65 | 0},${.62 + l * .3})`; g.fill(); });
  g.beginPath(); pts.forEach((p, j) => g[j ? 'lineTo' : 'moveTo'](...p)); g.closePath(); g.strokeStyle = 'rgba(228,248,255,.85)'; g.lineWidth = 2; g.stroke();
  g.beginPath(); g.moveTo(...pts[0]); g.lineTo(...c); g.lineTo(...pts[2]); g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 1.2; g.stroke();
  return sprite[id] = k;
}
const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);

class FX {
  constructor() { this.p = []; this.h = []; this.t = 0; this.acc = 0; this.rings = []; }
  clear() { this.p.length = this.h.length = this.rings.length = 0; }
  add(kind, x, y, vx, vy, life, size, c, g = 0) { if (this.p.length < 260) this.p.push({ kind, x, y, vx, vy, life, max: life, size, c, g, a: rnd(TAU), w: rnd(-4, 4), i: rnd(12) | 0 }); }
  burst(id, b, k) {
    const d = FXDEF[id] || {};
    if (d.shard) for (let i = 0; i < 16 * k * d.shard + 2; i++) { const a = rnd(TAU), v = rnd(120, 520); this.add('shard', b.x + Math.cos(a) * b.r * .7, b.y + Math.sin(a) * b.r * .7, Math.cos(a) * v, Math.sin(a) * v - 120, rnd(.5, 1.1), rnd(.35, 1.05) * b.r, 0, 480); }
    if (d.drops) for (let i = 0; i < 34 * k; i++) { const a = rnd(TAU), v = rnd(160, 560); this.add('drop', b.x, b.y, Math.cos(a) * v, Math.sin(a) * v - 140, rnd(.35, .8), rnd(.06, .16) * b.r, d.drops[i % d.drops.length], 900); }
    if (d.spark || d.sparks) for (let i = 0; i < 22 * k; i++) { const a = rnd(TAU), v = rnd(200, 640); this.add('spark', b.x, b.y, Math.cos(a) * v, Math.sin(a) * v, rnd(.25, .6), 4, d.spark || d.sparks, 300); }
    if (d.leaf) for (let i = 0; i < 9 * k; i++) { const a = rnd(TAU), v = rnd(90, 300); this.add('leaf', b.x, b.y, Math.cos(a) * v, Math.sin(a) * v - 80, rnd(.7, 1.3), rnd(.25, .5) * b.r, '#7bea2a', 160); }
    if (d.rings || d.ring) this.rings.push({ x: b.x, y: b.y, r: b.r, t: 0, c: d.rings || d.ring });
  }
  confetti(w) { const C = ['#ffdc55', '#5bf5a3', '#ffffff', '#ff8f8f', '#ffd76a']; for (let i = 0; i < 70; i++) this.add('conf', rnd(w), rnd(-160, 0), rnd(-60, 60), rnd(160, 420), rnd(1.6, 2.8), rnd(9, 18), C[i % 5], 120); }
  step(dt, id, b, k, live) {
    this.t += dt; const d = FXDEF[id] || {}, h = this.h;
    if (b && live) {
      const l = h[0]; if (l && Math.hypot(l.x - b.x, l.y - b.y) > 260) h.length = 0;
      h.unshift({ x: b.x, y: b.y, r: b.r, t: this.t }); while (h.length && this.t - h[h.length - 1].t > .42) h.pop();
      const vx = l ? (b.x - l.x) / Math.max(dt, .008) : 0, vy = l ? (b.y - l.y) / Math.max(dt, .008) : 0;
      this.acc += (d.rate || 0) * dt * (.35 + k * .9);
      while (this.acc > 1) {
        this.acc--; const a = rnd(TAU), q = rnd(b.r * .9), x = b.x + Math.cos(a) * q, y = b.y + Math.sin(a) * q;
        if (d.p) this.add(d.p, x, y, -vx * .12 + rnd(-40, 40), -vy * .12 - (d.up || 0) + rnd(-40, 40), d.life * rnd(.7, 1.2), b.r * d.size * rnd(.7, 1.3), d.c[rnd(d.c.length) | 0]);
        if (d.spark && rnd() < .35) this.add('spark', x, y, -vx * .2 + rnd(-120, 120), -vy * .2 - 160 + rnd(-90, 90), rnd(.3, .6), 3.5, d.spark, 200);
        if (d.sparks) this.add('spark', x, y, -vx * .35 + rnd(-110, 110), -vy * .35 + rnd(-110, 60), rnd(.3, .75), 4, rnd() < .4 ? '#ffd08a' : d.sparks, 260);
        if (d.star) this.add('star', b.x + rnd(-2, 2) * b.r, b.y + rnd(-2, 2) * b.r, 0, -20, rnd(.4, .9), rnd(2, 6), d.star);
        if (d.shard && rnd() < d.shard * .62) this.add('shard', b.x + Math.cos(a) * b.r * rnd(.9, 1.5), b.y + Math.sin(a) * b.r * rnd(.9, 1.5), rnd(-90, 90), rnd(-170, 20), rnd(.4, .9), rnd(.25, .85) * b.r, 0, 260);
        if (d.leaf && rnd() < .3) this.add('leaf', x, y, rnd(-120, 120), rnd(-160, 30), rnd(.6, 1.1), rnd(.22, .42) * b.r, rnd() < .5 ? '#8dff3a' : '#3fae12', 140);
        if (d.drops) this.add('drop', x, y, -vx * .2 + rnd(-150, 150), -vy * .2 + rnd(-190, 60), rnd(.3, .7), rnd(.05, .14) * b.r, d.drops[rnd(d.drops.length) | 0], 700);
      }
    }
    for (const o of this.p) { o.life -= dt; o.vy += o.g * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.a += o.w * dt; }
    this.p = this.p.filter(o => o.life > 0);
    for (const r of this.rings) r.t += dt * 2.2; this.rings = this.rings.filter(r => r.t < 1);
  }
  line(g, pts, c, w, off) {
    if (pts.length < 3) return; g.strokeStyle = c; g.lineCap = g.lineJoin = 'round';
    for (let i = 0; i < pts.length - 1; i++) {
      const p = pts[i], q = pts[i + 1], k = 1 - i / pts.length, sw = j => Math.sin(this.t * 9 - j * .35) * 14 * (j / pts.length);
      const o = off * p.r * .72, o2 = off * q.r * .72, a = Math.atan2(q.y - p.y, q.x - p.x) + Math.PI / 2;
      g.globalAlpha = k * .9; g.lineWidth = w * k + .5; g.beginPath(); g.moveTo(p.x + Math.cos(a) * o + sw(i), p.y + Math.sin(a) * o * .4); g.lineTo(q.x + Math.cos(a) * o2 + sw(i + 1), q.y + Math.sin(a) * o2 * .4); g.stroke();
    }
    g.globalAlpha = 1;
  }
  back(g, id, b, k) {
    const d = FXDEF[id] || {}; if (!b) return; g.save(); g.globalCompositeOperation = 'lighter';
    const gl = d.glow || d.ring || (d.p === 'puff' && d.c[1]);
    if (gl) { g.globalAlpha = .35 + k * .4; const q = b.r * 2.1; g.drawImage(glowSprite(gl), b.x - q, b.y - q, q * 2, q * 2); g.globalAlpha = 1; }
    if (d.lines) for (const [c, w, o] of d.lines) { this.line(g, this.h, c + '55', w * (1.6 + k * 1.8), o); this.line(g, this.h, c, w * (.5 + k * .7), o); }
    for (const o of this.p) if (o.kind === 'puff') { const q = o.life / o.max; g.globalAlpha = q * (.1 + k * .25); const z = o.size * (1.6 - q * .6); g.drawImage(glowSprite(o.c), o.x - z, o.y - z, z * 2, z * 2); }
    g.globalCompositeOperation = 'source-over';
    for (const o of this.p) if (o.kind === 'mist') { const q = o.life / o.max; g.globalAlpha = q * (.15 + k * .3); const z = o.size * (2 - q); g.drawImage(glowSprite(o.c), o.x - z, o.y - z, z * 2, z * 2); }
    if (d.rings) { g.strokeStyle = d.rings; for (let i = 0; i < 4; i++) { const q = (this.t * .9 + i / 4) % 1; g.globalAlpha = (1 - q) * (.4 + k * .5); g.lineWidth = 5; g.beginPath(); g.arc(b.x, b.y, b.r * (1 + q * 1.3), 0, TAU); g.stroke(); } }
    g.restore();
  }
  front(g, id, b, k) {
    const d = FXDEF[id] || {}; g.save();
    for (const r of this.rings) { g.globalAlpha = (1 - r.t) * .8; g.strokeStyle = r.c; g.lineWidth = 7 * (1 - r.t) + 1; g.beginPath(); g.ellipse(r.x, r.y + r.r * .7, r.r * (1 + r.t * 2), r.r * (.35 + r.t * .6), 0, 0, TAU); g.stroke(); }
    if (d.ring && b) { g.globalAlpha = .9; g.strokeStyle = d.ring; g.lineWidth = 5; g.beginPath(); g.arc(b.x, b.y, b.r * 1.12, this.t * 5, this.t * 5 + 2.2); g.stroke(); }
    if (d.bolts && b) {
      const seed = this.t * 18 | 0, R = n => { const s = Math.sin(seed * 91.7 + n * 47.3) * 43758.5; return s - Math.floor(s); };
      g.globalCompositeOperation = 'lighter'; g.lineJoin = 'round';
      for (let i = 0; i < 5 + k * 6; i++) { let a = R(i) * TAU, x = b.x + Math.cos(a) * b.r * .9, y = b.y + Math.sin(a) * b.r * .9; g.beginPath(); g.moveTo(x, y); for (let j = 0; j < 5; j++) { a += (R(i * 9 + j) - .5) * 1.5; const l = b.r * (.22 + k * .3); x += Math.cos(a) * l; y += Math.sin(a) * l; g.lineTo(x, y); } g.globalAlpha = .35; g.strokeStyle = d.glow; g.lineWidth = 12; g.stroke(); g.globalAlpha = 1; g.strokeStyle = d.bolts; g.lineWidth = 3; g.stroke(); }
      g.globalCompositeOperation = 'source-over';
    }
    for (const o of this.p) {
      const q = o.life / o.max; g.globalAlpha = Math.min(1, q * 2) * (o.kind === 'conf' ? 1 : .45 + k * .55);
      if (o.kind === 'shard') { g.save(); g.translate(o.x, o.y); g.rotate(o.a); g.drawImage(shardSprite(o.i), -o.size / 2, -o.size / 2, o.size, o.size); g.restore(); }
      else if (o.kind === 'spark') { g.strokeStyle = o.c; g.lineWidth = o.size * q + .6; g.lineCap = 'round'; g.beginPath(); g.moveTo(o.x, o.y); g.lineTo(o.x - o.vx * .035, o.y - o.vy * .035); g.stroke(); }
      else if (o.kind === 'drop') { g.fillStyle = o.c; g.beginPath(); g.ellipse(o.x, o.y, o.size, o.size * 1.5, Math.atan2(o.vy, o.vx) + Math.PI / 2, 0, TAU); g.fill(); }
      else if (o.kind === 'star') { g.fillStyle = o.c; g.fillRect(o.x - o.size / 2, o.y - .8, o.size, 1.6); g.fillRect(o.x - .8, o.y - o.size / 2, 1.6, o.size); }
      else if (o.kind === 'leaf') { g.save(); g.translate(o.x, o.y); g.rotate(o.a); g.fillStyle = o.c; g.beginPath(); g.moveTo(-o.size, 0); g.quadraticCurveTo(0, -o.size * .7, o.size, 0); g.quadraticCurveTo(0, o.size * .7, -o.size, 0); g.fill(); g.restore(); }
      else if (o.kind === 'conf') { g.save(); g.translate(o.x, o.y); g.rotate(o.a); g.scale(1, Math.cos(o.a * 2)); g.fillStyle = o.c; g.fillRect(-o.size / 2, -o.size / 4, o.size, o.size / 2); g.restore(); }
    }
    g.restore();
  }
}
