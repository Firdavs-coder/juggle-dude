// The editor: open a clip, preview it with the chosen look, fix the tracking, export.
const $ = id => document.getElementById(id), vid = $('vid');
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('jd:' + k)) ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('jd:' + k, JSON.stringify(v)); } catch (e) {} } };
const svg = (p, w = 22) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const ICON = { x: svg('<path d="m6 6 12 12M18 6 6 18"/>'), undo: svg('<path d="M8.500 5 4 9.500 8.500 14M4.500 9.500H15a5 5 0 0 1 0 10h-3"/>'), redo: svg('<path d="M15.500 5 20 9.500 15.500 14M19.500 9.500H9a5 5 0 0 0 0 10h3"/>'), play: svg('<path d="M8 5v14l11-7z" fill="currentColor"/>'), pause: svg('<path d="M8.500 5v14M15.500 5v14" stroke-width="4" stroke-linecap="butt"/>'), prev: svg('<path d="M15 5.500 8.500 12l6.500 6.500"/>'), next: svg('<path d="M9 5.500 15.500 12 9 18.500"/>') };
for (const [id, i] of [['exit', 'x'], ['undo', 'undo'], ['redo', 'redo'], ['play', 'play'], ['prev', 'prev'], ['next', 'next']]) $(id).innerHTML = ICON[i];
let toastT; const toast = (s, ms = 3600) => { $('toast').textContent = s; $('toast').classList.add('go'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('go'), ms); };
let tipT; const tip = s => { $('tip').textContent = s; $('tip').classList.add('go'); clearTimeout(tipT); tipT = setTimeout(() => $('tip').classList.remove('go'), 4200); };
const nameOf = (l, id) => (l.find(x => x[0] === id) || [])[1];

