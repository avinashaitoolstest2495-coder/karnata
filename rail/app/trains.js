// Every running train, drawn in 3D on the rails (three.js inside the MapLibre scene).
import * as THREE from '../vendor/three.module.min.js';
import { net, KINDS, active, place, along, now, geom } from './data.js';

let map, gl2, scene, camera, last = null, dirty = true;
const LEN = 23.5, W = 3.24, H = 3.9;                 // LHB coach, metres
const box = { hidden: new Set(), selected: null, rake: null, dim: false };
export const view = box;
const pos = [0, 0], pos2 = [0, 0], M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), E = new THREE.Euler(0, 0, 0, 'ZYX');
const merc = (lng, lat) => [(180 + lng) / 360, (180 - 180 / Math.PI * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))) / 360];

// ------------------------------------------------------------ liveries
const LIVERY = {
  vb:   { body: '#f5f7fa', band: '#15519e', glass: '#0d1a2a', roof: '#dfe4ea', skirt: '#33404f', nose: 1 },
  ab:   { body: '#f08a24', band: '#5d6670', glass: '#1b2027', roof: '#c9c9c9', skirt: '#3a4048' },
  lhb:  { body: '#b3202c', band: '#c9ced3', glass: '#1d242c', roof: '#aab1b8', skirt: '#2c2f34' },
  icf:  { body: '#27539b', band: '#8fb6e6', glass: '#121c2a', roof: '#9aa3ab', skirt: '#26292e' },
  hum:  { body: '#e9ecef', band: '#1d8f58', glass: '#17212c', roof: '#b5bcc3', skirt: '#30363d' },
  dur:  { body: '#e6d43a', band: '#1f8a4c', glass: '#17212c', roof: '#aab1b8', skirt: '#2d3136' },
  emu:  { body: '#eceff2', band: '#7a3fb0', glass: '#17212c', roof: '#b5bcc3', skirt: '#30363d' },
};
const OF = { VB: 'vb', AB: 'ab', RAJ: 'lhb', DUR: 'dur', SHT: 'lhb', HUM: 'hum', SF: 'lhb', EXP: 'lhb', PAS: 'icf', MEMU: 'emu', SUB: 'emu', SPL: 'icf' };

function paint(l, loco) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256; const g = c.getContext('2d');
  // Upper half: the side. Lower strips: roof and end.
  g.fillStyle = l.body; g.fillRect(0, 0, 1024, 160);
  if (loco) {
    g.fillStyle = '#f3f1ea'; g.fillRect(0, 0, 1024, 60); g.fillStyle = l.body; g.fillRect(0, 60, 1024, 100);
    g.fillStyle = '#f2c230'; g.fillRect(0, 60, 1024, 8);
    g.fillStyle = '#1b2430'; for (const x of [70, 890]) g.fillRect(x, 26, 64, 46);
    g.fillStyle = '#00000055'; for (let x = 220; x < 820; x += 104) { g.fillRect(x, 84, 78, 46); }
    g.fillStyle = '#ffffff'; g.font = '700 44px sans-serif'; g.fillText('WAP-7', 440, 50);
  } else {
    g.fillStyle = l.band; g.fillRect(0, 34, 1024, 58);
    g.fillStyle = l.glass; for (let x = 116; x < 890; x += 56) g.fillRect(x, 40, 40, 44);
    g.fillStyle = '#00000038'; g.fillRect(34, 20, 44, 130); g.fillRect(946, 20, 44, 130);
    g.fillStyle = l.glass; g.fillRect(44, 40, 24, 44); g.fillRect(956, 40, 24, 44);
  }
  g.fillStyle = l.skirt; g.fillRect(0, 146, 1024, 14);
  g.fillStyle = l.roof; g.fillRect(0, 160, 1024, 48);
  g.fillStyle = '#00000022'; for (let x = 60; x < 1000; x += 120) g.fillRect(x, 168, 70, 32);
  g.fillStyle = loco || l.nose ? l.body : '#59616a'; g.fillRect(0, 208, 1024, 48);
  g.fillStyle = l.glass; g.fillRect(380, 212, 264, 20);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/** Coach body: x along the track (unit length), y across, z up (metres). `nose` tapers the front. */
