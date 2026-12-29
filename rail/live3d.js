// Dynamic Procedural Three.js Track-Level 3D Engine for EVERY Indian Railways Train & Station
// Generates real-time tracks, ballast, sleepers, OHE catenary, moving Vande Bharat / LHB Express,
// custom native-script station nameboards, canopies, FOB, lamps, trees, and day/sunset/night sky!
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const $ = s => document.querySelector(s);
const params = new URLSearchParams(location.search);
const trainParam = (params.get('train') || location.hash.slice(1) || '20661').trim();
const stationParam = (params.get('station') || '').trim().toUpperCase();
const apiBase = (params.get('api') || localStorage.getItem('railApiUrl') || '').replace(/\/$/, '');

let scene, camera, renderer, controls, clock;
let sunLight, hemiLight, headLight, headCone;
let trainGroup, coaches = [], windowMats = [], lampMats = [], signalMats = [];
let tod = 'day', playing = true, simSpeed = 1, progress = 0.04, camMode = 'chase';
let curve, trackLength = 1200, stops = [], trainInfo = null, isVande = false;
let stationFocusOnly = false;
let weatherTimer = null;

function makeSignTexture(code, nameEn, nameNative) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 320;
  const ctx = c.getContext('2d');
  // Iconic Indian Railways yellow concrete station board
  ctx.fillStyle = '#f5c518'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = '#1f2937'; ctx.lineWidth = 18; ctx.strokeRect(10, 10, c.width - 20, c.height - 20);
  ctx.fillStyle = '#111827';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (nameNative) {
    ctx.font = '800 72px Anek, sans-serif';
    ctx.fillText(nameNative.slice(0, 22), 512, 102);
    ctx.font = '800 52px Anek, sans-serif';
    ctx.fillText(nameEn.toUpperCase().slice(0, 28), 512, 194);
    ctx.font = '700 32px Anek, sans-serif';
    ctx.fillStyle = '#374151';
    ctx.fillText(`CODE: ${code}`, 512, 260);
  } else {
    ctx.font = '800 78px Anek, sans-serif';
    ctx.fillText(nameEn.toUpperCase().slice(0, 22), 512, 132);
    ctx.font = '700 40px Anek, sans-serif';
    ctx.fillStyle = '#374151';
    ctx.fillText(`INDIAN RAILWAYS · ${code}`, 512, 232);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

function initThree() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color('#8ec5f5');
  scene.fog = new THREE.FogExp2('#b9dcf8', 0.0022);

  camera = new THREE.PerspectiveCamera(56, innerWidth / innerHeight, 0.5, 2200);
  camera.position.set(16, 12, 34);

  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  document.body.appendChild(renderer.domElement);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI * 0.485;
  controls.minDistance = 8;
  controls.maxDistance = 260;

  hemiLight = new THREE.HemisphereLight('#d6ecff', '#587042', 0.95);
  scene.add(hemiLight);

  sunLight = new THREE.DirectionalLight('#fff6df', 2.1);
  sunLight.position.set(80, 140, 60);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 420;
  const d = 140;
  sunLight.shadow.camera.left = -d; sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d; sunLight.shadow.camera.bottom = -d;
  scene.add(sunLight);

  clock = new THREE.Clock();
  window.addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });
}