const Editor = (() => {
  const cv = $('view'), g = cv.getContext('2d', { alpha: false }), line = $('line'), lg = line.getContext('2d'), MAX = 60;
  let clip = null, track = null, path = null, scene = null, url = null, job = 0, tab = 'ball', t = 0, playing = false, fixing = false, comparing = false, pick = -1, past = [], future = [], snap = '';
  let st = { look: { ...LOOK }, touches: [], fixes: {}, a: 0, b: 1 };
  const saved = store.get('look2', {}); for (const k in LOOK) if (typeof saved[k] === typeof LOOK[k]) st.look[k] = saved[k];
  if (st.look.ball !== 'none' && !nameOf(BALLS, st.look.ball)) st.look.ball = 'gold'; if (st.look.size === 1.12) st.look.size = LOOK.size; if (!FXDEF[st.look.fx]) st.look.fx = 'none'; if (!nameOf(COUNTERS, st.look.counter)) st.look.counter = 'normal'; if (!nameOf(FORMATS, st.look.fmt)) st.look.fmt = 'src';

  /* ---------- open ---------- */
  async function open(file, name, preset) {
    const me = ++job, alive = () => me === job; stop(); if (preset) Object.assign(st.look, preset);
    show(true); $('fname').textContent = name; busy('Opening your video', 0, '');
    try {
      const c = await openClip(file, name); if (!alive()) return;
      if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(file); vid.src = url; vid.load();
      if (c.dur > MAX + 1) { const at = await choosePart(c); if (!alive() || at === null) return at === null && close(); c.from = at; c.to = Math.min(c.dur, at + MAX); }
      Sound.fetchAll(); const film = $('film').getContext('2d'); film.clearRect(0, 0, 960, 96); let seen = 0;
      const tr = await trackClip(c, (p, s, f) => { if (!alive()) return; busy(s, p, f ? `${++seen} frames checked` : ''); }, alive, film); if (!alive() || !tr) return;
      if (!tr.t.length) throw new ClipError('No frames could be read from that video.');
      clip = c; track = tr; pick = -1; st.fixes = {}; st.a = c.from; st.b = Math.min(c.to, tr.t[tr.t.length - 1] + 1 / 30); path = makePath(); st.touches = path.touches(); past = []; future = []; snap = JSON.stringify(st);
      fixing = false; $('fix').setAttribute('aria-pressed', false); $('fix').classList.remove('on'); $('fixbar').hidden = true;
      await Promise.all([loadFonts(st.look.counter), loadSkin(st.look.ball === 'none' ? 'gold' : st.look.ball)]); if (!alive()) return;
      remake(); $('busy').hidden = true; layout(); seek(st.a); panel(); hist();
      if (!path.found) toast('No ball was found in this clip. Turn on Fix ball to place it by hand, or try a clip where the ball is bigger and in view.', 8000);
      else if (path.share < .6) toast(`The ball was found in ${Math.round(path.share * 100)}% of the frames. Use Fix ball where it slips.`, 6500);
      else { if (st.look.show) tip('Drag the counter to move it'); play(); }
    } catch (e) { if (!alive()) return; console.warn(e); close(); toast(e instanceof ClipError ? e.message : 'Something went wrong while reading that video. Try again, or try another clip.', 9000); }
  }
  function choosePart(c) {
    return new Promise(ok => { $('busy').hidden = true; $('cut').hidden = false; const v = $('cutv'), r = $('cutr'); v.src = url; r.max = Math.max(0, c.dur - MAX); r.value = 0; const say = () => { v.currentTime = +r.value; r.style.setProperty('--v', r.value / r.max * 100 + '%'); $('cuts').textContent = `The clip is ${stamp(c.dur)} long. You can edit ${MAX} seconds: ${stamp(+r.value)} to ${stamp(+r.value + MAX)}.`; }; r.oninput = say; say();
      const end = x => { $('cut').hidden = true; v.removeAttribute('src'); v.load(); ok(x); if (x !== null) $('busy').hidden = false; }; $('cutok').onclick = () => end(+r.value); $('cutx').onclick = () => end(null); });
  }
  const busy = (h, p, s) => { $('busy').hidden = false; $('bt').textContent = h; $('bp').style.width = p * 100 + '%'; $('bs').textContent = s; };
  const makePath = () => { const p = new Path(track, st.fixes); p.lum = track.lum; return p; };
  function remake() { scene = new Scene(clip, path, st.touches, st.look); scene.first = st.a; }
  function show(on) { $('editor').hidden = !on; document.body.classList.toggle('editing', on); if (!on) window.Home && Home.wake(); else window.Home && Home.sleep(); }
  function close() { job++; stop(); clip = scene = null; vid.removeAttribute('src'); vid.load(); if (url) { URL.revokeObjectURL(url); url = null; } $('busy').hidden = $('cut').hidden = $('out').hidden = true; show(false); }

  /* ---------- history ---------- */
  function commit() { const s = JSON.stringify(st); if (s === snap) return; past.push(snap); if (past.length > 80) past.shift(); future = []; snap = s; store.set('look2', st.look); hist(); if (playing) sound(); }
  function restore(s) { snap = s; st = JSON.parse(s); path = makePath(); pick = -1; if (st.look.ball !== 'none') loadSkin(st.look.ball).then(paint); loadFonts(st.look.counter).then(paint); remake(); layout(); panel(); hist(); if (t < st.a || t > st.b) seek(st.a); if (playing) sound(); }
  const undo = () => { if (past.length) { future.push(snap); restore(past.pop()); } }, redo = () => { if (future.length) { past.push(snap); restore(future.pop()); } };
  const hist = () => { $('undo').disabled = !past.length; $('redo').disabled = !future.length; };

  /* ---------- playback ---------- */
  const rv = 'requestVideoFrameCallback' in HTMLVideoElement.prototype; let loopOn = false;
  function onFrame(now, m) { loopOn = false; if (!clip) return; const mt = m ? m.mediaTime : vid.currentTime; if (playing || Math.abs(mt - t) < .2 || !m) { t = clamp(mt, st.a, st.b); } if (playing && (mt >= st.b - .02 || vid.ended)) { wrap(); return; } paint(); listen(); }
  function listen() { if (loopOn) return; if (rv) { loopOn = true; vid.requestVideoFrameCallback(onFrame); } else if (playing) { loopOn = true; requestAnimationFrame(() => onFrame()); } }
  function wrap() { seek(st.a); vid.play().then(sound, () => {}); }
  function seek(v) { t = clamp(v, st.a, st.b); vid.currentTime = Math.min(t + .002, Math.max(0, (vid.duration || 1e9) - .001)); listen(); lineDraw(); clock(); if (playing) sound(); }
  vid.addEventListener('seeked', () => { if (clip && !playing) paint(); }); vid.addEventListener('loadeddata', () => { if (clip) paint(); }); vid.addEventListener('ended', () => playing && wrap());
  function sound() { if (!playing) return Sound.stop(); const L = st.look; vid.volume = clamp(L.orig, 0, 1); vid.muted = L.orig <= 0; Sound.play(t, st.b, L, st.touches, st.a, () => playing && clip ? { t: vid.currentTime } : null); }
  function play() { if (!clip) return; if (playing) return stop(); playing = true; $('play').innerHTML = ICON.pause; $('play').setAttribute('aria-label', 'Pause'); Sound.wake(); if (t >= st.b - .06) seek(st.a); vid.play().then(sound, () => stop()); listen(); }
  function stop() { playing = false; vid.pause(); Sound.stop(); $('play').innerHTML = ICON.play; $('play').setAttribute('aria-label', 'Play'); }
  const frame = d => { if (!clip) return; stop(); const T = path.t, i = clamp(path.idx(t + .004) + d, 0, T.length - 1); seek(T[i]); };

  /* ---------- picture ---------- */
  const stamp = s => `${s / 60 | 0}:${String(s % 60 | 0).padStart(2, '0')}`;
  const clock = () => { $('time').innerHTML = `${stamp(t - st.a)}.${((t - st.a) % 1 * 10) | 0} <s>/ ${stamp(st.b - st.a)}</s>`; };
  function paint() {
    if (!scene || !cv.width) return; const w = cv.width, h = cv.height, src = q => { try { q.drawImage(vid, 0, 0, clip.W, clip.H); } catch (e) {} };
    const v = scene.draw(g, w, h, t, src, { aim: fixing || comparing }); if (fixing) aim(v); lineDraw(); clock();
  }
  function layout() {
    if (!clip) return; const S = $('stage'), [ow, oh] = outSize(clip, st.look, 4000), k = Math.min(S.clientWidth / ow, S.clientHeight / oh), w = Math.floor(ow * k), h = Math.floor(oh * k), d = Math.min(2, devicePixelRatio || 1, 1440 / Math.max(w, 1));
    Object.assign(cv.style, { width: w + 'px', height: h + 'px', left: (S.clientWidth - w) / 2 + 'px', top: (S.clientHeight - h) / 2 + 'px' }); cv.width = Math.max(2, w * d | 0); cv.height = Math.max(2, h * d | 0); line.width = line.clientWidth * Math.min(2, devicePixelRatio || 1); line.height = line.clientHeight * Math.min(2, devicePixelRatio || 1); paint();
  }
  new ResizeObserver(() => layout()).observe($('stage'));

  // drag the counter on the picture
  { let d = null; const at = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
    const hit = p => { const b = scene && scene.box; if (!b) return false; const x = p[0] * cv.width, y = p[1] * cv.height, m = 14; return x > b[0] - m && y > b[1] - m && x < b[0] + b[2] + m && y < b[1] + b[3] + m; };
    cv.addEventListener('pointerdown', e => { if (!scene || fixing) return; const p = at(e); if (hit(p)) { d = { p, x: st.look.cx, y: st.look.cy }; cv.setPointerCapture(e.pointerId); } else play(); });
    cv.addEventListener('pointermove', e => { if (!scene) return; const p = at(e); if (!d) { cv.style.cursor = !fixing && hit(p) ? 'grab' : ''; return; } const b = scene.box; st.look.cx = clamp(d.x + p[0] - d.p[0], .01, Math.max(.01, .99 - b[2] / cv.width)); st.look.cy = clamp(d.y + p[1] - d.p[1], .01, Math.max(.01, .99 - b[3] / cv.height)); if (!playing) paint(); });
    for (const n of ['pointerup', 'pointercancel']) cv.addEventListener(n, () => { if (d) { d = null; commit(); } }); }
  { const b = $('orig'), on = v => { comparing = v; b.classList.toggle('on', v); paint(); }; b.addEventListener('pointerdown', e => { b.setPointerCapture(e.pointerId); on(true); }); for (const n of ['pointerup', 'pointercancel']) b.addEventListener(n, () => on(false)); b.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); on(true); } }); b.addEventListener('keyup', () => on(false)); b.addEventListener('blur', () => comparing && on(false)); }

  /* ---------- placing the ball by hand ---------- */
  let av = null;
  function aim(v) {
    av = v; const r = $('ring'), b = path.ball(path.t[path.idx(t + .004)]), z = cv.clientWidth / v.w, q = b || { x: v.x + v.w / 2, y: v.y + v.h / 2, r: Math.min(clip.W, clip.H) * .06 }; r.hidden = false; r.style.opacity = b ? 1 : .5;
    Object.assign(r.style, { width: q.r * 2 * z + 'px', height: q.r * 2 * z + 'px', left: cv.offsetLeft + (q.x - v.x - q.r) * z + 'px', top: cv.offsetTop + (q.y - v.y - q.r) * z + 'px' }); r.q = q; $('unfix').disabled = !st.fixes[path.idx(t + .004)];
  }
  function setFix(f) { const i = path.idx(t + .004); if (f) st.fixes[i] = f; else delete st.fixes[i]; path = makePath(); remake(); paint(); }
  { const r = $('ring'); let d = null;
    r.addEventListener('pointerdown', e => { e.preventDefault(); d = { x: e.clientX, y: e.clientY, q: { ...r.q }, size: e.target.tagName === 'I' }; r.setPointerCapture(e.pointerId); });
    r.addEventListener('pointermove', e => { if (!d) return; const z = av.w / cv.clientWidth, dx = (e.clientX - d.x) * z, dy = (e.clientY - d.y) * z, m = Math.min(clip.W, clip.H); setFix(d.size ? { x: d.q.x, y: d.q.y, r: clamp(d.q.r + (dx + dy) / 1.400, m * .01, m * .35) } : { x: clamp(d.q.x + dx, 0, clip.W), y: clamp(d.q.y + dy, 0, clip.H), r: d.q.r }); });
    for (const n of ['pointerup', 'pointercancel']) r.addEventListener(n, () => { if (d) { d = null; commit(); } }); }
  $('fix').onclick = () => { fixing = !fixing; stop(); $('fix').classList.toggle('on', fixing); $('fix').setAttribute('aria-pressed', fixing); $('fixbar').hidden = !fixing; $('ring').hidden = !fixing; $('fix').textContent = fixing ? 'Done' : 'Fix ball'; layout(); };
  $('gone').onclick = () => { setFix({ gone: 1 }); commit(); }; $('unfix').onclick = () => { setFix(null); commit(); };

  /* ---------- timeline ---------- */
  const span = () => [clip.from, Math.max(clip.from + .1, Math.min(clip.to, path.t[path.t.length - 1] + 1 / 30))];
  const PAD = 14, X = (v, w) => { const [a, b] = span(); return PAD + (v - a) / (b - a) * (w - PAD * 2); };
  let base = null;
  function lineDraw() {
    if (!clip || !line.width) return; const k = line.width / line.clientWidth, w = line.clientWidth, h = line.clientHeight, fh = h * .54, q = lg; q.setTransform(k, 0, 0, k, 0, 0); q.clearRect(0, 0, w, h);
    const n = track.tn, tw = (w - PAD * 2) / n, sh = Math.min(96, track.tw / Math.max(tw / fh, .01)); q.save(); q.beginPath(); q.roundRect(PAD, 0, w - PAD * 2, fh, 9); q.clip();
    for (let i = 0; i < n; i++) { const need = tw / fh, have = track.tw / 96; let sw = track.tw, hh = 96; if (need > have) hh = track.tw / need; else sw = 96 * need; q.drawImage(track.thumbs, i * track.tw + (track.tw - sw) / 2, (96 - hh) / 2, sw, hh, PAD + i * tw, 0, tw + .5, fh); }
    const A = X(st.a, w), B = X(st.b, w); q.fillStyle = '#0e0d0ac8'; q.fillRect(0, 0, A, fh); q.fillRect(B, 0, w, fh); q.restore();
    // height of the ball
    let lo = 1e9, hi = -1e9; path.y.forEach((v, i) => { if (path.on[i]) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }); const y0 = fh + 7, y1 = h - 15, Y = v => y0 + (v - lo) / Math.max(1, hi - lo) * (y1 - y0);
    q.lineWidth = 1.6; q.lineJoin = 'round'; q.strokeStyle = '#ffffff70'; q.beginPath(); let on = 0; for (let i = 0; i < path.t.length; i++) { if (!path.on[i]) { on = 0; continue; } q[on ? 'lineTo' : 'moveTo'](X(path.t[i], w), Y(path.y[i])); on = 1; } q.stroke();
    st.touches.forEach((v, i) => { const x = X(v, w), s = i === pick; q.fillStyle = v < st.a || v > st.b ? '#ffffff40' : s ? '#fff' : '#ffd22e'; q.beginPath(); q.arc(x, h - 7, s ? 6.5 : 4, 0, TAU); q.fill(); });
    q.strokeStyle = '#ffd22e'; q.lineWidth = 3; q.beginPath(); q.moveTo(A, 1.5); q.lineTo(B, 1.5); q.moveTo(A, fh - 1.5); q.lineTo(B, fh - 1.5); q.stroke(); q.fillStyle = '#ffd22e'; q.beginPath(); q.roundRect(A - 13, 0, 13, fh, [8, 0, 0, 8]); q.roundRect(B, 0, 13, fh, [0, 8, 8, 0]); q.fill(); q.fillStyle = '#17130a'; q.fillRect(A - 7.500, fh / 2 - 8, 2, 16); q.fillRect(B + 5.500, fh / 2 - 8, 2, 16);
    const P = X(t, w); q.fillStyle = '#fff'; q.shadowColor = '#000'; q.shadowBlur = 5; q.beginPath(); q.roundRect(P - 1.5, -2, 3, h - 12, 1.5); q.fill(); q.shadowBlur = 0; line.setAttribute('aria-valuemax', (st.b - st.a).toFixed(1)); line.setAttribute('aria-valuenow', (t - st.a).toFixed(1));
  }
  { let d = null; const at = e => { const r = line.getBoundingClientRect(), [a, b] = span(); return { px: e.clientX - r.left, py: e.clientY - r.top, w: r.width, h: r.height, v: a + (e.clientX - r.left - PAD) / (r.width - PAD * 2) * (b - a) }; };
    line.addEventListener('pointerdown', e => { if (!clip) return; const p = at(e); line.setPointerCapture(e.pointerId); const A = X(st.a, p.w), B = X(st.b, p.w), top = p.py < p.h * .56; let near = -1, nd = 12; if (p.py > p.h * .72) st.touches.forEach((v, i) => { const q = Math.abs(X(v, p.w) - p.px); if (q < nd) { nd = q; near = i; } });
      if (near >= 0) { stop(); selectTouch(near); seek(st.touches[near]); return; } selectTouch(-1); d = top && p.px < A + 6 && p.px > A - 22 ? 'a' : top && p.px > B - 6 && p.px < B + 22 ? 'b' : 's'; if (d === 's') { d = playing ? 'sp' : 's'; if (playing) { vid.pause(); Sound.stop(); playing = false; } seek(p.v); } else stop(); });
    line.addEventListener('pointermove', e => { if (!d) return; const p = at(e), [a, b] = span(); if (d === 'a') { st.a = clamp(p.v, a, st.b - .5); scene.first = st.a; seek(st.a); } else if (d === 'b') { st.b = clamp(p.v, st.a + .5, b); seek(st.b - .04); } else seek(p.v); });
    for (const n of ['pointerup', 'pointercancel']) line.addEventListener(n, () => { if (d === 'a' || d === 'b') { scene.last = null; commit(); } if (d === 'sp') play(); d = null; }); }
  function selectTouch(i) { pick = i; $('addt').textContent = i >= 0 ? 'Remove touch' : 'Add touch'; lineDraw(); }
  $('addt').onclick = () => { if (!clip) return; if (pick >= 0) { st.touches.splice(pick, 1); selectTouch(-1); } else { const v = path.t[path.idx(t + .004)]; if (st.touches.some(q => Math.abs(q - v) < .08)) return toast('There is already a touch here'); st.touches.push(v); st.touches.sort((a, b) => a - b); Sound.ui('touch_1', 1); } remake(); paint(); commit(); };
  $('play').onclick = play; $('prev').onclick = () => { selectTouch(-1); frame(-1); }; $('next').onclick = () => { selectTouch(-1); frame(1); }; $('undo').onclick = undo; $('redo').onclick = redo; $('exit').onclick = close; $('bcancel').onclick = close;
  addEventListener('keydown', e => { if (!clip || !$('out').hidden || /INPUT/.test(e.target.tagName) && e.target.type !== 'range') return; const m = e.metaKey || e.ctrlKey; if (m && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); } else if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); play(); } else if (e.target.type !== 'range' && e.key === 'ArrowLeft') { e.preventDefault(); frame(-1); } else if (e.target.type !== 'range' && e.key === 'ArrowRight') { e.preventDefault(); frame(1); } else if (pick >= 0 && (e.key === 'Delete' || e.key === 'Backspace')) $('addt').click(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && playing) stop(); });

  /* ---------- options ---------- */
  const TABS = [['ball', 'Ball'], ['fx', 'Effect'], ['counter', 'Counter'], ['sound', 'Sound'], ['frame', 'Frame']];
  const slider = (k, l, a, b, small) => `<div><label for="o-${k}">${l}${small ? `<small>${small}</small>` : ''}</label><input type="range" id="o-${k}" data-k="${k}" min="${a}" max="${b}" step=".01"><output></output></div>`;
  const toggle = (k, l, small) => `<div><label id="l-${k}">${l}${small ? `<small>${small}</small>` : ''}</label><button class="sw" role="switch" data-sw="${k}" aria-labelledby="l-${k}"></button></div>`;
  const pct = v => Math.round(v * 100) + '%';
  function panel() {
    $('tabs').innerHTML = TABS.map(([id, n]) => `<button role="tab" data-tab="${id}" class="${tab === id ? 'on' : ''}" aria-selected="${tab === id}">${n}</button>`).join(''); const o = $('opts'), top = o.dataset.tab === tab ? o.scrollTop : 0; o.dataset.tab = tab;
    if (tab === 'ball') o.innerHTML = `<div class="g b"><button data-ball="none"><i><span class="own">${ICON.x}</span></i>Your ball</button>${BALLS.map(([id, n]) => `<button data-ball="${id}"><i><img src="a/ball_${id}.webp" alt="" draggable="false"></i>${n}</button>`).join('')}</div><div class="set">${slider('size', 'Size', .9, 1.8)}${slider('light', 'Brightness', .4, 1.4)}${toggle('spin', 'Spin')}</div>`;
    if (tab === 'fx') o.innerHTML = `<div class="g t">${EFFECTS.map(([id, n]) => `<button data-fx="${id}"><i><img src="a/fx_${id}.webp" alt="" draggable="false"></i>${n}</button>`).join('')}</div><div class="set">${slider('power', 'Intensity', 0, 1)}${toggle('path', 'Draw the ball’s path')}</div>`;
    if (tab === 'counter') { o.innerHTML = `<div class="set">${toggle('show', 'Show the counter')}</div><div class="g t">${COUNTERS.map(([id, n]) => `<button data-counter="${id}"><i><canvas width="208" height="156"></canvas></i>${n}</button>`).join('')}</div><div class="set"><div><label for="o-text">Text</label><input type="text" id="o-text" maxlength="14" autocomplete="off"></div><div><label for="o-start">Start counting from</label><input type="number" id="o-start" min="0" max="9999" inputmode="numeric"></div>${slider('cs', 'Size', .5, 2)}${toggle('miles', 'Celebrate milestones', 'Confetti at 10, 25, 50, 100')}${toggle('stats', 'Rhythm panel', 'Ball height and touches per minute')}</div>`; $('o-text').value = st.look.text; $('o-start').value = st.look.start; o.querySelectorAll('[data-counter]').forEach(b => thumb(b.querySelector('canvas'), b.dataset.counter, 24)); }
    if (tab === 'sound') o.innerHTML = `<div class="set">${slider('orig', 'Your video’s sound', 0, 1)}${slider('touch', 'Kick on each touch', 0, 1)}${slider('fxs', 'Effect sounds', 0, 1)}${slider('music', 'Beat', 0, 1)}</div>`;
    if (tab === 'frame') o.innerHTML = `<h3>Shape</h3><div class="seg">${FORMATS.map(([id, n]) => `<button data-fmt="${id}">${n}</button>`).join('')}</div><h3>Camera</h3><div class="seg"><button data-cam="still">Still</button><button data-cam="follow">Follow the ball</button></div><div class="set">${slider('zoom', 'Zoom', 1.1, 3)}</div>`;
    marks(); o.scrollTop = top;
  }
  function marks() {
    const o = $('opts'), L = st.look; for (const k of ['ball', 'fx', 'counter', 'fmt', 'cam']) o.querySelectorAll(`[data-${k}]`).forEach(b => { const on = b.dataset[k] === L[k]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    o.querySelectorAll('[data-k]').forEach(r => { r.value = L[r.dataset.k]; fill(r); }); o.querySelectorAll('[data-sw]').forEach(b => b.setAttribute('aria-checked', L[b.dataset.sw])); const z = $('o-zoom'); if (z) z.closest('.set').hidden = L.cam !== 'follow';
  }
  const fill = r => { r.style.setProperty('--v', (r.value - r.min) / (r.max - r.min) * 100 + '%'); r.nextElementSibling.textContent = pct(+r.value); };
  $('tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; panel(); } };
  $('opts').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset, L = st.look; if (d.sw) { L[d.sw] = !L[d.sw]; if (d.sw === 'show' && L.show) tip('Drag the counter to move it'); }
    else if (d.ball) { L.ball = d.ball; if (d.ball !== 'none') loadSkin(d.ball).then(paint); Sound.ui('land', 1); } else if (d.fx) { L.fx = d.fx; scene.last = null; const s = FXDEF[d.fx].snd; if (s) Sound.ui({ fly: 'magic', close: 'land' }[s] || s, .4); } else if (d.counter) { L.counter = d.counter; L.show = true; loadFonts(d.counter).then(paint); } else if (d.fmt) { L.fmt = d.fmt; layout(); } else if (d.cam) L.cam = d.cam; else return;
    marks(); paint(); commit();
  });
  $('opts').addEventListener('input', e => { const r = e.target, L = st.look; if (r.dataset.k) { L[r.dataset.k] = +r.value; fill(r); if (r.dataset.k === 'orig') { vid.volume = L.orig; vid.muted = !L.orig; } if (r.dataset.k === 'power') scene.last = null; } else if (r.id === 'o-text') L.text = r.value; else if (r.id === 'o-start') L.start = clamp(parseInt(r.value) || 0, 0, 9999); if (!playing) paint(); });
  $('opts').addEventListener('change', commit);

  /* ---------- export ---------- */
  let made = null;
  $('export').onclick = () => { if (!clip) return; stop(); const L = st.look, big = Math.min(...outSize(clip, L, 4000)), sizes = [...new Set([2160, 1440, 1080, 720, 480].filter(s => s <= big * 1.02).concat(big < 480 ? [big] : []))].slice(-3); let short = sizes.includes(1080) ? 1080 : sizes[0] || big;
    const draw = () => { const [w, h] = outSize(clip, L, short); $('outs').innerHTML = `<h2>Export video</h2><div class="seg">${sizes.map(s => `<button data-s="${s}" class="${s === short ? 'on' : ''}">${s === 2160 ? '4K' : s + 'p'}</button>`).join('')}</div><p>MP4, ${w} × ${h}, ${(st.b - st.a).toFixed(1)} seconds. Keep this page open while it is made.</p><div class="two"><button class="btn" data-x="1">Back</button><button class="btn accent" data-go="1">Export</button></div>`; }; draw(); $('out').hidden = false;
    $('outs').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.s) { short = +b.dataset.s; draw(); } else if (b.dataset.x) { $('out').hidden = true; } else if (b.dataset.go) run(short); }; };
  async function run(short) {
    const me = ++job, alive = () => me === job; $('outs').innerHTML = `<h2 id="xh">Making your video</h2><canvas class="shot" id="xc"></canvas><div class="prog"><i id="xp"></i></div><p id="xs"></p><button class="btn" data-stop="1">Cancel</button>`; $('outs').onclick = e => { if (e.target.closest('[data-stop]')) { job++; $('out').hidden = true; } }; const xc = $('xc'), xg = xc.getContext('2d'); let n = 0; const t0 = performance.now();
    let lock = null; try { lock = await navigator.wakeLock?.request('screen'); } catch (e) {}
    try {
      const r = await exportVideo({ clip, path, touches: [...st.touches], look: { ...st.look }, from: st.a, to: st.b, short }, (p, s, c) => { if (!alive() || !$('xp')) return; $('xp').style.width = p * 100 + '%'; const el = (performance.now() - t0) / 1000, left = p > .08 && p < 1 ? Math.ceil(el / p * (1 - p)) : 0; $('xs').textContent = s + (left ? `. About ${left} s left` : ''); if (c && n++ % 6 === 0) { if (xc.width !== c.width >> 1) { xc.width = c.width >> 1; xc.height = c.height >> 1; } xg.drawImage(c, 0, 0, xc.width, xc.height); } }, alive);
      if (!alive() || !r) return; if (made) URL.revokeObjectURL(made); made = URL.createObjectURL(r.blob); const file = (clip.name.replace(/\.[^.]+$/, '').replace(/[^\w\- ]+/g, '').trim() || 'video') + '-juggle-dude.mp4'; Editor.last = r;
      $('outs').innerHTML = `<h2>Your video is ready</h2><video id="xv" controls playsinline></video><p>${r.w} × ${r.h}, ${(r.blob.size / 1e6).toFixed(1)} MB. ${r.note}</p><div class="two"><button class="btn" data-x="1">Keep editing</button><button class="btn accent" data-save="1">Save video</button></div>`; $('xv').src = made;
      $('outs').onclick = async e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.x) { $('xv').pause(); $('out').hidden = true; } else if (b.dataset.save) { b.disabled = true; const s = await Saver(r.blob, file); b.disabled = false; if (s === 'saved') toast('Saved. Look in your downloads or photos.'); else if (s !== 'declined') toast(s === 'rate_limited' ? 'A save is already open. Finish it, then try again.' : 'Saving isn’t available in this view. Open the page in a browser on claude.ai and try again.', 7000); } };
    } catch (e) { if (!alive()) return; console.warn(e); $('outs').innerHTML = '<h2>The export stopped</h2><p id="xe"></p><div class="two"><button class="btn" data-x="1">Back</button><button class="btn accent" data-re="1">Try again</button></div>'; $('xe').textContent = e instanceof ClipError ? e.message : 'This device could not finish the video. A smaller size often works.'; $('outs').onclick = q => { if (q.target.closest('[data-x]')) $('out').hidden = true; if (q.target.closest('[data-re]')) $('export').click(); }; }
    finally { try { lock && lock.release(); } catch (e) {} }
  }
  return { open, close, get state() { return { st, t, clip, track, path, scene, playing }; }, seek, play, last: null };
})();

