// Made-up sounds for training Sightline without recording anyone: every kind of sound is built from a recipe
// with random settings (pitch, rhythm, loudness, room echo, background noise), so no two are the same.
// Runs in the browser (tools/train-generated.mjs drives it). 16 kHz mono, like the accuracy lab.
export const RATE = 16000;

export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
const TAU = 2 * Math.PI;
const between = (r, a, b) => a + (b - a) * r();
const pick = (r, list) => list[Math.floor(r() * list.length)];

function white(r, n, amp = 1) { const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = (r() * 2 - 1) * amp; return x; }
function pink(r, n, amp = 1) {
  const x = new Float32Array(n); let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < n; i++) { const w = r() * 2 - 1; b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; x[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2 * amp; }
  return x;
}
function brown(r, n, amp = 1) { const x = new Float32Array(n); let v = 0; for (let i = 0; i < n; i++) { v = (v + (r() * 2 - 1) * 0.02) * 0.998; x[i] = v * 3 * amp; } return x; }
function lowpass(x, cut) { const a = Math.exp(-TAU * cut / RATE); let y = 0; const o = new Float32Array(x.length); for (let i = 0; i < x.length; i++) { y = (1 - a) * x[i] + a * y; o[i] = y; } return o; }
function highpass(x, cut) { const l = lowpass(x, cut); const o = new Float32Array(x.length); for (let i = 0; i < x.length; i++) o[i] = x[i] - l[i]; return o; }
function add(into, x, at = 0, gain = 1) { for (let i = 0; i < x.length && at + i < into.length; i++) if (at + i >= 0) into[at + i] += x[i] * gain; return into; }
function rms(x) { let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * x[i]; return Math.sqrt(s / x.length) || 1e-9; }
function normalize(x, level) { const g = level / rms(x); for (let i = 0; i < x.length; i++) x[i] *= g; return x; }
function clip(x) { for (let i = 0; i < x.length; i++) x[i] = Math.max(-1, Math.min(1, x[i])); return x; }
// a decaying tone with partials (bells, chimes, clinks)
function strike(r, f, dur, partials, decay) {
  const n = Math.round(dur * RATE), x = new Float32Array(n);
  for (const [m, a] of partials) { const ph = r() * TAU; for (let i = 0; i < n; i++) x[i] += a * Math.sin(ph + TAU * f * m * i / RATE) * Math.exp(-i / RATE * decay * (1 + m * 0.15)); }
  return x;
}
function osc(kind, ph) {
  const p = ph / TAU % 1;
  if (kind === 'square') return p < 0.5 ? 0.6 : -0.6;
  if (kind === 'saw') return (p * 2 - 1) * 0.6;
  if (kind === 'tri') return (p < 0.5 ? p * 4 - 1 : 3 - p * 4) * 0.8;
  return Math.sin(ph);
}

