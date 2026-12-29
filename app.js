(() => {
  const $ = id => document.getElementById(id);
  const say = (m, id = 'status') => { const el = $(id); if (el) el.textContent = m; };
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  let file = null, manual = [], auto = [], isDemo = false, playing = 0, testingMusic = false, cancelled = false, result = null, busy = false;
  // Months explicitly skipped by the user (no trip that month). These are separate from saved trips.
  const skippedMonths = new Set();

  const list = () => [...auto, ...manual].sort((a, b) => a.t - b.t);
  const chosen = () => list().filter(t => t.on && t.pts.length > 1);
  const year = () => +$('year')?.value || new Date().getFullYear();

  function renderMonthPlanner() {
    const grid = $('monthGrid'), badge = $('monthCount');
    if (!grid) return;
    const all = list();
    const y = year();
    const visibleTrips = all.filter(t => {
      const d = new Date(t.t);
      return isFinite(d.getTime()) && (!file || d.getFullYear() === y);
    });
    if (badge) badge.textContent = `${visibleTrips.length} trip${visibleTrips.length === 1 ? '' : 's'} added`;
    grid.textContent = '';
    if (!visibleTrips.length) {
      const empty = document.createElement('p');
      empty.className = 'month-empty';
      empty.textContent = 'No trips added yet. Choose “Add a trip on the map” to get started.';
      grid.appendChild(empty);
      return;
    }
    visibleTrips.forEach(t => {
      const d = new Date(t.t);
      const card = document.createElement('div');
      card.className = 'month-slot has-trip';
      card.setAttribute('role', 'listitem');
      const head = document.createElement('b');
      head.textContent = `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
      const name = document.createElement('small');
      name.textContent = t.name || 'Trip';
      const detail = document.createElement('small');
      detail.textContent = `${t.stops || t.pts?.length || 0} stops`;
      card.append(head, name, detail);
      grid.appendChild(card);
    });
  }

  function show() {
    const all = list(), on = chosen();
    $('tripsCard').classList.toggle('hidden', !all.length && !file);
    $('styleCard').classList.toggle('hidden', !on.length);
    const badge = $('tripsCount');
    if (badge) badge.textContent = `${on.length} of ${all.length} trip${all.length === 1 ? '' : 's'}`;
    const ul = $('trips'); ul.textContent = '';
    let n = 0;
    for (const t of all) {
      const li = document.createElement('li');
      const box = Object.assign(document.createElement('input'), { type: 'checkbox', checked: t.on });
      box.onchange = () => { t.on = box.checked; stop(); show(); };
      const bar = document.createElement('i'); bar.style.background = t.on ? COLORS[n++ % COLORS.length] : '#39456a';
      const mid = document.createElement('div');
      const name = Object.assign(document.createElement('input'), { type: 'text', value: t.name, maxLength: 30 });
      name.setAttribute('aria-label', 'Trip name');
      name.onchange = () => { t.name = name.value.trim() || 'Trip'; t.auto = false; renderMonthPlanner(); };
      const small = document.createElement('small');
      small.textContent = t.stops ? `${t.date} · ${t.stops} stop${t.stops === 1 ? '' : 's'}` : t.date;
      mid.append(name, small);
      const em = document.createElement('em'); em.textContent = `${Math.round(t.km)} km`;
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'trip-del';
      del.title = 'Remove trip';
      del.setAttribute('aria-label', `Remove ${t.name}`);
      del.textContent = '×';
      del.onclick = () => {
        stop();
        manual = manual.filter(x => x !== t);
        auto = auto.filter(x => x !== t);
        show();
      };
      li.append(box, bar, mid, em, del); ul.append(li);
    }
    renderMonthPlanner();
  }

  async function nameTrips() {
    try {
      await Engine.getMap($('theme').value);
      for (const t of auto.filter(t => t.auto && t.far).slice(0, 60)) {
        if (busy || playing) return;
        const n = await Engine.placeName(t.far);
        if (t.auto) { t.name = n || `Trip · ${t.date}`; t.auto = false; show(); }
      }
    } catch (e) { say(e.message); }
    finally { auto.forEach(t => { if (t.name === 'Trip to …') t.name = `Trip · ${t.date}`; }); show(); }
  }

  function rebuild() {
    if (!file) return;

    stop();

    auto = Data.trips(
        file.pts,
        file.stays,
        year(),
        $('local').checked
    );

    // Use local date-based names instead of looking up places.
    auto.forEach(t => {
        if (t.auto) {
            t.name = `Trip · ${t.date}`;
            t.auto = false;
        }
    });

    say(
        auto.length
            ? `Found ${auto.length} trips.`
            : 'No trips found for this year. Use the 12-month planner below to add them.'
    );

    show();
}

  async function load(f) {
    if (!f) return;
    say('Reading your file on this device…');
    try {
      if (f.size > 250e6) throw new Error('This file is too large for a browser.');
      file = Data.parse(await f.text(), f.name);
      if (isDemo) { manual = []; isDemo = false; }
      const years = [...new Set(file.pts.map(p => new Date(p.t).getFullYear()))].sort((a, b) => b - a);
      $('year').replaceChildren(...years.map(y => new Option(y, y)));
      $('title').value = years[0];
      rebuild();
      $('tripsCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) { say(e instanceof SyntaxError ? 'That is not a Timeline JSON or GPX file.' : e.message); }
  }
  $('file').onchange = e => load(e.target.files[0]);
  const drop = $('drop');
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); load(e.dataTransfer.files[0]); };
  $('year').onchange = () => { $('title').value = year(); rebuild(); };
  $('local').onchange = rebuild;

  $('demo').onclick = () => {
    stop(); file = null; auto = []; manual = Data.demo(); isDemo = true;
    const y = new Date().getFullYear(); $('year').replaceChildren(new Option(y, y)); $('title').value = y;
    say('Demo trips loaded (4 sample Sri Lanka routes). Add more months anytime using the planner.');
    say('', 'studioStatus');
    show();
    $('styleCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Join long recording gaps along roads, only when the user asks for it.
  async function followRoads(trips) {
    if (!$('roads').checked) return trips;
    let failed = 0, used = 0;
    const out = [];
    for (const t of trips) {
      if (t.manual) { out.push(t); continue; }
      const pts = [t.pts[0]];
      for (let i = 1; i < t.pts.length; i++) {
        const a = t.pts[i - 1], b = t.pts[i];
        if (Data.km(a, b) > 12 && used < 60) {
          try { used++; pts.push(...await Data.route([a, b])); await new Promise(r => setTimeout(r, 1100)); }
          catch { failed++; }
        }
        pts.push(b);
      }
      out.push({ ...t, pts, km: Data.length(pts) });
    }
    if (failed) say(`${failed} gaps could not follow a road and stay straight.`, 'studioStatus');
    return out;
  }

  async function scene() {
    const trips = chosen();
    if (!trips.length) throw new Error('Choose at least one trip.');
    return Engine.build(await followRoads(trips), {
      theme: $('theme').value, seconds: +$('length').value, follow: $('follow').checked,
      year: year(), title: $('title').value.trim(), subtitle: $('subtitle').value.trim()
    });
  }

  function updateSongLabel() {
    const kind = $('music').value;
    const f = $('song').files[0];
    const lbl = $('songName');
    if (!lbl) return;
    if (kind === 'none') lbl.textContent = 'Silent video (no music)';
    else if (kind === 'file') lbl.textContent = f ? `Loaded: ${f.name}` : 'Click to choose an audio file…';
    else lbl.textContent = kind === 'calm' ? 'Calm acoustic road soundtrack' : 'Upbeat Road drive soundtrack';
  }
  $('music').onchange = () => {
    stopMusicTest();
    if ($('music').value === 'file') $('song').click();
    updateSongLabel();
  };
  $('song').onchange = () => {
    stopMusicTest();
    updateSongLabel();
    if ($('song').files[0]) say(`Loaded song: ${$('song').files[0].name}`, 'studioStatus');
  };

  function stopMusicTest() {
    testingMusic = false;
    Media.stopAudio();
    const btn = $('testMusic'), txt = $('testMusicText');
    if (btn) btn.classList.remove('is-playing');
    if (txt) txt.textContent = 'Test music';
  }

  $('testMusic').onclick = async () => {
    if (testingMusic) return stopMusicTest();
    stop();
    const kind = $('music').value;
    if (kind === 'none') {
      say('Music is set to “No music”. Pick Road drive, Calm, or My own song.', 'studioStatus');
      return;
    }
    if (kind === 'file' && !$('song').files[0]) {
      $('song').click();
      say('Choose an MP3, M4A, or WAV file first.', 'studioStatus');
      return;
    }
    // Unlock audio immediately inside the user click gesture
    Media.unlockAudio();
    const btn = $('testMusic'), txt = $('testMusicText');
    btn.disabled = true;
    if (txt) txt.textContent = 'Loading…';
    try {
      const buf = await Media.music(kind, 12, $('song').files[0]);
      if (await Media.playBuffer(buf, 0)) {
        testingMusic = true;
        btn.classList.add('is-playing');
        if (txt) txt.textContent = 'Stop sound';
        say('Playing soundtrack preview…', 'studioStatus');
        setTimeout(() => { if (testingMusic) stopMusicTest(); }, 12200);
      }
    } catch (e) {
      say(e.message || 'Could not play music.', 'studioStatus');
    } finally {
      btn.disabled = false;
    }
  };

  function stop() {
    cancelAnimationFrame(playing);
    playing = 0;
    Media.stopAudio();
    stopMusicTest();
    if ($('preview')) $('preview').textContent = '▶ Preview';
  }

  $('preview').onclick = async () => {
    if (playing) return stop();
    stopMusicTest();
    // Unlock AudioContext immediately on user tap so Chrome/Safari allow playback after async map load
    const musicKind = $('music').value;
    if (musicKind !== 'none') Media.unlockAudio();

    $('preview').disabled = $('make').disabled = true;
    try {
      say('Loading map and preparing soundtrack…', 'studioStatus');
      const [s, audioBuf] = await Promise.all([
        scene(),
        musicKind === 'none'
          ? Promise.resolve(null)
          : Media.music(musicKind, +$('length').value, $('song').files[0]).catch(err => {
              say(err.message, 'studioStatus');
              return null;
            })
      ]);
      const ctx = $('view').getContext('2d');
      $('stageEmpty')?.classList.add('hidden');
      ctx.setTransform(.5, 0, 0, .5, 0, 0);
      $('preview').textContent = '■ Stop';
      if (audioBuf) {
        await Media.playBuffer(audioBuf, 0);
        say('Playing live preview with sound.', 'studioStatus');
      } else {
        say(musicKind === 'none' ? 'Playing silent preview.' : '', 'studioStatus');
      }
      const t0 = performance.now();
      const step = () => {
        const t = (performance.now() - t0) / 1000;
        s.draw(ctx, Math.min(t, s.seconds - .04));
        if (t < s.seconds) playing = requestAnimationFrame(step); else stop();
      };
      playing = requestAnimationFrame(step);
      $('view').scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (e) {
      say(`Preview failed: ${e.message}`, 'studioStatus');
      stop();
    }
    $('preview').disabled = $('make').disabled = false;
  };

  const lock = on => {
    busy = on;
    document.querySelectorAll('#start input,#start select,#start button').forEach(e => {
      if (e.id !== 'cancel' && !e.closest('#result,.invite')) e.disabled = on;
    });
  };

  $('make').onclick = async () => {
    stop(); cancelled = false;
    const bar = $('progress'), fill = bar.querySelector('i'), label = bar.querySelector('p');
    bar.classList.remove('hidden'); $('result').classList.add('hidden'); label.textContent = 'Preparing…'; fill.style.width = '0';
    say('', 'studioStatus');
    let wake;
    try {
      wake = await navigator.wakeLock?.request('screen').catch(() => null);
      lock(true);
      const s = await scene();
      label.textContent = 'Preparing soundtrack…';
      const audio = await Media.music($('music').value, s.seconds, $('song').files[0]);
      const view = $('view').getContext('2d');
      $('stageEmpty')?.classList.add('hidden');
      const out = await Media.exportVideo(s, audio, (p, canvas) => {
        fill.style.width = `${p * 100}%`;
        label.textContent = `Creating video ${Math.round(p * 100)}% · keep this page open`;
        view.setTransform(1, 0, 0, 1, 0, 0); view.drawImage(canvas, 0, 0, 540, 960);
      }, () => cancelled);
      if (!out) { say('Cancelled.', 'studioStatus'); return; }
      result = new File([out.blob], `roadreel-${year()}.${out.ext}`, { type: out.blob.type });
      const url = URL.createObjectURL(out.blob);
      if ($('video').src) URL.revokeObjectURL($('video').src);
      $('video').src = url; $('download').href = url; $('download').download = result.name;
      $('result').classList.remove('hidden'); $('result').scrollIntoView({ behavior: 'smooth', block: 'start' });
      say(out.warn, 'shareHelp');
  
    } catch (e) { console.error(e); say(`Could not create the video: ${e.message}`, 'studioStatus'); }
    finally { lock(false); bar.classList.add('hidden'); wake?.release(); }
  };
  $('cancel').onclick = () => cancelled = true;

  const HOW = {
    whatsapp: 'choose WhatsApp, then “My status”. WhatsApp may trim long videos, so 30 s is safest.',
    instagram: 'choose Instagram, then Reels or Story.',
    facebook: 'choose Facebook, then Reels or Story.',
    other: 'choose any app.'
  };
  document.querySelector('.share').onclick = async e => {
    const btn = e.target.closest('button[data-app]');
    const app = btn?.dataset.app; if (!app || !result) return;
    const name = app === 'other' ? 'your app' : app[0].toUpperCase() + app.slice(1);
    const saveInstead = why => {
      $('download').click();
      say(`${why} The video was downloaded: open ${name} and pick it from your downloads.`, 'shareHelp');
    };
    if (location.protocol === 'file:') return say('Sharing needs a local server. Close this tab, double-click start.bat in the roadreel folder, then try again.', 'shareHelp');
    // Chromium browsers refuse to share files over about 50 MB.
    if (result.size > 50 * 1024 * 1024) return saveInstead('This video is too large to share from the browser.');
    if (!navigator.canShare?.({ files: [result] })) return saveInstead('This browser cannot share this video.');
    say(`In the share menu, ${HOW[app]}`, 'shareHelp');
    try { await navigator.share({ files: [result] }); }
    catch (err) {
      if (err.name === 'AbortError') return;
      console.warn('Video sharing failed:', err);
      saveInstead('Sharing failed.');
    }
  };

  // ---------- 12-Month Manual Trip Map Picker (supports 12+ stops per trip & unlimited trips) ----------
  let pickMap, markers = [];
  function setPickerMonth(monthIndex) {
    const m = Math.max(0, Math.min(11, +monthIndex || 0));
    const y = year();
    if ($('pMonth')) $('pMonth').value = String(m);
    const mm = String(m + 1).padStart(2, '0');
    if ($('pDate')) $('pDate').value = `${y}-${mm}-15`;
    if ($('pName') && !$('pName').value.trim()) $('pName').placeholder = `${MONTHS[m]} memorable trip`;
  }
  function nextEmptyMonth(after = -1) {
    const used = new Set([...list().map(t => new Date(t.t).getMonth()), ...skippedMonths]);
    for (let step = 1; step <= 12; step++) {
      const m = (after + step) % 12;
      if (!used.has(m)) return m;
    }
    return (after + 1) % 12;
  }
  function updateStopCount() {
    const el = $('pickStopCount');
    if (!el) return;
    const n = markers.length;
    if (n === 0) el.textContent = '0 locations pinned · tap 2 to 12+ stops along your route';
    else if (n === 1) el.textContent = '1 location pinned · tap at least 1 more stop (up to 12+ stops)';
    else if (n < 12) el.textContent = `${n} locations pinned · keep tapping to add more stops (12+ supported)`;
    else el.textContent = `${n} locations pinned · awesome detailed route!`;
  }
  function renumberMarkers() {
    markers.forEach((mk, idx) => {
      const el = mk.getElement();
      el.textContent = String(idx + 1);
      el.classList.toggle('is-first', idx === 0);
    });
    updateStopCount();
  }
  function clearPins() {
    markers.forEach(m => m.remove());
    markers = [];
    updateStopCount();
  }

  function openPicker(monthIndex) {
    stop();
    const targetMonth = typeof monthIndex === 'number' ? monthIndex : nextEmptyMonth(new Date().getMonth() - 1);
    setPickerMonth(targetMonth);
    $('pName').value = '';
    say('', 'pStatus');
    updateStopCount();
    $('picker').showModal();
    if (!pickMap) {
      pickMap = new maplibregl.Map({ container: 'pickMap', style: 'https://tiles.openfreemap.org/styles/liberty', center: [80.7, 7.8], zoom: 6.3 });
      pickMap.on('click', e => {
        const pin = document.createElement('div');
        pin.className = 'pick-pin' + (markers.length === 0 ? ' is-first' : '');
        pin.textContent = String(markers.length + 1);
        const mk = new maplibregl.Marker({ element: pin }).setLngLat(e.lngLat).addTo(pickMap);
        markers.push(mk);
        updateStopCount();
      });
    } else {
      pickMap.resize();
    }
  }

  $('pMonth').onchange = () => setPickerMonth(+$('pMonth').value);
  $('pDate').onchange = () => {
    const val = $('pDate').value;
    if (!val) return;
    const m = parseInt(val.split('-')[1], 10) - 1;
    if (m >= 0 && m <= 11) $('pMonth').value = String(m);
  };
  $('addTrip').onclick = () => openPicker();
  $('addAnotherTrip').onclick = () => openPicker();
  $('pickClose').onclick = () => $('picker').close();
  $('pUndo').onclick = () => { markers.pop()?.remove(); renumberMarkers(); };
  $('pClear').onclick = () => clearPins();

  async function saveManualTrip() {
    if (markers.length < 2) return say('Tap at least two places on the map (you can pin 12+ stops per trip).', 'pStatus');
    const selectedMonth = +$('pMonth').value;
    const d = $('pDate').value ? new Date($('pDate').value + 'T12:00') : new Date(year(), selectedMonth, 15, 12);
    const stopCount = markers.length;
    let pts = markers.map(m => ({ lat: m.getLngLat().lat, lng: m.getLngLat().lng, t: d.getTime() }));
    $('pSave').disabled = true;
    if ($('pRoads').checked) {
      say('Finding road route between your stops…', 'pStatus');
      try { pts = await Data.route(pts); } catch { say('Road service unavailable, so this trip uses straight lines.', 'pStatus'); }
    }
    if ($('pBack').checked) pts = pts.concat(pts.slice(0, -1).reverse());
    const name = $('pName').value.trim() || `${MONTHS[d.getMonth()]} trip`;
    skippedMonths.delete(d.getMonth());
    manual.push({ name, date: Data.fmt(d), t: d.getTime(), pts, km: Data.length(pts), stops: stopCount, on: true, manual: true });
    if (!file) {
      const years = [...new Set(manual.map(t => new Date(t.t).getFullYear()))].sort((a, b) => b - a);
      $('year').replaceChildren(...years.map(y => new Option(y, y)));
      if (!$('title').value) $('title').value = years[0];
    }
    $('pSave').disabled = false;
    $('pName').value = '';
    clearPins();
    show();
    $('picker').close();
    say(`Saved “${name}” (${stopCount} stops).`);
    $('tripsCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  $('pSave').onclick = () => saveManualTrip(false);
  $('pSkipMonth').onclick = () => {
    const month = +$('pMonth').value;
    skippedMonths.add(month);
    clearPins();
    $('picker').close();
    say(`${MONTHS[month]} marked as a month without a trip. It won't appear in your trip list.`);
    renderMonthPlanner();
  };

  // ---------- Invite links and optional counter ----------
  // Set CONFIG.siteUrl in config.js so links still work when testing locally.
  const here = window.CONFIG?.siteUrl || location.href.split('#')[0];
  const isRealWeb = /^https?:/i.test(location.protocol) && !/^(localhost|127\.0\.0\.1|0\.0\.0\.0)$/i.test(location.hostname);
  const displayHost = isRealWeb ? location.host + location.pathname.replace(/\/index\.html$/i, '').replace(/\/$/, '') : 'roadreel.app';
  const shareText = `Turn your year of travel into a cinematic 9:16 video with Roadreel! Visit ${here}`;

  let copyTimer;
  $('copyLink').onclick = async () => {
    const btn = $('copyLink'), label = $('copyLinkText');
    try {
      await navigator.clipboard.writeText(here);
      btn.classList.add('is-copied');
      label.textContent = 'Copied!';
      say('Website link copied to clipboard.', 'inviteStatus');
      clearTimeout(copyTimer);
      copyTimer = setTimeout(() => { btn.classList.remove('is-copied'); label.textContent = 'Copy link'; }, 2400);
    } catch {
      prompt('Copy this link', here);
    }
  };

  const { supabaseUrl, supabaseAnonKey } = window.CONFIG || {};
  const db = (path, body) => fetch(`${supabaseUrl}/rest/v1/${path}`, { method: 'POST', headers: { apikey: supabaseAnonKey, Authorization: `Bearer ${supabaseAnonKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  async function total() {
    if (!supabaseUrl) return;
    try { const r = await db('rpc/video_count', {}); if (r.ok) { const n = await r.json(); if (n > 0) $('counter').textContent = `${n.toLocaleString()} films created`; } } catch { }
  }
  async function count(s) {
    if (!supabaseUrl) return;
    try { await db('videos', { seconds: Math.round(s.seconds), trips: Math.min(500, s.trips.length) }); total(); } catch { }
  }
  total();

  // Subtle ambient horizon light trails on hero canvas.
  const art = $('heroArt');
  if (art) {
    const ctx = art.getContext('2d');
    const resizeArt = () => {
      const r = art.parentElement.getBoundingClientRect();
      art.width = Math.max(600, Math.round(r.width));
      art.height = Math.max(420, Math.round(r.height));
    };
    const drawArt = () => {
      const w = art.width, h = art.height;
      ctx.clearRect(0, 0, w, h);
      const trails = [
        { c: 'rgba(242,184,92,0.18)', lw: 2.2, y0: h * .82, c1y: h * .55, c2y: h * .95, y1: h * .34 },
        { c: 'rgba(78,197,212,0.16)', lw: 1.8, y0: h * .66, c1y: h * .92, c2y: h * .44, y1: h * .58 }
      ];
      for (const tr of trails) {
        ctx.save();
        ctx.strokeStyle = tr.c;
        ctx.lineWidth = tr.lw;
        ctx.beginPath();
        ctx.moveTo(-40, tr.y0);
        ctx.bezierCurveTo(w * .28, tr.c1y, w * .68, tr.c2y, w + 40, tr.y1);
        ctx.stroke();
        ctx.restore();
      }
    };
    resizeArt(); drawArt();
    window.addEventListener('resize', () => { resizeArt(); drawArt(); }, { passive: true });
  }

  // ---------- Auto-generated Share Preview Card (1200×630) ----------
  // Fallback image assets/og-share.jpg stays visible immediately; canvas swaps in only when cleanly rendered!
  const shareCanvas = $('shareCardCanvas');
  const shareFallback = $('shareFallbackImg');
  const loadImg = src => new Promise((ok, fail) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = fail;
    im.src = src;
  });
  const roundRect = (ctx, x, y, w, h, r) => {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
    else { ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  };
  const cover = (ctx, im, x, y, w, h) => {
    const r = Math.max(w / im.width, h / im.height);
    const sw = w / r, sh = h / r;
    ctx.drawImage(im, (im.width - sw) / 2, (im.height - sh) / 2, sw, sh, x, y, w, h);
  };

  let shareCardReady = false;
  async function renderShareCard() {
    if (!shareCanvas) return;
    // On file:// protocol, stick cleanly to static assets/og-share.jpg so canvas never taints on download/share
    if (!/^https?:/i.test(location.protocol)) return;
    const W = 1200, H = 630, ctx = shareCanvas.getContext('2d');
    try {
      await Promise.all([
        document.fonts?.load('800 24px RR'),
        document.fonts?.load('60px RRBlack'),
        document.fonts?.load('500 22px RR')
      ]).catch(() => { });
      const [bg, hills] = await Promise.all([loadImg('assets/hero-road.jpg'), loadImg('assets/reel-hills.jpg')]);

      ctx.save();
      cover(ctx, bg, 0, 0, W, H);
      ctx.restore();

      const lr = ctx.createLinearGradient(0, 0, W, 0);
      lr.addColorStop(0, 'rgba(6,10,16,0.92)');
      lr.addColorStop(0.55, 'rgba(6,10,16,0.70)');
      lr.addColorStop(1, 'rgba(6,10,16,0.34)');
      ctx.fillStyle = lr; ctx.fillRect(0, 0, W, H);

      const tb = ctx.createLinearGradient(0, 0, 0, H);
      tb.addColorStop(0, 'rgba(6,10,16,0.48)');
      tb.addColorStop(0.45, 'rgba(6,10,16,0.0)');
      tb.addColorStop(1, 'rgba(6,10,16,0.74)');
      ctx.fillStyle = tb; ctx.fillRect(0, 0, W, H);

      const g1 = ctx.createRadialGradient(980, 290, 20, 980, 290, 280);
      g1.addColorStop(0, 'rgba(242,184,92,0.22)');
      g1.addColorStop(1, 'rgba(242,184,92,0)');
      ctx.fillStyle = g1; ctx.fillRect(680, 0, 520, H);

      const g2 = ctx.createRadialGradient(840, 460, 10, 840, 460, 220);
      g2.addColorStop(0, 'rgba(78,197,212,0.18)');
      g2.addColorStop(1, 'rgba(78,197,212,0)');
      ctx.fillStyle = g2; ctx.fillRect(600, 180, 520, 450);

      const pw = 270, ph = 480, px = 856, py = 75;
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.62)';
      ctx.shadowBlur = 46;
      ctx.shadowOffsetY = 18;
      roundRect(ctx, px - 8, py - 8, pw + 16, ph + 16, 38);
      ctx.fillStyle = '#0b0f17'; ctx.fill();
      ctx.restore();

      roundRect(ctx, px - 8, py - 8, pw + 16, ph + 16, 38);
      ctx.strokeStyle = 'rgba(242,184,92,0.42)'; ctx.lineWidth = 2; ctx.stroke();

      ctx.save();
      roundRect(ctx, px, py, pw, ph, 30); ctx.clip();
      cover(ctx, hills, px, py, pw, ph);
      const ps = ctx.createLinearGradient(0, py, 0, py + ph);
      ps.addColorStop(0, 'rgba(6,10,16,0.82)');
      ps.addColorStop(0.32, 'rgba(6,10,16,0.08)');
      ps.addColorStop(0.66, 'rgba(6,10,16,0.08)');
      ps.addColorStop(1, 'rgba(6,10,16,0.92)');
      ctx.fillStyle = ps; ctx.fillRect(px, py, pw, ph);

      ctx.save();
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px + 148, py + 368);
      ctx.bezierCurveTo(px + 178, py + 328, px + 178, py + 288, px + 114, py + 268);
      ctx.bezierCurveTo(px + 110, py + 232, px + 178, py + 202, px + 168, py + 166);
      ctx.bezierCurveTo(px + 158, py + 148, px + 128, py + 146, px + 108, py + 142);
      ctx.strokeStyle = 'rgba(242,184,92,0.34)'; ctx.lineWidth = 12; ctx.stroke();
      const rg = ctx.createLinearGradient(px + 148, py + 368, px + 108, py + 142);
      rg.addColorStop(0, '#4ec5d4'); rg.addColorStop(0.5, '#f4f6f9'); rg.addColorStop(1, '#f2b85c');
      ctx.strokeStyle = rg; ctx.lineWidth = 4.5; ctx.stroke();
      ctx.restore();

      ctx.beginPath(); ctx.arc(px + 148, py + 368, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = '#4ec5d4'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
      ctx.beginPath(); ctx.arc(px + 108, py + 142, 13, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(242,184,92,0.28)'; ctx.fill();
      ctx.beginPath(); ctx.arc(px + 108, py + 142, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = '#f2b85c'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.stroke();

      ctx.fillStyle = '#f2b85c';
      ctx.font = '800 13px RR, system-ui, sans-serif';
      ctx.fillText(`${year()} REEL`, px + 22, py + 40);
      ctx.fillStyle = '#fff';
      ctx.font = '400 38px RRBlack, system-ui, sans-serif';
      ctx.fillText('1,420 km', px + 20, py + 82);
      ctx.font = '800 17px RR, system-ui, sans-serif';
      ctx.fillText('Hill Country Loop', px + 22, py + ph - 66);
      ctx.fillStyle = 'rgba(200,212,228,0.92)';
      ctx.font = '500 13px RR, system-ui, sans-serif';
      ctx.fillText('12 months · 60 s MP4', px + 22, py + ph - 44);
      ['#4ec5d4', '#f2b85c', '#f2b85c', 'rgba(255,255,255,0.28)'].forEach((c, i) => {
        roundRect(ctx, px + 22 + i * 57, py + ph - 28, 51, 5, 3);
        ctx.fillStyle = c; ctx.fill();
      });
      ctx.restore();

      roundRect(ctx, 24, 24, W - 48, H - 48, 22);
      ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 1.5; ctx.stroke();

      const bx = 594, by = 456, bw = 228, bh = 62;
      roundRect(ctx, bx, by, bw, bh, 15);
      ctx.fillStyle = 'rgba(11,16,24,0.88)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.16)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.beginPath(); ctx.arc(bx + 23, by + 31, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#4ec5d4'; ctx.fill();
      ctx.fillStyle = '#f4f6f9';
      ctx.font = '800 14.5px RR, system-ui, sans-serif';
      ctx.fillText('9:16 Film Ready', bx + 38, by + 28);
      ctx.fillStyle = '#9aa7ba';
      ctx.font = '500 12px RR, system-ui, sans-serif';
      ctx.fillText('Reels · Status · Stories', bx + 38, by + 46);

      const lx = 74;
      roundRect(ctx, lx, 82, 56, 56, 15);
      ctx.fillStyle = '#0f1620'; ctx.fill();
      ctx.strokeStyle = 'rgba(242,184,92,0.75)'; ctx.lineWidth = 2; ctx.stroke();
      roundRect(ctx, lx + 10, 94, 36, 32, 7);
      ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(lx + 15, 128);
      ctx.bezierCurveTo(lx + 14, 118, lx + 31, 117, lx + 33, 107);
      ctx.bezierCurveTo(lx + 34, 101, lx + 28, 99, lx + 26, 95);
      const lg = ctx.createLinearGradient(lx + 15, 128, lx + 35, 95);
      lg.addColorStop(0, '#4ec5d4'); lg.addColorStop(0.55, '#f4f6f9'); lg.addColorStop(1, '#f2b85c');
      ctx.strokeStyle = lg; ctx.lineWidth = 4.6; ctx.lineCap = 'round'; ctx.stroke();
      ctx.beginPath(); ctx.arc(lx + 38, 99, 4.2, 0, Math.PI * 2); ctx.fillStyle = '#f2b85c'; ctx.fill();

      ctx.fillStyle = '#f4f6f9';
      ctx.font = '800 22px RR, system-ui, sans-serif';
      ctx.fillText('ROADREEL', lx + 72, 109);
      ctx.fillStyle = '#9aa7ba';
      ctx.font = '800 10.5px RR, system-ui, sans-serif';
      ctx.fillText('TRAVEL FILM STUDIO', lx + 73, 129);

      ctx.fillStyle = '#f7f9fc';
      ctx.font = '400 62px RRBlack, system-ui, sans-serif';
      ctx.fillText('Turn your year', lx, 232);
      ctx.fillText('of travel into a', lx, 300);
      ctx.fillStyle = '#f2b85c';
      ctx.fillText('cinematic reel.', lx, 368);

      ctx.fillStyle = '#c2d0e2';
      ctx.font = '500 21px RR, system-ui, sans-serif';
      ctx.fillText('Import Google Maps Timeline or pin 12 months of trips.', lx, 426);
     ctx.fillText('Created in your browser — your Timeline file stays local.', lx, 456);
      const ctaText = `Visit  ${displayHost}  →`;
      ctx.font = '800 19px RR, system-ui, sans-serif';
      const tw = ctx.measureText(ctaText).width;
      const cw = Math.min(480, Math.max(296, tw + 52));
      roundRect(ctx, lx, 502, cw, 56, 14);
      const cg = ctx.createLinearGradient(lx, 502, lx + cw, 558);
      cg.addColorStop(0, '#f7cb78'); cg.addColorStop(1, '#e6a13b');
      ctx.fillStyle = cg; ctx.fill();
      ctx.fillStyle = '#070a0f';
      ctx.fillText(ctaText, lx + 26, 537, cw - 52);

      if (lx + cw + 22 < bx - 12) {
        ctx.fillStyle = '#d4dde9';
        ctx.font = '500 14.5px RR, system-ui, sans-serif';
        ctx.fillText('by Nipun Chamuditha', lx + cw + 22, 535);
      }

      shareCardReady = true;
      shareCanvas.classList.remove('hidden');
      shareFallback?.classList.add('hidden');
    } catch {
      shareCanvas.classList.add('hidden');
      shareFallback?.classList.remove('hidden');
    }
  }

  // Separate export canvas: never shown in the website section.
  // Build it as soon as the page loads so the browser's share permission is still
  // available when the user taps one of the social buttons.
  const statusCanvas = document.createElement('canvas');
  statusCanvas.width = 1080;
  statusCanvas.height = 1920;
  let statusCardReady = false;
  let statusBlobPromise = null;
  let cachedStatusBlob = null;

  function drawStatusFallback(ctx, W, H) {
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#081321');
    bg.addColorStop(.48, '#162a38');
    bg.addColorStop(1, '#060a11');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(770, 780, 20, 770, 780, 760);
    glow.addColorStop(0, 'rgba(242,184,92,.23)');
    glow.addColorStop(1, 'rgba(242,184,92,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.strokeStyle = 'rgba(242,184,92,.72)';
    ctx.lineWidth = 13;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(120, 1110);
    ctx.bezierCurveTo(420, 910, 760, 1040, 930, 720);
    ctx.bezierCurveTo(1070, 460, 730, 360, 900, 180);
    ctx.stroke();
    ctx.restore();
  }

  async function renderStatusCard() {
    if (statusCardReady) return true;
    const W = 1080, H = 1920;
    const ctx = statusCanvas.getContext('2d');
    if (!ctx) {
      console.error('Roadreel: this browser could not create a 2D canvas context.');
      return false;
    }
    try {
      // Fonts and scenic photos are enhancements, not requirements. If either
      // asset fails to load (for example because the site is deployed in a
      // subfolder), still create a valid downloadable status image.
      if (document.fonts?.load) {
        await Promise.all([
          document.fonts.load('800 28px RR'),
          document.fonts.load('60px RRBlack'),
          document.fonts.load('500 24px RR')
        ]).catch(() => {});
      }

      const assetUrl = name => new URL(name, document.baseURI).href;
      // Use the embedded photos when present: they also work from a local file.
      const [bg, hills] = await Promise.all(['bg', 'hills'].map((key, i) =>
        loadImg(window.SHARE_PHOTOS?.[key] || assetUrl(['assets/hero-road.jpg', 'assets/reel-hills.jpg'][i]))
          .catch(err => { console.warn('Roadreel share photo unavailable:', err); return null; })));

      ctx.clearRect(0, 0, W, H);
      if (bg) {
        cover(ctx, bg, 0, 0, W, H);
      } else {
        drawStatusFallback(ctx, W, H);
      }
      const shade = ctx.createLinearGradient(0, 0, 0, H);
      shade.addColorStop(0, 'rgba(5,9,15,.88)');
      shade.addColorStop(.42, 'rgba(5,9,15,.25)');
      shade.addColorStop(.72, 'rgba(5,9,15,.55)');
      shade.addColorStop(1, 'rgba(5,9,15,.96)');
      ctx.fillStyle = shade; ctx.fillRect(0, 0, W, H);

      // Brand header
      ctx.fillStyle = '#f2b85c';
      ctx.font = '800 30px RR, system-ui, sans-serif';
      ctx.fillText('ROADREEL', 76, 125);
      ctx.fillStyle = '#c1ccda';
      ctx.font = '800 17px RR, system-ui, sans-serif';
      ctx.fillText('TRAVEL FILM STUDIO', 78, 158);

      // Main message
      ctx.fillStyle = '#fff';
      ctx.font = '400 76px RRBlack, system-ui, sans-serif';
      ctx.fillText('Your year,', 76, 340);
      ctx.fillText('in motion.', 76, 430);
      ctx.fillStyle = '#f2b85c';
      ctx.font = '500 30px RR, system-ui, sans-serif';
      ctx.fillText('Turn your travels into a cinematic reel.', 80, 495, 920);

      // Large vertical phone preview. Scenic photo is optional; the gradient
      // keeps the image complete when local photos are unavailable.
      const px = 190, py = 610, pw = 700, ph = 1040;
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,.58)'; ctx.shadowBlur = 50; ctx.shadowOffsetY = 22;
      roundRect(ctx, px - 12, py - 12, pw + 24, ph + 24, 48);
      ctx.fillStyle = '#080d15'; ctx.fill(); ctx.restore();
      ctx.save(); roundRect(ctx, px, py, pw, ph, 38); ctx.clip();
      if (hills) {
        cover(ctx, hills, px, py, pw, ph);
      } else {
        const phoneBg = ctx.createLinearGradient(px, py, px + pw, py + ph);
        phoneBg.addColorStop(0, '#203c4a');
        phoneBg.addColorStop(.55, '#11212d');
        phoneBg.addColorStop(1, '#070d16');
        ctx.fillStyle = phoneBg; ctx.fillRect(px, py, pw, ph);
      }
      const pg = ctx.createLinearGradient(0, py, 0, py + ph);
      pg.addColorStop(0, 'rgba(4,8,14,.74)'); pg.addColorStop(.45, 'rgba(4,8,14,.05)'); pg.addColorStop(1, 'rgba(4,8,14,.88)');
      ctx.fillStyle = pg; ctx.fillRect(px, py, pw, ph);
      ctx.strokeStyle = 'rgba(242,184,92,.9)'; ctx.lineWidth = 9; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(px + 150, py + 820); ctx.bezierCurveTo(px + 270, py + 690, px + 420, py + 590, px + 350, py + 430); ctx.bezierCurveTo(px + 300, py + 320, px + 500, py + 260, px + 520, py + 160); ctx.stroke();
      ctx.fillStyle = '#f2b85c'; ctx.beginPath(); ctx.arc(px + 520, py + 160, 17, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = '800 28px RR, system-ui, sans-serif'; ctx.fillText(`${year()} TRAVEL FILM`, px + 48, py + 86);
      ctx.font = '400 64px RRBlack, system-ui, sans-serif'; ctx.fillText('Explore more.', px + 48, py + ph - 150);
      ctx.fillStyle = '#d6e0ed'; ctx.font = '500 28px RR, system-ui, sans-serif'; ctx.fillText('Remember every journey.', px + 50, py + ph - 95);
      ctx.restore();

      // CTA and creator watermark
      roundRect(ctx, 76, 1720, 928, 105, 24);
      const cg = ctx.createLinearGradient(76, 1720, 1004, 1825);
      cg.addColorStop(0, '#f7cb78'); cg.addColorStop(1, '#e6a13b');
      ctx.fillStyle = cg; ctx.fill();
      ctx.fillStyle = '#080d15'; ctx.font = '800 31px RR, system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.fillText(`CREATE YOUR REEL  ·  ${displayHost}`, 540, 1784, 850);
      ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,.78)';
      ctx.font = '500 20px RR, system-ui, sans-serif';
      ctx.fillText('© Roadreel- by Nipun Chamuditha', 1004, 1880, 900);
      ctx.textAlign = 'left';

      statusCardReady = true;
      return true;
    } catch (err) {
      console.error('Roadreel status image rendering failed:', err);
      // Last-resort artwork makes the action recoverable even if a decoration
      // fails in a particular browser implementation.
      try {
        ctx.clearRect(0, 0, W, H);
        drawStatusFallback(ctx, W, H);
        ctx.fillStyle = '#f2b85c'; ctx.font = '800 34px system-ui, sans-serif';
        ctx.fillText('ROADREEL', 76, 130);
        ctx.fillStyle = '#fff'; ctx.font = 'bold 78px system-ui, sans-serif';
        ctx.fillText('Your year,', 76, 340); ctx.fillText('in motion.', 76, 430);
        ctx.fillStyle = '#f2b85c'; ctx.font = '30px system-ui, sans-serif';
        ctx.fillText('Turn your travels into a cinematic reel.', 76, 500, 920);
        ctx.fillStyle = '#fff'; ctx.font = '22px system-ui, sans-serif'; ctx.textAlign = 'right';
        ctx.fillText('© Roadreel- by Nipun Chamuditha', 1004, 1880, 900);
        ctx.textAlign = 'left';
        statusCardReady = true;
        return true;
      } catch (fallbackError) {
        console.error('Roadreel fallback image rendering failed:', fallbackError);
        return false;
      }
    }
  }

  function getStatusBlob() {
    if (!statusBlobPromise) {
      statusBlobPromise = (async () => {
        const ready = await renderStatusCard();
        if (!ready) return null;
        return await new Promise(resolve => {
          try { statusCanvas.toBlob(blob => resolve(blob || null), 'image/png'); }
          catch (err) { console.error('Roadreel could not export the status image:', err); resolve(null); }
        });
      })();
    }
    return statusBlobPromise;
  }

  function downloadBlob(blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'roadreel-whatsapp-status-9x16.png';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  function shareUrlFor(platform) {
    const message = 'Turn your travels into a cinematic reel with Roadreel!';
    if (platform === 'whatsapp') return `https://wa.me/?text=${encodeURIComponent(`${message} ${here}`)}`;
    if (platform === 'facebook') return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(here)}`;
    if (platform === 'x') return `https://twitter.com/intent/tweet?text=${encodeURIComponent(message)}&url=${encodeURIComponent(here)}`;
    return here;
  }

  async function shareStatusPhoto(platform = 'share') {
    // The image is pre-rendered on page load. Use the cached Blob directly so
    // the native share call stays inside the user's click activation.
    const blob = cachedStatusBlob || await getStatusBlob();
    if (!blob) {
      say('The status image could not be created in this browser. Please reload the page and try again.', 'inviteStatus');
      return;
    }

    const cardFile = new File([blob], 'roadreel-whatsapp-status-9x16.png', { type: 'image/png' });
    const shareMessage = 'Turn your travels into a cinematic reel with Roadreel. Create yours here:';
    const canShareFile = location.protocol !== 'file:' && !!(navigator.share && navigator.canShare?.({ files: [cardFile] }));

    if (canShareFile) {
      try {
        // On supported phones/desktops, the native share sheet receives BOTH
        // the generated PNG and the website link. The user chooses the app.
        await navigator.share({
          files: [cardFile],
          title: 'Roadreel — Travel Film Studio',
          text: shareMessage,
          url: here
        });
        say('Choose WhatsApp, Facebook, or another app in the share panel. The 9:16 photo and website link are ready to share.', 'inviteStatus');
        return;
      } catch (err) {
        if (err.name === 'AbortError') return;
        console.warn('Native image sharing was unavailable:', err);
      }
    }

    if (location.protocol === 'file:') {
      say('Sharing needs a local server. Close this tab, double-click start.bat in the roadreel folder, then try again.', 'inviteStatus');
    } else if (platform !== 'share') {
      window.open(shareUrlFor(platform), '_blank', 'noopener,noreferrer');
      say('This browser cannot attach the photo, so only the link was shared.', 'inviteStatus');
    } else {
      say('This browser cannot share photos. Try Chrome on your phone.', 'inviteStatus');
    }
  }

  $('saveCardBtn').onclick = async () => {
    const blob = await getStatusBlob();
    if (!blob) {
      say('The 9:16 image could not be created. Please reload the page and try again.', 'inviteStatus');
      return;
    }
    downloadBlob(blob);
    say('Your 9:16 status photo was downloaded.', 'inviteStatus');
  };

  $('shareCardBtn').onclick = () => shareStatusPhoto('share');
  $('inviteWa').onclick = () => shareStatusPhoto('whatsapp');
  $('inviteFb').onclick = () => shareStatusPhoto('facebook');
  $('inviteX').onclick = () => shareStatusPhoto('x');

  // Pre-render and cache the status image before the user taps a share action.
  getStatusBlob().then(blob => {
    cachedStatusBlob = blob;
    const badge = $('counter');
    if (blob && badge && !window.CONFIG?.supabaseUrl) badge.textContent = '9:16 photo ready';
    if (!blob) say('The status photo is not ready yet. Refresh the page to retry.', 'inviteStatus');
  });

  // Initialize dynamic UI on load
  renderMonthPlanner();
  updateSongLabel();
  renderShareCard();
})();
