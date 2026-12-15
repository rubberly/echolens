// Runs in the browser (tools/train-generated.mjs opens it): makes the sounds, runs them through the same AI sound
// model as the app (YAMNet), trains the classifier, and tests it on sounds it never trained on, next to the
// built-in alert rules and the current product training (voice-model.json).
import * as core from '../core.js';
import * as gen from './gen-sounds.mjs';

const MP_BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-audio@1.3.0';
const YAMNET_URL = 'https://storage.googleapis.com/mediapipe-models/audio_classifier/yamnet/float32/1/yamnet.tflite';
const log = (...a) => console.log('[gen]', ...a);

function parseWav(buf) {
  const v = new DataView(buf);
  let p = 12, rate = 16000, data = null, ch = 1;
  while (p + 8 <= v.byteLength) {
    const id = String.fromCharCode(v.getUint8(p), v.getUint8(p + 1), v.getUint8(p + 2), v.getUint8(p + 3)), len = v.getUint32(p + 4, true);
    if (id === 'fmt ') { ch = v.getUint16(p + 10, true); rate = v.getUint32(p + 12, true); }
    if (id === 'data') { data = [p + 8, len]; break; }
    p += 8 + len + (len % 2);
  }
  const n = data[1] / 2 / ch, x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = v.getInt16(data[0] + i * 2 * ch, true) / 32768;
  if (rate !== 16000) throw new Error('expected 16 kHz: ' + rate);
  return x;
}

let yam;
function frames(x) {
  const win = Math.round(gen.RATE * 0.975), hop = gen.RATE / 2, out = [];
  for (let s = 0; s + win <= x.length; s += hop) {
    const part = x.subarray(s, s + win);
    const res = yam.classify(part, gen.RATE);
    const best = new Map();
    for (const r of res || []) for (const c of (r.classifications && r.classifications[0] && r.classifications[0].categories) || []) {
      const cur = best.get(c.index);
      if (!cur || cur.score < c.score) best.set(c.index, { index: c.index, score: c.score, categoryName: c.categoryName });
    }
    const cats = [...best.values()];
    let e = 0; for (let i = 0; i < part.length; i++) e += part[i] * part[i];
    out.push({ sparse: core.sparseScores(cats), named: cats.filter(c => c.score >= 0.05), level: Math.sqrt(e / part.length) });
  }
  return out;
}
// which half-seconds of an example count as that sound
function keep(kind, fr) {
  if (gen.ALERT_KINDS.includes(kind)) {
    const idx = core.keepSoundFrames(fr.map((_, i) => i), fr.map(f => f.level));
    // a steady sound (a beeping alarm, a siren) is loud the whole time: keep every moment that isn't silent
    return idx.length >= 3 ? idx.map(i => fr[i]) : fr.filter(f => f.level > 0.003);
  }
  if (kind === core.TALKING) { const top = Math.max(...fr.map(f => f.level)); return fr.filter(f => f.level >= top * 0.25); }
  return fr;
}

// the app's own decisions for one clip (Settings defaults: every alert on), with or without a trained model
function appRun(model, fr) {
  let t = 0;
  const alerter = new core.SoundAlerter({ now: () => t }), ev = new core.TrainedEvents({ now: () => t });
  const enabled = Object.fromEntries(Object.keys(core.SOUND_TYPES).map(k => [k, !['name', 'speech', 'loud'].includes(k)]));
  const fired = [];
  let talk = 0;
  for (const f of fr) {
    t += 500;
    const vec = core.denseScores(f.sparse);
    const probs = model ? core.soundTypeProbs(model, vec) : null;
    const trained = probs ? ev.push(model, probs) : { alerts: [] };
    const noise = probs ? core.isIgnoredNoise(model, probs) : false;
    const en = { ...enabled };
    if (noise) for (const k of Object.keys(en)) if (core.SOUND_TYPES[k] && core.SOUND_TYPES[k].level !== 'urgent') en[k] = false;
    const now = alerter.push(f.named, en).map(x => x.type);
    for (const a of trained.alerts) if (en[a] !== false && !now.includes(a) && alerter.fire(a)) now.push(a);
    for (const a of now) if (!fired.includes(a)) fired.push(a);
    if (probs) { const ti = model.classes.indexOf(core.TALKING); if (ti >= 0 && probs[ti] >= model.threshold) talk++; }
  }
  return { fired, talk };
}
const TARGET = { 'Smoke or fire alarm': 'alarm', 'Siren or car horn': 'siren', 'Doorbell or knock': 'doorbell', 'Phone ringing': 'phone' };

