// Small interactive animations for the home page and the pitch page. Each one shows a part of
// Sightline rather than decorating: the headline captions itself, clicks become [sounds] on the
// phone, each feature has a moving picture, the steps fill as you scroll, and a switch shows where
// speech goes. Nothing moves for people who ask for reduced motion.

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

// ---------- the headline types in like a live caption ----------
function captionHeadline(h1) {
  if (!h1 || h1.dataset.typed) return;
  h1.dataset.typed = '1';
  const words = h1.textContent.trim().split(/\s+/);
  h1.textContent = '';
  words.forEach((w, i) => {
    const s = h('span', 'tw', w);
    s.style.animationDelay = (200 + i * 140) + 'ms';
    h1.append(s, i < words.length - 1 ? ' ' : '');
  });
  const caret = h('span', 'tw-caret'); caret.setAttribute('aria-hidden', 'true');
  caret.style.animationDelay = (200 + words.length * 140) + 'ms';
  h1.append(caret);
}

// ---------- click anywhere in the hero: a sound ripple, and the phone captions it ----------
const HEARD = ['knock', 'clap', 'tap', 'door closing', 'footsteps', 'cough', 'phone ringing', 'laughter'];
function soundClicks(hero, phone) {
  if (!hero) return;
  let n = 0;
  hero.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button, a, input, .p3, .p3-controls')) return;
    const r = hero.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const name = HEARD[n++ % HEARD.length];
    for (let i = 0; i < 3; i++) {
      const ring = h('span', 'ripple');
      ring.style.left = x + 'px'; ring.style.top = y + 'px'; ring.style.animationDelay = (i * 120) + 'ms';
      hero.append(ring); setTimeout(() => ring.remove(), 1400);
    }
    const tag = h('span', 'ripple-tag', `[${name}]`);
    tag.style.left = x + 'px'; tag.style.top = y + 'px';
    hero.append(tag); setTimeout(() => tag.remove(), 1500);
    if (phone && phone.hear) setTimeout(() => phone.hear(name), 350);
  });
}

// ---------- a moving picture for each feature ----------
const FX = [
  // live captions: lines typing in
  `<div class="fx-cc"><i style="--w:88%"></i><i style="--w:64%"></i><i style="--w:76%" class="hi"></i></div>`,
  // sounds: a bell that rings, with sound arcs
  `<svg viewBox="0 0 120 64" class="fx-bell"><g class="bell"><path d="M60 12c-12 0-18 9-18 20v10l-5 6h46l-5-6V32c0-11-6-20-18-20z"/><circle cx="60" cy="53" r="4"/></g><path class="arc a1" d="M30 22q-6 10 0 20"/><path class="arc a2" d="M22 16q-10 16 0 32"/><path class="arc a1" d="M90 22q6 10 0 20"/><path class="arc a2" d="M98 16q10 16 0 32"/></svg>`,
  // your name: three taps
  `<div class="fx-name"><span>Sam</span><b></b><b></b><b></b></div>`,
  // link phones: two phones and a line moving between them
  `<svg viewBox="0 0 160 64" class="fx-link"><rect x="10" y="10" width="26" height="44" rx="5"/><rect x="124" y="10" width="26" height="44" rx="5"/><path class="wire" d="M40 32h80"/><circle class="dot" cx="40" cy="32" r="4"/><text x="23" y="62">Ms. Park</text><text x="137" y="62">You</text></svg>`,
  // catch me up: lines ticked off
  `<svg viewBox="0 0 160 64" class="fx-recap"><path class="ln" d="M40 14h100"/><path class="ln" d="M40 32h80"/><path class="ln" d="M40 50h90"/><path class="tick t1" d="M14 14l5 5 9-10"/><path class="tick t2" d="M14 32l5 5 9-10"/><path class="tick t3" d="M14 50l5 5 9-10"/></svg>`,
  // talk back: a reply that turns to face the other person
  `<div class="fx-flip"><span>Hi! I'm deaf.</span></div>`,
];
function featurePictures(grid) {
  if (!grid) return;
  const arts = grid.querySelectorAll('article');
  arts.forEach((a, i) => {
    if (!FX[i] || a.querySelector('.fx')) return;
    const fx = h('div', 'fx'); fx.setAttribute('aria-hidden', 'true'); fx.innerHTML = FX[i];
    a.prepend(fx);
    const go = () => { a.classList.remove('fx-go'); void a.offsetWidth; a.classList.add('fx-go'); };
    a.addEventListener('pointerenter', go);
    a.addEventListener('click', go);
  });
  const io = new IntersectionObserver((es) => es.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add('fx-go'); io.unobserve(e.target); }
  }), { threshold: 0.5 });
  arts.forEach(a => io.observe(a));
}

