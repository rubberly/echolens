// EchoLens training lab: teaches the lip-reading buzz to follow conversation and ignore other noise.
import {
  VoiceFeatures, VoiceFeel, trainVoiceModel, voiceProb, scoreVoiceModel, splitRecordings, SpeechGate,
  voiceBuzz, FEATURE_NAMES,
} from './core.js';

const $ = id => document.getElementById(id);
const REC_KEY = 'echolens.lab.recs';
const LAB_MODEL_KEY = 'echolens.lab.model';
const USE_KEY = 'echolens.voiceModel'; // the app's lip-reading mode reads this
const REC_SECONDS = 8;
const canVibrate = typeof navigator.vibrate === 'function';

function load(k, fallback) { try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; } }
function store(k, v) {
  try { localStorage.setItem(k, JSON.stringify(v)); return true; }
  catch { $('recNote').textContent = 'This phone\'s storage for the lab is full. Export, then erase some recordings.'; return false; }
}

let recs = load(REC_KEY, []);
let model = load(LAB_MODEL_KEY, null);
const audio = { ctx: null, stream: null, proc: null };
const feats = new VoiceFeatures();
const loudness = new VoiceFeel();
let gate = new SpeechGate();
let recording = null; // { talk, kind, rows, blocks }
const lastOld = [], lastNew = []; // buzz on/off per block, last ~10 s
let buzzing = false;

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
  audio.proc.onaudioprocess = e => onBlock(e.inputBuffer.getChannelData(0), audio.ctx.sampleRate);
  src.connect(audio.proc);
  audio.proc.connect(audio.ctx.destination);
  $('micBtn').textContent = 'Turn off the microphone';
  $('labStatus').textContent = 'Listening';
  return true;
}
function micOff() {
  if (audio.stream) audio.stream.getTracks().forEach(t => t.stop());
  if (audio.ctx) audio.ctx.close().catch(() => {});
  audio.ctx = audio.stream = audio.proc = null;
  recording = null;
  stopBuzz();
  $('micBtn').textContent = 'Turn on the microphone';
  $('labStatus').textContent = 'Microphone off';
  $('ring').className = '';
}
$('micBtn').addEventListener('click', () => (audio.ctx ? micOff() : micOn()));

// ---------- each ~40 ms of sound ----------
function onBlock(samples, rate) {
  const f = feats.push(samples, rate);
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  const rms = Math.sqrt(sum / samples.length);

  if (recording) {
    recording.rows.push(f);
    $('recBar').style.width = Math.min(100, recording.rows.length / recording.blocks * 100) + '%';
    if (recording.rows.length >= recording.blocks) finishRecording();
  }

  const th = model ? model.threshold : 0.5;
  const voicedMin = model ? model.voicedMin : 0.6;
  // before training: buzz whenever anything "hums" and is louder than the room (that's the random buzzing)
  const oldBuzz = f[2] >= 0.6 && f[1] > 0.3;
  let newBuzz = false, prob = null;
  if (model) {
    prob = voiceProb(model, f);
    newBuzz = gate.push(prob >= th) && f[2] >= voicedMin;
  }
  loudness.push(rms, model ? gate.on : oldBuzz);
  track(lastOld, oldBuzz);
  track(lastNew, newBuzz);

  const on = model ? newBuzz : oldBuzz;
  const loud = rms / loudness.base >= (model ? model.loudRatio : 1.9);
  $('ring').className = on ? (loud ? 'loud' : 'on') : '';
  if ($('labBuzz').checked && canVibrate) {
    if (on) { navigator.vibrate(voiceBuzz(loud ? 9 : rms / loudness.base, Math.round(samples.length / rate * 1000))); buzzing = true; }
    else stopBuzz();
  }
  if (prob !== null) {
    $('probOut').textContent = Math.round(prob * 100) + '%';
    $('probBar').style.width = Math.round(prob * 100) + '%';
  } else $('probOut').textContent = 'train first';
  if (++blockCount % 12 === 0) {
    $('oldPct').textContent = pct(lastOld);
    $('newPct').textContent = model ? pct(lastNew) : '—';
  }
}
let blockCount = 0;
function track(list, v) { list.push(v ? 1 : 0); if (list.length > 230) list.shift(); }
function pct(list) { return list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length * 100) + '%' : '—'; }
function stopBuzz() { if (buzzing && canVibrate) navigator.vibrate(0); buzzing = false; }

