import {
  mergeSettings, parseNames, findName, highlightParts, SoundAlerter, LoudDetector, Transcript,
  SOUND_TYPES, LEVELS, speechErrorMessage, QUICK_PHRASES, DEMO_SCRIPT, DEFAULT_SHOW_CARD,
  timeLabel, isUnsure, clamp,
} from './core.js';

const MP_VERSION = '1.3.0';
const MP_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-audio@${MP_VERSION}`;
const YAMNET_URL = 'https://storage.googleapis.com/mediapipe-models/audio_classifier/yamnet/float32/1/yamnet.tflite';
const KEY = 'echolens.settings';
const HKEY = 'echolens.history';

const $ = id => document.getElementById(id);
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const canVibrate = typeof navigator.vibrate === 'function';

// ---------- settings ----------
function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }
function saveJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode or full */ } }
let S = mergeSettings(loadJSON(KEY));
function save() { saveJSON(KEY, S); }

const transcript = new Transcript();
const alerter = new SoundAlerter();
const loud = new LoudDetector();
const state = {
  listening: false, demo: false, demoTimers: [],
  recog: null, recogWanted: false, restarts: [],
  audio: null, classifier: null, classifierState: 'idle', micShared: true,
  wakeLock: null, sessionStart: 0, speaking: false, alertTimer: 0,
};

// ---------- small helpers ----------
let noticeTimer = 0;
function notice(text, { action, onAction, sticky = false, tone = 'warn' } = {}) {
  clearTimeout(noticeTimer);
  if (!text) { $('notice').hidden = true; return; }
  $('noticeText').textContent = text;
  $('notice').style.borderLeftColor = tone === 'ok' ? 'var(--accent)' : tone === 'info' ? 'var(--info)' : '';
  const b = $('noticeAction');
  b.hidden = !action;
  if (action) { b.textContent = action; b.onclick = () => { notice(null); onAction(); }; }
  $('notice').hidden = false;
  if (!sticky) noticeTimer = setTimeout(() => { $('notice').hidden = true; }, 9000);
}

function setStatus() {
  const pill = $('statusPill');
  pill.className = 'pill';
  let text = 'Paused';
  if (state.demo) { pill.classList.add('on', 'demo'); text = 'Demo'; }
  else if (state.listening) {
    pill.classList.add('on');
    const parts = [];
    if (S.captions && SR && state.recogWanted) parts.push('captions');
    if (S.soundAlerts && state.audio) parts.push('sounds');
    text = parts.length ? 'Listening' : 'Starting…';
  }
  $('statusText').textContent = text;
  const on = state.listening || state.demo;
  $('mainBtn').classList.toggle('on', on);
  $('mainLabel').textContent = on ? (state.demo ? 'Stop' : 'Pause') : 'Start';
  $('mainBtn').setAttribute('aria-label', on ? (state.demo ? 'Stop the demo' : 'Pause listening') : 'Start listening');
  $('mainIcon').innerHTML = on
    ? '<path d="M9 5v14M15 5v14"/>'
    : '<path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zM6 11a6 6 0 0 0 12 0M12 17v4"/>';
  renderWatch();
}

function renderWatch() {
  const w = $('watchList');
  w.textContent = '';
  const add = (t) => { const s = document.createElement('span'); s.textContent = t; w.appendChild(s); };
  if (!S.soundAlerts) { add('Sound alerts off'); }
  else if (state.classifierState === 'loading') { add('Getting sound alerts ready…'); }
  else if (state.classifierState === 'failed') { add('🔊 Loud sounds only (offline)'); }
  else if (state.listening && !state.micShared) { add('Sound alerts wait while captions run'); }
  else {
    for (const [k, def] of Object.entries(SOUND_TYPES)) {
      if (k === 'loud' || k === 'name' || !S.alertTypes[k]) continue;
      add(`${def.icon} ${def.title}`);
    }
  }
  if (S.alertTypes.name && S.names.length) add(`👋 ${S.names[0]}`);
}

function applyLook() {
  document.body.dataset.theme = S.theme;
  document.documentElement.style.setProperty('--cap-size', S.textSize + 'px');
  const meta = document.querySelector('meta[name="theme-color"]');
  meta.content = S.theme === 'light' ? '#f5f7f9' : S.theme === 'contrast' ? '#000000' : '#0f1720';
}

// ---------- captions ----------
const captionsEl = $('captions');
// Captions follow the newest words unless you scroll back to read; then a "New words" button appears.
let follow = true;
captionsEl.addEventListener('scroll', () => {
  follow = captionsEl.scrollHeight - captionsEl.scrollTop - captionsEl.clientHeight < 60;
  if (follow) $('jumpBtn').hidden = true;
}, { passive: true });
function nearBottom() { return follow; }
function scrollDown(force) {
  if (force || follow) { captionsEl.scrollTop = captionsEl.scrollHeight; follow = true; $('jumpBtn').hidden = true; }
  else $('jumpBtn').hidden = false;
}
$('jumpBtn').addEventListener('click', () => scrollDown(true));

function fillLineEl(el, line) {
  el.textContent = '';
  const time = document.createElement('span');
  time.className = 'time';
  time.textContent = timeLabel(line.at);
  el.appendChild(time);
  const txt = document.createElement('span');
  txt.className = 'txt';
  if (line.you) txt.textContent = line.text;
  else {
    for (const p of highlightParts(line.text, activeNames())) {
      if (p.name) { const m = document.createElement('mark'); m.className = 'name-hit'; m.textContent = p.text; txt.appendChild(m); }
      else txt.appendChild(document.createTextNode(p.text));
    }
  }
  el.appendChild(txt);
  const unsure = !line.you && S.showUnsure && isUnsure(line.confidence);
  el.classList.toggle('unsure', unsure);
  if (unsure) {
    const tag = document.createElement('span');
    tag.className = 'unsure-tag';
    tag.textContent = 'may be wrong';
    el.appendChild(tag);
  }
}

let lastLineEl = null;
function addLineEl(line, cls = '') {
  const stick = nearBottom();
  $('emptyState').hidden = true;
  if (lastLineEl) lastLineEl.classList.remove('latest');
  const el = document.createElement('p');
  el.className = 'line latest ' + cls + (line.you ? ' you' : '');
  fillLineEl(el, line);
  $('lines').appendChild(el);
  lastLineEl = el;
  while ($('lines').children.length > 300) $('lines').firstChild.remove();
  scrollDown(stick);
  return el;
}

function addSoundLine(type, extra) {
  const def = SOUND_TYPES[type];
  const el = document.createElement('p');
  el.className = 'line sound';
  el.textContent = `${def.icon} ${def.title}${extra ? ': ' + extra : ''} · ${timeLabel(Date.now())}`;
  const stick = nearBottom();
  $('emptyState').hidden = true;
  $('lines').appendChild(el);
  scrollDown(stick);
}

function onInterim(text) {
  if (state.speaking) return;
  transcript.setInterim(text);
  $('interim').textContent = transcript.interim;
  scrollDown(false);
  checkName(text);
}

function onFinal(text, confidence) {
  if (state.speaking) return;
  const r = transcript.addFinal(text, confidence);
  $('interim').textContent = '';
  if (!r) return;
  if (r.replaced && lastLineEl && !lastLineEl.classList.contains('sound')) fillLineEl(lastLineEl, r.line);
  else addLineEl(r.line);
  checkName(text);
}

// The demo uses "Alex" if you haven't told EchoLens your name.
function activeNames() { return state.demo && !S.names.length ? ['Alex'] : S.names; }

function checkName(text) {
  if (!S.alertTypes.name || !activeNames().length) return;
  const hit = findName(text, activeNames());
  if (hit && alerter.fire('name')) raiseAlert('name', `“${hit}”`);
}

// ---------- alerts ----------
function raiseAlert(type, extra) {
  const def = SOUND_TYPES[type];
  if (!def || !S.alertTypes[type]) return;
  const lvl = def.level;
  $('alertIcon').textContent = def.icon;
  $('alertTitle').textContent = type === 'name' && extra ? `Someone said ${extra}` : def.title;
  $('alertDetail').textContent = `${def.detail} · ${timeLabel(Date.now())}`;
  const a = $('alert');
  a.className = 'alert ' + lvl;
  const stick = nearBottom();
  a.hidden = false;
  scrollDown(stick);
  clearTimeout(state.alertTimer);
  if (lvl !== 'urgent') state.alertTimer = setTimeout(() => { a.hidden = true; }, 8000);
  if (S.vibrate && canVibrate) { try { navigator.vibrate(LEVELS[lvl].vibrate); } catch { /* ignore */ } }
  if (S.flash) {
    const f = $('flash');
    f.className = 'flash ' + lvl;
    void f.offsetWidth;
    f.classList.add('go');
    setTimeout(() => f.classList.remove('go'), 1300);
  }
  addSoundLine(type, type === 'name' ? extra : '');
}

// ---------- speech recognition (captions) ----------
function startRecognition() {
  if (!SR || !S.captions) return false;
  if (state.recog) return true;
  const now = Date.now();
  state.restarts = state.restarts.filter(t => now - t < 15000);
  state.restarts.push(now);
  let r;
  try { r = new SR(); } catch { return false; }
  r.lang = S.language;
  r.continuous = true;
  r.interimResults = true;
  r.maxAlternatives = 1;
  r.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const res = e.results[i];
      if (res.isFinal) onFinal(res[0].transcript, res[0].confidence);
      else interim += res[0].transcript;
    }
    onInterim(interim);
  };
  r.onerror = (e) => handleSpeechError(e.error);
  r.onend = () => {
    if (state.recog === r) state.recog = null;
    if (state.recogWanted && !document.hidden) {
      const fast = state.restarts.length < 8;
      setTimeout(() => { if (state.recogWanted && !state.recog) startRecognition(); }, fast ? 250 : 2000);
    }
  };
  try { r.start(); } catch { /* already started */ }
  state.recog = r;
  return true;
}

function stopRecognition() {
  state.recogWanted = false;
  const r = state.recog;
  state.recog = null;
  if (r) { try { r.onend = null; r.abort(); } catch { /* ignore */ } }
  transcript.setInterim('');
  $('interim').textContent = '';
}

function handleSpeechError(code) {
  if (code === 'audio-capture' && state.audio) {
    // Some phones can't give the microphone to captions and sound alerts at once.
    state.micShared = false;
    stopAudio();
    notice('On this phone, captions and sound alerts can\'t use the microphone at the same time. Captions are on now. Turn captions off in Settings to use sound alerts.', { sticky: true });
    setStatus();
    return;
  }
  const m = speechErrorMessage(code);
  if (!m) return;
  if (m.fatal) {
    state.recogWanted = false;
    notice(m.text, { sticky: true, action: 'Try again', onAction: () => { stopListening(); startListening(); } });
    if (!state.audio) stopListening();
    setStatus();
  } else {
    notice(m.text);
  }
}

// ---------- microphone + sound alerts ----------
async function getMic() {
  return navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true, channelCount: 1 },
  });
}

async function startAudio(stream) {
  if (state.audio) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = new AC();
  if (ctx.state === 'suspended') { try { await ctx.resume(); } catch { /* ignore */ } }
  const src = ctx.createMediaStreamSource(stream);
  const proc = ctx.createScriptProcessor(2048, 1, 1);
  const rate = ctx.sampleRate;
  const win = new Float32Array(Math.round(rate * 0.975));
  let filled = 0, sinceClassify = 0;
  proc.onaudioprocess = (ev) => {
    const input = ev.inputBuffer.getChannelData(0);
    let sum = 0;
    for (let i = 0; i < input.length; i++) sum += input[i] * input[i];
    const rms = Math.sqrt(sum / input.length);
    $('meterFill').style.width = Math.min(100, Math.round(Math.sqrt(rms) * 220)) + '%';
    // slide the 1-second window
    if (input.length >= win.length) { win.set(input.subarray(input.length - win.length)); filled = win.length; }
    else { win.copyWithin(0, input.length); win.set(input, win.length - input.length); filled = Math.min(win.length, filled + input.length); }
    if (!S.soundAlerts) return;
    if (state.classifier) {
      sinceClassify += input.length;
      if (filled === win.length && sinceClassify >= rate * 0.5) { sinceClassify = 0; classify(win.slice(), rate); }
    } else if (state.classifierState === 'failed' && loud.push(rms) && alerter.fire('loud')) {
      raiseAlert('loud');
    }
  };
  src.connect(proc);
  proc.connect(ctx.destination); // the processor only runs when connected; it outputs silence
  state.audio = { ctx, src, proc, stream };
  if (S.soundAlerts) loadClassifier();
}

function stopAudio() {
  const a = state.audio;
  state.audio = null;
  if (!a) return;
  try { a.proc.disconnect(); a.src.disconnect(); } catch { /* ignore */ }
  a.stream.getTracks().forEach(t => t.stop());
  a.ctx.close().catch(() => {});
  $('meterFill').style.width = '0';
  alerter.reset();
}

function classify(samples, rate) {
  let results;
  try { results = state.classifier.classify(samples, rate); } catch { return; }
  const best = new Map();
  for (const r of results || []) {
    for (const c of (r.classifications && r.classifications[0] && r.classifications[0].categories) || []) {
      if (!best.has(c.categoryName) || best.get(c.categoryName) < c.score) best.set(c.categoryName, c.score);
    }
  }
  handleCategories([...best].map(([categoryName, score]) => ({ categoryName, score })));
}

function handleCategories(categories) {
  const enabled = { ...S.alertTypes };
  // "Someone is talking" is only useful while captions are off.
  if (S.captions && state.recogWanted) enabled.speech = false;
  for (const f of alerter.push(categories, enabled)) raiseAlert(f.type);
}

async function loadClassifier() {
  if (state.classifier || state.classifierState === 'loading') return;
  state.classifierState = 'loading';
  renderWatch();
  try {
    const mp = await import(`${MP_BASE}/audio_bundle.mjs`);
    const files = await mp.FilesetResolver.forAudioTasks(`${MP_BASE}/wasm`);
    state.classifier = await mp.AudioClassifier.createFromOptions(files, {
      baseOptions: { modelAssetPath: YAMNET_URL },
      maxResults: 8,
      scoreThreshold: 0.15,
    });
    state.classifierState = 'ready';
  } catch (err) {
    console.warn('EchoLens: sound model unavailable', err);
    state.classifierState = 'failed';
    notice('Sound alerts couldn\'t download, so for now EchoLens will alert you to loud sounds only. It will try again next time you\'re online.');
  }
  renderWatch();
}

// ---------- start / stop ----------
async function startListening() {
  if (state.listening) return;
  if (state.demo) stopDemo(false);
  if (!window.isSecureContext) {
    notice('The microphone only works on a secure (https) page. Open EchoLens from its https:// address.', { sticky: true });
    return;
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    notice('This browser can\'t use the microphone. Try Chrome on Android, or Safari on iPhone.', { sticky: true });
    return;
  }
  if (!S.captions && !S.soundAlerts) {
    notice('Captions and sound alerts are both off. Turn one on in Settings.', { action: 'Open Settings', onAction: openSettings });
    return;
  }
  let stream;
  try { stream = await getMic(); }
  catch (err) {
    const n = err && err.name;
    if (n === 'NotAllowedError' || n === 'SecurityError') {
      notice('EchoLens isn\'t allowed to use the microphone. Allow the microphone for this site (the icon next to the web address), then tap Start.', { sticky: true });
    } else if (n === 'NotFoundError') {
      notice('No microphone was found. Plug one in or use a phone, then tap Start.', { sticky: true });
    } else {
      notice('The microphone is busy. Close other apps that use it, then tap Start.', { sticky: true });
    }
    return;
  }
  state.listening = true;
  state.sessionStart = Date.now();
  state.micShared = true;
  notice(null);

  if (S.captions && SR) {
    state.recogWanted = true;
    startRecognition();
  } else if (S.captions && !SR) {
    notice('This browser can\'t make captions. Use Chrome (Android, computer) or Safari (iPhone). Sound alerts still work here.', { sticky: true });
  }
  if (S.soundAlerts) await startAudio(stream);
  else stream.getTracks().forEach(t => t.stop());
  keepAwake();
  setStatus();
}

function stopListening() {
  const was = state.listening;
  state.listening = false;
  stopRecognition();
  stopAudio();
  releaseAwake();
  if (was) saveSession();
  setStatus();
}

async function keepAwake() {
  if (!S.keepAwake || !('wakeLock' in navigator) || state.wakeLock) return;
  try {
    state.wakeLock = await navigator.wakeLock.request('screen');
    state.wakeLock.addEventListener('release', () => { state.wakeLock = null; });
  } catch { /* not allowed right now */ }
}
function releaseAwake() { if (state.wakeLock) { state.wakeLock.release().catch(() => {}); state.wakeLock = null; } }

document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (state.listening) {
    keepAwake();
    if (state.recogWanted && !state.recog) startRecognition();
    if (state.audio && state.audio.ctx.state === 'suspended') state.audio.ctx.resume().catch(() => {});
  }
});
window.addEventListener('pagehide', () => { if (state.listening) saveSession(); });

// ---------- demo ----------
function startDemo() {
  if (state.listening) stopListening();
  stopDemo(false);
  state.demo = true;
  const name = activeNames()[0] || 'Alex';
  notice('This is a demo. The microphone is off. Watch the captions and alerts.', { tone: 'info', sticky: true });
  for (const step of DEMO_SCRIPT) {
    state.demoTimers.push(setTimeout(() => {
      if (step.interim) onInterim(step.interim.replace('{name}', name));
      if (step.final) onFinal(step.final.replace('{name}', name), step.confidence);
      if (step.sound) raiseAlert(step.sound);
      if (step.end) stopDemo(true);
    }, step.at));
  }
  setStatus();
}

function stopDemo(finished) {
  state.demoTimers.forEach(clearTimeout);
  state.demoTimers = [];
  const was = state.demo;
  state.demo = false;
  alerter.lastFired = {};
  if (was) {
    $('interim').textContent = '';
    if (finished) notice('That\'s the demo. Tap Start when you\'re ready to try it for real.', { tone: 'ok', sticky: true, action: 'Start now', onAction: startListening });
    else notice(null);
  }
  setStatus();
}

// ---------- dialogs ----------
function open(d) { if (!d.open) d.showModal(); }
function close(d) { if (d.open) d.close(); }
document.querySelectorAll('dialog').forEach(d => {
  d.addEventListener('click', (e) => { if (e.target === d && d.id !== 'welcome') close(d); });
  d.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => close(d)));
});

// Welcome
function showStep(i) {
  document.querySelectorAll('#welcome .step').forEach(s => { s.hidden = Number(s.dataset.step) !== i; });
  document.querySelectorAll('#welcome .dots span').forEach((s, k) => s.classList.toggle('on', k === i));
  const first = document.querySelector(`#welcome .step[data-step="${i}"] button, #welcome .step[data-step="${i}"] input`);
  if (first) first.focus();
}
let step = 0;
document.querySelectorAll('#welcome [data-next]').forEach(b => b.addEventListener('click', () => {
  if (step === 2) { S.names = parseNames($('welcomeName').value); save(); renderWatch(); }
  step += 1;
  showStep(step);
}));
function finishWelcome() {
  const typed = parseNames($('welcomeName').value);
  if (typed.length) S.names = typed;
  S.onboarded = true;
  save();
  close($('welcome'));
  renderWatch();
}
$('welcomeAllow').addEventListener('click', () => { finishWelcome(); startListening(); });
$('welcomeLater').addEventListener('click', () => {
  finishWelcome();
  notice('Whenever you\'re ready, tap Start.', { tone: 'info' });
});
$('demoFromWelcome').addEventListener('click', () => { S.onboarded = true; save(); close($('welcome')); startDemo(); });
$('welcomeTestBuzz').addEventListener('click', () => {
  if (canVibrate) { navigator.vibrate(LEVELS.attention.vibrate); $('welcomeBuzzNote').textContent = 'Did you feel it? If not, check that vibration is on in your phone\'s settings.'; }
  else $('welcomeBuzzNote').textContent = 'This browser can\'t vibrate (iPhones don\'t allow it), so EchoLens will flash the screen instead.';
  const f = $('flash'); f.className = 'flash attention'; void f.offsetWidth; f.classList.add('go'); setTimeout(() => f.classList.remove('go'), 1300);
});

