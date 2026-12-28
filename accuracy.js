// Accuracy lab: runs Sightline's AI on recordings with known answers and counts what it got right.
import {
  wordErrors, mixAtSnr, EVAL_CONDITIONS, summarizeAccuracy, summarizeAlerts, accuracyCSV,
  SoundAlerter, SOUND_TYPES, FIELD_SENTENCES, cleanAsrText,
  TrainedEvents, soundTypeProbs, sparseScores, denseScores, BeepDetector, clinkNotAlarm,
  KnockDetector, knockScore, isKnocking,
} from './core.js';

const $ = id => document.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const RATE = 16000;
const MP_BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-audio@1.3.0';
const YAMNET_URL = 'https://storage.googleapis.com/mediapipe-models/audio_classifier/yamnet/float32/1/yamnet.tflite';
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const status = t => { $('accStatus').textContent = t; };

let SET = { voices: [], clips: [] };
const audio = new Map(); // file → Float32Array
const own = [];          // voices people recorded here: { voice, text, samples }
const ownVoices = [];
let capRows = [], liveRows = [], sndRows = [];
let stopped = false;

// ---------- recordings ----------
function parseWav(buf) {
  const v = new DataView(buf);
  let p = 12, fmt = null;
  while (p + 8 <= v.byteLength) {
    const id = String.fromCharCode(v.getUint8(p), v.getUint8(p + 1), v.getUint8(p + 2), v.getUint8(p + 3));
    const size = v.getUint32(p + 4, true);
    if (id === 'fmt ') fmt = { ch: v.getUint16(p + 10, true), rate: v.getUint32(p + 12, true), bits: v.getUint16(p + 22, true) };
    if (id === 'data' && fmt && fmt.bits === 16) {
      const n = Math.floor(size / 2 / fmt.ch), out = new Float32Array(n);
      for (let i = 0; i < n; i++) out[i] = v.getInt16(p + 8 + i * 2 * fmt.ch, true) / 32768;
      return out;
    }
    p += 8 + size + (size & 1);
  }
  throw new Error('not a 16-bit WAV file');
}
async function clip(file) {
  if (!audio.has(file)) audio.set(file, parseWav(await (await fetch('media/eval/' + file)).arrayBuffer()));
  return audio.get(file);
}
// any audio file → 16 kHz mono
async function decode16k(arrayBuffer) {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const b = await ctx.decodeAudioData(arrayBuffer);
  ctx.close();
  const off = new OfflineAudioContext(1, Math.ceil(b.duration * RATE), RATE);
  const src = off.createBufferSource(); src.buffer = b; src.connect(off.destination); src.start();
  return (await off.startRendering()).getChannelData(0).slice();
}

// ---------- noise ----------
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function pinkNoise(n, seed = 7) {
  const r = rng(seed), out = new Float32Array(n);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < n; i++) {
    const w = r() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
    out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
  }
  return out;
}
// other people talking: four other sentences from other voices, on top of each other
async function babble(except, n) {
  const others = SET.clips.filter(c => c.voice !== except.voice && c.text !== except.text);
  const out = new Float32Array(n);
  for (let k = 0; k < 4; k++) {
    const c = others[(SET.clips.indexOf(except) * 7 + k * 11) % others.length];
    const x = await clip(c.file), off = (k * 4001) % x.length;
    for (let i = 0; i < n; i++) out[i] += x[(i + off) % x.length];
  }
  return out;
}
async function inRoom(c, samples, cond) {
  const room = EVAL_CONDITIONS.find(r => r.id === cond);
  if (!room.snr && room.snr !== 0) return samples;
  const noise = room.noise === 'pink' ? pinkNoise(samples.length, samples.length) : await babble(c, samples.length);
  return mixAtSnr(samples, noise, room.snr);
}

