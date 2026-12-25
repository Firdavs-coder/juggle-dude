// The new ball: a real sphere, worked out point by point, with its own surface all the way round, seams with depth and
// light from the scene. Needs no graphics card, so the preview and the export look the same on every device.
const SKIN = {
  gold: { metal: .85, gloss: .9 }, prism: { gloss: .5 }, wave: { gloss: .35 }, original: { gloss: .3 }, night: { gloss: .5 }, metal: { metal: 1, gloss: 1 }, lava: { gloss: .1, glow: 1.1 }, pearl: { gloss: .7 }, volt: { gloss: .12 },
  chrome: { gloss: .7, metal: .35 }, arctic: { gloss: .55 }, neon: { gloss: .45, glow: 1 }, stealth: { gloss: .4 }, crimson: { gloss: .4 }, elite: { gloss: .4 }, galaxy: { gloss: .7, glow: .55 }, street: { gloss: .35 }, aurora: { gloss: .5 }, classic: { gloss: .45 },
};
const skins = {}, FACES = [[[0, 0, 1], [0, 1, 0]], [[0, 0, -1], [0, 1, 0]], [[1, 0, 0], [0, 0, 1]], [[1, 0, 0], [0, 0, -1]], [[-1, 0, 0], [0, 1, 0]], [[1, 0, 0], [0, 1, 0]]];
function loadSkin(id) {
  if (skins[id]) return skins[id].ready; const k = skins[id] = { mips: null };
  return k.ready = loadImg(`skin_${id}.webp`).then(im => {
    if (!im.naturalWidth) { delete skins[id]; return; } const S = im.naturalHeight / 2, c = document.createElement('canvas'); c.width = S * 6; c.height = S * 2; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); const px = g.getImageData(0, 0, S * 6, S * 2).data; k.mips = [];
    let col = new Float32Array(S * S * 18), hi = new Float32Array(S * S * 6);
    for (let f = 0; f < 6; f++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const a = (y * S * 6 + f * S + x) * 4, b = a + S * S * 24, o = (f * S + y) * S + x; for (let q = 0; q < 3; q++) col[o * 3 + q] = (px[a + q] / 255) ** 2; hi[o] = px[b] / 255; }
    for (let s = S; s >= 16; s >>= 1) {
      // six numbers a point: colour (squared, so light adds up right) and which way the surface leans
      const t = new Float32Array(s * s * 36), K = 1.5 * s / 256; for (let f = 0; f < 6; f++) { const [U, V] = FACES[f]; for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { const o = (f * s + y) * s + x, h = (a, b) => hi[(f * s + clamp(y + b, 0, s - 1)) * s + clamp(x + a, 0, s - 1)], du = (h(1, 0) - h(-1, 0)) * K, dv = (h(0, 1) - h(0, -1)) * K; for (let q = 0; q < 3; q++) { t[o * 6 + q] = col[o * 3 + q]; t[o * 6 + 3 + q] = du * U[q] + dv * V[q]; } } }
      k.mips.push([s, t]); const z = s >> 1, c2 = new Float32Array(z * z * 18), h2 = new Float32Array(z * z * 6); for (let f = 0; f < 6; f++) for (let y = 0; y < z; y++) for (let x = 0; x < z; x++) { const o = (f * z + y) * z + x, a = (f * s + y * 2) * s + x * 2; for (const b of [a, a + 1, a + s, a + s + 1]) { h2[o] += hi[b] / 4; for (let q = 0; q < 3; q++) c2[o * 3 + q] += col[b * 3 + q] / 4; } } col = c2; hi = h2;
    }
  });
}
/* turning: 3 x 3 matrices as nine numbers, screen axes: x right, y down, z towards the viewer */
const SPIN0 = [.82, -.31, .48, .42, .89, -.14, -.39, .32, .86];
const mul = (a, b) => { const o = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]; return o; };
function turnBy(x, y, z) { const a = Math.hypot(x, y, z); if (a < 1e-9) return [1, 0, 0, 0, 1, 0, 0, 0, 1]; x /= a; y /= a; z /= a; const c = Math.cos(a), s = Math.sin(a), k = 1 - c; return [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k]; }

