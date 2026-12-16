// The home page phone: a 3D phone built from CSS layers, running a small loop of what Sightline shows.
// Move the mouse to tilt it, drag to spin it, and use the buttons to ring the doorbell or say a name.
// Also: reveal(), which brings sections in as they scroll into view.

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const buzz = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch {} };
// fewer edge layers on small or slow devices: the phone still looks solid and turns smoothly
const SLICES = (navigator.hardwareConcurrency || 4) <= 4 || matchMedia('(pointer: coarse)').matches ? 9 : 14;

const LOGO = '<svg class="mark" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="12" fill="#f5c518"/><path d="M21 17h-6v30h6M43 17h6v30h-6" fill="none" stroke="#141311" stroke-width="5" stroke-linejoin="round"/><path d="M24 28h16M24 37h10" stroke="#141311" stroke-width="5" stroke-linecap="round"/></svg>';

const SCRIPT = [
  { who: 'Ms. Park', text: 'Okay everyone, the science fair is next Friday at six.' },
  { tag: 'laughter' },
  { who: 'Jordan', dir: '← left', text: 'Sam, can you bring the poster board?' },
  { you: true, text: 'Yes! I have one at home.' },
  { alert: 'door' },
];
const ALERTS = {
  door: { title: 'Someone at the door', detail: 'Doorbell or knocking', kind: 'info', pattern: [200, 100, 200] },
  smoke: { title: 'Smoke alarm', detail: 'Tap the screen when you have seen it', kind: 'urgent', pattern: [600, 200, 600, 200, 600] },
};