// ---------- Whisper (the same worker the app's private captions use) ----------
let worker = null, ready = null, runId = 0, workerModel = '', device = '';
const waiting = new Map();
function whisper() {
  const want = `onnx-community/whisper-${$('modelPick').value}.en`;
  if (ready && workerModel === want) return ready;
  if (worker) worker.terminate();
  workerModel = want;
  worker = new Worker(new URL('./asr-worker.js', import.meta.url), { type: 'module' });
  ready = new Promise((resolve, reject) => {
    worker.onmessage = ({ data: m }) => {
      if (m.type === 'progress') status(`Downloading the speech model: ${Math.round(m.loaded / m.total * 100)}%`);
      else if (m.type === 'ready') { device = m.device || 'wasm'; resolve(); }
      else if (m.type === 'text' || m.type === 'error') {
        const w = waiting.get(m.id);
        if (w) { waiting.delete(m.id); m.type === 'text' ? w.resolve(m) : w.reject(new Error(m.message)); }
        else if (m.type === 'error') reject(new Error(m.message));
      }
    };
    worker.onerror = e => reject(new Error(e.message || 'The speech model could not start.'));
  });
  worker.postMessage({ type: 'load', model: want, language: null });
  return ready;
}
async function transcribe(samples) {
  if (typeof window.__echoFakeASR === 'function') { const t0 = performance.now(); const text = await window.__echoFakeASR(samples); return { text, ms: performance.now() - t0 }; }
  await whisper();
  const id = ++runId;
  const copy = samples.slice();
  return new Promise((resolve, reject) => { waiting.set(id, { resolve, reject }); worker.postMessage({ type: 'run', id, samples: copy, language: null }, [copy.buffer]); });
}

// ---------- charts: one bar per group, the number written on it ----------
function bars(title, groups, { unit = '%', max = 100, note = '' } = {}) {
  const box = el('figure', 'acc-chart');
  box.appendChild(el('figcaption', null, title));
  for (const g of groups) {
    const row = el('div', 'acc-bar');
    row.appendChild(el('span', 'acc-bar-label', g.label));
    const track = el('span', 'acc-bar-track');
    const fill = el('span', 'acc-bar-fill');
    fill.style.width = `${Math.max(0, Math.min(100, (g.value / max) * 100))}%`;
    track.appendChild(fill);
    row.appendChild(track);
    row.appendChild(el('span', 'acc-bar-value', g.value === null ? '–' : `${g.value}${unit}`));
    row.title = g.tip || '';
    box.appendChild(row);
  }
  if (note) box.appendChild(el('p', 'hint', note));
  return box;
}
function tiles(items) {
  const t = el('div', 'acc-tiles');
  for (const [big, small] of items) { const d = el('div', 'acc-tile'); d.append(el('b', null, big), el('span', null, small)); t.appendChild(d); }
  return t;
}
function table(head, rows) {
  const d = el('details', 'acc-table');
  d.appendChild(el('summary', null, 'Show as a table'));
  const tb = el('table');
  const tr = el('tr'); head.forEach(h => tr.appendChild(el('th', null, h))); tb.appendChild(tr);
  rows.forEach(r => { const x = el('tr'); r.forEach(c => x.appendChild(el('td', null, String(c ?? '–')))); tb.appendChild(x); });
  d.appendChild(tb);
  return d;
}

function voicesInUse() { return [...SET.voices, ...ownVoices]; }
function renderCaptions(rows, out, fair) {
  const s = summarizeAccuracy(rows, voicesInUse());
  out.textContent = '';
  if (!rows.length) return s;
  out.appendChild(tiles([
    [`${s.accuracy}%`, `words right, over ${s.n} recordings`],
    [s.delayMs === null ? '–' : `${(s.delayMs / 1000).toFixed(1)} s`, 'median time to write a sentence, after it ends'],
    [s.speed === null ? '–' : `${s.speed}×`, s.speed >= 1 ? 'real time: it keeps up with talking on this device' : 'real time: slower than talking on this device, so captions lag'],
  ]));
  out.appendChild(bars('Word accuracy by room', s.byCond.map(g => ({ label: g.label, value: g.accuracy, tip: `${g.n} recordings` }))));
  out.appendChild(table(['Room', 'Recordings', 'Words right'], s.byCond.map(g => [g.label, g.n, g.accuracy + '%'])));
  const worst = [...rows].sort((a, b) => b.errors / b.words - a.errors / a.words).slice(0, 3).filter(r => r.errors);
  if (worst.length) {
    out.appendChild(el('h3', 'acc-sub', 'Where it went wrong'));
    const ul = el('ul', 'acc-misses');
    for (const r of worst) { const li = el('li'); li.append(el('span', null, `Said: ${r.said}`), el('span', null, `Heard: ${r.heard || '(nothing)'}`), el('small', null, `${r.voice}, ${EVAL_CONDITIONS.find(c => c.id === r.cond).label.toLowerCase()}`)); ul.appendChild(li); }
    out.appendChild(ul);
  }
  if (fair) {
    fair.textContent = '';
    fair.appendChild(bars('Word accuracy by voice (all rooms)', s.byVoice.map(g => ({ label: g.label, value: g.accuracy, tip: `${g.n} recordings` }))));
    fair.appendChild(table(['Voice', 'Recordings', 'Words right'], s.byVoice.map(g => [g.label, g.n, g.accuracy + '%'])));
    if (s.gap) {
      const p = el('p', 'acc-gap');
      p.textContent = s.gap.points <= 3
        ? `The voices score within ${s.gap.points} points of each other: no voice is clearly left behind in this test.`
        : `Gap: ${s.gap.points} points between ${s.gap.best.label} (${s.gap.best.accuracy}%) and ${s.gap.worst.label} (${s.gap.worst.accuracy}%). People with that kind of voice would see more wrong words.`;
      fair.appendChild(p);
    }
  }
  return s;
}