function buildWorldGeometry() {
  // Build smooth track curve scaled for scenic 3D ride
  const ctrlPts = [];
  const totalZ = stationFocusOnly ? 420 : 1800;
  const segs = stationFocusOnly ? 8 : 30;
  for (let i = 0; i <= segs; i++) {
    const f = i / segs;
    const z = -f * totalZ;
    const x = stationFocusOnly ? 0 : Math.sin(f * Math.PI * 2.6) * 58 + Math.sin(f * Math.PI * 6) * 14;
    const y = stationFocusOnly ? 0 : Math.sin(f * Math.PI * 3.0) * 1.4;
    ctrlPts.push(new THREE.Vector3(x, y, z));
  }
  curve = new THREE.CatmullRomCurve3(ctrlPts);
  trackLength = curve.getLength();

  // Wide lush terrain ground
  const groundMat = new THREE.MeshStandardMaterial({ color: '#6b944f', roughness: 0.96 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(4200, 4200, 1, 1), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.55, -totalZ / 2);
  ground.receiveShadow = true;
  scene.add(ground);

  // Subtle distant rolling hills
  const hillMat = new THREE.MeshStandardMaterial({ color: '#587f47', roughness: 1 });
  for (let i = 0; i < 42; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const r = 75 + Math.random() * 140;
    const h = 18 + Math.random() * 52;
    const hill = new THREE.Mesh(new THREE.ConeGeometry(r, h, 8), hillMat);
    hill.position.set(side * (160 + Math.random() * 240), h / 2 - 4, -Math.random() * totalZ);
    scene.add(hill);
  }

  // Ballast bed ribbon + twin tracks (double broad gauge)
  const ballastMat = new THREE.MeshStandardMaterial({ color: '#8f8b7e', roughness: 0.98 });
  const sleeperMat = new THREE.MeshStandardMaterial({ color: '#c4beb2', roughness: 0.9 });
  const railMat = new THREE.MeshStandardMaterial({ color: '#cfd8dc', metalness: 0.8, roughness: 0.25 });
  const poleMat = new THREE.MeshStandardMaterial({ color: '#60707d', metalness: 0.6, roughness: 0.4 });
  const wireMat = new THREE.MeshBasicMaterial({ color: '#1e293b' });

  const steps = Math.floor(trackLength / 2.2);
  const sleeperGeo = new THREE.BoxGeometry(2.8, 0.14, 0.26);
  const railGeo = new THREE.BoxGeometry(0.11, 0.14, 2.35);
  const ballastGeo = new THREE.BoxGeometry(5.2, 0.38, 2.4);

  const sleeperInst = new THREE.InstancedMesh(sleeperGeo, sleeperMat, steps * 2);
  const railInst = new THREE.InstancedMesh(railGeo, railMat, steps * 4);
  const ballastInst = new THREE.InstancedMesh(ballastGeo, ballastMat, steps);
  const dummy = new THREE.Object3D();
  let si = 0, ri = 0, bi = 0;

  for (let i = 0; i < steps; i++) {
    const t = i / steps;
    const p = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    const yaw = Math.atan2(tan.x, tan.z);
    const right = new THREE.Vector3(tan.z, 0, -tan.x).normalize();

    // Ballast
    dummy.position.set(p.x + right.x * 2.6, p.y - 0.36, p.z + right.z * 2.6);
    dummy.rotation.set(0, yaw, 0);
    dummy.updateMatrix();
    ballastInst.setMatrixAt(bi++, dummy.matrix);

    // Sleepers + rails for both tracks (offset 0 and +5.2m)
    for (const ofs of [0, 5.2]) {
      const cx = p.x + right.x * ofs, cz = p.z + right.z * ofs;
      dummy.position.set(cx, p.y - 0.14, cz);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      sleeperInst.setMatrixAt(si++, dummy.matrix);
      for (const ro of [-0.84, 0.84]) {
        dummy.position.set(cx + right.x * ro, p.y - 0.02, cz + right.z * ro);
        dummy.updateMatrix();
        railInst.setMatrixAt(ri++, dummy.matrix);
      }
    }
  }
  ballastInst.receiveShadow = true;
  sleeperInst.receiveShadow = true;
  scene.add(ballastInst, sleeperInst, railInst);

  // OHE Electrification Masts & Wires every 48m
  const poleCount = Math.floor(trackLength / 48);
  const mastGeo = new THREE.BoxGeometry(0.18, 7.6, 0.22);
  const armGeo = new THREE.BoxGeometry(4.6, 0.12, 0.12);
  for (let i = 0; i <= poleCount; i++) {
    const t = i / Math.max(1, poleCount);
    const p = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    const yaw = Math.atan2(tan.x, tan.z);
    const right = new THREE.Vector3(tan.z, 0, -tan.x).normalize();
    for (const side of [-1, 1]) {
      const offset = side < 0 ? -3.1 : 8.3;
      const g = new THREE.Group();
      const mast = new THREE.Mesh(mastGeo, poleMat); mast.position.y = 3.5; mast.castShadow = true;
      const arm = new THREE.Mesh(armGeo, poleMat); arm.position.set(side < 0 ? 2.1 : -2.1, 6.2, 0);
      g.add(mast, arm);
      g.position.set(p.x + right.x * offset, p.y, p.z + right.z * offset);
      g.rotation.y = yaw;
      scene.add(g);
    }
  }
  for (const ofs of [0, 5.2]) {
    const wirePts = [];
    for (let i = 0; i <= 60; i++) {
      const t = i / 60;
      const p = curve.getPointAt(t), tan = curve.getTangentAt(t);
      const right = new THREE.Vector3(tan.z, 0, -tan.x).normalize();
      wirePts.push(new THREE.Vector3(p.x + right.x * ofs, p.y + 5.75, p.z + right.z * ofs));
    }
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(wirePts), wireMat));
  }

  // Lush trackside trees
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#6b4f35', roughness: 0.95 });
  const leafColors = ['#3d7a36', '#4c8e3d', '#2f6a3b', '#638f39'];
  for (let i = 0; i < (stationFocusOnly ? 45 : 160); i++) {
    const t = Math.random();
    const p = curve.getPointAt(t), tan = curve.getTangentAt(t);
    const right = new THREE.Vector3(tan.z, 0, -tan.x).normalize();
    const side = Math.random() > 0.5 ? 1 : -1;
    const dist = (side > 0 ? 28 : 16) + Math.random() * 55;
    const tx = p.x + right.x * side * dist, tz = p.z + right.z * side * dist;
    const h = 5 + Math.random() * 8;
    const g = new THREE.Group();
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, h * 0.55, 6), trunkMat);
    tr.position.y = h * 0.27;
    const lf = new THREE.Mesh(
      new THREE.DodecahedronGeometry(h * 0.36, 0),
      new THREE.MeshStandardMaterial({ color: leafColors[i % leafColors.length], roughness: 0.9 })
    );
    lf.position.y = h * 0.72; lf.castShadow = true;
    g.add(tr, lf);
    g.position.set(tx, p.y - 0.5, tz);
    scene.add(g);
  }

  // Build custom 3D Station Complexes at EVERY stop!
  stops.forEach((st, idx) => {
    const t = stationFocusOnly ? 0.5 : (stops.length === 1 ? 0.5 : 0.08 + (idx / (stops.length - 1)) * 0.84);
    st.t = t;
    buildStation3D(st, t);
  });
}

