// Original synthesized music, live preview playback, and MP4 export.
const Media = (() => {
  async function music(kind, seconds, file) {
    if (kind === 'none') return null;
    const rate = 48000, ctx = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate);

    // Gentle compressor + warmer output level so music is clearly audible on phone speakers
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 18;
    comp.ratio.value = 3.5;
    comp.attack.value = 0.01;
    comp.release.value = 0.18;

    const master = ctx.createGain();
    master.connect(comp).connect(ctx.destination);
    const targetGain = kind === 'file' ? 0.92 : 1.55;
    master.gain.setValueAtTime(0.001, 0);
    master.gain.linearRampToValueAtTime(targetGain, 0.35);
    master.gain.setValueAtTime(targetGain, Math.max(0.5, seconds - 2.2));
    master.gain.linearRampToValueAtTime(0.001, seconds);

    if (kind === 'file') {
      if (!file) throw new Error('Choose an audio file for “My own song” first.');
      const AC = window.AudioContext || window.webkitAudioContext;
      const ac = new AC();
      let buf;
      try {
        buf = await ac.decodeAudioData(await file.arrayBuffer());
      } catch {
        ac.close?.();
        throw new Error('Could not read that audio file. Try an MP3, M4A, or WAV.');
      }
      ac.close?.();
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(master);
      src.start();
      return ctx.startRendering();
    }

    const calm = kind === 'calm', beat = 60 / (calm ? 84 : 108);
    const hz = m => 440 * 2 ** ((m - 69) / 12);
    const note = (m, t, dur, vol, type = 'sine', att = 0.012) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type;
      o.frequency.value = hz(m);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol, t + att);
      g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
      o.connect(g).connect(master);
      o.start(t);
      o.stop(t + dur + 0.06);
    };

    const noise = ctx.createBuffer(1, rate / 4, rate);
    noise.getChannelData(0).forEach((_, i, d) => d[i] = Math.random() * 2 - 1);
    const hit = (t, vol, freq, dur) => {
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = noise;
      f.type = 'highpass';
      f.frequency.value = freq;
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
      s.connect(f).connect(g).connect(master);
      s.start(t);
      s.stop(t + dur);
    };

    const kick = t => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.setValueAtTime(140, t);
      o.frequency.exponentialRampToValueAtTime(44, t + 0.13);
      g.gain.setValueAtTime(0.55, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      o.connect(g).connect(master);
      o.start(t);
      o.stop(t + 0.3);
    };

    const chords = [
      [62, 66, 69, 73],
      [59, 62, 66, 69],
      [55, 59, 62, 66],
      [57, 61, 64, 69]
    ];
    for (let bar = 0; bar * 4 * beat < seconds; bar++) {
      const t = bar * 4 * beat, ch = chords[bar % 4];
      ch.forEach(m => note(m, t, 4 * beat + 0.5, calm ? 0.075 : 0.065, 'triangle', 0.45));
      [0, 1, 2, 3, 2, 1, 3, 2].forEach((j, i) => note(ch[j] + 12, t + i * beat / 2, 0.58, calm ? 0.09 : 0.115, 'triangle'));
      if (bar || calm) [0, 1.5, 2, 3.5].forEach(k => note(ch[0] - 24, t + k * beat, 0.52, calm ? 0.16 : 0.22, 'sine'));
      if (!calm) {
        for (let k = 0; k < 4; k++) {
          if (bar || k >= 2) kick(t + k * beat);
          hit(t + (k + 0.5) * beat, 0.085, 7000, 0.06);
          if (bar && k % 2) hit(t + k * beat, 0.14, 1500, 0.14);
        }
      }
    }
    return ctx.startRendering();
  }

  // Live AudioContext helper for instant in-browser Preview & Test Music button
  let liveCtx = null, liveSrc = null;
  function unlockAudio() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!liveCtx || liveCtx.state === 'closed') liveCtx = new AC();
    if (liveCtx.state === 'suspended') liveCtx.resume().catch(() => { });
    return liveCtx;
  }
  function stopAudio() {
    try { liveSrc?.stop(); } catch { }
    try { liveSrc?.disconnect(); } catch { }
    liveSrc = null;
  }
  async function playBuffer(audioBuf, offset = 0) {
    stopAudio();
    if (!audioBuf) return false;
    const ac = unlockAudio();
    if (!ac) return false;
    if (ac.state === 'suspended') await ac.resume().catch(() => { });
    const src = ac.createBufferSource();
    src.buffer = audioBuf;
    src.connect(ac.destination);
    src.start(0, Math.max(0, offset));
    liveSrc = src;
    return true;
  }

  async function pick(Encoder, list) {
    if (!Encoder) return null;
    for (const c of list) { try { if ((await Encoder.isConfigSupported(c.config)).supported) return c; } catch { } }
    return null;
  }

  async function exportVideo(scene, audio, onProgress, isCancelled) {
    const canvas = document.createElement('canvas');
    let video = null, scale = 1;
    for (scale of [1, 2 / 3]) {
      const width = Math.round(1080 * scale), height = Math.round(1920 * scale), v = { width, height, bitrate: Math.min(scale === 1 ? 9e6 : 5e6, Math.floor(340e6 / scene.seconds)), framerate: scene.FPS };
      video = await pick(window.VideoEncoder, [
        ...['avc1.640028', 'avc1.4d0028', 'avc1.42002a'].map(codec => ({ mux: 'avc', config: { ...v, codec } })),
        { mux: 'vp9', config: { ...v, codec: 'vp09.00.40.08' } }]);
      if (video) break;
    }
    if (!video) return record(scene, audio, onProgress, isCancelled);
    canvas.width = video.config.width; canvas.height = video.config.height;
    const ctx = canvas.getContext('2d', { alpha: false }); ctx.scale(scale, scale);
    const sound = audio && await pick(window.AudioEncoder, [['aac', 'mp4a.40.2'], ['opus', 'opus']].map(([mux, codec]) => ({ mux, config: { codec, sampleRate: 48000, numberOfChannels: 2, bitrate: 160000 } })));
    const muxer = new Mp4Muxer.Muxer({
      target: new Mp4Muxer.ArrayBufferTarget(), fastStart: 'in-memory', firstTimestampBehavior: 'offset',
      video: { codec: video.mux, width: canvas.width, height: canvas.height, frameRate: scene.FPS },
      audio: sound ? { codec: sound.mux, sampleRate: 48000, numberOfChannels: 2 } : undefined
    });
    let failure = null;
    const enc = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: e => failure = e });
    enc.configure(video.config);
    for (let i = 0; i < scene.frames; i++) {
      if (isCancelled()) { enc.close(); return null; }
      if (failure) throw failure;
      scene.draw(ctx, i / scene.FPS);
      if (!Engine.map.areTilesLoaded()) { await Engine.settle(); scene.draw(ctx, i / scene.FPS); }
      const frame = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / scene.FPS), duration: Math.round(1e6 / scene.FPS) });
      enc.encode(frame, { keyFrame: i % 60 === 0 }); frame.close();
      while (enc.encodeQueueSize > 6) await new Promise(r => setTimeout(r, 5));
      if (i % 5 === 0) { onProgress(i / scene.frames, canvas); await new Promise(r => setTimeout(r)); }
    }
    await enc.flush(); enc.close();
    if (sound) {
      const a = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: e => failure = e });
      a.configure(sound.config);
      const L = audio.getChannelData(0), R = audio.getChannelData(Math.min(1, audio.numberOfChannels - 1));
      const chunk = 1024;
      for (let i = 0; i < audio.length; i += chunk) {
        const n = Math.min(chunk, audio.length - i), data = new Float32Array(n * 2);
        data.set(L.subarray(i, i + n), 0); data.set(R.subarray(i, i + n), n);
        const d = new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(i * 1e6 / 48000), data });
        a.encode(d); d.close();
      }
      await a.flush(); a.close();
    }
    if (failure) throw failure;
    muxer.finalize();
    const warn = [];
    if (audio && !sound) warn.push('This browser could not add the music.');
    if (video.mux !== 'avc' || (sound && sound.mux !== 'aac')) warn.push('Some apps may not accept this format. Chrome or Safari usually makes a standard MP4.');
    return { blob: new Blob([muxer.target.buffer], { type: 'video/mp4' }), ext: 'mp4', warn: warn.join(' ') };
  }

  // Fallback for browsers without WebCodecs: record in real time.
  async function record(scene, audio, onProgress, isCancelled) {
    if (!window.MediaRecorder) throw new Error('This browser cannot create video. Try the latest Chrome or Safari.');
    const canvas = document.createElement('canvas'); canvas.width = 1080; canvas.height = 1920;
    const ctx = canvas.getContext('2d'); scene.draw(ctx, 0);
    const stream = canvas.captureStream(scene.FPS);
    let ac, src;
    if (audio) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') await ac.resume().catch(() => { });
      const out = ac.createMediaStreamDestination();
      src = ac.createBufferSource();
      src.buffer = audio;
      src.connect(out);
      out.stream.getTracks().forEach(t => stream.addTrack(t));
    }
    const type = ['video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
    const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: Math.min(8e6, Math.floor(340e6 / scene.seconds)) }), parts = [];
    rec.ondataavailable = e => parts.push(e.data);
    const stopped = new Promise(r => rec.onstop = r);
    rec.start(); src?.start();
    const t0 = performance.now();
    await new Promise(done => {
      const step = () => {
        const t = (performance.now() - t0) / 1000;
        if (t >= scene.seconds || isCancelled()) return done();
        scene.draw(ctx, t); onProgress(t / scene.seconds, canvas); requestAnimationFrame(step);
      };
      step();
    });
    rec.stop(); await stopped; ac?.close();
    if (isCancelled()) return null;
    const ext = type.includes('mp4') ? 'mp4' : 'webm';
    return { blob: new Blob(parts, { type: type.split(';')[0] }), ext, warn: ext === 'webm' ? 'This browser made a WebM file. Instagram and WhatsApp may need MP4, so try Chrome or Safari.' : '' };
  }

  return { music, unlockAudio, playBuffer, stopAudio, exportVideo };
})();