// ---------- 1. caption test ----------
function checks(box, items, name) {
  for (const it of items) {
    const l = el('label', 'acc-check');
    const i = el('input'); i.type = 'checkbox'; i.checked = true; i.value = it.id; i.name = name;
    l.append(i, document.createTextNode(' ' + it.label));
    box.appendChild(l);
  }
}
function picked(name) { return [...document.querySelectorAll(`input[name="${name}"]:checked`)].map(i => i.value); }
function progress(id, done, total) { $(id).hidden = false; $(id).firstElementChild.style.width = `${Math.round(done / total * 100)}%`; }

async function runCaptions() {
  const conds = picked('cond'), voices = picked('voice');
  const clips = [...SET.clips.filter(c => voices.includes(c.voice)), ...own.filter(o => voices.includes(o.voice))];
  if (!clips.length || !conds.length) { status('Pick at least one room and one voice.'); return; }
  stopped = false; capRows = [];
  $('capRun').disabled = true; $('capStop').hidden = false;
  status('Starting the speech model…');
  try {
    const total = clips.length * conds.length;
    for (const cond of conds) {
      for (const c of clips) {
        if (stopped) break;
        const raw = c.samples || await clip(c.file);
        const x = await inRoom(c, raw, cond);
        const r = await transcribe(x);
        r.text = cleanAsrText(r.text); // what the app would show
        const e = wordErrors(c.text, r.text);
        capRows.push({ kind: 'caption', model: $('modelPick').value, voice: c.voice, cond, said: c.text, heard: String(r.text || '').trim(), errors: e.errors, words: e.words, ms: Math.round(r.ms), seconds: Math.round(x.length / RATE * 100) / 100 });
        progress('capProg', capRows.length, total);
        $('capNow').textContent = `${capRows.length} of ${total}: “${String(r.text || '').trim()}”`;
        status(`Caption test: ${capRows.length} of ${total} recordings`);
      }
    }
    renderCaptions(capRows, $('capOut'), $('fairOut'));
    status(stopped ? `Stopped after ${capRows.length} recordings.` : `Caption test done: ${capRows.length} recordings.`);
  } catch (err) {
    status('The speech model could not run here: ' + err.message);
  }
  $('capRun').disabled = false; $('capStop').hidden = true;
  results();
}

// ---------- 2. add a voice ----------
let recI = 0;
function showRec() { $('recTarget').textContent = FIELD_SENTENCES[recI % FIELD_SENTENCES.length]; }
async function recordOne() {
  const code = ($('recCode').value.trim() || 'S1').slice(0, 10);
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false } }); }
  catch { $('recNote').textContent = 'The microphone is blocked. Allow it in the address bar and try again.'; return; }
  const rec = new MediaRecorder(stream), parts = [];
  rec.ondataavailable = e => parts.push(e.data);
  $('recBtn').disabled = true;
  rec.start();
  const words = $('recTarget').textContent.split(' ').length;
  $('recNote').textContent = 'Recording… read the sentence now.';
  await sleep(1500 + words * 420);
  await new Promise(r => { rec.onstop = r; rec.stop(); });
  stream.getTracks().forEach(t => t.stop());
  const samples = await decode16k(await new Blob(parts).arrayBuffer());
  const id = 'own-' + code.toLowerCase();
  if (!ownVoices.find(v => v.id === id)) {
    ownVoices.push({ id, label: `${code} (recorded here)` });
    checks($('voicePick'), [ownVoices[ownVoices.length - 1]], 'voice');
  }
  own.push({ voice: id, text: $('recTarget').textContent, samples });
  const n = own.filter(o => o.voice === id).length;
  $('recNote').textContent = `Saved ${n} of ${FIELD_SENTENCES.length} for ${code}. They stay in this tab only; run the caption test to include them.`;
  $('recBtn').disabled = false;
  recI++; showRec();
}

