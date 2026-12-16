// Sightline field test: measure caption accuracy (words right, per room), sound-alert hit rate and
// delay (per sound), false alerts in normal noise, and what testers think. Same speech service and the
// same sound model and alert rules (SoundAlerter) as the app, so the numbers describe the app.
import { openSiteKey, putSiteFile } from './sitewrite.js';
import {
  FIELD_SENTENCES, FIELD_CONDITIONS, FIELD_SOUNDS, SOUND_TYPES, SoundAlerter, wordCheck, summarizeField, fieldCSV, mergeSettings,
} from './core.js';

const $ = id => document.getElementById(id);
const KEY = 'echolens.fieldtest';
const MP_BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-audio@1.3.0';
const YAMNET_URL = 'https://storage.googleapis.com/mediapipe-models/audio_classifier/yamnet/float32/1/yamnet.tflite';
const TRIAL_MS = 10000;
const appS = mergeSettings((() => { try { return JSON.parse(localStorage.getItem('echolens.settings')); } catch { return null; } })());
document.body.dataset.theme = appS.theme;

let trials = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } })();
const save = () => { localStorage.setItem(KEY, JSON.stringify(trials)); renderResults(); };
const tester = () => ($('tester').value.trim() || 'T1').slice(0, 12);
const status = t => { $('fieldStatus').textContent = t; };

// ---------- 1. captions ----------
for (const c of FIELD_CONDITIONS) { const o = document.createElement('option'); o.value = c.id; o.textContent = c.label; $('capCond').appendChild(o); }
let sentence = 0, recog = null;
const showSentence = () => { $('capTarget').textContent = FIELD_SENTENCES[sentence]; $('capHeard').textContent = '—'; $('capResult').textContent = ''; };
showSentence();
$('capNext').addEventListener('click', () => { sentence = (sentence + 1) % FIELD_SENTENCES.length; showSentence(); });
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
$('capBtn').addEventListener('click', () => {
  if (recog) { recog.stop(); return; }
  if (!SR) { $('capResult').textContent = 'This browser can\'t turn speech into text. Use Chrome on Android or desktop, or Safari on iPhone.'; return; }
  const r = new SR();
  r.lang = appS.language; r.interimResults = true; r.continuous = false;
  let finalText = '';
  r.onresult = e => { let t = ''; for (let i = 0; i < e.results.length; i++) { t += e.results[i][0].transcript; if (e.results[i].isFinal) finalText = t; } $('capHeard').textContent = t; };
  r.onerror = e => { if (e.error !== 'no-speech' && e.error !== 'aborted') $('capResult').textContent = `Speech service problem (${e.error}). Try again.`; };
  r.onend = () => { recog = null; $('capBtn').textContent = 'Start listening'; onHeard(finalText || $('capHeard').textContent.replace(/^[—…]$/, '')); };
  try { r.start(); } catch { return; }
  recog = r; $('capBtn').textContent = 'Listening… tap when they finish'; $('capHeard').textContent = '…';
});
function onHeard(text) {
  const goal = FIELD_SENTENCES[sentence];
  const r = wordCheck(goal, text || '');
  $('capHeard').textContent = text || '(nothing)';
  const out = $('capResult'); out.textContent = '';
  for (const w of r.words) { const s = document.createElement('span'); s.className = w.ok ? 'w-ok' : 'w-miss'; s.textContent = w.word + ' '; out.appendChild(s); }
  const pct = Math.round(r.score * 100);
  out.append(document.createElement('br'), `${pct}% of the words right. Saved.`);
  trials.push({ kind: 'caption', cond: $('capCond').value, target: goal, heard: text || '', score: r.score, tester: tester(), at: Date.now() });
  save();
  sentence = (sentence + 1) % FIELD_SENTENCES.length;
  $('capTarget').textContent = FIELD_SENTENCES[sentence];
  return pct;
}

