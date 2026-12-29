// Indian rolling stock, built from code. x = forward, y = up, z = right; metres; rail top at y 0.
import * as THREE from '../vendor/three.module.min.js';

const V = [], col = new THREE.Color();
/** Collects coloured primitives into one geometry. */
class Kit {
  constructor() { this.p = []; this.n = []; this.c = []; this.u = []; }
  add(g, color = '#888', m) {
    g = g.index ? g.toNonIndexed() : g; if (m) g.applyMatrix4(m); if (!g.attributes.normal) g.computeVertexNormals();
    const { position: P, normal: N, uv: U } = g.attributes; col.set(color);
    for (let i = 0; i < P.count; i++) { this.p.push(P.getX(i), P.getY(i), P.getZ(i)); this.n.push(N.getX(i), N.getY(i), N.getZ(i)); this.c.push(col.r, col.g, col.b); this.u.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0); }
    return this;
  }
  box(x, y, z, l, h, w, color, rz = 0) { return this.add(new THREE.BoxGeometry(l, h, w), color, new THREE.Matrix4().makeRotationZ(rz).setPosition(x, y, z)); }
  cyl(x, y, z, r, len, axis, color, seg = 14, r2 = r) {
    const g = new THREE.CylinderGeometry(r2, r, len, seg), m = new THREE.Matrix4();
    if (axis === 'z') m.makeRotationX(Math.PI / 2); if (axis === 'x') m.makeRotationZ(Math.PI / 2);
    return this.add(g, color, m.setPosition(x, y, z));
  }
  rod(a, b, r, color) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()); return this.add(new THREE.CylinderGeometry(r, r, d.length(), 6), color, new THREE.Matrix4().compose(A.add(B).multiplyScalar(.5), q, new THREE.Vector3(1, 1, 1))); }
  quad(a, b, c, d, color = '#111') { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2)); g.computeVertexNormals(); return this.add(g, color); }
  geo() { const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', this.p, 3], ['normal', this.n, 3], ['color', this.c, 3], ['uv', this.u, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); return g; }
}
export { Kit };

