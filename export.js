// Writes the finished video: decode each frame, draw the look on it, encode it again, with the full soundtrack.
const Saver = (() => {
  let ns = null; if (window.claude && claude.use) claude.use('downloads').then(n => { ns = n; }, () => {});
  return async (blob, name) => {
    if (ns) { try { await ns.save({ filename: name, data: blob }); return 'saved'; } catch (e) { return e && e.code || 'unavailable'; } }
    if (window.claude) return 'unavailable';
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); return 'saved';
  };
})();
const loadScript = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.append(s); });

async function exportVideo({ clip, path, touches, look, from, to, short }, onStep, alive) {
  const [w, h] = outSize(clip, look, short), cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d', { alpha: false });
  await Promise.all([loadFonts(look.counter), look.ball !== 'none' && loadSkin(look.ball)]);
  onStep(0, 'Mixing the sound'); const sound = await Sound.render(clip, from, to, look, touches); if (!alive()) return null;
  const m = await clip.video.computeFrameRateMetrics({ targetPacketCount: 120 }).catch(() => null), fps = clamp((m && m.bestGuessFrameRate) || 30, 15, 60), bitrate = Math.round(clamp(w * h * fps * .13, 2e6, 4e7));
  const codec = await MB.getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], { width: w, height: h, bitrate }); if (!codec) throw new ClipError('This browser can’t write a video this large. Try 720p.');
  const out = new MB.Output({ format: new MB.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new MB.BufferTarget() }), vs = new MB.CanvasSource(cv, { codec, bitrate, keyFrameInterval: 2 }); out.addVideoTrack(vs); let as = null, note = '';
  if (sound) {
    if (!await MB.canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 48000, bitrate: 160000 })) { try { await loadScript('lib/mediabunny-aac-encoder.min.js'); MediabunnyAacEncoder.registerAacEncoder(); } catch (e) {} }
    const ac = await MB.getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 2, sampleRate: 48000, bitrate: 160000 }); if (ac) { as = new MB.AudioBufferSource({ codec: ac, bitrate: 160000 }); out.addAudioTrack(as); } else note = 'This browser can’t write sound, so the video is silent.';
  }
  const scene = new Scene(clip, path, touches, look); scene.first = from; await out.start();
  try {
    const audio = as ? as.add(sound).then(() => as.close()) : null; let n = 0;
    for await (const s of new MB.VideoSampleSink(clip.video).samples(from, to)) {
      if (!alive()) { s.close(); await out.cancel(); return null; }
      const t = s.timestamp; if (t < from - .02 && n) { s.close(); continue; }
      scene.draw(g, w, h, t, c => s.draw(c, 0, 0, clip.W, clip.H)); const at = Math.max(0, t - from), d = Math.min(s.duration || 1 / fps, Math.max(.001, to - Math.max(t, from))); s.close(); await vs.add(at, d); n++;
      onStep(clamp((t - from) / (to - from), 0, 1), 'Drawing the frames', cv);
    }
    vs.close(); await audio; onStep(1, 'Finishing the file'); await out.finalize();
  } catch (e) { try { await out.cancel(); } catch (x) {} throw e; }
  return { blob: new Blob([out.target.buffer], { type: 'video/mp4' }), w, h, codec, note };
}
