// EchoLens training lab: machine learning for every part of EchoLens that listens.
// YAMNet (a neural network trained on millions of sound clips) turns each half second of sound into
// 521 scores. Here you record labeled examples of the types of sound in your own places, and train a
// classifier on top of those scores (transfer learning). Each type has a job in the app: Talking drives
// the lip-reading buzz, alert types raise their alerts, tag types go into the captions, and everyday
// noise is learned so it's left alone. The name step teaches name alerts how captions spell your name.
import {
  sparseScores, denseScores, recordingClass, trainSoundTypes, soundTypeProbs, scoreSoundTypes,
  splitRecordings, SpeechGate, TALKING, voicing, voiceBuzz, VoiceFeel,
  LAB_TYPES, roleOf, roleWords, keepSoundFrames, TrainedEvents, isIgnoredNoise,
  mergeSettings, findName, SOUND_TYPES,
} from './core.js';

const MP_BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-audio@1.3.0';
const YAMNET_URL = 'https://storage.googleapis.com/mediapipe-models/audio_classifier/yamnet/float32/1/yamnet.tflite';
const $ = id => document.getElementById(id);
const REC_KEY = 'echolens.lab.recs';
const LAB_MODEL_KEY = 'echolens.lab.model';
const USE_KEY = 'echolens.voiceModel'; // the app's lip-reading mode reads this
const REC_SECONDS = 8;
const canVibrate = typeof navigator.vibrate === 'function';

function load(k, fallback) { try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; } }
function store(k, v) {
  try { localStorage.setItem(k, JSON.stringify(v)); return true; }
  catch { $('recNote').textContent = 'The lab\'s storage on this phone is full. Export, then erase some recordings.'; return false; }
}

// Recordings from the first version of the lab (loudness measurements, no sound model) can't be used.
let recs = load(REC_KEY, []);
const oldCount = recs.filter(r => !Array.isArray(r.frames)).length;
recs = recs.filter(r => Array.isArray(r.frames));
if (oldCount) store(REC_KEY, recs);
let model = load(LAB_MODEL_KEY, null);
function okModel(m) {
  if (!m || ![2, 3].includes(m.version) || !Array.isArray(m.classes)) return null;
  if (!m.roles) m.roles = Object.fromEntries(m.classes.map(c => [c, roleOf(c)]));
  return m;
}
model = okModel(model);
if (!model) localStorage.removeItem(LAB_MODEL_KEY);
const events = new TrainedEvents();

const audio = { ctx: null, stream: null, proc: null };
let classifier = null, classifierState = 'idle';
const loudness = new VoiceFeel();
let gate = new SpeechGate(model || {});
let talkOn = false;
let recording = null; // { talk, kind, frames, until }
const lastOld = [], lastNew = [];
let buzzing = false;

// ---------- the AI sound model ----------
async function loadClassifier() {
  if (classifier || classifierState === 'loading') return;
  classifierState = 'loading';
  $('labStatus').textContent = 'Loading the AI sound model…';
  try {
    const mp = await import(`${MP_BASE}/audio_bundle.mjs`);
    const files = await mp.FilesetResolver.forAudioTasks(`${MP_BASE}/wasm`);
    // every one of the 521 scores, not just the top few: they're what the classifier learns from
    classifier = await mp.AudioClassifier.createFromOptions(files, {
      baseOptions: { modelAssetPath: YAMNET_URL }, maxResults: -1, scoreThreshold: 0,
    });
    classifierState = 'ready';
    $('labStatus').textContent = audio.ctx ? 'Listening' : 'Sound model ready. Microphone off';
  } catch (err) {
    console.warn('lab: sound model unavailable', err);
    classifierState = 'failed';
    $('labStatus').textContent = 'The AI sound model couldn\'t download. Check the internet connection and reload.';
  }
}

function classify(samples, rate) {
  let results;
  try { results = classifier.classify(samples, rate); } catch { return; }
  const best = new Map();
  for (const r of results || []) {
    for (const c of (r.classifications && r.classifications[0] && r.classifications[0].categories) || []) {
      const cur = best.get(c.index);
      if (!cur || cur.score < c.score) best.set(c.index, { index: c.index, score: c.score, name: c.categoryName });
    }
  }
  const cats = [...best.values()];
  let sum = 0;
  for (let i = samples.length - Math.round(rate * 0.5); i < samples.length; i++) sum += samples[i] * samples[i];
  onFrame(denseScores(sparseScores(cats)), cats, Math.sqrt(sum / Math.round(rate * 0.5)));
}