function buildStation3D(st, t) {
  const p = curve.getPointAt(t);
  const tan = curve.getTangentAt(t);
  const yaw = Math.atan2(tan.x, tan.z);

  const g = new THREE.Group();
  g.position.copy(p);
  g.rotation.y = yaw;

  const platMat = new THREE.MeshStandardMaterial({ color: '#c8bea8', roughness: 0.9 });
  const tactileMat = new THREE.MeshStandardMaterial({ color: '#f5c518', roughness: 0.8 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: '#1e5ea8', metalness: 0.3, roughness: 0.5 });
  const wallMat = new THREE.MeshStandardMaterial({ color: '#f5ead4', roughness: 0.85 });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#b44530', roughness: 0.7 });
  const winMat = new THREE.MeshStandardMaterial({ color: '#3b5d7a', emissive: '#ffcf6b', emissiveIntensity: 0 });
  const lampMat = new THREE.MeshStandardMaterial({ color: '#fff8cc', emissive: '#ffea8a', emissiveIntensity: 0.15 });
  windowMats.push(winMat); lampMats.push(lampMat);

  // Dual Platforms
  const p1 = new THREE.Mesh(new THREE.BoxGeometry(9.5, 1.35, 120), platMat); p1.position.set(11.6, 0.12, 0); p1.receiveShadow = true;
  const edge1 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 120), tactileMat); edge1.position.set(7.05, 0.82, 0);
  const p2 = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.35, 120), platMat); p2.position.set(-6.8, 0.12, 0); p2.receiveShadow = true;
  g.add(p1, edge1, p2);

  // Canopies + Lamps
  const c1 = new THREE.Mesh(new THREE.BoxGeometry(9.8, 0.32, 86), canopyMat); c1.position.set(12.2, 5.4, 0); c1.castShadow = true;
  g.add(c1);
  for (let z = -34; z <= 34; z += 17) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.28, 4.9, 0.28), new THREE.MeshStandardMaterial({ color: '#334155' }));
    col.position.set(12.2, 2.9, z);
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.18, 1.8), lampMat);
    bulb.position.set(12.2, 5.15, z);
    g.add(col, bulb);
  }

  // Grand Station Terminal Building + Heritage Dome
  const bldg = new THREE.Mesh(new THREE.BoxGeometry(10, 7.6, 40), wallMat); bldg.position.set(20.5, 3.8, 0); bldg.castShadow = true;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(11.2, 0.8, 41.2), trimMat); roof.position.set(20.5, 7.9, 0);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(3.8, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), trimMat);
  dome.position.set(20.5, 8.2, 0);
  g.add(bldg, roof, dome);
  for (let z = -15; z <= 15; z += 6) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.2, 1.8), winMat);
    w.position.set(15.45, 3.3, z);
    g.add(w);
  }

  // Foot Overbridge (FOB)
  const fobDeck = new THREE.Mesh(new THREE.BoxGeometry(24, 0.45, 3.2), new THREE.MeshStandardMaterial({ color: '#475569' }));
  fobDeck.position.set(2.5, 7.8, 22);
  const fobRoof = new THREE.Mesh(new THREE.BoxGeometry(24.6, 0.22, 3.6), canopyMat);
  fobRoof.position.set(2.5, 10.1, 22);
  g.add(fobDeck, fobRoof);

  // Iconic Indian Railways Yellow Station Nameboard with REAL NATIVE-LANGUAGE TEXT!
  const signTex = makeSignTexture(st.code, st.nameEn, st.nameNative);
  const signMat = new THREE.MeshBasicMaterial({ map: signTex });
  for (const sz of [-44, 44]) {
    const board = new THREE.Mesh(new THREE.BoxGeometry(6.8, 2.1, 0.22), signMat);
    board.position.set(10.6, 2.8, sz);
    const lPost = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.8, 0.2), new THREE.MeshStandardMaterial({ color: '#1e293b' }));
    lPost.position.set(7.6, 1.5, sz);
    const rPost = lPost.clone(); rPost.position.x = 13.6;
    g.add(board, lPost, rPost);
  }
  // Roof signboard facing the train
  const rSign = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.8, 13), signMat);
  rSign.position.set(15.5, 9.6, 0); rSign.rotation.y = Math.PI / 2;
  g.add(rSign);

  // Colour-light signal masts
  for (const end of [-1, 1]) {
    const mast = new THREE.Mesh(new THREE.BoxGeometry(0.22, 6.8, 0.22), new THREE.MeshStandardMaterial({ color: '#334155' }));
    mast.position.set(-2.9, 3.2, end * 68);
    const sMat = new THREE.MeshBasicMaterial({ color: end > 0 ? '#22c55e' : '#ef4444' });
    signalMats.push(sMat);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 10), sMat);
    bulb.position.set(-2.9, 6.2, end * 68);
    g.add(mast, bulb);
  }

  scene.add(g);
}