// ---------- 3. the speech service, out loud ----------
async function runLive() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { $('liveNow').textContent = 'This browser has no speech service. Use Chrome, Edge or Safari.'; return; }
  const clips = SET.clips.filter((c, i) => i % 5 === 0 || c.voice === 'zira').slice(0, 15);
  liveRows = [];
  $('liveRun').disabled = true;
  const ctx = new AudioContext();
  for (const c of clips) {
    const x = await clip(c.file);
    const heard = await new Promise(resolve => {
      const r = new SR(); r.lang = 'en-US'; r.interimResults = false; r.continuous = false;
      let text = '', endAt = 0;
      r.onresult = e => { text = [...e.results].map(x => x[0].transcript).join(' '); };
      r.onend = () => resolve({ text, ms: endAt ? performance.now() - endAt : 0 });
      r.onerror = () => {};
      r.start();
      setTimeout(() => {
        const b = ctx.createBuffer(1, x.length, RATE); b.copyToChannel(x, 0);
        const s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination);
        s.onended = () => { endAt = performance.now(); setTimeout(() => { try { r.stop(); } catch { /* ended */ } }, 2500); };
        s.start();
      }, 400);
    });
    const e = wordErrors(c.text, heard.text);
    liveRows.push({ kind: 'live', voice: c.voice, cond: 'quiet', said: c.text, heard: heard.text, errors: e.errors, words: e.words, ms: Math.round(heard.ms), seconds: x.length / RATE });
    $('liveNow').textContent = `${liveRows.length} of ${clips.length}: “${heard.text}”`;
  }
  ctx.close();
  const s = summarizeAccuracy(liveRows, SET.voices);
  $('liveOut').textContent = '';
  $('liveOut').appendChild(tiles([[`${s.accuracy}%`, `words right, over ${s.n} sentences played out loud`]]));
  $('liveRun').disabled = false;
  results();
}