// ---------- the sounds ----------
const G = {};
G['Quiet room'] = (r, n) => { const x = pink(r, n, between(r, 0.002, 0.012)); if (r() < 0.5) { const f = pick(r, [50, 60]); for (let i = 0; i < n; i++) x[i] += Math.sin(TAU * f * i / RATE) * 0.002; } return x; };
G['Fan or air conditioning'] = (r, n) => {
  const x = lowpass(pink(r, n), between(r, 600, 4000));
  const blade = between(r, 15, 40), hum = between(r, 80, 220), depth = between(r, 0, 0.4);
  for (let i = 0; i < n; i++) { const t = i / RATE; x[i] = x[i] * (1 - depth / 2 + depth / 2 * Math.sin(TAU * blade * t)) + 0.15 * Math.sin(TAU * hum * t) * between(r, 0.9, 1.1); }
  return normalize(x, between(r, 0.02, 0.12));
};
G['Running appliance'] = (r, n) => {
  const base = pick(r, [50, 60]), x = new Float32Array(n), w = [1, between(r, 0.2, 1), between(r, 0, 0.6), between(r, 0, 0.4)];
  const whine = between(r, 250, 1200), slosh = between(r, 0.3, 1.2);
  for (let i = 0; i < n; i++) { const t = i / RATE; for (let h = 0; h < 4; h++) x[i] += w[h] * Math.sin(TAU * base * (h + 1) * t) * 0.2; x[i] += 0.08 * Math.sin(TAU * whine * t); }
  add(x, lowpass(white(r, n, 0.6), 500).map((v, i) => v * (0.5 + 0.5 * Math.sin(TAU * slosh * i / RATE))));
  return normalize(x, between(r, 0.02, 0.1));
};
G['Traffic or outside'] = (r, n) => {
  const x = lowpass(brown(r, n), between(r, 300, 1200));
  const cars = Math.floor(between(r, 1, 4));
  for (let c = 0; c < cars; c++) {
    const at = between(r, 0, n / RATE), width = between(r, 0.6, 2), f0 = between(r, 35, 90);
    const eng = lowpass(white(r, n), 1500);
    for (let i = 0; i < n; i++) { const t = i / RATE, env = Math.exp(-(((t - at) / width) ** 2)); x[i] += env * (eng[i] * 0.5 + 0.3 * Math.sin(TAU * f0 * t * (1 - 0.05 * Math.tanh((t - at) * 3)))); }
  }
  if (r() < 0.3) add(x, highpass(white(r, n, 0.05), 2000)); // wind or rain
  return normalize(x, between(r, 0.03, 0.15));
};
G['Typing or touching the phone'] = (r, n) => {
  const x = pink(r, n, 0.003), rate = between(r, 4, 12);
  for (let t = between(r, 0, 0.2); t < n / RATE; t += between(r, 0.3, 1.7) / rate) {
    const len = Math.round(between(r, 0.002, 0.008) * RATE), click = highpass(white(r, len), between(r, 1500, 4000));
    for (let i = 0; i < len; i++) click[i] *= Math.exp(-i / len * 4);
    add(x, click, Math.round(t * RATE), between(r, 0.1, 0.5));
  }
  return x;
};
G['Footsteps and doors'] = (r, n) => {
  const x = pink(r, n, 0.004), pace = between(r, 0.45, 0.7);
  for (let t = between(r, 0, 0.3); t < n / RATE; t += pace * between(r, 0.9, 1.1)) {
    const len = Math.round(between(r, 0.04, 0.09) * RATE), thump = lowpass(white(r, len), between(r, 150, 500));
    for (let i = 0; i < len; i++) thump[i] *= Math.exp(-i / len * 5);
    add(x, thump, Math.round(t * RATE), between(r, 0.5, 2));
  }
  if (r() < 0.5) { // a door: creak then a thud
    const at = Math.round(between(r, 0.5, 2.5) * RATE), len = Math.round(0.6 * RATE), creak = new Float32Array(len);
    let ph = 0; const f = between(r, 300, 900);
    for (let i = 0; i < len; i++) { ph += TAU * f * (1 + 0.3 * Math.sin(i / RATE * 9) + (r() - 0.5) * 0.4) / RATE; creak[i] = osc('saw', ph) * 0.05 * Math.sin(Math.PI * i / len); }
    add(x, creak, at);
    const thud = lowpass(white(r, 2400), 200); for (let i = 0; i < 2400; i++) thud[i] *= Math.exp(-i / 500);
    add(x, thud, at + len, between(r, 1.5, 3));
  }
  return clip(x);
};
G['Kitchen and dishes'] = (r, n) => {
  const x = pink(r, n, 0.004), hits = Math.floor(between(r, 4, 14));
  for (let k = 0; k < hits; k++) {
    const f = between(r, 1800, 5000), c = strike(r, f, between(r, 0.15, 0.6), [[1, 1], [1.47, 0.6], [2.09, 0.4], [2.71, 0.25]], between(r, 6, 20));
    add(x, c, Math.round(between(r, 0, n / RATE - 0.2) * RATE), between(r, 0.05, 0.3));
    if (r() < 0.4) { const len = 800, b = highpass(white(r, len), 1000); for (let i = 0; i < len; i++) b[i] *= Math.exp(-i / 150); add(x, b, Math.round(between(r, 0, n / RATE - 0.1) * RATE), 0.2); }
  }
  return clip(x);
};
G['TV or music'] = (r, n) => {
  const x = new Float32Array(n), bpm = between(r, 70, 140), beat = 60 / bpm, kind = pick(r, ['sine', 'saw', 'tri', 'square']);
  const scale = [0, 2, 4, 5, 7, 9, 11], root = between(r, 110, 260);
  const chord = () => { const d = pick(r, [0, 3, 4, 5]); return [0, 2, 4].map(s => root * 2 ** ((scale[(d + s) % 7] + 12 * Math.floor((d + s) / 7)) / 12)); };
  let notes = chord(), ph = [0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    const t = i / RATE, b = t / beat;
    if (i % Math.round(beat * 2 * RATE) === 0) notes = chord();
    const env = Math.exp(-(b % 1) * between(r, 1.5, 1.6));
    let v = 0;
    for (let k = 0; k < 3; k++) { ph[k] += TAU * notes[k] / RATE; v += osc(kind, ph[k]) * 0.12; }
    ph[3] += TAU * notes[0] / 2 / RATE; v += Math.sin(ph[3]) * 0.15; // bass
    x[i] = v * (0.6 + 0.4 * env);
  }
  if (r() < 0.7) for (let t = 0; t < n / RATE; t += beat) { // drums
    const kick = new Float32Array(1600); for (let i = 0; i < 1600; i++) kick[i] = Math.sin(TAU * 60 * i / RATE * (1 + 2 * Math.exp(-i / 200))) * Math.exp(-i / 400);
    add(x, kick, Math.round(t * RATE), 0.5);
    const hat = highpass(white(r, 600), 5000); for (let i = 0; i < 600; i++) hat[i] *= Math.exp(-i / 100);
    add(x, hat, Math.round((t + beat / 2) * RATE), 0.2);
  }
  return normalize(x, between(r, 0.04, 0.15));
};
G['Smoke or fire alarm'] = (r, n) => {
  const f = between(r, 2700, 3600), kind = pick(r, ['square', 'sine', 'tri']), x = new Float32Array(n), style = pick(r, ['t3', 'beep', 'clock', 'cont']);
  const on = t => style === 't3' ? (t % 4 < 3 && (t % 1) < 0.5) : style === 'beep' ? (t % 1.2) < 0.25 : style === 'clock' ? ((t % 1) < 0.5 && (t % 0.125) < 0.07) : (t % 2) < 1.6;
  const off0 = between(r, 0, 2);
  for (let i = 0; i < n; i++) { const t = i / RATE + off0; if (on(t)) x[i] = osc(kind, TAU * f * i / RATE) * 0.5; }
  return x;
};
G['Siren or car horn'] = (r, n) => {
  const x = new Float32Array(n), style = pick(r, ['wail', 'yelp', 'hilo', 'horn', 'horn']);
  let ph = 0;
  if (style === 'horn') {
    const f1 = between(r, 300, 500), f2 = f1 * between(r, 1.2, 1.3), on = between(r, 0.3, 1.5), gap = between(r, 0.2, 1);
    for (let i = 0; i < n; i++) { const t = i / RATE; if (t % (on + gap) < on) x[i] = (osc('saw', TAU * f1 * t) + osc('saw', TAU * f2 * t)) * 0.3; }
    return lowpass(x, 3000);
  }
  const lo = between(r, 500, 800), hi = between(r, 1100, 1600), per = style === 'wail' ? between(r, 2, 5) : between(r, 0.15, 0.4);
  for (let i = 0; i < n; i++) {
    const t = i / RATE, f = style === 'hilo' ? ((t % 1.2) < 0.6 ? lo : hi) : lo + (hi - lo) * (0.5 - 0.5 * Math.cos(TAU * t / per));
    ph += TAU * f / RATE; x[i] = osc(pick(r, ['sine']), ph) * 0.45 + osc('square', ph) * 0.05;
  }
  return x;
};
G['Doorbell or knock'] = (r, n) => {
  const x = pink(r, n, 0.003);
  if (r() < 0.6) { // chime
    const notes = pick(r, [[659, 523], [784, 659], [880, 698], [659, 523, 587, 392], [523, 659, 784]]).map(f => f * between(r, 0.92, 1.08));
    const parts = pick(r, [[[1, 1], [2.76, 0.4], [5.4, 0.2]], [[1, 1], [2, 0.3], [3, 0.1]], [[1, 1], [4, 0.2]]]);
    let t = between(r, 0, 0.4); const gap = between(r, 0.35, 0.7);
    for (let rep = 0; rep < (r() < 0.5 ? 2 : 1); rep++) { for (const f of notes) { add(x, strike(r, f, 1.5, parts, between(r, 1.5, 3)), Math.round(t * RATE), 0.3); t += gap; } t += between(r, 0.4, 1); }
  } else { // knock
    const groups = r() < 0.5 ? 2 : 1;
    let t = between(r, 0.1, 0.4);
    for (let g = 0; g < groups; g++) {
      const k = Math.floor(between(r, 2, 5)), gap = between(r, 0.15, 0.3);
      for (let j = 0; j < k; j++) {
        const len = 1600, knock = new Float32Array(len); let lp = 0; const body = between(r, 100, 220);
        for (let i = 0; i < len; i++) { lp = lp * 0.86 + (r() * 2 - 1) * 0.14; knock[i] = lp * 6 * Math.exp(-i / 260) + Math.sin(TAU * body * i / RATE) * 0.4 * Math.exp(-i / 400); }
        add(x, knock, Math.round(t * RATE), between(r, 0.6, 1.2)); t += gap;
      }
      t += between(r, 0.8, 1.5);
    }
  }
  return clip(x);
};
G['Phone ringing'] = (r, n) => {
  const x = new Float32Array(n), style = pick(r, ['us', 'uk', 'bell', 'tune', 'tune']);
  if (style === 'us' || style === 'uk') {
    const [f1, f2] = style === 'us' ? [440, 480] : [400, 450];
    const on = t => style === 'us' ? (t % 6) < 2 : ((t % 3) < 0.4 || ((t % 3) > 0.6 && (t % 3) < 1));
    const off0 = between(r, 0, 1);
    for (let i = 0; i < n; i++) { const t = i / RATE + off0; if (on(t)) x[i] = (Math.sin(TAU * f1 * t) + Math.sin(TAU * f2 * t)) * 0.3; }
  } else if (style === 'bell') {
    const f = between(r, 1800, 2600);
    for (let i = 0; i < n; i++) { const t = i / RATE; if ((t % 3) < 1.5) x[i] = (Math.sin(TAU * f * t) + 0.5 * Math.sin(TAU * f * 2.7 * t)) * 0.3 * (0.5 + 0.5 * Math.sign(Math.sin(TAU * 20 * t))); }
  } else { // a ringtone tune, repeated
    const root = between(r, 500, 1100), steps = Array.from({ length: Math.floor(between(r, 4, 8)) }, () => pick(r, [0, 3, 4, 7, 12])), len = between(r, 0.1, 0.2);
    const parts = pick(r, [[[1, 1], [4, 0.3]], [[1, 1], [2, 0.4], [3, 0.2]]]);
    for (let t = 0; t < n / RATE;) { for (const s of steps) { add(x, strike(r, root * 2 ** (s / 12), len * 2, parts, 8), Math.round(t * RATE), 0.35); t += len; } t += between(r, 0.3, 0.8); }
  }
  return clip(x);
};
export const KINDS = Object.keys(G);
export const ALERT_KINDS = ['Smoke or fire alarm', 'Siren or car horn', 'Doorbell or knock', 'Phone ringing'];
export const BACKGROUNDS = ['Quiet room', 'Fan or air conditioning', 'Running appliance', 'Traffic or outside', 'TV or music'];