function buildTrain() {
  trainGroup = new THREE.Group();
  const bodyColor = isVande ? '#f1f5f9' : '#c02825';
  const stripeColor = isVande ? '#145bf1' : '#e2e8f0';
  const roofColor = '#cbd5e1';
  const underMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.7 });
  const wMat = new THREE.MeshStandardMaterial({ color: '#1e3a5f', emissive: '#ffdf88', emissiveIntensity: 0.08, roughness: 0.2, metalness: 0.5 });
  windowMats.push(wMat);

  const count = 9;
  for (let i = 0; i < count; i++) {
    const cg = new THREE.Group();
    const isLoco = i === 0;
    const len = isLoco ? 19.5 : 22;

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(3.15, 2.9, len),
      new THREE.MeshStandardMaterial({ color: isLoco && !isVande ? '#f3f1de' : bodyColor, roughness: 0.38, metalness: 0.25 })
    );
    body.position.y = 2.45; body.castShadow = true;

    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(3.22, isLoco ? 0.55 : 0.75, len + 0.05),
      new THREE.MeshStandardMaterial({ color: isLoco && !isVande ? '#dc2626' : stripeColor, roughness: 0.4 })
    );
    stripe.position.y = isLoco ? 2.1 : 1.5;

    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.35, len - 0.3), new THREE.MeshStandardMaterial({ color: roofColor, metalness: 0.4, roughness: 0.5 }));
    roof.position.y = 4.02;

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.65, len), underMat);
    chassis.position.y = 0.85;

    cg.add(body, stripe, roof, chassis);

    // Aerodynamic nose for Vande Bharat
    if (isLoco && isVande) {
      const nose = new THREE.Mesh(
        new THREE.BoxGeometry(2.9, 2.2, 2.6),
        new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.3, metalness: 0.25 })
      );
      nose.position.set(0, 2.1, len / 2 + 1.1);
      nose.rotation.x = 0.18;
      cg.add(nose);
    }

    // Glowing Headlight + Beam Cone on Loco
    if (isLoco) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.38, 0.2), new THREE.MeshBasicMaterial({ color: '#fff8c5' }));
      lamp.position.set(0, 3.3, len / 2 + (isVande ? 2.2 : 0.1));
      cg.add(lamp);

      headLight = new THREE.SpotLight('#fff3b8', 0, 120, Math.PI / 5, 0.6, 1.2);
      headLight.position.set(0, 3.3, len / 2 + 1);
      headLight.target.position.set(0, 0, len / 2 + 45);
      cg.add(headLight, headLight.target);

      headCone = new THREE.Mesh(
        new THREE.ConeGeometry(7.5, 42, 16, 1, true),
        new THREE.MeshBasicMaterial({ color: '#fff3a8', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
      );
      headCone.rotation.x = -Math.PI / 2;
      headCone.position.set(0, 2.2, len / 2 + 22);
      cg.add(headCone);
    }

    // Side Windows
    if (!isLoco) {
      for (let z = -8; z <= 8; z += 2.6) {
        for (const s of [-1, 1]) {
          const win = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.9, 1.8), wMat);
          win.position.set(s * 1.59, 2.85, z);
          cg.add(win);
        }
      }
    }

    trainGroup.add(cg);
    coaches.push({ g: cg, offset: i === 0 ? 0 : 21 + (i - 1) * 23.2 });
  }
  scene.add(trainGroup);
}

