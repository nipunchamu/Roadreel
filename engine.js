// Turns a list of trips into frames. frame(t) is deterministic, so preview and export look the same.
const COLORS = ['#ff5564', '#46ff82', '#c36eff', '#ffeb50', '#37d2ff', '#ff6ebe', '#91ff64', '#8778ff', '#ffa57d', '#64ffd2', '#ff46e6', '#ffcd46'];

const Engine = (() => {
  const W = 1080, H = 1920, FPS = 30;
  const clamp = x => Math.max(0, Math.min(1, x));
  const smooth = u => { u = clamp(u); return u * u * u * (u * (u * 6 - 15) + 10); };
  const ramp = (u, r = .12) => { u = clamp(u); const k = 1 / (1 - r); return u < r ? k * u * u / (2 * r) : u > 1 - r ? 1 - k * (1 - u) ** 2 / (2 * r) : k * (u - r / 2); };
  const style = name => `https://tiles.openfreemap.org/styles/${name}`;
  let map = null, theme = null;

  async function getMap(name) {
    if (!map) {
      map = new maplibregl.Map({ container: 'renderMap', style: style(name), center: [80.7, 7.8], zoom: 6.5, interactive: false, attributionControl: false, fadeDuration: 0, pixelRatio: 2, canvasContextAttributes: { preserveDrawingBuffer: true } });
      theme = name;
      await ready();
    } else if (theme !== name) {
      theme = name; map.setStyle(style(name), { diff: false }); await ready();
    }
    return map;
  }
  function ready() {
    return new Promise((ok, fail) => {
      const t = setTimeout(() => fail(new Error('The map did not load. Check your internet connection.')), 25000);
      const check = () => { if (map.isStyleLoaded()) { clearTimeout(t); ok(); } else setTimeout(check, 150); };
      check();
    });
  }
  async function settle(limit = 4000) {
    map.redraw();
    if (map.areTilesLoaded()) return;
    const end = performance.now() + limit;
    while (!map.areTilesLoaded() && performance.now() < end) await new Promise(r => setTimeout(r, 25));
    map.redraw();
  }

  // Name a trip after the nearest town on the map at its farthest point.
  async function placeName(p) {
    map.jumpTo({ center: [p.lng, p.lat], zoom: 10.5, pitch: 0 });
    await settle();
    const rank = { city: 0, town: 1, village: 2, suburb: 3 };
    const found = map.querySourceFeatures('openmaptiles', { sourceLayer: 'place' })
      .filter(f => f.properties.class in rank)
      .map(f => { const [lng, lat] = f.geometry.coordinates; return { n: f.properties['name:latin'] || f.properties.name_en || f.properties.name, d: Data.km(p, { lat, lng }) + rank[f.properties.class] * 1.5 }; })
      .sort((a, b) => a.d - b.d);
    return found[0]?.n || null;
  }

  function simplify(pts, max = 500) {
    if (pts.length <= max) return pts;
    const step = (pts.length - 1) / (max - 1);
    return Array.from({ length: max }, (_, i) => pts[Math.round(i * step)]);
  }

  function fit(pts, maxZoom = 11.5) {
    const b = new maplibregl.LngLatBounds();
    pts.forEach(p => b.extend([p.lng, p.lat]));
    const c = map.cameraForBounds(b, { padding: { top: 230, bottom: 220, left: 45, right: 45 }, maxZoom });
    // padding shifts the framing upward slightly to clear the captions
    return { lng: c.center.lng, lat: c.center.lat, zoom: c.zoom, pitch: 0 };
  }

  function pointAt(tr, v) {
    const d = v * tr.len;
    let lo = 0, hi = tr.cum.length - 1;
    while (lo < hi - 1) { const m = (lo + hi) >> 1; if (tr.cum[m] <= d) lo = m; else hi = m; }
    const a = tr.pts[lo], b = tr.pts[hi], f = clamp((d - tr.cum[lo]) / (tr.cum[hi] - tr.cum[lo] || 1));
    return { i: lo, lng: a.lng + (b.lng - a.lng) * f, lat: a.lat + (b.lat - a.lat) * f };
  }

  async function build(input, opt) {
    await document.fonts.load('800 40px RR'); await document.fonts.load('60px RRBlack'); await document.fonts.load('500 30px RR');
    await getMap(opt.theme);
    const seconds = opt.seconds, intro = 2.4, outro = Math.min(6, seconds * .16), travel = seconds - intro - outro;
    const trips = input.map((t, n) => {
      const pts = simplify(t.pts), cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.max(Data.km(pts[i - 1], pts[i]), .001));
      return { ...t, pts, cum, len: cum[cum.length - 1], color: COLORS[n % COLORS.length], lane: [0, 1, -1, 2, -2][n % 5] };
    });
    const total = trips.reduce((s, t) => s + t.km, 0);
    const all = trips.flatMap(t => t.pts);
    const base = fit(all, 10.5);
    const slot = travel / trips.length;
    const wt = trips.map(t => Math.pow(Math.max(t.km, 20), .6));
    const sum = wt.reduce((a, b) => a + b, 0);
    let start = 0, done = 0;
    trips.forEach((t, n) => {
      t.start = start; t.dur = travel * wt[n] / sum; start += t.dur;
      t.before = done; done += t.km;
      t.cam = fit(t.pts);
      t.close = opt.follow && t.km >= 80 && t.dur > 2.6;
      t.move = Math.min(.9, t.dur * .22); t.hold = Math.min(t.close ? 1.1 : .5, t.dur * .2);
      t.draw = t.dur - t.move - t.hold;
      if (t.close) {
        t.zoom = Math.min(t.cam.zoom + 1.2, 11);
        const m = Math.max(2, Math.round(t.draw * FPS));
        const raw = Array.from({ length: m + 1 }, (_, i) => pointAt(t, ramp(i / m)));
        const w = 18;                                   // smooth the path the camera follows
        t.path = raw.map((_, i) => {
          let lng = 0, lat = 0, s = 0;
          for (let k = -w; k <= w; k++) { const p = raw[Math.max(0, Math.min(m, i + k))], g = Math.exp(-k * k / 160); lng += p.lng * g; lat += p.lat * g; s += g; }
          return { lng: lng / s, lat: lat / s };
        });
      }
    });
    const year = opt.year;
    const scene = { trips, total, base, seconds, intro, outro, travel, year, title: opt.title || String(year), subtitle: opt.subtitle || '', frames: Math.round(seconds * FPS), W, H, FPS };
    scene.draw = (ctx, time) => draw(scene, ctx, time);
    return scene;
  }

  const blend = (a, b, u) => { const e = smooth(u); return { lng: a.lng + (b.lng - a.lng) * e, lat: a.lat + (b.lat - a.lat) * e, zoom: a.zoom + (b.zoom - a.zoom) * e, pitch: (a.pitch || 0) + ((b.pitch || 0) - (a.pitch || 0)) * e }; };

  function state(s, time) {
    const T = time - s.intro;
    const wide = { ...s.base, zoom: s.base.zoom - .35 };
    if (T < 0) return { n: 0, v: 0, cam: blend(wide, s.trips[0].cam, (time - .6) / (s.intro - .6)), phase: 'intro' };
    if (T >= s.travel) {
      const last = s.trips[s.trips.length - 1];
      // end card keeps the map in the upper half
      const over = { ...s.base, zoom: s.base.zoom - .75 };
      return { n: s.trips.length - 1, v: 1, cam: blend(last.cam, over, (T - s.travel) / 1.2), phase: 'end', a: clamp((T - s.travel) / .9) };
    }
    let n = s.trips.findIndex(t => T < t.start + t.dur);
    if (n < 0) n = s.trips.length - 1;
    const t = s.trips[n], u = T - t.start, v = ramp((u - t.move) / t.draw);
    const prev = n ? s.trips[n - 1].cam : t.cam;
    let cam;
    if (!t.close) cam = blend(prev, t.cam, u / Math.max(t.move + t.draw * .25, .01));
    else {
      const k = clamp((u - t.move) / t.draw) * (t.path.length - 1), i = Math.floor(k), a = t.path[i], b = t.path[Math.min(i + 1, t.path.length - 1)];
      const follow = { lng: a.lng + (b.lng - a.lng) * (k - i), lat: a.lat + (b.lat - a.lat) * (k - i), zoom: t.zoom, pitch: 38 };
      cam = u < t.move ? blend(prev, follow, u / t.move) : u < t.move + t.draw ? follow : blend(follow, t.cam, (u - t.move - t.draw) / t.hold);
    }
    return { n, v, cam, phase: 'go' };
  }

  function line(ctx, t, upto, head, active) {
    const off = t.lane * 7;
    ctx.beginPath();
    const count = head ? head.i + 1 : upto;
    for (let i = 0; i < count; i++) {
      const p = map.project([t.pts[i].lng, t.pts[i].lat]);
      ctx[i ? 'lineTo' : 'moveTo'](p.x * 2 + off, p.y * 2 - off);
    }
    if (head) { const p = map.project([head.lng, head.lat]); ctx.lineTo(p.x * 2 + off, p.y * 2 - off); }
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(4,8,18,.6)'; ctx.lineWidth = active ? 19 : 11; ctx.stroke();
    ctx.strokeStyle = t.color;
    if (active) { ctx.globalAlpha = .16; ctx.lineWidth = 44; ctx.stroke(); ctx.globalAlpha = .3; ctx.lineWidth = 26; ctx.stroke(); ctx.globalAlpha = 1; }
    ctx.lineWidth = active ? 12 : 6; ctx.stroke();
    if (active) { ctx.strokeStyle = 'rgba(255,255,255,.65)'; ctx.lineWidth = 3; ctx.stroke(); }
  }

  const num = x => Math.round(x).toLocaleString('en-US');
  function text(ctx, s, x, y, size, o = {}) {
    ctx.font = o.black ? `${size}px RRBlack, sans-serif` : `${o.bold ? 800 : 500} ${size}px RR, sans-serif`;
    ctx.fillStyle = o.color || '#fff'; ctx.textAlign = o.align || 'left'; ctx.textBaseline = 'alphabetic';
    let w = ctx.measureText(s).width;
    if (o.max && w > o.max) { ctx.save(); ctx.translate(x, y); ctx.scale(o.max / w, 1); ctx.fillText(s, 0, 0); ctx.restore(); return o.max; }
    ctx.fillText(s, x, y); return w;
  }
  function shade(ctx, stops) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    stops.forEach(([y, a]) => g.addColorStop(y / H, `rgba(5,9,20,${a})`));
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }

  function draw(s, ctx, time) {
    const st = state(s, time);
    map.jumpTo({ center: [st.cam.lng, st.cam.lat], zoom: st.cam.zoom, pitch: st.cam.pitch });
    map.redraw();
    ctx.drawImage(map.getCanvas(), 0, 0, W, H);
    const cur = s.trips[st.n];
    if (st.phase !== 'intro') {
      for (let k = 0; k < st.n; k++) line(ctx, s.trips[k], s.trips[k].pts.length, null, false);
      const head = pointAt(cur, st.v);
      line(ctx, cur, 0, head, st.phase === 'go');
      if (st.phase === 'go') {
        const p = map.project([head.lng, head.lat]), x = p.x * 2 + cur.lane * 7, y = p.y * 2 - cur.lane * 7, pulse = (time * 1.4) % 1;
        ctx.strokeStyle = `rgba(255,255,255,${.7 * (1 - pulse)})`; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x, y, 18 + 34 * pulse, 0, 7); ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, 18, 0, 7); ctx.fill();
        ctx.fillStyle = cur.color; ctx.beginPath(); ctx.arc(x, y, 11, 0, 7); ctx.fill();
      }
    }
    const credit = '© OpenStreetMap contributors · OpenFreeMap';
    if (st.phase === 'intro') {
      const a = 1 - smooth((time - s.intro + .5) / .5);
      ctx.globalAlpha = a;
      shade(ctx, [[0, .92], [600, .55], [1000, 0], [1500, 0], [H, .85]]);
      text(ctx, s.title, 72, 430, 200, { black: true, max: 940 });
      text(ctx, s.subtitle, 78, 530, 60, { bold: true, max: 930 });
      text(ctx, `${s.trips.length} trips · ${num(s.total)} km`, 78, 610, 42, { color: '#9fe9ff' });
      ctx.globalAlpha = 1;
    } else {
      const fade = st.phase === 'end' ? 1 - st.a : 1;
      shade(ctx, [[0, .9], [260, .65], [460, 0], [1380, 0], [1560, .85], [H, .93]]);
      if (fade > 0) {
        ctx.globalAlpha = fade;
        const d = cur.before + cur.km * st.v;
        text(ctx, String(s.year), 72, 170, 46, { bold: true, color: '#9fe9ff' });
        const w = text(ctx, num(d), 68, 310, 132, { black: true });
        text(ctx, 'km', 92 + w, 310, 58, { black: true });
        text(ctx, cur.name, 72, 1610, 66, { bold: true, max: 936 });
        text(ctx, cur.date, 72, 1682, 38, { color: '#c4d0e8' });
        text(ctx, `${num(cur.km * st.v)} km`, 1008, 1682, 42, { bold: true, color: cur.color, align: 'right' });
        const n = s.trips.length, gap = n > 30 ? 2 : 8, sw = (936 + gap) / n;
        s.trips.forEach((t, k) => { ctx.fillStyle = k <= st.n ? t.color : '#3a4766'; ctx.fillRect(72 + k * sw, 1730, Math.max(sw - gap, 1), 11); });
        ctx.globalAlpha = 1;
      }
      if (st.phase === 'end') endCard(s, ctx, st.a);
    }
    text(ctx, credit, 72, 1860, 25, { color: '#8e9bb8' });
    // Small creator watermark, kept inside the safe bottom area of the 9:16 frame.
    ctx.save();
    ctx.globalAlpha = 0.78;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.font = '500 21px RR, system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.shadowColor = 'rgba(0,0,0,0.7)';
    ctx.shadowBlur = 8;
    ctx.fillText('© Roadreel- by Nipun Chamuditha', 1008, 1895, 900);
    ctx.restore();
  }

  function endCard(s, ctx, a) {
    ctx.globalAlpha = a;
    shade(ctx, [[0, .95], [360, .8], [560, 0], [1000, 0], [1180, .96], [H, .98]]);
    text(ctx, `${s.title} · WRAPPED`, 72, 150, 42, { bold: true, color: '#9fe9ff', max: 936 });
    const w = text(ctx, num(s.total), 68, 310, 150, { black: true });
    text(ctx, 'km', 92 + w, 310, 60, { black: true });
    const long = s.trips.reduce((m, t) => t.km > m.km ? t : m);
    text(ctx, `${s.trips.length} trips  ·  longest ${num(long.km)} km`, 72, 390, 42, { color: '#c4d0e8' });
    const top = [...s.trips].sort((x, y) => y.km - x.km).slice(0, 8);
    top.forEach((t, i) => {
      const y = 1240 + i * 68;
      ctx.fillStyle = t.color; ctx.fillRect(72, y - 32, 10, 40);
      text(ctx, t.name, 106, y, 38, { bold: true, max: 640 });
      text(ctx, `${num(t.km)} km`, 1008, y, 38, { bold: true, color: t.color, align: 'right' });
    });
    if (s.trips.length > 8) text(ctx, `+ ${s.trips.length - 8} more trips`, 106, 1790, 32, { color: '#8e9bb8' });
    ctx.globalAlpha = 1;
  }

  return { build, getMap, settle, placeName, get map() { return map; }, state };
})();
