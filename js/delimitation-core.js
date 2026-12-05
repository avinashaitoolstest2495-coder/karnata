/* ==========================================================================
   Karnata.in — Shared Delimitation Interactive Engine
   Scroll fallback, Hemicycle renderer, Pan/Zoom GIS Maps, Accordion Toggle
   ========================================================================== */
window.DELIM_CORE = (function () {
  const NS = 'http://www.w3.org/2000/svg';

  function svgEl(tag, attrs) {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v);
    return e;
  }

  function fmtIN(n) {
    return Number(n).toLocaleString('en-IN');
  }

  function fmtCr(n) {
    return (n / 1e7).toFixed(2) + ' ಕೋಟಿ';
  }

  function fmtLakh(n) {
    return (n / 1e5).toFixed(2) + ' ಲಕ್ಷ';
  }

  /* Scroll Progress Fallback (modern-web-guidance: scroll-progress-indicator) */
  function initScrollProgress() {
    const bar = document.getElementById('scroll-progress');
    if (!bar) return;
    if (window.CSS && CSS.supports && CSS.supports('animation-timeline', 'scroll()')) return;
    let ticking = false;
    window.addEventListener('scroll', () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const scrollable = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        const pct = Math.min(1, Math.max(0, window.scrollY / scrollable));
        bar.style.transform = `scaleX(${pct})`;
        ticking = false;
      });
    }, { passive: true });
  }

  /* Accessible Accordion Expand/Collapse All (modern-web-guidance: accordion) */
  function initAccordions() {
    document.querySelectorAll('.accordion').forEach(section => {
      const btn = section.querySelector('.accordion-toggle-all');
      if (!btn) return;
      const items = () => Array.from(section.querySelectorAll(':scope > details'));
      btn.addEventListener('click', () => {
        const expand = btn.getAttribute('aria-expanded') !== 'true';
        items().forEach(d => { d.open = expand; });
        btn.setAttribute('aria-expanded', String(expand));
      });
      section.addEventListener('toggle', (e) => {
        if (!e.target.matches('.accordion > details')) return;
        const allOpen = items().every(d => d.open);
        btn.setAttribute('aria-expanded', String(allOpen));
      }, true);
    });
  }

  /* Reusable Floating Tooltip */
  let tipEl = null;
  function getTip() {
    if (!tipEl) {
      tipEl = document.createElement('div');
      tipEl.className = 'dl-tip';
      document.body.appendChild(tipEl);
    }
    return tipEl;
  }
  function showTip(evt, html) {
    const t = getTip();
    t.innerHTML = html;
    t.style.opacity = '1';
    const x = Math.min(window.innerWidth - 270, Math.max(10, evt.clientX + 14));
    const y = Math.min(window.innerHeight - 130, Math.max(10, evt.clientY - 10));
    t.style.left = x + 'px';
    t.style.top = y + 'px';
  }
  function hideTip() {
    if (tipEl) tipEl.style.opacity = '0';
  }

  /* Hemicycle Seat Visualizer (supports Women / Highlight / Total seats) */
  function renderHemicycle(svgId, totalSeats, highlightCount, opts) {
    const svg = document.getElementById(svgId);
    if (!svg) return;
    svg.innerHTML = '';
    const cfg = Object.assign({
      cx: 240, cy: 220, rMin: 68, rMax: 196,
      rows: totalSeats > 500 ? 11 : (totalSeats > 280 ? 9 : 7),
      fillBase: '#14b8a6',
      fillHighlight: '#ec4899',
      centerBig: String(totalSeats),
      centerSub: 'ಒಟ್ಟು ಸ್ಥಾನಗಳು'
    }, opts || {});

    const radii = [];
    for (let r = 0; r < cfg.rows; r++) {
      radii.push(cfg.rMin + (cfg.rMax - cfg.rMin) * (r / Math.max(1, cfg.rows - 1)));
    }
    const sumR = radii.reduce((a, b) => a + b, 0);
    const counts = radii.map(r => Math.max(1, Math.round((r / sumR) * totalSeats)));
    let diff = totalSeats - counts.reduce((a, b) => a + b, 0);
    for (let i = counts.length - 1; diff !== 0; i = (i - 1 + counts.length) % counts.length) {
      if (diff > 0) { counts[i]++; diff--; }
      else if (counts[i] > 1) { counts[i]--; diff++; }
    }

    const pts = [];
    counts.forEach((cnt, rIdx) => {
      const rad = radii[rIdx];
      for (let j = 0; j < cnt; j++) {
        const angle = Math.PI - (cnt === 1 ? Math.PI / 2 : (j / (cnt - 1)) * Math.PI);
        pts.push({
          x: cfg.cx + rad * Math.cos(angle),
          y: cfg.cy - rad * Math.sin(angle),
          ang: angle
        });
      }
    });
    // Sort left-to-right by angle so highlight fills cleanly from left arc
    pts.sort((a, b) => b.ang - a.ang);

    const dotR = totalSeats > 600 ? 3.2 : (totalSeats > 300 ? 4.2 : 5.1);
    const g = svgEl('g');
    pts.forEach((p, idx) => {
      const isHl = idx < highlightCount;
      g.appendChild(svgEl('circle', {
        cx: p.x.toFixed(1),
        cy: p.y.toFixed(1),
        r: dotR,
        fill: isHl ? cfg.fillHighlight : cfg.fillBase,
        opacity: isHl ? '0.96' : '0.82'
      }));
    });
    svg.appendChild(g);

    const t1 = svgEl('text', {
      x: cfg.cx, y: cfg.cy - 18,
      'text-anchor': 'middle',
      fill: cfg.textColor || '#ffffff',
      'font-size': '34',
      'font-weight': '800'
    });
    t1.textContent = cfg.centerBig;
    const t2 = svgEl('text', {
      x: cfg.cx, y: cfg.cy + 6,
      'text-anchor': 'middle',
      fill: cfg.subColor || 'rgba(255,255,255,0.75)',
      'font-size': '13',
      'font-weight': '700'
    });
    t2.textContent = cfg.centerSub;
    svg.appendChild(t1);
    svg.appendChild(t2);
  }

  /* Interactive Zoom & Pan Controller for SVG Maps */
  function attachPanZoom(svgId, groupId) {
    const svg = document.getElementById(svgId);
    const grp = document.getElementById(groupId);
    if (!svg || !grp) return { zoom() {}, reset() {} };
    const st = { s: 1, x: 0, y: 0, drag: false, lx: 0, ly: 0 };

    function apply() {
      grp.setAttribute('transform', `translate(${st.x.toFixed(1)},${st.y.toFixed(1)}) scale(${st.s.toFixed(2)})`);
    }
    svg.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      st.drag = true; st.lx = e.clientX; st.ly = e.clientY;
    });
    window.addEventListener('pointermove', (e) => {
      if (!st.drag) return;
      st.x += (e.clientX - st.lx);
      st.y += (e.clientY - st.ly);
      st.lx = e.clientX; st.ly = e.clientY;
      apply();
    });
    window.addEventListener('pointerup', () => { st.drag = false; });

    return {
      zoom(factor) {
        st.s = Math.min(3.5, Math.max(0.85, st.s * factor));
        apply();
      },
      reset() {
        st.s = 1; st.x = 0; st.y = 0;
        apply();
      }
    };
  }

  function shadeTeal(val, max) {
    const ratio = Math.min(1, Math.max(0, val / Math.max(1, max)));
    const light = 90 - Math.sqrt(ratio) * 56;
    return `hsl(176, 56%, ${light.toFixed(1)}%)`;
  }

  function shadeCrimsonGold(val, max) {
    const ratio = Math.min(1, Math.max(0, val / Math.max(1, max)));
    const light = 92 - Math.sqrt(ratio) * 54;
    const hue = 42 - ratio * 30;
    return `hsl(${hue.toFixed(0)}, 76%, ${light.toFixed(1)}%)`;
  }

  /* Pointer Spotlight + Split-Screen Curtain + Ring Gauge & Counter Animations */
  function initCinemaFX() {
    // 1. Subtle Pointer Spotlight
    if (window.matchMedia('(pointer: fine)').matches) {
      window.addEventListener('pointermove', (e) => {
        document.body.style.setProperty('--mx', e.clientX + 'px');
        document.body.style.setProperty('--my', e.clientY + 'px');
      }, { passive: true });
    }

    // 2. Interactive Before/After Split-Screen Curtain
    document.querySelectorAll('.split-stage').forEach(stage => {
      const before = stage.querySelector('.split-before');
      const handle = stage.querySelector('.split-handle');
      if (!before || !handle) return;
      let active = false;
      const setPct = (clientX) => {
        const rect = stage.getBoundingClientRect();
        const pct = Math.max(6, Math.min(94, ((clientX - rect.left) / rect.width) * 100));
        before.style.clipPath = `inset(0 ${(100 - pct).toFixed(2)}% 0 0)`;
        handle.style.left = pct.toFixed(2) + '%';
      };
      stage.addEventListener('pointerdown', (e) => { active = true; setPct(e.clientX); });
      window.addEventListener('pointermove', (e) => { if (active) setPct(e.clientX); });
      window.addEventListener('pointerup', () => { active = false; });
    });

    // 3. Animate Circular Ring Gauges on Viewport Entry
    const rings = document.querySelectorAll('.ring-fg[data-pct]');
    if (rings.length && 'IntersectionObserver' in window) {
      const rio = new IntersectionObserver((entries) => {
        entries.forEach(en => {
          if (!en.isIntersecting) return;
          const el = en.target;
          const circ = 2 * Math.PI * 56;
          const pct = Number(el.getAttribute('data-pct')) || 0;
          el.style.strokeDasharray = circ.toFixed(1);
          el.style.strokeDashoffset = (circ * (1 - pct / 100)).toFixed(1);
          rio.unobserve(el);
        });
      }, { threshold: 0.25 });
      rings.forEach(r => {
        const circ = 2 * Math.PI * 56;
        r.style.strokeDasharray = circ.toFixed(1);
        r.style.strokeDashoffset = circ.toFixed(1);
        rio.observe(r);
      });
    }
  }

  function shareText(text, btn) {
    const url = window.location.href;
    if (navigator.share) {
      navigator.share({ title: document.title, text, url }).catch(() => {});
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(`${text}\n${url}`).then(() => {
        if (btn) { const old = btn.textContent; btn.textContent = '✅ ಕಾಪಿ ಆಯಿತು!'; setTimeout(() => { btn.textContent = old; }, 2000); }
      });
    }
  }

  return {
    svgEl, fmtIN, fmtCr, fmtLakh,
    initScrollProgress, initAccordions, initCinemaFX, shareText,
    showTip, hideTip,
    renderHemicycle, attachPanZoom,
    shadeTeal, shadeCrimsonGold
  };
})();
