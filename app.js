/* Duinduel: speurtocht-quiz voor twee door de Schoorlse Duinen.
   Elke telefoon speelt zelfstandig; geen server, werkt offline. */
(() => {
  'use strict';

  const VERSION = 'v4';
  const R = window.ROUTE;
  const Q = window.QUIZ;
  const params = new URLSearchParams(location.search);
  const STORE = 'duinduel-state';
  const ARRIVE_M = 35;        // straal waarbinnen je bij een stop bent
  const OFFROUTE_M = 60;      // verder dan dit van de route: waarschuwing
  const SIM_SPEED = 25;       // meter per seconde in de simulatie
  const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  const TILE_CACHE = 'duinduel-tiles';

  // ---------- helpers ----------
  const $ = (s, el = document) => el.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = n => Math.round(n).toLocaleString('nl-NL');
  const fmtDist = m => m >= 1000 ? (m / 1000).toLocaleString('nl-NL', { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + ' km' : Math.max(0, Math.round(m / 10) * 10) + ' m';
  const toRad = d => d * Math.PI / 180;
  function dist(a, b) {
    const R0 = 6371000, dLa = toRad(b[0] - a[0]), dLo = toRad(b[1] - a[1]);
    const h = Math.sin(dLa / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLo / 2) ** 2;
    return 2 * R0 * Math.asin(Math.sqrt(h));
  }
  function cumulative(line) {
    const c = [0];
    for (let i = 1; i < line.length; i++) c.push(c[i - 1] + dist(line[i - 1], line[i]));
    return c;
  }
  // Projecteer een punt op een lijn: afstand langs de lijn en afstand tot de lijn.
  // lo/hi beperken de zoektocht tot een stuk van de lijn (handig waar het pad langs zichzelf terugloopt).
  function project(p, line, cum, lo = -Infinity, hi = Infinity) {
    const kx = Math.cos(toRad(p[0])) * 111320, ky = 110540;
    let best = { off: Infinity, along: 0 };
    for (let i = 1; i < line.length; i++) {
      if (cum[i] < lo || cum[i - 1] > hi) continue;
      const a = line[i - 1], b = line[i];
      const ax = (a[1] - p[1]) * kx, ay = (a[0] - p[0]) * ky;
      const dx = (b[1] - a[1]) * kx, dy = (b[0] - a[0]) * ky;
      const L2 = dx * dx + dy * dy;
      let t = L2 ? -(ax * dx + ay * dy) / L2 : 0;
      t = Math.max(0, Math.min(1, t));
      const off = Math.hypot(ax + t * dx, ay + t * dy);
      // Bij een gelijke afstand (heen en terug over hetzelfde pad) wint het eerdere stuk.
      if (off < best.off - 0.5) best = { off, along: cum[i - 1] + t * (cum[i] - cum[i - 1]) };
    }
    return best;
  }
  function pointAt(line, cum, along) {
    along = Math.max(0, Math.min(cum[cum.length - 1], along));
    let i = 1;
    while (i < cum.length - 1 && cum[i] < along) i++;
    const t = (along - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1);
    return [line[i - 1][0] + t * (line[i][0] - line[i - 1][0]), line[i - 1][1] + t * (line[i][1] - line[i - 1][1])];
  }
  function toast(msg, ms = 2600) {
    const t = $('#toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, ms);
  }
  const vibrate = p => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) { /* niet ondersteund */ } };

  const ICON = {
    cup: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h13v5a6 6 0 0 1-6 6h-1a6 6 0 0 1-6-6V9z"/><path d="M17 11h1.5a2.5 2.5 0 0 1 0 5H17"/><path d="M8 3c0 1.5 1 1.5 1 3M12 3c0 1.5 1 1.5 1 3"/></svg>',
    locate: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5" fill="currentColor"/><path d="M12 1v3M12 20v3M1 12h3M20 12h3"/></svg>',
    list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M9 6h12M9 12h12M9 18h12"/><circle cx="4" cy="6" r="1.4" fill="currentColor"/><circle cx="4" cy="12" r="1.4" fill="currentColor"/><circle cx="4" cy="18" r="1.4" fill="currentColor"/></svg>',
    menu: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>',
    heart: '<svg viewBox="0 0 24 24"><path d="M12 21s-7.5-4.6-9.6-9.4A5.4 5.4 0 0 1 12 5.9a5.4 5.4 0 0 1 9.6 5.7C19.5 16.4 12 21 12 21z"/></svg>',
    logo: '<svg viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#2f6690"/><circle cx="46" cy="18" r="7" fill="#f2c14e"/><path d="M0 44 C14 28 24 30 34 40 S52 36 64 30 V64 H0Z" fill="#e9d8a6"/><path d="M0 52 C16 42 30 46 40 52 S56 50 64 46 V64 H0Z" fill="#4e7a3a"/></svg>'
  };
  const SHAPES = [
    '<svg viewBox="0 0 24 24"><path d="M12 3l10 18H2z"/></svg>',
    '<svg viewBox="0 0 24 24"><path d="M12 2l10 10-10 10L2 12z"/></svg>',
    '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/></svg>',
    '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/></svg>'
  ];

  // ---------- route ----------
  const HEEN = R.heen, TERUG = R.terug;
  const HEEN_CUM = cumulative(HEEN), TERUG_CUM = cumulative(TERUG);
  const STOPS = R.stops;

  // ---------- staat ----------
  function fresh() {
    return {
      started: false, me: '', other: '', set: Q.real ? 'real' : 'mock', code: '', sim: params.has('sim'),
      stop: 0, qi: 0, answers: {}, total: 0, streak: 0, live: null,
      opp: null, phase: 'heen', simAlong: 0, letterSeen: false, seen: [], navAlong: 0
    };
  }
  function load() { try { return JSON.parse(localStorage.getItem(STORE)); } catch (e) { return null; } }
  function save() { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) { /* privévenster */ } }
  let S = Object.assign(fresh(), load() || {});
  let SET = null;                       // actieve vragenset (mock of ontsleuteld)
  let STORY = null;                     // brief en herinneringen (alleen met startcode)
  const ui = { screen: null, follow: true, pos: null, acc: null, gpsMsg: '', simTimer: null, qTimer: null };

  // ---------- vragen ----------
  async function decryptBlob(enc, code) {
    const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
    const te = new TextEncoder();
    const base = await crypto.subtle.importKey('raw', te.encode(code.trim().toUpperCase()), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: b64(enc.salt), iterations: enc.iter || 200000, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(enc.iv) }, key, b64(enc.data));
    return JSON.parse(new TextDecoder().decode(pt));
  }
  async function loadSet() {
    if (S.set === 'real') {
      if (!Q.real) throw new Error('De echte vragen staan nog niet in de app.');
      SET = await decryptBlob(Q.real, S.code);
      STORY = Q.story ? await decryptBlob(Q.story, S.code).catch(() => null) : null;
    } else {
      SET = Q.mock;
      STORY = null;
    }
    drawMemories();
  }
  function questionsFor(stopIdx) {
    const st = STOPS[stopIdx];
    if (SET.id === 'mock') {
      const fin = SET.questions.find(q => q.finale);
      const rest = SET.questions.filter(q => !q.finale);
      return st.finale ? [fin] : [rest[stopIdx % rest.length]];
    }
    const list = SET.questions.filter(q => q.stop === st.n);
    return list.length ? list : [];
  }
  const key = (s, i) => s + '-' + i;
  const limitOf = q => (q.time || (q.type === 'estimate' ? 25 : 20));

  function scoreFor(q, ans, tSec) {
    const mult = q.finale ? 2 : 1;
    if (ans == null) return { correct: false, points: 0 };
    if (q.type === 'estimate') {
      const err = Math.abs(Number(ans) - q.answer);
      const frac = Math.max(0, 1 - err / (q.tolerance || Math.max(1, Math.abs(q.answer) * 0.5)));
      return { correct: err === 0, close: frac > 0, points: Math.round(frac * 1000 / 10) * 10 * mult };
    }
    if (q.type === 'search') return { correct: ans === 'me', points: ans === 'me' ? 500 * mult : 0 };
    const correct = q.type === 'tf' ? ans === q.answer : ans === q.answer;
    if (!correct) return { correct: false, points: 0 };
    const speed = Math.max(0, 1 - tSec / limitOf(q));
    return { correct: true, points: Math.round((500 + 500 * speed) / 10) * 10 * mult };
  }

  // ---------- kaart ----------
  let map, meMarker, accCircle, stopMarkers = [], heenLine, terugLine;
  function initMap() {
    map = L.map('map', { zoomControl: false, attributionControl: true }).setView([STOPS[0].lat, STOPS[0].lon], 15);
    L.tileLayer(TILE_URL, { maxZoom: 19, maxNativeZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(map);
    L.polyline(HEEN, { color: '#fff', weight: 9, opacity: .9 }).addTo(map);
    heenLine = L.polyline(HEEN, { color: '#2f6690', weight: 5 }).addTo(map);
    terugLine = L.polyline(TERUG, { color: '#8a4b2a', weight: 4, dashArray: '2 9', lineCap: 'round' }).addTo(map);
    L.circleMarker([R.start.lat, R.start.lon], { radius: 7, color: '#fff', weight: 3, fillColor: '#4e7a3a', fillOpacity: 1 })
      .addTo(map).bindTooltip('Start: ' + R.start.name);
    STOPS.forEach((st, i) => {
      const m = L.marker([st.lat, st.lon], { icon: stopIcon(i), keyboard: false }).addTo(map);
      m.bindTooltip(st.n + '. ' + st.name, { direction: 'top', offset: [0, -14] });
      stopMarkers.push(m);
    });
    meMarker = L.marker([0, 0], { icon: L.divIcon({ className: '', html: '<div class="me-dot"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }), interactive: false, zIndexOffset: 1000 });
    accCircle = L.circle([0, 0], { radius: 1, color: '#1a73e8', weight: 1, fillOpacity: .08, interactive: false });
    map.on('dragstart', () => { ui.follow = false; });
    map.fitBounds(L.latLngBounds(HEEN.concat(TERUG)), { paddingTopLeft: [20, 70], paddingBottomRight: [20, 200] });
  }
  function stopIcon(i) {
    const st = STOPS[i];
    const state = i < S.stop ? 'done' : (i === S.stop && S.phase === 'heen' ? 'next' : 'todo');
    const cls = 'stop-marker ' + state + (st.finale ? ' finale' : '');
    const inner = st.finale ? ICON.cup : (i < S.stop ? '&#10003;' : st.n);
    const size = st.finale ? 36 : 30;
    return L.divIcon({ className: '', html: `<div class="${cls}">${inner}</div>`, iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
  }
  function refreshMarkers() {
    stopMarkers.forEach((m, i) => m.setIcon(stopIcon(i)));
    const home = S.phase === 'terug';
    heenLine.setStyle({ opacity: home ? .35 : 1 });
    terugLine.setStyle({ dashArray: home ? null : '2 9', weight: home ? 5 : 4, color: home ? '#2f6690' : '#8a4b2a' });
  }

  // ---------- onze reis: herinneringen op de kaart ----------
  let memMarkers = [];
  const memSeen = i => S.seen.includes(i);
  function memIcon(i) {
    return L.divIcon({ className: '', html: `<div class="heart-marker ${memSeen(i) ? 'seen' : ''}">${ICON.heart}</div>`, iconSize: [22, 22], iconAnchor: [11, 11] });
  }
  function drawMemories() {
    if (!map) return;
    memMarkers.forEach(m => m.remove()); memMarkers = [];
    if (!STORY) return;
    STORY.memories.forEach((m, i) => {
      if (m.finale) { memMarkers.push(null); return; }
      const p = pointAt(HEEN, HEEN_CUM, m.along);
      const mk = L.marker(p, { icon: memIcon(i), keyboard: false, zIndexOffset: -100 }).addTo(map);
      mk.on('click', () => { if (memSeen(i)) renderMemory(i, closeOverlay, 'Terug naar kaart'); else toast('Deze herinnering kom je onderweg tegen.'); });
      memMarkers.push(mk);
    });
  }
  function refreshMemMarkers() { memMarkers.forEach((mk, i) => { if (mk) mk.setIcon(memIcon(i)); }); }
  function markSeen(i) { if (!memSeen(i)) { S.seen.push(i); save(); refreshMemMarkers(); } }
  // Herinneringen die je onderweg passeert (op GPS) of die nog openstaan voor een stop.
  function dueMemories(uptoAlong, includeFinale) {
    if (!STORY) return [];
    return STORY.memories.map((m, i) => i).filter(i => !memSeen(i) && (STORY.memories[i].finale ? includeFinale : STORY.memories[i].along <= uptoAlong));
  }
  function runSteps(steps, done) {
    const next = () => { const f = steps.shift(); if (f) f(next); else done(); };
    next();
  }

  // ---------- positie ----------
  function setPos(lat, lon, acc) {
    const first = !ui.pos;
    ui.pos = [lat, lon]; ui.acc = acc;
    if (first && !ui.screen) map.setView(ui.pos, 16, { animate: false });
    meMarker.setLatLng(ui.pos); if (!map.hasLayer(meMarker)) meMarker.addTo(map);
    accCircle.setLatLng(ui.pos).setRadius(acc || 1); if (!map.hasLayer(accCircle)) accCircle.addTo(map);
    if (ui.follow && !ui.screen) map.panTo(ui.pos, { animate: true });
    updateSheet();
  }
  function startGps() {
    if (S.sim) { startSim(); return; }
    if (!('geolocation' in navigator)) { ui.gpsMsg = 'Deze browser heeft geen GPS.'; updateSheet(); return; }
    if (startGps.id != null) return;
    ui.gpsMsg = 'GPS zoeken…';
    startGps.id = navigator.geolocation.watchPosition(
      p => { ui.gpsMsg = ''; setPos(p.coords.latitude, p.coords.longitude, p.coords.accuracy); },
      e => { ui.gpsMsg = e.code === 1 ? 'Geen toestemming voor locatie. Zet locatie aan voor deze site.' : 'GPS-signaal zwak. Je kunt ook zelf op "We zijn er" tikken.'; updateSheet(); },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 20000 });
  }
  function simLine() { return S.phase === 'terug' ? [TERUG, TERUG_CUM] : [HEEN, HEEN_CUM]; }
  function startSim() {
    const [line, cum] = simLine();
    const p = pointAt(line, cum, S.simAlong);
    setPos(p[0], p[1], 8);
  }
  function simStep(meters) {
    const [line, cum] = simLine();
    S.simAlong = Math.min(cum[cum.length - 1], S.simAlong + meters); save();
    const p = pointAt(line, cum, S.simAlong);
    setPos(p[0], p[1], 8);
  }
  function simToggle() {
    if (ui.simTimer) { clearInterval(ui.simTimer); ui.simTimer = null; }
    else ui.simTimer = setInterval(() => simStep(SIM_SPEED), 1000);
    updateSheet(true);
  }
  function simNext() {
    if (S.phase === 'terug') { S.simAlong = TERUG_CUM[TERUG_CUM.length - 1]; simStep(0); return; }
    const st = STOPS[S.stop]; if (!st) return;
    S.simAlong = Math.max(S.simAlong, st.along - 5); simStep(0);
  }

  // ---------- onderpaneel ----------
  // Positie op de heenweg, alleen gezocht tussen de vorige en de volgende stop.
  // Daarbinnen eerst rond de afstand die we al gelopen hebben (S.navAlong), want bij stop 7
  // loopt het pad heen en terug over hetzelfde spoor.
  function heenProj(p) {
    const i = Math.min(S.stop, STOPS.length - 1);
    const sLo = i > 0 ? STOPS[i - 1].along - 30 : -Infinity, sHi = STOPS[i].along + 30;
    const base = Math.max(S.navAlong || 0, i > 0 ? STOPS[i - 1].along : 0);
    let pr = project(p, HEEN, HEEN_CUM, Math.max(sLo, base - 25), Math.min(sHi, base + 300));
    if (pr.off > OFFROUTE_M) pr = project(p, HEEN, HEEN_CUM, sLo, sHi);
    if (pr.off < 40 && pr.along > (S.navAlong || 0)) S.navAlong = pr.along;
    return pr;
  }
  function navInfo() {
    if (!ui.pos) return null;
    if (S.phase === 'terug') {
      const pr = project(ui.pos, TERUG, TERUG_CUM);
      const left = pr.off < OFFROUTE_M ? TERUG_CUM[TERUG_CUM.length - 1] - pr.along : dist(ui.pos, TERUG[TERUG.length - 1]);
      return { left, off: pr.off, here: false };
    }
    const st = STOPS[S.stop];
    const pr = heenProj(ui.pos);
    const straight = dist(ui.pos, [st.lat, st.lon]);
    const radius = ARRIVE_M + Math.min(ui.acc || 0, 40) * 0.5;
    const left = pr.off < OFFROUTE_M ? Math.max(st.along - pr.along, straight) : straight;
    return { left, off: pr.off, straight, here: straight <= radius };
  }
  let sheetBuilt = '';
  function updateSheet(force) {
    const sheet = $('#sheet');
    if (!S.started || ui.screen) { sheet.hidden = true; return; }
    sheet.hidden = false;
    const home = S.phase === 'terug';
    const st = STOPS[S.stop];
    const sig = [home, S.stop, S.sim, !!ui.simTimer].join('|');
    if (force || sig !== sheetBuilt) {
      sheetBuilt = sig;
      sheet.innerHTML = `
        <div class="next">
          <div class="badge ${home || st.finale ? 'finale' : ''}">${home ? '&#8962;' : (st.finale ? ICON.cup : st.n)}</div>
          <div class="txt"><b>${home ? (STORY ? 'Op naar de volgende jaren' : 'Terug naar huis') : esc(st.name)}</b><small>${home ? 'Over het fietspad terug naar het huisje.' : esc(st.hint)}</small></div>
          <div class="dist" id="nav-dist">…<small>${home ? 'naar huis' : 'tot de stop'}</small></div>
        </div>
        <div class="warn" id="nav-warn" hidden></div>
        <div class="status" id="nav-status" hidden></div>
        <div class="mem-teaser" id="nav-mem" hidden></div>
        <div class="row">
          ${home ? `<button class="btn" data-act="score">Eindstand</button>` : `<button class="btn" id="arrive" data-act="arrive">We zijn er</button>`}
          <button class="icon-btn" data-act="center" aria-label="Centreer op mij">${ICON.locate}</button>
          <button class="icon-btn" data-act="stops" aria-label="Alle stops">${ICON.list}</button>
          <button class="icon-btn" data-act="menu" aria-label="Menu">${ICON.menu}</button>
        </div>
        ${S.sim ? `<div class="sim">Simulatie <button class="btn small" data-act="sim-walk">${ui.simTimer ? 'Pauze' : 'Lopen'}</button><button class="btn small" data-act="sim-next">${home ? 'Naar huis' : 'Naar stop'}</button></div>` : ''}`;
    }
    const info = navInfo();
    const d = $('#nav-dist'), w = $('#nav-warn'), s = $('#nav-status'), a = $('#arrive');
    if (info) d.firstChild.textContent = fmtDist(info.left);
    if (info && info.off > OFFROUTE_M && !(info.here)) { w.hidden = false; w.textContent = `Je bent ${fmtDist(info.off)} van de route af. Volg de blauwe lijn.`; } else w.hidden = true;
    if (ui.gpsMsg) { s.hidden = false; s.textContent = ui.gpsMsg; } else s.hidden = true;
    if (a) {
      const here = info && info.here;
      a.className = 'btn ' + (here ? 'hot' : '');
      a.textContent = here ? (st.finale ? 'Start de finale' : `Open stop ${st.n}`) : 'We zijn er';
      if (here && updateSheet.lastHere !== S.stop) { updateSheet.lastHere = S.stop; vibrate([120, 60, 120]); toast(`Stop ${st.n} bereikt: ${st.name}`); }
    }
    if (home && info && info.left < 40 && !S.homeToasted) { S.homeToasted = true; save(); toast('Thuis! Lekker gelopen.'); }
    // Onze reis: herinneringen die je onderweg passeert, en een vooruitblik op de volgende.
    const mt = $('#nav-mem');
    if (STORY && !home && ui.pos) {
      const pr = heenProj(ui.pos);
      if (pr.off < OFFROUTE_M) {
        const prog = Math.max(pr.along, S.navAlong || 0);
        const due = dueMemories(prog + 20, false);
        if (due.length && S.letterSeen) {
          vibrate([80, 60, 80]);
          if (ui.simTimer) simToggle();
          runSteps(due.map(i => next => renderMemory(i, next)), closeOverlay);
          return;
        }
        const nx = STORY.memories.findIndex((m, i) => !memSeen(i) && !m.finale);
        if (nx >= 0 && S.letterSeen) {
          mt.hidden = false;
          mt.innerHTML = `${ICON.heart}<span>Onze reis: <b>${esc(STORY.memories[nx].when)}</b> over ${fmtDist(Math.max(0, STORY.memories[nx].along - prog))}</span>`;
        } else mt.hidden = true;
      } else mt.hidden = true;
    } else if (mt) mt.hidden = true;
  }

  // ---------- schermen ----------
  const overlay = $('#overlay');
  function show(screen, html) {
    ui.screen = screen;
    overlay.hidden = false;
    overlay.innerHTML = `<div class="screen">${html}</div>`;
    overlay.scrollTop = 0;
    $('#sheet').hidden = true;
  }
  function closeOverlay() {
    ui.screen = null; overlay.hidden = true; overlay.innerHTML = '';
    clearInterval(ui.qTimer);
    updateTop(); refreshMarkers(); updateSheet(true);
    setTimeout(() => map.invalidateSize(), 50);
    if (ui.pos && ui.follow) map.panTo(ui.pos);
  }
  function updateTop() {
    $('#topbar').hidden = !S.started;
    $('#top-name').textContent = S.me || '';
    $('#top-score').textContent = fmt(S.total);
  }

  function renderStart() {
    const realOk = !!Q.real;
    show('start', `
      <div class="logo">${ICON.logo}<div><h1>Duinduel</h1></div></div>
      <p class="lead">Een quizduel door de Schoorlse Duinen. ${fmtDist(R.heenLength)} lopen, ${STOPS.length} stops, de finale bij De Berenkuil. Wie wint, wordt daar getrakteerd.</p>
      <div class="card">
        <label class="field"><span>Jouw naam</span><input id="f-me" autocomplete="off" value="${esc(S.me)}" maxlength="20"></label>
        <label class="field"><span>Naam van je tegenstander</span><input id="f-other" autocomplete="off" value="${esc(S.other)}" maxlength="20"></label>
      </div>
      <div class="card">
        <h3>Vragen</h3>
        <div class="seg">
          <label><input type="radio" name="set" value="mock" ${S.set !== 'real' ? 'checked' : ''}>Testvragen</label>
          <label class="${realOk ? '' : 'off'}"><input type="radio" name="set" value="real" ${S.set === 'real' ? 'checked' : ''} ${realOk ? '' : 'disabled'}>Echte speurtocht</label>
        </div>
        <label class="field" id="code-wrap" style="margin-top:12px" ${S.set === 'real' ? '' : 'hidden'}><span>Startcode</span><input id="f-code" autocomplete="off" autocapitalize="characters" value="${esc(S.code)}"></label>
        <div class="hint">${realOk ? 'De echte vragen gaan pas open met de startcode.' : 'De echte vragen komen later in de app. Nu kun je de spelvorm testen.'}</div>
      </div>
      <div class="card">
        <h3>Locatie</h3>
        <div class="seg">
          <label><input type="radio" name="loc" value="gps" ${S.sim ? '' : 'checked'}>GPS, in de duinen</label>
          <label><input type="radio" name="loc" value="sim" ${S.sim ? 'checked' : ''}>Thuis testen</label>
        </div>
        <div class="hint">Thuis testen laat je over de route "lopen" zonder GPS.</div>
      </div>
      <details class="card"><summary>Zo werkt het</summary>
        <ul>
          <li>Jullie spelen elk op je eigen telefoon. De app heeft geen internet nodig, behalve voor de kaart.</li>
          <li>Volg de blauwe lijn. Bij elke stop gaat een vraag open.</li>
          <li>Tik allebei tegelijk op Klaar. De vraag start dan op beide telefoons op precies hetzelfde moment.</li>
          <li>Goed en snel geeft de meeste punten. Bij een schatvraag telt hoe dichtbij je zit.</li>
          <li>De finale bij De Berenkuil telt dubbel. Daar vergelijk je de eindscores.</li>
        </ul>
      </details>
      <div class="err" id="f-err"></div>
      <div class="spacer"></div>
      <button class="btn primary" data-act="begin">${S.started ? 'Verder spelen' : 'Start de wandeling'}</button>
      <p class="hint" style="text-align:center">Duinduel ${VERSION}</p>
    `);
    overlay.querySelectorAll('input[name=set]').forEach(r => r.addEventListener('change', () => { $('#code-wrap').hidden = r.value !== 'real' || !r.checked; }));
  }

  async function begin() {
    const me = $('#f-me').value.trim(), other = $('#f-other').value.trim();
    const set = overlay.querySelector('input[name=set]:checked').value;
    const sim = overlay.querySelector('input[name=loc]:checked').value === 'sim';
    const code = $('#f-code') ? $('#f-code').value : '';
    const err = $('#f-err');
    if (!me || !other) { err.textContent = 'Vul allebei de namen in.'; return; }
    const prev = { set: S.set, code: S.code };
    Object.assign(S, { me, other, set, sim, code });
    try { await loadSet(); }
    catch (e) {
      Object.assign(S, prev);
      err.textContent = set === 'real' ? 'Deze startcode klopt niet.' : e.message;
      return;
    }
    S.started = true; save();
    closeOverlay();
    startGps();
    prefetchTiles(true);
    resumeLive();
  }

  function renderIntro() {
    const st = STOPS[S.stop];
    const qs = questionsFor(S.stop);
    const q = qs[S.qi];
    if (!q) { finishStop(); return; }
    const label = { mc: 'Meerkeuze', tf: 'Waar of niet waar', estimate: 'Schatvraag', search: 'Wie ziet het eerst' }[q.type];
    show('intro', `
      <div class="stop-hero">
        <div class="big-badge ${st.finale ? 'finale' : ''}">${st.finale ? ICON.cup.replace('<svg', '<svg width="44" height="44"') : st.n}</div>
        <h1>${st.finale ? 'Finale' : 'Stop ' + st.n}: ${esc(st.name)}</h1>
        <p class="lead">${qs.length > 1 ? `Vraag ${S.qi + 1} van ${qs.length}. ` : ''}${esc(label)}${q.category ? ' · ' + esc(q.category) : ''}</p>
        ${q.finale ? '<p><span class="chip double">Dubbele punten</span></p>' : ''}
      </div>
      <div class="card">
        ${q.type === 'search'
          ? '<p style="margin:0">Dit is een zoekopdracht. Lees hem allebei tegelijk en kijk om je heen.</p>'
          : '<p style="margin:0">Tik <b>allebei tegelijk</b> op Klaar. De vraag start op beide telefoons op hetzelfde moment. Hoe sneller je goed antwoordt, hoe meer punten.</p>'}
      </div>
      <div class="spacer"></div>
      <div class="row"><button class="btn" data-act="back">Terug naar kaart</button><button class="btn primary" data-act="ready">Klaar</button></div>
    `);
  }

  function ready() {
    const q = questionsFor(S.stop)[S.qi];
    if (q.type === 'search') { renderSearch(q); return; }
    // Start op de volgende veelvoud van 5 seconden (minimaal 3 s wachten), zodat twee telefoons gelijk lopen.
    const startAt = Math.ceil((Date.now() + 3000) / 5000) * 5000;
    S.live = { k: key(S.stop, S.qi), startAt }; save();
    runCountdown(q, startAt);
  }
  function runCountdown(q, startAt) {
    show('countdown', `<div class="countdown"><div><div class="lead">Vraag start over</div><div class="num" id="cd">&nbsp;</div></div></div>`);
    const tick = () => {
      const left = Math.ceil((startAt - Date.now()) / 1000);
      if (left <= 0) { clearInterval(ui.qTimer); renderQuestion(q, startAt); return; }
      const el = $('#cd'); if (el) el.textContent = left;
    };
    clearInterval(ui.qTimer); ui.qTimer = setInterval(tick, 100); tick();
  }

  function renderQuestion(q, startAt) {
    const k = key(S.stop, S.qi);
    const limit = limitOf(q);
    const st = STOPS[S.stop];
    let body;
    if (q.type === 'estimate') {
      body = `<div class="estimate"><input id="est" type="number" inputmode="decimal" placeholder="?"><span class="unit">${esc(q.unit || '')}</span></div>
              <div class="row"><button class="btn primary" data-act="est">Vastleggen</button></div>`;
    } else {
      const opts = q.type === 'tf' ? ['Waar', 'Niet waar'] : q.options;
      body = `<div class="tiles" id="tiles">${opts.map((o, i) => `<button class="tile c${q.type === 'tf' ? (i ? 0 : 3) : i}" data-act="pick" data-i="${i}">${q.type === 'tf' ? '' : SHAPES[i]}<span>${esc(o)}</span><span class="mark"></span></button>`).join('')}</div>`;
    }
    show('question', `
      <div class="q-head"><span class="chip">${st.finale ? 'Finale' : 'Stop ' + st.n}${q.category ? ' · ' + esc(q.category) : ''}</span>${q.finale ? '<span class="chip double">x2</span>' : ''}<b id="q-left" style="font-variant-numeric:tabular-nums"></b></div>
      <div class="timer" id="timer"><i></i></div>
      <div class="q-prompt">${esc(q.prompt)}</div>
      ${body}
      <div class="wait" id="wait" hidden></div>
      <div id="reveal"></div>
    `);
    ui.current = { q, startAt, k };
    // Al beantwoord (na herladen)? Toon vergrendeld.
    if (S.answers[k]) lockUi(q, S.answers[k].ans);
    const bar = $('#timer i'), barWrap = $('#timer'), leftEl = $('#q-left');
    const endAt = startAt + limit * 1000;
    const tick = () => {
      const now = Date.now();
      const frac = Math.max(0, (endAt - now) / (limit * 1000));
      bar.style.transform = `scaleX(${frac})`;
      barWrap.classList.toggle('low', frac < .25);
      leftEl.textContent = Math.ceil(Math.max(0, endAt - now) / 1000);
      if (now >= endAt) { clearInterval(ui.qTimer); reveal(q); }
    };
    clearInterval(ui.qTimer); ui.qTimer = setInterval(tick, 100); tick();
  }
  function answer(ans) {
    const { q, startAt, k } = ui.current;
    if (S.answers[k]) return;
    const t = (Date.now() - startAt) / 1000;
    if (t > limitOf(q)) return;
    S.answers[k] = { ans, t: Math.round(t * 10) / 10, pending: true };
    save(); vibrate(40);
    lockUi(q, ans);
  }
  function lockUi(q, ans) {
    if (q.type === 'estimate') { const i = $('#est'); if (i) { i.value = ans; i.disabled = true; } const b = overlay.querySelector('[data-act=est]'); if (b) b.disabled = true; }
    else {
      const tiles = $('#tiles'); tiles.classList.add('locked');
      const idx = q.type === 'tf' ? (ans ? 0 : 1) : ans;
      tiles.children[idx].classList.add('chosen');
    }
    const w = $('#wait'); w.hidden = false;
    w.innerHTML = `Vastgelegd. Wacht tot de tijd om is.<div class="row"><button class="btn small" style="margin:0 auto" data-act="reveal-now">Allebei klaar? Onthul nu</button></div>`;
  }
  function reveal(q) {
    if (ui.screen !== 'question') return;
    clearInterval(ui.qTimer);
    const { k } = ui.current;
    const rec = S.answers[k] || { ans: null, t: null };
    if (!rec.done) {
      const sc = scoreFor(q, rec.ans, rec.t || 0);
      rec.correct = sc.correct; rec.points = sc.points; rec.done = true; delete rec.pending;
      S.answers[k] = rec;
      S.streak = sc.correct ? S.streak + 1 : 0;
      S.total += sc.points;
      S.live = null; save(); updateTop();
    }
    $('#wait').hidden = true;
    $('#timer i').style.transform = 'scaleX(0)';
    $('#q-left').textContent = '';
    if (q.type === 'estimate') {
      const i = $('#est'); if (i) i.disabled = true;
      const b = overlay.querySelector('[data-act=est]'); if (b) b.disabled = true;
    } else {
      const tiles = $('#tiles'); tiles.classList.remove('locked'); tiles.classList.add('revealed');
      const right = q.type === 'tf' ? (q.answer ? 0 : 1) : q.answer;
      [...tiles.children].forEach((el, i) => {
        if (i === right) { el.classList.add('right'); el.querySelector('.mark').innerHTML = '&#10003;'; }
        const chosenIdx = rec.ans == null ? -1 : (q.type === 'tf' ? (rec.ans ? 0 : 1) : rec.ans);
        if (i === chosenIdx) { el.classList.add('chosen'); if (i !== right) { el.classList.add('wrong'); el.querySelector('.mark').innerHTML = '&#10007;'; } }
      });
    }
    let verdict, cls;
    if (rec.ans == null) { verdict = 'Te laat'; cls = 'bad'; }
    else if (q.type === 'estimate') { verdict = rec.points > 0 ? (rec.correct ? 'Precies goed!' : 'Dichtbij') : 'Ver weg'; cls = rec.points > 0 ? 'good' : 'bad'; }
    else { verdict = rec.correct ? 'Goed!' : 'Fout'; cls = rec.correct ? 'good' : 'bad'; }
    const extra = q.type === 'estimate' ? `<div>Het antwoord: <b>${fmt(q.answer)} ${esc(q.unit || '')}</b>${rec.ans != null ? `, jij zei ${esc(rec.ans)}` : ''}</div>` : '';
    $('#reveal').innerHTML = `
      <div class="result"><div class="verdict ${cls}">${verdict}</div>${extra}<div class="pts">+${fmt(rec.points)} punten</div>
      ${S.streak >= 2 ? `<div class="hint">${S.streak} goed op rij</div>` : ''}</div>
      ${q.explain ? `<div class="explain">${esc(q.explain)}</div>` : ''}
      <div class="row"><button class="btn primary" data-act="after">Verder</button></div>`;
    vibrate(rec.correct ? [60, 40, 60] : 200);
  }
  function after() {
    const qs = questionsFor(S.stop);
    if (S.qi + 1 < qs.length) { S.qi++; save(); renderIntro(); return; }
    finishStop();
  }

  function renderSearch(q) {
    const k = key(S.stop, S.qi);
    show('search', `
      <div class="q-head"><span class="chip">Stop ${STOPS[S.stop].n} · Zoekopdracht</span></div>
      <div class="q-prompt">${esc(q.prompt)}</div>
      <div class="card"><p style="margin:0">${esc(q.explain || 'Op erewoord: wie het als eerste zag, tikt op "Ik was eerst".')}</p></div>
      <div class="spacer"></div>
      <div class="row"><button class="btn primary" data-act="search" data-v="me">Ik was eerst</button></div>
      <div class="row"><button class="btn" data-act="search" data-v="other">${esc(S.other)} was eerst</button></div>
      <div class="row"><button class="btn" data-act="search" data-v="none">Niemand, verder</button></div>
    `);
    ui.current = { q, k };
  }
  function searchDone(v) {
    const { q, k } = ui.current;
    if (!S.answers[k]) {
      const sc = scoreFor(q, v, 0);
      S.answers[k] = { ans: v, correct: sc.correct, points: sc.points, done: true };
      S.total += sc.points; save(); updateTop();
    }
    after();
  }

  function finishStop() {
    const st = STOPS[S.stop];
    const gained = Object.entries(S.answers).filter(([k]) => k.startsWith(S.stop + '-')).reduce((a, [, r]) => a + (r.points || 0), 0);
    S.stop++; S.qi = 0; save();
    if (st.finale) { renderFinal(); return; }
    const nx = STOPS[S.stop];
    show('score', `
      <div class="stop-hero"><div class="big-badge">&#10003;</div><h2>Stop ${st.n} gehaald</h2><p class="lead">+${fmt(gained)} punten bij deze stop</p></div>
      <div class="total"><div class="label">${esc(S.me)}, jouw totaal</div><div class="num">${fmt(S.total)}</div></div>
      <div class="show">Laat elkaar je score zien.</div>
      <div class="spacer"></div>
      <div class="row"><button class="btn primary" data-act="close">Op naar ${nx.finale ? 'de finale' : 'stop ' + nx.n}: ${esc(nx.name)}</button></div>
    `);
  }

  function renderFinal() {
    show('final', `
      <div class="stop-hero"><div class="big-badge finale">${ICON.cup.replace('<svg', '<svg width="44" height="44"')}</div><h1>Eindstand</h1></div>
      <div class="total"><div class="label">${esc(S.me)}</div><div class="num">${fmt(S.total)}</div></div>
      <div class="card">
        <label class="field"><span>Eindscore van ${esc(S.other)}</span><input id="f-opp" type="number" inputmode="numeric" value="${S.opp ?? ''}"></label>
        <div class="hint">Vraag ${esc(S.other)} om de score van het eigen scherm voor te lezen.</div>
      </div>
      <div class="spacer"></div>
      <div class="row"><button class="btn primary" data-act="winner">Wie wint?</button></div>
    `);
  }
  function renderWinner() {
    const opp = Number(S.opp);
    const res = S.total > opp ? 'win' : S.total < opp ? 'lose' : 'tie';
    const title = { win: `${esc(S.me)} wint!`, lose: `${esc(S.other)} wint!`, tie: 'Gelijkspel!' }[res];
    const line = {
      win: `${esc(S.other)} trakteert op warme chocomel en appelgebak.`,
      lose: `Jij trakteert ${esc(S.other)} op warme chocomel en appelgebak.`,
      tie: 'Jullie trakteren elkaar. Warme chocomel en appelgebak voor twee.'
    }[res];
    show('winner', `
      <div class="winner">
        <div class="big-badge finale" style="width:96px;height:96px;margin:0 auto;border-radius:50%;display:grid;place-items:center;color:#fff;background:var(--koraal)">${ICON.cup.replace('<svg', '<svg width="54" height="54"')}</div>
        <h1>${title}</h1>
        <p class="lead">${fmt(S.total)} tegen ${fmt(opp)}</p>
        <div class="card treat"><b>${line}</b></div>
      </div>
      <div class="spacer"></div>
      <div class="row"><button class="btn" data-act="final">Score aanpassen</button><button class="btn primary" data-act="home">Route naar huis</button></div>
    `);
    if (res !== 'lose') confetti();
  }
  function confetti() {
    const box = document.createElement('div'); box.className = 'confetti';
    const colors = ['#d1495b', '#2f6690', '#d99a1e', '#4e7a3a', '#8e5a9a'];
    for (let i = 0; i < 90; i++) {
      const p = document.createElement('i');
      p.style.left = Math.random() * 100 + 'vw';
      p.style.background = colors[i % colors.length];
      p.style.animationDuration = 2.2 + Math.random() * 2.2 + 's';
      p.style.animationDelay = Math.random() * .8 + 's';
      box.appendChild(p);
    }
    document.body.appendChild(box); setTimeout(() => box.remove(), 5500);
  }

  function renderStops() {
    const rows = STOPS.map((st, i) => {
      const cls = i < S.stop ? 'is-done' : (i === S.stop && S.phase === 'heen' ? 'is-next' : '');
      const pts = Object.entries(S.answers).filter(([k]) => k.startsWith(i + '-')).reduce((a, [, r]) => a + (r.points || 0), 0);
      return `<tr class="${cls}"><td>${st.finale ? ICON.cup.replace('<svg', '<svg width="18" height="18" style="vertical-align:-3px;color:var(--koraal)"') : st.n}</td><td>${esc(st.name)}</td><td class="r">${fmtDist(st.along)}</td><td class="r">${i < S.stop ? '+' + fmt(pts) : ''}</td></tr>`;
    }).join('');
    show('stops', `
      <h2>De route</h2>
      <p class="lead">Heen ${fmtDist(R.heenLength)} met ${STOPS.length} stops, terug ${fmtDist(R.terugLength)} over het fietspad.</p>
      <div class="card"><table class="stops"><tr><td></td><td><b>Stop</b></td><td class="r"><b>Afstand</b></td><td class="r"><b>Punten</b></td></tr>${rows}</table></div>
      <div class="spacer"></div>
      <div class="row"><button class="btn primary" data-act="close">Terug naar kaart</button></div>
    `);
  }
  function renderMenu() {
    show('menu', `
      <h2>Menu</h2>
      ${STORY ? `<div class="card">
        <h3>Onze reis</h3>
        <p class="hint" style="margin-top:0">${S.seen.length} van ${STORY.memories.length} herinneringen onderweg tegengekomen.</p>
        <div class="row" style="margin-top:0"><button class="btn" data-act="timeline">Herinneringen</button>${S.letterSeen ? '<button class="btn" data-act="letter">De brief</button>' : ''}</div>
      </div>` : ''}
      <div class="card">
        <h3>Kaart offline</h3>
        <p class="hint" style="margin-top:0">Zet thuis op wifi de kaart van het gebied klaar. De route, stops en je positie werken ook zonder kaart.</p>
        <button class="btn" data-act="prefetch">Kaart klaarzetten</button>
        <div class="hint" id="pf"></div>
      </div>
      <div class="card">
        <h3>Spel</h3>
        <p class="hint" style="margin-top:0">${esc(S.me)} tegen ${esc(S.other)} · ${S.set === 'real' ? 'echte vragen' : 'testvragen'} · ${S.sim ? 'simulatie' : 'GPS'}</p>
        <div class="row" style="margin-top:0"><button class="btn" data-act="settings">Namen en instellingen</button></div>
        <div class="row"><button class="btn" data-act="reset" style="color:var(--bad)">Opnieuw beginnen</button></div>
      </div>
      <p class="hint">Duinduel ${VERSION}. Kaart &copy; OpenStreetMap-bijdragers. Route over bestaande wandelpaden.</p>
      <div class="spacer"></div>
      <div class="row"><button class="btn primary" data-act="close">Terug naar kaart</button></div>
    `);
  }

  function arrive() {
    const info = navInfo();
    if (!info || !info.here) {
      const far = info ? fmtDist(info.straight) : 'onbekend';
      if (!confirm(`Volgens de GPS zijn jullie nog ${far} van de stop. Toch openen?`)) return;
    }
    if (ui.simTimer) simToggle();
    const st = STOPS[S.stop];
    const steps = [];
    if (STORY && !S.letterSeen) steps.push(next => renderLetter(next, 'Op naar de eerste vraag'));
    if (STORY) dueMemories(st.along, st.finale).forEach(i => steps.push(next => renderMemory(i, next)));
    runSteps(steps, renderIntro);
  }

  // ---------- onze reis: schermen ----------
  function renderLetter(next, label) {
    const L0 = STORY.letter;
    S.letterSeen = true; save();
    ui.next = next;
    show('letter', `
      <div class="letter">
        <div class="letter-heart">${ICON.heart}</div>
        <h1>${esc(L0.title)}</h1>
        ${L0.paragraphs.map(p => `<p>${esc(p)}</p>`).join('')}
      </div>
      <div class="card journey">${ICON.heart}<p>${esc(L0.journey)}</p></div>
      <div class="spacer"></div>
      <div class="row"><button class="btn primary" data-act="story-next">${esc(label || 'Verder')}</button></div>
    `);
  }
  function timelineDots(active) {
    return `<div class="dots">${STORY.memories.map((m, i) => `<i class="${memSeen(i) ? 'on' : ''} ${i === active ? 'now' : ''}"></i>`).join('')}</div>`;
  }
  function renderMemory(i, next, label) {
    const m = STORY.memories[i];
    markSeen(i);
    ui.next = next;
    show('memory', `
      <div class="mem">
        <span class="chip">Onze reis · ${i + 1} van ${STORY.memories.length}</span>
        ${timelineDots(i)}
        ${m.finale && STORY.finaleIntro ? `<p class="lead" style="margin-top:18px">${esc(STORY.finaleIntro)}</p>` : ''}
        <div class="mem-when">${esc(m.when)}</div>
        <h1>${esc(m.title)}</h1>
        <p class="mem-text">${esc(m.text)}</p>
      </div>
      <div class="spacer"></div>
      <div class="row"><button class="btn primary" data-act="story-next">${esc(label || (m.finale ? 'Naar de finale' : 'Verder'))}</button></div>
    `);
    vibrate(60);
  }
  function renderTimeline() {
    const rows = STORY.memories.map((m, i) => memSeen(i)
      ? `<button class="tl-row seen" data-act="mem" data-i="${i}">${ICON.heart}<span><b>${esc(m.when)}</b>${esc(m.title)}</span></button>`
      : `<div class="tl-row">${ICON.heart}<span><b>${esc(m.when)}</b>Nog niet bereikt</span></div>`).join('');
    show('timeline', `
      <h2>Onze reis</h2>
      <p class="lead">${S.seen.length} van ${STORY.memories.length} herinneringen onderweg tegengekomen.</p>
      <div class="card">${rows}</div>
      <div class="row">${S.letterSeen ? '<button class="btn" data-act="letter">Lees de brief</button>' : ''}</div>
      <div class="spacer"></div>
      <div class="row"><button class="btn primary" data-act="close">Terug naar kaart</button></div>
    `);
  }
  function renderHomeStory(next) {
    ui.next = next;
    show('memory', `
      <div class="mem">
        <span class="chip">Onze reis</span>
        ${timelineDots(-1)}
        <div class="mem-when">En nu?</div>
        <h1>${esc(STORY.home.title)}</h1>
        <p class="mem-text">${esc(STORY.home.text)}</p>
      </div>
      <div class="spacer"></div>
      <div class="row"><button class="btn primary" data-act="story-next">Op naar huis</button></div>
    `);
  }

  // Verder na herladen midden in een vraag.
  function resumeLive() {
    if (!S.live) return;
    const [s, i] = S.live.k.split('-').map(Number);
    if (s !== S.stop || i !== S.qi) { S.live = null; save(); return; }
    const q = questionsFor(S.stop)[S.qi];
    const endAt = S.live.startAt + limitOf(q) * 1000;
    if (Date.now() < S.live.startAt) runCountdown(q, S.live.startAt);
    else if (Date.now() < endAt) renderQuestion(q, S.live.startAt);
    else { renderQuestion(q, S.live.startAt); }
  }

  // ---------- kaarttegels voor offline ----------
  function tileList() {
    const b = L.latLngBounds(HEEN.concat(TERUG)).pad(0.15);
    const out = [];
    for (let z = 13; z <= 16; z++) {
      const n = 2 ** z;
      const x = lon => Math.floor((lon + 180) / 360 * n);
      const y = lat => Math.floor((1 - Math.log(Math.tan(toRad(lat)) + 1 / Math.cos(toRad(lat))) / Math.PI) / 2 * n);
      for (let tx = x(b.getWest()); tx <= x(b.getEast()); tx++)
        for (let ty = y(b.getNorth()); ty <= y(b.getSouth()); ty++)
          out.push(TILE_URL.replace('{z}', z).replace('{x}', tx).replace('{y}', ty));
    }
    return out;
  }
  async function prefetchTiles(quiet) {
    if (!('caches' in window)) { if (!quiet) toast('Offline opslaan werkt niet in deze browser.'); return; }
    if (quiet && localStorage.getItem('duinduel-tiles-done')) return;
    const list = tileList();
    const cache = await caches.open(TILE_CACHE);
    let ok = 0;
    for (const url of list) {
      try {
        if (!(await cache.match(url))) {
          const r = await fetch(url, { mode: 'cors' });
          if (r.ok) await cache.put(url, r);
        }
        ok++;
      } catch (e) { /* offline of geblokkeerd */ }
      const pf = $('#pf'); if (pf) pf.textContent = `${ok} van ${list.length} kaartdelen klaar`;
    }
    if (ok === list.length) { try { localStorage.setItem('duinduel-tiles-done', '1'); } catch (e) { /* */ } }
    if (!quiet) toast(ok === list.length ? 'Kaart staat klaar voor offline gebruik.' : 'Niet alles gelukt. Probeer het op wifi nog eens.');
  }

  // ---------- klikken ----------
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const act = b.dataset.act;
    switch (act) {
      case 'begin': begin(); break;
      case 'arrive': arrive(); break;
      case 'center': ui.follow = true; if (ui.pos) map.setView(ui.pos, Math.max(map.getZoom(), 16)); else toast('Nog geen locatie.'); break;
      case 'stops': renderStops(); break;
      case 'menu': renderMenu(); break;
      case 'close': case 'back': closeOverlay(); break;
      case 'ready': ready(); break;
      case 'pick': {
        const q = ui.current.q; const i = Number(b.dataset.i);
        answer(q.type === 'tf' ? i === 0 : i); break;
      }
      case 'est': {
        const v = $('#est').value.trim().replace(',', '.');
        if (v === '' || isNaN(Number(v))) { toast('Vul een getal in.'); return; }
        answer(Number(v)); break;
      }
      case 'reveal-now': reveal(ui.current.q); break;
      case 'after': after(); break;
      case 'search': searchDone(b.dataset.v); break;
      case 'final': renderFinal(); break;
      case 'winner': {
        const v = $('#f-opp').value.trim();
        if (v === '' || isNaN(Number(v))) { toast('Vul de score van je tegenstander in.'); return; }
        S.opp = Number(v); save(); renderWinner(); break;
      }
      case 'home': {
        const go = () => { S.phase = 'terug'; S.simAlong = 0; save(); closeOverlay(); if (S.sim) startSim(); };
        if (STORY) runSteps([next => renderHomeStory(next)], go); else go();
        break;
      }
      case 'story-next': { const n = ui.next; ui.next = null; if (n) n(); else closeOverlay(); break; }
      case 'letter': renderLetter(closeOverlay, 'Terug naar kaart'); break;
      case 'timeline': renderTimeline(); break;
      case 'mem': renderMemory(Number(b.dataset.i), renderTimeline, 'Terug naar onze reis'); break;
      case 'score': S.opp != null ? renderWinner() : renderFinal(); break;
      case 'prefetch': localStorage.removeItem('duinduel-tiles-done'); prefetchTiles(false); break;
      case 'settings': renderStart(); break;
      case 'reset':
        if (confirm('Alle antwoorden en punten op deze telefoon wissen en opnieuw beginnen?')) {
          const keep = { me: S.me, other: S.other, set: S.set, code: S.code, sim: S.sim };
          if (ui.simTimer) simToggle();
          S = Object.assign(fresh(), keep); save();
          refreshMemMarkers();
          updateSheet.lastHere = null;
          renderStart();
        }
        break;
      case 'sim-walk': simToggle(); break;
      case 'sim-next': simNext(); break;
    }
  });

  // ---------- opstarten ----------
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').then(reg => {
      // Bij terugkomen in de app even kijken of er een nieuwe versie is.
      document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    }).catch(() => { /* geen offline-schil */ });
    // Nieuwe versie actief: herlaad, behalve midden in een vraag (de staat blijft bewaard).
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloaded) return;
      const tryReload = () => {
        if (['countdown', 'question', 'search', 'letter', 'memory'].includes(ui.screen)) { setTimeout(tryReload, 5000); return; }
        reloaded = true; location.reload();
      };
      tryReload();
    });
  }
  initMap();
  updateTop();
  if (!S.started) renderStart();
  else {
    loadSet().then(() => {
      refreshMarkers();
      startGps();
      if (S.stop >= STOPS.length && S.phase !== 'terug') { S.opp != null ? renderWinner() : renderFinal(); }
      else { updateSheet(true); resumeLive(); }
    }).catch(() => { S.started = false; renderStart(); });
  }
  window.__duinduel = { get state() { return S; }, ui, simStep, tileList };
})();