// ---------- microphone ----------
async function micOn() {
  try {
    audio.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
    });
  } catch {
    $('labStatus').textContent = 'The microphone is blocked. Allow it for this site, then try again.';
    return false;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  audio.ctx = new AC();
  if (audio.ctx.state === 'suspended') await audio.ctx.resume().catch(() => {});
  const src = audio.ctx.createMediaStreamSource(audio.stream);
  audio.proc = audio.ctx.createScriptProcessor(2048, 1, 1);
  const rate = audio.ctx.sampleRate;
  const win = new Float32Array(Math.round(rate * 0.975));
  let filled = 0, since = 0;
  audio.proc.onaudioprocess = e => {
    const input = e.inputBuffer.getChannelData(0);
    win.copyWithin(0, input.length);
    win.set(input, win.length - input.length);
    filled = Math.min(win.length, filled + input.length);
    since += input.length;
    if (classifier && filled === win.length && since >= rate * 0.5) { since = 0; classify(win.slice(), rate); }
    onBlock(input, rate);
  };
  src.connect(audio.proc);
  audio.proc.connect(audio.ctx.destination);
  $('micBtn').textContent = 'Turn off the microphone';
  $('labStatus').textContent = classifierState === 'ready' ? 'Listening' : 'Listening. Loading the AI sound model…';
  loadClassifier();
  return true;
}
function micOff() {
  if (audio.stream) audio.stream.getTracks().forEach(t => t.stop());
  if (audio.ctx) audio.ctx.close().catch(() => {});
  audio.ctx = audio.stream = audio.proc = null;
  if (recording) cancelRecording();
  stopBuzz();
  $('micBtn').textContent = 'Turn on the microphone';
  $('labStatus').textContent = 'Microphone off';
  $('ring').className = '';
}
$('micBtn').addEventListener('click', () => (audio.ctx ? micOff() : micOn()));

// ---------- every half second: what type of sound is this? ----------
function onFrame(vec, categories, level = 0) {
  if (recording) {
    recording.frames.push(sparseScores(categories));
    recording.levels.push(level);
    if (Date.now() >= recording.until) finishRecording();
  }
  const top = [...(categories || [])].sort((a, b) => b.score - a.score).slice(0, 3)
    .filter(c => c.score >= 0.05).map(c => `${c.name || '#' + c.index} ${Math.round(c.score * 100)}%`);
  $('yamTop').textContent = top.length ? top.join(' · ') : 'nothing clear';
  if (!model) return;
  const probs = soundTypeProbs(model, vec);
  const ti = model.classes.indexOf(TALKING);
  const wasTalking = talkOn;
  talkOn = gate.push(ti >= 0 && probs[ti] >= model.threshold);
  renderLive(probs);
  // what the app would do with this half second
  const ev = events.push(model, probs);
  if (talkOn && !wasTalking) logEvent('Buzzing along with talking', 'ev-talk');
  for (const a of ev.alerts) logEvent(`Alert: ${SOUND_TYPES[a] ? SOUND_TYPES[a].title : a}`, "ev-alert");
  for (const t of ev.tags) logEvent(`Caption tag: [${t}]`, 'ev-tag');
  if (!talkOn && isIgnoredNoise(model, probs)) {
    let top = 0;
    for (let c = 1; c < probs.length; c++) if (probs[c] > probs[top]) top = c;
    if (lastIgnored !== model.classes[top]) logEvent(`Left alone: ${model.classes[top]}`, 'ev-ignore');
    lastIgnored = model.classes[top];
  } else lastIgnored = '';
}
let lastIgnored = '';
function logEvent(text, cls) {
  const ul = $('liveEvents');
  if (ul.firstElementChild && ul.firstElementChild.textContent === 'Nothing yet.') ul.textContent = '';
  const li = document.createElement('li');
  li.className = cls;
  li.textContent = `${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}  ${text}`;
  ul.prepend(li);
  while (ul.children.length > 6) ul.lastChild.remove();
}

function renderLive(probs) {
  const list = $('liveTypes');
  list.textContent = '';
  model.classes.map((name, i) => ({ name, p: probs[i] })).sort((a, b) => b.p - a.p).forEach(({ name, p }) => {
    const li = document.createElement('li');
    if (name === TALKING) li.className = 'talk';
    const label = document.createElement('span');
    label.textContent = `${name} ${Math.round(p * 100)}%`;
    const bar = document.createElement('div');
    bar.className = 'lab-progress';
    const fill = document.createElement('div');
    fill.style.width = Math.round(p * 100) + '%';
    bar.appendChild(fill);
    li.append(label, bar);
    list.appendChild(li);
  });
}