// ---------- 4. sound alerts ----------
// Test sounds made here, at 16 kHz: what each one should set off ('none': nothing should go off)
function tone(n, f, fn) { const out = new Float32Array(n); for (let i = 0; i < n; i++) out[i] = fn(i / RATE, f); return out; }
function makeSounds() {
  const S = 4 * RATE, sq = (t, f) => Math.sign(Math.sin(2 * Math.PI * f * t)) * 0.5;
  const smoke = tone(S, 3100, (t, f) => { const k = t % 4; return (k < 1.5 && (k % 1) < 0.5) ? sq(t, f) : 0; });
  // low-tone smoke alarm: 520 Hz square wave, T3 pattern (made for deep sleepers and hard-of-hearing people)
  const lowSmoke = tone(S, 520, (t, f) => { const k = t % 4; return (k < 1.5 && (k % 1) < 0.5) ? sq(t, f) : 0; });
  const clockAlarm = tone(S, 2048, (t, f) => { const k = t % 1; return (k < 0.5 && (k % 0.125) < 0.07) ? sq(t, f) * 0.8 : 0; });
  const bell = (t, f, at) => t < at ? 0 : Math.exp(-(t - at) * 2.2) * (Math.sin(2 * Math.PI * f * (t - at)) + 0.4 * Math.sin(2 * Math.PI * f * 2.76 * (t - at)) + 0.2 * Math.sin(2 * Math.PI * f * 5.4 * (t - at))) * 0.35;
  const doorbell = tone(S, 659, t => bell(t, 659, 0.1) + bell(t, 523, 0.75) + bell(t, 659, 2.1) + bell(t, 523, 2.75));
  const r = rng(3), knock = new Float32Array(S);
  for (const at of [0.2, 0.45, 0.7, 2.0, 2.25, 2.5]) { const s = Math.floor(at * RATE); let lp = 0; for (let i = 0; i < 1600; i++) { lp = lp * 0.86 + (r() * 2 - 1) * 0.14; knock[s + i] += lp * 6 * Math.exp(-i / 260) + Math.sin(2 * Math.PI * 140 * i / RATE) * 0.4 * Math.exp(-i / 400); } }
  const siren = new Float32Array(S); let ph = 0;
  for (let i = 0; i < S; i++) { const f = 950 + 450 * Math.sin(2 * Math.PI * (i / RATE) / 2); ph += 2 * Math.PI * f / RATE; siren[i] = Math.sin(ph) * 0.45; }
  const horn = tone(S, 0, t => { const on = (t % 2) < 1.2; return on ? (((t * 420) % 1) - 0.5 + ((t * 525) % 1) - 0.5) * 0.35 : 0; });
  const chords = tone(S, 0, t => { const roots = [261.6, 349.2, 392, 329.6]; const f = roots[Math.floor(t) % 4]; return [1, 1.26, 1.5].reduce((a, m) => a + Math.sin(2 * Math.PI * f * m * t), 0) * 0.15 * Math.exp(-(t % 1) * 1.5); });
  return [
    { name: 'Smoke alarm beeps', target: 'alarm', x: smoke },
    { name: 'Alarm clock', target: 'alarm', x: clockAlarm },
    { name: 'Low-tone smoke alarm (520 Hz)', target: 'alarm', x: lowSmoke },
    { name: 'Doorbell (ding-dong)', target: 'doorbell', x: doorbell },
    { name: 'Knocking', target: 'doorbell', x: knock },
    { name: 'Siren', target: 'siren', x: siren },
    { name: 'Car horn', target: 'siren', x: horn },
    { name: 'Music', target: 'none', x: chords },
    { name: 'Fan noise', target: 'none', x: pinkNoise(S, 11) },
  ];
}
const added = [];
let classifier = null;
async function yamnet() {
  if (window.__echoFakeYamnet) return { classify: window.__echoFakeYamnet };
  if (classifier) return classifier;
  status('Loading the sound model…');
  const mp = await import(`${MP_BASE}/audio_bundle.mjs`);
  const files = await mp.FilesetResolver.forAudioTasks(`${MP_BASE}/wasm`);
  classifier = await mp.AudioClassifier.createFromOptions(files, { baseOptions: { modelAssetPath: YAMNET_URL }, maxResults: -1, scoreThreshold: 0 });
  return classifier;
}
// like the app: a 0.975 s window every 0.5 s, through the same alert rules, plus the site's sound training
// (voice-model.json) the way the app uses it: its own alerts, and noise it knows holds back non-urgent alerts
let siteModel;
async function trainedModel() {
  if (siteModel !== undefined) return siteModel;
  try { const m = await (await fetch('voice-model.json', { cache: 'no-cache' })).json(); siteModel = m && Array.isArray(m.classes) && Array.isArray(m.W) ? m : null; } catch { siteModel = null; }
  return siteModel;
}
async function alertsFor(x, model) {
  const c = await yamnet();
  let t = 0;
  const alerter = new SoundAlerter({ now: () => t }), ev = new TrainedEvents({ now: () => t }), beeps = new BeepDetector();
  const enabled = Object.fromEntries(Object.keys(SOUND_TYPES).map(k => [k, k !== 'name' && k !== 'speech' && k !== 'loud']));
  const fired = [], win = Math.round(RATE * 0.975), hop = RATE / 2;
  // the knock check, as the app runs it (on every block of sound), with when each burst was heard
  const kd = new KnockDetector(), bursts = [];
  for (let i = 0; i < x.length; i += 2048) { const b = kd.push(x.subarray(i, i + 2048), RATE); if (b) bursts.push({ at: (i + 2048) / RATE * 1000, b }); }
  const aiKnock = [];
  let knockAt = -1e9;
  for (let s = 0; s + win <= x.length; s += hop) {
    t = s / RATE * 1000;
    let res;
    try { res = c.classify(x.subarray(s, s + win), RATE); } catch { continue; }
    const best = new Map(), idx = new Map();
    for (const r of res || []) for (const k of (r.classifications && r.classifications[0] && r.classifications[0].categories) || []) {
      if (!best.has(k.categoryName) || best.get(k.categoryName) < k.score) best.set(k.categoryName, k.score);
      if (k.index >= 0 && (!idx.has(k.index) || idx.get(k.index) < k.score)) idx.set(k.index, k.score);
    }
    const cats = [...best].map(([categoryName, score]) => ({ categoryName, score }));
    const probs = model ? soundTypeProbs(model, denseScores(sparseScores([...idx].map(([index, score]) => ({ index, score }))))) : null;
    const trained = probs ? ev.push(model, probs) : { alerts: [] };
    // as the app does since Dec 27: everyday noise no longer switches other alerts off
    const en = { ...enabled };
    aiKnock.push({ t, k: knockScore(cats) });
    const recentKnock = Math.max(0, ...aiKnock.filter(a => t - a.t <= 3000).map(a => a.k));
    const now = alerter.push(cats, en).map(f => f.type);
    while (bursts.length && bursts[0].at <= t + win / RATE * 1000) {
      const { at, b } = bursts.shift();
      if (isKnocking(b, { knock: recentKnock })) { knockAt = at; if (!now.includes('doorbell') && alerter.fire('doorbell')) now.push('doorbell'); }
    }
    // the team's trained layer only counts "doorbell" when something door-like was heard too
    if (trained.alerts.includes('doorbell') && !(t - knockAt < 4000 || Math.max(0, ...aiKnock.filter(a => t - a.t <= 2500).map(a => a.k)) >= 0.1)) trained.alerts = trained.alerts.filter(a => a !== 'doorbell');
    for (const a of trained.alerts) if (en[a] !== false && !now.includes(a) && alerter.fire(a)) now.push(a);
    // the beeping-alarm check, as the app does it
    if (!window.__accNoBeep && beeps.push(x.subarray(s, s + win), RATE) && en.alarm && !now.includes('alarm') && !clinkNotAlarm(cats) && alerter.fire('alarm')) now.push('alarm');
    for (const f of now) if (!fired.includes(f)) fired.push(f);
  }
  return fired;
}
async function runSounds() {
  $('sndRun').disabled = true; sndRows = [];
  try {
    const base = makeSounds();
    const speech = SET.clips.filter((c, i) => i % 12 === 0).slice(0, 4);
    const items = [];
    for (const b of base) {
      items.push({ ...b, room: 'quiet' });
      if (b.target !== 'none') items.push({ ...b, room: 'noise', x: mixAtSnr(b.x, pinkNoise(b.x.length, 5), 10) });
    }
    for (const c of speech) items.push({ name: `Talking (${c.voice})`, target: 'none', room: 'quiet', x: await clip(c.file) });
    for (const a of added) items.push({ ...a, room: 'real recording' });
    const model = window.__accNoModel ? null : await trainedModel();
    for (const it of items) {
      const fired = await alertsFor(it.x, model);
      sndRows.push({ kind: 'sound', target: it.target, name: it.name, cond: it.room, fired, seconds: it.x.length / RATE });
      progress('sndProg', sndRows.length, items.length);
      status(`Sound test: ${sndRows.length} of ${items.length}`);
    }
    renderSounds(sndRows, $('sndOut')); window.__accSnd = sndRows; // for the automated rerun
    status('Sound test done.');
  } catch (err) { status('The sound model could not run here: ' + err.message); }
  $('sndRun').disabled = false;
  results();
}
function renderSounds(rows, out) {
  const s = summarizeAlerts(rows);
  out.textContent = '';
  out.appendChild(tiles([
    [`${s.catchRate}%`, `caught (${s.caught} of ${s.positives} alarm, doorbell and siren tests)`],
    [String(s.falseAlerts), `false alerts in ${s.negatives} tests of talking, music and fan noise`],
    [String(s.wrongType), 'tests where a different alert also went off'],
  ]));
  const label = t => (SOUND_TYPES[t] || {}).title || t;
  out.appendChild(bars('Caught, by kind of sound', Object.entries(s.byType).map(([t, b]) => ({ label: label(t), value: Math.round(b.caught / b.n * 100), tip: `${b.caught} of ${b.n}` }))));
  out.appendChild(table(['Test sound', 'Room', 'Should set off', 'Went off'], rows.map(r => [r.name, r.cond, r.target === 'none' ? 'nothing' : label(r.target), r.fired.length ? r.fired.map(label).join(', ') : 'nothing'])));
  return s;
}

