// Measures how the filmed ball turns, from the small pictures of its face: between two touches a ball keeps spinning the
// same way, so one spin is looked for that carries the pattern of each frame onto the next ones. Also reads where the
// light comes from, how bright the ball is, and how long the shutter was open.
const Spin = (() => {
  const Z = 40, at = i => (i + .5) / Z * 2 - 1;
  // the pattern without the shading: brightness and two colour differences
  function face(f) {
    if (!f) return null; const m = [0, 1, 2].map(() => new Float32Array(Z * Z).fill(NaN)), S = m.map(() => [0, 0, 0]); let n = 0, xx = 1e-6, yy = 1e-6; const P = [], top = [];
    for (let j = 0; j < Z; j++) for (let i = 0; i < Z; i++) { const k = (j * Z + i) * 3; if (!f[k]) continue; const x = at(i), y = at(j), r = f[k], g = f[k + 1], b = f[k + 2], v = [r * .3 + g * .59 + b * .11, r - g, g - b]; P.push([j * Z + i, x, y, v]); n++; xx += x * x; yy += y * y; top.push(v[0]); v.forEach((c, q) => { S[q][0] += c; S[q][1] += c * x; S[q][2] += c * y; }); }
    if (n < Z * Z * .25) return null; for (const [i, x, y, v] of P) v.forEach((c, q) => { m[q][i] = c - S[q][0] / n - S[q][1] / xx * x - S[q][2] / yy * y; });
    let dev = 0; for (const [i] of P) dev += m[0][i] ** 2 + m[1][i] ** 2 + m[2][i] ** 2; top.sort((a, b) => a - b);
    return { m, n, dev: Math.sqrt(dev / n), mean: S[0][0] / n, gx: S[0][1] / xx, gy: S[0][2] / yy, bright: top[top.length * .85 | 0] };
  }
  const dots = step => { const o = []; for (let y = -.9; y <= .9; y += step) for (let x = -.9; x <= .9; x += step) { const q = x * x + y * y; if (q < .84) o.push([x, y, Math.sqrt(1 - q)]); } return o; }, FEW = dots(.17), MANY = dots(.105);
  const pick = (m, x, y) => { const a = (x + 1) * .5 * Z - .5, b = (y + 1) * .5 * Z - .5, i = a | 0, j = b | 0, u = a - i, v = b - j, k = j * Z + i; return (m[k] * (1 - u) + m[k + 1] * u) * (1 - v) + (m[k + Z] * (1 - u) + m[k + Z + 1] * u) * v; };
  function like(A, B, M, D) { // how well face A, turned by M, matches face B
    let s = 0, aa = 0, bb = 0, n = 0; for (const [x, y, z] of D) { const X = M[0] * x + M[1] * y + M[2] * z, Y = M[3] * x + M[4] * y + M[5] * z, W = M[6] * x + M[7] * y + M[8] * z; if (W < .36) continue; const w = Math.min(z, W); let ok = 0; for (let q = 0; q < 3; q++) { const a = pick(A.m[q], x, y), b = pick(B.m[q], X, Y); if (a !== a || b !== b) break; s += a * b * w; aa += a * a * w; bb += b * b * w; ok = 1; } n += ok; }
    return n < D.length * .22 ? -.2 : s / Math.sqrt(aa * bb + 1);
  }
  const score = (w, P, D) => { let s = 0; for (const [A, B, dt] of P) s += like(A, B, turnBy(w[0] * dt, w[1] * dt, w[2] * dt), D); return s / P.length; };
  function solve(F, T, g, a, b) {
    const L = []; for (let i = a; i <= b; i++) if (F[i] && F[i].dev > 5 && (i === 0 || g[i] !== g[i - 1] || !L.length)) L.push(i);
    const pairs = (gap, max) => { const o = []; for (let q = 0; q + gap < L.length; q++) { const i = L[q], j = L[q + gap], dt = T[j] - T[i]; if (dt < .045 * gap + .03) o.push([F[i], F[j], dt]); } return o.length > max ? o.filter((_, k) => k % Math.ceil(o.length / max) === 0) : o; };
    const one = pairs(1, 7); if (one.length < 2) return null; const dt = one.reduce((s, p) => s + p[2], 0) / one.length, top = [];
    for (let x = -1.54; x < 1.6; x += .22) for (let y = -1.54; y < 1.6; y += .22) for (let z = -1.54; z < 1.6; z += .22) { if (x * x + y * y + z * z > 2.4) continue; const w = [x / dt, y / dt, z / dt], s = score(w, one, FEW) - .02 * Math.hypot(x, y, z); if (top.length < 6 || s > top[5][1]) { top.push([w, s]); top.sort((p, q) => q[1] - p[1]); if (top.length > 6) top.pop(); } }
    const climb = (w, P, D, from, to) => { let v = score(w, P, D); for (let d = from / dt; d > to / dt; d *= .55) for (let k = 0; k < 4; k++) { let moved = 0; for (let q = 0; q < 3; q++) for (const s of [d, -d]) { const u = w.slice(); u[q] += s; const c = score(u, P, D); if (c > v) { v = c; w = u; moved = 1; } } if (!moved) break; } return [w, v]; };
    const all = pairs(1, 14); let best = null; for (const [w] of top) { const r = climb(w, all, MANY, .12, .015); if (!best || r[1] > best[1]) best = r; }
    const far = [...pairs(1, 8), ...pairs(2, 8), ...pairs(3, 6)], r = climb(best[0], far, MANY, .04, .003); return { w: r[1] > best[1] - .25 ? r[0] : best[0], q: best[1] };
  }
  async function read(track, touches, breathe) {
    const T = track.t, n = T.length, F = track.raw.map(p => p && !p.soft ? face(p.face) : null), cut = [0, ...touches.map(x => { let i = 0; while (i < n - 1 && T[i + 1] <= x + 1e-4) i++; return i; }), n - 1], parts = [];
    for (let q = 0; q < cut.length - 1; q++) { let a = cut[q], b = cut[q + 1]; if (b <= a) continue; if (q) a++; const s = b - a > 2 ? solve(F, T, track.group, Math.min(a, b), b) : null; parts.push({ a: cut[q], b, w: s && s.q > .42 ? s.w : null, q: s ? s.q : 0 }); if (breathe) await breathe(q / cut.length); }
    // no pattern to follow (a plain or blurred ball): a gentle spin in the direction it flies
    const known = parts.filter(p => p.w), usual = known.length ? known.map(p => Math.hypot(...p.w)).sort((a, b) => a - b)[known.length >> 1] : 5;
    parts.forEach((p, i) => { if (p.w) return; const A = track.raw[p.a], B = track.raw[p.b], dx = A && B ? (B.x - A.x) / A.r : 0; const v = [i % 2 ? 1 : .8, .25 * Math.sign(dx || 1), .5 * clamp(dx, -1, 1)], l = Math.hypot(...v); p.w = v.map(c => c / l * clamp(usual, 2, 9)); p.guess = 1; });
    // light, averaged over about two thirds of a second
    const light = []; for (let i = 0; i < n; i++) { let s = 0, x = 0, y = 0, e = 0, a = [0, 0, 0], m = 0; for (let j = Math.max(0, i - 10); j <= Math.min(n - 1, i + 10); j++) { const f = F[j], R = track.raw[j]; if (!f || !R) continue; s++; x += f.gx / Math.max(40, f.mean); y += f.gy / Math.max(40, f.mean); e += f.bright; if (R.air) { m++; R.air.forEach((c, k) => a[k] += c); } } light.push(s ? [x / s, y / s, e / s, ...(m ? a.map(c => c / m) : [110, 110, 110])] : null); }
    // shutter: a moving ball has a soft edge in front and behind, and a crisp one at its sides
    const V = []; for (let i = 1; i < n - 1; i++) { const p = track.raw[i], a = track.raw[i - 1], b = track.raw[i + 1]; if (!p || !a || !b || !p.rim || p.soft) continue; const dx = (b.x - a.x) / 2, dy = (b.y - a.y) / 2, d = Math.hypot(dx, dy); if (d < p.r * .3) continue; let f = 0, fn = 0, s = 0, sn = 0; p.rim.forEach((v, k) => { if (v < 0) return; const c = Math.abs(Math.cos((k * 4 + 1.5) / 48 * TAU) * dx + Math.sin((k * 4 + 1.5) / 48 * TAU) * dy) / d; if (c > .8) { f += v; fn++; } else if (c < .5) { s += v; sn++; } }); if (fn < 3 || sn < 3) continue; const q = (f / fn) / (s / sn + .01); V.push(q > .85 ? .08 : clamp(.07 * p.r / Math.max(.05, q) / d, .05, .6)); }
    V.sort((a, b) => a - b); return { parts, light, shutter: V.length > 4 ? V[V.length >> 1] : .25 };
  }
  return { read, face };
})();