// Settings
function openSettings() {
  $('sizeRange').value = S.textSize;
  $('sizePreview').style.fontSize = S.textSize + 'px';
  document.querySelectorAll('[data-theme-pick]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.themePick === S.theme)));
  $('langSelect').value = S.language;
  $('optCaptions').checked = S.captions;
  $('optUnsure').checked = S.showUnsure;
  $('namesInput').value = S.names.join(', ');
  $('optSound').checked = S.soundAlerts;
  $('optVibrate').checked = S.vibrate;
  $('optVibrate').disabled = !canVibrate;
  $('vibrateNote').textContent = canVibrate ? '' : 'This browser can\'t vibrate (iPhones don\'t allow it). Keep "Flash the screen" on.';
  $('optFlash').checked = S.flash;
  $('optAwake').checked = S.keepAwake;
  $('optHistory').checked = S.saveHistory;
  const grid = $('typeToggles');
  grid.textContent = '';
  for (const [k, def] of Object.entries(SOUND_TYPES)) {
    const lab = document.createElement('label');
    lab.className = 'type-chip';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = !!S.alertTypes[k];
    cb.addEventListener('change', () => { S.alertTypes[k] = cb.checked; save(); renderWatch(); });
    const t = document.createElement('span');
    t.textContent = `${def.icon} ${def.title}`;
    lab.append(cb, t);
    grid.appendChild(lab);
  }
  $('eraseAll').textContent = 'Erase everything EchoLens saved';
  eraseArmed = false;
  open($('settings'));
}
$('settingsBtn').addEventListener('click', openSettings);
$('sizeRange').addEventListener('input', (e) => {
  S.textSize = clamp(Number(e.target.value), 18, 72);
  $('sizePreview').style.fontSize = S.textSize + 'px';
  applyLook(); save();
});
document.querySelectorAll('[data-theme-pick]').forEach(b => b.addEventListener('click', () => {
  S.theme = b.dataset.themePick; applyLook(); save();
  document.querySelectorAll('[data-theme-pick]').forEach(x => x.setAttribute('aria-checked', String(x === b)));
}));
$('langSelect').addEventListener('change', (e) => {
  S.language = e.target.value; save();
  if (state.recog) { try { state.recog.abort(); } catch { /* restarts with new language */ } }
});
function bindToggle(id, key, after) {
  $(id).addEventListener('change', (e) => { S[key] = e.target.checked; save(); if (after) after(); setStatus(); });
}
bindToggle('optCaptions', 'captions', () => {
  if (!state.listening) return;
  if (S.captions) {
    if (SR) {
      // free the mic for captions on phones that can't share it
      if (!state.micShared) stopAudio();
      state.recogWanted = true; startRecognition();
    }
  } else {
    stopRecognition();
    if (S.soundAlerts && !state.audio) getMic().then(startAudio).catch(() => {});
  }
});
bindToggle('optUnsure', 'showUnsure', rerenderLines);
bindToggle('optSound', 'soundAlerts', () => {
  if (!state.listening) return;
  if (S.soundAlerts && !state.audio && state.micShared) getMic().then(startAudio).catch(() => {});
  if (S.soundAlerts && state.audio) loadClassifier();
});
bindToggle('optVibrate', 'vibrate');
bindToggle('optFlash', 'flash');
bindToggle('optAwake', 'keepAwake', () => { if (S.keepAwake && state.listening) keepAwake(); else releaseAwake(); });
bindToggle('optHistory', 'saveHistory');
$('namesInput').addEventListener('change', (e) => { S.names = parseNames(e.target.value); save(); renderWatch(); rerenderLines(); });
$('testAlertBtn').addEventListener('click', () => { close($('settings')); setTimeout(() => raiseAlert('doorbell'), 250); });
$('replayWelcome').addEventListener('click', () => { close($('settings')); step = 0; showStep(0); open($('welcome')); });
let eraseArmed = false;
$('eraseAll').addEventListener('click', () => {
  if (!eraseArmed) { eraseArmed = true; $('eraseAll').textContent = 'Tap again to erase. This can\'t be undone.'; return; }
  try { localStorage.removeItem(KEY); localStorage.removeItem(HKEY); } catch { /* ignore */ }
  S = mergeSettings(null);
  S.onboarded = true; save();
  transcript.clear(); $('lines').textContent = ''; lastLineEl = null; $('emptyState').hidden = false;
  applyLook(); close($('settings')); renderWatch();
  notice('Everything EchoLens saved has been erased.', { tone: 'ok' });
});

function rerenderLines() {
  $('lines').textContent = '';
  lastLineEl = null;
  for (const l of transcript.lines) addLineEl(l);
  if (!transcript.lines.length) $('emptyState').hidden = false;
}

// Text size buttons
function bump(d) { S.textSize = clamp(S.textSize + d, 18, 72); applyLook(); save(); scrollDown(true); }
$('smallerBtn').addEventListener('click', () => bump(-4));
$('biggerBtn').addEventListener('click', () => bump(4));

// Main button
$('mainBtn').addEventListener('click', () => {
  if (state.demo) stopDemo(false);
  else if (state.listening) stopListening();
  else startListening();
});

// Alert banner
$('alertClose').addEventListener('click', () => { $('alert').hidden = true; });
$('noticeClose').addEventListener('click', () => notice(null));

// Reply
const phrasesEl = $('phrases');
for (const p of QUICK_PHRASES) {
  const b = document.createElement('button');
  b.textContent = p;
  b.addEventListener('click', () => { $('replyText').value = p; $('replyText').focus(); });
  phrasesEl.appendChild(b);
}
$('replyBtn').addEventListener('click', () => {
  $('speakNote').textContent = 'speechSynthesis' in window ? '' : 'This browser can\'t speak out loud. Use "Show it big" instead.';
  open($('reply'));
});
$('speakBtn').addEventListener('click', () => {
  const text = $('replyText').value.trim();
  if (!text) { $('replyText').focus(); return; }
  if (!('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = S.language;
  state.speaking = true;
  const done = () => { setTimeout(() => { state.speaking = false; }, 700); };
  u.onend = done; u.onerror = done;
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
  setTimeout(done, 15000);
  const line = transcript.addYou(text);
  if (line) addLineEl(line);
  $('replyText').value = '';
  close($('reply'));
});
$('bigBtn').addEventListener('click', () => {
  const text = $('replyText').value.trim();
  if (!text) { $('replyText').focus(); return; }
  const line = transcript.addYou(text);
  if (line) addLineEl(line);
  $('replyText').value = '';
  close($('reply'));
  openShow(text, false);
});

// Show card
function openShow(text, isCard) {
  $('showText').textContent = text;
  $('showText').contentEditable = 'false';
  $('editShowBtn').hidden = !isCard;
  $('editShowBtn').textContent = 'Edit';
  $('showInner').classList.remove('flipped');
  open($('show'));
}
$('showBtn').addEventListener('click', () => openShow(S.showCard || DEFAULT_SHOW_CARD, true));
$('flipBtn').addEventListener('click', () => $('showInner').classList.toggle('flipped'));
$('editShowBtn').addEventListener('click', () => {
  const t = $('showText');
  if (t.contentEditable === 'true') {
    t.contentEditable = 'false';
    S.showCard = t.innerText.trim() || DEFAULT_SHOW_CARD; save();
    $('editShowBtn').textContent = 'Edit';
  } else {
    t.contentEditable = 'true'; t.focus();
    $('editShowBtn').textContent = 'Save';
  }
});
$('show').addEventListener('close', () => {
  const t = $('showText');
  if (t.contentEditable === 'true') { t.contentEditable = 'false'; S.showCard = t.innerText.trim() || DEFAULT_SHOW_CARD; save(); }
});

// History
function saveSession() {
  if (!S.saveHistory) return;
  const lines = transcript.lines.filter(l => l.at >= state.sessionStart);
  if (!lines.length) return;
  const text = lines.map(l => `[${timeLabel(l.at)}] ${l.you ? 'You: ' : ''}${l.text}`).join('\n');
  const all = loadJSON(HKEY) || [];
  const id = state.sessionStart;
  const idx = all.findIndex(h => h.id === id);
  const item = { id, start: state.sessionStart, end: Date.now(), lines: lines.length, text };
  if (idx >= 0) all[idx] = item; else all.unshift(item);
  saveJSON(HKEY, all.slice(0, 30));
}
function renderHistory() {
  const list = $('historyList');
  list.textContent = '';
  const all = loadJSON(HKEY) || [];
  if (!S.saveHistory && !all.length) {
    const p = document.createElement('p');
    p.className = 'hint';
    p.textContent = 'EchoLens isn\'t saving conversations. To keep them on this phone, turn on "Save conversations" in Settings.';
    list.appendChild(p);
  } else if (!all.length) {
    const p = document.createElement('p');
    p.className = 'hint';
    p.textContent = 'No saved conversations yet. They appear here after you pause.';
    list.appendChild(p);
  }
  for (const h of all) {
    const card = document.createElement('div');
    card.className = 'hist-item';
    const t = document.createElement('h4');
    t.textContent = new Date(h.start).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    const p = document.createElement('p');
    p.textContent = `${h.lines} line${h.lines === 1 ? '' : 's'}`;
    const pre = document.createElement('div');
    pre.className = 'hist-text'; pre.hidden = true; pre.textContent = h.text;
    const row = document.createElement('div'); row.className = 'row';
    const mk = (label, fn, cls = 'secondary') => { const b = document.createElement('button'); b.className = cls + ' grow'; b.textContent = label; b.addEventListener('click', fn); row.appendChild(b); return b; };
    const showB = mk('Read', () => { pre.hidden = !pre.hidden; showB.textContent = pre.hidden ? 'Read' : 'Hide'; });
    const copyB = mk('Copy', async () => { try { await navigator.clipboard.writeText(h.text); copyB.textContent = 'Copied ✓'; } catch { copyB.textContent = 'Can\'t copy'; } });
    mk('Download', () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([h.text], { type: 'text/plain' }));
      a.download = `EchoLens ${new Date(h.start).toISOString().slice(0, 16).replace('T', ' ').replace(':', '-')}.txt`;
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
    let armed = false;
    const delB = mk('Delete', () => {
      if (!armed) { armed = true; delB.textContent = 'Tap again'; return; }
      saveJSON(HKEY, (loadJSON(HKEY) || []).filter(x => x.id !== h.id));
      renderHistory();
    }, 'danger');
    card.append(t, p, row, pre);
    list.appendChild(card);
  }
}
$('historyBtn').addEventListener('click', () => { if (state.listening) saveSession(); renderHistory(); open($('history')); });

// Keyboard: space toggles listening when nothing else is focused
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && (e.target === document.body || e.target === captionsEl) && !document.querySelector('dialog[open]')) {
    e.preventDefault(); $('mainBtn').click();
  }
});

// ---------- boot ----------
applyLook();
setStatus();
if (!S.onboarded) { showStep(0); open($('welcome')); }
const params = new URLSearchParams(location.search);
if (params.get('demo') === '1') { close($('welcome')); startDemo(); }
if ('serviceWorker' in navigator && params.get('nosw') !== '1') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

// Test hooks (used by the automated tests; harmless for users).
window.__echo = {
  get S() { return S; }, state, transcript, alerter,
  onFinal, onInterim, raiseAlert, handleSpeechError, handleCategories, startDemo, stopDemo,
};