// ---------- results ----------
function summary() {
  return {
    at: new Date().toISOString(), device: navigator.userAgent.replace(/\s*\([^)]*\)\s*/, ' ').slice(0, 80),
    captions: capRows.length ? { model: `Whisper ${$('modelPick').value}`, device, ...summarizeAccuracy(capRows, voicesInUse()) } : null,
    live: liveRows.length ? summarizeAccuracy(liveRows, SET.voices) : null,
    sounds: sndRows.length ? summarizeAlerts(sndRows) : null,
  };
}
function results() {
  const any = capRows.length + liveRows.length + sndRows.length > 0;
  $('csvBtn').disabled = !any; $('jsonBtn').disabled = !any;
  window.__accResults = { summary: summary(), rows: [...capRows, ...liveRows, ...sndRows] };
}
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
}
$('csvBtn').addEventListener('click', () => download('echolens-accuracy.csv', accuracyCSV([...capRows, ...liveRows, ...sndRows]), 'text/csv'));
$('jsonBtn').addEventListener('click', () => download('echolens-accuracy.json', JSON.stringify(summary(), null, 1), 'application/json'));

// the team's last full run, saved with the site (media/eval/results.json)
async function showSaved() {
  try {
    const r = await (await fetch('media/eval/results.json', { cache: 'no-cache' })).json();
    const c = r.captions, s = r.sounds;
    const day = (x) => new Date(x).toLocaleDateString([], { year: 'numeric', month: 'long', day: 'numeric' });
    const when = r.soundsAt && day(r.soundsAt) !== day(r.at) ? `Captions run on ${day(r.at)}, sound test on ${day(r.soundsAt)},` : `Run on ${day(r.at)}`;
    $('savedMeta').textContent = `${when} in ${r.device}. Press the buttons below to run it again on this device.`;
    const t = tiles([
      [`${c.accuracy}%`, `words right (private captions, ${c.n} recordings, 3 rooms)`],
      ...c.byCond.map(g => [`${g.accuracy}%`, g.label.toLowerCase()]),
      [c.gap ? `${c.gap.points} pts` : '–', 'gap between the best and worst voice'],
      [`${(c.delayMs / 1000).toFixed(1)} s`, 'median time to write a sentence'],
      ...(s ? [[`${s.caught} of ${s.positives}`, 'test alarms, doorbells and sirens caught (made-up sounds; real recordings next)'], [String(s.falseAlerts), `false alerts in ${s.negatives} tests of talking, music and fan noise`]] : []),
    ]);
    $('savedTiles').replaceWith(t); t.id = 'savedTiles';
    $('accSaved').hidden = false;
  } catch { /* no saved run yet */ }
}