function applyTOD(mode) {
  tod = mode;
  document.querySelectorAll('[data-tod]').forEach(b => b.classList.toggle('active', b.dataset.tod === mode));
  if (mode === 'night') {
    scene.background.set('#0a1529'); scene.fog.color.set('#0d1a33'); scene.fog.density = 0.0028;
    hemiLight.intensity = 0.25; sunLight.intensity = 0.2; sunLight.color.set('#93b4ff');
    windowMats.forEach(m => m.emissiveIntensity = 1.6);
    lampMats.forEach(m => m.emissiveIntensity = 2.0);
    if (headLight) headLight.intensity = 8;
    if (headCone) headCone.material.opacity = 0.12;
  } else if (mode === 'sunset') {
    scene.background.set('#e5986e'); scene.fog.color.set('#e8a880'); scene.fog.density = 0.0024;
    hemiLight.intensity = 0.65; sunLight.intensity = 1.6; sunLight.color.set('#ffbe78');
    windowMats.forEach(m => m.emissiveIntensity = 0.85);
    lampMats.forEach(m => m.emissiveIntensity = 1.1);
    if (headLight) headLight.intensity = 3;
    if (headCone) headCone.material.opacity = 0.06;
  } else {
    scene.background.set('#8ec5f5'); scene.fog.color.set('#b9dcf8'); scene.fog.density = 0.0019;
    hemiLight.intensity = 0.95; sunLight.intensity = 2.15; sunLight.color.set('#fff6df');
    windowMats.forEach(m => m.emissiveIntensity = 0.05);
    lampMats.forEach(m => m.emissiveIntensity = 0.1);
    if (headLight) headLight.intensity = 0;
    if (headCone) headCone.material.opacity = 0;
  }
}

function updateTrainTransform(t) {
  let leadPos = null, leadTan = null;
  for (const c of coaches) {
    const u = Math.max(0.001, Math.min(0.999, t - c.offset / trackLength));
    const p = curve.getPointAt(u);
    const tan = curve.getTangentAt(u);
    c.g.position.copy(p);
    c.g.lookAt(p.x + tan.x, p.y + tan.y, p.z + tan.z);
    if (!leadPos) { leadPos = p; leadTan = tan; }
  }
  return { leadPos, leadTan };
}

