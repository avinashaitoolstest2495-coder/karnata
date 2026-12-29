// The ground-level 3D world: terrain, satellite ground, rails, bridges, stations, trees and trains,
// drawn in its own scene (metres, y up, north = -z). Opened for a train ride or a station visit.
import * as THREE from '../vendor/three.module.min.js';
import { net, active, place, geom, along, now, clock, IST, DAY } from './data.js';
import { model, consist, BOGIE, Kit } from './models.js';

const C = 40075016.686, R = Math.PI / 180, { min, max, abs, hypot, floor, ceil, round, sin, cos, atan2, PI, sqrt, exp } = Math;
const mX = lon => (180 + lon) / 360, mY = lat => (180 - 180 / PI * Math.log(Math.tan(PI / 4 + lat * PI / 360))) / 360;
const lonOf = x => x * 360 - 180, latOf = y => 360 / PI * Math.atan(exp((180 - y * 360) * R)) - 90;
let cv, gl, scene, cam, sun, hemi, sky, O = null, open = false, raf = 0, last = 0, mode = null, focus = null, low = false;
const X = mx => (mx - O.x) * O.k, Z = my => (my - O.y) * O.k, MX = x => x / O.k + O.x, MY = z => z / O.k + O.y;
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), q1 = new THREE.Quaternion(), m4 = new THREE.Matrix4(), e1 = new THREE.Euler(0, 0, 0, 'YZX'), one = new THREE.Vector3(1, 1, 1);
export const state = { kmh: 0, alt: 0, cam: 'chase', light: 'day', labels: true, coach: null, fps: 60, onpick: null };

