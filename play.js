// "Try it here": four small hands-on demos for the home page and the pitch page.
// Everything runs in the page: the captions tab uses the browser's own speech service,
// Catch up uses the same recap code as the app.
import { recap, highlightParts } from './core.js';

const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const buzz = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch {} };

function flash(stage, kind) {
  stage.classList.remove('flash-info', 'flash-urgent');
  void stage.offsetWidth;
  stage.classList.add(kind === 'urgent' ? 'flash-urgent' : 'flash-info');
}

function captionLine(text, names, who, dir) {
  const p = h('p', 'pl-line');
  if (who) {
    const tag = h('span', 'pl-who', who.toUpperCase() + ':');
    p.append(tag, ' ');
  }
  if (dir) { const a = h('span', 'pl-dir', dir.arrow + ' ' + dir.text); p.append(a, ' '); }
  let hit = false;
  for (const part of highlightParts(text, names)) {
    if (part.name) { hit = true; p.append(h('mark', null, part.text)); } else p.append(document.createTextNode(part.text));
  }
  return { p, hit };
}

// ---------- 1. Talk and watch ----------
function captionsTab(panel) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  panel.innerHTML = `
    <div class="pl-controls">
      <button class="primary pl-go" type="button"></button>
      <label class="pl-field"><span>Your name</span><input type="text" class="pl-name" value="Sam" autocomplete="off"></label>
      <label class="pl-field pl-size"><span>Text size</span><input type="range" min="18" max="44" value="26" class="pl-range"></label>
    </div>
    <div class="pl-stage pl-cc" aria-live="polite"><p class="pl-hint"></p></div>
    <p class="pl-note"></p>`;
  const go = panel.querySelector('.pl-go'), stage = panel.querySelector('.pl-stage'), note = panel.querySelector('.pl-note');
  const nameIn = panel.querySelector('.pl-name'), range = panel.querySelector('.pl-range');
  const hint = stage.querySelector('.pl-hint');
  const names = () => nameIn.value.split(',').map(s => s.trim()).filter(Boolean);
  range.addEventListener('input', () => stage.style.setProperty('--pl-size', range.value + 'px'));
  stage.style.setProperty('--pl-size', range.value + 'px');
  let rec = null, on = false, interim = null, timer = 0;
  const add = (text, who) => {
    hint.hidden = true;
    const { p, hit } = captionLine(text, names(), who);
    stage.insertBefore(p, interim && interim.isConnected ? interim : null);
    while (stage.querySelectorAll('.pl-line').length > 5) stage.querySelector('.pl-line').remove();
    if (hit) { flash(stage, 'info'); buzz([90, 70, 90, 70, 90]); note.textContent = 'Your name was said: the phone would tap you three times.'; }
  };
  const setInterim = (t) => {
    if (!interim) { interim = h('p', 'pl-line pl-interim'); stage.append(interim); }
    interim.textContent = t;
  };
  const sample = [
    ['Ms. Park', 'Okay everyone, the science fair is next Friday at six.'],
    ['Jordan', 'Can someone bring the poster board?'],
    ['Ms. Park', 'Sam, could you bring it on Wednesday?'],
  ];
  const playSample = () => {
    on = true; go.textContent = 'Stop'; let i = 0;
    const next = () => {
      if (!on || i >= sample.length) { stop(); return; }
      const [who, text] = sample[i++]; const ws = text.split(' '); let k = 0;
      const step = () => {
        if (!on) return;
        k++; setInterim(ws.slice(0, k).join(' '));
        if (k < ws.length) timer = setTimeout(step, reduced() ? 0 : 140);
        else { interim.remove(); interim = null; add(text, who); timer = setTimeout(next, 700); }
      };
      step();
    };
    next();
  };
  const stop = () => {
    on = false; clearTimeout(timer);
    if (rec) { try { rec.stop(); } catch {} }
    if (interim) { interim.remove(); interim = null; }
    go.textContent = SR ? 'Talk and watch' : 'Play a sample';
  };
  const start = () => {
    if (!SR) { playSample(); return; }
    rec = new SR(); rec.continuous = true; rec.interimResults = true; rec.lang = navigator.language || 'en-US';
    rec.onresult = (e) => {
      let tmp = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) { if (interim) { interim.remove(); interim = null; } add(r[0].transcript.trim()); }
        else tmp += r[0].transcript;
      }
      if (tmp) setInterim(tmp);
    };
    rec.onerror = (e) => {
      note.textContent = e.error === 'not-allowed' ? 'The microphone is blocked for this page. Here is a sample instead.' : 'The speech service stopped. Here is a sample instead.';
      rec = null; stop(); playSample();
    };
    rec.onend = () => { if (on && rec) { try { rec.start(); } catch {} } };
    on = true; go.textContent = 'Stop'; note.textContent = 'Listening. Say something, and try saying your name.';
    try { rec.start(); } catch { playSample(); }
  };
  go.addEventListener('click', () => (on ? stop() : start()));
  hint.textContent = SR ? 'Tap "Talk and watch", allow the microphone, and speak. Your words appear here.' : 'This browser has no speech service. Play a sample to see how captions look.';
  stop();
  note.textContent = SR ? 'Uses your browser\'s speech service. Nothing is saved.' : '';
  return stop;
}