function updateCameraForMode(leadPos, leadTan) {
  if (!leadPos || camMode === 'free') return;
  const right = new THREE.Vector3(leadTan.z, 0, -leadTan.x).normalize();
  if (camMode === 'chase') {
    const tgt = leadPos.clone().addScaledVector(leadTan, 6);
    camera.position.lerp(leadPos.clone().addScaledVector(leadTan, -34).addScaledVector(right, 16).add(new THREE.Vector3(0, 12, 0)), 0.08);
    controls.target.lerp(tgt.add(new THREE.Vector3(0, 2.5, 0)), 0.12);
  } else if (camMode === 'side') {
    camera.position.lerp(leadPos.clone().addScaledVector(right, 34).add(new THREE.Vector3(0, 8, 0)), 0.08);
    controls.target.lerp(leadPos.clone().add(new THREE.Vector3(0, 2.5, 0)), 0.12);
  } else if (camMode === 'cab') {
    camera.position.lerp(leadPos.clone().addScaledVector(leadTan, 11.5).add(new THREE.Vector3(0, 3.6, 0)), 0.2);
    controls.target.lerp(leadPos.clone().addScaledVector(leadTan, 75).add(new THREE.Vector3(0, 2.8, 0)), 0.2);
  } else if (camMode === 'aerial') {
    camera.position.lerp(leadPos.clone().addScaledVector(leadTan, -55).addScaledVector(right, 65).add(new THREE.Vector3(0, 68, 0)), 0.06);
    controls.target.lerp(leadPos.clone().add(new THREE.Vector3(0, 2, 0)), 0.1);
  } else if (camMode === 'station') {
    const near = stops.reduce((a, b) => Math.abs(b.t - progress) < Math.abs(a.t - progress) ? b : a, stops[0]);
    const sp = curve.getPointAt(near.t);
    const stTan = curve.getTangentAt(near.t);
    const stR = new THREE.Vector3(stTan.z, 0, -stTan.x).normalize();
    camera.position.lerp(sp.clone().addScaledVector(stR, -30).addScaledVector(stTan, -44).add(new THREE.Vector3(0, 17, 0)), 0.07);
    controls.target.lerp(sp.clone().addScaledVector(stR, 12).add(new THREE.Vector3(0, 3.5, 0)), 0.1);
  }
}

