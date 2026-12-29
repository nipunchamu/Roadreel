// Reading Timeline files and grouping them into trips. Everything runs in the browser.
// A point is {t: ms, lat, lng}.
const Data = (() => {
  const km = (a, b) => {
    const r = Math.PI / 180, p = (b.lat - a.lat) * r, q = (b.lng - a.lng) * r;
    const h = Math.sin(p / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(q / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(Math.min(1, h)));
  };
  const length = pts => pts.reduce((s, p, i) => i ? s + km(pts[i - 1], p) : 0, 0);
  const ll = s => {
    if (!s) return null;
    if (typeof s === 'object') s = s.latLng || s.point || '';
    const m = String(s).replace(/geo:|°/g, '').split(',').map(Number);
    return m.length >= 2 && isFinite(m[0]) && isFinite(m[1]) ? { lat: m[0], lng: m[1] } : null;
  };

  function parse(text, name) {
    const pts = [], stays = [];
    const add = (t, p) => { const ms = typeof t === 'number' ? t : Date.parse(t); if (p && isFinite(ms) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180) pts.push({ t: ms, lat: p.lat, lng: p.lng }); };
    if (/\.gpx$/i.test(name) || text.trimStart().startsWith('<')) {
      const doc = new DOMParser().parseFromString(text, 'application/xml');
      let fake = Date.now();
      doc.querySelectorAll('trkpt,rtept').forEach(n => add(n.querySelector('time')?.textContent || (fake += 60000), { lat: +n.getAttribute('lat'), lng: +n.getAttribute('lon') }));
    } else {
      const d = JSON.parse(text);
      const segments = Array.isArray(d) ? d : d.semanticSegments || [];
      for (const s of segments) {
        const start = Date.parse(s.startTime), end = Date.parse(s.endTime);
        for (const p of s.timelinePath || [])
          add(p.time || start + 60000 * (+p.durationMinutesOffsetFromStartTime || 0), ll(p.point));
        if (s.activity) { add(start, ll(s.activity.start)); add(end, ll(s.activity.end)); }
        if (s.visit) {
          const p = ll(s.visit.topCandidate?.placeLocation);
          add(start, p); add(end, p);
          if (p && end > start) stays.push({ ...p, ms: end - start, t: start });
        }
      }
      for (const r of d.rawSignals || []) {
        const p = r.position;
        if (p && (p.accuracyMeters ?? 999) <= 100) add(p.timestamp, ll(p.LatLng || p.latLng));
      }
      for (const l of d.locations || []) if ((l.accuracy ?? 0) <= 150) add(l.timestamp || +l.timestampMs, { lat: l.latitudeE7 / 1e7, lng: l.longitudeE7 / 1e7 });
      for (const o of d.timelineObjects || []) {
        const e7 = x => x && x.latitudeE7 != null ? { lat: x.latitudeE7 / 1e7, lng: x.longitudeE7 / 1e7 } : null;
        const a = o.activitySegment, v = o.placeVisit;
        if (a) { add(a.duration?.startTimestamp, e7(a.startLocation)); add(a.duration?.endTimestamp, e7(a.endLocation)); }
        if (v) { const p = e7(v.location), s = Date.parse(v.duration?.startTimestamp), e = Date.parse(v.duration?.endTimestamp); add(s, p); add(e, p); if (p && e > s) stays.push({ ...p, ms: e - s, t: s }); }
      }
    }
    if (pts.length < 2) throw new Error('No locations found in this file.');
    return { pts: clean(pts), stays };
  }

  function clean(pts) {
    pts.sort((a, b) => a.t - b.t);
    const speed = (a, b) => km(a, b) / Math.max((b.t - a.t) / 3.6e6, 1 / 60);
    for (let pass = 0; pass < 3; pass++) {
      const out = [pts[0]];
      for (let i = 1; i < pts.length - 1; i++) {
        const a = out[out.length - 1], b = pts[i], c = pts[i + 1], ab = km(a, b), bc = km(b, c);
        if (ab > 1 && bc > 1 && km(a, c) < .35 * Math.min(ab, bc) && Math.max(speed(a, b), speed(b, c)) > 90) continue;
        if (ab > 2 && speed(a, b) > 900 && speed(b, c) > 900) continue;
        out.push(b);
      }
      out.push(pts[pts.length - 1]); pts = out;
    }
    const out = [pts[0]];
    for (const p of pts) if (km(out[out.length - 1], p) >= .18) out.push(p);
    return out;
  }

  // Home = where most time is spent (up to two places, e.g. family home and boarding).
  function homes(pts, stays) {
    let list = stays;
    if (!list.length) list = pts.slice(0, -1).map((p, i) => ({ ...p, ms: Math.min(pts[i + 1].t - p.t, 864e5) }));
    const groups = [];
    for (const s of list) {
      const g = groups.find(g => km(g, s) < 3);
      if (g) g.ms += s.ms; else groups.push({ lat: s.lat, lng: s.lng, ms: s.ms });
    }
    groups.sort((a, b) => b.ms - a.ms);
    const out = [groups[0] || pts[0]];
    const second = groups.slice(1).find(g => km(g, out[0]) > 30 && g.ms > .2 * groups[0].ms);
    if (second) out.push(second);
    return out;
  }

  const fmt = (t, o = { day: 'numeric', month: 'short' }) => new Date(t).toLocaleDateString('en-GB', o);
  const range = (a, b) => fmt(a) === fmt(b) ? fmt(a) : `${fmt(a)} – ${fmt(b)}`;

  function trips(pts, stays, year, withLocal) {
    pts = pts.filter(p => new Date(p.t).getFullYear() === year);
    if (pts.length < 2) return [];
    const hs = homes(pts, stays);
    const at = p => hs.findIndex(h => km(h, p) < 10);
    const out = [], local = {};
    let cur = null;
    const push = run => {
      const d = length(run);
      if (d < 12) return;
      const from = run[0];
      const far = run.reduce((m, p) => km(from, p) > km(from, m) ? p : m, from);
      out.push({ name: 'Trip to …', auto: true, t: from.t, date: range(from.t, run[run.length - 1].t), pts: run, far, km: d, on: true });
    };
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], ha = at(a), hb = at(b);
      if (cur) { cur.push(b); if (hb >= 0) { push(cur); cur = null; } }
      else if (hb < 0 || (ha >= 0 && ha !== hb)) { cur = [a, b]; if (hb >= 0) { push(cur); cur = null; } }
      else if (km(a, b) < 30) {
        const m = fmt(a.t, { month: 'long' });
        (local[m] ||= { name: `Around home · ${m}`, date: m, t: a.t, pts: [a], km: 0, on: true });
        local[m].pts.push(b); local[m].km += km(a, b);
      }
    }
    if (cur) push(cur);
    if (withLocal || !out.length) out.push(...Object.values(local).filter(x => x.km > 3));
    return out.sort((a, b) => a.t - b.t);
  }

  // Road shape between points, from the public OSRM demo server (light, non-commercial use only).
  async function route(points) {
    const q = points.map(p => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`).join(';');
    const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${q}?overview=full&geometries=geojson`, { signal: AbortSignal.timeout(12000) });
    const d = await r.json();
    if (d.code !== 'Ok') throw new Error('No road found');
    return d.routes[0].geometry.coordinates.map(c => ({ lng: c[0], lat: c[1], t: points[0].t }));
  }

  function demo() {
    const y = new Date().getFullYear();
    const P = a => a.map(([lat, lng]) => ({ lat, lng, t: 0 }));
    const make = (name, date, m, a) => { const p = P(a.concat(a.slice(0, -1).reverse())); return { name, date, t: new Date(y, m, 5).getTime(), pts: p, km: length(p), on: true, manual: true }; };
    const col = [6.927, 79.861];
    return [
      make('Kandy weekend', 'Feb', 1, [col, [7.001, 79.950], [7.090, 80.030], [7.160, 80.130], [7.253, 80.346], [7.268, 80.470], [7.291, 80.634]]),
      make('South coast', 'Apr', 3, [col, [6.585, 79.960], [6.235, 80.054], [6.033, 80.217], [5.973, 80.430], [5.949, 80.535], [6.024, 80.795]]),
      make('Hill country', 'Aug', 7, [col, [6.953, 80.210], [6.990, 80.410], [6.940, 80.600], [6.971, 80.783], [6.867, 81.047], [6.984, 81.055]]),
      make('Ancient cities', 'Oct', 9, [col, [7.210, 79.840], [7.486, 80.363], [7.860, 80.650], [7.957, 80.760], [8.311, 80.404]])
    ];
  }

  return { km, length, parse, trips, route, demo, fmt };
})();