function body(nose) {
  const prof = [[-1, .16], [-1, .74], [-.86, .92], [-.45, 1], [.45, 1], [.86, .92], [1, .74], [1, .16]];
  const xs = nose ? [-.5, .22, .34, .43, .5] : [-.495, .495], k = nose ? [1, 1, .97, .8, .42] : [1, 1], v = [], uv = [], ix = [];
  const push = (x, y, z, a, b) => { v.push(x, y, z); uv.push(a, b); return v.length / 3 - 1; };
  for (let s = 0; s < xs.length - 1; s++) for (let i = 0; i < prof.length - 1; i++) {
    const [y0, z0] = prof[i], [y1, z1] = prof[i + 1], roof = i > 1 && i < 5, q = [];
    for (const [e, y, z] of [[s, y0, z0], [s + 1, y0, z0], [s + 1, y1, z1], [s, y1, z1]]) {
      const f = k[e], top = .16 + (z - .16) * (nose ? .35 + .65 * f : 1), w = nose ? .55 + .45 * f : 1;
      q.push(push(xs[e] * LEN, y * w * W / 2, top * H, xs[e] + .5, roof ? .28 : .375 + (z - .16) / .84 * .625));
    }
    ix.push(q[0], q[2], q[1], q[0], q[3], q[2]);
  }
  for (const [e, dir] of [[0, -1], [xs.length - 1, 1]]) {
    const f = k[e], w = nose ? .55 + .45 * f : 1, c = push(xs[e] * LEN, 0, .5 * (nose ? .35 + .65 * f : 1) * H, .5, .1);
    const r = prof.map(([y, z]) => push(xs[e] * LEN, y * w * W / 2, (.16 + (z - .16) * (nose ? .35 + .65 * f : 1)) * H, .5 + y * .13, .02 + z * .16));
    for (let i = 0; i < r.length - 1; i++) dir > 0 ? ix.push(c, r[i + 1], r[i]) : ix.push(c, r[i], r[i + 1]);
  }
  // Bogies
  for (const bx of [-.33, .33]) {
    const a = [], X = bx * LEN;
    for (const [dx, dy, dz] of [[-1.7, -1, .02], [1.7, -1, .02], [1.7, 1, .02], [-1.7, 1, .02], [-1.7, -1, .2], [1.7, -1, .2], [1.7, 1, .2], [-1.7, 1, .2]]) a.push(push(X + dx, dy * 1.15, dz * H, .5, .39));
    for (const [p, q, r, s] of [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]) ix.push(a[p], a[q], a[r], a[p], a[r], a[s]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix);
  const flat = g.toNonIndexed(); flat.computeVertexNormals(); return flat;
}
/** Far away a train is one solid arrow in its category colour. */
function marker() {
  const s = new THREE.Shape(); s.moveTo(-1.15, -.5); s.lineTo(.55, -.5); s.lineTo(1.2, 0); s.lineTo(.55, .5); s.lineTo(-1.15, .5); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: .5, bevelEnabled: true, bevelSize: .1, bevelThickness: .12, bevelSegments: 1 });
}

const meshes = {};
function inst(geo, mat, n) { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.count = 0; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); return m; }

function build() {
  scene = new THREE.Scene(); camera = new THREE.Camera();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8d8a80, 2.1));
  const sun = new THREE.DirectionalLight(0xfff3da, 2.2); sun.position.set(-1, 1.2, 2.2); scene.add(sun);
  const coach = body(false), nose = body(true);
  meshes.halo = inst(marker(), new THREE.MeshBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true, opacity: .95 }), 6000);
  meshes.far = inst(marker(), new THREE.MeshLambertMaterial({ depthTest: false, transparent: true }), 6000);
  meshes.halo.renderOrder = 1; meshes.far.renderOrder = 2;
  for (const [k, l] of Object.entries(LIVERY)) {
    const mat = new THREE.MeshStandardMaterial({ map: paint(l), roughness: .45, metalness: .15, side: THREE.DoubleSide });
    meshes[k] = inst(coach, mat, 2600);
    if (l.nose) meshes[k + 'n'] = inst(nose, mat, 400);
  }
  meshes.loco = inst(nose, new THREE.MeshStandardMaterial({ map: paint({ body: '#b8232f', band: '#fff', glass: '#141b24', roof: '#8f979f', skirt: '#2b2e33' }, true), roughness: .4, side: THREE.DoubleSide }), 1200);
}