async function fetchWeather(lat, lon) {
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&current=temperature_2m,wind_speed_10m,weather_code&timezone=Asia%2FKolkata`, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) return;
    const d = await r.json(); if (!d.current) return;
    const c = d.current, ic = c.weather_code >= 95 ? '⛈' : c.weather_code >= 51 ? '🌧' : c.weather_code >= 45 ? '🌫' : c.weather_code >= 2 ? '⛅' : '☀';
    const el = $('#weatherPill');
    el.textContent = `${ic} ${Math.round(c.temperature_2m)}°C · ${Math.round(c.wind_speed_10m)} km/h`;
    el.hidden = false;
  } catch {}
}

async function fetchLiveIfAvailable() {
  const box = $('#liveStatusBox');
  // Try custom FastAPI backend if configured
  if (apiBase && !stationFocusOnly) {
    try {
      const r = await fetch(`${apiBase}/api/live?train=${encodeURIComponent(trainParam)}`, { signal: AbortSignal.timeout(7000) });
      if (r.ok) {
        const d = await r.json();
        if (d.summary || d.code) {
          box.innerHTML = `<strong><span class="dot" style="display:inline-block;margin-right:5px"></span>LIVE NTES STATUS</strong>${d.summary || d.name}<br><small style="opacity:.85">${d.at || ''} · ${d.delay === 0 ? 'On Time' : d.delay ? d.delay + ' min late' : ''}</small>`;
          box.hidden = false;
          if (d.km && trainInfo?.[6] > 0) progress = Math.min(0.95, Math.max(0.05, d.km / trainInfo[6]));
          return;
        }
      }
    } catch {}
  }
  // Fallback to Karnata's bundled live reports.json / /rail/status
  for (const u of ['/rail/status', 'reports.json']) {
    try {
      const r = await fetch(u, { cache: 'no-store', signal: AbortSignal.timeout(4500) });
      if (!r.ok) continue;
      const d = await r.json();
      const rep = d.reports?.[trainParam];
      if (rep) {
        box.innerHTML = `<strong>${rep.ended ? '✓ NTES Verified · Arrived' : '● NTES Live Report'}</strong>${rep.summary}<br><small style="opacity:.85">${rep.at.slice(0, 10)} · ${rep.at.slice(11, 16)} IST</small>`;
        box.hidden = false;
        return;
      }
    } catch {}
  }
}

async function boot() {
  initThree();
  const [stations, trains] = await Promise.all([
    fetch('india_stations.json').then(r => r.json()),
    fetch('india_trains.json').then(r => r.json())
  ]);
  const stMap = new Map(stations.map(s => [s[0], s]));

  if (stationParam && stMap.has(stationParam)) {
    stationFocusOnly = true;
    const s = stMap.get(stationParam);
    stops = [{ code: s[0], nameEn: s[1], nameNative: s[2] || '' }];
    $('#tTitle').textContent = `${s[2] ? s[2] + ' · ' : ''}${s[1]}`;
    $('#tSub').textContent = `${s[0]} · ${s[5] || 'India'} · 3D Station View`;
    camMode = 'station';
    document.querySelectorAll('[data-cam]').forEach(b => b.classList.toggle('active', b.dataset.cam === 'station'));
    progress = 0.5; playing = false; $('#playBtn').textContent = '▶';
    fetchWeather(s[3], s[4]);
  } else {
    trainInfo = trains.find(t => t[0] === trainParam) || trains.find(t => t[0] === '20661') || trains[0];
    isVande = trainInfo[9] === 'VB' || /vande/i.test(trainInfo[1]);
    const fs = stMap.get(trainInfo[2]) || [trainInfo[2], trainInfo[2], '', 12.97, 77.59];
    const ts = stMap.get(trainInfo[3]) || [trainInfo[3], trainInfo[3], '', 15.44, 75.01];
    stops = [
      { code: fs[0], nameEn: fs[1], nameNative: fs[2] || '' },
      { code: ts[0], nameEn: ts[1], nameNative: ts[2] || '' }
    ];
    // Insert intermediate landmark stops if known Karnataka route or sample stops along corridor
    if (fs[3] && ts[3]) {
      const midCandidates = stations.filter(s =>
        s[2] && s[0] !== fs[0] && s[0] !== ts[0] &&
        s[3] > Math.min(fs[3], ts[3]) && s[3] < Math.max(fs[3], ts[3]) &&
        s[4] > Math.min(fs[4], ts[4]) - 0.8 && s[4] < Math.max(fs[4], ts[4]) + 0.8
      ).slice(0, 3);
      if (midCandidates.length) {
        stops = [stops[0], ...midCandidates.map(m => ({ code: m[0], nameEn: m[1], nameNative: m[2] })), stops[1]];
      }
      fetchWeather((fs[3] + ts[3]) / 2, (fs[4] + ts[4]) / 2);
    }
    $('#tTitle').textContent = `${trainInfo[0]} · ${trainInfo[1]}`;
    $('#tSub').textContent = `${fs[2] || fs[1]} → ${ts[2] || ts[1]} · ${trainInfo[6] || '-'} km`;
  }

  buildWorldGeometry();
  buildTrain();
  applyTOD('day');
  await fetchLiveIfAvailable();

  // Wire UI
  $('#playBtn').onclick = () => { playing = !playing; $('#playBtn').textContent = playing ? '❚❚' : '▶'; };
  $('#speedBtn').onclick = () => { simSpeed = simSpeed === 1 ? 2 : simSpeed === 2 ? 5 : 1; $('#speedBtn').textContent = simSpeed + '×'; };
  $('#seek').oninput = e => { progress = Number(e.target.value) / 1000; };
  document.querySelectorAll('[data-tod]').forEach(b => b.onclick = () => applyTOD(b.dataset.tod));
  document.querySelectorAll('[data-cam]').forEach(b => b.onclick = () => {
    camMode = b.dataset.cam;
    document.querySelectorAll('[data-cam]').forEach(x => x.classList.toggle('active', x === b));
  });
  controls.addEventListener('start', () => {
    if (camMode !== 'free') {
      camMode = 'free';
      document.querySelectorAll('[data-cam]').forEach(x => x.classList.remove('active'));
    }
  });

  $('#loading').classList.add('hide');

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, clock.getDelta());
    if (playing && !stationFocusOnly) {
      progress += dt * 0.012 * simSpeed;
      if (progress > 0.995) progress = 0.03;
      $('#seek').value = Math.round(progress * 1000);
    }
    const { leadPos, leadTan } = updateTrainTransform(progress);
    updateCameraForMode(leadPos, leadTan);
    controls.update();
    renderer.render(scene, camera);

    if (trainInfo) {
      const dist = trainInfo[6] || 300;
      $('#kmLabel').textContent = `${Math.round(dist * progress)} / ${dist} km`;
      $('#speedLabel').textContent = playing ? `${isVande ? 118 : 88} km/h` : 'Paused';
      const nxt = stops.find(s => s.t >= progress) || stops[stops.length - 1];
      $('#nextStLabel').textContent = `Next: ${nxt.nameNative || nxt.nameEn} (${nxt.code})`;
    }
  }
  animate();
}

boot().catch(err => {
  console.error(err);
  $('#loading').textContent = '3D Scene failed to load. Please reload.';
});