// ---------- 2. sound alerts ----------
const soundName = id => id === 'none' ? 'Nothing (normal room noise)' : SOUND_TYPES[id].title;
for (const id of FIELD_SOUNDS) { const o = document.createElement('option'); o.value = id; o.textContent = soundName(id); $('soundTarget').appendChild(o); }
const enabled = Object.fromEntries(Object.keys(SOUND_TYPES).map(k => [k, true]));
let classifier = null, audio = null, trial = null;
async function loadModel() {
  if (classifier) return classifier;
  status('Downloading the sound model (about 4 MB, once)…');
  const mp = await import(`${MP_BASE}/audio_bundle.mjs`);
  const files = await mp.FilesetResolver.forAudioTasks(`${MP_BASE}/wasm`);
  classifier = await mp.AudioClassifier.createFromOptions(files, { baseOptions: { modelAssetPath: YAMNET_URL }, maxResults: -1, scoreThreshold: 0 });
  status('');
  return classifier;
}
async function micOn() {
  if (audio) return;
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = new AC(); if (ctx.state === 'suspended') await ctx.resume();
  const src = ctx.createMediaStreamSource(stream), proc = ctx.createScriptProcessor(4096, 1, 1);
  const rate = ctx.sampleRate, win = new Float32Array(Math.round(rate * 0.975));
  let filled = 0, since = 0;
  proc.onaudioprocess = ev => {
    const x = ev.inputBuffer.getChannelData(0);
    if (filled + x.length > win.length) { win.copyWithin(0, filled + x.length - win.length, filled); filled = win.length - x.length; }
    win.set(x, filled); filled += x.length; since += x.length;
    if (trial && classifier && filled >= win.length && since >= rate * 0.5) {
      since = 0;
      let res; try { res = classifier.classify(win, rate); } catch { return; }
      const best = new Map();
      for (const r of res || []) for (const c of (r.classifications && r.classifications[0] && r.classifications[0].categories) || []) {
        if (!best.has(c.categoryName) || best.get(c.categoryName) < c.score) best.set(c.categoryName, c.score);
      }
      pushCategories([...best].map(([categoryName, score]) => ({ categoryName, score })));
    }
  };
  src.connect(proc); proc.connect(ctx.destination);
  audio = { ctx, stream, proc };
}
// One frame of sound-model results during a trial: the app's own alert rules decide what fires.
function pushCategories(cats) {
  if (!trial || !trial.listening) return;
  for (const f of trial.alerter.push(cats, enabled)) {
    if (trial.alerts.includes(f.type)) continue;
    trial.alerts.push(f.type);
    if (f.type === trial.target && trial.latencyMs == null) trial.latencyMs = Math.max(0, Date.now() - trial.playAt);
    $('soundResult').textContent = `Alert: ${SOUND_TYPES[f.type].title}`;
  }
}
async function startTrial(target, { fake = false } = {}) {
  if (trial) return;
  $('soundResult').textContent = '';
  try {
    if (!fake) { await micOn(); await loadModel(); }
  } catch (e) {
    status('The microphone or the sound model isn\'t available. Allow the microphone and check the internet, then try again.');
    return;
  }
  trial = { target, alerts: [], latencyMs: null, alerter: new SoundAlerter(), listening: false, playAt: 0 };
  $('soundBtn').disabled = true;
  const wait = ms => new Promise(r => setTimeout(r, fake ? 0 : ms));
  for (const n of [3, 2, 1]) { $('soundCount').textContent = `${n}…`; await wait(700); }
  trial.listening = true; trial.playAt = Date.now();
  $('soundCount').textContent = target === 'none' ? 'Listening. Don\'t play anything.' : `Now: play the ${soundName(target).toLowerCase()}`;
  if (fake) return trial; // the test feeds sound-model frames, then calls endTrial
  await wait(TRIAL_MS);
  return endTrial();
}
function endTrial() {
  const t = trial; if (!t) return null;
  trial = null;
  $('soundBtn').disabled = false; $('soundCount').textContent = '';
  const rec = { kind: 'sound', target: t.target, alerts: t.alerts, latencyMs: t.latencyMs, tester: tester(), at: Date.now() };
  trials.push(rec); save();
  const hit = t.target === 'none' ? !t.alerts.length : t.alerts.includes(t.target);
  $('soundResult').textContent = t.target === 'none'
    ? (hit ? 'No false alerts. Saved.' : `False alert: ${t.alerts.map(a => SOUND_TYPES[a].title).join(', ')}. Saved.`)
    : (hit ? `Caught it after ${(t.latencyMs / 1000).toFixed(1)} s. Saved.` : `Missed it${t.alerts.length ? ` (alerted: ${t.alerts.map(a => SOUND_TYPES[a].title).join(', ')})` : ''}. Saved.`);
  return rec;
}
$('soundBtn').addEventListener('click', () => startTrial($('soundTarget').value));

// ---------- 3. feedback ----------
$('saveFeedback').addEventListener('click', () => {
  const r = document.querySelector('input[name="rate"]:checked');
  if (!r) { status('Pick a number from 1 to 5 first.'); return; }
  trials.push({ kind: 'feedback', rating: Number(r.value), comment: $('comment').value.trim().slice(0, 500), tester: tester(), at: Date.now() });
  r.checked = false; $('comment').value = '';
  status('Saved their answer. Thank them!');
  save();
});