// ------------------------------------------------------------ elevation
const dem = new Map(), DZ = 12, DN = 2 ** DZ;
async function pixels(url) {
  const r = await fetch(url); if (!r.ok) throw 0; const b = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = new OffscreenCanvas(b.width, b.height), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0); return g.getImageData(0, 0, b.width, b.height).data;
}
function demTile(z, x, y) {
  const k = z + '/' + x + '/' + y; let t = dem.get(k); if (t) return t;
  dem.set(k, t = { h: null, c: null });
  t.p = pixels(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`).then(d => {
    const h = new Float32Array(65536), c = new Float32Array(1024);
    for (let i = 0; i < 65536; i++) h[i] = max(-20, d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768);
    // Needles and pits in the source data (884 m beside a beach): far above or below everything around them.
    const q = z > 10 ? 7 : 3, up = z > 10 ? 150 : 260;
    for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const k = j * 256 + i, a = h[k - min(i, q)], b = h[k + min(255 - i, q)], c = h[k - min(j, q) * 256], e = h[k + min(255 - j, q) * 256], hi = i < q ? max(b, c, e) : i > 255 - q ? max(a, c, e) : j < q ? max(a, b, e) : j > 255 - q ? max(a, b, c) : max(a, b, c, e); if (h[k] > hi + up) h[k] = hi; }
    for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) { let s = 0; for (let b = 0; b < 8; b++) for (let a = 0; a < 8; a++) s += h[(j * 8 + b) * 256 + i * 8 + a]; c[j * 32 + i] = s / 64; }
    t.h = h; t.c = c;
  }).catch(() => { t.h = new Float32Array(65536); t.c = new Float32Array(1024); t.bad = true; });
  return t;
}
function sample(z, mx, my) {
  const n = 2 ** z, fx = mx * n * 256 - .5, fy = my * n * 256 - .5, x0 = floor(fx), y0 = floor(fy), a = fx - x0, b = fy - y0;
  const at = (x, y) => { let t = demTile(z, x >> 8, y >> 8); if (!t.h) { x = min(max(x, x0 & ~255), (x0 & ~255) + 255); y = min(max(y, y0 & ~255), (y0 & ~255) + 255); t = demTile(z, x >> 8, y >> 8); } return t.h ? t.h[(y & 255) * 256 + (x & 255)] : 0; };
  return (at(x0, y0) * (1 - a) + at(x0 + 1, y0) * a) * (1 - b) + (at(x0, y0 + 1) * (1 - a) + at(x0 + 1, y0 + 1) * a) * b;
}
const bs = t => [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6];
/** The land smoothed the way engineers grade a line: a cubic spline over 300 m averages. */
function grade(mx, my) {
  const fx = mx * DN * 32 - .5, fy = my * DN * 32 - .5, x0 = floor(fx), y0 = floor(fy), a = bs(fx - x0), b = bs(fy - y0); let s = 0, w = 0;
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const x = x0 + i - 1, y = y0 + j - 1, t = demTile(DZ, x >> 5, y >> 5); if (t.c) { const q = a[i] * b[j]; s += q * t.c[(y & 31) * 32 + (x & 31)]; w += q; } }
  return w ? s / w : 0;
}
const solid = (x, z) => { const fx = MX(x) * DN, fy = MY(z) * DN; for (const a of [-.1, .1]) for (const b of [-.1, .1]) if (!demTile(DZ, floor(fx + a), floor(fy + b)).c) return false; return true; };   // elevation loaded here?
const RISE = 1.1;                                             // rail top above the graded land

// ------------------------------------------------------------ fine track geometry (mercator doubles)
let ends = null, cells = null;
function indexNet() {
  ends = new Map(); cells = new Map();
  net.edges.forEach((e, i) => {
    const xy = e.xy, n = xy.length;
    for (const [a, b] of [[0, 2], [n - 2, n - 4]]) { const k = xy[a].toFixed(6) + xy[a + 1].toFixed(6); (ends.get(k) || ends.set(k, []).get(k)).push([i, xy[b], xy[b + 1]]); }
    let was = '';
    for (let j = 0; j < n - 2; j += 2) {
      const s = max(1, ceil(max(abs(xy[j + 2] - xy[j]), abs(xy[j + 3] - xy[j + 1])) / .02));
      for (let q = 0; q <= s; q++) { const k = floor((xy[j] + (xy[j + 2] - xy[j]) * q / s) * 50) + '_' + floor((xy[j + 1] + (xy[j + 3] - xy[j + 1]) * q / s) * 50); if (k !== was) { was = k; (cells.get(k) || cells.set(k, new Set()).get(k)).add(i); } }
    }
  });
}
/** Where a station stands on the rails: its own place, or the nearest track when the map point is off. */
export function spot(st) {
  if (st.spot !== undefined) return st.spot; if (!ends) indexNet(); let bd = 3000, at = null; const kx = 111320 * cos(st.lat * R), ky = 110574, i0 = floor(st.lon * 50), j0 = floor(st.lat * 50);
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (const id of cells.get((i0 + i) + '_' + (j0 + j)) || []) { const p = net.edges[id].xy; for (let q = 0; q < p.length - 2; q += 2) { const ax = (p[q] - st.lon) * kx, ay = (p[q + 1] - st.lat) * ky, dx = (p[q + 2] - p[q]) * kx, dy = (p[q + 3] - p[q + 1]) * ky, t = max(0, min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1))), d = hypot(ax + dx * t, ay + dy * t); if (d < bd) { bd = d; at = [st.lon + (ax + dx * t) / kx, st.lat + (ay + dy * t) / ky]; } } }
  return st.spot = at && (bd < 300 ? { lon: st.lon, lat: st.lat } : { lon: at[0], lat: at[1] });
}
/** Point list -> evenly stepped smooth curve {x,y,d,len}; g0/g1 are the neighbours beyond each end. */
function curve(px, py, g0, g1, step = 9) {
  const n = px.length, K = C * cos(latOf(py[0]) * R), x = [px[0]], y = [py[0]], d = [0]; let L = 0;
  for (let i = 0; i < n - 1; i++) {
    const x1 = px[i], y1 = py[i], x2 = px[i + 1], y2 = py[i + 1], seg = hypot(x2 - x1, y2 - y1) * K; if (seg < .05) continue;
    const p0 = i ? [px[i - 1], py[i - 1]] : g0 || [2 * x1 - x2, 2 * y1 - y2], p3 = i < n - 2 ? [px[i + 2], py[i + 2]] : g1 || [2 * x2 - x1, 2 * y2 - y1];
    // Centripetal spacing keeps the curve from overshooting where points are uneven.
    const t1 = sqrt(max(1e-12, hypot(x1 - p0[0], y1 - p0[1]))), t2 = sqrt(seg / K), t3 = sqrt(max(1e-12, hypot(p3[0] - x2, p3[1] - y2)));
    const tan = (a, b, c, u, v) => (b - a) / u - (c - a) / (u + v) + (c - b) / v;
    const ax = tan(p0[0], x1, x2, t1, t2) * t2, ay = tan(p0[1], y1, y2, t1, t2) * t2, bx = tan(x1, x2, p3[0], t2, t3) * t2, by = tan(y1, y2, p3[1], t2, t3) * t2;
    const m = max(1, ceil(seg / step));
    for (let q = 1; q <= m; q++) { const t = q / m, tt = t * t, u = tt * t, h1 = 2 * u - 3 * tt + 1, h2 = u - 2 * tt + t, h3 = 3 * tt - 2 * u, h4 = u - tt, X1 = h1 * x1 + h2 * ax + h3 * x2 + h4 * bx, Y1 = h1 * y1 + h2 * ay + h3 * y2 + h4 * by; L += hypot(X1 - x.at(-1), Y1 - y.at(-1)) * K; x.push(X1); y.push(Y1); d.push(L); }
  }
  if (x.length < 2) { x.push(x[0] + 1e-9); y.push(y[0]); d.push(.01); L = .01; }
  return { x, y, d, len: L };
}
function fine(i) {
  const e = net.edges[i]; if (e.fine) return e.fine;
  const xy = e.xy, n = xy.length / 2, px = new Array(n), py = new Array(n);
  for (let k = 0; k < n; k++) { px[k] = mX(xy[k * 2]); py[k] = mY(xy[k * 2 + 1]); }
  const ghost = (a, b) => { // carry the bend on into the best aligned neighbour
    let best = null, score = .85; const ux = xy[a] - xy[b], uy = xy[a + 1] - xy[b + 1], l = hypot(ux, uy);
    for (const [j, x, y] of ends.get(xy[a].toFixed(6) + xy[a + 1].toFixed(6)) || []) { if (j === i) continue; const vx = x - xy[a], vy = y - xy[a + 1], s = (ux * vx + uy * vy) / l / hypot(vx, vy); if (s > score) { score = s; best = [mX(x), mY(y)]; } }
    return best;
  };
  return e.fine = curve(px, py, ghost(0, 2), ghost(xy.length - 2, xy.length - 4));
}
const joinTo = (P, Q) => { // append Q to P, easing across a sideways gap the way a crossover does
  if (!P.x.length) { P.x.push(...Q.x); P.y.push(...Q.y); return; }
  const K = C * cos(latOf(Q.y[0]) * R), n = P.x.length - 1, gap = hypot(P.x[n] - Q.x[0], P.y[n] - Q.y[0]) * K;
  if (gap < .6) { for (let i = 1; i < Q.x.length; i++) { P.x.push(Q.x[i]); P.y.push(Q.y[i]); } return; }
  const cut = min(120, 25 + gap * 7); let back = 0, a = n, ahead = 0, b = 0;
  while (a > 1 && back < cut) { back += hypot(P.x[a] - P.x[a - 1], P.y[a] - P.y[a - 1]) * K; a--; }
  while (b < Q.x.length - 2 && ahead < cut) { ahead += hypot(Q.x[b] - Q.x[b + 1], Q.y[b] - Q.y[b + 1]) * K; b++; }
  P.x.length = P.y.length = a + 1;
  const ax = P.x[a], ay = P.y[a], bx = Q.x[b], by = Q.y[b], D = hypot(bx - ax, by - ay), t0 = [ax - P.x[max(0, a - 1)], ay - P.y[max(0, a - 1)]], t1 = [Q.x[b + 1] - bx, Q.y[b + 1] - by], l0 = hypot(...t0) || 1, l1 = hypot(...t1) || 1, m = max(4, ceil(D * K / 9));
  for (let i = 1; i <= m; i++) { const t = i / m, tt = t * t, u = tt * t, h1 = 2 * u - 3 * tt + 1, h2 = (u - 2 * tt + t) * D, h3 = 3 * tt - 2 * u, h4 = (u - tt) * D; P.x.push(h1 * ax + h2 * t0[0] / l0 + h3 * bx + h4 * t1[0] / l1); P.y.push(h1 * ay + h2 * t0[1] / l0 + h3 * by + h4 * t1[1] / l1); }
  for (let i = b + 1; i < Q.x.length; i++) { P.x.push(Q.x[i]); P.y.push(Q.y[i]); }
};
const measure = P => { const K = C * cos(latOf(P.y[0]) * R); P.d = new Float64Array(P.x.length); for (let i = 1; i < P.x.length; i++) P.d[i] = P.d[i - 1] + hypot(P.x[i] - P.x[i - 1], P.y[i] - P.y[i - 1]) * K; P.len = P.d[P.x.length - 1]; return P; };
const flipped = f => ({ x: [...f.x].reverse(), y: [...f.y].reverse() });
function hopLine(ref) {
  const g = geom(ref); if (g.fine) return g.fine; const P = { x: [], y: [] };
  if (g.path) { const list = g.rev ? [...g.path].reverse().map(e => e ^ 1) : g.path; for (const e of list) { const f = fine(e >> 1); joinTo(P, e & 1 ? flipped(f) : f); } }
  if (P.x.length < 2) { const c = curve(g.x.map(mX), g.y.map(mY)); P.x = c.x; P.y = c.y; }
  return g.fine = measure(P);
}
/** Smooth line through the previous, present and next hop, with the distance at which each begins. */
function pathOf(r) {
  if (r.path3?.hop === r.hop && r.path3.t === r.t.hops) return r.path3;
  const H = r.t.hops, P = { x: [], y: [] }, h = r.hop, parts = []; let turnA = false;
  const turns = (A, B) => { const a = A.x.length - 1, k = min(5, a), j = min(5, B.x.length - 1); return (A.x[a] - A.x[a - k]) * (B.x[j] - B.x[0]) + (A.y[a] - A.y[a - k]) * (B.y[j] - B.y[0]) < 0; };
  const cur = hopLine(H[h]), prev = h > 0 ? hopLine(H[h - 1]) : null, next = h < H.length - 1 ? hopLine(H[h + 1]) : null;
  if (prev && !turns(prev, cur)) parts.push(prev); else turnA = !!prev;
  parts.push(cur); if (next && !turns(cur, next)) parts.push(next);
  const marks = []; for (const p of parts) { marks.push(P.x.length ? [P.x.at(-1), P.y.at(-1)] : null); joinTo(P, p); }
  // Room for the rake beyond either end.
  const ext = (a, b) => { const K = C * cos(latOf(P.y[a]) * R), l = hypot(P.x[a] - P.x[b], P.y[a] - P.y[b]) * K || 1, n = 700 / l; return [P.x[a] + (P.x[a] - P.x[b]) * n, P.y[a] + (P.y[a] - P.y[b]) * n]; };
  const n = P.x.length - 1, A = ext(0, min(3, n)), B = ext(n, max(0, n - 3)); P.x.unshift(A[0]); P.y.unshift(A[1]); P.x.push(B[0]); P.y.push(B[1]);
  measure(P);
  const near = m => { let b = 0, bd = 9; for (let i = 1; i < P.x.length - 1; i++) { const q = hypot(P.x[i] - m[0], P.y[i] - m[1]); if (q < bd) { bd = q; b = i; } } return P.d[b]; };
  const at = marks.map((m, i) => i ? near(m) : P.d[1]), k = parts.indexOf(cur);
  P.s0 = at[k]; P.s1 = k + 1 < at.length ? at[k + 1] : P.d[P.x.length - 2]; P.hop = h; P.t = H; P.last = !next; P.first = h === 0; P.turn = turnA; P.i = 0;
  return r.path3 = P;
}
function onPath(P, d, out) {
  let i = P.i; const D = P.d; if (D[i] > d || i > D.length - 2) i = 0; if (D[i + 1] < d) { let lo = i, hi = D.length - 1; while (hi - lo > 1) { const m = lo + hi >> 1; D[m] <= d ? lo = m : hi = m; } i = lo; }
  P.i = i; const f = (d - D[i]) / (D[i + 1] - D[i] || 1); out.x = P.x[i] + (P.x[i + 1] - P.x[i]) * f; out.y = P.y[i] + (P.y[i + 1] - P.y[i]) * f; return out;
}
const RUN = Symbol('len');
function rake(r) {
  const e = net.edges[(net.hops[r.t.hops[r.hop][0]].path || [])[0] >> 1], key = (r.rake?.join() || '') + (e?.elec ?? 1);
  if (r[RUN]?.key === key) return r[RUN];
  const cars = consist(r.t, r.rake, r[RUN] ? r[RUN].elec : e?.elec ?? 1); let L = 0; for (const c of cars) { c.len = model(c.m).len; c.at = L; L += c.len + .75; }
  return r[RUN] = { key, cars, len: L, elec: e?.elec ?? 1 };
}
/** Distance of the front of the train along its path: the middle of the rake stops at the station. */
function front(r) {
  const P = pathOf(r), g = geom(r.t.hops[r.hop]), f = r.s / g.len, L = rake(r).len, h = L / 2;
  return P.s0 + f * (P.s1 - P.s0) + h + (P.first || P.turn ? (h - 20) * (1 - f) : 0) - (P.last ? (h - 10) * f : 0);
}

// ------------------------------------------------------------ nearby tracks: a 16 m grid of segments
const seg = new Map(), pieces = new Map(), seen = new Set(), GR = 16;
const gk = (i, j) => (i + 32768) * 65536 + j + 32768;
function addSeg(ax, az, bx, bz, span) { // local metres
  const s = [ax, az, bx, bz, span], n = max(1, ceil(hypot(bx - ax, bz - az) / GR)); let was = -1;
  for (let q = 0; q <= n; q++) { const k = gk(floor((ax + (bx - ax) * q / n) / GR), floor((az + (bz - az) * q / n) / GR)); if (k !== was) { was = k; (seg.get(k) || seg.set(k, []).get(k)).push(s); } }
}
/** Nearest track within r metres: [distance, kind] (kind 1 = on a bridge, 2 = in a tunnel). */
function nearest(x, z, r, skip) {
  const i0 = floor((x - r) / GR), i1 = floor((x + r) / GR), j0 = floor((z - r) / GR), j1 = floor((z + r) / GR); let bd = r * r, k = -1;
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const l = seg.get(gk(i, j)); if (l) for (const s of l) { if (skip && s[4] === skip) continue; const dx = s[2] - s[0], dz = s[3] - s[1], t = max(0, min(1, ((x - s[0]) * dx + (z - s[1]) * dz) / (dx * dx + dz * dz || 1))), a = s[0] + dx * t - x, b = s[1] + dz * t - z, d = a * a + b * b; if (d < bd) { bd = d; k = s[4]; } } }
  return k < 0 ? null : [sqrt(bd), k];
}
const PIECE = 360;
/** Cut every line near a point into pieces that can be built and dropped one by one. */
function lay(mx, my, reach) {
  const lon = lonOf(mx), lat = latOf(my), r = reach / 111320 * 1.1, news = [];
  for (let i = floor((lon - r) * 50); i <= floor((lon + r) * 50); i++) for (let j = floor((lat - r) * 50); j <= floor((lat + r) * 50); j++) {
    for (const id of cells.get(i + '_' + j) || []) {
      const e = net.edges[id], f = fine(id), n = ceil(f.len / PIECE); let a = 0;
      for (let p = 0; p < n; p++) {
        const d0 = f.len * p / n, d1 = f.len * (p + 1) / n, k = id * 512 + p; while (a < f.d.length - 2 && f.d[a + 1] <= d0) a++;
        if (seen.has(k)) continue; const mid = X(f.x[a]), miz = Z(f.y[a]); if (hypot(mid - X(mx), miz - Z(my)) > reach + PIECE) continue;
        seen.add(k); const P = { x: [], z: [], d: [], e, id: k, d0, span: [] }; const at = q => { let i = a; while (i < f.d.length - 2 && f.d[i + 1] < q) i++; const t = (q - f.d[i]) / (f.d[i + 1] - f.d[i] || 1); return [f.x[i] + (f.x[i + 1] - f.x[i]) * t, f.y[i] + (f.y[i + 1] - f.y[i]) * t]; };
        const push = (q, m) => { P.x.push(X(m[0])); P.z.push(Z(m[1])); P.d.push(q); const s = e.spans?.find(s => q >= s[0] - 2 && q <= s[0] + s[1] + 2); P.span.push(s ? s[2] : 0); };
        push(d0, at(d0)); for (let i = a + 1; i < f.d.length && f.d[i] < d1; i++) if (f.d[i] > d0 + .5 && f.d[i] < d1 - .5) push(f.d[i], [f.x[i], f.y[i]]); push(d1, at(d1));
        P.cx = P.x[P.x.length >> 1]; P.cz = P.z[P.z.length >> 1]; pieces.set(k, P); news.push(P);
        for (let i = 0; i < P.x.length - 1; i++) addSeg(P.x[i], P.z[i], P.x[i + 1], P.z[i + 1], P.span[i] && P.span[i + 1] ? P.span[i] : 0);
      }
    }
  }
  return news;
}

/** Ground height: the real land, graded flat beside the rails, carved under bridges. */
function ground(x, z, wide = 0) {
  const mx = MX(x), my = MY(z), raw = sample(DZ, mx, my), t = nearest(x, z, 60 + wide); if (!t) return raw;
  const g = grade(mx, my) + .25, d = max(0, t[0] - 9 - wide);
  if (t[1] === 2) return max(raw, g + 9 * max(0, 1 - d / 40));
  if (t[1] === 1) return min(raw, g - 5.5 * max(0, 1 - d / 60));
  const f = min(1, d / 51), s = f * f * (3 - 2 * f); return g + (raw - g) * s;
}
const railY = (x, z) => grade(MX(x), MY(z)) + RISE;

// ------------------------------------------------------------ terrain
const tiles = new Map(), ZR = 10; let loading = 0, queue = [], terrainMat;
const imagery = (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
function tile(z, x, y) {
  const k = z + '/' + x + '/' + y; let t = tiles.get(k); if (t) return t;
  const n = 2 ** z, s = O.k / n; tiles.set(k, t = { z, x, y, k, s, cx: X((x + .5) / n), cz: Z((y + .5) / n), h: 0, ready: false, used: 0 }); queue.push(t); return t;
}
async function fetchTile(t) {
  loading++;
  try {
    const n = 2 ** t.z, zs = t.z >= 13 ? DZ : 9, m = 2 ** (zs - t.z), a = [];
    if (t.z >= 13) { const tx = floor(t.x * m), ty = floor(t.y * m); a.push(demTile(DZ, tx, ty).p); for (const [i, j] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { const u = t.x * m - tx, v = t.y * m - ty; if (i < 0 && u < .1 || i > 0 && u > .8 || j < 0 && v < .1 || j > 0 && v > .8) a.push(demTile(DZ, tx + i, ty + j).p); } }
    else for (let i = 0; i < max(1, 2 ** (9 - t.z)); i++) a.push(demTile(9, floor((t.x + .01) * 2 ** (9 - t.z)) + 0, floor((t.y + .01) * 2 ** (9 - t.z))).p);
    const [r] = await Promise.all([fetch(imagery(t.z, t.x, t.y)).then(r => r.ok ? r.blob() : null), ...a]);
    if (!r || t.z > 17 && r.size < 2900) throw 0;               // the "no imagery here" picture
    t.bmp = await createImageBitmap(r, { imageOrientation: 'flipY' }); t.toBuild = true;
  } catch { t.fail = true; } finally { loading--; }
}
function shape(t) {
  const N = t.z >= 16 ? 26 : t.z >= 14 ? 20 : low ? 28 : 44, st = t.s / N, x0 = t.cx - t.s / 2, z0 = t.cz - t.s / 2, W = N + 3, H = new Float32Array(W * W), near = t.z >= 14;
  const wide = min(30, max(0, st * .75 - 6));
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const x = x0 + (i - 1) * st, z = z0 + (j - 1) * st; H[j * W + i] = t.z < 13 ? sample(9, MX(x), MY(z)) : near ? ground(x, z, wide) : sample(DZ, MX(x), MY(z)) - 1; }
  const n1 = N + 1, P = [], Nn = [], U = [], I = [], at = (i, j) => H[(j + 1) * W + i + 1], skirt = t.s * .04 + 2;
  t.h = at(N / 2, N / 2);
  const put = (i, j, dy) => { P.push((i / N - .5) * t.s, at(i, j) - dy, (j / N - .5) * t.s); v1.set(at(i - 1, j) - at(i + 1, j), 2 * st, at(i, j - 1) - at(i, j + 1)).normalize(); Nn.push(v1.x, v1.y, v1.z); U.push(i / N, 1 - j / N); };
  for (let j = 0; j < n1; j++) for (let i = 0; i < n1; i++) put(i, j, 0);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * n1 + i, b = a + 1, c = a + n1, d = c + 1; (i + j) & 1 ? I.push(a, c, b, b, c, d) : I.push(a, c, d, a, d, b); }
  const rim = []; for (let i = 0; i < N; i++) rim.push([i, 0]); for (let j = 0; j < N; j++) rim.push([N, j]); for (let i = N; i > 0; i--) rim.push([i, N]); for (let j = N; j > 0; j--) rim.push([0, j]);
  const base = P.length / 3; for (const [i, j] of rim) put(i, j, skirt);
  rim.forEach(([i, j], q) => { const [i2, j2] = rim[(q + 1) % rim.length], a = j * n1 + i, b = j2 * n1 + i2, c = base + q, d = base + (q + 1) % rim.length; I.push(a, b, c, b, d, c); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); return g;
}
function buildTile(t) {
  t.toBuild = false; const tex = new THREE.Texture(t.bmp); tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.needsUpdate = true;
  const m = terrainMat.clone(); m.map = tex; m.onBeforeCompile = terrainMat.onBeforeCompile; m.customProgramCacheKey = terrainMat.customProgramCacheKey;
  t.mesh = new THREE.Mesh(shape(t), m); t.mesh.position.set(t.cx, 0, t.cz); t.mesh.receiveShadow = t.z >= 16; t.mesh.visible = false; scene.add(t.mesh); t.ready = true;
}
function dropTile(t) { if (t.mesh) { scene.remove(t.mesh); t.mesh.geometry.dispose(); t.mesh.material.map.dispose(); t.mesh.material.dispose(); } t.bmp?.close?.(); if (t.trees) { scene.remove(t.trees); t.trees.dispose(); } tiles.delete(t.k); }
let budget = 0, tick = 0;
const gap = t => max(0, hypot(max(0, abs(cam.position.x - t.cx) - t.s / 2), max(0, abs(cam.position.z - t.cz) - t.s / 2), max(0, cam.position.y - t.h - 40)));
function walk(t) {
  t.used = tick;
  if (t.z < 18 && gap(t) < t.s * (t.z >= 17 ? .35 : t.z >= 15 ? 1.15 : .95)) {
    const kids = [0, 1, 2, 3].map(i => tile(t.z + 1, t.x * 2 + (i & 1), t.y * 2 + (i >> 1))); for (const c of kids) c.used = tick;
    if (kids.every(c => c.ready)) { kids.forEach(walk); if (t.z === 17) woods(t); return; }
  }
  if (t.ready) { t.mesh.visible = true; if (t.z === 17) woods(t); }
}
function terrain() {
  tick++; for (const t of tiles.values()) { if (t.mesh) t.mesh.visible = false; if (t.trees) t.trees.visible = false; }
  const n = 2 ** ZR, x = floor(MX(cam.position.x) * n), y = floor(MY(cam.position.z) * n), r = low ? 1 : 1;
  for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) walk(tile(ZR, x + i, y + j));
  queue = queue.filter(t => t.used === tick && !t.mesh && !t.fail);
  if (loading < 14 && queue.length) { queue.sort((a, b) => a.z - b.z < 0 && a.z < 13 ? -1 : gap(a) / a.s - gap(b) / b.s || a.z - b.z); while (loading < 14 && queue.length) fetchTile(queue.shift()); }
  const t0 = performance.now(); for (const t of tiles.values()) { if (t.toBuild) { buildTile(t); if (performance.now() - t0 > budget) break; } }
  if (!(tick % 45)) { const keep = tiles.size > 420 ? 90 : 600; for (const t of [...tiles.values()]) if (tick - t.used > keep && t.z > ZR) dropTile(t); }
}
export const progress = () => { let a = 0, b = 0; for (const t of tiles.values()) if (t.used === tick && !t.fail) { b++; if (t.ready) a++; } return b ? a / b : 0; };

// ------------------------------------------------------------ surfaces
const paintTex = (w, h, f, rep = true) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
let mat = {}, seedv = 7; const rnd = () => (seedv = (seedv * 16807) % 2147483647) / 2147483647, hash = (x, z) => { const s = sin(x * 127.1 + z * 311.7) * 43758.5453; return s - floor(s); };
function materials() {
  const gravel = paintTex(256, 256, (g, w, h) => { g.fillStyle = '#7f776d'; g.fillRect(0, 0, w, h); for (let i = 0; i < 5200; i++) { const l = 70 + rnd() * 110 | 0; g.fillStyle = `rgb(${l + 8},${l},${l - 9})`; g.beginPath(); g.ellipse(rnd() * w, rnd() * h, 1.5 + rnd() * 2.6, 1 + rnd() * 2, rnd() * 3, 0, 7); g.fill(); } });
  const wall = paintTex(256, 256, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); for (const x of [0, 128]) for (const y of [0, 128]) { g.fillStyle = '#d9d5cc'; g.fillRect(x + 30, y + 26, 68, 66); g.fillStyle = '#39434d'; g.fillRect(x + 35, y + 31, 58, 56); g.fillStyle = '#5b6873'; g.fillRect(x + 35, y + 31, 28, 56); g.fillStyle = '#cfcabf'; g.fillRect(x + 26, y + 92, 76, 5); g.fillStyle = '#00000014'; g.fillRect(x, y + 120, 128, 8); } });
  const slab = paintTex(256, 256, (g, w, h) => { g.fillStyle = '#b9b2a6'; g.fillRect(0, 0, w, h); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const l = 172 + rnd() * 22 | 0; g.fillStyle = `rgb(${l},${l - 5},${l - 15})`; g.fillRect(i * 64 + 1, j * 64 + 1, 62, 62); } for (let i = 0; i < 40; i++) { g.fillStyle = '#5b4a3a18'; g.beginPath(); g.arc(rnd() * w, rnd() * h, 3 + rnd() * 14, 0, 7); g.fill(); } });
  const S = (o) => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .8, ...o });
  mat = {
    ballast: S({ map: gravel, roughness: 1 }), rail: S({ color: '#a5a19b', roughness: .28, metalness: .85 }), sleeper: S({ color: '#b1aca2', roughness: .95 }), iron: S({ vertexColors: true, roughness: .62, metalness: .25 }),
    under: S({ vertexColors: true, roughness: .7, metalness: .25 }), glass: S({ color: '#1a232c', roughness: .06, metalness: .75, emissive: '#ffd9a0', emissiveIntensity: 0, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 }),
    slab: S({ map: slab, roughness: .9 }), yellow: S({ color: '#f2c200', roughness: .75 }), roofm: S({ color: '#5d89a3', roughness: .5, metalness: .4 }), wall: S({ map: wall, vertexColors: true, roughness: .9 }), roof: S({ color: '#b5afa3', roughness: 1 }), canopy: S({ color: '#8fa7b5', roughness: .55, metalness: .3 }), prop: S({ vertexColors: true, roughness: .8 }), concrete: S({ color: '#b3ada1', roughness: .95 }), wire: new THREE.LineBasicMaterial({ color: '#2d3237' }), tunnel: S({ color: '#6b665d', roughness: 1 }), lamp: new THREE.MeshBasicMaterial({ color: '#fff3cf' }),
    pool: new THREE.MeshBasicMaterial({ map: paintTex(64, 64, g => { const q = g.createRadialGradient(32, 32, 2, 32, 32, 32); q.addColorStop(0, '#ffdf9f'); q.addColorStop(.35, '#8a6a34'); q.addColorStop(1, '#000'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); }, false), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4 }),
  };
  // At night about a third of the windows are lit.
  const lit = paintTex(1024, 1024, g => { g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024); for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) if (rnd() < .34) { g.fillStyle = ['#ffd48a', '#ffe9c0', '#dfeaff', '#ffc46b'][rnd() * 4 | 0]; g.fillRect(i * 64 + 17, j * 64 + 15, 29, 28); } }); lit.repeat.set(.125, .125); mat.wall.emissiveMap = lit; mat.wall.emissive = new THREE.Color('#fff'); mat.wall.emissiveIntensity = 0;
  const noise = paintTex(256, 256, (g, w, h) => { const d = g.createImageData(w, h); for (let i = 0; i < w * h; i++) { const l = 128 + (rnd() - .5) * 120; d.data.set([l, l, l, 255], i * 4); } g.putImageData(d, 0, 0); }); noise.colorSpace = THREE.NoColorSpace;
  terrainMat = new THREE.MeshStandardMaterial({ roughness: 1 });
  // Satellite pictures are soft up close: mix in fine grain that fades with distance.
  terrainMat.onBeforeCompile = s => {
    s.uniforms.grain = { value: noise }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGp;varying float vFar;').replace('#include <project_vertex>', '#include <project_vertex>\nvGp=(modelMatrix*vec4(transformed,1.)).xz;vFar=-mvPosition.z;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D grain;varying vec2 vGp;varying float vFar;').replace('#include <map_fragment>', '#include <map_fragment>\nfloat gq=texture2D(grain,vGp*.31).r*.55+texture2D(grain,vGp*.047).r*.45;float gf=texture2D(grain,vGp*1.7).r;diffuseColor.rgb*=mix(1.,.3+1.4*gq,.9*exp(-vFar/320.))*mix(1.,.45+1.1*gf,.8*exp(-vFar/45.));diffuseColor.rgb=mix(vec3(dot(diffuseColor.rgb,vec3(.3,.6,.1))),diffuseColor.rgb,.82)*vec3(1.16,1.1,1.02);');
  }; terrainMat.customProgramCacheKey = () => 'ground';
}

// ------------------------------------------------------------ rails, bridges, wires
const strip = (n, f, uv) => { // sweep a profile: f(i) -> [[x,y,z],...]
  const P = [], U = [], I = []; let w = 0; for (let i = 0; i < n; i++) { const r = f(i); w = r.length; r.forEach((p, j) => { P.push(...p); U.push(...(uv ? uv(i, j) : [0, 0])); }); }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < w - 1; j++) { const a = i * w + j, b = a + 1, c = a + w, d = c + 1; I.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); const q = g.toNonIndexed(); q.computeVertexNormals(); return q;
};
let sleeperGeo, mastGeo;
function buildPiece(P) {
  const G = P.group = new THREE.Group(), n = P.x.length, y = P.y = P.x.map((x, i) => railY(x, P.z[i])), cx = P.cx, cz = P.cz, nx = [], nz = [];
  for (let i = 0; i < n; i++) { const a = max(0, i - 1), b = min(n - 1, i + 1), dx = P.x[b] - P.x[a], dz = P.z[b] - P.z[a], l = hypot(dx, dz) || 1; nx.push(-dz / l); nz.push(dx / l); }
  const at = (i, o, h) => [P.x[i] - cx + nx[i] * o, y[i] + h, P.z[i] - cz + nz[i] * o], G2 = P.e.narrow ? .5 : .838;
  const mesh = (g, m, cast) => { const q = new THREE.Mesh(g, m); q.receiveShadow = true; q.castShadow = !!cast; G.add(q); return q; };
  const bed = [[-3.1, -1.15], [-1.95, -.27], [-1.45, -.2], [1.45, -.2], [1.95, -.27], [3.1, -1.15]];
  mesh(strip(n, i => bed.map(([o, h]) => at(i, o, h)), (i, j) => [P.d[i] / 2.6, j * .55]), mat.ballast);
  for (const s of [-1, 1]) mesh(strip(n, i => [[-.07, -.16], [-.036, -.02], [-.036, 0], [.036, 0], [.036, -.02], [.07, -.16]].map(([o, h]) => at(i, s * G2 + o, h))), mat.rail);
  // Structures
  for (let i = 0; i < n;) {
    if (!P.span[i]) { i++; continue; } let j = i; while (j + 1 < n && P.span[j + 1] === P.span[i]) j++;
    const m = j - i + 1, L = P.d[j] - P.d[i]; if (m > 1) {
      if (P.span[i] === 1) {
        mesh(strip(m, k => [[-2.7, .55], [-2.7, -2], [-1.5, -2.3], [1.5, -2.3], [2.7, -2], [2.7, .55], [2.5, .55], [2.5, -1.1], [-2.5, -1.1], [-2.5, .55], [-2.7, .55]].map(([o, h]) => at(i + k, o, h))), mat.concrete, true);
        const pier = new Kit(), gird = new Kit(); let next = P.d[i] + 6; const steel = L > 45;
        for (let k = i; k <= j; k++) {
          if (P.d[k] >= next && k < j) { next += 28; const a = at(k, 0, 0), gy = ground(P.x[k], P.z[k]), h = max(2, a[1] - 2.3 - gy + 2); if (h < 160) { pier.box(a[0], a[1] - 2.3 - h / 2, a[2], 2.2, h, 2.2, '#a9a397'); pier.box(a[0], a[1] - 2.6, a[2], 4, .8, 4, '#b5afa3'); } }
          if (steel && k < j) for (const s of [-1, 1]) { const o = s * 2.75, a = at(k, o, .5), b = at(k + 1, o, .5), c = at(k, o, 6.3), d = at(k + 1, o, 6.3); gird.rod(a, b, .13, '#8a3b2c').rod(c, d, .13, '#8a3b2c').rod(a, c, .1, '#94402f').rod(k % 2 ? a : b, k % 2 ? d : c, .09, '#94402f'); if (s > 0) gird.rod(c, at(k, -o, 6.3), .08, '#8a3b2c'); }
        }
        if (pier.p.length) mesh(pier.geo(), mat.iron, true); if (gird.p.length) mesh(gird.geo(), mat.iron, true);
      } else {
        const arc = []; for (let a = 0; a <= 10; a++) { const t = PI * a / 10; arc.push([cos(t) * 3.1, 3.4 + sin(t) * 3.2]); } const prof = [[3.1, -1], ...arc, [-3.1, -1]];
        mesh(strip(m, k => prof.map(([o, h]) => at(i + k, o, h))), mat.tunnel); const k = new Kit(); for (let q = i; q <= j; q += 3) k.box(...at(q, 2.95, 3), .5, .18, .12, '#ffe9b0'); mesh(k.geo(), mat.lamp);
        for (const q of [i, j]) if (q > 0 && q < n - 1) { const f = new Kit(), a = at(q, 0, 0), r = atan2(nx[q], nz[q]); for (const [o, h, w, t] of [[-4.6, 3, 2.9, 8.4], [4.6, 3, 2.9, 8.4], [0, 7.7, 12, 2.2]]) f.add(new THREE.BoxGeometry(1.2, t, w), '#8d8272', new THREE.Matrix4().makeRotationY(r).setPosition(a[0] + nx[q] * o, a[1] + h, a[2] + nz[q] * o)); mesh(f.geo(), mat.prop, true); }
      }
    }
    i = j + 1;
  }
  // Sleepers (only drawn close up)
  const cnt = floor((P.d[n - 1] - P.d[0]) / .62), S = P.sl = new THREE.InstancedMesh(sleeperGeo, mat.sleeper, cnt); let i = 0;
  for (let q = 0; q < cnt; q++) { const d = P.d[0] + (q + .5) * .62; while (i < n - 2 && P.d[i + 1] < d) i++; const f = (d - P.d[i]) / (P.d[i + 1] - P.d[i] || 1), a = at(i, 0, -.24), b = at(i + 1, 0, -.24); S.setMatrixAt(q, m4.makeRotationY(atan2(nx[i], nz[i])).setPosition(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f)); }
  S.receiveShadow = true; S.computeBoundingSphere(); G.add(S);
  // Overhead line
  if (P.e.elec && !P.yard) {
    const W = [], spots = []; let k = 0; const first = ceil(P.d[0] / 54) * 54;
    for (let d = first; d <= P.d[n - 1]; d += 54) { while (k < n - 2 && P.d[k + 1] < d) k++; const f = (d - P.d[k]) / (P.d[k + 1] - P.d[k] || 1), p = o => { const a = at(k, o, 0), b = at(k + 1, o, 0); return a.map((v, q) => v + (b[q] - v) * f); }; let side = 0; if (P.span[k] !== 2) for (const s of [-1, 1]) { const w = p(s * 3.05), t = nearestOther(w[0] + cx, w[2] + cz, P); if (!t) { side = s; break; } } spots.push([d, side ? p(side * 3.05) : null, atan2(nx[k], nz[k]) + (side > 0 ? PI : 0)]); }
    const good = spots.filter(s => s[1]); if (good.length) { P.masts = good.map(g => [g[1][0] + cx, g[1][2] + cz]); const M = new THREE.InstancedMesh(mastGeo, mat.iron, good.length); good.forEach(([, a, r], q) => M.setMatrixAt(q, m4.makeRotationY(r + PI).setPosition(a[0], a[1], a[2]))); M.castShadow = true; M.computeBoundingSphere(); G.add(M); }
    for (let i = 0; i < n - 1; i++) { const sag = q => { const u = (P.d[q] / 54 % 1 + 1) % 1; return 6.95 - .8 * 4 * u * (1 - u); }, zig = q => sin(P.d[q] / 54 * PI) * .18, a = at(i, zig(i), 5.72), b = at(i + 1, zig(i + 1), 5.72), c = at(i, 0, sag(i)), d = at(i + 1, 0, sag(i + 1)); W.push(...a, ...b, ...c, ...d, ...a, ...c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(W, 3)); G.add(P.wire = new THREE.LineSegments(g, mat.wire));
  }
  G.position.set(cx, 0, cz); scene.add(G); P.built = true;
}
function nearestOther(x, z, P) { const i = floor(x / GR), j = floor(z / GR); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const s of seg.get(gk(i + a, j + b)) || []) { const dx = s[2] - s[0], dz = s[3] - s[1], t = max(0, min(1, ((x - s[0]) * dx + (z - s[1]) * dz) / (dx * dx + dz * dz || 1))); if (hypot(s[0] + dx * t - x, s[1] + dz * t - z) < 2.35) return true; } return false; }
const freeGroup = g => { scene.remove(g); g.traverse(o => { if (o.geometry && o.geometry !== sleeperGeo && o.geometry !== mastGeo && !o.geometry.keep) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.userData.own) { o.material.map?.dispose(); o.material.dispose(); } }); };
function rails(limit) {
  const x = focus.x, z = focus.z, far = low ? 1500 : 2300, todo = [];
  for (const P of pieces.values()) { const d = hypot(P.cx - x, P.cz - z); if (d < far) { if (!P.built) { if (solid(P.cx, P.cz)) todo.push([d, P]); } else { P.group.visible = true; const c = hypot(P.cx - cam.position.x, P.cz - cam.position.z); P.sl.visible = c < 480; if (P.wire) P.wire.visible = c < 900; } } else if (P.built) { P.group.visible = d < far * 1.3; if (d > far * 1.6) { freeGroup(P.group); P.group = P.sl = P.wire = null; P.built = false; } } }
  todo.sort((a, b) => a[0] - b[0]); const t0 = performance.now(); for (const [, P] of todo) { buildPiece(P); if (performance.now() - t0 > limit) break; } return todo.length;
}

// ------------------------------------------------------------ map tiles: buildings, yards, platforms
const vec = new Map(); let vecUrl = null;
const varint = (b, p) => { let n = 0, s = 1, c; do { c = b[p.i++]; n += (c & 127) * s; s *= 128; } while (c & 128); return n; };
function* fields(b, i = 0, end = b.length) { const p = { i }; while (p.i < end) { const k = varint(b, p), t = k & 7; if (t === 0) yield [k >> 3, varint(b, p)]; else if (t === 2) { const l = varint(b, p); yield [k >> 3, p.i, p.i + l]; p.i += l; } else { yield [k >> 3, p.i]; p.i += t === 5 ? 4 : 8; } } }
function decode(b, want) {
  const td = new TextDecoder(), out = {};
  for (const [f, s, e] of fields(b)) {
    if (f !== 3) continue; let name = '', keys = [], vals = [], feats = [], ext = 4096;
    for (const [g, a, z] of fields(b, s, e)) { if (g === 1) name = td.decode(b.subarray(a, z)); else if (g === 2) feats.push([a, z]); else if (g === 3) keys.push(td.decode(b.subarray(a, z))); else if (g === 5) ext = a; else if (g === 4) for (const [h, p, q] of fields(b, a, z)) vals.push(h === 1 ? td.decode(b.subarray(p, q)) : h === 2 ? new DataView(b.buffer, b.byteOffset + p, 4).getFloat32(0, true) : h === 3 ? new DataView(b.buffer, b.byteOffset + p, 8).getFloat64(0, true) : h === 6 ? (p & 1 ? -(p + 1) / 2 : p / 2) : p); }
    if (!want.includes(name)) continue;
    out[name] = feats.map(([a, z]) => {
      const F = { t: 0, p: {}, g: [] };
      for (const [h, p, q] of fields(b, a, z)) {
        if (h === 3) F.t = p; else if (h === 2) { const c = { i: p }; while (c.i < q) F.p[keys[varint(b, c)]] = vals[varint(b, c)]; }
        else if (h === 4) { const c = { i: p }; let x = 0, y = 0, r; while (c.i < q) { const k = varint(b, c), id = k & 7, n = k >> 3; if (id === 7) { r?.push([...r[0]]); continue; } for (let i = 0; i < n; i++) { const u = varint(b, c), v = varint(b, c); x += u >> 1 ^ -(u & 1); y += v >> 1 ^ -(v & 1); if (id === 1) F.g.push(r = [[x / ext, y / ext]]); else r.push([x / ext, y / ext]); } } }
      }
      return F;
    });
  }
  return out;
}
const area = r => { let s = 0; for (let i = 0; i < r.length - 1; i++) s += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return s / 2; };
async function vecTile(x, y) {
  const k = x + '/' + y; if (vec.has(k)) return; const T = { x, y, plats: [], blds: [], yards: [], ready: false }; vec.set(k, T);
  try {
    vecUrl ||= fetch('https://tiles.openfreemap.org/planet').then(r => r.json()).then(j => j.tiles[0]);
    const b = new Uint8Array(await (await fetch((await vecUrl).replace('{z}', 14).replace('{x}', x).replace('{y}', y))).arrayBuffer());
    const L = decode(b, ['transportation', 'building']), M = p => [X((x + p[0]) / 16384), Z((y + p[1]) / 16384)], inside = r => { let a = 0, c = 0; for (const p of r) { a += p[0]; c += p[1]; } a /= r.length; c /= r.length; return a >= 0 && a < 1 && c >= 0 && c < 1; };
    const polys = F => { const out = []; for (const r of F.g) { if (r.length < 4) continue; if (area(r) > 0) out.push([r]); else out.at(-1)?.push(r); } return out; };
    for (const F of L.transportation || []) {
      if (F.p.subclass === 'platform') { if (F.t === 3) for (const p of polys(F)) { if (inside(p[0])) T.plats.push({ ring: p[0].map(M), layer: F.p.layer || 0 }); } else if (F.t === 2) for (const l of F.g) if (l.length > 1 && inside(l)) T.plats.push({ line: l.map(M) }); }
      else if (F.p.class === 'rail' && F.p.service && F.p.subclass !== 'subway') for (const l of F.g) T.yards.push(l.map(M));
    }
    for (const F of L.building || []) if (F.t === 3) for (const p of polys(F)) if (inside(p[0])) T.blds.push({ rings: p.map(r => r.map(M)), h: F.p.render_height, y0: F.p.render_min_height || 0 });
    T.ready = true;
  } catch { setTimeout(() => vec.delete(k), 15000); }
}
function yards(T) {
  const K = O.k; T.yardDone = true;
  T.yards.forEach((l, i) => {
    const px = l.map(p => MX(p[0])), py = l.map(p => MY(p[1])), f = curve(px, py), n = max(1, ceil(f.len / PIECE)); if (f.len < 12) return; let a = 0;
    for (let q = 0; q < n; q++) {
      const P = { x: [], z: [], d: [], e: { elec: 0, narrow: 0 }, yard: true, span: [], id: 'y' + T.x + T.y + i + '_' + q }, d1 = f.len * (q + 1) / n;
      for (; a < f.x.length; a++) { P.x.push(X(f.x[a])); P.z.push(Z(f.y[a])); P.d.push(f.d[a]); P.span.push(0); if (f.d[a] >= d1 - .01) break; }
      if (P.x.length < 2) continue;
      P.cx = P.x[P.x.length >> 1]; P.cz = P.z[P.z.length >> 1]; pieces.set(P.id, P); for (let j = 0; j < P.x.length - 1; j++) addSeg(P.x[j], P.z[j], P.x[j + 1], P.z[j + 1], 0);
    }
  });
  if (T.yards.length) for (const t of tiles.values()) if (t.mesh && t.z >= 15 && abs(t.cx - X((T.x + .5) / 16384)) < K / 16384 && abs(t.cz - Z((T.y + .5) / 16384)) < K / 16384) t.redo = true;
}
const WALLS = ['#e8dfce', '#d9cbb3', '#cfd6d8', '#e5d0b8', '#c9b79c', '#dfe3dc', '#e8c9a8', '#b9c7cc', '#d6b7a0', '#f0e9dc'];
const inside = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > z !== r[j][1] > z && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
/** A "building" standing over track or platforms is really their roof: 0 none, 1 over platforms, 2 over tracks. */
function shelter(B, plats) {
  const [x0, z0, x1, z1] = B.bb, st = max(1.6, sqrt((x1 - x0) * (z1 - z0)) / 26); let n = 0, on = 0, over = 0;
  for (let x = x0 + st / 2; x < x1; x += st) for (let z = z0 + st / 2; z < z1; z += st) { if (!inside(B.rings[0], x, z)) continue; n++; if (nearest(x, z, 1.7)?.[1] === 0) over++; else if (plats.some(p => x > p.bb[0] && x < p.bb[2] && z > p.bb[1] && z < p.bb[3] && inside(p.ring, x, z))) on++; }
  const l = spine(B.rings[0]).len, A = abs(area(B.rings[0])), near = nearest((x0 + x1) / 2, (z0 + z1) / 2, 30); if (n && l > 110 && l * l / A > 8 && near?.[1] === 0) return over ? 2 : 1;
  return n && over / n > .04 ? 2 : n && on / n > .35 ? 1 : 0;
}
const bbox = r => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const [x, z] of r) { a = min(a, x); b = min(b, z); c = max(c, x); d = max(d, z); } return [a, b, c, d]; };
function town(T) {
  const plats = []; for (const t of vec.values()) if (abs(t.x - T.x) < 2 && abs(t.y - T.y) < 2) for (const p of t.plats) if (p.ring) { p.bb ||= bbox(p.ring); plats.push(p); } const cover = { p: [] }, posts = new Kit(); T.covers = [];
  T.townDone = true; const wall = { p: [], u: [], c: [] }, top = { p: [] }, cx = X((T.x + .5) / 16384), cz = Z((T.y + .5) / 16384), c = new THREE.Color(); let n = 0;
  for (const B of T.blds) {
    const r = B.rings[0]; if (n++ > (low ? 900 : 2600)) break; let ax = 0, az = 0; for (const p of r) { ax += p[0]; az += p[1]; } ax /= r.length; az /= r.length; B.bb = bbox(r); const A = abs(area(r)), kind = A > 40 && nearest(ax, az, 60) ? shelter(B, plats) : 0; if (!kind && nearest(ax, az, 3)?.[1] === 0) continue;
    if (kind) {
      if (kind === 2 && A / max(1, spine(r).len) > 34) continue;   // an outline of the whole yard, not a roof
      const y = railY(ax, az) + (kind === 2 ? 7.6 : 5.3), rr = r.slice(0, -1).map(p => new THREE.Vector2(...p)); T.covers.push(B);
      try { for (const t of THREE.ShapeUtils.triangulateShape(rr, [])) for (const i of [t[0], t[2], t[1]]) cover.p.push(rr[i].x - cx, y, rr[i].y - cz); } catch { continue; }
      for (let i = 0; i < r.length - 1; i++) { const [x1, z1] = r[i], [x2, z2] = r[i + 1]; for (const q of [[x1, y - .45, z1], [x2, y - .45, z2], [x2, y + .02, z2], [x1, y - .45, z1], [x2, y + .02, z2], [x1, y + .02, z1]]) cover.p.push(q[0] - cx, q[1], q[2] - cz); }
      const s = spine(r), w = s.pts[0]?.[2] || 6, across = [-sin(s.a), cos(s.a)]; s.pts.forEach(([x, z, w], i) => { if (i % (w > 14 ? 2 : 1)) return; for (let o = w > 9 ? -w / 2 + 2 : 0; o <= w / 2 - (w > 9 ? 1.5 : 0); o += 7) { const px = x + across[0] * o, pz = z + across[1] * o; if (nearest(px, pz, 1.9)) continue; const b = railY(px, pz) + .7; posts.box(px - cx, (b + y) / 2, pz - cz, .28, y - b, .28, '#5f7d92'); } posts.add(new THREE.BoxGeometry(.18, .28, max(1, w - .6)), '#7f98a8', new THREE.Matrix4().makeRotationY(-s.a).setPosition(x - cx, y - .2, z - cz)); }); continue;
    }
    const q = hash(ax, az), h = max(3.2, B.h > 5.1 ? B.h : A < 60 ? 3.4 + q * 3 : A > 1500 ? 7 + q * 5 : 4 + floor(q * 3.6) * 3.2), y0 = ground(ax, az), base = y0 - 2.5; B.top = y0 + h; B.a = A; B.cx = ax; B.cz = az;
    c.set(WALLS[floor(hash(az, ax) * WALLS.length)]);
    for (const ring of B.rings) for (let i = 0; i < ring.length - 1; i++) { const [x1, z1] = ring[i], [x2, z2] = ring[i + 1], l = hypot(x2 - x1, z2 - z1), u = max(1, round(l / 3.4)) / 2, v0 = -2.5 / 6.4, v1_ = max(1, round(h / 3.2)) / 2; for (const [x, y, z, a, b] of [[x1, base, z1, 0, v0], [x2, base, z2, u, v0], [x2, y0 + h, z2, u, v1_], [x1, base, z1, 0, v0], [x2, y0 + h, z2, u, v1_], [x1, y0 + h, z1, 0, v1_]]) { wall.p.push(x - cx, y, z - cz); wall.u.push(a, b); wall.c.push(c.r, c.g, c.b); } }
    const R2 = B.rings.map(g => g.slice(0, -1).map(p => new THREE.Vector2(...p))); try { const f = THREE.ShapeUtils.triangulateShape(R2[0], R2.slice(1)), all = R2.flat(); for (const t of f) for (const i of [t[0], t[2], t[1]]) top.p.push(all[i].x - cx, y0 + h, all[i].y - cz); } catch { }
  }
  const G = T.group = new THREE.Group(); G.position.set(cx, 0, cz);
  if (wall.p.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(wall.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(wall.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(wall.c, 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat.wall); m.castShadow = m.receiveShadow = true; G.add(m); }
  if (top.p.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(top.p, 3)); g.computeVertexNormals(); const N = g.attributes.normal; for (let i = 0; i < N.count; i++) N.setXYZ(i, 0, 1, 0); const m = new THREE.Mesh(g, mat.roof); m.material.side = THREE.DoubleSide; G.add(m); }
  if (cover.p.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(cover.p, 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat.canopy); m.castShadow = m.receiveShadow = true; G.add(m); if (posts.p.length) { const q = new THREE.Mesh(posts.geo(), mat.prop); q.receiveShadow = true; G.add(q); } }
  scene.add(G);
}

// ------------------------------------------------------------ trees where the satellite picture is green
let treeGeo = [], farGeo = [], grassGeo;
function treeKinds() {
  // Rounded shading: leaves catch light as a mass, not as flat faces.
  const soft = g => { const P = g.attributes.position, N = g.attributes.normal; for (let i = 0; i < P.count; i++) { v1.fromBufferAttribute(P, i).normalize(); const j = (hash(v1.x * 9, v1.y * 9 + v1.z * 5) - .5) * .5; N.setXYZ(i, v1.x + j, v1.y + .15, v1.z - j); } };
  const blob = (k, x, y, z, r, c, sq = .8) => { const g = new THREE.IcosahedronGeometry(r, 2), P = g.attributes.position; for (let i = 0; i < P.count; i++) { v1.fromBufferAttribute(P, i); const n = .82 + .36 * hash(round(v1.x * 40) + x, round(v1.y * 40) + round(v1.z * 40) * 3); P.setXYZ(i, v1.x * n, v1.y * n * sq, v1.z * n); } soft(g); k.add(g, c, new THREE.Matrix4().makeTranslation(x, y, z)); };
  const a = new Kit(); a.cyl(0, 1.5, 0, .2, 3.2, 'y', '#5c4938', 6, .13); blob(a, 0, 4.4, 0, 2.3, '#48662c'); blob(a, 1.2, 3.7, .6, 1.5, '#3d5a27'); blob(a, -1.1, 3.9, -.7, 1.6, '#557535');
  const b = new Kit(); b.cyl(0, 1, 0, .13, 2, 'y', '#6a5640', 5, .09); blob(b, 0, 2.5, 0, 1.4, '#5f7a36', .95); blob(b, .5, 1.9, -.5, .9, '#4c682c');
  const c = new Kit(); c.cyl(0, 4, 0, .17, 8, 'y', '#7b6a55', 6, .11); for (let i = 0; i < 9; i++) { const t = i / 9 * 6.283, d = [cos(t), sin(t)], e = i % 2 ? .3 : -.1; for (let s = 0; s < 3; s++) { const r0 = s * 1.05, r1 = r0 + 1.05, y0 = 8 + e + [0, .55, .55, 0][s], y1 = 8 + e + [0, .55, .55, -.35][s + 1], w0 = [.1, .42, .38][s], w1 = [.42, .38, .04][s]; c.quad([d[0] * r0 - d[1] * w0, y0, d[1] * r0 + d[0] * w0], [d[0] * r1 - d[1] * w1, y1, d[1] * r1 + d[0] * w1], [d[0] * r1 + d[1] * w1, y1, d[1] * r1 - d[0] * w1], [d[0] * r0 + d[1] * w0, y0, d[1] * r0 - d[0] * w0], s % 2 ? '#5d7f34' : '#4f7130'); } }
  const lump = (k, y, r, sq, col) => { const g = new THREE.IcosahedronGeometry(r, 0); g.scale(1, sq, 1); soft(g); k.add(g, col, new THREE.Matrix4().makeTranslation(0, y, 0)); };
  const a2 = new Kit(); a2.box(0, 1.5, 0, .3, 3, .3, '#5c4938'); lump(a2, 4.2, 2.6, .8, '#48662c'); const b2 = new Kit(); lump(b2, 2.2, 1.5, .95, '#5a7633');
  const t = new Kit(); for (let i = 0; i < 7; i++) { const q = i * 2.4, x = cos(q) * .3, z = sin(q) * .3, dx = cos(q * 1.7) * .16, dz = sin(q * 1.7) * .16, h = .45 + .4 * hash(i, 3); t.quad([x - dz * .4, 0, z + dx * .4], [x + dz * .4, 0, z - dx * .4], [x + dx * 1.5 + dz * .06, h, z + dz * 1.5], [x + dx * 1.5 - dz * .06, h, z + dz * 1.5], i % 2 ? '#ffffff' : '#d9d9d9'); }
  const fix = k => { const g = k.geo(), Pp = g.attributes.position, N = g.attributes.normal, K = g.attributes.color; if (k !== t) for (let i = 0; i < Pp.count; i++) { const f = .62 + .3 * (N.getY(i) + 1) * .8 + .22 * hash(round(Pp.getX(i) * 7), round(Pp.getY(i) * 7) + round(Pp.getZ(i) * 7)) - .1; K.setXYZ(i, K.getX(i) * f, K.getY(i) * f, K.getZ(i) * f); } g.keep = true; return g; }; treeGeo = [a, b, c].map(fix); farGeo = [fix(a2), fix(b2), treeGeo[2]]; grassGeo = fix(t);
  const N = grassGeo.attributes.normal; for (let i = 0; i < N.count; i++) N.setXYZ(i, 0, 1, 0);
}
/** Tufts beside the line, coloured like the ground they stand on. */
function grass(t, d, G) {
  const L = [], c = new THREE.Color(); for (let i = 0; i < 14000 && L.length < 3600; i++) { const u = hash(i, t.x), v = hash(t.y, i), x = t.cx + (u - .5) * t.s, z = t.cz + (v - .5) * t.s, w = nearest(x, z, 42); if (!w || w[0] < 4.2 || w[1] || onPlat(x, z) || hash(i, 9) < w[0] / 60) continue; const p = ((47 - floor(v * 48)) * 48 + floor(u * 48)) * 4; L.push([x, z, d[p], d[p + 1], d[p + 2], hash(z, x)]); }
  if (!L.length) return; const m = G.grass = new THREE.InstancedMesh(grassGeo, mat.prop, L.length);
  L.forEach(([x, z, r, g, b, q], i) => { const s = .5 + q * .9; m.setMatrixAt(i, m4.compose(v1.set(x - t.cx, ground(x, z) - .03, z - t.cz), q1.setFromAxisAngle(v2.set(0, 1, 0), q * 6.3), new THREE.Vector3(s * 1.3, s, s * 1.3))); m.setColorAt(i, c.setRGB((r * .75 + 28) / 255, (g * .85 + 30) / 255, (b * .6 + 8) / 255, THREE.SRGBColorSpace)); }); m.receiveShadow = true; m.computeBoundingSphere(); m.userData.k = -1; G.add(m);
}
const probe = new OffscreenCanvas(48, 48).getContext('2d', { willReadFrequently: true });
function woods(t) {
  if (t.trees) { t.trees.visible = true; const g = gap(t), n = g < 130; if (t.trees.close !== n) { t.trees.close = n; for (const m of t.trees.children) if (m.userData.k >= 0) { m.geometry = (n ? treeGeo : farGeo)[m.userData.k]; m.castShadow = n; } } if (g < 160 && !low && !t.grassed && (budget < 9 || !(tick % 2))) { t.grassed = true; probe.drawImage(t.bmp, 0, 0, 48, 48); grass(t, probe.getImageData(0, 0, 48, 48).data, t.trees); } if (t.trees.grass) t.trees.grass.visible = g < 110; return; }
  if (t.noTrees || budget < 2 && tick % 3 || !t.bmp || gap(t) > (low ? 350 : 800)) return;
  t.noTrees = true; probe.drawImage(t.bmp, 0, 0, 48, 48); const d = probe.getImageData(0, 0, 48, 48).data, spots = [[], [], []], lat = latOf(MY(t.cz)), palm = lat < 17 ? .3 : .05;
  for (let j = 0; j < 48; j++) for (let i = 0; i < 48; i++) {
    const p = ((47 - j) * 48 + i) * 4, r = d[p], g = d[p + 1], b = d[p + 2], q = hash(t.x + i * 7.3, t.y + j * 3.1); if (!(g > r * 1.03 && g > b * 1.12 && r + g + b < 330) || q > .3) continue;
    const x = t.cx + ((i + hash(i, j)) / 48 - .5) * t.s, z = t.cz + ((j + hash(j, i)) / 48 - .5) * t.s, w = nearest(x, z, 9); if (w && w[1] !== 2 || onPlat(x, z)) continue;
    const s = hash(x, z), kind = s < palm ? 2 : s < .62 ? 0 : 1; spots[kind].push([x, ground(x, z) - .1, z, .75 + hash(z, x) * .75, s * 6.3, .8 + (g - 70) / 200]);
  }
  const G = new THREE.Group(), c = new THREE.Color(); spots.forEach((l, k) => { if (!l.length) return; const m = new THREE.InstancedMesh(treeGeo[k], mat.prop, l.length); l.forEach(([x, y, z, s, a, b], i) => { m.setMatrixAt(i, m4.compose(v1.set(x - t.cx, y, z - t.cz), q1.setFromAxisAngle(v2.set(0, 1, 0), a), new THREE.Vector3(s, s * (.9 + hash(x, a) * .3), s))); m.setColorAt(i, c.setScalar(min(1.15, max(.7, b)))); }); m.userData.k = k; m.castShadow = true; m.computeBoundingSphere(); G.add(m); });
  G.dispose = () => G.children.forEach(m => m.dispose()); G.position.set(t.cx, 0, t.cz); scene.add(G); t.trees = G;
}

// ------------------------------------------------------------ stations
let isNight = false, pools = [], signs = [], head;
const stations = new Map(), platCells = new Set();
const onPlat = (x, z) => platCells.has(gk(floor(x / 6), floor(z / 6)));
/** Centre line and width of a platform: slices across its long axis. */
function spine(ring) {
  let mx = 0, mz = 0; for (const p of ring) { mx += p[0]; mz += p[1]; } mx /= ring.length; mz /= ring.length; let a = 0, b = 0, c = 0, best = 0; for (const [x, z] of ring) { a += (x - mx) ** 2; b += (x - mx) * (z - mz); c += (z - mz) ** 2; }
  const th = .5 * atan2(2 * b, a - c), ux = cos(th), uz = sin(th), pr = ring.map(([x, z]) => [(x - mx) * ux + (z - mz) * uz, -(x - mx) * uz + (z - mz) * ux]); let lo = 1e9, hi = -1e9; for (const p of pr) { lo = min(lo, p[0]); hi = max(hi, p[0]); }
  const L = hi - lo, n = max(2, round(L / 12)), pts = [];
  for (let i = 0; i < n; i++) { const s = lo + L * (i + .5) / n, cut = []; for (let k = 0; k < pr.length - 1; k++) { const [p, q] = [pr[k], pr[k + 1]]; if (p[0] <= s !== q[0] <= s) cut.push(p[1] + (q[1] - p[1]) * (s - p[0]) / (q[0] - p[0])); } if (cut.length < 2) continue; cut.sort((x, y) => x - y); let w = 0, m = 0; for (let k = 0; k + 1 < cut.length; k += 2) if (cut[k + 1] - cut[k] > w) { w = cut[k + 1] - cut[k]; m = (cut[k] + cut[k + 1]) / 2; } pts.push([mx + s * ux - m * uz, mz + s * uz + m * ux, w]); }
  return { pts, len: L, a: th };
}
const ribbon = (pts, w) => { const L = [], Rr = []; pts.forEach((p, i) => { const a = pts[max(0, i - 1)], b = pts[min(pts.length - 1, i + 1)], l = hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l * w / 2, nz = (b[0] - a[0]) / l * w / 2; L.push([p[0] + nx, p[1] + nz]); Rr.unshift([p[0] - nx, p[1] - nz]); }); const r = [...L, ...Rr]; r.push(r[0]); return r; };
function board(rows, w = 6.4, h = 2.5) {
  const t = paintTex(1024, 1024 * h / w | 0, (g, W, H) => { g.fillStyle = '#ffd21f'; g.fillRect(0, 0, W, H); g.strokeStyle = '#111'; g.lineWidth = 12; g.strokeRect(14, 14, W - 28, H - 28); g.fillStyle = '#111'; g.textAlign = 'center'; const hh = (H - 60) / rows.length; rows.forEach((r, i) => { let f = min(120, hh * .8); do { g.font = `700 ${f}px Anek,"Nirmala UI",sans-serif`; f -= 4; } while (g.measureText(r).width > W - 90); g.fillText(r, W / 2, 30 + hh * i + hh * .74); }); }, false);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: .6 })); m.userData.own = true; return m;
}
const COAT = ['#c0392b', '#e8e4da', '#2c5d8f', '#d98e2b', '#3f7d52', '#7d3c78', '#e6c34a', '#4a4f55', '#d26a8a', '#9fc3d9'];
let manGeo;
function buildStation(st) {
  const at = spot(st), sx = X(mX(at.lon)), sz = Z(mY(at.lat)), G = new THREE.Group(), S = { st, G, plats: [], sx, sz }; stations.set(st, S);
  const T = []; const tx = floor(mX(at.lon) * 16384), ty = floor(mY(at.lat) * 16384); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const t = vec.get((tx + i) + '/' + (ty + j)); if (t?.ready) T.push(t); }
  let P = [];
  for (const t of T) for (const p of t.plats) { let r = p.ring, s; if (p.line) { r = p.line; const closed = hypot(r[0][0] - r.at(-1)[0], r[0][1] - r.at(-1)[1]) < 1; if (!closed) r = ribbon(r, 5.5); } s = spine(r); if (!s.pts.length || s.len < 30) continue; const c = s.pts[s.pts.length >> 1]; if (hypot(c[0] - sx, c[1] - sz) > 700 || !nearest(c[0], c[1], 30)) continue; if (P.some(q => hypot(q.c[0] - c[0], q.c[1] - c[1]) < 5)) continue; P.push({ ring: r, ...s, c }); }
  // The line through the station, for direction and for places the open map has no platforms for.
  let near = null, bd = 400; for (const p of pieces.values()) if (!p.yard) for (let i = 0; i < p.x.length - 1; i++) { const d = hypot(p.x[i] - sx, p.z[i] - sz); if (d < bd) { bd = d; near = [p, i]; } }
  if (!near) { scene.add(G); return S; }
  const [np, ni] = near, dir = atan2(np.z[ni + 1] - np.z[ni], np.x[ni + 1] - np.x[ni]), ux = cos(dir), uz = sin(dir), nx = -uz, nz = ux;
  if (!P.length) {
    S.guess = true; const half = (st.week > 60 ? 420 : 260) / 2;
    for (const s of [1, -1]) { const line = []; for (let d = -half; d <= half; d += 20) { const bx = np.x[ni] + ux * d, bz = np.z[ni] + uz * d; let o = null; for (let q = -14; q <= 45; q += .75) { const t = nearest(bx + nx * q * s, bz + nz * q * s, 2.2); if (t) o = q; } if (o !== null) line.push([o, d]); } if (line.length < 6) continue; const w = 6.5; line.forEach((l, i) => { const a = line.slice(max(0, i - 2), i + 3).map(v => v[0]).sort((x, y) => x - y); l[2] = a[a.length >> 1]; }); const pts = line.map(([, d, o]) => [np.x[ni] + ux * d + nx * (o + 2.1 + w / 2) * s, np.z[ni] + uz * d + nz * (o + 2.1 + w / 2) * s]), r = ribbon(pts, w); P.push({ ring: r, ...spine(r), c: pts[pts.length >> 1] }); if (st.week < 25) break; }
  }
  const hall = [], names = [st.local && st.lang !== 'hi' ? st.local : null, st.hi, st.name.toUpperCase()].filter(Boolean), off = p => (p.c[0] - sx) * nx + (p.c[1] - sz) * nz; P.sort((a, b) => off(a) - off(b));
  const K = new Kit(), roofs = new Kit(), folk = [], lampAt = [], Y0 = railY(sx, sz);
  const mesh = (g, m, cast) => { const q = new THREE.Mesh(g, m); q.castShadow = !!cast; q.receiveShadow = true; G.add(q); return q; };
  P.forEach((p, pi) => {
    const top = (x, z) => railY(x, z) + .84, r = p.ring, V = [], U = [], push = (x, y, z, u, v) => { V.push(x - sx, y, z - sz); U.push(u, v); };
    // Keep the edge clear of the coaches: pull corners out of the loading gauge.
    const edge = r.map(([x, z]) => { const t = nearest(x, z, 1.75); if (!t) return [x, z]; let b = p.pts[0], q = 1e9; for (const s of p.pts) { const d = hypot(s[0] - x, s[1] - z); if (d < q) { q = d; b = s; } } const m = (1.78 - t[0]) / (q || 1); return [x + (b[0] - x) * m, z + (b[1] - z) * m]; });
    for (let i = 0; i < edge.length - 1; i++) { const [a, b] = edge[i], [c, d] = edge[i + 1], y = top(a, b), y2 = top(c, d), l = hypot(c - a, d - b) / 4; for (const q of [[a, y - 1.9, b, 0, 0], [c, y2 - 1.9, d, l, 0], [c, y2, d, l, .4], [a, y - 1.9, b, 0, 0], [c, y2, d, l, .4], [a, y, b, 0, .4]]) push(...q); }
    const V2 = edge.slice(0, -1).map(q => new THREE.Vector2(...q)); try { for (const t of THREE.ShapeUtils.triangulateShape(V2, [])) for (const i of t) push(V2[i].x, top(V2[i].x, V2[i].y), V2[i].y, V2[i].x / 4, V2[i].y / 4); } catch { }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.computeVertexNormals(); mesh(g, mat.slab);
    const Yl = new Kit(); for (let i = 0; i < edge.length - 1; i++) { const [a, b] = edge[i], [c, d] = edge[i + 1], l = hypot(c - a, d - b); if (l < 14 || !nearest((a + c) / 2, (b + d) / 2, 3.6)) continue; let ix = -(d - b) / l, iz = (c - a) / l; const q = p.pts.reduce((m, s) => hypot(s[0] - a, s[1] - b) < hypot(m[0] - a, m[1] - b) ? s : m); if ((q[0] - a) * ix + (q[1] - b) * iz < 0) { ix = -ix; iz = -iz; } const w = (x, z, o) => [x + ix * o - sx, top(x, z) + .025, z + iz * o - sz]; Yl.quad(w(a, b, .5), w(c, d, .5), w(c, d, .85), w(a, b, .85)); } if (Yl.p.length) mesh(Yl.geo(), mat.yellow);
    for (const s of p.pts) for (let q = -s[2] / 2; q <= s[2] / 2; q += 3) for (let d = -6; d <= 6; d += 3) platCells.add(gk(floor((s[0] - sin(p.a) * q + cos(p.a) * d) / 6), floor((s[1] + cos(p.a) * q + sin(p.a) * d) / 6)));
    const N = p.pts.length, cov = st.week > 250 ? .8 : st.week > 60 ? .5 : .22; const local = (i, a, o, h) => { const s = p.pts[i], b = p.pts[min(N - 1, i + 1)], c = p.pts[max(0, i - 1)], an = atan2(b[1] - c[1], b[0] - c[0]); return [s[0] + cos(an) * a - sin(an) * o - sx, top(s[0], s[1]) + h, s[1] + sin(an) * a + cos(an) * o - sz, an]; };
    const box = (k, i, a, o, h, l, t, w, c, tilt = 0) => { const q = local(i, a, o, h); k.add(new THREE.BoxGeometry(l, t, w), c, new THREE.Matrix4().makeRotationY(-q[3]).multiply(new THREE.Matrix4().makeRotationX(tilt)).setPosition(q[0], q[1], q[2])); };
    p.top = top;
    for (let i = 0; i < N; i++) {
      const w = p.pts[i][2], mid = abs(i + .5 - N / 2) / (N / 2), h = hash(pi * 9.7 + i, st.id), sp = p.len / N;
      if (T.some(t => t.covers?.some(B => p.pts[i][0] > B.bb[0] && p.pts[i][0] < B.bb[2] && inside(B.rings[0], p.pts[i][0], p.pts[i][1])))) { if (i % 2) { const q = local(i, 3, 0, 4.4); lampAt.push(q); box(K, i, 3, 0, 4.5, 1.3, .07, .16, '#f8f4e2'); } }
      else if (mid < cov && w > 3.4) { const rw = min(w * .94, 11); box(K, i, 0, 0, 2.2, .26, 4.4, .26, '#6f8797'); box(K, i, 0, 0, 4.3, .16, .2, rw * .9, '#6f8797'); for (const s of [-1, 1]) box(roofs, i, 0, s * rw / 4, 4.72, sp + .15, .07, rw / 2 + .1, '#5d89a3', s * -.13); if (i % 2) { const q = local(i, 3, 0, 4.1); lampAt.push(q); box(K, i, 3, 0, 4.18, 1.3, .07, .16, '#f8f4e2'); } if (i % 4 === 1) box(K, i, -3, 0, 3.7, .12, .42, 1.8, '#123a7a'); }
      else if (i % 3 === 0 && w > 2) { box(K, i, 0, 0, 2.6, .12, 5.2, .12, '#7c858c'); box(K, i, 0, .5, 5.15, .2, .08, 1.2, '#f8f4e2'); lampAt.push(local(i, 0, .5, 5)); }
      if (h > .45 && w > 3) { const o = w > 6 ? (h > .7 ? 1 : -1) * .8 : 0; box(K, i, 3.4, o, .46, 1.9, .06, .45, '#3d6b52'); box(K, i, 3.4, o + .22, .74, 1.9, .45, .05, '#3d6b52'); for (const s of [-.8, .8]) box(K, i, 3.4 + s, o, .22, .06, .44, .4, '#4a4f55'); }
      if (h > .86 && w > 5) { box(K, i, -4, 0, 1.3, 3, 2.6, 2.1, ['#c0392b', '#2c5d8f', '#3f7d52'][i % 3]); box(K, i, -4, 0, 2.7, 3.4, .12, 2.7, '#e8e4da'); box(K, i, -4, 0, 1.15, 3.04, .9, 2.14, '#e9dfc4'); }
      const crowd = (st.week > 700 ? 5 : st.week > 200 ? 3 : st.week > 40 ? 1.4 : .5) * (mid < .75 ? 1 : .4); for (let q = 0; q < crowd; q++) { if (hash(i * 3.1 + q, pi + st.id) > .75) continue; const o = (hash(q + i, pi * 5) - .5) * max(0, w - 2.8), a = (hash(pi + q * 2.2, i) - .5) * 11; folk.push([...local(i, a, o, 0).slice(0, 3), hash(i, q) * 6.28, .9 + hash(q, i) * .16, floor(hash(i + q, 3) * 10)]); }
    }
    // Name boards: near both ends and mid-way, facing along and across.
    const spots = p.len > 200 ? [1, N * .33 | 0, N * .66 | 0, N - 2] : [max(0, N >> 2), min(N - 1, (N * 3) >> 2)];
    if (S.boards === undefined) S.boards = 0;
    for (const i of spots) { if (!p.pts[i]) continue; S.boards++; const end = i < 2 || i > N - 3, q = local(i, 5.5, 0, end ? 2.5 : 3), w = end ? min(6.4, max(3.4, p.pts[i][2] * 1.1)) : 3.4, f = S.sign ||= board(names); for (const s of [0, PI]) { const m = new THREE.Mesh(f.geometry, f.material); m.scale.setScalar(w / 6.4); m.position.set(q[0], q[1], q[2]); m.rotation.y = -q[3] + (end ? PI / 2 : PI / 2) + s; m.translateZ(.09); m.castShadow = true; G.add(m); } box(K, i, 5.5, 0, end ? 2.5 : 3, .14, 2.5 * w / 6.4, w, '#1d2024'); for (const s of [-1, 1]) box(K, i, 5.5, s * w * .4, 1.3, .14, 2.6, .14, '#2b2f35'); }
    S.plats.push(p);
  });
  if (lampAt.length) { const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat.pool, lampAt.length); lampAt.forEach(([x, y, z], i) => m.setMatrixAt(i, m4.compose(v1.set(x, railY(x + sx, z + sz) + .9, z), q1.setFromAxisAngle(v2.set(1, 0, 0), -PI / 2), new THREE.Vector3(17, 17, 1)))); m.computeBoundingSphere(); m.renderOrder = 3; m.visible = isNight; pools.push(m); G.add(m); }
  if (S.sign) { S.sign.material.emissive = new THREE.Color('#fff'); S.sign.material.emissiveMap = S.sign.material.map; S.sign.material.emissiveIntensity = isNight ? .55 : 0; signs.push(S.sign.material); S.sign.material.side = THREE.FrontSide; const o = new THREE.Object3D(); o.userData.own = true; o.material = S.sign.material; G.add(o); }
  // Footbridge across all platforms
  const ends_ = P.map(p => { const l = p.pts.map(s => (s[0] - sx) * ux + (s[1] - sz) * uz); return [min(...l), max(...l)]; }), from = max(...ends_.map(e => e[0])), till = min(...ends_.map(e => e[1]));
  if (P.length > 1 && !S.guess && till - from > 24) { // only where every platform can be reached straight across
    const cross = max(from + 10, min(till - 10, 45)), lo = P[0], hi = P.at(-1), mid = p => p.pts.reduce((b, s) => { const d = abs((s[0] - sx) * ux + (s[1] - sz) * uz - cross); return d < b[0] ? [d, s] : b; }, [1e9, null])[1], a = mid(lo), b = mid(hi), h = 7.4, L = hypot(b[0] - a[0], b[1] - a[1]), an = atan2(b[1] - a[1], b[0] - a[0]);
    if (L < 260 && L > 8) { const M = (x, y, z, l, t, w, c, k = K, tilt = 0) => k.add(new THREE.BoxGeometry(l, t, w), c, new THREE.Matrix4().makeRotationY(-an).multiply(new THREE.Matrix4().makeRotationX(tilt)).setPosition(a[0] + cos(an) * x - sin(an) * z - sx, y, a[1] + sin(an) * x + cos(an) * z - sz)); M(L / 2, Y0 + h, 0, L + 5, .3, 3.6, '#a8a297'); for (const s of [-1, 1]) { M(L / 2, Y0 + h + .75, s * 1.75, L + 5, 1.2, .08, '#4f7f98'); M(L / 2, Y0 + h - .35, s * 1.7, L + 5, .5, .2, '#6f8797'); } M(L / 2, Y0 + h + 3, 0, L + 5, .1, 4.2, '#5d89a3', roofs); for (let x = 0; x <= L; x += 6) for (const s of [-1, 1]) M(x, Y0 + h + 1.6, s * 1.75, .1, 2.8, .1, '#6f8797');
      for (const p of P) { const m = mid(p), x = (m[0] - a[0]) * cos(an) + (m[1] - a[1]) * sin(an); for (const s of [-1, 1]) M(x, Y0 + h / 2 + .3, s * 1.6, .4, h - .6, .4, '#8d8a82'); const run = 13, dy = h - .84, ang = atan2(dy, run); M(x, Y0 + .84 + dy / 2, 1.8 + run / 2, min(2.6, m[2] * .5), .25, hypot(dy, run), '#a8a297', K, ang); for (const s of [-1, 1]) M(x + s * min(1.3, m[2] * .25), Y0 + 1.6 + dy / 2, 1.8 + run / 2, .06, .9, hypot(dy, run), '#4f7f98', K, ang); } }
  }
  // Station house: the largest building beside the platforms gets the name, or one is put up.
  let house = null; const all = P.length ? P : [{ c: [sx, sz], pts: [[sx, sz, 5]] }];
  for (const t of T) for (const B of t.blds) if (B.a > 220 && !t.covers.includes(B) && hypot(B.cx - sx, B.cz - sz) < 170) { const d = min(...all.map(p => min(...p.pts.map(s => hypot(s[0] - B.cx, s[1] - B.cz) - s[2] / 2)))); if (d < 45 && (!house || B.a > house.a)) house = B; }
  const out = P.length ? (abs(off(P[0])) < abs(off(P.at(-1))) ? P[0] : P.at(-1)) : null, sgn = out ? Math.sign(off(out)) || 1 : 1; let hx, hz, hy, hw = 16;
  if (house) { hx = house.cx; hz = house.cz; hy = house.top; }
  else if (out) { const s = out.pts[out.pts.length >> 1], w = st.week > 60 ? 46 : 22, d = 11, o = (s[2] / 2 + d / 2 + 1) * sgn; hx = s[0] + nx * o; hz = s[1] + nz * o; if (!nearest(hx, hz, 7)) { const y = railY(s[0], s[1]) - .6, H = st.week > 60 ? 7.4 : 4.4; const B = (x, yy, z, l, t, ww, c) => K.add(new THREE.BoxGeometry(l, t, ww), c, new THREE.Matrix4().makeRotationY(-dir).setPosition(hx - sx + ux * x + nx * z, y + yy, hz - sz + uz * x + nz * z)); B(0, H / 2, 0, w, H, d, '#e3cfa6'); B(0, H + .2, 0, w + 1.2, .4, d + 1.2, '#a5482f'); B(0, H / 2 + .8, 0, 8, H + 2.4, d + .8, '#e9d9b6'); B(0, H + 2.1, 0, 8.8, .35, d + 1.6, '#a5482f'); for (const z of [-1, 1]) { B(0, 3.3, z * (d / 2 + 1.3), w * .9, .14, 2.6, '#a5482f'); for (let x = -w / 2 + 2; x < w / 2; x += 4) { B(x, 1.6, z * (d / 2 + .02), 1.3, 1.9, .08, '#3d4b57'); B(x + 2, 1.6, z * (d / 2 + 2.4), .22, 3.3, .22, '#efe3c6'); } } hy = y + H + 2.3; hw = 9; } else hx = undefined; }
  if (hx !== undefined) { const f = board([names[0], st.name.toUpperCase()].filter((v, i, a) => a.indexOf(v) === i), 12, 2.6); f.geometry.keep = false; for (const s of [0, PI]) { const m = new THREE.Mesh(f.geometry, f.material); m.scale.setScalar(hw / 12); m.position.set(hx - sx, hy + 1.5 * hw / 12, hz - sz); m.rotation.y = -dir + s; m.translateZ(.1); m.userData.own = s === 0; G.add(m); } }
  if (K.p.length) mesh(K.geo(), mat.prop, true); if (roofs.p.length) mesh(roofs.geo(), mat.roofm, true);
  if (folk.length) { const m = new THREE.InstancedMesh(manGeo, mat.prop, folk.length), c = new THREE.Color(); folk.forEach(([x, y, z, a, s, k], i) => { m.setMatrixAt(i, m4.compose(v1.set(x, y, z), q1.setFromAxisAngle(v2.set(0, 1, 0), a), new THREE.Vector3(s, s, s))); m.setColorAt(i, c.set(COAT[k])); }); m.castShadow = true; m.computeBoundingSphere(); G.add(m); }
  G.position.set(sx, 0, sz); scene.add(G); S.dir = dir; S.lamps = lampAt; S.out = sgn; S.y = Y0; return S;
}
function person() { const k = new Kit(); k.box(0, .42, .09, .15, .84, .14, '#6b6f78'); k.box(0, .42, -.09, .15, .84, .14, '#6b6f78'); k.box(0, 1.13, 0, .24, .62, .42, '#ffffff'); for (const z of [-.27, .27]) k.box(.02, 1.08, z, .12, .6, .1, '#f0f0f0'); k.add(new THREE.SphereGeometry(.125, 8, 6), '#8a5a3c', new THREE.Matrix4().makeTranslation(0, 1.6, 0)); k.add(new THREE.SphereGeometry(.135, 8, 5, 0, 6.3, 0, 1.6), '#241a14', new THREE.Matrix4().makeTranslation(-.015, 1.63, 0)); const g = k.geo(); g.keep = true; return g; }
function around() {
  const x = floor(MX(focus.x) * 16384), y = floor(MY(focus.z) * 16384);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) vecTile(x + i, y + j);
  for (const [k, T] of vec) { const far = max(abs(T.x - x), abs(T.y - y)); if (far > 2) { if (T.group) freeGroup(T.group); vec.delete(k); } else if (!solid(X((T.x + .5) / 16384), Z((T.y + .5) / 16384))) continue; else if (T.ready && !T.yardDone) { yards(T); return; } else if (T.ready && !T.townDone) { town(T); return; } }
  for (const t of tiles.values()) if (t.redo) { t.redo = false; const g = shape(t); t.mesh.geometry.dispose(); t.mesh.geometry = g; return; }
  const lon = lonOf(MX(focus.x)), lat = latOf(MY(focus.z));
  for (const s of near10) { const a = spot(s); if (!a) continue; const d = hypot((a.lon - lon) * 111320 * cos(lat * R), (a.lat - lat) * 110574), S = stations.get(s); if (d < 1600 && !S) { if (s !== mode?.station && [...stations.values()].some(o => o.plats.length && hypot(o.sx - X(mX(a.lon)), o.sz - Z(mY(a.lat))) < 320)) continue; /* an old code for the same place */ const t = vec.get(floor(mX(a.lon) * 16384) + '/' + floor(mY(a.lat) * 16384)); if (t?.townDone) { const S = buildStation(s); if (mode?.station === s) aimAt(S); return; } } else if (S && d > 2600) { freeGroup(S.G); stations.delete(s); } }
}
let near10 = [];
/** Look at the platforms themselves, along their length. */
function aimAt(S) {
  if (!S.plats.length) return; const p = S.plats[S.plats.length >> 1], c = p.c; let a = p.a; const d = mode.station.dirNow || 0; if (cos(a - d) < 0) a += PI;
  mode.goal = new THREE.Vector3(c[0], railY(c[0], c[1]) + 3.5, c[1]); mode.station.dirNow = a; const w = hypot(S.plats[0].c[0] - S.plats.at(-1).c[0], S.plats[0].c[1] - S.plats.at(-1).c[1]); if (!rig.touched) rig.td = min(190, 75 + w * .8) * (innerWidth < 760 ? 1.2 : 1);
}

// ------------------------------------------------------------ trains
const bodies = new Map(), HI = new THREE.Color('#ffb52e'), WHITE = new THREE.Color('#fff'), pa = {}, pb = {}; let labels = [], rakes = [];
function meshesFor(k) {
  let b = bodies.get(k); if (b) return b; const m = model(k), mk = (g, ma, n = 90) => { const q = new THREE.InstancedMesh(g, ma, n); q.frustumCulled = false; q.castShadow = q.receiveShadow = true; q.count = 0; scene.add(q); return q; };
  b = { len: m.len, body: mk(m.body, new THREE.MeshStandardMaterial({ map: m.paint, roughness: .36, metalness: .18, side: THREE.DoubleSide })), under: mk(m.under, mat.under), glass: mk(m.glass, mat.glass) }; b.body.setColorAt(0, WHITE); b.glass.castShadow = false; bodies.set(k, b); return b;
}
// ---- Meeting other trains. Everything runs on real rails: a second train uses a real track beside the
// first one, and on a single line it waits in a station loop, as it would in life.
const pc = {}, STEP = 8;
/** Place and heading on a path in local metres. */
function spotOn(P, d, out) { onPath(P, d + 3, pa); onPath(P, d - 3, pb); const x = X(pa.x), z = Z(pa.y), x2 = X(pb.x), z2 = Z(pb.y), l = hypot(x - x2, z - z2) || 1; out.x = (x + x2) / 2; out.z = (z + z2) / 2; out.hx = (x - x2) / l; out.hz = (z - z2) / l; return out; }
/** Sideways distance of the real track nearest to `want` metres beside a point and running the same way. */
function beside(q, want, tol) {
  const px = q.x - q.hz * want, pz = q.z + q.hx * want; let best = null, bd = tol;
  for (let i = floor((px - tol) / GR) - 1; i <= floor((px + tol) / GR) + 1; i++) for (let j = floor((pz - tol) / GR) - 1; j <= floor((pz + tol) / GR) + 1; j++) for (const s of seg.get(gk(i, j)) || []) {
    const dx = s[2] - s[0], dz = s[3] - s[1], c = dx * q.hx + dz * q.hz, l = hypot(dx, dz); if (l < .01 || abs(c) / l < .955) continue; const t = ((q.x - s[0]) * q.hx + (q.z - s[1]) * q.hz) / c; if (t < -.06 || t > 1.06) continue;
    const u = -(s[0] + dx * t - q.x) * q.hz + (s[1] + dz * t - q.z) * q.hx, d = abs(u - want); if (d < bd) { bd = d; best = u; }
  }
  return best;
}
/** Follow a side track both ways from distance d: how far beside the path it runs, until it joins it again. */
function laneAt(P, d, want) {
  const L = { P, d, o: new Map([[0, want]]), a: 0, b: 0 };
  for (const dir of [1, -1]) {
    let o = want, slope = 0, miss = 0, k = 1; for (; k < 190; k++) {
      const at = d + dir * k * STEP; if (at < P.d[1] - 300 || at > P.len - 300) break; spotOn(P, at, pc); const u = beside(pc, o + slope, 1.1);
      if (u === null) { if (++miss > 3) break; o += slope; } else { miss = 0; slope = slope * .5 + max(-.6, min(.6, u - o)) * .5; o = u; } L.o.set(dir * k, o); if (abs(o) < .3) break;
    }
    if (abs(o) >= .3) { k -= miss; for (let q = 1; q <= 9; q++) { const f = 1 - q / 9; L.o.set(dir * (k + q - 1), o * f * f * (3 - 2 * f)); } k += 9; } if (dir > 0) L.b = k; else L.a = -k;
  }
  return L;
}
const sideOf = (L, d) => { if (!L) return 0; const q = (d - L.d) / STEP; if (q <= L.a || q >= L.b) return 0; const i = floor(q), a = L.o.get(i) ?? 0, b = L.o.get(i + 1) ?? 0; const o = a + (b - a) * (q - i); if (L.from === undefined) return o; const f = max(0, min(1, (d - L.from) / (abs(o) * 11 + 50))); return o * f * f * (3 - 2 * f); };
function seat(P, d, L, mix, out) { spotOn(P, d, out); if (L) { const o = sideOf(L, d) * mix; out.x -= out.hz * o; out.z += out.hx * o; } return out; }
/** Where a point lies along a path, and how far off it. */
function project(P, x, z) { const mx = MX(x), my = MY(z); let b = 0, bd = 1e9; const n = P.x.length; for (let i = 0; i < n; i++) { const q = (P.x[i] - mx) ** 2 + (P.y[i] - my) ** 2; if (q < bd) { bd = q; b = i; } } let u = 1e9, d = P.d[b]; for (const i of [b - 1, b]) { if (i < 0 || i > n - 2) continue; const dx = P.x[i + 1] - P.x[i], dy = P.y[i + 1] - P.y[i], t = max(0, min(1, ((mx - P.x[i]) * dx + (my - P.y[i]) * dy) / (dx * dx + dy * dy || 1))), e = hypot(P.x[i] + dx * t - mx, P.y[i] + dy * t - my) * O.k; if (e < u) { u = e; d = P.d[i] + (P.d[i + 1] - P.d[i]) * t; } } return [d, u]; }
const CLEAR = 3;                                             // metres between the middles of two tracks
/** Is the stretch a..b of a path (on lane L) clear of another path? */
function clearOf(P, a, b, L, Q) { const n = max(3, ceil((b - a) / 45)), q = {}; for (let i = 0; i <= n; i++) { seat(P, a + (b - a) * i / n, L, 1, q); if (project(Q, q.x, q.z)[1] < CLEAR) return false; } return true; }
/** A real track beside the path that keeps a..b clear of the other train's path. false: its own line will do. */
function freeLane(P, a, b, at, Q) {
  if (clearOf(P, a, b, null, Q)) return false; const c = spotOn(P, at, {}), tried = [];
  for (let w = 3; w <= 34; w++) for (const sg of [-1, 1]) { const u = beside(c, w * sg, .55); if (u === null || abs(u) < 2.6 || tried.some(t => abs(t - u) < 1)) continue; tried.push(u); const L = laneAt(P, at, u); if (clearOf(P, a, b, L, Q)) return L; }
  return null;
}
const ready = () => { const x = floor(MX(focus.x) * 16384), y = floor(MY(focus.z) * 16384); let n = 0; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (vec.get((x + i) + '/' + (y + j))?.yardDone) n++; return n > 7; };
/** Decide, well before they meet, how train r gets past the train being followed. */
function meet(r, P, K, s) {
  const F = front(r) - (r.lag || 0), a = seat(P, F, null, 0, {}), z = seat(P, F - K.len, null, 0, {}), [da, ua] = project(s.P, a.x, a.z), [dz] = project(s.P, z.x, z.z), same = dz < da, lo = min(da, dz), hi = max(da, dz), v1 = mode.run.kmh / 3.6, v2 = r.moving ? r.kmh / 3.6 : 0, m = r.meet;
  if (s.F - s.K.len > hi + 25) { if (m && m.how !== 'own' && !(same && v2 > v1)) { r.meet = { how: 'own', done: true }; r.wait = null; return; } if (!same) return; }
  if (m?.done) return;
  if (same && hi < s.F) { // coming up from behind on the same line: stay behind
    r.meet = { how: ua < CLEAR && !clearOf(P, F, F + 60, null, s.P) ? 'follow' : 'own' }; return;
  }
  if (lo > s.F + 4200) return; const gap = max(0, lo - s.F), close = same ? v1 - v2 : v1 + v2; if (close < .5 && gap > 30) { if (!m) r.meet = { how: 'own' }; return; }
  const t = gap / max(.5, close); if (same && t > 900) { if (!m) r.meet = { how: 'own' }; return; }
  const Fm = F + v2 * t, over = max(0, hi - s.F + s.K.len - gap) / max(.5, close) * v2 + 30;
  if (m?.how === 'own' && r.shown && gap < 500) return;      // already beside each other: the last check below keeps them apart
  if (m?.how === 'wait' || m?.how === 'side' && clearOf(P, Fm - K.len, Fm + min(over, 500), r.lane, s.P)) return;
  if (m?.how === 'hide' && gap < 1500) return;
  const L = freeLane(P, Fm - K.len - 20, Fm + over, Fm - K.len / 2, s.P); if (L === false) { r.meet = { how: 'own' }; r.lane = null; return; }
  if (L) { r.meet = { how: 'side' }; if (r.shown) L.from = F + 15; r.lane = L; return; }
  if (!ready()) { if (!m) r.meet = { how: 'look' }; return; }
  // Single line: find the loop nearest to the meeting place where the whole train fits.
  const back = r.shown ? F : max(F - 1600, P.d[1] + K.len); for (let q = Fm; q >= back; q -= 70) { const W = freeLane(P, q - K.len - 12, q + 12, q - K.len / 2, s.P); if (W === null) continue; const e = seat(P, q, null, 0, {}); if (W && r.shown) W.from = F + 15; r.lane = W || null; r.wait = { x: MX(e.x), y: MY(e.z), F: q, P }; r.meet = { how: 'wait' }; if (q < F) r.lag = (r.lag || 0) + F - q; return; }
  r.meet = { how: 'hide' };
}
/** Rails under the wheels: where a train's line crosses over between mapped tracks, lay the missing piece. */
let laid = 0;
function underlay(k) {
  const { P, F, K, L } = k, a = max(P.d[0], F - K.len - 150), b = min(P.last ? P.s1 + K.len * .5 + 30 : P.len, F + 420), run = [], q = {}; const put = () => {
    if (run.length > 1) { const e = net.edges[(geom(k.r.t.hops[k.r.hop]).path || [0])[0] >> 1] || {}, N = { x: [], z: [], d: [], span: [], e: { elec: 0, narrow: e.narrow }, yard: true, id: 'u' + laid++ }; run.forEach((p, i) => { N.x.push(p[0]); N.z.push(p[1]); N.d.push(i ? N.d[i - 1] + hypot(p[0] - N.x[i - 1], p[1] - N.z[i - 1]) : 0); N.span.push(0); }); N.cx = N.x[N.x.length >> 1]; N.cz = N.z[N.z.length >> 1]; pieces.set(N.id, N); for (let i = 0; i < N.x.length - 1; i++) addSeg(N.x[i], N.z[i], N.x[i + 1], N.z[i + 1], 0); }
    run.length = 0; };
  let was = null; for (let d = a; d <= b; d += 6) { seat(P, d, L, 1, q); const bare = !nearest(q.x, q.z, .55); if (bare) { if (!run.length && was) run.push(was); run.push([q.x, q.z]); } else if (run.length) { run.push([q.x, q.z]); put(); } was = [q.x, q.z]; if (run.length > 60) { put(); run.push([q.x, q.z]); } } put();
}
const ll = [0, 0]; let planAt = 0, tms = 0, twall = 0, trate = 1, gen = 0;
function trains(ms) {
  for (const b of bodies.values()) b.n = 0; labels = []; rakes = []; state.crossing = null; const runs = [], sel = mode.run, dts = max(0, min(20, (ms - tms) / 1000)); 
  const wall = performance.now(); if (clock.rate !== trate || abs(ms - tms - (wall - twall) * trate) > 5000) gen++; tms = ms; twall = wall; trate = clock.rate;
  const plan = wall - planAt > 400; if (plan) planAt = wall;
  for (const r of active(ms).values()) { if (r !== sel && r.near3 > wall && r.nearAt === mode && r.nearGen === gen) continue; if (!place(r, ms)) continue; if (r !== sel) { { along(r.t, r.hop, r.s, ll); const dx = abs(X(mX(ll[0])) - focus.x), dz = abs(Z(mY(ll[1])) - focus.z); const w = max(dx, dz); if (w > 9000) { r.nearAt = mode; r.nearGen = gen; r.near3 = wall + min(60000, w / 9000 * 5000) / clock.rate * (.7 + .3 * Math.random()); r.shown = false; r.meet = r.wait = r.lane = null; r.lag = 0; continue; } } } runs.push(r); }
  if (sel && !runs.includes(sel)) if (place(sel, ms)) runs.push(sel); runs.sort((a, b) => (b === sel) - (a === sel) || b.moving - a.moving);
  for (const r of runs) {
    const P = pathOf(r), K = rake(r), nom = front(r), s0 = r === sel ? null : rakes[0]?.r === sel ? rakes[0] : null; let F = nom;
    if (r === sel) { r.lag = 0; r.lane = r.wait = r.meet = null; } else {
      if (r.metBy !== mode) { r.metBy = mode; r.meet = r.wait = r.lane = null; r.lag = 0; r.shown = false; }
      if (r.lane && r.lane.P !== P) { const q = r.laneXY; r.lane0 = r.lane; r.lane = null; if (q) { const [d] = project(P, q[0], q[1]); spotOn(P, d, pc); const u = beside(pc, -(q[0] - pc.x) * pc.hz + (q[1] - pc.z) * pc.hx, 1.5); if (u !== null && abs(u) > 1) { const from = r.lane0?.from, N = laneAt(P, d, u); if (from !== undefined && r.drew) N.from = front(r) - (r.lag || 0) - (r.drew.F - from); r.lane = N; } } }
      if (r.wait && r.wait.P !== P) { r.wait.F = project(P, X(r.wait.x), Z(r.wait.y))[0]; r.wait.P = P; }
      F = nom - (r.lag || 0); spotOn(P, max(P.d[1], F - K.len / 2), pc); const far = hypot(pc.x - focus.x, pc.z - focus.z); if (far > 4200) { r.shown = false; continue; }
      if (s0 && (plan || !r.meet)) meet(r, P, K, s0);
      // Stop at the loop, or behind the train in front; make up the time afterwards.
      const how = r.meet?.how, stopAt = r.wait ? r.wait.F : how === 'follow' ? F + 1e6 : null; let cap = stopAt;
      if (how === 'follow') { const q = seat(P, F, null, 0, {}), [d] = project(s0.P, q.x, q.z); cap = F + s0.F - s0.K.len - 90 - d; }
      const v = r.moving ? r.kmh / 3.6 : 0, was = nom - (r.lag || 0);
      if (cap !== null && was > cap - 1) r.lag = nom - (r.shown && r.drew?.P === P ? max(cap, min(was, r.drew.F)) : cap); else if (cap !== null) r.lag = (r.lag || 0) + max(0, v - sqrt(max(0, 1.2 * (cap - was)))) * dts;
      else if (r.lag > 0) r.lag = max(0, r.lag - 14 * dts);
      F = nom - (r.lag || 0); if (how === 'look' || how === 'hide') { r.shown = false; continue; } if (far > (low ? 1700 : 2600)) { r.shown = false; continue; }
      if (r.lane && abs(F - K.len / 2 - r.lane.d) > 700 && !r.wait) { const at = F - K.len / 2, u = sideOf(r.lane, at); const from = r.lane.from; r.lane = abs(u) > 1 ? laneAt(P, at, u) : null; if (r.lane && from !== undefined) r.lane.from = from; }
    }
    r.mix = r.lane ? 1 : 0; let mid = seat(P, F - K.len / 2, r.lane, r.mix, {}), car = L => K.cars.map(c => { const q = seat(P, F - c.at - c.len / 2, L, L === r.lane ? r.mix : 1, {}); return [q.x, q.z]; });
    // Last check against every train already placed: never draw one through another.
    if (r !== sel) {
      const near = rakes.filter(q => hypot(q.mid[0] - mid.x, q.mid[1] - mid.z) < (q.K.len + K.len) / 2 + 30), hits = L => { const c = car(L); return near.some(q => c.some(p => q.pts.some((a, i) => { const b = q.pts[i + 1]; if (!b) return false; const dx = b[0] - a[0], dz = b[1] - a[1], t = max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))); return hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1]) < (r.shown ? 1.9 : 2.8); }))); };
      if (near.length && r.shown && r.drew?.P === P && r.drew.F < F && hits(r.lane)) { F = r.drew.F; r.lag = nom - F; mid = seat(P, F - K.len / 2, r.lane, r.mix, {}); }   // the line ahead is taken: stand until it is clear
      if (near.length && hits(r.lane)) { let L = null; if (!(r.stuck > wall)) { const c = spotOn(P, F - K.len / 2, {}), tried = []; for (let w = 3; w <= 60 && !L; w++) for (const sg of [-1, 1]) { const u = beside(c, w * sg, .55); if (u === null || abs(u) < 2.6 || tried.some(t => abs(t - u) < 1)) continue; tried.push(u); const N = laneAt(P, F - K.len / 2, u); if (!hits(N)) { L = N; break; } } } if (!L) { if (!(r.stuck > wall)) r.stuck = wall + 1500; r.shown = false; continue; } r.lane = L; r.mix = 1; }
      if (r.wait && r.meet?.how === 'wait' && r.wait.F - F < 40) state.crossing = { r, m: hypot(mid.x - focus.x, mid.z - focus.z) };
    }
    const L = r.lane, mix = r.mix, pts = [], me = { r, pts, F, P, K, L, mid: [mid.x, mid.z] }; rakes.push(me); r.shown = true; r.drew = { P, F }; r.laneXY = [mid.x, mid.z]; if ((plan || r.railed !== L) && (r === sel || hypot(mid.x - focus.x, mid.z - focus.z) < 2700) && ready()) { r.railed = L; underlay(me); }
    const still = r.lag > 0 && r.wait;
    for (const c of K.cars) {
      const b = meshesFor(c.m); if (b.n >= 90) continue; const half = c.len / 2, w = min(BOGIE, c.len * .315), at = F - c.at - half; onPath(P, at + w, pa); onPath(P, at - w, pb); let ax = X(pa.x), az = Z(pa.y), bx = X(pb.x), bz = Z(pb.y);
      if (L) { const l = hypot(ax - bx, az - bz) || 1, nx = -(az - bz) / l, nz = (ax - bx) / l, o1 = sideOf(L, at + w) * mix, o2 = sideOf(L, at - w) * mix; ax += nx * o1; az += nz * o1; bx += nx * o2; bz += nz * o2; }
      const ay = railY(ax, az), by = railY(bx, bz), run = hypot(ax - bx, az - bz) || 1, x = (ax + bx) / 2, y = (ay + by) / 2, z = (az + bz) / 2; let head = -atan2(az - bz, ax - bx), tilt = atan2(ay - by, run); if (c.flip) { head += PI; tilt = -tilt; }
      const sway = r.moving && !still ? sin(ms / 420 + c.at) * .0035 * min(1, r.kmh / 80) : 0; e1.set(sway, head, tilt); m4.compose(v1.set(x, y, z), q1.setFromEuler(e1), one); const n = b.n++; b.body.setMatrixAt(n, m4); b.under.setMatrixAt(n, m4); b.glass.setMatrixAt(n, m4);
      const mine = r === sel && state.coach && c.label === state.coach; b.body.setColorAt(n, mine ? HI : WHITE); pts.push([x, z]); if (r === sel) { c.pos = [x, y, z, head]; if (c.label) labels.push({ x, y: y + 5.1, z, text: c.label, on: mine }); }
    }
  }
  for (const b of bodies.values()) for (const m of [b.body, b.under, b.glass]) { m.count = b.n; m.visible = b.n > 0; if (b.n) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } }
}

// ------------------------------------------------------------ light
const SKY = { v: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position.z=gl_Position.w*.99999;}',
  f: `varying vec3 d;uniform vec3 top,low,sun,glow;uniform float night,t,cover;float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
  void main(){vec3 v=normalize(d);float y=max(v.y,0.);vec3 c=mix(low,top,pow(y,.45));float s=max(dot(v,sun),0.);c+=glow*(pow(s,900.)*6.+pow(s,24.)*.22+pow(s,5.)*.1);
  if(v.y>.015){vec2 p=v.xz/(v.y+.12)*1.5+t;float q=n(p)*.5+n(p*2.1)*.27+n(p*4.3)*.15+n(p*9.)*.08;float k=smoothstep(.62-.5*cover,.86-.42*cover,q)*smoothstep(.015,.2,v.y);c=mix(c,mix(vec3(1.),low,.25)*(1.-night*.88)*mix(.9,1.,s)*(1.-.42*max(0.,cover-.45)),k*(.75+.25*cover));}
  if(night>.5&&v.y>0.){vec2 g=floor(v.xz/(v.y+.4)*260.);float st=step(.9965,h(g));c+=st*h(g+3.)*.8*(night-.4);}gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  }` };
export function sunAt(ms, lat, lon) { const d = ms / DAY - 10957.5, g = (357.529 + .98560028 * d) * R, q = 280.459 + .98564736 * d, L = (q + 1.915 * sin(g) + .02 * sin(2 * g)) * R, ob = 23.439 * R, ra = atan2(cos(ob) * sin(L), cos(L)), dec = Math.asin(sin(ob) * sin(L)), H = ((18.697374558 + 24.06570982441908 * d) * 15 + lon) * R - ra, alt = Math.asin(sin(lat * R) * sin(dec) + cos(lat * R) * cos(dec) * cos(H)), az = atan2(-sin(H), Math.tan(dec) * cos(lat * R) - sin(lat * R) * cos(H)); return [alt, az]; }
/** Rain: streaks in a box that travels with the camera, slanted by the train's own speed. */
let drops = null; const DROPS = 1400;
function rain(dt) {
  const w = state.weather, on = w?.rain > 0; if (!on) { if (drops) drops.visible = false; return; }
  if (!drops) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DROPS * 6), 3)); drops = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#c8d6e2', transparent: true, opacity: .38, depthWrite: false, fog: false })); drops.frustumCulled = false; drops.at = Float32Array.from({ length: DROPS * 3 }, (_, i) => Math.random() * (i % 3 === 1 ? 26 : 44)); scene.add(drops); }
  const n = min(DROPS, round(350 + w.rain * 220)), p = drops.geometry.attributes.position.array, a = drops.at, c = cam.position, wrap = (v, m) => ((v % m) + m) % m, vx = (c.x - (drops.cx ?? c.x)) / max(dt, .008), vz = (c.z - (drops.cz ?? c.z)) / max(dt, .008), fx = abs(vx) > 90 ? 0 : vx, fz = abs(vz) > 90 ? 0 : vz; drops.cx = c.x; drops.cz = c.z;
  for (let i = 0; i < n; i++) { a[i * 3 + 1] -= dt * (15 + i % 5); const x = c.x - 22 + wrap(a[i * 3] - c.x, 44), y = c.y - 11 + wrap(a[i * 3 + 1] - c.y, 26), z = c.z - 22 + wrap(a[i * 3 + 2] - c.z, 44), k = i * 6; p[k] = x; p[k + 1] = y; p[k + 2] = z; p[k + 3] = x + fx * .03; p[k + 4] = y + .55; p[k + 5] = z + fz * .03; }
  drops.geometry.setDrawRange(0, n * 2); drops.geometry.attributes.position.needsUpdate = true; drops.visible = CAMS[state.cam]?.fixed !== 'window';
}
/** The present view as a canvas, without panels. */
export function photo(w = cv.width, h = cv.height) {
  const f = cam.fov; gl.setPixelRatio(1); gl.setSize(w, h, false); cam.clearViewOffset(); cam.aspect = w / h; if (w < h && innerWidth >= innerHeight && f > 20) cam.fov = min(75, f * 1.2); cam.updateProjectionMatrix(); gl.render(scene, cam);
  const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(cv, 0, 0); cam.fov = f; size(); gl.render(scene, cam); return c;
}
export const here = () => focus && O ? [lonOf(MX(focus.x)), latOf(MY(focus.z))] : null;
function dusk(on) {
  if (on === isNight) return; isNight = on; pools = pools.filter(p => p.parent?.parent); for (const p of pools) p.visible = on; for (const m of signs) m.emissiveIntensity = on ? .55 : 0; mat.wall.emissiveIntensity = on ? .9 : 0;
}
let envAt = 0, envKey = '', pmrem, envScene;
// Fixed light: day, and the hours a film is made for. The low sun stands ahead and to one side, so it rims the train.
const EXPOSE = { gold: 1.2, blue: 1.35, night: 1.5 };
// Film palettes: sky top, horizon, glow, sunlight, its strength, sky fill, ground fill, fill strength.
const TONE = { gold: ['#3f68a8', '#ff9d52', [1.15, .62, .26], '#ff9a45', 3.4, '#e8b9a2', '#6b5038', .95], blue: ['#1f3673', '#e0764f', [.95, .42, .3], '#ff8a5c', .9, '#8d9ad6', '#4a4358', 1.15] };
const LIGHT = { day: () => [.86, 2.35], gold: () => [.045, sunSide(.75)], blue: () => [-.092, sunSide(.6)], night: () => [-.5, 0] };
let sunSeat = null; const sunSide = off => { if (!sunSeat || sunSeat.m !== mode?.run) { const s = rakes[0]; if (!s) return 4.6; const h = onTrain(s.F, 0, 0, sunV); sunSeat = { m: mode?.run, h: h + PI / 2 }; } return sunSeat.h + off; }, sunV = new THREE.Vector3();
function light(ms) {
  const [alt, az] = LIGHT[state.light] ? LIGHT[state.light]() : sunAt(ms, latOf(MY(focus.z)), lonOf(MX(focus.x))), a = max(alt, .06), day = max(0, min(1, (alt + .08) / .3)), night = 1 - max(0, min(1, (alt + .14) / .16)), U = sky.material.uniforms, mixc = (x, y, t) => new THREE.Color(x).lerp(new THREE.Color(y), t);
  U.sun.value.set(sin(az) * cos(alt), sin(alt), -cos(az) * cos(alt)); U.night.value = night; U.t.value = ms / 9e5 % 100; U.top.value.copy(night > 0 ? mixc('#26416e', '#060a16', night) : mixc('#2d4f86', '#2f6fc0', day)); U.low.value.copy(night > 0 ? mixc('#e79a63', '#141c2e', night) : mixc('#f0ab72', '#c9dcea', day)); U.glow.value.set(1, .82 * (.55 + .45 * day), .55 * (.4 + .6 * day)).multiplyScalar(1 - night);
  sun.position.set(sin(az) * cos(a), sin(a), -cos(az) * cos(a)).multiplyScalar(400).add(focus); sun.target.position.copy(focus); sun.color.copy(night > .5 ? new THREE.Color('#9db4e0') : mixc('#ffb070', '#fff4e0', day)); sun.intensity = night > .5 ? 1.15 : .5 + 2.9 * day; dusk(night > .3);
  gl.toneMappingExposure += ((EXPOSE[state.light] || 1.08) - gl.toneMappingExposure) * .2;
  const wx = LIGHT[state.light] && state.light !== 'day' ? null : state.weather, dull = wx ? max(0, wx.cloud - .45) * 1.5 + (wx.rain ? .15 : 0) : 0; U.cover.value += ((wx ? max(.05, wx.cloud) : .24) - U.cover.value) * .05;
  if (dull > 0) { const grey = new THREE.Color('#8b96a1').multiplyScalar(1 - night * .85); U.top.value.lerp(grey, min(.75, dull)); U.low.value.lerp(grey.clone().multiplyScalar(1.25), min(.6, dull)); U.glow.value.multiplyScalar(max(0, 1 - dull)); sun.intensity *= max(.25, 1 - dull * .85); }
  const s0 = rakes[0]; if (isNight && s0) { onPath(s0.P, s0.F + 1, pa); onPath(s0.P, s0.F + 90, pb); const x = X(pa.x), z = Z(pa.y), x2 = X(pb.x), z2 = Z(pb.y); head.position.set(x, railY(x, z) + 3.6, z); head.target.position.set(x2, railY(x2, z2), z2); head.intensity = 900; } else head.intensity = 0;
  hemi.intensity = .28 + .75 * day + .55 * night; hemi.color.copy(mixc('#8fa3c9', '#dcebfa', day)); hemi.groundColor.copy(mixc('#2b2f3a', '#8a8068', day)); scene.fog.color.copy(U.low.value); scene.fog.density = .000055 + .00003 * (1 - day) + (wx?.fog ? 1.6 / max(250, wx.fog) : wx?.rain ? min(.0011, .00035 + wx.rain * .0001) : 0); mat.glass.emissiveIntensity = night > .2 || alt < .05 ? 1.1 : 0; mat.lamp.color.set('#fff3cf'); scene.environmentIntensity = .3 + .5 * day + .35 * night;
  const tn = TONE[state.light]; if (tn) { U.top.value.set(tn[0]); U.low.value.set(tn[1]); U.glow.value.set(...tn[2]); U.night.value = 0; sun.color.set(tn[3]); sun.intensity = tn[4]; hemi.color.set(tn[5]); hemi.groundColor.set(tn[6]); hemi.intensity = tn[7]; scene.fog.color.copy(U.low.value); }
  const k = state.light + round(alt * 12); if (k !== envKey && performance.now() - envAt > 1500) { envKey = k; envAt = performance.now(); const old = scene.environment; scene.environment = pmrem.fromScene(envScene, 0, .1, 100).texture; old?.dispose(); }
}

// ------------------------------------------------------------ camera
// yaw 0 looks along the train; every preset can be turned, tilted and zoomed by hand.
export const CAMS = { chase: { yaw: .32, pitch: .2, dist: 46, at: .06, up: 3 }, side: { yaw: 1.45, pitch: .09, dist: 58, at: .3, up: 2.6 }, cab: { fixed: 'cab' }, window: { fixed: 'window' }, trackside: { fixed: 'side' }, drone: { yaw: 2.6, pitch: .42, dist: 210, at: .4, up: 0, spin: .05 },
  // Moving shots. Each point is [metres ahead of the engine, metres to the side, metres above the rail]; L = train length. eye from, eye to, aim from, aim to, lens from, lens to, seconds.
  lead: { fixed: 'move', p: L => [[42, 6, 3.4], [24, 3.6, 2.5], [-4, 0, 2.6], [-1, 0, 2.7], 38, 34, 9] },
  crane: { fixed: 'move', p: L => [[34, 11, 1.8], [2, 34, 40], [-6, 0, 2.6], [-L * .32, 0, 0], 48, 52, 10] },
  heli: { fixed: 'move', p: L => [[95, 46, 26], [-L * .8, 40, 24], [-10, 0, 2], [-L * .62, 0, 2], 42, 46, 13] },
  top: { fixed: 'move', p: L => [[-46, 0, 62], [-L * .3, 0, 150], [-34, 0, 0], [-L * .3 + 14, 0, 0], 46, 50, 11] },
  wheels: { fixed: 'move', p: L => [[-62, 2.75, 1.05], [-34, 2.75, .95], [-20, 1.5, 1.2], [4, 1.5, 1.3], 60, 54, 9] },
  roof: { fixed: 'move', p: L => [[-L * .55, .9, 4.95], [-L * .3, .9, 4.95], [0, 0, 3.6], [30, 0, 3.6], 58, 54, 10] },
  tele: { fixed: 'move', p: L => [[330, .8, 5.1], [250, .8, 4.2], [-24, 0, 2.4], [-14, 0, 2.6], 4.8, 4.2, 11] },
  wide: { fixed: 'move', p: L => [[-L * .75, 190, 58], [-L * .2, 170, 44], [-L * .5, 0, 3], [-L * .35, 0, 3], 36, 32, 12] },
  tail: { fixed: 'move', p: L => [[-L - 12, 2.8, 3.4], [-L - 46, 5, 9], [-L + 12, 0, 2.6], [-L + 30, 0, 2.6], 46, 42, 10] } };
const rig = { yaw: .32, pitch: .2, dist: 46, ty: .32, tp: .2, td: 46, head: 0, look: [0, 0], post: null, hot: true }, eye = new THREE.Vector3(), aim = new THREE.Vector3(), eyeS = new THREE.Vector3(), aimS = new THREE.Vector3(); let snap = true;
export function setCam(k) { state.cam = k; const c = CAMS[k]; rig.look = [0, 0]; rig.post = null; rig.t0 = performance.now(); if (!c.fixed) { rig.ty = c.yaw; rig.tp = c.pitch; rig.td = c.dist * (innerWidth < 760 ? 1.25 : 1); if (rig.wasFixed) { rig.yaw = rig.ty; rig.pitch = rig.tp; rig.dist = rig.td * 1.4; } } if (c.fixed || rig.wasFixed) snap = true; rig.wasFixed = !!c.fixed; }
function onTrain(d, o, h, out) { const s = rakes[0]; if (!s) return false; onPath(s.P, d, pa); onPath(s.P, d - 6, pb); const x = X(pa.x), z = Z(pa.y), x2 = X(pb.x), z2 = Z(pb.y), l = hypot(x - x2, z - z2) || 1, nx = -(z - z2) / l, nz = (x - x2) / l; out.set(x + nx * o, railY(x, z) + h, z + nz * o); return atan2(z - z2, x - x2); }
function camera(dt) {
  const ease = (r) => 1 - exp(-dt * r); rig.yaw += (rig.ty - rig.yaw) * ease(5); rig.pitch += (rig.tp - rig.pitch) * ease(5); rig.dist += (rig.td - rig.dist) * ease(4);
  const orbit = (h, up) => { const y = h + PI + rig.yaw, c = cos(rig.pitch) * rig.dist; eye.set(aim.x + cos(y) * c, aim.y + sin(rig.pitch) * rig.dist + up * .4, aim.z + sin(y) * c); };
  let fov = 48, hard = false;
  if (mode.run) {
    const s = rakes[0], c = CAMS[state.cam]; if (!s || s.r !== mode.run) return; const F = s.F;
    const turn = h => { if (snap) rig.head = h; rig.head += ((h - rig.head) % (2 * PI) + 3 * PI) % (2 * PI) * 0 + atan2(sin(h - rig.head), cos(h - rig.head)) * ease(2.2); return rig.head; };
    if (c.fixed === 'cab') { const h = onTrain(F + .35, -.35, 2.95, eye); const l = h + rig.look[0]; aim.set(eye.x + cos(l) * 40, eye.y + (rig.look[1] - .035) * 40, eye.z + sin(l) * 40); fov = 62; hard = true; }
    else if (c.fixed === 'window') { const car = s.K.cars.find(q => state.coach && q.label === state.coach) || s.K.cars[min(s.K.cars.length - 1, 4)], h = onTrain(F - car.at - car.len * .38, 1.72, 2.55, eye), l = h + PI / 2 - .45 + rig.look[0]; aim.set(eye.x + cos(l) * 40, eye.y + (rig.look[1] - .03) * 40, eye.z + sin(l) * 40); fov = 58; hard = true; }
    else if (c.fixed === 'move') {
      const [e0, e1, a0, a1, f0, f1, T] = c.p(s.K.len), q = min(1, (performance.now() - rig.t0) / 1000 / T), u = q * q * (3 - 2 * q), z = (rig.zoom || 1), set = (A, B, out, slow) => { const d = A[0] + (B[0] - A[0]) * u, o = A[1] + (B[1] - A[1]) * u; let h = onTrain(F + d, 0, A[2] + (B[2] - A[2]) * u, out); if (slow) h = turn(h); out.x -= sin(h) * o; out.z += cos(h) * o; };
      set(e0, e1, eye, abs(e0[1]) > 8); set(a0, a1, aim); fov = (f0 + (f1 - f0) * u) * z;
    }
    else if (c.fixed === 'side') {
      if (!rig.post || rig.post.d < F - s.K.len - 60 || rig.post.d > F + 900) { let d = min(F + 170 + mode.run.kmh * 1.6, s.P.len - 5); let side = 1; const p = new THREE.Vector3(); for (const [o, q] of [[8, 1], [-8, -1], [13, 1], [-13, -1], [19, 1], [-19, -1]]) { onTrain(d, o, 0, p); if (!nearest(p.x, p.z, 3)) { side = o; break; } side = o; } let bg = -1, bd = d; const near = []; for (const q of pieces.values()) if (q.masts && hypot(q.cx - p.x, q.cz - p.z) < 500) near.push(...q.masts); for (let q = 0; q < 54; q += 4) { const h = onTrain(d - q, side, 0, p); let m = 99; for (const [x, z] of near) { const f = (x - p.x) * cos(h) + (z - p.z) * sin(h); if (f < 3 && f > -90) m = min(m, hypot(x - p.x, z - p.z)); } if (m > bg) { bg = m; bd = d - q; } } d = bd; onTrain(d, side, 0, p); p.y = max(ground(p.x, p.z), p.y - 3) + 2.1; rig.post = { d, p }; snap = true; }
      eye.copy(rig.post.p); onTrain(max(F - s.K.len * .75, min(F - 6, rig.post.d + 6)), 0, 2.4, aim); const d = eye.distanceTo(aim); fov = max(16, min(58, 900 / d)) * (rig.zoom || 1);
    } else {
      const own = state.coach && s.K.cars.find(q => q.label === state.coach), to = own ? own.at + own.len / 2 : s.K.len * c.at; if (snap || rig.along === undefined) rig.along = to; rig.along += (to - rig.along) * ease(2.5); const h = onTrain(F - rig.along, 0, c.up, aim); if (c.spin && !rig.drag) { rig.ty += c.spin * dt; } orbit(turn(h), c.up);
    }
  } else if (mode.station) { const p = mode.station; if (mode.goal) mode.at.lerp(mode.goal, ease(2)); aim.copy(mode.at); if (!rig.drag && performance.now() - (rig.touch || 0) > 12000) rig.ty += dt * .012; orbit(p.dirNow || 0, 1); }
  if (!hard) { const g = ground(eye.x, eye.z) + 1.7; if (eye.y < g) eye.y = g; if (!mode.run || CAMS[state.cam].fixed !== 'side') for (const T of vec.values()) if (T.townDone && abs((T.x + .5) / 16384 - MX(eye.x)) < 1 / 16384 && abs((T.y + .5) / 16384 - MY(eye.z)) < 1 / 16384) for (const B of T.blds) if (B.top > eye.y - 1 && eye.x > B.bb[0] - 1 && eye.x < B.bb[2] + 1 && eye.z > B.bb[1] - 1 && eye.z < B.bb[3] + 1 && inside(B.rings[0], eye.x, eye.z)) eye.y = B.top + 2; }
  if (snap) { eyeS.copy(eye); aimS.copy(aim); snap = false; } else if (hard) { eyeS.copy(eye); aimS.lerp(aim, ease(9)); } else if (mode.run && CAMS[state.cam].fixed !== 'side') { eyeS.copy(eye); aimS.copy(aim); } else { eyeS.lerp(eye, ease(7)); aimS.lerp(aim, ease(7)); }
  cam.position.copy(eyeS); cam.up.set(0, 1, 0); cam.lookAt(aimS); const [vw, vh] = framed || [innerWidth, innerHeight]; fov = vw < vh ? min(75, fov * 1.25) : fov; if (abs(cam.fov - fov) > .05) { cam.fov += (fov - cam.fov) * (dt && CAMS[state.cam]?.fixed !== 'move' ? min(1, dt * 4) : 1); }
  const free = framed || document.body.classList.contains('wide'), shift = innerWidth > 760 && !free ? -190 : 0, down = innerWidth <= 760 && !free ? innerHeight * .12 : 0; cam.setViewOffset(vw, vh, shift, down, vw, vh); cam.updateProjectionMatrix();
}
function hands() {
  const P = new Map(); let pinch = 0, moved = 0;
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]); rig.drag = true; moved = 0; });
  cv.addEventListener('pointermove', e => {
    const p = P.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY; moved += abs(dx) + abs(dy); rig.touch = performance.now();
    if (P.size === 2) { const [a, b] = [...P.values()], d = hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoom(pinch / d); pinch = d; return; }
    if (mode?.run && ['cab', 'window'].includes(CAMS[state.cam].fixed)) { rig.look[0] = max(-2.6, min(2.6, rig.look[0] - dx * .003)); rig.look[1] = max(-.5, min(.6, rig.look[1] + dy * .003)); }
    else { rig.ty += dx * .006; rig.tp = max(-.02, min(1.45, rig.tp + dy * .005)); }
  });
  const up = e => { P.delete(e.pointerId); pinch = 0; rig.drag = P.size > 0; if (moved < 6 && e.type === 'pointerup') tap(e.clientX, e.clientY); }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', e => { e.preventDefault(); zoom(exp(e.deltaY * .0011)); }, { passive: false });
}
function zoom(f) { rig.touch = performance.now(); if (['side', 'move'].includes(CAMS[state.cam].fixed) && mode.run) { rig.zoom = max(.4, min(1.6, (rig.zoom || 1) * f)); return; } rig.td = max(9, min(mode.station ? 900 : 700, rig.td * f)); }
export const nudge = f => zoom(f);
function tap(x, y) { let best = null, bd = 60; for (const s of rakes) for (const p of s.pts) { v1.set(p[0], railY(p[0], p[1]) + 2, p[1]).project(cam); if (v1.z > 1) continue; const d = hypot((v1.x + 1) / 2 * innerWidth - x, (1 - v1.y) / 2 * innerHeight - y); if (d < bd) { bd = d; best = s.r; } } if (best && best !== mode.run) state.onpick?.(best); }

// ------------------------------------------------------------ floating coach names
let tagBox; const tags = [];
function drawTags() {
  const show = state.labels && mode.run && !CAMS[state.cam].fixed && rig.dist < 260 ? labels : state.coach ? labels.filter(l => l.on) : []; let n = 0;
  for (const l of show) { v1.set(l.x, l.y, l.z); const d = v1.distanceTo(cam.position); if (d > 330) continue; v1.project(cam); if (v1.z > 1 || abs(v1.x) > 1.05 || abs(v1.y) > 1.05) continue; let t = tags[n]; if (!t) { t = document.createElement('span'); tagBox.append(t); tags.push(t); } if (t.dataset.t !== l.text) { t.textContent = t.dataset.t = l.text; } t.className = l.on ? 'on' : ''; t.style.transform = `translate(${(v1.x + 1) / 2 * innerWidth}px,${(1 - v1.y) / 2 * innerHeight}px) translate(-50%,-100%) scale(${max(.7, min(1.15, 60 / d + .45))})`; t.hidden = false; n++; }
  for (; n < tags.length && !tags[n].hidden; n++) tags[n].hidden = true;
}

// ------------------------------------------------------------ life cycle
function boot() {
  cv = document.getElementById('world'); tagBox = document.getElementById('tags'); low = innerWidth < 760 || (navigator.deviceMemory || 8) < 4;
  gl = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance', logarithmicDepthBuffer: false }); gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFSoftShadowMap; gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.08;
  scene = new THREE.Scene(); scene.fog = new THREE.FogExp2('#c9dcea', .00006); cam = new THREE.PerspectiveCamera(48, 1, .35, 60000);
  sun = new THREE.DirectionalLight('#fff', 3); sun.castShadow = true; const s = sun.shadow; s.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048); s.camera.left = s.camera.bottom = -150; s.camera.right = s.camera.top = 150; s.camera.near = 50; s.camera.far = 900; s.bias = -.0004; s.normalBias = .08; hemi = new THREE.HemisphereLight('#dcebfa', '#8a8068', 1); head = new THREE.SpotLight('#fff1cf', 0, 420, .2, .7, 1.25); scene.add(sun, sun.target, hemi, head, head.target);
  const U = { top: { value: new THREE.Color() }, low: { value: new THREE.Color() }, glow: { value: new THREE.Vector3(1, 1, 1) }, sun: { value: new THREE.Vector3() }, night: { value: 0 }, t: { value: 0 }, cover: { value: .24 } }, sm = new THREE.ShaderMaterial({ vertexShader: SKY.v, fragmentShader: SKY.f, uniforms: U, side: THREE.BackSide, depthWrite: false }); sky = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), sm); sky.frustumCulled = false; sky.renderOrder = -5; scene.add(sky);
  envScene = new THREE.Scene(); envScene.add(new THREE.Mesh(sky.geometry, sm)); const floorM = new THREE.Mesh(new THREE.CircleGeometry(9, 24), new THREE.MeshBasicMaterial({ color: '#6f6a55' })); floorM.rotation.x = -PI / 2; floorM.position.y = -.5; envScene.add(floorM); pmrem = new THREE.PMREMGenerator(gl);
  materials(); treeKinds(); manGeo = person(); sleeperGeo = new THREE.BoxGeometry(.24, .2, 2.6); const k = new Kit(); k.box(0, 3.3, 0, .24, 8.6, .24, '#8d959b'); k.rod([0, 6.9, 0], [0, 6.95, 3.1], .035, '#6b7278'); k.rod([0, 5.2, 0], [0, 6.95, 2.9], .03, '#6b7278'); k.rod([0, 5.6, .4], [0, 5.74, 3.1], .028, '#6b7278'); for (const y of [5.2, 6.9]) k.cyl(0, y, .32, .09, .4, 'z', '#7a3b2a', 8); mastGeo = k.geo(); mastGeo.keep = true;
  hands(); addEventListener('resize', size); size(); if (!ends) indexNet();
}
let ratio = 1;
let framed = null;
/** Draw at a fixed picture size (for a film), or null for the window again. */
export function frameAs(wh) { framed = wh; size(); }
function size() { if (!gl) return; if (framed) { gl.setPixelRatio(1); gl.setSize(...framed, false); cam.aspect = framed[0] / framed[1]; cam.updateProjectionMatrix(); return; } const m = min(devicePixelRatio || 1, low ? 1.5 : 1.75); gl.setPixelRatio(m * ratio); gl.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); }
function clear() { for (const t of [...tiles.values()]) dropTile(t); for (const P of pieces.values()) if (P.built) freeGroup(P.group); for (const T of vec.values()) if (T.group) freeGroup(T.group); for (const S of stations.values()) freeGroup(S.G); for (const m of [tiles, pieces, vec, stations, seg, seen, platCells]) m.clear(); queue = []; layAt = null; }
let layAt = null;
function neighbourhood() { // lay track and find stations ahead of the viewer
  if (!layAt || hypot(focus.x - layAt[0], focus.z - layAt[1]) > 500) { layAt = [focus.x, focus.z]; const mx = MX(focus.x), my = MY(focus.z), n = DN, x = floor(mx * n), y = floor(my * n); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) demTile(DZ, x + i, y + j); lay(mx, my, 3400); const lon = lonOf(mx), lat = latOf(my); near10 = net.stations.filter(s => abs(s.lon - lon) < .04 && abs(s.lat - lat) < .04 && (s.trains.length || s.lang)).sort((a, b) => (b === mode?.station) - (a === mode?.station) || b.week - a.week); if (pieces.size > 4000) for (const [k, P] of pieces) if (hypot(P.cx - focus.x, P.cz - focus.z) > 9000) { if (P.built) freeGroup(P.group); pieces.delete(k); if (!P.yard) seen.delete(k); } }
}
let slow = 0, frames = 0, fpsAt = 0;
function frame(t) {
  if (!open) return; raf = requestAnimationFrame(frame); if (!mode?.ready) { last = t; return; } const dt = min(.1, (t - last) / 1000 || 0); last = t; const ms = now();
  trains(ms);
  if (mode.run) { const s = rakes[0]; if (s?.r === mode.run) { onPath(s.P, s.F - s.K.len * .25, pa); const nx = X(pa.x), nz = Z(pa.y); if (hypot(nx - focus.x, nz - focus.z) > 2500 || hypot(nx, nz) > 100000) { enter(Object.assign(mode, { again: true })); return; } focus.set(nx, railY(nx, nz), nz); state.kmh = mode.run.kmh; state.alt = focus.y - RISE; state.gone = false; } else state.gone = true; }
  neighbourhood(); budget = snapT > 0 ? 40 : 4; if (snapT > 0) snapT -= dt; const left = rails(budget); terrain(); around(); camera(dt); light(ms); rain(dt); drawTags();
  sun.shadow.autoUpdate = !!mode.run; if (!mode.run) sun.shadow.needsUpdate = tick % 4 === 0;
  gl.render(scene, cam); state.onframe?.(cv);
  // Hold the frame rate: trade resolution for smoothness on slower machines.
  frames++; if (t - fpsAt > 1000) { state.fps = round(frames * 1000 / (t - fpsAt)); frames = 0; fpsAt = t; if (!left && snapT <= 0 && !document.hidden) { if (state.fps < 45) { good = 0; if (++slow > 2 && ratio > .55) { if (t - roseAt < 9000) patience = min(40, patience * 2); ratio *= .85; slow = 0; size(); } } else { slow = 0; if (state.fps > 57 && ratio < 1 && ++good > patience) { ratio = min(1, ratio * 1.18); good = 0; roseAt = t; size(); } } } }
}
let snapT = 0, good = 0, patience = 2, roseAt = -1e9;
/** Open the world on a train ({run}) or a station ({station}). Resolves when the first view is ready. */
export async function enter(m) {
  if (!gl) boot(); const lonlat = m.station ? [spot(m.station).lon, spot(m.station).lat] : (() => { place(m.run, now()); const P = pathOf(m.run); onPath(P, front(m.run), pa); return [lonOf(pa.x), latOf(pa.y)]; })(), x = mX(lonlat[0]), y = mY(lonlat[1]);
  if (!O || hypot(x - O.x, y - O.y) * O.k > (m.again ? 12000 : 25000)) { if (O) { clear(); for (const k of rakes) k.r.metBy = null; if (dem.size > 60) dem.clear(); } O = { x, y, k: C * cos(lonlat[1] * R) }; }
  gen++; m.ready = false; rig.post = null; mode = m; focus = focus || new THREE.Vector3(); focus.set(X(x), 0, Z(y)); snap = true; snapT = 6; if (!m.again) state.coach = m.coach || null; layAt = null;
  const n = DN, tx = floor(x * n), ty = floor(y * n), jobs = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) jobs.push(demTile(DZ, tx + i, ty + j).p); jobs.push(demTile(9, floor(x * 512), floor(y * 512)).p);
  await Promise.race([Promise.all(jobs), new Promise(r => setTimeout(r, 9000))]); if (mode !== m) return false;
  focus.y = railY(focus.x, focus.z); neighbourhood();
  if (m.station) { mode.at = new THREE.Vector3(focus.x, focus.y + 3, focus.z); let bd = 500; for (const p of pieces.values()) if (!p.yard) for (let i = 0; i < p.x.length - 1; i++) { const d = hypot(p.x[i] - focus.x, p.z[i] - focus.z); if (d < bd) { bd = d; m.station.dirNow = atan2(p.z[i + 1] - p.z[i], p.x[i + 1] - p.x[i]); mode.at.set(p.x[i], focus.y + 3, p.z[i]); } } rig.ty = rig.yaw = .38; rig.tp = .2; rig.pitch = .45; rig.td = 105; rig.dist = 260; rig.touch = performance.now(); rig.wasFixed = true; state.cam = 'chase'; }
  else if (!m.again) { setCam(m.cam || 'chase'); rig.yaw = rig.ty; rig.pitch = rig.tp; rig.dist = rig.td * 2.2; }
  m.ready = true;
  if (!open) { open = true; last = performance.now(); raf = requestAnimationFrame(frame); }
  const t0 = performance.now(); await new Promise(res => { const f = () => { if (mode !== m || performance.now() - t0 > 7000 || (tick > 10 && progress() > .7)) res(); else setTimeout(f, 80); }; setTimeout(f, 300); });
  return mode === m;
}
export function leave() { if (!open) return null; open = false; cancelAnimationFrame(raf); drawTagsOff(); const at = focus ? [lonOf(MX(focus.x)), latOf(MY(focus.z))] : null; mode = null; return at; }
const drawTagsOff = () => { for (const t of tags) t.hidden = true; };
export const isOpen = () => open;
/** For checks: every train on view, with the largest distance of a bogie from real rails and how it passes. */
export const audit = () => rakes.map(k => { let off = 0; for (const c of k.K.cars) for (const w of [-1, 1]) { const q = seat(k.P, k.F - c.at - c.len / 2 + w * min(BOGIE, c.len * .315), k.L, k.r.mix, {}); off = max(off, nearest(q.x, q.z, 40)?.[0] ?? 40); } return { no: k.r.t.no, off: +off.toFixed(2), how: k.r.meet?.how, lag: round(k.r.lag || 0), side: +(k.L ? sideOf(k.L, k.F - k.K.len / 2) : 0).toFixed(1), at: k.mid.map(round), d: round(hypot(k.mid[0] - focus.x, k.mid[1] - focus.z)) }; });
export const stats = () => ({ fps: state.fps, ratio, calls: gl?.info.render.calls, tris: gl?.info.render.triangles, tiles: tiles.size, pieces: pieces.size, rakes: rakes.length, plats: [...stations.values()].map(s => s.st.code + ':' + s.plats.length + (s.guess ? '?' : '')) });
