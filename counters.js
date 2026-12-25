// Touch counters drawn on the video. Each is drawn at the origin, about 150 x 110 units, and returns its size.
const COUNTERS = [['normal','Normal'],['classic','Classic'],['odometer','Odometer'],['broadcast','Broadcast'],['comic','Comic'],['neonsign','Neon sign'],['molten','Molten'],['glitch','Glitch'],['graffiti','Graffiti'],['jelly','Jelly'],['coin','Gold coin'],['chalk','Chalkboard']];
const SANS = '-apple-system,"SF Pro Display",Inter,"Helvetica Neue",Arial,sans-serif';
const CFONT = { normal: '400 92px "Bebas Neue"', classic: '900 76px Archivo', odometer: '700 46px "Bebas Neue"', broadcast: 'italic 900 46px Archivo', comic: '400 74px Bangers', neonsign: '800 78px "Baloo 2"', molten: '900 80px Archivo', glitch: '900 74px Archivo', graffiti: '400 80px "Permanent Marker"', jelly: '800 86px "Baloo 2"', coin: '900 40px Archivo', chalk: '400 74px "Gochi Hand"' };
const loadFonts = id => Promise.all([CFONT[id], id === 'neonsign' && '400 25px Pacifico', '600 13px Inter'].filter(Boolean).map(f => document.fonts.load(f, '0123456789').catch(() => {}))).then(() => {});

