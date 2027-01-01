/* ============================================================
   The Enchanted Letter Garden — behaviour
   - procedural SVG flowers that bloom petal by petal
   - animated butterflies with independent wings and Bézier flight
   - screen flow: intro → garden → letter → confirmation
   - letter form: live preview, validation, send to /api/send-letter
   ============================================================ */
(() => {
  'use strict';

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const smallScreen = window.matchMedia('(max-width: 700px)').matches;

  const $ = (id) => document.getElementById(id);
  const stage = $('stage');
  const flowerLayer = $('flowers');
  const flyLayer = $('butterflies');
  const pollenCanvas = $('pollen');
  const dustLayer = $('dust');

  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  /* ---------------- screens ---------------- */
  const screens = { intro: $('intro'), garden: $('garden'), letter: $('letter'), done: $('done') };
  function show(name) {
    Object.entries(screens).forEach(([key, el]) => el.classList.toggle('active', key === name));
    if (name === 'letter') $('f-recipient').focus({ preventScroll: true });
  }

  /* ---------------- flowers ---------------- */
  const FLOWER_COLORS = {
    rose:      { a: '#F4AFC1', b: '#E88DA4', c: '#F7D98B' },
    daisy:     { a: '#FFFDF8', b: '#EEE5D2', c: '#F2C86B' },
    tulip:     { a: '#F6B3C7', b: '#FBD2C2', c: '#F2C6A0' },
    wildflower:{ a: '#C7B5F0', b: '#B2DDF2', c: '#FFE7A8' },
    lavender:  { a: '#B7A0E4', b: '#CDBDF2', c: '#B7A0E4' },
  };
  const STEM = '#8FB893';

  // Petal shape drawn from its base at (0,0) towards (0,-r).
  function petalPath(r, w) {
    return `M0 0 C ${w} ${(-r * 0.3).toFixed(1)} ${(w * 0.9).toFixed(1)} ${(-r * 0.9).toFixed(1)} 0 ${-r} ` +
           `C ${(-w * 0.9).toFixed(1)} ${(-r * 0.9).toFixed(1)} ${-w} ${(-r * 0.3).toFixed(1)} 0 0 Z`;
  }
  function petalRing(count, r, w, fill, offset, startIndex) {
    let out = '';
    for (let i = 0; i < count; i++) {
      const angle = offset + (360 / count) * i;
      out += `<g transform="rotate(${angle.toFixed(1)})"><path class="petal" style="--i:${startIndex + i}" fill="${fill}" d="${petalPath(r, w)}"/></g>`;
    }
    return out;
  }

  function flowerHead(type) {
    const c = FLOWER_COLORS[type];
    switch (type) {
      case 'rose':
        return petalRing(6, 30, 15, c.a, 0, 0) +
               petalRing(5, 19, 11, c.b, 18, 6) +
               `<circle class="centre" r="6" fill="${c.c}"/>`;
      case 'daisy':
        return petalRing(12, 34, 8, c.a, 0, 0) +
               `<circle class="centre" r="9" fill="${c.c}"/>`;
      case 'tulip':
        return petalRing(3, 40, 20, c.a, -20, 0) +
               `<path class="centre" d="M-7 0 Q0 -6 7 0 Q0 6 -7 0Z" fill="${c.c}"/>`;
      case 'wildflower':
        return petalRing(5, 20, 10, c.a, 0, 0) +
               `<circle class="centre" r="4" fill="${c.c}"/>`;
      default:
        return '';
    }
  }

  function flowerSVG(type) {
    const c = FLOWER_COLORS[type];
    if (type === 'lavender') {
      let florets = '';
      for (let i = 0; i < 7; i++) {
        const x = 50 + (i % 2 ? 3.5 : -3.5);
        const y = 30 + i * 6;
        florets += `<ellipse class="floret" style="--i:${i}" cx="${x}" cy="${y}" rx="3.6" ry="4.6" fill="${c.a}"/>`;
      }
      return `<svg viewBox="0 0 100 130" aria-hidden="true">
        <path class="stem" pathLength="1" d="M50 130 Q47 90 50 26" stroke="${STEM}"/>
        <path class="leaf" d="M50 110 Q32 102 28 86 Q44 90 50 102Z" fill="${STEM}"/>
        ${florets}
      </svg>`;
    }
    return `<svg viewBox="0 0 100 130" aria-hidden="true">
      <path class="stem" pathLength="1" d="M50 130 Q46 95 50 50" stroke="${STEM}"/>
      <path class="leaf" d="M50 112 Q34 104 30 90 Q44 92 50 104Z" fill="${STEM}"/>
      <g transform="translate(50 50)">
        <ellipse class="bud" rx="5.5" ry="9" fill="${c.a}" stroke="${c.b}" stroke-width="1"/>
        <g class="bloom">${flowerHead(type)}</g>
      </g>
    </svg>`;
  }

  // Three rows of planting. x and y are percentages of the stage; y is the
  // distance of the flower's base from the bottom (CSS `bottom`). Front
  // flowers sit lowest and are largest; the back row is smaller and higher.
  // The centre bottom is kept clear for the table and envelope.
  const FLOWER_SPECS = [
    // front row (in the grass)
    { type: 'lavender',   x: 4,  y: 5,  s: 1.1 },
    { type: 'daisy',      x: 17, y: 4,  s: 0.95 },
    { type: 'wildflower', x: 29, y: 6,  s: 0.85 },
    { type: 'wildflower', x: 71, y: 6,  s: 0.85 },
    { type: 'daisy',      x: 83, y: 4,  s: 0.95 },
    { type: 'lavender',   x: 95, y: 5,  s: 1.1 },
    // middle row
    { type: 'rose',       x: 9,  y: 17, s: 1.05 },
    { type: 'tulip',      x: 22, y: 19, s: 0.9 },
    { type: 'wildflower', x: 36, y: 19, s: 0.75 },
    { type: 'daisy',      x: 64, y: 19, s: 0.75 },
    { type: 'tulip',      x: 78, y: 19, s: 0.9 },
    { type: 'rose',       x: 91, y: 17, s: 1.05 },
    // back row (on the hills)
    { type: 'rose',       x: 14, y: 29, s: 0.7 },
    { type: 'daisy',      x: 30, y: 27, s: 0.65 },
    { type: 'tulip',      x: 70, y: 27, s: 0.7 },
    { type: 'wildflower', x: 86, y: 29, s: 0.7 },
  ];

  const flowers = [];
  function buildFlowers() {
    FLOWER_SPECS.forEach((spec) => {
      // on phones and tablets the envelope covers the middle of the garden, so skip those spots
      if (window.innerWidth <= 900 && spec.x > 18 && spec.x < 82 && spec.y > 12 && spec.y < 40) return;
      const el = document.createElement('div');
      el.className = `flower type-${spec.type}`;
      el.style.left = `${spec.x}%`;
      el.style.bottom = `${spec.y}%`;
      el.style.setProperty('--s', spec.s);
      el.style.width = `calc(clamp(64px, 7vw, 108px) * ${spec.s})`;
      el.innerHTML = `<div class="inner">${flowerSVG(spec.type)}<span class="seed"></span></div>`;
      flowerLayer.appendChild(el);
      flowers.push({ el, type: spec.type, ready: false, occupied: false });
    });
  }

  /* ---------------- planting: every click plants a new flower beside the spot ---------------- */
  const PLANT_TYPES = ['rose', 'daisy', 'tulip', 'wildflower', 'lavender'];
  const MAX_PLANTED = 30;   // older planted flowers fade away so the garden stays light
  const planted = [];

  function plantAt(clientX, clientY) {
    const sr = stage.getBoundingClientRect();
    // a little sideways nudge, so flowers don't stack exactly on each other
    const x = clamp(((clientX - sr.left) / sr.width) * 100 + rand(-3, 3), 2, 98);
    // keep flowers on the ground and hills, never in the sky
    const y = clamp(100 - ((clientY - sr.top) / sr.height) * 100, 2, 40);
    const type = PLANT_TYPES[Math.floor(Math.random() * PLANT_TYPES.length)];
    const s = rand(0.85, 1.05);

    const el = document.createElement('div');
    el.className = `flower type-${type}`;
    el.style.left = `${x}%`;
    el.style.bottom = `${y}%`;
    el.style.width = `calc(clamp(64px, 7vw, 108px) * ${s.toFixed(2)})`;
    el.innerHTML = `<div class="inner">${flowerSVG(type)}<span class="seed"></span></div>`;
    flowerLayer.appendChild(el);

    const f = { el, type, ready: false, occupied: false };
    flowers.push(f);
    planted.push(f);

    if (planted.length > MAX_PLANTED) {
      const old = planted.shift();
      old.el.style.transition = 'opacity 1.2s ease';
      old.el.style.opacity = '0';
      setTimeout(() => {
        old.el.remove();
        const at = flowers.indexOf(old);
        if (at >= 0) flowers.splice(at, 1);
      }, 1300);
    }

    // the new flower blooms straight away, so the click is visibly rewarded
    setTimeout(() => bloom(el), 250);
  }

  // Any click on the garden (including on a flower) plants a new one beside it.
  // Clicks on buttons, the envelope table or the hint text are left alone.
  document.addEventListener('click', (e) => {
    if (!screens.garden.classList.contains('active')) return;
    if (!e.target.closest('#stage') || e.target.closest('button, input, textarea, a')) return;
    if (e.clientY < window.innerHeight * 0.35) return;   // the sky is not planted in
    const inside = (r) => e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (inside(document.querySelector('.table-wrap').getBoundingClientRect())) return;
    if (inside(document.querySelector('.garden-hint').getBoundingClientRect())) return;
    plantAt(e.clientX, e.clientY);
  });

  function bloom(el) {
    const f = flowers.find((item) => item.el === el);
    if (!f || el.classList.contains('is-open')) return;
    el.classList.add('is-open');
    // fully open once the last petal has unfolded
    setTimeout(() => { f.ready = true; }, f.type === 'lavender' ? 3200 : 4800);
  }

  // Bloom random flowers at irregular intervals so the garden feels alive.
  if (!reduceMotion) {
    const scheduleAutoBloom = (delay) => setTimeout(() => {
      const closed = flowers.filter((f) => !f.el.classList.contains('is-open') && f.type !== 'lavender');
      if (closed.length) bloom(closed[Math.floor(Math.random() * closed.length)].el);
      scheduleAutoBloom(rand(3800, 5400));
    }, delay);
    scheduleAutoBloom(2400);
  }

  // Head position of a flower, in stage coordinates.
  function flowerHeadPoint(f) {
    const sr = stage.getBoundingClientRect();
    const r = f.el.getBoundingClientRect();
    return { x: r.left - sr.left + r.width / 2, y: r.top - sr.top + r.height * 0.385 };
  }

  /* ---------------- butterflies ---------------- */
  const BUTTERFLY_COLORS = ['#F5B8CB', '#C9B6F0', '#BCDDF3', '#FFCFB5', '#F7EBC6'];

  function butterflySVG(color) {
    const wing = `
      <path d="M0 0 C -14 -34 -46 -40 -46 -12 C -46 4 -24 8 0 0 Z" fill="${color}" opacity=".96"/>
      <path d="M0 2 C -26 4 -36 24 -24 32 C -14 38 -4 16 0 2 Z" fill="${color}" opacity=".82"/>
      <path d="M-8 -8 C -20 -22 -34 -22 -36 -14" fill="none" stroke="#FFFFFF" stroke-opacity=".7" stroke-width="1.2"/>
      <circle cx="-30" cy="-14" r="3.4" fill="#FFFFFF" opacity=".6"/>`;
    return `<svg viewBox="-50 -42 100 84" aria-hidden="true">
      <g transform="scale(-1 1)"><g class="wing-r">${wing}</g></g>
      <g class="wing-l">${wing}</g>
      <ellipse cx="0" cy="2" rx="2.6" ry="12" fill="#7A6A86"/>
      <path d="M-1 -10 Q-6 -22 -10 -26 M1 -10 Q6 -22 10 -26" stroke="#7A6A86" stroke-width="1" fill="none"/>
    </svg>`;
  }

  const flyers = [];
  function makeButterfly(i) {
    const el = document.createElement('div');
    el.className = 'butterfly';
    const color = BUTTERFLY_COLORS[i % BUTTERFLY_COLORS.length];
    el.innerHTML = `<div class="b-body">${butterflySVG(color)}</div>`;
    flyLayer.appendChild(el);
    const sr = stage.getBoundingClientRect();
    const f = {
      el, i, seed: Math.random() * 10,
      x: i % 2 ? -90 : sr.width + 90,
      y: rand(sr.height * 0.18, sr.height * 0.5),
      speed: smallScreen ? rand(40, 70) : rand(60, 125),   // px per second: each butterfly differs
      flap: rand(0.4, 0.75),
      state: 'delay', wait: 0.6 * i,
      t: 0, dur: 1, tilt: 0, vy: 0, prevY: 0, rest: false, flower: null,
    };
    f.el.style.setProperty('--flap', `${f.flap.toFixed(2)}s`);
    f.el.style.opacity = '0';
    flyers.push(f);
    return f;
  }

  function bez(f, t) {
    const u = 1 - t;
    return {
      x: u * u * u * f.p0.x + 3 * u * u * t * f.p1.x + 3 * u * t * t * f.p2.x + t * t * t * f.p3.x,
      y: u * u * u * f.p0.y + 3 * u * u * t * f.p1.y + 3 * u * t * t * f.p2.y + t * t * t * f.p3.y,
    };
  }

  // Plan a curved (cubic Bézier) flight from the butterfly's current spot to a target.
  function routeTo(f, tx, ty, onArrive) {
    const dx = tx - f.x, dy = ty - f.y;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = -dy / dist, ny = dx / dist;
    const side = Math.random() < 0.5 ? -1 : 1;
    const bend = dist * rand(0.25, 0.45) * side;
    f.p0 = { x: f.x, y: f.y };
    f.p1 = { x: f.x + dx * 0.3 + nx * bend, y: f.y + dy * 0.3 + ny * bend };
    f.p2 = { x: f.x + dx * 0.7 - nx * bend * 0.6, y: f.y + dy * 0.7 - ny * bend * 0.6 };
    f.p3 = { x: tx, y: ty };
    f.t = 0;
    f.dur = dist / f.speed;
    f.state = 'fly';
    f.onArrive = onArrive;
  }

  function skyTarget() {
    const sr = stage.getBoundingClientRect();
    return { x: rand(sr.width * 0.08, sr.width * 0.92), y: rand(sr.height * 0.12, sr.height * 0.58) };
  }

  function chooseNext(f) {
    f.rest = false;
    f.el.dataset.state = 'flying';
    f.el.classList.remove('still');
    f.el.style.setProperty('--flap', `${f.flap.toFixed(2)}s`);
    // a fully open flower no one is sitting on is a good place to land
    const free = flowers.filter((fl) => fl.ready && !fl.occupied);
    if (free.length && Math.random() < 0.35) {
      const target = free[Math.floor(Math.random() * free.length)];
      target.occupied = true;
      f.flower = target;
      const head = flowerHeadPoint(target);
      routeTo(f, head.x, head.y - 8, () => land(f));
    } else {
      if (f.flower) { f.flower.occupied = false; f.flower = null; }
      const p = skyTarget();
      routeTo(f, p.x, p.y, () => { f.state = 'hover'; f.wait = rand(0.8, 2.2); });
    }
  }

  function land(f) {
    f.state = 'rest';
    f.el.dataset.state = 'rest';
    f.rest = true;
    f.wait = rand(3, 6);
    f.el.style.setProperty('--flap', '2.4s'); // wings fold slowly while resting
  }

  function step(f, dt, now) {
    if (f.state === 'delay') {
      f.wait -= dt;
      if (f.wait <= 0) {
        f.el.style.opacity = '1';
        const p = skyTarget();
        routeTo(f, p.x, p.y, () => { f.state = 'hover'; f.wait = rand(0.8, 2.2); });
      }
    } else if (f.state === 'fly') {
      f.t = Math.min(1, f.t + dt / f.dur);
      // ease-in-out timing so the flight starts and ends gently
      const e = f.t * f.t * (3 - 2 * f.t);
      const p = bez(f, e);
      f.vy = lerp(f.vy, (p.y - f.prevY) / Math.max(dt, 0.001), 0.15);
      f.prevY = p.y;
      f.x = p.x;
      f.y = p.y;
      if (f.t >= 1 && f.onArrive) { const cb = f.onArrive; f.onArrive = null; cb(); }
    } else if (f.state === 'hover') {
      f.wait -= dt;
      f.vy = lerp(f.vy, 0, 0.1);
      if (f.wait <= 0) chooseNext(f);
    } else if (f.state === 'rest') {
      f.vy = 0;
      f.wait -= dt;
      if (f.wait <= 0) chooseNext(f);
    }

    const bobX = f.state === 'hover' ? Math.sin(now / 700 + f.seed) * 5 : 0;
    const bobY = f.state === 'hover' ? Math.cos(now / 900 + f.seed) * 4 : 0;
    const tiltTarget = clamp(f.vy * 0.04, -16, 16);
    f.tilt = lerp(f.tilt, f.rest ? 0 : tiltTarget, 0.12);
    const size = parseFloat(getComputedStyle(f.el).width) || 60;
    f.el.style.transform =
      `translate3d(${(f.x + bobX - size / 2).toFixed(1)}px, ${(f.y + bobY - size * 0.42).toFixed(1)}px, 0) rotate(${f.tilt.toFixed(1)}deg)`;
  }

  let lastFrame = performance.now();
  function tick(now) {
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;
    for (const f of flyers) step(f, dt, now);
    requestAnimationFrame(tick);
  }

  function startButterflies() {
    const count = smallScreen ? 4 : 6;
    if (reduceMotion) {
      // still, perched butterflies: no flight, no flapping
      const sr = stage.getBoundingClientRect();
      for (let i = 0; i < count; i++) {
        const f = makeButterfly(i);
        f.el.classList.add('still');
        f.el.style.opacity = '1';
        f.x = sr.width * (0.15 + i * 0.14);
        f.y = sr.height * (0.22 + (i % 2) * 0.12);
        f.el.style.transform = `translate3d(${f.x - 33}px, ${f.y}px, 0)`;
      }
      return;
    }
    for (let i = 0; i < count; i++) makeButterfly(i);
    requestAnimationFrame(tick);
  }

  /* ---------------- pollen & fairy dust ---------------- */
  function startPollen() {
    if (reduceMotion) return;
    const ctx = pollenCanvas.getContext('2d');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let parts = [];
    const spawn = (init) => ({
      x: Math.random() * window.innerWidth,
      y: init ? Math.random() * window.innerHeight : window.innerHeight + 12,
      r: rand(0.8, 2.4),
      vx: rand(-6, 6),
      vy: -rand(4, 14),
      ph: Math.random() * Math.PI * 2,
      warm: Math.random() < 0.5,
    });
    function resize() {
      pollenCanvas.width = window.innerWidth * dpr;
      pollenCanvas.height = window.innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      parts = Array.from({ length: smallScreen ? 20 : 44 }, () => spawn(true));
    }
    resize();
    window.addEventListener('resize', resize);
    let last = performance.now();
    function frame(now) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      for (const p of parts) {
        p.x += (p.vx + Math.sin(now / 900 + p.ph) * 6) * dt;
        p.y += p.vy * dt;
        if (p.y < -12) Object.assign(p, spawn(false));
        const a = 0.3 + 0.35 * Math.sin(now / 700 + p.ph);
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 3);
        const rgb = p.warm ? '255,236,190' : '255,214,236';
        g.addColorStop(0, `rgba(${rgb},${a.toFixed(3)})`);
        g.addColorStop(1, `rgba(${rgb},0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * 3, 0, Math.PI * 2);
        ctx.fill();
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  function addFairyDust() {
    if (reduceMotion) return;
    for (let i = 0; i < 22; i++) {
      const s = document.createElement('span');
      s.style.left = `${rand(4, 96)}%`;
      s.style.top = `${rand(6, 90)}%`;
      s.style.animationDelay = `${rand(0, 3)}s`;
      s.style.width = s.style.height = `${rand(4, 9)}px`;
      dustLayer.appendChild(s);
    }
  }

  /* ---------------- parallax ---------------- */
  if (!reduceMotion && !smallScreen) {
    window.addEventListener('pointermove', (e) => {
      stage.style.setProperty('--px', (e.clientX / window.innerWidth * 2 - 1).toFixed(3));
    }, { passive: true });
  }

  /* ---------------- letter editor ---------------- */
  const form = $('letter-form');
  const fRecipient = $('f-recipient');
  const fTitle = $('f-title');
  const fContent = $('f-content');
  const fSender = $('f-sender');
  const fEmail = $('f-email');
  const fCompany = $('f-company');
  const sendBtn = $('send-btn');
  const formError = $('form-error');
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const COOLDOWN_MS = 20000;
  let lastSentAt = 0;

  function updatePreview() {
    const recipient = fRecipient.value.trim();
    const title = fTitle.value.trim();
    const content = fContent.value;
    const sender = fSender.value.trim();

    $('p-recipient').textContent = recipient ? `Dear ${recipient},` : 'Dear friend,';
    $('p-title').textContent = title || 'Your little letter';
    $('p-sender').textContent = sender ? `With love, ${sender}` : 'With love';
    $('count').textContent = `${content.length} / 1500`;

    const body = $('p-body');
    body.textContent = '';
    if (!content.trim()) {
      const p = document.createElement('p');
      p.className = 'placeholder';
      p.textContent = 'Your words will bloom here…';
      body.appendChild(p);
    } else {
      content.split(/\n+/).forEach((line) => {
        const p = document.createElement('p');
        p.textContent = line;
        body.appendChild(p);
      });
    }
  }
  [fRecipient, fTitle, fContent, fSender].forEach((el) => el.addEventListener('input', updatePreview));
  updatePreview();

  function setFieldError(input, message) {
    input.closest('.field').classList.toggle('invalid', Boolean(message));
  }

  function validate() {
    const problems = [];
    const checks = [
      [fRecipient, fRecipient.value.trim().length > 0, 'Please add a recipient name.'],
      [fTitle, fTitle.value.trim().length > 0, 'Please give your letter a title.'],
      [fContent, fContent.value.trim().length > 0, 'Your letter needs some words in it.'],
      [fContent, fContent.value.length <= 1500, 'Please keep your letter under 1500 characters.'],
      [fEmail, fEmail.value.trim().length <= 254 && EMAIL_RE.test(fEmail.value.trim()), 'Please enter a valid email address.'],
    ];
    [fRecipient, fTitle, fContent, fEmail].forEach((el) => setFieldError(el, false));
    for (const [input, ok, message] of checks) {
      if (!ok) { setFieldError(input, message); problems.push(message); }
    }
    return problems;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    formError.textContent = '';

    const problems = validate();
    if (problems.length) { formError.textContent = problems[0]; return; }

    if (Date.now() - lastSentAt < COOLDOWN_MS) {
      formError.textContent = 'Your last letter is still blooming. Please wait a moment before sending another.';
      return;
    }

    sendBtn.disabled = true;
    const label = sendBtn.textContent;
    sendBtn.textContent = 'Sending your letter…';
    try {
      const res = await fetch('/api/send-letter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipient: fRecipient.value.trim(),
          title: fTitle.value.trim(),
          content: fContent.value,
          sender: fSender.value.trim(),
          email: fEmail.value.trim(),
          company: fCompany.value, // honeypot
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Something went wrong while sending. Please try again.');
      lastSentAt = Date.now();
      $('done-email').textContent = fEmail.value.trim();
      show('done');
    } catch (err) {
      formError.textContent = err.message || 'Something went wrong. Please try again.';
    } finally {
      sendBtn.disabled = false;
      sendBtn.textContent = label;
    }
  });

  /* ---------------- envelope & navigation ---------------- */
  const envelope = $('envelope');
  let opening = false;
  function openEnvelope() {
    if (opening) return;
    opening = true;
    envelope.classList.add('opening');
    setTimeout(() => {
      show('letter');
      const paper = $('letter-paper');
      paper.classList.remove('unfold');
      void paper.offsetWidth; // restart the unfold animation
      paper.classList.add('unfold');
    }, 1700);
  }
  envelope.addEventListener('click', openEnvelope);

  $('enter').addEventListener('click', () => {
    show('garden');
    stage.classList.add('is-ready');
  });
  $('back-to-garden').addEventListener('click', () => {
    show('garden');
    envelope.classList.remove('opening');
    opening = false;
  });
  $('again').addEventListener('click', () => {
    form.reset();
    updatePreview();
    formError.textContent = '';
    envelope.classList.remove('opening');
    opening = false;
    show('garden');
  });

  /* ---------------- boot ---------------- */
  buildFlowers();
  startButterflies();
  startPollen();
  addFairyDust();

  // The stage fades in on load; the intro text then reveals itself.
  requestAnimationFrame(() => stage.classList.add('is-ready'));
})();
