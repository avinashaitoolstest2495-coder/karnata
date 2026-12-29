// What this visitor keeps here: a name, saved trains, their own trip and a passport of states. All of it stays in this browser.
import { net, geom, along, lateOf, liveFor, minuteOf, DAY, IST } from './data.js';
import { sunAt } from './world.js';

const KEY = 'karnataRailMe', R = Math.PI / 180;
export const me = (() => { const d = { name: '', fav: [], trip: null, rides: {}, states: {}, lang: '', km: 0 }; try { return { ...d, ...JSON.parse(localStorage[KEY] || '{}') }; } catch { return d; } })();
export const keep = () => { try { localStorage[KEY] = JSON.stringify(me); } catch { } };
export function star(no) { me.fav = me.fav.includes(no) ? me.fav.filter(x => x !== no) : [no, ...me.fav].slice(0, 12); keep(); }

let last = null;
/** Called while riding in 3D: counts the kilometres and stamps each state once. */
export function ride(run, state) {
  const at = run.t.hops.slice(0, run.hop).reduce((s, h) => s + geom(h).len, 0) + run.s, k = run.t.no + '@' + run.day, d = last?.k === k ? at - last.at : 0; last = { k, at }; if (d > 0 && d < 5000) me.km += d / 1000;
  me.rides[run.t.no] ||= Date.now(); const fresh = state && !me.states[state]; if (fresh) me.states[state] = Date.now(); if (Math.random() < .2 || fresh) keep(); return fresh;
}

/** A link that shows someone this trip, live. The names stay behind the # and are never sent to a server. */
export function tripLink(t, day, x) { const u = new URLSearchParams({ train: t.no, day, to: x.to }); if (x.from) u.set('from', x.from); if (x.who) u.set('who', x.who); if (x.msg) u.set('msg', x.msg); return location.origin + location.pathname + '#' + u; }
export function readTrip(q) { const t = net.byNo.get(q.get('train')), day = +q.get('day'), to = net.byCode.get(q.get('to')); if (!t || !day || !to) return null; const i = t.stops.findIndex(s => s.s === to.id); return i > 0 ? { no: t.no, day, to: to.code, from: q.get('from') || '', who: (q.get('who') || '').slice(0, 30), msg: (q.get('msg') || '').slice(0, 140) } : null; }
/** Minutes until a trip's stop: {left, at, i}, live. */
export function reach(x) { const t = net.byNo.get(x.no); if (!t) return null; const c = net.byCode.get(x.to)?.id, i = t.stops.findIndex(s => s.s === c); if (i < 1) return null; const late = liveFor(t, x.day) ? lateOf(t, x.day) : 0, m = minuteOf(Date.now(), x.day), begin = t.stops.find(s => net.stations[s.s].code === x.from) || t.stops[0]; return { t, i, st: net.stations[c], left: t.stops[i].arr + late - m, at: t.stops[i].arr + late, gone: m > begin.dep + late, frac: Math.max(0, Math.min(1, (m - late - begin.dep) / (t.stops[i].arr - begin.dep))) }; }

/** Things worth looking up for on a trip: [{m (minute), kind, st, side, n}] */
export function moments(run) {
  const t = run.t, late = liveFor(t, run.day) ? lateOf(t, run.day) : 0, out = [], p = [0, 0], q = [0, 0]; let was = null;
  for (let k = 0; k < t.hops.length; k++) {
    const a = t.stops[k].dep, b = t.stops[k + 1].arr, g = geom(t.hops[k]), n = Math.max(1, Math.ceil((b - a) / 3));
    for (let i = 0; i <= n; i++) { const m = a + (b - a) * i / n; along(t, k, i / n * g.len, p); const [alt, az] = sunAt(run.day * DAY - IST + (m + late) * 60000, p[1], p[0]), up = alt > -.0145; if (was !== null && up !== was) { along(t, k, Math.max(0, i / n * g.len - 400), q); const h = Math.atan2((p[0] - q[0]) * Math.cos(p[1] * R), p[1] - q[1]), s = Math.sin(az - h), st = net.stations[(i / n < .5 ? t.stops[k] : t.stops[k + 1]).s]; out.push({ m: m + late, kind: up ? 'rise' : 'set', st, side: Math.abs(s) < .3 ? '' : s > 0 ? 'right' : 'left' }); } was = up; }
  }
  let from = net.stations[t.stops[0].s].state; t.stops.forEach((s, i) => { const x = net.stations[s.s]; if (x.state && from && x.state !== from) out.push({ m: s.arr + late, kind: 'state', st: x, n: x.state }); if (x.state) from = x.state; });
  const rest = t.stops.slice(1, -1).map(s => [s.dep - s.arr, s]).sort((a, b) => b[0] - a[0])[0]; if (rest?.[0] >= 5) out.push({ m: rest[1].arr + late, kind: 'tea', st: net.stations[rest[1].s], n: rest[0] });
  const half = t.stops.at(-1).km / 2, h = t.stops.find(s => s.km >= half); if (h && t.stops.length > 4) out.push({ m: h.arr + late, kind: 'half', st: net.stations[h.s] });
  return out.sort((a, b) => a.m - b.m);
}
