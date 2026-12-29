// Things worth knowing about a journey, worked out in the browser.
import { net, active, place, geom, along, now, metres, dayOf, weekday, minuteOf, DAY, IST } from './data.js';

/** Trains this one will pass in the coming minutes: [{t, at (ms), same direction?, near station}] */
export function meets(run, minutes = 90) {
  const t0 = now(), me = { t: run.t, day: run.day }, p = [0, 0], q = [0, 0], out = [], mine = [];
  const at = (r, ms, o) => { if (!place(r, ms)) return false; along(r.t, r.hop, r.s, o); return true; };
  for (let m = 0; m <= minutes; m++) mine.push(at(me, t0 + m * 60000, p) ? [...p] : null);
  if (!mine[0]) return out;
  const reach = minutes / 60 * 1.9;                                  // degrees another train could cover
  for (const r of active(t0).values()) {
    if (r.t === run.t) continue; const o = { t: r.t, day: r.day }; if (!at(o, t0, q)) continue;
    if (Math.abs(q[0] - mine[0][0]) > reach || Math.abs(q[1] - mine[0][1]) > reach) continue;
    let was = 1e9, before = 1e9;
    for (let m = 0; m <= minutes; m++) {
      const d = mine[m] && at(o, t0 + m * 60000, q) ? metres(q[0], q[1], ...mine[m]) : 1e9;
      if (was < 2600 && was <= d && was <= before && m > 1) {
        let best = 1e9, bt = 0; for (let s = (m - 2) * 60; s <= m * 60; s += 2) { if (!at(me, t0 + s * 1000, p) || !at(o, t0 + s * 1000, q)) continue; const e = metres(q[0], q[1], p[0], p[1]); if (e < best) { best = e; bt = s; } }
        if (best < 180) { at(me, t0 + bt * 1000, p); const px = p[0], py = p[1]; at(me, t0 + bt * 1000 + 9000, p); at(o, t0 + bt * 1000, q); const ox = q[0], oy = q[1]; at(o, t0 + bt * 1000 + 9000, q); const dot = (p[0] - px) * (q[0] - ox) + (p[1] - py) * (q[1] - oy); let h = null, hd = 9; for (const x of net.stations) { const e = Math.abs(x.lon - px) + Math.abs(x.lat - py); if (e < hd && x.week) { hd = e; h = x; } } out.push({ t: r.t, at: t0 + bt * 1000, same: dot > 0, still: Math.abs(dot) < 1e-12, near: h }); }
        break;
      }
      before = was; was = d;
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

/** Journeys with one change, soonest arrival first: [{a:[train,i,j], b:[train,i,j], via, dep, arr, wait}] in minutes from today 00:00. */
export function connections(A, B, off, ms = now()) {
  const day = dayOf(ms), from = minuteOf(ms, day), into = new Map(), best = new Map();
  for (const [t, j] of B.trains) for (let i = 0; i < j; i++) { const s = t.stops[i].s; if (net.stations[s].week < 60) continue; (into.get(s) || into.set(s, []).get(s)).push([t, i, j]); }
  for (const [t, i] of A.trains) for (let d = 0; d < 2; d++) {
    const dep = t.stops[i].dep % 1440 + d * 1440, run = day + d - (t.stops[i].dep / 1440 | 0); if (dep < from + 5 || !(t.mask >> weekday(run) & 1) || off?.(t, run)) continue;
    for (let j = i + 1; j < t.stops.length; j++) {
      const l = into.get(t.stops[j].s); if (!l) continue; const at = dep + t.stops[j].arr - t.stops[i].dep; if (at - dep > 2160) break;
      for (const [u, x, y] of l) {
        if (u === t) continue; let w = (u.stops[x].dep % 1440 - (at + 30) % 1440 + 1440) % 1440 + 30; if (w > 360) continue; const go = at + w, r2 = day + Math.floor(go / 1440) - (u.stops[x].dep / 1440 | 0); if (!(u.mask >> weekday(r2) & 1) || off?.(u, r2)) continue;
        const arr = go + u.stops[y].arr - u.stops[x].dep, k = t.no + d, old = best.get(k), total = arr - dep; if (!old || arr < old.arr || arr === old.arr && w > 45 && old.wait < 45) best.set(k, { a: [t, i, j], b: [u, x, y], via: net.stations[t.stops[j].s], dep, arr, wait: w, total });
      }
    }
  }
  const all = [...best.values()].sort((a, b) => a.total - b.total), cut = all[0]?.total * 1.7 + 60;
  return all.filter(x => x.total < cut && !all.some(y => y !== x && y.dep >= x.dep && y.arr <= x.arr && y.total < x.total)).slice(0, 12).sort((a, b) => a.dep - b.dep);
}

/** Height of the line above the sea along a train's route: [[km, metres], ...] */
const dem = new Map();
export async function profile(t, n = 140) {
  const legs = t.hops.map(geom), L = legs.reduce((s, g) => s + g.len, 0), Z = L > 9e5 ? 7 : 8, N = 2 ** Z, pts = []; let k = 0, base = 0;
  for (let i = 0; i < n; i++) { const d = L * i / (n - 1); while (k < legs.length - 1 && d > base + legs[k].len) base += legs[k++].len; const o = [0, 0]; along(t, k, Math.min(d - base, legs[k].len), o); pts.push([d / 1000, ...o]); }
  const xy = pts.map(([, lon, lat]) => [(lon + 180) / 360 * N * 256, (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * N * 256]);
  const need = new Set(xy.map(([x, y]) => (x / 256 | 0) + '/' + (y / 256 | 0)));
  await Promise.all([...need].map(async q => { const key = Z + '/' + q; if (!dem.has(key)) dem.set(key, (async () => { const b = await createImageBitmap(await (await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${key}.png`)).blob(), { colorSpaceConversion: 'none' }), c = new OffscreenCanvas(256, 256).getContext('2d'); c.drawImage(b, 0, 0); return c.getImageData(0, 0, 256, 256).data; })()); return dem.get(key); }));
  const out = []; for (let i = 0; i < n; i++) { const [x, y] = xy[i], d = await dem.get(`${Z}/${x / 256 | 0}/${y / 256 | 0}`), p = ((y & 255) * 256 + (x & 255)) * 4; out.push([pts[i][0], Math.max(0, d[p] * 256 + d[p + 1] + d[p + 2] / 256 - 32768)]); }
  return out.map(([k, h], i) => [k, (h + (out[i - 1] || out[i])[1] + (out[i + 1] || out[i])[1]) / 3]);
}

// ------------------------------------------------------------ the sound of the rails
let ac, bed, gain, next = 0;
export function sound(on) {
  if (!on) { gain?.gain.setTargetAtTime(0, ac.currentTime, .2); return; }
  if (!ac) {
    ac = new AudioContext(); const b = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) { l = l * .985 + (Math.random() * 2 - 1) * .06; d[i] = l; }
    gain = ac.createGain(); gain.gain.value = 0; gain.connect(ac.destination); bed = ac.createBufferSource(); bed.buffer = b; bed.loop = true; bed.connect(gain); bed.start();
  }
  ac.resume();
}
/** Call every frame while sound is on: wheels over joints, two axles per bogie. */
export function clack(kmh, metresRun) {
  if (!ac) return; gain.gain.setTargetAtTime(Math.min(.55, kmh / 200), ac.currentTime, .3); bed.playbackRate.setTargetAtTime(.5 + kmh / 160, ac.currentTime, .3);
  if (kmh < 4 || metresRun < next && next - metresRun < 60) return; next = metresRun + 13;
  for (const [t, v] of [[0, .5], [2.6 / (kmh / 3.6), .38]]) { const o = ac.createOscillator(), g = ac.createGain(), at = ac.currentTime + t; o.type = 'triangle'; o.frequency.setValueAtTime(150, at); o.frequency.exponentialRampToValueAtTime(52, at + .07); g.gain.setValueAtTime(v * .35, at); g.gain.exponentialRampToValueAtTime(.001, at + .09); o.connect(g).connect(ac.destination); o.start(at); o.stop(at + .1); }
}
export function horn(kind) {
  sound(true); const t = ac.currentTime; for (const f of kind === 'VB' ? [370, 466, 554] : [311, 370, 415]) { const o = ac.createOscillator(), g = ac.createGain(), l = ac.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = f; l.type = 'lowpass'; l.frequency.value = 1500; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.07, t + .08); g.gain.setValueAtTime(.07, t + 1.3); g.gain.linearRampToValueAtTime(0, t + 1.6); o.connect(l).connect(g).connect(ac.destination); o.start(t); o.stop(t + 1.7); }
}
export function chime() { sound(true); gain.gain.value = 0; [523, 659, 784, 1046, 784, 1046].forEach((f, i) => { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * .28; o.frequency.value = f; g.gain.setValueAtTime(.3, t); g.gain.exponentialRampToValueAtTime(.001, t + .5); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + .55); }); }