// ---------- start ----------
(async () => {
  SET = await (await fetch('media/eval/set.json')).json();
  checks($('condPick'), EVAL_CONDITIONS, 'cond');
  checks($('voicePick'), SET.voices, 'voice');
  for (const [k, v] of Object.entries(SOUND_TYPES)) if (['alarm', 'siren', 'glass', 'doorbell', 'baby', 'dog', 'phone', 'water'].includes(k)) $('sndLabel').append(new Option(v.title, k));
  $('sndLabel').append(new Option('Nothing should go off', 'none'));
  showRec();
  showSaved();
  $('capRun').addEventListener('click', runCaptions);
  $('capStop').addEventListener('click', () => { stopped = true; });
  $('recBtn').addEventListener('click', recordOne);
  $('recSkip').addEventListener('click', () => { recI++; showRec(); });
  $('liveRun').addEventListener('click', runLive);
  $('sndRun').addEventListener('click', runSounds);
  $('sndFiles').addEventListener('change', async e => {
    for (const f of e.target.files) {
      try { added.push({ name: f.name, target: $('sndLabel').value, x: await decode16k(await f.arrayBuffer()) }); }
      catch { $('sndAdded').textContent = `Couldn't read ${f.name}.`; }
    }
    $('sndAdded').textContent = `${added.length} real recording${added.length === 1 ? '' : 's'} added. They're included in the next sound test and stay on this device.`;
    e.target.value = '';
  });
  window.__accReady = true;
  status(`${SET.clips.length} test recordings ready.`);
})();