// ---------- the three steps fill in as you scroll ----------
function stepsProgress(sec, scroller) {
  if (!sec) return;
  sec.classList.add('steps-live');
  const ol = sec.querySelector('ol');
  const lis = [...ol.children];
  const update = () => {
    const r = ol.getBoundingClientRect();
    const view = (scroller ? scroller.getBoundingClientRect().height : innerHeight);
    const p = Math.max(0, Math.min(1, (view * 0.8 - r.top) / (r.height + view * 0.35)));
    ol.style.setProperty('--p', p.toFixed(3));
    lis.forEach((li, i) => li.classList.toggle('lit', p >= (i + 0.35) / lis.length));
  };
  (scroller || window).addEventListener('scroll', update, { passive: true });
  addEventListener('resize', update);
  update();
}

// ---------- privacy: where the speech goes ----------
function privacyFlow(box) {
  if (!box || box.dataset.mounted) return;
  box.dataset.mounted = '1';
  box.innerHTML = `
    <div class="flow-stage" aria-hidden="true">
      <div class="flow-node phone"><svg viewBox="0 0 24 24"><rect x="6" y="2" width="12" height="20" rx="3"/><path d="M10 18h4"/></svg><span>Your phone</span></div>
      <div class="flow-path"><i></i><i></i><i></i><i></i><i></i></div>
      <div class="flow-node cloud"><svg viewBox="0 0 24 24"><path d="M7 18h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 18z"/></svg><span>Online service</span></div>
    </div>
    <label class="flow-switch"><input type="checkbox" role="switch"><span>Private captions</span></label>
    <p class="flow-note" aria-live="polite"></p>`;
  const input = box.querySelector('input'), note = box.querySelector('.flow-note');
  const sync = () => {
    box.classList.toggle('private', input.checked);
    note.textContent = input.checked
      ? 'Private (the default): the speech AI runs on the phone. Nothing you hear leaves it, and it works offline.'
      : 'Online, only if you pick it: speech goes to Google (in Chrome) or Apple (on iPhone) and words come back.';
  };
  input.checked = true; // private is the default
  input.addEventListener('change', sync);
  sync();
}

// ---------- pitch: big numbers count up ----------
function countUp(root) {
  root.querySelectorAll('[aria-labelledby="hProblem"] .tile b').forEach((b) => {
    const m = /^([\d,.]+)(.*)$/.exec(b.textContent.trim());
    if (!m) return;
    const end = parseFloat(m[1].replace(/,/g, '')), rest = m[2], final = b.textContent;
    b.setAttribute('aria-label', final);
    const io = new IntersectionObserver((es) => {
      if (!es[0].isIntersecting) return; io.disconnect();
      const t0 = performance.now();
      const step = (t) => {
        const k = Math.min(1, (t - t0) / 1400), e = 1 - Math.pow(1 - k, 3);
        b.textContent = k < 1 ? Math.round(end * e) + rest : final;
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }, { threshold: 0.6 });
    io.observe(b);
  });
}

export function mountHome(root, { phone = null, scroller = null } = {}) {
  if (!root || root.dataset.motion) return;
  root.dataset.motion = '1';
  privacyFlow(root.querySelector('#privFlow'));          // a real control: always there
  if (reduced()) return;
  captionHeadline(root.querySelector('.home-hero h1'));
  soundClicks(root.querySelector('.home-hero'), phone);
  featurePictures(root.querySelector('.home-grid'));
  stepsProgress(root.querySelector('.home-steps'), scroller);
}

export function mountPitch(root) {
  if (!root || reduced() || navigator.webdriver) return;
  countUp(root);
}