// ---------- recording ----------
async function startRecording(talk) {
  if (recording) return;
  if (!audio.ctx && !(await micOn())) return;
  const kind = talk ? $('talkKind').value : $('otherKind').value;
  const blocks = Math.round(REC_SECONDS * audio.ctx.sampleRate / 2048);
  recording = { talk, kind, rows: [], blocks };
  $('recTalk').disabled = $('recOther').disabled = true;
  $('recNote').textContent = talk
    ? `Recording: ${kind.toLowerCase()}. Keep talking normally for ${REC_SECONDS} seconds.`
    : `Recording: ${kind.toLowerCase()}. Make sure nobody talks for ${REC_SECONDS} seconds.`;
}
function finishRecording() {
  const r = recording;
  recording = null;
  // the first half second is skipped: it's often the tap on the button
  recs.unshift({ id: Date.now(), talk: r.talk, kind: r.kind, at: Date.now(), rows: r.rows.slice(12) });
  store(REC_KEY, recs);
  $('recBar').style.width = '0';
  $('recTalk').disabled = $('recOther').disabled = false;
  $('recNote').textContent = `Saved: ${r.talk ? 'talking' : 'not talking'}, ${r.kind.toLowerCase()}.`;
  renderRecs();
}
$('recTalk').addEventListener('click', () => startRecording(true));
$('recOther').addEventListener('click', () => startRecording(false));

function renderRecs() {
  const talk = recs.filter(r => r.talk), other = recs.filter(r => !r.talk);
  $('counts').textContent = `Talking: ${talk.length} · Not talking: ${other.length}` +
    (talk.length < 6 || other.length < 6 ? ' (aim for 6 or more of each)' : '');
  $('trainBtn').disabled = talk.length < 2 || other.length < 2;
  if ($('trainBtn').disabled) $('trainNote').textContent = 'Record at least 2 of each to train.';
  else if (!model) $('trainNote').textContent = '';
  const list = $('recList');
  list.textContent = '';
  for (const r of recs) {
    const li = document.createElement('li');
    const t = document.createElement('span');
    t.textContent = `${r.talk ? 'Talking' : 'Not talking'}: ${r.kind}`;
    const when = document.createElement('span');
    when.className = 'hint';
    when.textContent = new Date(r.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    const del = document.createElement('button');
    del.className = 'secondary small-btn';
    del.textContent = 'Delete';
    del.setAttribute('aria-label', `Delete ${t.textContent}`);
    del.addEventListener('click', () => { recs = recs.filter(x => x.id !== r.id); store(REC_KEY, recs); renderRecs(); });
    li.append(t, when, del);
    list.appendChild(li);
  }
}

// ---------- training ----------
function rowsOf(list) {
  const X = [], y = [];
  for (const r of list) for (const row of r.rows) { X.push(row); y.push(r.talk ? 1 : 0); }
  return { X, y };
}
$('trainBtn').addEventListener('click', () => {
  $('trainNote').textContent = 'Training…';
  setTimeout(() => {
    const split = splitRecordings(recs);
    const tr = rowsOf(split.train);
    const keep = model ? { threshold: model.threshold, attack: model.attack, hold: model.hold, voicedMin: model.voicedMin, loudRatio: model.loudRatio } : {};
    model = { ...trainVoiceModel(tr.X, tr.y), ...keep };
    store(LAB_MODEL_KEY, model);
    gate = new SpeechGate(model);
    $('trainNote').textContent = `Trained on ${split.train.length} recordings.`;
    showResults();
    syncSliders();
    $('useIt').disabled = false;
    if ($('useIt').checked) store(USE_KEY, model);
  }, 30);
});

function showResults() {
  if (!model) return;
  const split = splitRecordings(recs);
  const te = rowsOf(split.test);
  if (!te.X.length) return;
  const s = scoreVoiceModel(model, te.X, te.y, model.threshold);
  $('results').hidden = false;
  $('rAcc').textContent = Math.round(s.accuracy * 100) + '%';
  $('rFalse').textContent = Math.round(s.falseBuzz * 100) + '%';
  $('rMiss').textContent = Math.round(s.missed * 100) + '%';
  $('testedOn').textContent = split.heldOut
    ? `Tested on ${split.test.length} recordings it didn't learn from.`
    : 'Tested on the same recordings it learned from, so this looks better than it is. Record 5 or more of each for a fair test.';
  // what it learned to listen for, strongest first
  const clues = model.w.map((w, i) => ({ w, name: FEATURE_NAMES[i] }))
    .sort((a, b) => Math.abs(b.w) - Math.abs(a.w)).slice(0, 3)
    .map(c => `${c.w > 0 ? 'more' : 'less'} ${c.name}`);
  $('clues').textContent = 'Strongest clues for talking: ' + clues.join(', ') + '.';
}

// ---------- fine-tune sliders ----------
const BLOCK_MS = 43;
const SLIDERS = [
  ['th', 'threshold', v => Math.round(v * 100) + '%'],
  ['at', 'attack', v => Math.round(v * BLOCK_MS) + ' ms'],
  ['ho', 'hold', v => Math.round(v * BLOCK_MS) + ' ms'],
  ['vm', 'voicedMin', v => Math.round(v * 100) + '%'],
  ['lr', 'loudRatio', v => Number(v).toFixed(1)],
];
const DEFAULTS = { threshold: 0.5, attack: 2, hold: 6, voicedMin: 0.6, loudRatio: 1.9 };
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
  $('useIt').checked = !!inUse;
  $('useIt').disabled = !model;
  $('useNote').textContent = inUse
    ? `Lip-reading mode on this phone uses your training (from ${new Date(inUse.trainedAt).toLocaleDateString()}). Turn this off to go back to the built-in rule.`
    : model ? 'Not in use yet. Lip-reading mode uses the built-in rule.' : 'Train first.';
}
$('useIt').addEventListener('change', () => {
  if ($('useIt').checked && model) store(USE_KEY, model);
  else localStorage.removeItem(USE_KEY);
  syncUse();
});

