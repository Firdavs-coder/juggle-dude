// Every sound here was made with earshot. The same schedule drives the preview and the exported file.
const Sound = (() => {
  const names = ['touch_1','touch_2','touch_3','touch_4','touch_5','touch_6','tap','land','flip','crystal','fire','zap','splash','magic','milestone','cheer','d_kick','d_808','d_hat','d_snare','d_rim'];
  const raw = {}, buf = {}; let ctx, live = null, loading;
  const FXS = { fly: 'magic', close: 'land' };
  const fetchAll = () => loading ||= Promise.all(names.map(async n => { try { raw[n] = await (await fetch(`s/${n}.mp3`)).arrayBuffer(); } catch (e) {} }));
  async function decode(c) { await fetchAll(); await Promise.all(names.map(async n => { if (buf[n] || !raw[n]) return; const d = raw[n]; raw[n] = null; try { buf[n] = await new Promise((ok, no) => c.decodeAudioData(d, ok, no)); } catch (e) {} })); }
  function wake() { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; ctx ||= new AC(); if (ctx.state !== 'running') ctx.resume().catch(() => {}); return ctx; }
  const seeded = i => { const s = Math.sin(i * 127.1 + 3.7) * 43758.5; return s - Math.floor(s); };
  // place every sound between clip times a and b; clip time a is heard at context time `at`
  function plan(c, out, a, b, at, look, touches, first) {
    const put = (n, t, gain, rate = 1) => { const B = buf[n]; if (!B || gain <= 0 || t < a - .001 || t >= b) return; const s = c.createBufferSource(), g = c.createGain(); s.buffer = B; s.playbackRate.value = rate; g.gain.value = gain; s.connect(g).connect(out); s.start(at + t - a); };
    const d = FXDEF[look.fx] || {}, fs = d.snd && (FXS[d.snd] || d.snd);
    touches.forEach((t, i) => {
      if (t < first) return; put('touch_' + (1 + seeded(i) * 6 | 0), t, 1.9 * look.touch, .95 + seeded(i + 50) * .1);
      if (fs) put(fs, t, (.09 + look.power * .14) * look.fxs * 2, .95 + seeded(i + 90) * .2);
    });
    if (look.miles) { let n = look.start; for (const t of touches) if (t >= first && MILES.includes(++n)) { put('milestone', t, .7 * Math.max(look.touch, look.fxs)); put('cheer', t, .35 * Math.max(look.touch, look.fxs)); } }
    if (look.music > 0) { // 96 BPM, the tempo of the first Juggle Dude film
      const six = 60 / 96 / 4, bass = { 0: 1, 6: 1, 10: 1.19, 16: .84, 22: .84, 26: 1 }, m = look.music * .8;
      for (let k = 0, t = first; t < b; k++, t = first + k * six) { const s = k % 32; if (s % 8 === 0 || s === 10 || s === 26) put('d_kick', t, 1.5 * m); if (s % 8 === 4) put('d_snare', t, .8 * m); if (s % 2 === 0) put('d_hat', t, (s % 4 ? .28 : .16) * m); if (s === 14 || s === 31) put('d_rim', t, .4 * m); if (bass[s]) put('d_808', t, .55 * m, bass[s]); }
    }
  }
  function stop() { if (!live) return; const g = live; live = null; try { g.gain.setTargetAtTime(0, ctx.currentTime, .015); setTimeout(() => g.disconnect(), 120); } catch (e) {} }
  return {
    fetchAll, wake,
    async play(t, end, look, touches, first, still) { const c = wake(); if (!c) return; stop(); await decode(c); if (!still()) return; const now = still(); const g = c.createGain(), k = c.createDynamicsCompressor(); g.connect(k).connect(c.destination); live = g; plan(c, g, now.t, end, c.currentTime + .02, look, touches, first); },
    stop,
    ui(n, gain = .6) { const c = wake(); if (!c) return; decode(c).then(() => { if (!buf[n]) return; const s = c.createBufferSource(), g = c.createGain(); s.buffer = buf[n]; g.gain.value = gain; s.connect(g).connect(c.destination); s.start(); }); },
    // the whole soundtrack of an export: the clip's own sound plus ours
    async render(clip, a, b, look, touches) {
      const R = 48000, len = Math.max(1, Math.ceil((b - a) * R)), c = new OfflineAudioContext(2, len, R), k = c.createDynamicsCompressor(); k.threshold.value = -6; k.ratio.value = 8; k.connect(c.destination); await decode(c); let any = false;
      if (clip.audio && look.orig > 0) { const g = c.createGain(); g.gain.value = look.orig; g.connect(k); for await (const { buffer, timestamp } of new MB.AudioBufferSink(clip.audio).buffers(a, b)) { const s = c.createBufferSource(); s.buffer = buffer; s.connect(g); const at = timestamp - a; s.start(Math.max(0, at), Math.max(0, -at)); any = true; } }
      if (look.music > 0 || (touches.some(t => t >= a && t < b) && (look.touch > 0 || look.fxs > 0))) any = true; if (!any) return null;
      plan(c, k, a, b, 0, look, touches, a); return c.startRendering();
    },
  };
})();