// ---------- 2. Who said it, and from where ----------
const PEOPLE = [
  { id: 'front', name: 'Ms. Park', x: 160, y: 46, dir: { arrow: '↑', text: 'in front' }, line: 'Open your books to page forty-two, please.' },
  { id: 'left', name: 'Jordan', x: 52, y: 130, dir: { arrow: '←', text: 'on your left' }, line: 'Sam, did you finish the lab sheet?' },
  { id: 'right', name: 'Ava', x: 268, y: 130, dir: { arrow: '→', text: 'on your right' }, line: 'I think the answer is twelve.' },
  { id: 'back', name: 'Coach Lee', x: 160, y: 214, dir: { arrow: '↓', text: 'behind you' }, line: 'Hey, you dropped your pencil.' },
];
function roomTab(panel) {
  panel.innerHTML = `
    <p class="pl-lead">Tap a person. Their words arrive with their name and the direction they came from, worked out by the glasses' four microphones.</p>
    <div class="pl-room-wrap">
      <svg class="pl-room" viewBox="0 0 320 260" role="group" aria-label="A classroom seen from above. You are in the middle.">
        <rect x="110" y="95" width="100" height="70" rx="6" class="pl-table"/>
        <g class="pl-you" aria-hidden="true"><circle cx="160" cy="130" r="22"/><path d="M146 128h9M165 128h9M155 128h10" /><text x="160" y="170">You</text></g>
      </svg>
      <div class="pl-stage pl-cc pl-room-log" aria-live="polite"><p class="pl-hint">Tap anyone in the room.</p></div>
    </div>`;
  const svg = panel.querySelector('svg'), log = panel.querySelector('.pl-room-log');
  for (const p of PEOPLE) {
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('class', 'pl-person'); g.setAttribute('tabindex', '0'); g.setAttribute('role', 'button');
    g.setAttribute('aria-label', `${p.name}, ${p.dir.text}. Tap to hear them.`);
    g.innerHTML = `<circle class="pl-ring" cx="${p.x}" cy="${p.y}" r="26"/><circle cx="${p.x}" cy="${p.y}" r="18"/><text x="${p.x}" y="${p.y + (p.id === 'back' ? 38 : p.id === 'front' ? -28 : 40)}">${p.name}</text>`;
    const say = () => {
      svg.querySelectorAll('.pl-person').forEach(x => x.classList.remove('talking'));
      g.classList.add('talking');
      log.querySelector('.pl-hint')?.remove();
      const { p: line, hit } = captionLine(p.line, ['Sam'], p.name, p.dir);
      log.append(line);
      while (log.querySelectorAll('.pl-line').length > 3) log.querySelector('.pl-line').remove();
      if (hit) { flash(log, 'info'); buzz([90, 70, 90, 70, 90]); }
      else buzz(40);
    };
    g.addEventListener('click', say);
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); say(); } });
    svg.append(g);
  }
}

// ---------- 3. Sounds you'd miss ----------
const SOUNDS = [
  { id: 'door', label: 'Doorbell', title: 'Someone at the door', detail: 'Doorbell or knocking', kind: 'info', pattern: [200, 100, 200] },
  { id: 'smoke', label: 'Smoke alarm', title: 'Smoke alarm', detail: 'Keeps buzzing until you say you have seen it', kind: 'urgent', pattern: [600, 200, 600, 200, 600] },
  { id: 'name', label: 'Someone says "Sam"', title: '"Sam"', detail: 'Someone said your name', kind: 'info', pattern: [90, 70, 90, 70, 90] },
  { id: 'baby', label: 'Baby crying', title: 'Baby crying', detail: 'From the next room', kind: 'attention', pattern: [300, 150, 300] },
];
function soundsTab(panel) {
  panel.innerHTML = `
    <p class="pl-lead">Pick a sound. On a phone it buzzes in a pattern you learn to recognise, flashes the screen, and shows on your watch.</p>
    <div class="pl-sounds"></div>
    <div class="pl-stage pl-phone" aria-live="assertive"><p class="pl-hint">Nothing yet. The phone is listening for alarms, the door, a baby, your name and more.</p></div>
    <div class="pl-buzz" aria-hidden="true"></div>`;
  const row = panel.querySelector('.pl-sounds'), stage = panel.querySelector('.pl-phone'), bz = panel.querySelector('.pl-buzz');
  let rep = 0;
  for (const s of SOUNDS) {
    const b = h('button', 'secondary', s.label); b.type = 'button';
    b.addEventListener('click', () => {
      clearInterval(rep);
      stage.textContent = '';
      const card = h('div', 'pl-alert ' + s.kind);
      card.append(h('b', null, s.title), h('span', null, s.detail));
      stage.append(card);
      bz.textContent = '';
      s.pattern.forEach((ms, i) => { if (i % 2 === 0) { const d = h('i'); d.style.width = Math.max(10, ms / 6) + 'px'; bz.append(d); } });
      bz.classList.remove('go'); void bz.offsetWidth; bz.classList.add('go');
      flash(stage, s.kind === 'urgent' ? 'urgent' : 'info'); buzz(s.pattern);
      if (s.kind === 'urgent') {
        const ok = h('button', 'primary', "I've seen it"); ok.type = 'button';
        card.append(ok);
        rep = setInterval(() => { flash(stage, 'urgent'); buzz(s.pattern); }, 2600);
        ok.addEventListener('click', () => { clearInterval(rep); card.classList.add('done'); ok.remove(); card.querySelector('span').textContent = 'Seen. If nobody confirms, Sightline can text someone for help.'; });
      }
    });
    row.append(b);
  }
  return () => clearInterval(rep);
}