// a counter drawn small, for the pickers
function thumb(c, id, n) { const draw = () => { const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.save(); g.globalAlpha = 0; const [w, h] = drawCounter(g, id, n, { text: 'Touches', clock: '00:24' }); g.restore(); const k = Math.min(c.width * .78 / w, c.height * .78 / h); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.setTransform(k, 0, 0, k, (c.width - w * k) / 2, (c.height - h * k) / 2); drawCounter(g, id, n, { text: 'Touches', clock: '00:24' }); }; draw(); loadFonts(id).then(draw); }

// the user's file, by button or by drop
async function pickFile(f, preset) { if (!f) return; if (f.type && !/^(video|application)\//.test(f.type)) return toast('That is not a video. Try an MP4, MOV or WebM.'); Editor.open(f, f.name || 'Video', preset); }
async function openSample(preset) { try { const r = await fetch('media/sample.mp4'); const b = await r.blob(); Editor.open(new File([b], 'Sample clip.mp4', { type: 'video/mp4' }), 'Sample clip', preset); } catch (e) { toast('The sample could not be loaded. Check your connection and try again.'); } }
$('file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; pickFile(f); };
document.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => $('file').click());
{ let n = 0; addEventListener('dragenter', e => { e.preventDefault(); n++; document.body.classList.add('dragging'); }); addEventListener('dragover', e => e.preventDefault()); addEventListener('dragleave', () => { if (--n <= 0) { n = 0; document.body.classList.remove('dragging'); } }); addEventListener('drop', e => { e.preventDefault(); n = 0; document.body.classList.remove('dragging'); pickFile(e.dataTransfer.files[0]); }); }
