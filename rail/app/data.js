// Tracks, stations, timetables and "where is every train right now".
const R = Math.PI / 180;
export const metres = (ax, ay, bx, by) =>
  Math.hypot((ax - bx) * 111320 * Math.cos((ay + by) / 2 * R), (ay - by) * 110574);

async function gunzip(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(url + ' ' + res.status);
  return new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

export const KINDS = {
  VB:   { en: 'Vande Bharat',        kn: 'ವಂದೇ ಭಾರತ್',      color: '#1267e8', coaches: 16 },
  AB:   { en: 'Amrit Bharat',        kn: 'ಅಮೃತ್ ಭಾರತ್',     color: '#f07a13', coaches: 22 },
  RAJ:  { en: 'Rajdhani / Tejas',    kn: 'ರಾಜಧಾನಿ / ತೇಜಸ್', color: '#d3202f', coaches: 20 },
  DUR:  { en: 'Duronto',             kn: 'ದುರಂತೋ',          color: '#8fae0b', coaches: 20 },
  SHT:  { en: 'Shatabdi / Jan Shatabdi', kn: 'ಶತಾಬ್ದಿ / ಜನ ಶತಾಬ್ದಿ', color: '#0f9fb5', coaches: 18 },
  HUM:  { en: 'Humsafar / Garib Rath', kn: 'ಹಮ್‌ಸಫರ್ / ಗರೀಬ್ ರಥ', color: '#12915a', coaches: 20 },
  SF:   { en: 'Superfast',           kn: 'ಸೂಪರ್‌ಫಾಸ್ಟ್',      color: '#7b3fd1', coaches: 22 },
  EXP:  { en: 'Mail / Express',      kn: 'ಮೇಲ್ / ಎಕ್ಸ್‌ಪ್ರೆಸ್',  color: '#c2348f', coaches: 22 },
  PAS:  { en: 'Passenger',           kn: 'ಪ್ಯಾಸೆಂಜರ್',       color: '#a8641c', coaches: 14 },
  MEMU: { en: 'MEMU / DEMU',         kn: 'ಮೆಮು / ಡೆಮು',      color: '#5d6b78', coaches: 12 },
  SUB:  { en: 'Suburban',            kn: 'ಉಪನಗರ ರೈಲು',      color: '#30a46c', coaches: 12 },
  SPL:  { en: 'Special',             kn: 'ವಿಶೇಷ ರೈಲು',       color: '#e0498a', coaches: 20 },
};

export const net = { edges: [], hops: [], stations: [], trains: [], byNo: new Map(), byCode: new Map(), built: '' };

export async function load() {
  const [a, b] = await Promise.all([gunzip('data/net.bin'), gunzip('data/rail.bin')]);
  const u8 = new Uint8Array(a);
  let p = 0, px = 0, py = 0;
  const u = () => { let n = 0, s = 1, c; do { c = u8[p++]; n += (c & 127) * s; s *= 128; } while (c & 128); return n; };
  const z = () => { const n = u(); return n & 1 ? -(n + 1) / 2 : n / 2; };
  const count = u();
  for (let i = 0; i < count; i++) {
    const n = u(), f = u(), traffic = u(), vmax = u(), xy = new Float64Array(n * 2);
    for (let k = 0; k < n; k++) { px += z(); py += z(); xy[k * 2] = px / 5e5; xy[k * 2 + 1] = py / 5e5; }
    net.edges.push({ xy, elec: f & 1, narrow: f >> 1 & 1, traffic, vmax });
  }
  // Bridges and tunnels: [from metre, length, 1 bridge | 2 tunnel] per track
  for (let n = u(), e = 0; n > 0; n--) { e += u(); (net.edges[e].spans ||= []).push([u(), u(), u()]); }
  const d = JSON.parse(new TextDecoder().decode(b));
  net.built = d.built;
  net.stations = d.stations.map(([code, name, kn, hi, lon, lat, state, zone, calls, lang, local], id) =>
    ({ id, code, name, kn, hi, lon, lat, state, zone, calls, lang, local: local || '', key: (code + ' ' + name + ' ' + kn + ' ' + hi + ' ' + local).toLowerCase(), trains: [] }));
  for (const s of net.stations) net.byCode.set(s.code, s);
  d.hops.forEach(([x, y, path], i) => { net.hops.push({ a: x, b: y, path, geom: [null, null] }); hopIx.set(x + '_' + y, i); });
  for (const [no, name, kind, mask, flat] of d.trains) {
    const stops = []; let m = 0;
    for (let i = 0; i < flat.length; i += 4) {
      const arr = i ? m + flat[i + 1] : flat[i + 1], dep = arr + flat[i + 2];
      stops.push({ s: flat[i], arr, dep, km: flat[i + 3] }); m = dep;
    }
    addTrain(no, name, kind, mask, stops);
  }
  weigh();
}
const hopIx = new Map();
/** Track between two stations: the packed route, its reverse, or a straight line if the map has none. */
function hop(a, b) {
  let f = hopIx.get(a + '_' + b); if (f !== undefined) return [f, 0];
  f = hopIx.get(b + '_' + a); if (f !== undefined) return [f, 1];
  net.hops.push({ a, b, path: 0, geom: [null, null] }); hopIx.set(a + '_' + b, net.hops.length - 1); return [net.hops.length - 1, 0];
}
function addTrain(no, name, kind, mask, stops) {
    const t = net.byNo.get(no) || { no }; Object.assign(t, { kind, mask, stops, hops: [], key: '' });
    // Last stop has no departure of its own.
    const L = t.stops.at(-1); L.dep = L.arr;
    t.stops.forEach((st, i) => {
      net.stations[st.s].trains.push([t, i]);
      if (!i) return;
      t.hops.push(hop(t.stops[i - 1].s, st.s));
    });
    t.start = t.stops[0].dep; t.end = L.arr;
    t.from = net.stations[t.stops[0].s]; t.to = net.stations[L.s];
    // "MAS VANDE BHARAT" and "SBC-AP MEMU" mean little to a passenger: spell out codes, name Vande Bharats by route.
    const short = s => s.name.replace(/ (Junction|Central|Cantt?|Terminus|Town)$/, '');
    if (kind === 'VB') t.name = `${short(t.from)}–${short(t.to)} Vande Bharat`;
    else t.name = pretty(name.replace(/[A-Z]{2,5}/g, w => { const s = net.byCode.get(w); return s && t.stops.some(x => x.s === s.id) ? short(s) : w; }));
    t.key = (no + ' ' + t.name + ' ' + t.from.name + ' ' + t.to.name + ' ' + t.from.code + ' ' + t.to.code).toLowerCase();
    if (!net.byNo.has(no)) { net.trains.push(t); net.byNo.set(no, t); }
    return t;
}
/** Timetable changes found by the live server since this map was built. Returns how many were applied. */
export function applyUpdates(trains) {
  let n = 0;
  for (const [no, u] of Object.entries(trains)) {
    const old = net.byNo.get(no), stops = u.stops.map(([c, arr, dep, km]) => ({ s: net.byCode.get(c)?.id, arr, dep, km })).filter(x => x.s !== undefined);
    if (stops.length < 2 || old?.sign === u.sign) continue;
    if (old) for (const st of old.stops) { const s = net.stations[st.s]; s.trains = s.trains.filter(x => x[0] !== old); }
    const t = addTrain(no, u.name, u.kind, u.mask, stops); t.sign = u.sign; t.updated = true; n++;
  }
  if (n) stamp = 0;
  return n;
}
function weigh() {
  const bits = m => { let n = 0; while (m) { n += m & 1; m >>= 1; } return n; };
  // Weight on the map: long-distance calls per week, with the big terminals first.
  const CITY = new Set(['NDLS', 'CSMT', 'HWH', 'MAS', 'SBC', 'SC', 'ADI', 'PUNE', 'JP', 'LKO', 'BPL', 'NGP', 'PNBE', 'GHY', 'BBS', 'VSKP', 'TVC', 'JAT', 'UBL', 'MAJN']);
  for (const s of net.stations) s.week = s.trains.reduce((n, [t]) => n + (t.kind === 'SUB' ? .1 : 1) * bits(t.mask), CITY.has(s.code) ? 2500 : 0);
}

const KEEP = new Set(['SF', 'AC', 'KSR', 'SMVT', 'SMVB', 'MEMU', 'DEMU', 'EMU', 'LTT', 'CSMT', 'BG', 'II', 'III', 'JN']);
function pretty(s) {
  return s.replace(/[A-Za-z.]+/g, w => KEEP.has(w) ? w : w.length <= 4 && !/[AEIOU]/i.test(w) && w === w.toUpperCase() ? w
    : w[0].toUpperCase() + w.slice(1).toLowerCase())
    .replace(/\bExp\b\.?/g, 'Express').replace(/\bV(ande)? B(harat)?\b/g, 'Vande Bharat');
}

// ------------------------------------------------------------ geometry
/** Rail polyline of one stop-to-stop hop, in travel direction: {x,y,d,len,real}. */
export function geom(ref) {
  const [i, rev] = ref, h = net.hops[i];
  if (h.geom[rev]) return h.geom[rev];
  let pts = [];
  if (h.path) {
    for (const e of h.path) {
      const xy = net.edges[e >> 1].xy, n = xy.length / 2;
      for (let k = 0; k < n; k++) { const j = e & 1 ? n - 1 - k : k; pts.push(xy[j * 2], xy[j * 2 + 1]); }
    }
  }
  const real = pts.length > 2;
  if (!real) { const A = net.stations[h.a], B = net.stations[h.b]; pts = [A.lon, A.lat, B.lon, B.lat]; }
  if (rev) { const r = []; for (let k = pts.length - 2; k >= 0; k -= 2) r.push(pts[k], pts[k + 1]); pts = r; }
  const x = [pts[0]], y = [pts[1]], d = [0]; let len = 0;
  for (let k = 2; k < pts.length; k += 2) {
    const s = metres(pts[k], pts[k + 1], x.at(-1), y.at(-1));
    if (s < .3) continue;
    len += s; x.push(pts[k]); y.push(pts[k + 1]); d.push(len);
  }
  if (x.length < 2) { x.push(x[0] + 1e-5); y.push(y[0]); d.push(1); len = 1; }
  return h.geom[rev] = { x, y, d, len, real, path: h.path, rev };
}

/** Point s metres into hop k of a train; runs on into neighbouring hops, so a rake bends round every curve. */
export function along(t, k, s, out) {
  let g = geom(t.hops[k]);
  while (s < 0 && k > 0) { g = geom(t.hops[--k]); s += g.len; }
  while (s > g.len && k < t.hops.length - 1) { s -= g.len; g = geom(t.hops[++k]); }
  let lo = 0, hi = g.d.length - 1;
  while (hi - lo > 1) { const m = lo + hi >> 1; g.d[m] <= s ? lo = m : hi = m; }
  const f = (s - g.d[lo]) / (g.d[hi] - g.d[lo]);
  out[0] = g.x[lo] + (g.x[hi] - g.x[lo]) * f;
  out[1] = g.y[lo] + (g.y[hi] - g.y[lo]) * f;
  return out;
}

// ------------------------------------------------------------ clock
export const DAY = 86400000, IST = 19800000;
export const clock = { offset: 0, rate: 1, base: Date.now() };
export const now = () => clock.offset + clock.base + (Date.now() - clock.base) * clock.rate;
export const isLive = () => clock.rate === 1 && Math.abs(now() - Date.now()) < 1500;
export function setTime(ms, rate = clock.rate) { clock.base = Date.now(); clock.rate = rate; clock.offset = ms - clock.base; }
export const dayOf = ms => Math.floor((ms + IST) / DAY);          // IST day number
export const minuteOf = (ms, day) => (ms + IST - day * DAY) / 60000;
export const weekday = day => (day + 4) % 7;                       // 0 = Sunday
export const hhmm = m => { m = Math.round(((m % 1440) + 1440) % 1440) % 1440; return String(m / 60 | 0).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };

// ------------------------------------------------------------ live delays
/** no@day -> { delay (min), cancelled, state, hold, seen } filled from the live backend.
 *  state S = not left yet, A = standing at stop `hold`, D = on the way to stop `hold`, E = finished; seen = minute of the last sighting. */
export const live = { map: new Map(), at: 0, on: false, feed: 0, got: 0 };
/** Minutes the railway's whole feed is behind the clock (0 when it is keeping up). */
export const feedLag = () => live.feed ? Math.max(0, live.got / 60000 - live.feed) : 0;
/** The latest minute for which "no report" really means "it has not happened". */
const knownTo = l => { const n = Date.now() / 60000, lag = feedLag(), base = Math.min(live.feed || n, l.read || n); return (lag < 5 ? base + Math.min(1.5, Math.max(0, n - live.got / 60000)) : base) - 2; };
const liveFor = (t, day) => { const l = live.map.get(t.no + '@' + day); return l && Math.abs(now() - Date.now()) < 6 * 3600000 ? l : null; };
export { liveFor };
const WAIT = 45;                                                   // minutes a train may stand unconfirmed before it moves on by estimate
/** Minutes late right now. Until the railway reports the next stop, the train is kept from running past it, so the delay grows. */
export function lateOf(t, day, l = liveFor(t, day)) {
  if (!l) return 0; if (!l.state) return l.delay || 0;
  const m = minuteOf(Date.now(), day), st = t.stops; if (l.ix === undefined || l.of !== st) { l.of = st; const c = net.byCode.get(l.hold)?.id, near = m - l.delay; l.ix = st.reduce((b, s, i) => s.s === c && (b < 0 || Math.abs(s.arr - near) < Math.abs(st[b].arr - near)) ? i : b, -1); }
  const s = st[l.ix]; if (!s) return l.delay;
  const lo = l.state === 'A' || l.state === 'E' ? s.arr : -1e9, hi = l.state === 'S' ? t.start : l.state === 'A' ? s.dep : l.state === 'D' ? s.arr - .4 : 1e9;
  l.wait = Math.max(0, m - (Date.now() / 60000 - knownTo(l)) - l.delay - hi);
  return m - l.delay < lo ? Math.min(l.delay, m - lo) : l.delay + Math.min(WAIT, l.wait);
}

const ease = (u, q) => u < q ? u * u / (2 * q * (1 - q)) : u > 1 - q ? 1 - (1 - u) * (1 - u) / (2 * q * (1 - q)) : (u - q / 2) / (1 - q);

/** Place a run {t, day} at time ms. Returns false when it is not on the rails. */
export function place(run, ms) {
  const { t, day } = run, l = liveFor(t, day);
  if (l?.cancelled) return false;
  // A small change in delay is absorbed by running slower or faster, so a train never jumps or rolls back.
  const want = lateOf(t, day, l), tick = performance.now(), dt = (tick - run.tick) / 60000 * clock.rate, off = want - run.late;
  run.late = run.late === undefined || Math.abs(off) > 6 ? want : run.late + Math.max(-3 * dt, Math.min(.8 * dt, off));
  run.tick = tick;
  const m = minuteOf(ms, day) - run.late, st = t.stops;
  if (m < t.start - 10 || m > t.end + 4) return false;
  run.live = l; run.m = m;
  let i = run.hop || 0;
  if (i >= t.hops.length || st[i].dep > m) i = 0;
  while (i < t.hops.length - 1 && st[i + 1].dep <= m) i++;
  run.hop = i;
  const g = geom(t.hops[i]), A = st[i], B = st[i + 1], dur = Math.max(1, B.arr - A.dep);
  const u = Math.max(0, Math.min(1, (m - A.dep) / dur)), q = Math.min(.25, 1.5 / dur);
  run.s = ease(u, q) * g.len;
  run.moving = u > 0 && u < 1;
  const dv = u < q ? u / q : u > 1 - q ? (1 - u) / q : 1;
  run.kmh = run.moving && !(l?.wait > .5 && l.state === 'D' && feedLag() < 5 && Math.abs(ms - Date.now()) < 90000) ? g.len / 1000 / (dur / 60) * dv / (1 - q) : 0;
  return true;
}

let runs = new Map(), stamp = 0;
/** All runs on the rails now. The list is rebuilt every few seconds, positions on every call. */
export function active(ms, force) {
  if (force || Math.abs(ms - stamp) > 5000 * Math.max(1, clock.rate / 10)) {
    stamp = ms; const next = new Map(), today = dayOf(ms);
    for (const t of net.trains) {
      const back = Math.ceil((t.end + 600) / 1440);
      for (let day = today; day >= today - back; day--) {
        if (!(t.mask >> weekday(day) & 1)) continue;
        const key = t.no + '@' + day, r = runs.get(key) || { t, day, key };
        if (place(r, ms)) next.set(key, r);
      }
    }
    runs = next;
  }
  return runs;
}
/** The run of a train to show: the one on the rails, else the next one to leave. */
export function currentRun(t, ms = now()) {
  for (const r of active(ms).values()) if (r.t === t) return r;
  const today = dayOf(ms);
  for (let day = today - 1; day < today + 8; day++)
    if (t.mask >> weekday(day) & 1 && minuteOf(ms, day) < t.start) return { t, day, key: t.no + '@' + day, waiting: true, hop: 0, s: 0 };
  return { t, day: today, key: t.no + '@' + today, waiting: true, hop: 0, s: 0 };
}
export const fold = s => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').trim();
