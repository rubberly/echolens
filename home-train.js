// Train my home: anyone can teach their own phone the sounds of their home, with no password.
// Each recording is 8 seconds; the sound AI (YAMNet) describes every half second as 521 scores, and only
// those scores are kept, never the sound. A small classifier is trained on top, on the phone, and used
// next to the team's training: your doorbell, dog or phone raise their alerts, and the noises you teach it
// to leave alone never make an alert themselves (they used to hold back other alerts too; not since Dec 27).
import { sparseScores, denseScores, keepSoundFrames, trainSoundTypes, YAMNET_CLASSES, autoLabel, autoRecordings } from './core.js';

export const HOME_KEY = 'echolens.homeModel';
const RECS_KEY = 'echolens.homeRecs';
export const QUIET = 'Quiet room';
export const HOME_SOUNDS = [
  { name: 'Doorbell or knock', how: 'Ring your doorbell or knock on your door two or three times while it records.' },
  { name: 'Phone ringing', how: 'Call your home phone or let your phone ring nearby.' },
  { name: 'Dog barking', how: 'Record while your dog barks.' },
  { name: 'Baby crying', how: 'Record while your baby cries (or play a recording of them).' },
  { name: 'Water running', how: 'Turn on the tap or shower you want to know about.' },
  { name: 'Smoke or fire alarm', how: 'Press the test button on your smoke alarm. Smoke alarms are always caught anyway; this helps with yours.' },
];
export const HOME_IGNORE = [
  { name: 'TV or music', how: 'Play your TV or music as loud as you usually do.' },
  { name: 'Fan or air conditioning', how: 'Turn on the fan, heater or air conditioner.' },
  { name: 'Kitchen and dishes', how: 'Record while dishes, pans or cutlery clatter.' },
  { name: 'Running appliance', how: 'The washing machine, dishwasher or fridge humming.' },
  { name: 'Traffic or outside', how: 'Open a window to the street, or record by the door.' },
  { name: 'Footsteps and doors', how: 'Walk around and open and close inside doors.' },
];
const ALERTS = new Set(HOME_SOUNDS.map(s => s.name));
export const NEED = 2; // recordings of each kind

export function loadRecs() { try { return JSON.parse(localStorage.getItem(RECS_KEY)) || []; } catch { return []; } }
export function saveRecs(recs) { try { localStorage.setItem(RECS_KEY, JSON.stringify(recs)); return true; } catch { return false; } }

// What can be trained: the quiet room twice, and at least one other kind twice
export function readyToTrain(recs) {
  const n = name => recs.filter(r => r.cls === name).length;
  const others = [...new Set(recs.map(r => r.cls))].filter(c => c !== QUIET && n(c) >= NEED);
  return n(QUIET) >= NEED && others.length > 0;
}
// Trains on the kinds with enough recordings. Every kind is weighted the same.
export function trainHome(recs) {
  const n = name => recs.filter(r => r.cls === name).length;
  const use = recs.filter(r => n(r.cls) >= NEED && r.frames.length);
  const X = [], labels = [];
  for (const r of use) for (const f of r.frames) { X.push(denseScores(f)); labels.push(r.cls); }
  if (new Set(labels).size < 2) return null;
  return { ...trainSoundTypes(X, labels), home: true };
}

// Listens for `seconds` and describes every half second with the sound model (classify(samples, rate) is the
// app's YAMNet). onFrame({ frame, named, level }) gets each one: frame = the scores kept, named = [{name, score}]
// for labeling. stop() ending early is fine. Nothing of the sound itself is kept.
export async function listen(seconds, classify, { onFrame = () => {}, onTick = () => {}, stopped = () => false } = {}) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const src = ctx.createMediaStreamSource(stream);
  const proc = ctx.createScriptProcessor(4096, 1, 1);
  const rate = ctx.sampleRate, total = Math.round(seconds * rate);
  const win = new Float32Array(Math.round(rate * 0.975)), hop = Math.round(rate / 2);
  let heard = 0, since = 0, filled = 0;
  await new Promise(resolve => {
    proc.onaudioprocess = e => {
      const x = e.inputBuffer.getChannelData(0);
      // rolling window of the last ~1 s
      if (x.length >= win.length) win.set(x.subarray(x.length - win.length));
      else { win.copyWithin(0, x.length); win.set(x, win.length - x.length); }
      filled = Math.min(win.length, filled + x.length);
      heard += x.length; since += x.length;
      if (filled === win.length && since >= hop) {
        since = 0;
        const part = win.slice();
        let res = null;
        try { res = classify(part, rate); } catch { /* skip this half second */ }
        if (res) {
          const vec = new Float32Array(YAMNET_CLASSES), cats = [], named = [];
          for (const r of res) for (const c of (r.classifications && r.classifications[0] && r.classifications[0].categories) || []) {
            if (c.index >= 0 && c.index < YAMNET_CLASSES && c.score > vec[c.index]) vec[c.index] = c.score;
            if (c.score >= 0.05) named.push({ name: c.categoryName, score: c.score });
          }
          vec.forEach((score, index) => { if (score) cats.push({ index, score }); });
          onFrame({ frame: sparseScores(cats), named, level: Math.sqrt(part.reduce((a, v) => a + v * v, 0) / part.length) });
        }
      }
      onTick(Math.min(1, heard / total));
      if (heard >= total || stopped()) resolve();
    };
    src.connect(proc); proc.connect(ctx.destination);
  });
  proc.disconnect(); src.disconnect(); stream.getTracks().forEach(t => t.stop()); ctx.close();
}
// One 8-second recording, made by hand
export async function recordFrames(seconds, classify, onTick = () => {}) {
  const frames = [], levels = [];
  await listen(seconds, classify, { onTick, onFrame: f => { frames.push(f.frame); levels.push(f.level); } });
  return { frames, levels };
}
// Automatic: listens for `seconds`, the sound model names each half second, and those become the recordings.
// Up to 4 minutes of each type is kept. Returns recordings like hand-made ones (marked auto).
export async function autoTrain(seconds, classify, { onTick, onHeard = () => {}, stopped } = {}) {
  const buckets = {};
  await listen(seconds, classify, {
    onTick, stopped,
    onFrame: ({ frame, named }) => {
      const t = autoLabel(named);
      if (!t || !frame.length) return;
      (buckets[t] = buckets[t] || []);
      if (buckets[t].length < 480) buckets[t].push(frame);
      onHeard(Object.fromEntries(Object.entries(buckets).map(([k, v]) => [k, v.length])));
    },
  });
  return autoRecordings(buckets).map(r => ({ ...r, at: Date.now() }));
}
// Short sounds (a doorbell is 2 seconds of the 8): keep only the moments where the sound was there
export function framesFor(name, { frames, levels }) {
  if (!ALERTS.has(name)) return frames;
  const kept = keepSoundFrames(frames, levels);
  // a steady sound (running water, a beeping alarm) is loud the whole time: keep every moment that isn't silent
  return kept.length >= 3 ? kept : frames.filter((_, i) => levels[i] > 0.003);
}