window.trainGenerated = async ({ nTrain = 40, nTest = 15 } = {}) => {
  const mp = await import(`${MP_BASE}/audio_bundle.mjs`);
  const files = await mp.FilesetResolver.forAudioTasks(`${MP_BASE}/wasm`);
  yam = await mp.AudioClassifier.createFromOptions(files, { baseOptions: { modelAssetPath: YAMNET_URL }, maxResults: -1, scoreThreshold: 0 });
  log('sound model ready');

  // ---- training examples ----
  const X = [], labels = [];
  for (const kind of gen.KINDS) {
    for (let s = 1; s <= nTrain; s++) for (const f of keep(kind, frames(gen.make(kind, s)))) { X.push(core.denseScores(f.sparse)); labels.push(kind); }
    log('made', kind);
  }
  // talking: generated voices. Kangkang (a voice it never hears in training) and sentences 9-10 are kept for the test
  const set = await (await fetch('../media/eval/set.json')).json();
  const speech = [];
  for (const c of set.clips) speech.push({ ...c, x: parseWav(await (await fetch('../media/eval/' + c.file)).arrayBuffer()) });
  const isTest = c => c.voice === 'kangkang' || /-(9|10)\.wav$/.test(c.file);
  for (const c of speech.filter(c => !isTest(c))) for (let a = 0; a < 3; a++) for (const f of keep(core.TALKING, frames(gen.augmentSpeech(c.x, a + 1 + c.file.length * 13)))) { X.push(core.denseScores(f.sparse)); labels.push(core.TALKING); }
  log('made Talking', X.length, 'examples in all');

  const t0 = performance.now();
  const model = { ...core.trainSoundTypes(X, labels), source: 'generated', note: 'Trained on made-up sounds and generated voices only (tools/train-generated.mjs), no recordings of people.' };
  log('trained in', Math.round(performance.now() - t0), 'ms');

  // ---- testing, on examples it never trained on ----
  let old = null;
  try { old = await (await fetch('../voice-model.json', { cache: 'no-store' })).json(); if (!old.classes) old = null; } catch { old = null; }
  const configs = { builtIn: null, current: old, generated: model };
  const tests = [];
  for (const kind of gen.KINDS) for (let s = 1001; s < 1001 + nTest; s++) tests.push({ kind, fr: frames(gen.make(kind, s)) });
  for (const c of speech.filter(isTest)) tests.push({ kind: core.TALKING, fr: frames(gen.augmentSpeech(c.x, 99 + c.file.length)) });
  log('test clips', tests.length);

  const report = { examples: X.length, perType: {}, app: {} };
  // 1. which type it thinks each half second is
  for (const kind of [...gen.KINDS, core.TALKING]) {
    const fr = tests.filter(t => t.kind === kind).flatMap(t => keep(kind, t.fr));
    let right = 0;
    for (const f of fr) { const p = core.soundTypeProbs(model, core.denseScores(f.sparse)); let top = 0; for (let c = 1; c < p.length; c++) if (p[c] > p[top]) top = c; if (model.classes[top] === kind) right++; }
    report.perType[kind] = { n: fr.length, right: Math.round(right / Math.max(1, fr.length) * 100) };
  }
  // 2. what the app would do, three ways
  for (const [name, m] of Object.entries(configs)) {
    const r = { caught: 0, positives: 0, missedBy: {}, falseAlerts: 0, negatives: 0, falseBy: {}, talkHeard: 0, talkFrames: 0, talkFalse: 0, quietFrames: 0 };
    for (const t of tests) {
      const out = appRun(m, t.fr);
      const target = TARGET[t.kind];
      if (target) { r.positives++; if (out.fired.includes(target)) r.caught++; else r.missedBy[t.kind] = (r.missedBy[t.kind] || 0) + 1; }
      else {
        r.negatives++;
        if (out.fired.length) { r.falseAlerts++; r.falseBy[t.kind] = (r.falseBy[t.kind] || 0) + 1; }
      }
      if (m) {
        if (t.kind === core.TALKING) { r.talkHeard += out.talk; r.talkFrames += t.fr.length; }
        else if (!TARGET[t.kind]) { r.talkFalse += out.talk; r.quietFrames += t.fr.length; }
      }
    }
    r.catchRate = Math.round(r.caught / r.positives * 100);
    if (m) { r.talkCaught = Math.round(r.talkHeard / Math.max(1, r.talkFrames) * 100); r.talkFalseRate = Math.round(r.talkFalse / Math.max(1, r.quietFrames) * 100); }
    report.app[name] = r;
  }
  return { model, report };
};

// A tougher test: the accuracy lab's own test sounds (accuracy.js), written separately with different recipes.
// Their code is read from accuracy.js so the two never drift apart.
window.testAccuracyLabSounds = async (model) => {
  if (!yam) {
    const mp = await import(`${MP_BASE}/audio_bundle.mjs`);
    const files = await mp.FilesetResolver.forAudioTasks(`${MP_BASE}/wasm`);
    yam = await mp.AudioClassifier.createFromOptions(files, { baseOptions: { modelAssetPath: YAMNET_URL }, maxResults: -1, scoreThreshold: 0 });
  }
  const src = await (await fetch('../accuracy.js')).text();
  const grab = name => { const i = src.indexOf('function ' + name + '('); let d = 0, j = src.indexOf('{', i); for (; j < src.length; j++) { if (src[j] === '{') d++; if (src[j] === '}' && --d === 0) break; } return src.slice(i, j + 1); };
  const make = new Function('mixAtSnr', `const RATE = 16000; ${grab('rng')} ${grab('pinkNoise')} ${grab('tone')} ${grab('makeSounds')} return { makeSounds, pinkNoise };`)(core.mixAtSnr);
  const items = [];
  for (const b of make.makeSounds()) { items.push(b); if (b.target !== 'none') items.push({ ...b, name: b.name + ' + noise', x: core.mixAtSnr(b.x, make.pinkNoise(b.x.length, 5), 10) }); }
  let old = null;
  try { old = await (await fetch('../voice-model.json', { cache: 'no-store' })).json(); } catch { /* none */ }
  const out = {};
  for (const [name, m] of Object.entries({ builtIn: null, current: old, generated: model })) {
    out[name] = items.map(it => { const r = appRun(m, frames(it.x)); return { name: it.name, target: it.target, fired: r.fired }; });
  }
  return out;
};