// ---------- every ~40 ms: the buzz itself ----------
let blockCount = 0;
function onBlock(samples, rate) {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  const rms = Math.sqrt(sum / samples.length);
  const loudEnough = rms > Math.max(loudness.floor * 2, 0.008);
  const v = loudEnough ? voicing(samples, rate) : { clarity: 0 };
  const voicedMin = model ? model.voicedMin : 0.6;
  // before training: anything that hums and is louder than the room buzzes (that's the random buzzing)
  const oldBuzz = v.clarity >= 0.6 && loudEnough;
  const newBuzz = !!model && talkOn && v.clarity >= voicedMin;
  loudness.push(rms, model ? talkOn : oldBuzz);
  track(lastOld, oldBuzz);
  track(lastNew, newBuzz);
  const on = model ? newBuzz : oldBuzz;
  const ratio = rms / loudness.base;
  const loud = ratio >= (model ? model.loudRatio : 1.9);
  $('ring').className = on ? (loud ? 'loud' : 'on') : '';
  if ($('labBuzz').checked && canVibrate) {
    if (on) { navigator.vibrate(voiceBuzz(loud ? 9 : Math.min(ratio, 1.8), Math.round(samples.length / rate * 1000))); buzzing = true; }
    else stopBuzz();
  }
  if (++blockCount % 12 === 0) {
    $('oldPct').textContent = pct(lastOld);
    $('newPct').textContent = model ? pct(lastNew) : '—';
  }
}
function track(list, v) { list.push(v ? 1 : 0); if (list.length > 230) list.shift(); }
function pct(list) { return list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length * 100) + '%' : '—'; }
function stopBuzz() { if (buzzing && canVibrate) navigator.vibrate(0); buzzing = false; }

// ---------- recording ----------
async function startRecording(talk) {
  if (recording) return;
  if (!audio.ctx && !(await micOn())) return;
  if (classifierState !== 'ready') {
    $('recNote').textContent = 'Waiting for the AI sound model to load…';
    await loadClassifier();
    for (let i = 0; i < 100 && classifierState === 'loading'; i++) await new Promise(r => setTimeout(r, 200));
    if (classifierState !== 'ready') { $('recNote').textContent = 'The AI sound model isn\'t available, so recording can\'t start.'; return; }
  }
  const kind = talk ? $('talkKind').value : $('otherKind').value;
  // the first half second is skipped: it's often the tap on the button
  const cls = talk ? TALKING : kind;
  recording = { talk, kind, cls, frames: [], levels: [], until: Date.now() + REC_SECONDS * 1000 + 500, skip: 1 };
  $('recTalk').disabled = $('recOther').disabled = true;
  $('recNote').textContent = talk
    ? `Recording talking (${kind.toLowerCase()}). Keep talking normally for ${REC_SECONDS} seconds.`
    : roleOf(kind).role === 'ignore'
      ? `Recording "${kind}". Make sure nobody talks for ${REC_SECONDS} seconds.`
      : `Recording "${kind}". Make the sound now (ring the bell, press the alarm's test button...). Nobody talks.`;
  const started = Date.now();
  const tick = () => {
    if (!recording) return;
    $('recBar').style.width = Math.min(100, (Date.now() - started) / (REC_SECONDS * 1000 + 500) * 100) + '%';
    requestAnimationFrame(tick);
  };
  tick();
}
function cancelRecording() {
  recording = null;
  $('recBar').style.width = '0';
  $('recTalk').disabled = $('recOther').disabled = false;
  $('recNote').textContent = 'Recording stopped.';
}
function finishRecording() {
  const r = recording;
  recording = null;
  $('recBar').style.width = '0';
  $('recTalk').disabled = $('recOther').disabled = false;
  let frames = r.frames.slice(r.skip);
  const levels = r.levels.slice(r.skip);
  const role = roleOf(r.cls).role;
  const all = frames.length;
  if (role === 'alert' || role === 'tag') frames = keepSoundFrames(frames, levels);
  if (frames.length < 2 || all < 4) {
    $('recNote').textContent = role === 'alert' || role === 'tag'
      ? `The sound wasn't clear enough in that recording. Make "${r.cls}" louder or closer, and try again.`
      : 'That recording was too short. Try again.';
    return;
  }
  recs.unshift({ id: Date.now(), talk: r.talk, kind: r.kind, cls: r.cls, at: Date.now(), frames });
  store(REC_KEY, recs);
  $('recNote').textContent = `Saved: ${r.cls} (${frames.length === all ? frames.length + ' half-seconds' : `kept ${frames.length} of ${all} half-seconds, where the sound was`}).`;
  renderRecs();
}
$('recTalk').addEventListener('click', () => startRecording(true));
$('recOther').addEventListener('click', () => startRecording(false));