const LIGHT = { x: -.35, y: -.62, z: .7, key: 1, fill: .55, warm: [1, 1, 1], floor: [.3, .36, .22] };
const orb = document.createElement('canvas'); let orbData = null;
function paintOrb(id, D, M, L) {
  const s = skins[id]; if (!s || !s.mips) return null; const m = SKIN[id] || {}, metal = m.metal || 0, gloss = m.gloss ?? .4, glow = m.glow || 0; D = clamp(Math.ceil(D), 8, 400);
  let mip = s.mips[0]; for (const q of s.mips) if (q[0] >= D * .56) mip = q; const [S, T] = mip, W = D + 2; if (orb.width !== W) { orb.width = orb.height = W; orbData = null; } const g = orb.getContext('2d', { willReadFrequently: true }); orbData = orbData || g.createImageData(W, W); const px = orbData.data; px.fill(0);
  const back = v => [M[0] * v[0] + M[3] * v[1] + M[6] * v[2], M[1] * v[0] + M[4] * v[1] + M[7] * v[2], M[2] * v[0] + M[5] * v[1] + M[8] * v[2]], n = Math.hypot(L.x, L.y, L.z) || 1, l = back([L.x / n, L.y / n, L.z / n]), e = back([0, 0, 1]), hx = l[0] + e[0], hy = l[1] + e[1], hz = l[2] + e[2], hn = Math.hypot(hx, hy, hz) || 1, up = back([0, -.94, .34]), R = D / 2, C = W / 2, key = L.key, fill = L.fill, w = L.warm, fl = L.floor;
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
    const X = (i + .5 - C) / R, Y = (j + .5 - C) / R, q = X * X + Y * Y; if (q > 1.08) continue; const far = Math.sqrt(q), al = clamp((1 - far) * R + .5, 0, 1); if (al <= 0) continue; const k = far > .999 ? .999 / far : 1, x = X * k, y = Y * k, z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
    const a = M[0] * x + M[3] * y + M[6] * z, b = M[1] * x + M[4] * y + M[7] * z, c = M[2] * x + M[5] * y + M[8] * z, A = Math.abs(a), B = Math.abs(b), G = Math.abs(c); let f, u, v;
    if (A >= B && A >= G) { v = b / A; if (a > 0) { f = 0; u = c / A; } else { f = 1; u = -c / A; } } else if (B >= G) { u = a / B; if (b > 0) { f = 2; v = c / B; } else { f = 3; v = -c / B; } } else { v = b / G; if (c > 0) { f = 4; u = -a / G; } else { f = 5; u = a / G; } }
    let U = (u + 1) * .5 * S - .5, V = (v + 1) * .5 * S - .5; U = U < 0 ? 0 : U > S - 1.001 ? S - 1.001 : U; V = V < 0 ? 0 : V > S - 1.001 ? S - 1.001 : V; const iu = U | 0, iv = V | 0, fu = U - iu, fv = V - iv, o = ((f * S + iv) * S + iu) * 6, p = S * 6, k0 = (1 - fu) * (1 - fv), k1 = fu * (1 - fv), k2 = (1 - fu) * fv, k3 = fu * fv;
    const r0 = T[o] * k0 + T[o + 6] * k1 + T[o + p] * k2 + T[o + p + 6] * k3, r1 = T[o + 1] * k0 + T[o + 7] * k1 + T[o + p + 1] * k2 + T[o + p + 7] * k3, r2 = T[o + 2] * k0 + T[o + 8] * k1 + T[o + p + 2] * k2 + T[o + p + 8] * k3;
    let N0 = a - (T[o + 3] * k0 + T[o + 9] * k1 + T[o + p + 3] * k2 + T[o + p + 9] * k3), N1 = b - (T[o + 4] * k0 + T[o + 10] * k1 + T[o + p + 4] * k2 + T[o + p + 10] * k3), N2 = c - (T[o + 5] * k0 + T[o + 11] * k1 + T[o + p + 5] * k2 + T[o + p + 11] * k3); const nn = 1 / Math.sqrt(N0 * N0 + N1 * N1 + N2 * N2); N0 *= nn; N1 *= nn; N2 *= nn;
    const ln = N0 * l[0] + N1 * l[1] + N2 * l[2], dif = ln > -.12 ? (ln + .12) / 1.12 : 0, un = (N0 * up[0] + N1 * up[1] + N2 * up[2]) * .5 + .5, vn = Math.max(0, N0 * e[0] + N1 * e[1] + N2 * e[2]), fre = (1 - vn) ** 4, hd = Math.max(0, (N0 * hx + N1 * hy + N2 * hz) / hn); let sp = hd * hd; sp *= sp; sp *= sp; sp *= sp; sp *= sp; const shine = (sp * .30 + (sp * sp * sp) * .55) * gloss * key, body = key * dif * .82, sky = fill * un, gr = fill * (1 - un) * .9, edge = .80 + .20 * Math.min(1, vn * 2.2);
    let c0 = r0 * (body * w[0] + sky + gr * fl[0] * 1.6), c1 = r1 * (body * w[1] + sky + gr * fl[1] * 1.6), c2 = r2 * (body * w[2] + sky * 1.04 + gr * fl[2] * 1.6);
    if (metal) { const d2 = 2 * vn, re = d2 * (N0 * up[0] + N1 * up[1] + N2 * up[2]) - (e[0] * up[0] + e[1] * up[1] + e[2] * up[2]), rl = Math.max(0, d2 * ln - (e[0] * l[0] + e[1] * l[1] + e[2] * l[2])), h = re < -.3 ? 0 : re > .2 ? 1 : (re + .3) / .5, env = (fill * (.75 + .9 * Math.max(0, re)) + key * .28) * h, lo = (fill * .55 + key * .16) * (1 - h) * (1 + re * .55), hot = key * (rl ** 6 * .5 + rl ** 60 * 2.2) + fill * .7 * Math.exp(-(((re - .58) / .10) ** 2)) + fill * .35 * Math.exp(-(((re + .55) / .12) ** 2)); const m0 = r0 * 1.25 * (env + hot + lo * (.82 + fl[0] * .6)), m1 = r1 * 1.25 * (env + hot + lo * (.82 + fl[1] * .6)), m2 = r2 * 1.25 * (env + hot + lo * (.82 + fl[2] * .6)); c0 += (m0 - c0) * metal; c1 += (m1 - c1) * metal; c2 += (m2 - c2) * metal; }
    const rf = fre * (.10 + .22 * gloss) * (fill * un + key * .12); c0 = c0 * edge + shine + rf; c1 = c1 * edge + shine + rf; c2 = c2 * edge + shine + rf; if (glow) { const mx = Math.max(r0, r1, r2), gq = glow * Math.min(1, mx * 1.6) * mx; c0 += r0 * gq; c1 += r1 * gq; c2 += r2 * gq; }
    const t = (j * W + i) * 4, tone = v => v < .7 ? v : .7 + .3 * (1 - Math.exp(-(v - .7) / .3)); px[t] = Math.sqrt(tone(c0)) * 255; px[t + 1] = Math.sqrt(tone(c1)) * 255; px[t + 2] = Math.sqrt(tone(c2)) * 255; px[t + 3] = al * 255;
  }
  g.putImageData(orbData, 0, 0); return orb;
}
// vx, vy: how far the ball moves while the camera's shutter is open, in the same units as b
function drawBall(g, id, b, { turn = SPIN0, vx = 0, vy = 0, light = LIGHT } = {}) {
  if (b.r < 1) return; const k = g.getTransform().a || 1, c = paintOrb(id, b.r * 2 * k, turn, light); if (!c) return;
  const R = b.r * c.width / (c.width - 2), d = Math.hypot(vx, vy), n = d * k > 2 ? clamp(Math.ceil(d * k / 2.5), 2, 14) : 1; g.save(); g.imageSmoothingQuality = 'high';
  for (let i = 0; i < n; i++) { const q = n > 1 ? (i + .5) / n - .5 : 0; g.globalAlpha = 1 / (i + 1); g.drawImage(c, b.x + vx * q - R, b.y + vy * q - R, R * 2, R * 2); } g.restore();
}