// A room: a few early reflections and a soft tail
export function room(r, x) {
  const out = Float32Array.from(x), taps = Math.floor(between(r, 2, 7));
  for (let k = 0; k < taps; k++) add(out, x, Math.round(between(r, 0.008, 0.08) * RATE), between(r, 0.1, 0.5) * (1 - k / taps));
  return out;
}
export function mixAt(x, noise, snrDb) {
  const g = rms(x) / (rms(noise) * 10 ** (snrDb / 20));
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) out[i] = x[i] + noise[i % noise.length] * g;
  return out;
}
// One made-up example of `kind`, `seconds` long: the sound, a random room, random loudness, and (for sounds
// that matter) a random background at a random signal-to-noise ratio.
export function make(kind, seed, seconds = 4) {
  const r = rng(seed * 7919 + KINDS.indexOf(kind) * 104729 + 17), n = Math.round(seconds * RATE);
  let x = G[kind](r, n);
  if (r() < 0.7) x = room(r, x);
  if (ALERT_KINDS.includes(kind) && r() < 0.75) {
    const bg = G[pick(r, BACKGROUNDS.filter(b => b !== 'TV or music' || r() < 0.5))](r, n);
    x = mixAt(x, bg, between(r, 0, 20));
  }
  const peak = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0) || 1;
  const level = between(r, 0.1, 0.9);
  return x.map(v => v / peak * level);
}
// talking: a generated voice, with a random room, loudness and background
export function augmentSpeech(x, seed) {
  const r = rng(seed * 31 + 5), n = x.length;
  let y = r() < 0.7 ? room(r, x) : Float32Array.from(x);
  if (r() < 0.8) y = mixAt(y, G[pick(r, ['Quiet room', 'Fan or air conditioning', 'Running appliance', 'Traffic or outside', 'Kitchen and dishes', 'Typing or touching the phone'])](r, n), between(r, 3, 25));
  const peak = y.reduce((m, v) => Math.max(m, Math.abs(v)), 0) || 1, level = between(r, 0.1, 0.9);
  return y.map(v => v / peak * level);
}