function renderRecs() {
  const counts = {};
  for (const r of recs) { const c = recordingClass(r); counts[c] = (counts[c] || 0) + 1; }
  const ul = $('typeCounts');
  ul.textContent = '';
  const types = Object.keys(counts).sort((a, b) => (a === TALKING ? -1 : b === TALKING ? 1 : a.localeCompare(b)));
  if (!types.length) { const li = document.createElement('li'); li.className = 'hint'; li.textContent = 'No recordings yet.'; ul.appendChild(li); }
  for (const t of types) {
    const li = document.createElement('li');
    li.textContent = `${t}: ${counts[t]}`;
    if (counts[t] < 4) { const s = document.createElement('span'); s.className = 'need'; s.textContent = ` (record ${4 - counts[t]} more)`; li.appendChild(s); }
    ul.appendChild(li);
  }
  const ready = types.filter(t => counts[t] >= 2).length >= 2;
  $('trainBtn').disabled = !ready;
  if (!ready) $('trainNote').textContent = 'To train: at least 2 recordings each of 2 or more types (for example Talking and TV or music).';
  else if (!model) $('trainNote').textContent = '';
  const list = $('recList');
  list.textContent = '';
  for (const r of recs) {
    const li = document.createElement('li');
    const t = document.createElement('span');
    t.textContent = r.talk ? `Talking: ${r.kind}` : r.kind;
    const when = document.createElement('span');
    when.className = 'hint';
    when.textContent = new Date(r.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    const del = document.createElement('button');
    del.className = 'secondary small-btn';
    del.textContent = 'Delete';
    del.setAttribute('aria-label', `Delete ${t.textContent} from ${when.textContent}`);
    del.addEventListener('click', () => { recs = recs.filter(x => x.id !== r.id); store(REC_KEY, recs); renderRecs(); });
    li.append(t, when, del);
    list.appendChild(li);
  }
}

// ---------- training ----------
function examplesOf(list) {
  const X = [], labels = [];
  for (const r of list) for (const f of r.frames) { X.push(denseScores(f)); labels.push(recordingClass(r)); }
  return { X, labels };
}
const TUNING = ['threshold', 'attack', 'hold', 'voicedMin', 'loudRatio'];
$('trainBtn').addEventListener('click', () => {
  $('trainNote').textContent = 'Training…';
  $('trainBtn').disabled = true;
  setTimeout(() => {
    const t0 = performance.now();
    const split = splitRecordings(recs);
    const tr = examplesOf(split.train);
    const keep = model ? Object.fromEntries(TUNING.map(k => [k, model[k]])) : {};
    model = { ...trainSoundTypes(tr.X, tr.labels), ...keep };
    store(LAB_MODEL_KEY, model);
    gate = new SpeechGate(model);
    events.reset();
    $('trainBtn').disabled = false;
    $('trainNote').textContent = `Trained on ${tr.X.length} half-seconds from ${split.train.length} recordings, ${model.classes.length} types, in ${((performance.now() - t0) / 1000).toFixed(1)} s.`;
    showResults();
    syncSliders();
    if ($('useIt').checked) store(USE_KEY, model);
    syncUse();
    syncTransfer();
  }, 30);
});

function showResults() {
  if (!model) return;
  const split = splitRecordings(recs);
  const te = examplesOf(split.test);
  if (!te.X.length) return;
  const s = scoreSoundTypes(model, te.X, te.labels, model.threshold);
  $('results').hidden = false;
  $('rAcc').textContent = Math.round(s.accuracy * 100) + '%';
  $('rFalse').textContent = Math.round(s.falseBuzz * 100) + '%';
  $('rMiss').textContent = Math.round(s.missed * 100) + '%';
  $('testedOn').textContent = split.heldOut
    ? `Tested on ${split.test.length} recordings it didn't learn from (every 4th of each type).`
    : 'Tested on the same recordings it learned from, so this looks better than it is. Record 4 or more of each type for a fair test.';
  const pt = $('perType');
  pt.textContent = '';
  for (const c of s.perClass) {
    if (!c.total) continue;
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = `${c.name} → ${roleWords(c.name)}`;
    const val = document.createElement('strong');
    val.textContent = Math.round(c.right * 100) + '%';
    const bar = document.createElement('div');
    bar.className = 'lab-progress';
    const fill = document.createElement('div');
    fill.style.width = Math.round(c.right * 100) + '%';
    bar.appendChild(fill);
    li.append(name, val, bar);
    pt.appendChild(li);
  }
  const mx = $('mixups');
  mx.textContent = '';
  const top = s.mixups.slice(0, 4);
  if (!top.length) { const li = document.createElement('li'); li.textContent = 'Nothing. Every type was recognized.'; mx.appendChild(li); }
  for (const m of top) {
    const li = document.createElement('li');
    li.textContent = `${m.was} taken for ${m.heardAs}: ${m.times} × half a second. Record more of both.`;
    mx.appendChild(li);
  }
}

// ---------- fine-tune sliders ----------
const SLIDERS = [
  ['th', 'threshold', v => Math.round(v * 100) + '%'],
  ['at', 'attack', v => (v * 0.5).toFixed(1) + ' s'],
  ['ho', 'hold', v => (v * 0.5).toFixed(1) + ' s'],
  ['vm', 'voicedMin', v => Math.round(v * 100) + '%'],
  ['lr', 'loudRatio', v => Number(v).toFixed(1)],
];
const DEFAULTS = { threshold: 0.5, attack: 1, hold: 2, voicedMin: 0.6, loudRatio: 1.9 };
function syncSliders() {
  for (const [id, key, fmt] of SLIDERS) {
    const v = model ? model[key] : DEFAULTS[key];
    $(id).value = v;
    $(id + 'Out').textContent = fmt(v);
    $(id).disabled = !model;
  }
}
for (const [id, key, fmt] of SLIDERS) {
  $(id).addEventListener('input', () => {
    if (!model) return;
    model[key] = Number($(id).value);
    $(id + 'Out').textContent = fmt(model[key]);
    gate = new SpeechGate(model);
    store(LAB_MODEL_KEY, model);
    if ($('useIt').checked) store(USE_KEY, model);
    if (key === 'threshold') showResults();
  });
}

// ---------- use, export, import, erase ----------
function syncUse() {
  const inUse = load(USE_KEY, null);
  const ok = !!okModel(inUse);
  $('useIt').checked = !!ok;
  $('useIt').disabled = !model;
  $('useNote').textContent = ok
    ? `Lip-reading mode on this phone uses your training (${inUse.classes.length} types, from ${new Date(inUse.trainedAt).toLocaleDateString()}). Turn this off to go back to the built-in rule.`
    : model ? 'Not in use yet. Lip-reading mode uses the built-in rule.' : 'Train first.';
}
$('useIt').addEventListener('change', () => {
  if ($('useIt').checked && model) store(USE_KEY, model);
  else localStorage.removeItem(USE_KEY);
  syncUse();
});

$('exportBtn').addEventListener('click', () => {
  const data = { app: 'EchoLens', kind: 'voice-training', version: 3, features: 'yamnet-521-sparse', exportedAt: new Date().toISOString(), model, recordings: recs };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  a.download = `echolens-voice-training-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
document.querySelector('.lab-import').addEventListener('keydown', e => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('importFile').click(); }
});
$('importFile').addEventListener('change', async () => {
  const file = $('importFile').files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (data.kind !== 'voice-training' || ![2, 3].includes(data.version) || !Array.isArray(data.recordings)) throw new Error('not ours');
    const have = new Set(recs.map(r => r.id));
    const added = data.recordings.filter(r => !have.has(r.id) && Array.isArray(r.frames));
    recs = [...added, ...recs];
    store(REC_KEY, recs);
    $('recNote').textContent = `Added ${added.length} recordings. Train again to use them.`;
    renderRecs();
  } catch {
    $('recNote').textContent = 'That file isn\'t an EchoLens training export from this version of the lab.';
  }
  $('importFile').value = '';
});
let wipeArmed = false;
$('wipeBtn').addEventListener('click', () => {
  if (!wipeArmed) { wipeArmed = true; $('wipeBtn').textContent = 'Tap again to erase all'; return; }
  wipeArmed = false;
  $('wipeBtn').textContent = 'Erase';
  for (const k of [REC_KEY, LAB_MODEL_KEY, USE_KEY]) localStorage.removeItem(k);
  recs = []; model = null; gate = new SpeechGate(); talkOn = false;
  $('results').hidden = true;
  $('liveTypes').innerHTML = '<li class="hint">Train first.</li>';
  renderRecs(); syncSliders(); syncUse(); syncTransfer();
  $('recNote').textContent = 'Training data erased.';
});

// ---------- send to the product site ----------
// The site is served from the `pages` branch of rubberly/echolens. Transferring writes the model there as
// voice-model.json through GitHub's API; sending again overwrites the same file, so only the newest is used.
const GH = { api: 'https://api.github.com', repo: 'rubberly/echolens', branch: 'pages', path: 'voice-model.json' };
const TOKEN_KEY = 'echolens.lab.ghToken';
const PLACEHOLDER = { version: 0, note: 'No training on the product site yet. The training lab (lab.html) replaces this file with \'Transfer training to product site\'.' };
$('ghToken').value = localStorage.getItem(TOKEN_KEY) || '';
$('ghRemember').checked = !!localStorage.getItem(TOKEN_KEY);
function token() { return $('ghToken').value.trim(); }
function syncTransfer() {
  $('transferBtn').disabled = !model || !token();
  $('removeProductBtn').disabled = !token();
}
$('ghToken').addEventListener('input', () => { if ($('ghRemember').checked) localStorage.setItem(TOKEN_KEY, token()); syncTransfer(); });
$('ghRemember').addEventListener('change', () => {
  if ($('ghRemember').checked && token()) localStorage.setItem(TOKEN_KEY, token());
  else localStorage.removeItem(TOKEN_KEY);
});

function ghFetch(method, body) {
  const url = `${GH.api}/repos/${GH.repo}/contents/${GH.path}` + (method === 'GET' ? `?ref=${GH.branch}` : '');
  return fetch(url, {
    method,
    cache: 'no-store',
    headers: {
      Authorization: `Bearer ${token()}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}
function ghError(status) {
  if (status === 401) return 'GitHub didn\'t accept the token. Check it was copied fully and hasn\'t expired.';
  if (status === 403 || status === 404) return 'The token can\'t change rubberly/echolens. It needs access to that repository with Contents: Read and write.';
  if (status === 422) return 'GitHub refused the file. Try again.';
  return `GitHub answered with an error (${status}). Try again in a minute.`;
}
// The version of the file that's there now (needed to replace it), or null if there's none yet.
async function currentSha() {
  const res = await ghFetch('GET');
  if (res.status === 404) {
    // 404 means "no file yet" when the token works; check the token can see the repository at all
    const repo = await fetch(`${GH.api}/repos/${GH.repo}`, { headers: { Authorization: `Bearer ${token()}`, Accept: 'application/vnd.github+json' }, cache: 'no-store' });
    if (!repo.ok) throw new Error(ghError(repo.status));
    return null;
  }
  if (!res.ok) throw new Error(ghError(res.status));
  return (await res.json()).sha;
}
function toBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

let transferArmed = false, transferTimer = 0;
$('transferBtn').addEventListener('click', async () => {
  if (!model || !token()) return;
  if (!transferArmed) {
    transferArmed = true;
    $('transferBtn').textContent = 'Tap again to send. It replaces the training everyone uses';
    transferTimer = setTimeout(() => { transferArmed = false; $('transferBtn').textContent = 'Transfer training to product site'; }, 6000);
    return;
  }
  clearTimeout(transferTimer);
  transferArmed = false;
  $('transferBtn').textContent = 'Transfer training to product site';
  $('transferBtn').disabled = true;
  $('transferNote').textContent = 'Sending…';
  const sent = { ...model, source: 'training-lab', transferredAt: Date.now() };
  const label = `${sent.classes.length} types: ${sent.classes.join(', ')}`;
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const sha = await currentSha();
      const res = await ghFetch('PUT', {
        message: `EchoLens sound training (${label})${sha ? ', replacing the previous one' : ''}`,
        content: toBase64(JSON.stringify(sent)),
        branch: GH.branch,
        ...(sha ? { sha } : {}),
      });
      if (res.ok) {
        $('transferNote').textContent = (sha ? 'Sent. It replaced the training that was on the product site. ' : 'Sent. ') +
          'Phones pick it up within about 10 minutes, the next time EchoLens opens.';
        showProduct(sent, true);
        break;
      }
      if (res.status === 409 && attempt === 0) continue; // the file changed meanwhile: read it again and retry
      throw new Error(ghError(res.status));
    }
  } catch (err) {
    $('transferNote').textContent = err.message && !/fetch/i.test(err.message) ? err.message : 'Couldn\'t reach GitHub. Check the internet connection.';
  }
  syncTransfer();
});