export function mountPhone(root, { scroller = null } = {}) {
  if (!root) return null;
  if (root.__phone) return root.__phone;
  root.textContent = '';
  root.classList.add('p3-root');

  // ---------- build ----------
  const stage = h('div', 'p3-stage');
  const wrap = h('div', 'p3-wrap');
  const phone = h('div', 'p3');
  phone.setAttribute('role', 'img');
  phone.setAttribute('aria-label', 'A phone running Sightline: captions arrive with each speaker\'s name, and alerts pop up when the doorbell rings. Drag to turn it.');
  phone.tabIndex = 0;
  for (let i = 1; i < SLICES; i++) {
    const s = h('div', 'p3-slice' + (i === 1 || i === SLICES - 1 ? ' edge' : ''));
    s.style.setProperty('--z', (i / SLICES - 0.5).toFixed(3));
    phone.append(s);
  }
  const back = h('div', 'p3-back');
  back.innerHTML = `<div class="p3-cams"><i></i><i></i><i></i></div><div class="p3-back-logo">${LOGO}</div>`;
  const front = h('div', 'p3-front');
  const screen = h('div', 'p3-screen');
  screen.setAttribute('aria-hidden', 'true');
  screen.innerHTML = `
    <div class="p3-island"></div>
    <div class="p3-bar"><span class="p3-logo">${LOGO}</span><span class="p3-live"><i></i>Listening</span></div>
    <div class="p3-alert" hidden><b></b><span></span></div>
    <div class="p3-lines"></div>
    <div class="p3-strip"><span class="p3-wave"><i></i><i></i><i></i><i></i><i></i></span><span class="p3-pill">Catch up</span><span class="p3-pill">Linked 3</span></div>
    <div class="p3-dock"><span class="p3-a">A</span><span class="p3-a big">A</span><span class="p3-main">Pause</span><span class="p3-ctl">Type</span></div>
    <div class="p3-glare"></div>
    <div class="p3-flash"></div>`;
  front.append(screen);
  const btns = [h('i', 'p3-btn power'), h('i', 'p3-btn vol1'), h('i', 'p3-btn vol2')];
  phone.append(back, front, ...btns);
  wrap.append(phone);
  stage.append(wrap, h('div', 'p3-shadow'));

  const controls = h('div', 'p3-controls');
  const mk = (label, fn) => { const b = h('button', 'p3-try', label); b.type = 'button'; b.addEventListener('click', fn); controls.append(b); return b; };
  root.append(stage, controls);

  const lines = screen.querySelector('.p3-lines');
  const EARLIER = [
    { who: 'Jordan', dir: '← left', text: 'Did anyone bring extra tape?' },
    { who: 'Ava', dir: 'right →', text: 'I have some in my bag.' },
    { tag: 'door closing' },
    { who: 'Ms. Park', text: 'Good morning, everyone. Phones face down, please.' },
    { tag: 'chairs moving' },
    { who: 'Ava', dir: 'right →', text: 'Are we doing the volcano today?' },
    { who: 'Ms. Park', text: 'Yes, right after we go over the fair.' },
  ];
  const alertEl = screen.querySelector('.p3-alert');
  const flashEl = screen.querySelector('.p3-flash');

  // ---------- what the screen shows ----------
  let timers = [], step = 0, playing = false, urgent = 0;
  const later = (fn, ms) => { const t = setTimeout(fn, ms); timers.push(t); return t; };
  const clearTimers = () => { timers.forEach(clearTimeout); timers = []; };

  function shake(strong) {
    wrap.classList.remove('buzz', 'buzz-strong'); void wrap.offsetWidth;
    wrap.classList.add(strong ? 'buzz-strong' : 'buzz');
  }
  function flash(kind) {
    flashEl.className = 'p3-flash'; void flashEl.offsetWidth;
    flashEl.classList.add(kind === 'urgent' ? 'go-urgent' : 'go');
  }
  function addLine(item, onDone) {
    const p = h('p', 'p3-line' + (item.you ? ' you' : '') + (item.tag ? ' tag' : ''));
    if (item.tag) { p.textContent = `[${item.tag}]`; lines.append(p); trim(); onDone && later(onDone, 900); return; }
    const meta = h('span', 'p3-meta');
    if (item.you) meta.append(h('b', null, 'YOU'));
    else { const w = h('b', null, item.who.toUpperCase()); w.prepend(h('i')); meta.append(w); }
    if (item.dir) meta.append(h('em', null, item.dir));
    const txt = h('span', 'p3-txt');
    p.append(meta, txt);
    lines.append(p); trim();
    const words = item.text.split(' ');
    let k = 0;
    const tick = () => {
      k = item.instant ? words.length : k + 1;
      txt.textContent = '';
      const shown = words.slice(0, k).join(' ');
      const m = /^(Sam,?)(.*)$/.exec(shown);
      if (m && !item.you) { txt.append(h('mark', null, m[1]), m[2]); } else txt.textContent = shown;
      trim();
      if (k === 1 && m && !item.you) { shake(false); flash('info'); buzz([90, 70, 90, 70, 90]); }
      if (k < words.length) later(tick, reduced() ? 0 : 120); else onDone && later(onDone, 1100);
    };
    tick();
  }
  // the screen stays full from the top: the oldest line goes only when there is no more room
  function trim() { while (lines.children.length > 1 && lines.scrollHeight > lines.clientHeight + 1) lines.firstElementChild.remove(); }
  function showAlert(id, onDone) {
    const a = ALERTS[id];
    clearInterval(urgent);
    alertEl.className = 'p3-alert ' + a.kind;
    alertEl.querySelector('b').textContent = a.title;
    alertEl.querySelector('span').textContent = a.detail;
    alertEl.hidden = false;
    shake(a.kind === 'urgent'); flash(a.kind); buzz(a.pattern);
    if (a.kind === 'urgent') {
      urgent = setInterval(() => { shake(true); flash('urgent'); buzz(a.pattern); }, 1800);
      later(() => hideAlert(onDone), 7000);
    } else later(() => hideAlert(onDone), 2600);
  }
  function hideAlert(onDone) {
    clearInterval(urgent); urgent = 0;
    alertEl.classList.add('out');
    later(() => { alertEl.hidden = true; alertEl.classList.remove('out'); onDone && onDone(); }, 260);
  }
  function next() {
    if (!playing) return;
    if (step >= SCRIPT.length) { step = 0; later(next, 900); return; }
    const item = SCRIPT[step++];
    if (item.alert) showAlert(item.alert, () => later(next, 800));
    else addLine(item, next);
  }
  screen.addEventListener('click', () => { if (urgent) hideAlert(() => { if (playing) later(next, 600); }); });

  // ---------- motion ----------
  const st = { rx: 0, ry: 0, trx: 0, try: 0, vx: 0, vy: 0, drag: false, lastMove: 0, spin: 0, scroll: 0 };
  let raf = 0, visible = true;
  const area = root.closest('.home-hero') || root;
  area.addEventListener('pointermove', (e) => {
    if (st.drag || e.pointerType === 'touch') return;
    const r = area.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    st.try = -18 + x * 46; st.trx = 6 - y * 26; st.lastMove = performance.now();
  });
  area.addEventListener('pointerleave', () => { st.lastMove = 0; });
  let px = 0, py = 0;
  phone.addEventListener('pointerdown', (e) => {
    st.drag = true; px = e.clientX; py = e.clientY; st.vx = st.vy = 0;
    phone.setPointerCapture(e.pointerId); phone.classList.add('grab');
  });
  phone.addEventListener('pointermove', (e) => {
    if (!st.drag) return;
    const dx = e.clientX - px, dy = e.clientY - py; px = e.clientX; py = e.clientY;
    st.vy = dx * 0.5; st.vx = -dy * 0.3;
    st.ry += st.vy; st.rx = Math.max(-50, Math.min(50, st.rx + st.vx));
    st.try = st.ry; st.trx = st.rx; st.lastMove = performance.now();
  });
  const release = () => { if (!st.drag) return; st.drag = false; phone.classList.remove('grab'); st.lastMove = performance.now(); };
  phone.addEventListener('pointerup', release);
  phone.addEventListener('pointercancel', release);
  phone.addEventListener('keydown', (e) => {
    const k = { ArrowLeft: [0, -20], ArrowRight: [0, 20], ArrowUp: [10, 0], ArrowDown: [-10, 0] }[e.key];
    if (!k) return; e.preventDefault();
    st.trx = Math.max(-50, Math.min(50, st.trx + k[0])); st.try += k[1]; st.lastMove = performance.now();
  });
  if (scroller) scroller.addEventListener('scroll', () => { st.scroll = Math.min(1, scroller.scrollTop / 600); }, { passive: true });

  function frame(t) {
    raf = requestAnimationFrame(frame);
    if (!visible) return;
    const idle = !st.drag && performance.now() - st.lastMove > 2200;
    if (st.drag) { /* follow the finger */ }
    else if (idle) {
      // let a free spin come to rest facing forward, then sway
      st.ry += st.vy; st.vy *= 0.94;
      const base = Math.round(st.ry / 360) * 360;
      st.try = base - 16 + Math.sin(t / 1600) * 9; st.trx = 6 + Math.sin(t / 2100) * 4;
    } else { st.ry += st.vy; st.vy *= 0.92; }
    if (!st.drag) { st.rx += (st.trx - st.rx) * 0.08; if (Math.abs(st.vy) < 0.5) st.ry += (st.try - st.ry) * 0.08; }
    const sx = st.rx + st.scroll * 22, sy = st.ry + st.spin;
    phone.style.transform = `rotateX(${sx.toFixed(2)}deg) rotateY(${sy.toFixed(2)}deg)`;
    wrap.style.transform = `translateY(${(st.scroll * 40).toFixed(1)}px)`;
    // light from the top left: glare moves across the glass, the shadow follows the turn
    const g = ((sy % 360) + 360) % 360;
    screen.style.setProperty('--glare-x', (50 - Math.sin(g * Math.PI / 180) * 90).toFixed(1) + '%');
    stage.style.setProperty('--sh', (0.75 + Math.abs(Math.cos(g * Math.PI / 180)) * 0.25).toFixed(2));
  }
  let onScreen = true;
  const io = new IntersectionObserver(es => { onScreen = es[0].isIntersecting; visible = onScreen && !document.hidden; }, { threshold: 0 });
  io.observe(stage);
  document.addEventListener('visibilitychange', () => { visible = onScreen && !document.hidden; });
  // phones and tablets: tilting the device tilts the phone (where the browser allows it without asking)
  if (matchMedia('(pointer: coarse)').matches && 'DeviceOrientationEvent' in window && typeof DeviceOrientationEvent.requestPermission !== 'function') {
    addEventListener('deviceorientation', (e) => {
      if (st.drag || e.gamma == null) return;
      st.try = -16 + Math.max(-30, Math.min(30, e.gamma)) * 0.9;
      st.trx = 6 + Math.max(-20, Math.min(20, (e.beta || 45) - 45)) * 0.5;
      st.lastMove = performance.now();
    });
  }

  mk('Ring the doorbell', () => { clearTimers(); showAlert('door', () => { if (playing) later(next, 800); }); });
  mk('Say "Sam"', () => { clearTimers(); addLine({ who: 'Coach Lee', dir: '↓ behind', text: 'Sam, you dropped your pencil.' }, () => { if (playing) later(next, 600); }); });
  mk('Smoke alarm', () => { clearTimers(); showAlert('smoke', () => { if (playing) later(next, 800); }); });
  mk('Spin it', () => {
    const from = st.spin, t0 = performance.now();
    const go = (t) => { const k = Math.min(1, (t - t0) / 1100); const e = 1 - Math.pow(1 - k, 3); st.spin = from + e * 360; if (k < 1) requestAnimationFrame(go); else st.spin = 0, st.ry += 0; };
    if (reduced()) return; requestAnimationFrame(go);
  });

  const api = {
    play() {
      if (playing) return; playing = true;
      if (!lines.children.length) EARLIER.forEach(i => addLine({ ...i, instant: true }));
      if (!raf && !reduced()) raf = requestAnimationFrame(frame);
      if (reduced()) phone.style.transform = 'rotateX(6deg) rotateY(-16deg)';
      later(next, 400);
    },
    pause() { playing = false; clearTimers(); clearInterval(urgent); cancelAnimationFrame(raf); raf = 0; },
    // a sound from outside the phone (a click on the page): it shows up in brackets, with a small buzz
    hear(name) { const p = h('p', 'p3-line tag heard', `[${name}]`); lines.append(p); trim(); shake(false); buzz(30); },
  };
  root.__phone = api;
  return api;
}

// Sections slide in as they come into view (not for reduced motion or automated tests).
export function reveal(root) {
  if (!root || root.dataset.revealed || reduced() || navigator.webdriver) return;
  root.dataset.revealed = '1';
  const items = root.querySelectorAll('.home-sec h2, .home-sub, .play, .home-grid article, .home-steps li, .home-two p, .home-foot, .home-proof > div, .home-uses article, .home-also li, .home-faq details, .home-cta, main > section.wrap > h2, .tiles .tile, .cards article, .charts .chart, .diagram');
  const io = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
  }, { threshold: 0.12 });
  let n = 0, lastParent = null;
  items.forEach((el) => {
    n = el.parentElement === lastParent ? n + 1 : 0; lastParent = el.parentElement;
    el.classList.add('rv'); el.style.transitionDelay = (Math.min(n, 5) * 70) + 'ms';
    io.observe(el);
  });
}