/** Smooth across gentle bends, crisp across edges. */
function crease(g, deg = 38) {
  const P = g.attributes.position, F = [], at = new Map(), lim = Math.cos(deg * Math.PI / 180), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i += 3) {
    a.fromBufferAttribute(P, i); b.fromBufferAttribute(P, i + 1).sub(a); c.fromBufferAttribute(P, i + 2).sub(a); const f = b.clone().cross(c); F.push(f);
    for (let k = 0; k < 3; k++) { const key = [P.getX(i + k), P.getY(i + k), P.getZ(i + k)].map(v => Math.round(v * 500)).join(); (at.get(key) || at.set(key, []).get(key)).push(F.length - 1); }
  }
  const U = F.map(f => f.clone().normalize());
  for (let i = 0; i < P.count; i++) {
    const f = i / 3 | 0, key = [P.getX(i), P.getY(i), P.getZ(i)].map(v => Math.round(v * 500)).join(); a.set(0, 0, 0);
    for (const j of at.get(key)) if (U[j].dot(U[f]) > lim) a.add(F[j]);
    a.normalize(); n.set([a.x, a.y, a.z], i * 3);
  }
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); return g;
}
/** Skin through cross-sections. Each: {x, w (half width), y0, y1 (eaves), top, r}. v 0-.6 is the side, .6-1 the roof. */
const RN = 7;
function ring(s) {
  const pts = [[s.w * .97, s.y0, 0], [s.w, s.y0 + (s.y1 - s.y0) * .22, .13], [s.w, s.y0 + (s.y1 - s.y0) * .72, .43], [s.w * .965, s.y1, .6]];
  for (let i = 1; i <= RN; i++) { const t = i / RN * Math.PI / 2; pts.push([Math.cos(t) ** .72 * s.w * .965, s.y1 + Math.sin(t) ** .86 * (s.top - s.y1), .6 + .4 * i / RN]); }
  return pts;
}
function loft(secs, len, caps = true) {
  const p = [], uv = [], R = secs.map(ring), tri = (...v) => { for (const [x, y, z, a, b] of v) { p.push(x, y, z); uv.push(a, b); } };
  for (const m of [1, -1]) for (let s = 0; s < secs.length - 1; s++) for (let i = 0; i < R[0].length - 1; i++) {
    const v = (k, j) => { const [w, y, t] = R[k][j]; const x = secs[k].x; return [x, y, w * m, m > 0 ? x / len + .5 : .5 - x / len, t]; };
    const a = v(s, i), b = v(s + 1, i), c = v(s + 1, i + 1), d = v(s, i + 1);
    m > 0 ? tri(a, b, c, a, c, d) : tri(a, c, b, a, d, c);
  }
  if (caps) for (const [k, dir] of [[0, -1], [secs.length - 1, 1]]) for (const m of [1, -1]) for (let i = 0; i < R[0].length - 1; i++) {
    const [w, y] = R[k][i], [w2, y2] = R[k][i + 1], x = secs[k].x, u = .004, a = [x, y, 0, u, .5], b = [x, y, w * m, u, .5], c = [x, y2, w2 * m, u, .5], d = [x, y2, 0, u, .5];
    dir * m > 0 ? tri(a, c, b, a, d, c) : tri(a, b, c, a, c, d);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return crease(g);
}

// ------------------------------------------------------------ paint
const TW = 2048, TH = 512, SIDE = TH * .6;
const Y = y => TH - (y - 1) / 2.35 * SIDE;                 // height above rail -> canvas row
function canvas(len, draw, roof) {
  const c = document.createElement('canvas'); c.width = TW; c.height = TH; const g = c.getContext('2d'), X = x => (x / len + .5) * TW;
  const rect = (x0, x1, y0, y1, f) => { g.fillStyle = f; g.fillRect(X(x0), Y(y1), X(x1) - X(x0), Y(y0) - Y(y1)); };
  const round = (x0, x1, y0, y1, r, f) => { g.fillStyle = f; g.beginPath(); g.roundRect(X(x0), Y(y1), X(x1) - X(x0), Y(y0) - Y(y1), r); g.fill(); };
  const text = (s, x, y, h, f, w = 700, al = 'center') => { g.save(); g.translate(X(x), Y(y)); g.scale((TW / len) / (SIDE / 2.35), 1); g.fillStyle = f; g.textAlign = al; g.font = `${w} ${h * SIDE / 2.35}px Anek,"Nirmala UI","Noto Sans Devanagari",sans-serif`; g.fillText(s, 0, 0); g.restore(); };
  g.fillStyle = roof; g.fillRect(0, 0, TW, TH - SIDE);
  for (let x = 0; x < TW; x += 26) { g.fillStyle = '#0000000c'; g.fillRect(x, 0, 3, TH - SIDE - 8); g.fillStyle = '#ffffff14'; g.fillRect(x + 3, 0, 2, TH - SIDE - 8); }
  draw({ g, X, rect, round, text });
  // Road dirt gathers low down and under the eaves.
  const d = g.createLinearGradient(0, TH - 90, 0, TH); d.addColorStop(0, '#3b2a1a00'); d.addColorStop(1, '#3b2a1a66'); g.fillStyle = d; g.fillRect(0, TH - 90, TW, 90);
  g.fillStyle = '#00000030'; g.fillRect(0, TH - SIDE - 3, TW, 5);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const door = (k, x, w, f) => { k.rect(x - w / 2 - .06, x + w / 2 + .06, 1.05, 3.12, '#00000055'); k.rect(x - w / 2, x + w / 2, 1.08, 3.08, f); k.round(x - .24, x + .24, 2.15, 2.85, 8, '#10161d'); k.rect(x - w / 2 - .2, x - w / 2 - .14, 1.35, 2.5, '#e6c04a'); k.rect(x + w / 2 + .14, x + w / 2 + .2, 1.35, 2.5, '#e6c04a'); };
const LHB = 23.54;
const COACH = {
  // [body, window band, roof, windows (count, width, height), label, barred]
  ac:   { body: '#a3202b', band: '#d9d4c7', roof: '#9da3a8', win: [10, 1.25, .74], ac: 1, tag: 'वातानुकूलित  AC' },
  sl:   { body: '#a3202b', band: '#c5c9cb', roof: '#9da3a8', win: [18, .78, .74], bars: 1, tag: 'शयनयान  SLEEPER' },
  gen:  { body: '#a3202b', band: '#c5c9cb', roof: '#9da3a8', win: [18, .78, .74], bars: 1, tag: 'सामान्य  GENERAL' },
  chair:{ body: '#a3202b', band: '#d9d4c7', roof: '#9da3a8', win: [9, 1.6, .78], ac: 1, tag: 'कुर्सी यान  CHAIR CAR' },
  power:{ body: '#a3202b', band: '#a3202b', roof: '#9da3a8', win: [0], louvre: 1, tag: 'जनरेटर  LUGGAGE' },
  pantry:{ body: '#a3202b', band: '#d9d4c7', roof: '#9da3a8', win: [7, 1, .5], ac: 1, tag: 'रसोई यान  PANTRY' },
  icf:  { body: '#23509c', band: '#86aede', roof: '#8f979e', win: [18, .76, .74], bars: 1, tag: 'सामान्य  GENERAL' },
  icfac:{ body: '#23509c', band: '#86aede', roof: '#8f979e', win: [10, 1.2, .72], ac: 1, tag: 'वातानुकूलित  AC' },
  hum:  { body: '#16427a', band: '#e6e2d6', roof: '#a4abb0', win: [10, 1.25, .74], ac: 1, stripe: '#e2751d', tag: 'हमसफर  HUMSAFAR' },
  dur:  { body: '#d8c52c', band: '#2d8b4a', roof: '#9da3a8', win: [10, 1.25, .74], ac: 1, stripe: '#d2571f', tag: 'दुरन्तो  DURONTO' },
  tej:  { body: '#e8a21d', band: '#5d3a1e', roof: '#a4abb0', win: [10, 1.35, .74], ac: 1, stripe: '#f7e9c9', tag: 'तेजस  TEJAS' },
  amrit:{ body: '#e9751a', band: '#54595f', roof: '#c4c6c8', win: [18, .8, .74], bars: 1, stripe: '#f4f1ea', tag: 'अमृत भारत  AMRIT BHARAT' },
  emu:  { body: '#e8e4da', band: '#8e3a8f', roof: '#a4abb0', win: [12, 1.05, .8], doors: 3, tag: '' },
  memu: { body: '#ddd9cd', band: '#c78a1e', roof: '#a4abb0', win: [14, .9, .76], doors: 2, tag: 'मेमू  MEMU' },
};
function windows(o, len) {
  const [n, w, h] = o.win, out = [], xs = [], D = o.doors ? (o.doors === 3 ? [-7.6, 0, 7.6] : [-6.6, 6.6]) : [];
  const a = -len / 2 + (o.doors ? 1.4 : 3), step = (len - (o.doors ? 2.8 : 6)) / Math.max(1, n);
  for (let i = 0; i < n; i++) { const x = a + (i + .5) * step; if (D.some(d => Math.abs(d - x) < w / 2 + .95)) continue; xs.push(x); }
  for (const x of xs) out.push([x - w / 2, x + w / 2, 2.02, 2.02 + h]);
  return { out, D };
}
function coachPaint(o, len) {
  const { out, D } = windows(o, len);
  return canvas(len, k => {
    k.rect(-len / 2, len / 2, 1, 3.4, o.body); k.rect(-len / 2, len / 2, 1.86, 2.96, o.band);
    if (o.stripe) { k.rect(-len / 2, len / 2, 1.62, 1.8, o.stripe); k.rect(-len / 2, len / 2, 3.02, 3.1, o.stripe); }
    for (let x = -len / 2 + 2.4; x < len / 2; x += 2.35) k.rect(x, x + .02, 1, 3.3, '#0000001f');
    for (const [x0, x1, y0, y1] of out) { k.round(x0 - .09, x1 + .09, y0 - .09, y1 + .09, 10, '#20252b'); k.round(x0 - .05, x1 + .05, y0 - .05, y1 + .05, 8, '#aeb4b8'); k.round(x0, x1, y0, y1, 6, '#10161d'); if (o.bars) for (let y = y0 + .12; y < y1; y += .13) k.rect(x0, x1, y, y + .025, '#8b9297'); }
    if (o.doors) for (const d of D) { k.rect(d - .75, d + .75, 1.05, 3.02, '#16191d'); k.rect(d - .8, d - .75, 1.05, 3.02, '#e6c04a'); k.rect(d + .75, d + .8, 1.05, 3.02, '#e6c04a'); k.rect(d - .02, d + .02, 1.05, 3.02, '#c9ccd0'); }
    else for (const d of [-len / 2 + 1.25, len / 2 - 1.25]) door(k, d, .82, o.body);
    if (o.louvre) for (const x of [-5.5, 0, 5.5]) for (let i = 0; i < 12; i++) k.rect(x - 1.5, x + 1.5, 1.6 + i * .12, 1.66 + i * .12, '#00000070');
    if (o.tag) k.text(o.tag, 0, 1.4, .23, '#ffffffe0'); k.text('भारतीय रेल', -7, 3.12, .16, o.louvre ? '#fff' : '#ffffffd0'); k.text('INDIAN RAILWAYS', 7, 3.12, .14, '#ffffffd0');
  }, o.roof);
}

// ------------------------------------------------------------ parts
const IRON = '#2a2d31', IRON2 = '#3c4147', STEEL = '#8b9197';
export const BOGIE = 14.9 / 2;
function bogie(k, x, axle = 2.56, three = false, w = 1) {
  const ax = three ? [-1.85, 0, 1.85] : [-axle / 2, axle / 2];
  for (const a of ax) { for (const z of [-.8, .8]) { k.cyl(x + a, .457, z, .457, .13, 'z', '#5a5f64', 20); k.cyl(x + a, .457, z + Math.sign(z) * .08, .3, .05, 'z', '#33373b', 14); k.box(x + a, .47, z + Math.sign(z) * .3, .34, .3, .22, '#1f2225'); } k.cyl(x + a, .457, 0, .09, 1.6, 'z', '#44484c', 8); }
  const L = three ? 5 : axle + 1.1;
  for (const z of [-1.12, 1.12]) { k.box(x, .68, z, L, .2, .16, IRON); k.box(x, .56, z, .9, .32, .2, IRON2); for (const s of [-.34, .34]) k.cyl(x + s, .9, z, .15, .36, 'y', STEEL, 10); for (const a of ax) for (const s of [-.32, .32]) k.cyl(x + a + s, .72, z, .07, .26, 'y', STEEL, 8); }
  k.box(x, .7, 0, .5, .2, 2.2, IRON);
}
function under(len, o = {}) {
  const k = new Kit(), e = len / 2;
  for (const s of [-1, 1]) {
    bogie(k, s * (o.pivot || BOGIE), 2.56, o.three);
    k.box(s * (e - .02), 2.1, 0, .5, 2.15, 1.25, '#202327');                         // gangway
    k.box(s * (e + .18), .98, 0, .55, .22, .3, IRON2);                                // coupler
    for (const z of [-1.25, 1.25]) for (const y of [.45, .75]) k.box(s * (e - 1.25), y, z, .8, .05, .34, STEEL); // steps
  }
  k.box(0, .98, 0, len - .3, .14, 2.9, '#24272b');
  if (!o.three) { for (const [x, l, z, h] of [[-3.8, 1.9, 1.05, .5], [-1.2, 2.2, 1.05, .56], [2.2, 2.6, 1.05, .52], [-2.8, 2.4, -1.05, .56], [.8, 1.6, -1.05, .48], [3.6, 1.7, -1.05, .5]]) k.box(x, .9 - h / 2, z, l, h, .62, IRON2); k.cyl(-.4, .58, 0, .24, 2.6, 'x', '#30343a', 12); }
  if (o.ac) for (const s of [-1, 1]) { k.box(s * 8.4, 4.03, 0, 3, .3, 1.9, '#8f959a'); for (const d of [-.7, .7]) k.cyl(s * 8.4 + d, 4.2, 0, .42, .05, 'y', '#4b5055', 16); }
  if (o.vents) for (let x = -8.5; x <= 8.6; x += 2.4) for (const z of [-.7, .7]) k.cyl(x, 4, z, .16, .24, 'y', '#7b8187', 10);
  return k;
}
const sideGlass = (out, w, len) => { const k = new Kit(); for (const [x0, x1, y0, y1] of out) for (const m of [1, -1]) { const z = (w + .012) * m, a = [x0 * m, y0, z], b = [x1 * m, y0, z], c = [x1 * m, y1, z], d = [x0 * m, y1, z]; k.quad(a, b, c, d, '#ffffff'); } return k; };

function coach(o, len = LHB) {
  const e = len / 2, S = { w: 1.62, y0: 1, y1: 3.35, top: 4.02 }, { out } = windows(o, len);
  return { len, body: loft([{ x: -e, ...S }, { x: e, ...S }], len), paint: coachPaint(o, len), under: under(len, { ac: o.ac, vents: !o.ac && !o.louvre }).geo(), glass: sideGlass(o.bars ? out.map(q => [q[0], q[1], q[3] - .2, q[3]]) : out, 1.62, len).geo() };
}

const panto = (k, x, up) => {
  k.box(x, 4.28, 0, 2, .08, 1.3, '#a33'); for (const a of [-.8, .8]) for (const z of [-.5, .5]) k.cyl(x + a, 4.15, z, .07, .24, 'y', '#7a3b2a', 8);
  if (!up) { k.box(x, 4.4, 0, 1.9, .06, .1, '#444'); k.box(x, 4.48, 0, .3, .05, 1.9, '#666'); return; }
  for (const z of [-.42, .42]) { k.rod([x - .8, 4.32, z], [x + .75, 4.95, z * .6], .03, '#444a50'); k.rod([x + .75, 4.95, z * .6], [x - .05, 5.68, z * .8], .024, '#444a50'); }
  for (const d of [-.13, .13]) k.box(x - .05 + d, 5.72, 0, .06, .05, 1.8, '#2e3236'); for (const z of [-1, 1]) k.box(x - .05, 5.66, z * .95, .32, .05, .25, '#2e3236', 0);
};
function loco(o) {
  const len = o.len, e = len / 2, w = 1.54, f = o.slope, S = (x, top, ww = w, y1 = top - .5) => ({ x, w: ww, y0: 1, y1, top });
  const secs = [S(-e, 2.45, w * .9, 2.25), S(-e + f, 3.78, w * .97, 3.3), S(-e + f + .7, 3.88, w, 3.3), S(e - f - .7, 3.88, w, 3.3), S(e - f, 3.78, w * .97, 3.3), S(e, 2.45, w * .9, 2.25)];
  const paint = canvas(len, k => {
    k.rect(-e, e, 1, 3.4, o.top); k.rect(-e, e, 1, 2.05, o.low); k.rect(-e, e, 2.05, 2.16, o.line); k.rect(-e, e, 1.34, 1.42, o.line);
    for (let i = 0; i < 9; i++) { const x = -6.2 + i * 1.55; k.rect(x - .62, x + .62, 2.32, 3.12, '#3a4046'); for (let j = 0; j < 8; j++) k.rect(x - .58, x + .58, 2.36 + j * .095, 2.4 + j * .095, '#8a9096'); }
    for (const s of [-1, 1]) { door(k, s * (e - 2.75), .62, o.top); k.round(s * (e - 1.75) - .33, s * (e - 1.75) + .33, 2.4, 3, 8, '#10161d'); }
    k.text(o.name, 0, 1.6, .36, '#fff', 800); k.text(o.no, 5.6, 1.62, .28, '#fff', 700); k.text('भारतीय रेल', -5.6, 1.62, .3, '#fff', 700);
  }, '#7d848a');
  const k = new Kit(); for (const s of [-1, 1]) {
    bogie(k, s * (len * .315), 0, true);
    k.box(s * (e + .1), .98, 0, .5, .22, .3, IRON2); k.box(s * (e + .02), .72, 0, .16, .55, 2.7, '#d9b322'); for (let i = -4; i < 5; i += 2) k.box(s * (e + .105), .72, i * .3, .02, .55, .26, '#1a1c1e');
    for (const z of [-.95, .95]) { k.cyl(s * (e + .28), 1.08, z, .24, .07, 'x', '#33373b', 16); k.cyl(s * (e + .08), 1.08, z, .1, .42, 'x', '#44484c', 10); }
    k.box(s * (e - .02), 1.75, 0, .06, .09, 2.5, o.line);
    for (const z of [-1, 1]) { k.cyl(s * (e + .03), 1.5, z, .13, .08, 'x', '#fff8df', 14); k.cyl(s * (e + .03), 1.5, z - Math.sign(z) * .32, .09, .08, 'x', '#c32a22', 12); }
    k.cyl(s * (e - f * .98), 3.86, 0, .2, .3, 'x', '#fff8df', 16);
  }
  k.box(0, .96, 0, len - .4, .12, 2.7, '#24272b'); k.box(0, .62, 0, 4.2, .7, 2.3, IRON2);
  if (o.diesel) { k.box(0, 4, 0, 6, .26, 1.5, '#5c6268'); for (const x of [-2, 0, 2]) k.cyl(x, 4.15, 0, .55, .08, 'y', '#33373b', 18); k.box(-5, 4, 0, 1.2, .3, .7, '#2b2e32'); }
  else { panto(k, 5.6, false); panto(k, -5.6, true); k.box(0, 4, 0, 5.4, .24, 1.6, '#6b7278'); for (const x of [-1.8, 0, 1.8]) k.box(x, 4.17, 0, 1.3, .12, 1.2, '#454a4f'); k.rod([-4.6, 4.4, .5], [4.6, 4.4, .5], .025, '#b56a3a'); for (const x of [-3.6, 3.6]) k.cyl(x, 4.2, .5, .08, .36, 'y', '#7a3b2a', 10); }
  const g = new Kit(); for (const s of [-1, 1]) for (const m of [-1, 1]) { const at = t => s * (e - f * t + .02), y = t => 2.45 + 1.33 * t; g.quad([at(.12), y(.12), .08 * m], [at(.12), y(.12), 1.25 * m], [at(.82), y(.82) + .02, 1.18 * m], [at(.82), y(.82) + .02, .08 * m], '#ffffff'); const x0 = s * (e - 1.75); g.quad([x0 - .3, 2.42, m * 1.555], [x0 + .3, 2.42, m * 1.555], [x0 + .3, 2.98, m * 1.555], [x0 - .3, 2.98, m * 1.555], '#fff'); }
  return { len, loco: true, body: loft(secs, len), paint, under: k.geo(), glass: g.geo() };
}

function vandeBharat(c, head) {
  const len = head ? 24.2 : 23.6, e = len / 2, w = 1.62, S = { w, y0: .86, y1: 3.3, top: 3.95 };
  const nose = [[0, .8, .95, 1.5, 1.72], [.35, 1.1, .8, 1.75, 2.08], [1, 1.34, .74, 2, 2.5], [2, 1.5, .74, 2.35, 3], [3.2, 1.58, .78, 2.75, 3.46], [4.6, 1.61, .84, 3.12, 3.82], [6.2, 1.62, .86, 3.3, 3.95]].map(([d, ww, y0, y1, top]) => ({ x: e - d, w: ww, y0, y1, top }));
  const secs = head ? [{ x: -e, ...S }, { x: 4, ...S }, ...nose.reverse()] : [{ x: -e, ...S }, { x: e, ...S }];
  const x1 = head ? 5.2 : e - 2.1, out = []; for (let x = -e + 2.4; x < x1 - 1; x += 2.12) out.push([x, x + 1.72, 2.02, 2.86]);
  const paint = canvas(len, k => {
    k.rect(-e, e, .8, 3.4, c.body); k.round(-e, head ? 6.6 : e, 1.9, 2.98, head ? 40 : 0, c.band);
    if (head) { k.g.fillStyle = c.band; k.g.beginPath(); k.g.moveTo(k.X(5.4), Y(2.98)); k.g.quadraticCurveTo(k.X(9), Y(2.7), k.X(e), Y(1.6)); k.g.lineTo(k.X(e), Y(1.2)); k.g.quadraticCurveTo(k.X(8.4), Y(1.9), k.X(5.4), Y(1.9)); k.g.fill(); }
    k.rect(-e, e, .8, 1.32, c.skirt); k.rect(-e, e, 1.32, 1.4, c.line);
    for (const [a, b, y0, y1] of out) k.round(a, b, y0, y1, 10, '#0c1118');
    for (const d of head ? [-e + 1.2] : [-e + 1.2, e - 1.2]) { k.rect(d - .62, d + .62, 1.06, 3.1, '#00000040'); k.rect(d - .58, d + .58, 1.1, 3.06, c.body); k.round(d - .26, d + .26, 1.95, 2.85, 8, '#10161d'); }
    k.text('वंदे भारत  VANDE BHARAT', head ? -2.4 : 0, 1.56, .22, c.text, 800); k.text('भारतीय रेल', head ? -8 : -7.6, 3.08, .14, c.text);
  }, c.roof);
  const k = under(len, { ac: true, pivot: 7.45 }); for (const z of [-1.3, 1.3]) k.box(head ? -1 : 0, .78, z, len - 9.8, .42, .3, c.skirt);
  if (head) { for (const z of [-.72, .72]) { k.box(e - .3, 1.62, z, .3, .12, .34, '#fffbe8'); k.box(e - .24, 1.44, z, .24, .05, .3, '#d02a22'); } }
  else panto(k, -5, true);
  const g = sideGlass(out, 1.625, len);
  if (head) { // the wraparound windscreen follows the nose skin
    const R = [nose[2], nose[3], nose[4]].map(s => ring({ ...s, w: s.w + .012, top: s.top + .012 })), xs = [nose[2].x, nose[3].x, nose[4].x].map(x => x);
    const N = nose.filter(s => s.x >= nose[1].x && s.x <= nose[4].x + .01), Q = N.map(s => ({ x: s.x, r: ring({ ...s, w: s.w * 1.008, top: s.top + .02, y1: s.y1 + .01 }) }));
    for (let i = 0; i < Q.length - 1; i++) for (const m of [1, -1]) for (let j = 5; j < 3 + RN; j++) { const a = Q[i], b = Q[i + 1], v = (q, t) => [q.x, q.r[t][1], q.r[t][0] * m]; g.quad(v(a, j), v(b, j), v(b, j + 1), v(a, j + 1), '#fff'); }
  }
  return { len, body: loft(secs, len), paint, under: k.geo(), glass: g.geo() };
}
function emuHead(o) {
  const len = 21.3, e = len / 2, c = coach(o, len), S = { w: 1.62, y0: 1, y1: 3.35, top: 4.02 };
  c.body = loft([{ x: -e, ...S }, { x: e - .9, ...S }, { x: e - .25, w: 1.56, y0: 1, y1: 3.2, top: 3.85 }, { x: e, w: 1.45, y0: 1, y1: 2.9, top: 3.45 }], len);
  const g = new Kit(); for (const m of [-1, 1]) { g.quad([e + .02, 2.1, .08 * m], [e + .02, 2.1, 1.25 * m], [e - .02, 3, 1.2 * m], [e - .02, 3, .08 * m], '#fff'); }
  const s = sideGlass(windows(o, len).out, 1.62, len); for (const key of ['p', 'n', 'c', 'u']) g[key].push(...s[key]); c.glass = g.geo();
  const k = under(len, { vents: true }); k.box(e + .02, 1.5, 0, .05, .5, 2.7, '#d9b322'); for (const z of [-.9, .9]) k.cyl(e + .06, 1.55, z, .15, .08, 'x', '#fff8df', 14); k.cyl(e - .1, 3.55, 0, .16, .3, 'x', '#fff8df', 14); panto(k, -4, true); c.under = k.geo(); return c;
}

const MAKE = {
  wap7: () => loco({ len: 20.56, slope: .95, top: '#ece6d6', low: '#b02029', line: '#d9b322', name: 'WAP-7', no: '30761' }),
  wap5: () => loco({ len: 18.16, slope: 1.5, top: '#e8751c', low: '#50565c', line: '#f3efe6', name: 'WAP-5', no: '35042' }),
  wdp4: () => loco({ len: 21.24, slope: .8, top: '#e9e2cd', low: '#234a93', line: '#e2751d', name: 'WDP-4D', no: '40412', diesel: true }),
  vbh: () => vandeBharat(VBW, true), vbm: () => vandeBharat(VBW, false), voh: () => vandeBharat(VBO, true), vom: () => vandeBharat(VBO, false),
  emuh: () => emuHead(COACH.emu), memuh: () => emuHead(COACH.memu), emu: () => coach(COACH.emu, 21.3), memu: () => coach(COACH.memu, 21.3),
};
const VBW = { body: '#f4f6f8', band: '#0f3f8f', skirt: '#0f3f8f', line: '#7fa6dd', roof: '#d9dee3', text: '#ffffff' };
const VBO = { body: '#e9e8e5', band: '#23272c', skirt: '#ea6a14', line: '#23272c', roof: '#9aa0a5', text: '#ffffff' };
export const cache = {};
/** {len, body, paint, under, glass} for a vehicle type, made on first use. */
export const model = k => cache[k] ||= MAKE[k] ? MAKE[k]() : coach(COACH[k] || COACH.gen);

/** What stands on the rails for a run: [{m, label, flip}] front first. */
export function consist(t, rake, elec) {
  const k = t.kind, out = [], code = c => /^(ENG|LOCO|L$)/.test(c) ? 'eng' : /^(H|A|B|M|HA|AB|BE)\w*\d/.test(c) ? 'ac' : /^(C|E|CC|EC)\d/.test(c) ? 'chair' : /^(PC|WCB|VP$)/.test(c) ? 'pantry' : /^(EOG|LPR|SLR|LUG|SLRD|DL|PWD|HCP|VPH)/.test(c) ? 'power' : /^S\d/.test(c) ? 'sl' : 'gen';
  const engine = k === 'AB' ? 'wap5' : elec ? 'wap7' : 'wdp4';
  if (k === 'VB') { const o = +t.no % 4 < 2, n = rake ? rake.filter(c => code(c) !== 'eng').length : 16; for (let i = 0; i < n; i++) out.push({ m: (o ? 'vb' : 'vo') + (i && i < n - 1 ? 'm' : 'h'), flip: i === n - 1, label: rake?.filter(c => code(c) !== 'eng')[i] }); return out; }
  if (k === 'SUB' || k === 'MEMU') { const b = k === 'SUB' ? 'emu' : 'memu', n = rake?.length || (k === 'SUB' ? 12 : 8); for (let i = 0; i < n; i++) out.push({ m: b + (i && i < n - 1 ? '' : 'h'), flip: i === n - 1, label: rake?.[i] }); return out; }
  const skin = m => k === 'PAS' ? (m === 'ac' || m === 'chair' ? 'icfac' : 'icf') : m === 'power' || m === 'pantry' ? m : k === 'AB' ? 'amrit' : k === 'HUM' ? 'hum' : k === 'DUR' && m === 'ac' ? 'dur' : k === 'RAJ' && +t.no % 2 && +t.no > 22000 ? 'tej' : m;
  if (!rake && /cargo|parcel|\bJPP\b|\bRCS\b|\bVPU?\b/i.test(t.name)) return [{ m: engine }, ...Array.from({ length: 18 }, () => ({ m: 'power' }))];
  const list = rake?.length > 2 ? rake : { RAJ: 'LPR,B1,B2,B3,B4,B5,B6,B7,B8,PC,A1,A2,A3,A4,H1,LPR', SHT: 'LPR,C1,C2,C3,C4,C5,C6,C7,C8,C9,C10,E1,LPR', HUM: 'LPR,B1,B2,B3,B4,B5,B6,B7,B8,B9,B10,B11,B12,LPR', DUR: 'LPR,A1,A2,B1,B2,B3,B4,B5,B6,PC,S1,S2,S3,S4,LPR', PAS: 'GEN,'.repeat(12) + 'SLR', AB: 'SLR,GEN,GEN,GEN,S1,S2,S3,S4,S5,S6,PC,S7,S8,S9,GEN,GEN,SLR' }[k]?.split(',') || 'SLR,GEN,GEN,S1,S2,S3,S4,S5,S6,S7,PC,B1,B2,B3,B4,A1,A2,GEN,LPR'.split(',');
  if (code(list[0]) !== 'eng' && code(list.at(-1)) !== 'eng') out.push({ m: engine });
  const L = code(list[0]) !== 'eng' && code(list.at(-1)) === 'eng' ? [...list].reverse() : list;
  for (const c of L) out.push(code(c) === 'eng' ? { m: engine } : { m: skin(code(c)), label: rake ? c : null });
  if (k === 'AB') out.push({ m: engine, flip: true });
  return out;
}
