/* ==========================================================================
   Karnata.in — Zero-Dependency Interactive 3D Perspective Chamber Engine
   100% self-contained (zero CDN, zero WebGL failures, 60 FPS on all devices).
   Renders full 3D Lok Sabha (543/816) & Karnataka Vidhana Sabha (224/336):
   - Concentric stepped 3D amphitheater tiers & gold floor inlays
   - Architectural dome colonnade pillars & overhead gold crown ring
   - Speaker's raised podium, royal throne & volumetric golden spotlight cone
   - 543/816 or 224/336 depth-sorted glowing 3D seats with specular tops
   - Floating golden dust embers, 360° drag-to-orbit, scroll zoom & 4 cameras
   ========================================================================== */
window.DELIM_3D = (function () {

  function initChamber(opts) {
    const container = document.getElementById(opts.containerId);
    if (!container) return null;

    const isLS = opts.house === 'lok_sabha';
    let currentSeats = opts.initialSeats || (isLS ? 816 : 336);
    let highlightMode = opts.initialHighlight || (isLS ? 'karnataka' : 'bengaluru');
    let autoOrbit = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const canvas = document.createElement('canvas');
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.cursor = 'grab';
    container.innerHTML = '';
    container.appendChild(canvas);
    const ctx = canvas.getContext('2d');

    let W = 960, H = 540, DPR = Math.min(window.devicePixelRatio || 1, 2);
    function resize() {
      W = container.clientWidth || 960;
      H = container.clientHeight || 540;
      canvas.width = Math.round(W * DPR);
      canvas.height = Math.round(H * DPR);
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    }
    resize();
    window.addEventListener('resize', resize);

    /* Camera Spherical Coordinates */
    const cam = {
      theta: 0.38,
      phi: 0.72,
      radius: isLS ? 36 : 31,
      tTheta: 0.38,
      tPhi: 0.72,
      tRadius: isLS ? 36 : 31,
      lookY: 2.0,
      tLookY: 2.0
    };

    /* 3D Projection Math (Right-handed Y-up) */
    function getCameraBasis() {
      const cx = Math.sin(cam.theta) * Math.sin(cam.phi) * cam.radius;
      const cy = Math.cos(cam.phi) * cam.radius + 2.2;
      const cz = Math.cos(cam.theta) * Math.sin(cam.phi) * cam.radius + 2.8;
      const tx = 0, ty = cam.lookY, tz = 3.0;

      // Forward vector F = normalize(target - cam)
      let fx = tx - cx, fy = ty - cy, fz = tz - cz;
      const fl = Math.hypot(fx, fy, fz) || 1;
      fx /= fl; fy /= fl; fz /= fl;

      // Right vector R = normalize(F x Up(0,1,0)) = (-fz, 0, fx)
      let rx = -fz, ry = 0, rz = fx;
      const rl = Math.hypot(rx, ry, rz) || 1;
      rx /= rl; rz /= rl;

      // True Up vector U = R x F
      const ux = ry * fz - rz * fy;
      const uy = rz * fx - rx * fz;
      const uz = rx * fy - ry * fx;

      const fov = Math.min(W, H) * 0.92;
      return { cx, cy, cz, fx, fy, fz, rx, ry, rz, ux, uy, uz, fov };
    }

    function project(x, y, z, b) {
      const dx = x - b.cx, dy = y - b.cy, dz = z - b.cz;
      const px = dx * b.rx + dy * b.ry + dz * b.rz;
      const py = dx * b.ux + dy * b.uy + dz * b.uz;
      const pz = dx * b.fx + dy * b.fy + dz * b.fz;
      if (pz <= 1.2) return null;
      const s = b.fov / pz;
      return { x: W * 0.5 + px * s, y: H * 0.52 - py * s, z: pz, s };
    }

    /* Pre-generate Architectural Pillars & Floating Embers */
    const pillars = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      pillars.push({ x: Math.cos(a) * 26.5, z: Math.sin(a) * 26.5 });
    }
    const embers = Array.from({ length: 75 }, () => {
      const a = Math.random() * Math.PI * 2;
      const r = 2 + Math.random() * 23;
      return { x: Math.cos(a) * r, y: 1 + Math.random() * 14, z: Math.sin(a) * r, sp: 0.25 + Math.random() * 0.5, ph: Math.random() * 6.28 };
    });

    /* Build 3D Seat Coordinates */
    let seats = [];
    function rebuildSeats() {
      const total = currentSeats;
      const rows = isLS ? (total > 600 ? 12 : 9) : (total > 260 ? 9 : 7);
      const radii = [];
      for (let r = 0; r < rows; r++) radii.push(7.2 + r * 1.48);
      const sumR = radii.reduce((a, b) => a + b, 0);
      const counts = radii.map(r => Math.max(1, Math.round((r / sumR) * total)));
      let diff = total - counts.reduce((a, b) => a + b, 0);
      for (let i = counts.length - 1; diff !== 0; i = (i - 1 + counts.length) % counts.length) {
        if (diff > 0) { counts[i]++; diff--; }
        else if (counts[i] > 1) { counts[i]--; diff++; }
      }

      const pts = [];
      counts.forEach((cnt, rIdx) => {
        const rad = radii[rIdx];
        const y = 0.7 + rIdx * 0.44;
        for (let j = 0; j < cnt; j++) {
          const ang = (j / Math.max(1, cnt - 1)) * Math.PI;
          pts.push({ x: Math.cos(ang) * rad, y, z: Math.sin(ang) * rad, ang, row: rIdx });
        }
      });
      pts.sort((a, b) => a.ang - b.ang);

      let hlCount = 0;
      let hlCol = '#fbbf24', hlGlow = 'rgba(251,191,36,0.55)';
      let baseCol = isLS ? '#14b8a6' : '#dc2626';

      if (isLS) {
        if (highlightMode === 'karnataka') { hlCount = total === 543 ? 28 : 42; hlCol = '#fbbf24'; hlGlow = 'rgba(251,191,36,0.65)'; }
        else if (highlightMode === 'women') { hlCount = total === 543 ? 74 : 272; hlCol = '#f472b6'; hlGlow = 'rgba(244,114,182,0.55)'; baseCol = '#334155'; }
        else if (highlightMode === 'south') { hlCount = total === 543 ? 129 : 195; hlCol = '#34d399'; hlGlow = 'rgba(52,211,153,0.55)'; baseCol = '#334155'; }
        else if (highlightMode === 'majority') { hlCount = Math.floor(total / 2) + 1; hlCol = '#38bdf8'; hlGlow = 'rgba(56,189,248,0.5)'; baseCol = '#475569'; }
      } else {
        if (highlightMode === 'bengaluru') { hlCount = total === 224 ? 28 : 53; hlCol = '#fbbf24'; hlGlow = 'rgba(251,191,36,0.65)'; }
        else if (highlightMode === 'women') { hlCount = total === 224 ? 10 : 112; hlCol = '#f472b6'; hlGlow = 'rgba(244,114,182,0.55)'; baseCol = '#334155'; }
        else if (highlightMode === 'majority') { hlCount = Math.floor(total / 2) + 1; hlCol = '#34d399'; hlGlow = 'rgba(52,211,153,0.55)'; baseCol = '#475569'; }
        else if (highlightMode === 'scst') { hlCount = total === 224 ? 51 : 81; hlCol = '#fb923c'; hlGlow = 'rgba(251,146,60,0.55)'; baseCol = '#334155'; }
      }

      seats = pts.map((p, idx) => ({
        x: p.x, y: p.y, z: p.z,
        hl: idx < hlCount,
        col: idx < hlCount ? hlCol : baseCol,
        glow: idx < hlCount ? hlGlow : null
      }));
    }
    rebuildSeats();

    /* Helper: Draw 3D Circle/Arc Ring */
    function drawRing(radius, y, startAng, endAng, strokeStyle, lineWidth, b) {
      const segs = 56;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= segs; i++) {
        const a = startAng + (i / segs) * (endAng - startAng);
        const p = project(Math.cos(a) * radius, y, Math.sin(a) * radius, b);
        if (!p) { started = false; continue; }
        if (!started) { ctx.moveTo(p.x, p.y); started = true; }
        else ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }

    /* Main 60FPS Render Frame */
    let t = 0;
    function render() {
      // 1. Atmospheric Chamber Backdrop Gradient
      const bg = ctx.createRadialGradient(W * 0.5, H * 0.35, 30, W * 0.5, H * 0.5, Math.max(W, H) * 0.72);
      if (isLS) {
        bg.addColorStop(0, '#102d2a');
        bg.addColorStop(0.5, '#07141a');
        bg.addColorStop(1, '#04080d');
      } else {
        bg.addColorStop(0, '#331512');
        bg.addColorStop(0.5, '#170a09');
        bg.addColorStop(1, '#090404');
      }
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      const b = getCameraBasis();

      // 2. Solid 3D Chamber Floor Disc & Stepped Amphitheater Risers
      const floorPts = [];
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        const p = project(Math.cos(a) * 26.5, 0, Math.sin(a) * 26.5, b);
        if (p) floorPts.push(p);
      }
      if (floorPts.length > 8) {
        ctx.beginPath();
        ctx.moveTo(floorPts[0].x, floorPts[0].y);
        for (let i = 1; i < floorPts.length; i++) ctx.lineTo(floorPts[i].x, floorPts[i].y);
        ctx.closePath();
        ctx.fillStyle = isLS ? 'rgba(9, 44, 38, 0.72)' : 'rgba(58, 18, 16, 0.72)';
        ctx.fill();
      }
      [6.2, 11.2, 17.2, 24.8].forEach((r, idx) => {
        drawRing(r, 0, 0, Math.PI * 2, idx === 3 ? 'rgba(234,179,8,0.42)' : 'rgba(234,179,8,0.2)', idx === 3 ? 2.0 : 1.1, b);
      });
      const numTiers = isLS ? (currentSeats > 600 ? 12 : 9) : (currentSeats > 260 ? 9 : 7);
      for (let r = 0; r < numTiers; r++) {
        const rad = 7.2 + r * 1.48;
        const y = 0.35 + r * 0.44;
        drawRing(rad, y, -0.04, Math.PI + 0.04, isLS ? 'rgba(45,212,191,0.28)' : 'rgba(251,191,36,0.28)', 1.4, b);
      }

      // 3. Overhead Golden Dome Ring & Architectural Colonnade Pillars
      drawRing(26.5, 16.0, 0, Math.PI * 2, 'rgba(250,204,21,0.38)', 2.4, b);
      drawRing(18.0, 18.8, 0, Math.PI * 2, 'rgba(250,204,21,0.18)', 1.2, b);
      pillars.forEach(pl => {
        const bot = project(pl.x, 0, pl.z, b);
        const top = project(pl.x, 16.0, pl.z, b);
        if (!bot || !top) return;
        const alpha = Math.max(0.08, Math.min(0.45, 12 / bot.z));
        ctx.beginPath();
        ctx.moveTo(bot.x, bot.y);
        ctx.lineTo(top.x, top.y);
        ctx.strokeStyle = isLS ? `rgba(148,163,184,${alpha})` : `rgba(217,119,6,${alpha})`;
        ctx.lineWidth = Math.max(1.5, bot.s * 0.45);
        ctx.stroke();
        // Gold pillar capital
        ctx.fillStyle = `rgba(251,191,36,${alpha * 1.4})`;
        ctx.beginPath();
        ctx.arc(top.x, top.y, Math.max(2, top.s * 0.42), 0, Math.PI * 2);
        ctx.fill();
      });

      // 4. Volumetric Gold Spotlight Cone on Speaker's Podium
      const podTop = project(0, 1.8, -2.5, b);
      const podBeamHi = project(0, 17.5, -2.5, b);
      if (podTop && podBeamHi) {
        const coneGrad = ctx.createLinearGradient(podBeamHi.x, podBeamHi.y, podTop.x, podTop.y);
        coneGrad.addColorStop(0, 'rgba(253,224,71,0.0)');
        coneGrad.addColorStop(0.55, 'rgba(253,224,71,0.09)');
        coneGrad.addColorStop(1, 'rgba(251,191,36,0.24)');
        const spread = Math.max(24, podTop.s * 3.8);
        ctx.fillStyle = coneGrad;
        ctx.beginPath();
        ctx.moveTo(podBeamHi.x - spread * 0.25, podBeamHi.y);
        ctx.lineTo(podBeamHi.x + spread * 0.25, podBeamHi.y);
        ctx.lineTo(podTop.x + spread, podTop.y + 8);
        ctx.lineTo(podTop.x - spread, podTop.y + 8);
        ctx.closePath();
        ctx.fill();
      }

      // 5. Depth-Sort All 3D Objects (Speaker's Podium + All 3D Seats)
      const drawList = [];

      // Speaker's Podium & Royal Throne
      const podCenter = project(0, 1.0, -2.5, b);
      if (podCenter) {
        drawList.push({ type: 'podium', z: podCenter.z, p: podCenter });
      }

      // All 3D Seats
      for (let i = 0; i < seats.length; i++) {
        const s = seats[i];
        const p = project(s.x, s.y, s.z, b);
        if (p) drawList.push({ type: 'seat', z: p.z, p, s });
      }

      // Sort back-to-front (Painter's Algorithm)
      drawList.sort((aItem, bItem) => bItem.z - aItem.z);

      for (let i = 0; i < drawList.length; i++) {
        const item = drawList[i];
        if (item.type === 'podium') {
          const p = item.p;
          const rw = Math.max(16, p.s * 3.1);
          const rh = Math.max(8, p.s * 1.25);
          // Podium ellipse
          ctx.fillStyle = isLS ? '#0f2933' : '#451a03';
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.ellipse(p.x, p.y, rw, rh, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          // Speaker's Chair & Glowing Golden Emblem
          const chairTop = project(0, 4.2, -3.1, b);
          if (chairTop) {
            ctx.fillStyle = isLS ? '#0f766e' : '#991b1b';
            ctx.strokeStyle = '#fde047';
            ctx.lineWidth = 1.2;
            const cw = rw * 0.46;
            const ch = Math.max(12, p.y - chairTop.y);
            ctx.fillRect(chairTop.x - cw * 0.5, chairTop.y, cw, ch);
            ctx.strokeRect(chairTop.x - cw * 0.5, chairTop.y, cw, ch);
            // Glowing Crown Emblem
            const pulse = 1 + Math.sin(t * 3) * 0.14;
            ctx.fillStyle = 'rgba(253,224,71,0.35)';
            ctx.beginPath();
            ctx.arc(chairTop.x, chairTop.y - 6, Math.max(7, chairTop.s * 0.85 * pulse), 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#fde047';
            ctx.beginPath();
            ctx.arc(chairTop.x, chairTop.y - 6, Math.max(4, chairTop.s * 0.44 * pulse), 0, Math.PI * 2);
            ctx.fill();
            // Floating 3D Label above Speaker's Throne
            ctx.font = '700 11px "Anek Kannada", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillStyle = '#fef08a';
            ctx.fillText(isLS ? '🏛️ ಸ್ಪೀಕರ್ ಪೀಠ' : '🏰 ಸಭಾಧ್ಯಕ್ಷರ ಪೀಠ', chairTop.x, chairTop.y - 16);
          }
        } else {
          const { p, s } = item;
          const w = Math.max(3.6, p.s * 0.58);
          const h = Math.max(4.4, p.s * 0.78);
          if (s.hl) {
            ctx.fillStyle = s.glow;
            ctx.beginPath();
            ctx.arc(p.x, p.y - h * 0.35, w * 1.15, 0, Math.PI * 2);
            ctx.fill();
          }
          // 3D Seat Base Shadow
          ctx.fillStyle = 'rgba(0,0,0,0.45)';
          ctx.fillRect(p.x - w * 0.5 + 1, p.y - h * 0.25, w, h * 0.3);
          // 3D Seat Backrest + Cushion
          ctx.fillStyle = s.col;
          ctx.fillRect(p.x - w * 0.5, p.y - h, w, h);
          // Specular top rim for crisp 3D depth
          ctx.fillStyle = s.hl ? '#fef9c3' : 'rgba(255,255,255,0.42)';
          ctx.fillRect(p.x - w * 0.5, p.y - h, w, Math.max(1.3, h * 0.24));
        }
      }

      // 6. Floating Golden Embers
      ctx.fillStyle = 'rgba(253, 230, 138, 0.55)';
      embers.forEach(em => {
        const ey = (em.y + t * em.sp) % 15 + 0.8;
        const ex = em.x + Math.sin(t + em.ph) * 0.4;
        const ep = project(ex, ey, em.z, b);
        if (!ep) return;
        const r = Math.max(0.8, ep.s * 0.08);
        ctx.beginPath();
        ctx.arc(ep.x, ep.y, r, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    /* Pointer Drag-to-Orbit & Wheel Zoom */
    let dragging = false, lx = 0, ly = 0;
    canvas.addEventListener('pointerdown', (e) => {
      dragging = true; lx = e.clientX; ly = e.clientY;
      autoOrbit = false;
      canvas.style.cursor = 'grabbing';
    });
    window.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      cam.tTheta -= (e.clientX - lx) * 0.008;
      cam.tPhi = Math.max(0.2, Math.min(1.36, cam.tPhi - (e.clientY - ly) * 0.006));
      lx = e.clientX; ly = e.clientY;
    });
    window.addEventListener('pointerup', () => {
      dragging = false;
      canvas.style.cursor = 'grab';
    });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      cam.tRadius = Math.max(15, Math.min(54, cam.tRadius + e.deltaY * 0.025));
    }, { passive: false });

    /* Visibility-Gated 60 FPS Loop */
    let visible = true;
    const io = new IntersectionObserver((entries) => {
      visible = entries[0].isIntersecting;
    }, { threshold: 0.02 });
    io.observe(container);

    function tick() {
      requestAnimationFrame(tick);
      if (!visible) return;
      t += 0.014;
      if (autoOrbit) cam.tTheta += 0.004;
      cam.theta += (cam.tTheta - cam.theta) * 0.09;
      cam.phi += (cam.tPhi - cam.phi) * 0.09;
      cam.radius += (cam.tRadius - cam.radius) * 0.09;
      cam.lookY += (cam.tLookY - cam.lookY) * 0.09;
      render();
    }
    tick();

    return {
      setSeats(n) { currentSeats = n; rebuildSeats(); },
      setHighlight(mode) { highlightMode = mode; rebuildSeats(); },
      setCamera(preset) {
        autoOrbit = false;
        if (preset === 'orbit') { autoOrbit = true; cam.tPhi = 0.72; cam.tRadius = isLS ? 36 : 31; cam.tLookY = 2.0; }
        else if (preset === 'drone') { cam.tTheta = 0; cam.tPhi = 0.24; cam.tRadius = isLS ? 43 : 37; cam.tLookY = 0; }
        else if (preset === 'speaker') { cam.tTheta = Math.PI; cam.tPhi = 1.2; cam.tRadius = 16; cam.tLookY = 3.0; }
        else if (preset === 'gallery') { cam.tTheta = 0.68; cam.tPhi = 0.88; cam.tRadius = isLS ? 28 : 24; cam.tLookY = 2.3; }
      }
    };
  }

  return { initChamber };
})();