// ------------------------------------------------------------ frame
let O, U;                                             // frame origin (mercator) and units per metre
const ground = (lng, lat) => map.queryTerrainElevation([lng, lat]) || 0;
function put(mesh, i, lng, lat, z, head, sx, sy, sz, pitch = 0) {
  const m = merc(lng, lat);
  P.set((m[0] - O[0]) / U, -(m[1] - O[1]) / U, z); E.set(0, -pitch, head); Q.setFromEuler(E); S.set(sx, sy, sz);
  mesh.setMatrixAt(i, M.compose(P, Q, S));
}
const col = new THREE.Color(), colors = Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, new THREE.Color(v.color)]));
export let drawn = [];

function frame(matrix) {
  const c = map.getCenter(), zoom = map.getZoom(), ms = now(), b = map.getBounds(), pad = .15;
  O = merc(c.lng, c.lat); U = 1 / (40075017 * Math.cos(c.lat * Math.PI / 180));
  const mpp = 78271.5 * Math.cos(c.lat * Math.PI / 180) / 2 ** zoom, near = zoom >= 11.5;
  const x0 = b.getWest() - pad, x1 = b.getEast() + pad, y0 = b.getSouth() - pad, y1 = b.getNorth() + pad;
  for (const k in meshes) meshes[k].count = 0;
  drawn = [];
  const runs = active(ms), sel = box.selected;
  let nf = 0;
  meshes.halo.material.color.set(box.night ? '#070d15' : '#ffffff');
  const list = [];
  for (const r of runs.values()) {
    if (!place(r, ms)) continue;
    if (box.hidden.has(r.t.kind) && r.t !== sel) continue;
    along(r.t, r.hop, r.s, pos); r.lng = pos[0]; r.lat = pos[1];
    if (r.lng < x0 || r.lng > x1 || r.lat < y0 || r.lat > y1) continue;
    list.push(r);
  }
  if (!near) {
    const px = zoom < 5 ? 1.7 + Math.max(0, zoom - 3) * .5 : zoom < 8 ? 2.7 + (zoom - 5) * 1.5 : 7.2 + (zoom - 8) * 1.1;
    for (const r of list) {
      if (nf >= 5990) break;
      const on = r.t === sel, s = mpp * px * (on ? 2 : 1);
      along(r.t, r.hop, r.s + Math.max(60, mpp * 6), pos2);
      let dx = (pos2[0] - r.lng) * Math.cos(r.lat * Math.PI / 180), dy = pos2[1] - r.lat;
      if (Math.abs(dx) + Math.abs(dy) < 1e-7) { along(r.t, r.hop, r.s - 200, pos2); dx = (r.lng - pos2[0]) * Math.cos(r.lat * Math.PI / 180); dy = r.lat - pos2[1]; }
      r.head = Math.atan2(dy, dx);
      if (!r.zt || performance.now() - r.zt > 4000 + Math.random() * 2000) { r.z = ground(r.lng, r.lat); r.zt = performance.now(); }
      put(meshes.halo, nf, r.lng, r.lat, r.z, r.head, s + mpp * .55, s + mpp * .9, s * .6);
      put(meshes.far, nf, r.lng, r.lat, r.z, r.head, s, s, s);
      col.copy(colors[r.t.kind]); if (sel && !on && box.dim) col.lerp(new THREE.Color('#9aa5ae'), .72);
      meshes.far.setColorAt(nf++, col); drawn.push(r);
    }
    meshes.halo.count = meshes.far.count = nf;
    if (nf) meshes.far.instanceColor.needsUpdate = true;
  } else {
    // True scale from street level; swollen (with fewer coaches) when higher up, so the length stays right.
    const k = Math.max(1, mpp * 7 / W), L = (LEN + .9) * k, far = mpp * 3500 + 1500, lat0 = Math.cos(c.lat * Math.PI / 180) * 111320;
    for (const r of list) {
      if (Math.abs(r.lng - c.lng) * lat0 > far || Math.abs(r.lat - c.lat) * 110574 > far) continue;
      const lv = OF[r.t.kind], unit = lv === 'vb' || lv === 'emu', full = r.t === sel && box.rake ? box.rake.length : KINDS[r.t.kind].coaches + (unit ? 0 : 1);
      const n = Math.max(3, Math.round(full / k)), kx = Math.cos(r.lat * Math.PI / 180) * 111320;
      let x = r.lng, y = r.lat, z = ground(x, y);
      for (let i = 0; i < n; i++) {
        if (i && r.hop === 0 && r.s - i * L < 0) break;
        along(r.t, r.hop, r.s - (i + 1) * L, pos2);
        const x2 = pos2[0], y2 = pos2[1], z2 = ground(x2, y2), dx = (x - x2) * kx, dy = (y - y2) * 110574, run = Math.hypot(dx, dy);
        if (run < 1) break;
        const back = i === n - 1 && lv === 'vb', key = !unit && i === 0 ? 'loco' : lv === 'vb' && (i === 0 || back) ? 'vbn' : lv, m = meshes[key], head = Math.atan2(dy, dx), tilt = Math.atan2(z - z2, run);
        if (m.count < m.instanceMatrix.count) put(m, m.count++, (x + x2) / 2, (y + y2) / 2, (z + z2) / 2 + .35 * k, back ? head + Math.PI : head, k, k, k, back ? -tilt : tilt);
        if (!i) { r.head = head; r.z = z + 4 * k; }
        x = x2; y = y2; z = z2;
      }
      drawn.push(r);
    }
  }
  for (const k in meshes) if (meshes[k].count) meshes[k].instanceMatrix.needsUpdate = true;
  last = new THREE.Matrix4().fromArray(matrix).multiply(new THREE.Matrix4().makeTranslation(O[0], O[1], 0)).multiply(new THREE.Matrix4().makeScale(U, -U, U));
  camera.projectionMatrix = last;
}
export function layer(m) {
  map = m;
  return {
    id: 'trains3d', type: 'custom', renderingMode: '3d',
    onAdd(_, gl) {
      gl2 = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true }); gl2.autoClear = false;
      for (const k in meshes) delete meshes[k]; build();
    },
    render(_, args) { frame(args.defaultProjectionData.mainMatrix); gl2.resetState(); gl2.render(scene, camera); },
  };
}
/** Train under a screen point, or null. */
export function pick(x, y, reach = 16) {
  if (!last) return null;
  const v = new THREE.Vector4(), w = map.getCanvas().clientWidth, h = map.getCanvas().clientHeight; let best = null, bd = reach;
  for (const r of drawn) {
    const m = merc(r.lng, r.lat); v.set((m[0] - O[0]) / U, -(m[1] - O[1]) / U, r.z || 0, 1).applyMatrix4(last);
    if (v.w <= 0) continue;
    const d = Math.hypot((v.x / v.w + 1) / 2 * w - x, (1 - v.y / v.w) / 2 * h - y);
    if (d < bd) { bd = d; best = r; }
  }
  return best;
}
/** Smooth only when movement can be seen; a quarter-second tick from high up. */
export function run() {
  let t0 = 0;
  const tick = t => {
    requestAnimationFrame(tick);
    const z = map.getZoom(), gap = z > 13 ? 0 : z > 10 ? 60 : 250;
    if (document.hidden || box.paused || t - t0 < gap) return;
    t0 = t; map.triggerRepaint();
  };
  requestAnimationFrame(tick);
}