$('exportBtn').addEventListener('click', () => {
  const data = { app: 'EchoLens', kind: 'voice-training', version: 1, exportedAt: new Date().toISOString(), model, recordings: recs };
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
    if (data.kind !== 'voice-training' || !Array.isArray(data.recordings)) throw new Error('not ours');
    const have = new Set(recs.map(r => r.id));
    const added = data.recordings.filter(r => !have.has(r.id) && Array.isArray(r.rows));
    recs = [...added, ...recs];
    store(REC_KEY, recs);
    $('recNote').textContent = `Added ${added.length} recordings. Train again to use them.`;
    renderRecs();
  } catch {
    $('recNote').textContent = 'That file isn\'t an EchoLens training export.';
  }
  $('importFile').value = '';
});
let wipeArmed = false;
$('wipeBtn').addEventListener('click', () => {
  if (!wipeArmed) { wipeArmed = true; $('wipeBtn').textContent = 'Tap again to erase all'; return; }
  wipeArmed = false;
  $('wipeBtn').textContent = 'Erase';
  for (const k of [REC_KEY, LAB_MODEL_KEY, USE_KEY]) localStorage.removeItem(k);
  recs = []; model = null; gate = new SpeechGate();
  $('results').hidden = true;
  $('testedOn').textContent = $('clues').textContent = '';
  renderRecs(); syncSliders(); syncUse();
  $('recNote').textContent = 'Training data erased.';
});

// ---------- start ----------
renderRecs();
syncSliders();
syncUse();
showResults();
if (!canVibrate) $('labBuzz').parentElement.querySelector('span').textContent = 'Buzz this phone while trying (this phone can\'t vibrate)';

// Test hooks for the automated tests.
window.__lab = {
  onBlock, get recs() { return recs; }, get model() { return model; },
  startRecording, finishRecording, get recording() { return recording; },
};