let removeArmed = false;
$('removeProductBtn').addEventListener('click', async () => {
  if (!token()) { $('transferNote').textContent = 'Paste the GitHub token first.'; return; }
  if (!removeArmed) { removeArmed = true; $('removeProductBtn').textContent = 'Tap again to remove it for everyone'; return; }
  removeArmed = false;
  $('removeProductBtn').textContent = 'Remove the training from the product site';
  $('transferNote').textContent = 'Removing…';
  try {
    const sha = await currentSha();
    // put back the "no training" placeholder (deleting the file would make every phone see a missing file)
    const res = await ghFetch('PUT', {
      message: 'Remove voice training from the product site',
      content: toBase64(JSON.stringify(PLACEHOLDER) + '\n'),
      branch: GH.branch,
      ...(sha ? { sha } : {}),
    });
    if (!res.ok) throw new Error(ghError(res.status));
    showProduct(null, true);
    $('transferNote').textContent = 'Removed. Phones go back to the built-in rule within about 10 minutes.';
  } catch (err) {
    $('transferNote').textContent = err.message && !/fetch/i.test(err.message) ? err.message : 'Couldn\'t reach GitHub. Check the internet connection.';
  }
});

function showProduct(m, justSent) {
  $('removeProductBtn').hidden = !m;
  if (!m) { $('productNow').textContent = justSent ? 'The built-in rule (no training).' : 'The built-in rule. No training has been sent yet.'; return; }
  const when = new Date(m.transferredAt || m.trainedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  $('productNow').textContent = `Training sent ${when}: ${m.classes.length} types (${m.classes.join(', ')}).` + (justSent ? ' On its way.' : '');
}
async function checkProduct() {
  try {
    const res = await fetch(`${GH.path}?t=${Date.now()}`, { cache: 'no-store' });
    const m = res.ok ? await res.json().catch(() => null) : null;
    showProduct(okModel(m), false);
  } catch {
    $('productNow').textContent = 'Couldn\'t check (no connection).';
  }
}

// ---------- the list of types to record ----------
(function fillTypes() {
  const sel = $('otherKind');
  const groups = new Map();
  for (const t of LAB_TYPES) {
    if (t.role === 'talk') continue;
    if (!groups.has(t.group)) {
      const g = document.createElement('optgroup');
      g.label = t.group;
      groups.set(t.group, g);
      sel.appendChild(g);
    }
    const o = document.createElement('option');
    o.textContent = t.name;
    groups.get(t.group).appendChild(o);
  }
  const hint = () => {
    const r = roleOf(sel.value);
    $('otherRole').textContent = r.role === 'alert'
      ? `Teaches the ${SOUND_TYPES[r.alert].title.toLowerCase()} alert your own sound. Record the real thing.`
      : r.role === 'tag' ? `Teaches the [${r.tag}] caption tag.` : 'Teaches it to leave this noise alone: no buzz, no alerts.';
  };
  sel.addEventListener('change', hint);
  hint();
})();

// ---------- your name (this phone only) ----------
// Captions misspell names. Listening to people say your name shows how the captions on this phone spell it,
// and the words you tap become extra name-alert matches in this phone's EchoLens settings.
const SETTINGS_KEY = 'echolens.settings';
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
function appSettings() { return mergeSettings(load(SETTINGS_KEY, null)); }
$('nameIn').value = appSettings().names[0] || '';
let nameRecog = null;
function renderNameList() {
  const ul = $('nameList');
  ul.textContent = '';
  const names = appSettings().names;
  if (!names.length) { const li = document.createElement('li'); li.className = 'hint'; li.textContent = 'No name set yet.'; ul.appendChild(li); }
  for (const n of names) {
    const li = document.createElement('li');
    const t = document.createElement('span');
    t.textContent = n;
    const del = document.createElement('button');
    del.className = 'secondary small-btn';
    del.textContent = 'Remove';
    del.setAttribute('aria-label', `Stop alerting for "${n}"`);
    del.addEventListener('click', () => {
      const s = appSettings();
      s.names = s.names.filter(x => x !== n);
      store(SETTINGS_KEY, s);
      renderNameList();
    });
    li.append(t, del);
    ul.appendChild(li);
  }
}
// One sentence the captions heard: each word is a button; words that already match are pressed.
function nameHeard(text) {
  const box = $('nameHeard');
  if (box.firstElementChild && box.firstElementChild.tagName === 'P') box.textContent = '';
  const row = document.createElement('div');
  row.className = 'name-row';
  const known = [$('nameIn').value.trim(), ...appSettings().names].filter(Boolean);
  for (const w of String(text).split(/\s+/).filter(Boolean)) {
    const b = document.createElement('button');
    b.textContent = w;
    b.setAttribute('aria-pressed', String(!!findName(w, known)));
    b.addEventListener('click', () => { b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); syncNameSave(); });
    row.appendChild(b);
  }
  box.prepend(row);
  while (box.children.length > 5) box.lastChild.remove();
  syncNameSave();
}
function syncNameSave() {
  $('nameSave').disabled = !document.querySelector('#nameHeard button[aria-pressed="true"]');
}
$('nameListen').addEventListener('click', () => {
  if (nameRecog) { nameRecog.stop(); return; }
  if (!SR) { $('nameNote').textContent = 'This browser can\'t make captions. Use Chrome on Android or Safari on iPhone.'; return; }
  if (!$('nameIn').value.trim()) { $('nameNote').textContent = 'Type your name first.'; $('nameIn').focus(); return; }
  const r = new SR();
  r.lang = appSettings().language;
  r.continuous = true;
  r.interimResults = false;
  r.onresult = e => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) nameHeard(e.results[i][0].transcript); };
  r.onerror = e => { if (e.error !== 'no-speech' && e.error !== 'aborted') $('nameNote').textContent = 'Captions stopped (' + e.error + '). Tap Listen again.'; };
  r.onend = () => { nameRecog = null; $('nameListen').textContent = 'Listen for my name'; };
  try { r.start(); } catch { return; }
  nameRecog = r;
  $('nameListen').textContent = 'Stop listening';
  $('nameNote').textContent = 'Listening. Ask someone to say a sentence with your name, like "Sam, dinner is ready." Turn the microphone at the top off first if nothing appears.';
});
$('nameSave').addEventListener('click', () => {
  // pressed words next to each other are one phrase ("Lou cuss")
  const found = [];
  for (const row of document.querySelectorAll('#nameHeard .name-row')) {
    let cur = [];
    for (const b of row.querySelectorAll('button')) {
      if (b.getAttribute('aria-pressed') === 'true') cur.push(b.textContent.replace(/[^\p{L}\p{N}'\- ]/gu, ''));
      else if (cur.length) { found.push(cur.join(' ')); cur = []; }
    }
    if (cur.length) found.push(cur.join(' '));
  }
  const s = appSettings();
  const typed = $('nameIn').value.trim();
  const all = [...s.names];
  for (const n of [typed, ...found]) {
    if (n && !all.some(x => x.toLowerCase() === n.toLowerCase())) all.push(n);
  }
  s.names = all.slice(0, 12);
  store(SETTINGS_KEY, s);

  $('nameNote').textContent = `Name alerts on this phone now match ${s.names.length} spellings.` + (all.length > 12 ? ' (12 is the most.)' : '');
  document.querySelectorAll('#nameHeard button[aria-pressed="true"]').forEach(b => b.setAttribute('aria-pressed', 'false'));
  syncNameSave();
  renderNameList();

});
renderNameList();

// ---------- start ----------
syncTransfer();
checkProduct();
renderRecs();
syncSliders();
syncUse();
showResults();
if (oldCount) $('recNote').textContent = `${oldCount} recordings from the first version of the lab were removed: they didn't use the AI sound model. Please record again.`;
if (!canVibrate) $('labBuzz').parentElement.querySelector('span').textContent = 'Buzz this phone while trying (this phone can\'t vibrate)';
const oldUse = load(USE_KEY, null);
if (oldUse && !okModel(oldUse)) { localStorage.removeItem(USE_KEY); syncUse(); }

// Test hooks for the automated tests.
window.__lab = {
  onBlock, onFrame, loadClassifier, nameHeard, get recs() { return recs; }, get model() { return model; },
  get classifierState() { return classifierState; }, get talkOn() { return talkOn; },
};