// n: number, o: {text, pop: 1 at a touch falling to 0, clock, mile}
function drawCounter(g, id, n, o) {
  const s = String(Math.max(0, n)).padStart(2, '0'), up = o.text.toUpperCase(), low = o.text.toLowerCase(), pop = o.pop || 0, F = (CFONT[id] || CFONT.normal).replace(/("[^"]+"|Archivo|Bangers)$/, '$1,' + SANS);
  g.save(); g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.lineJoin = 'round'; let W = 0, H = 0;
  const w = (t, f) => { g.font = f; return g.measureText(t).width; };
  const small = (t, x, y, f = '600 13px Inter,' + SANS, c = '#fff', sp = 1.6) => { g.font = f; g.fillStyle = c; if ('letterSpacing' in g) g.letterSpacing = sp + 'px'; g.fillText(t, x, y); if ('letterSpacing' in g) g.letterSpacing = '0px'; };
  const grad = (y0, y1, ...c) => { const l = g.createLinearGradient(0, y0, 0, y1); c.forEach((v, i) => l.addColorStop(i / (c.length - 1), v)); return l; };
  const shade = (c, b, y = 0) => { const k = g.getTransform().a || 1; g.shadowColor = c; g.shadowBlur = b * k; g.shadowOffsetY = y * k; }, flat = () => { g.shadowColor = 'transparent'; g.shadowBlur = g.shadowOffsetX = g.shadowOffsetY = 0; };
  const bump = (cx, cy, k = .16) => { const z = 1 + pop * k; g.translate(cx, cy); g.scale(z, z); g.translate(-cx, -cy); };
  const plus = (x, y, c = '#ffdc55') => { if (pop <= 0) return; g.save(); g.globalAlpha = Math.min(1, pop * 2); g.font = '700 17px Inter,' + SANS; g.fillStyle = c; g.fillText('+1', x, y - (1 - pop) * 22); g.restore(); };
  if (id === 'odometer') {
    const N = s.length; W = N * 46 + 11; H = 98; shade('#0008', 14, 5); g.fillStyle = grad(0, 76, '#6b6e72', '#3b3d40', '#4d5054'); g.beginPath(); g.roundRect(0, 0, W, 76, 13); g.fill(); flat();
    [...s].forEach((c, i) => { const x = 7 + i * 46; g.save(); g.beginPath(); g.roundRect(x, 7, 43, 62, 7); g.clip(); g.fillStyle = grad(7, 69, '#0c0c0e', '#2b2c30', '#0c0c0e'); g.fillRect(x, 7, 43, 62);
      const p = String(Math.max(0, n - 1)).padStart(N, '0')[i], k = c !== p ? ease(1 - pop) : 1; g.font = F; g.textAlign = 'center'; g.fillStyle = i === N - 1 ? '#ffdc55' : '#fff'; g.fillText(c, x + 21.5, 55 + (1 - k) * 62); if (k < 1) g.fillText(p, x + 21.5, 55 - k * 62); g.restore(); });
    small(up, 3, 95);
  } else if (id === 'broadcast') {
    const nw = w(s, F) + 60, cw = 62; W = nw + cw + 12; H = 92; g.translate(12, 0); g.transform(1, 0, -.16, 1, 8, 0); shade('#0007', 12, 4); g.fillStyle = '#0f2146'; g.fillRect(0, 17, nw + cw, 58); flat(); g.fillStyle = '#ffdc55'; g.fillRect(-13, 17, 13, 58); g.fillRect(8, 0, w(up, '800 12px Inter,' + SANS) + 24, 20); g.fillStyle = '#1a3164'; g.fillRect(nw, 17, cw, 58);
    small(up, 18, 14.5, '800 12px Inter,' + SANS, '#0f2146', .8); g.save(); bump(nw / 2, 46, .1); g.font = F.replace('italic ', ''); g.fillStyle = '#fff'; g.fillText(s, 26, 62); g.restore(); small(o.clock || '00:00', nw + 11, 51, '600 15px Inter,' + SANS, '#cfe0ff', 0);
    if (pop > 0) { g.globalAlpha = Math.min(1, pop * 2); g.fillStyle = '#ffdc55'; g.fillRect(24, 75, 36, 18); small('+1', 33, 89, '800 13px Inter,' + SANS, '#0f2146', 0); }
  } else if (id === 'comic') {
    const nw = w(s, F); W = nw + 86; H = 142; const cx = W / 2, cy = 66; g.save(); bump(cx, cy, .2); g.beginPath(); for (let i = 0; i < 28; i++) { const a = i / 28 * TAU - .1, r = i % 2 ? .72 : 1 + (i * 7 % 5) * .03; g.lineTo(cx + Math.cos(a) * r * W * .54, cy + Math.sin(a) * r * 62); } g.closePath(); const q = g.createRadialGradient(cx, cy, 8, cx, cy, 80); q.addColorStop(0, '#ffe25a'); q.addColorStop(1, '#ff9a1e'); shade('#0008', 6, 4); g.fillStyle = q; g.fill(); flat(); g.strokeStyle = '#111'; g.lineWidth = 4; g.stroke();
    g.font = F; g.strokeStyle = '#111'; g.lineWidth = 13; g.strokeText(s, cx - nw / 2 + 2, 94); g.fillStyle = '#fff'; g.fillText(s, cx - nw / 2, 92); g.restore();
    const tw = w(up, '400 20px Bangers,' + SANS) + 22; g.save(); g.translate(cx, 128); g.rotate(-.05); g.fillStyle = '#fff'; g.strokeStyle = '#111'; g.lineWidth = 3; g.fillRect(-tw / 2, -14, tw, 28); g.strokeRect(-tw / 2, -14, tw, 28); g.textAlign = 'center'; g.fillStyle = '#111'; g.fillText(up, 0, 7); g.restore();
    if (pop > 0) { g.globalAlpha = Math.min(1, pop * 2); g.translate(W - 8, 22); g.rotate(.2); g.font = '400 32px Bangers,' + SANS; g.lineWidth = 7; g.strokeStyle = '#111'; g.strokeText('POW!', -24, 0); g.fillStyle = '#ff4a3d'; g.fillText('POW!', -24, 0); }
  } else if (id === 'neonsign') {
    const nw = w(s, F); W = nw + 14; H = 106; const f = 1 - pop * .35 * (Math.sin(pop * 60) > 0 ? 1 : 0); g.globalAlpha = f; g.font = F; g.strokeStyle = '#ff2fb4'; g.lineWidth = 6; shade('#ff2fb4', 18); g.strokeText(s, 6, 66); g.strokeText(s, 6, 66); flat(); g.strokeStyle = '#ffd6f2'; g.lineWidth = 2.6; g.strokeText(s, 6, 66); g.globalAlpha = 1;
    g.font = '400 25px Pacifico,cursive'; shade('#19d8c0', 12); g.fillStyle = '#b6fff5'; g.fillText(low, 8, 98); g.fillText(low, 8, 98); flat();
  } else if (id === 'molten') {
    const nw = w(s, F); W = nw + 8; H = 98; g.save(); bump(W / 2, 40); g.font = F; shade('#ff7a1a', 16); g.fillStyle = '#ff7a1a'; g.fillText(s, 3, 68); flat(); g.fillStyle = grad(10, 70, '#fff6cf', '#ffc25a', '#ff5a13'); g.fillText(s, 3, 68); g.restore(); shade('#ff7a1a', 8); small(up, 6, 92, undefined, '#ffe2b0', 2.4); flat(); plus(nw + 10, 40, '#ffc25a');
  } else if (id === 'glitch') {
    const nw = w(s, F); W = nw + 34; H = 108; const j = pop > 0 ? pop * 7 : 0, d = 3 + j; g.font = F; g.save(); g.globalCompositeOperation = 'lighter'; g.fillStyle = '#ff2d6f'; g.fillText(s, 17 - d, 72); g.fillStyle = '#18e0ff'; g.fillText(s, 17 + d, 72); g.restore(); g.fillStyle = '#effcff'; g.fillText(s, 17 + Math.sin(pop * 40) * j * .4, 72);
    if (pop > .1) { g.fillStyle = '#18e0ff'; g.fillRect(8, 34 + pop * 24, nw + 12, 3); g.fillStyle = '#ff2d6f'; g.fillRect(20, 52 - pop * 20, nw - 4, 2); }
    g.strokeStyle = '#18e0ff'; g.lineWidth = 2; for (const [x, y, a, b] of [[1, 1, 1, 1], [W - 1, 1, -1, 1], [1, 84, 1, -1], [W - 1, 84, -1, -1]]) { g.beginPath(); g.moveTo(x + a * 17, y); g.lineTo(x, y); g.lineTo(x, y + b * 17); g.stroke(); } small(up, 2, 104, '700 13px ui-monospace,Menlo,monospace', '#8df1ff', 1.4);
  } else if (id === 'graffiti') {
    const nw = w(s, F); W = nw + 22; H = 118; g.save(); g.rotate(-.08); g.translate(0, 8); g.save(); bump(W / 2, 46, .14); g.font = F; g.strokeStyle = '#1b0b1f'; g.lineWidth = 11; g.strokeText(s, 8, 74); g.fillStyle = grad(18, 78, '#ff3fa4', '#ff5e5e', '#ff9a1e'); g.fillText(s, 8, 74); g.fillStyle = '#ff9a1e'; for (const [x, h] of [[.22, 16], [.36, 27], [.72, 21]]) { g.beginPath(); g.roundRect(8 + nw * x, 66, 4.5, h, 2.2); g.fill(); } g.restore(); g.restore();
    g.save(); g.translate(W * .56, 104); g.rotate(.05); g.font = '400 16px "Permanent Marker",' + SANS; const tw = g.measureText(up).width + 20; g.fillStyle = '#f4f1e6'; g.fillRect(-tw / 2, -13, tw, 25); g.textAlign = 'center'; g.fillStyle = '#1b0b1f'; g.fillText(up, 0, 6); g.restore();
  } else if (id === 'jelly') {
    const nw = w(s, F); W = nw + 10; H = 104; g.save(); const q = Math.sin(pop * 14) * pop * .14; g.translate(W / 2, 74); g.scale(1 + q, 1 - q); g.translate(-W / 2, -74); g.font = F; shade('#0a2b6b', 8, 3); g.strokeStyle = '#0f3fae'; g.lineWidth = 6; g.strokeText(s, 5, 74); flat(); g.fillStyle = grad(14, 76, '#bfe6ff', '#3a97ff', '#1452d8'); g.fillText(s, 5, 74); g.globalAlpha = .55; g.save(); g.beginPath(); g.rect(0, 0, W, 38); g.clip(); g.fillStyle = '#fff'; g.globalAlpha = .28; g.fillText(s, 5, 74); g.restore(); g.restore(); shade('#0006', 6, 1); small(low, 8, 98, '700 17px "Baloo 2",' + SANS, '#fff', .2); flat();
  } else if (id === 'coin') {
    W = 126; H = 158; g.fillStyle = '#2fbf7a'; g.beginPath(); g.moveTo(26, 0); g.lineTo(50, 0); g.lineTo(76, 48); g.lineTo(50, 54); g.fill(); g.fillStyle = '#57e0a0'; g.beginPath(); g.moveTo(100, 0); g.lineTo(76, 0); g.lineTo(50, 48); g.lineTo(76, 54); g.fill();
    const cx = 63, cy = 97, z = Math.cos((1 - ease(1 - pop)) * Math.PI * 2); g.translate(cx, cy); g.scale(Math.max(.08, Math.abs(z)), 1); shade('#0008', 12, 5); let q = g.createRadialGradient(-18, -24, 4, 0, 0, 62); q.addColorStop(0, '#fff3b6'); q.addColorStop(.5, '#f3bd3a'); q.addColorStop(1, '#b67710'); g.fillStyle = q; g.beginPath(); g.arc(0, 0, 59, 0, TAU); g.fill(); flat(); g.strokeStyle = '#fbe08a'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, 51, 0, TAU); g.stroke(); g.strokeStyle = '#b8791a'; g.lineWidth = 1.5; g.beginPath(); g.arc(0, 0, 48, 0, TAU); g.stroke();
    g.textAlign = 'center'; g.font = F; g.fillStyle = '#fff0b0'; g.fillText(s, 1, 13.500); g.fillStyle = '#8a5407'; g.fillText(s, 0, 12); g.font = '800 10px Inter,' + SANS; g.fillText(up, 0, 30);
  } else if (id === 'chalk') {
    const nw = Math.max(w(s, F), 84); W = nw + 66; H = 128; shade('#0008', 14, 5); g.fillStyle = '#a8703a'; g.beginPath(); g.roundRect(0, 0, W, H, 7); g.fill(); flat(); const q = g.createRadialGradient(W * .3, H * .3, 5, W / 2, H / 2, W * .7); q.addColorStop(0, '#2f5a48'); q.addColorStop(1, '#1c3b2f'); g.fillStyle = q; g.fillRect(8, 8, W - 16, H - 16);
    g.textAlign = 'center'; g.font = F; g.fillStyle = '#f5f8f2'; g.fillText(s, W / 2, 66); g.strokeStyle = '#f5f8f2cc'; g.lineWidth = 2.6; g.lineCap = 'round'; const k = n % 5 || (n ? 5 : 0), x0 = W / 2 - 16; for (let i = 0; i < Math.min(4, k); i++) { g.beginPath(); g.moveTo(x0 + i * 10, 76); g.lineTo(x0 + i * 10 - 1.5, 94 - (i === k - 1 ? pop * 16 : 0)); g.stroke(); } if (k === 5) { g.beginPath(); g.moveTo(x0 - 7, 91); g.lineTo(x0 - 7 + 45 * (1 - pop), 91 - 13 * (1 - pop)); g.stroke(); } g.font = '400 20px "Gochi Hand",' + SANS; g.fillStyle = '#e8efe6'; g.fillText(low, W / 2, 113);
  } else {
    const cl = id === 'classic', nw = w(s, F); W = nw + 6; H = cl ? 92 : 98; g.save(); bump(W / 2, 40, .13); g.font = F; shade('#0009', 9, 2); g.fillStyle = cl ? grad(10, 66, '#d6ffe6', '#38e08a') : '#fff'; g.fillText(s, 2, cl ? 64 : 72); flat(); g.restore(); shade('#000a', 5, 1); small(up, 4, H - 4, undefined, '#fff', 1.8); flat(); plus(nw + 12, 42);
  }
  g.restore(); return [W, H];
}
