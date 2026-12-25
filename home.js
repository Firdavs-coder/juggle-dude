// The website: a live juggler in the hero and the pickers below it.
const Home = (() => {
  const cv = $('live'), g = cv.getContext('2d'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches, fx = new FX();
  const PICK = [['gold', 'fire'], ['galaxy', 'galaxy'], ['volt', 'nature'], ['arctic', 'crystal'], ['street', 'rainbow'], ['lava', 'ember']]; let on = 0, run = true, seen = true, last = 0, t = .2, raf = 0;
  const N = RUN.n - 1, LOOP = N * 2, marks = [0, 15, 31, 47, 62, 77, 93, 109];
  const pos = s => { const p = (s * 30) % LOOP; return p <= N ? p : LOOP - p; };
  const ball = s => { const f = pos(s), i = Math.min(N - 1, f | 0), a = RUN.ball[i], b = RUN.ball[i + 1]; return { x: mix(a[0], b[0], f - i), y: mix(a[1], b[1], f - i), r: mix(a[2], b[2], f - i) }; };
  function draw(dt) {
    const w = cv.clientWidth, h = cv.clientHeight, d = Math.min(2, devicePixelRatio || 1); if (!w) return; if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
    const was = t; t += dt; const k = Math.max(w / 886, h / 1085), ox = w * .45 - 345 * k, oy = h - Math.min(1285, Math.max(1150, 215 + h / k)) * k; g.setTransform(1, 0, 0, 1, 0, 0); g.setTransform(k * d, 0, 0, k * d, clamp(ox, w - 886 * k, 0) * d, clamp(oy, h - 1572 * k, 0) * d); g.imageSmoothingQuality = 'high'; const bg = img['bg_session.webp']; if (bg && bg.naturalWidth) g.drawImage(bg, 0, 0, 886, 1572);
    const b = ball(t), [bi, f] = PICK[on];
    const i = Math.round(pos(t)), s = img[RUN.files[i / RUN.per | 0]]; if (s && s.naturalWidth) g.drawImage(s, i % RUN.per * RUN.w, 0, RUN.w, RUN.h, RUN.x, RUN.y, RUN.sw, RUN.sh);
    if (dt) { const p = was * 30 % LOOP, q = t * 30 % LOOP; fx.step(dt, f, b, .8, true); if (marks.some(m => q >= p ? m > p && m <= q : m > p || m <= q)) fx.burst(f, b, .8); }
    fx.back(g, f, b, .8); drawBall(g, bi, b, { turn: mul(turnBy(t * 2.2, t * .9, t * .7), SPIN0) }); fx.front(g, f, b, .8);
  }
  function tick(n) { raf = 0; if (!run || !seen) return; draw(Math.min(.05, (n - last) / 1000)); last = n; if (!calm) raf = requestAnimationFrame(tick); }
  const go = () => { if (!raf && run && seen) { last = performance.now(); raf = requestAnimationFrame(tick); } };
  const picks = $('picks'); picks.innerHTML = PICK.map(([b], i) => `<button data-i="${i}" aria-label="${nameOf(BALLS, b)}" class="${i ? '' : 'on'}"><img src="a/ball_${b}.webp" alt="" draggable="false"></button>`).join('');
  picks.onclick = e => { const b = e.target.closest('button'); if (!b) return; on = +b.dataset.i; fx.clear(); fx.burst(PICK[on][1], ball(t), .9); [...picks.children].forEach((c, i) => c.classList.toggle('on', i === on)); if (calm) draw(0); };
  Promise.all(['bg_session.webp', ...RUN.files, ].map(loadImg).concat(PICK.map(p => loadSkin(p[0])))).then(() => { draw(0); go(); }); const io = new IntersectionObserver(e => { seen = e[0].isIntersecting; go(); }); io.observe(cv); new ResizeObserver(() => draw(0)).observe(cv);
  $('ballgrid').innerHTML = BALLS.map(([id, n]) => `<button data-b="${id}"><img src="a/ball_${id}.webp" alt="" width="192" height="192" loading="lazy">${n}</button>`).join('');
  $('fxgrid').innerHTML = EFFECTS.slice(1).map(([id, n]) => `<button data-f="${id}"><img src="a/fx_${id}.webp" alt="" width="168" height="122" loading="lazy">${n}</button>`).join('');
  $('ctgrid').innerHTML = COUNTERS.map(([id, n]) => `<canvas width="360" height="270" role="img" aria-label="${n} counter" data-c="${id}"></canvas>`).join(''); $('ctgrid').querySelectorAll('canvas').forEach((c, i) => thumb(c, c.dataset.c, 7 + i * 9));
  $('ballgrid').onclick = e => { const b = e.target.closest('[data-b]'); if (b) openSample({ ball: b.dataset.b }); }; $('fxgrid').onclick = e => { const b = e.target.closest('[data-f]'); if (b) openSample({ fx: b.dataset.f }); }; $('trysample').onclick = () => openSample();
  return { sleep() { run = false; }, wake() { run = true; go(); } };
})();
window.Home = Home;