// ---------- 4. Catch me up ----------
const CLASS = [
  ['Ms. Park', 'Okay everyone, settle down please.'],
  ['Ms. Park', 'The science fair is next Friday at 6 pm in the gym.'],
  ['Ms. Park', 'Each group needs a title and three photos of the experiment.'],
  ['Jordan', 'Our volcano photos are almost done.'],
  ['Ms. Park', 'Bring your poster board on Wednesday so I can check it.'],
  ['Jordan', 'Sam, can you bring the poster board?'],
  ['Ms. Park', 'Remember the photos need short captions too.'],
  ['Jordan', 'I can print the photos at the library after school.'],
];
function recapTab(panel) {
  panel.innerHTML = `
    <p class="pl-lead">You looked down at your notes for two minutes. This is what was said. Tap <b>Catch me up</b>.</p>
    <div class="pl-split">
      <div class="pl-stage pl-transcript"></div>
      <div class="pl-recap"><button class="primary" type="button">Catch me up</button><div class="pl-recap-out" aria-live="polite"></div></div>
    </div>`;
  const tr = panel.querySelector('.pl-transcript'), out = panel.querySelector('.pl-recap-out');
  const t0 = Date.now() - 120000;
  const lines = CLASS.map(([from, text], i) => ({ from, text, at: t0 + i * 15000 }));
  for (const l of lines) tr.append(captionLine(l.text, ['Sam'], l.from).p);
  panel.querySelector('.pl-recap button').addEventListener('click', (e) => {
    const r = recap(lines, { names: ['Sam'] });
    out.textContent = '';
    const group = (title, items, cls) => {
      if (!items.length) return;
      out.append(h('h4', cls, title));
      const ul = h('ul');
      for (const l of items) { const li = h('li'); li.append(h('b', null, l.from + ': '), l.text); ul.append(li); }
      out.append(ul);
    };
    group('Asked you', r.questions, 'q');
    group('Dates and things to bring', r.plans);
    group('Main points', r.points);
    e.currentTarget.textContent = 'Catch me up again';
  });
}

const TABS = [
  ['captions', 'Talk and watch', captionsTab],
  ['room', 'Who said it', roomTab],
  ['sounds', 'Sounds you\'d miss', soundsTab],
  ['recap', 'Catch me up', recapTab],
];

export function mountPlay(root) {
  if (!root || root.dataset.mounted) return;
  root.dataset.mounted = '1';
  const list = h('div', 'pl-tabs'); list.setAttribute('role', 'tablist'); list.setAttribute('aria-label', 'Try Sightline');
  const panels = h('div', 'pl-panels');
  const stops = [];
  const uid = Math.random().toString(36).slice(2, 7);
  TABS.forEach(([id, label, build], i) => {
    const tab = h('button', 'pl-tab', label); tab.type = 'button';
    tab.id = `pl-${uid}-t-${id}`; tab.setAttribute('role', 'tab'); tab.setAttribute('aria-controls', `pl-${uid}-p-${id}`);
    const panel = h('div', 'pl-panel'); panel.id = `pl-${uid}-p-${id}`; panel.setAttribute('role', 'tabpanel'); panel.setAttribute('aria-labelledby', tab.id);
    const stop = build(panel); if (stop) stops.push(stop);
    tab.addEventListener('click', () => select(i));
    tab.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (d) { e.preventDefault(); const n = (i + d + TABS.length) % TABS.length; select(n); list.children[n].focus(); }
    });
    list.append(tab); panels.append(panel);
  });
  function select(n) {
    stops.forEach(s => s());
    [...list.children].forEach((t, i) => { t.setAttribute('aria-selected', String(i === n)); t.tabIndex = i === n ? 0 : -1; });
    [...panels.children].forEach((p, i) => { p.hidden = i !== n; });
  }
  root.append(list, panels);
  select(0);
  return { stop: () => stops.forEach(s => s()) };
}