// ---------- results ----------
function summaryText(s) {
  const lines = [], n = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
  if (s.caption.n) {
    lines.push(`Caption accuracy: ${s.caption.accuracy}% of words right over ${n(s.caption.n, 'sentence')}.`);
    for (const c of Object.values(s.caption.byCond)) lines.push(`  ${c.label}: ${c.accuracy}% (${n(c.n, 'sentence')})`);
  }
  if (s.sound.n) {
    lines.push(`Sound alerts: caught ${s.sound.hitRate}% of ${s.sound.n} test sounds.`);
    for (const [id, b] of Object.entries(s.sound.byTarget)) lines.push(`  ${SOUND_TYPES[id].title}: ${b.hits} of ${b.n}${b.medianSeconds != null ? `, typically after ${b.medianSeconds} s` : ''}${b.wrong ? `, ${b.wrong} wrong alert${b.wrong > 1 ? 's' : ''}` : ''}`);
  }
  if (s.sound.quietTrials) lines.push(`False alerts in normal room noise: ${s.sound.falseAlerts} in ${n(s.sound.quietTrials, 'ten-second trial')}.`);
  if (s.feedback.n) lines.push(`Testers rated usefulness ${s.feedback.rating} out of 5 (${s.feedback.n === 1 ? '1 person' : `${s.feedback.n} people`}).`);
  const testers = new Set(trials.map(t => t.tester)).size;
  if (lines.length) lines.push(`Testers: ${testers}.`);
  return lines.join('\n');
}
function renderResults() {
  const s = summarizeField(trials);
  const box = $('results');
  const text = summaryText(s);
  box.innerHTML = '';
  if (!text) { box.innerHTML = '<p class="hint">No results yet.</p>'; return; }
  const pre = document.createElement('pre'); pre.className = 'field-summary'; pre.textContent = text; box.appendChild(pre);
  if (s.feedback.comments.length) {
    const h = document.createElement('p'); h.className = 'label'; h.textContent = 'What testers said'; box.appendChild(h);
    const ul = document.createElement('ul'); for (const c of s.feedback.comments.slice(-8)) { const li = document.createElement('li'); li.textContent = c; ul.appendChild(li); } box.appendChild(ul);
  }
}
renderResults();
$('csvBtn').addEventListener('click', () => {
  const blob = new Blob([fieldCSV(trials)], { type: 'text/csv' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `echolens-field-test-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
$('copyBtn').addEventListener('click', async () => {
  const t = summaryText(summarizeField(trials));
  try { await navigator.clipboard.writeText(t); status('Summary copied.'); } catch { status('Couldn\'t copy. Select the summary and copy it yourself.'); }
});
let clearArmed = 0;
$('clearBtn').addEventListener('click', () => {
  if (Date.now() - clearArmed > 4000) { clearArmed = Date.now(); $('clearBtn').textContent = 'Tap again to delete all results'; setTimeout(() => { $('clearBtn').textContent = 'Clear results'; }, 4000); return; }
  trials = []; save(); clearArmed = 0; $('clearBtn').textContent = 'Clear results'; status('Results cleared.');
});

// ---------- send to the site (pitch page and report read field-results.json) ----------
export function publicTrials(list, withComments) {
  return list.map(t => t.kind === 'caption' ? { kind: t.kind, cond: t.cond, score: t.score, tester: t.tester, at: t.at }
    : t.kind === 'sound' ? { kind: t.kind, target: t.target, alerts: t.alerts, latencyMs: t.latencyMs, tester: t.tester, at: t.at }
    : { kind: t.kind, rating: t.rating, comment: withComments ? t.comment : '', tester: t.tester, at: t.at });
}
$('pubBtn').addEventListener('click', async () => {
  const note = $('pubNote');
  if (!trials.length) { note.textContent = 'There are no results to send yet.'; return; }
  if (!$('pubPass').value) { note.textContent = 'Type the lab password first.'; return; }
  $('pubBtn').disabled = true; note.textContent = 'Sending…';
  try {
    const token = await openSiteKey($('pubPass').value);
    const body = JSON.stringify({ version: 1, at: Date.now(), trials: publicTrials(trials, $('pubComments').checked) }, null, 1);
    await putSiteFile('field-results.json', body, `Field test results (${trials.length} entries)`, token);
    $('pubPass').value = '';
    note.textContent = 'Sent. The pitch page shows them within a few minutes.';
  } catch (e) { note.textContent = e.message; }
  $('pubBtn').disabled = false;
});

window.__field = { onHeard, startTrial, endTrial, pushCategories, get trials() { return trials; }, summaryText: () => summaryText(summarizeField(trials)) };
